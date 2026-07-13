import { NextRequest, NextResponse } from "next/server";
import { runRule, ruleIsDue } from "@/lib/cleanup";
import { env } from "@/lib/env";
import { apiError } from "@/lib/http";
import { getAccount, getDueRules } from "@/lib/store.runtime";

export async function POST(request: NextRequest) {
  try {
    if (request.headers.get("authorization") !== "Bearer " + env.cronSecret) {
      return NextResponse.json({ error: "غير مصرح." }, { status: 401 });
    }
    const dueRules = (await getDueRules()).filter((rule) => ruleIsDue(rule));
    const runs: Array<{ ruleId: string; completed?: number; error?: string }> = [];
    for (const rule of dueRules) {
      try {
        const account = await getAccount(rule.accountId);
        if (!account) {
          runs.push({ ruleId: rule.id, error: "الحساب لم يعد موجودًا." });
          continue;
        }
        const result = await runRule(account, rule);
        runs.push({ ruleId: rule.id, completed: result.completed });
      } catch (error) {
        runs.push({ ruleId: rule.id, error: error instanceof Error ? error.message : "فشل تشغيل القاعدة." });
      }
    }
    return NextResponse.json({ processedRules: runs.length, runs });
  } catch (error) {
    return apiError(error);
  }
}
