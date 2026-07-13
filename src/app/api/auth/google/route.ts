import { beginGoogleOAuth } from "@/lib/auth";
import { apiError } from "@/lib/http";

export async function GET() {
  try {
    return beginGoogleOAuth();
  } catch (error) {
    return apiError(error);
  }
}
