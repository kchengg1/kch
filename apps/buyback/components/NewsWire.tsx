"use client";

import { Radio } from "lucide-react";
import type { NewsCategory, NewsItem } from "@/lib/types";

const BADGE_STYLE: Record<NewsCategory, { label: string; cls: string }> = {
  filing: { label: "13D / PROXY", cls: "bg-sky-500/15 text-sky-300 border-sky-500/30" },
  defense: { label: "DEFENSE", cls: "bg-violet-500/15 text-violet-300 border-violet-500/30" },
  deal: { label: "M&A DEAL", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30" },
  threat: { label: "HOSTILE", cls: "bg-rose-500/15 text-rose-300 border-rose-500/30" },
  earnings: { label: "BUYBACK", cls: "bg-amber-500/15 text-amber-300 border-amber-500/30" },
  market: { label: "MARKET", cls: "bg-slate-700/40 text-slate-300 border-slate-600/40" },
};

export function NewsWire({ news }: { news: NewsItem[] }) {
  return (
    <section className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0c121d]">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-emerald-400" />
          <h2 className="font-mono-num text-xs font-bold uppercase tracking-wider text-slate-200">
            Wall Street Deal Wire
          </h2>
        </div>
        <span className="font-mono-num text-[10px] text-slate-500">{news.length} dispatches</span>
      </div>

      <div className="max-h-[340px] divide-y divide-slate-800/60 overflow-y-auto">
        {news.map((item) => {
          const badge = BADGE_STYLE[item.category];
          return (
            <article key={item.id} className="px-4 py-2.5 transition hover:bg-slate-800/25">
              <div className="mb-1 flex items-center gap-2">
                <span className="font-mono-num text-[10px] font-semibold text-slate-500">
                  {item.quarterLabel}
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono-num text-[9px] font-bold tracking-wide ${badge.cls}`}
                >
                  {badge.label}
                </span>
                {item.ticker && (
                  <span className="font-mono-num text-[10px] font-bold text-slate-300">
                    ${item.ticker}
                  </span>
                )}
              </div>
              <h3 className="text-xs font-semibold leading-snug text-slate-100">{item.headline}</h3>
              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{item.detail}</p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
