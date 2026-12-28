"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import {
  accumulateStake,
  adoptGoldenParachute,
  adoptStaggeredBoard,
  challengePillInCourt,
  continueEndlessMode,
  demandGreenmail,
  endQuarter,
  executeAcquisition,
  executeBuyback,
  issueDebt,
  issueSecondaryEquity,
  launchOrEscalateProxyFight,
  launchPacManDefense,
  payGreenmailToRival,
  recruitWhiteSquire,
  repayDebt,
  runRoadshowDefense,
  sellStake,
  sendActivistLetter,
  sendBearHug,
  togglePlayerPoisonPill,
} from "@/lib/engine";
import { formatQuarter } from "@/lib/format";
import { createInitialState } from "@/lib/scenarios";
import type { ActionResult, GameState, ScenarioId } from "@/lib/types";
import { MarketBoard } from "./MarketBoard";
import { OutcomeModal, PlaybookModal, ScenarioModal } from "./Modals";
import { NewsWire } from "./NewsWire";
import { TargetWarRoom } from "./TargetWarRoom";
import { ThreatBanner } from "./ThreatBanner";
import { TopTerminalBar } from "./TopTerminalBar";
import { TreasuryDefenseDesk } from "./TreasuryDefenseDesk";

const STORAGE_KEY = "hostile_buyback_game_v1";

export function BuybackGame() {
  const [state, setState] = useState<GameState>(() => createInitialState("conglomerate"));
  const [hydrated, setHydrated] = useState(false);
  const [selectedTargetId, setSelectedTargetId] = useState<string>("cblt");
  const [deskTab, setDeskTab] = useState<"buyback" | "defense">("buyback");
  const [showScenarios, setShowScenarios] = useState(false);
  const [showPlaybook, setShowPlaybook] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const deskRef = useRef<HTMLDivElement | null>(null);

  // Restore saved session after mount to prevent SSR hydration mismatch
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GameState;
        if (parsed && parsed.player && Array.isArray(parsed.targets)) {
          // eslint-disable-next-line react-hooks/set-state-in-effect
          setState(parsed);
          const firstPublic = parsed.targets.find((t) => t.status === "public");
          if (firstPublic) setSelectedTargetId(firstPublic.id);
        }
      }
    } catch {
      // Ignore corrupt localStorage
    }
    setHydrated(true);
  }, []);

  // Auto-save whenever state updates
  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state, hydrated]);

  // Auto-clear toast
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const applyAction = (result: ActionResult) => {
    setState(result.state);
    setToast({ ok: result.ok, text: result.message });
  };

  const handleSelectScenario = (id: ScenarioId) => {
    const fresh = createInitialState(id);
    setState(fresh);
    setSelectedTargetId(id === "siege" ? "titn" : "cblt");
    setDeskTab(id === "siege" ? "defense" : "buyback");
    setShowScenarios(false);
    setToast({ ok: true, text: `Started scenario: ${fresh.player.name} (${fresh.player.ticker})` });
  };

  const handleEndQuarter = () => {
    const next = endQuarter(state);
    setState(next);
    setToast({
      ok: true,
      text: `Closed quarter — Welcome to ${formatQuarter(next.quarter)} (${next.actionsLeft} AP refreshed).`,
    });
  };

  const handleJumpToDefense = () => {
    setDeskTab("defense");
    deskRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const publicTargets = state.targets.filter((t) => t.status === "public");
  const selectedTarget =
    publicTargets.find((t) => t.id === selectedTargetId) ?? publicTargets[0] ?? null;

  return (
    <div className="flex min-h-dvh flex-col bg-[#070a0f] text-slate-100">
      <TopTerminalBar
        state={state}
        onEndQuarter={handleEndQuarter}
        onOpenPlaybook={() => setShowPlaybook(true)}
        onOpenScenarios={() => setShowScenarios(true)}
      />

      {/* Main Terminal Workspace */}
      <main className="mx-auto w-full max-w-[1480px] flex-1 space-y-4 px-4 py-4">
        {/* Urgent Hostile Raider Alert Banner */}
        <ThreatBanner
          state={state}
          onJumpToDefense={handleJumpToDefense}
          onQuickPoisonPill={() => applyAction(togglePlayerPoisonPill(state))}
          onQuickPacMan={() => applyAction(launchPacManDefense(state))}
        />

        {/* Primary 2-Column Grid: Market + Treasury on Left, Target War Room + Deal Wire on Right */}
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="space-y-4 xl:col-span-7">
            <MarketBoard
              state={state}
              selectedTargetId={selectedTarget?.id ?? null}
              onSelectTarget={(id) => setSelectedTargetId(id)}
            />

            <div ref={deskRef} className="scroll-mt-40">
              <TreasuryDefenseDesk
                state={state}
                activeSubTab={deskTab}
                onChangeSubTab={setDeskTab}
                onBuyback={(spend, debtPct, recap) =>
                  applyAction(executeBuyback(state, spend, debtPct, recap))
                }
                onIssueDebt={(amt) => applyAction(issueDebt(state, amt))}
                onRepayDebt={(amt) => applyAction(repayDebt(state, amt))}
                onIssueEquity={(amt) => applyAction(issueSecondaryEquity(state, amt))}
                onTogglePoisonPill={() => applyAction(togglePlayerPoisonPill(state))}
                onAdoptStaggered={() => applyAction(adoptStaggeredBoard(state))}
                onAdoptParachute={() => applyAction(adoptGoldenParachute(state))}
                onRecruitWhiteSquire={() => applyAction(recruitWhiteSquire(state))}
                onRoadshow={() => applyAction(runRoadshowDefense(state))}
                onPayGreenmail={(raiderId) => applyAction(payGreenmailToRival(state, raiderId))}
                onPacMan={() => applyAction(launchPacManDefense(state))}
              />
            </div>
          </div>

          <div className="space-y-4 xl:col-span-5">
            {selectedTarget ? (
              <TargetWarRoom
                state={state}
                target={selectedTarget}
                onAccumulate={(id, pct) => applyAction(accumulateStake(state, id, pct))}
                onSell={(id, pct) => applyAction(sellStake(state, id, pct))}
                onActivistLetter={(id) => applyAction(sendActivistLetter(state, id))}
                onDemandGreenmail={(id) => applyAction(demandGreenmail(state, id))}
                onBearHug={(id, prem) => applyAction(sendBearHug(state, id, prem))}
                onProxyFight={(id, spend) =>
                  applyAction(launchOrEscalateProxyFight(state, id, spend))
                }
                onCourtChallenge={(id) => applyAction(challengePillInCourt(state, id))}
                onAcquire={(id, prem, debtPct, mode) =>
                  applyAction(executeAcquisition(state, id, prem, debtPct, mode))
                }
              />
            ) : (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/15 p-6 text-center text-sm text-emerald-200">
                You have acquired every public company on the exchange! Wall Street is yours.
              </div>
            )}

            <NewsWire news={state.news} />
          </div>
        </div>
      </main>

      {/* Action Toast */}
      {toast && (
        <div className="fixed right-4 bottom-4 z-40 max-w-md">
          <div
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-md ${
              toast.ok
                ? "border-emerald-500/40 bg-[#0b1b16]/95 text-emerald-200"
                : "border-rose-500/50 bg-[#1f0d13]/95 text-rose-200"
            }`}
          >
            {toast.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      )}

      {/* Modals */}
      {showScenarios && (
        <ScenarioModal
          currentScenario={state.scenarioId}
          onSelect={handleSelectScenario}
          onClose={() => setShowScenarios(false)}
        />
      )}

      {showPlaybook && <PlaybookModal onClose={() => setShowPlaybook(false)} />}

      <OutcomeModal
        state={state}
        onContinueEndless={() => setState((prev) => continueEndlessMode(prev))}
        onNewScenario={() => setShowScenarios(true)}
      />
    </div>
  );
}
