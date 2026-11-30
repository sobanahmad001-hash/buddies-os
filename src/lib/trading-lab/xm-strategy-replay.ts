import { gunzipSync } from "node:zlib";
import { structurePillar } from "./engine";
import { xmHourlyContext } from "./xm-hourly";

type Bar = {time:string;epoch:number;open:number;high:number;low:number;close:number;spread:number;openingSpread?:number;forming?:boolean;volume:number};
type Position = {symbol:string;family:string;side:number;entered:string;entry:number;stop:number;target:number;risk:number};
type Closed = Position & {exited:string;exit:number;R:number};

export function decodeHistory(value:string):Bar[]{
  const csv=gunzipSync(Buffer.from(value,"base64"),{maxOutputLength:8_000_000}).toString("utf8").trim();
  return csv.split(/\r?\n/).slice(1).map(line=>{
    const [epoch,open,high,low,close,spread,volume]=line.split(",").map(Number);
    return {epoch,time:new Date(epoch*1000).toISOString(),open,high,low,close,spread,volume};
  });
}

function pivot(bars: Bar[],i: number,dir: number){
  const side=dir===1?'low':'high';
  return [i-2,i-1,i+1,i+2].every(j=>dir*(bars[j][side]-bars[i][side])>0);
}
export function simulate(symbol: string,daily: boolean,h: Bar[],bars: Bar[],start: string,end: string){
  const scope=daily?bars:h; const trades: Closed[]=[];
  let position: Position | null=null, lastContext=-1,j=0;
  const previous: Record<number,number|null>={1:null,'-1':null};
  let ctx: {regime:string;levels:{price:number}[]}={regime:'',levels:[]};
  const checks:{rule:string;status:"pass"|"fail"|"unknown";evidence:string}[]=[];
  const sample=start;
  for(let i=5;i<bars.length;i++){
    const b=bars[i],sig=bars[i-1];
    if(b.time>=end)break;
    if(daily)j=i-1;
    else while(j+1<h.length && h[j+1].epoch+3600<=b.epoch)j++;
    const p=i-3;
    const found=[];
    const audit=!daily && i===bars.length-1 && b.forming;
    const record=(rule:string,value:boolean|null,evidence:string)=>{
      if(audit)checks.push({rule,status:value===null?"unknown":value?"pass":"fail",evidence});
    };
    record("Flat before entry",!position,position?"Existing simulated position":"No open simulated position");
    record("Forward period",b.time>=sample,"Start "+sample);
    record("Consecutive M5 bars",sig.epoch+300===b.epoch,"Signal open "+sig.time+"; next open "+b.time);
    record("H1 warm-up",j>=48,"Completed hourly index "+j);
    for(const d of [1,-1]){
      const side=d===1?"Long":"Short", isPivot=pivot(bars,p,d);
      const point=d===1?bars[p].low:bars[p].high, prior=previous[d];
      const trigger=d===1?bars[i-2].high:bars[i-2].low;
      record(side+" confirmed pivot",isPivot,"Candidate "+point+" at "+bars[p].time+"; compared with two bars on each side");
      record(side+" improving swing",isPivot && prior!==null?d*(point-prior)>0:null,"Candidate "+point+"; prior confirmed pivot "+(prior??"unknown"));
      record(side+" close through trigger",d*(sig.close-trigger)>0,"Close "+sig.close+"; trigger "+trigger);
      if(!isPivot)continue;
      const price=d===1?bars[p].low:bars[p].high;
      if(previous[d]!==null && d*(price-previous[d]!)>0 && d*(sig.close-(d===1?bars[i-2].high:bars[i-2].low))>0)found.push({d,price});
      previous[d]=price;
    }
    if(audit && j>=48){
      const hist=scope.slice(j-47,j+1);
      const {regime}=xmHourlyContext([...hist.map(x=>({...x,time:x.epoch})),{...hist[0],time:b.epoch}]);
      for(const d of [1,-1])record((d===1?"Long":"Short")+" H1 alignment",regime.startsWith(d===1?"Uptrend":"Downtrend"),regime+"; H1 open "+hist.at(-1)!.time);
    }
    if(!position && found.length && b.time>=sample && j>=48 && (daily||sig.epoch+300===b.epoch)){
      if(j!==lastContext){
        const hist=scope.slice(j-47,j+1);
        const {regime}=xmHourlyContext([...hist.map(b=>({...b,time:b.epoch})),{...hist[0],time:b.epoch}]);
        const levels=structurePillar({[daily?'D1':'H1']:hist},hist,b.epoch*1000);
        ctx={regime,levels:[...levels.levels,levels.support,levels.resistance].filter(x=>x!==null)};
        lastContext=j;
      }
      for(const {d,price} of found){
        if(!ctx.regime.startsWith(d===1?'Uptrend':'Downtrend'))continue;
        const entry=b.open+(d===1?(b.openingSpread??b.spread):0),stop=price+(d===-1?sig.spread:0),risk=d*(entry-stop);
        record((d===1?"Long":"Short")+" positive risk",risk>0,"Entry "+entry+"; stop "+stop);
        if(risk<=0)continue;
        const levels=ctx.levels.map(l=>l.price+(d===-1?sig.spread:0)).filter(x=>d*(x-entry)>0).sort((a,z)=>d*(a-z));
        record((d===1?"Long":"Short")+" room for 2R",levels.length?d*(levels[0]-entry)>=2*risk:null,"Nearest level "+(levels[0]??"unknown")+"; entry "+entry+"; risk "+risk);
        if(!levels.length||(!daily&&d*(levels[0]-entry)<2*risk))continue;
        position={symbol,family:daily?'Daily':'Scalp',side:d,entered:b.time,entry,stop,target:daily?levels[0]:entry+d*2*risk,risk};break;
      }
    }
    if(!position)continue;
    const {side:d,entry,stop,target,risk}=position;
    const adjustment=d===-1?b.spread:0, open=b.open+(d===-1?(b.openingSpread??b.spread):0);
    const adverse=(d===1?b.low:b.high)+adjustment, favorable=(d===1?b.high:b.low)+adjustment;
    let exit;
    if(!daily && b.time.slice(0,10)!==position.entered.slice(0,10))exit=open;
    else if(d*(open-stop)<=0 || d*(open-target)>=0)exit=open;
    else if(d*(adverse-stop)<=0)exit=stop;
    else if(d*(favorable-target)>=0)exit=target;
    else if(!daily && !b.forming && b.time.slice(11,16)>='23:50')exit=b.close+adjustment;
    if(exit!==undefined){trades.push({...position,exited:b.time,exit,R:d*(exit-entry)/risk});position=null;}
  }
  if(checks.length)for(const side of ["Long","Short"])for(const suffix of ["H1 alignment","positive risk","room for 2R"]){
    const rule=side+" "+suffix;
    if(!checks.some(c=>c.rule===rule))checks.push({rule,status:"unknown",evidence:"Prerequisite for this check was not met."});
  }
  return {trades,open:position,checks};
}

export function replayRequest(prompt:string,now=new Date()){
  if (!/\b(back[\s-]?test(?:ing|s)?|replay)\b/i.test(prompt)) return null;
  const gold=/\b(gold|xau\/?usd)\b/i.test(prompt), eth=/\b(eth|ethereum|eth\/?usd)\b/i.test(prompt);
  const daily=/\b(daily|long.term)\b/i.test(prompt), scalp=/\bscalp\w*\b/i.test(prompt);
  if(gold===eth || daily===scalp)return {help:"For an XM replay, include the instrument, strategy and period. Try “backtest GOLD scalp last month” or “backtest ETHUSD daily reference sample”."};
  const dates=prompt.match(/\b\d{4}-\d{2}-\d{2}\b/g);
  let start:string,end:string;
  if(dates?.length===2 && dates.every(d=>Number.isFinite(Date.parse(d)) && new Date(d).toISOString().startsWith(d)) && dates[0]<=dates[1]){
    start=dates[0];end=new Date(Date.parse(dates[1])+86400000).toISOString().slice(0,10);
  }else if(!dates && /last month/i.test(prompt)){
    start=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()-1,1)).toISOString().slice(0,10);
    end=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)).toISOString().slice(0,10);
  }else if(!dates && /reference (sample|period)/i.test(prompt)){
    start=daily?"2020-01-01":"2026-10-29";end="2026-11-29";
  }else return {help:"Use two inclusive dates (YYYY-MM-DD), “last month” for the previous calendar month, or “reference sample” for the original replay."};
  return {symbol:gold?"GOLD":"ETHUSD",daily,start,end};
}

// Research variant with an explicit broker-clock session and M5 trigger.
function rangeReplay(symbol:string,bars:Bar[],start:string,end:string,session:string){
  const trades:Closed[]=[];
  let open:Position|null=null, range:Bar[]=[], day="", count=0, pending=0, stop=0, previous=0;
  const [hour,minute]=session.split(":").map(Number), first=hour*60+minute;
  for(const b of bars){
    if(b.time<start)continue;
    if(b.time>=end)break;
    const date=b.time.slice(0,10), clock=Number(b.time.slice(11,13))*60+Number(b.time.slice(14,16));
    if(date!==day){range=[];count=0;pending=0;day=date;}
    if(clock>=first && clock<first+30)range.push(b);
    const valid=range.length===6 && range[0].epoch+1500===range[5].epoch;
    if(!open && pending && previous+300===b.epoch && clock<first+240){
      const entry=b.open+(pending===1?b.spread:0),risk=pending*(entry-stop);
      if(risk>0){open={symbol,family:"M5 range rejection",side:pending,entered:b.time,entry,stop,target:entry+pending*2*risk,risk};count++;}
    }
    pending=0;previous=b.epoch;
    if(open){
      const {side,entry,target,risk}=open, ask=side<0?b.spread:0, opening=b.open+ask;
      const exit=date!==open.entered.slice(0,10)||clock>=first+240||side*(opening-open.stop)<=0||side*(opening-target)>=0?opening:
        side*((side>0?b.low:b.high)+ask-open.stop)<=0?open.stop:
        side*((side>0?b.high:b.low)+ask-target)>=0?target:undefined;
      if(exit!==undefined){trades.push({...open,exit,exited:b.time,R:side*(exit-entry)/risk});open=null;}
      continue;
    }
    if(!valid||count>=2||clock<first+30||clock>=first+235)continue;
    const low=Math.min(...range.map(x=>x.low)),high=Math.max(...range.map(x=>x.high));
    if(b.close<=low||b.close>=high||(b.low<low)===(b.high>high))continue;
    pending=b.low<low?1:-1;stop=pending===1?b.low:b.high+b.spread;
  }
  return {trades,open};
}
export function replayReport(symbol:string,daily:boolean,start:string,end:string,history:Record<string,string>,rangeSession?:string){
  const frame=daily?"D1":"M5";
  if(!history[frame] || (!daily&&!history.H1))return "XM history is incomplete for this replay.";
  const bars=decodeHistory(history[frame]),h=daily?bars:decodeHistory(history.H1);
  if(!bars.length||!h.length)return "No XM candles available.";
  const coverage=bars[0].time.slice(0,10)+" through "+bars[bars.length-1].time.slice(0,10);
  const lastDay=new Date(Date.parse(end)-86400000).toISOString().slice(0,10);
  const ref=end==="2026-11-29" && start===(daily?"2020-01-01":"2026-10-29");
  if(bars[0].time.slice(0,10)>start || (!ref && bars.at(-1)!.time.slice(0,10)<lastDay) ||
    h.filter(b=>b.time<start).length<48)return "The stored XM history or trend warm-up does not cover this request. "+frame+" coverage: "+coverage+".";
  const {trades,open}=rangeSession?rangeReplay(symbol,bars,start,end,rangeSession):simulate(symbol,daily,h,bars,start,end);
  let net=0,peak=0,drawdown=0;
  for(const t of trades){net+=t.R;peak=Math.max(peak,net);drawdown=Math.max(drawdown,peak-net);}
  const wins=trades.filter(t=>t.R>0).length;
  return [symbol+" "+(rangeSession?"M5 range rejection 1:2 · "+rangeSession+" broker time · first 30m range, 4h session, max two entries, sweep-extreme stop, no news/spread filter or staged sizing":daily?"daily structural target":"scalp 1:2")+" · "+start+" through "+lastDay+" (XM broker dates)",
    trades.length+" closed · "+wins+" wins · "+(trades.length?(100*wins/trades.length).toFixed(1)+"% wins":"no closed trades")+" · "+net.toFixed(2)+"R net · "+drawdown.toFixed(2)+"R max closed-trade drawdown",
    "Historical XM spread included. Commission, slippage and financing excluded. Same-bar ties use the stop first.",
    ...trades.map(t=>t.entered.slice(0,16)+" "+(t.side===1?"long":"short")+" "+t.entry.toFixed(2)+" · stop "+t.stop.toFixed(2)+" · target "+t.target.toFixed(2)+" · exit "+t.exit.toFixed(2)+" on "+t.exited.slice(0,16)+" · "+t.R.toFixed(2)+"R"),
    open?"Open at cutoff: "+open.entered.slice(0,16)+" · entry "+open.entry.toFixed(2)+" · stop "+open.stop.toFixed(2)+" · target "+open.target.toFixed(2):"Flat at cutoff."].join("\n");
}
