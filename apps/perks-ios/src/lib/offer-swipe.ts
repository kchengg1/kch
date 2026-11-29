/** Minimum horizontal travel (pt) before claiming a swipe gesture over vertical scroll or taps. */
export const SWIPE_CLAIM_DX = 10;

/** Horizontal movement must exceed vertical movement by this factor to claim a swipe. */
export const SWIPE_HORIZONTAL_RATIO = 1.4;

/** Share of the row width a slow drag must cover to commit the swipe action. */
export const SWIPE_COMMIT_SHARE = 0.3;

/** Minimum horizontal velocity (pt/ms) for a quick flick to commit or cancel. */
export const SWIPE_FLICK_VX = 0.65;

/** Minimum horizontal distance (pt) required alongside a fast flick so accidental twitches do not trigger. */
export const SWIPE_FLICK_MIN_DX = 44;

/** How long the floating Undo toast stays visible before auto-dismissing (ms). */
export const SWIPE_UNDO_TIMEOUT_MS = 6000;

export type SwipeOfferAction = "used" | "dismissed";

export function shouldClaimHorizontalSwipe(dx: number, dy: number): boolean {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  return absX > SWIPE_CLAIM_DX && absX > absY * SWIPE_HORIZONTAL_RATIO;
}

export function hasCrossedSwipeThreshold(dx: number, width: number): boolean {
  const safeWidth = width > 0 ? width : 360;
  return Math.abs(dx) >= safeWidth * SWIPE_COMMIT_SHARE;
}

export function resolveSwipeOfferAction(
  dx: number,
  vx: number,
  width: number,
): SwipeOfferAction | null {
  if (dx === 0) return null;

  const flickingBack = Math.abs(vx) >= SWIPE_FLICK_VX && Math.sign(vx) !== Math.sign(dx);
  if (flickingBack) {
    return null;
  }

  const safeWidth = width > 0 ? width : 360;
  const absX = Math.abs(dx);
  const distanceCommit = absX >= safeWidth * SWIPE_COMMIT_SHARE;
  const sameDirectionFlick =
    Math.abs(vx) >= SWIPE_FLICK_VX && absX >= SWIPE_FLICK_MIN_DX && Math.sign(vx) === Math.sign(dx);

  if (!distanceCommit && !sameDirectionFlick) {
    return null;
  }

  return dx > 0 ? "used" : "dismissed";
}
