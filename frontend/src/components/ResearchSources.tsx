"use client";

import React from "react";
import { ExternalLink, Info, ShieldCheck } from "lucide-react";
import type { ResearchMeta } from "@/lib/api";

const SOURCE_LABEL: Record<string, string> = { reddit: "Reddit", youtube: "YouTube", sample: "Sample" };

export default function ResearchSources({ meta }: { meta: ResearchMeta }) {
  const total = meta.counts.reddit + meta.counts.youtube + meta.counts.sample;
  const fetched = new Date(meta.fetched_at);

  return (
    <div className="panel p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="eyebrow">Where this came from</span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                meta.mode === "live" ? "bg-good/15 text-good" : "bg-warn/15 text-warn"
              }`}
            >
              {meta.mode === "live" ? "LIVE" : "DEMO"}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-fog-200">
            {total} public posts about <span className="text-fog-50">“{meta.query}”</span>
            {meta.mode === "live" && (
              <>
                {" "}· {meta.counts.youtube} from YouTube
                {meta.counts.reddit > 0 && <>, {meta.counts.reddit} from Reddit</>}
              </>
            )}
            <span className="text-fog-500"> · {fetched.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-fog-500">
          <ShieldCheck className="h-3.5 w-3.5 text-good" />
          Usernames, links, emails & phone numbers removed
        </span>
      </div>

      {meta.links.some((l) => l.url) && (
        <div className="mt-4 grid grid-cols-1 gap-1.5 md:grid-cols-2">
          {meta.links
            .filter((l) => l.url)
            .map((l) => (
              <a
                key={l.url}
                href={l.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="group flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs transition hover:bg-white/[0.04]"
              >
                <span className="w-14 shrink-0 font-mono text-[10px] text-fog-500">{SOURCE_LABEL[l.source]}</span>
                <span className="min-w-0 flex-1 truncate text-fog-200 group-hover:text-fog-50">{l.title}</span>
                <span className="font-mono text-[10.5px] text-fog-500">{l.count}</span>
                <ExternalLink className="h-3 w-3 text-fog-600 group-hover:text-fog-200" />
              </a>
            ))}
        </div>
      )}

      {meta.notes.length > 0 && (
        <ul className="mt-3 space-y-1 border-t border-white/[0.05] pt-3">
          {meta.notes.map((n) => (
            <li key={n} className="flex gap-2 text-xs text-fog-500">
              <Info className="mt-0.5 h-3 w-3 shrink-0" />
              {n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
