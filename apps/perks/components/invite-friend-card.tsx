"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Check, Copy, Mail, Trash2, UserPlus } from "lucide-react";
import { Alert, Badge, Button, Card, Input, Label } from "@kch/ui";
import {
  createInviteAction,
  resendInviteAction,
  revokeInviteAction,
  type FormState,
} from "@/app/dashboard/actions";

export type InviteItem = {
  id: string;
  email: string;
  name: string;
  invitedByFirstName: string;
  inviteUrl: string;
  createdAt: string;
  acceptedAt: string | null;
};

export function InviteFriendSection({
  invites,
  emailConfigured,
  testflightUrl,
  defaultOpen = false,
}: {
  invites: InviteItem[];
  emailConfigured: boolean;
  testflightUrl: string | null;
  defaultOpen?: boolean;
}) {
  const pendingInvites = invites.filter((i) => !i.acceptedAt);
  const joinedInvites = invites.filter((i) => Boolean(i.acceptedAt));
  const [open, setOpen] = useState(defaultOpen || pendingInvites.length > 0);
  const [state, formAction, submitting] = useActionState<FormState, FormData>(
    createInviteAction,
    undefined,
  );
  const [rowFeedback, setRowFeedback] = useState<FormState>(undefined);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [rowPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state?.message) {
      formRef.current?.reset();
    }
  }, [state]);

  async function copyLink(invite: InviteItem) {
    try {
      await navigator.clipboard.writeText(invite.inviteUrl);
      setCopiedId(invite.id);
      setTimeout(() => setCopiedId((curr) => (curr === invite.id ? null : curr)), 2000);
    } catch {
      setRowFeedback({ error: "Couldn't copy to clipboard. Copy the link manually." });
    }
  }

  function handleResend(id: string) {
    setRowFeedback(undefined);
    setBusyRowId(id);
    startTransition(async () => {
      const res = await resendInviteAction(id);
      setRowFeedback(res);
      setBusyRowId(null);
    });
  }

  function handleRevoke(id: string) {
    setRowFeedback(undefined);
    setBusyRowId(id);
    startTransition(async () => {
      const res = await revokeInviteAction(id);
      setRowFeedback(res);
      setBusyRowId(null);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">People</h1>
          <p className="text-sm text-muted-foreground">
            How everyone in the group is doing with their cards this year, and every Amex Offer and
            Chase Offer on their cards.
          </p>
        </div>
        <Button
          type="button"
          variant={open ? "outline" : "default"}
          size="sm"
          onClick={() => setOpen((v) => !v)}
        >
          <UserPlus className="h-4 w-4" />
          {open ? "Hide invite" : "Invite a friend"}
          {!open && pendingInvites.length > 0 && (
            <Badge variant="secondary" className="ml-1">
              {pendingInvites.length}
            </Badge>
          )}
        </Button>
      </div>

      {open && (
        <Card className="space-y-5">
          <div>
            <h2 className="font-semibold">Invite a friend</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add their email so they can create a Perks account immediately on web or iOS — no
              redeploy needed.
              {emailConfigured
                ? " We'll also email them a personal sign-up link."
                : " Copy the sign-up link after inviting to text or message them."}
            </p>
          </div>

          <form
            ref={formRef}
            action={formAction}
            className="grid gap-3 sm:grid-cols-[1fr_1.2fr_auto] sm:items-end"
          >
            <div className="space-y-1.5">
              <Label htmlFor="invite-name">Name (optional)</Label>
              <Input id="invite-name" name="name" placeholder="Nick Pan" autoComplete="off" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                name="email"
                type="email"
                placeholder="nick@example.com"
                autoComplete="off"
                required
              />
            </div>
            <Button type="submit" disabled={submitting} className="sm:w-auto">
              {submitting ? "Inviting…" : emailConfigured ? "Send invite" : "Create invite"}
            </Button>
          </form>

          {state?.error && <Alert variant="error">{state.error}</Alert>}
          {state?.message && <Alert variant="success">{state.message}</Alert>}
          {rowFeedback?.error && <Alert variant="error">{rowFeedback.error}</Alert>}
          {rowFeedback?.message && <Alert variant="success">{rowFeedback.message}</Alert>}

          {testflightUrl && (
            <p className="text-xs text-muted-foreground">
              iOS TestFlight link included in invite emails:{" "}
              <a
                href={testflightUrl}
                target="_blank"
                rel="noreferrer"
                className="underline hover:text-foreground"
              >
                {testflightUrl}
              </a>
            </p>
          )}

          {pendingInvites.length > 0 && (
            <div className="border-t pt-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Pending invites ({pendingInvites.length})
              </p>
              <ul className="mt-2 divide-y">
                {pendingInvites.map((inv) => {
                  const busy = rowPending && busyRowId === inv.id;
                  return (
                    <li
                      key={inv.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-medium">{inv.name || inv.email}</span>
                          {inv.name && (
                            <span className="truncate text-muted-foreground">{inv.email}</span>
                          )}
                          <Badge variant="outline">Pending</Badge>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          Invited by {inv.invitedByFirstName}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void copyLink(inv)}
                        >
                          {copiedId === inv.id ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              Copy link
                            </>
                          )}
                        </Button>
                        {emailConfigured && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => handleResend(inv.id)}
                          >
                            <Mail className="h-3.5 w-3.5" />
                            Resend
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => handleRevoke(inv.id)}
                          aria-label={`Revoke invite for ${inv.email}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                          Revoke
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {joinedInvites.length > 0 && (
            <details className="border-t pt-3 text-sm">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
                Joined via invite ({joinedInvites.length})
              </summary>
              <ul className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                {joinedInvites.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <span className="font-medium text-foreground">{inv.name || inv.email}</span>
                      {inv.name ? ` · ${inv.email}` : ""}
                    </span>
                    <Badge variant="success">Joined</Badge>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      )}
    </div>
  );
}
