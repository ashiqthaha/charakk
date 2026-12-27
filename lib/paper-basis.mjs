// Attached to the last confirmed fill. Older writers replace that record,
// so an untracked fill cannot leave a stale basis behind on re-upgrade.
export function paperBasis(last,symbol,held,side,shares,price){
 const costs={...last?.review?.costs};
 const before=held===0?0:costs[symbol];
 const known=Number.isSafeInteger(before)&&before>=0;
 const review={costs};
 if(!known){
  delete costs[symbol];
 }else if(side==='buy'){
  costs[symbol]=before+shares*price;
 }else{
  // Allocate average cost in whole cents. The remainder stays with open shares.
  const cost=Math.round(before*shares/held);
  if(held===shares)delete costs[symbol];
  else costs[symbol]=before-cost;
  review.exit={cost,proceeds:shares*price,realized:shares*price-cost};
 }
 return review;
}
