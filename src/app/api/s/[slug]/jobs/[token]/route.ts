import { purgeJob } from "@/lib/cleanup";
import { AppError } from "@/lib/errors";
import { respond, shopOr404 } from "@/lib/http";
import { customerDelete, customerJob } from "@/lib/jobs";
import * as valid from "@/lib/validate";

type Context = RouteContext<"/api/s/[slug]/jobs/[token]">;

async function load({ params }: Context) {
  const { slug, token } = await params;
  const shop = await shopOr404(slug);
  const job = await customerJob(shop.id, valid.token.parse(token));
  if (!job) throw new AppError("not_found", 404);
  return { shop, token, job };
}

/** The customer's own view of a job. Whoever holds the private link may read it. */
export function GET(_req: Request, context: Context) {
  return respond(async () => Response.json((await load(context)).job, { headers: { "cache-control": "no-store" } }));
}

/** "Delete my files": gone from storage before this answers. */
export function DELETE(_req: Request, context: Context) {
  return respond(async () => {
    const { shop, token } = await load(context);
    const jobId = await customerDelete(token);
    if (jobId) await purgeJob(jobId);
    return Response.json(await customerJob(shop.id, token));
  });
}
