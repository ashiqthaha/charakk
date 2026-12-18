// Server-only: construct the point-in-time universe and hide unopened sessions.
const DAY = 86_400_000;

function epoch(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw Error('Invalid session date');
  const ms = Date.parse(date + 'T00:00:00Z');
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== date) throw Error('Invalid session date');
  return ms;
}

export function buildReplayMarket({ endDate, ranked, bars, sessions, size = 150, days = 365 }) {
  if (!Number.isSafeInteger(size) || size < 1 || size > 150 ||
      !Number.isSafeInteger(days) || days < 1 || days > 365) throw Error('Invalid replay size');
  const end = epoch(endDate);
  const start = end - (days - 1) * DAY;
  const startDate = new Date(start).toISOString().slice(0, 10);
  const window = [...new Set(sessions)].filter(date => {
    const day = epoch(date);
    return day >= start && day <= end;
  }).sort();
  if (!window.length) throw Error('No market sessions');
  const issuers = new Set(), symbols = new Set(), universe = [];
  const snapshot = ranked[0]?.asOf;
  const eligible = [...ranked].map(e => {
    if (e.asOf !== snapshot) throw Error('Mixed market-cap snapshots');
    if (epoch(e.asOf) >= epoch(window[0])) throw Error('Ranking must predate the first session');
    if (typeof e.issuerId !== 'string' || !e.issuerId ||
        typeof e.symbol !== 'string' || !/^[A-Z0-9][A-Z0-9.-]{0,15}$/.test(e.symbol) ||
        !Number.isFinite(e.marketCap) || e.marketCap <= 0) throw Error('Invalid market-cap ranking');
    return e;
  }).sort((a, b) => b.marketCap - a.marketCap || a.symbol.localeCompare(b.symbol));
  for (const e of eligible) {
    if (issuers.has(e.issuerId)) continue;
    if (symbols.has(e.symbol)) throw Error('Ambiguous ticker');
    issuers.add(e.issuerId);
    symbols.add(e.symbol);
    universe.push(e.symbol);
    if (universe.length === size) break;
  }
  if (universe.length !== size) throw Error('Incomplete market-cap universe');

  const activeDates = new Set(window);
  const bySymbol = new Map(universe.map(s => [s, new Map()]));
  for (const b of bars) {
    if (!symbols.has(b.symbol) || !activeDates.has(b.date)) continue;
    const { open, high, low, close, volume } = b;
    const series = bySymbol.get(b.symbol);
    if (series.has(b.date) || ![open, high, low, close].every(x => Number.isFinite(x) && x > 0) ||
        low > Math.min(open, close) || high < Math.max(open, close) ||
        !Number.isSafeInteger(volume) || volume < 0) throw Error('Invalid or duplicate price bar');
    series.set(b.date, Object.freeze({ date: b.date, open, high, low, close, volume }));
  }
  for (const series of bySymbol.values()) {
    if (series.size === 0) throw Error('Missing price history for ranked ticker');
  }
  return Object.freeze({
    startDate, endDate, universe: Object.freeze(universe), sessionCount: window.length,
    // Missing data isn't imputed. The order engine must reject unavailable quotes.
    view(sessionIndex) {
      if (!Number.isInteger(sessionIndex) || sessionIndex < 0 || sessionIndex >= window.length) {
        throw Error('Invalid replay session');
      }
      const date = window[sessionIndex];
      return Object.freeze({
        date,
        quotes: Object.freeze(Object.fromEntries(universe.map(symbol =>
          [symbol, bySymbol.get(symbol).get(date) ?? null]))),
        history(symbol) {
          if (!bySymbol.has(symbol)) return Object.freeze([]);
          return Object.freeze(window.slice(0, sessionIndex + 1)
            .map(d => bySymbol.get(symbol).get(d)).filter(Boolean));
        }
      });
    },
  });
}
