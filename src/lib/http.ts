import { NextResponse } from "next/server";
import { GmailApiError } from "@/lib/gmail";

export function apiError(error: unknown) {
  const message = error instanceof Error ? error.message : "حدث خطأ غير متوقع.";
  const status = error instanceof GmailApiError ? error.status : 400;
  return NextResponse.json({ error: message }, { status });
}

export function unauthorized() {
  return NextResponse.json({ error: "يجب ربط حساب Gmail أولًا." }, { status: 401 });
}
