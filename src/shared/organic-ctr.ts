/**
 * Approximate organic CTR by SERP position (index = position; aggregate industry
 * curves). Shared by rank-tracking visibility and opportunity scoring so both
 * speak the same click-potential language. Only relative weights matter, not
 * exact values — treat these as a shape, not a measurement.
 */
const CTR_BY_POSITION = [
  0, 0.28, 0.15, 0.1, 0.07, 0.05, 0.04, 0.033, 0.028, 0.024, 0.021, 0.018,
  0.016, 0.014, 0.012, 0.011, 0.01, 0.009, 0.008, 0.007, 0.006,
];

/** CTR at the top spot, the denominator for "share of click potential". */
export const TOP_ORGANIC_CTR = CTR_BY_POSITION[1];

// Past the curve (position 21+) the tail is flat and small.
const TAIL_CTR = 0.005;

/**
 * CTR for a position. `null` (not ranking) is 0, not a small number — an absent
 * ranking earns no clicks. GSC reports fractional average positions, so the
 * position is rounded onto the curve.
 */
export function organicCtrAtPosition(position: number | null): number {
  if (position === null || position < 1) return 0;
  return CTR_BY_POSITION[Math.round(position)] ?? TAIL_CTR;
}
