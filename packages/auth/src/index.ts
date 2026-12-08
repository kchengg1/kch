import { db, schema } from "@kch/db";
import { resetPasswordEmail, sendEmail, verifyEmailTemplate } from "@kch/email";
import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { bearer } from "better-auth/plugins";
import { lazy } from "./lazy";

export type AuthOptions = {
  /** Shown in emails. */
  appName: string;
  /** Require users to verify their email before signing in. Default false (less friction). */
  requireEmailVerification?: boolean;
  /**
   * When non-empty, only these addresses (or those approved by `isEmailAllowed`)
   * may create an account (any sign-up method). For personal apps that should
   * not be open to the public.
   */
  allowedEmails?: string[];
  /**
   * Optional async allowlist check (e.g. pending DB invites). Checked whenever
   * `allowedEmails` is non-empty and the email is not in the static list.
   */
  isEmailAllowed?: (email: string) => Promise<boolean>;
  /** Optional hook run after a new user account is created (e.g. mark an invite accepted). */
  onUserCreated?: (user: { id: string; email: string; name: string }) => Promise<void>;
  /** Additional URL schemes or origins allowed by mobile clients (e.g. "perks://*"). */
  trustedOrigins?: string[];
};

export function createAuth(options: AuthOptions) {
  const allowed = new Set((options.allowedEmails ?? []).map((e) => e.toLowerCase()));

  const google =
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          },
        }
      : {};

  return betterAuth({
    appName: options.appName,
    baseURL: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: options.trustedOrigins,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: options.requireEmailVerification ?? false,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          ...resetPasswordEmail({ appName: options.appName, url }),
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          ...verifyEmailTemplate({ appName: options.appName, url }),
        });
      },
    },
    socialProviders: google,
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            if (allowed.size > 0) {
              const email = user.email.toLowerCase();
              const ok = allowed.has(email) || (await options.isEmailAllowed?.(email)) === true;
              if (!ok) {
                throw new APIError("FORBIDDEN", { message: "Sign-up is closed for this app." });
              }
            }
            return { data: user };
          },
          after: async (user) => {
            if (!options.onUserCreated) return;
            try {
              await options.onUserCreated({
                id: user.id,
                email: user.email,
                name: user.name,
              });
            } catch (err) {
              console.error("[auth] onUserCreated hook failed:", err);
            }
          },
        },
      },
    },
    user: {
      additionalFields: {
        stripeCustomerId: { type: "string", required: false, input: false },
      },
    },
    session: {
      // Avoid a DB hit on every request; cookie is re-validated every 5 minutes.
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    plugins: [bearer(), nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type Session = Auth["$Infer"]["Session"]["session"];
export type SessionUser = Auth["$Infer"]["Session"]["user"];

/** Build a lazily-initialised auth instance (safe to import during `next build`). */
export function defineAuth(options: AuthOptions): Auth {
  return lazy(() => createAuth(options));
}

/** Names of social providers that are configured via env. Use to render buttons. */
export function enabledSocialProviders(): Array<"google"> {
  const out: Array<"google"> = [];
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) out.push("google");
  return out;
}
