import type {sql as database} from './db';
export async function ensureTaskExperienceSchema(db:NonNullable<typeof database>){
 const queries:ReturnType<typeof db>[]=[];const sql=(strings:TemplateStringsArray,...values:any[])=>{queries.push(db(strings,...values));};
 sql`ALTER TABLE task_attachments ADD COLUMN IF NOT EXISTS file_data BYTEA`;
 sql`ALTER TABLE task_attachments ADD COLUMN IF NOT EXISTS file_size INTEGER`;
 sql`ALTER TABLE task_attachments ADD COLUMN IF NOT EXISTS content_type TEXT`;
 sql`CREATE TABLE IF NOT EXISTS task_change_history(id BIGSERIAL PRIMARY KEY,task_id INTEGER NOT NULL REFERENCES tasks(id),actor TEXT,change_type TEXT NOT NULL,changes JSONB NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
 sql`CREATE INDEX IF NOT EXISTS task_history_lookup ON task_change_history(task_id,id DESC)`;
 sql`CREATE OR REPLACE FUNCTION task_edit_stamp(p_actor TEXT) RETURNS TIMESTAMPTZ LANGUAGE plpgsql VOLATILE AS $$ BEGIN PERFORM set_config('peopleflow.actor',p_actor,TRUE); RETURN NOW(); END $$`;
 sql`CREATE OR REPLACE FUNCTION record_task_change_history() RETURNS TRIGGER LANGUAGE plpgsql AS $$ DECLARE before_data JSONB; after_data JSONB; changed JSONB; BEGIN before_data=CASE WHEN TG_OP='INSERT' THEN '{}'::jsonb ELSE to_jsonb(OLD) END; after_data=to_jsonb(NEW)-ARRAY['id','created_at','updated_at']; SELECT jsonb_object_agg(key,jsonb_build_object('from',before_data->key,'to',value)) INTO changed FROM jsonb_each(after_data) WHERE before_data->key IS DISTINCT FROM value; IF changed IS NOT NULL THEN INSERT INTO task_change_history(task_id,actor,change_type,changes) VALUES(NEW.id,NULLIF(current_setting('peopleflow.actor',TRUE),''),CASE WHEN TG_OP='INSERT' THEN 'created' ELSE 'updated' END,changed); END IF; RETURN NEW; END $$`;
 sql`CREATE OR REPLACE TRIGGER task_change_history_record AFTER INSERT OR UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION record_task_change_history()`;
 await db.transaction([db`SELECT pg_advisory_xact_lock(hashtext('peopleflow-task-experience-schema'))`,...queries]);
}
