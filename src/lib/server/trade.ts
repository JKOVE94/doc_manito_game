import "server-only";
import { badRequest, conflict, unauthorized } from "./http";
import { bump, getParticipant, getSession, notify, type HintCardRow, type TradeOfferRow } from "./repo";
import { db, must } from "./supabase";

/** 1:1 힌트 카드 맞교환 신청 (단방향 전송 금지 — 양쪽 카드 필수) */
export async function createTradeOffer(
  fromId: string,
  toId: string,
  offeredCardId: string,
  requestedCardId: string,
) {
  if (fromId === toId) throw badRequest("자기 자신에게는 교환을 신청할 수 없어요.");
  if (offeredCardId === requestedCardId) throw badRequest("서로 다른 카드를 선택해 주세요.");

  const session = await getSession();
  if (session.status !== "ACTIVE") throw conflict("게임 진행 중에만 카드를 교환할 수 있어요.");

  const [from, to] = await Promise.all([getParticipant(fromId), getParticipant(toId)]);
  if (!from || from.session_id !== session.id) throw unauthorized();
  if (!to || to.session_id !== session.id) throw badRequest("상대 참가자를 찾을 수 없어요.");

  const cards = must(
    await db().from("hint_cards").select("*").in("id", [offeredCardId, requestedCardId]),
    "verify trade cards",
  ) as HintCardRow[];

  const offered = cards.find((c) => c.id === offeredCardId);
  const requested = cards.find((c) => c.id === requestedCardId);
  if (!offered || offered.owner_id !== fromId) throw badRequest("내가 보유한 카드만 교환에 내놓을 수 있어요.");
  if (!requested || requested.owner_id !== toId) throw badRequest("상대방이 보유한 카드를 선택해 주세요.");

  must(
    await db().from("trade_offers").insert({
      session_id: session.id,
      from_id: fromId,
      to_id: toId,
      offered_card_id: offeredCardId,
      requested_card_id: requestedCardId,
      status: "PENDING",
    }),
    "create trade offer",
  );

  await notify(session.id, toId, "TRADE_OFFER", `🤝 ${from.name}님이 1:1 힌트 카드 교환을 신청했어요!`);
  await bump(session.id);
}

/** 1:1 힌트 카드 맞교환 응답 (수락 시 accept_hint_trade RPC로 원자적 스왑) */
export async function respondTrade(
  participantId: string,
  tradeId: string,
  action: "ACCEPT" | "REJECT" | "CANCEL",
) {
  const session = await getSession();
  const me = await getParticipant(participantId);
  if (!me || me.session_id !== session.id) throw unauthorized();

  const offer = must(
    await db().from("trade_offers").select("*").eq("id", tradeId).eq("session_id", session.id).maybeSingle(),
    "load trade offer",
  ) as TradeOfferRow | null;
  if (!offer) throw badRequest("교환 신청을 찾을 수 없어요.");
  if (offer.status !== "PENDING") throw conflict("이미 처리된 교환 신청이에요.");

  if (action === "CANCEL") {
    if (offer.from_id !== me.id) throw badRequest("본인이 보낸 신청만 취소할 수 있어요.");
    must(
      await db()
        .from("trade_offers")
        .update({ status: "CANCELLED", resolved_at: new Date().toISOString() })
        .eq("id", offer.id),
      "cancel trade",
    );
  } else if (action === "REJECT") {
    if (offer.to_id !== me.id) throw badRequest("받은 신청만 거절할 수 있어요.");
    must(
      await db()
        .from("trade_offers")
        .update({ status: "REJECTED", resolved_at: new Date().toISOString() })
        .eq("id", offer.id),
      "reject trade",
    );
    await notify(session.id, offer.from_id, "TRADE_REJECTED", `${me.name}님이 힌트 카드 교환 신청을 거절했어요.`);
  } else {
    if (offer.to_id !== me.id) throw badRequest("받은 신청만 수락할 수 있어요.");
    const { data: ok, error } = await db().rpc("accept_hint_trade", {
      p_trade_id: offer.id,
      p_accepter_id: me.id,
    });
    if (error) throw new Error(`[db] accept_hint_trade: ${error.message}`);
    if (!ok) throw conflict("카드 소유권이 바뀌어 교환할 수 없어요.");
    await notify(session.id, offer.from_id, "TRADE_ACCEPTED", `🎉 ${me.name}님과 1:1 힌트 카드 교환이 성사되었어요!`);
  }

  await bump(session.id);
}

/** 1:1 협상 메신저 메시지 전송 */
export async function sendDirectMessage(fromId: string, toId: string, rawBody: string) {
  const body = rawBody.trim();
  if (!body || body.length > 300) throw badRequest("메시지는 1~300자로 입력해 주세요.");
  if (fromId === toId) throw badRequest("자기 자신에게는 메시지를 보낼 수 없어요.");

  const session = await getSession();
  const [from, to] = await Promise.all([getParticipant(fromId), getParticipant(toId)]);
  if (!from || from.session_id !== session.id) throw unauthorized();
  if (!to || to.session_id !== session.id) throw badRequest("상대 참가자를 찾을 수 없어요.");

  must(
    await db().from("direct_messages").insert({
      session_id: session.id,
      from_id: fromId,
      to_id: toId,
      body,
    }),
    "send direct message",
  );
  const preview = body.length > 50 ? `${body.slice(0, 50)}…` : body;
  await notify(session.id, toId, "DIRECT_MESSAGE", `💬 ${from.name}님의 메시지: "${preview}"`);
  await bump(session.id);
}
