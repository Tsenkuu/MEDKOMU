import { randomUUID } from 'node:crypto';
import { run } from './db.js';
import { redact } from './security.js';
export async function log(category: string, level: string, message: string) {
  await run('INSERT INTO system_logs(id,category,level,message) VALUES (?,?,?,?)', [
    randomUUID(),
    category,
    level,
    redact(message).slice(0, 4000),
  ]);
}
export async function audit(userId: string | null, action: string, id: string | null = null) {
  await run('INSERT INTO audit_logs(id,user_id,action,entity_id) VALUES (?,?,?,?)', [
    randomUUID(),
    userId,
    action,
    id,
  ]);
}
