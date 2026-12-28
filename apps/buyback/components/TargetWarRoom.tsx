"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Banknote,
  Briefcase,
  Gavel,
  Megaphone,
  Scale,
  Shield,
  ShieldOff,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { getMarketCap, getTargetEvEbitda, previewAcquisition } from "@/lib/engine";
import {
  clamp,
  formatMoneyM,
  formatMultiple,
  formatPct,
  formatPrice,
  formatQuarter,
} from "@/lib/format";
import type { GameState, TargetCompany } from "@/lib/types";
import { Sparkline } from "./Sparkline";

interface TargetWarRoomProps {
  state: GameState;
  target: TargetCompany;
  onAccumulate: (targetId: string, addPct: number) => void;
  onSell: (targetId: string, sellPct: number) => void;
  onActivistLetter: (targetId: string) => void;
  onDemandGreenmail: (targetId: string) => void;
  onBearHug: (targetId: string, premiumPct: number) => void;
  onProxyFight: (targetId: string, spendMillions: number) => void;
  onCourtChallenge: (targetId: string) => void;
  onAcquire: (
    targetId: string,
    premiumPct: number,
    debtPct: number,
    mode: "absorbed" | "stripped",
  ) => void;
}

type WarRoomTab = "stake" | "activism" | "lbo";

export function TargetWarRoom({
  state,
  target,
  onAccumulate,
  onSell,
  onActivistLetter,
  onDemandGreenmail,
  onBearHug,
  onProxyFight,
  onCourtChallenge,
  onAcquire,
}: TargetWarRoomProps) {
  const [tab, setTab] = useState<WarRoomTab>("stake");
  const [buyPct, setBuyPct] = useState(5);
  const [bearHugPremium, setBearHugPremium] = useState(30);
  const [proxySpend, setProxySpend] = useState(55);
  const [lboPremium, setLboPremium] = useState(25);
  const [lboDebtPct, setLboDebtPct] = useState(55);
  const [postMergerMode, setPostMergerMode] = useState<"absorbed" | "stripped">("absorbed");

  const mcap = getMarketCap(target.sharePrice, target.sharesOutstanding);
  const evMult = getTargetEvEbitda(target);
  const currentStakeValue = (target.playerStakePct / 100) * mcap;
  const unrealizedPnl = currentStakeValue - target.playerCostBasis;
  const noAp = state.actionsLeft <= 0;
  const inStandstill = target.standstillUntilQuarter > state.quarter;

  const pillActive = target.defenses.poisonPill.active;
  const pillTrigger = target.defenses.poisonPill.triggerPct;
  const projectedStake = target.playerStakePct + buyPct;
  const willTriggerPill = pillActive && projectedStake > pillTrigger;
  const estBuyCost = mcap * (buyPct / 100) * (1 + (buyPct / 100) * 0.45);
  const safeMaxBuy = Math.max(0, Math.floor((pillTrigger - 0.5 - target.playerStakePct) * 2) / 2);

  // Court win odds preview (mirrors engine formula)
  const courtWinOdds = Math.round(
    clamp(
      0.34 +
        (target.defenses.poisonPill.deadHand ? 0.34 : 0) +
        (target.bearHug ? 0.22 : 0) +
        (target.boardApproval < 45 ? 0.14 : 0) +
        (target.playerStakePct >= 5 ? 0.08 : 0),
      0.2,
      0.92,
    ) * 100,
  );
  const courtOnCooldown =
    target.courtChallengedQuarter !== null && state.quarter - target.courtChallengedQuarter < 2;

  const acqPreview = previewAcquisition(state, target, lboPremium, lboDebtPct);

  return (
    <section className="flex flex-col rounded-xl border border-slate-800/90 bg-[#0c121d]">
      {/* Target Header */}
      <div className="border-b border-slate-800/80 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono-num text-sm font-bold text-emerald-300">
                {target.ticker}
              </span>
              <h2 className="text-base font-bold text-white">{target.name}</h2>
              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                {target.sector}
              </span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{target.blurb}</p>
          </div>
          <div className="text-right">
            <div className="font-mono-num text-xl font-bold text-white">
              {formatPrice(target.sharePrice)}
            </div>
            <Sparkline data={target.priceHistory} width={88} height={26} className="ml-auto mt-1" />
          </div>
        </div>

        {/* Financials Strip */}
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          <MiniStat label="Mkt Cap" value={formatMoneyM(mcap)} />
          <MiniStat label="EV/EBITDA" value={formatMultiple(evMult)} />
          <MiniStat
            label="Cash / Debt"
            value={`${formatMoneyM(target.cash)} / ${formatMoneyM(target.debt)}`}
          />
          <MiniStat
            label="Board Support"
            value={`${target.boardApproval}%`}
            tone={target.boardApproval < 48 ? "text-emerald-400" : "text-slate-200"}
          />
        </div>

        {/* Ownership & 15% Poison Pill Threshold Bar */}
        <div className="mt-3 rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="text-slate-400">
              Your Stake:{" "}
              <strong className="font-mono-num text-emerald-400">
                {formatPct(target.playerStakePct)}
              </strong>
              {target.playerStakePct > 0 && (
                <span className="ml-1.5 font-mono-num text-[10px] text-slate-400">
                  (Val {formatMoneyM(currentStakeValue)} ·{" "}
                  <span className={unrealizedPnl >= 0 ? "text-emerald-400" : "text-rose-400"}>
                    {unrealizedPnl >= 0 ? "+" : ""}
                    {formatMoneyM(unrealizedPnl)}
                  </span>
                  )
                </span>
              )}
            </span>
            <span className="font-mono-num text-[10px] text-slate-400">
              {pillActive ? `Poison Pill Trigger: ${pillTrigger}%` : "Poison Pill: INACTIVE"}
            </span>
          </div>

          <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${Math.min(100, target.playerStakePct * 2)}%` }}
            />
            {pillActive && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-rose-400 shadow-[0_0_6px_rgba(251,113,133,0.9)]"
                style={{ left: `${Math.min(98, pillTrigger * 2)}%` }}
                title={`${pillTrigger}% Poison Pill Trigger (scale 0-50%)`}
              />
            )}
          </div>
          <div className="mt-1 flex justify-between font-mono-num text-[9px] text-slate-500">
            <span>0%</span>
            <span>5% (13D)</span>
            <span className={pillActive ? "font-bold text-rose-400" : ""}>15% (Pill)</span>
            <span>35%</span>
            <span>50% (Control)</span>
          </div>
        </div>

        {/* Active Defense & Campaign Badges */}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {pillActive ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
              <Shield className="h-3 w-3" />
              {target.defenses.poisonPill.deadHand
                ? "DEAD-HAND POISON PILL"
                : "15% POISON PILL"}{" "}
              (exp {formatQuarter(target.defenses.poisonPill.expiresQuarter)})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              <ShieldOff className="h-3 w-3" />
              NO POISON PILL — OPEN FOR TENDER
            </span>
          )}
          {target.defenses.staggeredBoard && (
            <span className="rounded-md border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
              Staggered Board (2 Proxy Cycles)
            </span>
          )}
          {target.defenses.goldenParachute && (
            <span className="rounded-md border border-slate-700 bg-slate-800/90 px-2 py-0.5 text-[10px] text-slate-300">
              Golden Parachutes (+5% Deal Cost)
            </span>
          )}
          {target.bearHug && (
            <span className="rounded-md border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 font-mono-num text-[10px] font-semibold text-sky-200">
              Bear Hug: {formatPrice(target.bearHug.offerPrice)} (+{target.bearHug.premiumPct}%)
            </span>
          )}
        </div>
      </div>

      {/* War Room Mode Tabs */}
      <div className="grid grid-cols-3 border-b border-slate-800/80 bg-slate-900/40 text-xs font-semibold">
        <TabButton
          active={tab === "stake"}
          onClick={() => setTab("stake")}
          icon={<TrendingUp className="h-3.5 w-3.5" />}
          label="Open Market"
        />
        <TabButton
          active={tab === "activism"}
          onClick={() => setTab("activism")}
          icon={<Gavel className="h-3.5 w-3.5" />}
          label={pillActive ? "Crack Pill" : "Activism"}
          badge={pillActive ? "!" : undefined}
        />
        <TabButton
          active={tab === "lbo"}
          onClick={() => setTab("lbo")}
          icon={<Briefcase className="h-3.5 w-3.5" />}
          label="Tender / LBO"
        />
      </div>

      {/* Tab Body */}
      <div className="space-y-4 p-4">
        {inStandstill && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-950/30 p-3 text-xs text-amber-200">
            Standstill Agreement active until{" "}
            <strong className="font-mono-num">
              {formatQuarter(target.standstillUntilQuarter)}
            </strong>
            . You cannot accumulate shares or launch a tender offer until it expires.
          </div>
        )}

        {/* TAB 1: OPEN MARKET STAKE */}
        {tab === "stake" && (
          <div className="space-y-4">
            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-200">
                  Accumulate Stake Tranche
                </label>
                <span className="font-mono-num text-sm font-bold text-emerald-400">+{buyPct}%</span>
              </div>
              <input
                type="range"
                min={1}
                max={20}
                step={0.5}
                value={buyPct}
                onChange={(e) => setBuyPct(Number(e.target.value))}
                className="mt-2 w-full accent-emerald-500"
              />
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                <span>
                  Est. Cost:{" "}
                  <strong className="font-mono-num text-white">{formatMoneyM(estBuyCost)}</strong>
                </span>
                <span>
                  Post-Trade Stake:{" "}
                  <strong
                    className={`font-mono-num ${willTriggerPill ? "text-rose-400" : "text-emerald-300"}`}
                  >
                    {formatPct(projectedStake)}
                  </strong>
                </span>
              </div>

              {target.playerStakePct < 5 && projectedStake >= 5 && (
                <div className="mt-2 rounded border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200">
                  Crossing 5% triggers an SEC <strong>Schedule 13D</strong> filing (pops stock +9% &
                  unlocks Proxy Fights).
                </div>
              )}

              {willTriggerPill && (
                <div className="mt-2 flex items-start gap-2 rounded border border-rose-500/50 bg-rose-950/60 px-2.5 py-2 text-[11px] text-rose-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  <span>
                    <strong>POISON PILL WARNING:</strong> Buying to {formatPct(projectedStake)}{" "}
                    breaches the {pillTrigger}% trigger! Flip-in dilution will wipe out ~39% of your
                    stake. Stay ≤ 14.5% or switch to <strong>Crack Pill</strong> first!
                  </span>
                </div>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={noAp || inStandstill}
                  onClick={() => onAccumulate(target.id, buyPct)}
                  className={`flex-1 rounded-md px-3 py-2 text-xs font-bold transition disabled:opacity-40 ${
                    willTriggerPill
                      ? "bg-rose-600 text-white hover:bg-rose-500"
                      : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                  }`}
                >
                  {willTriggerPill
                    ? `Buy +${buyPct}% (TRIGGERS PILL!)`
                    : `Buy +${buyPct}% (${formatMoneyM(estBuyCost)})`}
                </button>
                {pillActive && safeMaxBuy >= 1 && (
                  <button
                    type="button"
                    disabled={noAp || inStandstill}
                    onClick={() => {
                      setBuyPct(safeMaxBuy);
                      onAccumulate(target.id, safeMaxBuy);
                    }}
                    className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-40"
                  >
                    Buy Max Under Pill (+{safeMaxBuy}%)
                  </button>
                )}
              </div>
            </div>

            {/* Sell / Take Profits */}
            {target.playerStakePct > 0 && (
              <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-slate-200">
                      Liquidate Stake / Take Profits
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Position Value:{" "}
                      <span className="font-mono-num text-white">
                        {formatMoneyM(currentStakeValue)}
                      </span>{" "}
                      · Basis:{" "}
                      <span className="font-mono-num">{formatMoneyM(target.playerCostBasis)}</span>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={noAp}
                      onClick={() =>
                        onSell(target.id, Number((target.playerStakePct / 2).toFixed(1)))
                      }
                      className="rounded-md border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
                    >
                      Sell Half
                    </button>
                    <button
                      type="button"
                      disabled={noAp}
                      onClick={() => onSell(target.id, target.playerStakePct)}
                      className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
                    >
                      Dump All ({formatPct(target.playerStakePct)})
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CRACK POISON PILL & ACTIVISM */}
        {tab === "activism" && (
          <div className="space-y-3">
            {/* Proxy Fight Box */}
            <div className="rounded-lg border border-sky-500/30 bg-sky-950/20 p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-sky-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wide text-sky-200">
                    {target.proxyFight
                      ? "Active Proxy Fight"
                      : "Launch Proxy Fight (Dismantle Pill)"}
                  </h3>
                </div>
                {target.proxyFight && (
                  <span className="rounded bg-sky-500/20 px-2 py-0.5 font-mono-num text-xs font-bold text-sky-200">
                    {target.proxyFight.supportPct}% Support · Round{" "}
                    {target.proxyFight.roundsWon + 1}/{target.proxyFight.roundsNeeded}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Lobby institutional shareholders to oust the board and redeem the Poison Pill.
                Requires ≥5% stake.
                {target.defenses.staggeredBoard &&
                  " Staggered Board means you must win 2 quarterly votes."}
              </p>

              <div className="mt-2.5 flex items-center justify-between text-xs">
                <span className="text-slate-400">Legal & PR War Chest</span>
                <span className="font-mono-num font-bold text-white">
                  {formatMoneyM(proxySpend)}
                </span>
              </div>
              <input
                type="range"
                min={25}
                max={90}
                step={5}
                value={proxySpend}
                onChange={(e) => setProxySpend(Number(e.target.value))}
                className="mt-1 w-full accent-sky-500"
              />
              <button
                type="button"
                disabled={noAp || target.playerStakePct < 5}
                onClick={() => onProxyFight(target.id, proxySpend)}
                className="mt-2 w-full rounded-md bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-400 disabled:opacity-40"
              >
                {target.playerStakePct < 5
                  ? "Need ≥5% Stake (File 13D First)"
                  : target.proxyFight
                    ? `Escalate Proxy Blitz (${formatMoneyM(proxySpend)})`
                    : `Launch Proxy Fight (${formatMoneyM(proxySpend)})`}
              </button>
            </div>

            {/* Delaware Chancery Court Challenge */}
            <div className="rounded-lg border border-violet-500/30 bg-violet-950/20 p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-violet-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wide text-violet-200">
                    Delaware Chancery Court Challenge
                  </h3>
                </div>
                {pillActive && (
                  <span className="rounded bg-violet-500/20 px-2 py-0.5 font-mono-num text-[11px] font-bold text-violet-200">
                    Est. Win Odds: {courtWinOdds}%
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Sue under <em>Unocal / Revlon</em> fiduciary duties to void the Poison Pill
                immediately ($20M). Much higher odds against Dead-Hand pills or after a public Bear
                Hug offer.
              </p>
              <button
                type="button"
                disabled={noAp || !pillActive || courtOnCooldown}
                onClick={() => onCourtChallenge(target.id)}
                className="mt-2.5 w-full rounded-md bg-violet-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-violet-500 disabled:opacity-40"
              >
                {!pillActive
                  ? "No Active Poison Pill to Challenge"
                  : courtOnCooldown
                    ? "Court Ruling Cooldown (Wait 1 Quarter)"
                    : `File Expedited Chancery Suit ($20M · ${courtWinOdds}% Odds)`}
              </button>
            </div>

            {/* Bear Hug Letter */}
            <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Target className="h-4 w-4 text-amber-400" />
                  <h3 className="text-xs font-bold uppercase tracking-wide text-amber-200">
                    Public Bear Hug Letter ($10M)
                  </h3>
                </div>
                <span className="font-mono-num text-xs font-bold text-amber-300">
                  +{bearHugPremium}% ({formatPrice(target.sharePrice * (1 + bearHugPremium / 100))})
                </span>
              </div>
              <p className="mt-1 text-[11px] text-slate-400">
                Publicly announce a premium buyout proposal. Slashes board approval, supercharges
                Court & Proxy odds, and at +35%+ can force a weak board to waive its Poison Pill!
              </p>
              <input
                type="range"
                min={20}
                max={45}
                step={5}
                value={bearHugPremium}
                onChange={(e) => setBearHugPremium(Number(e.target.value))}
                className="mt-2 w-full accent-amber-500"
              />
              <button
                type="button"
                disabled={noAp}
                onClick={() => onBearHug(target.id, bearHugPremium)}
                className="mt-2 w-full rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
              >
                Publish Bear Hug at +{bearHugPremium}% ($10M)
              </button>
            </div>

            {/* 13D Activist Letter + Greenmail Row */}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={noAp || target.playerStakePct < 5 || target.activistLetterSent}
                onClick={() => onActivistLetter(target.id)}
                className="flex flex-col items-start rounded-lg border border-slate-700 bg-slate-900/70 p-3 text-left transition hover:border-slate-500 disabled:opacity-40"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
                  <Megaphone className="h-3.5 w-3.5 text-emerald-400" />
                  13D Activist Letter
                </div>
                <span className="mt-1 text-[10px] text-slate-400">
                  {target.activistLetterSent
                    ? "Already published"
                    : "$15M · -14% Board Approval, +7% Stock"}
                </span>
              </button>

              <button
                type="button"
                disabled={noAp || target.playerStakePct < 9}
                onClick={() => onDemandGreenmail(target.id)}
                className="flex flex-col items-start rounded-lg border border-slate-700 bg-slate-900/70 p-3 text-left transition hover:border-emerald-500/50 disabled:opacity-40"
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <Banknote className="h-3.5 w-3.5" />
                  Demand Greenmail
                </div>
                <span className="mt-1 text-[10px] text-slate-400">
                  {target.playerStakePct < 9
                    ? "Requires ≥9% stake"
                    : "Exit at +21% cash premium (4Q standstill)"}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: TENDER OFFER / LBO */}
        {tab === "lbo" && (
          <div className="space-y-3.5">
            {acqPreview.pillBlocksHostile && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/50 bg-rose-950/60 p-3 text-xs text-rose-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <div>
                  <strong>POISON PILL ARMED:</strong> Launching a hostile tender offer right now
                  will trigger {target.ticker}&apos;s flip-in dilution and fail! Dismantle the pill
                  first in the <strong>Crack Pill</strong> tab (Proxy Fight or Delaware Court)
                  {!target.defenses.poisonPill.deadHand &&
                    " — or bid ≥42% premium if their board approval is below 48%."}
                </div>
              </div>
            )}

            {acqPreview.friendlyNegotiationPossible && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/40 p-2.5 text-xs text-emerald-200">
                Rich +{lboPremium}% blowout offer will force {target.ticker}&apos;s weak board to
                waive its Poison Pill and approve a negotiated merger!
              </div>
            )}

            {/* Sliders */}
            <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-900/50 p-3.5">
              <div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Offer Premium</span>
                  <span className="font-mono-num font-bold text-emerald-400">
                    +{lboPremium}% ({formatPrice(acqPreview.offerPrice)}/sh)
                  </span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={45}
                  step={1}
                  value={lboPremium}
                  onChange={(e) => setLboPremium(Number(e.target.value))}
                  className="mt-1.5 w-full accent-emerald-500"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">LBO Debt Financing</span>
                  <span className="font-mono-num font-bold text-sky-300">{lboDebtPct}% Debt</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={70}
                  step={5}
                  value={lboDebtPct}
                  onChange={(e) => setLboDebtPct(Number(e.target.value))}
                  className="mt-1.5 w-full accent-sky-500"
                />
              </div>

              {/* Post-Merger Mode */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPostMergerMode("absorbed")}
                  className={`rounded-lg border p-2.5 text-left text-xs transition ${
                    postMergerMode === "absorbed"
                      ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-100"
                      : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  <div className="font-bold">Absorb into Empire</div>
                  <div className="mt-0.5 text-[10px] opacity-80">
                    +{formatMoneyM(target.quarterlyEbitda * (1 + target.synergyBonusPct))}/qtr
                    EBITDA (+{Math.round(target.synergyBonusPct * 100)}% synergy)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setPostMergerMode("stripped")}
                  className={`rounded-lg border p-2.5 text-left text-xs transition ${
                    postMergerMode === "stripped"
                      ? "border-amber-500/60 bg-amber-500/15 text-amber-100"
                      : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-600"
                  }`}
                >
                  <div className="font-bold">Break Up &amp; Strip (Flip)</div>
                  <div className="mt-0.5 text-[10px] opacity-80">
                    Est. Net Flip Profit:{" "}
                    <span className="font-mono-num font-semibold">
                      {acqPreview.stripProfitEstimate >= 0 ? "+" : ""}
                      {formatMoneyM(acqPreview.stripProfitEstimate)}
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {/* Deal Sheet Summary */}
            <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-xs">
              <DealRow
                label="Remaining Equity"
                value={`${acqPreview.remainingPct.toFixed(1)}% (${formatMoneyM(acqPreview.remainingCost)})`}
              />
              <DealRow
                label="Fees & Parachutes"
                value={formatMoneyM(acqPreview.advisoryFees + acqPreview.goldenParachuteFee)}
              />
              <DealRow
                label="Cash Required"
                value={formatMoneyM(acqPreview.cashNeeded)}
                tone={acqPreview.canAffordCash ? "text-emerald-400" : "text-rose-400"}
              />
              <DealRow
                label="LBO Debt Added"
                value={formatMoneyM(acqPreview.lboDebtAdded)}
                tone="text-sky-300"
              />
              <DealRow
                label="Post-Merger Leverage"
                value={`${acqPreview.postMergerLeverage.toFixed(2)}x (max 5.5x)`}
                tone={acqPreview.withinLeverageLimit ? "text-slate-100" : "text-rose-400"}
              />
              <DealRow
                label="Your Cash Available"
                value={formatMoneyM(state.player.cash)}
                tone="text-slate-200"
              />
            </div>

            <button
              type="button"
              disabled={noAp || inStandstill}
              onClick={() => onAcquire(target.id, lboPremium, lboDebtPct, postMergerMode)}
              className={`w-full rounded-md px-4 py-2.5 text-xs font-bold tracking-wide transition disabled:opacity-40 ${
                acqPreview.pillBlocksHostile
                  ? "bg-rose-600 text-white hover:bg-rose-500"
                  : !acqPreview.canAffordCash || !acqPreview.withinLeverageLimit
                    ? "bg-slate-700 text-slate-300 hover:bg-slate-600"
                    : "bg-emerald-500 text-slate-950 shadow-[0_0_18px_rgba(16,185,129,0.28)] hover:bg-emerald-400"
              }`}
            >
              {acqPreview.pillBlocksHostile
                ? `Force Hostile Tender (WARNING: TRIGGERS POISON PILL)`
                : postMergerMode === "absorbed"
                  ? `Execute Acquisition & Absorb ${target.ticker} (${formatMoneyM(acqPreview.cashNeeded)} Cash)`
                  : `Execute LBO Breakup & Flip ${target.ticker}`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function MiniStat({
  label,
  value,
  tone = "text-slate-100",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="rounded-md border border-slate-800/80 bg-slate-900/50 px-2 py-1.5">
      <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">
        {label}
      </div>
      <div className={`font-mono-num text-xs font-bold ${tone}`}>{value}</div>
    </div>
  );
}

function DealRow({
  label,
  value,
  tone = "text-slate-200",
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div>
      <div className="text-[10px] text-slate-500">{label}</div>
      <div className={`font-mono-num font-bold ${tone}`}>{value}</div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center justify-center gap-1.5 border-b-2 px-3 py-2.5 transition ${
        active
          ? "border-emerald-400 bg-emerald-500/10 text-emerald-300"
          : "border-transparent text-slate-400 hover:bg-slate-800/40 hover:text-slate-200"
      }`}
    >
      {icon}
      <span>{label}</span>
      {badge && (
        <span className="rounded-full bg-rose-500 px-1.5 text-[9px] font-bold text-white">
          {badge}
        </span>
      )}
    </button>
  );
}
