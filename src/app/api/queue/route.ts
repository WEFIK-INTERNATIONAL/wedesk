import { respond, sweepSometimes } from "@/lib/http";
import { listQueue, searchJobs } from "@/lib/jobs";
import { currentSession } from "@/lib/session";

export const maxDuration = 60; // leaves room for the cleanup that may follow the answer

/** The open jobs, or with ?q= any job from the last 30 days that matches. */
export function GET(req: Request) {
  return respond(async () => {
    const session = await currentSession();
    if (!session) return Response.json({ error: "signed_out" }, { status: 401 });
    const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 100);
    await sweepSometimes();
    const jobs = q ? await searchJobs(session.shop.id, q) : await listQueue(session.shop.id);
    return Response.json({ jobs }, { headers: { "cache-control": "no-store" } });
  });
}
