import type { Product } from "./api";

export type BudgetSource = "field" | "query";

/**
 * Reads a spending limit written in the shopper's own words:
 * "under 2000", "below ₹1,500", "within rs 999", "budget 3k", "max 2.5k", "₹1200".
 * Returns null when no plausible amount is mentioned.
 */
export function parseBudgetFromText(text: string): number | null {
  const amount = String.raw`(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|thousand)?`;
  const patterns = [
    new RegExp(String.raw`(?:under|below|less than|within|upto|up to|max(?:imum)?|budget(?: of| is)?|not more than)\s*${amount}`, "i"),
    new RegExp(String.raw`(?:₹|rs\.?|inr)\s*(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*(k|thousand)?`, "i"),
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    let value = Number(m[1].replace(/,/g, ""));
    if (m[2]) value *= 1000;
    if (Number.isFinite(value) && value >= 50 && value <= 1_000_000) return Math.round(value);
  }
  return null;
}

export function resolveBudget(
  explicit: number | null | undefined,
  query: string
): { budget: number | null; source: BudgetSource | null } {
  if (explicit && explicit > 0) return { budget: explicit, source: "field" };
  const parsed = parseBudgetFromText(query);
  return parsed ? { budget: parsed, source: "query" } : { budget: null, source: null };
}

export interface BudgetedBundle {
  bundle: Product[];
  total: number;
  /** Cheapest strongly relevant item (≥ half the top score), when nothing fits the budget. */
  closestOverBudget: Product | null;
}

/**
 * Greedy bundle in relevance order that never exceeds the budget, even for the first item.
 * Items with no relevance to the query are never used to pad the bundle.
 */
export function buildBudgetedBundle(
  ranked: Array<{ product: Product; score: number }>,
  budget: number | null,
  maxItems = 3
): BudgetedBundle {
  const relevant = ranked.filter((r) => r.score > 0 && r.product.stock > 0);
  const bundle: Product[] = [];
  let total = 0;
  for (const { product } of relevant) {
    if (bundle.length >= maxItems) break;
    if (budget !== null && total + product.price_inr > budget) continue;
    bundle.push(product);
    total += product.price_inr;
  }
  const topScore = relevant[0]?.score ?? 0;
  const strong = relevant.filter((r) => r.score >= topScore * 0.5);
  const closestOverBudget =
    bundle.length === 0 && budget !== null
      ? [...strong].sort((a, b) => a.product.price_inr - b.product.price_inr)[0]?.product ?? null
      : null;
  return { bundle, total, closestOverBudget };
}

/**
 * Turns a price-bucket code ("under_600", "600_to_1200", "2500_plus") into words a seller
 * reads ("Under ₹600", "₹600–1,200", "₹2,500+"). Returns null when there is no price.
 */
export function priceBucketLabel(bucket: string | null | undefined, symbol = "₹"): string | null {
  if (!bucket) return null;
  const n = (v: string) => `${symbol}${Number(v).toLocaleString("en-IN")}`;
  let m: RegExpMatchArray | null;
  if ((m = bucket.match(/^under_(\d+)$/))) return `Under ${n(m[1])}`;
  if ((m = bucket.match(/^(\d+)_to_(\d+)$/))) return `${n(m[1])}–${Number(m[2]).toLocaleString("en-IN")}`;
  if ((m = bucket.match(/^(\d+)_plus$/))) return `${n(m[1])}+`;
  if (bucket === "mid_tier") return "Mid-range price";
  return null;
}
