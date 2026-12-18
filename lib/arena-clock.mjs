// Policy for a paper-only arena. The trusted adapter supplies absolute exchange
// session boundaries, exchange status and feed status; absent evidence cannot fill.
const tick = t => Number.isSafeInteger(t) && t >= 0;
const sessionValid = s => tick(s?.openMs) && tick(s?.closeMs) &&
  s.openMs < s.closeMs && s.closeMs - s.openMs <= 86_400_000;

export function publishedThrough({session, nowMs, delayMs}) {
  if (!sessionValid(session) || !tick(nowMs) || !tick(delayMs)) return null;
  const cutoff = Math.min(nowMs - delayMs, session.closeMs);
  return cutoff < session.openMs ? null : cutoff;
}

export function paperFill({session, nowMs, venueStatus, openSinceMs, feedStatus, trade, order, maxAgeMs}) {
  if (!sessionValid(session) || !tick(nowMs) ||
      nowMs < session.openMs || nowMs >= session.closeMs) return {ok:false,reason:'closed'};
  if (venueStatus !== 'open' || !tick(openSinceMs) || openSinceMs < session.openMs || openSinceMs > nowMs) return {ok:false,reason:'venue-unavailable'};
  if (feedStatus !== 'healthy-realtime' || !tick(maxAgeMs) || maxAgeMs===0)
    return {ok:false,reason:'feed-unavailable'};
  if (!tick(order?.submittedMs) || order.submittedMs < session.openMs)
    return {ok:false,reason:'order-outside-session'};
  if (!order.symbol || trade?.symbol !== order.symbol || trade.eligible !== true ||
      !tick(trade.timeMs) || trade.timeMs <= order.submittedMs || trade.timeMs < openSinceMs || trade.timeMs > nowMs ||
      nowMs - trade.timeMs > maxAgeMs || !Number.isSafeInteger(trade.priceCents) ||
      trade.priceCents <= 0) return {ok:false,reason:'no-fresh-eligible-trade'};
  return {ok:true, priceCents:trade.priceCents};
}
