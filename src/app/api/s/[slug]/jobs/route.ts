import { limit, respond, shopOr404 } from "@/lib/http";
import { submitPrint } from "@/lib/jobs";
import { printRequest } from "@/lib/validate";

/** Turns finished uploads into a numbered print job. */
export function POST(req: Request, { params }: RouteContext<"/api/s/[slug]/jobs">) {
  return respond(async () => {
    const shop = await shopOr404((await params).slug);
    await limit(req, `send:${shop.id}`, 60, 600);
    const { token, files, note } = printRequest.parse(await req.json());
    return Response.json(await submitPrint(shop.id, token, { files, note }));
  });
}
