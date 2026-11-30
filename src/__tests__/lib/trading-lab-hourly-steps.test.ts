import { hourlySteps } from "@/lib/trading-lab/hourly-steps";
import type { LabCandle } from "@/lib/trading-lab/engine";

function bar(i: number, close: number, high: number, low: number): LabCandle {
  return { time: new Date(Date.UTC(2026, 0, 1, i)).toISOString(), open: close, high, low, close, volume: 100 };
}

it.each([1, -1])("tracks a break, later retest, and failed hold in direction %i", direction => {
  const history = Array.from({ length: 48 }, (_, i) => bar(i, 100, 105, 95));
  const extra = [bar(48, 107, 109, 100), bar(49, 108, 110, 105), bar(50, 104, 109, 103)];
  const candles = [...history, ...extra].map(b => direction === 1 ? b : {
    ...b, open: 200-b.open, high: 200-b.low, low: 200-b.high, close: 200-b.close,
  });
  const stages = hourlySteps(candles);
  expect(stages.map(s => s.stage)).toEqual(["Waiting for retest", "Confirmed", "Invalidated"]);
  expect(stages.map(s => s.level)).toEqual(Array(3).fill(direction === 1 ? 105 : 95));
  expect(hourlySteps(candles.slice(0, 49))).toEqual(stages.slice(0, 1));
});
