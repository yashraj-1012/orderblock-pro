import { describe, expect, it } from "vitest";
import { resampleCandles } from "./resample";
import type { Candle } from "./order-block";

const c=(time:string,o:number,h:number,l:number,close:number,volume=10):Candle=>({
  timestamp:Date.parse(time),open:o,high:h,low:l,close,volume
});

describe("resampleCandles",()=>{
  it("aggregates OHLCV values into five-minute candles",()=>{
    const input=[
      c("2026-12-18T09:15:00+05:30",100,102,99,101,10),
      c("2026-12-18T09:16:00+05:30",101,103,100,102,11),
      c("2026-12-18T09:17:00+05:30",102,104,101,103,12),
      c("2026-12-18T09:18:00+05:30",103,105,102,104,13),
      c("2026-12-18T09:19:00+05:30",104,106,103,105,14),
    ];
    expect(resampleCandles(input,"5m")).toEqual([{
      timestamp:Date.parse("2026-12-18T09:15:00+05:30"),
      open:100,high:106,low:99,close:105,volume:60
    }]);
  });
  it("anchors thirty-minute buckets to the NSE 09:15 session start",()=>{
    const input=[
      c("2026-12-18T09:15:00+05:30",100,101,99,100),
      c("2026-12-18T09:30:00+05:30",100,102,98,101),
      c("2026-12-18T09:45:00+05:30",101,103,100,102),
    ];
    const result=resampleCandles(input,"30m");
    expect(result).toHaveLength(2);
    expect(result[0].timestamp).toBe(Date.parse("2026-12-18T09:15:00+05:30"));
    expect(result[1].timestamp).toBe(Date.parse("2026-12-18T09:45:00+05:30"));
  });
  it("groups daily candles into Monday-starting IST weeks",()=>{
    const input=[
      c("2026-12-14T09:15:00+05:30",100,102,99,101),
      c("2026-12-15T09:15:00+05:30",101,103,100,102),
    ];
    const result=resampleCandles(input,"1w");
    expect(result).toHaveLength(1);
    expect(result[0].timestamp).toBe(Date.parse("2026-12-14T00:00:00+05:30"));
    expect(result[0]).toMatchObject({open:100,high:103,low:99,close:102,volume:20});
  });

  it("does not mistake weekend gaps in daily data for a coarser source interval",()=>{
    const input=[
      c("2026-12-14T09:15:00+05:30",100,102,99,101),
      c("2026-12-15T09:15:00+05:30",101,103,100,102),
      c("2026-12-17T09:15:00+05:30",102,104,101,103),
    ];
    expect(resampleCandles(input,"1d")).toHaveLength(3);
  });
  it("rejects upsampling and unordered data",()=>{
    const hourly=[c("2026-12-18T09:15:00+05:30",100,101,99,100),c("2026-12-18T10:15:00+05:30",100,102,98,101)];
    expect(()=>resampleCandles(hourly,"15m")).toThrow(/upsample/);
    expect(()=>resampleCandles([hourly[1],hourly[0]],"1h")).toThrow(/strictly increasing/);
  });
});
