import { NextRequest, NextResponse } from "next/server";
import { currentAccount } from "@/lib/auth";
import { mailboxStats } from "@/lib/gmail";
import { apiError, unauthorized } from "@/lib/http";
import { getAuditLogs, getRules } from "@/lib/store.runtime";

export async function GET(request: NextRequest) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    const [stats, rules, audits] = await Promise.all([
      mailboxStats(account),
      getRules(account.id),
      getAuditLogs(account.id)
    ]);
    return NextResponse.json({ account: { email: account.email }, stats, rules, audits });
  } catch (error) {
    return apiError(error);
  }
}
