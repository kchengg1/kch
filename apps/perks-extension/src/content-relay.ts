/**
 * ISOLATED-world content script that relays passive captures from `page-hook.ts`
 * (MAIN world) to the extension background service worker, and forwards manual
 * DOM-rescan requests from the popup back into `page-hook.ts`.
 */

export {};

const HOOK_SOURCE = "perks-extension-page-hook";
const RELAY_SOURCE = "perks-extension-relay";

window.addEventListener("message", (event: MessageEvent) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data as { source?: string; message?: unknown } | null;
  if (!data || data.source !== HOOK_SOURCE || !data.message) return;

  try {
    const rawJson = JSON.stringify(data.message);
    void chrome.runtime.sendMessage({ type: "BRIDGE_EVENT", rawJson }).catch(() => {
      // Service worker may be restarting or extension reloaded
    });
  } catch {
    // Ignore serialization errors
  }
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (
    message &&
    typeof message === "object" &&
    (message as { type?: string }).type === "REQUEST_DOM_CAPTURE"
  ) {
    window.postMessage({ source: RELAY_SOURCE, command: "capture_dom" }, window.location.origin);
    sendResponse({ ok: true });
  }
  return false;
});
