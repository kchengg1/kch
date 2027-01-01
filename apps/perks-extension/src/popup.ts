import {
  AMEX_OFFERS_URL,
  CAPITAL_ONE_OFFERS_URL,
  CHASE_OFFERS_URL,
  ISSUER_SYNC_CONFIG,
  cardMatchesIssuer,
  shortPointsProgramLabel,
  type SyncIssuer,
} from "@kch/perks-sync";
import {
  DEFAULT_SERVER_URL,
  LOCAL_SERVER_URL,
  type ExtensionMessage,
  type ExtensionResponse,
  type PopupState,
} from "./types";

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const userSubtitle = el<HTMLParagraphElement>("user-subtitle");
const refreshBtn = el<HTMLButtonElement>("refresh-btn");
const settingsBtn = el<HTMLButtonElement>("settings-btn");
const settingsPanel = el<HTMLElement>("settings-panel");
const presetProdBtn = el<HTMLButtonElement>("preset-prod");
const presetLocalBtn = el<HTMLButtonElement>("preset-local");
const serverForm = el<HTMLFormElement>("server-form");
const serverUrlInput = el<HTMLInputElement>("server-url-input");
const settingsError = el<HTMLParagraphElement>("settings-error");

const authBanner = el<HTMLElement>("auth-banner");
const authMessage = el<HTMLParagraphElement>("auth-message");
const openSignInBtn = el<HTMLButtonElement>("open-signin-btn");

const issuerPanel = el<HTMLElement>("issuer-panel");
const issuerPill = el<HTMLSpanElement>("issuer-pill");
const syncStatusPill = el<HTMLSpanElement>("sync-status-pill");
const rescanBtn = el<HTMLButtonElement>("rescan-btn");
const offersCountLine = el<HTMLParagraphElement>("offers-count-line");
const captureHintLine = el<HTMLParagraphElement>("capture-hint-line");
const pointsChips = el<HTMLDivElement>("points-chips");
const matchConfidencePill = el<HTMLSpanElement>("match-confidence-pill");
const cardSelect = el<HTMLSelectElement>("card-select");
const matchReason = el<HTMLParagraphElement>("match-reason");
const syncBtn = el<HTMLButtonElement>("sync-btn");
const markCheckedBtn = el<HTMLButtonElement>("mark-checked-btn");
const autoSyncToggle = el<HTMLInputElement>("auto-sync-toggle");
const syncFeedback = el<HTMLParagraphElement>("sync-feedback");

const openPerksLink = el<HTMLAnchorElement>("open-perks-link");
const openAmexBtn = el<HTMLButtonElement>("open-amex-btn");
const openChaseBtn = el<HTMLButtonElement>("open-chase-btn");
const openCapOneBtn = el<HTMLButtonElement>("open-capone-btn");

const cardsPanel = el<HTMLElement>("cards-panel");
const staleCount = el<HTMLSpanElement>("stale-count");
const cardsList = el<HTMLUListElement>("cards-list");

let currentState: PopupState | null = null;
let didInitialRescan = false;

async function sendMessage(msg: ExtensionMessage): Promise<ExtensionResponse> {
  return (await chrome.runtime.sendMessage(msg)) as ExtensionResponse;
}

function openUrlInTab(url: string) {
  void chrome.tabs.create({ url });
}

function issuerOffersUrlForCard(cardName: string, issuerName?: string): string {
  const hay = `${issuerName ?? ""} ${cardName}`.toLowerCase();
  if (/chase|sapphire|freedom|ink|hyatt|united|southwest|aeroplan|ihg/.test(hay)) {
    return CHASE_OFFERS_URL;
  }
  if (/capital one|venture|savor|quicksilver/.test(hay)) {
    return CAPITAL_ONE_OFFERS_URL;
  }
  return AMEX_OFFERS_URL;
}

function formatCheckAge(daysAgo: number | null, checkedOn: string | null): string {
  if (!checkedOn || daysAgo === null) return "never synced";
  if (daysAgo === 0) return "today";
  if (daysAgo === 1) return "yesterday";
  return `${daysAgo}d ago`;
}

function setFeedback(kind: "success" | "error" | null, text: string) {
  syncFeedback.classList.remove("hidden", "success", "error");
  if (!kind || !text) {
    syncFeedback.classList.add("hidden");
    syncFeedback.textContent = "";
    return;
  }
  syncFeedback.classList.add(kind);
  syncFeedback.textContent = text;
}

function populateCardSelect(state: PopupState) {
  const openCards = (state.bootstrap?.cards ?? []).filter((c) => !c.closed);
  const issuer = state.activeIssuer;
  const sorted = [...openCards].sort((a, b) => {
    const aMatch = issuer ? Number(cardMatchesIssuer(a.issuer, issuer)) : 0;
    const bMatch = issuer ? Number(cardMatchesIssuer(b.issuer, issuer)) : 0;
    if (aMatch !== bMatch) return bMatch - aMatch;
    return a.name.localeCompare(b.name);
  });

  cardSelect.innerHTML = "";
  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = sorted.length > 0 ? "Select card (or No specific card)" : "No cards loaded";
  cardSelect.appendChild(blank);

  for (const card of sorted) {
    const opt = document.createElement("option");
    opt.value = card.id;
    opt.textContent = card.name;
    cardSelect.appendChild(opt);
  }

  cardSelect.value = state.effectiveCardId ?? "";
}

function renderCardChecklist(state: PopupState) {
  const checks = state.bootstrap?.offers.cardChecks ?? [];
  if (state.auth.state !== "signed_in" || checks.length === 0) {
    cardsPanel.classList.add("hidden");
    return;
  }
  cardsPanel.classList.remove("hidden");

  const stale = checks.filter((c) => c.stale).length;
  staleCount.textContent =
    stale > 0 ? `${stale} stale · click to open` : `All ${checks.length} fresh`;

  const cardIssuerById = new Map((state.bootstrap?.cards ?? []).map((c) => [c.id, c.issuer]));
  cardsList.innerHTML = "";

  for (const check of checks) {
    const li = document.createElement("li");
    li.className = "card-row";
    li.title = `Open offers page for ${check.cardName}`;

    const left = document.createElement("div");
    left.className = "card-row-left";

    const chip = document.createElement("span");
    chip.className = "card-chip";
    chip.style.background = check.cardStyle
      ? `linear-gradient(135deg, ${check.cardStyle.from}, ${check.cardStyle.to})`
      : "#334155";

    const name = document.createElement("span");
    name.className = "card-name";
    name.textContent = check.cardName;

    left.append(chip, name);

    const status = document.createElement("span");
    status.className = `card-status${check.stale ? " stale" : ""}`;
    const age = formatCheckAge(check.daysAgo, check.checkedOn);
    status.textContent = check.stale && check.checkedOn ? `${age} · stale` : age;

    li.append(left, status);
    li.addEventListener("click", () => {
      openUrlInTab(issuerOffersUrlForCard(check.cardName, cardIssuerById.get(check.cardId)));
    });
    cardsList.appendChild(li);
  }
}

function render(state: PopupState) {
  currentState = state;
  serverUrlInput.value = state.settings.serverUrl;
  autoSyncToggle.checked = state.settings.autoSync;
  openPerksLink.href = `${state.settings.serverUrl}/dashboard/offers`;

  if (state.auth.state === "signed_in") {
    userSubtitle.textContent = `${state.auth.user.email} · ${new URL(state.settings.serverUrl).host}`;
    authBanner.classList.add("hidden");
  } else if (state.auth.state === "signed_out") {
    userSubtitle.textContent = `Not signed in · ${new URL(state.settings.serverUrl).host}`;
    authMessage.textContent =
      "Sign in to Perks in Chrome so the extension can sync using your browser session.";
    authBanner.classList.remove("hidden");
  } else {
    userSubtitle.textContent = `Connection error · ${new URL(state.settings.serverUrl).host}`;
    authMessage.textContent = state.auth.message;
    authBanner.classList.remove("hidden");
  }

  if (state.activeIssuer) {
    issuerPanel.classList.remove("hidden");
    const issuerCfg = ISSUER_SYNC_CONFIG[state.activeIssuer];
    issuerPill.textContent = issuerCfg.label;

    const capture = state.capture;
    const offerCount = capture?.offers.length ?? 0;
    const addedCount = capture?.offers.filter((o) => o.added).length ?? 0;
    const points = capture?.points ?? [];

    syncStatusPill.className = "pill";
    if (capture?.syncing) {
      syncStatusPill.classList.add("pill-primary");
      syncStatusPill.textContent = "Syncing…";
    } else if (state.isCurrentBatchSynced) {
      syncStatusPill.classList.add("pill-success");
      syncStatusPill.textContent = "Synced ✓";
    } else if (offerCount > 0 || points.length > 0) {
      syncStatusPill.classList.add("pill-primary");
      syncStatusPill.textContent = "Ready to sync";
    } else {
      syncStatusPill.classList.add("pill-muted");
      syncStatusPill.textContent = "Listening";
    }

    if (offerCount > 0) {
      offersCountLine.textContent = `${offerCount} offer${offerCount === 1 ? "" : "s"} captured${addedCount > 0 ? ` · ${addedCount} added` : ""}`;
      captureHintLine.textContent = capture?.cardHint
        ? `Page card: ${capture.cardHint}`
        : "Captured live from this tab.";
    } else if (points.length > 0) {
      offersCountLine.textContent = `${points.length} points balance${points.length === 1 ? "" : "s"} detected`;
      captureHintLine.textContent = "Open the Offers page to capture card offers too.";
    } else {
      offersCountLine.textContent = `Listening on ${issuerCfg.label}`;
      captureHintLine.textContent =
        "Navigate to Offers or click Rescan once offers finish loading.";
    }

    pointsChips.innerHTML = "";
    if (points.length > 0) {
      pointsChips.classList.remove("hidden");
      for (const p of points) {
        const chip = document.createElement("span");
        chip.className = "points-chip";
        chip.textContent = `${shortPointsProgramLabel(p.program)}: ${p.balance.toLocaleString()}`;
        pointsChips.appendChild(chip);
      }
    } else {
      pointsChips.classList.add("hidden");
    }

    populateCardSelect(state);

    matchConfidencePill.className = "pill";
    if (capture?.manualCardId) {
      matchConfidencePill.classList.add("pill-success");
      matchConfidencePill.textContent = "Selected";
      matchReason.textContent = capture.accountToken
        ? "This card selection will be remembered for this account."
        : "Card confirmed for this tab.";
    } else if (state.cardMatch?.confidence === "remembered") {
      matchConfidencePill.classList.add("pill-success");
      matchConfidencePill.textContent = "Remembered";
      matchReason.textContent = state.cardMatch.reason;
    } else if (state.cardMatch?.confidence === "high") {
      matchConfidencePill.classList.add("pill-success");
      matchConfidencePill.textContent = "Auto-matched";
      matchReason.textContent = state.cardMatch.reason;
    } else if (state.cardMatch?.confidence === "low" || offerCount > 0) {
      matchConfidencePill.classList.add("pill-warn");
      matchConfidencePill.textContent = "Confirm card";
      matchReason.textContent =
        state.cardMatch?.reason ?? "Pick which card these offers belong to.";
    } else {
      matchConfidencePill.classList.add("hidden");
      matchReason.textContent = "";
    }

    const signedIn = state.auth.state === "signed_in";
    const hasData = offerCount > 0 || points.length > 0;
    syncBtn.disabled = !signedIn || !hasData || Boolean(capture?.syncing);
    syncBtn.textContent = capture?.syncing
      ? "Syncing…"
      : state.isCurrentBatchSynced
        ? "Synced ✓ (Re-sync)"
        : offerCount > 0
          ? `Sync ${offerCount} offer${offerCount === 1 ? "" : "s"}`
          : points.length > 0
            ? "Sync points"
            : "Sync to Perks";

    markCheckedBtn.disabled = !signedIn || !cardSelect.value || Boolean(capture?.syncing);

    if (capture?.error) {
      setFeedback("error", capture.error);
    } else if (capture?.lastSyncMessage) {
      setFeedback("success", capture.lastSyncMessage);
    } else {
      setFeedback(null, "");
    }
  } else {
    issuerPanel.classList.add("hidden");
  }

  renderCardChecklist(state);
}

async function init() {
  const res = await sendMessage({ type: "GET_POPUP_STATE" });
  if (res.ok && res.state) {
    render(res.state);
    // If we opened the popup on an issuer tab with nothing captured yet, trigger a quiet DOM scan.
    if (
      !didInitialRescan &&
      res.state.activeIssuer &&
      res.state.activeTabId !== null &&
      (!res.state.capture ||
        (res.state.capture.offers.length === 0 && res.state.capture.points.length === 0))
    ) {
      didInitialRescan = true;
      const rescanned = await sendMessage({
        type: "RESCAN_TAB",
        tabId: res.state.activeTabId,
      });
      if (rescanned.ok && rescanned.state) {
        render(rescanned.state);
      }
    }
  }
}

refreshBtn.addEventListener("click", async () => {
  refreshBtn.disabled = true;
  const res = await sendMessage({
    type: "REFRESH_BOOTSTRAP",
    tabId: currentState?.activeTabId ?? undefined,
  });
  refreshBtn.disabled = false;
  if (res.ok && res.state) render(res.state);
});

settingsBtn.addEventListener("click", () => {
  settingsPanel.classList.toggle("hidden");
  settingsError.classList.add("hidden");
});

presetProdBtn.addEventListener("click", () => {
  serverUrlInput.value = DEFAULT_SERVER_URL;
});

presetLocalBtn.addEventListener("click", () => {
  serverUrlInput.value = LOCAL_SERVER_URL;
});

serverForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  settingsError.classList.add("hidden");
  const res = await sendMessage({
    type: "SET_SERVER_URL",
    serverUrl: serverUrlInput.value,
    tabId: currentState?.activeTabId ?? undefined,
  });
  if (res.ok && res.state) {
    settingsPanel.classList.add("hidden");
    render(res.state);
  } else if (!res.ok) {
    settingsError.textContent = res.error;
    settingsError.classList.remove("hidden");
  }
});

openSignInBtn.addEventListener("click", () => {
  const base = currentState?.settings.serverUrl ?? DEFAULT_SERVER_URL;
  openUrlInTab(`${base}/login`);
});

openPerksLink.addEventListener("click", (e) => {
  e.preventDefault();
  const base = currentState?.settings.serverUrl ?? DEFAULT_SERVER_URL;
  openUrlInTab(`${base}/dashboard/offers`);
});

const issuerButtons: [HTMLButtonElement, SyncIssuer][] = [
  [openAmexBtn, "amex"],
  [openChaseBtn, "chase"],
  [openCapOneBtn, "capital-one"],
];
for (const [btn, issuer] of issuerButtons) {
  btn.addEventListener("click", () => {
    openUrlInTab(ISSUER_SYNC_CONFIG[issuer].offersUrl);
  });
}

rescanBtn.addEventListener("click", async () => {
  if (currentState?.activeTabId === null || currentState?.activeTabId === undefined) return;
  rescanBtn.disabled = true;
  rescanBtn.textContent = "Scanning…";
  const res = await sendMessage({ type: "RESCAN_TAB", tabId: currentState.activeTabId });
  rescanBtn.disabled = false;
  rescanBtn.textContent = "Rescan";
  if (res.ok && res.state) render(res.state);
});

cardSelect.addEventListener("change", async () => {
  if (currentState?.activeTabId === null || currentState?.activeTabId === undefined) return;
  const nextCardId = cardSelect.value || null;
  markCheckedBtn.disabled = !nextCardId || currentState.auth.state !== "signed_in";
  const res = await sendMessage({
    type: "SELECT_TAB_CARD",
    tabId: currentState.activeTabId,
    cardId: nextCardId,
  });
  if (res.ok && res.state) render(res.state);
});

syncBtn.addEventListener("click", async () => {
  if (currentState?.activeTabId === null || currentState?.activeTabId === undefined) return;
  syncBtn.disabled = true;
  syncBtn.textContent = "Syncing…";
  setFeedback(null, "");
  const res = await sendMessage({
    type: "SYNC_TAB",
    tabId: currentState.activeTabId,
    cardId: cardSelect.value || null,
  });
  if (res.state) render(res.state);
  if (!res.ok) {
    setFeedback("error", res.error);
  } else if (res.message) {
    setFeedback("success", res.message);
  }
});

markCheckedBtn.addEventListener("click", async () => {
  if (currentState?.activeTabId === null || currentState?.activeTabId === undefined) return;
  const cardId = cardSelect.value;
  if (!cardId) return;
  markCheckedBtn.disabled = true;
  const res = await sendMessage({
    type: "MARK_CHECKED",
    tabId: currentState.activeTabId,
    cardId,
  });
  if (res.state) render(res.state);
  if (!res.ok) {
    setFeedback("error", res.error);
  } else if (res.message) {
    setFeedback("success", res.message);
  }
});

autoSyncToggle.addEventListener("change", async () => {
  const res = await sendMessage({
    type: "SET_AUTO_SYNC",
    enabled: autoSyncToggle.checked,
    tabId: currentState?.activeTabId ?? undefined,
  });
  if (res.ok && res.state) render(res.state);
});

void init();
