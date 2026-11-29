// Shopify catalog import (server-side). Three sources:
//  1. the store's public storefront feed  https://<store>/products.json   (no setup)
//  2. the Storefront API with a public Storefront access token          (stores that block bots)
//  3. Shopify's official demo store, mock.shop                          (always-on demo)
// The server fetches user-supplied hosts, so every hop is checked against private networks.
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { Product } from "./api";

export type ShopifySource = "products.json" | "storefront-api" | "mock.shop";

export interface ShopifyImport {
  store: string;
  source: ShopifySource;
  currency: string | null;
  products: Product[];
  truncated: boolean;
  fetched_at: string;
}

export class ShopifyImportError extends Error {
  constructor(message: string, public status = 422) {
    super(message);
  }
}

const MAX_PRODUCTS = 250;
const UA = "CartPulseCatalogImport/0.1 (+catalog import requested by the store owner)";

// ───────────────────────── host safety ─────────────────────────

export function normalizeStoreHost(input: string): string {
  let raw = input.trim().toLowerCase();
  if (!raw) throw new ShopifyImportError("Enter your store address, e.g. yourstore.myshopify.com", 400);
  raw = raw.replace(/^[a-z]+:\/\//, "").split(/[/?#]/)[0].replace(/:\d+$/, "");
  if (!raw.includes(".")) raw = `${raw}.myshopify.com`;
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(raw) || raw.length > 253) {
    throw new ShopifyImportError("That doesn't look like a store address.", 400);
  }
  if (isIP(raw) || raw === "localhost" || raw.endsWith(".local") || raw.endsWith(".internal")) {
    throw new ShopifyImportError("Use the store's public web address.", 400);
  }
  return raw;
}

function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) || // CGNAT
      (a === 169 && b === 254) || // link-local / cloud metadata
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return v6 === "::" || v6 === "::1" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

async function assertPublicHost(host: string): Promise<void> {
  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true });
  } catch {
    throw new ShopifyImportError(`Couldn't find a website at ${host}.`);
  }
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new ShopifyImportError("That address points to a private network and can't be imported.", 400);
  }
}

/** fetch() that re-validates the host on every redirect hop. */
async function safeFetch(url: string, init: RequestInit = {}, hops = 3): Promise<Response> {
  let current = new URL(url);
  for (let i = 0; i <= hops; i++) {
    if (current.protocol !== "https:") throw new ShopifyImportError("Only https store addresses are supported.", 400);
    await assertPublicHost(normalizeStoreHost(current.hostname));
    const res = await fetch(current, {
      ...init,
      redirect: "manual",
      headers: { "User-Agent": UA, Accept: "application/json", ...(init.headers || {}) },
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location")!, current);
      continue;
    }
    return res;
  }
  throw new ShopifyImportError("The store redirected too many times.");
}

// ───────────────────────── mapping ─────────────────────────

function stripHtml(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function toProduct(p: {
  handle: string;
  title: string;
  productType?: string | null;
  vendor?: string | null;
  tags: string[];
  description: string;
  price: number;
  available: boolean;
  inventory?: number | null;
  sku?: string | null;
  image?: string | null;
  url: string;
  currency?: string | null;
}): Product {
  const tags = p.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 8);
  const known = typeof p.inventory === "number";
  return {
    sku: (p.sku || p.handle).slice(0, 60),
    name: p.title.slice(0, 120),
    category: (p.productType || tags[0] || p.vendor || "Shopify").slice(0, 60),
    sub_niche: p.vendor?.slice(0, 60) || undefined,
    price_inr: Math.round(p.price),
    stock: known ? Math.max(0, p.inventory!) : p.available ? 1 : 0,
    stock_known: known,
    rating: 0,
    tags,
    highlights: p.description.slice(0, 200),
    image_url: p.image || undefined,
    url: p.url,
    currency: p.currency || undefined,
  };
}

// ───────────────────────── sources ─────────────────────────

export interface JsonProduct {
  handle: string;
  title: string;
  body_html: string | null;
  vendor: string;
  product_type: string;
  tags: string[] | string;
  variants: { sku: string | null; price: string | number; available?: boolean }[];
  images: { src: string }[];
}

/**
 * Shopify's /products.json documents prices as decimal strings ("749.00"); its storefront AJAX
 * feeds use integer cents (74900). Accept both.
 */
export function parseShopifyPrice(price: string | number): number {
  if (typeof price === "number") return price / 100;
  return Number(price);
}

export function mapProductsJson(json: { products?: JsonProduct[] }, host: string): Product[] {
  const out: Product[] = [];
  for (const p of json.products ?? []) {
    const variants = p.variants ?? [];
    const available = variants.filter((v) => v.available !== false);
    const prices = (available.length ? available : variants)
      .map((v) => parseShopifyPrice(v.price))
      .filter((n) => Number.isFinite(n) && n >= 0);
    if (prices.length === 0) continue;
    out.push(
      toProduct({
        handle: p.handle,
        title: p.title,
        productType: p.product_type,
        vendor: p.vendor,
        tags: Array.isArray(p.tags) ? p.tags : String(p.tags || "").split(","),
        description: stripHtml(p.body_html || ""),
        price: Math.min(...prices),
        available: available.length > 0,
        sku: variants[0]?.sku,
        image: p.images?.[0]?.src,
        url: `https://${host}/products/${p.handle}`,
      })
    );
  }
  return out;
}

async function fromProductsJson(host: string): Promise<ShopifyImport> {
  const products: Product[] = [];
  let truncated = false;
  for (let page = 1; page <= 2; page++) {
    const res = await safeFetch(`https://${host}/products.json?limit=250&page=${page}`);
    if (res.status === 404) throw new ShopifyImportError(`${host} doesn't look like a Shopify store (no product feed).`);
    if (res.status === 401 || res.status === 403 || res.status === 429) {
      throw new ShopifyImportError(
        `${host} blocks automatic catalog access. Add a Storefront API token (Shopify admin → Sales channels → Headless) and try again.`
      );
    }
    if (!res.ok) throw new ShopifyImportError(`${host} returned ${res.status}.`);
    const text = await res.text();
    let json: { products?: JsonProduct[] };
    try {
      json = JSON.parse(text);
    } catch {
      throw new ShopifyImportError(
        `${host} didn't return a product feed. If it's protected, add a Storefront API token and try again.`
      );
    }
    const batch = json.products ?? [];
    products.push(...mapProductsJson(json, host));
    if (batch.length < 250) break;
    if (page === 2) truncated = true;
  }
  if (products.length === 0) throw new ShopifyImportError(`No published products found at ${host}.`);
  return {
    store: host,
    source: "products.json",
    currency: null,
    products: products.slice(0, MAX_PRODUCTS),
    truncated: truncated || products.length > MAX_PRODUCTS,
    fetched_at: new Date().toISOString(),
  };
}

const STOREFRONT_QUERY = `query Products($cursor: String) {
  shop { name paymentSettings { currencyCode } }
  products(first: 100, after: $cursor) {
    pageInfo { hasNextPage endCursor }
    edges { node {
      handle title description productType vendor tags availableForSale onlineStoreUrl
      priceRange { minVariantPrice { amount currencyCode } }
      featuredImage { url }
      variants(first: 1) { edges { node { sku quantityAvailable } } }
    } }
  }
}`;

interface StorefrontNode {
  handle: string;
  title: string;
  description: string;
  productType: string;
  vendor: string;
  tags: string[];
  availableForSale: boolean;
  onlineStoreUrl: string | null;
  priceRange: { minVariantPrice: { amount: string; currencyCode: string } };
  featuredImage: { url: string } | null;
  variants: { edges: { node: { sku: string | null; quantityAvailable: number | null } }[] };
}

async function fromStorefront(host: string, token: string | null, source: ShopifySource): Promise<ShopifyImport> {
  const endpoint = source === "mock.shop" ? "https://mock.shop/api" : `https://${host}/api/2024-10/graphql.json`;
  const products: Product[] = [];
  let currency: string | null = null;
  let cursor: string | null = null;
  let truncated = false;

  for (let page = 0; page < 3; page++) {
    const res = await safeFetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "X-Shopify-Storefront-Access-Token": token } : {}),
      },
      body: JSON.stringify({ query: STOREFRONT_QUERY, variables: { cursor } }),
    });
    if (res.status === 401 || res.status === 403) throw new ShopifyImportError("Shopify rejected the Storefront API token.");
    if (!res.ok) throw new ShopifyImportError(`Storefront API returned ${res.status}.`);
    const json = (await res.json()) as {
      data?: {
        shop?: { paymentSettings?: { currencyCode?: string } };
        products: { pageInfo: { hasNextPage: boolean; endCursor: string }; edges: { node: StorefrontNode }[] };
      };
      errors?: { message: string }[];
    };
    if (!json.data) throw new ShopifyImportError(`Storefront API error: ${json.errors?.[0]?.message ?? "no data"}`);
    currency = currency ?? json.data.shop?.paymentSettings?.currencyCode ?? null;
    for (const { node: n } of json.data.products.edges) {
      const variant = n.variants.edges[0]?.node;
      products.push(
        toProduct({
          handle: n.handle,
          title: n.title,
          productType: n.productType,
          vendor: n.vendor,
          tags: n.tags,
          description: n.description,
          price: Number(n.priceRange.minVariantPrice.amount),
          available: n.availableForSale,
          inventory: variant?.quantityAvailable ?? null,
          sku: variant?.sku,
          image: n.featuredImage?.url,
          url: n.onlineStoreUrl || `https://${host}/products/${n.handle}`,
          currency: n.priceRange.minVariantPrice.currencyCode,
        })
      );
      currency = currency ?? n.priceRange.minVariantPrice.currencyCode;
    }
    const info = json.data.products.pageInfo;
    if (!info.hasNextPage || products.length >= MAX_PRODUCTS) {
      truncated = info.hasNextPage || products.length > MAX_PRODUCTS;
      break;
    }
    cursor = info.endCursor;
  }
  if (products.length === 0) throw new ShopifyImportError("The store has no products available to the Storefront API.");
  return {
    store: host,
    source,
    currency,
    products: products.slice(0, MAX_PRODUCTS),
    truncated,
    fetched_at: new Date().toISOString(),
  };
}

export async function importShopifyCatalog(opts: {
  store?: string;
  token?: string;
  demo?: boolean;
}): Promise<ShopifyImport> {
  if (opts.demo) return fromStorefront("mock.shop", null, "mock.shop");
  const host = normalizeStoreHost(opts.store ?? "");
  const token = opts.token?.trim() || null;
  if (token) {
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(token)) throw new ShopifyImportError("That Storefront token looks malformed.", 400);
    return fromStorefront(host, token, "storefront-api");
  }
  return fromProductsJson(host);
}
