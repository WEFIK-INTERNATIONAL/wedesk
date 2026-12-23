import { AppError } from "@/lib/errors";
import { respond } from "@/lib/http";
import { getJob } from "@/lib/jobs";
import { currentSession } from "@/lib/session";
import * as valid from "@/lib/validate";

/** One job with its history, always fresh, so two helpers never act on an old status. */
export function GET(_req: Request, { params }: RouteContext<"/api/queue/[id]">) {
  return respond(async () => {
    const session = await currentSession();
    if (!session) return Response.json({ error: "signed_out" }, { status: 401 });
    const job = await getJob(session.shop.id, valid.id.parse((await params).id));
    if (!job) throw new AppError("not_found", 404);
    return Response.json(job, { headers: { "cache-control": "no-store" } });
  });
}
