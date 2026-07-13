import { NextRequest, NextResponse } from "next/server";
import { currentAccount } from "@/lib/auth";
import { runRule } from "@/lib/cleanup";
import { apiError, unauthorized } from "@/lib/http";
import { getRule } from "@/lib/store.runtime";

export async function POST(request: NextRequest, context: { params: Promise<{ ruleId: string }> }) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    const { ruleId } = await context.params;
    const rule = await getRule(account.id, ruleId);
    if (!rule) return NextResponse.json({ error: "لم تُعثر القاعدة." }, { status: 404 });
    const result = await runRule(account, rule);
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error);
  }
}
