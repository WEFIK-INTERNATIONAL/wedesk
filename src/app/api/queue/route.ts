import { digest } from "@/lib/auth";
import { getComputer, printerView } from "@/lib/computers";
import { respond, sweepSometimes } from "@/lib/http";
import { listQueue, queueStamp, searchJobs } from "@/lib/jobs";
import { unprinted } from "@/lib/printing";
import { currentSession } from "@/lib/session";
import * as valid from "@/lib/validate";

export const maxDuration = 60; // leaves room for the cleanup that may follow the answer

const FRESH = { "cache-control": "no-store" };

/**
 * With ?q= any job from the last 30 days that matches. Otherwise the open jobs, or an empty 204 when they are
 * still the ones the page already has: it sends back the `stamp` of its list, and the job it has `open`.
 * `printer` is the shop's computer and `unprinted` the finished jobs whose paper never came. Both belong to the stamp.
 */
export function GET(req: Request) {
  return respond(async () => {
    const session = await currentSession();
    if (!session) return Response.json({ error: "signed_out" }, { status: 401 });
    const ask = new URL(req.url).searchParams;
    const q = ask.get("q")?.trim().slice(0, 100);
    await sweepSometimes();
    if (q) return Response.json({ jobs: await searchJobs(session.shop.id, q) }, { headers: FRESH });
    // The fingerprint comes before the list. A job that arrives in between is then sent twice, never missed.
    const [list, computer] = await Promise.all([queueStamp(session.shop.id, valid.id.safeParse(ask.get("open")).data), getComputer(session.shop.id)]);
    const lost = computer ? await unprinted(session.shop.id) : [];
    const printer = computer && printerView(computer, session.shop.hours);
    const stamp = digest(list + JSON.stringify([printer, lost]));
    if (stamp === ask.get("stamp")) return new Response(null, { status: 204, headers: FRESH });
    return Response.json({ stamp, printer, unprinted: lost, jobs: await listQueue(session.shop.id) }, { headers: FRESH });
  });
}
