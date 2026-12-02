import { requireParticipantId } from "@/lib/server/auth";
import { PROFILE_QUESTIONS } from "@/lib/config";
import { badRequest, handle } from "@/lib/server/http";
import { getSession, listParticipants, type HintCardRow, type ManitoLinkRow } from "@/lib/server/repo";
import { db, must } from "@/lib/server/supabase";

/** 1:1 교환 신청 시 상대방 보유 카드의 메타(답변 비공개!)만 조회 */
export const GET = handle(async (req: Request) => {
  const meId = await requireParticipantId();
  const partnerId = new URL(req.url).searchParams.get("partnerId") ?? "";
  if (!partnerId || partnerId === meId) throw badRequest("상대 참가자를 선택해 주세요.");

  const session = await getSession();
  const [all, linksRes, cardsRes] = await Promise.all([
    listParticipants(session.id),
    db().from("manito_links").select("*").eq("session_id", session.id),
    db().from("hint_cards").select("*").eq("session_id", session.id).eq("owner_id", partnerId),
  ]);
  const partner = all.find((p) => p.id === partnerId);
  if (!partner) throw badRequest("상대 참가자를 찾을 수 없어요.");
  if (partner.cloaked_until && Date.parse(partner.cloaked_until) > Date.now()) {
    return { cloaked: true, cards: [] };
  }

  const byId = new Map(all.map((p) => [p.id, p]));
  const links = must(linksRes, "partner links") as ManitoLinkRow[];
  const activeLinks = links.filter((l) => l.status === "ACTIVE");
  const labelOf = new Map<string, string>();
  for (const l of activeLinks) {
    labelOf.set(l.giver_id, `${byId.get(l.receiver_id)?.name ?? "누군가"}님의 비밀 마니또`);
  }
  for (const l of links) {
    if (!labelOf.has(l.giver_id)) {
      labelOf.set(l.giver_id, `${byId.get(l.receiver_id)?.name ?? "누군가"}님의 비밀 마니또`);
    }
  }
  const qMap = new Map(PROFILE_QUESTIONS.map((q) => [q.index, q.label]));
  const cards = must(cardsRes, "partner cards") as HintCardRow[];

  return {
    cloaked: false,
    cards: cards.map((c) => ({
      id: c.id,
      targetLabel: labelOf.get(c.subject_id) ?? "비밀 마니또",
      questionLabel: qMap.get(c.question_index) ?? `문항 ${c.question_index}`,
    })),
  };
});
