"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { Button } from "@kch/ui";

export function OfferShareButton({
  label,
  message,
  variant = "ghost",
}: {
  label: string;
  message: string;
  variant?: "default" | "outline" | "ghost";
}) {
  const [copied, setCopied] = useState(false);

  async function handleClick() {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ text: message });
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // User dismissed native share sheet or clipboard permission denied
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      onClick={() => void handleClick()}
      className="gap-1.5"
    >
      {copied ? (
        <>
          <Check aria-hidden className="h-3.5 w-3.5" />
          Copied
        </>
      ) : (
        <>
          <Share2 aria-hidden className="h-3.5 w-3.5" />
          {label}
        </>
      )}
    </Button>
  );
}
