import "server-only";
import { randomBytes } from "node:crypto";
import { and, db, eq, isNull, perksInvite, sql, user } from "@kch/db";
import { inviteEmail, isEmailConfigured, sendEmail } from "@kch/email";
import { appConfig } from "@/app.config";
import {
  buildInviteUrl,
  normalizeInviteEmail,
  normalizeInviteName,
  normalizeTestflightUrl,
} from "./invites";
import { notifyInviterOfAcceptance } from "./notifications";
import { today } from "./perks";

export type Inviter = { id: string; name: string; email: string };

export type InviteActionResult =
  | { error: string; status?: number }
  | { inviteId: string; inviteUrl: string; emailSent: boolean; message: string };

function newInviteToken(): string {
  return randomBytes(18).toString("base64url");
}

function configuredTestflightUrl(): string | null {
  return normalizeTestflightUrl(process.env.TESTFLIGHT_URL);
}

/**
 * Create (or refresh) a pending invite for a friend's email so they can create
 * an account immediately without editing ALLOWED_EMAILS, and optionally email
 * them their personalised sign-up link.
 */
export async function createFriendInvite(input: {
  inviter: Inviter;
  email: string;
  name?: string;
  sendInviteEmail?: boolean;
}): Promise<InviteActionResult> {
  const email = normalizeInviteEmail(input.email);
  if (!email) return { error: "Enter a valid email address." };
  const name = normalizeInviteName(input.name ?? "");

  // Check if this email already has an account (case-insensitive).
  const [existingUser] = await db
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(sql`lower(${user.email}) = ${email}`)
    .limit(1);
  if (existingUser) {
    return { error: `${email} already has a ${appConfig.name} account.` };
  }

  const [existingInvite] = await db
    .select()
    .from(perksInvite)
    .where(eq(perksInvite.email, email))
    .limit(1);

  let inviteId: string;
  let token: string;

  if (existingInvite) {
    inviteId = existingInvite.id;
    token = existingInvite.acceptedAt ? newInviteToken() : existingInvite.token;
    await db
      .update(perksInvite)
      .set({
        name: name || existingInvite.name,
        token,
        invitedByUserId: input.inviter.id,
        acceptedAt: null,
        createdAt: new Date(),
      })
      .where(eq(perksInvite.id, existingInvite.id));
  } else {
    inviteId = crypto.randomUUID();
    token = newInviteToken();
    await db.insert(perksInvite).values({
      id: inviteId,
      email,
      name,
      token,
      invitedByUserId: input.inviter.id,
    });
  }

  const inviteUrl = buildInviteUrl(appConfig.url, token);
  const label = name ? `${name} (${email})` : email;
  const shouldEmail = input.sendInviteEmail !== false;
  const canEmail = isEmailConfigured();

  if (!shouldEmail || !canEmail) {
    return {
      inviteId,
      inviteUrl,
      emailSent: false,
      message: !shouldEmail
        ? `Invited ${label}. Copy the link below to share with them.`
        : `Invited ${label}. They can sign up now — copy the link below to send to them.`,
    };
  }

  try {
    const content = inviteEmail({
      appName: appConfig.name,
      inviterName: input.inviter.name,
      inviteeName: name || undefined,
      signupUrl: inviteUrl,
      testflightUrl: configuredTestflightUrl() ?? undefined,
    });
    await sendEmail({
      to: email,
      replyTo: input.inviter.email,
      ...content,
      subject: `[${appConfig.name}] ${content.subject}`,
    });
    return {
      inviteId,
      inviteUrl,
      emailSent: true,
      message: `Invited ${label} and emailed them a sign-up link.`,
    };
  } catch (err) {
    console.error("[invite] email failed for", email, err);
    return {
      inviteId,
      inviteUrl,
      emailSent: false,
      message: `Invited ${label}, but the email couldn't be sent. Copy the link below to share directly.`,
    };
  }
}

/** Resend the invitation email for a pending invite. */
export async function resendFriendInvite(input: {
  inviter: Inviter;
  inviteId: string;
}): Promise<InviteActionResult> {
  const [row] = await db
    .select()
    .from(perksInvite)
    .where(and(eq(perksInvite.id, input.inviteId), isNull(perksInvite.acceptedAt)))
    .limit(1);

  if (!row) {
    return { error: "Pending invite not found.", status: 404 };
  }

  const inviteUrl = buildInviteUrl(appConfig.url, row.token);
  const label = row.name ? `${row.name} (${row.email})` : row.email;

  if (!isEmailConfigured()) {
    return {
      inviteId: row.id,
      inviteUrl,
      emailSent: false,
      message: `No email provider is configured. Copy the invite link for ${label} instead.`,
    };
  }

  try {
    const content = inviteEmail({
      appName: appConfig.name,
      inviterName: input.inviter.name,
      inviteeName: row.name || undefined,
      signupUrl: inviteUrl,
      testflightUrl: configuredTestflightUrl() ?? undefined,
    });
    await sendEmail({
      to: row.email,
      replyTo: input.inviter.email,
      ...content,
      subject: `[${appConfig.name}] ${content.subject}`,
    });
    return {
      inviteId: row.id,
      inviteUrl,
      emailSent: true,
      message: `Resent invite email to ${label}.`,
    };
  } catch (err) {
    console.error("[invite] resend failed for", row.email, err);
    return {
      error: `Couldn't send the email to ${row.email}. You can still copy and share the invite link.`,
    };
  }
}

/** Revoke a pending invite before the friend signs up. */
export async function revokeFriendInvite(
  inviteId: string,
): Promise<{ error?: string; message?: string }> {
  const deleted = await db
    .delete(perksInvite)
    .where(and(eq(perksInvite.id, inviteId), isNull(perksInvite.acceptedAt)))
    .returning({ email: perksInvite.email, name: perksInvite.name });

  if (deleted.length === 0) {
    return { error: "Pending invite not found." };
  }
  const target = deleted[0]!;
  return { message: `Revoked invite for ${target.name || target.email}.` };
}

/**
 * Marks any pending invite matching a newly created user's email as accepted
 * and notifies the inviter (fire-and-forget safe).
 */
export async function acceptPendingInviteForUser(newUser: {
  id: string;
  email: string;
  name: string;
}): Promise<void> {
  const email = newUser.email.trim().toLowerCase();
  if (!email) return;
  const accepted = await db
    .update(perksInvite)
    .set({ acceptedAt: new Date() })
    .where(and(eq(perksInvite.email, email), isNull(perksInvite.acceptedAt)))
    .returning({
      invitedByUserId: perksInvite.invitedByUserId,
      inviteeName: perksInvite.name,
    });
  for (const row of accepted) {
    void notifyInviterOfAcceptance({
      inviterUserId: row.invitedByUserId,
      inviteeUserId: newUser.id,
      inviteeName: newUser.name || row.inviteeName || email,
      today: today(),
    });
  }
}
