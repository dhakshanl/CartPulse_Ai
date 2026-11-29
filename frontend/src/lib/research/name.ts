// Persona names + ad kits for each cluster. Gemini when available, plain fallback otherwise.
import type { AdKit } from "../api";
import { describeGeminiError, geminiFailure } from "./geminiError";

export interface ClusterBrief {
  keywords: string[];
  samples: string[];
  priceBucket: string;
  size: number;
}

export interface PersonaCopy {
  persona_name: string;
  tagline: string;
  pain_points: string[];
  buying_triggers: string[];
  ad_kit: AdKit;
}

function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function fallbackCopy(product: string, b: ClusterBrief, idx: number): PersonaCopy {
  const [k1 = product, k2 = "value"] = b.keywords;
  const corpus = b.samples.join(" ").toLowerCase();
  // Keep real phrases together ("anti tarnish"), otherwise join two themes.
  const phrase = corpus.includes(`${k1} ${k2}`)
    ? `${k1} ${k2}`
    : corpus.includes(`${k2} ${k1}`)
      ? `${k2} ${k1}`
      : null;
  const name = phrase ? `${titleCase(phrase)} Seekers` : `${titleCase(k1)} & ${titleCase(k2)} Seekers`;
  return {
    persona_name: b.keywords.length ? name : `${titleCase(product)} Shoppers ${idx + 1}`,
    tagline: b.keywords.length
      ? `Their posts keep coming back to ${b.keywords.slice(0, 3).join(", ")}.`
      : `A smaller group of ${product} shoppers with mixed questions.`,
    pain_points: b.samples.slice(0, 3).map((s) => (s.length > 110 ? `${s.slice(0, 107)}…` : s)),
    buying_triggers: [`Clear proof on ${k1}`, `Honest comparison on ${k2}`, "Transparent price and returns"],
    ad_kit: {
      meta_google_keywords: b.keywords.slice(0, 6).map((k) => `${product} ${k}`),
      negative_exclusions: ["free", "giveaway", "second hand", "repair"],
      ad_headlines: [`${titleCase(product)} that gets ${k1} right`, `Answers on ${k1} & ${k2}, upfront`],
      ad_primary_copy: `Shoppers keep asking about ${b.keywords.slice(0, 3).join(", ")}. Our ${product} answers that before you buy.`,
      instagram_reel_hook: `Everyone asks about ${k1} before buying ${product}. Here's the honest answer.`,
      whatsapp_recovery_msg: `Hi! Still deciding on ${product}? Reply with your question about ${k1} and we'll help you choose.`,
      recommended_bundle_angle: `Bundle around ${k1} + ${k2}`,
    },
  };
}

const str = (v: unknown, fb: string) => (typeof v === "string" && v.trim() ? v.trim() : fb);
const arr = (v: unknown, fb: string[]) =>
  Array.isArray(v) && v.every((x) => typeof x === "string") && v.length > 0 ? (v as string[]).slice(0, 6) : fb;

export async function namePersonas(
  product: string,
  briefs: ClusterBrief[]
): Promise<{ copies: PersonaCopy[]; backend: string }> {
  const fallback = briefs.map((b, i) => fallbackCopy(product, b, i));
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return { copies: fallback, backend: "keyword-template (no Gemini key)" };

  const model = process.env.GEMINI_CHAT_MODEL?.trim() || "gemini-3.5-flash-lite";
  const groups = briefs
    .map(
      (b, i) =>
        `GROUP ${i} (${b.size} posts, typical budget ${b.priceBucket}; distinctive words: ${b.keywords.join(", ")})\n` +
        b.samples.map((s) => `- ${s.slice(0, 220)}`).join("\n")
    )
    .join("\n\n");

  const prompt =
    `You are a marketing analyst for an Indian D2C seller of "${product}". Below are anonymized public posts ` +
    `from Reddit and YouTube, already clustered into ${briefs.length} buyer groups. For EACH group, in order, ` +
    `describe the buyer persona using ONLY what the posts say. Do not invent statistics, brands or people. ` +
    `Return JSON: {"personas":[{"persona_name": short 2-5 word name, "tagline": one sentence, ` +
    `"pain_points": 3 strings, "buying_triggers": 3 strings, "meta_google_keywords": 6 strings, ` +
    `"negative_exclusions": 4 strings, "ad_headlines": 3 strings, "ad_primary_copy": 2 sentences, ` +
    `"instagram_reel_hook": 1 sentence, "whatsapp_recovery_msg": 1-2 sentences, "recommended_bundle_angle": 1 sentence}]}. ` +
    `Persona names must be distinct.\n\n${groups}`;

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
        }),
        signal: AbortSignal.timeout(15000),
      }
    );
    if (!res.ok) throw await geminiFailure(res);
    const json = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    const parsed = JSON.parse(text) as { personas?: Record<string, unknown>[] };
    const list = parsed.personas ?? [];
    if (list.length !== briefs.length) throw new Error("persona count mismatch");

    const copies = list.map((p, i): PersonaCopy => {
      const fb = fallback[i];
      return {
        persona_name: str(p.persona_name, fb.persona_name),
        tagline: str(p.tagline, fb.tagline),
        pain_points: arr(p.pain_points, fb.pain_points),
        buying_triggers: arr(p.buying_triggers, fb.buying_triggers),
        ad_kit: {
          meta_google_keywords: arr(p.meta_google_keywords, fb.ad_kit.meta_google_keywords),
          negative_exclusions: arr(p.negative_exclusions, fb.ad_kit.negative_exclusions),
          ad_headlines: arr(p.ad_headlines, fb.ad_kit.ad_headlines),
          ad_primary_copy: str(p.ad_primary_copy, fb.ad_kit.ad_primary_copy),
          instagram_reel_hook: str(p.instagram_reel_hook, fb.ad_kit.instagram_reel_hook),
          whatsapp_recovery_msg: str(p.whatsapp_recovery_msg, fb.ad_kit.whatsapp_recovery_msg),
          recommended_bundle_angle: str(p.recommended_bundle_angle, fb.ad_kit.recommended_bundle_angle),
        },
      };
    });
    return { copies, backend: model };
  } catch (err) {
    return { copies: fallback, backend: `keyword-template (Gemini naming failed: ${describeGeminiError(err)})` };
  }
}
