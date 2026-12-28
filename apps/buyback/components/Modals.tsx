"use client";

import { BookOpen, Crown, Play, RotateCcw, Shield, Skull, Swords, X } from "lucide-react";
import { getMarketCap } from "@/lib/engine";
import { formatMoneyM, formatQuarter } from "@/lib/format";
import { SCENARIOS } from "@/lib/scenarios";
import type { GameState, ScenarioId } from "@/lib/types";

export function ScenarioModal({
  currentScenario,
  onSelect,
  onClose,
}: {
  currentScenario: ScenarioId;
  onSelect: (id: ScenarioId) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-700/80 bg-[#0c121d] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 font-mono-num text-[10px] font-bold tracking-widest text-emerald-300">
              HOSTILE // SCENARIO SELECT
            </span>
            <h2 className="mt-2 text-xl font-bold text-white">Choose Your Executive Mandate</h2>
            <p className="mt-1 text-xs text-slate-400">
              Play as a balanced conglomerate CEO, a hostile activist raider smashing Poison Pills,
              or an undervalued CEO under immediate Wall Street siege.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Close scenario modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {SCENARIOS.map((sc) => {
            const isCurrent = sc.id === currentScenario;
            const badgeColor =
              sc.id === "conglomerate"
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : sc.id === "raider"
                  ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-300";

            return (
              <div
                key={sc.id}
                className={`flex flex-col justify-between rounded-xl border p-4 transition ${
                  isCurrent
                    ? "border-emerald-500/60 bg-emerald-500/5"
                    : "border-slate-800 bg-slate-900/60 hover:border-slate-600"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${badgeColor}`}
                    >
                      {sc.badge}
                    </span>
                    <span className="text-[10px] font-semibold text-slate-400">
                      {sc.difficulty}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-bold text-white">{sc.title}</h3>
                  <p className="mt-0.5 text-[11px] font-medium text-slate-300">{sc.subtitle}</p>
                  <ul className="mt-3 space-y-1.5 text-[11px] leading-snug text-slate-400">
                    {sc.highlights.map((h) => (
                      <li key={h} className="flex gap-1.5">
                        <span className="text-emerald-400">•</span>
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onSelect(sc.id)}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
                >
                  <Play className="h-3.5 w-3.5" />
                  {isCurrent ? "Restart Scenario" : "Launch Scenario"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function PlaybookModal({ onClose }: { onClose: () => void }) {
  const entries = [
    {
      title: "Poison Pill (Shareholder Rights Plan)",
      tag: "DEFENSE & OFFENSE",
      body: "A 15% flip-in trigger floods the market with deeply discounted shares to everyone EXCEPT the hostile acquirer, diluting the raider by ~39%. On defense, arm your pill to block rival tender offers. On offense, NEVER cross 15% or tender into an active pill — crack it first with a Proxy Fight or Delaware Chancery lawsuit!",
    },
    {
      title: "Schedule 13D Toehold & Activist Campaign",
      tag: "OFFENSE",
      body: "Quietly accumulate up to 4.9% undetected. Crossing 5% files an SEC Schedule 13D (popping the stock price and unlocking Proxy Fights & Activist Letters). Stay at 12%–14.5% to stay safely under a 15% Poison Pill while fighting for the board.",
    },
    {
      title: "Proxy Fight vs. Staggered Board",
      tag: "GOVERNANCE",
      body: "Spend legal/PR war chest to flip institutional funds (and win ISS endorsement) to vote out a target's board and redeem their Poison Pill. Normally takes 1 quarter; if the target has a Staggered Board, you must win 2 quarterly cycles.",
    },
    {
      title: "Delaware Chancery Court (Unocal / Revlon)",
      tag: "LITIGATION",
      body: "Challenge a target's Poison Pill in court ($20M). Coercive 'Dead-Hand' pills and boards ignoring a juicy public Bear Hug offer are heavily favored to be struck down immediately by the Chancellor.",
    },
    {
      title: "Share Buybacks & Leveraged Recap",
      tag: "TREASURY",
      body: "Retiring your own shares immediately boosts EPS, pumps your stock price above hostile lowball bids, and shrinks float. Funding a big buyback with ≥45% debt triggers a 'Scorched Earth' Leveraged Recap that ruins LBO raiders' math.",
    },
    {
      title: "Pac-Man Defense, White Squire & Greenmail",
      tag: "BOARDROOM WARFARE",
      body: "If Titan Global (TITN) raids you, hit 'Pac-Man Defense' to counter-raid TITN itself! Recruit a White Squire for a loyal 12% blocking stake + fresh cash, or pay Greenmail (+18% premium) to make an activist sign a 5-quarter standstill.",
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700/80 bg-[#0c121d] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-lg font-bold text-white">Wall Street M&amp;A Playbook</h2>
              <p className="text-xs text-slate-400">
                Real-world hostile takeover &amp; corporate defense mechanics in HOSTILE.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Close playbook"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {entries.map((entry) => (
            <div
              key={entry.title}
              className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-white">{entry.title}</h3>
              </div>
              <span className="mt-1 inline-block rounded bg-slate-800 px-1.5 py-0.5 font-mono-num text-[9px] font-bold text-emerald-300">
                {entry.tag}
              </span>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-300">{entry.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OutcomeModal({
  state,
  onContinueEndless,
  onNewScenario,
}: {
  state: GameState;
  onContinueEndless: () => void;
  onNewScenario: () => void;
}) {
  if (state.outcome === "playing") return null;

  const isVictory = state.outcome === "victory";
  const mcap = getMarketCap(state.player.sharePrice, state.player.sharesOutstanding);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
      <div
        className={`w-full max-w-lg rounded-2xl border p-6 shadow-2xl ${
          isVictory ? "border-emerald-500/50 bg-[#0c1614]" : "border-rose-500/50 bg-[#180d12]"
        }`}
      >
        <div className="flex items-center gap-3">
          {isVictory ? (
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
              <Crown className="h-6 w-6" />
            </div>
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
              <Skull className="h-6 w-6" />
            </div>
          )}
          <div>
            <div
              className={`font-mono-num text-xs font-bold uppercase tracking-widest ${
                isVictory ? "text-emerald-400" : "text-rose-400"
              }`}
            >
              {isVictory
                ? "WALL STREET VICTORY"
                : state.outcome === "ousted"
                  ? "OUSTED IN HOSTILE TAKEOVER"
                  : "CHAPTER 11 BANKRUPTCY"}
            </div>
            <h2 className="text-xl font-bold text-white">
              {state.player.name} ({state.player.ticker}) · {formatQuarter(state.quarter)}
            </h2>
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-300">{state.outcomeReason}</p>

        <div className="mt-4 grid grid-cols-2 gap-2.5">
          <StatBox
            icon={<Crown className="h-3.5 w-3.5 text-emerald-400" />}
            label="Final Market Cap"
            value={formatMoneyM(mcap)}
          />
          <StatBox
            icon={<Swords className="h-3.5 w-3.5 text-sky-400" />}
            label="Companies Acquired"
            value={`${state.player.subsidiaries.length}`}
          />
          <StatBox
            icon={<Shield className="h-3.5 w-3.5 text-violet-400" />}
            label="Poison Pills Cracked"
            value={`${state.player.pillsDefeated}`}
          />
          <StatBox
            icon={<RotateCcw className="h-3.5 w-3.5 text-amber-400" />}
            label="Buybacks / Bids Repelled"
            value={`${formatMoneyM(state.player.totalBuybacksSpent)} / ${state.player.hostileBidsRepelled}`}
          />
        </div>

        <div className="mt-5 flex flex-wrap gap-2.5">
          {isVictory && (
            <button
              type="button"
              onClick={onContinueEndless}
              className="flex-1 rounded-lg bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Keep Playing (Endless Mode)
            </button>
          )}
          <button
            type="button"
            onClick={onNewScenario}
            className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-slate-800"
          >
            Play New Scenario
          </button>
        </div>
      </div>
    </div>
  );
}

function StatBox({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
        {icon}
        {label}
      </div>
      <div className="mt-1 font-mono-num text-sm font-bold text-white">{value}</div>
    </div>
  );
}
