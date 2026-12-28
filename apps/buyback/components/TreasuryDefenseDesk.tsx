"use client";

import { useState } from "react";
import {
  Banknote,
  Flame,
  Landmark,
  Megaphone,
  Shield,
  ShieldCheck,
  Swords,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import {
  getAvailableCredit,
  getCreditRating,
  getLeverage,
  getMarketCap,
  previewBuyback,
} from "@/lib/engine";
import { formatMoneyM, formatPct, formatPrice, formatQuarter } from "@/lib/format";
import type { GameState } from "@/lib/types";

interface TreasuryDefenseDeskProps {
  state: GameState;
  activeSubTab: "buyback" | "defense";
  onChangeSubTab: (tab: "buyback" | "defense") => void;
  onBuyback: (spendMillions: number, debtFundedPct: number, isLeveragedRecap: boolean) => void;
  onIssueDebt: (amount: number) => void;
  onRepayDebt: (amount: number) => void;
  onIssueEquity: (amount: number) => void;
  onTogglePoisonPill: () => void;
  onAdoptStaggered: () => void;
  onAdoptParachute: () => void;
  onRecruitWhiteSquire: () => void;
  onRoadshow: () => void;
  onPayGreenmail: (raiderId: string) => void;
  onPacMan: () => void;
}

export function TreasuryDefenseDesk({
  state,
  activeSubTab,
  onChangeSubTab,
  onBuyback,
  onIssueDebt,
  onRepayDebt,
  onIssueEquity,
  onTogglePoisonPill,
  onAdoptStaggered,
  onAdoptParachute,
  onRecruitWhiteSquire,
  onRoadshow,
  onPayGreenmail,
  onPacMan,
}: TreasuryDefenseDeskProps) {
  const p = state.player;
  const noAp = state.actionsLeft <= 0;
  const mcap = getMarketCap(p.sharePrice, p.sharesOutstanding);
  const availCredit = getAvailableCredit(p);

  const [buybackSpend, setBuybackSpend] = useState(400);
  const [buybackDebtPct, setBuybackDebtPct] = useState(0);

  const maxBuybackSpend = Math.max(
    100,
    Math.min(Math.round(mcap * 0.25), Math.round(p.cash + availCredit * 0.6)),
  );
  const clampedSpend = Math.min(buybackSpend, maxBuybackSpend);
  const preview = previewBuyback(state, clampedSpend, buybackDebtPct);
  const isLeveragedRecap = buybackDebtPct >= 45;

  const titanThreat = state.threats.find((t) => t.raiderTicker === "TITN");
  const titanStillPublic = state.targets.some((t) => t.id === "titn" && t.status === "public");
  const canPacMan = Boolean(
    titanThreat && titanStillPublic && (titanThreat.stakePct >= 5 || titanThreat.tenderOfferPrice),
  );

  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#0c121d]">
      {/* Desk Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
        <div>
          <h2 className="font-mono-num text-xs font-bold uppercase tracking-wider text-slate-100">
            {p.ticker} Executive Desk — Buybacks, Capital &amp; Board Defense
          </h2>
          <p className="text-[11px] text-slate-400">
            Retire shares to pump EPS or armor your boardroom against hostile Wall Street raiders.
          </p>
        </div>

        <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => onChangeSubTab("buyback")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              activeSubTab === "buyback"
                ? "bg-emerald-500/20 text-emerald-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <TrendingUp className="h-3.5 w-3.5" />
            Buybacks &amp; Treasury
          </button>
          <button
            type="button"
            onClick={() => onChangeSubTab("defense")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              activeSubTab === "defense"
                ? "bg-violet-500/20 text-violet-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Shield className="h-3.5 w-3.5" />
            Defense &amp; Poison Pill
          </button>
        </div>
      </div>

      {/* TAB 1: BUYBACKS & TREASURY */}
      {activeSubTab === "buyback" && (
        <div className="grid gap-4 p-4 lg:grid-cols-12">
          {/* Share Buyback Studio */}
          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/50 p-4 lg:col-span-7">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Flame className="h-4 w-4 text-emerald-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">
                  {isLeveragedRecap ? "Leveraged Recap / Scorched Earth ASR" : "Share Buyback Desk"}
                </h3>
              </div>
              <span className="font-mono-num text-sm font-bold text-emerald-400">
                {formatMoneyM(clampedSpend)}
              </span>
            </div>

            <div>
              <input
                type="range"
                min={50}
                max={maxBuybackSpend}
                step={50}
                value={clampedSpend}
                onChange={(e) => setBuybackSpend(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
              <div className="mt-1 flex justify-between font-mono-num text-[10px] text-slate-500">
                <span>$50M</span>
                <span>Retires ~{preview.sharesRetired.toFixed(1)}M shares</span>
                <span>{formatMoneyM(maxBuybackSpend)}</span>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Debt Funding Mix (≥45% = Leveraged Recap)</span>
                <span className="font-mono-num font-bold text-sky-300">{buybackDebtPct}% Debt</span>
              </div>
              <input
                type="range"
                min={0}
                max={80}
                step={5}
                value={buybackDebtPct}
                onChange={(e) => setBuybackDebtPct(Number(e.target.value))}
                className="mt-1 w-full accent-sky-500"
              />
            </div>

            {/* Live EPS Accretion & Balance Sheet Preview */}
            <div className="grid grid-cols-4 gap-2 rounded-lg border border-slate-800/80 bg-slate-950/60 p-2.5 text-center">
              <div>
                <div className="text-[9px] uppercase text-slate-500">EPS Accretion</div>
                <div
                  className={`font-mono-num text-xs font-bold ${
                    preview.epsAccretionPct >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {formatPct(preview.epsAccretionPct, true)}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-slate-500">Est. Stock Lift</div>
                <div
                  className={`font-mono-num text-xs font-bold ${
                    preview.estimatedPriceLiftPct >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {formatPct(preview.estimatedPriceLiftPct, true)}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-slate-500">Cash Left</div>
                <div
                  className={`font-mono-num text-xs font-bold ${
                    preview.newCash >= 50 ? "text-slate-100" : "text-rose-400"
                  }`}
                >
                  {formatMoneyM(preview.newCash)}
                </div>
              </div>
              <div>
                <div className="text-[9px] uppercase text-slate-500">New Leverage</div>
                <div
                  className={`font-mono-num text-xs font-bold ${
                    preview.newLeverage <= 4.6 ? "text-sky-300" : "text-rose-400"
                  }`}
                >
                  {preview.newLeverage.toFixed(1)}x ({getCreditRating(preview.newLeverage)})
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={noAp || preview.newCash < 50 || preview.newLeverage > 4.6}
              onClick={() => onBuyback(clampedSpend, buybackDebtPct, isLeveragedRecap)}
              className="w-full rounded-md bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
            >
              {isLeveragedRecap
                ? `Execute ${formatMoneyM(clampedSpend)} Leveraged Recap (Deter LBO Raiders)`
                : `Execute ${formatMoneyM(clampedSpend)} Share Buyback (${formatPct(preview.epsAccretionPct, true)} EPS)`}
            </button>
          </div>

          {/* Capital Markets & Debt Desk */}
          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/50 p-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-sky-400" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-100">
                  Capital Markets &amp; Debt Desk
                </h3>
              </div>
              <span className="font-mono-num text-[11px] text-slate-400">
                Credit Line: {formatMoneyM(availCredit)}
              </span>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] text-slate-400">
                Issue Senior Notes (builds M&amp;A war chest, current leverage{" "}
                <strong className="font-mono-num text-slate-200">
                  {getLeverage(p.debt, p.quarterlyEbitda).toFixed(1)}x
                </strong>
                )
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[300, 750, 1500].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    disabled={noAp || availCredit < amt}
                    onClick={() => onIssueDebt(amt)}
                    className="rounded-md border border-sky-500/35 bg-sky-500/10 py-1.5 font-mono-num text-xs font-bold text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-35"
                  >
                    +{formatMoneyM(amt)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-[11px] text-slate-400">
                Retire Debt (cuts interest &amp; boosts credit rating)
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={noAp || p.debt <= 0 || p.cash < 300}
                  onClick={() => onRepayDebt(Math.min(300, p.debt))}
                  className="rounded-md border border-slate-700 bg-slate-800 py-1.5 font-mono-num text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-35"
                >
                  Pay -$300M
                </button>
                <button
                  type="button"
                  disabled={noAp || p.debt <= 0 || p.cash - p.debt < 50}
                  onClick={() => onRepayDebt(p.debt)}
                  className="rounded-md border border-slate-700 bg-slate-800 py-1.5 font-mono-num text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-35"
                >
                  Pay All ({formatMoneyM(p.debt)})
                </button>
              </div>
            </div>

            <div className="border-t border-slate-800/80 pt-2.5">
              <button
                type="button"
                disabled={noAp}
                onClick={() => onIssueEquity(500)}
                className="w-full rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-35"
              >
                Secondary Equity Offering (+$500M Cash · Dilutes Shares &amp; Raiders)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ANTI-TAKEOVER DEFENSE & POISON PILL */}
      {activeSubTab === "defense" && (
        <div className="grid gap-4 p-4 lg:grid-cols-12">
          {/* Anti-Takeover Arsenal */}
          <div className="grid gap-2.5 sm:grid-cols-2 lg:col-span-7">
            {/* Poison Pill */}
            <div
              className={`flex flex-col justify-between rounded-lg border p-3.5 ${
                p.defenses.poisonPill.active
                  ? "border-violet-500/50 bg-violet-950/30"
                  : "border-slate-800 bg-slate-900/50"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <ShieldCheck className="h-4 w-4 text-violet-400" />
                    15% Poison Pill
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                      p.defenses.poisonPill.active
                        ? "bg-violet-500/30 text-violet-200"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {p.defenses.poisonPill.active
                      ? `ARMED → ${formatQuarter(p.defenses.poisonPill.expiresQuarter)}`
                      : "OFF"}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Blocks hostile tender offers at 15% via flip-in dilution. Forces raiders to win a
                  Proxy Fight first.
                </p>
              </div>
              <button
                type="button"
                disabled={noAp}
                onClick={onTogglePoisonPill}
                className={`mt-3 w-full rounded-md py-1.5 text-xs font-bold transition disabled:opacity-40 ${
                  p.defenses.poisonPill.active
                    ? "border border-slate-600 bg-slate-800 text-slate-200 hover:bg-slate-700"
                    : "bg-violet-600 text-white hover:bg-violet-500"
                }`}
              >
                {p.defenses.poisonPill.active
                  ? "Redeem Pill (+7% Approval)"
                  : "Adopt Poison Pill ($15M)"}
              </button>
            </div>

            {/* Staggered Board */}
            <div
              className={`flex flex-col justify-between rounded-lg border p-3.5 ${
                p.defenses.staggeredBoard
                  ? "border-amber-500/40 bg-amber-950/20"
                  : "border-slate-800 bg-slate-900/50"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">Staggered Board</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-amber-300">
                    {p.defenses.staggeredBoard ? "ACTIVE" : "OFF"}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Classified board requires raiders to win TWO consecutive proxy cycles to oust you
                  or strip your Poison Pill.
                </p>
              </div>
              <button
                type="button"
                disabled={noAp || p.defenses.staggeredBoard}
                onClick={onAdoptStaggered}
                className="mt-3 w-full rounded-md border border-amber-500/40 bg-amber-500/15 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
              >
                {p.defenses.staggeredBoard ? "Installed" : "Enact Staggered Board ($25M)"}
              </button>
            </div>

            {/* White Squire */}
            <div
              className={`flex flex-col justify-between rounded-lg border p-3.5 ${
                p.defenses.whiteSquire.active
                  ? "border-emerald-500/40 bg-emerald-950/20"
                  : "border-slate-800 bg-slate-900/50"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                    <UserCheck className="h-4 w-4 text-emerald-400" />
                    White Squire Block
                  </span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-emerald-300">
                    {p.defenses.whiteSquire.active ? "12% LOCKED" : "NONE"}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Sell a friendly 12% stake to Nordic Sovereign Fund: injects fresh cash, dilutes
                  raiders, and defends proxy votes.
                </p>
              </div>
              <button
                type="button"
                disabled={noAp || p.defenses.whiteSquire.active}
                onClick={onRecruitWhiteSquire}
                className="mt-3 w-full rounded-md border border-emerald-500/40 bg-emerald-500/15 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-40"
              >
                {p.defenses.whiteSquire.active
                  ? "Nordic Fund Active"
                  : "Recruit White Squire (+Cash)"}
              </button>
            </div>

            {/* Roadshow & Golden Parachute */}
            <div className="flex flex-col justify-between rounded-lg border border-slate-800 bg-slate-900/50 p-3.5">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                  <Megaphone className="h-4 w-4 text-sky-400" />
                  Proxy Defense &amp; Parachutes
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                  Roadshow rallies institutions (+11% approval, -18% rival proxy support). Golden
                  Parachutes add takeover friction.
                </p>
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={noAp}
                  onClick={onRoadshow}
                  className="flex-1 rounded-md bg-sky-500/20 py-1.5 text-xs font-bold text-sky-200 ring-1 ring-sky-500/40 transition hover:bg-sky-500/30 disabled:opacity-40"
                >
                  Roadshow ($25M)
                </button>
                <button
                  type="button"
                  disabled={noAp || p.defenses.goldenParachute}
                  onClick={onAdoptParachute}
                  className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-slate-700 disabled:opacity-40"
                >
                  {p.defenses.goldenParachute ? "Parachute ✓" : "Parachute $10M"}
                </button>
              </div>
            </div>
          </div>

          {/* Active Rival Raiders Watchlist & Pac-Man */}
          <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/50 p-4 lg:col-span-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300">
                Rival Raiders Tracking {p.ticker}
              </h3>
              <span className="font-mono-num text-[10px] text-slate-500">13D Watchlist</span>
            </div>

            <div className="space-y-2.5">
              {state.threats.map((threat) => {
                const greenmailCost = mcap * (threat.stakePct / 100) * 1.18;
                const onStandstill = threat.standstillUntilQuarter > state.quarter;
                return (
                  <div
                    key={threat.raiderId}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-bold text-slate-100">
                          {threat.raiderName}{" "}
                          {threat.raiderTicker && (
                            <span className="font-mono-num text-[10px] text-amber-300">
                              ({threat.raiderTicker})
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          Stake:{" "}
                          <strong
                            className={`font-mono-num ${
                              threat.stakePct >= 10
                                ? "text-rose-400"
                                : threat.stakePct >= 5
                                  ? "text-amber-300"
                                  : "text-slate-300"
                            }`}
                          >
                            {formatPct(threat.stakePct)}
                          </strong>
                          {threat.tenderOfferPrice && (
                            <span className="ml-2 font-mono-num font-bold text-rose-400">
                              TENDER {formatPrice(threat.tenderOfferPrice)}
                            </span>
                          )}
                          {onStandstill && (
                            <span className="ml-2 text-emerald-400">
                              Standstill → {formatQuarter(threat.standstillUntilQuarter)}
                            </span>
                          )}
                        </div>
                      </div>

                      {threat.stakePct >= 4 && (
                        <button
                          type="button"
                          disabled={noAp || p.cash - greenmailCost < 40}
                          onClick={() => onPayGreenmail(threat.raiderId)}
                          className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
                          title="Buy out raider at +18% premium and impose a 5-quarter standstill"
                        >
                          <Banknote className="h-3 w-3" />
                          Greenmail ({formatMoneyM(greenmailCost)})
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pac-Man Defense Box */}
            <div className="rounded-lg border border-amber-500/35 bg-amber-950/20 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <Swords className="h-4 w-4" />
                Pac-Man Defense (Counter-Takeover)
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                If Titan Global (TITN) raids your stock (5%+ or tender offer), turn the tables: buy
                a 9.5% stake in TITN + fire a Bear Hug to force them to drop their hostile bid!
              </p>
              <button
                type="button"
                disabled={noAp || !canPacMan}
                onClick={onPacMan}
                className="mt-2.5 w-full rounded-md bg-amber-500 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-35"
              >
                {canPacMan
                  ? "Deploy Pac-Man Counter-Raid on TITN!"
                  : "Available when Titan Global (TITN) raids you"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
