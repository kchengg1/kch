"use client";

import { Building, Crown, Shield, Swords, TrendingDown, TrendingUp } from "lucide-react";
import { getMarketCap, getTargetEvEbitda } from "@/lib/engine";
import { formatMoneyM, formatMultiple, formatPct, formatPrice, formatQuarter } from "@/lib/format";
import type { GameState } from "@/lib/types";
import { Sparkline } from "./Sparkline";

interface MarketBoardProps {
  state: GameState;
  selectedTargetId: string | null;
  onSelectTarget: (targetId: string) => void;
}

export function MarketBoard({ state, selectedTargetId, onSelectTarget }: MarketBoardProps) {
  const publicTargets = state.targets.filter((t) => t.status === "public");
  const acquired = state.player.subsidiaries;

  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#0c121d]">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-4 py-3">
        <div>
          <h2 className="font-mono-num text-xs font-bold uppercase tracking-wider text-slate-100">
            Public M&A Screener — Target Companies
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Click any public company to open the M&A War Room (Toeholds, Proxy Fights, Delaware
            Court & LBOs).
          </p>
        </div>
        <span className="rounded-md border border-slate-800 bg-slate-900 px-2 py-1 font-mono-num text-[11px] text-slate-300">
          {publicTargets.length} Listed
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800/80 bg-slate-900/50 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              <th className="px-4 py-2.5">Company</th>
              <th className="px-3 py-2.5 text-right">Price</th>
              <th className="px-3 py-2.5">Trend</th>
              <th className="px-3 py-2.5 text-right">Mkt Cap</th>
              <th className="px-3 py-2.5 text-right">EV/EBITDA</th>
              <th className="px-3 py-2.5 text-right">Your Stake</th>
              <th className="px-4 py-2.5">Defenses & Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {publicTargets.map((t) => {
              const mcap = getMarketCap(t.sharePrice, t.sharesOutstanding);
              const evMult = getTargetEvEbitda(t);
              const prev = t.priceHistory[t.priceHistory.length - 2] ?? t.sharePrice;
              const deltaPct = prev > 0 ? ((t.sharePrice - prev) / prev) * 100 : 0;
              const isSelected = selectedTargetId === t.id;

              return (
                <tr
                  key={t.id}
                  onClick={() => onSelectTarget(t.id)}
                  className={`cursor-pointer transition ${
                    isSelected
                      ? "bg-emerald-500/10 ring-1 ring-inset ring-emerald-500/40"
                      : "hover:bg-slate-800/40"
                  }`}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono-num text-xs font-bold text-white">
                        {t.ticker}
                      </span>
                      <div>
                        <div className="flex items-center gap-1.5 font-semibold text-slate-100">
                          {t.name}
                          {t.isRivalRaider && (
                            <span className="inline-flex items-center gap-0.5 rounded border border-rose-500/40 bg-rose-500/15 px-1 py-0.5 text-[9px] font-bold uppercase text-rose-300">
                              <Swords className="h-2.5 w-2.5" />
                              Rival
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {t.sector} · Board {t.boardApproval}% · Cash {formatMoneyM(t.cash)}
                        </div>
                      </div>
                    </div>
                  </td>

                  <td className="px-3 py-3 text-right">
                    <div className="font-mono-num font-bold text-white">
                      {formatPrice(t.sharePrice)}
                    </div>
                    <div
                      className={`inline-flex items-center justify-end gap-0.5 font-mono-num text-[10px] font-semibold ${
                        deltaPct >= 0 ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {deltaPct >= 0 ? (
                        <TrendingUp className="h-2.5 w-2.5" />
                      ) : (
                        <TrendingDown className="h-2.5 w-2.5" />
                      )}
                      {formatPct(deltaPct, true)}
                    </div>
                  </td>

                  <td className="px-3 py-3">
                    <Sparkline data={t.priceHistory} width={72} height={24} />
                  </td>

                  <td className="px-3 py-3 text-right font-mono-num font-semibold text-slate-200">
                    {formatMoneyM(mcap)}
                  </td>

                  <td className="px-3 py-3 text-right">
                    <span
                      className={`font-mono-num font-semibold ${
                        evMult < 8.5
                          ? "text-emerald-400"
                          : evMult < 10.5
                            ? "text-slate-200"
                            : "text-amber-300"
                      }`}
                    >
                      {formatMultiple(evMult)}
                    </span>
                  </td>

                  <td className="px-3 py-3 text-right">
                    {t.playerStakePct > 0 ? (
                      <div>
                        <span className="font-mono-num font-bold text-emerald-400">
                          {formatPct(t.playerStakePct)}
                        </span>
                        {t.filed13D && (
                          <div className="font-mono-num text-[9px] font-semibold text-sky-400">
                            13D FILED
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="font-mono-num text-slate-600">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1">
                      {t.defenses.poisonPill.active ? (
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                            t.defenses.poisonPill.deadHand
                              ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                              : "border-violet-500/40 bg-violet-500/15 text-violet-300"
                          }`}
                        >
                          <Shield className="h-2.5 w-2.5" />
                          {t.defenses.poisonPill.deadHand ? "DEAD-HAND PILL" : "PILL 15%"}
                        </span>
                      ) : (
                        <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                          NO PILL
                        </span>
                      )}

                      {t.defenses.staggeredBoard && (
                        <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                          STAGGERED
                        </span>
                      )}

                      {t.proxyFight?.active && (
                        <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-sky-300">
                          PROXY {t.proxyFight.supportPct}%
                        </span>
                      )}

                      {t.standstillUntilQuarter > state.quarter && (
                        <span className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                          STANDSTILL → {formatQuarter(t.standstillUntilQuarter)}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Acquired Subsidiaries Footer Strip */}
      {acquired.length > 0 && (
        <div className="border-t border-slate-800/80 bg-emerald-950/15 px-4 py-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <Crown className="h-3.5 w-3.5" />
            Acquired Empire ({acquired.length})
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {acquired.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center justify-between rounded-lg border border-emerald-500/25 bg-slate-900/70 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <Building className="h-3.5 w-3.5 text-emerald-400" />
                  <div>
                    <div className="font-semibold text-slate-100">
                      {sub.name}{" "}
                      <span className="font-mono-num text-[10px] text-slate-400">
                        ({sub.ticker})
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {sub.mode === "absorbed"
                        ? `+${formatMoneyM(sub.quarterlyEbitdaAdded)}/qtr EBITDA`
                        : "Stripped & Flipped for Cash"}
                    </div>
                  </div>
                </div>
                <span className="font-mono-num text-[10px] font-semibold text-emerald-300">
                  {formatMoneyM(sub.purchasePriceTotal)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
