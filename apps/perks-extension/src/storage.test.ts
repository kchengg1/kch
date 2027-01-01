import { describe, expect, it } from "vitest";
import { normalizeServerUrl } from "./storage";

describe("normalizeServerUrl", () => {
  it("accepts https production origins and localhost", () => {
    expect(normalizeServerUrl("https://kch-six.vercel.app/")).toBe("https://kch-six.vercel.app");
    expect(normalizeServerUrl("https://kch-six.vercel.app/dashboard/offers")).toBe(
      "https://kch-six.vercel.app",
    );
    expect(normalizeServerUrl("http://localhost:3000/")).toBe("http://localhost:3000");
    expect(normalizeServerUrl("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
  });

  it("rejects insecure non-localhost http or invalid URLs", () => {
    expect(normalizeServerUrl("http://example.com")).toBeNull();
    expect(normalizeServerUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeServerUrl("not a url")).toBeNull();
    expect(normalizeServerUrl("")).toBeNull();
  });
});
