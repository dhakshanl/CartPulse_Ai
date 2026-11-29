// Real clustering for serverless: K-Means (silhouette search) → PCA → spherical GMM via EM.
// Deterministic (seeded) so the same posts always give the same personas.

export interface ClusterOutput {
  labels: number[];
  k: number;
  silhouette: number;
  kDiagnostics: { k: number; silhouette_score: number }[];
  /** GMM posterior per point, rows sum to 1. */
  memberships: number[][];
  coords2d: [number, number][];
  clusterDim: number;
  gmmDim: number;
  bic: number;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sqDist(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}

function kmeansOnce(X: number[][], k: number, rand: () => number, maxIter = 100) {
  const n = X.length;
  const dim = X[0].length;
  // k-means++ seeding
  const centers: number[][] = [X[Math.floor(rand() * n)].slice()];
  const d2 = new Array<number>(n).fill(Infinity);
  while (centers.length < k) {
    let total = 0;
    for (let i = 0; i < n; i++) {
      d2[i] = Math.min(d2[i], sqDist(X[i], centers[centers.length - 1]));
      total += d2[i];
    }
    let r = rand() * total;
    let pick = n - 1;
    for (let i = 0; i < n; i++) {
      r -= d2[i];
      if (r <= 0) {
        pick = i;
        break;
      }
    }
    centers.push(X[pick].slice());
  }

  const labels = new Array<number>(n).fill(0);
  for (let iter = 0; iter < maxIter; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const d = sqDist(X[i], centers[c]);
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      if (labels[i] !== best) {
        labels[i] = best;
        changed = true;
      }
    }
    const sums = Array.from({ length: k }, () => new Array<number>(dim).fill(0));
    const counts = new Array<number>(k).fill(0);
    for (let i = 0; i < n; i++) {
      counts[labels[i]]++;
      const s = sums[labels[i]];
      for (let j = 0; j < dim; j++) s[j] += X[i][j];
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] === 0) {
        centers[c] = X[Math.floor(rand() * n)].slice(); // re-seed empty cluster
        changed = true;
      } else {
        for (let j = 0; j < dim; j++) centers[c][j] = sums[c][j] / counts[c];
      }
    }
    if (!changed && iter > 0) break;
  }
  let inertia = 0;
  for (let i = 0; i < n; i++) inertia += sqDist(X[i], centers[labels[i]]);
  return { labels, inertia };
}

function kmeans(X: number[][], k: number, seed: number, nInit = 6) {
  const rand = mulberry32(seed);
  let best = kmeansOnce(X, k, rand);
  for (let r = 1; r < nInit; r++) {
    const run = kmeansOnce(X, k, rand);
    if (run.inertia < best.inertia) best = run;
  }
  return best.labels;
}

export function silhouette(D: number[][], labels: number[], k: number): number {
  const n = labels.length;
  let total = 0;
  for (let i = 0; i < n; i++) {
    const sums = new Array<number>(k).fill(0);
    const counts = new Array<number>(k).fill(0);
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      sums[labels[j]] += D[i][j];
      counts[labels[j]]++;
    }
    const own = labels[i];
    if (counts[own] === 0) continue; // singleton: silhouette 0
    const a = sums[own] / counts[own];
    let b = Infinity;
    for (let c = 0; c < k; c++) if (c !== own && counts[c] > 0) b = Math.min(b, sums[c] / counts[c]);
    total += (b - a) / Math.max(a, b);
  }
  return total / n;
}

/** Top principal components by power iteration with deflation. */
export function pca(X: number[][], components: number, seed = 7): number[][] {
  const n = X.length;
  const dim = X[0].length;
  const mean = new Array<number>(dim).fill(0);
  for (const x of X) for (let j = 0; j < dim; j++) mean[j] += x[j] / n;
  const C = X.map((x) => x.map((v, j) => v - mean[j]));
  const rand = mulberry32(seed);
  const projections: number[][] = Array.from({ length: n }, () => []);

  for (let c = 0; c < components; c++) {
    let v = Array.from({ length: dim }, () => rand() - 0.5);
    for (let it = 0; it < 60; it++) {
      // v ← Cᵀ C v
      const cv = C.map((row) => row.reduce((s, x, j) => s + x * v[j], 0));
      const next = new Array<number>(dim).fill(0);
      for (let i = 0; i < n; i++) for (let j = 0; j < dim; j++) next[j] += C[i][j] * cv[i];
      const norm = Math.sqrt(next.reduce((s, x) => s + x * x, 0)) || 1;
      v = next.map((x) => x / norm);
    }
    const scores = C.map((row) => row.reduce((s, x, j) => s + x * v[j], 0));
    for (let i = 0; i < n; i++) {
      projections[i].push(scores[i]);
      for (let j = 0; j < dim; j++) C[i][j] -= scores[i] * v[j]; // deflate
    }
  }
  return projections;
}

function logSumExp(xs: number[]): number {
  const m = Math.max(...xs);
  return m + Math.log(xs.reduce((s, x) => s + Math.exp(x - m), 0));
}

/** Spherical GMM (per-component variance) fitted by EM, initialized from hard labels. */
function sphericalGmm(Z: number[][], init: number[], k: number, iters = 60) {
  const n = Z.length;
  const d = Z[0].length;
  let R: number[][] = Z.map((_, i) => Array.from({ length: k }, (_, c) => (init[i] === c ? 1 : 0)));
  let ll = 0;
  const means: number[][] = Array.from({ length: k }, () => new Array<number>(d).fill(0));
  const vars = new Array<number>(k).fill(1);
  const weights = new Array<number>(k).fill(1 / k);

  for (let it = 0; it < iters; it++) {
    // M-step
    for (let c = 0; c < k; c++) {
      const Nk = R.reduce((s, r) => s + r[c], 0) + 1e-9;
      weights[c] = Nk / n;
      for (let j = 0; j < d; j++) means[c][j] = R.reduce((s, r, i) => s + r[c] * Z[i][j], 0) / Nk;
      vars[c] = R.reduce((s, r, i) => s + r[c] * sqDist(Z[i], means[c]), 0) / (d * Nk) + 1e-6;
    }
    // E-step
    let newLl = 0;
    R = Z.map((z) => {
      const logp = Array.from(
        { length: k },
        (_, c) =>
          Math.log(weights[c] + 1e-12) -
          (d / 2) * Math.log(2 * Math.PI * vars[c]) -
          sqDist(z, means[c]) / (2 * vars[c])
      );
      const lse = logSumExp(logp);
      newLl += lse;
      return logp.map((lp) => Math.exp(lp - lse));
    });
    const converged = Math.abs(newLl - ll) < 1e-6 * Math.abs(newLl || 1);
    ll = newLl;
    if (converged && it > 2) break;
  }
  const params = k * d + k + (k - 1);
  return { R, bic: -2 * ll + params * Math.log(n) };
}

/** First two PCA axes, rescaled to roughly ±4 so they share the map scale used for UMAP output. */
function scaledCoords(P: number[][]): [number, number][] {
  const maxAbs = Math.max(1e-9, ...P.flatMap((p) => [Math.abs(p[0]), Math.abs(p[1] ?? 0)]));
  const f = 4 / maxAbs;
  return P.map((p) => [Number((p[0] * f).toFixed(4)), Number(((p[1] ?? 0) * f).toFixed(4))]);
}

function unit(v: number[]): number[] {
  const n = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / n);
}

export function clusterSignals(
  vectors: number[][],
  opts: { kMin?: number; kMax?: number; clusterDim?: number; gmmDim?: number; seed?: number } = {}
): ClusterOutput {
  const n = vectors.length;
  const seed = opts.seed ?? 42;
  const kMin = Math.max(2, opts.kMin ?? 3);
  const kMax = Math.max(kMin, Math.min(opts.kMax ?? 10, Math.floor(n / 4)));
  const minSize = Math.max(2, Math.floor(n * 0.05));

  // 1. Compress to a small cluster space (the Python backend uses UMAP 8D for the same reason).
  const clusterDim = Math.max(2, Math.min(opts.clusterDim ?? 16, vectors[0].length, n - 1));
  const P = pca(vectors, clusterDim, seed);
  const X = P.map(unit);
  const D = X.map((a) => X.map((b) => Math.sqrt(sqDist(a, b))));

  // 2. K-Means for each K, keep the best silhouette whose smallest group is >= 5% of posts.
  const kDiagnostics: { k: number; silhouette_score: number }[] = [];
  let best: { k: number; labels: number[]; score: number } | null = null;
  let fallback: { k: number; labels: number[]; score: number } | null = null;
  for (let k = kMin; k <= kMax; k++) {
    const labels = kmeans(X, k, seed + k);
    const score = silhouette(D, labels, k);
    kDiagnostics.push({ k, silhouette_score: Number(score.toFixed(4)) });
    const sizes = new Array<number>(k).fill(0);
    labels.forEach((l) => sizes[l]++);
    if (!fallback || score > fallback.score) fallback = { k, labels, score };
    if (Math.min(...sizes) >= minSize && (!best || score > best.score)) best = { k, labels, score };
  }
  const chosen = best ?? fallback!;

  // 3. Soft membership: spherical GMM on the top principal components, seeded by K-Means.
  const gmmDim = Math.max(2, Math.min(opts.gmmDim ?? 5, clusterDim));
  const Z = P.map((p) => p.slice(0, gmmDim));
  const gmm = sphericalGmm(Z, chosen.labels, chosen.k);

  // Final hard labels follow the GMM posterior. The GMM can shrink a group below the 5% floor:
  // fold such groups into each post's next most likely group, and drop empty ones.
  const argmax = (r: number[], allowed: number[]) => allowed.reduce((b, c) => (r[c] > r[b] ? c : b), allowed[0]);
  const all = Array.from({ length: chosen.k }, (_, c) => c);
  let raw = gmm.R.map((r) => argmax(r, all));
  const counts = all.map((c) => raw.filter((l) => l === c).length);
  const bigEnough = all.filter((c) => counts[c] >= minSize);
  if (bigEnough.length >= 2) raw = gmm.R.map((r) => argmax(r, bigEnough));
  const used = [...new Set(raw)].sort((a, b) => a - b);
  const remap = new Map(used.map((c, i) => [c, i]));
  const labels = raw.map((c) => remap.get(c)!);
  const memberships = gmm.R.map((r) => {
    const kept = used.map((c) => r[c]);
    const s = kept.reduce((a, b) => a + b, 0) || 1;
    return kept.map((p) => p / s);
  });

  return {
    labels,
    k: used.length,
    silhouette: Number(chosen.score.toFixed(4)),
    kDiagnostics,
    memberships,
    coords2d: scaledCoords(P),
    clusterDim,
    gmmDim,
    bic: Number(gmm.bic.toFixed(2)),
  };
}
