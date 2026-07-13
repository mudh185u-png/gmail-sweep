import { NextRequest, NextResponse } from "next/server";
import { currentAccount } from "@/lib/auth";
import { apiError, unauthorized } from "@/lib/http";
import { createRule, getRules } from "@/lib/store.runtime";
import { parseAction, parseFrequency, parseQuery } from "@/lib/validation";

export async function GET(request: NextRequest) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    return NextResponse.json({ rules: await getRules(account.id) });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    const body = await request.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 100) throw new Error("اسم القاعدة مطلوب ويجب ألا يتجاوز 100 حرف.");
    const rule = await createRule({
      accountId: account.id,
      name,
      query: parseQuery(body.query),
      action: parseAction(body.action),
      frequency: parseFrequency(body.frequency)
    });
    return NextResponse.json({ rule }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
