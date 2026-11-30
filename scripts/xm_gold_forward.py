"""Stream read-only XM bars into the GOLD scalp paper replay."""
import json
import os
import sqlite3
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from xm_journal_calendar import mt, TERMINAL, request, ENDPOINT
import hashlib

def iso(epoch):
    return datetime.fromtimestamp(epoch, timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

def cycle(db):
    if not mt.initialize(TERMINAL, timeout=15000):
        raise RuntimeError("MT5 unavailable")
    account = mt.account_info()
    if not account or not mt.terminal_info().connected or hashlib.sha256(f"{account.server}/{account.login}".encode()).hexdigest() != os.environ["XM_ACCOUNT_PIN"]:
        raise RuntimeError("Paired XM account unavailable")
    point = mt.symbol_info("GOLD").point
    live = None
    with db:
        for frame, timeframe, count in [("H1", mt.TIMEFRAME_H1, 240), ("M5", mt.TIMEFRAME_M5, 1500)]:
            rates = mt.copy_rates_from_pos("GOLD", timeframe, 0, count)
            if rates is None or len(rates) < 60:
                raise RuntimeError("Insufficient XM " + frame)
            last = db.execute("select max(epoch) from bars where frame=?", (frame,)).fetchone()[0]
            if last and int(rates[0]["time"]) > last:
                raise RuntimeError("Missing " + frame + " history after downtime")
            for b in rates[:-1]:
                epoch = int(b["time"])
                if last and epoch <= last:
                    continue
                bar = dict(epoch=epoch,time=iso(epoch),volume=int(b["tick_volume"]),spread=round(float(b["spread"])*point,8),
                           **{k:float(b[k]) for k in ("open","high","low","close")})
                db.execute("insert or ignore into bars values(?,?,?)", (frame,epoch,json.dumps(bar)))
            if frame == "M5":
                b=rates[-1]
                epoch=int(b["time"])
                price=float(b["open"])
                live=dict(forming=True,epoch=epoch,time=iso(epoch),open=price,high=price,low=price,close=price,spread=round(float(b["spread"])*point,8),volume=0)
        db.execute("insert or ignore into config values('start',?)",(iso(epoch+300),))
    start=db.execute("select value from config where key='start'").fetchone()[0]
    # Freeze the first observed opening spread. Completed-bar highs/lows decide exits.
    with db:
        db.execute("insert or ignore into opening values(?,?)",(epoch,live["spread"]))
    def history(frame):
        return [json.loads(row[0]) for row in db.execute("select data from bars where frame=? order by epoch",(frame,))]
    m5=history("M5")+[live]
    spread=dict(db.execute("select epoch,spread from opening"))
    for bar in m5:
        if bar["epoch"] in spread:
            bar["openingSpread"]=spread[bar["epoch"]]
    payload=dict(start=start,h=history("H1"),bars=m5)
    proc=subprocess.run([os.environ["XM_PAPER_NODE"],os.environ["XM_PAPER_RUNNER"]],input=json.dumps(payload),text=True,capture_output=True,check=True,timeout=90)
    report=json.loads(proc.stdout)
    request(ENDPOINT,{"fills":[],"forward":report})
    print(report["asOf"],"closed",report["closed"],"open",bool(report["open"]),flush=True)

if __name__=="__main__":
    db=sqlite3.connect(os.environ["XM_PAPER_DB"])
    db.executescript("create table if not exists bars(frame text,epoch integer,data text,primary key(frame,epoch));create table if not exists config(key text primary key,value text);create table if not exists opening(epoch integer primary key,spread real);")
    while True:
        try: cycle(db)
        except Exception as exc:
            print(type(exc).__name__,str(exc),flush=True)
            if "--once" in sys.argv: raise
        if "--once" in sys.argv: break
        time.sleep(60)
