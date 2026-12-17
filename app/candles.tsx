import {replayCandles} from '../lib/candles';
import type {Quote} from '../lib/lab';

const price=(cents:number)=>'$'+(cents/100).toFixed(2);
export default function Candles({quote,day}:{quote:Quote;day:number}){
 const bars=replayCandles(quote,day);
 const low=Math.min(...bars.map(b=>b.low)),high=Math.max(...bars.map(b=>b.high));

 return <figure className="candles">
  <figcaption>Synthetic candles · Session {day} of 252</figcaption>
  <CandlePlot bars={bars} format={price} label={quote.symbol+' simulated session. Open '+price(bars[0].open)+', high '+price(high)+', low '+price(low)+', close '+price(quote.cents)}/>
  <details>
   <summary>Open, high, low &amp; close</summary>
   <p>Each candle illustrates one part of this completed session. Hollow bodies closed at or above their open. Filled bodies fell. Wicks mark highs and lows.</p>
   <p>Only session closes are replay prices. The first session opens at the simulator’s starting price. Practice orders use the displayed session close.</p>
   <div className="tableWrap" tabIndex={0}><table aria-label="Synthetic candle prices in dollars">
    <thead><tr>{['#','Open','High','Low','Close'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
    <tbody>{bars.map((b,i)=><tr key={i}><th scope="row">{i+1}</th>{[b.open,b.high,b.low,b.close].map((v,j)=><td key={j}>{price(v)}</td>)}</tr>)}</tbody>
   </table></div>
  </details>
 </figure>;
}

export function CandlePlot({bars,label,format}:{
 bars:{open:number;high:number;low:number;close:number}[];label:string;format:(value:number)=>string
}){
 const low=Math.min(...bars.map(b=>b.low)),high=Math.max(...bars.map(b=>b.high));
 const step=216/Math.max(1,bars.length-1);
 const ticks=[0,1,2,3,4].map(i=>high-(high-low)*i/4);
 const y=(n:number)=>low===high?90:160-140*(n-low)/(high-low);
 return <svg viewBox="0 0 328 180" role="img" aria-label={label}>
   {ticks.map((value,i)=>{
    if(i>0&&format(value)===format(ticks[i-1]))return null;
    return <g key={i} transform={'translate(0 '+y(value)+')'}>
     <path d="M6 0H235" stroke="#35483f" strokeDasharray="3 4"/>
     <text x="322" y="4" fontSize="11" textAnchor="end" fill="#bdcec6">{format(value)}</text>
    </g>;
   })}
   {bars.map(({open,high,low,close},i)=>{
    const color=close>=open?'#86efc1':'#ff9686';
    return <g key={i} transform={'translate('+(12+i*step)+' 0)'} stroke={color} strokeWidth="1.6">
     <line y1={y(high)} y2={y(low)}/>
     <rect x="-4.5" width="9" y={y(Math.max(open,close))} height={Math.max(1,Math.abs(y(open)-y(close)))} fill={close>=open?'#101c18':color}/>
    </g>;
   })}
  </svg>;
}
