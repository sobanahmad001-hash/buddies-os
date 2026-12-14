import { availableManualPlans } from "@/lib/trading-lab/manual-plans";

test("manual entry shows only unused plans from the selected experiment", () => {
  const plans = [
    { id: "locked", experiment_id: "a" },
    { id: "recorded", experiment_id: "a" },
    { id: "other", experiment_id: "b" },
    { id: "independent", experiment_id: null },
  ];
  const trades = [
    { decision_id: "recorded", execution_source: "broker_manual" },
    { decision_id: "locked", execution_source: "paper" },
  ];
  expect(availableManualPlans(plans, trades, "a")).toEqual([plans[0]]);
  expect(availableManualPlans(plans, trades, "unknown")).toEqual([]);
  expect(availableManualPlans(plans, trades)).toEqual([plans[0], plans[2], plans[3]]);
});
