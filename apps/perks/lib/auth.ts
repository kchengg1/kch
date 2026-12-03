import { defineAuth } from "@kch/auth";
import { and, db, eq, isNull, perksInvite } from "@kch/db";
import { appConfig } from "@/app.config";

export const auth = defineAuth({
  appName: appConfig.name,
  requireEmailVerification: appConfig.requireEmailVerification,
  // Personal app: when ALLOWED_EMAILS is set, only listed addresses or pending
  // in-app invites may create an account.
  allowedEmails: (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim())
    .filter(Boolean),
  isEmailAllowed: async (email) => {
    const [row] = await db
      .select({ id: perksInvite.id })
      .from(perksInvite)
      .where(and(eq(perksInvite.email, email.toLowerCase()), isNull(perksInvite.acceptedAt)))
      .limit(1);
    return Boolean(row);
  },
  onUserCreated: async ({ email }) => {
    await db
      .update(perksInvite)
      .set({ acceptedAt: new Date() })
      .where(and(eq(perksInvite.email, email.toLowerCase()), isNull(perksInvite.acceptedAt)));
  },
  trustedOrigins: ["perks://*", "exp://*"],
});
