import type { Ctx } from '../common/client.js';
import { sql } from '../db/db.js';

export type EventKind =
  | 'register'
  | 'login'
  | 'login_failed'
  | 'login_passkey'
  | 'mfa_failed'
  | 'new_device'
  | 'logout'
  | 'password_changed'
  | 'password_reset'
  | 'contact_added'
  | 'contact_changed'
  | 'contact_removed'
  | 'mfa_enabled'
  | 'mfa_disabled'
  | 'recovery_regenerated'
  | 'recovery_used'
  | 'passkey_added'
  | 'passkey_removed'
  | 'session_revoked'
  | 'devices_forgotten';

export async function record(userId: number | null, kind: EventKind, ctx: Ctx, detail: Record<string, unknown> = {}) {
  await sql`
    insert into auth_events (user_id, kind, ip, client, user_agent, detail)
    values (${userId}, ${kind}, ${ctx.ip}, ${ctx.client}, ${ctx.ua}, ${sql.json(detail as never)})`;
}
