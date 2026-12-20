import { describe, expect, it } from "vitest";
import { normalizeSymbol, scanStocks } from "./scanner";

const candles = Array.from({length:12},(_,i)=>({
  timestamp: 1700000000000+i*60000, open:100+i, close:101+i,
  high:102+i, low:99+i, volume:1000+i*10,
}));

describe("stock scanner",()=>{
  it("normalizes uploaded filenames into NSE-style symbols",()=>expect(normalizeSymbol(" reliance.csv ")).toBe("RELIANCE"));
  it("rejects blank and duplicate symbols",()=>{
    expect(()=>normalizeSymbol("!!.csv")).toThrow();
    expect(()=>scanStocks([{symbol:"TCS",candles},{symbol:"tcs.csv",candles}])).toThrow(/Duplicate symbol/);
  });
  it("ranks deterministically and reports latest uploaded close",()=>{
    const result=scanStocks([{symbol:"INFY.csv",candles},{symbol:"TCS",candles:candles.map(c=>({...c,close:c.close+5,open:c.open+5,high:c.high+5,low:c.low+5}))}]);
    expect(result).toHaveLength(2);
    expect(result[0].symbol).toBe("INFY");
    expect(result[0].lastPrice).toBe(112);
    expect(result.map(row=>row.symbol)).toEqual(["INFY","TCS"]);
  });
  it("requires enough candles",()=>expect(()=>scanStocks([{symbol:"ABC",candles:candles.slice(0,7)}])).toThrow(/at least 8/));
});
