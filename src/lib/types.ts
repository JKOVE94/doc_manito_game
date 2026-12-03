// =====================================================================
// v3 API 계약 (Server ⇄ Client 공용 타입) — 타입의 단일 진실
// UI 코드는 이 파일의 타입만 신뢰한다.
// =====================================================================

export type SessionStatus = "READY" | "ACTIVE" | "FINISHED";
export type ActiveGame = "NONE" | "DANGEROUS_MANITO" | "JOSEPH_STOREHOUSE";
export type ItemGrade = "SR" | "R" | "N";
export type RewardTier = "GENERAL" | "SPECIAL" | "WINNER";
export type AiMode = "DEDUCTION" | "COMPARE" | "DEFENSE";
export type AiVerdict = "YES" | "NO" | "PARTLY" | "UNKNOWN";
export type PhotoMissionStatus = "OPEN" | "PASSED" | "REJECTED" | "APPEALED";
export type TradeStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED";

export type ItemCode =
  // SR (5)
  | "ANOINTING_SR"
  | "LAMP_LIGHT"
  | "SOLOMON_WISDOM"
  | "RED_SEA_STEAL"
  | "BABYLON_SHUFFLE"
  // R (5)
  | "ANOINTING_R"
  | "GIDEON_300"
  | "NEHEMIAH_WALL"
  | "PILLAR_OF_CLOUD"
  | "FIVE_LOAVES"
  // N (10)
  | "MANNA_QUAIL"
  | "TALENT_BONUS"
  | "DAVID_SLING"
  | "PILLAR_OF_FIRE"
  | "JERICHO_TRUMPET"
  | "SCOUT_RADAR"
  | "SMALL_LAMP"
  | "MUSTARD_SHIELD"
  | "SALT_LIGHT_REROLL"
  | "BLESSING_TRUMPET";

export interface ApiError {
  error: string;
}

export interface ProfileQuestionDef {
  index: number; // 0 = 기본정보(나이대, 덱 제외), 1..10 = 가챠 힌트 카드용 10문항
  label: string;
  placeholder: string;
  isBasicInfo?: boolean;
  options?: readonly string[];
}

export interface ItemDef {
  code: ItemCode;
  grade: ItemGrade;
  emoji: string;
  name: string;
  category: string;
  description: string;
  /** 게임 전체 최대 발급 수량 (SR=1, R=3, N=5) */
  maxStock: number;
  needsTarget?: boolean;
  needsReturnCard?: boolean;
}

export interface ItemCodexEntryView {
  code: ItemCode;
  grade: ItemGrade;
  emoji: string;
  name: string;
  category: string;
  description: string;
  maxStock: number;
  remaining: number;
}

export interface PhotoMissionDef {
  code: string;
  title: string;
  description: string;
  requiresTarget: boolean;
  aiCriteria: string;
}

// ---------------------------------------------------------------------
// 참가자 뷰 (ParticipantState)
// ---------------------------------------------------------------------

export interface TeamMemberBrief {
  id: string;
  name: string;
  selfieUrl: string | null;
  isLeader: boolean;
}

export interface TargetView {
  id: string;
  name: string;
  selfieUrl: string | null;
  /** 내 타깃이 보유한 나에 대한 힌트 수 (구름기둥 사용 시 null) */
  exposureHintCount: number | null;
  /** 마니또 섬김용 취향 정보 (좋아하는 음식/음료, 힐링법, 좋아하는 찬양) */
  careHints: {
    food: string | null;
    healing: string | null;
    praise: string | null;
  };
}

export interface RadarEntryView {
  id: string;
  name: string;
  selfieUrl: string | null;
  /** 구름기둥 사용 중이면 null */
  totalHintCount: number | null;
  /** 나를 섬기는 비밀 마니또의 힌트 보유 개수 (미노출) */
  myManitoHintCount: number | null;
  /** 내 팀이 보유한 이 참가자에 대한 힌트 카드 개수 (3장+ 시 꼬리잡기 시도 가능) */
  myHintsAboutCount: number;
  isTeamMate: boolean;
  isAway: boolean;
  /** 불기둥 활성화 시 내 마니또의 면역 여부 감지(내 마니또 본인인지는 비공개) */
  isScoutHighlight?: boolean;
}

export interface HintCardView {
  id: string;
  /** "[OO님의 비밀 마니또]" — 실명 절대 미노출 */
  targetLabel: string;
  /** 내 자신의 정보 카드 여부 (자기 정보 독점 전략용) */
  isSelfCard: boolean;
  /** 현재 나를 섬기는 비밀 마니또의 카드 여부 */
  isMyManitoCard: boolean;
  questionIndex: number; // 1..10
  questionLabel: string;
  answer: string;
  acquiredVia: "DECK" | "GACHA" | "TRADE" | "CAPTURE" | "ITEM" | "BABYLON";
  isTeamBadge: boolean;
}

export interface PendingRewardView {
  id: string;
  tier: RewardTier;
  sourceLabel: string;
  createdAt: string;
}

export interface PlayerItemView {
  id: string;
  code: ItemCode;
  grade: ItemGrade;
  emoji: string;
  name: string;
  description: string;
  needsTarget: boolean;
  needsReturnCard: boolean;
  createdAt: string;
}

export interface TradeOfferView {
  id: string;
  direction: "INCOMING" | "OUTGOING";
  partnerId: string;
  partnerName: string;
  offeredCard: { id: string; targetLabel: string; questionLabel: string };
  requestedCard: { id: string; targetLabel: string; questionLabel: string };
  status: TradeStatus;
  createdAt: string;
}

export interface DirectMessageView {
  id: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  body: string;
  createdAt: string;
}

export interface NotificationView {
  id: string;
  kind: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface GeneralQuizView {
  id: string;
  category: "COMMON" | "BIBLE";
  kind: "OX" | "CHOICE";
  question: string;
  options: string[];
  expiresAt: string;
}

export interface PhotoMissionView {
  id: string;
  missionCode: string;
  title: string;
  description: string;
  requiresTarget: boolean;
  openedAt: string;
  deadlineAt: string;
  myDeadlineAt: string;
  graceSec: number;
  isActive: boolean;
  status: PhotoMissionStatus;
  photoUrl: string | null;
  aiReason: string | null;
  aiComment: string | null;
}

export interface AiQuestionView {
  id: string;
  mode: AiMode;
  compareTargetName: string | null;
  question: string;
  verdict: AiVerdict;
  answer: string;
  createdAt: string;
}

export interface EndingView {
  winnerTeam: {
    leaderId: string;
    leaderName: string;
    members: { id: string; name: string; selfieUrl: string | null }[];
  } | null;
  bestManito: {
    participantId: string;
    name: string;
    selfieUrl: string | null;
    careScore: number;
    missionsPassed: number;
    notesSent: number;
  } | null;
  initialRing: Array<{
    position: number;
    giverId: string;
    giverName: string;
    receiverId: string;
    receiverName: string;
  }>;
  teams: Array<{
    leaderId: string;
    leaderName: string;
    size: number;
    members: { id: string; name: string; selfieUrl: string | null }[];
  }>;
  photoAlbum: Array<{
    id: string;
    participantName: string;
    missionTitle: string;
    photoUrl: string;
    aiComment: string | null;
    submittedAt: string;
  }>;
}

// ---------------------------------------------------------------------
// 미니게임 1: 위험한 마니또 (DangerousManitoView)
// ---------------------------------------------------------------------

export type DmPhase = "SETUP" | "PLAYING" | "VOTING" | "GAME_OVER";

export interface DmPlayerCardView {
  participantId: string;
  name: string;
  selfieUrl: string | null;
  yellowCards: number;
  isOut: boolean;
  outReason: "WORD" | "ACTION" | null;
  /** 생존 중인 본인 카드에서는 반드시 null (스포일러 차단) */
  forbiddenWord: string | null;
  forbiddenAction: string | null;
  /** GAME_OVER 또는 탈락 시 공개되는 금기 지정자 이름 */
  assignedByName: string | null;
}

export interface DmVoteView {
  id: string;
  accuserId: string;
  accuserName: string;
  accusedId: string;
  accusedName: string;
  kind: "WORD" | "ACTION";
  /** 피고발자 본인에게는 null (스포일러 차단) */
  targetText: string | null;
  voteEndsAt: string;
  myRole: "ACCUSED" | "ACCUSER" | "JURY";
  myVote: boolean | null;
  yesCount: number;
  noCount: number;
  eligibleCount: number;
  neededYes: number;
}

export interface DangerousManitoView {
  kind: "DANGEROUS_MANITO";
  roundId: string;
  roundNo: number;
  phase: DmPhase;
  firstQuestionerName: string | null;
  playingStartedAt: string | null;
  lastToast: string | null;
  setupProgress: { submitted: number; total: number };
  mySetupTarget: { id: string; name: string; selfieUrl: string | null; submitted: boolean } | null;
  myStatus: { yellowCards: number; isOut: boolean; outReason: "WORD" | "ACTION" | null };
  players: DmPlayerCardView[];
  activeVote: DmVoteView | null;
  winner: { id: string; name: string; selfieUrl: string | null } | null;
}

// ---------------------------------------------------------------------
// 미니게임 2: 요셉의 창고 (JosephStorehouseView)
// ---------------------------------------------------------------------

export type JsPhase = "SHOP" | "NEGOTIATION" | "INVEST" | "RESULT" | "GAME_OVER";
export type JsResource = "wheat" | "livestock" | "oil" | "wine";

export interface JsTeamSummaryView {
  id: string;
  houseName: string;
  memberCount: number;
  initialBonus: number;
  totalAssets: number;
  cash: number;
  members: { id: string; name: string }[];
  isMyTeam: boolean;
}

export interface JsPurchaseView {
  id: string;
  roundNo: number;
  level: 1 | 2 | 3;
  cost: number;
  contentText: string;
  buyerName: string | null;
}

export interface JsMemoView {
  id: string;
  roundNo: number;
  authorId: string;
  authorName: string;
  tags: string[];
  body: string;
  isShared: boolean;
  createdAt: string;
}

export interface JosephStorehouseView {
  kind: "JOSEPH_STOREHOUSE";
  gameId: string;
  gameNo: number;
  roundNo: number; // 1..6
  phase: JsPhase;
  phaseEndsAt: string | null;
  roundTheme: string;
  /** Lv.0 길거리 찌라시 (전 팀 공용) */
  streetRumor: string;
  revelationSoldOut: boolean;
  revelationBuyerHouse: string | null;
  revelationAnnouncedAt: string | null;
  myTeam: {
    id: string;
    houseName: string;
    memberCount: number;
    initialBonus: number;
    cash: number;
    allocations: Record<JsResource, number>;
    isConfirmed: boolean;
    confirmedCount: number;
    neededConfirmCount: number;
    myConfirmed: boolean;
    lastRoundProfit: Record<JsResource, number> | null;
    lv1PurchasedThisRound: number;
    lv2PurchasedThisRound: boolean;
  };
  myTeamPurchases: JsPurchaseView[];
  myMemos: JsMemoView[];
  teamSharedMemos: JsMemoView[];
  rankings: JsTeamSummaryView[];
  /** RESULT 또는 GAME_OVER 때만 공개되는 실제 등락률 */
  revealedRates: Record<JsResource, number> | null;
  winnerHouse: string | null;
  /** GAME_OVER 시 전체 라운드 상점 구매 히스토리 */
  history: Array<{ roundNo: number; houseName: string; level: number; cost: number }> | null;
}

// ---------------------------------------------------------------------
// 최상위 ParticipantState & AdminState
// ---------------------------------------------------------------------

export interface ParticipantState {
  serverNow: string;
  session: {
    status: SessionStatus;
    revision: number;
    activeGame: ActiveGame;
    isBreakTime: boolean;
    deckRemaining: number;
    deckTotal: number;
    startedAt: string | null;
  };
  me: {
    id: string;
    name: string;
    selfieUrl: string | null;
    isReady: boolean;
    isHost: boolean;
    isAway: boolean;
    teamLeaderId: string | null;
    teamMembers: TeamMemberBrief[];
    aiCredits: number;
    aiCooldownUntil: string | null;
    canCapture: boolean;
    myManitoHintCount: number;
    requiredHintsToCapture: number;
    guessCooldownUntil: string | null;
    immuneUntil: string | null;
    cloakedUntil: string | null;
    radarDetectUntil: string | null;
    myManitoImmuneDetected: boolean | null; // 불기둥 활성 시에만 boolean
    missionBoostUntil: string | null;
    manitoNotesSent: number;
    profileAnswers: Record<number, string>;
  };
  readyList: Array<{ id: string; name: string; selfieUrl: string | null; isReady: boolean; isHost: boolean }>;
  target: TargetView | null;
  pendingCapture: {
    missionId: string;
    caughtId: string;
    caughtName: string;
    caughtSelfieUrl: string | null;
  } | null;
  radar: RadarEntryView[];
  hintCards: HintCardView[];
  pendingRewards: PendingRewardView[];
  items: PlayerItemView[];
  itemCodex: ItemCodexEntryView[];
  trades: TradeOfferView[];
  messages: DirectMessageView[];
  notifications: NotificationView[];
  generalQuiz: GeneralQuizView | null;
  photoMissions: PhotoMissionView[];
  aiHistory: AiQuestionView[];
  activeGameState: DangerousManitoView | JosephStorehouseView | null;
  ending: EndingView | null;
}

export interface AdminParticipantRow {
  id: string;
  name: string;
  selfieUrl: string | null;
  isReady: boolean;
  isBot: boolean;
  isHost: boolean;
  isAway: boolean;
  profileCount: number;
  teamLeaderName: string | null;
  hintCardCount: number;
  itemCount: number;
  aiCredits: number;
  failCount: number;
}

export interface AdminAppealRow {
  id: string;
  participantName: string;
  missionTitle: string;
  photoUrl: string | null;
  aiReason: string | null;
  submittedAt: string;
}

export interface AdminState {
  serverNow: string;
  session: {
    status: SessionStatus;
    revision: number;
    activeGame: ActiveGame;
    isBreakTime: boolean;
    missionAuto: boolean;
    deckRemaining: number;
    deckTotal: number;
    startedAt: string | null;
  };
  participants: AdminParticipantRow[];
  botCount: number;
  activeLinks: Array<{
    giverName: string;
    receiverName: string;
    status: string;
  }>;
  appeals: AdminAppealRow[];
  recentCaptures: Array<{
    id: string;
    catcherName: string;
    guessedName: string;
    result: string;
    createdAt: string;
  }>;
}
