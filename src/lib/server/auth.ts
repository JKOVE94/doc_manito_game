import "server-only";
import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { badRequest, conflict, forbidden, unauthorized } from "./http";
import { getSessionSecret, getSetting, setSetting } from "./settings";
import { db, must } from "./supabase";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

const PARTICIPANT_COOKIE = "mp_session";
const ADMIN_COOKIE = "mp_admin";
const MAX_AGE_SEC = 60 * 60 * 24 * 7;
const ADMIN_MAX_AGE_SEC = 60 * 60 * 24;
const ADMIN_HASH_KEY = "admin_password_hash";
const ADMIN_FAILS_KEY = "admin_failed_attempts";
const ADMIN_LOCK_KEY = "admin_locked_until";

export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(pin, salt, 32);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPin(pin: string, stored: string): Promise<boolean> {
  const [saltHex, hashHex] = stored.split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(pin, Buffer.from(saltHex, "hex"), expected.length);
  return timingSafeEqual(expected, actual);
}

async function sign(payload: string): Promise<string> {
  return createHmac("sha256", await getSessionSecret()).update(payload).digest("base64url");
}

async function verifySigned(value: string | undefined): Promise<string | null> {
  if (!value) return null;
  const idx = value.lastIndexOf(".");
  if (idx <= 0) return null;
  const payload = value.slice(0, idx);
  const sig = Buffer.from(value.slice(idx + 1));
  const expected = Buffer.from(await sign(payload));
  if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
  return payload;
}

const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge,
});

export async function setParticipantCookie(participantId: string) {
  const payload = `p:${participantId}`;
  (await cookies()).set(PARTICIPANT_COOKIE, `${payload}.${await sign(payload)}`, cookieOptions(MAX_AGE_SEC));
}

export async function clearParticipantCookie() {
  (await cookies()).delete(PARTICIPANT_COOKIE);
}

export async function optionalParticipantId(): Promise<string | null> {
  const payload = await verifySigned((await cookies()).get(PARTICIPANT_COOKIE)?.value);
  if (!payload?.startsWith("p:")) return null;
  return payload.slice(2);
}

export async function requireParticipantId(): Promise<string> {
  const id = await optionalParticipantId();
  if (!id) throw unauthorized();
  return id;
}

// ---------------------------------------------------------------- 관리자
type AdminCredential = { kind: "db"; hash: string } | { kind: "env"; password: string } | { kind: "none" };

async function adminCredential(): Promise<AdminCredential> {
  const hash = await getSetting(ADMIN_HASH_KEY);
  if (hash) return { kind: "db", hash };
  const env = process.env.ADMIN_PASSWORD?.trim();
  return env ? { kind: "env", password: env } : { kind: "none" };
}

function credentialVersion(c: AdminCredential): string {
  const basis = c.kind === "db" ? c.hash : c.kind === "env" ? `env:${c.password}` : "none";
  return createHash("sha256").update(basis).digest("base64url").slice(0, 12);
}

async function checkAgainst(c: AdminCredential, input: string): Promise<boolean> {
  if (c.kind === "db") return verifyPin(input, c.hash);
  if (c.kind === "env") {
    const a = createHmac("sha256", "cmp").update(input).digest();
    const b = createHmac("sha256", "cmp").update(c.password).digest();
    return timingSafeEqual(a, b);
  }
  return false;
}

export async function adminNeedsSetup(): Promise<boolean> {
  return (await adminCredential()).kind === "none";
}

async function issueAdminCookie(c: AdminCredential) {
  const payload = `admin:${Date.now() + ADMIN_MAX_AGE_SEC * 1000}:${credentialVersion(c)}`;
  (await cookies()).set(ADMIN_COOKIE, `${payload}.${await sign(payload)}`, cookieOptions(ADMIN_MAX_AGE_SEC));
}

function validateNewPassword(pw: string) {
  if (pw.length < 4 || pw.length > 100) throw badRequest("비밀번호는 4~100자로 정해 주세요.");
}

export async function adminLogin(input: string): Promise<void> {
  const lockStr = await getSetting(ADMIN_LOCK_KEY);
  if (lockStr && Number(lockStr) > Date.now()) {
    const remainMin = Math.ceil((Number(lockStr) - Date.now()) / 60_000);
    throw unauthorized(`로그인 시도가 너무 많아요. ${remainMin}분 후 다시 시도해 주세요.`);
  }
  const c = await adminCredential();
  if (c.kind === "none") throw conflict("관리자 비밀번호가 아직 없어요. 먼저 비밀번호를 만들어 주세요.");
  if (!(await checkAgainst(c, input))) {
    const fails = Number((await getSetting(ADMIN_FAILS_KEY)) ?? "0") + 1;
    if (fails >= 5) {
      await setSetting(ADMIN_FAILS_KEY, "0");
      await setSetting(ADMIN_LOCK_KEY, String(Date.now() + 5 * 60_000));
      throw unauthorized("비밀번호를 5번 틀려 5분간 잠겼어요.");
    }
    await setSetting(ADMIN_FAILS_KEY, String(fails));
    throw unauthorized(`비밀번호가 올바르지 않아요. (${fails}/5)`);
  }
  await setSetting(ADMIN_FAILS_KEY, "0");
  await setSetting(ADMIN_LOCK_KEY, "0");
  await issueAdminCookie(c);
}

export async function adminSetup(password: string): Promise<void> {
  validateNewPassword(password);
  if (!(await adminNeedsSetup())) throw conflict("이미 관리자 비밀번호가 설정되어 있어요. 로그인해 주세요.");
  await setSetting(ADMIN_HASH_KEY, await hashPin(password));
  await issueAdminCookie(await adminCredential());
}

export async function adminChangePassword(current: string, next: string): Promise<void> {
  await requireAdmin();
  validateNewPassword(next);
  if (!(await checkAgainst(await adminCredential(), current))) throw unauthorized("현재 비밀번호가 올바르지 않아요.");
  await setSetting(ADMIN_HASH_KEY, await hashPin(next));
  await issueAdminCookie(await adminCredential());
}

export async function clearAdminCookie() {
  (await cookies()).delete(ADMIN_COOKIE);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const payload = await verifySigned((await cookies()).get(ADMIN_COOKIE)?.value);
  const [tag, exp, ver] = payload?.split(":") ?? [];
  if (tag !== "admin" || !(Number(exp) > Date.now())) return false;
  return ver === credentialVersion(await adminCredential());
}

export async function requireAdmin(): Promise<void> {
  if (!(await isAdminAuthenticated())) {
    throw unauthorized("관리자 로그인이 필요합니다.");
  }
}

/** 진행자(`is_host = true`) 또는 관리자만 허용 (스포일러 없는 현장 진행 API용) */
export async function requireHostOrAdmin(): Promise<{ actor: "ADMIN" | "HOST"; participantId: string | null }> {
  if (await isAdminAuthenticated()) {
    return { actor: "ADMIN", participantId: null };
  }
  const pid = await optionalParticipantId();
  if (!pid) throw unauthorized("진행자 또는 관리자 로그인이 필요합니다.");
  const row = must(
    await db().from("participants").select("id, is_host").eq("id", pid).maybeSingle(),
    "check host role",
  ) as { id: string; is_host: boolean } | null;
  if (!row?.is_host) throw forbidden("진행자 권한이 없어요.");
  return { actor: "HOST", participantId: row.id };
}
