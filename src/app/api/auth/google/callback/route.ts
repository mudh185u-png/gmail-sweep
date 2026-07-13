import { NextRequest, NextResponse } from "next/server";
import { completeGoogleOAuth } from "@/lib/auth";
import { env } from "@/lib/env";

export async function GET(request: NextRequest) {
  try {
    return await completeGoogleOAuth(request);
  } catch (error) {
    const url = new URL("/", env.appOrigin);
    url.searchParams.set("error", error instanceof Error ? error.message : "فشل ربط الحساب.");
    return NextResponse.redirect(url);
  }
}
