"use client";

import { useState, useTransition } from "react";
import { BellRing, CalendarCheck2, Check, Clock, Moon, Newspaper, Users } from "lucide-react";
import type { NotificationPrefs } from "@kch/perks-types";
import { Alert, Card, CardDescription, CardTitle, cn } from "@kch/ui";
import { saveNotificationPrefsAction } from "@/app/dashboard/actions";

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function formatHourEt(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const suffix = h >= 12 ? "PM" : "AM";
  const display = h % 12 === 0 ? 12 : h % 12;
  return `${display}:00 ${suffix} ET`;
}

type CategoryKey = "notifyExpiring" | "notifyResets" | "notifyGroup" | "notifyCardNews";

const CATEGORIES: {
  key: CategoryKey;
  title: string;
  description: string;
  icon: typeof Clock;
}[] = [
  {
    key: "notifyExpiring",
    title: "Expiring & Last-Call",
    description:
      "Credits, offers, and certificates expiring soon, plus 48-hour last-call rescues and bonus pace checks.",
    icon: Clock,
  },
  {
    key: "notifyResets",
    title: "Monthly Resets & Recaps",
    description:
      "Day-1 credit unlocks, 5% rotating category activation reminders, and Monthly Wrapped recaps.",
    icon: CalendarCheck2,
  },
  {
    key: "notifyGroup",
    title: "Group Activity & Nudges",
    description:
      "1-tap nudges from friends, leaderboard overtakes, strong offers spotted in your group, and invites.",
    icon: Users,
  },
  {
    key: "notifyCardNews",
    title: "Card News & Annual Fees",
    description:
      "Benefit or fee updates for cards you hold, 30-day annual fee renewal scorecards, and stale offer reminders.",
    icon: Newspaper,
  },
];

export function NotificationPrefsCard({ initialPrefs }: { initialPrefs: NotificationPrefs }) {
  const [prefs, setPrefs] = useState<NotificationPrefs>(initialPrefs);
  const [status, setStatus] = useState<{ tone: "saved" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function updatePrefs(patch: Partial<NotificationPrefs>) {
    const previous = prefs;
    const optimistic = { ...prefs, ...patch };
    setPrefs(optimistic);
    setStatus(null);
    startTransition(async () => {
      try {
        const res = await saveNotificationPrefsAction(patch);
        if (res.error) {
          setPrefs(previous);
          setStatus({ tone: "error", text: res.error });
          return;
        }
        if (res.prefs) setPrefs(res.prefs);
        setStatus({ tone: "saved", text: res.message ?? "Saved." });
      } catch {
        setPrefs(previous);
        setStatus({ tone: "error", text: "Could not save preferences. Try again." });
      }
    });
  }

  const quietOff = prefs.quietStartHour === prefs.quietEndHour;

  return (
    <Card id="notifications">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <BellRing aria-hidden className="h-4 w-4 text-primary" />
            Notification preferences
          </CardTitle>
          <CardDescription className="mt-1">
            Choose which alerts appear in your notification bell and trigger push notifications.
            Automated pushes are capped at 1 per day to keep things calm.
          </CardDescription>
        </div>
        {status?.tone === "saved" && !pending && (
          <span className="inline-flex items-center gap-1 rounded-full bg-success/14 px-2.5 py-0.5 text-xs font-medium text-success">
            <Check aria-hidden className="h-3 w-3" />
            Saved
          </span>
        )}
      </div>

      {/* 4 Category Toggles */}
      <ul className="mt-4 divide-y rounded-xl border bg-background/50">
        {CATEGORIES.map((cat) => {
          const Icon = cat.icon;
          const enabled = prefs[cat.key];
          return (
            <li key={cat.key} className="flex items-start justify-between gap-4 px-3.5 py-3">
              <div className="flex min-w-0 items-start gap-3">
                <span
                  className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                    enabled ? "bg-primary/12 text-primary" : "bg-muted text-muted-foreground",
                  )}
                >
                  <Icon aria-hidden className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-foreground">{cat.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {cat.description}
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={cat.title}
                disabled={pending}
                onClick={() => updatePrefs({ [cat.key]: !enabled })}
                className={cn(
                  "relative mt-1 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60",
                  enabled ? "bg-primary" : "bg-muted-foreground/30",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none block h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
                    enabled ? "translate-x-5" : "translate-x-0",
                  )}
                />
              </button>
            </li>
          );
        })}
      </ul>

      {/* Delivery Hour & Quiet Hours */}
      <div className="mt-5 grid gap-4 rounded-xl border bg-background/50 p-3.5 sm:grid-cols-3">
        <div>
          <label
            htmlFor="notify-hour-et"
            className="flex items-center gap-1.5 text-xs font-medium text-foreground"
          >
            <Clock aria-hidden className="h-3.5 w-3.5 text-muted-foreground" />
            Preferred alert time
          </label>
          <select
            id="notify-hour-et"
            value={prefs.notifyHourEt}
            disabled={pending}
            onChange={(e) => updatePrefs({ notifyHourEt: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-[var(--radius)] border bg-card px-2.5 py-2 text-sm tabular-nums text-foreground focus:border-primary focus:outline-none"
          >
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {formatHourEt(h)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="quiet-start-hour"
            className="flex items-center gap-1.5 text-xs font-medium text-foreground"
          >
            <Moon aria-hidden className="h-3.5 w-3.5 text-muted-foreground" />
            Quiet hours start
          </label>
          <select
            id="quiet-start-hour"
            value={prefs.quietStartHour}
            disabled={pending}
            onChange={(e) => updatePrefs({ quietStartHour: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-[var(--radius)] border bg-card px-2.5 py-2 text-sm tabular-nums text-foreground focus:border-primary focus:outline-none"
          >
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {formatHourEt(h)}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="quiet-end-hour"
            className="flex items-center gap-1.5 text-xs font-medium text-foreground"
          >
            <Moon aria-hidden className="h-3.5 w-3.5 text-muted-foreground" />
            Quiet hours end
          </label>
          <select
            id="quiet-end-hour"
            value={prefs.quietEndHour}
            disabled={pending}
            onChange={(e) => updatePrefs({ quietEndHour: Number(e.target.value) })}
            className="mt-1.5 w-full rounded-[var(--radius)] border bg-card px-2.5 py-2 text-sm tabular-nums text-foreground focus:border-primary focus:outline-none"
          >
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {formatHourEt(h)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <p className="mt-2.5 text-xs text-muted-foreground">
        {quietOff
          ? "Quiet hours are off (start and end match). Push alerts can arrive anytime."
          : `No push notifications will buzz between ${formatHourEt(prefs.quietStartHour)} and ${formatHourEt(prefs.quietEndHour)}.`}
      </p>

      {status?.tone === "error" && (
        <Alert variant="error" className="mt-3">
          {status.text}
        </Alert>
      )}
    </Card>
  );
}
