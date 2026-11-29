// YouTube Data API v3. Requires YOUTUBE_API_KEY (Google Cloud → APIs & Services → Credentials,
// with "YouTube Data API v3" enabled). Quota: search = 100 units, each commentThreads page = 1 unit,
// default 10,000 units/day ≈ 90 research runs/day.
import { dedupeByText, isUsefulSignal, scrubText } from "./clean";
import { FetchedSignal, FetchResult, SourceLink, fetchJson } from "./types";

interface SearchResponse {
  items: { id: { videoId: string }; snippet: { title: string; channelTitle: string } }[];
}
interface CommentThreadsResponse {
  items: { id: string; snippet: { topLevelComment: { snippet: { textOriginal: string } } } }[];
}

/** The server's own key, if set. A seller can also pass their own key per request. */
export function serverYouTubeKey(): string | null {
  return process.env.YOUTUBE_API_KEY?.trim() || null;
}

export function youtubeConfigured(): boolean {
  return Boolean(serverYouTubeKey());
}

const API = "https://www.googleapis.com/youtube/v3";

export async function fetchYouTube(
  query: string,
  apiKey: string | null = serverYouTubeKey(),
  maxSignals = 90
): Promise<FetchResult> {
  // Switched off, or no key: the caller already says why.
  if (!apiKey) return { signals: [], links: [] };
  const headers = { "X-goog-api-key": apiKey };
  try {
    const qs = new URLSearchParams({
      part: "snippet",
      type: "video",
      maxResults: "6",
      q: `${query} review`,
      regionCode: "IN",
      relevanceLanguage: "en",
      safeSearch: "moderate",
    });
    const search = await fetchJson<SearchResponse>(`${API}/search?${qs}`, { headers });
    const videos = search.items.filter((v) => v.id?.videoId);

    const threads = await Promise.all(
      videos.map((v) =>
        fetchJson<CommentThreadsResponse>(
          `${API}/commentThreads?${new URLSearchParams({
            part: "snippet",
            videoId: v.id.videoId,
            maxResults: "40",
            order: "relevance",
            textFormat: "plainText",
          })}`,
          { headers }
          // Comments disabled on a video returns 403: skip that video.
        ).catch(() => ({ items: [] }) as CommentThreadsResponse)
      )
    );

    const signals: FetchedSignal[] = [];
    const links: SourceLink[] = [];
    videos.forEach((v, i) => {
      const url = `https://www.youtube.com/watch?v=${v.id.videoId}`;
      const title = scrubText(v.snippet.title);
      let count = 0;
      for (const item of threads[i].items) {
        const text = scrubText(item.snippet.topLevelComment.snippet.textOriginal);
        if (!isUsefulSignal(text)) continue;
        signals.push({ id: `YTC-${item.id}`, source: "youtube_comment", text, url, context: title });
        count += 1;
      }
      if (count > 0) links.push({ source: "youtube", title, url, count });
    });

    return { signals: dedupeByText(signals).slice(0, maxSignals), links };
  } catch (err) {
    return { signals: [], links: [], error: `YouTube: ${err instanceof Error ? err.message : "request failed"}` };
  }
}
