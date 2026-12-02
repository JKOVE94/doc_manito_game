import { requireAdmin } from "@/lib/server/auth";
import { reviewAppeal } from "@/lib/server/admin";
import { badRequest, handle, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const body = await readJson(req);
  if (typeof body.approve !== "boolean") throw badRequest("approve 값이 필요해요.");
  await reviewAppeal(id, body.approve);
  return { ok: true };
});
