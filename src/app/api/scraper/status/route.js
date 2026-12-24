import { getDatabase } from "../../../lib/database";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  try {
    const db = await getDatabase();
    const runs = await db.all(`
      SELECT r.id, v.name AS vendor, r.status, r.started_at, r.finished_at,
        r.products_seen, r.products_updated, r.error
      FROM scrape_runs r LEFT JOIN vendors v ON v.id = r.vendor_id
      ORDER BY r.id DESC LIMIT 24`);
    const latestSuccess = await db.get(
      "SELECT MAX(finished_at) AS last_successful_at FROM scrape_runs WHERE status = 'success'"
    );
    const now = new Date();
    const next = new Date(now);
    next.setUTCHours(2, 15, 0, 0);
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
    return Response.json({
      runs,
      lastSuccessfulAt: latestSuccess?.last_successful_at || null,
      nextScheduledAt: next.toISOString(),
      currentStatus: runs.some((run) => run.status === "running") ? "running" : "idle",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Could not load scraper status:", error);
    return Response.json({ error: "Scraper status is unavailable." }, { status: 500 });
  }
}
