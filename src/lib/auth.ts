import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { cookieOptions, env } from "@/lib/env";
import { decrypt, encrypt, secureRandom, sign, verifySignature } from "@/lib/crypto";
import { createSession, deleteSession, getAccountForSession, upsertAccount, type AccountRecord } from "@/lib/store.runtime";

const SESSION_COOKIE = "gmail_sweep_session";
const OAUTH_STATE_COOKIE = "gmail_sweep_oauth_state";
const OAUTH_VERIFIER_COOKIE = "gmail_sweep_oauth_verifier";
const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.modify";

export class AuthError extends Error {}

function redirectUri() {
  return new URL("/api/auth/google/callback", env.appOrigin).toString();
}

export function beginGoogleOAuth() {
  const state = secureRandom();
  const verifier = secureRandom(64);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.gmailClientId,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: GMAIL_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256"
  }).toString();
  const response = NextResponse.redirect(url);
  response.cookies.set(OAUTH_STATE_COOKIE, sign(state), { ...cookieOptions, maxAge: 600 });
  response.cookies.set(OAUTH_VERIFIER_COOKIE, encrypt(verifier), { ...cookieOptions, maxAge: 600 });
  return response;
}

async function exchangeCode(code: string, verifier: string) {
  let response: Response;
  try {
    response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.gmailClientId,
        client_secret: env.gmailClientSecret,
        redirect_uri: redirectUri(),
        grant_type: "authorization_code",
        code_verifier: verifier
      }),
      cache: "no-store"
    });
  } catch {
    throw new AuthError("\u0644\u0627 \u064a\u0645\u0643\u0646 \u0644\u0644\u062e\u0627\u062f\u0645 \u0627\u0644\u0645\u062d\u0644\u064a \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u0640 Google. \u0627\u0646\u0634\u0631 \u0627\u0644\u0645\u0648\u0642\u0639 \u0639\u0644\u0649 \u062e\u0627\u062f\u0645 \u0645\u062a\u0635\u0644 \u0628\u0627\u0644\u0625\u0646\u062a\u0631\u0646\u062a \u062b\u0645 \u0623\u0639\u062f \u0631\u0628\u0637 Gmail.");
  }
  const body = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!response.ok || !body.access_token) throw new AuthError(body.error_description ?? "تعذر ربط حساب Google.");
  return body;
}

async function getGoogleEmail(accessToken: string) {
  let response: Response;
  try {
    response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
      headers: { authorization: "Bearer " + accessToken },
      cache: "no-store"
    });
  } catch {
    throw new AuthError("\u062a\u0639\u0630\u0631 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u062e\u062f\u0645\u0629 Gmail \u0645\u0646 \u0647\u0630\u0627 \u0627\u0644\u062e\u0627\u062f\u0645.");
  }
  const body = (await response.json()) as { emailAddress?: string; error?: { message?: string } };
  if (!response.ok || !body.emailAddress) throw new AuthError(body.error?.message ?? "تعذر قراءة حساب Gmail.");
  return body.emailAddress;
}

export async function completeGoogleOAuth(request: NextRequest) {
  const failure = request.nextUrl.searchParams.get("error");
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = verifySignature(request.cookies.get(OAUTH_STATE_COOKIE)?.value);
  const encryptedVerifier = request.cookies.get(OAUTH_VERIFIER_COOKIE)?.value;
  if (failure) throw new AuthError("تم إلغاء منح صلاحية Gmail.");
  if (!code || !state || !expectedState || state !== expectedState || !encryptedVerifier) {
    throw new AuthError("انتهت جلسة الربط أو لم تكن صالحة. أعد المحاولة.");
  }
  const token = await exchangeCode(code, decrypt(encryptedVerifier));
  const accessToken = token.access_token;
  if (!accessToken) throw new AuthError("تعذر الحصول على رمز Gmail.");
  const email = await getGoogleEmail(accessToken);
  const account = await upsertAccount({
    email,
    encryptedAccessToken: encrypt(accessToken),
    encryptedRefreshToken: token.refresh_token ? encrypt(token.refresh_token) : null,
    tokenExpiresAt: token.expires_in ? new Date(Date.now() + token.expires_in * 1000) : null
  });
  const session = await createSession(account.id);
  const response = NextResponse.redirect(new URL("/", env.appOrigin));
  response.cookies.set(SESSION_COOKIE, sign(session.id), { ...cookieOptions, expires: session.expiresAt });
  response.cookies.set(OAUTH_STATE_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  response.cookies.set(OAUTH_VERIFIER_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return response;
}

export async function currentAccount(request: NextRequest): Promise<AccountRecord | null> {
  const sessionId = verifySignature(request.cookies.get(SESSION_COOKIE)?.value);
  if (!sessionId) return null;
  return getAccountForSession(sessionId);
}

export async function signOut(request: NextRequest) {
  const sessionId = verifySignature(request.cookies.get(SESSION_COOKIE)?.value);
  if (sessionId) await deleteSession(sessionId);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return response;
}
