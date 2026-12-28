export function formatQuarter(quarter: number): string {
  const zeroBased = Math.max(0, quarter - 1);
  const year = 2026 + Math.floor(zeroBased / 4);
  const q = (zeroBased % 4) + 1;
  return `Q${q} ${year}`;
}

export function formatMoneyM(millions: number): string {
  const abs = Math.abs(millions);
  const sign = millions < 0 ? "-" : "";
  if (abs >= 1000) {
    return `${sign}$${(abs / 1000).toFixed(2)}B`;
  }
  if (abs >= 100) {
    return `${sign}$${Math.round(abs).toLocaleString("en-US")}M`;
  }
  return `${sign}$${abs.toFixed(1)}M`;
}

export function formatPrice(price: number): string {
  return `$${price.toFixed(2)}`;
}

export function formatPct(pct: number, showSign = false): string {
  const sign = showSign && pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(1)}%`;
}

export function formatMultiple(val: number): string {
  if (!Number.isFinite(val) || val > 99) return "NM";
  return `${val.toFixed(1)}x`;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}
