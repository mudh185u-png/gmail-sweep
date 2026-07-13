import { NextRequest, NextResponse } from "next/server";
import { currentAccount } from "@/lib/auth";
import { apiError, unauthorized } from "@/lib/http";
import { deleteRule, toggleRule } from "@/lib/store.runtime";

export async function PATCH(request: NextRequest, context: { params: Promise<{ ruleId: string }> }) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    const body = await request.json();
    if (typeof body.enabled !== "boolean") throw new Error("حالة القاعدة غير صالحة.");
    const { ruleId } = await context.params;
    const rule = await toggleRule(account.id, ruleId, body.enabled);
    if (!rule) return NextResponse.json({ error: "لم تُعثر القاعدة." }, { status: 404 });
    return NextResponse.json({ rule });
  } catch (error) {
    return apiError(error);
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ ruleId: string }> }) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    const { ruleId } = await context.params;
    const deleted = await deleteRule(account.id, ruleId);
    if (!deleted) return NextResponse.json({ error: "لم تُعثر القاعدة." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
