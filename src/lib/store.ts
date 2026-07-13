import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import type { AuditLog, CleaningRule, CleanupAction, CleanupQuery, RuleFrequency, UndoPayload } from "@/lib/types";

export type AccountRecord = {
  id: string;
  email: string;
  encryptedAccessToken: string;
  encryptedRefreshToken: string | null;
  tokenExpiresAt: Date | null;
};

type AccountRow = {
  id: string;
  email: string;
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  token_expires_at: Date | null;
};

const accountFromRow = (row: AccountRow): AccountRecord => ({
  id: row.id,
  email: row.email,
  encryptedAccessToken: row.encrypted_access_token,
  encryptedRefreshToken: row.encrypted_refresh_token,
  tokenExpiresAt: row.token_expires_at ? new Date(row.token_expires_at) : null
});

export async function upsertAccount(input: {
  email: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string | null;
  tokenExpiresAt: Date | null;
}) {
  const result = await db().query<AccountRow>(
    "INSERT INTO accounts (id, email, encrypted_access_token, encrypted_refresh_token, token_expires_at) " +
      "VALUES ($1, $2, $3, $4, $5) " +
      "ON CONFLICT (email) DO UPDATE SET " +
      "encrypted_access_token = EXCLUDED.encrypted_access_token, " +
      "encrypted_refresh_token = COALESCE(EXCLUDED.encrypted_refresh_token, accounts.encrypted_refresh_token), " +
      "token_expires_at = EXCLUDED.token_expires_at, updated_at = NOW() RETURNING *",
    [randomUUID(), input.email.toLowerCase(), input.encryptedAccessToken, input.encryptedRefreshToken ?? null, input.tokenExpiresAt]
  );
  return accountFromRow(result.rows[0]);
}

export async function updateAccountTokens(input: {
  accountId: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string | null;
  tokenExpiresAt: Date | null;
}) {
  const result = await db().query<AccountRow>(
    "UPDATE accounts SET encrypted_access_token = $2, " +
      "encrypted_refresh_token = COALESCE($3, encrypted_refresh_token), " +
      "token_expires_at = $4, updated_at = NOW() WHERE id = $1 RETURNING *",
    [input.accountId, input.encryptedAccessToken, input.encryptedRefreshToken ?? null, input.tokenExpiresAt]
  );
  if (!result.rows[0]) throw new Error("الحساب المرتبط لم يعد موجودًا.");
  return accountFromRow(result.rows[0]);
}

export async function getAccount(accountId: string) {
  const result = await db().query<AccountRow>("SELECT * FROM accounts WHERE id = $1", [accountId]);
  return result.rows[0] ? accountFromRow(result.rows[0]) : null;
}

export async function createSession(accountId: string) {
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);
  await db().query("INSERT INTO sessions (id, account_id, expires_at) VALUES ($1, $2, $3)", [id, accountId, expiresAt]);
  return { id, expiresAt };
}

export async function getAccountForSession(sessionId: string) {
  const result = await db().query<AccountRow>(
    "SELECT a.* FROM sessions s JOIN accounts a ON a.id = s.account_id " +
      "WHERE s.id = $1 AND s.expires_at > NOW()",
    [sessionId]
  );
  return result.rows[0] ? accountFromRow(result.rows[0]) : null;
}

export async function deleteSession(sessionId: string) {
  await db().query("DELETE FROM sessions WHERE id = $1", [sessionId]);
}

type RuleRow = {
  id: string;
  account_id: string;
  name: string;
  query: CleanupQuery;
  action: CleanupAction;
  frequency: RuleFrequency;
  enabled: boolean;
  last_run_at: Date | null;
  created_at: Date;
};

const ruleFromRow = (row: RuleRow): CleaningRule => ({
  id: row.id,
  accountId: row.account_id,
  name: row.name,
  query: typeof row.query === "string" ? JSON.parse(row.query) : row.query,
  action: row.action,
  frequency: row.frequency,
  enabled: row.enabled,
  lastRunAt: row.last_run_at?.toISOString() ?? null,
  createdAt: row.created_at.toISOString()
});

export async function createRule(input: {
  accountId: string;
  name: string;
  query: CleanupQuery;
  action: CleanupAction;
  frequency: RuleFrequency;
}) {
  const result = await db().query<RuleRow>(
    "INSERT INTO cleaning_rules (id, account_id, name, query, action, frequency) " +
      "VALUES ($1, $2, $3, $4::jsonb, $5, $6) RETURNING *",
    [randomUUID(), input.accountId, input.name, JSON.stringify(input.query), input.action, input.frequency]
  );
  return ruleFromRow(result.rows[0]);
}

export async function getRules(accountId: string) {
  const result = await db().query<RuleRow>(
    "SELECT * FROM cleaning_rules WHERE account_id = $1 ORDER BY created_at DESC",
    [accountId]
  );
  return result.rows.map(ruleFromRow);
}

export async function getRule(accountId: string, ruleId: string) {
  const result = await db().query<RuleRow>(
    "SELECT * FROM cleaning_rules WHERE account_id = $1 AND id = $2",
    [accountId, ruleId]
  );
  return result.rows[0] ? ruleFromRow(result.rows[0]) : null;
}

export async function getDueRules() {
  const result = await db().query<RuleRow>(
    "SELECT * FROM cleaning_rules WHERE enabled = TRUE AND frequency <> 'MANUAL' ORDER BY created_at ASC"
  );
  return result.rows.map(ruleFromRow);
}

export async function toggleRule(accountId: string, ruleId: string, enabled: boolean) {
  const result = await db().query<RuleRow>(
    "UPDATE cleaning_rules SET enabled = $3, updated_at = NOW() " +
      "WHERE id = $1 AND account_id = $2 RETURNING *",
    [ruleId, accountId, enabled]
  );
  return result.rows[0] ? ruleFromRow(result.rows[0]) : null;
}

export async function deleteRule(accountId: string, ruleId: string) {
  const result = await db().query(
    "DELETE FROM cleaning_rules WHERE id = $1 AND account_id = $2 RETURNING id",
    [ruleId, accountId]
  );
  return Boolean(result.rows[0]);
}

export async function markRuleRun(ruleId: string) {
  await db().query("UPDATE cleaning_rules SET last_run_at = NOW(), updated_at = NOW() WHERE id = $1", [ruleId]);
}

type AuditRow = {
  id: string;
  message_id: string;
  thread_id: string | null;
  action: CleanupAction;
  undo_payload: UndoPayload;
  rule_id: string | null;
  undone_at: Date | null;
  created_at: Date;
};

const auditFromRow = (row: AuditRow): AuditLog => ({
  id: row.id,
  messageId: row.message_id,
  threadId: row.thread_id,
  action: row.action,
  undoPayload: typeof row.undo_payload === "string" ? JSON.parse(row.undo_payload) : row.undo_payload,
  ruleId: row.rule_id,
  undoneAt: row.undone_at?.toISOString() ?? null,
  createdAt: row.created_at.toISOString()
});

export async function createAuditLog(input: {
  accountId: string;
  messageId: string;
  threadId: string;
  action: CleanupAction;
  undoPayload: UndoPayload;
  ruleId?: string;
}) {
  const result = await db().query<AuditRow>(
    "INSERT INTO audit_logs (id, account_id, message_id, thread_id, action, undo_payload, rule_id) " +
      "VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7) RETURNING *",
    [randomUUID(), input.accountId, input.messageId, input.threadId, input.action, JSON.stringify(input.undoPayload), input.ruleId ?? null]
  );
  return auditFromRow(result.rows[0]);
}

export async function getProcessedMessageIds(accountId: string, ruleId: string, messageIds: string[]) {
  if (!messageIds.length) return new Set<string>();
  const result = await db().query<{ message_id: string }>(
    "SELECT message_id FROM audit_logs WHERE account_id = $1 AND rule_id = $2 AND message_id = ANY($3::text[])",
    [accountId, ruleId, messageIds]
  );
  return new Set(result.rows.map((row) => row.message_id));
}

export async function getAuditLogs(accountId: string, limit = 12) {
  const result = await db().query<AuditRow>(
    "SELECT id, message_id, thread_id, action, undo_payload, rule_id, undone_at, created_at " +
      "FROM audit_logs WHERE account_id = $1 ORDER BY created_at DESC LIMIT $2",
    [accountId, limit]
  );
  return result.rows.map(auditFromRow);
}

export async function getAuditLog(accountId: string, auditId: string) {
  const result = await db().query<AuditRow>(
    "SELECT id, message_id, thread_id, action, undo_payload, rule_id, undone_at, created_at " +
      "FROM audit_logs WHERE account_id = $1 AND id = $2",
    [accountId, auditId]
  );
  return result.rows[0] ? auditFromRow(result.rows[0]) : null;
}

export async function markAuditUndone(accountId: string, auditId: string) {
  const result = await db().query(
    "UPDATE audit_logs SET undone_at = NOW() " +
      "WHERE id = $1 AND account_id = $2 AND undone_at IS NULL RETURNING id",
    [auditId, accountId]
  );
  return Boolean(result.rows[0]);
}
