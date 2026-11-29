export type SignalSource = "reddit_post" | "reddit_comment" | "youtube_comment" | "sample";

/** One anonymized shopper post. No author, handle or profile link is ever stored. */
export interface FetchedSignal {
  id: string;
  source: SignalSource;
  text: string;
  /** Public permalink of the thread or video the text came from. */
  url: string;
  /** Subreddit or video title, for aggregate attribution. */
  context: string;
}

export interface SourceLink {
  source: "reddit" | "youtube" | "sample";
  title: string;
  url: string;
  count: number;
}

export interface FetchResult {
  signals: FetchedSignal[];
  links: SourceLink[];
  error?: string;
}

export const USER_AGENT = "web:cartpulse-ai-research:0.1";

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 8000): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "User-Agent": USER_AGENT, ...(init.headers || {}) },
    signal: AbortSignal.timeout(timeoutMs),
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText} ${body.slice(0, 160)}`.trim());
  }
  return (await res.json()) as T;
}
