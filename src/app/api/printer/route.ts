import { refuseComputer, removeComputer } from "@/lib/computers";
import { askingComputer, respond } from "@/lib/http";
import { work } from "@/lib/printing";
import { ask } from "@/lib/validate";

const FRESH = { "cache-control": "no-store" };
/** Disconnected by the owner, replaced by another computer, or never accepted: the program forgets its key. */
const unknown = () => Response.json({ error: "unknown_computer" }, { status: 401, headers: FRESH });

/** The program on the shop's computer reports what it printed and asks for more. See lib/printing.ts. */
export function POST(req: Request) {
  return respond(async () => {
    const from = await askingComputer(req);
    return from ? Response.json(await work(from.computer, from.shop, ask.parse(await req.json())), { headers: FRESH }) : unknown();
  });
}

/** The program was removed from the computer, or its owner said no to it there. */
export function DELETE(req: Request) {
  return respond(async () => {
    const from = await askingComputer(req);
    if (from?.shop) await removeComputer(from.shop.id);
    else if (from?.computer.code) await refuseComputer(from.computer.code);
    return new Response(null, { status: 204 });
  });
}
