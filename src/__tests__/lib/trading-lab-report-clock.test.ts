import { xmReportTime } from "@/lib/trading-lab/xm-report-time";
import { runBacktest } from "@/lib/trading-lab/engine";

const now = Date.parse("2026-12-14T10:01:00Z");
const receipt = "2026-12-14T10:00:55Z";
const clock = { asOf: "2026-12-14T09:50:00Z", offsetHours: 2 };
const signal = "2026-12-14T11:55:00Z";
const bar = "2026-12-14T12:00:00Z";

test("XM report converts broker wall time using the independently measured offset", () => {
  expect(xmReportTime(receipt, signal, bar, clock, now)).toEqual({
    reason: "", closedAt: "2026-12-14T10:00:00.000Z"
  });
});

test("uploading an old bar again cannot restore freshness", () => {
  expect(xmReportTime(receipt, "2026-12-14T11:50:00Z", signal, clock, now).reason).toMatch(/stale/);
  expect(xmReportTime(receipt, signal, bar, null, now).reason).toMatch(/clock/);
  expect(xmReportTime(receipt, signal, bar, { ...clock, asOf: "2026-12-14T09:00:00Z" }, now).reason).toMatch(/clock/);
  expect(xmReportTime(receipt, signal, "2026-12-14T12:05:00Z", clock, now).reason).toMatch(/gap/);
  expect(xmReportTime(clock.asOf, signal, bar, clock, now).reason).toMatch(/upload/);
});

test("replay cannot size another entry before the previous exit", () => {
  const candles = Array.from({ length: 90 }, (_, i) => ({
    time: new Date(now + i * 3600000).toISOString(),
    open: 100, high: 101, low: 99, close: 100.5, volume: 100
  }));
  const { trades } = runBacktest(candles, {
    initialCapital: 1000, riskPct: 1, stopAtr: 2, rewardRisk: 2, commission: 0, slippage: 0,
    strategy: { direction: "long", entry: { logic: "all", conditions: [{ left: "close", operator: "gt", right: 0 }] } }
  });
  expect(trades.length).toBeGreaterThan(1);
  for (let i = 1; i < trades.length; i++) {
    expect(Date.parse(trades[i].entryTime)).toBeGreaterThan(Date.parse(trades[i - 1].exitTime));
  }
});
