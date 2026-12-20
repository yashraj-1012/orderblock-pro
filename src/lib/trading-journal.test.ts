import { describe, expect, it } from "vitest";
import { createJournalEntry, summarizeJournal } from "./trading-journal";

describe("trading journal",()=>{
  it("calculates long and short net PnL after fees",()=>{
    const long=createJournalEntry({id:"l",symbol:"tcs",side:"long",entryPrice:100,exitPrice:110,quantity:2,fees:3,openedAt:1,closedAt:2});
    const short=createJournalEntry({id:"s",symbol:"infy",side:"short",entryPrice:100,exitPrice:90,quantity:2,fees:3,openedAt:1,closedAt:2});
    expect(long.netPnl).toBe(17);
    expect(short.netPnl).toBe(17);
    expect(long.symbol).toBe("TCS");
  });
  it("rejects invalid trade values and reversed dates",()=>{
    expect(()=>createJournalEntry({id:"x",symbol:"",side:"long",entryPrice:100,exitPrice:110,quantity:1,openedAt:1,closedAt:2})).toThrow(/symbol/);
    expect(()=>createJournalEntry({id:"x",symbol:"TCS",side:"long",entryPrice:100,exitPrice:110,quantity:1,openedAt:2,closedAt:1})).toThrow(/dates/);
  });
  it("summarizes win rate, net PnL and fees",()=>{
    const entries=[
      createJournalEntry({id:"a",symbol:"TCS",side:"long",entryPrice:100,exitPrice:110,quantity:1,fees:1,openedAt:1,closedAt:2}),
      createJournalEntry({id:"b",symbol:"INFY",side:"short",entryPrice:100,exitPrice:105,quantity:1,fees:1,openedAt:1,closedAt:2}),
    ];
    expect(summarizeJournal(entries)).toMatchObject({totalTrades:2,wins:1,losses:1,netPnl:3,winRate:50,totalFees:2});
  });
});
