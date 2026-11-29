// Reddit Data API (app-only OAuth, client_credentials). Requires REDDIT_CLIENT_ID and
// REDDIT_CLIENT_SECRET from https://www.reddit.com/prefs/apps ("script" or "web app").
import { dedupeByText, isUsefulSignal, scrubText } from "./clean";
import { FetchedSignal, FetchResult, SourceLink, fetchJson } from "./types";

// Indian shopping / lifestyle communities searched first; a global "<query> india" search fills gaps.
const INDIAN_SUBREDDITS = [
  "IndianSkincareAddicts",
  "IndianFashionAddicts",
  "IndianMakeupAddicts",
  "IndianBeautyDeals",
  "india",
  "indiasocial",
  "bangalore",
  "mumbai",
  "delhi",
  "Chennai",
  "hyderabad",
  "pune",
];

interface TokenCache {
  token: string;
  expiresAt: number;
}
let tokenCache: TokenCache | null = null;

interface Listing<T> {
  data: { children: { kind: string; data: T }[] };
}
interface RedditPost {
  id: string;
  title: string;
  selftext: string;
  permalink: string;
  subreddit: string;
  over_18: boolean;
  num_comments: number;
  stickied: boolean;
}
interface RedditComment {
  id: string;
  body?: string;
  author?: string;
  stickied?: boolean;
}

/**
 * Reddit is opt-in: its free Data API tier is for non-commercial use, so it only
 * runs when REDDIT_ENABLED=true and keys are set. YouTube is the default live source.
 */
export function redditConfigured(): boolean {
  return (
    process.env.REDDIT_ENABLED?.trim().toLowerCase() === "true" &&
    Boolean(process.env.REDDIT_CLIENT_ID?.trim() && process.env.REDDIT_CLIENT_SECRET?.trim())
  );
}

async function getToken(): Promise<string> {
  if (tokenCache && tokenCache.expiresAt > Date.now() + 60_000) return tokenCache.token;
  const id = process.env.REDDIT_CLIENT_ID!.trim();
  const secret = process.env.REDDIT_CLIENT_SECRET!.trim();
  const json = await fetchJson<{ access_token: string; expires_in: number }>(
    "https://www.reddit.com/api/v1/access_token",
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    }
  );
  tokenCache = { token: json.access_token, expiresAt: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

async function search(token: string, path: string, params: Record<string, string>): Promise<RedditPost[]> {
  const qs = new URLSearchParams({ sort: "relevance", t: "year", limit: "25", raw_json: "1", ...params });
  const listing = await fetchJson<Listing<RedditPost>>(`https://oauth.reddit.com${path}?${qs}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return listing.data.children.map((c) => c.data).filter((p) => !p.over_18 && !p.stickied);
}

async function topComments(token: string, postId: string): Promise<RedditComment[]> {
  const res = await fetchJson<[Listing<RedditPost>, Listing<RedditComment>]>(
    `https://oauth.reddit.com/comments/${postId}?limit=30&depth=1&sort=top&raw_json=1`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return (res[1]?.data.children ?? [])
    .filter((c) => c.kind === "t1")
    .map((c) => c.data)
    // Author is read only to skip moderator bots; it is never stored.
    .filter((c) => !c.stickied && c.author !== "AutoModerator" && typeof c.body === "string");
}

export async function fetchReddit(query: string, maxSignals = 90): Promise<FetchResult> {
  if (!redditConfigured()) return { signals: [], links: [] };
  try {
    const token = await getToken();
    const [local, global] = await Promise.all([
      search(token, `/r/${INDIAN_SUBREDDITS.join("+")}/search`, { q: query, restrict_sr: "1" }).catch(() => []),
      search(token, "/search", { q: `${query} india` }).catch(() => []),
    ]);

    const posts = [...local, ...global].filter(
      (p, i, arr) => arr.findIndex((x) => x.id === p.id) === i
    );

    const signals: FetchedSignal[] = [];
    const links = new Map<string, SourceLink>();

    for (const p of posts) {
      const text = scrubText(`${p.title}. ${p.selftext || ""}`);
      if (!isUsefulSignal(text)) continue;
      const url = `https://www.reddit.com${p.permalink}`;
      signals.push({ id: `RDT-${p.id}`, source: "reddit_post", text, url, context: `r/${p.subreddit}` });
      links.set(p.id, { source: "reddit", title: `r/${p.subreddit} · ${scrubText(p.title).slice(0, 90)}`, url, count: 1 });
    }

    // Comments carry most of the buyer language; read the busiest threads.
    const busiest = [...posts].sort((a, b) => b.num_comments - a.num_comments).slice(0, 6);
    const commentLists = await Promise.all(busiest.map((p) => topComments(token, p.id).catch(() => [])));
    busiest.forEach((p, i) => {
      const url = `https://www.reddit.com${p.permalink}`;
      for (const c of commentLists[i]) {
        const text = scrubText(c.body!);
        if (!isUsefulSignal(text)) continue;
        signals.push({ id: `RDC-${c.id}`, source: "reddit_comment", text, url, context: `r/${p.subreddit}` });
        const link = links.get(p.id);
        if (link) link.count += 1;
      }
    });

    return { signals: dedupeByText(signals).slice(0, maxSignals), links: [...links.values()] };
  } catch (err) {
    return { signals: [], links: [], error: `Reddit: ${err instanceof Error ? err.message : "request failed"}` };
  }
}
