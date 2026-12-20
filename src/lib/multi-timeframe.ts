import type { OrderBlock, OrderBlockSide } from "./order-block";

export type TimeframeOrderBlocks = { timeframe: string; blocks: OrderBlock[] };
export type ConfluenceZone = {
  id: string;
  side: OrderBlockSide;
  low: number;
  high: number;
  timeframes: string[];
  blockIds: string[];
  confluenceScore: number;
  label: "single-timeframe" | "multi-timeframe" | "high-confluence";
};
type Candidate = { timeframe: string; block: OrderBlock };
type Match = { low: number; high: number; matched: Candidate[]; strength: number };

function compareBlocks(a: OrderBlock, b: OrderBlock): number {
  return a.low - b.low || a.high - b.high || b.strengthScore - a.strengthScore || a.id.localeCompare(b.id);
}
function compareMatches(a: Match, b: Match): number {
  return b.matched.length - a.matched.length ||
    (b.high - b.low) - (a.high - a.low) ||
    b.strength - a.strength ||
    a.matched.map(item=>item.timeframe+":"+item.block.id).sort().join("|")
      .localeCompare(b.matched.map(item=>item.timeframe+":"+item.block.id).sort().join("|"));
}

/**
 * Finds the best globally compatible same-side zone combination for each seed block.
 * It explores alternatives across timeframes instead of greedily locking the widest
 * local overlap, which can otherwise prevent a stronger multi-timeframe match.
 */
export function findMultiTimeframeConfluence(inputs: TimeframeOrderBlocks[]): ConfluenceZone[] {
  const names = inputs.map(item=>item.timeframe.trim());
  if(names.some(name=>!name)) throw new Error("Every timeframe needs a non-empty name.");
  if(new Set(names).size!==names.length) throw new Error("Timeframe names must be unique.");
  const groups=inputs.map(({timeframe,blocks})=>({
    timeframe:timeframe.trim(),
    blocks:blocks.filter(block=>{
      if(![block.low,block.high,block.strengthScore].every(Number.isFinite)||block.low>block.high)
        throw new Error("Order blocks must contain finite, ordered price ranges and scores.");
      return block.status!=="invalidated";
    }).slice().sort(compareBlocks),
  })).sort((a,b)=>a.timeframe.localeCompare(b.timeframe));
  if(!groups.length)return [];
  const candidates:Candidate[]=groups.flatMap(group=>group.blocks.map(block=>({timeframe:group.timeframe,block})))
    .sort((a,b)=>a.block.side.localeCompare(b.block.side)||a.block.low-b.block.low||
      a.block.high-b.block.high||a.timeframe.localeCompare(b.timeframe)||a.block.id.localeCompare(b.block.id));
  const totalTimeframes=groups.length;
  const zones=new Map<string,ConfluenceZone>();

  for(const seed of candidates){
    let best:Match={low:seed.block.low,high:seed.block.high,matched:[seed],strength:seed.block.strengthScore};
    const visit=(groupIndex:number,low:number,high:number,matched:Candidate[],strength:number):void=>{
      const maximumCount=matched.length+(groups.length-groupIndex);
      if(maximumCount<best.matched.length)return;
      if(maximumCount===best.matched.length){
        const width=high-low;
        const bestWidth=best.high-best.low;
        if(width<bestWidth)return;
        if(width===bestWidth){
          const remainingStrength=groups.slice(groupIndex).reduce((sum,group)=>
            sum+Math.max(0,...group.blocks.map(block=>block.strengthScore)),0);
          if(strength+remainingStrength<best.strength)return;
        }
      }
      if(groupIndex>=groups.length){
        const match={low,high,matched,strength};
        if(compareMatches(match,best)<0)best=match;
        return;
      }
      const group=groups[groupIndex];
      if(group.timeframe===seed.timeframe){visit(groupIndex+1,low,high,matched,strength);return;}
      const compatible=group.blocks.filter(block=>block.side===seed.block.side&&Math.max(low,block.low)<=Math.min(high,block.high));
      for(const block of compatible){
        const nextLow=Math.max(low,block.low),nextHigh=Math.min(high,block.high);
        visit(groupIndex+1,nextLow,nextHigh,[...matched,{timeframe:group.timeframe,block}],strength+block.strengthScore);
      }
      visit(groupIndex+1,low,high,matched,strength);
    };
    visit(0,seed.block.low,seed.block.high,[seed],seed.block.strengthScore);
    const timeframes=best.matched.map(item=>item.timeframe).sort();
    const blockIds=best.matched.map(item=>item.block.id).sort();
    const id=seed.block.side+"|"+best.low+"|"+best.high+"|"+timeframes.join(",")+"|"+blockIds.join(",");
    const count=timeframes.length;
    zones.set(id,{
      id,side:seed.block.side,low:best.low,high:best.high,timeframes,blockIds,
      confluenceScore:Math.round(count/totalTimeframes*100),
      label:count>=3?"high-confluence":count>=2?"multi-timeframe":"single-timeframe",
    });
  }
  return [...zones.values()].sort((a,b)=>b.timeframes.length-a.timeframes.length||
    b.confluenceScore-a.confluenceScore||a.side.localeCompare(b.side)||a.low-b.low||a.id.localeCompare(b.id));
}
