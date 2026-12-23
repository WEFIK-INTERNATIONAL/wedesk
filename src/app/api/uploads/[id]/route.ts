import { after } from "next/server";
import { purgeJob } from "@/lib/cleanup";
import { AppError } from "@/lib/errors";
import { respond } from "@/lib/http";
import { dropFile, putPart } from "@/lib/jobs";
import { PART_BYTES } from "@/lib/limits";
import * as valid from "@/lib/validate";

type Context = RouteContext<"/api/uploads/[id]">;

async function target(req: Request, { params }: Context) {
  return { id: valid.id.parse((await params).id), token: valid.token.parse(req.headers.get("x-upload-token")) };
}

/** Stores one part of a file: PUT /api/uploads/[id]?part=0 */
export function PUT(req: Request, context: Context) {
  return respond(async () => {
    const { id, token } = await target(req, context);
    const part = Number(new URL(req.url).searchParams.get("part"));
    const length = Number(req.headers.get("content-length"));
    // Refuse before reading: nothing larger than one part is ever held in memory.
    if (!Number.isInteger(part) || part < 0 || !(length > 0 && length <= PART_BYTES)) throw new AppError("bad_input");
    return Response.json(await putPart(id, token, part, new Uint8Array(await req.arrayBuffer())));
  });
}

/** The customer took this file off the list before sending. */
export function DELETE(req: Request, context: Context) {
  return respond(async () => {
    const { id, token } = await target(req, context);
    const jobId = await dropFile(id, token);
    if (jobId) after(() => purgeJob(jobId));
    return new Response(null, { status: 204 });
  });
}
