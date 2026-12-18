// The Sovereignty simulator's model: pure code, no DOM, shared by the page and by tools/test-sim.mjs.
// Price and macro model: Bitcoin24 v1.0 by Michael Saylor, Shirish Jajodia and Chaitanya Jain
// (github.com/bitcoin-model/bitcoin_model, commit 30c97a7). Cell references in comments.
// Taxes, borrowing and STRC are this simulator's own additions (see simulate()).
export const B24={
  price2024:65000,                                             // BTC!D4, $65K
  cases:{                                                      // BTC!E7:G9
    bear:{arr:.25,red:.005,floor:.18},
    base:{arr:.50,red:.025,floor:.20},
    bull:{arr:.75,red:.05, floor:.25}},
  supplyM:[19.802,19.966,20.13,20.295,20.401,20.484,20.566,20.648,20.701,20.742,20.783,
           20.824,20.85,20.871,20.892,20.912,20.925,20.935,20.946,20.956,20.963,20.968], // Macro!C21:X21, 2024..2045, millions
  world2024T:{gold:16,art:18,equity:115,realEstate:330,bonds:300,currency:120},        // Macro!C23:C28, $T
  inflationGrowth:.06, innovationGrowth:.03, cpi:.02,          // Macro!C7, C8, C42
  monetization:{gold:-.04,art:0,equity:.01,realEstate:-.02,bonds:-.04,currency:-.02}, // Macro!N5:N10
  dilution:{gold:.0175,art:.0125,equity:.01,realEstate:.02},   // Macro!AD5:AD8
  yields:{bonds:.07,currency:.02},                             // Macro!AD11:AD12, pre-tax
  mix:{equity:.30,realEstate:.50,bonds:.15,currency:.05},      // Individual!O5:O8
  assets:1e6, earnings:2e5, earningsGrowth:.05, incomeTax:.40, // Individual!D5, D7, D8, D9
  mortgageShare:.50, mortgageRate:.05,                         // Individual!AE4 (50% of real estate), AE5
  horizon:2045
};
// Individual!E11:Y15: Bitcoin24's five strategies, as in the workbook. convert = share of non-real-estate assets moved
// to BTC in year one, excess = share of excess earnings put into BTC, extraMortgage = new loan as a share of real estate value.
export const B24_STRATEGIES=[
  {name:'Normie',      convert:0,  excess:0,  extraMortgage:0,   save:.25},
  {name:'BTC 10%',     convert:.1, excess:.1, extraMortgage:0,   save:.25},
  {name:'BTC Maxi',    convert:.8, excess:.8, extraMortgage:0,   save:.25},
  {name:'Double Maxi', convert:1,  excess:1,  extraMortgage:.25, save:.25},
  {name:'Triple Maxi', convert:1,  excess:1,  extraMortgage:.5,  save:.5}
];
// The simulator's strategies: the first four of Bitcoin24's, then Double Dipper (the simulator's own): Double Maxi's
// moves, with half of everything it buys going into STRC instead of bitcoin. strc = the share of the converted assets,
// the new loan and the savings that goes into STRC.
export const STRATEGIES=[...B24_STRATEGIES.slice(0,4),
  {name:'Double Dipper', convert:1,  excess:1,  extraMortgage:.25, save:.25, strc:.5}];
const capGrowth=k=>B24.inflationGrowth+B24.innovationGrowth+B24.monetization[k]; // Macro rows 55-60
const impliedReturn=k=>(1+capGrowth(k))/(1+B24.dilution[k])-1;                   // Macro rows 69-72

// Two cases Bitcoin24 does not have, so the simulator can show bitcoin losing (the simulator's own).
// fallTo: the price slides to this share of today's price over `over` years; then it grows `grow` a year.
export const LOSING={
  broken:{fallTo:.10,over:2,grow:0},   // falls 90% by the second year and never comes back
  flat:  {fallTo:1,  over:0,grow:0}};  // stays at today's price in dollars
// Bitcoin since: the closing price at two year ends (blockchain.com market price), for the page's "what has to be true".
export const PAST=[{year:2021,price:46250},{year:2016,price:965}];
// STRC against bitcoin (the simulator's own rule, from STRC's record): it starts at `now`, its price on 17 December 2026, then
// trades at $100 less half as many per cent as bitcoin is below its highest yearly price since the start (26 June 2026: bitcoin 52% below its high, STRC at $74.57). Below `cover`, Strategy's
// 853,500 bitcoin are worth less than the $20.8B it owed in notes and preferred stock on 30 September 2026 (10-Q), so the
// dividend stops and STRC is worth at most its share of that bitcoin.
export const STRC_RULE={now:.92,beta:.5,cover:24400};

function defaultAssumptions(){
  const c=B24.cases;
  return {
    cases:{bear:Object.assign({},c.bear),base:Object.assign({},c.base),bull:Object.assign({},c.bull)},
    mix:Object.assign({},B24.mix),
    returns:{equity:impliedReturn('equity'),realEstate:impliedReturn('realEstate'),bonds:B24.yields.bonds,currency:B24.yields.currency},
    eqGain:.30,                                            // the simulator's own: share of your shares' value that is untaxed gain
    incomeTax:B24.incomeTax, earningsGrowth:B24.earningsGrowth, mortgageShare:B24.mortgageShare, mortgageRate:B24.mortgageRate,
    ease:{after:B24.horizon, floor:B24.cpi, halfLife:5}    // the simulator's own: see eased()
  };
}
// The simulator's own long-run rule, not Bitcoin24's: after the year `after`, a yearly growth rate above `floor`
// eases toward it, the gap halving every `halfLife` years. It is used for your inflation and for bitcoin's growth,
// so neither compounds at its early rate forever. ease = null leaves rates as they are.
function eased(rate,year,ease){
  if(!ease||year<=ease.after||!(rate>ease.floor))return rate;
  return ease.floor+(rate-ease.floor)*Math.pow(0.5,(year-ease.after)/ease.halfLife);
}
// Macro row 52: ARR(2025) = 2025 ARR; ARR(y) = MAX(ARR(y-1) - reduction, steady state).
function arrFor(c,year){let a=c.arr;for(let y=2026;y<=year;y++)a=Math.max(a-c.red,c.floor);return a;}
// World assets other than BTC, in $: each class compounds at its own market-cap growth (Macro rows 23-28).
function worldOther(year){let t=0;for(const k in B24.world2024T)t+=B24.world2024T[k]*1e12*Math.pow(1+capGrowth(k),year-2024);return t;}
// BTC supply in coins (Macro row 21); held at the 2045 figure after 2045.
function supply(year){const y=Math.min(Math.max(year,2024),2045);return B24.supplyM[y-2024]*1e6;}
// The power-law trend used by the first version of this simulator.
function powerLaw(year){const d=(Date.UTC(year,8,24)-Date.UTC(2009,0,3))/864e5;return 1.0117e-17*Math.pow(d,5.82);}

// Price per year from startYear to endYear.
// model 'b24': price(startYear) = startPrice, then Bitcoin24's calendar-year ARR through 2045. After 2045
// (the simulator's own extension, not Bitcoin24): BTC grows with the other world assets, so its share stays at the 2045 level.
// model 'power': power-law trend times mult for every year.
// o.ease (optional): after ease.after, each year's growth eases toward ease.floor (see eased()).
// o.cycle (optional, the simulator's own): {depth, shrink}. A four-year cycle around the smooth path: a high in the years
// bitcoin's own highs fall on (2013, 2017, 2021, 2025, so next 2029, 2033 ...), then in the next year the price falls from
// that high (crashes are fast), then it is back on the path for two years. The first fall is `depth`; each later one is `shrink` times the one before (default 0.85), as
// bitcoin matures. The high sits as far above the path as the low sits below it, so the path's level is unchanged. price2045 and share2045 always come from the smooth path.
function withCycles(trend,y0,cycle,E){
  const cyc=trend.slice();
  if(!cycle||!(cycle.depth>0))return cyc;
  let k=0;
  for(let i=1;i+1<trend.length;i++){
    if((y0+i-2025)%4!==0)continue;                                       // a high year
    const d=Math.min(0.95,cycle.depth)*Math.pow(cycle.shrink??0.85,k++);
    const up=Math.sqrt((trend[i+1]/trend[i])/(1-d));                     // above the path at the high, below it at the low
    cyc[i]=trend[i]*up;cyc[i+1]=cyc[i]*(1-d);
  }
  return cyc;
}
function pricePath(o){
  const y0=o.startYear,y1=o.endYear,h=B24.horizon,price=[],E=o.ease||null;
  if(o.losing){                                                          // Broken or Flat: the same in both price models
    const L=o.losing;let p=o.startPrice;price.push(p);
    for(let y=y0+1;y<=y1;y++){p*=y-y0<=L.over?Math.pow(L.fallTo,1/L.over):1+L.grow;price.push(p);}
  }else if(o.model==='power'&&o.startPrice){                             // the power law from today's real price
    // gap = today's price as a share of the trend. endGap: where that share is by 2035 (null = it stays where it is).
    const g0=o.startPrice/powerLaw(y0),g1=o.endGap==null?g0:o.endGap(g0),by=Math.max(y0+1,2035);
    const at=y=>powerLaw(y)*g0*Math.pow(g1/g0,Math.min(1,(y-y0)/(by-y0)));
    for(let y=y0;y<=y1;y++){
      if(y===y0)price.push(o.startPrice);
      else price.push(price[price.length-1]*(1+eased(at(y)/at(y-1)-1,y,E)));
    }
  }else if(o.model==='power'){
    for(let y=y0;y<=y1;y++){
      if(!E||y<=Math.max(y0,E.after))price.push(powerLaw(y)*o.mult);
      else price.push(price[price.length-1]*(1+eased(powerLaw(y)/powerLaw(y-1)-1,y,E)));
    }
  }else{
    let p=o.startPrice;price.push(p);
    for(let y=y0+1;y<=y1;y++){p*=1+eased(y<=h?arrFor(o.c,y):worldOther(y)/worldOther(y-1)-1,y,E);price.push(p);}
  }
  const ph=(h>=y0&&h<=y1)?price[h-y0]:NaN,cap=ph*supply(h),other=worldOther(h);
  const trend=price.slice(),cyc=withCycles(trend,y0,o.cycle,E);
  return {startYear:y0,endYear:y1,price:cyc,trend,price2045:ph,cap2045:cap,world2045:cap+other,share2045:cap/(cap+other)};
}
// The Bitcoin24 price for a year, anchored like the workbook at 2024 and $65K.
function modelPrice(c,year){return pricePath({model:'b24',c,startYear:2024,startPrice:B24.price2024,endYear:year}).price[year-2024];}

function normMix(m){
  const t=m.equity+m.realEstate+m.bonds+m.currency;
  if(!(t>0))return {equity:0,realEstate:0,bonds:0,currency:1};
  return {equity:m.equity/t,realEstate:m.realEstate/t,bonds:m.bonds/t,currency:m.currency/t};
}

// Bitcoin-backed credit gets cheaper as bitcoin matures (the simulator's own rule): a rate r given for year y0 moves in a
// straight line to `end` by `year`, then stays there. With end == null the rate stays r.
function toward(r,end,year,y,y0){return end==null?r:r+(end-r)*Math.min(1,Math.max(0,(y-y0)/Math.max(1,year-y0)));}

// One life, year by year from startYear to endYear. s is the freedom year (Infinity = never).
// p: {startYear,endYear,stack,assets,earnings,save,strategy,mix,returns,tax,earningsGrowth,mortgageShare,mortgageRate,
//     spend,inflation,  basis,cgt,path,borrow:{rate,rateEnd,rateYear,maxLtv,liqLtv},strc:{share,rate,rateEnd,rateYear,roc},ease,workGap,
//     strcSave (share of each year's savings into STRC; default the strategy's strc)}
// With cgt 0 and path 'sell' this is the Bitcoin24-based model of the first version exactly.
// Additions (the simulator's own, not Bitcoin24):
//   basis: average cost per BTC of the starting stack. Bitcoin bought later adds its cost. Sales use average cost.
//   cgt:   tax on gains when bitcoin (or STRC past its cost) is sold.
//   eqGain: the share of your shares' value today that is gain. Selling shares, to buy bitcoin today or to live on later,
//          is taxed at cgt on that gain. Left out = no tax on shares, as in Bitcoin24.
//   strcStress: STRC falls with bitcoin and its dividend can stop (STRC_RULE). Left out = always $100, always paid.
//   path:  how living costs are paid once free, after shares, bonds and cash run out:
//          'sell'   sell bitcoin, paying tax on the gain;
//          'borrow' borrow against the bitcoin up to maxLtv; interest (rate) is added to the loan each year; past
//                   the cap, bitcoin is sold (with tax) to cover costs and to pay the loan back down to the cap.
//                   If the loan ever reaches liqLtv of the bitcoin's value, the lender liquidates: the run fails;
//          'strc'   in the freedom year, swap a share of the bitcoin (taxed) for STRC at its $100 par. Its dividends
//                   (rate) pay costs first, then shares, bonds and cash, then bitcoin sales, and last STRC itself,
//                   sold at $100. With roc, dividends are a return of capital: tax-free until they have returned
//                   your cost, then taxed as gains.
function simulate(p,price,s,lite){
  const y0=p.startYear,st=p.strategy,m=normMix(p.mix),r=p.returns,p0=price[0],nonRE=1-m.realEstate;
  const cgt=p.cgt||0,path=p.path||'sell',B=p.borrow||{rate:0,maxLtv:0,liqLtv:1},S=p.strc||{share:0,rate:0,roc:true};
  let re=p.assets*m.realEstate;                                          // Individual!D28
  const extra=st.extraMortgage*re;                                       // Individual!T14/Y14
  // STRC as savings (the simulator's own): strcMove of what the strategy moves today, and strcSave of each year's
  // savings, buy STRC at its $100 stated amount instead of bitcoin.
  const strcMove=st.strc||0,strcSave=p.strcSave!=null?p.strcSave:(st.strc||0);
  const eg=p.eqGain,swapTax=eg!=null?st.convert*m.equity*p.assets*eg*cgt:0; // tax on the shares sold to make the move
  const moved=st.convert*nonRE*p.assets+extra-swapTax,strc0=moved*strcMove;
  const bought0=(moved-strc0)/p0;
  let btc=p.stack+bought0;                                               // Individual!D26, D23
  let basis=p.stack*(p.basis!=null?p.basis:p0)+bought0*p0;               // total cost of the bitcoin held
  let eq=p.assets*m.equity*(1-st.convert),                               // Individual!D27
      bd=p.assets*m.bonds*(1-st.convert),                                // Individual!D29
      cu=p.assets*m.currency*(1-st.convert);                             // Individual!D30
  let eqBasis=eq*(1-(eg||0));                                            // what those shares cost
  let debt=p.mortgageShare*re+extra;                                     // Individual!D32
  let excess=p.save*p.earnings;                                          // Individual!D20 (year one is not invested)
  let earn=p.earnings;                                                   // this year's pay
  const W=p.workGap===true;  // the simulator's own: while working, costs your pay leaves uncovered come out of savings, then assets
  let loan=0,strc=strc0,strcBasis=strc0,taxPaid=swapTax,taxBtc=0,peakLtv=0; // taxBtc: bitcoin given up to pay tax
  // strc counts stated dollars ($100 a share); f is what each of them trades for this year, pays whether the dividend is paid
  const stress=p.strcStress===true;let f=1,pays=true,hi=p0;
  const sellEq=(cash)=>{                                                 // sell shares to raise `cash` after tax; returns what is missing
    if(!(cash>0)||!(eq>0))return Math.max(0,cash);
    if(eg==null){const t=Math.min(eq,cash);eq-=t;return cash-t;}
    const gf=Math.max(0,(eq-eqBasis)/eq),per=1-gf*cgt,v=Math.min(eq,cash/per);
    taxPaid+=v*gf*cgt;eqBasis-=v*(eqBasis/eq);eq-=v;return Math.max(0,cash-v*per);
  };
  const netStart=btc*p0+eq+re+bd+cu+strc-debt,rows=[];
  let ok=true,failYear=null,failReason=null,forced=0;
  const fail=(why)=>{if(ok)failReason=why;ok=false;};
  const loanRate=(y)=>toward(B.rate,B.rateEnd,B.rateYear??p.endYear,y,y0),divRate=(y)=>toward(S.rate,S.rateEnd,S.rateYear??p.endYear,y,y0);
  // Sell enough bitcoin to raise `cash` after tax. Returns [coins sold, cash still missing].
  // keepLtv: while borrowing at the cap, part of each sale also repays the loan so it stays at the cap.
  const sellFor=(cash,px,keepLtv=0)=>{
    if(cash<=0)return [0,0];
    if(btc<=0)return [0,cash];
    const avg=basis/btc,gain=Math.max(0,px-avg),per=Math.max(1e-9,px-gain*cgt-keepLtv*px);
    let n=cash/per,left=0;
    if(n>btc){left=(n-btc)*per;n=btc;}
    taxPaid+=n*gain*cgt;taxBtc+=n*gain*cgt/px;basis-=n*avg;btc-=n;loan=Math.max(0,loan-keepLtv*n*px);
    return [n,left];
  };
  // STRC's dividend for the year: with roc, a tax-free return of capital until it has returned the cost, then taxed as a
  // gain; without it, taxed as income. Returns the dividend after tax.
  const dividend=(y)=>{
    if(!(strc>0)||!pays)return 0;
    const div=strc*divRate(y);let tax;
    if(S.roc){const back=Math.min(div,strcBasis);strcBasis-=back;tax=(div-back)*cgt;}
    else tax=div*p.tax;
    taxPaid+=tax;return div-tax;
  };
  // Sell STRC at this year's price to raise `cash` after tax; returns the cash still missing.
  const sellStrc=(cash)=>{
    if(!(cash>0)||!(strc>0))return cash;
    const gf=Math.max(0,(strc*f-strcBasis)/(strc*f)),per=Math.max(1e-9,f*(1-gf*cgt));
    const v=Math.min(strc,cash/per);
    taxPaid+=v*f*gf*cgt;strcBasis-=v*(strcBasis/strc);strc-=v;return cash-v*per;
  };
  const E=p.ease||null;
  let spend=0;
  for(let y=y0;y<=p.endYear;y++){
    const i=y-y0,px=price[i];
    spend=!E||y<=E.after?p.spend*Math.pow(1+p.inflation,i):spend*(1+eased(p.inflation,y,E)); // your costs this year
    let bought=0,sold=0,income=0;
    if(stress){if(px>hi)hi=px;pays=px>=STRC_RULE.cover;f=Math.max(.01,Math.min(i?1-STRC_RULE.beta*(1-px/hi):STRC_RULE.now,px/STRC_RULE.cover));}
    if(i>0){
      eq*=1+r.equity;re*=1+r.realEstate;                                // Individual rows 27-28
      bd*=1+r.bonds*(1-p.tax);cu*=1+r.currency*(1-p.tax);                // rows 29-30, yields taxed
      debt*=1+p.mortgageRate;                                            // row 32, interest capitalised
      excess*=1+p.earningsGrowth;                                        // row 20
      earn*=1+p.earningsGrowth;
      if(loan>0)loan*=1+loanRate(y);                                     // interest added to the bitcoin loan
    }
    const short=W&&y<s?Math.max(0,spend-(1-p.save)*earn):0;              // costs the rest of your pay does not cover
    if(i>0&&y<s&&strc>0){income=dividend(y);strc+=income/f;strcBasis+=income;} // while working, STRC's dividend is reinvested
                                                                         // (from next year, like every other return)
    if(i>0&&y<s){
      const inv0=Math.max(0,excess-short);                               // savings go to costs first
      const toStrc=inv0*strcSave,inv=inv0-toStrc;
      strc+=toStrc/f;strcBasis+=toStrc;
      bought=inv*st.excess/px;btc+=bought;basis+=inv*st.excess;          // row 22
      const rest=inv*(1-st.excess);
      if(nonRE>0){eq+=rest*m.equity/nonRE;eqBasis+=rest*m.equity/nonRE;bd+=rest*m.bonds/nonRE;cu+=rest*m.currency/nonRE;}
      else cu+=rest;
    }
    if(short>excess){                                                    // and what savings cannot cover comes out of
      let gap=short-excess,t;                                            // shares, bonds and cash, then bitcoin
      gap=sellEq(gap);
      t=Math.min(bd,gap);bd-=t;gap-=t;
      t=Math.min(cu,gap);cu-=t;gap-=t;
      if(gap>0){const [n,left]=sellFor(gap,px);sold+=n;if(sellStrc(left)>1e-6*spend)fail('ran out');}
    }
    if(y>=s){                                                            // free: no earnings
      if(path==='strc'&&y===s&&S.share>0&&btc>0){                         // the swap, once, in the freedom year
        const coins=btc*S.share,avg=basis/btc,gain=Math.max(0,px-avg),tax=coins*gain*cgt;
        taxPaid+=tax;taxBtc+=tax/px;basis-=coins*avg;btc-=coins;sold+=coins;
        strc+=(coins*px-tax)/f;strcBasis+=coins*px-tax;
      }
      let need=spend,t;
      if(strc>0){                                                        // dividends first
        income=dividend(y);
        if(income>=need){cu+=income-need;need=0;}else need-=income;
      }
      need=sellEq(need);                                                 // then equity, bonds, cash
      t=Math.min(bd,need);bd-=t;need-=t;
      t=Math.min(cu,need);cu-=t;need-=t;
      if(path==='borrow'){
        if(loan>0){                                                      // the loan's riskiest point: after interest
          const pre=btc*px>0?loan/(btc*px):Infinity;                      // and the new price, before any sale
          if(pre>peakLtv)peakLtv=pre;
          if(pre>=B.liqLtv)fail('liquidated');                           // the lender liquidates
        }
        const cap=B.maxLtv*btc*px;
        if(loan>cap){                                                    // interest pushed the loan past the cap:
          const avg=btc>0?basis/btc:0,q=px-Math.max(0,px-avg)*cgt;         // sell to pay it back down to the cap
          const n=Math.min(btc,(loan-cap)/Math.max(1e-9,q-B.maxLtv*px));
          taxPaid+=n*Math.max(0,px-avg)*cgt;taxBtc+=n*Math.max(0,px-avg)*cgt/px;basis-=n*avg;btc-=n;sold+=n;loan-=n*q;forced+=n;
        }
        const room=Math.max(0,B.maxLtv*btc*px-loan),take=Math.min(need,room);
        loan+=take;need-=take;
      }
      if(need>0){const [n,left]=sellFor(need,px,path==='borrow'&&loan>0?B.maxLtv:0);sold+=n;need=left;}
      need=sellStrc(need);                                               // last, sell STRC
      if(need>1e-6*spend)fail('ran out');                                // costs not met this year
    }
    const col=btc*px,ltv=col>0?loan/col:(loan>0?Infinity:0);
    if(ltv>peakLtv)peakLtv=ltv;
    if(path==='borrow'&&loan>0&&ltv>=B.liqLtv)fail('liquidated');
    const assets=col+eq+re+bd+cu+strc*f,net=assets-debt-loan;
    if(y>=s&&!(net>0))fail('underwater');
    if(!lite)rows.push({y,price:px,btc,eq,re,bd,cu,debt,loan,strc:strc*f,assets,net,owed:cgt*(Math.max(0,col-basis)+(eg==null?0:Math.max(0,eq-eqBasis))+Math.max(0,strc*f-strcBasis)),spend,sold,bought,income,taxPaid,taxBtc,ltv});
    if(!ok&&failYear==null){failYear=y;if(lite)break;}                   // the first year that fails
  }
  // How far bitcoin could fall at the loan's riskiest point before a lender would liquidate it.
  const crashMargin=peakLtv>0?Math.max(0,1-peakLtv/B.liqLtv):1;
  return {ok,rows,netStart,taxPaid,taxBtc,peakLtv,crashMargin,failYear,failReason,forced};
}
// Freedom year: the earliest year from startYear to sMax that stays solvent through endYear.
function solve(p,price,sMax){
  if(p.workGap&&!(p.earnings>0))sMax=p.startYear;                        // no pay, no working years: now or never
  for(let s=p.startYear;s<=sMax;s++){const r=simulate(p,price,s);if(r.ok)return Object.assign({s},r);}
  return Object.assign({s:null},simulate(p,price,Infinity));
}

// ---------------------------------------------------------------- many price paths (the simulator's own)
// Each path multiplies the smooth price by a random walk whose middle is the smooth path: half of paths end above it, half
// below. `swing` is the page's slider: the worst fall, high to low, in a typical path around a flat trend. It sets the yearly
// volatility (swingVol, fitted by tools/fit-swing.mjs), which eases to half by 2050 as bitcoin matures and stays there.
const SWING=[[0,0],[.1,.0308],[.2,.0653],[.3,.1044],[.4,.1495],[.5,.2029],[.6,.2682],[.7,.3524],[.77,.4302],[.85,.5553],[1,1]];
function swingVol(swing){
  for(let i=1;i<SWING.length;i++)if(swing<=SWING[i][0]){const [a,u]=SWING[i-1],[b,v]=SWING[i];return u+(v-u)*(Math.max(0,swing)-a)/(b-a);}
  return 1;
}
function normals(seed){ // a small repeatable generator, so the same inputs always give the same answer
  let a=seed>>>0;
  const u=()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
  return ()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
}
// The random part of each path, for `n` paths (in mirrored pairs) over `years` yearly steps, at a volatility of 1.
const WALKS=new Map();
function walks(n,years,matureStep){
  const key=n+'/'+years+'/'+matureStep;if(WALKS.has(key))return WALKS.get(key);
  const g=normals(21000000),out=[];
  for(let k=0;k<n/2;k++){
    const a=new Float64Array(years+1),b=new Float64Array(years+1);
    for(let j=1;j<=years;j++){const v=g()*(1-.5*Math.min(1,(j-1)/Math.max(1,matureStep-1)));a[j]=a[j-1]+v;b[j]=-a[j];}
    out.push(a,b);
  }
  WALKS.set(key,out);return out;
}
// The smooth price turned into n random ones. 2050 is the year the volatility has halved.
function randomPaths(trend,swing,n,startYear){
  const v=swingVol(swing),T=trend.length-1,W=walks(n,T,Math.max(1,2050-startYear));
  return W.map(w=>{const q=new Float64Array(T+1);for(let j=0;j<=T;j++)q[j]=trend[j]*Math.exp(v*w[j]);return q;});
}
// The earliest freedom year in one path (stopping later never hurts, so a binary search finds it). Infinity = none.
function earliest(p,price,sMax){
  let lo=p.startYear,hi=p.workGap&&!(p.earnings>0)?p.startYear:sMax;
  if(!simulate(p,price,hi,true).ok)return Infinity;
  while(lo<hi){const mid=(lo+hi)>>1;if(simulate(p,price,mid,true).ok)hi=mid;else lo=mid+1;}
  return lo;
}
// The freedom year that works in half of the paths, and in nine of ten. null = not by sMax.
function odds(p,paths,sMax){
  const e=paths.map(q=>earliest(p,q,sMax)).sort((a,b)=>a-b),n=e.length,at=x=>{const y=e[Math.ceil(x*n)-1];return isFinite(y)?y:null;};
  return {half:at(.5),nine:at(.9),reach:e.filter(isFinite).length/n};
}
// If you stop in year s, the year the money runs out in a bad path (one in ten) and in the middle one. Infinity = never.
function lasts(p,paths,s){
  const e=paths.map(q=>simulate(p,q,s,true).failYear??Infinity).sort((a,b)=>a-b);
  return {bad:e[Math.floor(.1*e.length)],middle:e[Math.floor(.5*e.length)]};
}
// A price that grows g a year from today's, to the end of the plan.
const steady=(p,startPrice,g)=>Array.from({length:p.endYear-p.startYear+1},(_,i)=>startPrice*Math.pow(1+g,i));
// The yearly growth above which strategy `a` leaves you richer in `year` than strategy `b`, after the tax you would owe, both
// still working. null = none found.
function growthToBeat(a,b,startPrice,year){
  const i=year-a.startYear,left=(p,q)=>{const z=simulate(p,q,Infinity).rows[i];return z.net-z.owed;}; // owed: tax on gains not yet sold
  const gap=g=>{const q=steady(a,startPrice,g);return left(a,q)-left(b,q);};
  let lo=-.3,hi=.8;if(gap(hi)<=0)return null;if(gap(lo)>=0)return lo;
  for(let k=0;k<22;k++){const m=(lo+hi)/2;if(gap(m)>0)hi=m;else lo=m;}
  return hi;
}
// The yearly growth bitcoin needs for stopping in year s to work in nine of ten paths. 0 = none needed, null = over 200%.
function growthToStop(p,startPrice,s,swing,n){
  const v=g=>randomPaths(steady(p,startPrice,g),swing,n,p.startYear).filter(q=>simulate(p,q,s,true).ok).length>=.9*n;
  if(v(0))return 0;let lo=0,hi=2;if(!v(hi))return null;
  for(let k=0;k<9;k++){const m=(lo+hi)/2;if(v(m))hi=m;else lo=m;}
  return hi;
}

export { swingVol, randomPaths, earliest, odds, lasts, growthToBeat, growthToStop, capGrowth, impliedReturn, defaultAssumptions, eased, withCycles, toward, arrFor, worldOther, supply, powerLaw, pricePath, modelPrice, normMix, simulate, solve };
