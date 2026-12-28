"use client";

import {
  ArrowRight,
  BookOpen,
  Building2,
  RotateCcw,
  Shield,
  TrendingDown,
  TrendingUp,
  Zap,
} from "lucide-react";
import {
  getAnnualizedEps,
  getCreditRating,
  getLeverage,
  getMarketCap,
  getPortfolioValue,
} from "@/lib/engine";
import { formatMoneyM, formatPct, formatPrice, formatQuarter } from "@/lib/format";
import type { GameState } from "@/lib/types";

interface TopTerminalBarProps {
  state: GameState;
  onEndQuarter: () => void;
  onOpenPlaybook: () => void;
  onOpenScenarios: () => void;
}

export function TopTerminalBar({
  state,
  onEndQuarter,
  onOpenPlaybook,
  onOpenScenarios,
}: TopTerminalBarProps) {
  const p = state.player;
  const mcap = getMarketCap(p.sharePrice, p.sharesOutstanding);
  const leverage = getLeverage(p.debt, p.quarterlyEbitda);
  const rating = getCreditRating(leverage);
  const eps = getAnnualizedEps(p.quarterlyEbitda, p.debt, state.baseRatePct, p.sharesOutstanding);
  const portfolioVal = getPortfolioValue(state.targets);

  const prevPrice = p.priceHistory[p.priceHistory.length - 2] ?? p.sharePrice;
  const priceDeltaPct = prevPrice > 0 ? ((p.sharePrice - prevPrice) / prevPrice) * 100 : 0;

  const macroTone =
    state.macro === "M&A Boom"
      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
      : state.macro === "Steady Growth"
        ? "bg-sky-500/15 text-sky-300 border-sky-500/30"
        : state.macro === "Rate Hike"
          ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
          : "bg-rose-500/15 text-rose-300 border-rose-500/30";

  const ratingColor =
    rating === "AAA" || rating === "AA" || rating === "A"
      ? "text-emerald-400"
      : rating === "BBB"
        ? "text-sky-400"
        : rating === "BB"
          ? "text-amber-400"
          : "text-rose-400";

  const mcapProgress = Math.min(100, Math.round((mcap / state.victoryMarketCapGoal) * 100));

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0a0f18]/95 backdrop-blur-md">
      <div className="mx-auto max-w-[1480px] px-4 py-2.5">
        {/* Top Row: Brand, Company Ticker, Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1">
              <Building2 className="h-4 w-4 text-emerald-400" />
              <span className="font-mono-num text-xs font-bold tracking-widest text-emerald-300">
                HOSTILE
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-base font-bold text-white">{p.ticker}</span>
                  <span className="hidden text-sm text-slate-400 sm:inline">{p.name}</span>
                  {p.defenses.poisonPill.active && (
                    <span className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                      <Shield className="h-3 w-3" />
                      Pill 15%
                    </span>
                  )}
                </div>
              </div>
              <div className="h-6 w-px bg-slate-800" />
              <div className="flex items-baseline gap-1.5">
                <span className="font-mono-num text-lg font-bold text-white">
                  {formatPrice(p.sharePrice)}
                </span>
                <span
                  className={`inline-flex items-center gap-0.5 font-mono-num text-xs font-semibold ${
                    priceDeltaPct >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {priceDeltaPct >= 0 ? (
                    <TrendingUp className="h-3 w-3" />
                  ) : (
                    <TrendingDown className="h-3 w-3" />
                  )}
                  {formatPct(priceDeltaPct, true)}
                </span>
              </div>
            </div>
          </div>

          {/* Right controls: Quarter, Macro, Action Points, Close Quarter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-md border px-2 py-1 text-xs font-medium ${macroTone}`}>
              {state.macro} · {state.baseRatePct.toFixed(2)}%
            </span>

            <div className="flex items-center gap-1.5 rounded-md border border-slate-800 bg-slate-900/90 px-2.5 py-1">
              <span className="font-mono-num text-xs font-semibold text-slate-300">
                {formatQuarter(state.quarter)}
              </span>
              <span className="text-slate-700">|</span>
              <Zap className="h-3.5 w-3.5 text-amber-400" />
              <div
                className="flex items-center gap-1"
                title="Executive Actions remaining this quarter"
              >
                {Array.from({ length: state.maxActionsPerQuarter }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-2 w-2 rounded-full transition-colors ${
                      i < state.actionsLeft
                        ? "bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.7)]"
                        : "bg-slate-700"
                    }`}
                  />
                ))}
              </div>
              <span className="font-mono-num text-xs text-slate-400">
                {state.actionsLeft}/{state.maxActionsPerQuarter} AP
              </span>
            </div>

            <button
              type="button"
              onClick={onOpenPlaybook}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
            >
              <BookOpen className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden sm:inline">Playbook</span>
            </button>

            <button
              type="button"
              onClick={onOpenScenarios}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
              title="Switch scenario or restart"
            >
              <RotateCcw className="h-3.5 w-3.5 text-slate-400" />
              <span className="hidden sm:inline">Scenarios</span>
            </button>

            <button
              type="button"
              onClick={onEndQuarter}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-bold tracking-wide transition ${
                state.actionsLeft === 0
                  ? "animate-pulse bg-emerald-500 text-slate-950 shadow-[0_0_16px_rgba(16,185,129,0.5)] hover:bg-emerald-400"
                  : "bg-emerald-500/90 text-slate-950 hover:bg-emerald-400"
              }`}
            >
              Close Quarter
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Bottom KPI Strip */}
        <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-slate-800/70 pt-2 sm:grid-cols-4 lg:grid-cols-7">
          <KpiCell
            label="Market Cap"
            value={formatMoneyM(mcap)}
            sub={`Goal: ${formatMoneyM(state.victoryMarketCapGoal)} (${mcapProgress}%)`}
            accent="text-white"
          />
          <KpiCell
            label="Cash War Chest"
            value={formatMoneyM(p.cash)}
            sub={portfolioVal > 0 ? `+${formatMoneyM(portfolioVal)} in stakes` : "Liquid cash"}
            accent="text-emerald-400"
          />
          <KpiCell
            label="Debt / Leverage"
            value={formatMoneyM(p.debt)}
            sub={`${leverage.toFixed(1)}x EBITDA · ${rating}`}
            accent={ratingColor}
          />
          <KpiCell
            label="Annual EPS"
            value={`$${eps.toFixed(2)}`}
            sub={`${p.sharesOutstanding.toFixed(1)}M shares out`}
            accent="text-sky-300"
          />
          <KpiCell
            label="Qtr EBITDA"
            value={formatMoneyM(p.quarterlyEbitda)}
            sub={`${formatMoneyM(p.quarterlyEbitda * 4)}/yr run-rate`}
            accent="text-slate-100"
          />
          <KpiCell
            label="Board Support"
            value={`${p.boardApproval}%`}
            sub={`Insiders ${p.insiderStakePct.toFixed(1)}%${p.defenses.whiteSquire.active ? " +12% WS" : ""}`}
            accent={
              p.boardApproval >= 60
                ? "text-emerald-400"
                : p.boardApproval >= 45
                  ? "text-amber-400"
                  : "text-rose-400"
            }
          />
          <KpiCell
            label="M&A Empire"
            value={`${p.subsidiaries.length}/${state.victoryAcquisitionsGoal} Acquired`}
            sub={`${p.pillsDefeated} pills cracked · ${p.sharesRetired.toFixed(0)}M retired`}
            accent="text-violet-300"
          />
        </div>
      </div>
    </header>
  );
}

function KpiCell({
  label,
  value,
  sub,
  accent,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
}) {
  return (
    <div className="rounded-md border border-slate-800/70 bg-slate-900/50 px-2.5 py-1.5">
      <div className="text-[10px] font-medium uppercase tracking-wider text-slate-400">{label}</div>
      <div className={`font-mono-num text-sm font-bold ${accent}`}>{value}</div>
      <div className="truncate text-[10px] text-slate-500">{sub}</div>
    </div>
  );
}
