import { timingSafeEqual } from "node:crypto";
import { runDailyUpdate } from "../../../../../scrapers/worker/schedule.mjs";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function POST(request) {
  const expected = process.env.ADMIN_SCRAPE_TOKEN || "";
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  if (!expected || expectedBuffer.length !== suppliedBuffer.length || !timingSafeEqual(expectedBuffer, suppliedBuffer)) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }
  try {
    if (!process.env.WORKER_DATABASE_URL) {
      return Response.json({ error: "Manual scraper connection is not configured." }, { status: 503 });
    }
    const result = await runDailyUpdate({ databaseUrl: process.env.WORKER_DATABASE_URL });
    return Response.json(result, { status: result.skipped ? 409 : 200 });
  } catch (error) {
    console.error("Protected manual scraper run failed:", error);
    return Response.json({ error: "The scraper run failed. Check worker logs." }, { status: 500 });
  }
}
