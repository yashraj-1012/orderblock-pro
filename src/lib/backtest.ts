import { detectOrderBlocks, type Candle, type OrderBlock } from "./order-block";

export type BacktestOptions = {
  initialCapital?: number;
  riskPercent?: number;
  riskReward?: number;
  feeBps?: number;
  slippageBps?: number;
  stopBufferPercent?: number;
};

export type BacktestTrade = {
  id: string;
  blockId: string;
  side: "long" | "short";
  signalIndex: number;
  entryIndex: number;
  exitIndex: number;
  signalAt: number;
  entryAt: number;
  exitAt: number;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  takeProfit: number;
  quantity: number;
  grossPnl: number;
  fees: number;
  netPnl: number;
  rMultiple: number;
  exitReason: "stop-loss" | "take-profit" | "end-of-data";
};

export type BacktestEquityPoint = {
  timestamp: number;
  equity: number;
  realizedEquity: number;
  unrealizedPnl: number;
  drawdownPercent: number;
};

export type BacktestResult = {
  trades: BacktestTrade[];
  equityCurve: BacktestEquityPoint[];
  initialCapital: number;
  finalCapital: number;
  netPnl: number;
  returnPercent: number;
  winRate: number;
  maxDrawdownPercent: number;
  profitFactor: number | null;
  averageR: number;
  totalFees: number;
  rejectedSignals: number;
};

type Position = {
  block: OrderBlock;
  side: "long" | "short";
  signalIndex: number;
  entryIndex: number;
  entryAt: number;
  entryPrice: number;
  stopLoss: number;
  takeProfit: number;
  quantity: number;
  riskPerUnit: number;
};

const defaults: Required<BacktestOptions> = {
  initialCapital: 100_000,
  riskPercent: 1,
  riskReward: 2,
  feeBps: 5,
  slippageBps: 2,
  stopBufferPercent: 0.1,
};

function validateOptions(options: Required<BacktestOptions>): void {
  if (!Number.isFinite(options.initialCapital) || options.initialCapital <= 0 ||
      !Number.isFinite(options.riskPercent) || options.riskPercent <= 0 || options.riskPercent > 10 ||
      !Number.isFinite(options.riskReward) || options.riskReward <= 0 || options.riskReward > 20 ||
      !Number.isFinite(options.feeBps) || options.feeBps < 0 || options.feeBps > 500 ||
      !Number.isFinite(options.slippageBps) || options.slippageBps < 0 || options.slippageBps > 500 ||
      !Number.isFinite(options.stopBufferPercent) || options.stopBufferPercent < 0 || options.stopBufferPercent > 10) {
    throw new Error("Backtest options are outside their supported ranges.");
  }
}

function executionPrice(price: number, side: "long" | "short", action: "entry" | "exit", slippageRate: number): number {
  const adverse = (side === "long" && action === "entry") || (side === "short" && action === "exit");
  return price * (adverse ? 1 + slippageRate : 1 - slippageRate);
}

function closePosition(
  position: Position,
  candles: Candle[],
  exitIndex: number,
  rawExitPrice: number,
  exitReason: BacktestTrade["exitReason"],
  feeRate: number,
  slippageRate: number,
): BacktestTrade {
  const direction = position.side === "long" ? 1 : -1;
  const exitPrice = executionPrice(rawExitPrice, position.side, "exit", slippageRate);
  const grossPnl = (exitPrice - position.entryPrice) * position.quantity * direction;
  const fees = (Math.abs(position.entryPrice * position.quantity) + Math.abs(exitPrice * position.quantity)) * feeRate;
  const netPnl = grossPnl - fees;
  const initialRisk = position.riskPerUnit * position.quantity;
  return {
    id: position.block.id + "-" + position.entryIndex,
    blockId: position.block.id,
    side: position.side,
    signalIndex: position.signalIndex,
    entryIndex: position.entryIndex,
    exitIndex,
    signalAt: candles[position.signalIndex].timestamp,
    entryAt: position.entryAt,
    exitAt: candles[exitIndex].timestamp,
    entryPrice: position.entryPrice,
    exitPrice,
    stopLoss: position.stopLoss,
    takeProfit: position.takeProfit,
    quantity: position.quantity,
    grossPnl,
    fees,
    netPnl,
    rMultiple: initialRisk > 0 ? netPnl / initialRisk : 0,
    exitReason,
  };
}

/**
 * Simple, conservative order-block retest backtest.
 * A zone must be detected before a later candle touches it and closes in its
 * direction. Entry occurs at the next candle open. When stop and target are
 * both touched in one candle, stop-loss is assumed to execute first.
 */
export function runOrderBlockBacktest(candles: Candle[], options: BacktestOptions = {}): BacktestResult {
  if (candles.length < 10) throw new Error("At least 10 candles are required for backtesting.");
  const config = { ...defaults, ...options };
  validateOptions(config);
  const { orderBlocks } = detectOrderBlocks(candles);
  const trades: BacktestTrade[] = [];
  const slippageRate = config.slippageBps / 10_000;
  const feeRate = config.feeBps / 10_000;
  const bufferRate = config.stopBufferPercent / 100;
  let equity = config.initialCapital;
  let peakEquity = equity;
  let maxDrawdown = 0;
  const equityCurve: BacktestEquityPoint[] = [];
  let position: Position | null = null;
  let pending: { block: OrderBlock; side: "long" | "short"; signalIndex: number } | null = null;
  let rejectedSignals = 0;
  let closedThisBar = false;

  const close = (exitIndex: number, price: number, reason: BacktestTrade["exitReason"]) => {
    if (!position) return;
    closedThisBar = true;
    const trade = closePosition(position, candles, exitIndex, price, reason, feeRate, slippageRate);
    trades.push(trade);
    equity += trade.netPnl;
    peakEquity = Math.max(peakEquity, equity);
    position = null;
  };

  for (let i = 1; i < candles.length; i += 1) {
    closedThisBar = false;
    const candle = candles[i];

    if (pending && pending.signalIndex < i && !position) {
      const side = pending.side;
      const rawEntry = candle.open;
      const entryPrice = executionPrice(rawEntry, side, "entry", slippageRate);
      const stopLoss = side === "long"
        ? pending.block.low * (1 - bufferRate)
        : pending.block.high * (1 + bufferRate);
      const riskPerUnit = side === "long" ? entryPrice - stopLoss : stopLoss - entryPrice;
      if (!Number.isFinite(riskPerUnit) || riskPerUnit <= 0 || !Number.isFinite(entryPrice) || entryPrice <= 0) {
        rejectedSignals += 1;
        pending = null;
      } else {
        const riskBudget = equity * config.riskPercent / 100;
        const riskQuantity = riskBudget / riskPerUnit;
        const capitalQuantity = equity / entryPrice;
        const quantity = Math.min(riskQuantity, capitalQuantity);
        if (!Number.isFinite(quantity) || quantity <= 0) {
          rejectedSignals += 1;
          pending = null;
        } else {
          const takeProfit = side === "long"
            ? entryPrice + riskPerUnit * config.riskReward
            : entryPrice - riskPerUnit * config.riskReward;
          position = {
            block: pending.block,
            side,
            signalIndex: pending.signalIndex,
            entryIndex: i,
            entryAt: candle.timestamp,
            entryPrice,
            stopLoss,
            takeProfit,
            quantity,
            riskPerUnit,
          };
          pending = null;
        }
      }
    }

    if (position) {
      const stopHit = position.side === "long"
        ? candle.low <= position.stopLoss
        : candle.high >= position.stopLoss;
      const targetHit = position.side === "long"
        ? candle.high >= position.takeProfit
        : candle.low <= position.takeProfit;
      if (stopHit) close(i, position.stopLoss, "stop-loss");
      else if (targetHit) close(i, position.takeProfit, "take-profit");
    }

    if (!position && !pending && !closedThisBar) {
      const candidates = orderBlocks.filter(block =>
        block.detectedAtIndex < i &&
        (block.side === "demand"
          ? candle.low <= block.high && candle.high >= block.low && candle.close > candle.open
          : candle.low <= block.high && candle.high >= block.low && candle.close < candle.open),
      ).sort((a, b) => b.strengthScore - a.strengthScore || a.detectedAtIndex - b.detectedAtIndex);
      const selected = candidates[0];
      if (selected && i + 1 < candles.length) {
        pending = { block: selected, side: selected.side === "demand" ? "long" : "short", signalIndex: i };
      }
    }

    const unrealizedPnl = position
      ? (() => {
          const markPrice = executionPrice(candle.close, position.side, "exit", slippageRate);
          const direction = position.side === "long" ? 1 : -1;
          const gross = (markPrice - position.entryPrice) * position.quantity * direction;
          const estimatedFees = (Math.abs(position.entryPrice * position.quantity) +
            Math.abs(markPrice * position.quantity)) * feeRate;
          return gross - estimatedFees;
        })()
      : 0;
    const markedEquity = equity + unrealizedPnl;
    peakEquity = Math.max(peakEquity, markedEquity);
    const drawdownPercent = peakEquity > 0 ? (peakEquity - markedEquity) / peakEquity * 100 : 0;
    maxDrawdown = Math.max(maxDrawdown, drawdownPercent);
    equityCurve.push({ timestamp: candle.timestamp, equity: markedEquity, realizedEquity: equity, unrealizedPnl, drawdownPercent });
  }

  if (position) close(candles.length - 1, candles[candles.length - 1].close, "end-of-data");
  if (equityCurve.length) {
    const last = equityCurve[equityCurve.length - 1];
    equityCurve[equityCurve.length - 1] = {
      timestamp: last.timestamp, equity, realizedEquity: equity, unrealizedPnl: 0,
      drawdownPercent: peakEquity > 0 ? (peakEquity - equity) / peakEquity * 100 : 0,
    };
    maxDrawdown = Math.max(maxDrawdown, equityCurve[equityCurve.length - 1].drawdownPercent);
  }

  const wins = trades.filter(trade => trade.netPnl > 0);
  const losses = trades.filter(trade => trade.netPnl < 0);
  const grossWins = wins.reduce((sum, trade) => sum + trade.netPnl, 0);
  const grossLosses = Math.abs(losses.reduce((sum, trade) => sum + trade.netPnl, 0));
  return {
    trades,
    equityCurve,
    initialCapital: config.initialCapital,
    finalCapital: equity,
    netPnl: equity - config.initialCapital,
    returnPercent: (equity - config.initialCapital) / config.initialCapital * 100,
    winRate: trades.length ? wins.length / trades.length * 100 : 0,
    maxDrawdownPercent: maxDrawdown,
    profitFactor: grossLosses > 0 ? grossWins / grossLosses : grossWins > 0 ? null : 0,
    averageR: trades.length ? trades.reduce((sum, trade) => sum + trade.rMultiple, 0) / trades.length : 0,
    totalFees: trades.reduce((sum, trade) => sum + trade.fees, 0),
    rejectedSignals,
  };
}
