import { askingComputer, respond } from "@/lib/http";
import { MIME } from "@/lib/limits";
import { openPrinting } from "@/lib/printing";
import * as valid from "@/lib/validate";

/** The bytes of the one file that the shop's computer has just been told to print. */
export function GET(req: Request, { params }: RouteContext<"/api/printer/files/[id]">) {
  return respond(async () => {
    const from = await askingComputer(req);
    if (!from?.shop) return new Response(null, { status: 401 });
    const found = await openPrinting(from.shop.id, valid.id.parse((await params).id));
    if (!found) return new Response(null, { status: 410 });
    return new Response(found.body, { headers: { "content-type": MIME[found.file.type], "content-length": String(found.file.size), "cache-control": "private, no-store" } });
  });
}
