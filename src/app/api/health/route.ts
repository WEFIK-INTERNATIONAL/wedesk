import { problems } from "@/lib/health";

export const dynamic = "force-dynamic";

/** For an uptime monitor, and for whoever is setting the site up: it says in words what is still wrong. */
export async function GET() {
  const found = await problems();
  return Response.json(found.length ? { ok: false, problems: found } : { ok: true }, { status: found.length ? 503 : 200, headers: { "cache-control": "no-store" } });
}
