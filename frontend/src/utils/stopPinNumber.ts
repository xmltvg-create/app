// Single source of truth for "what number is painted on the map pin for
// this stop?". The MapLibre sprite is `stop-${order}` and every stop badge
// surface (driving bottom sheet, stop-detail page, resume toast, centred
// RESUMING overlay) must render THIS number — never an array index — so
// they stay aligned when the backend prepends a virtual current-location
// leg or the frontend filters completed stops out.
//
// Use this helper anywhere you're about to write `stop + 1` or
// `stops[i].order + 1`. The pre-commit hook at /app/scripts/pre-commit.sh
// flags naked `index + 1` patterns inside render expressions.

/** Minimal stop shape we need. `order` is the 0-indexed DB field. */
export type StopLike = { id?: string | null; order?: number | null } | null | undefined;

/**
 * Returns the 1-indexed pin number to display for a stop, matching the
 * number painted on the `stop-${order}` map-pin sprite.
 *
 * @param stop       The stop object (may be partial during hydration).
 * @param fallback   What to render when `stop.order` is missing. Pass the
 *                   sibling fallback number when you want graceful
 *                   degradation (e.g. `stopIndex + 1`), or `null` to
 *                   render nothing / a dash.
 */
export function stopPinNumber(stop: StopLike, fallback: number | null = null): number | null {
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
