// Pure, server-side game rules. All money uses integer cents; shares use thousandths.
const invariant = (ok, message) => { if (!ok) throw new Error(message); };
const cents = n => Number.isSafeInteger(n) && n >= 0;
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
