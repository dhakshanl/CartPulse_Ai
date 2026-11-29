import { test } from "node:test";
import assert from "node:assert/strict";
import { buildBudgetedBundle, parseBudgetFromText, resolveBudget } from "../budget";

const P = (sku: string, price: number, stock = 10) => ({
  sku, name: sku, category: "c", price_inr: price, stock, rating: 4, tags: [], highlights: "",
});

test("reads budgets written in the shopper's message", () => {
  assert.equal(parseBudgetFromText("Haldi kurta set with cotton lining under 2000 delivered before Friday"), 2000);
  assert.equal(parseBudgetFromText("earrings below ₹1,500 please"), 1500);
  assert.equal(parseBudgetFromText("gift with budget 3k"), 3000);
  assert.equal(parseBudgetFromText("max 2.5k"), 2500);
  assert.equal(parseBudgetFromText("is it rs 999?"), 999);
  assert.equal(parseBudgetFromText("₹1200 serum"), 1200);
});

test("ignores numbers that are not budgets", () => {
  assert.equal(parseBudgetFromText("spf 50 for oily skin"), null);
  assert.equal(parseBudgetFromText("vegan probiotic 30 billion cfu"), null);
  assert.equal(parseBudgetFromText("calmed my skin in 5 days"), null);
});

test("budget box wins over the message", () => {
  assert.deepEqual(resolveBudget(3000, "under 2000"), { budget: 3000, source: "field" });
  assert.deepEqual(resolveBudget(null, "under 2000"), { budget: 2000, source: "query" });
});

const ranked = [
  { product: P("A", 1799), score: 0.5 },
  { product: P("B", 1599), score: 0.4 },
  { product: P("C", 1299), score: 0.3 },
  { product: P("Z", 100), score: 0 },
];

test("bundle never exceeds the budget", () => {
  const built = buildBudgetedBundle(ranked, 2000);
  assert.deepEqual(built.bundle.map((p) => p.sku), ["A"]);
  assert.equal(built.total, 1799);
});

test("without a budget, keeps relevant items only", () => {
  assert.deepEqual(buildBudgetedBundle(ranked, null).bundle.map((p) => p.sku), ["A", "B", "C"]);
});

test("nothing fits → empty bundle plus closest relevant option", () => {
  const tight = buildBudgetedBundle(ranked, 1000);
  assert.equal(tight.bundle.length, 0);
  assert.equal(tight.closestOverBudget?.sku, "C");
});

test("skips out-of-stock items", () => {
  assert.equal(buildBudgetedBundle([{ product: P("X", 100, 0), score: 1 }], null).bundle.length, 0);
});

test("closest option ignores weak matches", () => {
  const weak = buildBudgetedBundle(
    [{ product: P("ANARKALI", 2699), score: 0.6 }, { product: P("SUNSCREEN", 599), score: 0.1 }],
    500
  );
  assert.equal(weak.closestOverBudget?.sku, "ANARKALI");
});

test("price buckets read as prices", async () => {
  const { priceBucketLabel } = await import("../budget");
  assert.equal(priceBucketLabel("under_600"), "Under ₹600");
  assert.equal(priceBucketLabel("1200_to_2500"), "₹1,200–2,500");
  assert.equal(priceBucketLabel("2500_plus"), "₹2,500+");
  assert.equal(priceBucketLabel("unspecified"), null);
  assert.equal(priceBucketLabel(undefined), null);
});
