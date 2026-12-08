import type { Metadata } from "next";
import { Suspense } from "react";
import { enabledSocialProviders } from "@kch/auth";
import { Alert } from "@kch/ui";
import { appConfig } from "@/app.config";
import { AuthForm } from "@/components/auth-form";
import { getPendingInviteByToken } from "@/lib/perks";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ invite?: string }>;
}) {
  const { invite: token } = await searchParams;
  const invite = token ? await getPendingInviteByToken(token) : null;

  return (
    <>
      <h1 className="mb-6 text-xl font-semibold">Create your account</h1>
      {invite ? (
        <Alert variant="success" className="mb-5">
          {invite.invitedByFirstName} invited you to {appConfig.name}. Pick a password below to
          finish creating your account.
        </Alert>
      ) : token ? (
        <Alert variant="info" className="mb-5">
          This invite link is no longer pending — if you already created an account, log in below.
        </Alert>
      ) : null}
      <Suspense>
        <AuthForm
          mode="signup"
          socialProviders={enabledSocialProviders()}
          defaultName={invite?.name || undefined}
          defaultEmail={invite?.email || undefined}
        />
      </Suspense>
    </>
  );
}
