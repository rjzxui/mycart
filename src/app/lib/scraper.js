
import { scrapeProduct as scrapeWithPlaywright } from "../../../scrapers/worker/adapter.mjs";
import { SUPPORTED_STORES as storeRegistry } from "./supportedSites.generated.js";

export const SUPPORTED_WEBSITES = new Set(
  storeRegistry.map((store) => store.name)
);

export class ProductScrapeError extends Error {
  constructor(message, { status = 422, cause } = {}) {
    super(message, { cause });
    this.name = "ProductScrapeError";
    this.status = status;
  }
}

export function getWebsite(productUrl) {
  let parsed;

  try {
    parsed = new URL(productUrl);
  } catch {
    throw new ProductScrapeError("A valid product URL is required.", {
      status: 400,
    });
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new ProductScrapeError("A valid http(s) product URL is required.", {
      status: 400,
    });
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const store = storeRegistry.find(
    (entry) =>
      hostname === entry.hostname ||
      hostname.endsWith(`.${entry.hostname}`)
  );

  if (!store) {
    throw new ProductScrapeError(`Unsupported store: ${parsed.hostname}`, {
      status: 400,
    });
  }

  return store.name;
}

export async function scrapeProduct(productUrl) {
  getWebsite(productUrl);

  try {
    const product = await scrapeWithPlaywright(productUrl);

    return {
      ...product,
      product_name: product.name,
      product_price: product.price,
      product_image_url: product.image || "",
    };
  } catch (error) {
    throw new ProductScrapeError(
      error?.message || "Could not read product data.",
      { cause: error }
    );
  }
}
