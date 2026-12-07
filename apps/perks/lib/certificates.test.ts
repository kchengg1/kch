import { describe, expect, it } from "vitest";
import { buildCertificateList } from "./certificates";

const cardMap = new Map([
  [
    "c-hyatt",
    {
      id: "c-hyatt",
      name: "World of Hyatt",
      style: { from: "#0F172A", to: "#1E293B", chip: "silver" as const, label: "HYATT" },
    },
  ],
]);

describe("buildCertificateList", () => {
  it("classifies active, expiring soon, used, and expired certificates", () => {
    const { active, past, expiringSoon, activeValueCents } = buildCertificateList(
      [
        {
          id: "1",
          cardId: "c-hyatt",
          title: "Hyatt Cat 1-4 Free Night",
          valueCents: 35000,
          expiresOn: "2027-01-15",
          notes: "Anniversary cert",
          usedOn: null,
        },
        {
          id: "2",
          cardId: null,
          title: "United TravelBank",
          valueCents: 20000,
          expiresOn: "2027-09-01",
          notes: "",
          usedOn: null,
        },
        {
          id: "3",
          cardId: null,
          title: "Delta Companion Pass",
          valueCents: 40000,
          expiresOn: "2026-12-01",
          notes: "",
          usedOn: null,
        },
        {
          id: "4",
          cardId: "c-hyatt",
          title: "Used Hyatt Night",
          valueCents: 30000,
          expiresOn: "2027-02-01",
          notes: "",
          usedOn: "2026-11-20",
        },
      ],
      cardMap,
      "2026-12-06",
    );

    expect(active.map((c) => c.id)).toEqual(["1", "2"]);
    expect(active[0]).toMatchObject({
      cardName: "World of Hyatt",
      daysLeft: 40,
      status: "active",
    });
    expect(expiringSoon.map((c) => c.id)).toEqual(["1"]);
    expect(activeValueCents).toBe(55000);
    expect(past.map((c) => `${c.id}:${c.status}`)).toEqual(["3:expired", "4:used"]);
  });
});
