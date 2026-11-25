import type {sql as database} from './db';
export async function ensureWorkLogSchema(db:NonNullable<typeof database>){
  await db.transaction([
    db`SELECT pg_advisory_xact_lock(hashtext('peopleflow-work-log-schema'))`,
    db`CREATE TABLE IF NOT EXISTS work_logs(id BIGSERIAL PRIMARY KEY,task_id INTEGER NOT NULL REFERENCES tasks(id),subtask_id INTEGER REFERENCES subtasks(id),employee_name TEXT NOT NULL,work_date DATE NOT NULL,minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 1440),note TEXT NOT NULL DEFAULT '' CHECK(length(note)<=2000),client_key UUID NOT NULL,request_hash TEXT NOT NULL,version INTEGER NOT NULL DEFAULT 1,voided BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(employee_name,client_key))`,
    db`CREATE INDEX IF NOT EXISTS work_log_task ON work_logs(task_id) WHERE NOT voided`,
    db`CREATE INDEX IF NOT EXISTS work_log_employee_day ON work_logs(employee_name,work_date) WHERE NOT voided`,
    db`CREATE TABLE IF NOT EXISTS work_log_history(id BIGSERIAL PRIMARY KEY,work_log_id BIGINT NOT NULL REFERENCES work_logs(id),employee_name TEXT NOT NULL,previous JSONB,current JSONB NOT NULL,changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
    db`CREATE OR REPLACE FUNCTION validate_work_log_context() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN IF NEW.subtask_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM subtasks WHERE id=NEW.subtask_id AND task_id=NEW.task_id) THEN RAISE EXCEPTION 'Subtask belongs to another work item' USING ERRCODE='23514'; END IF; RETURN NEW; END $$`,
    db`CREATE OR REPLACE TRIGGER work_log_context BEFORE INSERT OR UPDATE OF task_id,subtask_id ON work_logs FOR EACH ROW EXECUTE FUNCTION validate_work_log_context()`,
    db`CREATE OR REPLACE FUNCTION record_work_log_history() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN INSERT INTO work_log_history(work_log_id,employee_name,previous,current) VALUES(NEW.id,NEW.employee_name,CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END,to_jsonb(NEW)); RETURN NEW; END $$`,
    db`CREATE OR REPLACE TRIGGER work_log_audit AFTER INSERT OR UPDATE ON work_logs FOR EACH ROW EXECUTE FUNCTION record_work_log_history()`
  ]);
}
