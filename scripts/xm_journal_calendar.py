"""Private GOLD/ETHUSD fills and release reactions from the paired XM desktop."""
import hashlib
import json
import math
import os
import re
import statistics
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import MetaTrader5 as mt
from xm_fundamentals import collect

UTC = timezone.utc
SYMBOLS = ("GOLD", "ETHUSD")
BEA = "https://www.bea.gov/news/schedule/ics/online-calendar-subscription.ics"
ENDPOINT = "https://vzjpaptthqrohqnbhfvn.supabase.co/functions/v1/xm-journal-sync"
STATE = Path(os.environ["XM_JOURNAL_STATE"])
TERMINAL = r"C:\Program Files\XM Global MT5\terminal64.exe"
# Selected November releases and first December releases, official BLS November calendar.
BLS = {"20261103T150000Z":"Job openings (JOLTS)", "20261105T133000Z":"Productivity and costs",
       "20261106T133000Z":"Employment situation","20261110T133000Z":"Consumer prices and real earnings",
       "20261113T133000Z":"Producer prices","20261117T133000Z":"Import and export prices",
       "20261201T150000Z":"Job openings (JOLTS)","20261204T133000Z":"Employment situation"}


def stamp(t):
    return datetime.fromtimestamp(t, UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def request(url, payload=None):
    headers = {"User-Agent":"Buddies-Trading-Lab/1.0"}
    if payload is not None:
        headers.update({"Authorization":"Bearer "+os.environ["XM_JOURNAL_KEY"],"Content-Type":"application/json"})
    req = Request(url, json.dumps(payload).encode() if payload is not None else None, headers)
    with urlopen(req, timeout=15) as res:
        return res.read().decode()


def live_offset():
    sample = mt.symbol_info_tick("ETHUSD")
    if not sample:
        return None
    delta = sample.time-time.time()
    offset = round(delta/3600)
    return offset if offset in (2,3) and abs(delta-offset*3600)<8 else None


def calendar_events(now):
    events = [(dt,name,"BLS") for dt,name in BLS.items()]
    ics = re.sub(r"\r?\n[ \t]", "", request(BEA))
    for item in ics.split("BEGIN:VEVENT")[1:]:
        fields = {line.split(":",1)[0].split(";")[0]:line.split(":",1)[1] for line in item.splitlines() if ":" in line}
        dt = fields.get("DTSTART","")
        if re.fullmatch(r"\d{8}T\d{6}Z",dt) and fields.get("STATUS")!="CANCELLED":
            events.append((dt,fields["SUMMARY"].replace(r"\,",","),"BEA"))
    result=[]
    for dt,name,source in sorted(set(events)):
        ts=int(datetime.strptime(dt,"%Y%m%dT%H%M%SZ").replace(tzinfo=UTC).timestamp())
        if now-31*86400 <= ts <= now+7*86400:
            result.append((ts,name,source))
    return result


def minutes(sym,start,end):
    series=mt.copy_rates_range(sym,mt.TIMEFRAME_M1,datetime.fromtimestamp(start,UTC),datetime.fromtimestamp(end,UTC))
    return {int(b["time"]):b for b in series} if series is not None else {}


def historical_offset(ts):
    # Compare independent, timestamped ETH minute returns around this particular release.
    start=ts-3600
    url="https://api.exchange.coinbase.com/products/ETH-USD/candles?"+urlencode({"start":stamp(start),"end":stamp(ts+900),"granularity":60})
    cb={int(r[0]):float(r[4]) for r in json.loads(request(url))}
    scores=[]
    for offset in (1,2,3,4):
        shift=offset*3600
        xm=minutes("ETHUSD",start+shift,ts+900+shift)
        x,y=[],[]
        for t in sorted(cb):
            if t-60 in cb and t+shift in xm and t+shift-60 in xm:
                x.append(math.log(cb[t]/cb[t-60]))
                y.append(math.log(xm[t+shift]["close"]/xm[t+shift-60]["close"]))
        if len(x)>=45 and statistics.pstdev(x)>0 and statistics.pstdev(y)>0:
            scores.append((statistics.correlation(x,y),offset))
    scores.sort(reverse=True)
    if len(scores)>=2 and scores[0][0]>=0.80 and scores[0][0]-scores[1][0]>=0.15:
        return scores[0][1]
    return None


def reaction(sym,ts,offset,skip_minute=False):
    start=ts+offset*3600-900
    last_index=30 if skip_minute else 29
    data=minutes(sym,start,start+last_index*60)
    if not all(start+i*60 in data for i in range(last_index+1)):
        return None,None,"Incomplete M1 window"
    def summary(first):
        bars=[data[start+i*60] for i in range(first,first+15)]
        return {"change":round(float(bars[-1]["close"]-bars[0]["open"]),4),"ticks":sum(int(b["tick_volume"]) for b in bars)}
    before,after=summary(0),summary(last_index-14)
    # Include any quote jump at the scheduled release boundary.
    if not skip_minute: after["change"]=round(float(data[start+29*60]["close"]-data[start+14*60]["close"]),4)
    a,b=before["change"],after["change"]
    label="Flat after release" if b==0 else "Direction changed" if a*b<0 else "New direction" if a==0 else "Move accelerated" if abs(b)>abs(a) else "Move held pace" if abs(a)==abs(b) else "Move slowed"
    return before,after,label


def make_calendar(now,offset,cache,source_cache):
    rows=[]
    offsets={int(k):v for k,v in cache.items() if int(k)>now-32*86400}
    extra,failures=collect(request,now,source_cache)
    scheduled=[(ts,name,source,{}) for ts,name,source in calendar_events(now)]
    # Retain recent relevant headlines and the last policy decision separately.
    headlines=[r for r in extra if r[2]=="FXStreet"][-24:]
    policy=[r for r in extra if r[3]["kind"]=="Fed decision"][-1:]
    other=[r for r in extra if r[2]!="FXStreet" and r[3]["kind"]!="Fed decision" and (now-31*86400<=r[0]<=now+14*86400 or (r[1]=="Fed policy rate" and r[0]<=now))]
    for published,name,source,metadata in scheduled+other+policy+headlines:
        # Exclude the partial publication minute on both sides of an intra-minute headline.
        ts=published-published%60
        if ts+900+(60 if published%60 else 0)<=now and ts not in offsets:
            try:
                offsets[ts]=historical_offset(ts)
                if offsets[ts] is not None: cache[str(ts)]=offsets[ts]
            except (OSError,ValueError):
                offsets[ts]=None
        for sym in SYMBOLS:
            before=after=None
            result=""
            status="Upcoming" if ts>now else "Waiting for 15-minute window" if ts+900+(60 if published%60 else 0)>now else "Historical clock unverified"
            if offsets.get(ts) is not None:
                before,after,result=reaction(sym,ts,offsets[ts],bool(published%60))
                status=f"UTC+{offsets[ts]} checked against ETH minute returns" if after else result
            rows.append(dict(name=name,utc=stamp(published),**metadata,source=source,symbol=sym,status=status,before=before,after=after,reaction=result))
    return dict(asOf=stamp(now),offsetHours=offset,events=rows,unavailable=failures)


def run(once=False):
    state=json.loads(STATE.read_text()) if STATE.exists() else {}
    if not mt.initialize(TERMINAL,timeout=15000):
        raise RuntimeError("MT5 unavailable")
    account=mt.account_info()
    if not account or account.server!="XMGlobal-MT5 8" or not mt.terminal_info().connected:
        raise RuntimeError("XM disconnected")
    fingerprint=hashlib.sha256(f"{account.server}/{account.login}".encode()).hexdigest()
    if fingerprint!=os.environ["XM_ACCOUNT_PIN"]:
        raise RuntimeError("XM account changed")
    now=int(time.time())
    offset=live_offset()
    dt=datetime.fromtimestamp(now,UTC)
    start=min(state.get("cursor",now),now)-86400 if "cursor" in state else now-31*86400
    ds=mt.history_deals_get(datetime.fromtimestamp(start,UTC),dt+timedelta(hours=4))
    if ds is None:
        raise RuntimeError("XM history unavailable")
    fills=[dict(ticket=str(d.ticket),position_id=str(d.position_id),symbol=d.symbol,time_msc=d.time_msc,
                side="buy" if d.type==0 else "sell",entry_kind=d.entry,lots=d.volume,price=d.price,profit=d.profit,
                commission=d.commission,swap=d.swap,fee=d.fee,currency=account.currency)
           for d in ds if d.type in (0,1) and d.symbol in SYMBOLS]
    for i in range(0,len(fills),250):
        request(ENDPOINT,{"fills":fills[i:i+250]})
    state["cursor"]=now
    if now-state.get("calendar",0)>=900 or once:
        calendar=make_calendar(now,offset,state.setdefault("calibrations",{}),state.setdefault("sources",{}))
        request(ENDPOINT,{"fills":[],"calendar":calendar})
        state["calendar"]=now
        print("Calendar rows:",len(calendar["events"]),"verified windows:",sum(e["after"] is not None for e in calendar["events"]),flush=True)
    tmp=STATE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state))
    tmp.replace(STATE)
    print("Matching fills checked:",len(fills),flush=True)


if __name__=="__main__":
    if "--once" in sys.argv:
        run(True)
    else:
        while True:
            try: run()
            except Exception as exc: print(type(exc).__name__,str(exc),flush=True)
            time.sleep(60)
