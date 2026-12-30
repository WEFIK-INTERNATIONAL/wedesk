import { redirect } from "next/navigation";
import { currentSession } from "@/lib/session";
import { computerCode } from "@/lib/validate";

/** The address that WeDesk Printer opens in the browser. Whoever is not logged in here does that first and then sees the question. */
export async function GET(_req: Request, { params }: RouteContext<"/connect/[code]">) {
  const code = computerCode.safeParse((await params).code).data ?? "";
  redirect((await currentSession()) ? `/dashboard/printer?code=${code}` : `/login?printer=${code}`);
}
