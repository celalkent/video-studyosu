// Remaining-time estimate for a job whose progress (0..1) arrives in steps.
// The old formula (elapsed × (1 − p) / p, every second) grew between updates, because elapsed rose while p stood still.
// Here the estimate is recomputed only when progress moves, and counts down in between.
// - The rate is measured from the first progress value seen (not from 0), so render start-up time and
//   reopening the page mid-render do not distort it.
// - Progress going backwards (a retried render) starts a new measurement.
// - New estimates are blended with the running countdown, so one fast or slow step does not make it jump.

const MIN_PROGRESS = 0.03; // progress needed since the first sample before an estimate is shown
const MIN_SECONDS = 3;
const BLEND = 0.4; // weight of the new measurement

export function etaUpdate(state, p, now) {
  if (!Number.isFinite(p)) return state;
  if (!state || p < state.lastP - 0.01) return { t0: now, p0: p, lastP: p, eta: null, etaAt: now };
  if (p <= state.lastP) return state;
  const dt = (now - state.t0) / 1000;
  const dp = p - state.p0;
  const next = { ...state, lastP: p };
  if (dp < MIN_PROGRESS || dt < MIN_SECONDS) return next;
  const raw = (1 - p) * (dt / dp);
  const running = state.eta == null ? null : etaRemaining(state, now);
  next.eta = running == null ? raw : running * (1 - BLEND) + raw * BLEND;
  next.etaAt = now;
  return next;
}

// Seconds left at `now` (counts down between updates); null while there is no estimate yet.
export function etaRemaining(state, now) {
  if (!state || state.eta == null) return null;
  return Math.max(0, state.eta - (now - state.etaAt) / 1000);
}
