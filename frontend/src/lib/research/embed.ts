// Text → vectors. Gemini embeddings when GEMINI_API_KEY is set, otherwise TF-IDF.

import { describeGeminiError, geminiFailure } from "./geminiError";

const GEMINI_EMBED_MODEL = "gemini-embedding-001";
const STOP = new Set(
  (
    "a an the and or but if of to in on for with at by from as is are was were be been being it its this that these " +
    "those i me my we our you your he she they them their his her what which who whom do does did doing have has had " +
    "having not no so too very can will just should would could also than then there here about into over after before " +
    "up down out off again more most some any all each only own same such both few other am im ive dont didnt doesnt " +
    "cant wont isnt arent really get got like one even much still use used using need needs needed looking " +
    "want wants wanted under year years old please help buy bought best good great thanks anyone someone know " +
    "think make made going well way day days time times thing things lot new without within every since " +
    // Comment filler that says nothing about the buyer.
    "makes gives give when where don type suggest suggestion suggestions reply sister sir mam maam bro bhai " +
    "plz pls ur u video channel review product products amazing awesome nice love loved try tried version " +
    // Common Hinglish / Hindi filler (YouTube India comments mix languages).
    "hai hain ho hota hoti hote tha thi the bhi kar karo karna karne kiya kya koi ke ki ka ko se mein me main " +
    "jab phir toh aur ye yeh wo woh nahi nhi na bahut bohot lene liya raha rahi rahe sab kuch apna apne pura " +
    "acha accha achha mujhe mera meri hum tum aap"
  ).split(" ")
);

export interface EmbeddingResult {
  vectors: number[][];
  backend: string;
}

function l2normalize(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9₹\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
}

export function tfidfVectors(texts: string[], maxVocab = 800): number[][] {
  const docs = texts.map((t) => {
    const toks = tokenize(t);
    const bigrams = toks.slice(1).map((w, i) => `${toks[i]}_${w}`);
    return [...toks, ...bigrams];
  });
  const df = new Map<string, number>();
  for (const d of docs) for (const term of new Set(d)) df.set(term, (df.get(term) || 0) + 1);

  const vocab = [...df.entries()]
    .filter(([, c]) => c >= 2 && c < texts.length * 0.6)
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxVocab)
    .map(([term]) => term);
  const index = new Map(vocab.map((t, i) => [t, i]));
  const n = texts.length;

  return docs.map((d) => {
    const v = new Array<number>(vocab.length).fill(0);
    const tf = new Map<string, number>();
    for (const term of d) if (index.has(term)) tf.set(term, (tf.get(term) || 0) + 1);
    for (const [term, count] of tf) {
      const idf = Math.log((1 + n) / (1 + (df.get(term) || 0))) + 1;
      v[index.get(term)!] = (1 + Math.log(count)) * idf;
    }
    return l2normalize(v);
  });
}

async function geminiEmbeddings(texts: string[], apiKey: string): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += 100) {
    const batch = texts.slice(i, i + 100);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_EMBED_MODEL}:batchEmbedContents`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          requests: batch.map((text) => ({
            model: `models/${GEMINI_EMBED_MODEL}`,
            content: { parts: [{ text }] },
            taskType: "CLUSTERING",
            outputDimensionality: 768,
          })),
        }),
        signal: AbortSignal.timeout(12000),
      }
    );
    if (!res.ok) throw await geminiFailure(res);
    const json = (await res.json()) as { embeddings?: { values: number[] }[] };
    if (!json.embeddings || json.embeddings.length !== batch.length) throw new Error("Gemini embeddings: bad response");
    out.push(...json.embeddings.map((e) => l2normalize(e.values)));
  }
  return out;
}

export async function embedTexts(texts: string[]): Promise<EmbeddingResult> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (key) {
    try {
      return { vectors: await geminiEmbeddings(texts, key), backend: GEMINI_EMBED_MODEL };
    } catch (err) {
      // Fall back to TF-IDF, but say why so a bad key or quota is easy to spot.
      return { vectors: tfidfVectors(texts), backend: `tfidf (Gemini embeddings failed: ${describeGeminiError(err)})` };
    }
  }
  return { vectors: tfidfVectors(texts), backend: "tfidf (no Gemini key)" };
}
