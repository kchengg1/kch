import { describe, expect, it } from "vitest";
import type { MobileBootstrap } from "../types";
import { buildWidgetSnapshot } from "./widget-sync-helpers";

function makeBootstrapFixture(overrides?: Partial<MobileBootstrap["overview"]>): MobileBootstrap {
  return {
    today: "2026-12-27",
    overview: {
      expiringThisMonthCents: 2500,
      expiringThisMonthCount: 2,
      soon: [
        {
          card: {
            id: "c1",
            name: "Amex Platinum",
            issuer: "Amex",
            annualFeeCents: 69500,
            openedOn: "2024-01-01",
            closed: false,
          },
          cardStyle: { from: "#d5d8de", to: "#aeb4be", chip: "silver", label: "Amex" },
          cadence: "monthly",
          benefit: {
            id: "b1",
            cardId: "c1",
            name: "Uber Cash",
            cadence: "monthly",
            amountCents: 1500,
            notes: "",
            enrollRequired: false,
            enrolled: true,
            tracked: true,
            endsOn: null,
            sortOrder: 0,
          },
          period: {
            key: "2026-12",
            label: "December 2026",
            start: "2026-12-01",
            end: "2026-12-31",
          },
          usedCents: 0,
          remainingCents: 1500,
          done: false,
          daysLeft: 4,
          deadline: "2026-12-31",
          skipped: false,
        },
        {
          card: {
            id: "c2",
            name: "Amex Gold",
            issuer: "Amex",
            annualFeeCents: 32500,
            openedOn: "2024-01-01",
            closed: false,
          },
          cardStyle: { from: "#d4af37", to: "#aa8420", chip: "gold", label: "Amex" },
          cadence: "monthly",
          benefit: {
            id: "b2",
            cardId: "c2",
            name: "Dining Credit",
            cadence: "monthly",
            amountCents: 1000,
            notes: "",
            enrollRequired: false,
            enrolled: true,
            tracked: true,
            endsOn: null,
            sortOrder: 0,
          },
          period: {
            key: "2026-12",
            label: "December 2026",
            start: "2026-12-01",
            end: "2026-12-31",
          },
          usedCents: 0,
          remainingCents: 1000,
          done: false,
          daysLeft: 4,
          deadline: "2026-12-31",
          skipped: false,
        },
        {
          card: {
            id: "c3",
            name: "Chase Sapphire Reserve",
            issuer: "Chase",
            annualFeeCents: 55000,
            openedOn: "2024-01-01",
            closed: false,
          },
          cardStyle: { from: "#0d254c", to: "#1b4079", chip: "silver", label: "Chase" },
          cadence: "annual",
          benefit: {
            id: "b3",
            cardId: "c3",
            name: "Annual Travel Credit",
            cadence: "annual",
            amountCents: 30000,
            notes: "",
            enrollRequired: false,
            enrolled: true,
            tracked: true,
            endsOn: null,
            sortOrder: 0,
          },
          period: { key: "2027", label: "2027", start: "2027-01-01", end: "2027-12-31" },
          usedCents: 0,
          remainingCents: 30000,
          done: false,
          daysLeft: 40,
          deadline: "2027-12-31",
          skipped: false,
        },
      ],
      ...overrides,
    },
  } as unknown as MobileBootstrap;
}

describe("buildWidgetSnapshot", () => {
  it("extracts monthly/this-month credits, remaining total, and streak count", () => {
    const snap = buildWidgetSnapshot(makeBootstrapFixture(), 4, new Date("2026-12-27T18:00:00Z"));

    expect(snap.monthLabel).toBe("December");
    expect(snap.remainingCents).toBe(2500);
    expect(snap.remainingCount).toBe(2);
    expect(snap.streakMonths).toBe(4);
    expect(snap.updatedAt).toBe("2026-12-27T18:00:00.000Z");
    expect(snap.topCredits).toHaveLength(2);
    expect(snap.topCredits[0]).toEqual({
      id: "b1:2026-12",
      name: "Uber Cash",
      cardName: "Amex Platinum",
      leftCents: 1500,
      daysLeft: 4,
    });
  });

  it("falls back to overview expiring totals when soon list is empty", () => {
    const snap = buildWidgetSnapshot(
      makeBootstrapFixture({
        soon: [],
        expiringThisMonthCents: 0,
        expiringThisMonthCount: 0,
      }),
      0,
    );
    expect(snap.remainingCents).toBe(0);
    expect(snap.remainingCount).toBe(0);
    expect(snap.topCredits).toEqual([]);
  });
});
