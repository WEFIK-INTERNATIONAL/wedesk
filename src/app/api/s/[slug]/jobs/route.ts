import { after } from "next/server";
import { limit, respond, shopOr404 } from "@/lib/http";
import { submitPrint } from "@/lib/jobs";
import { printByItself } from "@/lib/printing";
import { tellShop } from "@/lib/push";
import { printRequest } from "@/lib/validate";
import { wakeShop } from "@/lib/wake";

/** Turns finished uploads into a numbered print job. */
export function POST(req: Request, { params }: RouteContext<"/api/s/[slug]/jobs">) {
  return respond(async () => {
    const shop = await shopOr404((await params).slug);
    await limit(req, `send:${shop.id}`, 60, 600);
    const { token, files, note } = printRequest.parse(await req.json());
    const job = await submitPrint(shop.id, token, { files, note });
    after(() => tellShop(shop.id));
    after(async () => {
      if (await printByItself(shop.id, token)) await wakeShop(shop.id);
    });
    return Response.json(job);
  });
}
