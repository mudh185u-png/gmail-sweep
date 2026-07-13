import { NextRequest, NextResponse } from "next/server";
import { currentAccount } from "@/lib/auth";
import { executeMessages } from "@/lib/cleanup";
import { apiError, unauthorized } from "@/lib/http";
import { parseAction } from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    const body = await request.json();
    if (body.confirmed !== true) {
      return NextResponse.json({ error: "يلزم تأكيد العملية قبل التنفيذ." }, { status: 409 });
    }
    if (!Array.isArray(body.messageIds)) throw new Error("لم يتم اختيار رسائل صالحة.");
    const action = parseAction(body.action);
    const messageIds = body.messageIds.filter((id: unknown) => typeof id === "string");
    const result = await executeMessages({ account, messageIds, action });
    return NextResponse.json(result);
  } catch (error) {
    return apiError(error);
  }
}
