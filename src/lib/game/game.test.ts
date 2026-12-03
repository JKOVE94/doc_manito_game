import { describe, expect, it } from "vitest";
import {
  GENERAL_QUIZ_BANK,
  HINT_QUESTION_INDICES,
  ITEMS_CATALOG,
  JOSEPH_SCENARIOS,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
  N_ITEM_CODES,
  PHOTO_MISSIONS,
  PROFILE_QUESTIONS,
  R_ITEM_CODES,
  SR_ITEM_CODES,
} from "@/lib/config";
import { personalDeadline } from "./away";
import { getHint, getInitialConsonants } from "./choseong";
import { buildSingleCycle } from "./cycle";
import { leaksLockedKeyword } from "./leak";

describe("buildSingleCycle (최대 15인 단일 순환 매칭)", () => {
  it("4~15명 모두 단일 해밀턴 사이클이고 자기 지목/2-사이클이 없다", () => {
    for (const n of [MIN_PARTICIPANTS, 6, 10, MAX_PARTICIPANTS]) {
      const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
      const links = buildSingleCycle(ids);
      expect(links).toHaveLength(n);

      const nextMap = new Map(links.map((l) => [l.giver, l.receiver]));
      for (const l of links) {
        expect(l.giver).not.toBe(l.receiver);
        expect(nextMap.get(l.receiver)).not.toBe(l.giver); // 2-사이클 금지
      }

      // 1명에서 출발해 정확히 n번 만에 원점 복귀
      const visited = new Set<string>();
      let cur = ids[0]!;
      for (let i = 0; i < n; i++) {
        visited.add(cur);
        cur = nextMap.get(cur)!;
      }
      expect(cur).toBe(ids[0]);
      expect(visited.size).toBe(n);
    }
  });
});

describe("choseong", () => {
  it("한글 초성을 정확히 추출한다", () => {
    expect(getInitialConsonants("김철수")).toBe("ㄱㅊㅅ");
    expect(getInitialConsonants("클라이밍")).toBe("ㅋㄹㅇㅁ");
    expect(getHint("은혜")).toBe("ㅇㅎ");
    expect(getHint("piano")).toBe("p****");
  });
});

describe("away personalDeadline", () => {
  it("자리비움이 없으면 원래 마감 그대로 반환", () => {
    const res = personalDeadline(1000, 61_000, [], 10_000, 600_000);
    expect(res.deadline).toBe(61_000);
    expect(res.graceMs).toBe(0);
  });

  it("미션 오픈 중 자리비움 후 복귀하면 자리비움 시간 + 복귀 버퍼가 더해진다", () => {
    const res = personalDeadline(0, 60_000, [{ startedAt: 10_000, endedAt: 30_000 }], 35_000, 10_000);
    expect(res.deadline).toBe(60_000 + 20_000 + 10_000);
    expect(res.graceMs).toBe(30_000);
  });
});

describe("leak filter", () => {
  it("잠긴 키워드 원문이나 초성 유출을 감지한다", () => {
    expect(leaksLockedKeyword("클라이밍 좋아하시죠", ["클라이밍"])).toBe(true);
    expect(leaksLockedKeyword("활동적인 취미를 좋아해요", ["클라이밍"])).toBe(false);
  });
});

describe("v3 게임 설정 불변식", () => {
  it("프로필은 총 11문항(0=나이대 기본정보, 1~10=가챠 힌트 카드 10문항, 9번=좋아하는 찬양)", () => {
    expect(PROFILE_QUESTIONS).toHaveLength(11);
    expect(PROFILE_QUESTIONS[0]!.isBasicInfo).toBe(true);
    expect(HINT_QUESTION_INDICES).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(PROFILE_QUESTIONS.find((q) => q.index === 9)?.label).toBe("좋아하는 찬양");
  });

  it("15명 × 10문항 = 최대 150장 유한 덱", () => {
    expect(MAX_PARTICIPANTS * HINT_QUESTION_INDICES.length).toBe(150);
  });

  it("사진 미션은 16종 (멀리/단체 타깃 포함 6종 + 간접 섬김·연막 10종)", () => {
    expect(PHOTO_MISSIONS).toHaveLength(16);
    expect(PHOTO_MISSIONS.filter((m) => m.requiresTarget)).toHaveLength(6);
    expect(PHOTO_MISSIONS.filter((m) => !m.requiresTarget)).toHaveLength(10);
  });

  it("성경 테마 아이템은 정확히 20종 (SR 5 + R 5 + N 10)", () => {
    expect(Object.keys(ITEMS_CATALOG)).toHaveLength(20);
    expect(SR_ITEM_CODES).toHaveLength(5);
    expect(R_ITEM_CODES).toHaveLength(5);
    expect(N_ITEM_CODES).toHaveLength(10);
  });

  it("일반 미션 문제 은행의 모든 문제 정답 인덱스가 유효하다", () => {
    expect(GENERAL_QUIZ_BANK.length).toBeGreaterThanOrEqual(30);
    for (const q of GENERAL_QUIZ_BANK) {
      expect(q.answerIndex).toBeGreaterThanOrEqual(0);
      expect(q.answerIndex).toBeLessThan(q.options.length);
    }
  });

  it("요셉의 창고 시나리오 A/B/C 모두 6라운드로 구성된다", () => {
    for (const set of ["A", "B", "C"] as const) {
      expect(JOSEPH_SCENARIOS[set]).toHaveLength(6);
    }
  });
});
