import { errorJson } from "@/lib/api";

export const runtime = "nodejs";

const notFound = async () =>
  errorJson(404, "Unknown API route. Available: POST/GET /api/events, GET /api/events/:runId, GET /api/events/:runId/report, POST /api/tick, GET /api/health, GET /api/activity.");

export const GET = notFound;
export const POST = notFound;
export const PUT = notFound;
export const DELETE = notFound;
export const PATCH = notFound;
