import { json } from "@/lib/api";
import { commitSha, setupStatus } from "@/lib/runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return json({ ok: true, commit: commitSha(), time: new Date().toISOString(), configured: setupStatus() });
}
