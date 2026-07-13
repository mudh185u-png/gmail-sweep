import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { AuditLog, CleaningRule, CleanupAction, CleanupQuery, RuleFrequency, UndoPayload } from "@/lib/types";

export type AccountRecord = {
  id: string;
  email: string;
  encryptedAccessToken: string;
  encryptedRefreshToken: string | null;
  tokenExpiresAt: Date | null;
};

type LocalAudit = AuditLog & { accountId: string };

type LocalData = {
  accounts: AccountRecord[];
  sessions: { id: string; accountId: string; expiresAt: string }[];
  rules: CleaningRule[];
  audits: LocalAudit[];
};

const file = path.join(process.cwd(), ".data", "gmail-sweep.local.json");
const empty = (): LocalData => ({ accounts: [], sessions: [], rules: [], audits: [] });

async function load(): Promise<LocalData> {
  try {
    const raw = JSON.parse(await readFile(file, "utf8")) as LocalData;
    raw.accounts = raw.accounts.map((account) => ({ ...account, tokenExpiresAt: account.tokenExpiresAt ? new Date(account.tokenExpiresAt) : null }));
    return raw;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return empty();
    throw error;
  }
}

async function save(data: LocalData) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  await writeFile(temporary, JSON.stringify(data), "utf8");
  await rename(temporary, file);
}

export async function upsertAccount(input: { email: string; encryptedAccessToken: string; encryptedRefreshToken?: string | null; tokenExpiresAt: Date | null }) {
  const data = await load();
  const email = input.email.toLowerCase();
  const current = data.accounts.find((account) => account.email === email);
  const account: AccountRecord = current
    ? { ...current, encryptedAccessToken: input.encryptedAccessToken, encryptedRefreshToken: input.encryptedRefreshToken ?? current.encryptedRefreshToken, tokenExpiresAt: input.tokenExpiresAt }
    : { id: randomUUID(), email, encryptedAccessToken: input.encryptedAccessToken, encryptedRefreshToken: input.encryptedRefreshToken ?? null, tokenExpiresAt: input.tokenExpiresAt };
  if (current) Object.assign(current, account); else data.accounts.push(account);
  await save(data);
  return account;
}

export async function updateAccountTokens(input: { accountId: string; encryptedAccessToken: string; encryptedRefreshToken?: string | null; tokenExpiresAt: Date | null }) {
  const data = await load();
  const account = data.accounts.find((item) => item.id === input.accountId);
  if (!account) throw new Error("الحساب المرتبط لم يعد موجودًا.");
  account.encryptedAccessToken = input.encryptedAccessToken;
  account.encryptedRefreshToken = input.encryptedRefreshToken ?? account.encryptedRefreshToken;
  account.tokenExpiresAt = input.tokenExpiresAt;
  await save(data);
  return account;
}

export async function getAccount(accountId: string) {
  return (await load()).accounts.find((account) => account.id === accountId) ?? null;
}

export async function createSession(accountId: string) {
  const data = await load();
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);
  data.sessions.push({ id, accountId, expiresAt: expiresAt.toISOString() });
  await save(data);
  return { id, expiresAt };
}

export async function getAccountForSession(sessionId: string) {
  const data = await load();
  const session = data.sessions.find((item) => item.id === sessionId && new Date(item.expiresAt) > new Date());
  return session ? data.accounts.find((account) => account.id === session.accountId) ?? null : null;
}

export async function deleteSession(sessionId: string) {
  const data = await load();
  data.sessions = data.sessions.filter((session) => session.id !== sessionId);
  await save(data);
}

export async function createRule(input: { accountId: string; name: string; query: CleanupQuery; action: CleanupAction; frequency: RuleFrequency }) {
  const data = await load();
  const rule: CleaningRule = { id: randomUUID(), accountId: input.accountId, name: input.name, query: input.query, action: input.action, frequency: input.frequency, enabled: true, lastRunAt: null, createdAt: new Date().toISOString() };
  data.rules.push(rule);
  await save(data);
  return rule;
}

export async function getRules(accountId: string) {
  return (await load()).rules.filter((rule) => rule.accountId === accountId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getRule(accountId: string, ruleId: string) {
  return (await load()).rules.find((rule) => rule.accountId === accountId && rule.id === ruleId) ?? null;
}

export async function getDueRules() {
  return (await load()).rules.filter((rule) => rule.enabled && rule.frequency !== "MANUAL").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function toggleRule(accountId: string, ruleId: string, enabled: boolean) {
  const data = await load();
  const rule = data.rules.find((item) => item.accountId === accountId && item.id === ruleId);
  if (rule) rule.enabled = enabled;
  await save(data);
  return rule ?? null;
}

export async function deleteRule(accountId: string, ruleId: string) {
  const data = await load();
  const before = data.rules.length;
  data.rules = data.rules.filter((rule) => rule.accountId !== accountId || rule.id !== ruleId);
  await save(data);
  return before !== data.rules.length;
}

export async function markRuleRun(ruleId: string) {
  const data = await load();
  const rule = data.rules.find((item) => item.id === ruleId);
  if (rule) rule.lastRunAt = new Date().toISOString();
  await save(data);
}

export async function createAuditLog(input: { accountId: string; messageId: string; threadId: string; action: CleanupAction; undoPayload: UndoPayload; ruleId?: string }) {
  const data = await load();
  const audit: LocalAudit = { id: randomUUID(), accountId: input.accountId, messageId: input.messageId, threadId: input.threadId, action: input.action, undoPayload: input.undoPayload, ruleId: input.ruleId ?? null, undoneAt: null, createdAt: new Date().toISOString() };
  data.audits.push(audit);
  await save(data);
  return audit;
}

export async function getProcessedMessageIds(accountId: string, ruleId: string, messageIds: string[]) {
  const ids = new Set(messageIds);
  return new Set((await load()).audits.filter((audit) => audit.accountId === accountId && audit.ruleId === ruleId && ids.has(audit.messageId)).map((audit) => audit.messageId));
}

export async function getAuditLogs(accountId: string, limit = 12) {
  return (await load()).audits.filter((audit) => audit.accountId === accountId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
}

export async function getAuditLog(accountId: string, auditId: string) {
  return (await load()).audits.find((audit) => audit.accountId === accountId && audit.id === auditId) ?? null;
}

export async function markAuditUndone(accountId: string, auditId: string) {
  const data = await load();
  const audit = data.audits.find((item) => item.accountId === accountId && item.id === auditId && item.undoneAt === null);
  if (!audit) return false;
  audit.undoneAt = new Date().toISOString();
  await save(data);
  return true;
}
