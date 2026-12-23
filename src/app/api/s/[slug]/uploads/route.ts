import { limit, respond, shopOr404, sweepSometimes } from "@/lib/http";
import { addFiles } from "@/lib/jobs";
import { uploadRequest } from "@/lib/validate";

export const maxDuration = 60; // leaves room for the cleanup that may follow the answer

/** Announces files and gets an id for each. The bytes follow at /api/uploads/[id]. */
export function POST(req: Request, { params }: RouteContext<"/api/s/[slug]/uploads">) {
  return respond(async () => {
    const shop = await shopOr404((await params).slug);
    await limit(req, `upload:${shop.id}`, 60, 600);
    const { token, files } = uploadRequest.parse(await req.json());
    const draft = await addFiles(shop.id, token ?? null, files);
    await sweepSometimes();
    return Response.json(draft, { status: 201 });
  });
}
