#!/usr/bin/env node
// 테스트용 가짜 Gemini 서버 — scripts/smoke.mjs 의 SMOKE_AI=1 용. 실제 Gemini API 는 호출하지 않습니다.
//
// 사용:
//   node scripts/mock-gemini.mjs                       # 포트 3999 (MOCK_PORT 로 변경)
//   GEMINI_API_KEY=fake GEMINI_BASE_URL=http://localhost:3999 npm run dev   # 앱 서버
//
// 검증하는 것 (어긋나면 400 → 앱은 502 를 반환해 테스트가 실패함):
//   1. x-goog-api-key 헤더가 있다
//   2. JSON 구조화 출력(responseMimeType=application/json)을 요청했다
//   3. 비밀 마니또 질문 프롬프트에 참가자 실명이 들어 있지 않다 (MOCK_FORBIDDEN_NAMES, 기본값은 smoke.mjs 의 이름)
// 유출 시나리오: 질문이 "LEAK" 로 시작하면 🔒 잠긴 키워드를 그대로 답변에 넣어 서버의 유출 차단(leak guard)을 시험한다.
import http from "node:http";

const PORT = Number(process.env.MOCK_PORT ?? 3999);
const FORBIDDEN = (process.env.MOCK_FORBIDDEN_NAMES ?? "가영,나래,다솜,라희,마루").split(",").filter(Boolean);

http
  .createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      let ok = false;
      let answer = "네, 활동적인 취미가 있어요.";
      try {
        const body = JSON.parse(raw);
        const system = body.systemInstruction?.parts?.[0]?.text ?? "";
        const user = body.contents?.[0]?.parts?.[0]?.text ?? "";
        const namesLeaked = FORBIDDEN.some((n) => user.includes(n));
        ok =
          !!req.headers["x-goog-api-key"] &&
          body.generationConfig?.responseMimeType === "application/json" &&
          !(system.includes("비밀 마니또") && namesLeaked);

        const question = user.split("<<<")[1] ?? "";
        const locked = user.match(/: (.+?) 🔒 잠김/);
        if (question.startsWith("LEAK") && locked) answer = `정답은 ${locked[1]} 이에요`;
      } catch {
        ok = false;
      }
      res.writeHead(ok ? 200 : 400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ verdict: "YES", answer }) }] } }],
        }),
      );
    });
  })
  .listen(PORT, () => console.log(`mock gemini listening on :${PORT}`));
