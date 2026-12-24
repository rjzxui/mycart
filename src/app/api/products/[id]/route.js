import { getProductComparison } from "../../../lib/catalog";

export const runtime = "nodejs";

export async function GET(_request, { params }) {
  const id = Number(params?.id);
  if (!Number.isSafeInteger(id) || id < 1) return Response.json({ error: "Invalid product id." }, { status: 400 });
  try {
    const product = await getProductComparison(id);
    return product ? Response.json(product) : Response.json({ error: "Product not found." }, { status: 404 });
  } catch (error) {
    console.error("Could not load product comparison:", error);
    return Response.json({ error: "Product details are unavailable." }, { status: 500 });
  }
}
