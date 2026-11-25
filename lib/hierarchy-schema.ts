import type {sql as database} from './db';

export async function ensureHierarchySchema(db:NonNullable<typeof database>){
  const queries:ReturnType<typeof db>[]=[];
  const sql=(strings:TemplateStringsArray,...values:any[])=>{queries.push(db(strings,...values));};
  sql`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS epic_id INTEGER REFERENCES tasks(id) ON DELETE RESTRICT`;
  sql`ALTER TABLE tasks ADD COLUMN IF NOT EXISTS story_id INTEGER REFERENCES tasks(id) ON DELETE RESTRICT`;
  sql`CREATE INDEX IF NOT EXISTS task_story_lookup ON tasks(story_id) WHERE story_id IS NOT NULL`;
  sql`CREATE INDEX IF NOT EXISTS task_epic_lookup ON tasks(epic_id) WHERE epic_id IS NOT NULL`;
  sql`CREATE INDEX IF NOT EXISTS subtask_parent_lookup ON subtasks(task_id)`;
  sql`CREATE OR REPLACE FUNCTION validate_work_hierarchy() RETURNS TRIGGER LANGUAGE plpgsql AS $$
    DECLARE parent_type TEXT; parent_project TEXT; root_epic INTEGER;
    BEGIN
      IF current_setting('peopleflow.hierarchy_migration',TRUE)='true' THEN RETURN NEW; END IF;
      IF TG_OP='UPDATE' AND NEW.task_type IS NOT DISTINCT FROM OLD.task_type AND NEW.epic_id IS NOT DISTINCT FROM OLD.epic_id AND NEW.story_id IS NOT DISTINCT FROM OLD.story_id AND NEW.project_name IS NOT DISTINCT FROM OLD.project_name THEN RETURN NEW; END IF;
      IF NEW.task_type NOT IN ('Epic','Story','Task','Request') THEN RAISE EXCEPTION 'Choose Epic, Story, Task, or Request' USING ERRCODE='23514'; END IF;
      PERFORM pg_advisory_xact_lock(hashtext('work-hierarchy:'||NEW.project_name));
      IF NEW.project_name='General' AND (NEW.epic_id IS NOT NULL OR NEW.story_id IS NOT NULL OR NEW.task_type<>'Task') THEN RAISE EXCEPTION 'Personal work must be a standalone task' USING ERRCODE='23514'; END IF;
      IF NEW.epic_id IS NOT NULL THEN
        SELECT task_type,project_name INTO parent_type,parent_project FROM tasks WHERE id=NEW.epic_id;
        IF NEW.task_type<>'Story' OR NEW.epic_id=NEW.id OR parent_type IS DISTINCT FROM 'Epic' OR parent_project IS DISTINCT FROM NEW.project_name THEN RAISE EXCEPTION 'A story must belong to an epic in the same project' USING ERRCODE='23514'; END IF;
      END IF;
      IF NEW.story_id IS NOT NULL THEN
        SELECT task_type,project_name,epic_id INTO parent_type,parent_project,root_epic FROM tasks WHERE id=NEW.story_id;
        IF NEW.task_type NOT IN ('Task','Request') OR NEW.story_id=NEW.id OR parent_type IS DISTINCT FROM 'Story' OR parent_project IS DISTINCT FROM NEW.project_name OR root_epic IS NULL THEN RAISE EXCEPTION 'A task must belong to a story linked to an epic in the same project' USING ERRCODE='23514'; END IF;
      END IF;
      IF TG_OP='UPDATE' THEN
        IF (NEW.task_type<>'Epic' OR NEW.project_name IS DISTINCT FROM OLD.project_name) AND EXISTS(SELECT 1 FROM tasks WHERE epic_id=NEW.id) THEN RAISE EXCEPTION 'Move child stories before converting this epic' USING ERRCODE='23514'; END IF;
        IF (NEW.task_type<>'Story' OR NEW.epic_id IS NULL OR NEW.project_name IS DISTINCT FROM OLD.project_name) AND EXISTS(SELECT 1 FROM tasks WHERE story_id=NEW.id) THEN RAISE EXCEPTION 'Move child tasks before converting or unlinking this story' USING ERRCODE='23514'; END IF;
        IF NEW.task_type IN ('Epic','Story') AND EXISTS(SELECT 1 FROM subtasks WHERE task_id=NEW.id) THEN RAISE EXCEPTION 'Move subtasks into a task before converting its type' USING ERRCODE='23514'; END IF;
      END IF;
      RETURN NEW;
    END $$`;
  sql`CREATE OR REPLACE TRIGGER task_hierarchy_validation BEFORE INSERT OR UPDATE OF task_type,epic_id,story_id,project_name ON tasks FOR EACH ROW EXECUTE FUNCTION validate_work_hierarchy()`;
  sql`CREATE TABLE IF NOT EXISTS hierarchy_migration_groups(parent_id INTEGER NOT NULL REFERENCES tasks(id),kind TEXT NOT NULL,group_id INTEGER NOT NULL REFERENCES tasks(id),PRIMARY KEY(parent_id,kind))`;
  // Preserve existing direct epic/task links and checklists when inserting the story layer.
  sql`SELECT set_config('peopleflow.hierarchy_migration','true',TRUE)`;
  sql`DO $$ DECLARE item RECORD; story_key INTEGER; task_key INTEGER; BEGIN
    FOR item IN SELECT DISTINCT p.id,p.title,p.project_name,p.owner FROM tasks p WHERE p.task_type='Epic' AND(EXISTS(SELECT 1 FROM tasks c WHERE c.epic_id=p.id AND c.task_type IN ('Task','Request')) OR EXISTS(SELECT 1 FROM subtasks WHERE task_id=p.id)) LOOP
      SELECT group_id INTO story_key FROM hierarchy_migration_groups WHERE parent_id=item.id AND kind='story';
      IF story_key IS NULL THEN
        INSERT INTO tasks(title,project_name,owner,task_type,epic_id,description) VALUES(LEFT(item.title||' · Delivery story',200),item.project_name,item.owner,'Story',item.id,'Groups existing work preserved while adopting Epic → Story → Task → Subtask.') RETURNING id INTO story_key;
        INSERT INTO hierarchy_migration_groups VALUES(item.id,'story',story_key);
      END IF;
      UPDATE tasks SET story_id=story_key,epic_id=NULL WHERE epic_id=item.id AND task_type IN ('Task','Request');
    END LOOP;
    FOR item IN SELECT id,title,project_name,owner,task_type FROM tasks WHERE task_type IN ('Epic','Story') AND EXISTS(SELECT 1 FROM subtasks WHERE task_id=tasks.id) LOOP
      IF item.task_type='Epic' THEN SELECT group_id INTO story_key FROM hierarchy_migration_groups WHERE parent_id=item.id AND kind='story'; ELSE story_key=item.id; END IF;
      INSERT INTO tasks(title,project_name,owner,task_type,story_id,description) VALUES(LEFT(item.title||' · Checklist task',200),item.project_name,item.owner,'Task',story_key,'Contains existing subtasks; their assignments and logged time are retained.') RETURNING id INTO task_key;
      UPDATE subtasks SET task_id=task_key WHERE task_id=item.id;
      IF to_regclass('work_logs') IS NOT NULL THEN UPDATE work_logs SET task_id=task_key WHERE subtask_id IN(SELECT id FROM subtasks WHERE task_id=task_key); END IF;
      UPDATE notifications SET task_id=task_key WHERE subtask_id IN(SELECT id FROM subtasks WHERE task_id=task_key);
    END LOOP;
  END $$`;
  sql`SELECT set_config('peopleflow.hierarchy_migration','false',TRUE)`;
  sql`CREATE OR REPLACE FUNCTION work_tree_ids(root_id INTEGER) RETURNS TABLE(id INTEGER) LANGUAGE SQL STABLE AS $$ SELECT id FROM tasks WHERE id=root_id UNION SELECT id FROM tasks WHERE epic_id=root_id OR story_id=root_id UNION SELECT t.id FROM tasks t JOIN tasks s ON s.id=t.story_id WHERE s.epic_id=root_id $$`;
  sql`CREATE OR REPLACE FUNCTION validate_subtask_level() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN IF current_setting('peopleflow.hierarchy_migration',TRUE)='true' THEN RETURN NEW; END IF; IF NOT EXISTS(SELECT 1 FROM tasks WHERE id=NEW.task_id AND task_type IN ('Task','Request')) THEN RAISE EXCEPTION 'Subtasks belong to tasks' USING ERRCODE='23514'; END IF; RETURN NEW; END $$`;
  sql`CREATE OR REPLACE TRIGGER subtask_level_validation BEFORE INSERT OR UPDATE OF task_id ON subtasks FOR EACH ROW EXECUTE FUNCTION validate_subtask_level()`;
  sql`CREATE OR REPLACE FUNCTION enqueue_subtask_assignment() RETURNS TRIGGER LANGUAGE plpgsql AS $$
    DECLARE parent tasks%ROWTYPE; project_key INTEGER;
    BEGIN
      IF TG_OP='UPDATE' AND NEW.owner IS NOT DISTINCT FROM OLD.owner THEN RETURN NEW; END IF;
      IF TG_OP='UPDATE' THEN UPDATE notifications SET suppressed=TRUE WHERE subtask_id=NEW.id AND employee_name=OLD.owner AND type='subtask_assigned' AND NOT read; END IF;
      SELECT * INTO parent FROM tasks WHERE id=NEW.task_id;
      IF NOT EXISTS(SELECT 1 FROM employees WHERE name=NEW.owner AND active) OR COALESCE((SELECT in_app FROM notification_preferences WHERE employee_name=NEW.owner),TRUE)=FALSE THEN RETURN NEW; END IF;
      SELECT id INTO project_key FROM projects WHERE name=parent.project_name AND NOT archived AND(owner=NEW.owner OR EXISTS(SELECT 1 FROM project_members WHERE project_name=parent.project_name AND employee_name=NEW.owner)) ORDER BY id LIMIT 1;
      IF parent.project_name='General' AND parent.owner<>NEW.owner OR parent.project_name<>'General' AND project_key IS NULL THEN RETURN NEW; END IF;
      INSERT INTO notifications(employee_name,type,message,task_id,subtask_id,project_id,available_at)
      VALUES(NEW.owner,'subtask_assigned','Assigned subtask: '||NEW.title||' · PF-'||parent.id||' '||parent.title,parent.id,NEW.id,project_key,notification_delivery_at(NEW.owner,NOW()));
      RETURN NEW;
    END $$`;
  sql`CREATE OR REPLACE TRIGGER subtask_assignment_notification AFTER INSERT OR UPDATE OF owner ON subtasks FOR EACH ROW EXECUTE FUNCTION enqueue_subtask_assignment()`;
  await db.transaction([db`SELECT pg_advisory_xact_lock(hashtext('peopleflow-hierarchy-schema'))`,...queries]);
}
