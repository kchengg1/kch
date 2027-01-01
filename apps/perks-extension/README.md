# Perks Offer Sync (Chrome Extension)

Manifest V3 Chrome extension that passively captures **Amex**, **Chase**, and **Capital One** card offers and points balances in your normal Chrome tabs and syncs them directly to **Perks** (`https://kch-six.vercel.app`).

- **Strictly read-only** on bank pages — never reads form inputs or clicks "Add to Card" buttons.
- **Zero separate login** — automatically reuses your existing Chrome session cookie for Perks.
- **Safe card matching** — defaults Auto-sync to **OFF**; when toggled **ON**, only auto-syncs confident 1-to-1 card matches and remembers your `accountToken` → card picks for closely named cards (e.g. _World of Hyatt_ vs. _World of Hyatt Business_).
- **Mini sync hub** — click the toolbar icon anywhere in Chrome to view your Perks **Last synced** checklist and jump directly to Amex, Chase, or Capital One Offers.

## Install in Chrome (Unpacked)

1. Build the extension from the repo root:
   ```bash
   pnpm --filter @kch/perks-extension build
   ```
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select:
   ```
   apps/perks-extension/dist
   ```
5. Pin **Perks Offer Sync** in the Chrome toolbar.

## Usage

1. Make sure you are signed into Perks (`https://kch-six.vercel.app`) in Chrome.
2. Open Amex, Chase, or Capital One Offers (or click any stale card in the extension popup's **Last synced** list).
3. Watch the extension badge show the captured offer count, then click the icon, confirm the card, and click **Sync to Perks** (or toggle **Auto-sync** on for confident matches).
4. For local development against `http://localhost:3000`, click the ⚙ icon in the popup and select **Localhost**.
