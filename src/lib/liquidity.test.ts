import { describe, expect, it } from "vitest";
import { detectLiquidity } from "./liquidity";
import type { Candle } from "./order-block";

const c = (i:number,o:number,h:number,l:number,cl:number):Candle =>
  ({timestamp:1000+i*60,open:o,high:h,low:l,close:cl});

describe("detectLiquidity", () => {
  it("finds equal highs as buy-side liquidity", () => {
    const candles=[c(0,8,10,7,9),c(1,9,12,8,11),c(2,10,11,8,9),c(3,9,12,8,11),c(4,10,11,8,9),c(5,9,10,7,8),c(6,8,9,7,8)];
    const result=detectLiquidity(candles,{swingLeft:1,swingRight:1,tolerancePercent:0.1});
    expect(result.some(x=>x.side==="buy-side"&&x.touches===2)).toBe(true);
  });

  it("finds equal lows as sell-side liquidity", () => {
    const candles=[c(0,12,13,10,11),c(1,11,12,8,9),c(2,10,12,9,11),c(3,11,12,8,9),c(4,10,12,9,11),c(5,11,13,10,12),c(6,12,13,11,12)];
    const result=detectLiquidity(candles,{swingLeft:1,swingRight:1,tolerancePercent:0.1});
    expect(result.some(x=>x.side==="sell-side"&&x.touches===2)).toBe(true);
  });

  it("marks a buy-side level swept after a wick above and close below", () => {
    const candles=[c(0,8,10,7,9),c(1,9,12,8,11),c(2,10,11,8,9),c(3,9,12,8,11),c(4,10,11,8,9),c(5,9,10,7,8),c(6,8,9,7,8),c(7,9,13,8,10)];
    const result=detectLiquidity(candles,{swingLeft:1,swingRight:1,tolerancePercent:0.1});
    expect(result.find(x=>x.side==="buy-side")?.status).toBe("swept");
  });


  it("keeps a pool's detection time and level fixed when later equal highs appear", () => {
    const base=[c(0,8,10,7,9),c(1,9,12,8,11),c(2,10,11,8,9),c(3,9,12,8,11),c(4,10,11,8,9),c(5,9,10,7,8),c(6,8,9,7,8)];
    const extended=[...base,c(7,9,12,8,11),c(8,10,11,8,10),c(9,9,10,7,8)];
    const original=detectLiquidity(base,{swingLeft:1,swingRight:1,tolerancePercent:0.1}).find(x=>x.side==="buy-side");
    const later=detectLiquidity(extended,{swingLeft:1,swingRight:1,tolerancePercent:0.1}).find(x=>x.side==="buy-side");
    expect(original).toBeDefined();
    expect(later).toMatchObject({
      price: original!.price,
      detectedAtIndex: original!.detectedAtIndex,
      detectedAt: original!.detectedAt,
      firstSwingIndex: original!.firstSwingIndex,
    });
    expect(later!.touches).toBe(3);
  });

  it("does not treat a sweep before the second touch confirmation as a pool sweep", () => {
    const candles=[c(0,8,10,7,9),c(1,9,12,8,11),c(2,10,11,8,10),c(3,11,12.01,10,11.5),c(4,12.002,12.009,11.9,12),c(5,10,11,9,10),c(6,10,10.5,9,10)];
    const result=detectLiquidity(candles,{swingLeft:1,swingRight:1,tolerancePercent:0.1});
    const pool=result.find(x=>x.side==="buy-side");
    expect(pool?.detectedAtIndex).toBe(4);
    expect(pool?.status).toBe("untouched");
  });
  it("returns no pools when there are no repeated confirmed pivots", () => {
    expect(detectLiquidity([c(0,1,2,0,1),c(1,1,2,0,1),c(2,1,2,0,1)])).toEqual([]);
  });

  it("rejects unordered candles and invalid tolerances", () => {
    expect(()=>detectLiquidity([c(1,1,2,0,1),c(0,1,2,0,1)])).toThrow("strictly increasing");
    expect(()=>detectLiquidity([c(0,1,2,0,1)],{tolerancePercent:-1})).toThrow("non-negative");
  });
});
