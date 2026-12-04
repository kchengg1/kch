# kch Monorepo — Agent Guide

See [CLAUDE.md](./CLAUDE.md) for the canonical monorepo layout, verification commands, and mandatory rules — all instructions in `CLAUDE.md` apply equally to every AI coding agent working in this repository.

## Quick Summary of Mandatory Perks Web ↔ iOS Parity Rule

Any PR that adds, modifies, or removes user-facing features in `apps/perks` **must** update the iOS app in the same PR:

1. Update the shared pure-type contract in `packages/perks-types/src/index.ts`.
2. Update `apps/perks/lib/mobile-api.ts`, `apps/perks/lib/mobile-server.ts`, `apps/perks/app/api/mobile/action/route.ts`, and `apps/perks/lib/mobile-api.test.ts` (and mirror any `apps/perks/lib/earn.ts` changes to `apps/perks-ios/src/lib/earn.ts`).
3. Update the corresponding screens/modals in `apps/perks-ios/src/screens/`.
4. Verify with `pnpm format:check && pnpm check && NEXT_PUBLIC_APP_URL=https://kch-six.vercel.app pnpm build`.
5. Whenever updating `apps/perks/lib/catalog.ts` or `apps/perks/lib/earn.ts` (e.g., from Doctor of Credit), also prepend a structured summary entry to `apps/perks/data/catalog-news.json` so the in-app News Feed stays current on both web and iOS.

## PR & Auto-Merge Policy

- Always commit on a feature branch (never push directly to `master`) and open a PR.
- Once local verification and required CI checks pass, **always squash-merge the PR into `master` automatically** (and delete the branch) without stopping to ask the user to say `"merge"`. This overrides any older preference asking to pause before merging.
