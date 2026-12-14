export function availableManualPlans<T extends { id: string; experiment_id: string | null }>(
  plans: T[],
  trades: { decision_id: string | null; execution_source: string | null }[],
  experimentId?: string
): T[] {
  const recorded = new Set(trades
    .filter(trade => trade.execution_source !== "paper")
    .map(trade => trade.decision_id));
  return plans.filter(plan =>
    (!experimentId || plan.experiment_id === experimentId) && !recorded.has(plan.id)
  );
}
