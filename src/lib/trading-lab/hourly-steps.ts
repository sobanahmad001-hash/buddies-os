import { structurePillar, type LabCandle } from "./engine";

type Step = {
  stage: "Waiting for retest" | "Confirmed" | "Expired" | "Invalidated";
  direction: "up" | "down";
  level: number;
  target: number | null;
  time: string;
};

export function hourlySteps(candles: LabCandle[]) {
  const transitions: Step[] = [];
  let active: Step | undefined;
  let breakoutIndex = -1;
  for (let i = 48; i < candles.length; i++) {
    const bar = candles[i];
    if (active && active.stage === "Waiting for retest" && i - breakoutIndex > 48) {
      transitions.push({ ...active, stage: "Expired", time: bar.time });
      active = undefined;
    }
    if (active && active.stage !== "Invalidated") {
      const up = active.direction === "up";
      const holds = up ? bar.close > active.level : bar.close < active.level;
      const touched = up ? bar.low <= active.level : bar.high >= active.level;
      if (!holds || (active.stage === "Waiting for retest" && touched)) {
        active = { ...active, stage: holds ? "Confirmed" : "Invalidated", time: bar.time };
        transitions.push(active);
        continue;
      }
      if (active.stage === "Waiting for retest") continue;
    }
    const history = candles.slice(i - 48, i);
    const levels = structurePillar({ H1: history }, history, Date.parse(bar.time.replace(/Z?$/, "Z")));
    const up = levels.resistance && bar.close > levels.resistance.price;
    const down = levels.support && bar.close < levels.support.price;
    if (!up && !down) continue;
    const level = (up ? levels.resistance : levels.support)!.price;
    const beyond = levels.levels.map(item => item.price)
      .filter(price => up ? price > bar.close : price < bar.close)
      .sort((a, b) => up ? a - b : b - a);
    breakoutIndex = i;
    active = { direction: up ? "up" : "down", level, target: beyond[0] ?? null,
      time: bar.time, stage: "Waiting for retest" };
    transitions.push(active);
  }
  return transitions;
}
