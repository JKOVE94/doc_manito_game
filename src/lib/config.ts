import type { ItemCode, ItemDef, JsResource, PhotoMissionDef, ProfileQuestionDef } from "@/lib/types";

/** 참가 인원 범위 (최소 4명 ~ 최대 30명) */
export const MIN_PARTICIPANTS = 4;
export const MAX_PARTICIPANTS = 30;

/** 사진 Storage 버킷 (Supabase 비공개 버킷) */
export const PHOTO_BUCKET = "party-photos";

/** 꼬리잡기 해금 조건: 기본 3개 + (팀원 수 - 1), 최대 6개 (+ 아이템 보정) */
export const CAPTURE_REQUIRED_HINTS = 3;
export const CAPTURE_MAX_REQUIRED_HINTS = 6;

/** 꼬리잡기 성공 시 양도 비율 (50% 유지 양도, 나머지 50%는 공용 덱으로 반납) */
export const CAPTURE_KEEP_RATIO = 0.5;

/** 꼬리잡기 성공 후 연쇄 검거 방지 숨고르기 쿨타임(분) */
export const CAPTURE_SUCCESS_COOLDOWN_MIN = 3;

/** 꼬리잡기 오답 선형 쿨타임 증가 단위(분): 1 → 2 → 3 → 4 → 5... */
export const CAPTURE_BASE_COOLDOWN_MIN = 1;

/** AI 질문 기본 쿨타임(초) & 즉시 통과권 기본값 & 모델 설정 */
export const AI_COOLDOWN_SEC = 120;
export const AI_BASE_CREDITS = 1;
export const AI_MAX_QUESTION_LENGTH = 120;
export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash";

/** 자리비움 복귀 버퍼(분) */
export const AWAY_RETURN_BUFFER_MIN = 10;

/** 일반 미션 (상식·성경 OX/객관식) 출제 간격(분) & 제한 시간(초) */
export const QUIZ_FIRST_DELAY_MIN: [number, number] = [2, 5];
export const QUIZ_INTERVAL_MIN: [number, number] = [4, 7];
export const QUIZ_ANSWER_SEC = 120;

/** 특수 사진 미션 출제 간격(분): 쉬는시간엔 집중 오픈, 일반 시간엔 완만 오픈 */
export const PHOTO_MISSION_BREAK_INTERVAL_MIN: [number, number] = [3, 6];
export const PHOTO_MISSION_NORMAL_INTERVAL_MIN: [number, number] = [12, 18];
export const PHOTO_MISSION_DURATION_MIN = 20;

/** 나이대 선택지 (목사님 포함 → 30대 이상 통일, 가챠 덱 제외 · AI 범위 답변 전용) */
export const AGE_OPTIONS = ["20대 초반", "20대 중반", "20대 후반", "30대 이상"] as const;

/**
 * 사전 입력 프로필 총 11문항:
 * - index 0: 기본정보 (나이대 — 150장 힌트 덱 제외, AI 모호·범위형 답변 전용)
 * - index 1~10: 가챠 힌트 카드 10문항 (15명 × 10 = 150장 유한 덱)
 */
export const PROFILE_QUESTIONS: ProfileQuestionDef[] = [
  {
    index: 0,
    label: "나이대 (기본정보 · 힌트 카드 미포함)",
    placeholder: "나이대를 선택하세요",
    isBasicInfo: true,
    options: AGE_OPTIONS,
  },
  { index: 1, label: "좋아하는 계절 / 여행 스타일", placeholder: "예: 가을 · 계획형 휴양 / 즉흥 액티비티" },
  { index: 2, label: "MBTI 또는 내 성격 한 줄", placeholder: "예: ENFP, 낯가리지만 친해지면 말 많음" },
  { index: 3, label: "대표적인 취미 / 여가 활동", placeholder: "예: 클라이밍, 카페 투어, 넷플릭스" },
  { index: 4, label: "좋아하는 음식 / 최애 음료", placeholder: "예: 아이스 아메리카노, 마라탕, 회" },
  { index: 5, label: "최근 가장 빠져 있는 관심사", placeholder: "예: 러닝, 베이킹, 특정 드라마/게임" },
  { index: 6, label: "스트레스 해소법 / 힐링 방법", placeholder: "예: 산책, 잠자기, 맛있는 거 먹기" },
  { index: 7, label: "나만의 특기 / 달란트", placeholder: "예: 요리, 사진 찍기, 기타, 운전" },
  { index: 8, label: "외모·패션·소지품 특징", placeholder: "예: 안경 착용, 무채색 옷, 키링 달린 가방" },
  { index: 9, label: "좋아하는 찬양", placeholder: "예: 나의 가장 낮은 마음, 꽃들도, 은혜" },
  { index: 10, label: "남들이 잘 모르는 나만의 TMI", placeholder: "예: 민트초코 극호, 왼손잡이, 고양이 집사" },
];

export const HINT_QUESTION_INDICES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/**
 * 사진 미션 풀 (16종 — 개인별 랜덤 배정, 정체 노출 최소화 + 마니또 섬김 + Gemini Vision 친화 판정)
 * - 6종: 간접 섬김 & 멀리서 응원 (타깃 가까이 안 가도 OK! 물건·쪽지·먼 거리 촬영)
 * - 4종: 다인원 단체 위장 (타깃 포함 4인+ 단체/배경 셀카)
 * - 6종: 임의의 사람 / 전원 기록 연막 (타깃 무관)
 */
export const PHOTO_MISSIONS: PhotoMissionDef[] = [
  // 1) 간접 섬김 & 멀리서 응원 (6종 — 정체 노출 최소화!)
  {
    code: "CARE_GROUP_4_NATURAL",
    title: "4명 이상 자연스럽게 한 컷",
    description: "4명 이상이 함께 찍는 평범한 단체 사진! 그 안에 내가 섬기는 친구를 자연스럽게 섞어서 찍어보세요.",
    requiresTarget: true,
    aiCriteria: "4명 이상의 사람들이 함께 즐겁게 찍힌 단체 사진이면 너그럽게 통과시켜 주세요.",
  },
  {
    code: "CARE_SNACK_PREP",
    title: "몰래 간식·음료 챙기기",
    description: "내가 섬기는 친구가 좋아하는 간식이나 음료를 챙겨 건네기 전(또는 자리에 두며) 인증샷을 남겨주세요!",
    requiresTarget: false,
    aiCriteria: "간식, 음료, 컵, 또는 작은 선물이 담긴 실제 현장 사진인지 확인하세요.",
  },
  {
    code: "CARE_FAR_CANDID",
    title: "멀리서 몰래 응원 컷",
    description: "들키지 않게 멀리서(옆모습·뒷모습·단체 속 OK) 내가 섬기는 친구가 담긴 자연스러운 순간을 찍어주세요!",
    requiresTarget: true,
    aiCriteria: "멀리서 찍었거나 옆모습/뒷모습이어도 좋습니다. 기준 인물 B와 비슷한 복장·헤어이거나 모임 현장의 자연스러운 인물 사진이면 너그럽게 통과시켜 주세요.",
  },
  {
    code: "CARE_BG_SELFIE",
    title: "배경 셀카 위장샷",
    description: "내 셀카를 찍는 척하며 먼 배경에 내가 섬기는 친구가 살짝 나오게 찍어보세요!",
    requiresTarget: true,
    aiCriteria: "앞쪽에 사람이 셀카를 찍고 있고 배경에 다른 사람(들)이 자연스럽게 함께 찍혀 있으면 너그럽게 통과시켜 주세요.",
  },
  {
    code: "CARE_PRAYER_PLACE",
    title: "축복의 한 컷",
    description: "내가 섬기는 친구를 위해 잠시 기도한 뒤, 현장의 따뜻한 공간이나 소품을 사진으로 남겨주세요.",
    requiresTarget: false,
    aiCriteria: "빈 화면이 아닌, 모임 공간·소품·손·풍경 등이 담긴 실제 사진인지 확인하세요.",
  },
  {
    code: "CARE_SECRET_HELPER",
    title: "티 안 나게 섬기기",
    description: "자리 정리, 물 떠다주기, 쓰레기 치우기 등 작은 섬김을 실천하고 그 흔적을 사진으로 인증하세요!",
    requiresTarget: false,
    aiCriteria: "테이블, 컵, 물, 정리된 공간 등 현장에서 찍은 실제 일상 사진이면 너그럽게 통과시켜 주세요.",
  },
  // 2) 다인원 단체 위장 (4종 — 여럿이 함께 찍어 정체 위장!)
  {
    code: "TARGET_GROUP_4",
    title: "우리 조(?) 단체샷",
    description: "내가 섬기는 친구를 포함해 4명 이상이 함께 웃으며 찍은 단체 사진!",
    requiresTarget: true,
    aiCriteria: "3~4명 이상의 사람들이 함께 즐겁게 찍힌 단체 사진이면 너그럽게 통과시켜 주세요.",
  },
  {
    code: "TARGET_CHEERS",
    title: "다 같이 건배 컷",
    description: "내가 섬기는 친구를 포함해 3명 이상이 음료·컵을 들고 건배하는 순간!",
    requiresTarget: true,
    aiCriteria: "여러 명이 컵이나 음료를 들고 건배하거나 함께 있는 사진이면 너그럽게 통과시켜 주세요.",
  },
  {
    code: "TARGET_V_RELAY",
    title: "단체 브이(V) 릴레이",
    description: "내가 섬기는 친구를 포함해 3명 이상이 함께 브이(V) 포즈로 찰칵!",
    requiresTarget: true,
    aiCriteria: "여러 명이 브이(V) 포즈를 취하고 있는 사진이면 너그럽게 통과시켜 주세요.",
  },
  {
    code: "TARGET_HEART",
    title: "단체 손하트 챌린지",
    description: "내가 섬기는 친구를 포함해 3명 이상이 함께 손하트 포즈!",
    requiresTarget: true,
    aiCriteria: "여러 명이 하트(손하트/큰 하트) 포즈를 취하고 있는 사진이면 너그럽게 통과시켜 주세요.",
  },
  // 3) 임의의 사람 / 전원 기록 연막 (6종 — 타깃 무관)
  {
    code: "DECOY_ANY_3",
    title: "아무나 3명과 셀카",
    description: "누구든 OK! 나를 포함해 임의의 3명 이상이 함께 환하게 찍은 셀카.",
    requiresTarget: false,
    aiCriteria: "3명 이상이 함께 찍힌 즐거운 사진인지 확인하세요.",
  },
  {
    code: "DECOY_BEST_SMILE",
    title: "오늘의 베스트 미소",
    description: "본인이 가장 환하게 웃고 있는 셀카를 남겨주세요!",
    requiresTarget: false,
    aiCriteria: "사람이 웃고 있는 셀카 사진인지 확인하세요.",
  },
  {
    code: "DECOY_FOOD_RECORD",
    title: "오늘의 간식·음료 기록",
    description: "지금 즐기고 있는 음식 또는 음료와 함께 인증샷!",
    requiresTarget: false,
    aiCriteria: "음식 또는 음료가 담긴 실제 사진인지 확인하세요.",
  },
  {
    code: "DECOY_COLOR_ITEM",
    title: "포인트 색깔 찾기",
    description: "현장에서 눈에 띄는 컬러 소품을 들고 아무나 1명과 함께 찰칵!",
    requiresTarget: false,
    aiCriteria: "사람이나 소품이 담긴 실제 현장 사진인지 확인하세요.",
  },
  {
    code: "DECOY_HIGH_FIVE",
    title: "아무나 하이파이브!",
    description: "임의의 참가자 1명과 하이파이브 또는 주먹 인사하는 순간을 찍어주세요!",
    requiresTarget: false,
    aiCriteria: "두 사람 이상이 손을 맞대거나 주먹 인사, 함께 포즈를 취한 사진인지 확인하세요.",
  },
  {
    code: "DECOY_VIBE_SHOT",
    title: "오늘의 분위기 컷",
    description: "모임 현장의 즐거운 분위기가 담긴 단체 또는 공간 사진을 기록해 주세요!",
    requiresTarget: false,
    aiCriteria: "빈 화면이나 가짜 이미지가 아닌, 모임 현장의 분위기나 사람들이 담긴 실제 사진인지 확인하세요.",
  },
];

/** 성경 테마 아이템 20종 카탈로그 (SR 5[각 1개 한정] + R 5[각 3개] + N 10[각 5개]) */
export const ITEMS_CATALOG: Record<ItemCode, ItemDef> = {
  // SR (5종 — 미니게임 우승 보상 전용, 각 1개 한정!)
  ANOINTING_SR: {
    code: "ANOINTING_SR",
    grade: "SR",
    emoji: "🕊️",
    name: "기름부음 받기 (상급)",
    category: "방어",
    description: "10~20분 사이 랜덤 시간 동안 꼬리잡기(지목) 완전 면역!",
    maxStock: 1,
  },
  LAMP_LIGHT: {
    code: "LAMP_LIGHT",
    grade: "SR",
    emoji: "🔦",
    name: "등불 켜기",
    category: "용의자 소거",
    description: "나를 섬기는 비밀 마니또가 아닌 무고한 참가자를 인원 비례(5인 1명 · 10인 2명 · 15인 3명)로 즉시 소거해 줍니다!",
    maxStock: 1,
  },
  SOLOMON_WISDOM: {
    code: "SOLOMON_WISDOM",
    grade: "SR",
    emoji: "👑",
    name: "솔로몬의 지혜",
    category: "결정타",
    description: "나를 섬기는 비밀 마니또의 이름 초성 중 랜덤 1글자 공개!",
    maxStock: 1,
  },
  RED_SEA_STEAL: {
    code: "RED_SEA_STEAL",
    grade: "SR",
    emoji: "🌊",
    name: "홍해 가르기",
    category: "역탈취 방어",
    description: "다른 참가자가 보유한 내 정보 힌트 카드를 최대 2장 강제 회수해 내 손에 은폐합니다! (내 타깃 팀 우선 회수)",
    maxStock: 1,
  },
  BABYLON_SHUFFLE: {
    code: "BABYLON_SHUFFLE",
    grade: "SR",
    emoji: "🗼",
    name: "바벨론의 혼란",
    category: "전체 셔플",
    description: "모든 참가자가 보유한 힌트 카드를 전부 섞어 기존 보유 장수대로 무작위 재분배!",
    maxStock: 1,
  },

  // R (5종 — 일반/고급 가챠 희귀 등장, 각 3개)
  ANOINTING_R: {
    code: "ANOINTING_R",
    grade: "R",
    emoji: "🕊️",
    name: "작은 기름부음 (하급)",
    category: "방어",
    description: "1~8분 사이 랜덤 시간 동안 꼬리잡기(지목) 면역!",
    maxStock: 3,
  },
  GIDEON_300: {
    code: "GIDEON_300",
    grade: "R",
    emoji: "⚡",
    name: "기드온의 300용사",
    category: "조건 완화",
    description: "내 꼬리잡기 필요 힌트 수 -1개 (기본 3개 → 2개만으로 지목 가능!).",
    maxStock: 3,
  },
  NEHEMIAH_WALL: {
    code: "NEHEMIAH_WALL",
    grade: "R",
    emoji: "🧱",
    name: "느헤미야의 성벽",
    category: "조건 강화",
    description: "지정한 1명(또는 나를 쫓는 타깃)의 꼬리잡기 필요 힌트 수 +1~2개 랜덤 증가!",
    maxStock: 3,
    needsTarget: true,
  },
  PILLAR_OF_CLOUD: {
    code: "PILLAR_OF_CLOUD",
    grade: "R",
    emoji: "☁️",
    name: "구름기둥",
    category: "위장",
    description: "10분간 유저 리스트의 내 힌트 배지 및 타깃 화면의 내 노출도 숨김.",
    maxStock: 3,
  },
  FIVE_LOAVES: {
    code: "FIVE_LOAVES",
    grade: "R",
    emoji: "🍞",
    name: "오병이어",
    category: "증식",
    description: "일반 보상 선택권(힌트 1장 또는 일반 아이템) 2개를 즉시 생성!",
    maxStock: 3,
  },

  // N (10종 — 일반 가챠 일반 등장, 각 5개)
  MANNA_QUAIL: {
    code: "MANNA_QUAIL",
    grade: "N",
    emoji: "📜",
    name: "만나와 메추라기",
    category: "AI",
    description: "AI 질문 쿨타임 즉시 통과권 +1 (쿨타임 중에도 기다리지 않고 바로 질문 가능!).",
    maxStock: 5,
  },
  TALENT_BONUS: {
    code: "TALENT_BONUS",
    grade: "N",
    emoji: "🎟️",
    name: "달란트 보너스",
    category: "가챠",
    description: "일반 보상 선택권 1개 즉시 추가 지급!",
    maxStock: 5,
  },
  DAVID_SLING: {
    code: "DAVID_SLING",
    grade: "N",
    emoji: "🪨",
    name: "다윗의 물맷돌",
    category: "페널티 초기화",
    description: "현재 걸린 꼬리잡기 쿨타임 즉시 해제 + 누적 오답 페널티(1→2→3분…)를 0회로 완전 초기화!",
    maxStock: 5,
  },
  PILLAR_OF_FIRE: {
    code: "PILLAR_OF_FIRE",
    grade: "N",
    emoji: "🔥",
    name: "불기둥",
    category: "감지",
    description: "10분간 내 비밀 마니또가 현재 기름부음(면역) 상태인지 실시간 감지.",
    maxStock: 5,
  },
  JERICHO_TRUMPET: {
    code: "JERICHO_TRUMPET",
    grade: "N",
    emoji: "📯",
    name: "여리고 나팔",
    category: "견제",
    description: "지정한 참가자 1명의 오답 쿨타임 +5분 추가 (대기 중이면 다음 오답 시 적용).",
    maxStock: 5,
    needsTarget: true,
  },
  SCOUT_RADAR: {
    code: "SCOUT_RADAR",
    grade: "N",
    emoji: "👁️",
    name: "정탐꾼 파견",
    category: "레이더",
    description: "현재 내 마니또 힌트를 가장 많이 보유한 참가자 1명을 즉시 알림.",
    maxStock: 5,
  },
  SMALL_LAMP: {
    code: "SMALL_LAMP",
    grade: "N",
    emoji: "🕯️",
    name: "작은 등잔",
    category: "추리",
    description: "내 비밀 마니또의 미공개 문항 1개의 '글자 수'와 '첫 글자 초성' 엿보기.",
    maxStock: 5,
  },
  MUSTARD_SHIELD: {
    code: "MUSTARD_SHIELD",
    grade: "N",
    emoji: "🛡️",
    name: "겨자씨 방패",
    category: "은신",
    description: "다음 1회 꼬리잡기 실패 시 내 마니또에게 가는 오답 알림 차단.",
    maxStock: 5,
  },
  SALT_LIGHT_REROLL: {
    code: "SALT_LIGHT_REROLL",
    grade: "N",
    emoji: "🧂",
    name: "빛과 소금",
    category: "리롤",
    description: "내 힌트 카드 1장을 공용 덱으로 반납하고 새 랜덤 힌트 카드 1장 재추첨.",
    maxStock: 5,
    needsReturnCard: true,
  },
  BLESSING_TRUMPET: {
    code: "BLESSING_TRUMPET",
    grade: "N",
    emoji: "🎺",
    name: "축복의 나팔",
    category: "부스터",
    description: "15분간 다음에 통과하는 미션 보상에 일반 보상 선택권 +1 추가 지급.",
    maxStock: 5,
  },
};

export const SR_ITEM_CODES: ItemCode[] = Object.values(ITEMS_CATALOG)
  .filter((i) => i.grade === "SR")
  .map((i) => i.code);
export const R_ITEM_CODES: ItemCode[] = Object.values(ITEMS_CATALOG)
  .filter((i) => i.grade === "R")
  .map((i) => i.code);
export const N_ITEM_CODES: ItemCode[] = Object.values(ITEMS_CATALOG)
  .filter((i) => i.grade === "N")
  .map((i) => i.code);

/** 일반 미션 문제 은행 (상식 + 성경 지식 OX / 객관식 36문항) */
export interface GeneralQuizTemplate {
  key: string;
  category: "COMMON" | "BIBLE";
  kind: "OX" | "CHOICE";
  question: string;
  options: string[];
  answerIndex: number;
}

export const GENERAL_QUIZ_BANK: GeneralQuizTemplate[] = [
  // 성경 OX (10)
  { key: "b_ox_1", category: "BIBLE", kind: "OX", question: "노아의 방주에 탄 사람은 노아 가족 총 8명이다.", options: ["O", "X"], answerIndex: 0 },
  { key: "b_ox_2", category: "BIBLE", kind: "OX", question: "요셉은 야곱의 12아들 중 막내(12번째) 아들이다.", options: ["O", "X"], answerIndex: 1 },
  { key: "b_ox_3", category: "BIBLE", kind: "OX", question: "다윗이 골리앗을 물리칠 때 시냇가에서 고른 돌은 5개였다.", options: ["O", "X"], answerIndex: 0 },
  { key: "b_ox_4", category: "BIBLE", kind: "OX", question: "모세가 홍해를 가른 뒤 이스라엘 백성은 광야에서 40년을 지냈다.", options: ["O", "X"], answerIndex: 0 },
  { key: "b_ox_5", category: "BIBLE", kind: "OX", question: "신약성경의 복음서는 마태·마가·누가·베드로복음 총 4권이다.", options: ["O", "X"], answerIndex: 1 },
  { key: "b_ox_6", category: "BIBLE", kind: "OX", question: "오병이어의 기적에서 보리떡은 5개, 물고기는 2마리였다.", options: ["O", "X"], answerIndex: 0 },
  { key: "b_ox_7", category: "BIBLE", kind: "OX", question: "성경 전체는 구약 39권, 신약 27권으로 총 66권이다.", options: ["O", "X"], answerIndex: 0 },
  { key: "b_ox_8", category: "BIBLE", kind: "OX", question: "기드온과 함께 미디안과 싸운 최종 용사는 300명이었다.", options: ["O", "X"], answerIndex: 0 },
  { key: "b_ox_9", category: "BIBLE", kind: "OX", question: "삼손의 힘의 근원은 머리카락이 아니라 오른팔에 있었다.", options: ["O", "X"], answerIndex: 1 },
  { key: "b_ox_10", category: "BIBLE", kind: "OX", question: "예수님의 첫 번째 기적은 가나 혼인 잔치에서 물을 포도주로 바꾼 것이다.", options: ["O", "X"], answerIndex: 0 },
  // 성경 객관식 (10)
  { key: "b_ch_1", category: "BIBLE", kind: "CHOICE", question: "창세기에서 요셉이 해석한 바로의 꿈은 몇 년의 풍년과 기근이었을까?", options: ["3년", "5년", "7년", "10년"], answerIndex: 2 },
  { key: "b_ch_2", category: "BIBLE", kind: "CHOICE", question: "성경에서 가장 긴 장(176절)이 포함된 책은?", options: ["창세기", "시편", "이사야", "요한계시록"], answerIndex: 1 },
  { key: "b_ch_3", category: "BIBLE", kind: "CHOICE", question: "사자굴에 던져졌으나 하나님이 지키신 인물은?", options: ["다니엘", "요나", "엘리야", "사무엘"], answerIndex: 0 },
  { key: "b_ch_4", category: "BIBLE", kind: "CHOICE", question: "큰 물고기 뱃속에서 3일 밤낮을 보낸 선지자는?", options: ["예레미야", "요나", "에스겔", "호세아"], answerIndex: 1 },
  { key: "b_ch_5", category: "BIBLE", kind: "CHOICE", question: "예루살렘 성벽을 52일 만에 재건한 인물은?", options: ["에스라", "느헤미야", "여호수아", "솔로몬"], answerIndex: 1 },
  { key: "b_ch_6", category: "BIBLE", kind: "CHOICE", question: "고린도전서 13장 '사랑장'에서 믿음, 소망, 사랑 중 제일은?", options: ["믿음", "소망", "사랑", "온유"], answerIndex: 2 },
  { key: "b_ch_7", category: "BIBLE", kind: "CHOICE", question: "여리고 성을 무너뜨릴 때 일곱째 날에는 성을 몇 바퀴 돌았을까?", options: ["1바퀴", "3바퀴", "7바퀴", "12바퀴"], answerIndex: 2 },
  { key: "b_ch_8", category: "BIBLE", kind: "CHOICE", question: "구약에서 지혜의 왕으로 불리는 다윗의 아들은?", options: ["압살롬", "솔로몬", "르호보암", "요나단"], answerIndex: 1 },
  { key: "b_ch_9", category: "BIBLE", kind: "CHOICE", question: "예수님을 보기 위해 돌무화과나무에 올라간 세리장은?", options: ["마태", "삭개오", "니고데모", "바디매오"], answerIndex: 1 },
  { key: "b_ch_10", category: "BIBLE", kind: "CHOICE", question: "성령의 9가지 열매가 기록된 신약 성경은?", options: ["로마서", "갈라디아서", "에베소서", "빌립보서"], answerIndex: 1 },
  // 일반 상식 OX (8)
  { key: "c_ox_1", category: "COMMON", kind: "OX", question: "문어의 심장은 1개가 아니라 3개이다.", options: ["O", "X"], answerIndex: 0 },
  { key: "c_ox_2", category: "COMMON", kind: "OX", question: "남극에도 북극곰이 야생으로 서식한다.", options: ["O", "X"], answerIndex: 1 },
  { key: "c_ox_3", category: "COMMON", kind: "OX", question: "꿀은 유통기한이 사실상 없어 수천 년이 지나도 상하지 않는다.", options: ["O", "X"], answerIndex: 0 },
  { key: "c_ox_4", category: "COMMON", kind: "OX", question: "태양계에서 가장 큰 행성은 토성이다.", options: ["O", "X"], answerIndex: 1 },
  { key: "c_ox_5", category: "COMMON", kind: "OX", question: "대한민국의 표준시는 그리니치 표준시(UTC)보다 9시간 빠르다.", options: ["O", "X"], answerIndex: 0 },
  { key: "c_ox_6", category: "COMMON", kind: "OX", question: "바나나는 식물학적으로 나무가 아니라 풀(초본식물)에 속한다.", options: ["O", "X"], answerIndex: 0 },
  { key: "c_ox_7", category: "COMMON", kind: "OX", question: "인간의 몸에서 가장 단단한 물질은 뼈(대퇴골)이다.", options: ["O", "X"], answerIndex: 1 },
  { key: "c_ox_8", category: "COMMON", kind: "OX", question: "올림픽 오륜기의 5가지 색에는 검정색이 포함되어 있다.", options: ["O", "X"], answerIndex: 0 },
  // 일반 상식 객관식 (8)
  { key: "c_ch_1", category: "COMMON", kind: "CHOICE", question: "대한민국에서 가장 높은 산(남한 기준)은?", options: ["지리산", "설악산", "한라산", "덕유산"], answerIndex: 2 },
  { key: "c_ch_2", category: "COMMON", kind: "CHOICE", question: "빛의 삼원색(가산 혼합)에 해당하지 않는 색은?", options: ["빨강", "초록", "파랑", "노랑"], answerIndex: 3 },
  { key: "c_ch_3", category: "COMMON", kind: "CHOICE", question: "커피 원두의 원산지로 가장 유명한 아프리카 국가는?", options: ["이집트", "에티오피아", "케냐", "모로코"], answerIndex: 1 },
  { key: "c_ch_4", category: "COMMON", kind: "CHOICE", question: "훈민정음이 반포된 연도는?", options: ["1392년", "1443년", "1446년", "1592년"], answerIndex: 2 },
  { key: "c_ch_5", category: "COMMON", kind: "CHOICE", question: "지구 대기에서 가장 많은 비중(약 78%)을 차지하는 기체는?", options: ["산소", "질소", "이산화탄소", "아르곤"], answerIndex: 1 },
  { key: "c_ch_6", category: "COMMON", kind: "CHOICE", question: "다음 중 수도가 '캔버라'인 나라는?", options: ["뉴질랜드", "캐나다", "호주", "스위스"], answerIndex: 2 },
  { key: "c_ch_7", category: "COMMON", kind: "CHOICE", question: "피아노의 표준 건반 개수(흰 건반+검은 건반)는?", options: ["72개", "80개", "88개", "96개"], answerIndex: 2 },
  { key: "c_ch_8", category: "COMMON", kind: "CHOICE", question: "1년 중 낮의 길이가 가장 긴 절기는?", options: ["춘분", "하지", "추분", "동지"], answerIndex: 1 },
];

// ---------------------------------------------------------------------
// 미니게임 2: 요셉의 창고 시나리오 & 상수
// ---------------------------------------------------------------------

export const JOSEPH_HOUSE_NAMES = [
  "고센 가문",
  "멤피스 가문",
  "온 가문",
  "라암셋 가문",
  "비돔 가문",
  "소안 가문",
  "테베 가문",
  "헬리오 가문",
] as const;

export const JOSEPH_PHASE_SEC = {
  SHOP: 120,
  NEGOTIATION: 210,
  INVEST: 150,
  RESULT: 35,
} as const;

/** 미니게임 1(위험한 마니또) 고발 투표 제한시간(초) — 과반 달성 시 즉시 종료 */
export const DM_VOTE_DURATION_SEC = 30;

export const JOSEPH_SHOP_COSTS = { 1: 100, 2: 250, 3: 500 } as const;

export interface JosephRoundScenario {
  roundNo: number;
  theme: string;
  rates: Record<JsResource, number>;
  streetRumor: string; // Lv.0
  merchantRumors: string[]; // Lv.1 풀
  prophetRiddle: string; // Lv.2
}

export const JOSEPH_SCENARIOS: Record<"A" | "B" | "C", JosephRoundScenario[]> = {
  A: [
    {
      roundNo: 1,
      theme: "풍년의 서막 (1~2년 차)",
      rates: { wheat: 20, livestock: 20, oil: 30, wine: 30 },
      streetRumor: "나일강 수위가 예년보다 잔잔해 올해 장사가 무난할 것이란 소문이 돕니다.",
      merchantRumors: [
        "올리브유와 포도주 상인들이 웃으며 창고를 넓히고 있소.",
        "올해는 뭘 사도 크게 손해 보진 않을 장세라더군.",
        "곡물과 가축도 꾸준히 오르지만 기름·포도주가 조금 더 빠르다오.",
      ],
      prophetRiddle: "기름 등불이 밝고 잔치의 잔이 넘치나니, 모든 땅의 소산이 고루 복을 받으리로다.",
    },
    {
      roundNo: 2,
      theme: "대풍년의 풍요 (3~5년 차)",
      rates: { wheat: -20, livestock: 40, oil: 20, wine: 70 },
      streetRumor: "곡식이 너무 많이 쌓여 헐값에 풀린다는 이야기도, 귀족 잔치가 늘었다는 이야기도 들립니다.",
      merchantRumors: [
        "밀 창고가 넘쳐나서 곡물 값이 슬슬 꺾이고 있소.",
        "포도주와 살진 가축이 귀족들 사이에서 불티나게 팔린다더군!",
        "올리브유는 잔잔하지만 밀은 조심하는 게 좋을 것 같소.",
      ],
      prophetRiddle: "살진 소가 갈대밭에서 뛰놀고 붉은 포도주가 궁전을 적시나, 넘치는 이삭은 발에 밟히리로다.",
    },
    {
      roundNo: 3,
      theme: "풍년의 절정과 사치 (6~7년 차)",
      rates: { wheat: -40, livestock: 50, oil: 10, wine: 110 },
      streetRumor: "애굽 전역이 끝없는 잔치 분위기입니다. 지금이 사치의 정점일까요?",
      merchantRumors: [
        "포도주 값이 미친 듯이 치솟아 두 배 넘게 부른다는 소문이오!",
        "밀은 창고에 둘 자리가 없어 값이 크게 떨어질 거라더군.",
        "가축도 여전히 강세지만 올리브유는 거의 제자리걸음이오.",
      ],
      prophetRiddle: "잔치의 붉은 술잔이 하늘을 찌르듯 치솟고 양 떼는 불어나나, 버려진 밀알은 흙처럼 흔해지리로다.",
    },
    {
      roundNo: 4,
      theme: "기근의 첫 징조 (기근 1~2년 차)",
      rates: { wheat: 60, livestock: 10, oil: 30, wine: -50 },
      streetRumor: "동풍이 불기 시작했다는 흉흉한 소문이 국경 너머에서 들려옵니다.",
      merchantRumors: [
        "갑자기 밀을 사재기하는 상단이 눈에 띄게 늘었소!",
        "귀족들이 포도주 주문을 줄줄이 취소하고 있다더군.",
        "올리브유는 꽤 버티고 있고, 가축은 겨우 현상 유지 수준이오.",
      ],
      prophetRiddle: "마른 동풍이 불어오니 잔치의 술잔이 깨어지고, 사람들이 비로소 떡과 곡식을 찾기 시작하리로다.",
    },
    {
      roundNo: 5,
      theme: "심화되는 흉년 (기근 3~5년 차)",
      rates: { wheat: 100, livestock: -30, oil: 20, wine: -70 },
      streetRumor: "은이 마르고 들판의 풀이 시들어 가축을 먹이기 힘들어졌다는 소식입니다.",
      merchantRumors: [
        "밀 값이 두 배 가까이 뛸 거라는 확신이 시장에 퍼졌소!",
        "사료가 부족해서 가축을 헐값에 내놓는 목자들이 늘고 있소.",
        "포도주는 이제 거들떠보는 사람도 없소. 올리브유만 소폭 버티는 중이오.",
      ],
      prophetRiddle: "은이 떨어지매 백성이 가축을 팔아 양식을 구하나니, 오직 곡식 창고의 주인만이 살아남으리로다.",
    },
    {
      roundNo: 6,
      theme: "애굽 전역의 대기근 (기근 6~7년 차)",
      rates: { wheat: 180, livestock: -60, oil: -10, wine: -90 },
      streetRumor: "기근이 온 땅을 덮었습니다. 최후의 승부가 다가옵니다.",
      merchantRumors: [
        "지금은 오직 밀! 밀 한 가마니가 금보다 귀해질 거요!",
        "가축과 포도주는 완전히 무너질 판이니 절대 들고 있지 마시오.",
        "올리브유마저 살짝 빠질 조짐이 보이오. 생존 식량에 집중하시오.",
      ],
      prophetRiddle: "온 땅에 양식이 끊어져 가축과 사치가 무너지나, 비축된 밀알은 세 배의 영광으로 빛나리로다.",
    },
  ],
  B: [
    {
      roundNo: 1,
      theme: "풍년의 서막 (변형 B)",
      rates: { wheat: 10, livestock: 30, oil: 40, wine: 20 },
      streetRumor: "올해는 기름과 가축 거래가 유난히 활발하다는 이야기가 들립니다.",
      merchantRumors: ["올리브유가 의외로 가장 잘나갈 거라더군.", "가축도 괜찮고 전반적으로 상승장이라오."],
      prophetRiddle: "등불의 기름이 가장 먼저 빛나고 목장의 떼가 불어나리로다.",
    },
    {
      roundNo: 2,
      theme: "풍요의 확산 (변형 B)",
      rates: { wheat: -30, livestock: 30, oil: 30, wine: 80 },
      streetRumor: "포도주 상인들이 큰돈을 벌었다는 소문이 저잣거리에 파다합니다.",
      merchantRumors: ["포도주가 크게 오르고 밀은 공급 과잉으로 빠진다오.", "가축과 올리브유는 안정적으로 오르는 중이오."],
      prophetRiddle: "포도원 주인이 크게 웃으나 곡물 창고는 넘쳐 값이 떨어지리로다.",
    },
    {
      roundNo: 3,
      theme: "사치의 정점 (변형 B)",
      rates: { wheat: -20, livestock: 60, oil: 20, wine: 90 },
      streetRumor: "잔치와 제사가 겹쳐 가축과 포도주 수요가 폭증한다는 소문입니다.",
      merchantRumors: ["포도주와 가축 둘 다 강세라오!", "밀은 아직 바닥을 기는 중이오."],
      prophetRiddle: "붉은 잔과 살진 양 떼가 왕궁을 채우니 풍요가 극에 달하리로다.",
    },
    {
      roundNo: 4,
      theme: "변곡점의 바람 (변형 B)",
      rates: { wheat: 70, livestock: -10, oil: 40, wine: -60 },
      streetRumor: "나일강 범람이 예년만 못하다는 관측이 나왔습니다.",
      merchantRumors: ["밀과 올리브유로 자금이 몰리고 있소.", "포도주는 폭락 조짐이 뚜렷하다더군."],
      prophetRiddle: "갑작스런 가뭄에 술잔이 비고 곡식과 기름을 구하는 발걸음이 급해지리로다.",
    },
    {
      roundNo: 5,
      theme: "깊어지는 흉년 (변형 B)",
      rates: { wheat: 120, livestock: -40, oil: 10, wine: -80 },
      streetRumor: "식량 비축 명령이 내려졌다는 소문이 돕니다.",
      merchantRumors: ["밀이 두 배 이상 뛴다오!", "가축과 포도주는 큰 손실이 날 거라더군."],
      prophetRiddle: "가축이 마르고 사치가 사라지나, 쌓아둔 밀은 두 배로 값지리로다.",
    },
    {
      roundNo: 6,
      theme: "최후의 대기근 (변형 B)",
      rates: { wheat: 160, livestock: -50, oil: 20, wine: -90 },
      streetRumor: "마지막 해입니다. 식량과 등불용 기름이 절실해졌습니다.",
      merchantRumors: ["밀이 압도적 1등, 올리브유도 소폭 오른다오.", "포도주와 가축은 피하시오."],
      prophetRiddle: "어둠과 굶주림 속에 오직 밀과 작은 등불 기름만이 백성을 살리리로다.",
    },
  ],
  C: [
    {
      roundNo: 1,
      theme: "풍년의 시작 (변형 C)",
      rates: { wheat: 30, livestock: 10, oil: 20, wine: 40 },
      streetRumor: "첫 수확이 기대 이상이라 곡물과 포도주 모두 분위기가 좋습니다.",
      merchantRumors: ["포도주와 밀이 나란히 오를 거라더군.", "큰 하락은 없는 평온한 시작이오."],
      prophetRiddle: "이삭과 포도송이가 함께 무르익어 첫해의 창고를 채우리로다.",
    },
    {
      roundNo: 2,
      theme: "가축과 잔치 (변형 C)",
      rates: { wheat: -10, livestock: 50, oil: 10, wine: 60 },
      streetRumor: "초원이 푸르러 가축 값이 크게 올랐다는 소식입니다.",
      merchantRumors: ["포도주와 가축이 시장을 주도한다오.", "밀은 살짝 숨 고르기 중이오."],
      prophetRiddle: "푸른 초장의 양 떼와 잔치의 포도주가 함께 번성하리로다.",
    },
    {
      roundNo: 3,
      theme: "극한의 풍요 (변형 C)",
      rates: { wheat: -50, livestock: 40, oil: 30, wine: 100 },
      streetRumor: "곡식이 남아돌아 값이 반 토막 날 위기라는 말이 돕니다.",
      merchantRumors: ["밀은 크게 떨어지고 포도주는 두 배로 뛴다오!", "가축과 올리브유도 준수한 수익이라더군."],
      prophetRiddle: "밀이 돌처럼 흔해지나 포도주는 금처럼 귀히 여김을 받으리로다.",
    },
    {
      roundNo: 4,
      theme: "가뭄의 서막 (변형 C)",
      rates: { wheat: 50, livestock: 20, oil: 20, wine: -40 },
      streetRumor: "상류에서 물이 줄었다는 전령이 도착했습니다.",
      merchantRumors: ["포도주가 꺾이고 밀이 반등하기 시작했소.", "가축과 기름은 아직 버티는 중이오."],
      prophetRiddle: "강물이 줄어들매 사치가 식고 곡식의 가치가 되살아나리로다.",
    },
    {
      roundNo: 5,
      theme: "기근의 그림자 (변형 C)",
      rates: { wheat: 110, livestock: -20, oil: 30, wine: -70 },
      streetRumor: "주변 나라에서도 곡식을 사러 상단이 몰려오고 있습니다.",
      merchantRumors: ["밀이 두 배 넘게 뛰고 올리브유도 꽤 오른다오.", "포도주는 폭락, 가축도 하락세라더군."],
      prophetRiddle: "이방의 상단들이 곡식과 기름을 구하러 애굽으로 몰려오리로다.",
    },
    {
      roundNo: 6,
      theme: "대기근의 절정 (변형 C)",
      rates: { wheat: 200, livestock: -70, oil: -20, wine: -90 },
      streetRumor: "역사상 최악의 기근이 찾아왔습니다. 오직 식량만이 답입니다.",
      merchantRumors: ["밀이 무려 세 배(+200%)까지 폭등한다오!", "밀 빼고 나머지는 전부 하락이니 주의하시오."],
      prophetRiddle: "모든 것이 메마르고 무너지나, 요셉의 창고에 쌓인 밀만이 세 배로 생명을 잇느니라.",
    },
  ],
};

/** 테스트 봇용 11문항 샘플 데이터 풀 */
export const BOT_ANSWER_POOLS: Record<number, string[]> = {
  0: [...AGE_OPTIONS],
  1: ["가을 · 계획형 휴양", "봄 · 즉흥 맛집 투어", "겨울 · 온천 힐링", "여름 · 바다 액티비티"],
  2: ["ENFP 활발함", "ISTJ 계획적", "INFJ 조용한 다정함", "ENTP 유쾌한 토론가"],
  3: ["클라이밍", "러닝크루", "베이킹", "보드게임", "필름카메라", "카페 투어"],
  4: ["아이스 아메리카노", "마라탕", "초밥", "떡볶이", "말차 라떼", "삼겹살"],
  5: ["마라톤 준비", "요리 유튜브", "독서 모임", "재테크 공부", "기타 연습"],
  6: ["한강 산책", "딥슬립", "맛있는 디저트 먹기", "찬양 들으며 드라이브"],
  7: ["사진 찍기", "요리", "운전", "손글씨", "노래", "정리정돈"],
  8: ["안경 착용", "무채색 옷 선호", "키링 달린 가방", "시계 항상 착용", "운동화 매니아"],
  9: ["은혜", "꽃들도", "나의 가장 낮은 마음", "주의 은혜라", "시선", "주가 일하시네"],
  10: ["민트초코 극호", "왼손잡이", "고양이 집사", "제주도 1년 살기", "아침형 인간"],
};
