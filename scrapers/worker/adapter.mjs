import { PlaywrightCrawler, ThrottlingRequestManager } from "crawlee";
import { matchStore, readRobotsPolicy, stores } from "./policy.mjs";
export { matchStore, readRobotsPolicy };
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const money = (value) => {
  const number = Number(String(value ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(number) && number > 0 ? number : null;
};

function normalizeAvailability(value) {
  const text = String(value || "").toLowerCase();
  if (/outofstock|out of stock|sold out|unavailable/.test(text)) return "out_of_stock";
  if (/instock|in stock|available|add to cart/.test(text)) return "in_stock";
  return "unknown";
}

export async function discoverStoreProducts(store) {
  const baseUrl = `https://${store.hostname}/`;
  const policy = await readRobotsPolicy(baseUrl);
  if (!policy.allowed) throw new Error(policy.reason || `robots.txt disallows product discovery for ${store.name}.`);
  await wait(policy.delayMs);
  let products = [];
  const crawler = new PlaywrightCrawler({
    maxConcurrency: 1,
    maxRequestRetries: 1,
    requestHandlerTimeoutSecs: 45,
    navigationTimeoutSecs: 25,
    respectRobotsTxtFile: true,
    requestManager: new ThrottlingRequestManager({ domains: "all" }),
    requestHandler: async ({ page, request }) => {
      let payload;
      try { payload = JSON.parse(await page.locator("body").innerText()); }
      catch { throw new Error(`${store.name} listing endpoint did not render JSON.`); }
      const rawProducts = store.platform === "shopify" ? payload?.products : payload;
      if (!Array.isArray(rawProducts)) throw new Error(`${store.name} listing response did not contain a product list.`);
      products = rawProducts.flatMap((item) => {
        const title = item.title || item.name;
        const image = item.images?.[0]?.src || item.images?.[0]?.thumbnail || null;
        if (!title || !item.handle && !item.permalink) return [];
        const productUrl = item.permalink || new URL(`/products/${item.handle}`, baseUrl).href;
        const variants = store.platform === "shopify" ? (item.variants || []) : [];
        if (variants.length) return variants.map((variant) => ({
          store: store.name, hostname: store.hostname, category: store.category,
          url: `${productUrl}${variant.id ? `?variant=${variant.id}` : ""}`,
          name: title.trim(), brand: item.vendor || null, model: title.trim(),
          gtin: variant.barcode || null,
          sku: variant.sku || null, variant: variant.title && variant.title !== "Default Title" ? variant.title : "default",
          price: money(variant.price), image,
          availability: variant.available ? "in_stock" : "out_of_stock",
        })).filter((variant) => variant.price);
        const rawPrice = item.prices?.price
          ? Number(item.prices.price) / (10 ** Number(item.prices.currency_minor_unit || 2))
          : item.price;
        const price = money(rawPrice);
        if (!price) return [];
        return [{
          store: store.name, hostname: store.hostname, category: store.category,
          url: productUrl, name: title.trim(), brand: item.brand || null,
          model: title.trim(), sku: item.sku || null, variant: "default",
          price, image, availability: item.is_in_stock === false ? "out_of_stock" : "in_stock",
        }];
      });
    },
  });
  try {
    const endpoint = store.platform === "shopify"
      ? new URL("/products.json?limit=250", baseUrl).href
      : new URL("/wp-json/wc/store/v1/products?per_page=100&page=1", baseUrl).href;
    await crawler.run([endpoint]);
  } finally {
    await crawler.destroy();
  }
  return products;
}

function flattenJsonLd(value) {
  if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
  if (!value || typeof value !== "object") return [];
  if (value["@graph"]) return flattenJsonLd(value["@graph"]);
  return [value];
}

export async function scrapeProduct(url) {
  const store = matchStore(url);
  if (!store) throw new Error("Product URL is outside the configured store registry.");
  const policy = await readRobotsPolicy(url);
  if (!policy.allowed) throw new Error(policy.reason || `robots.txt disallows this product path for ${store.name}.`);
  await wait(policy.delayMs);

  let product;
  const crawler = new PlaywrightCrawler({
    maxConcurrency: 1,
    maxRequestRetries: 1,
    requestHandlerTimeoutSecs: 35,
    navigationTimeoutSecs: 25,
    respectRobotsTxtFile: true,
    requestManager: new ThrottlingRequestManager({ domains: "all" }),
    requestHandler: async ({ page, request, log }) => {
      const jsonLd = await page.locator('script[type="application/ld+json"]').allTextContents();
      const parsed = jsonLd.flatMap((raw) => { try { return flattenJsonLd(JSON.parse(raw)); } catch { return []; } });
      const schema = parsed.find((entry) => {
        const type = entry["@type"];
        return type === "Product" || (Array.isArray(type) && type.includes("Product"));
      });

      let shopify = null;
      let woo = null;
      if (store.platform === "shopify") {
        try {
          const productUrl = new URL(request.url);
          productUrl.pathname = `${productUrl.pathname.replace(/\/$/, "")}.js`;
          const response = await page.request.get(productUrl.href, { timeout: 10000 });
          if (response.ok()) shopify = await response.json();
        } catch (error) { log.debug(`Shopify product JSON unavailable: ${error.message}`); }
      }

      if (store.platform === "woocommerce") {
        try {
          const productUrl = new URL(request.url);
          const slug = productUrl.pathname.replace(/\/$/, "").split("/").pop();
          const apiUrl = new URL("/wp-json/wc/store/v1/products", productUrl.origin);
          apiUrl.searchParams.set("slug", slug);
          const response = await page.request.get(apiUrl.href, { timeout: 10000 });
          if (response.ok()) woo = (await response.json())?.[0] || null;
        } catch (error) { log.debug(`WooCommerce product API unavailable: ${error.message}`); }
      }

      const productName = shopify?.title || woo?.name || schema?.name || await page.locator("h1").first().textContent().catch(() => null);
      const selectedVariantId = new URL(request.url).searchParams.get("variant");
      const selectedVariant = shopify?.variants?.find((variant) => String(variant.id) === selectedVariantId) || shopify?.variants?.[0];
      const priceRaw = selectedVariant?.price ? Number(selectedVariant.price) / 100 : shopify?.price ? Number(shopify.price) / 100 : woo?.prices?.price ? Number(woo.prices.price) / (10 ** Number(woo.prices.currency_minor_unit || 2)) : schema?.offers?.price ?? schema?.offers?.[0]?.price;
      const price = money(priceRaw);
      const image = shopify?.featured_image || woo?.images?.[0]?.src || (Array.isArray(schema?.image) ? schema.image[0] : schema?.image) || await page.locator('meta[property="og:image"]').getAttribute("content").catch(() => null);
      const available = selectedVariant?.available ?? shopify?.available ?? (woo ? (woo.is_in_stock ? "in stock" : "out of stock") : null) ?? schema?.offers?.availability ?? schema?.offers?.[0]?.availability ?? await page.locator("body").innerText().catch(() => "");
      if (!productName?.trim() || !price) throw new Error(`Product data was incomplete on ${store.name}.`);
      const variants = (shopify?.variants || []).map((variant) => ({
        sku: variant.sku || null,
        name: [variant.public_title, variant.title].filter((part) => part && part !== "Default Title").join(" / ") || "default",
        price: money(Number(variant.price) / 100),
        available: variant.available,
      }));
      product = {
        store: store.name, hostname: store.hostname, category: store.category, url: request.url,
        name: productName.trim(), brand: shopify?.vendor || schema?.brand?.name || schema?.brand || null,
        model: productName.trim(), sku: selectedVariant?.sku || woo?.sku || schema?.sku || null,
        gtin: selectedVariant?.barcode || schema?.gtin || schema?.gtin13 || null,
        mpn: schema?.mpn || null,
        variant: selectedVariant?.title && selectedVariant.title !== "Default Title" ? selectedVariant.title : "default",
        image: typeof image === "string" ? new URL(image, request.url).href : null,
        price, currency: "INR", availability: normalizeAvailability(available), variants,
      };
    },
    failedRequestHandler: async ({ request }, error) => { throw new Error(`Could not read ${store.name} product page (${request.url}): ${error.message}`); },
  });
  try {
    await crawler.run([url]);
  } finally {
    await crawler.destroy();
  }
  if (!product) throw new Error(`No product data was extracted from ${store.name}.`);
  return product;
}
