export type XmFill = {
  ticket:string; position_id:string; symbol:string; time_msc:number; side:string; lots:number;
  price:number; commission:number; fee:number; swap:number; profit:number; currency:string; entry_kind:number;
};

type Outcome = { net:number; side:string; opened:number; closed:number; currency:string };

export function positionOutcome(rows:XmFill[]): Outcome|null {
  const fills=[...rows].sort((a,b)=>a.time_msc-b.time_msc || a.ticket.length-b.ticket.length || a.ticket.localeCompare(b.ticket));
  const first=fills[0];
  if(!first || first.entry_kind!==0)return null;
  let balance=0,net=0;
  for(const [index,f] of fills.entries()){
    if(f.currency!==first.currency || !["buy","sell"].includes(f.side) || !(f.lots>0))return null;
    const delta=Math.round(f.lots*1e8)*(f.side==="buy"?1:-1);
    if(f.entry_kind===0){
      if(balance && Math.sign(balance)!==Math.sign(delta))return null;
    }else if(f.entry_kind===1 || f.entry_kind===3){
      if(Math.sign(balance)===Math.sign(delta)||Math.abs(delta)>Math.abs(balance))return null;
    }else return null;
    balance+=delta;
    if(!balance && index!==fills.length-1)return null;
    net+=Number(f.profit)+Number(f.commission)+Number(f.swap)+Number(f.fee);
  }
  if(balance || !Number.isFinite(net))return null;
  return {net:Math.round(net*1e8)/1e8,side:first.side==="buy"?"Long":"Short",opened:first.time_msc,closed:fills[fills.length-1].time_msc,currency:first.currency};
}

export function summarize(rows:Outcome[]){
  const wins=rows.filter(r=>r.net>0),losses=rows.filter(r=>r.net<0);
  const sum=(a:Outcome[])=>a.reduce((v,r)=>v+r.net,0);
  return {count:rows.length,wins:wins.length,losses:losses.length,even:rows.length-wins.length-losses.length,
    gains:sum(wins),lost:-sum(losses),net:sum(rows)};
}
