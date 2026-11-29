// The seller's runtime choice of research sources. Kept in this browser only; keys are sent with
// each research request and never stored on the server.
import type { LiveSourceId, ResearchSourceSettings, ResearchSourceStatus } from "./api";

const STORAGE_KEY = "cartpulse-sources";

export const EMPTY_SOURCE_SETTINGS: ResearchSourceSettings = { enabled: {}, keys: {} };

export function loadSourceSettings(): ResearchSourceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_SOURCE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ResearchSourceSettings>;
    return { enabled: parsed.enabled ?? {}, keys: parsed.keys ?? {} };
  } catch {
    return EMPTY_SOURCE_SETTINGS;
  }
}

export function saveSourceSettings(settings: ResearchSourceSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // storage full or disabled: keep it in memory only
  }
}

/** The seller's switch, or the server default when they have not touched it. */
export function isSourceOn(source: ResearchSourceStatus, settings: ResearchSourceSettings): boolean {
  return settings.enabled[source.id] ?? source.defaultOn;
}

/** The source can run: the server has a key, or the seller added one. */
export function sourceHasKey(source: ResearchSourceStatus, settings: ResearchSourceSettings): boolean {
  if (source.serverKey) return true;
  if (source.id === "youtube") return Boolean(settings.keys.youtubeKey?.trim());
  return Boolean(settings.keys.redditClientId?.trim() && settings.keys.redditClientSecret?.trim());
}

/** Sources that will actually read live posts on the next run. */
export function activeSources(
  available: ResearchSourceStatus[],
  settings: ResearchSourceSettings
): LiveSourceId[] {
  return available.filter((s) => isSourceOn(s, settings) && sourceHasKey(s, settings)).map((s) => s.id);
}

/** What to send with a research request. */
export function sourcesForRequest(
  available: ResearchSourceStatus[],
  settings: ResearchSourceSettings
): { enabled: LiveSourceId[]; keys: ResearchSourceSettings["keys"] } {
  const keys = Object.fromEntries(
    Object.entries(settings.keys)
      .map(([k, v]) => [k, v?.trim()] as const)
      .filter(([, v]) => Boolean(v))
  ) as ResearchSourceSettings["keys"];
  return { enabled: available.filter((s) => isSourceOn(s, settings)).map((s) => s.id), keys };
}
