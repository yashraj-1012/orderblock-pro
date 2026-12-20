import { describe, expect, it } from "vitest";
import { parseLocalBackup } from "./backup";

const valid={
  schemaVersion:1,
  exportedAt:"2026-12-20T12:00:00.000Z",
  watchlist:[{symbol:"TCS",direction:"above",threshold:4000,enabled:true}],
  alerts:[{id:"a1",symbol:"TCS",direction:"above",threshold:4000,lastPrice:4010,asOf:1700000000000}],
  journal:[{id:"j1",symbol:"TCS",side:"long",entryPrice:100,exitPrice:110,quantity:1,fees:1,netPnl:9,openedAt:1,closedAt:2,notes:"setup",source:"manual"}],
};

describe("local browser backup",()=>{
  it("parses and validates all local data sections",()=>{
    const result=parseLocalBackup(JSON.stringify(valid));
    expect(result.watchlist).toHaveLength(1);
    expect(result.alerts).toHaveLength(1);
    expect(result.journal).toHaveLength(1);
  });
  it("rejects malformed JSON, unsupported versions and invalid records",()=>{
    expect(()=>parseLocalBackup("{")).toThrow(/valid JSON/);
    expect(()=>parseLocalBackup(JSON.stringify({...valid,schemaVersion:2}))).toThrow(/Unsupported backup/);
    expect(()=>parseLocalBackup(JSON.stringify({...valid,watchlist:[{symbol:"<script>",direction:"above",threshold:10,enabled:true}]}))).toThrow(/invalid records/);
  });
  it("rejects oversized backup files",()=>{
    expect(()=>parseLocalBackup(JSON.stringify({...valid,journal:Array(5001).fill(valid.journal[0])}))).toThrow(/too many records/);
  });
});
