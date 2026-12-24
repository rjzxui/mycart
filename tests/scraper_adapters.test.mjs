import assert from "node:assert/strict";
import test from "node:test";
import { matchStore, readRobotsPolicy } from "../scrapers/worker/policy.mjs";

test("each configured vendor host resolves to its own adapter profile", () => {
  const cases = [
    ["https://altf4gear.com/products/a", "AltF4Gear"],
    ["https://clawgears.in/products/a", "ClawGears"],
    ["https://ctrlshiftstore.com/products/a", "CtrlShiftStore"],
    ["https://curiositycaps.in/products/a", "Curiosity Caps"],
    ["https://genesispc.in/products/a", "GenesisPC"],
    ["https://headphonezone.in/products/a", "Headphone Zone"],
    ["https://keyora.store/products/a", "Keyora"],
    ["https://kyorengg.com/products/a", "Kyoren"],
    ["https://loadout.co.in/products/a", "Loadout"],
    ["https://neomacro.in/products/a", "NeoMacro"],
    ["https://nmpc.in/products/a", "NMPC"],
    ["https://ryugear.in/products/a", "RyuGear"],
    ["https://stackskb.com/product/a", "StacksKB"],
    ["https://theaudiostore.in/products/a", "The Audio Store"],
    ["https://waimers.com/products/a", "Waimers"],
    ["https://xtro.gg/products/a", "XTRO"],
  ];
  for (const [url, name] of cases) assert.equal(matchStore(url)?.name, name);
  assert.equal(matchStore("https://notwaimers.com/products/a"), undefined);
});

test("robots rules choose the most specific allow or disallow path", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(
    "User-agent: *\nDisallow: /products\nAllow: /products/public\nCrawl-delay: 3\n",
    { status: 200 }
  );
  try {
    assert.equal((await readRobotsPolicy("https://store.example/products/private")).allowed, false);
    const publicRule = await readRobotsPolicy("https://store.example/products/public/item");
    assert.equal(publicRule.allowed, true);
    assert.equal(publicRule.delayMs, 3000);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("robots fetch errors fail closed", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("offline"); };
  try {
    const policy = await readRobotsPolicy("https://store.example/products/a");
    assert.equal(policy.allowed, false);
    assert.match(policy.reason, /verify robots/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
