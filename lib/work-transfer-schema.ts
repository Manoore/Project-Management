import type {sql as database} from './db';
export async function ensureWorkTransferSchema(db:NonNullable<typeof database>){await db.transaction([
 db`SELECT pg_advisory_xact_lock(hashtext('peopleflow-work-transfer-schema'))`,
 db`CREATE TABLE IF NOT EXISTS project_favorites(employee_name TEXT NOT NULL REFERENCES employees(name) ON DELETE CASCADE,project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(employee_name,project_id))`,
 db`CREATE TABLE IF NOT EXISTS work_creation_batches(id BIGSERIAL PRIMARY KEY,created_by TEXT NOT NULL,client_key UUID NOT NULL,request_hash TEXT NOT NULL,project_id INTEGER NOT NULL REFERENCES projects(id),task_ids JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(created_by,client_key))`,
 db`CREATE OR REPLACE FUNCTION create_work_batch(p_project INTEGER,p_story INTEGER,p_actor TEXT,p_key UUID,p_hash TEXT,p_rows JSONB) RETURNS JSONB LANGUAGE plpgsql AS $$
 DECLARE project_row projects%ROWTYPE;existing work_creation_batches%ROWTYPE;item JSONB;child JSONB;task_key INTEGER;stage_key INTEGER;ids JSONB='[]'::jsonb;chosen_owner TEXT;
 BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('planning:'||p_project::text));
 SELECT * INTO project_row FROM projects WHERE id=p_project AND NOT archived AND(owner=p_actor OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_name=projects.name AND m.employee_name=p_actor)) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Project unavailable' USING ERRCODE='23514';END IF;
 IF NOT EXISTS(SELECT 1 FROM employees WHERE name=p_actor AND active AND access_role<>'viewer') THEN RAISE EXCEPTION 'Editing access required' USING ERRCODE='23514';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('work-hierarchy:'||project_row.name));
 PERFORM id FROM tasks WHERE id=p_story AND project_name=project_row.name AND task_type='Story' AND epic_id IS NOT NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Choose a story in this project' USING ERRCODE='23514';END IF;
 PERFORM pg_advisory_xact_lock(hashtext('work-create:'||p_actor||':'||p_key::text));
 SELECT * INTO existing FROM work_creation_batches WHERE created_by=p_actor AND client_key=p_key;
 IF FOUND THEN IF existing.request_hash<>p_hash THEN RAISE EXCEPTION 'This request key was used for different work' USING ERRCODE='23505';END IF;RETURN jsonb_build_object('ids',existing.task_ids,'count',jsonb_array_length(existing.task_ids),'replayed',TRUE);END IF;
 IF jsonb_typeof(p_rows)<>'array' OR jsonb_array_length(p_rows)<1 OR jsonb_array_length(p_rows)>200 THEN RAISE EXCEPTION 'Import 1 to 200 work items' USING ERRCODE='23514';END IF;
 FOR item IN SELECT value FROM jsonb_array_elements(p_rows) LOOP
 chosen_owner=item->>'owner';
 IF NOT EXISTS(SELECT 1 FROM employees e WHERE e.name=chosen_owner AND e.active AND(e.name=project_row.owner OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_name=project_row.name AND m.employee_name=e.name))) THEN RAISE EXCEPTION 'Assignee is not an active project member: %',chosen_owner USING ERRCODE='23514';END IF;
 IF item->>'taskType' NOT IN ('Task','Request') OR length(trim(COALESCE(item->>'title','')))=0 OR length(item->>'title')>200 OR item->>'status' NOT IN ('To do','In progress','Review','Done') OR item->>'priority' NOT IN ('Low','Normal','High','Urgent') THEN RAISE EXCEPTION 'Invalid work item' USING ERRCODE='23514';END IF;
 SELECT id INTO stage_key FROM project_workflow_states WHERE project_id=p_project AND is_default AND category=item->>'status' ORDER BY id LIMIT 1;
 IF stage_key IS NULL THEN RAISE EXCEPTION 'Default workflow stages are unavailable. Refresh the project first.' USING ERRCODE='23514';END IF;
 INSERT INTO tasks(title,task_type,story_id,project_name,owner,status,completed,priority,description,labels,due_date,start_date,estimate_minutes,workflow_state_id,created_at,updated_at)
 VALUES(trim(item->>'title'),item->>'taskType',p_story,project_row.name,chosen_owner,item->>'status',item->>'status'='Done',item->>'priority',COALESCE(item->>'description',''),ARRAY(SELECT jsonb_array_elements_text(COALESCE(item->'labels','[]'::jsonb))),NULLIF(item->>'dueDate','')::date,NULLIF(item->>'startDate','')::date,(item->>'estimateMinutes')::integer,stage_key,task_edit_stamp(p_actor),task_edit_stamp(p_actor)) RETURNING id INTO task_key;
 FOR child IN SELECT value FROM jsonb_array_elements(COALESCE(item->'subtasks','[]'::jsonb)) LOOP
 INSERT INTO subtasks(task_id,title,owner,completed) VALUES(task_key,child->>'title',chosen_owner,FALSE);
 END LOOP;
 INSERT INTO activity_events(employee_name,event_type,message) VALUES(p_actor,'task_created','Created PF-'||task_key::text||': '||(item->>'title'));
 ids=ids||jsonb_build_array(task_key);
 END LOOP;
 INSERT INTO work_creation_batches(created_by,client_key,request_hash,project_id,task_ids) VALUES(p_actor,p_key,p_hash,p_project,ids);
 RETURN jsonb_build_object('ids',ids,'count',jsonb_array_length(ids),'replayed',FALSE);
 END $$`
]);}
