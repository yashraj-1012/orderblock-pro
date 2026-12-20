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

type Candidate = { timeframe: string; block: OrderBlock };

function compareBlocks(a: OrderBlock, b: OrderBlock): number {
  return a.low - b.low || a.high - b.high ||
    b.strengthScore - a.strengthScore || a.id.localeCompare(b.id);
}

/**
 * Finds overlapping active same-side order blocks across distinct timeframes.
 * Candidate ordering and tie-breaking are deterministic regardless of upload order.
 * This is price-zone agreement, not a probability or trade signal.
 */
export function findMultiTimeframeConfluence(
  inputs: TimeframeOrderBlocks[],
): ConfluenceZone[] {
  const names = inputs.map((item) => item.timeframe.trim());
  if (names.some((name) => !name)) throw new Error("Every timeframe needs a non-empty name.");
  if (new Set(names).size !== names.length) throw new Error("Timeframe names must be unique.");

  const groups = inputs.map(({ timeframe, blocks }) => ({
    timeframe: timeframe.trim(),
    blocks: blocks.filter(block => {
      if (![block.low, block.high, block.strengthScore].every(Number.isFinite) || block.low > block.high) {
        throw new Error("Order blocks must contain finite, ordered price ranges and scores.");
      }
      return block.status !== "invalidated";
    }).slice().sort(compareBlocks),
  })).sort((a, b) => a.timeframe.localeCompare(b.timeframe));

  const totalTimeframes = groups.length;
  if (totalTimeframes === 0) return [];
  const candidates: Candidate[] = groups.flatMap(group =>
    group.blocks.map(block => ({ timeframe: group.timeframe, block })),
  ).sort((a, b) =>
    a.block.side.localeCompare(b.block.side) ||
    a.block.low - b.block.low ||
    a.block.high - b.block.high ||
    a.timeframe.localeCompare(b.timeframe) ||
    a.block.id.localeCompare(b.block.id),
  );

  const clusters = new Map<string, ConfluenceZone>();
  for (const candidate of candidates) {
    let low = candidate.block.low;
    let high = candidate.block.high;
    const matched: Candidate[] = [candidate];

    for (const group of groups) {
      if (group.timeframe === candidate.timeframe) continue;
      const overlaps = group.blocks.flatMap(block => {
        if (block.side !== candidate.block.side) return [];
        const nextLow = Math.max(low, block.low);
        const nextHigh = Math.min(high, block.high);
        return nextLow <= nextHigh ? [{ block, low: nextLow, high: nextHigh }] : [];
      }).sort((a, b) =>
        (b.high - b.low) - (a.high - a.low) ||
        b.block.strengthScore - a.block.strengthScore ||
        a.block.id.localeCompare(b.block.id),
      );
      const best = overlaps[0];
      if (best) {
        low = best.low;
        high = best.high;
        matched.push({ timeframe: group.timeframe, block: best.block });
      }
    }

    const timeframes = matched.map(item => item.timeframe).sort();
    const blockIds = matched.map(item => item.block.id).sort();
    const id = candidate.block.side + "|" + low + "|" + high + "|" + timeframes.join(",");
    if (clusters.has(id)) continue;
    const count = timeframes.length;
    clusters.set(id, {
      id,
      side: candidate.block.side,
      low,
      high,
      timeframes,
      blockIds,
      confluenceScore: Math.round((count / totalTimeframes) * 100),
      label: count >= 3 ? "high-confluence" : count >= 2 ? "multi-timeframe" : "single-timeframe",
    });
  }

  return [...clusters.values()].sort((a, b) =>
    b.timeframes.length - a.timeframes.length ||
    b.confluenceScore - a.confluenceScore ||
    a.side.localeCompare(b.side) ||
    a.low - b.low ||
    a.id.localeCompare(b.id),
  );
}
