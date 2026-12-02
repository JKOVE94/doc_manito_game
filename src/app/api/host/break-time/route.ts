import { requireHostOrAdmin } from "@/lib/server/auth";
import { setBreakTime } from "@/lib/server/host";
import { badRequest, handle, readJson } from "@/lib/server/http";

export const POST = handle(async (req: Request) => {
  await requireHostOrAdmin();
  const body = await readJson(req);
  if (typeof body.isBreakTime !== "boolean") throw badRequest("isBreakTime 값이 필요해요.");
  await setBreakTime(body.isBreakTime);
  return { ok: true };
});
