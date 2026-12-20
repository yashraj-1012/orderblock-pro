import { describe, expect, it } from "vitest";
import { detectLatestStructureAlerts } from "./analysis-alerts";
import type { Candle, OrderBlock, StructureBreak } from "./order-block";
import type { LiquidityLevel } from "./liquidity";
import type { FairValueGap } from "./fair-value-gap";

const candles:Candle[]=[
 {timestamp:1000,open:100,high:102,low:99,close:101},
 {timestamp:2000,open:101,high:106,low:100,close:105},
];
const block:OrderBlock={
 id:"ob1",side:"demand",low:100,high:103,originIndex:0,detectedAtIndex:0,
 originTime:1000,detectedAt:1000,breakLevel:104,status:"tested",statusAtIndex:1,
 strengthScore:70,strengthLabel:"strong",
};
const br:StructureBreak={
 side:"bullish",classification:"BOS",trendAfterBreak:"bullish",level:104,
 swingIndex:0,detectedAtIndex:1,detectedAt:2000,
};
const pool:LiquidityLevel={
 id:"liq1",side:"buy-side",price:105,firstSwingIndex:0,lastSwingIndex:0,
 detectedAtIndex:0,detectedAt:1000,touches:2,status:"swept",sweptAtIndex:1,sweptAt:2000,
};
const gap:FairValueGap={
 id:"fvg1",side:"bullish",low:101,high:104,firstCandleIndex:0,detectedAtIndex:0,
 detectedAt:1000,gapSize:3,gapPercent:3,status:"filled",statusAtIndex:1,
};

describe("detectLatestStructureAlerts",()=>{
 it("reports only events confirmed on the final candle",()=>{
  const result=detectLatestStructureAlerts("tcs",candles,[block],[br],[pool],[gap]);
  expect(result.map(item=>item.type)).toEqual(["BOS","fvg-fill","liquidity-sweep","order-block-touch"]);
  expect(result.every(item=>item.symbol==="TCS"&&item.timestamp===2000)).toBe(true);
 });
 it("does not alert for future, already invalidated or stale events",()=>{
  const invalid={...block,status:"invalidated" as const};
  const future={...br,detectedAtIndex:2};
  const stale={...pool,sweptAtIndex:0};
  const openGap={...gap,status:"open" as const,statusAtIndex:0};
  const result=detectLatestStructureAlerts("TCS",candles,[invalid],[future],[stale],[openGap]);
  expect(result).toEqual([]);
 });
 it("uses deterministic ids so polling the same final candle does not duplicate events",()=>{
  const first=detectLatestStructureAlerts("TCS",candles,[block],[br],[pool],[gap]);
  const second=detectLatestStructureAlerts("TCS",candles,[block],[br],[pool],[gap]);
  expect(first.map(item=>item.id)).toEqual(second.map(item=>item.id));
 });
 it("requires a symbol",()=>{
  expect(()=>detectLatestStructureAlerts(" ",candles,[],[],[],[])).toThrow(/symbol/);
 });
});
