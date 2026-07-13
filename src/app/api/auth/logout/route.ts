import { NextRequest } from "next/server";
import { signOut } from "@/lib/auth";
import { apiError } from "@/lib/http";

export async function POST(request: NextRequest) {
  try {
    return await signOut(request);
  } catch (error) {
    return apiError(error);
  }
}
