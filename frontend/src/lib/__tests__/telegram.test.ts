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
  assert.equal(url.pathname, "/app");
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

// Stand-in for Telegram's Bot API: records calls and returns canned results.
function fakeTelegram(updates: unknown[], failMethods: string[] = []) {
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
    const method = String(input).split("/").pop()!;
    const body = JSON.parse(String(init?.body ?? "{}"));
    calls.push({ method, body });
    if (failMethods.includes(method)) return new Response(JSON.stringify({ ok: false, description: "Bad Request" }), { status: 400 });
    const result = method === "getUpdates" ? updates : method === "getMe" ? { username: "cartpulse_demo_bot" } : { message_id: 1 };
    return new Response(JSON.stringify({ ok: true, result }));
  }) as typeof fetch;
  return { calls, restore: () => (globalThis.fetch = realFetch) };
}

const NONCE = "aB3_x-9QwErTyUiOp";
const AD = sanitizeAd({ personaId: 1, personaName: "P", headline: "H", copy: "C", query: "q", imageUrl: "https://cdn.shopify.com/a.jpg" })!;

test("finds the chat that tapped Start with this code, ignoring others", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:fake";
  const t = fakeTelegram([
    { update_id: 1, message: { text: "/start someone_elses_code_xyz", chat: { id: 111, type: "private" } } },
    { update_id: 2, message: { text: `/start ${NONCE}`, chat: { id: 222, type: "group" } } },
    { update_id: 3, message: { text: `/start ${NONCE}`, chat: { id: 333, type: "private" } } },
  ]);
  try {
    const { findStartChat } = await import("../telegram");
    assert.equal(await findStartChat(NONCE), 333);
    assert.equal(await findStartChat("not_started_code_123"), null);
    assert.equal(t.calls[0].body.offset, -100);
  } finally {
    t.restore();
  }
});

test("sends a photo with Shop button, and falls back to text if Telegram rejects it", async () => {
  process.env.TELEGRAM_BOT_TOKEN = "123:fake";
  const { sendAd } = await import("../telegram");
  let t = fakeTelegram([]);
  try {
    await sendAd(333, AD, "https://cart-pulse-ai.vercel.app");
    assert.equal(t.calls[0].method, "sendPhoto");
    const markup = t.calls[0].body.reply_markup as { inline_keyboard: { url: string }[][] };
    assert.match(markup.inline_keyboard[0][0].url, /^https:\/\/cart-pulse-ai\.vercel\.app\/app\?tab=storefront/);
  } finally {
    t.restore();
  }
  t = fakeTelegram([], ["sendPhoto"]);
  try {
    await sendAd(333, AD, "http://localhost:3000");
    assert.deepEqual(t.calls.map((c) => c.method), ["sendPhoto", "sendMessage"]);
    assert.match(String(t.calls[1].body.text), /Shop: http:\/\/localhost:3000/);
  } finally {
    t.restore();
  }
});
