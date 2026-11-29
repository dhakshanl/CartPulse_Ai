// Text cleaning, privacy scrubbing and light enrichment for scraped social posts.
// Nothing here keeps author names, profile links, emails or phone numbers.

const ENTITY_MAP: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&nbsp;": " ",
};

const MD_LINK_RE = /\[([^\]]+)\]\((?:[^)]+)\)/g;
const URL_RE = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
const REDDIT_USER_RE = /(^|[\s(])\/?u\/[A-Za-z0-9_-]+/g;
const AT_HANDLE_RE = /(^|[\s(])@[A-Za-z0-9_.]{2,}/g;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){9,11}\d/g;

export function scrubText(raw: string): string {
  let text = raw;
  for (const [entity, ch] of Object.entries(ENTITY_MAP)) text = text.split(entity).join(ch);
  text = text
    .replace(MD_LINK_RE, "$1")
    .replace(URL_RE, " ")
    .replace(EMAIL_RE, " ")
    .replace(PHONE_RE, " ")
    .replace(REDDIT_USER_RE, "$1someone")
    .replace(AT_HANDLE_RE, "$1someone")
    .replace(/[*_>#`~|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > 420 ? `${text.slice(0, 417).trimEnd()}…` : text;
}

const JUNK = [/^\[(deleted|removed)\]$/i, /i am a bot/i, /^this post has been removed/i, /subscribe to my channel/i];

/** Keep posts long enough to carry intent and written mostly in Latin script. */
export function isUsefulSignal(text: string): boolean {
  if (text.length < 25) return false;
  if (text.split(/\s+/).length < 5) return false;
  if (JUNK.some((re) => re.test(text))) return false;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return letters > 0 && latin / letters > 0.6;
}

const INTENT_CUES = [
  "recommend", "suggest", "which", "best", "worth", "buy", "bought", "price", "under", "budget",
  "rs", "₹", "inr", "help", "review", "issue", "problem", "vs", "alternative", "looking for",
  "should i", "any good", "where", "returned", "quality", "original", "fake", "cheaper",
];

export function intentScore(text: string): number {
  const t = text.toLowerCase();
  return INTENT_CUES.reduce((s, cue) => (t.includes(cue) ? s + 1 : s), 0) + (t.includes("?") ? 1 : 0);
}

export function dedupeByText<T extends { text: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const it of items) {
    const key = it.text.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 90);
    if (key.length < 10 || seen.has(key)) continue;
    seen.add(key);
    out.push(it);
  }
  return out;
}

// City mentions → the region buckets the Places stage already understands.
const CITY_TO_REGION: [RegExp, string][] = [
  [/\b(mumbai|bombay|thane|navi mumbai|goa|surat)\b/i, "Mumbai & Coastal West"],
  [/\b(bangalore|bengaluru|blr|koramangala|indiranagar|whitefield)\b/i, "Bengaluru & Tech Hubs"],
  [/\b(delhi|ncr|gurgaon|gurugram|noida|faridabad|ghaziabad)\b/i, "Delhi NCR"],
  [/\b(jaipur|udaipur|ahmedabad|jodhpur|rajasthan|gujarat)\b/i, "Jaipur & Wedding Belt"],
  [/\b(chennai|hyderabad|secunderabad|coimbatore|madras)\b/i, "Chennai & Hyderabad"],
  [/\b(pune|nagpur|manipal|vellore)\b/i, "Pune & Student Hubs"],
  [/\b(kolkata|calcutta|bhubaneswar|guwahati)\b/i, "Kolkata & East"],
  [/\b(kochi|cochin|trivandrum|kerala)\b/i, "Kerala"],
  [/\b(lucknow|kanpur|patna|indore|bhopal|kota)\b/i, "Tier-2 Emerging Cities"],
];

export function inferRegion(text: string): string | undefined {
  for (const [re, region] of CITY_TO_REGION) if (re.test(text)) return region;
  return undefined;
}

export function inferPriceBucket(text: string): string {
  const m =
    text.match(/(?:₹|rs\.?|inr)\s?(\d[\d,]{1,6})/i) ||
    text.match(/(?:under|below|less than|within|budget(?: of)?)\s?(?:₹|rs\.?|inr)?\s?(\d[\d,]{1,6})/i) ||
    text.match(/(\d[\d,]{2,6})\s?(?:rs|rupees|inr|\/-)/i);
  if (!m) return "unspecified";
  const value = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(value) || value <= 0) return "unspecified";
  if (value < 600) return "under_600";
  if (value < 1200) return "600_to_1200";
  if (value < 2500) return "1200_to_2500";
  return "2500_plus";
}
