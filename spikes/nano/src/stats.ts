export type Summary = { n: number; cold: number | null; warmMedian: number | null; p95: number | null };

/** First sample is the cold call; median and nearest-rank p95 are over the rest. */
export function summarize(latenciesMs: number[]): Summary {
  const n = latenciesMs.length;
  if (n === 0) return { n, cold: null, warmMedian: null, p95: null };
  const warm = latenciesMs.slice(1).sort((a, b) => a - b);
  if (warm.length === 0) return { n, cold: latenciesMs[0], warmMedian: null, p95: null };
  const mid = Math.floor(warm.length / 2);
  const warmMedian = warm.length % 2 ? warm[mid] : (warm[mid - 1] + warm[mid]) / 2;
  const p95 = warm[Math.ceil(0.95 * warm.length) - 1];
  return { n, cold: latenciesMs[0], warmMedian, p95 };
}
