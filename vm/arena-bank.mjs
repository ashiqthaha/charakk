// Server-only bank for the synthetic, isolated arena.
// The immutable finished-round cash is consumed by its unique claim receipt;
// the same transaction credits the independent destination account.
const cents=n=>Number.isSafeInteger(n)&&n>=0;
export function syntheticArenaBank(db,verify=()=>null) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS arena_sample_balance(
      owner TEXT PRIMARY KEY REFERENCES users(id), cash INTEGER NOT NULL CHECK(cash>=0));
    CREATE TABLE IF NOT EXISTS arena_sample_claim(
      owner TEXT NOT NULL, run TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>0),
      PRIMARY KEY(owner,run), FOREIGN KEY(owner,run) REFERENCES kalari_rounds(owner,run));
    CREATE UNIQUE INDEX IF NOT EXISTS arena_one_claim ON arena_sample_claim(owner);
    CREATE TABLE IF NOT EXISTS arena_sample_settlement(
      owner TEXT PRIMARY KEY REFERENCES arena_sample_claim(owner), saved TEXT NOT NULL);
  `);
  const round=db.prepare('SELECT saved FROM kalari_rounds WHERE owner=? AND run=?');
  const balance=db.prepare('SELECT cash FROM arena_sample_balance WHERE owner=?');
  const receipt=db.prepare('SELECT run,amount FROM arena_sample_claim WHERE owner=?');
  const settlement=db.prepare('SELECT saved FROM arena_sample_settlement WHERE owner=?');
  const settle=db.prepare('INSERT INTO arena_sample_settlement VALUES(?,?)');
  function last(owner){
    const prior=receipt.get(owner);
    if(!prior)return null;
    return {...prior,settlement:JSON.parse(settlement.get(owner)?.saved??'null')};
  }
  const record=db.prepare('INSERT INTO arena_sample_claim VALUES(?,?,?)');
  const credit=db.prepare(`INSERT INTO arena_sample_balance VALUES(?,?)
    ON CONFLICT(owner) DO UPDATE SET cash=excluded.cash`);
  function cash(owner){return balance.get(owner)?.cash??0;}
  function claim(owner,run,amount,{arenaReady=false,liquidate=false}={}){
    if(arenaReady!==true) return {ok:false,reason:'arena-locked'};
    if(typeof run!=='string'||!run||!cents(amount)||!amount) return {ok:false,reason:'invalid-claim'};
    db.exec('SAVEPOINT arena_credit');
    try{
      const result=apply(owner,run,amount,liquidate);
      db.exec('RELEASE arena_credit');
      return result;
    }catch(error){db.exec('ROLLBACK TO arena_credit; RELEASE arena_credit');throw error;}
  }
  function apply(owner,run,amount,liquidate){
    const prior=last(owner);
    if(prior) return prior.run===run && !!prior.settlement===liquidate && prior.amount===amount ? {ok:true,run,amount,repeated:true} :
      {ok:false,reason:'already-claimed'};
    const row=round.get(owner,run);
    if(!row) return {ok:false,reason:'round-unavailable'};
    const v=JSON.parse(row.saved);
    // Clean days qualify by discipline. Rounds from before clean days needed 10%.
    const earned=v.clean===undefined?v.result?.eligible===true:v.clean===true&&v.practice!==true;
    if(!v.result||!earned||!Array.isArray(v.missing)||v.missing.length||
       !cents(v.cash)||v.withdrawn!==0) return {ok:false,reason:'round-not-qualified'};
    const marks=verify(v);
    if((v.clean||Object.keys(v.positions??{}).length)&&!marks)return {ok:false,reason:'unverified-close'};
    if(liquidate&&(!marks?.length||amount!==v.equity))return {ok:false,reason:'invalid-settlement'};
    if(!liquidate&&amount>v.cash) return {ok:false,reason:'insufficient-cash'};
    const next=cash(owner)+amount;
    if(!cents(next)) return {ok:false,reason:'balance-limit'};
    record.run(owner,run,amount);
    if(liquidate)settle.run(owner,JSON.stringify(marks));
    credit.run(owner,next);
    return {ok:true,run,amount,repeated:false};
  }
  return {claim,cash,last};
}
