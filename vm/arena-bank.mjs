// Server-only prototype for a synthetic, isolated arena. No routes use it yet.
// The immutable finished-round cash is consumed by its unique claim receipt;
// the same transaction credits the independent destination account.
const cents=n=>Number.isSafeInteger(n)&&n>=0;
export function syntheticArenaBank(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS arena_sample_balance(
      owner TEXT PRIMARY KEY REFERENCES users(id), cash INTEGER NOT NULL CHECK(cash>=0));
    CREATE TABLE IF NOT EXISTS arena_sample_claim(
      owner TEXT NOT NULL, run TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
      PRIMARY KEY(owner,run), FOREIGN KEY(owner,run) REFERENCES kalari_rounds(owner,run));
  `);
  const round=db.prepare('SELECT saved FROM kalari_rounds WHERE owner=? AND run=?');
  const balance=db.prepare('SELECT cash FROM arena_sample_balance WHERE owner=?');
  const receipt=db.prepare('SELECT amount FROM arena_sample_claim WHERE owner=? AND run=?');
  const record=db.prepare('INSERT INTO arena_sample_claim VALUES(?,?,?)');
  const credit=db.prepare(`INSERT INTO arena_sample_balance VALUES(?,?)
    ON CONFLICT(owner) DO UPDATE SET cash=excluded.cash`);
  function cash(owner){return balance.get(owner)?.cash??0;}
  function claim(owner,run,amount,{arenaReady=false}={}){
    if(arenaReady!==true) return {ok:false,reason:'arena-locked'};
    if(typeof run!=='string'||!run||!cents(amount)||!amount) return {ok:false,reason:'invalid-claim'};
    db.exec('BEGIN IMMEDIATE');
    try{
      const result=apply(owner,run,amount);
      db.exec('COMMIT');
      return result;
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  function apply(owner,run,amount){
    const prior=receipt.get(owner,run);
    if(prior) return prior.amount===amount ? {ok:true,run,amount,repeated:true} :
      {ok:false,reason:'already-claimed'};
    const row=round.get(owner,run);
    if(!row) return {ok:false,reason:'round-unavailable'};
    const v=JSON.parse(row.saved);
    if(!v.result||v.result.eligible!==true||!Array.isArray(v.missing)||v.missing.length||
       !cents(v.cash)||v.withdrawn!==0) return {ok:false,reason:'round-not-qualified'};
    if(amount>v.cash) return {ok:false,reason:'insufficient-cash'};
    const next=cash(owner)+amount;
    if(!cents(next)) return {ok:false,reason:'balance-limit'};
    record.run(owner,run,amount);
    credit.run(owner,next);
    return {ok:true,run,amount,repeated:false};
  }
  return {claim,cash};
}
