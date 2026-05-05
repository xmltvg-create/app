// Single source of truth for "what number is painted on the map pin for
// this stop?". The MapLibre sprite is `stop-${order}` and every stop badge
// surface (driving bottom sheet, stop-detail page, resume toast, centred
// RESUMING overlay) must render THIS number — never an array index — so
// they stay aligned when the backend prepends a virtual current-location
// leg or the frontend filters completed stops out.
//
// **Sharpie-marker contract** (immutable badge): once a route has been
// confirmed (POST /api/routes/confirm), every stop carries a server-side
// `original_sequence` that is locked for the row's lifetime. We prefer
// that value because the driver has written it on the physical box —
// re-optimising mid-route reshuffles the DRIVE order (`order`) but the
// BADGE must stay welded to the box.
//
// Use this helper anywhere you're about to write `stop + 1` or
// `stops[i].order + 1`. The pre-commit hook at /app/scripts/pre-commit.sh
// flags naked `index + 1` patterns inside render expressions.

/** Minimal stop shape we need. `order` is the 0-indexed dynamic field
 *  (rewritten on every optimise). `original_sequence` is the 1-indexed
 *  Sharpie-locked field, written ONCE on first confirm and never
 *  overwritten. */
export type StopLike = {
  id?: string | null;
  order?: number | null;
  original_sequence?: number | null;
} | null | undefined;

/**
 * Returns the 1-indexed pin number to display for a stop.
 *
 * Resolution order:
 *   1. `stop.original_sequence` — the locked Sharpie-marker badge (immutable).
 *   2. `stop.order + 1` — pre-confirmation fallback, still numeric.
 *   3. `fallback` arg — caller-provided last resort, usually `stopIndex+1`.
 *
 * @param stop       The stop object (may be partial during hydration).
 * @param fallback   What to render when neither locked nor dynamic numbers
 *                   are available. Pass the sibling fallback number for
 *                   graceful degradation (e.g. `stopIndex + 1`), or `null`
 *                   to render nothing / a dash.
 */
export function stopPinNumber(stop: StopLike, fallback: number | null = null): number | null {
  if (stop && typeof stop.original_sequence === 'number' && !Number.isNaN(stop.original_sequence)) {
    return stop.original_sequence;
  }
  if (stop && typeof stop.order === 'number' && !Number.isNaN(stop.order)) {
    return stop.order + 1;
  }
  if (__DEV__) {
    // Loud in dev so a dropped `order` field is caught at test time, quiet
    // in production so drivers never see a console spam if backend data
    // arrives mid-frame.
    // eslint-disable-next-line no-console
    console.warn('[stopPinNumber] stop missing numeric `order`; falling back.', stop);
  }
  return fallback;
}
