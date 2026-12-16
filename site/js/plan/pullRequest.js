// Pull data from anywhere. The hosted copy has no Claude Code, so it can't pull by itself:
// it leaves a request in Supabase (table pulls, key 'request') and a computer that runs the
// dashboard locally picks it up, pulls, and shares the numbers with everyone.
// The request's data: { status, requestedBy, requestedAt, by, startedAt, finishedAt, step, calls, message }
// Pure: no DOM, no fetch.

export const WAIT_HOURS = 24;        // a request nobody picked up is forgotten after this
export const LATE_SECONDS = 90;      // after this, say that no computer has answered
export const STALE_MINUTES = 45;     // a pull that has run this long has stopped
export const RECENT_MINUTES = 15;    // how long a finished pull stays on screen

const ms = (iso) => (iso ? new Date(iso).getTime() || 0 : 0);

// A computer that can pull should take this request
export function shouldClaim(req, now = Date.now()) {
  return req?.status === 'waiting' && now - ms(req.requestedAt) < WAIT_HOURS * 36e5;
}

// The shared numbers are already newer than the request, so there is nothing left to do
export function alreadyAnswered(req, sharedPulledAt) {
  return req?.status === 'waiting' && ms(sharedPulledAt) > ms(req.requestedAt);
}

// What the banner shows for a request, in the same shape as the local pull-status.json:
// { running, startedAt, step, calls, ok, finishedAt, message } plus waiting, late, by, shared
export function pullView(req, now = Date.now()) {
  if (!req?.status) return null;
  if (req.status === 'waiting') {
    const age = now - ms(req.requestedAt);
    if (age >= WAIT_HOURS * 36e5) return null;
    return { shared: true, running: true, waiting: true, late: age > LATE_SECONDS * 1e3, startedAt: req.requestedAt, by: req.requestedBy || '' };
  }
  if (req.status === 'running') {
    if (now - ms(req.startedAt) > STALE_MINUTES * 6e4) {
      return now - ms(req.startedAt) > (STALE_MINUTES + RECENT_MINUTES) * 6e4 ? null
        : { shared: true, running: false, ok: false, finishedAt: req.startedAt, message: 'It stopped before finishing.', by: req.by || '' };
    }
    return { shared: true, running: true, startedAt: req.startedAt, step: req.step || '', calls: req.calls || 0, by: req.by || '' };
  }
  if (req.status === 'done' || req.status === 'failed') {
    if (now - ms(req.finishedAt) > RECENT_MINUTES * 6e4) return null;
    return { shared: true, running: false, ok: req.status === 'done', finishedAt: req.finishedAt, message: req.message || '', by: req.by || '' };
  }
  return null;   // cancelled, or something this version doesn't know
}

// The request as a local pull (pull-status.json) reports it, for everyone else to follow
export function fromLocalPull(p, by, req) {
  const keep = req && (req.status === 'waiting' || req.status === 'running') ? { requestedBy: req.requestedBy, requestedAt: req.requestedAt } : {};
  if (p.running) return { ...keep, status: 'running', by, startedAt: p.startedAt, step: p.step || '', calls: p.calls || 0 };
  return { ...keep, status: p.ok ? 'done' : 'failed', by, startedAt: p.startedAt, finishedAt: p.finishedAt, message: p.message || '' };
}
