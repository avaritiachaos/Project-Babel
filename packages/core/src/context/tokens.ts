/**
 * Single token estimator for the whole context subsystem.
 *
 * The old length/4 heuristic underestimates CJK text by ~4x (one hanzi is
 * roughly one token), which would systematically blow the budget for a
 * Chinese-language writing workspace. Count CJK characters as one token
 * each and everything else at ~4 characters per token.
 */
const CJK_PATTERN =
  /[　-〿぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿＀-￯가-힯]/g;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const cjkCount = text.match(CJK_PATTERN)?.length ?? 0;
  const otherCount = text.length - cjkCount;
  return cjkCount + Math.ceil(otherCount / 4);
}
