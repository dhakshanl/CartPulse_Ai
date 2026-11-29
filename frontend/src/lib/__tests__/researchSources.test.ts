import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  defaultSources,
  resolveSources,
  sanitizeSellerKeys,
  sanitizeSources,
  sourceStatuses,
} from "../research/sources";
import { activeSources, sourcesForRequest } from "../researchSources";
import type { ResearchSourceStatus } from "../api";

const ENV = ["YOUTUBE_API_KEY", "REDDIT_ENABLED", "REDDIT_CLIENT_ID", "REDDIT_CLIENT_SECRET"];

beforeEach(() => {
  for (const k of ENV) delete process.env[k];
});

test("with no server keys nothing runs by default", () => {
  assert.deepEqual(defaultSources(), []);
  const r = resolveSources(null);
  assert.equal(r.youtubeKey, null);
  assert.equal(r.reddit, null);
});

test("server YouTube key is on by default; server Reddit keys need REDDIT_ENABLED", () => {
  process.env.YOUTUBE_API_KEY = "server-yt-key-123";
  process.env.REDDIT_CLIENT_ID = "server-reddit-id";
  process.env.REDDIT_CLIENT_SECRET = "server-reddit-secret";
  assert.deepEqual(defaultSources(), ["youtube"]);
  process.env.REDDIT_ENABLED = "true";
  assert.deepEqual(defaultSources(), ["youtube", "reddit"]);
});

test("seller can switch Reddit on at runtime using the server's keys", () => {
  process.env.REDDIT_CLIENT_ID = "server-reddit-id";
  process.env.REDDIT_CLIENT_SECRET = "server-reddit-secret";
  const status = sourceStatuses().find((s) => s.id === "reddit")!;
  assert.equal(status.serverKey, true);
  assert.equal(status.defaultOn, false);
  const r = resolveSources(["reddit"]);
  assert.deepEqual(r.reddit, { clientId: "server-reddit-id", clientSecret: "server-reddit-secret" });
  assert.equal(r.youtubeKey, null, "YouTube was switched off");
});

test("seller keys are used when the server has none, and a missing key is reported", () => {
  const r = resolveSources(["youtube", "reddit"], { youtubeKey: "seller-yt-key-1" });
  assert.equal(r.youtubeKey, "seller-yt-key-1");
  assert.equal(r.reddit, null);
  assert.equal(r.skipped.length, 1);
  assert.match(r.skipped[0], /Reddit/);
});

test("request parsing keeps only known sources and key-shaped values", () => {
  assert.equal(sanitizeSources(undefined), null);
  assert.deepEqual(sanitizeSources(["reddit", "tiktok", 3]), ["reddit"]);
  assert.deepEqual(sanitizeSources([]), []);
  const keys = sanitizeSellerKeys({
    youtube_key: "  AIzaSyA-good_key.123  ",
    reddit_client_id: "bad id with spaces",
    reddit_client_secret: "x".repeat(500),
  });
  assert.equal(keys.youtubeKey, "AIzaSyA-good_key.123");
  assert.equal(keys.redditClientId, undefined);
  assert.equal(keys.redditClientSecret, undefined);
});

test("browser side: a switched-on source without any key is not active but is still sent", () => {
  const available: ResearchSourceStatus[] = [
    { id: "youtube", label: "YouTube", serverKey: true, defaultOn: true, note: "" },
    { id: "reddit", label: "Reddit", serverKey: false, defaultOn: false, note: "" },
  ];
  const settings = { enabled: { reddit: true }, keys: { youtubeKey: "  " } };
  assert.deepEqual(activeSources(available, settings), ["youtube"]);
  const req = sourcesForRequest(available, settings);
  assert.deepEqual(req.enabled, ["youtube", "reddit"]);
  assert.deepEqual(req.keys, {}, "blank keys are not sent");
  const off = sourcesForRequest(available, { enabled: { youtube: false }, keys: {} });
  assert.deepEqual(off.enabled, []);
});
