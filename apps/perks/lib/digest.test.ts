import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@kch/email", () => ({ sendEmail: vi.fn(async () => {}) }));
vi.mock("./push", () => ({ sendPush: vi.fn(async () => 1) }));
vi.mock("./perks", () => ({
  listCertificates: vi.fn(async () => []),
  listHiddenMerchants: vi.fn(async () => []),
  listOffers: vi.fn(async () => []),
  loadPortfolio: vi.fn(async () => ({ cards: [], benefits: [], usage: [] })),
}));

import { buildDigest, sendDigest } from "./digest";
import { loadPortfolio } from "./perks";
import { sendPush } from "./push";
import type { BenefitStatus } from "./summary";

const creditFixture: BenefitStatus = {
  card: {
    id: "gold",
    name: "Amex Gold",
    annualFeeCents: 32500,
    openedOn: "2025-01-01",
    closed: false,
  },
  benefit: {
    id: "uber",
    cardId: "gold",
    name: "Uber Cash",
    cadence: "monthly",
    amountCents: 1000,
    notes: "",
    enrollRequired: false,
    enrolled: true,
    tracked: true,
    endsOn: null,
    sortOrder: 0,
  },
  cadence: "monthly",
  period: { key: "2026-12", label: "Dec", start: "2026-12-01", end: "2026-12-31" },
  usedCents: 0,
  remainingCents: 1000,
  done: false,
  daysLeft: 5,
  deadline: "2026-12-31",
};

describe("buildDigest", () => {
  it("returns null when nothing is expiring", () => {
    expect(buildDigest([], [], "2026-12-26")).toBeNull();
  });

  it("includes [Perks] header/subject and the Amex/Chase offers alert prompt", () => {
    const email = buildDigest([creditFixture], [], "2026-12-26");
    expect(email).not.toBeNull();
    expect(email!.subject).toBe("[Perks] $10 in card credits to use soon");
    expect(email!.html).toContain(">[Perks]</p>");
    expect(email!.html).toContain(
      "Add your Amex/Chase offers to receive alerts before they expire:",
    );
    expect(email!.html).toContain("/dashboard/offers");
    expect(email!.text).toContain("[Perks] $10 in card credits to use soon");
    expect(email!.text).toContain(
      "Add your Amex/Chase offers to receive alerts before they expire:",
    );
  });

  it("includes expiring certificates in the digest email", () => {
    const email = buildDigest(
      [],
      [],
      "2026-12-26",
      [],
      [
        {
          title: "Hyatt Cat 1-4 Free Night",
          valueCents: 35000,
          expiresOn: "2027-01-15",
          cardName: "World of Hyatt",
        },
      ],
    );
    expect(email).not.toBeNull();
    expect(email!.subject).toBe("[Perks] 1 certificate expiring soon");
    expect(email!.html).toContain("Certificates expiring");
    expect(email!.html).toContain("Hyatt Cat 1-4 Free Night");
    expect(email!.text).toContain("Hyatt Cat 1-4 Free Night (~$350) (World of Hyatt)");
  });
});

describe("sendDigest", () => {
  it("skips push delivery when skipPush is true so daily cron never double-pushes", async () => {
    vi.mocked(sendPush).mockClear();
    vi.mocked(loadPortfolio).mockResolvedValueOnce({
      cards: [
        {
          ...creditFixture.card,
          userId: "u1",
          issuer: "American Express",
          templateKey: "amex-gold",
          business: false,
          closedOn: null,
          msrCents: null,
          msrDeadline: null,
          msrSpentCents: 0,
          bonusText: "",
          bonusReceivedOn: null,
          offersCheckedAt: null,
          createdAt: new Date(),
        },
      ],
      benefits: [
        {
          ...creditFixture.benefit,
          userId: "u1",
          myValueCents: null,
          createdAt: new Date(),
        },
      ],
      usage: [],
    });

    const sent = await sendDigest(
      { id: "u1", email: "owner@example.com", name: "Sam" },
      "2026-12-26",
      { skipPush: true },
    );
    expect(sent).toBe(true);
    expect(sendPush).not.toHaveBeenCalled();
  });
});
