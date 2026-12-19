// The Sovereignty simulator's model: pure code, no DOM, shared by the page and by tools/test-sim.mjs.
// Price and macro model: Bitcoin24 v1.0 by Michael Saylor, Shirish Jajodia and Chaitanya Jain
// (github.com/bitcoin-model/bitcoin_model, commit 30c97a7). Cell references in comments.
// Taxes, borrowing (incl. ring-fenced collateral), STRC holdings/cashflow, cash-wall shocks and symmetric equity volatility are this simulator's additions.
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
export const B24_STRATEGIES=[
  {name:'Normie',      convert:0,  excess:0,  extraMortgage:0,   save:.25},
  {name:'BTC 10%',     convert:.1, excess:.1, extraMortgage:0,   save:.25},
  {name:'BTC Maxi',    convert:.8, excess:.8, extraMortgage:0,   save:.25},
  {name:'Double Maxi', convert:1,  excess:1,  extraMortgage:.25, save:.25},
  {name:'Triple Maxi', convert:1,  excess:1,  extraMortgage:.5,  save:.5}
];
export const STRATEGIES=[...B24_STRATEGIES.slice(0,4),
  {name:'Double Dipper', convert:1,  excess:1,  extraMortgage:.25, save:.25, strc:.5}];
const capGrowth=k=>B24.inflationGrowth+B24.innovationGrowth+B24.monetization[k]; // Macro rows 55-60
const impliedReturn=k=>(1+capGrowth(k))/(1+B24.dilution[k])-1;                   // Macro rows 69-72

export const LOSING={
  broken:{fallTo:.10,over:2,grow:0},
  flat:  {fallTo:1,  over:0,grow:0}};
export const PAST=[{year:2021,price:46250},{year:2016,price:965}];
export const STRC_RULE={now:.92,beta:.5,cover:24400};
export const EQ_VOL=0.16, EQ_CORR=0.35;

function defaultAssumptions(){
  const c=B24.cases;
  return {
    cases:{bear:Object.assign({},c.bear),base:Object.assign({},c.base),bull:Object.assign({},c.bull)},
    mix:Object.assign({},B24.mix),
    returns:{equity:impliedReturn('equity'),realEstate:impliedReturn('realEstate'),bonds:B24.yields.bonds,currency:B24.yields.currency},
    eqGain:.30,
    eqVol:EQ_VOL,
    incomeTax:B24.incomeTax, earningsGrowth:B24.earningsGrowth, mortgageShare:B24.mortgageShare, mortgageRate:B24.mortgageRate,
    ease:{after:B24.horizon, floor:B24.cpi, halfLife:5}
  };
}
function eased(rate,year,ease){
  if(!ease||year<=ease.after||!(rate>ease.floor))return rate;
  return ease.floor+(rate-ease.floor)*Math.pow(0.5,(year-ease.after)/ease.halfLife);
}
function arrFor(c,year){let a=c.arr;for(let y=2026;y<=year;y++)a=Math.max(a-c.red,c.floor);return a;}
function worldOther(year){let t=0;for(const k in B24.world2024T)t+=B24.world2024T[k]*1e12*Math.pow(1+capGrowth(k),year-2024);return t;}
function supply(year){const y=Math.min(Math.max(year,2024),2045);return B24.supplyM[y-2024]*1e6;}
function powerLaw(year){const d=(Date.UTC(year,8,24)-Date.UTC(2009,0,3))/864e5;return 1.0117e-17*Math.pow(d,5.82);}

function withCycles(trend,y0,cycle){
  const cyc=trend.slice();
  if(!cycle||!(cycle.depth>0))return cyc;
  let k=0;
  for(let i=1;i+1<trend.length;i++){
    if((y0+i-2025)%4!==0)continue;
    const d=Math.min(0.95,cycle.depth)*Math.pow(cycle.shrink??0.85,k++);
    const up=Math.sqrt((trend[i+1]/trend[i])/(1-d));
    cyc[i]=trend[i]*up;cyc[i+1]=cyc[i]*(1-d);
  }
  return cyc;
}
function pricePath(o){
  const y0=o.startYear,y1=o.endYear,h=B24.horizon,price=[],E=o.ease||null;
  if(o.losing){
    const L=o.losing;let p=o.startPrice;price.push(p);
    for(let y=y0+1;y<=y1;y++){p*=y-y0<=L.over?Math.pow(L.fallTo,1/L.over):1+L.grow;price.push(p);}
  }else if(o.model==='power'&&o.startPrice){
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
  const trend=price.slice(),cyc=withCycles(trend,y0,o.cycle);
  return {startYear:y0,endYear:y1,price:cyc,trend,price2045:ph,cap2045:cap,world2045:cap+other,share2045:cap/(cap+other)};
}
function modelPrice(c,year){return pricePath({model:'b24',c,startYear:2024,startPrice:B24.price2024,endYear:year}).price[year-2024];}

function normMix(m){
  const t=m.equity+m.realEstate+m.bonds+m.currency;
  if(!(t>0))return {equity:0,realEstate:0,bonds:0,currency:1};
  return {equity:m.equity/t,realEstate:m.realEstate/t,bonds:m.bonds/t,currency:m.currency/t};
}
function toward(r,end,year,y,y0){return end==null?r:r+(end-r)*Math.min(1,Math.max(0,(y-y0)/Math.max(1,year-y0)));}

// Helper: STRC market price per $1 of $100 stated par at Day 0.
function strcFactor0(p0,stress){
  return stress?Math.max(.01,Math.min(STRC_RULE.now,p0/STRC_RULE.cover)):1;
}

// Precomputes invariant schedules and initial balances for `p` so Monte Carlo loops run zero-allocation scalar math.
function prep(p){
  const y0=p.startYear,y1=p.endYear,T=y1-y0,st=p.strategy,m=normMix(p.mix),r=p.returns,nonRE=1-m.realEstate;
  const cgt=p.cgt||0,path=p.path||'sell',pathCode=path==='borrow'?1:path==='strc'?2:0;
  const B=p.borrow||{rate:0,maxLtv:0,liqLtv:1},S=p.strc||{share:0,rate:0,roc:true};
  const pledge=B.pledge!=null?Math.min(1,Math.max(.05,B.pledge)):1;
  const marginLtv=B.marginLtv!=null?B.marginLtv:Math.max(0,B.liqLtv-.10);
  const re0=p.assets*m.realEstate,extra=st.extraMortgage*re0;
  const strcMove=st.strc||0,strcSave=p.strcSave!=null?p.strcSave:strcMove;
  const hasEg=p.eqGain!=null,eg=p.eqGain||0;
  const swapTax=hasEg?st.convert*m.equity*p.assets*eg*cgt:0;
  const moved=st.convert*nonRE*p.assets+extra-swapTax,strcMoveCash=moved*strcMove,btcCash0=moved-strcMoveCash;
  const strcNow=Math.max(0,p.strcNow||0),strcNowBasis=p.strcNowBasis!=null?p.strcNowBasis:strcNow;
  const eq0=p.assets*m.equity*(1-st.convert),bd0=p.assets*m.bonds*(1-st.convert),cu0=p.assets*m.currency*(1-st.convert);
  const eqBasis0=eq0*(1-eg),debt0=p.mortgageShare*re0+extra;
  const spends=new Float64Array(T+1),loanRates=new Float64Array(T+1),divRates=new Float64Array(T+1);
  const E=p.ease||null,lYear=B.rateYear??y1,dYear=S.rateYear??y1;
  const cw=p.cashWall,cwAmt=cw&&cw.amount>0?cw.amount:0,cwYear=cw&&cw.year?cw.year:-1;
  let sp=0;
  for(let i=0;i<=T;i++){
    const y=y0+i;
    sp=!E||y<=E.after?p.spend*Math.pow(1+p.inflation,i):sp*(1+eased(p.inflation,y,E));
    spends[i]=sp+(y===cwYear?cwAmt:0);
    loanRates[i]=toward(B.rate,B.rateEnd,lYear,y,y0);
    divRates[i]=toward(S.rate,S.rateEnd,dYear,y,y0);
  }
  return {
    y0,y1,T,stExcess:st.excess,nonRE,cgt,pathCode,maxLtv:B.maxLtv,liqLtv:B.liqLtv,marginLtv,pledge,
    sShare:S.share,sRoc:!!S.roc,tax:p.tax,
    stack:p.stack,hasBasis:p.basis!=null,pBasis:p.basis||0,
    re0,strcMoveCash,strcNow,strcNowBasis,btcCash0,eq0,bd0,cu0,eqBasis0,debt0,swapTax,strcSave,hasEg,eg,
    excess0:p.save*p.earnings,earn0:p.earnings,keepPay:1-p.save,
    workGap:p.workGap===true,stress:p.strcStress===true,
    eqG:1+r.equity,reG:1+r.realEstate,bdG:1+r.bonds*(1-p.tax),cuG:1+r.currency*(1-p.tax),
    mortG:1+p.mortgageRate,earnG:1+p.earningsGrowth,
    eqRest:nonRE>0?m.equity/nonRE:0,bdRest:nonRE>0?m.bonds/nonRE:0,cuRest:nonRE>0?m.currency/nonRE:1,
    spends,loanRates,divRates
  };
}

// Ultra-fast zero-allocation simulation for Monte Carlo paths.
function simFast(P,price,s,earlyExit,netIdx,netSeries){
  const p0=price[0],eqStep=price.eq,bought0=P.btcCash0/p0,f0=strcFactor0(p0,P.stress);
  let btc=P.stack+bought0,basis=P.stack*(P.hasBasis?P.pBasis:p0)+P.btcCash0;
  let vaultBtc=0,vaultBasis=0,facClosed=false;
  let eq=P.eq0,eqBasis=P.eqBasis0,re=P.re0,bd=P.bd0,cu=P.cu0,debt=P.debt0;
  const strcHoldPar=P.strcNow/f0;
  // Note: legacy strcMoveCash was stored at stated par ($100) before f0 mark; strcNow is market value today so par = strcNow / f0.
  let excess=P.excess0,earn=P.earn0,loan=0,strc=strcHoldPar+P.strcMoveCash,strcBasis=P.strcNowBasis+P.strcMoveCash;
  let f=1,pays=true,hi=p0,failYear=0;
  const T=P.T,y0=P.y0,cgt=P.cgt,hasEg=P.hasEg,pathCode=P.pathCode,maxLtv=P.maxLtv,liqLtv=P.liqLtv,pledge=P.pledge;
  const spends=P.spends,loanRates=P.loanRates,divRates=P.divRates;

  for(let i=0;i<=T;i++){
    const y=y0+i,px=price[i],spend=spends[i];
    if(P.stress){
      if(px>hi)hi=px;
      pays=px>=STRC_RULE.cover;
      const fRaw=i?1-STRC_RULE.beta*(1-px/hi):STRC_RULE.now,fCov=px/STRC_RULE.cover;
      f=fRaw<fCov?fRaw:fCov;if(f<.01)f=.01;
    }
    if(i>0){
      eq*=eqStep?P.eqG*eqStep[i]:P.eqG;
      re*=P.reG;bd*=P.bdG;cu*=P.cuG;debt*=P.mortG;excess*=P.earnG;earn*=P.earnG;
      if(loan>0)loan*=1+loanRates[i];
    }
    let short=P.workGap&&y<s?Math.max(0,spend-P.keepPay*earn):0;
    // Working years: existing STRC (`strcHoldPar`) pays from year 0; newly bought STRC pays from year 1.
    // Dividend cashflow covers any paycheck shortfall first, and reinvests the surplus into STRC.
    const eligPar=y<s?(i===0?strcHoldPar:strc):0;
    if(eligPar>0&&pays){
      const div=eligPar*divRates[i];let tax;
      if(P.sRoc){const back=div<strcBasis?div:strcBasis;strcBasis-=back;tax=(div-back)*cgt;}
      else tax=div*P.tax;
      const inc=div-tax,cov=inc<short?inc:short,reinv=inc-cov;
      short-=cov;
      if(reinv>0){strc+=reinv/f;strcBasis+=reinv;}
    }
    if(i>0&&y<s){
      const inv0=excess>short?excess-short:0,toStrc=inv0*P.strcSave,inv=inv0-toStrc;
      strc+=toStrc/f;strcBasis+=toStrc;
      const toBtc=inv*P.stExcess;btc+=toBtc/px;basis+=toBtc;
      const rest=inv-toBtc;
      if(P.nonRE>0){const eAdd=rest*P.eqRest;eq+=eAdd;eqBasis+=eAdd;bd+=rest*P.bdRest;cu+=rest*P.cuRest;}
      else cu+=rest;
    }
    let failed=false;
    if(short>excess){
      let gap=short-excess;
      if(gap>0&&eq>0){
        if(!hasEg){const t=eq<gap?eq:gap;eq-=t;gap-=t;}
        else{const gf=eq>eqBasis?(eq-eqBasis)/eq:0,per=1-gf*cgt,v=eq<gap/per?eq:gap/per;eqBasis-=v*(eqBasis/eq);eq-=v;gap=Math.max(0,gap-v*per);}
      }
      if(gap>0){const t=bd<gap?bd:gap;bd-=t;gap-=t;}
      if(gap>0){const t=cu<gap?cu:gap;cu-=t;gap-=t;}
      if(gap>0){
        if(btc>0){
          const avg=basis/btc,gain=px>avg?px-avg:0,per=Math.max(1e-9,px-gain*cgt);
          let n=gap/per;if(n>btc){gap=(n-btc)*per;n=btc;}else gap=0;
          basis-=n*avg;btc-=n;
        }
        if(gap>0&&strc>0){
          const sf=strc*f,gf=sf>strcBasis?(sf-strcBasis)/sf:0,per=Math.max(1e-9,f*(1-gf*cgt)),v=strc<gap/per?strc:gap/per;
          strcBasis-=v*(strcBasis/strc);strc-=v;gap-=v*per;
        }
        if(gap>1e-6*spend)failed=true;
      }
    }
    if(y>=s){
      if(pathCode===1&&y===s&&pledge<1&&btc>0){
        vaultBtc=btc*(1-pledge);vaultBasis=basis*(1-pledge);
        btc-=vaultBtc;basis-=vaultBasis;
      }
      if(pathCode===2&&y===s&&P.sShare>0&&btc>0){
        const coins=btc*P.sShare,avg=basis/btc,gain=px>avg?px-avg:0,tax=coins*gain*cgt;
        basis-=coins*avg;btc-=coins;
        const netSwap=coins*px-tax;strc+=netSwap/f;strcBasis+=netSwap;
      }
      let need=spend;
      if(strc>0&&pays){
        const div=strc*divRates[i];let tax;
        if(P.sRoc){const back=div<strcBasis?div:strcBasis;strcBasis-=back;tax=(div-back)*cgt;}
        else tax=div*P.tax;
        const inc=div-tax;
        if(inc>=need){cu+=inc-need;need=0;}else need-=inc;
      }
      if(need>0&&eq>0){
        if(!hasEg){const t=eq<need?eq:need;eq-=t;need-=t;}
        else{const gf=eq>eqBasis?(eq-eqBasis)/eq:0,per=1-gf*cgt,v=eq<need/per?eq:need/per;eqBasis-=v*(eqBasis/eq);eq-=v;need=Math.max(0,need-v*per);}
      }
      if(need>0){const t=bd<need?bd:need;bd-=t;need-=t;}
      if(need>0){const t=cu<need?cu:need;cu-=t;need-=t;}
      if(pathCode===1&&!facClosed){
        const col0=btc*px;
        if(loan>0&&(col0<=0||loan/col0>=liqLtv)){
          if(vaultBtc>0){
            // Ring-fenced tranche stopped out: lender seizes only pledged `btc`; cold vault survives untouched.
            if(btc>0){
              const avg=basis/btc,gain=px>avg?px-avg:0,lTax=btc*gain*cgt,surp=col0-loan-lTax;
              if(surp>0){if(surp>=need){cu+=surp-need;need=0;}else need-=surp;}
            }
            btc=0;basis=0;loan=0;facClosed=true;
          }else failed=true;
        }
        if(!facClosed){
          const cap=maxLtv*btc*px;
          if(loan>cap){
            const avg=btc>0?basis/btc:0,gain=px>avg?px-avg:0,q=px-gain*cgt;
            const n=Math.min(btc,(loan-cap)/Math.max(1e-9,q-maxLtv*px));
            basis-=n*avg;btc-=n;loan-=n*q;if(loan<1e-6)loan=0;
          }
          const room=Math.max(0,maxLtv*btc*px-loan),take=need<room?need:room;
          loan+=take;need-=take;
        }
      }
      if(need>0&&btc>0){
        const keep=pathCode===1&&!facClosed&&loan>0?maxLtv:0;
        const avg=basis/btc,gain=px>avg?px-avg:0,per=Math.max(1e-9,px-gain*cgt-keep*px);
        let n=need/per;if(n>btc){need=(n-btc)*per;n=btc;}else need=0;
        basis-=n*avg;btc-=n;if(keep>0){loan-=keep*n*px;if(loan<1e-6)loan=0;}
      }
      if(need>0&&vaultBtc>0){
        const avg=vaultBasis/vaultBtc,gain=px>avg?px-avg:0,per=Math.max(1e-9,px-gain*cgt);
        let n=need/per;if(n>vaultBtc){need=(n-vaultBtc)*per;n=vaultBtc;}else need=0;
        vaultBasis-=n*avg;vaultBtc-=n;
      }
      if(need>0&&strc>0){
        const sf=strc*f,gf=sf>strcBasis?(sf-strcBasis)/sf:0,per=Math.max(1e-9,f*(1-gf*cgt)),v=strc<need/per?strc:need/per;
        strcBasis-=v*(strcBasis/strc);strc-=v;need-=v*per;
      }
      if(need>1e-6*spend)failed=true;
    }
    const col=btc*px;
    if(pathCode===1&&!facClosed&&loan>0&&(col<=0||loan/col>=liqLtv)){
      if(vaultBtc>0){
        if(btc>0){
          const avg=basis/btc,gain=px>avg?px-avg:0,lTax=btc*gain*cgt,surp=col-loan-lTax;
          if(surp>0)cu+=surp;
        }
        btc=0;basis=0;loan=0;facClosed=true;
      }else failed=true;
    }
    const totCol=(btc+vaultBtc)*px,net=totCol+eq+re+bd+cu+strc*f-debt-loan;
    if(y>=s&&!(net>0))failed=true;
    if(netSeries)netSeries[i]=Math.max(0,net);
    if(i===netIdx)simFast.lastNet=net;
    if(failed&&!failYear){failYear=y;if(earlyExit)return failYear;}
  }
  return failYear;
}
simFast.lastNet=0;

function simulate(p,price,s,lite){
  if(lite){
    const fy=simFast(prep(p),price,s,true,-1,null);
    return {ok:fy===0,failYear:fy||null};
  }
  const y0=p.startYear,st=p.strategy,m=normMix(p.mix),r=p.returns,p0=price[0],eqStep=price.eq,nonRE=1-m.realEstate;
  const cgt=p.cgt||0,path=p.path||'sell',B=p.borrow||{rate:0,maxLtv:0,liqLtv:1},S=p.strc||{share:0,rate:0,roc:true};
  const pledge=B.pledge!=null?Math.min(1,Math.max(.05,B.pledge)):1;
  const marginLtv=B.marginLtv!=null?B.marginLtv:Math.max(0,B.liqLtv-.10);
  const stress=p.strcStress===true,f0=strcFactor0(p0,stress);
  let re=p.assets*m.realEstate;
  const extra=st.extraMortgage*re;
  const strcMove=st.strc||0,strcSave=p.strcSave!=null?p.strcSave:(st.strc||0);
  const eg=p.eqGain,swapTax=eg!=null?st.convert*m.equity*p.assets*eg*cgt:0;
  const moved=st.convert*nonRE*p.assets+extra-swapTax,strc0=moved*strcMove;
  const bought0=(moved-strc0)/p0;
  let btc=p.stack+bought0,basis=p.stack*(p.basis!=null?p.basis:p0)+bought0*p0;
  let vaultBtc=0,vaultBasis=0,facClosed=false,trancheLiqYear=null;
  let eq=p.assets*m.equity*(1-st.convert),
      bd=p.assets*m.bonds*(1-st.convert),
      cu=p.assets*m.currency*(1-st.convert);
  let eqBasis=eq*(1-(eg||0));
  let debt=p.mortgageShare*re+extra;
  let excess=p.save*p.earnings,earn=p.earnings;
  const W=p.workGap===true;
  const strcNow=Math.max(0,p.strcNow||0),strcNowBasis=p.strcNowBasis!=null?p.strcNowBasis:strcNow,strcHoldPar=strcNow/f0;
  let loan=0,strc=strcHoldPar+strc0,strcBasis=strcNowBasis+strc0,taxPaid=swapTax,taxBtc=0,peakLtv=0;
  let f=1,pays=true,hi=p0;
  const cw=p.cashWall,cwAmt=cw&&cw.amount>0?cw.amount:0,cwYear=cw&&cw.year?cw.year:-1;
  const sellEq=(cash)=>{
    if(!(cash>0)||!(eq>0))return Math.max(0,cash);
    if(eg==null){const t=Math.min(eq,cash);eq-=t;return cash-t;}
    const gf=Math.max(0,(eq-eqBasis)/eq),per=1-gf*cgt,v=Math.min(eq,cash/per);
    taxPaid+=v*gf*cgt;eqBasis-=v*(eqBasis/eq);eq-=v;return Math.max(0,cash-v*per);
  };
  const netStart=btc*p0+eq+re+bd+cu+strcNow+strc0-debt,rows=[];
  let ok=true,failYear=null,failReason=null,forced=0;
  const fail=(why)=>{if(ok)failReason=why;ok=false;};
  const loanRate=(y)=>toward(B.rate,B.rateEnd,B.rateYear??p.endYear,y,y0),divRate=(y)=>toward(S.rate,S.rateEnd,S.rateYear??p.endYear,y,y0);
  const sellFor=(cash,px,keepLtv=0)=>{
    if(cash<=0)return [0,0];
    if(btc<=0)return [0,cash];
    const avg=basis/btc,gain=Math.max(0,px-avg),per=Math.max(1e-9,px-gain*cgt-keepLtv*px);
    let n=cash/per,left=0;
    if(n>btc){left=(n-btc)*per;n=btc;}
    taxPaid+=n*gain*cgt;taxBtc+=n*gain*cgt/px;basis-=n*avg;btc-=n;loan=loan-keepLtv*n*px<1e-6?0:loan-keepLtv*n*px;
    return [n,left];
  };
  const sellVaultFor=(cash,px)=>{
    if(cash<=0)return [0,0];
    if(vaultBtc<=0)return [0,cash];
    const avg=vaultBasis/vaultBtc,gain=Math.max(0,px-avg),per=Math.max(1e-9,px-gain*cgt);
    let n=cash/per,left=0;
    if(n>vaultBtc){left=(n-vaultBtc)*per;n=vaultBtc;}
    taxPaid+=n*gain*cgt;taxBtc+=n*gain*cgt/px;vaultBasis-=n*avg;vaultBtc-=n;
    return [n,left];
  };
  const dividendPar=(par,y)=>{
    if(!(par>0)||!pays)return 0;
    const div=par*divRate(y);let tax;
    if(S.roc){const back=Math.min(div,strcBasis);strcBasis-=back;tax=(div-back)*cgt;}
    else tax=div*p.tax;
    taxPaid+=tax;return div-tax;
  };
  const sellStrc=(cash)=>{
    if(!(cash>0)||!(strc>0))return cash;
    const gf=Math.max(0,(strc*f-strcBasis)/(strc*f)),per=Math.max(1e-9,f*(1-gf*cgt));
    const v=Math.min(strc,cash/per);
    taxPaid+=v*f*gf*cgt;strcBasis-=v*(strcBasis/strc);strc-=v;return cash-v*per;
  };
  const E=p.ease||null;
  let baseSpend=0;
  for(let y=y0;y<=p.endYear;y++){
    const i=y-y0,px=price[i];
    baseSpend=!E||y<=E.after?p.spend*Math.pow(1+p.inflation,i):baseSpend*(1+eased(p.inflation,y,E));
    const spend=baseSpend+(y===cwYear?cwAmt:0);
    let bought=0,sold=0,income=0;
    if(stress){if(px>hi)hi=px;pays=px>=STRC_RULE.cover;f=Math.max(.01,Math.min(i?1-STRC_RULE.beta*(1-px/hi):STRC_RULE.now,px/STRC_RULE.cover));}
    if(i>0){
      eq*=eqStep?(1+r.equity)*eqStep[i]:1+r.equity;
      re*=1+r.realEstate;
      bd*=1+r.bonds*(1-p.tax);cu*=1+r.currency*(1-p.tax);
      debt*=1+p.mortgageRate;
      excess*=1+p.earningsGrowth;
      earn*=1+p.earningsGrowth;
      if(loan>0)loan*=1+loanRate(y);
    }
    let short=W&&y<s?Math.max(0,spend-(1-p.save)*earn):0;
    const eligPar=y<s?(i===0?strcHoldPar:strc):0;
    if(eligPar>0){
      income=dividendPar(eligPar,y);
      const cov=Math.min(income,short),reinv=income-cov;
      short-=cov;
      if(reinv>0){strc+=reinv/f;strcBasis+=reinv;}
    }
    if(i>0&&y<s){
      const inv0=Math.max(0,excess-short);
      const toStrc=inv0*strcSave,inv=inv0-toStrc;
      strc+=toStrc/f;strcBasis+=toStrc;
      bought=inv*st.excess/px;btc+=bought;basis+=inv*st.excess;
      const rest=inv*(1-st.excess);
      if(nonRE>0){eq+=rest*m.equity/nonRE;eqBasis+=rest*m.equity/nonRE;bd+=rest*m.bonds/nonRE;cu+=rest*m.currency/nonRE;}
      else cu+=rest;
    }
    if(short>excess){
      let gap=short-excess,t;
      gap=sellEq(gap);
      t=Math.min(bd,gap);bd-=t;gap-=t;
      t=Math.min(cu,gap);cu-=t;gap-=t;
      if(gap>0){const [n,left]=sellFor(gap,px);sold+=n;if(sellStrc(left)>1e-6*spend)fail('ran out');}
    }
    if(y>=s){
      if(path==='borrow'&&y===s&&pledge<1&&btc>0){
        vaultBtc=btc*(1-pledge);vaultBasis=basis*(1-pledge);
        btc-=vaultBtc;basis-=vaultBasis;
      }
      if(path==='strc'&&y===s&&S.share>0&&btc>0){
        const coins=btc*S.share,avg=basis/btc,gain=Math.max(0,px-avg),tax=coins*gain*cgt;
        taxPaid+=tax;taxBtc+=tax/px;basis-=coins*avg;btc-=coins;sold+=coins;
        strc+=(coins*px-tax)/f;strcBasis+=coins*px-tax;
      }
      let need=spend,t;
      if(strc>0){
        income=dividendPar(strc,y);
        if(income>=need){cu+=income-need;need=0;}else need-=income;
      }
      need=sellEq(need);
      t=Math.min(bd,need);bd-=t;need-=t;
      t=Math.min(cu,need);cu-=t;need-=t;
      if(path==='borrow'&&!facClosed){
        if(loan>0){
          const pre=btc*px>0?loan/(btc*px):Infinity;
          if(pre>peakLtv)peakLtv=pre;
          if(pre>=B.liqLtv){
            if(vaultBtc>0){
              if(btc>0){
                const avg=basis/btc,gain=Math.max(0,px-avg),lTax=btc*gain*cgt,surp=btc*px-loan-lTax;
                taxPaid+=lTax;taxBtc+=lTax/px;sold+=btc;forced+=btc;
                if(surp>0){if(surp>=need){cu+=surp-need;need=0;}else need-=surp;}
              }
              btc=0;basis=0;loan=0;facClosed=true;if(trancheLiqYear==null)trancheLiqYear=y;
            }else fail('liquidated');
          }
        }
        if(!facClosed){
          const cap=B.maxLtv*btc*px;
          if(loan>cap){
            const avg=btc>0?basis/btc:0,q=px-Math.max(0,px-avg)*cgt;
            const n=Math.min(btc,(loan-cap)/Math.max(1e-9,q-B.maxLtv*px));
            taxPaid+=n*Math.max(0,px-avg)*cgt;taxBtc+=n*Math.max(0,px-avg)*cgt/px;basis-=n*avg;btc-=n;sold+=n;loan=loan-n*q<1e-6?0:loan-n*q;forced+=n;
          }
          const room=Math.max(0,B.maxLtv*btc*px-loan),take=Math.min(need,room);
          loan+=take;need-=take;
        }
      }
      if(need>0&&btc>0){const [n,left]=sellFor(need,px,path==='borrow'&&!facClosed&&loan>0?B.maxLtv:0);sold+=n;need=left;}
      if(need>0&&vaultBtc>0){const [n,left]=sellVaultFor(need,px);sold+=n;need=left;}
      need=sellStrc(need);
      if(need>1e-6*spend)fail('ran out');
    }
    const col=btc*px;
    let ltv=col>0?loan/col:(loan>0?Infinity:0);
    if(ltv>peakLtv)peakLtv=ltv;
    if(path==='borrow'&&!facClosed&&loan>0&&ltv>=B.liqLtv){
      if(vaultBtc>0){
        if(btc>0){
          const avg=basis/btc,gain=Math.max(0,px-avg),lTax=btc*gain*cgt,surp=col-loan-lTax;
          taxPaid+=lTax;taxBtc+=lTax/px;sold+=btc;forced+=btc;
          if(surp>0)cu+=surp;
        }
        btc=0;basis=0;loan=0;ltv=0;facClosed=true;if(trancheLiqYear==null)trancheLiqYear=y;
      }else fail('liquidated');
    }
    const totBtc=btc+vaultBtc,totCol=totBtc*px;
    const assets=totCol+eq+re+bd+cu+strc*f,net=assets-debt-loan;
    if(y>=s&&!(net>0))fail('underwater');
    rows.push({y,price:px,btc:totBtc,pledgedBtc:btc,vaultBtc,eq,re,bd,cu,debt,loan,strc:strc*f,assets,net,owed:cgt*(Math.max(0,totCol-(basis+vaultBasis))+(eg==null?0:Math.max(0,eq-eqBasis))+Math.max(0,strc*f-strcBasis)),spend,sold,bought,income,taxPaid,taxBtc,ltv});
    if(!ok&&failYear==null)failYear=y;
  }
  const crashMargin=peakLtv>0?Math.max(0,1-peakLtv/B.liqLtv):1;
  const marginCallMargin=peakLtv>0?Math.max(0,1-peakLtv/marginLtv):1;
  return {ok,rows,netStart,taxPaid,taxBtc,peakLtv,crashMargin,marginCallMargin,trancheLiqYear,failYear,failReason,forced};
}

function solve(p,price,sMax){
  if(p.workGap&&!(p.earnings>0))sMax=p.startYear;
  for(let s=p.startYear;s<=sMax;s++){const r=simulate(p,price,s);if(r.ok)return Object.assign({s},r);}
  return Object.assign({s:null},simulate(p,price,Infinity));
}

// ---------------------------------------------------------------- Monte Carlo paths (BTC + correlated Equity volatility)
const SWING=[[0,0],[.1,.0308],[.2,.0653],[.3,.1044],[.4,.1495],[.5,.2029],[.6,.2682],[.7,.3524],[.77,.4302],[.85,.5553],[1,1]];
function swingVol(swing){
  for(let i=1;i<SWING.length;i++)if(swing<=SWING[i][0]){const [a,u]=SWING[i-1],[b,v]=SWING[i];return u+(v-u)*(Math.max(0,swing)-a)/(b-a);}
  return 1;
}
function normals(seed){
  let a=seed>>>0;
  const u=()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
  return ()=>Math.sqrt(-2*Math.log(1-u()))*Math.cos(2*Math.PI*u());
}
const WALKS=new Map();
function walks(n,years,matureStep){
  const key=n+'/'+years+'/'+matureStep;if(WALKS.has(key))return WALKS.get(key);
  const g=normals(21000000),gEq=normals(21000021),sRho=Math.sqrt(1-EQ_CORR*EQ_CORR),out=[];
  for(let k=0;k<n/2;k++){
    const a=new Float64Array(years+1),b=new Float64Array(years+1);
    const ea=new Float64Array(years+1),eb=new Float64Array(years+1);
    for(let j=1;j<=years;j++){
      const zb=g(),ze=EQ_CORR*zb+sRho*gEq();
      const damp=1-.5*Math.min(1,(j-1)/Math.max(1,matureStep-1));
      a[j]=a[j-1]+zb*damp;b[j]=-a[j];
      ea[j]=ze;eb[j]=-ze;
    }
    a.eqZ=ea;b.eqZ=eb;
    out.push(a,b);
  }
  WALKS.set(key,out);return out;
}
const EQ_STEPS=new Map();
function eqStepsFor(W,n,years,matureStep,ev){
  if(!(ev>0))return null;
  const key=n+'/'+years+'/'+matureStep+'/'+ev.toFixed(6);
  if(EQ_STEPS.has(key))return EQ_STEPS.get(key);
  const out=W.map(w=>{
    const ez=w.eqZ,q=new Float64Array(years+1);q[0]=1;
    for(let j=1;j<=years;j++)q[j]=Math.exp(ev*ez[j]);
    return q;
  });
  EQ_STEPS.set(key,out);return out;
}

function randomPaths(trend,swing,n,startYear,eqVol=EQ_VOL){
  const v=swingVol(swing),T=trend.length-1,ms=Math.max(1,2050-startYear),W=walks(n,T,ms);
  const ev=swing>0?(eqVol??EQ_VOL)*Math.min(1.15,swing/0.77):0;
  const eqs=eqStepsFor(W,n,T,ms,ev);
  return W.map((w,idx)=>{
    const q=new Float64Array(T+1);
    if(v===0){for(let j=0;j<=T;j++)q[j]=trend[j];}
    else{for(let j=0;j<=T;j++)q[j]=trend[j]*Math.exp(v*w[j]);}
    if(eqs)q.eq=eqs[idx];
    return q;
  });
}

function earliestPlan(P,price,sMax){
  let lo=P.y0,hi=P.workGap&&!(P.earn0>0)?P.y0:sMax;
  if(simFast(P,price,hi,true,-1,null)!==0)return Infinity;
  while(lo<hi){const mid=(lo+hi)>>1;if(simFast(P,price,mid,true,-1,null)===0)hi=mid;else lo=mid+1;}
  return lo;
}
function earliest(p,price,sMax){return earliestPlan(prep(p),price,sMax);}

function odds(p,paths,sMax){
  const P=prep(p),n=paths.length,y0=P.y0;
  if(P.workGap&&!(P.earn0>0)){
    let ok0=0;
    for(let i=0;i<n;i++)if(simFast(P,paths[i],y0,true,-1,null)===0)ok0++;
    const r=ok0/n;
    return {half:r>=.5?y0:null,nine:r>=.9?y0:null,reach:r};
  }
  const lo=new Int16Array(n).fill(y0),hi=new Int16Array(n).fill(sMax+1);
  let reachCnt=0;
  for(let i=0;i<n;i++){
    if(simFast(P,paths[i],sMax,true,-1,null)===0){hi[i]=sMax;reachCnt++;}
    else lo[i]=sMax+1;
  }
  const findQ=(frac,minY)=>{
    const need=Math.ceil(frac*n),maxFail=n-need;
    if(reachCnt<need)return null;
    let a=minY,b=sMax;
    while(a<b){
      const mid=(a+b)>>1;
      let ok=0,fail=0;
      for(let i=0;i<n;i++){if(hi[i]<=mid)ok++;else if(lo[i]>mid)fail++;}
      if(ok<need&&fail<=maxFail){
        for(let i=0;i<n;i++){
          if(hi[i]<=mid||lo[i]>mid)continue;
          if(simFast(P,paths[i],mid,true,-1,null)===0){hi[i]=mid;if(++ok>=need)break;}
          else{lo[i]=mid+1;if(++fail>maxFail)break;}
        }
      }
      if(ok>=need)b=mid;else a=mid+1;
    }
    return a;
  };
  const half=findQ(.5,y0),nine=half==null?null:findQ(.9,half);
  return {half,nine,reach:reachCnt/n};
}

function lasts(p,paths,s){
  const P=prep(p),n=paths.length,e=new Float64Array(n);
  for(let i=0;i<n;i++){const fy=simFast(P,paths[i],s,true,-1,null);e[i]=fy||Infinity;}
  e.sort();
  return {bad:e[Math.floor(.1*n)],middle:e[Math.floor(.5*n)]};
}

function netPercentilesAt(p,paths,s,idx){
  const P=prep(p),n=paths.length,vals=new Float64Array(n);
  for(let i=0;i<n;i++){simFast(P,paths[i],s,false,idx,null);vals[i]=simFast.lastNet;}
  vals.sort();
  const pick=x=>vals[Math.min(n-1,Math.floor(x*n))];
  return {p10:pick(.1),p50:pick(.5),p90:pick(.9)};
}

function netFan(p,paths,s,sampleLimit=250){
  const P=prep(p),T=P.T,n=Math.min(paths.length,sampleLimit),step=Math.max(1,Math.floor(paths.length/n));
  const cols=Array.from({length:T+1},()=>new Float64Array(n)),buf=new Float64Array(T+1);
  let k=0;
  for(let i=0;i<paths.length&&k<n;i+=step,k++){
    simFast(P,paths[i],s,false,-1,buf);
    for(let j=0;j<=T;j++)cols[j][k]=buf[j];
  }
  const p10=new Float64Array(T+1),p50=new Float64Array(T+1),p90=new Float64Array(T+1);
  const i10=Math.floor(.1*k),i50=Math.floor(.5*k),i90=Math.min(k-1,Math.floor(.9*k));
  for(let j=0;j<=T;j++){cols[j].sort();p10[j]=cols[j][i10];p50[j]=cols[j][i50];p90[j]=cols[j][i90];}
  return {p10,p50,p90};
}

function survivalRate(p,paths,s){
  const P=prep(p),n=paths.length;let ok=0;
  for(let i=0;i<n;i++)if(simFast(P,paths[i],s,true,-1,null)===0)ok++;
  return ok/n;
}

const steady=(p,startPrice,g)=>Array.from({length:p.endYear-p.startYear+1},(_,i)=>startPrice*Math.pow(1+g,i));
function growthToBeat(a,b,startPrice,year){
  const i=year-a.startYear,left=(p,q)=>{const z=simulate(p,q,Infinity).rows[i];return z.net-z.owed;};
  const gap=g=>{const q=steady(a,startPrice,g);return left(a,q)-left(b,q);};
  let lo=-.3,hi=.8;if(gap(hi)<=0)return null;if(gap(lo)>=0)return lo;
  for(let k=0;k<22;k++){const m=(lo+hi)/2;if(gap(m)>0)hi=m;else lo=m;}
  return hi;
}

function growthToStop(p,startPrice,s,swing,n){
  const P=prep(p),T=P.T,unit=new Float64Array(T+1).fill(startPrice);
  const basePaths=randomPaths(unit,swing,n,p.startYear,p.eqVol??EQ_VOL);
  const powG=new Float64Array(T+1),pxBuf=new Float64Array(T+1),needOk=.9*n;
  const v=g=>{
    powG[0]=1;const f=1+g;for(let j=1;j<=T;j++)powG[j]=powG[j-1]*f;
    let ok=0;
    for(let i=0;i<n;i++){
      const bp=basePaths[i];
      for(let j=0;j<=T;j++)pxBuf[j]=bp[j]*powG[j];
      pxBuf.eq=bp.eq;
      if(simFast(P,pxBuf,s,true,-1,null)===0)ok++;
      if(ok>=needOk)return true;
      if(ok+(n-1-i)<needOk)return false;
    }
    return ok>=needOk;
  };
  if(v(0))return 0;let lo=0,hi=2;if(!v(hi))return null;
  for(let k=0;k<9;k++){const m=(lo+hi)/2;if(v(m))hi=m;else lo=m;}
  return hi;
}

export { strcFactor0, prep, simFast, netPercentilesAt, netFan, survivalRate, swingVol, randomPaths, earliest, odds, lasts, growthToBeat, growthToStop, capGrowth, impliedReturn, defaultAssumptions, eased, withCycles, toward, arrFor, worldOther, supply, powerLaw, pricePath, modelPrice, normMix, simulate, solve };
