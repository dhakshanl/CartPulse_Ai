// Which live sources a research run reads, chosen at runtime by the seller.
// A source runs when it is switched on AND has keys: the server's own (env vars) or keys the
// seller pasted in their browser. Seller keys are used for that one request and never stored.
import { RedditCredentials, redditOnByDefault, serverRedditCredentials } from "./reddit";
import { serverYouTubeKey } from "./youtube";

export const LIVE_SOURCE_IDS = ["youtube", "reddit"] as const;
export type LiveSourceId = (typeof LIVE_SOURCE_IDS)[number];

/** Keys a seller can bring for one request. */
export interface SellerSourceKeys {
  youtubeKey?: string;
  redditClientId?: string;
  redditClientSecret?: string;
}

/** What the research bar shows for each source. */
export interface SourceStatus {
  id: LiveSourceId;
  label: string;
  /** The server has its own key for this source. */
  serverKey: boolean;
  /** Runs when the seller has not chosen. */
  defaultOn: boolean;
  /** Shown next to the switch. */
  note: string;
}

export function sourceStatuses(): SourceStatus[] {
  const yt = Boolean(serverYouTubeKey());
  const rd = Boolean(serverRedditCredentials());
  return [
    {
      id: "youtube",
      label: "YouTube",
      serverKey: yt,
      defaultOn: yt,
      note: "Review comments on Indian YouTube videos.",
    },
    {
      id: "reddit",
      label: "Reddit",
      serverKey: rd,
      defaultOn: rd && redditOnByDefault(),
      note: "Indian shopping subreddits. Reddit's free API is for non-commercial use.",
    },
  ];
}

/** Sources that run when the seller has not chosen (the old env-only behaviour). */
export function defaultSources(): LiveSourceId[] {
  return sourceStatuses()
    .filter((s) => s.defaultOn)
    .map((s) => s.id);
}

export interface ResolvedSources {
  youtubeKey: string | null;
  reddit: RedditCredentials | null;
  /** Switched on but skipped, and why. */
  skipped: string[];
}

export function resolveSources(
  requested: LiveSourceId[] | null | undefined,
  keys: SellerSourceKeys = {}
): ResolvedSources {
  const wanted = new Set(requested ?? defaultSources());
  const skipped: string[] = [];

  let youtubeKey: string | null = null;
  if (wanted.has("youtube")) {
    youtubeKey = keys.youtubeKey || serverYouTubeKey();
    if (!youtubeKey) skipped.push("YouTube is on but has no API key");
  }

  let reddit: RedditCredentials | null = null;
  if (wanted.has("reddit")) {
    reddit =
      keys.redditClientId && keys.redditClientSecret
        ? { clientId: keys.redditClientId, clientSecret: keys.redditClientSecret }
        : serverRedditCredentials();
    if (!reddit) skipped.push("Reddit is on but has no client ID and secret");
  }

  return { youtubeKey, reddit, skipped };
}

const KEY_RE = /^[A-Za-z0-9_\-.]{8,120}$/;

function cleanKey(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  return KEY_RE.test(v) ? v : undefined;
}

/** Parse the `sources` field of a request body. Missing → null (use the defaults). */
export function sanitizeSources(value: unknown): LiveSourceId[] | null {
  if (!Array.isArray(value)) return null;
  return LIVE_SOURCE_IDS.filter((id) => value.includes(id));
}

/** Parse the `keys` field of a request body. Anything that does not look like a key is dropped. */
export function sanitizeSellerKeys(value: unknown): SellerSourceKeys {
  if (!value || typeof value !== "object") return {};
  const v = value as Record<string, unknown>;
  return {
    youtubeKey: cleanKey(v.youtube_key),
    redditClientId: cleanKey(v.reddit_client_id),
    redditClientSecret: cleanKey(v.reddit_client_secret),
  };
}
