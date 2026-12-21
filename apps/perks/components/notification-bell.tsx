"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  BellRing,
  CalendarCheck2,
  CheckCheck,
  Clock,
  CreditCard,
  Newspaper,
  RefreshCw,
  RotateCw,
  Sparkles,
  Tag,
  TrendingUp,
  Trophy,
  Users,
  X,
} from "lucide-react";
import type { MobileNotification, NotificationKind } from "@kch/perks-types";
import { cn } from "@kch/ui";
import {
  dismissNotificationAction,
  markAllNotificationsReadAction,
  markNotificationReadAction,
} from "@/app/dashboard/actions";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function formatRelativeTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diff = Math.max(0, Date.now() - date.getTime());
  if (diff < MINUTE_MS) return "Just now";
  if (diff < HOUR_MS) return `${Math.floor(diff / MINUTE_MS)}m ago`;
  if (diff < DAY_MS) return `${Math.floor(diff / HOUR_MS)}h ago`;
  if (diff < 7 * DAY_MS) return `${Math.floor(diff / DAY_MS)}d ago`;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function safeInternalUrl(url: string): string {
  const trimmed = url.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return trimmed;
  return "/dashboard";
}

function kindMeta(kind: NotificationKind): {
  icon: typeof Bell;
  badgeClass: string;
} {
  switch (kind) {
    case "last_call":
      return {
        icon: AlertTriangle,
        badgeClass: "bg-destructive/12 text-destructive",
      };
    case "expiring":
      return {
        icon: Clock,
        badgeClass: "bg-amber-500/14 text-amber-800 dark:text-amber-300",
      };
    case "reset":
      return {
        icon: Sparkles,
        badgeClass: "bg-success/14 text-success",
      };
    case "rotating_5pct":
      return {
        icon: RotateCw,
        badgeClass: "bg-primary/12 text-primary",
      };
    case "annual_fee":
      return {
        icon: CreditCard,
        badgeClass: "bg-amber-500/14 text-amber-800 dark:text-amber-300",
      };
    case "card_news":
      return {
        icon: Newspaper,
        badgeClass: "bg-primary/12 text-primary",
      };
    case "stale_sync":
      return {
        icon: RefreshCw,
        badgeClass: "bg-muted text-muted-foreground",
      };
    case "msr_pace":
      return {
        icon: TrendingUp,
        badgeClass: "bg-primary/12 text-primary",
      };
    case "nudge":
      return {
        icon: BellRing,
        badgeClass: "bg-amber-500/14 text-amber-800 dark:text-amber-300",
      };
    case "rank_change":
      return {
        icon: Trophy,
        badgeClass: "bg-amber-500/14 text-amber-800 dark:text-amber-300",
      };
    case "group_offer":
      return {
        icon: Tag,
        badgeClass: "bg-success/14 text-success",
      };
    case "monthly_recap":
      return {
        icon: CalendarCheck2,
        badgeClass: "bg-primary/12 text-primary",
      };
    case "referral_invite":
      return {
        icon: Users,
        badgeClass: "bg-success/14 text-success",
      };
    case "winback":
      return {
        icon: Sparkles,
        badgeClass: "bg-primary/12 text-primary",
      };
    case "system":
    default:
      return {
        icon: Bell,
        badgeClass: "bg-muted text-muted-foreground",
      };
  }
}

export function NotificationBell({
  initialItems,
  initialUnreadCount,
}: {
  initialItems: MobileNotification[];
  initialUnreadCount: number;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<Record<string, string>>({});
  const [dismissedIds, setDismissedIds] = useState<Record<string, true>>({});
  const [markedAllReadAt, setMarkedAllReadAt] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const items = initialItems
    .filter((item) => !dismissedIds[item.id])
    .map((item) => {
      if (item.readAt) return item;
      const localReadAt = readIds[item.id];
      if (localReadAt) return { ...item, readAt: localReadAt };
      if (markedAllReadAt && item.createdAt <= markedAllReadAt) {
        return { ...item, readAt: markedAllReadAt };
      }
      return item;
    });

  const unreadCount = markedAllReadAt
    ? items.filter((item) => item.readAt === null).length
    : Math.max(
        0,
        initialUnreadCount -
          initialItems.filter(
            (item) =>
              item.readAt === null && (Boolean(readIds[item.id]) || Boolean(dismissedIds[item.id])),
          ).length,
      );

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleOpenItem(item: MobileNotification) {
    const wasUnread = item.readAt === null;
    if (wasUnread) {
      const nowIso = new Date().toISOString();
      setReadIds((prev) => ({ ...prev, [item.id]: nowIso }));
      startTransition(async () => {
        await markNotificationReadAction(item.id);
      });
    }
    setOpen(false);
    router.push(safeInternalUrl(item.url) as never);
  }

  function handleMarkAllRead() {
    if (unreadCount === 0) return;
    setMarkedAllReadAt(new Date().toISOString());
    startTransition(async () => {
      await markAllNotificationsReadAction();
    });
  }

  function handleDismiss(e: React.MouseEvent, item: MobileNotification) {
    e.stopPropagation();
    setDismissedIds((prev) => ({ ...prev, [item.id]: true }));
    startTransition(async () => {
      await dismissNotificationAction(item.id);
    });
  }

  const badgeText = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? `Notifications (${unreadCount} unread)` : "Notifications"}
        title={unreadCount > 0 ? `${unreadCount} unread notifications` : "Notifications"}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "relative inline-flex h-9 w-9 items-center justify-center rounded-[var(--radius)] transition-colors",
          open
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground hover:bg-muted hover:text-foreground",
        )}
      >
        <Bell aria-hidden className="h-4 w-4" strokeWidth={open ? 2.2 : 1.8} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-none tabular-nums text-destructive-foreground ring-2 ring-card">
            {badgeText}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed inset-x-3 top-16 z-50 flex max-h-[min(78vh,540px)] flex-col overflow-hidden rounded-2xl border bg-card shadow-xl sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[390px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">Notifications</h2>
              {unreadCount > 0 && (
                <span className="rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-destructive">
                  {unreadCount} new
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  disabled={pending}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  <CheckCheck aria-hidden className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X aria-hidden className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Notification list */}
          <div className="flex-1 overflow-y-auto">
            {items.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <Bell aria-hidden className="h-5 w-5" />
                </span>
                <p className="mt-3 text-sm font-medium text-foreground">All caught up</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Credit resets, last-call rescues, group nudges, and card news will show up here.
                </p>
              </div>
            ) : (
              <ul className="divide-y">
                {items.map((item) => {
                  const unread = item.readAt === null;
                  const meta = kindMeta(item.kind);
                  const Icon = meta.icon;
                  return (
                    <li
                      key={item.id}
                      className={cn(
                        "group relative flex items-start gap-3 px-4 py-3 transition-colors",
                        unread ? "bg-primary/[0.04] hover:bg-primary/[0.08]" : "hover:bg-muted/50",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenItem(item)}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left"
                      >
                        <span
                          className={cn(
                            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                            meta.badgeClass,
                          )}
                        >
                          <Icon aria-hidden className="h-4 w-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            {unread && (
                              <span
                                aria-label="Unread"
                                className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                              />
                            )}
                            <span
                              className={cn(
                                "truncate text-sm",
                                unread
                                  ? "font-semibold text-foreground"
                                  : "font-medium text-foreground/90",
                              )}
                            >
                              {item.title}
                            </span>
                          </span>
                          <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">
                            {item.body}
                          </span>
                          <span className="mt-1 block text-[11px] tabular-nums text-muted-foreground/80">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={(e) => handleDismiss(e, item)}
                        aria-label={`Dismiss notification: ${item.title}`}
                        title="Dismiss"
                        className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground"
                      >
                        <X aria-hidden className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t bg-muted/30 px-4 py-2.5 text-xs">
            <span className="text-muted-foreground">
              {items.length > 0 ? `${items.length} recent` : "Quiet inbox"}
            </span>
            <Link
              href={"/dashboard/settings#notifications" as never}
              onClick={() => setOpen(false)}
              className="font-medium text-primary hover:underline"
            >
              Alert preferences →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
