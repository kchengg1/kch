"use client";

import { AlertTriangle, ShieldAlert, Swords } from "lucide-react";
import { formatPct, formatPrice, formatQuarter } from "@/lib/format";
import type { GameState } from "@/lib/types";

interface ThreatBannerProps {
  state: GameState;
  onJumpToDefense: () => void;
  onQuickPoisonPill: () => void;
  onQuickPacMan: () => void;
}

export function ThreatBanner({
  state,
  onJumpToDefense,
  onQuickPoisonPill,
  onQuickPacMan,
}: ThreatBannerProps) {
  const activeTenders = state.threats.filter((t) => t.tenderOfferPrice !== null);
  const proxyAgainstUs = state.player.proxyFightAgainstUs;
  const active13Ds = state.threats.filter((t) => t.filed13D && t.stakePct >= 5);

  if (activeTenders.length === 0 && !proxyAgainstUs && active13Ds.length === 0) {
    return null;
  }

  const titanCanPacMan = state.threats.some(
    (t) => t.raiderTicker === "TITN" && (t.stakePct >= 5 || t.tenderOfferPrice !== null),
  );
  const titanStillPublic = state.targets.some((t) => t.id === "titn" && t.status === "public");
  const pillActive = state.player.defenses.poisonPill.active;

  const isCritical = activeTenders.length > 0 || Boolean(proxyAgainstUs);

  return (
    <div
      className={`rounded-xl border px-4 py-3 ${
        isCritical
          ? "border-rose-500/50 bg-gradient-to-r from-rose-950/75 via-rose-900/40 to-slate-900/80 shadow-[0_0_24px_rgba(244,63,94,0.16)]"
          : "border-amber-500/40 bg-amber-950/35"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          {isCritical ? (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          )}
          <div className="space-y-1 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`font-mono-num font-bold uppercase tracking-wider ${
                  isCritical ? "text-rose-300" : "text-amber-300"
                }`}
              >
                {isCritical
                  ? "BOARDROOM CRISIS — HOSTILE ACTION ON YOUR STOCK"
                  : "13D ACTIVIST WATCH"}
              </span>
              {pillActive && (
                <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-violet-200">
                  Your 15% Poison Pill is ARMED
                </span>
              )}
            </div>

            {activeTenders.map((t) => (
              <p key={t.raiderId} className="text-slate-200">
                <strong className="text-rose-300">{t.raiderName}</strong> has a live{" "}
                <strong className="font-mono-num text-white">
                  {formatPrice(t.tenderOfferPrice!)}
                </strong>{" "}
                hostile tender offer expiring{" "}
                <strong className="font-mono-num text-amber-300">
                  {formatQuarter(t.tenderDeadlineQuarter!)}
                </strong>
                .{" "}
                {pillActive
                  ? "Your Poison Pill will block this tender at expiry — prepare for a proxy fight!"
                  : "WARNING: Without a Poison Pill or stock price above the bid, you will be OUSTED at expiry!"}
              </p>
            ))}

            {proxyAgainstUs && (
              <p className="text-slate-200">
                <strong className="text-rose-300">{proxyAgainstUs.attackerName}</strong> is running
                a <strong>Proxy Fight</strong> against your board (
                <span className="font-mono-num font-bold text-rose-300">
                  {proxyAgainstUs.supportPct}%
                </span>{" "}
                dissident support · Round {proxyAgainstUs.roundsWon + 1} of{" "}
                {proxyAgainstUs.roundsNeeded}). Run Roadshow, Buybacks, or White Squire to beat
                them!
              </p>
            )}

            {!isCritical && active13Ds.length > 0 && (
              <p className="text-amber-100/90">
                {active13Ds
                  .map((t) => `${t.raiderName} holds ${formatPct(t.stakePct)}`)
                  .join(" · ")}{" "}
                of {state.player.ticker}. Watch for a hostile bid or proxy fight.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!pillActive && (
            <button
              type="button"
              onClick={onQuickPoisonPill}
              disabled={state.actionsLeft <= 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-violet-500 disabled:opacity-40"
            >
              Arm 15% Poison Pill ($15M)
            </button>
          )}
          {titanCanPacMan && titanStillPublic && (
            <button
              type="button"
              onClick={onQuickPacMan}
              disabled={state.actionsLeft <= 0}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-40"
            >
              <Swords className="h-3.5 w-3.5" />
              Pac-Man Counter-Raid TITN
            </button>
          )}
          <button
            type="button"
            onClick={onJumpToDefense}
            className="rounded-md border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-800"
          >
            Open Defense Desk
          </button>
        </div>
      </div>
    </div>
  );
}
