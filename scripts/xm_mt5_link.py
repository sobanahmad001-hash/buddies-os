"""Read multi-timeframe XM GOLD quotes from desktop MT5. No trading or account credentials."""
import argparse
import getpass
import json
import os
import threading
import time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen

import MetaTrader5 as mt

TERMINAL = r"C:\Program Files\XM Global MT5\terminal64.exe"
RECEIVER = "https://buddies-os.vercel.app/api/trading-lab/mt5"
state = {"bars": [], "error": "Waiting for MT5", "observedMs": 0}


def snapshot():
    terminal = mt.terminal_info()
    account = mt.account_info()
    if not terminal or not terminal.connected or not account or account.server != "XMGlobal-MT5 8":
        raise RuntimeError("XM desktop disconnected or different server selected")
    rates = mt.copy_rates_from_pos("GOLD", mt.TIMEFRAME_H1, 0, 501)
    if rates is None or len(rates) < 21:
        raise RuntimeError("Insufficient GOLD H1 history")
    return {
        "observedMs": int(time.time() * 1000),
        "bars": [dict(time=int(b["time"]), volume=int(b["tick_volume"]),
                      **{k: float(b[k]) for k in ("open", "high", "low", "close")})
                 for b in rates],
    }


def poll(token):
    global state
    sent = None
    while True:
        try:
            if not mt.initialize(TERMINAL, timeout=15000):
                raise RuntimeError("Cannot connect to desktop MT5")
            packet = snapshot()
            state = {**packet, "error": ""}
            if token:
                tick = mt.symbol_info_tick("GOLD")
                slot = int(time.time()) // 300
                if tick and sent != slot:
                    offset = round((tick.time - time.time()) / 3600) * 3600
                    # XM server clock must agree with the latest tick and expected offset.
                    if offset in (7200, 10800) and -5 <= time.time() + offset - tick.time <= 45:
                        frames = {}
                        for name in ("D1", "H4", "H1", "M15", "M5"):
                            rows = mt.copy_rates_from_pos("GOLD", getattr(mt, "TIMEFRAME_" + name), 1, 2400 if name == "M5" else 180)
                            if rows is not None and len(rows) >= 24:
                                frames[name] = [dict(time=int(b["time"])-offset, volume=int(b["tick_volume"]),
                                    **{k:float(b[k]) for k in ("open","high","low","close")}) for b in rows]
                        if len(frames)==5 and frames["M5"][-1]["time"] + 300 == slot * 300:
                            packet["frames"] = frames
                request = Request(RECEIVER, json.dumps(packet).encode(), method="PUT",
                                  headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
                with urlopen(request, timeout=22) as response:
                    if json.loads(response.read()).get("gold"):
                        sent = slot
        except Exception as exc:
            state = {**state, "error": str(exc)}
        time.sleep(10)


class LocalView(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/":
            self.send_error(404)
            return
        data = state
        lines = ["XM GOLD | H1 tick volume", "Automatic refresh every 10 seconds"]
        if data["error"]:
            lines.append(data["error"])
        if data["bars"]:
            lines.append("Last desktop read: " + datetime.fromtimestamp(data["observedMs"]/1000, timezone.utc).isoformat())
            for i, bar in enumerate(reversed(data["bars"][-25:])):
                stamp = datetime.fromtimestamp(bar["time"], timezone.utc).strftime("%Y-%m-%d %H:%M")
                label = "latest bar" if i == 0 else "completed"
                lines.append(f"{stamp} XM time   {bar['volume']:>8,} ticks   {label}")
        body = "\n".join(lines).encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Refresh", "10")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--publish", action="store_true", help="Send snapshots to Buddies OS")
    args = parser.parse_args()
    key = (os.environ.get("XM_LAB_TOKEN") or getpass.getpass("Lab sender key: ")) if args.publish else None
    if args.publish and (len(key) != 64 or any(c not in "0123456789abcdef" for c in key)):
        parser.error("Invalid Lab sender key")
    with ThreadingHTTPServer(("127.0.0.1", 18765), LocalView) as server:
        threading.Thread(target=poll, args=(key,), daemon=True).start()
        server.serve_forever()

