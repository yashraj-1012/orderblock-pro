import { describe, expect, it } from "vitest";
import { runOrderBlockBacktest } from "./backtest";
import type { Candle } from "./order-block";

const c=(i:number,o:number,h:number,l:number,close:number):Candle=>({
  timestamp:1700000000000+i*60_000,open:o,high:h,low:l,close,volume:1000
});

const history:Candle[]=[
  c(0,9,10,8,9.5),
  c(1,9.5,11,9,10.5),
  c(2,11,14,10,12),
  c(3,12,12.5,10.5,11),
  c(4,11,13,10,10.5),
  c(5,10.5,17,10.5,16),
  c(6,11,12.5,10.5,12.2),
  c(7,12.5,18,12,17.5),
  c(8,17.5,18,17,17.8),
  c(9,17.8,18.2,17.4,18),
];

describe("runOrderBlockBacktest",()=>{
  it("enters on the candle after a confirmed demand-zone retest and takes profit",()=>{
    const result=runOrderBlockBacktest(history,{feeBps:0,slippageBps:0,stopBufferPercent:0,riskReward:2});
    expect(result.trades).toHaveLength(1);
    expect(result.trades[0]).toMatchObject({side:"long",signalIndex:6,entryIndex:7,exitIndex:7,exitReason:"take-profit"});
    expect(result.finalCapital).toBeGreaterThan(result.initialCapital);
    expect(result.equityCurve).toHaveLength(history.length-1);
    expect(result.equityCurve[result.equityCurve.length-1]?.equity).toBeCloseTo(result.finalCapital);
    expect(result.equityCurve.every(point=>Number.isFinite(point.drawdownPercent))).toBe(true);
  });
  it("assumes stop-loss first when stop and target are both touched in one candle",()=>{
    const candles=[...history.slice(0,7),c(7,12.5,18,9,17.5),...history.slice(8)];
    const result=runOrderBlockBacktest(candles,{feeBps:0,slippageBps:0,stopBufferPercent:0,riskReward:2});
    expect(result.trades[0].exitReason).toBe("stop-loss");
    expect(result.trades[0].netPnl).toBeLessThan(0);
  });
  it("accounts for fees and adverse slippage in net PnL",()=>{
    const free=runOrderBlockBacktest(history,{feeBps:0,slippageBps:0,stopBufferPercent:0});
    const costs=runOrderBlockBacktest(history,{feeBps:10,slippageBps:10,stopBufferPercent:0});
    expect(costs.trades[0].netPnl).toBeLessThan(free.trades[0].netPnl);
    expect(costs.totalFees).toBeGreaterThan(0);
  });
  it("reports stable metrics and rejects invalid configuration",()=>{
    const result=runOrderBlockBacktest(history);
    expect(result.finalCapital).toBeCloseTo(result.initialCapital+result.netPnl);
    expect(result.winRate).toBeGreaterThanOrEqual(0);
    expect(result.maxDrawdownPercent).toBeGreaterThanOrEqual(0);
    expect(result.equityCurve[0].timestamp).toBe(history[1].timestamp);
    expect(()=>runOrderBlockBacktest(history,{riskPercent:50})).toThrow(/ranges/);
    expect(()=>runOrderBlockBacktest(history.slice(0,8))).toThrow(/10 candles/);
  });
});
