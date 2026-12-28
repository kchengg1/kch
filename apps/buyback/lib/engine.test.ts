import { describe, expect, it } from "vitest";
import {
  accumulateStake,
  adoptStaggeredBoard,
  challengePillInCourt,
  demandGreenmail,
  endQuarter,
  executeAcquisition,
  executeBuyback,
  getAnnualizedEps,
  getMarketCap,
  launchOrEscalateProxyFight,
  launchPacManDefense,
  payGreenmailToRival,
  previewAcquisition,
  previewBuyback,
  recruitWhiteSquire,
  sendActivistLetter,
  sendBearHug,
  togglePlayerPoisonPill,
} from "./engine";
import { createInitialState } from "./scenarios";

describe("HOSTILE // Corporate Buyback & M&A Engine", () => {
  it("executes share buybacks with positive EPS accretion and share retirement", () => {
    const state = createInitialState("conglomerate");
    const oldEps = getAnnualizedEps(
      state.player.quarterlyEbitda,
      state.player.debt,
      state.baseRatePct,
      state.player.sharesOutstanding,
    );
    const preview = previewBuyback(state, 500, 0);
    expect(preview.epsAccretionPct).toBeGreaterThan(5);

    const res = executeBuyback(state, 500, 0, false);
    expect(res.ok).toBe(true);
    expect(res.state.player.sharesOutstanding).toBeLessThan(state.player.sharesOutstanding);
    expect(res.state.player.sharePrice).toBeGreaterThan(state.player.sharePrice);
    expect(res.state.player.cash).toBeLessThan(state.player.cash);
    expect(res.state.actionsLeft).toBe(2);

    const newEps = getAnnualizedEps(
      res.state.player.quarterlyEbitda,
      res.state.player.debt,
      res.state.baseRatePct,
      res.state.player.sharesOutstanding,
    );
    expect(newEps).toBeGreaterThan(oldEps);
  });

  it("triggers Schedule 13D at 5% and triggers Poison Pill dilution when crossing 15%", () => {
    const state = createInitialState("raider");
    // Raider starts with 12.5% in Cobalt Semis (CBLT), which has a 15% Poison Pill
    const cbltBefore = state.targets.find((t) => t.id === "cblt")!;
    expect(cbltBefore.defenses.poisonPill.active).toBe(true);
    expect(cbltBefore.playerStakePct).toBe(12.5);

    // Pushing +5% crosses the 15% pill trigger -> massive flip-in dilution!
    const res = accumulateStake(state, "cblt", 5);
    expect(res.ok).toBe(true);
    const cbltAfter = res.state.targets.find((t) => t.id === "cblt")!;
    expect(cbltAfter.pillTriggeredCount).toBe(1);
    expect(cbltAfter.sharesOutstanding).toBeGreaterThan(cbltBefore.sharesOutstanding * 1.5);
    expect(cbltAfter.playerStakePct).toBeLessThan(12.5);
    expect(cbltAfter.defenses.poisonPill.active).toBe(false);
  });

  it("defeats a target's Dead-Hand Poison Pill via Bear Hug + Delaware Chancery Court and completes LBO", () => {
    let state = createInitialState("raider");
    // Send a rich Bear Hug to CBLT to maximize Delaware Chancery win odds
    const hug = sendBearHug(state, "cblt", 35);
    expect(hug.ok).toBe(true);
    state = hug.state;

    // Seed that guarantees court victory with high win probability
    state.seed = 10;
    const court = challengePillInCourt(state, "cblt");
    expect(court.ok).toBe(true);
    state = court.state;

    const cblt = state.targets.find((t) => t.id === "cblt")!;
    expect(cblt.defenses.poisonPill.active).toBe(false);
    expect(state.player.pillsDefeated).toBe(1);

    // Now acquire CBLT via LBO (50% debt financing) and absorb into conglomerate
    const preview = previewAcquisition(state, cblt, 25, 50);
    expect(preview.pillBlocksHostile).toBe(false);
    expect(preview.canAffordCash).toBe(true);

    const acq = executeAcquisition(state, "cblt", 25, 50, "absorbed");
    expect(acq.ok).toBe(true);
    expect(acq.state.player.subsidiaries).toHaveLength(1);
    expect(acq.state.player.quarterlyEbitda).toBeGreaterThan(state.player.quarterlyEbitda + 100);
    expect(acq.state.targets.find((t) => t.id === "cblt")!.status).toBe("acquired_by_player");
  });

  it("resolves a Proxy Fight to dismantle a Poison Pill on quarter close", () => {
    let state = createInitialState("raider");
    // Send activist letter + Bear Hug + Proxy Fight war chest on CBLT
    state = sendActivistLetter(state, "cblt").state;
    state = sendBearHug(state, "cblt", 30).state;
    const pf = launchOrEscalateProxyFight(state, "cblt", 80);
    expect(pf.ok).toBe(true);
    state = pf.state;

    const cbltBefore = state.targets.find((t) => t.id === "cblt")!;
    expect(cbltBefore.proxyFight?.active).toBe(true);
    expect(cbltBefore.proxyFight!.supportPct).toBeGreaterThan(55);

    const nextQ = endQuarter(state);
    const cbltAfter = nextQ.targets.find((t) => t.id === "cblt")!;
    expect(cbltAfter.defenses.poisonPill.active).toBe(false);
    expect(cbltAfter.proxyFight).toBeNull();
    expect(nextQ.player.pillsDefeated).toBeGreaterThanOrEqual(1);
  });

  it("blocks a hostile tender offer in Siege mode using a Poison Pill", () => {
    let state = createInitialState("siege");
    // Titan has an active $44.50 tender offer expiring Q3
    expect(state.threats.find((t) => t.raiderTicker === "TITN")?.tenderOfferPrice).toBe(44.5);

    // Adopt Poison Pill + Staggered Board + White Squire
    state = togglePlayerPoisonPill(state).state;
    expect(state.player.defenses.poisonPill.active).toBe(true);
    state = adoptStaggeredBoard(state).state;
    expect(state.player.defenses.staggeredBoard).toBe(true);
    state = recruitWhiteSquire(state).state;
    expect(state.player.defenses.whiteSquire.active).toBe(true);

    // Advance 2 quarters to reach Q3 tender deadline
    state = endQuarter(state);
    state = endQuarter(state);

    // Poison pill must have prevented hostile takeover!
    expect(state.outcome).toBe("playing");
    expect(state.player.hostileBidsRepelled).toBeGreaterThanOrEqual(1);
  });

  it("executes Pac-Man Defense to counter-raid Titan Global and suspend its hostile bid", () => {
    const state = createInitialState("siege");
    const res = launchPacManDefense(state);
    expect(res.ok).toBe(true);

    const titanThreat = res.state.threats.find((t) => t.raiderTicker === "TITN")!;
    const titanTarget = res.state.targets.find((t) => t.id === "titn")!;
    expect(titanThreat.tenderOfferPrice).toBeNull();
    expect(titanTarget.playerStakePct).toBeGreaterThanOrEqual(9.5);
    expect(titanTarget.filed13D).toBe(true);
  });

  it("supports Greenmail both defensively (paying off a raider) and offensively (extracting cash)", () => {
    const siege = createInitialState("siege");
    const payRes = payGreenmailToRival(siege, "vance");
    expect(payRes.ok).toBe(true);
    const vance = payRes.state.threats.find((t) => t.raiderId === "vance")!;
    expect(vance.stakePct).toBe(0);
    expect(vance.standstillUntilQuarter).toBeGreaterThan(siege.quarter);

    const raider = createInitialState("raider");
    raider.seed = 2; // deterministic acceptance
    const demandRes = demandGreenmail(raider, "cblt");
    expect(demandRes.ok).toBe(true);
    expect(demandRes.state.actionsLeft).toBe(2);
  });

  it("supports LBO breakup / asset-strip mode and increases market cap on buyback", () => {
    const state = createInitialState("conglomerate");
    // Orbital Cloud (ORBL) has no poison pill
    const orbl = state.targets.find((t) => t.id === "orbl")!;
    expect(orbl.defenses.poisonPill.active).toBe(false);

    const stripRes = executeAcquisition(state, "orbl", 20, 65, "stripped");
    expect(stripRes.ok).toBe(true);
    expect(stripRes.state.player.subsidiaries[0]?.mode).toBe("stripped");
    expect(stripRes.state.player.cash).toBeGreaterThan(state.player.cash);
    expect(
      getMarketCap(stripRes.state.player.sharePrice, stripRes.state.player.sharesOutstanding),
    ).toBeGreaterThan(getMarketCap(state.player.sharePrice, state.player.sharesOutstanding));
  });
});
