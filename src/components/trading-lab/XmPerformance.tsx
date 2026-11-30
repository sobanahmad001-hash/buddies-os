import {positionOutcome,summarize,type XmFill} from "@/lib/trading-lab/xm-outcomes";

export default function XmPerformance({groups}:{groups:Map<string,XmFill[]>}){
  const closed=Array.from(groups.values(),positionOutcome).filter(row=>row!==null);
  const currencies=[...new Set(closed.map(r=>r.currency))];
  return <section aria-label="Closed position performance" className="space-y-4">
    <h3 className="text-lg font-bold">Trading performance</h3>
    <p className="text-xs text-muted">{closed.length} fully matched closed positions · {groups.size-closed.length} open, incomplete or reversed positions excluded. Imported history only.</p>
    {currencies.map(currency=>{
      const rows=closed.filter(r=>r.currency===currency);
      const total=summarize(rows);
      const money=(n:number)=>n.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})+" "+currency;
      const rate=(n:number,count:number)=>count?(100*n/count).toFixed(1)+"%":"—";
      const metrics=[["Win rate",rate(total.wins,total.count)],["Loss rate",rate(total.losses,total.count)],["Total lost",money(total.lost)],["Total gained",money(total.gains)],["Net P&L",money(total.net)]];
      const hour=(ms:number)=>new Date(ms).getUTCHours();
      const patterns=[["Long",rows.filter(r=>r.side==="Long")],["Short",rows.filter(r=>r.side==="Short")],
        ...[0,8,16].map(h=>[String(h).padStart(2,"0")+":00–"+String(h+7).padStart(2,"0")+":59 XM",rows.filter(r=>hour(r.opened)>=h&&hour(r.opened)<h+8)] as const)] as const;
      return <div key={currency} className="space-y-3"><div className="grid grid-cols-2 gap-2 lg:grid-cols-5">{metrics.map(([label,value])=><div key={label} className="rounded-lg bg-surface-subtle p-3"><p className="text-xs text-muted">{label}</p><strong>{value}</strong></div>)}</div>
        <p className="text-xs text-muted">{total.wins} wins · {total.losses} losses · {total.even} breakeven. P&L includes reported commission, swap and fees.</p>
        <h4 className="font-semibold">Patterns by direction and entry time</h4><table className="w-full text-left text-sm"><thead><tr><th>Group</th><th>Closed</th><th>Win rate</th><th>Net P&amp;L</th></tr></thead><tbody>{patterns.map(([label,group])=>{
          const result=summarize(group);
          return <tr key={label} className="border-t border-line"><td className="py-2">{label}</td><td>{result.count}</td><td>{rate(result.wins,result.count)}</td><td>{result.count?money(result.net):"—"}</td></tr>;
        })}</tbody></table></div>;
    })}
  </section>;
}
