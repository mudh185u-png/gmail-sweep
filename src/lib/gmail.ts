import { decrypt, encrypt } from "@/lib/crypto";
import { env } from "@/lib/env";
import { updateAccountTokens, type AccountRecord } from "@/lib/store.runtime";
import type { CleanupAction, CleanupQuery, GmailMessage, UndoPayload } from "@/lib/types";

const GMAIL_API = "https://gmail.googleapis.com/gmail/v1";

type GmailError = { error?: { message?: string; status?: string } };
type TokenResponse = { access_token?: string; expires_in?: number; error_description?: string };
type GmailHeader = { name: string; value: string };
type RawMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  sizeEstimate?: number;
  payload?: { headers?: GmailHeader[] };
};

export class GmailApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function refreshToken(account: AccountRecord) {
  if (!account.encryptedRefreshToken) {
    throw new GmailApiError("انتهت جلسة Gmail. أعد ربط الحساب لمنح صلاحية جديدة.", 401);
  }
  let response: Response;
  try {
    response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env.gmailClientId,
        client_secret: env.gmailClientSecret,
        refresh_token: decrypt(account.encryptedRefreshToken),
        grant_type: "refresh_token"
      }),
      cache: "no-store"
    });
  } catch {
    throw new GmailApiError("\u062a\u0639\u0630\u0631 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u062e\u062f\u0645\u0629 Google. \u0623\u0639\u062f \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629 \u0628\u0639\u062f \u0642\u0644\u064a\u0644.", 503);
  }
  const body = (await response.json()) as TokenResponse;
  if (!response.ok || !body.access_token) {
    throw new GmailApiError(body.error_description ?? "تعذر تجديد صلاحية Gmail.", response.status);
  }
  return updateAccountTokens({
    accountId: account.id,
    encryptedAccessToken: encrypt(body.access_token),
    tokenExpiresAt: body.expires_in ? new Date(Date.now() + body.expires_in * 1000) : null
  });
}

async function activeAccount(account: AccountRecord, forceRefresh = false) {
  const expiresSoon = account.tokenExpiresAt && account.tokenExpiresAt.getTime() < Date.now() + 60_000;
  return forceRefresh || expiresSoon ? refreshToken(account) : account;
}

async function rawRequest(account: AccountRecord, path: string, init: RequestInit = {}) {
  const token = decrypt(account.encryptedAccessToken);
  try {
    return await fetch(GMAIL_API + path, {
      ...init,
      headers: {
        authorization: "Bearer " + token,
        ...(init.headers ?? {})
      },
      cache: "no-store"
    });
  } catch {
    throw new GmailApiError("\u062a\u0639\u0630\u0631 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u062e\u062f\u0645\u0629 Gmail. \u062a\u062d\u0642\u0642 \u0645\u0646 \u0627\u0644\u0627\u062a\u0635\u0627\u0644 \u0628\u0627\u0644\u0625\u0646\u062a\u0631\u0646\u062a \u062b\u0645 \u0623\u0639\u062f \u0627\u0644\u0645\u062d\u0627\u0648\u0644\u0629.", 503);
  }
}

async function gmailRequest<T>(account: AccountRecord, path: string, init: RequestInit = {}): Promise<T> {
  let usableAccount = await activeAccount(account);
  let response = await rawRequest(usableAccount, path, init);
  if (response.status === 401 && usableAccount.encryptedRefreshToken) {
    usableAccount = await activeAccount(usableAccount, true);
    response = await rawRequest(usableAccount, path, init);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as GmailError;
    throw new GmailApiError(body.error?.message ?? "فشل طلب Gmail.", response.status);
  }
  return (await response.json()) as T;
}

function header(message: RawMessage, name: string) {
  return message.payload?.headers?.find((entry) => entry.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

function toMessage(message: RawMessage): GmailMessage {
  return {
    id: message.id,
    threadId: message.threadId,
    from: header(message, "From") || "مرسل غير معروف",
    subject: header(message, "Subject") || "(بلا عنوان)",
    date: message.internalDate ? new Date(Number(message.internalDate)).toISOString() : new Date().toISOString(),
    sizeEstimate: message.sizeEstimate ?? 0,
    labelIds: message.labelIds ?? [],
    snippet: message.snippet ?? ""
  };
}

export function gmailQuery(query: CleanupQuery) {
  const older = "older_than:" + query.olderThanDays + "d";
  if (query.kind === "PROMOTIONS") return "category:promotions " + older;
  if (query.kind === "OLD_READ") return older + " -is:unread -is:starred";
  if (query.kind === "LARGE_ATTACHMENTS") return "has:attachment larger:" + query.minSizeMb + "M " + older;
  return "from:" + query.sender + " " + older;
}

export async function getMessage(account: AccountRecord, messageId: string) {
  const params = new URLSearchParams({ format: "metadata" });
  ["From", "Subject"].forEach((headerName) => params.append("metadataHeaders", headerName));
  const message = await gmailRequest<RawMessage>(
    account,
    "/users/me/messages/" + encodeURIComponent(messageId) + "?" + params.toString()
  );
  return toMessage(message);
}

export async function previewMessages(account: AccountRecord, query: CleanupQuery) {
  const params = new URLSearchParams({
    q: gmailQuery(query),
    maxResults: String(query.limit ?? 50)
  });
  const list = await gmailRequest<{ messages?: Array<{ id: string }>; resultSizeEstimate?: number }>(
    account,
    "/users/me/messages?" + params.toString()
  );
  const ids = list.messages?.map((message) => message.id) ?? [];
  const results = await Promise.allSettled(ids.map((id) => getMessage(account, id)));
  const messages = results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
  return { messages, resultSizeEstimate: list.resultSizeEstimate ?? messages.length, gmailSearch: gmailQuery(query) };
}

export async function mailboxStats(account: AccountRecord) {
  const [profile, labels] = await Promise.all([
    gmailRequest<{ messagesTotal?: number; threadsTotal?: number }> (account, "/users/me/profile"),
    gmailRequest<{ labels?: Array<{ id: string; messagesTotal?: number; messagesUnread?: number }> }>(account, "/users/me/labels")
  ]);
  const inbox = labels.labels?.find((label) => label.id === "INBOX");
  const trash = labels.labels?.find((label) => label.id === "TRASH");
  return {
    totalMessages: profile.messagesTotal ?? 0,
    totalThreads: profile.threadsTotal ?? 0,
    inboxMessages: inbox?.messagesTotal ?? 0,
    unreadMessages: inbox?.messagesUnread ?? 0,
    trashMessages: trash?.messagesTotal ?? 0
  };
}

async function modify(account: AccountRecord, messageId: string, body: { addLabelIds?: string[]; removeLabelIds?: string[] }) {
  return gmailRequest<RawMessage>(account, "/users/me/messages/" + encodeURIComponent(messageId) + "/modify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

export async function applyAction(account: AccountRecord, message: GmailMessage, action: CleanupAction): Promise<UndoPayload> {
  if (action === "ARCHIVE") {
    await modify(account, message.id, { removeLabelIds: ["INBOX"] });
  } else if (action === "MARK_READ") {
    await modify(account, message.id, { removeLabelIds: ["UNREAD"] });
  } else if (action === "TRASH") {
    await gmailRequest<RawMessage>(account, "/users/me/messages/" + encodeURIComponent(message.id) + "/trash", { method: "POST" });
  }
  return { messageId: message.id, previousLabelIds: message.labelIds };
}

export async function undoAction(account: AccountRecord, action: CleanupAction, undo: UndoPayload) {
  if (action === "TRASH") {
    await gmailRequest<RawMessage>(account, "/users/me/messages/" + encodeURIComponent(undo.messageId) + "/untrash", { method: "POST" });
  }
  if (action === "ARCHIVE" && undo.previousLabelIds.includes("INBOX")) {
    await modify(account, undo.messageId, { addLabelIds: ["INBOX"] });
  }
  if (action === "MARK_READ" && undo.previousLabelIds.includes("UNREAD")) {
    await modify(account, undo.messageId, { addLabelIds: ["UNREAD"] });
  }
}
