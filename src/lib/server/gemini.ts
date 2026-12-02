import "server-only";
import { env } from "./env";
import { HttpError } from "./http";

const TIMEOUT_MS = 25_000;

type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

/**
 * Gemini generateContent (REST) → JSON 구조화 출력 (텍스트 및 멀티모달 Vision 공용).
 */
export async function generateJson<T>(opts: {
  system: string;
  user: string;
  images?: Array<{ label: string; mimeType: string; data: string }>;
  schema: Record<string, unknown>;
}): Promise<T> {
  const key = env.geminiApiKey;
  if (!key) throw new HttpError(503, "AI 기능이 설정되지 않았어요. 관리자에게 문의하세요.");

  const parts: GeminiPart[] = [];
  if (opts.images?.length) {
    for (const img of opts.images) {
      parts.push({ text: `[이미지: ${img.label}]` });
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
    }
  }
  parts.push({ text: opts.user });

  const model = env.geminiModel;
  const url = `${env.geminiBaseUrl}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: [{ role: "user", parts }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: opts.schema,
        },
      }),
    });
  } catch (e) {
    console.error("[gemini] network", e);
    throw new HttpError(502, "AI가 응답하지 않아요. 잠시 후 다시 시도해 주세요.");
  }

  if (!res.ok) {
    const raw = (await res.text()).slice(0, 500);
    console.error("[gemini]", res.status, model, raw);
    let detail = "";
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } };
      detail = parsed.error?.message?.slice(0, 120) ?? "";
    } catch {
      // ignore
    }
    if (res.status === 429) {
      throw new HttpError(502, "AI 요청이 많아요. 잠시 후 다시 시도해 주세요.");
    }
    throw new HttpError(
      502,
      detail ? `AI 응답 실패 (${res.status}, ${model}): ${detail}` : `AI 응답에 실패했어요. (${res.status})`,
    );
  }

  const data = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    return JSON.parse(text) as T;
  } catch {
    console.error("[gemini] invalid JSON", text.slice(0, 300));
    throw new HttpError(502, "AI 응답을 이해하지 못했어요. 다시 시도해 주세요.");
  }
}
