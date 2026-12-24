// In-memory exercise only. Prices come from Replay's validated prefix.
export const newWallet=()=>({cash:5000,units:0,fills:[]});

export function currentClose(view,furthest,playing){
 if(!view||playing||view.steps<1||view.steps<furthest||view.steps!==view.windows.length)return null;
 const last=view.windows.at(-1);
 const price=last?.candle?.close;
 if(last?.coverage!=='traded'||!Number.isFinite(price)||price<=0)return null;
 return {step:view.steps,endMs:last.endMs,price};
}

// Compute cents from the decimal close and thousandths of a share. Do not
// pre-round the price, or let binary floating point add a cent at a boundary.
function cents(price,units,buy){
 const [digits,exponent='0']=String(price).split('e');
 const [whole,fraction='']=digits.split('.');
 const power=Number(exponent)-fraction.length-1;
 const numerator=BigInt(whole+fraction)*BigInt(units)*10n**BigInt(Math.max(power,0));
 const divisor=10n**BigInt(Math.max(-power,0));
 return Number((numerator+(buy?divisor-1n:0n))/divisor);
}

export function walletValue(wallet,quote){
 if(!wallet.units)return wallet.cash;
 if(!quote)return null;
 const total=wallet.cash+cents(quote.price,wallet.units,false);
 return Number.isSafeInteger(total)?total:null;
}

export function exerciseOrder(wallet,quote,side,quantity){
 if(!quote||!Number.isFinite(quote.price)||quote.price<=0||
    quote.step<(wallet.fills[0]?.step??1))return {error:'No current observed close.'};
 if(!['buy','sell'].includes(side)||typeof quantity!=='string'||!/^\d{1,5}(\.\d{1,3})?$/.test(quantity))
  return {error:'Enter shares with up to three decimal places.'};
 const units=Math.round(Number(quantity)*1000);
 const buy=side==='buy';
 if(!units||units>10000000)return {error:'Enter 0.001 to 10,000 shares.'};
 if(!buy&&units>wallet.units)return {error:'You cannot sell more than you hold.'};
 const total=cents(quote.price,units,buy);
 if(buy&&total>wallet.cash)return {error:'Insufficient practice cash.'};
 if(!total)return {error:'Sale would return less than one cent.'};
 const cash=wallet.cash+(buy?-total:total);
 const held=wallet.units+(buy?units:-units);
 if(!Number.isSafeInteger(cash)||held>10000000)return {error:'Outside exercise limits.'};
 const fill={...quote,side,units,total};
 return {total,next:{cash,units:held,fills:[fill,...wallet.fills]}};
}
