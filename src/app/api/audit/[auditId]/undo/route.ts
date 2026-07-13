import { NextRequest, NextResponse } from "next/server";
import { currentAccount } from "@/lib/auth";
import { undoAction } from "@/lib/gmail";
import { apiError, unauthorized } from "@/lib/http";
import { getAuditLog, markAuditUndone } from "@/lib/store.runtime";

export async function POST(request: NextRequest, context: { params: Promise<{ auditId: string }> }) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    const { auditId } = await context.params;
    const log = await getAuditLog(account.id, auditId);
    if (!log) return NextResponse.json({ error: "لم تُعثر العملية." }, { status: 404 });
    if (log.undoneAt) return NextResponse.json({ error: "تم استرجاع هذه العملية مسبقًا." }, { status: 409 });
    await undoAction(account, log.action, log.undoPayload);
    await markAuditUndone(account.id, auditId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
