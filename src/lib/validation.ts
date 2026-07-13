import { ACTIONS, CLEANUP_KINDS, RULE_FREQUENCIES, type CleanupAction, type CleanupQuery, type RuleFrequency } from "@/lib/types";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseQuery(value: unknown): CleanupQuery {
  if (!isRecord(value) || typeof value.kind !== "string" || !CLEANUP_KINDS.includes(value.kind as CleanupQuery["kind"])) {
    throw new Error("نوع التنظيف غير صالح.");
  }
  const olderThanDays = Number(value.olderThanDays);
  if (!Number.isInteger(olderThanDays) || olderThanDays < 1 || olderThanDays > 3650) {
    throw new Error("العمر يجب أن يكون بين يوم و3650 يومًا.");
  }
  const result: CleanupQuery = { kind: value.kind as CleanupQuery["kind"], olderThanDays };
  const limit = value.limit === undefined ? 50 : Number(value.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("الحد الأقصى للرسائل هو 100.");
  result.limit = limit;

  if (result.kind === "LARGE_ATTACHMENTS") {
    const minSizeMb = Number(value.minSizeMb);
    if (!Number.isFinite(minSizeMb) || minSizeMb < 1 || minSizeMb > 1000) {
      throw new Error("حجم المرفق يجب أن يكون بين 1 و1000 ميغابايت.");
    }
    result.minSizeMb = minSizeMb;
  }
  if (result.kind === "SENDER") {
    const sender = typeof value.sender === "string" ? value.sender.trim() : "";
    const emailOrDomain = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$|^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
    if (!sender || sender.length > 254 || !emailOrDomain.test(sender)) throw new Error("أدخل بريد المرسل أو النطاق فقط.");
    result.sender = sender;
  }
  return result;
}

export function parseAction(value: unknown): CleanupAction {
  if (typeof value !== "string" || !ACTIONS.includes(value as CleanupAction)) throw new Error("الإجراء غير صالح.");
  return value as CleanupAction;
}

export function parseFrequency(value: unknown): RuleFrequency {
  if (typeof value !== "string" || !RULE_FREQUENCIES.includes(value as RuleFrequency)) throw new Error("التكرار غير صالح.");
  return value as RuleFrequency;
}
