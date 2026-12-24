import { MIME, type FileType } from "@/lib/limits";
import { getLogo } from "@/lib/shops";

/** Pages link to this with ?v=N, which changes with the picture, so it can be cached for good. */
export async function GET(_req: Request, { params }: RouteContext<"/api/s/[slug]/logo">) {
  const logo = await getLogo((await params).slug);
  if (!logo) return new Response(null, { status: 404 });
  return new Response(logo.bytes as BodyInit, {
    headers: { "content-type": MIME[logo.type as FileType], "cache-control": "public, max-age=31536000, s-maxage=31536000, immutable" },
  });
}
