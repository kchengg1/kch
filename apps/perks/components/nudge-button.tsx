"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, Check } from "lucide-react";
import { Button, cn } from "@kch/ui";
import { nudgeFriendAction } from "@/app/dashboard/actions";

export function NudgeButton({
  targetUserId,
  firstName,
  initialNudged = false,
  benefitName,
  cardName,
  remainingCents,
  label,
  nudgedLabel = "Nudged ✓",
  compact = false,
  className,
}: {
  targetUserId: string;
  firstName: string;
  initialNudged?: boolean;
  benefitName?: string;
  cardName?: string;
  remainingCents?: number;
  label?: string;
  nudgedLabel?: string;
  compact?: boolean;
  className?: string;
}) {
  const [localNudged, setLocalNudged] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  const nudged = initialNudged || localNudged;

  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 4000);
    return () => window.clearTimeout(timer);
  }, [feedback]);

  function handleClick() {
    if (nudged || pending) return;
    setLocalNudged(true);
    setFeedback(null);
    startTransition(async () => {
      try {
        const res = await nudgeFriendAction(targetUserId, {
          benefitName,
          cardName,
          remainingCents,
        });
        if (!res.ok) {
          if (res.alreadyNudged) {
            setLocalNudged(true);
            setFeedback({ tone: "ok", text: `Already nudged ${firstName} today` });
            return;
          }
          setLocalNudged(false);
          setFeedback({ tone: "error", text: res.error ?? "Could not send nudge." });
          return;
        }
        setFeedback({ tone: "ok", text: res.message ?? `Nudged ${firstName}` });
      } catch {
        setLocalNudged(false);
        setFeedback({ tone: "error", text: "Could not send nudge." });
      }
    });
  }

  return (
    <span className={cn("inline-flex flex-wrap items-center gap-1.5", className)}>
      <Button
        type="button"
        size="sm"
        variant={nudged ? "ghost" : "outline"}
        disabled={nudged || pending}
        onClick={handleClick}
        aria-label={
          nudged
            ? `${firstName} already nudged today`
            : benefitName
              ? `Nudge ${firstName} about ${benefitName}`
              : `Nudge ${firstName}`
        }
        className={cn(
          compact && "h-6 px-2 text-[11px]",
          nudged && "text-success disabled:opacity-80",
        )}
      >
        {nudged ? (
          <>
            <Check aria-hidden className={cn("mr-1", compact ? "h-3 w-3" : "h-3.5 w-3.5")} />
            {nudgedLabel}
          </>
        ) : (
          <>
            <BellRing aria-hidden className={cn("mr-1", compact ? "h-3 w-3" : "h-3.5 w-3.5")} />
            {pending ? "Nudging…" : (label ?? "Nudge")}
          </>
        )}
      </Button>
      {feedback && (
        <span
          role="status"
          className={cn(
            "text-[11px] font-medium",
            feedback.tone === "error" ? "text-destructive" : "text-success",
          )}
        >
          {feedback.text}
        </span>
      )}
    </span>
  );
}
