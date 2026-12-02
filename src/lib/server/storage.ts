import "server-only";
import { randomUUID } from "node:crypto";
import { PHOTO_BUCKET } from "@/lib/config";
import { badRequest } from "./http";
import { db } from "./supabase";

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/gif": "gif",
};

export const selfiePrefix = (sessionId: string, participantId: string) =>
  `${sessionId}/selfies/${participantId}/`;

export const missionPhotoPrefix = (sessionId: string, participantId: string) =>
  `${sessionId}/missions/${participantId}/`;

export async function createSelfieUpload(sessionId: string, participantId: string, contentType: string) {
  const ext = EXT[contentType];
  if (!ext) throw badRequest("JPG·PNG·WEBP·HEIC 이미지만 올릴 수 있어요.");
  const path = `${selfiePrefix(sessionId, participantId)}${randomUUID()}.${ext}`;
  const { data, error } = await db().storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(`[storage] signed selfie upload: ${error?.message}`);
  return { bucket: PHOTO_BUCKET, path: data.path, token: data.token };
}

export async function createMissionPhotoUpload(sessionId: string, participantId: string, contentType: string) {
  const ext = EXT[contentType];
  if (!ext) throw badRequest("JPG·PNG·WEBP·HEIC 이미지만 올릴 수 있어요.");
  const path = `${missionPhotoPrefix(sessionId, participantId)}${randomUUID()}.${ext}`;
  const { data, error } = await db().storage.from(PHOTO_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw new Error(`[storage] signed mission upload: ${error?.message}`);
  return { bucket: PHOTO_BUCKET, path: data.path, token: data.token };
}

/** 비공개 사진 → 1시간짜리 서명 조회 URL (경로 → URL) */
export async function signPhotoUrls(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => !!p))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  const { data, error } = await db().storage.from(PHOTO_BUCKET).createSignedUrls(unique, 3600);
  if (error) {
    console.error("[storage] sign urls", error.message);
    return out;
  }
  for (const d of data ?? []) if (d.path && d.signedUrl) out.set(d.path, d.signedUrl);
  return out;
}

/** Storage 비공개 사진을 Base64로 다운로드 (Gemini Vision 자동 판정용) */
export async function downloadPhotoBase64(path: string): Promise<{ mimeType: string; data: string } | null> {
  const { data, error } = await db().storage.from(PHOTO_BUCKET).download(path);
  if (error || !data) {
    console.error("[storage] download", path, error?.message);
    return null;
  }
  const buf = Buffer.from(await data.arrayBuffer());
  const mimeType = data.type || (path.endsWith(".png") ? "image/png" : "image/jpeg");
  return { mimeType, data: buf.toString("base64") };
}

/** 세션 리셋 시 Storage의 셀카/미션 사진 일괄 삭제 (P0-2 해결) */
export async function deleteSessionPhotos(sessionId: string, paths: (string | null | undefined)[]): Promise<void> {
  const unique = [...new Set(paths.filter((p): p is string => !!p && p.startsWith(`${sessionId}/`)))];
  if (unique.length === 0) return;
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const { error } = await db().storage.from(PHOTO_BUCKET).remove(chunk);
    if (error) console.error("[storage] remove chunk", error.message);
  }
}
