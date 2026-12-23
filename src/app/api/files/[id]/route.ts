import { contentDisposition, downloadName } from "@/lib/files";
import { respond } from "@/lib/http";
import { openFile } from "@/lib/jobs";
import { MIME } from "@/lib/limits";
import { currentSession } from "@/lib/session";
import * as valid from "@/lib/validate";

/**
 * A customer's file, for the signed-in shop only. ?save=1 downloads it.
 * The type is the one the server found in the bytes, and nosniff stops a browser from guessing another.
 */
export function GET(req: Request, { params }: RouteContext<"/api/files/[id]">) {
  return respond(async () => {
    const session = await currentSession();
    if (!session) return new Response("Please log in again.", { status: 401 });
    const found = await openFile(session.shop.id, valid.id.parse((await params).id));
    if (!found) return new Response("This file has been deleted.", { status: 410 });
    const { file, code, body } = found;
    const save = new URL(req.url).searchParams.has("save");
    return new Response(body, {
      headers: {
        "content-type": MIME[file.type],
        "content-length": String(file.size),
        "content-disposition": contentDisposition(save ? "attachment" : "inline", downloadName(code, file.position + 1, file.name, file.type)),
        "cache-control": "private, no-store",
      },
    });
  });
}
