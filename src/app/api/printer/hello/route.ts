import { introduce } from "@/lib/computers";
import { limit, respond } from "@/lib/http";
import { appUrl } from "@/lib/session";
import { hello } from "@/lib/validate";

/** A computer with our program introduces itself. The key it gets is worth nothing until an owner has accepted it. */
export function POST(req: Request) {
  return respond(async () => {
    await limit(req, "hello", 20, 3600);
    const { key, code } = await introduce(hello.parse(await req.json()));
    return Response.json({ key, code, page: `${await appUrl()}/dashboard/printer?code=${code}` }, { headers: { "cache-control": "no-store" } });
  });
}
