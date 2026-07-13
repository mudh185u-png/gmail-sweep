import type { AuditLog, CleaningRule, CleanupAction, CleanupQuery, RuleFrequency, UndoPayload } from "@/lib/types";

export type AccountRecord = {
  id: string;
  email: string;
  encryptedAccessToken: string;
  encryptedRefreshToken: string | null;
  tokenExpiresAt: Date | null;
};

const storage = process.env.DATABASE_URL
  ? await import("@/lib/store")
  : await import("@/lib/store.local");

export const upsertAccount = (input: { email: string; encryptedAccessToken: string; encryptedRefreshToken?: string | null; tokenExpiresAt: Date | null }) => storage.upsertAccount(input);
export const updateAccountTokens = (input: { accountId: string; encryptedAccessToken: string; encryptedRefreshToken?: string | null; tokenExpiresAt: Date | null }) => storage.updateAccountTokens(input);
export const getAccount = (accountId: string) => storage.getAccount(accountId);
export const createSession = (accountId: string) => storage.createSession(accountId);
export const getAccountForSession = (sessionId: string) => storage.getAccountForSession(sessionId);
export const deleteSession = (sessionId: string) => storage.deleteSession(sessionId);
export const createRule = (input: { accountId: string; name: string; query: CleanupQuery; action: CleanupAction; frequency: RuleFrequency }) => storage.createRule(input);
export const getRules = (accountId: string) => storage.getRules(accountId);
export const getRule = (accountId: string, ruleId: string) => storage.getRule(accountId, ruleId);
export const getDueRules = () => storage.getDueRules();
export const toggleRule = (accountId: string, ruleId: string, enabled: boolean) => storage.toggleRule(accountId, ruleId, enabled);
export const deleteRule = (accountId: string, ruleId: string) => storage.deleteRule(accountId, ruleId);
export const markRuleRun = (ruleId: string) => storage.markRuleRun(ruleId);
export const createAuditLog = (input: { accountId: string; messageId: string; threadId: string; action: CleanupAction; undoPayload: UndoPayload; ruleId?: string }) => storage.createAuditLog(input);
export const getProcessedMessageIds = (accountId: string, ruleId: string, messageIds: string[]) => storage.getProcessedMessageIds(accountId, ruleId, messageIds);
export const getAuditLogs = (accountId: string, limit?: number): Promise<AuditLog[]> => storage.getAuditLogs(accountId, limit);
export const getAuditLog = (accountId: string, auditId: string) => storage.getAuditLog(accountId, auditId);
export const markAuditUndone = (accountId: string, auditId: string) => storage.markAuditUndone(accountId, auditId);

export type { CleaningRule };
