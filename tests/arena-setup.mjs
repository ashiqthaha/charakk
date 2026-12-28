// Shared by the arena tests: one database, one clock that only the test moves.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {kalariStore} from '../vm/kalari.mjs';

export const paper={CHARAKK_SYNTHETIC_ARENA:'paper'};
// 17 December 2026, 10:00 UTC. The arena rests at 12:00 for ten minutes and closes at 23:50.
export const t=Date.UTC(2026,11,17,10),gap=t+7200000,close=t+49800000;

export function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('a'),('b'),('c')");
 let now=t+1000,api;
 const restart=(config=paper)=>{api=kalariStore(db,config,()=>now);};
 restart();
 const read=(id='a')=>api(id)[1],book=(id='a')=>read(id).arena;
 const act=(id,kind,extra={},v=read(id))=>api(id,{kind,run:v.run,rev:v.rev,...extra});
 const send=(id,kind,extra={},v=read(id))=>
  act(id,'arena',{action:{kind,...(kind==='claim'?{}:{rev:v.arena.rev}),...extra}},v)[0];
 // Play a whole day. A clean one keeps all four promises.
 function day(id='a',{clean=true,symbol='KITE',shares=2}={}){
  if(read(id).final)assert.equal(act(id,'new')[0],200);
  const cents=read(id).quotes.find(q=>q.symbol===symbol).cents;
  assert.equal(act(id,'buy',{symbol,shares,why:'trend',...(clean?{exit:Math.round(cents*.97)}:{})})[0],200);
  for(let v=read(id);!v.final;v=read(id)){
   const hit=v.hit[0];
   assert.equal(act(id,...(hit?['sell',{symbol:hit,shares:v.positions[hit].units/1000}]:['next']))[0],200);
  }
  return read(id).final;
 }
 // A new account from the first rules: one round that ended 12% up, worth $560.
 function veteran(id){
  db.prepare('INSERT INTO kalari_sample_v1 VALUES(?,?)').run(id,JSON.stringify({run:randomUUID(),tape:'V2-1',rev:40,step:38,
   receipt:null,cash:7100,positions:{COVE:{units:12000}},last:null}));
  assert.equal(act(id,'next')[0],200);
  return read(id).final;
 }
 function enter(id='a'){
  assert.equal(send(id,'claim',{run:veteran(id).run}),200);
  assert.equal(book(id).cash,56000);
 }
 return {db,restart,read,book,act,send,day,veteran,enter,at:time=>{now=time;},sweep:()=>api.sweep()};
}
