"use client";

import { api } from "./api";
import { getBrowserSupabase } from "./supabase-browser";

const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.78;

async function compressImage(file: File, maxEdge = MAX_EDGE): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", JPEG_QUALITY));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

async function uploadToEndpoint(file: File, endpoint: string, maxEdge = MAX_EDGE): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("이미지 파일만 올릴 수 있어요.");
  const blob = await compressImage(file, maxEdge);
  const contentType = blob.type || file.type || "image/jpeg";
  const { bucket, path, token } = await api<{ bucket: string; path: string; token: string }>(endpoint, {
    contentType,
  });
  const supabase = getBrowserSupabase();
  if (!supabase) throw new Error("업로드 설정이 없어요. 관리자에게 문의하세요.");
  const { error } = await supabase.storage.from(bucket).uploadToSignedUrl(path, token, blob, { contentType });
  if (error) throw new Error(`사진 업로드에 실패했어요: ${error.message}`);
  return path;
}

export function uploadSelfiePhoto(file: File): Promise<string> {
  return uploadToEndpoint(file, "/api/me/selfie/upload-url", 800);
}

export function uploadMissionPhoto(file: File): Promise<string> {
  return uploadToEndpoint(file, "/api/me/photo-mission/upload-url", MAX_EDGE);
}
