import type { OrderBlock, OrderBlockSide } from "./order-block";

export type TimeframeOrderBlocks = {
  timeframe: string;
  blocks: OrderBlock[];
};

export type ConfluenceZone = {
  id: string;
  side: OrderBlockSide;
  low: number;
  high: number;
  timeframes: string[];
  blockIds: string[];
  confluenceScore: number;
  label: "single-timeframe" | "multi-timeframe" | "high-confluence";
};

/**
 * Groups same-side order blocks whose price ranges overlap across distinct
 * timeframes. This is price-zone agreement, not a probability or trade signal.
 */
export function findMultiTimeframeConfluence(
  inputs: TimeframeOrderBlocks[],
): ConfluenceZone[] {
  const names = inputs.map((item) => item.timeframe.trim());
  if (names.some((name) => !name)) throw new Error("Every timeframe needs a non-empty name.");
  if (new Set(names).size !== names.length) throw new Error("Timeframe names must be unique.");

  const totalTimeframes = inputs.length;
  if (totalTimeframes === 0) return [];

  const candidates = inputs.flatMap(({ timeframe, blocks }) =>
    blocks.map((block) => ({ timeframe, block })),
  );
  const clusters: ConfluenceZone[] = [];

  for (const candidate of candidates) {
    let low = candidate.block.low;
    let high = candidate.block.high;
    const matched = [candidate];
    for (const other of candidates) {
      if (other === candidate || other.block.side !== candidate.block.side) continue;
      if (matched.some((item) => item.timeframe === other.timeframe)) continue;
      const nextLow = Math.max(low, other.block.low);
      const nextHigh = Math.min(high, other.block.high);
      if (nextLow < nextHigh || nextLow === nextHigh) {
        low = nextLow;
        high = nextHigh;
        matched.push(other);
      }
    }

    const timeframes = matched.map((item) => item.timeframe).sort();
    const blockIds = matched.map((item) => item.block.id).sort();
    const key = `${candidate.block.side}|${low}|${high}|${timeframes.join(",")}`;
    if (clusters.some((zone) => zone.id === key)) continue;

    const count = timeframes.length;
    clusters.push({
      id: key,
      side: candidate.block.side,
      low,
      high,
      timeframes,
      blockIds,
      confluenceScore: Math.round((count / totalTimeframes) * 100),
      label: count >= 3 ? "high-confluence" : count >= 2 ? "multi-timeframe" : "single-timeframe",
    });
  }

  return clusters.sort((a, b) =>
    b.timeframes.length - a.timeframes.length || b.confluenceScore - a.confluenceScore,
  );
}
