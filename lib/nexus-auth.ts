import { env } from "cloudflare:workers";
import { cookies } from "next/headers";

const COOKIE_NAME = "nexus_session";
const SESSION_SECONDS = 60 * 60 * 24 * 30;

function requiredSessionSecret() {
  if (!env.NEXUS_SESSION_SECRET) throw new Error("ログイン用の秘密鍵が未設定です");
  return env.NEXUS_SESSION_SECRET;
}

async function signature(payload: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(requiredSessionSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
  return Array.from(signed, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function normalizePassword(value: string) {
  return value.normalize("NFKC").replace(/\s/g, "").replace(/[\u3041-\u3096]/g, (character) =>
    String.fromCharCode(character.charCodeAt(0) + 0x60));
}

function constantTimeEqual(left: string, right: string) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return difference === 0;
}

export function isAcceptedPassword(input: string) {
  const candidate = normalizePassword(input);
  const accepted = [env.NEXUS_LOGIN_PASSWORD, env.NEXUS_LOGIN_PASSWORD_ALT]
    .filter((password): password is string => Boolean(password))
    .map(normalizePassword);
  return accepted.some((password) => constantTimeEqual(candidate, password));
}

export async function createNexusSession() {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = String(expires);
  const token = `${payload}.${await signature(payload)}`;
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    partitioned: true,
    path: "/",
    maxAge: SESSION_SECONDS,
  });
}

export async function hasNexusSession() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return false;
  const [expires, tokenSignature] = token.split(".");
  if (!expires || !tokenSignature || Number(expires) <= Math.floor(Date.now() / 1000)) return false;
  return constantTimeEqual(tokenSignature, await signature(expires));
}

export async function requireNexusSession() {
  if (!await hasNexusSession()) throw new Error("ログインが必要です");
}

export async function clearNexusSession() {
  (await cookies()).delete(COOKIE_NAME);
}

export function safeReturnTo(value: string) {
  if (!value.startsWith("/") || value.startsWith("//")) return "/";
  try {
    const url = new URL(value, "https://nexus.local");
    if (url.origin !== "https://nexus.local" || url.pathname === "/login") return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
