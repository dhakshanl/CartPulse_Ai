import { test } from "node:test";
import assert from "node:assert/strict";
import QRCode from "qrcode";
import { adShopUrl, whatsappLink, whatsappText } from "../adLink";

const AD = {
  personaId: 4,
  personaName: "Humid & Serum Seekers",
  headline: "Gel sunscreen that never feels sticky in Chennai humidity",
  productName: "HydraCloud Gel Sunscreen SPF 50",
  price: "₹549",
  query: "Will HydraCloud niacinamide gel feel sticky in Chennai humidity or clog oily pores? I need something under 600",
};
const ORIGIN = "https://cart-pulse-ai.vercel.app";

test("shop link carries the persona and the source", () => {
  const url = new URL(adShopUrl(ORIGIN, AD, "whatsapp", 50));
  assert.equal(url.searchParams.get("utm_source"), "whatsapp");
  assert.equal(url.searchParams.get("ad_persona"), "Humid & Serum Seekers");
  const q = url.searchParams.get("ad_query")!;
  assert.ok(q.length <= 50 && AD.query.startsWith(q), "shortened from the start");
  assert.ok(AD.query[q.length] === " ", "cut at a word boundary");
});

test("WhatsApp message has headline, product and a link that opens the store", () => {
  const text = whatsappText(AD, ORIGIN);
  assert.match(text, /\*Gel sunscreen that never feels sticky/);
  assert.match(text, /HydraCloud Gel Sunscreen SPF 50 · ₹549/);
  const link = text.match(/https:\/\/cart-pulse-ai\.vercel\.app\/app\?\S+/)![0];
  assert.equal(new URL(link).searchParams.get("tab"), "storefront");
});

test("wa.me QR stays small enough to scan easily", async () => {
  const link = whatsappLink(AD, ORIGIN);
  assert.ok(link.startsWith("https://wa.me/?text="));
  const qr = QRCode.create(link, { errorCorrectionLevel: "L" });
  assert.ok(qr.version <= 16, `QR version ${qr.version} is too dense`);
});
