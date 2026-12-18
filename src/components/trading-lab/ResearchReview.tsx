"use client";
import {useRef,useState} from 'react';
import {compareReview,evidenceFor,type DeskReview} from '@/lib/trading-lab/research-review';

const stamp=(date:string|number)=>new Date(date).toLocaleString('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Karachi'})+' PKT';
const field="mt-1 w-full rounded-lg border border-line bg-canvas p-3";
type Desk=Parameters<typeof evidenceFor>[0]&{reviews:DeskReview[]|null;fingerprint:string};
export default function ResearchReview({desk,time,refresh}:{desk:Desk;time:number;refresh:()=>Promise<void>}){
 const attempt=useRef({body:'',id:''});
 const [message,report]=useState(''),[busy,setBusy]=useState(false);
 const [bound,bind]=useState('');
 const previous=desk.reviews?.[0],proof=evidenceFor(desk,time);
 const version=desk.fingerprint+'/'+(previous?.id??'');
 const changed=!!bound&&bound!==version;
 const diff=compareReview(proof,previous?.evidence);
 async function save(form:HTMLFormElement){
  if(busy||changed||!desk.reviews)return;
  setBusy(true);report('Checking this snapshot…');
  const data={reflection:Object.fromEntries(new FormData(form)),fingerprint:desk.fingerprint,previous:previous?.id??null};
  const body=JSON.stringify(data);
  if(body!==attempt.current.body)attempt.current={body,id:crypto.randomUUID()};
  try{
   const r=await fetch('/api/trading-lab/desk',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...data,reviewId:attempt.current.id})});
   const result=await r.json();
   if(!r.ok||result.id!==attempt.current.id){report(result.error||'Could not confirm the review.');return}
   form.reset();bind('');report('Private review saved.');await refresh();
  }catch{report('Save unconfirmed. Retry the same review or refresh.')}finally{setBusy(false)}
 }
 return <section className="rounded-xl border border-line p-4 text-sm leading-6 space-y-3" aria-label="Private research review">
 <h3 className="text-base font-semibold">{previous?'Since your last review':'First review'}</h3>
 {previous&&<p className="text-muted">{stamp(previous.created_at)} · {previous.reflection.decision} · Review {previous.reflection.reviewOn}</p>}
 {!proof.current&&<p>XM unavailable or stale{proof.issues.length?' · Check '+proof.issues.join(', '):' · Check receipt time and M5 continuity'}. Direction withheld.</p>}
 {proof.missing.length>0&&<p>Missing current coverage · {proof.missing.join(', ')}</p>}
 <p>Calendar · {proof.schedule}{diff.scheduleChanged?' · Updated since review':''}</p>
 {diff.comparable?diff.shifts.length?diff.shifts.map(s=><p key={s.frame}><b>{s.frame}</b> · {s.from} → {s.to} · {s.delta.toFixed(2)} USD {s.revised?'· Revised bar':''}</p>):<p>Reviewed closes and direction are unchanged.</p>:<p>Two current snapshots are needed to compare price changes.</p>}
 {diff.releases.map(n=><a className="block border-t border-line pt-2" key={n.href} href={n.href} rel="noreferrer" target="_blank">
 <span className="text-xs text-muted">{n.kind} · {n.source} · {stamp(n.date)}</span><br/>{n.title} ↗</a>)}
 {!diff.releases.length&&proof.missing.length<2&&<p>No new or revised headlines in the available feeds.</p>}
 {desk.reviews===null?<p>Review history unavailable. Refresh before saving.</p>:<>
 <details><summary className="cursor-pointer font-semibold text-accent">Record a private review</summary>
 <form className="mt-3 space-y-3" onChange={()=>{if(!bound)bind(version)}} onSubmit={e=>{e.preventDefault();void save(e.currentTarget)}}>
 <fieldset className="space-y-3" disabled={busy}>
 <label className="block">Decision<select className={field} name="decision"><option>Observe</option><option>Wait</option><option disabled={!proof.current}>Demo hypothesis</option></select></label>
 {([['thesis','What changed your view?',900],['against','Strongest competing explanation',700],['invalidate','What would change your mind?',700]] as const).map(([k,label,max])=>
 <label className="block" key={k}>{label}<textarea name={k} className={field} maxLength={max} required/></label>)}
 <label className="block">Review on (PKT)<input type="date" name="reviewOn" className={field} required/></label>
 {changed&&<button type="button" className="underline" onClick={()=>bind(version)}>Evidence changed · Use the updated snapshot after reviewing it</button>}
 <button className="rounded-lg bg-accent px-3 py-2 font-semibold text-white disabled:opacity-50" disabled={changed} type="submit">Save with evidence</button>
 </fieldset></form></details>
 {desk.reviews?.length>0&&<details><summary className="cursor-pointer">Recent reviews · {desk.reviews.length}</summary>
 {desk.reviews.map(r=><details className="mt-2 break-words border-t border-line pt-2" key={r.id}>
 <summary className="cursor-pointer">{stamp(r.created_at)} · {r.reflection.decision}</summary>
 <p>{r.reflection.thesis}</p><p>Counterview · {r.reflection.against}</p><p>Reconsider if · {r.reflection.invalidate}</p><p>Review · {r.reflection.reviewOn}</p>
 <p>Calendar · {r.evidence.schedule} · XM {r.evidence.current?stamp(r.evidence.observed):'unverified'}</p>
 {r.evidence.readings.map(x=><p key={x.frame}>{x.frame} · {x.bias} · {x.close.toFixed(2)} · {stamp(x.closedAt)}</p>)}
 {r.evidence.news.map(n=><p key={n.href}>{n.source} · {stamp(n.date)} · {n.title}</p>)}
 </details>)}</details>}
 </>}
 {message&&<p role="status">{message}</p>}
 </section>
}
