// Single source of truth for "what number is painted on the map pin for
// this stop?". The MapLibre sprite is `stop-${order}` and every stop badge
// surface (driving bottom sheet, stop-detail page, resume toast, centred
// RESUMING overlay) must render THIS number — never an array index, never
// a planning preview — so what's on the screen exactly matches what the
// driver has written on the physical box.
//
// **Sharpie-marker contract** (immutable badge): once a route has been
// confirmed (POST /api/routes/confirm), every stop in the payload carries
// a server-side `original_sequence` that is locked for the row's lifetime.
// We render ONLY that value because the driver writes it on the box —
// re-optimising mid-route reshuffles the DRIVE order (`sequence_number`)
// but the BADGE must stay welded to the box.
//
// The function deliberately DOES NOT fall back to `order + 1`, an array
// index, or any other dynamic value. If `original_sequence` is missing,
// it returns `null` so the caller renders a dash/blank — this visually
// forces the driver to hit "Confirm Route" before they start writing
// numbers on boxes. No silent degradation, no "preview" numbers that
// could later disagree with the locked Sharpie value.

/** Minimal stop shape we need. Only `original_sequence` is consulted —
 *  the 1-indexed Sharpie-locked field, written ONCE on first confirm
 *  and never overwritten. Everything else on the row (`order`,
 *  `sequence_number`, list position, etc.) is intentionally ignored. */
export type StopLike = {
  id?: string | null;
  original_sequence?: number | null;
} | null | undefined;

/**
 * Returns the 1-indexed pin number to display for a stop, or `null` if
 * the route has not been confirmed yet (i.e. `original_sequence` is
 * null/undefined/non-numeric).
 *
 * Resolution:
 *   1. `stop.original_sequence` (numeric) — the locked Sharpie-marker badge.
 *   2. `null` — caller MUST render a dash / blank badge / hide the number.
 *
 * Callers MUST NOT substitute their array index, the row's `order` field,
 * or `sequence_number` here — the whole point of this helper is that the
 * displayed number is bound to the stop's locked Sharpie value, never to
 * a transient planning state.
 */
export function stopPinNumber(stop: StopLike): number | null {
  if (stop && typeof stop.original_sequence === 'number' && !Number.isNaN(stop.original_sequence)) {
    return stop.original_sequence;
  }
  return null;
}
