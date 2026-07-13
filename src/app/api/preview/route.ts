import { NextRequest, NextResponse } from "next/server";
import { currentAccount } from "@/lib/auth";
import { previewMessages } from "@/lib/gmail";
import { apiError, unauthorized } from "@/lib/http";
import { parseQuery } from "@/lib/validation";

export async function POST(request: NextRequest) {
  try {
    const account = await currentAccount(request);
    if (!account) return unauthorized();
    const body = await request.json();
    const query = parseQuery(body.query);
    return NextResponse.json(await previewMessages(account, query));
  } catch (error) {
    return apiError(error);
  }
}
