import { env } from "cloudflare:workers";
import { asc, eq, or } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/db";
import { members } from "@/db/schema";

const COOKIE_NAME = "nexus_session";
const FIRST_PARTY_COOKIE_NAME = "nexus_session_first_party";
const SESSION_SECONDS = 60 * 60 * 24 * 30;

const STANDALONE_OPERATOR_NAME = "おじさんず";

export async function getNexusOperatorNames() {
  const rows = await getDb()
    .select({ name: members.name, category: members.category, status: members.status })
    .from(members)
    .where(or(eq(members.category, "準運営"), eq(members.name, STANDALONE_OPERATOR_NAME)))
    .orderBy(asc(members.id));
  const names = new Set(
    rows
      .filter((member) => member.category === "準運営" && member.status !== "活動終了")
      .map((member) => member.name),
  );
  // プロフィールを持たない既存のログイン名。登録された場合は区分と活動状態に従う。
  if (!rows.some((member) => member.name === STANDALONE_OPERATOR_NAME)) {
    names.add(STANDALONE_OPERATOR_NAME);
  }
  return [...names];
}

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

function isAcceptedPassword(input: string) {
  const candidate = normalizePassword(input);
  const accepted = [env.NEXUS_LOGIN_PASSWORD, env.NEXUS_LOGIN_PASSWORD_ALT]
    .filter((password): password is string => Boolean(password))
    .map(normalizePassword);
  return accepted.some((password) => constantTimeEqual(candidate, password));
}

function encodeName(name: string) {
  const bytes = new TextEncoder().encode(name);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function decodeName(value: string) {
  try {
    const padded = value.replaceAll("-", "+").replaceAll("_", "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
    const binary = atob(padded);
    return new TextDecoder().decode(Uint8Array.from(binary, (character) => character.charCodeAt(0)));
  } catch {
    return null;
  }
}

export async function signInNexus(name: string, password: string) {
  if (!isAcceptedPassword(password) || !(await getNexusOperatorNames()).includes(name)) return false;
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const payload = `${expires}.${encodeName(name)}`;
  const token = `${payload}.${await signature(payload)}`;
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    partitioned: true,
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  cookieStore.set(FIRST_PARTY_COOKIE_NAME, token, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return true;
}

export async function getNexusSessionName() {
  const cookieStore = await cookies();
  const token = cookieStore.get(FIRST_PARTY_COOKIE_NAME)?.value ?? cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const [expires, encodedName, tokenSignature] = token.split(".");
  if (!expires || !encodedName || !tokenSignature || Number(expires) <= Math.floor(Date.now() / 1000)) return null;
  const payload = `${expires}.${encodedName}`;
  if (!constantTimeEqual(tokenSignature, await signature(payload))) return null;
  const name = decodeName(encodedName);
  return name && (await getNexusOperatorNames()).includes(name) ? name : null;
}

export async function hasNexusSession() {
  return Boolean(await getNexusSessionName());
}

export async function requireNexusSession() {
  const name = await getNexusSessionName();
  if (!name) throw new Error("ログインが必要です");
  return name;
}

export async function clearNexusSession() {
  const cookieStore = await cookies();
  const expired = new Date(0);

  // Cookie削除時も作成時と同じ属性を指定する。特にPartitioned Cookieは
  // 属性なしのdeleteではSafariのホーム画面・iframe表示に残ることがある。
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    partitioned: true,
    path: "/",
    maxAge: 0,
    expires: expired,
  });
  cookieStore.set(FIRST_PARTY_COOKIE_NAME, "", {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    expires: expired,
  });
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
