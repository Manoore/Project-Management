import type {sql as database} from './db';
export async function ensureTemplateSchema(db:NonNullable<typeof database>){await db.transaction([
 db`SELECT pg_advisory_xact_lock(hashtext('peopleflow-template-schema'))`,
 db`CREATE OR REPLACE FUNCTION instantiate_template(p_template INTEGER,p_actor TEXT,p_name TEXT,p_owner TEXT,p_team TEXT,p_product TEXT,p_key UUID,p_hash TEXT) RETURNS JSONB LANGUAGE plpgsql AS $$
 DECLARE source project_templates%ROWTYPE;existing template_launches%ROWTYPE;new_project projects%ROWTYPE;item JSONB;stage JSONB;child JSONB;task_key INTEGER;stage_key INTEGER;position_key INTEGER=0;task_count INTEGER=0;
 BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('peopleflow-project-names'));
 SELECT * INTO existing FROM template_launches WHERE client_key=p_key;
 IF FOUND THEN IF existing.created_by<>p_actor OR existing.request_hash<>p_hash THEN RAISE EXCEPTION 'Launch key is already used' USING ERRCODE='23505'; END IF;RETURN jsonb_build_object('id',existing.project_id,'replayed',TRUE);END IF;
 SELECT * INTO source FROM project_templates WHERE id=p_template AND NOT archived FOR SHARE;
 IF NOT FOUND OR NOT(source.created_by=p_actor OR EXISTS(SELECT 1 FROM projects p WHERE p.id=source.project_id AND NOT p.archived AND(p.owner=p_actor OR EXISTS(SELECT 1 FROM project_members m WHERE m.project_name=p.name AND m.employee_name=p_actor)))) THEN RAISE EXCEPTION 'Template unavailable' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM projects WHERE LOWER(name)=LOWER(p_name)) THEN RAISE EXCEPTION 'Project name already used' USING ERRCODE='23505'; END IF;
 IF NOT EXISTS(SELECT 1 FROM employees WHERE name=p_owner AND active) THEN RAISE EXCEPTION 'Owner unavailable' USING ERRCODE='23514';END IF;
 INSERT INTO projects(name,owner,team,product,description) VALUES(p_name,p_owner,p_team,p_product,source.description) RETURNING * INTO new_project;
 INSERT INTO project_members(project_name,employee_name,role) VALUES(p_name,p_owner,'Owner'),(p_name,p_actor,'Contributor') ON CONFLICT DO NOTHING;
 FOR stage IN SELECT value FROM jsonb_array_elements(source.definition->'workflow') LOOP
 INSERT INTO project_workflow_states(project_id,name,category,position,is_default) VALUES(new_project.id,stage->>'name',stage->>'category',position_key,COALESCE((stage->>'isDefault')::boolean,FALSE));position_key=position_key+1;END LOOP;
 FOR item IN SELECT value FROM jsonb_array_elements(source.definition->'tasks') LOOP
 SELECT id INTO stage_key FROM project_workflow_states WHERE project_id=new_project.id AND category='To do' AND is_default LIMIT 1;
 INSERT INTO tasks(title,description,project_name,owner,priority,status,workflow_state_id,estimate_minutes,due_date,labels,created_at) VALUES(item->>'title',COALESCE(item->>'description',''),p_name,p_owner,COALESCE(item->>'priority','Normal'),'To do',stage_key,(item->>'estimateMinutes')::integer,CASE WHEN item->>'dueOffsetDays' IS NULL THEN NULL ELSE CURRENT_DATE+(item->>'dueOffsetDays')::integer END,ARRAY(SELECT jsonb_array_elements_text(COALESCE(item->'labels','[]'::jsonb))),task_edit_stamp(p_actor)) RETURNING id INTO task_key;
 FOR child IN SELECT value FROM jsonb_array_elements(COALESCE(item->'subtasks','[]'::jsonb)) LOOP INSERT INTO subtasks(task_id,title,owner) VALUES(task_key,child->>'title',p_owner);END LOOP;
 task_count=task_count+1;END LOOP;
 INSERT INTO template_launches(client_key,created_by,request_hash,project_id) VALUES(p_key,p_actor,p_hash,new_project.id);
 INSERT INTO activity_events(employee_name,event_type,message) VALUES(p_actor,'project_created','Created project from template: '||p_name);
 RETURN jsonb_build_object('id',new_project.id,'name',p_name,'owner',p_owner,'team',p_team,'product',p_product,'taskCount',task_count);
 END $$`
]);}
