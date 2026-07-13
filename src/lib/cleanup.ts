import { applyAction, getMessage, previewMessages } from "@/lib/gmail";
import { createAuditLog, getProcessedMessageIds, markRuleRun, type AccountRecord } from "@/lib/store.runtime";
import type { CleaningRule, CleanupAction } from "@/lib/types";

export async function executeMessages(input: {
  account: AccountRecord;
  messageIds: string[];
  action: CleanupAction;
  ruleId?: string;
}) {
  const ids = [...new Set(input.messageIds.filter((id) => /^[A-Za-z0-9_-]{8,}$/.test(id)))].slice(0, 100);
  const alreadyProcessed = input.ruleId
    ? await getProcessedMessageIds(input.account.id, input.ruleId, ids)
    : new Set<string>();
  const failures: Array<{ id: string; reason: string }> = [];
  let completed = 0;
  for (const id of ids) {
    if (alreadyProcessed.has(id)) continue;
    try {
      const message = await getMessage(input.account, id);
      const undoPayload = await applyAction(input.account, message, input.action);
      await createAuditLog({
        accountId: input.account.id,
        messageId: message.id,
        threadId: message.threadId,
        action: input.action,
        undoPayload,
        ruleId: input.ruleId
      });
      completed += 1;
    } catch (error) {
      failures.push({ id, reason: error instanceof Error ? error.message : "فشل تنفيذ الإجراء." });
    }
  }
  return { requested: ids.length, completed, failures };
}

export function ruleIsDue(rule: CleaningRule, now = new Date()) {
  if (rule.frequency === "MANUAL") return false;
  if (!rule.lastRunAt) return true;
  const elapsed = now.getTime() - new Date(rule.lastRunAt).getTime();
  const required = rule.frequency === "DAILY" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  return elapsed >= required;
}

export async function runRule(account: AccountRecord, rule: CleaningRule) {
  const preview = await previewMessages(account, rule.query);
  const result = await executeMessages({
    account,
    messageIds: preview.messages.map((message) => message.id),
    action: rule.action,
    ruleId: rule.id
  });
  await markRuleRun(rule.id);
  return result;
}
