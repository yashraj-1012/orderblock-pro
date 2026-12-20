import { describe, expect, it } from "vitest";
import { evaluatePriceAlerts, type WatchlistItem } from "./watchlist";
import type { ScannerRow } from "./scanner";

const row=(symbol:string,lastPrice:number,asOf=1700000000000):ScannerRow=>({
  symbol,lastPrice,asOf,candles:100,direction:"bullish",score:70,strongestBlock:80,
  latestStructure:"BOS",fvgCount:1,sweptPools:1,nearestZone:"demand",distancePercent:0.5,zoneStatus:"fresh"
});

describe("evaluatePriceAlerts",()=>{
  it("triggers above and below price conditions using the latest loaded scanner close",()=>{
    const watchlist:WatchlistItem[]=[
      {symbol:"TCS",direction:"above",threshold:3900,enabled:true},
      {symbol:"RELIANCE",direction:"below",threshold:1500,enabled:true},
    ];
    expect(evaluatePriceAlerts(watchlist,[row("TCS",3950),row("RELIANCE",1490)])).toMatchObject([
      {symbol:"RELIANCE",direction:"below",lastPrice:1490},
      {symbol:"TCS",direction:"above",lastPrice:3950},
    ]);
  });
  it("ignores disabled alerts, missing symbols and unmet thresholds",()=>{
    const watchlist:WatchlistItem[]=[
      {symbol:"TCS",direction:"above",threshold:4000,enabled:true},
      {symbol:"INFY",direction:"below",threshold:1000,enabled:false},
      {symbol:"RELIANCE",direction:"below",threshold:1000,enabled:true},
    ];
    expect(evaluatePriceAlerts(watchlist,[row("TCS",3950),row("RELIANCE",1500)])).toEqual([]);
  });
  it("uses stable IDs to deduplicate repeated evaluation of the same candle",()=>{
    const item:WatchlistItem={symbol:"TCS",direction:"above",threshold:3900,enabled:true};
    const first=evaluatePriceAlerts([item],[row("TCS",3950)]);
    const second=evaluatePriceAlerts([item],[row("TCS",3950)]);
    expect(first[0].id).toBe(second[0].id);
  });
  it("ignores invalid thresholds",()=>{
    expect(evaluatePriceAlerts([{symbol:"TCS",direction:"above",threshold:Number.NaN,enabled:true}],[row("TCS",3950)])).toEqual([]);
  });
});
