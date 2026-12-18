// Pure, server-side game rules. All money uses integer cents; shares use thousandths.
const invariant = (ok, message) => { if (!ok) throw new Error(message); };
const cents = n => Number.isSafeInteger(n) && n >= 0;
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;

export function replayFrame(dataset, sessionIndex, seriesLimit = 32) {
  invariant(Number.isInteger(sessionIndex) && sessionIndex >= 0 && sessionIndex < dataset.sessions.length,
    'Unknown replay session.');
  invariant(Number.isInteger(seriesLimit) && seriesLimit >= 1 && seriesLimit <= 365, 'Invalid history length.');
  const current = dataset.sessions[sessionIndex];
  invariant(date(current), 'Invalid session date.');
  return dataset.assets.flatMap(({symbol,name,bars}) => {
    if (!Object.hasOwn(bars,current) || !cents(bars[current]) || !bars[current]) return [];
    const history = dataset.sessions.slice(Math.max(0,sessionIndex-seriesLimit+1),sessionIndex+1)
      .flatMap(day => Object.hasOwn(bars,day) && cents(bars[day]) && bars[day] > 0 ? [bars[day]] : []);
    return [{symbol,name,cents:bars[current],history,date:current}];
  });
}

export function qualification(account, quotes) {
  const {cash, deposits, debt, positions} = account;
  invariant(cents(cash) && cents(debt) && cents(deposits) && deposits > 0, 'Invalid practice balance.');
  const current = new Map(quotes.map(q => [q.symbol,q.cents]));
  let netCents = BigInt(cash) - BigInt(debt);
  for (const [symbol,position] of Object.entries(positions)) {
    const price = current.get(symbol);
    invariant(cents(price) && price > 0 && cents(position.units) && position.units > 0, 'A position has no valid current quote.');
    netCents += BigInt(price) * BigInt(position.units) / 1000n;
  }
  const profitCents = netCents - BigInt(deposits);
  const basisPoints = profitCents * 10000n / BigInt(deposits);
  invariant([netCents, profitCents, basisPoints].every(n => Number.isSafeInteger(Number(n))), 'Practice result is out of range.');
  return {netCents:Number(netCents),profitCents:Number(profitCents),returnBasisPoints:Number(basisPoints),
    eligible:profitCents * 10n >= BigInt(deposits)};
}

// Persist the full next state with an atomic compare-and-swap, or in one locked transaction.
// Do not calculate eligibility from client quotes or expose this function in the browser.
export function promote(state, quotes, qualifiedAt) {
  if (state.ankathattu) return state; // no second credit, regardless of the request ID
  invariant(!state.kalari.closed, 'This practice run is already closed.');
  invariant(typeof qualifiedAt==='string' && Number.isFinite(Date.parse(qualifiedAt)), 'Invalid promotion time.');
  const result = qualification(state.kalari.account, quotes);
  invariant(result.eligible, 'Reach 10% practice return to unlock Ankathattu.');
  return {...state,
    kalari:{...state.kalari,closed:true,finalAccount:structuredClone(state.kalari.account),
      account:{...state.kalari.account,cash:0,debt:0,positions:{}}},
    ankathattu:{startingCash:result.netCents,cash:result.netCents,positions:{},qualifiedAt,
      qualifyingRunId:state.kalari.id,qualifyingReturnBasisPoints:result.returnBasisPoints}};
}

// Calendar / trading hours remain a responsibility of the authoritative feed/scheduler.
export function clockQuotes(quotes, nowMs, maxAgeMs) {
  invariant(Number.isSafeInteger(nowMs) && cents(maxAgeMs), 'Invalid market clock.');
  return quotes.filter(q=>cents(q.cents) && q.cents>0 && Number.isSafeInteger(q.asOfMs) &&
    q.asOfMs<=nowMs && nowMs-q.asOfMs<=maxAgeMs);
}
