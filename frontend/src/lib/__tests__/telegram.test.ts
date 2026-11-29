import { test } from "node:test";
import assert from "node:assert/strict";
import { adText, isValidNonce, sanitizeAd, shopUrl } from "../telegram";

test("accepts only long random-looking nonces", () => {
  assert.equal(isValidNonce("aB3_x-9QwErTyUiOp"), true);
  assert.equal(isValidNonce("short"), false);
  assert.equal(isValidNonce("has spaces in it 123456"), false);
  assert.equal(isValidNonce(42), false);
});

test("sanitizes the ad payload from the browser", () => {
  const ad = sanitizeAd({
    personaId: 3,
    personaName: "  Humid & Serum Seekers ",
    headline: "Gel sunscreen that never feels sticky",
    copy: "x".repeat(900),
    imageUrl: "http://insecure.example/img.jpg",
    productUrl: "javascript:alert(1)",
    query: "gel sunscreen for oily skin under 600",
  });
  assert.ok(ad);
  assert.equal(ad.personaName, "Humid & Serum Seekers");
  assert.equal(ad.copy.length, 400);
  assert.equal(ad.imageUrl, undefined, "only https images");
  assert.equal(ad.productUrl, undefined, "only https links");
  assert.equal(sanitizeAd({ personaName: "x" }), null, "headline required");
  assert.equal(sanitizeAd("nope"), null);
});

test("shop link opens the storefront with persona context", () => {
  const ad = sanitizeAd({ personaId: 2, personaName: "Hostel Acne Fighters", headline: "Clear skin under ₹600", copy: "c", query: "acne serum" })!;
  const url = new URL(shopUrl("https://cart-pulse-ai.vercel.app", ad));
  assert.equal(url.origin, "https://cart-pulse-ai.vercel.app");
  assert.equal(url.searchParams.get("tab"), "storefront");
  assert.equal(url.searchParams.get("ad_persona"), "Hostel Acne Fighters");
  assert.equal(url.searchParams.get("ad_query"), "acne serum");
  assert.equal(url.searchParams.get("utm_campaign"), "persona_2");
});

test("message text includes headline, product and why it was sent", () => {
  const ad = sanitizeAd({ personaId: 1, personaName: "P", headline: "H", copy: "C", productName: "Serum", price: "₹549", query: "q" })!;
  const text = adText(ad);
  assert.match(text, /📣 H/);
  assert.match(text, /Serum · ₹549/);
  assert.match(text, /because you tapped Start/);
});
