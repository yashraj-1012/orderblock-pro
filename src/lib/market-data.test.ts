import { describe, expect, it } from "vitest";
import { buildMarketDataUrl, normalizeMarketCandles } from "./market-data";

const rows=Array.from({length:8},(_,i)=>({timestamp:1700000000+i*60,open:10,high:12,low:9,close:11,volume:100}));
describe("public market data adapter",()=>{
 it("expands URL template parameters safely",()=>expect(buildMarketDataUrl({endpointTemplate:"https://feed.example/candles?symbol={symbol}&tf={interval}",symbol:"tcs",interval:"1d"})).toContain("symbol=TCS&tf=1d"));
 it("rejects non-HTTPS and embedded credentials",()=>{
  expect(()=>buildMarketDataUrl({endpointTemplate:"http://feed.example/{symbol}",symbol:"TCS",interval:"1d"})).toThrow(/HTTPS/);
  expect(()=>buildMarketDataUrl({endpointTemplate:"https://user:pass@feed.example",symbol:"TCS",interval:"1d"})).toThrow(/credentials/);
 });
 it("normalizes provider candles and unix seconds",()=>expect(normalizeMarketCandles({candles:rows})[0].timestamp).toBe(1700000000000));
 it("rejects short, unordered and malformed payloads",()=>{
  expect(()=>normalizeMarketCandles(rows.slice(0,7))).toThrow(/at least 8/);
  expect(()=>normalizeMarketCandles([...rows].reverse())).toThrow(/chronological/);
  expect(()=>normalizeMarketCandles([{...rows[0],high:1},...rows.slice(1)])).toThrow(/OHLCV/);
 });
});
