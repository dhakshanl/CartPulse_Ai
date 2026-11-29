import { test } from "node:test";
import assert from "node:assert/strict";
import { importShopifyCatalog, mapProductsJson, parseShopifyPrice } from "../shopify";

// Fixture shaped like Shopify's documented /products.json response.
const fixture = {
  products: [
    {
      handle: "haldi-kurta", title: "Chanderi Haldi Kurta",
      body_html: "<p>Soft <b>mulmul</b> lining &amp; organza dupatta</p>",
      vendor: "Rang", product_type: "Kurta Sets", tags: ["Haldi", "Festive"],
      variants: [{ sku: "RK-01", price: "1799.00", available: false }, { sku: "RK-02", price: "1899.00", available: true }],
      images: [{ src: "https://cdn.shopify.com/x.jpg" }],
    },
    {
      handle: "sold-out-ring", title: "Ring", body_html: null, vendor: "Rang", product_type: "",
      tags: "gift, ring", variants: [{ sku: null, price: 49900, available: false }], images: [],
    },
  ],
};
const out = mapProductsJson(fixture as never, "rang.myshopify.com");

test("parses decimal-string and integer-cent prices", () => {
  assert.equal(parseShopifyPrice("749.00"), 749);
  assert.equal(parseShopifyPrice(74900), 749);
});

test("maps products.json fields", () => {
  assert.equal(out[0].price_inr, 1899, "uses cheapest available variant");
  assert.equal(out[0].highlights, "Soft mulmul lining & organza dupatta");
  assert.equal(out[0].category, "Kurta Sets");
  assert.deepEqual(out[0].tags, ["haldi", "festive"]);
  assert.deepEqual([out[0].stock, out[0].stock_known], [1, false]);
  assert.equal(out[0].url, "https://rang.myshopify.com/products/haldi-kurta");
});

test("handles comma tags, missing type and sold-out items", () => {
  assert.deepEqual(out[1].tags, ["gift", "ring"]);
  assert.equal(out[1].category, "gift");
  assert.equal(out[1].stock, 0);
  assert.equal(out[1].price_inr, 499);
});

test("blocks stores that resolve to private networks", async () => {
  await assert.rejects(importShopifyCatalog({ store: "127.0.0.1" }));
  await assert.rejects(importShopifyCatalog({ store: "10.0.0.1.nip.io" }));
});

test("imports Shopify's demo store (network)", { skip: !process.env.NETWORK_TESTS }, async () => {
  const demo = await importShopifyCatalog({ demo: true });
  assert.equal(demo.currency, "CAD");
  assert.ok(demo.products.length > 10);
});
