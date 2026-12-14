const minute = 60_000;
const barDuration = 5 * minute;

type Clock = { asOf?: string; offsetHours?: number | null };

// The desktop encodes broker wall time as ISO with a Z suffix.
// Only a recent independent calibration can convert it to UTC.
export function xmReportTime(receivedAt: string, signalOpen: string, barOpen: string,
  clock: Clock | null, now = Date.now()) {
  const receiptAge = now - Date.parse(receivedAt);
  const clockAge = now - Date.parse(clock?.asOf ?? "");
  const offset = clock?.offsetHours;
  const calibrated = (offset === 2 || offset === 3) && clockAge >= 0 && clockAge < 20 * minute;
  const close = Date.parse(signalOpen) + barDuration;
  const aligned = close === Date.parse(barOpen) && close % barDuration === 0;
  const closeUtc = calibrated && aligned ? close - offset * 60 * minute : null;
  const age = closeUtc === null ? NaN : now - closeUtc;
  let reason = "";
  if (!(receiptAge >= 0 && receiptAge < 90_000)) reason = "Desktop upload is stale or unverified.";
  else if (!calibrated) reason = "XM clock calibration is missing or expired.";
  else if (!aligned) reason = "The M5 report has a gap or invalid bar times.";
  else if (!(age >= 0 && age < barDuration) || age < receiptAge) reason = "Market bar is stale or inconsistent with upload time.";
  return { reason, closedAt: closeUtc === null ? null : new Date(closeUtc).toISOString() };
}
