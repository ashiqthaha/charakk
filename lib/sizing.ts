export const sizingExample={cash:'500',quantity:'2.5',entry:'40',exit:'36'};

// Store cents and hundredths of a share. Check affordability before multiplying
// so even the largest affordable position stays within safe integer precision.
function hundredths(raw:string){
 if(!/^(?:\d{1,6}(?:\.\d{0,2})?|\.\d{1,2})$/.test(raw))return NaN;
 return Math.round(Number(raw)*100);
}

export function estimateRisk(input:typeof sizingExample){
 const cash=hundredths(input.cash),quantity=hundredths(input.quantity);
 const entry=hundredths(input.entry),exit=hundredths(input.exit);
 if(![cash,quantity,entry,exit].every(Number.isFinite))
  return {error:'Use numbers from 0 to 999,999.99 with up to two decimal places.'};
 if(!cash||!entry||!quantity)return {error:'Cash, shares and entry price must be above zero.'};
 if(exit>=entry)return {error:'Choose an exit below the entry price to explore a loss.'};
 if(quantity>Math.floor(cash*100/entry))return {error:'This costs more than your cash. Try fewer shares.'};
 const loss=(entry-exit)*quantity;
 return {perShare:(entry-exit)/100,dollars:loss/10000,percent:loss/cash};
}
