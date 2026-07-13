export const ACTIONS = ["ARCHIVE", "TRASH", "MARK_READ"] as const;
export type CleanupAction = (typeof ACTIONS)[number];

export const RULE_FREQUENCIES = ["MANUAL", "DAILY", "WEEKLY"] as const;
export type RuleFrequency = (typeof RULE_FREQUENCIES)[number];

export const CLEANUP_KINDS = ["PROMOTIONS", "OLD_READ", "LARGE_ATTACHMENTS", "SENDER"] as const;
export type CleanupKind = (typeof CLEANUP_KINDS)[number];

export type CleanupQuery = {
  kind: CleanupKind;
  olderThanDays: number;
  minSizeMb?: number;
  sender?: string;
  limit?: number;
};

export type GmailMessage = {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  date: string;
  sizeEstimate: number;
  labelIds: string[];
  snippet: string;
};

export type UndoPayload = {
  messageId: string;
  previousLabelIds: string[];
};

export type CleaningRule = {
  id: string;
  accountId: string;
  name: string;
  query: CleanupQuery;
  action: CleanupAction;
  frequency: RuleFrequency;
  enabled: boolean;
  lastRunAt: string | null;
  createdAt: string;
};

export type AuditLog = {
  id: string;
  messageId: string;
  threadId: string | null;
  action: CleanupAction;
  undoPayload: UndoPayload;
  ruleId: string | null;
  undoneAt: string | null;
  createdAt: string;
};
