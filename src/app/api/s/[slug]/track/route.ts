import { limit, respond, shopOr404 } from "@/lib/http";
import { lookupCode } from "@/lib/jobs";
import * as valid from "@/lib/validate";

/** Four digits in, status out. Nothing that says whose job it is. */
export function POST(req: Request, { params }: RouteContext<"/api/s/[slug]/track">) {
  return respond(async () => {
    const shop = await shopOr404((await params).slug);
    await limit(req, `track:${shop.id}`, 30, 600);
    const { code } = (await req.json()) as { code: unknown };
    return Response.json({ job: await lookupCode(shop.id, valid.code.parse(code)) });
  });
}
