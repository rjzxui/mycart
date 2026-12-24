import { getProductComparisons } from "../../lib/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    const query = new URL(request.url).searchParams;
    return Response.json(await getProductComparisons({
      search: query.get("q") || "",
      category: query.get("category") || "",
      sort: query.get("sort") || "lowest",
    }));
  } catch (error) {
    console.error("Could not load vendor comparisons:", error);
    return Response.json({ error: "Product comparisons are unavailable." }, { status: 500 });
  }
}
