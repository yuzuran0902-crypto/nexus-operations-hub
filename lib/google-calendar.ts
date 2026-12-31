import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { googleConnections } from "@/db/schema";
import { GoogleCalendarError, type GoogleCalendarProblem } from "@/lib/google-calendar-errors";

const GOOGLE_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const DEFAULT_REDIRECT_URI = "https://nexus-operations-hub.laborobo.chatgpt.site/api/google/callback";

type GoogleEventResult = {
  id: string;
  htmlLink: string;
  hangoutLink?: string;
};

type GoogleEventInput = {
  title: string;
  description?: string;
  start: string;
  allDay?: boolean;
  createMeet?: boolean;
  colorId?: string;
};

function required(name: "GOOGLE_CLIENT_ID" | "GOOGLE_CLIENT_SECRET" | "GOOGLE_TOKEN_ENCRYPTION_KEY") {
  const result = env[name];
  if (!result) throw new GoogleCalendarError("configuration");
  return result;
}

function redirectUri() {
  return env.GOOGLE_REDIRECT_URI || DEFAULT_REDIRECT_URI;
}

function bytesToBase64(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function encryptionKey() {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(required("GOOGLE_TOKEN_ENCRYPTION_KEY")));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptToken(token: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(), new TextEncoder().encode(token));
  return { encryptedRefreshToken: bytesToBase64(new Uint8Array(encrypted)), tokenIv: bytesToBase64(iv) };
}

async function decryptToken(encryptedRefreshToken: string, tokenIv: string) {
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64ToBytes(tokenIv) },
    await encryptionKey(),
    base64ToBytes(encryptedRefreshToken),
  );
  return new TextDecoder().decode(decrypted);
}

async function stateSignature(payload: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(required("GOOGLE_TOKEN_ENCRYPTION_KEY")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return bytesToBase64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export async function createOAuthState() {
  const payload = `${Date.now()}.${crypto.randomUUID()}`;
  return `${payload}.${await stateSignature(payload)}`;
}

export async function verifyOAuthState(state: string) {
  const parts = state.split(".");
  if (parts.length !== 3) return false;
  const payload = `${parts[0]}.${parts[1]}`;
  if (Date.now() - Number(parts[0]) > 10 * 60 * 1000) return false;
  return parts[2] === await stateSignature(payload);
}

export async function googleAuthorizationUrl() {
  const params = new URLSearchParams({
    client_id: required("GOOGLE_CLIENT_ID"),
    redirect_uri: redirectUri(),
    response_type: "code",
    access_type: "offline",
    prompt: "select_account consent",
    scope: GOOGLE_SCOPE,
    state: await createOAuthState(),
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

async function googleFetch(url: string, options: RequestInit = {}) {
  try {
    return await fetch(url, { ...options, signal: AbortSignal.timeout(7000) });
  } catch {
    throw new GoogleCalendarError("unavailable");
  }
}

function calendarProblem(status: number, existingEvent = false): GoogleCalendarProblem {
  if (status === 401) return "reconnect";
  if (status === 403) return "permission";
  if (status === 429 || status >= 500) return "unavailable";
  if (existingEvent && (status === 404 || status === 410)) return "missing-event";
  return "event-error";
}

export async function connectGoogleAccount(code: string) {
  const response = await googleFetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: required("GOOGLE_CLIENT_ID"),
      client_secret: required("GOOGLE_CLIENT_SECRET"),
      redirect_uri: redirectUri(),
      grant_type: "authorization_code",
    }),
  });
  const token = await response.json<{ refresh_token?: string; scope?: string }>().catch(() => null);
  if (!response.ok) throw new GoogleCalendarError(response.status >= 500 || response.status === 429 ? "unavailable" : "configuration");
  if (token?.scope && !token.scope.split(" ").includes(GOOGLE_SCOPE)) throw new GoogleCalendarError("permission");
  if (!token?.refresh_token) throw new GoogleCalendarError("reconnect");
  const encrypted = await encryptToken(token.refresh_token);
  const now = new Date().toISOString();
  await getDb().insert(googleConnections).values({ id: 1, ...encrypted, connectedAt: now, updatedAt: now })
    .onConflictDoUpdate({ target: googleConnections.id, set: { ...encrypted, updatedAt: now } });
}

async function accessToken() {
  const connection = await getDb().select().from(googleConnections).where(eq(googleConnections.id, 1)).get();
  if (!connection) throw new GoogleCalendarError("reconnect");
  const clientId = required("GOOGLE_CLIENT_ID");
  const clientSecret = required("GOOGLE_CLIENT_SECRET");
  const refreshToken = await decryptToken(connection.encryptedRefreshToken, connection.tokenIv).catch((error: unknown) => {
    if (error instanceof GoogleCalendarError) throw error;
    throw new GoogleCalendarError("reconnect");
  });
  const response = await googleFetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const token = await response.json<{ access_token?: string; error?: string }>().catch(() => null);
  if (!response.ok || !token?.access_token) {
    if (token?.error === "invalid_grant") throw new GoogleCalendarError("reconnect");
    if (token?.error === "invalid_client" || token?.error === "unauthorized_client") throw new GoogleCalendarError("configuration");
    throw new GoogleCalendarError("unavailable");
  }
  return token.access_token;
}

export async function checkGoogleCalendarConnection(): Promise<GoogleCalendarProblem | null> {
  try {
    const token = await accessToken();
    const response = await googleFetch("https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1&fields=kind", {
      headers: { Authorization: `Bearer ${token}` },
    });
    await response.body?.cancel();
    return response.ok ? null : calendarProblem(response.status);
  } catch (error) {
    return error instanceof GoogleCalendarError ? error.problem : "unavailable";
  }
}

function googleEventBody(input: GoogleEventInput, update = false) {
  const body: Record<string, unknown> = {
    summary: input.title,
    description: input.description || "NEXUS Operations Hubから登録",
    ...(input.colorId ? { colorId: input.colorId } : {}),
  };
  if (input.allDay) {
    const start = new Date(`${input.start}T00:00:00Z`);
    if (!Number.isFinite(start.getTime())) throw new GoogleCalendarError("event-error");
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    body.start = { date: input.start };
    body.end = { date: end.toISOString().slice(0, 10) };
  } else {
    const start = new Date(`${input.start}+09:00`);
    if (!Number.isFinite(start.getTime())) throw new GoogleCalendarError("event-error");
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    body.start = { dateTime: start.toISOString(), timeZone: "Asia/Tokyo" };
    body.end = { dateTime: end.toISOString(), timeZone: "Asia/Tokyo" };
  }
  if (input.createMeet) {
    body.conferenceData = { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } };
  } else if (update) {
    body.conferenceData = null;
  }
  return body;
}

export async function createGoogleCalendarEvent(input: GoogleEventInput): Promise<GoogleEventResult> {
  const body = googleEventBody(input);
  const params = new URLSearchParams({ conferenceDataVersion: input.createMeet ? "1" : "0", sendUpdates: "none" });
  const response = await googleFetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${params}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new GoogleCalendarError(calendarProblem(response.status));
  return response.json<GoogleEventResult>();
}

export async function updateGoogleCalendarEvent(eventId: string, input: GoogleEventInput): Promise<GoogleEventResult> {
  const params = new URLSearchParams({ conferenceDataVersion: "1", sendUpdates: "none" });
  const response = await googleFetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?${params}`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(googleEventBody(input, true)),
  });
  if (!response.ok) throw new GoogleCalendarError(calendarProblem(response.status, true));
  return response.json<GoogleEventResult>();
}

export async function deleteGoogleCalendarEvent(eventId: string) {
  const params = new URLSearchParams({ sendUpdates: "none" });
  const response = await googleFetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?${params}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${await accessToken()}` },
  });
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    throw new GoogleCalendarError(calendarProblem(response.status, true));
  }
}
