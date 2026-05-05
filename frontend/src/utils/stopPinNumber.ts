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
// The function deliberately takes NO caller-provided fallback so a render
// site cannot silently degrade to `index + 1` (which changes on every
// re-optimise / filter) — `null` is returned instead and the caller must
// handle the absence (render a dash, hide the badge, etc.).

/** Minimal stop shape we need. `order` is the 0-indexed dynamic field
 *  (rewritten on every optimise) used as a pre-confirmation preview only.
 *  `original_sequence` is the 1-indexed Sharpie-locked field, written ONCE
 *  on first confirm and never overwritten. */
export type StopLike = {
  id?: string | null;
  order?: number | null;
  original_sequence?: number | null;
} | null | undefined;

/**
 * Returns the 1-indexed pin number to display for a stop, or `null` if
 * the stop has neither a locked Sharpie badge nor a backend-assigned
 * planning order.
 *
 * Resolution order:
 *   1. `stop.original_sequence` — the locked Sharpie-marker badge (immutable).
 *   2. `stop.order + 1` — pre-confirmation planning preview. NOT an array
 *      index: this is the backend's persisted `order` field, which is
 *      always set on a real stop row.
 *   3. `null` — caller renders a dash / hides the badge.
 *
 * Callers MUST NOT substitute their array index here — the whole point of
 * this helper is that the displayed number is bound to the stop's locked
 * sequence, never to the row's transient position in a list.
 */
export function stopPinNumber(stop: StopLike): number | null {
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
    console.warn('[stopPinNumber] stop missing numeric `order`; returning null.', stop);
  }
  return null;
}
