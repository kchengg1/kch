import "server-only";
import { getLastActiveAt, recordActivity } from "@kch/auth/server";
import { isEmailConfigured } from "@kch/email";
import { appConfig } from "@/app.config";
import { auth } from "./auth";
import { loadCatalogNewsReleases } from "./catalog-news";
import { normalizeTestflightUrl } from "./invites";
import { buildMobileBootstrap, type MobileBootstrap } from "./mobile-api";
import {
  dateOf,
  ensureSpendTargets,
  getSettings,
  listCertificates,
  listEveryonesOffers,
  listHiddenMerchants,
  listInvites,
  listOffers,
  listPoints,
  listRedemptions,
  listReferrals,
  listRetentionOffers,
  listSpendTargets,
  loadGroupCards,
  loadPortfolio,
  parseJsonRecord,
  today,
} from "./perks";

export type MobileUser = { id: string; name: string; email: string };

/** Read the authenticated user from either a Bearer token or session cookie. */
export async function getMobileUser(request: Request): Promise<MobileUser | null> {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return null;
  recordActivity(session.user.id);
  return {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
  };
}

/** Load and shape the caller's complete Perks snapshot. */
export async function loadMobileBootstrap(user: MobileUser): Promise<MobileBootstrap> {
  const now = today();
  const [
    portfolio,
    offers,
    hiddenMerchants,
    points,
    redemptions,
    certificates,
    retentionOffers,
    settings,
    referrals,
    invites,
    groupOffers,
    groupCards,
    lastActiveAt,
    newsReleases,
  ] = await Promise.all([
    loadPortfolio(user.id),
    listOffers(user.id),
    listHiddenMerchants(user.id),
    listPoints(user.id),
    listRedemptions(user.id),
    listCertificates(user.id),
    listRetentionOffers(user.id),
    getSettings(user.id),
    listReferrals(),
    listInvites(),
    listEveryonesOffers(),
    loadGroupCards(),
    getLastActiveAt(user.id),
    loadCatalogNewsReleases(),
  ]);

  await ensureSpendTargets(user.id, portfolio.cards);
  const spendTargets = await listSpendTargets(user.id);

  return buildMobileBootstrap({
    user,
    today: now,
    cards: portfolio.cards,
    benefits: portfolio.benefits,
    usage: portfolio.usage,
    offers,
    hiddenMerchants,
    points,
    redemptions,
    certificates,
    retentionOffers,
    settings: {
      digestEnabled: settings.digestEnabled,
      lastDigestOn: settings.lastDigestOn,
      shareRankings: settings.shareRankings,
      lastActiveAt: lastActiveAt?.toISOString() ?? null,
      spendProfile: parseJsonRecord<number>(settings.spendProfileJson),
      rotatingActivations: parseJsonRecord<boolean>(settings.rotatingActivationsJson),
    },
    spendTargets,
    referrals,
    invites,
    emailConfigured: isEmailConfigured(),
    testflightUrl: normalizeTestflightUrl(process.env.TESTFLIGHT_URL),
    appUrl: appConfig.url,
    groupOffers,
    groupCards,
    newsReleases,
    dateOf,
  });
}
