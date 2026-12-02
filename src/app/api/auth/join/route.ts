import { handle, readJson, str } from "@/lib/server/http";
import { joinOrLogin } from "@/lib/server/player";

export const POST = handle(async (req: Request) => {
  const body = await readJson(req);
  const name = str(body, "name", { min: 1, max: 20 });
  const pin = str(body, "pin", { min: 4, max: 4 });
  return joinOrLogin(name, pin);
});
