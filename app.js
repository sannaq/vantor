/* ═══════════════════════════════════════════════════════════
   VANTOR Pro — app.js
   - VANTOR DAY SCORE 100점 엔진 (스펙 §3~4)
   - 데모 목데이터로 즉시 작동, PROXY 설정 시 실데이터로 확장
   ═══════════════════════════════════════════════════════════ */
// 시세 프록시(Cloudflare Worker → 토스증권 Open API). 응답 실패 시 자동으로 데모 폴백
// 워커 이름 aureum-kis 는 KIS 로 처음 만든 흔적 — URL 유지를 위해 그대로 둔다
const PROXY='https://aureum-kis.wlsghman1.workers.dev';

/* ---------- 유틸 ---------- */
const $=(s,r)=>(r||document).querySelector(s), $$=(s,r)=>[...(r||document).querySelectorAll(s)];
const won=n=>{ var r=Math.round(n); return (r<0?'-':'')+'₩'+Math.abs(r).toLocaleString('en-US'); }; // (11/17) ₩-1,000 → -₩1,000
const pctTxt=(c)=>(c>=0?'+':'')+(+c).toFixed(2)+'%';
const cls=(c)=>c>0?'up':(c<0?'down':'flat');
const arw=(c)=>c>0?'▲':(c<0?'▼':'–');
/* 실데이터는 지표가 비어 올 수 있다(공급처가 안 주거나 보강 범위 밖).
   null 을 0 으로 둔갑시키지 않고 그대로 드러내기 위한 헬퍼. */
function hasNum(v){ return v!=null && isFinite(v); }
function nz(v,d){ return hasNum(v)?+v:(d||0); }
function numOrDash(v,fn){ return hasNum(v)?fn(+v):'—'; }
function fmtEok(v){ // 억원 표기
  if(v>=10000) return (v/10000).toFixed(1)+'조';
  return Math.round(v).toLocaleString('en-US')+'억';
}
function sparkline(data,w,h,color){
  if(!Array.isArray(data))return '';
  data=data.map(Number).filter(function(v){return isFinite(v);}); // NaN·비수치 제거
  if(data.length<2)return ''; // 유효 데이터 2개 미만이면 NaN 좌표 방지
  var lo=Math.min.apply(null,data), hi=Math.max.apply(null,data), rng=(hi-lo)||1;
  var pts=data.map(function(v,i){ return (i/(data.length-1)*w).toFixed(1)+','+(h-(v-lo)/rng*h).toFixed(1); }).join(' ');
  return '<svg class="spark" viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none"><polyline points="'+pts+'" fill="none" stroke="'+color+'" stroke-width="1.6" stroke-linejoin="round"/></svg>';
}

/* ═══════════ VANTOR DAY SCORE 엔진 (100점) ═══════════ */
function sVal(p){ return p>=99?10:p>=97?9:p>=95?8:p>=90?7:p>=80?5:p>=60?3:p>=40?2:0; }         // 거래대금 순위 백분위
function sValInc(i){ return i>=300?10:i>=200?9:i>=150?8:i>=100?7:i>=70?6:i>=40?5:i>=20?3:i>0?1:0; } // 전일동시간대비 증가율
function sAccel(x){ return x>=4?10:x>=3?9:x>=2.5?8:x>=2?7:x>=1.5?5:x>=1.2?3:x>=1?1:0; }          // 5분 가속도
function sRvol(x){ return x>=5?5:x>=4?4.5:x>=3?4:x>=2?3:x>=1.5?2:x>=1?1:0; }                      // 상대거래량
function sOpen(p){ if(p<=-2)return 0; if(p<0)return 1; if(p<1)return 3; if(p<2)return 5; if(p<4)return 8; if(p<7)return 10; if(p<10)return 8; if(p<15)return 5; return 2; } // 시가대비(비단조)
function sHigh(g){ if(g>8)return 0; if(g>5)return 3; if(g>3)return 5; if(g>=1.5)return 7; if(g>=0.3)return 8; return 6; } // 고점이격(0.3~1.5 우대)
function sMom(p){ return Math.max(0,Math.min(12, p/100*12)); }                                    // 1·3·5분 모멘텀 백분위
function sStr(s){ return s>=180?10:s>=160?9:s>=140?8:s>=130?7:s>=120?6:s>=110?4:s>=100?2:0; }      // 체결강도
function sBid(r){ return r>=75?5:r>=68?4:r>=60?3:r>=55?2:r>=50?1:0; }                              // 호가 매수비율
function sProg(p){ return p>=10?10:p>=7?9:p>=5?8:p>=3?6:p>=1?4:p>=0?2:0; }                         // 프로그램 강도
function sInv(s){ return s==='both'?5:s==='inst'?4:s==='foreign'?4:s==='one'?2:s==='neutral'?1:0; }// 외인·기관 수급

/* 그룹 만점 + 튜닝 가중치(기본=만점 → 스펙 배점과 동일). 슬라이더로 조정 */
const GMAX={trade:35,price:30,press:25,flow:5,trend:5};
const TUNE={w:Object.assign({},GMAX)};
try{var _tw=JSON.parse(localStorage.getItem('aurtune')||'null'); if(_tw)TUNE.w=Object.assign({},GMAX,_tw);}catch(e){}
function weightedTotal(g,gmax){ var keys=['trade','price','press','flow','trend'], num=0, den=0;
  keys.forEach(function(k){ if(gmax[k]>0){ num+=TUNE.w[k]*(g[k]/gmax[k]); den+=TUNE.w[k]; } });
  return den? Math.round(100*num/den):0;
}
function comp(v,fn,max){ return (v==null)?null:[fn(v),max]; }
function aureumScore(s){
  // 각 지표: 값 없으면(null) 그 그룹 만점에서 제외 → 부분 데이터도 공정 스코어(실데이터 대응)
  var defs={
    trade:[comp(s.valPct,sVal,10),comp(s.valInc,sValInc,10),comp(s.accel,sAccel,10),comp(s.rvol,sRvol,5)],
    price:[comp(s.openPct,sOpen,10),comp(s.highGap,sHigh,8),comp(s.momPct,sMom,12)],
    press:[comp(s.strength,sStr,10),comp(s.bidRatio,sBid,5),comp(s.progPct,sProg,10)],
    flow:[s.invest==null?null:[sInv(s.invest),5]],
    trend:[s.breakout==null?null:[s.breakout,5]]
  };
  var groups={}, gmax={};
  Object.keys(defs).forEach(function(k){ var sc=0,mx=0; defs[k].forEach(function(c){ if(c){sc+=c[0];mx+=c[1];} }); groups[k]=+sc.toFixed(1); gmax[k]=mx; });
  var total = weightedTotal(groups,gmax);
  var reasons=[];
  if(s.accel>=2) reasons.push('최근 5분 거래대금 '+s.accel.toFixed(1)+'배 증가');
  if(s.valInc>=70) reasons.push('전일 동시간 대비 거래대금 +'+Math.round(s.valInc)+'%');
  if(s.openPct>=2&&s.openPct<10) reasons.push('시가 대비 +'+s.openPct.toFixed(1)+'% (초·중기 모멘텀 구간)');
  // 주의: null<=1.5 는 true 로 평가된다(0으로 강제변환) → 반드시 값 존재부터 확인
  if(hasNum(s.highGap)&&s.highGap<=1.5) reasons.push('장중 고점 대비 -'+s.highGap.toFixed(1)+'% (고점 부근 힘 유지)');
  if(s.strength>=120) reasons.push('체결강도 '+Math.round(s.strength)+' (매수 우위)');
  if(s.bidRatio>=60) reasons.push('호가 매수 우위 '+Math.round(s.bidRatio)+'%');
  if(s.progPct>=3) reasons.push('프로그램 순매수 +'+s.progPct.toFixed(1)+'%');
  if(s.invest==='both') reasons.push('외국인·기관 동반 매수');
  if(s.breakout>=4) reasons.push('전일 고가·주요 저항 돌파');
  var grade = total>=90?['🔥 STRONG MOMENTUM','strong']:total>=80?['🟢 MOMENTUM','rise']:total>=70?['🟡 WATCH','steady']:total>=60?['⚪ NEUTRAL','steady']:['NO SIGNAL','steady'];
  return { total, groups:groups, gmax:gmax, reasons:reasons.slice(0,6), grade };
}
function radarStatus(dRank,cooling){
  if(cooling) return ['⚠️ COOLING','cool'];
  if(dRank>=6) return ['🚀 SURGING','surge'];
  if(dRank>0) return ['↑ RISING','rise'];
  if(dRank<0) return ['↓ FALLING','steady'];
  return ['→ STEADY','steady'];
}

/* ═══════════ 데모 데이터 ═══════════ */
const IDX=[
  {nm:'KOSPI',v:0,c:0,d:0,tr:[],val:'—',vol:'—'},
  {nm:'KOSDAQ',v:0,c:0,d:0,tr:[],val:'—',vol:'—'},
  {nm:'KOSPI200',v:0,c:0,d:0,tr:[],val:'—',vol:'—'},
  {nm:'USD/KRW',v:0,c:0,d:0,tr:[],val:'—',vol:'—',fx:true},
  {nm:'나스닥',v:0,c:0,d:0,tr:[],val:'—',vol:'QQQ',_us:true,etf:'QQQ',_real:false},
  {nm:'S&P500',v:0,c:0,d:0,tr:[],val:'—',vol:'SPY',_us:true,etf:'SPY',_real:false}
];
// 종목 데모 (점수 입력값 포함)
const STK=[
  {c:'329180',n:'HD현대중공업',mk:'KOSPI',px:184500,ch:12.35,valPct:99,valInc:265,accel:3.4,rvol:4.2,openPct:5.2,highGap:0.7,momPct:96,strength:147,bidRatio:71,progPct:8.2,invest:'both',breakout:5,dRank:16,cooling:false},
  {c:'012450',n:'한화에어로스페이스',mk:'KOSPI',px:812000,ch:8.67,valPct:97,valInc:210,accel:2.8,rvol:3.6,openPct:4.1,highGap:1.1,momPct:90,strength:138,bidRatio:66,progPct:6.4,invest:'both',breakout:4,dRank:4,cooling:false},
  {c:'000660',n:'SK하이닉스',mk:'KOSPI',px:208000,ch:6.21,valPct:99,valInc:150,accel:2.4,rvol:3.1,openPct:3.4,highGap:1.4,momPct:84,strength:132,bidRatio:63,progPct:5.1,invest:'both',breakout:4,dRank:7,cooling:false},
  {c:'005930',n:'삼성전자',mk:'KOSPI',px:74600,ch:2.18,valPct:99,valInc:95,accel:1.9,rvol:2.2,openPct:2.1,highGap:1.8,momPct:70,strength:121,bidRatio:58,progPct:3.2,invest:'both',breakout:3,dRank:0,cooling:false},
  {c:'005380',n:'현대차',mk:'KOSPI',px:205000,ch:1.91,valPct:90,valInc:80,accel:1.8,rvol:2.0,openPct:1.6,highGap:2.4,momPct:62,strength:118,bidRatio:56,progPct:2.1,invest:'inst',breakout:3,dRank:2,cooling:false},
  {c:'042660',n:'한화오션',mk:'KOSPI',px:57100,ch:7.10,valPct:95,valInc:180,accel:2.9,rvol:3.4,openPct:6.1,highGap:0.9,momPct:88,strength:141,bidRatio:69,progPct:4.6,invest:'foreign',breakout:4,dRank:9,cooling:false},
  {c:'277810',n:'레인보우로보틱스',mk:'KOSDAQ',px:252000,ch:9.80,valPct:88,valInc:230,accel:3.1,rvol:3.8,openPct:8.2,highGap:1.2,momPct:85,strength:135,bidRatio:64,progPct:1.8,invest:'one',breakout:4,dRank:5,cooling:false},
  {c:'105560',n:'KB금융',mk:'KOSPI',px:89000,ch:0.95,valPct:80,valInc:40,accel:1.4,rvol:1.6,openPct:0.9,highGap:3.1,momPct:48,strength:112,bidRatio:53,progPct:0.8,invest:'inst',breakout:2,dRank:-2,cooling:false},
  {c:'373220',n:'LG에너지솔루션',mk:'KOSPI',px:352500,ch:0.43,valPct:85,valInc:35,accel:1.3,rvol:1.5,openPct:0.4,highGap:4.2,momPct:40,strength:108,bidRatio:52,progPct:-0.5,invest:'one',breakout:1,dRank:-3,cooling:true},
  {c:'000270',n:'기아',mk:'KOSPI',px:95500,ch:-0.27,valPct:78,valInc:20,accel:1.1,rvol:1.3,openPct:-0.3,highGap:5.4,momPct:32,strength:104,bidRatio:49,progPct:-1.2,invest:'sell',breakout:1,dRank:-5,cooling:true},
  {c:'035420',n:'NAVER',mk:'KOSPI',px:212000,ch:1.24,valPct:82,valInc:60,accel:1.7,rvol:1.8,openPct:1.3,highGap:2.2,momPct:55,strength:116,bidRatio:57,progPct:1.4,invest:'inst',breakout:2,dRank:1,cooling:false},
  {c:'207940',n:'삼성바이오로직스',mk:'KOSPI',px:1145000,ch:1.64,valPct:84,valInc:70,accel:1.9,rvol:2.0,openPct:1.9,highGap:1.9,momPct:60,strength:120,bidRatio:59,progPct:2.6,invest:'foreign',breakout:3,dRank:3,cooling:false},
  {c:'042700',n:'한미반도체',mk:'KOSPI',px:84300,ch:4.90,valPct:86,valInc:140,accel:2.6,rvol:2.9,openPct:3.8,highGap:1.3,momPct:78,strength:129,bidRatio:62,progPct:3.9,invest:'foreign',breakout:3,dRank:6,cooling:false},
  {c:'196170',n:'알테오젠',mk:'KOSDAQ',px:342000,ch:3.10,valPct:83,valInc:110,accel:2.2,rvol:2.5,openPct:2.6,highGap:1.6,momPct:66,strength:124,bidRatio:60,progPct:0.9,invest:'one',breakout:3,dRank:2,cooling:false}
];
// 미국 주식 데모 (ccy USD)
const USTK=[
  {c:'NVDA',n:'엔비디아',mk:'NASDAQ',ccy:'USD',px:194.69,ch:2.14,valPct:99,valInc:120,accel:2.1,rvol:2.4,openPct:2.3,highGap:1.2,momPct:82,strength:135,bidRatio:62,progPct:0,invest:'foreign',breakout:4,dRank:0,cooling:false},
  {c:'TSLA',n:'테슬라',mk:'NASDAQ',ccy:'USD',px:304.92,ch:3.42,valPct:97,valInc:160,accel:2.6,rvol:2.8,openPct:3.6,highGap:1.0,momPct:86,strength:139,bidRatio:65,progPct:0,invest:'foreign',breakout:4,dRank:0,cooling:false},
  {c:'AAPL',n:'애플',mk:'NASDAQ',ccy:'USD',px:229.87,ch:0.86,valPct:96,valInc:60,accel:1.6,rvol:1.7,openPct:0.9,highGap:1.9,momPct:58,strength:118,bidRatio:56,progPct:0,invest:'inst',breakout:3,dRank:0,cooling:false},
  {c:'MSFT',n:'마이크로소프트',mk:'NASDAQ',ccy:'USD',px:428.76,ch:1.24,valPct:95,valInc:70,accel:1.7,rvol:1.8,openPct:1.4,highGap:1.7,momPct:62,strength:120,bidRatio:57,progPct:0,invest:'inst',breakout:3,dRank:0,cooling:false},
  {c:'GOOGL',n:'알파벳',mk:'NASDAQ',ccy:'USD',px:205.12,ch:1.02,valPct:93,valInc:55,accel:1.5,rvol:1.6,openPct:1.1,highGap:2.1,momPct:55,strength:116,bidRatio:55,progPct:0,invest:'inst',breakout:2,dRank:0,cooling:false},
  {c:'AMZN',n:'아마존',mk:'NASDAQ',ccy:'USD',px:231.44,ch:1.58,valPct:94,valInc:75,accel:1.8,rvol:1.9,openPct:1.7,highGap:1.6,momPct:64,strength:122,bidRatio:58,progPct:0,invest:'foreign',breakout:3,dRank:0,cooling:false},
  {c:'META',n:'메타',mk:'NASDAQ',ccy:'USD',px:612.30,ch:-0.74,valPct:92,valInc:40,accel:1.3,rvol:1.4,openPct:-0.5,highGap:3.4,momPct:38,strength:106,bidRatio:49,progPct:0,invest:'sell',breakout:1,dRank:0,cooling:false},
  {c:'AMD',n:'AMD',mk:'NASDAQ',ccy:'USD',px:167.85,ch:4.10,valPct:90,valInc:170,accel:2.7,rvol:2.9,openPct:4.3,highGap:1.1,momPct:84,strength:137,bidRatio:64,progPct:0,invest:'foreign',breakout:4,dRank:0,cooling:false},
  {c:'NFLX',n:'넷플릭스',mk:'NASDAQ',ccy:'USD',px:842.10,ch:0.62,valPct:88,valInc:45,accel:1.4,rvol:1.5,openPct:0.7,highGap:2.3,momPct:50,strength:112,bidRatio:54,progPct:0,invest:'inst',breakout:2,dRank:0,cooling:false},
  {c:'AVGO',n:'브로드컴',mk:'NASDAQ',ccy:'USD',px:178.42,ch:2.88,valPct:91,valInc:110,accel:2.2,rvol:2.3,openPct:2.9,highGap:1.3,momPct:76,strength:130,bidRatio:61,progPct:0,invest:'foreign',breakout:3,dRank:0,cooling:false},
  {c:'PLTR',n:'팔란티어',mk:'NASDAQ',ccy:'USD',px:78.34,ch:5.62,valPct:86,valInc:220,accel:3.2,rvol:3.5,openPct:6.4,highGap:0.8,momPct:90,strength:144,bidRatio:68,progPct:0,invest:'one',breakout:4,dRank:0,cooling:false},
  {c:'COIN',n:'코인베이스',mk:'NASDAQ',ccy:'USD',px:312.55,ch:6.80,valPct:84,valInc:250,accel:3.4,rvol:3.7,openPct:7.1,highGap:1.4,momPct:88,strength:142,bidRatio:67,progPct:0,invest:'one',breakout:4,dRank:0,cooling:false},
  {c:'MSTR',n:'마이크로스트래티지',mk:'NASDAQ',ccy:'USD',px:398.20,ch:7.94,valPct:82,valInc:280,accel:3.6,rvol:3.9,openPct:8.4,highGap:1.6,momPct:87,strength:140,bidRatio:66,progPct:0,invest:'one',breakout:4,dRank:0,cooling:false},
  {c:'TSM',n:'TSMC',mk:'NYSE',ccy:'USD',px:198.76,ch:1.90,valPct:90,valInc:85,accel:1.9,rvol:2.0,openPct:2.0,highGap:1.5,momPct:68,strength:124,bidRatio:59,progPct:0,invest:'foreign',breakout:3,dRank:0,cooling:false}
];
STK.forEach(function(s){s.ccy='KRW';});
const ALLSTK=STK.concat(USTK);
const CATS=[
  {ic:'🔲',nm:'반도체',sc:87,d:2,chg:2.45,val:284,top:[['SK하이닉스',89],['삼성전자',84],['한미반도체',74]]},
  {ic:'🚢',nm:'조선',sc:82,d:5,chg:2.18,val:196,top:[['HD현대중공업',94],['한화오션',82],['삼성중공업',72]]},
  {ic:'🛡️',nm:'방산',sc:76,d:1,chg:1.89,val:238,top:[['한화에어로스페이스',88],['LIG넥스원',78],['현대로템',69]]},
  {ic:'🧬',nm:'바이오·제약',sc:71,d:1,chg:1.64,val:142,top:[['삼성바이오로직스',85],['알테오젠',74],['셀트리온',63]]},
  {ic:'🏗️',nm:'건설',sc:58,d:0,chg:1.21,val:61,top:[['현대건설',68],['GS건설',55],['DL이앤씨',51]]},
  {ic:'🤖',nm:'로봇·AI',sc:55,d:1,chg:1.05,val:97,top:[['레인보우로보틱스',74],['두산로보틱스',63],['에스피지',54]]},
  {ic:'🚗',nm:'자동차',sc:49,d:-1,chg:-0.32,val:32,top:[['현대차',62],['기아',55],['현대모비스',47]]},
  {ic:'🏦',nm:'금융',sc:45,d:0,chg:0.41,val:19,top:[['KB금융',58],['신한지주',49],['하나금융지주',44]]}
];
/* 외국인·기관 순매수/순매도 TOP — feeds/flow.json(네이버 증권, 직전 확정 거래일) 에서 채움 */
const SMART={foreign:[],inst:[],foreignSell:[],instSell:[],pension:[],pensionSell:[]};
const FLOW={
  breadth:{up:null,down:null,flat:null,upH:null,downH:null,h52u:null,h52d:null,upKq:null,downKq:null}, // (11/17) 예시 숫자 제거 — 실시간 값이 올 때까지 빈칸
  inv:[] // [시장, 개인, 외국인, 기관, 프로그램] 억원 — feeds/flow.json 에서 채움
};

/* ═══════════ RADAR 계산 ═══════════ */
let RADAR=[]; let SEL=null; let _lastNews=[];
let useReal=false, KISUNIV=null, useRealMkt=false; // 프록시 실데이터
async function loadKisMarket(){
  if(!PROXY) return;
  try{
    var m=await fetch(PROXY+'/market?mkt=KR').then(function(r){return r.json();});
    var changed=false;
    if(m&&Array.isArray(m.indices)&&m.indices.length){
      m.indices.forEach(function(x){ if(!x||!x.v)return; var t=IDX.find(function(i){return i.nm===x.nm;}); if(t){ t.v=x.v; t.c=x.c; t.d=x.d; t._real=true; if(x.val)t.val=_fmtJo(x.val); if(x.vol)t.vol=_fmtEok(x.vol); } });
      if(m.breadth){ var b=m.breadth; ['up','down','flat','upH','downH','upKq','downKq','flatKq'].forEach(function(k){ if(b[k]!=null)FLOW.breadth[k]=b[k]; }); var _gb=document.getElementById('gaBreadth'); if(_gb)_gb.innerHTML=_breadthBar(true); }
      useRealMkt=true; changed=true;
    }
    // 실환율 USD/KRW (/fx → Naver 하나은행 고시)
    try{ var fx=await fetch(PROXY+'/fx').then(function(r){return r.json();}); if(fx&&fx.v){ var u=IDX.find(function(i){return i.fx||/USD/.test(i.nm||'');}); if(u){ u.v=fx.v; if(fx.c!=null)u.c=fx.c; if(fx.d!=null)u.d=fx.d; u._real=true; changed=true; } } }catch(e){}
    if(changed){ renderIdx(); renderFlow(); if(typeof renderSummary==='function')renderSummary(); if(typeof renderBriefing==='function')renderBriefing(); if(typeof renderHomeMarket==='function')renderHomeMarket(); }
  }catch(e){}
}
/* 수급 피드 — feeds/flow.json (GitHub Actions 가 장중 30분마다 네이버 증권에서 갱신) */
var FLOWMETA=null;
function loadFlowFeed(){ try{ fetch('feeds/flow.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(!j)return; FLOWMETA=j;
  if(Array.isArray(j.inv)&&j.inv.length){ FLOW.inv.length=0; j.inv.forEach(function(r){FLOW.inv.push(r);}); }
  if(j.h52u!=null){ FLOW.breadth.h52u=j.h52u; FLOW.breadth.h52d=j.h52d; }
  if(j.smart){ ['foreign','inst','foreignSell','instSell'].forEach(function(k){ SMART[k]=j.smart[k]||[]; }); }
  if(j.pension){ SMART.pension=j.pension.buy||[]; SMART.pensionSell=j.pension.sell||[]; }
  if(j.us){ IDX.forEach(function(ix){ var q=ix.etf&&j.us[ix.etf]; if(q&&q.px&&!ix._real){ ix.v=q.px; ix.c=q.c||0; ix.d=ix.v*ix.c/(100+ix.c); ix._real=true; ix._fb=true; } }); }
  if(j.trend&&j.trend['USD/KRW']){ var fx=IDX.find(function(i){return i.fx;}); if(fx)fx.hi20=Math.max.apply(null,j.trend['USD/KRW'].map(function(p){return p[1];})); }
  renderIdx(); renderFlow(); renderSmart(); renderPension(); if(typeof renderBriefing==='function')renderBriefing(); if(typeof renderBriefAll==='function')renderBriefAll(); }).catch(function(){}); }catch(e){} }
function _ymdMD(s){ s=String(s||'').replace(/-/g,''); return s.length>=8?(+s.slice(4,6))+'/'+(+s.slice(6,8)):''; }
/* ═══════════ 관심종목(WATCHLIST) — localStorage 'aurWatch' ═══════════ */
var WATCH=[]; try{ WATCH=JSON.parse(localStorage.getItem('aurWatch')||'[]')||[]; }catch(e){ WATCH=[]; }
function watchSave(){ try{ localStorage.setItem('aurWatch',JSON.stringify(WATCH)); }catch(e){} }
function watchHas(code){ return WATCH.indexOf(code)>-1; }
function watchToggle(code,nm){
  var i=WATCH.indexOf(code);
  if(i>-1) WATCH.splice(i,1); else WATCH.push(code);
  watchSave();
  // 열린 화면들 갱신
  $$('.starbtn[data-c="'+code+'"]').forEach(function(b){ var on=watchHas(code); b.textContent=on?'★':'☆'; b.classList.toggle('on',on); });
  if($('#v-watch')&&$('#v-watch').classList.contains('on')) renderWatch();
  updateWatchBadge(); if(typeof renderRailWatch==='function')renderRailWatch();
}
/* ── 우측 레일: 관심종목 TOP5 · BTC 미니차트 ── */
/* (11/19) 레이더·시세판에 없는 관심 종목도 코드 대신 이름으로 — 오늘 추천·전체 종목 목록에서 찾는다 */
function _wNm(code){ var p=((window._glPk&&window._glPk.top)||[]).filter(function(y){return y.c===code;})[0]; if(p)return esc(p.n);
  var L=(typeof _STKLIST!=='undefined'&&_STKLIST)||[]; for(var i=0;i<L.length;i++){ if(L[i][0]===code)return esc(L[i][1]); }
  if(!L.length&&typeof _loadStockList==='function'&&!_wNm._p){ _wNm._p=1; try{ _loadStockList().then(function(){ renderRailWatch(); }); }catch(e){} }
  return code; }
function renderRailWatch(){ var el=document.getElementById('railWatch'); if(!el)return;
  var empty=!WATCH||!WATCH.length; document.body.classList.toggle('rail-empty',empty);
  if(empty){ el.innerHTML='<div style="color:var(--faint);font-size:12px">관심종목을 담아보세요. 종목에서 ★ 를 누르면 여기 떠요.</div>'; return; }
  var pool=[].concat((typeof KBOARD!=='undefined'&&KBOARD)||[],(typeof KISUNIV!=='undefined'&&KISUNIV)||[]);
  el.innerHTML=WATCH.slice(0,8).map(function(code){ var m=(typeof meta==='function')?(meta(code)||{}):{}; var nm=m.nm||_wNm(code);
    var q=null; for(var i=0;i<pool.length;i++){ if(pool[i]&&pool[i].c===code){ q=pool[i]; break; } }
    var px=q&&hasNum(q.px)?'<div class="rpx num">'+won(q.px)+'<div class="'+cls(q.ch)+'" style="font-size:11px">'+pctTxt(q.ch)+'</div></div>':'<div style="color:var(--faint);font-size:11px" class="num">'+code+'</div>';
    return '<div class="rw" onclick="openStock?openStock(\''+code+'\'):showView(\'watch\')" style="cursor:pointer"><div class="rnm">'+nm+'</div>'+px+'</div>'; }).join('');
}
function renderRailBtc(){ var el=document.getElementById('railBtc'); if(!el)return;
  var b=(typeof BRIEF_BTC!=='undefined'&&BRIEF_BTC)?BRIEF_BTC:null; if(!b||!b.px)return;
  var c=+b.c||0, col=c>=0?'var(--up)':'var(--down)', arw=c>=0?'▲':'▼', sc=c>=0?'#f6465d':'#4a9eff';
  el.innerHTML='<div style="display:flex;align-items:baseline;gap:8px;margin-bottom:6px"><span style="font-size:19px;font-weight:800" class="num">$'+Math.round(b.px).toLocaleString()+'</span><span style="font-weight:800;color:'+col+'" class="num">'+arw+' '+Math.abs(c).toFixed(2)+'%</span></div>'
    // (11/17) 고정 모양이던 가짜 추세선 제거
    +'<button class="tf" onclick="enterMode&&enterMode(\'coin\')" style="width:100%;margin-top:8px;font-weight:800">코인 상세 →</button>';
  var u=document.getElementById('railBtcUpd'); if(u)u.textContent='실시간';
}
/* ── 홈 실시간 시장 테이블 (목업형) ── */
var _homeMkt='all';
function renderHomeMarket(){ var el=document.getElementById('homeMarket'); if(!el)return;
  var src=(typeof KBOARD!=='undefined'&&KBOARD&&KBOARD.length)?KBOARD:((useReal&&typeof RADAR!=='undefined'&&RADAR)?RADAR:[]);
  var list=(src||[]).filter(function(x){return x&&(x.n||x.name);});
  if(_homeMkt!=='all')list=list.filter(function(x){var m=(x.mk||'').toUpperCase();return _homeMkt==='US'?(m.indexOf('US')>-1||m==='NASDAQ'||m==='NYSE'):(m.indexOf('US')<0&&m.indexOf('NAS')<0&&m.indexOf('NYSE')<0);});
  var rows=list.slice(0,5);
  if(!rows.length){ el.innerHTML='<tbody><tr><td style="color:var(--faint);padding:14px">'+(_proxyDown?'실시간 연결 실패 · 1분 뒤 자동 재시도':'데이터 불러오는 중…')+'</td></tr></tbody>'; return; }
  var head='<thead><tr><th class="l">종목</th><th>현재가</th><th>등락률</th><th class="l">시장</th></tr></thead>';
  var body=rows.map(function(r){ var nm=r.n||r.name, code=r.code||r.c||'', ch=+r.ch||0, px=(r.px!=null?r.px:r.price), cls=ch>0?'up':(ch<0?'down':'flat'), arw=ch>0?'▲':(ch<0?'▼':'–');
    return '<tr class="rowbtn" data-c="'+code+'"><td class="l"><div class="sym">'+nm+'<small>'+code+(r.mk?' · '+r.mk:'')+'</small></div></td>'
      +'<td class="num">'+(px!=null&&px!==''?(+px).toLocaleString():'–')+'</td>'
      +'<td class="num '+cls+'">'+arw+' '+Math.abs(ch).toFixed(2)+'%</td>'
      +'<td class="l" style="color:var(--sub)">'+(r.mk||'–')+'</td></tr>'; }).join('');
  el.innerHTML=head+'<tbody>'+body+'</tbody>';
}
document.addEventListener('click',function(e){ var b=e.target&&e.target.closest&&e.target.closest('#homeMktSeg button'); if(b){ _homeMkt=b.getAttribute('data-mk')||'all'; var seg=document.getElementById('homeMktSeg'); if(seg)seg.querySelectorAll('button').forEach(function(x){x.classList.toggle('on',x===b);}); renderHomeMarket(); } });
function starBtn(code,nm){ var on=watchHas(code);
  return '<button class="starbtn'+(on?' on':'')+'" data-c="'+code+'" title="관심종목" '
    +'onclick="event.stopPropagation();watchToggle(\''+code+'\')">'+(on?'★':'☆')+'</button>'; }
function updateWatchBadge(){ var a=$('.menu a[data-v=\"watch\"] .lbl')||$('.menu a[data-v=\"watch\"]'); if(a) a.textContent='관심'+(WATCH.length?' '+WATCH.length:''); }
/* 관심종목 화면 — 실시간 시세(/quotes 배치) + RADAR 점수 비교표 */
async function renderWatch(){
  var el=$('#watchPanel'); if(!el) return;
  if(!WATCH.length){ // (11/17) 빈 화면 → 바로 담을 수 있는 거래대금 상위 종목 제안
    var sug=((typeof KBOARD!=='undefined'&&KBOARD)||[]).slice(0,8);
    el.innerHTML='<div style="padding:22px 8px;text-align:center"><div style="font-size:15px;font-weight:800;margin-bottom:6px">아직 관심종목이 없어요</div>'
    +'<div style="color:var(--sub);font-size:12.5px;line-height:1.6">담아 두면 실시간 시세·레이더 점수를 한 표로 비교하고,<br>PC 오른쪽 칸에도 바로 떠요. 종목 화면에서 ☆ 를 눌러도 담겨요.</div>'
    +(sug.length?'<div style="margin-top:14px;font-size:12px;color:var(--faint)">오늘 거래대금 상위에서 바로 담기</div><div style="display:flex;flex-wrap:wrap;gap:6px;justify-content:center;margin-top:8px">'+sug.map(function(x){return '<button class="scfil" onclick="watchToggle(\''+x.c+'\',\''+esc(x.n)+'\');renderWatch()">☆ '+esc(x.n)+'</button>';}).join('')+'</div>':'')
    +'<button class="tf" onclick="showView(\'stock\')" style="margin-top:14px;font-weight:800">종목 골라보기로 가기 →</button></div>';
    if($('#watchupd'))$('#watchupd').textContent=''; return; }
  // 이름·통화·시장: RADAR/ALLSTK에서 우선 확보
  function meta(code){ var r=(RADAR||[]).find(function(x){return x.c===code;})
      ||(typeof ALLSTK!=='undefined'?ALLSTK:STK).find(function(x){return x.c===code;});
    return r?{n:r.n,mk:r.mk,ccy:r.ccy||'KRW',score:r.score}:{n:code,mk:'',ccy:'KRW'}; }
  // 실시간 시세: 프록시 있으면 국내/미국 나눠 배치 조회
  var live={};
  if(PROXY){
    var kr=WATCH.filter(function(c){return (meta(c).ccy||'KRW')!=='USD';});
    var us=WATCH.filter(function(c){return meta(c).ccy==='USD';});
    var jobs=[];
    if(kr.length) jobs.push(proxyJson('/quotes?mkt=KR&codes='+kr.join(',')));
    if(us.length) jobs.push(proxyJson('/quotes?mkt=US&codes='+us.join(',')));
    var res=await Promise.all(jobs);
    res.forEach(function(j){ if(j&&j.quotes) j.quotes.forEach(function(q){ if(q&&q.px!=null) live[q.code]={px:q.px,c:q.c}; }); });
  }
  var rows=WATCH.map(function(code){ var m=meta(code), q=live[code]||{};
    var px=q.px!=null?q.px:null, ch=q.c!=null?q.c:null;
    return {code:code,n:m.n,mk:m.mk,ccy:m.ccy,score:m.score,px:px,ch:ch}; });
  el.innerHTML='<table><thead><tr><th class="l">종목</th><th>현재가</th><th>등락</th><th>RADAR</th><th></th></tr></thead><tbody>'
    +rows.map(function(r){
      var pxT=r.px!=null?(r.ccy==='USD'?('$'+(+r.px).toLocaleString('en-US',{maximumFractionDigits:2})):won(r.px)):'—';
      var chT=r.ch!=null?('<span class="'+cls(r.ch)+'" style="font-weight:700">'+pctTxt(r.ch)+'</span>'):'<span style="color:var(--faint)">—</span>';
      var scT=r.score!=null?('<span class="scorepill'+(r.score>=80?'':' s2')+'">'+r.score+'</span>'):'<span style="color:var(--faint)">–</span>';
      return '<tr class="rowbtn" data-c="'+r.code+'"><td class="l"><div class="sym">'+r.n+'<small>'+r.code+(r.mk?' · '+r.mk:'')+'</small></div></td>'
        +'<td style="font-weight:700">'+pxT+'</td><td>'+chT+'</td><td>'+scT+'</td>'
        +'<td><button class="starbtn on" data-c="'+r.code+'" title="관심 해제" onclick="event.stopPropagation();watchToggle(\''+r.code+'\')">★</button></td></tr>';
    }).join('')+'</tbody></table>';
  $$('#watchPanel .rowbtn').forEach(function(tr){ tr.onclick=function(){ openStock(tr.dataset.c); }; });
  if($('#watchupd'))$('#watchupd').textContent='· '+nowHM()+' · '+WATCH.length+'종목';
  if(typeof mountScan==='function')mountScan(el,'stock');
}
/* ETF/ETN 판별 — 한국 ETF는 예외 없이 운용사 브랜드가 종목명 맨 앞에 붙는다.
   레버리지·인버스도 여기서 걸러진다(사용자가 토글로 제외 선택 시). */
/* ETF 전용 브랜드만(실제 종목명과 겹치는 HK·파워 등은 제외 — HK이노엔·파워로직스 오탐 방지) */
var ETF_RE=/^(KODEX|TIGER|PLUS|ACE|SOL|RISE|KBSTAR|ARIRANG|HANARO|KOSEF|KINDEX|KIWOOM|TIMEFOLIO|FOCUS)\b/i;
function isETF(s){ return ETF_RE.test((s&&s.n)||''); }
var hideETF=false;
try{ hideETF=localStorage.getItem('aurHideETF')==='1'; }catch(e){}
function radarUniverse(){
  // (11/17) 실시간이 없을 때 예시(STK) 점수를 실제처럼 보여주지 않는다 — 프록시가 없을 때만 예시
  var base=(useReal&&KISUNIV&&KISUNIV.length)?KISUNIV:(PROXY?[]:STK);
  return hideETF ? base.filter(function(s){return !isETF(s);}) : base;
}
/* 프록시 /radar → 실시간 스코어링 유니버스(계약: STK와 동일 필드). 실패 시 데모 유지 */
var KBOARD=null, _catchSeen={};
function toast(msg){ var t=document.createElement('div'); t.className='toast'; t.textContent=msg; document.body.appendChild(t);
  setTimeout(function(){t.classList.add('show');},10);
  setTimeout(function(){t.classList.remove('show'); setTimeout(function(){t.remove();},300);},3500); }
/* 실시간 포착 — board에서 급등/급락 종목. 새 급등(≥5%)은 토스트 */
function renderCatch(){
  var el=$('#catchFeed'); if(!el) return;
  var board=(KBOARD&&KBOARD.length)?KBOARD:null;
  if(!board){ el.innerHTML='<div style="color:var(--faint);font-size:12px;padding:6px 0">'+(PROXY?(_proxyDown?'실시간 연결 실패 · 1분 뒤 자동 재시도':'포착 대기 중…'):'프록시 연결 시 실시간 포착')+'</div>'; return; }
  var surge=board.filter(function(x){return hasNum(x.ch)&&x.ch>=3;}).sort(function(a,b){return b.ch-a.ch;}).slice(0,6);
  var plunge=board.filter(function(x){return hasNum(x.ch)&&x.ch<=-3;}).sort(function(a,b){return a.ch-b.ch;}).slice(0,6);
  function row(title,arr,c){ if(!arr.length) return '';
    return '<div style="margin-bottom:9px"><div style="font-size:11px;font-weight:800;color:var(--faint);margin-bottom:6px">'+title+'</div><div style="display:flex;gap:6px;flex-wrap:wrap">'
      +arr.map(function(x){return '<span class="catchchip" data-c="'+x.c+'"><b>'+x.n+'</b> <span class="'+c+'">'+(x.ch>=0?'+':'')+(+x.ch).toFixed(1)+'%</span></span>';}).join('')+'</div></div>'; }
  el.innerHTML=(surge.length||plunge.length)?(row('🔥 급등 (+3%↑)',surge,'up')+row('💧 급락 (−3%↓)',plunge,'down'))
    :'<div style="color:var(--faint);font-size:12px;padding:6px 0">±3% 이상 급등락 종목이 아직 없어요 (장중에 채워집니다).</div>';
  $$('#catchFeed .catchchip').forEach(function(t){t.onclick=function(){openStock(t.dataset.c);};});
  if($('#catchupd'))$('#catchupd').textContent='· '+nowHM();
  surge.forEach(function(x){ if(x.ch>=5&&!_catchSeen[x.c]){ _catchSeen[x.c]=1; if(!coinMode)uiNotice(x.n+' 급등 +'+(+x.ch).toFixed(1)+'%',x.c); } });
}
/* 히트맵 색 — 등락률(%) → 빨강(상승)/회색(보합)/파랑(하락), 강도는 |%| */
function heatColor(ch){ // (11/17) 등락 폭 7단계 — +1%와 +30%가 같은 색으로 보이던 것 개선 (Finviz 방식)
  var c=+ch||0;
  if(c>=5)return '#b4232f'; if(c>=3)return '#e0384b'; if(c>=1)return '#e86b78';
  if(c<=-5)return '#1f4fc4'; if(c<=-3)return '#2f6bff'; if(c<=-1)return '#6b93f0';
  return '#5b6472';
}
function renderHeatmap(){
  var el=$('#heatmap'); if(!el) return;
  var board=(KBOARD&&KBOARD.length)?KBOARD:null;
  if(!board){ el.innerHTML='<div style="color:var(--faint);font-size:12px;padding:14px 2px">'+(PROXY?(_proxyDown?'실시간 연결 실패 · 1분 뒤 자동 재시도':'불러오는 중…'):'프록시 연결 시 실시간 히트맵')+'</div>'; return; }
  var items=board.filter(function(x){return x.px&&hasNum(x.ch);}).slice(0,30);
  var amts=items.map(function(x){return x.amount||1;});
  var mx=Math.max.apply(null,amts)||1, mn=Math.min.apply(null,amts)||1;
  // (11/17) 칸 크기 = 거래대금 순위 (1~2위 크게 … 15위 밖 작게)
  items.sort(function(a,b){return (b.amount||0)-(a.amount||0);});
  el.innerHTML='<div class="heat heat2">'+items.map(function(x,i){
    var sz=i<2?'h-xl':(i<6?'h-l':(i<14?'h-m':'h-s'));
    return '<div class="htile '+sz+'" data-c="'+x.c+'" style="background:'+heatColor(x.ch)+'" title="'+x.n+' · 거래대금 '+(hasNum(x.amount)?fmtEok(Math.round(x.amount/1e8)):'–')+'">'
      +'<div class="hn">'+x.n+'</div><div class="hc">'+(x.ch>=0?'+':'')+(+x.ch).toFixed(2)+'%</div>'+(i<6&&hasNum(x.amount)?'<div class="ha">'+fmtEok(Math.round(x.amount/1e8))+'</div>':'')+'</div>';
  }).join('')+'</div>';
  $$('#heatmap .htile').forEach(function(t){ t.onclick=function(){ openStock(t.dataset.c); }; });
  var u='· '+nowHM()+' 기준'; if($('#heatupd'))$('#heatupd').textContent=u;
}
var _proxyDown=false, _proxyFail=0; // (11/19) 한 번 실패로는 띠를 안 띄운다 — 두 번 연속일 때만
/* (11/17) 종목 골라보기(국내): 목록 대기 중이면 다시 그리고, 이미 그려져 있으면 가격·등락·거래대금만 제자리 갱신 */
function _browseLive(){ try{
  if(typeof stkMkt==='undefined'||stkMkt!=='KR'||!document.getElementById('browseNote'))return;
  if(window._browseWait){ renderStockBrowse(); return; }
  (KBOARD||[]).forEach(function(b){ var a=document.getElementById('bam-'+b.c); if(a&&hasNum(b.amount))a.textContent=fmtEok(Math.round(b.amount/1e8)); });
}catch(e){} }
function _setProxyDown(v){ if(_proxyDown===v)return; _proxyDown=v; var db=$('#demoban'); if(db){ if(v){ db.style.display=''; db.innerHTML='⚠️ <b>실시간 데이터 연결 실패</b> — 1분 뒤 자동으로 다시 시도해요. 연결되면 레이더 순위가 다시 떠요.'; } }
  try{ renderCatch(); renderHeatmap(); renderHomeMarket(); _browseLive(); if(!RADAR.length)renderRadar(); }catch(e){} }
async function loadKisRadar(){
  if(!PROXY) return;
  try{
    var j=await fetch(PROXY+'/radar?mkt=KR&limit=40').then(function(r){if(!r.ok)throw new Error(r.status);return r.json();});
    if(!(j&&Array.isArray(j.stocks)&&j.stocks.length))throw new Error('empty');
    _proxyFail=0; _setProxyDown(false);
    if(j&&Array.isArray(j.stocks)&&j.stocks.length){
      // 이전 순위 저장 → 1분 순위변화(dRank) 계산
      var prev={}; RADAR.forEach(function(r){prev[r.c]=r.rank;});
      j.stocks.forEach(function(s){ s.ccy='KRW'; });
      KISUNIV=j.stocks; useReal=true; window._prevRank=prev;
      if(Array.isArray(j.board)&&j.board.length){ KBOARD=j.board; _browseLive(); if(typeof renderRailWatch==='function')renderRailWatch(); if(typeof _glLive==='function')setTimeout(_glLive,0); renderHeatmap(); renderCatch(); renderStrongSectors(); if(typeof renderHomeMarket==='function')renderHomeMarket(); }
      var db=$('#demoban'); if(db)db.style.display='none';
      renderRadar(); renderCats();
    }
  }catch(e){ if(++_proxyFail>=2)_setProxyDown(true); }
}
function computeRadar(){
  var uni=radarUniverse();
  RADAR=uni.map(function(s){ var r=aureumScore(s); return Object.assign({},s,{score:r.total,g:r.groups,gmax:r.gmax,reasons:r.reasons,grade:r.grade}); });
  RADAR.sort(function(a,b){return b.score-a.score;});
  RADAR.forEach(function(r,i){ r.rank=i+1;
    if(useReal && window._prevRank && window._prevRank[r.c]!=null){ r.dRank=window._prevRank[r.c]-r.rank; }
    var st=radarStatus(r.dRank,r.cooling); r.status=st[0]; r.stcls=st[1]; });
  if(!SEL||!radarUniverse().find(function(x){return x.c===SEL.c;})) SEL=RADAR[0];
}
function pressBar(g){ var n=Math.round(g.press/25*5); var h=''; for(var i=0;i<5;i++)h+='<i class="'+(i<n?'on':'')+'"></i>'; return '<span class="press">'+h+'</span>'; }
function mvHtml(d){ if(d>0)return '<span class="mv up">↑ +'+d+'</span>'; if(d<0)return '<span class="mv down">↓ '+d+'</span>'; return '<span class="mv flat">→</span>'; }

function radarRow(r,full){
  var pc=cls(r.ch);
  var hs=r.score>=80?['강세','rise']:r.score>=70?['상승','rise']:['보합','steady'];
  var stCell=full?'<span class="st '+r.stcls+'">'+r.status+'</span>':'<span class="st '+hs[1]+'">'+hs[0]+'</span>';
  return '<tr class="rowbtn'+(SEL&&SEL.c===r.c?' sel':'')+'" data-c="'+r.c+'">'
    +'<td class="l"><span class="rank">'+r.rank+'</span></td>'
    +'<td class="l"><div class="sym" style="display:flex;align-items:center;gap:6px">'+starBtn(r.c)+'<div>'+r.n+'<small>'+r.c+' · '+r.mk+'</small></div></div></td>'
    +'<td><span class="scorepill'+(r.score>=80?'':' s2')+'">'+r.score+'</span></td>'
    +(full?'<td>'+mvHtml(r.dRank)+'</td>':'')
    +'<td class="'+pc+'">'+pctTxt(r.ch)+'</td>'
    +(full?'<td>'+pressBar(r.g)+'</td>':'')
    +'<td>'+stCell+'</td></tr>';
}
/* RADAR 헤더의 ETF 포함/제외 토글 (#mktfilter 자리). 기본=포함 */
function renderEtfToggle(){
  var el=$('#mktfilter'); if(!el) return;
  el.innerHTML='<button id="etfToggle" style="font:inherit;font-size:11px;font-weight:700;cursor:pointer;'
    +'border:1px solid var(--line);border-radius:12px;padding:3px 10px;margin-left:8px;'
    +'background:'+(hideETF?'transparent':'var(--line2)')+';color:'+(hideETF?'var(--faint)':'var(--ink)')+'">'
    +(hideETF?'ETF 제외됨':'ETF 포함')+'</button>';
  var b=$('#etfToggle'); if(b) b.onclick=function(){
    hideETF=!hideETF; try{localStorage.setItem('aurHideETF',hideETF?'1':'0');}catch(e){}
    renderRadar(); renderQuickView();
  };
}
/* ═══════════ 업종(테마) 실데이터 — 거래대금 상위 종목을 섹터로 분류 ═══════════
   추측 API 대신 종목→섹터 매핑 + board의 실제 등락률로 업종 강도 계산(신뢰성). */
var SECTOR_ICON={'반도체':'🔲','2차전지':'🔋','자동차':'🚗','조선':'🚢','방산':'🛡️','바이오·제약':'🧬',
  '인터넷·플랫폼':'🌐','금융':'🏦','화학·정유':'⚗️','철강·소재':'🏗️','엔터·미디어':'🎬','로봇·AI':'🤖',
  '원자력·전력':'⚡','게임':'🎮','건설':'🏢','유통·소비재':'🛒','통신':'📡'};
var SECTOR_MAP={
  '005930':'반도체','000660':'반도체','042700':'반도체','000990':'반도체','240810':'반도체','357780':'반도체','403870':'반도체','058470':'반도체',
  '373220':'2차전지','006400':'2차전지','247540':'2차전지','086520':'2차전지','066970':'2차전지','003670':'2차전지','137400':'2차전지',
  '005380':'자동차','000270':'자동차','012330':'자동차','161390':'자동차','204320':'자동차','011210':'자동차',
  '329180':'조선','042660':'조선','010140':'조선','009540':'조선','075580':'조선',
  '012450':'방산','079550':'방산','064350':'방산','272210':'방산','047810':'방산',
  '207940':'바이오·제약','068270':'바이오·제약','196170':'바이오·제약','000100':'바이오·제약','128940':'바이오·제약','302440':'바이오·제약','091990':'바이오·제약','326030':'바이오·제약','145020':'바이오·제약',
  '035420':'인터넷·플랫폼','035720':'인터넷·플랫폼','323410':'인터넷·플랫폼','259960':'인터넷·플랫폼','376300':'인터넷·플랫폼',
  '105560':'금융','055550':'금융','086790':'금융','316140':'금융','138040':'금융','032830':'금융','000810':'금융','024110':'금융','029780':'금융',
  '051910':'화학·정유','096770':'화학·정유','010950':'화학·정유','011170':'화학·정유','009830':'화학·정유','285130':'화학·정유',
  '005490':'철강·소재','004020':'철강·소재','103140':'철강·소재','014820':'철강·소재',
  '352820':'엔터·미디어','041510':'엔터·미디어','035900':'엔터·미디어','122870':'엔터·미디어','253450':'엔터·미디어',
  '277810':'로봇·AI','454910':'로봇·AI','108860':'로봇·AI','056080':'로봇·AI',
  '034020':'원자력·전력','052690':'원자력·전력','015760':'원자력·전력','267260':'원자력·전력','112610':'원자력·전력',
  '036570':'게임','251270':'게임','225570':'게임','263750':'게임','078340':'게임','293490':'게임','095660':'게임',
  '000720':'건설','028050':'건설','047040':'건설','375500':'건설','006360':'건설',
  '139480':'유통·소비재','023530':'유통·소비재','097950':'유통·소비재','280360':'유통·소비재','004370':'유통·소비재',
  '017670':'통신','030200':'통신','032640':'통신'};
function realCats(){
  if(!KBOARD||!KBOARD.length) return null;
  var byS={};
  KBOARD.forEach(function(x){ if(isETF(x))return; var sec=SECTOR_MAP[x.c]; if(!sec)return; (byS[sec]=byS[sec]||[]).push(x); });
  var keys=Object.keys(byS); if(keys.length<3) return null; // 매핑이 너무 적으면 데모 유지
  var cats=keys.map(function(sec){ var mem=byS[sec];
    var totAmt=mem.reduce(function(a,m){return a+(m.amount||0);},0)||1;
    var wch=mem.reduce(function(a,m){return a+((m.ch||0)*(m.amount||0));},0)/totAmt; // 거래대금 가중 등락률
    mem.sort(function(a,b){return (b.amount||0)-(a.amount||0);});
    var sc=Math.max(0,Math.min(100,Math.round(50+wch*6)));
    var top=mem.slice(0,3).map(function(m){return [m.n, Math.max(0,Math.min(100,Math.round(50+(m.ch||0)*6)))];});
    return { ic:SECTOR_ICON[sec]||'📊', nm:sec, sc:sc, d:0, chg:+wch.toFixed(2), val:Math.round(totAmt/1e8), top:top, members:mem.length, _real:true };
  });
  cats.sort(function(a,b){return b.sc-a.sc;});
  return cats;
}
function getCats(){ return realCats()||CATS; }
function renderStrongSectors(){
  var el=$('#strongSectors'); if(!el)return;
  var arr=getCats().slice().sort(function(a,b){return b.sc-a.sc;});
  el.innerHTML='<table><thead><tr><th class="l">업종</th><th>업종 SCORE</th><th>등락률</th></tr></thead><tbody>'
    +arr.map(function(x,i){ var medal=i<3?'<span class="scorepill" style="min-width:20px;padding:2px 6px;border-radius:50%;margin-right:7px">'+(i+1)+'</span>':'<span class="rank" style="margin-right:9px;display:inline-block;width:20px;text-align:center">'+(i+1)+'</span>';
      var barw=Math.round((x.sc-40)/55*100);
      return '<tr><td class="l">'+medal+'<span style="font-weight:700">'+x.ic+' '+x.nm+'</span></td>'
        +'<td><div style="display:flex;align-items:center;gap:8px;justify-content:flex-end"><div style="width:64px;height:5px;background:var(--line);border-radius:3px;overflow:hidden"><div style="width:'+barw+'%;height:100%;background:linear-gradient(90deg,var(--gold),var(--gold2))"></div></div><b style="width:22px;text-align:right">'+x.sc+'</b></div></td>'
        +'<td class="'+cls(x.chg)+'" style="font-weight:700">'+pctTxt(x.chg)+'</td></tr>';
    }).join('')+'</tbody></table>';
}
function _radarEmpty(n){ return '<tr><td colspan="'+n+'" style="text-align:center;color:var(--faint);padding:20px">'+(_proxyDown?'⚠️ 실시간 연결 실패 — 1분 뒤 자동으로 다시 시도해요':'실시간 시세 불러오는 중…')+'</td></tr>'; }
function renderRadar(){
  computeRadar();
  // home top10 (compact)
  var hr=$('#homeRadar');
  if(hr){ hr.innerHTML='<thead><tr><th class="l">#</th><th class="l">종목</th><th>SCORE</th><th>등락률</th><th>상태</th></tr></thead><tbody>'
    +(RADAR.length?RADAR.slice(0,5).map(function(r){return radarRow(r,false);}).join(''):_radarEmpty(5))+'</tbody>';
    if(typeof _glLive==='function')setTimeout(_glLive,0);
  }
  // full radar
  var fr=$('#fullRadar');
  if(fr){ fr.innerHTML='<thead><tr><th class="l">#</th><th class="l">종목</th><th>SCORE</th><th>1M</th><th>등락률</th><th>압력</th><th>상태</th></tr></thead><tbody>'
    +(RADAR.length?RADAR.slice(0,10).map(function(r){return radarRow(r,true);}).join(''):_radarEmpty(7))+'</tbody>';
  }
  // RADAR 행 클릭 → 종목 상세 바로 열기 (별 클릭은 stopPropagation 으로 제외됨)
  $$('#homeRadar .rowbtn, #fullRadar .rowbtn').forEach(function(tr){ tr.onclick=function(){ openStock(tr.dataset.c); }; });
  renderEtfToggle();
  if(typeof renderSummary==='function')renderSummary();
  if(typeof renderBriefing==='function')renderBriefing();
  var u='· '+nowHM()+' 기준'; if($('#radarupd'))$('#radarupd').textContent=u; if($('#radarupd2'))$('#radarupd2').textContent=u;
  renderQuickView();
}
function renderQuickView(){
  var el=$('#quickView'); if(!el||!SEL)return; var r=SEL;
  function bar(k,v,mx){ if(!mx)return ''; return '<div class="bar"><span class="k">'+k+'</span><div class="track"><div class="fill" style="width:'+Math.min(100,v/mx*100)+'%"></div></div><span class="vv">'+v+' / '+mx+'</span></div>'; }
  var gm=r.gmax||{trade:35,price:30,press:25,flow:5,trend:5};
  el.innerHTML='<div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><span class="big">'+r.n+'</span><span style="color:var(--faint);font-size:12px">'+r.c+'</span></div>'
    +'<div style="font-size:15px;font-weight:800;margin-top:2px" class="'+cls(r.ch)+'">'+won(r.px)+' <span style="font-size:13px">'+pctTxt(r.ch)+'</span></div>'
    +'<div class="gauge"><div class="gnum" style="color:var(--gold)">'+r.score+'</div><div><div style="font-size:11px;color:var(--faint);font-weight:700">RADAR SCORE / 100</div><div style="font-weight:800;margin-top:2px">'+r.grade[0]+'</div><div style="margin-top:3px"><span class="st '+r.stcls+'">'+r.status+'</span></div></div></div>'
    +bar('거래 활성',r.g.trade,gm.trade)+bar('가격 움직임',r.g.price,gm.price)+bar('실시간 압력',r.g.press,gm.press)+bar('수급',r.g.flow,gm.flow)+bar('추세',r.g.trend,gm.trend)
    +'<div style="font-size:11px;font-weight:700;color:var(--faint);margin:14px 0 0;text-transform:uppercase;letter-spacing:.5px">선정 이유</div>'
    +'<ul class="reasons">'+r.reasons.map(function(x){return '<li>'+x+'</li>';}).join('')+'</ul>'
    +'<div style="margin-top:12px"><a class="more" data-v="stock" onclick="openStock(\''+r.c+'\')" style="cursor:pointer">종목 상세 분석 ›</a></div>';
  $$('#quickView .more[data-v]').forEach(bindNav);
}

/* ⚙️ RADAR 엔진 튜닝 패널 */
const TLAB={trade:'거래 활성',price:'가격 움직임',press:'실시간 압력',flow:'수급',trend:'추세'};
function renderTune(){
  var el=$('#tunePanel'); if(!el)return;
  el.innerHTML='<div class="card"><div class="ch"><h2>레이더 엔진 튜닝 <span style="font-weight:600;color:var(--faint);font-size:12px">그룹 배점 조정 → 즉시 재순위</span></h2><div class="r"><span class="more" onclick="resetTune()">스펙 기본값 ↺</span></div></div>'
    +'<div class="pad"><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:14px">'
    +['trade','price','press','flow','trend'].map(function(k){return '<label style="font-size:12px;font-weight:700;color:var(--sub);display:block">'+TLAB[k]+' <b style="color:var(--gold);float:right" id="tw-'+k+'">'+TUNE.w[k]+'</b><input type="range" min="0" max="50" step="1" value="'+TUNE.w[k]+'" oninput="setTune(\''+k+'\',this.value)" style="width:100%;margin-top:8px;accent-color:var(--gold)"></label>';}).join('')
    +'</div><div style="font-size:11px;color:var(--faint);margin-top:12px;line-height:1.5">기본값 <b>거래35·가격30·압력25·수급5·추세5</b> = 스펙 배점. 슬라이더로 비중을 바꾸면 TOP 10이 즉시 재정렬됩니다(100점 정규화). 예: 이미 급등한 종목보다 <b>초기 자금유입</b>을 잡으려면 거래 활성↑, 추격 방지엔 가격↓.</div></div></div>';
}
function setTune(k,v){ TUNE.w[k]=+v; var b=$('#tw-'+k); if(b)b.textContent=v; try{localStorage.setItem('aurtune',JSON.stringify(TUNE.w));}catch(e){} renderRadar(); renderCats(); }
function resetTune(){ TUNE.w=Object.assign({},GMAX); try{localStorage.removeItem('aurtune');}catch(e){} renderTune(); renderRadar(); renderCats(); }
window.setTune=setTune; window.resetTune=resetTune;

/* 지수 스트립 */
/* 지수 카드 작은 그래프 = 최근 20거래일 종가(feeds/flow.json) + 지금 값 */
function _idxTrend(x){ var t=(typeof FLOWMETA!=='undefined'&&FLOWMETA&&FLOWMETA.trend&&FLOWMETA.trend[x.nm])||null; if(!t||!t.length)return x.tr||[];
  var arr=t.map(function(p){return p[1];}); if(x._real&&x.v){ if(t[t.length-1][0]===_bbToday())arr[arr.length-1]=x.v; else arr.push(x.v); } return arr; }
function _fmtJo(m){ m=+m||0; return m>=1e6?(m/1e6).toFixed(1)+'조':(m/100).toFixed(0)+'억'; }   // 백만원 → 조/억
function _fmtEok(k){ k=+k||0; return (k/1e5).toFixed(2)+'억주'; }                               // 천주 → 억주
/* 맨 위 '지수' 한 줄 — 모든 화면 공통 (10/19 사용자 결정)
   · 핵심 8개, 홈·코인 포함 · 공포탐욕은 맨 끝
   · 나스닥100·S&P = 실제 지수(ETF 가격 X, QQQ·SPY 가 따라가는 지수·선물과 같은 기준). 미국장 중엔 지수 전일 종가 × QQQ·SPY 실시간 등락률, 장 닫히면 선물
   · 한국 낮(평일 08~16시)엔 국장 먼저, 그 밖엔 미국 먼저
   자료: feeds/macro.json (scripts/update_macro.py, news.yml 30분마다) */
var _MACRO=null;
function _macroLoad(){ fetch('feeds/macro.json?t='+Date.now(),{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(j){ _MACRO=j; renderIdxBar(); if(typeof _glLive==='function')_glLive(); } }).catch(function(){}); }
function _usOpen(){ try{ var p={}; new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',weekday:'short',hour:'numeric',minute:'numeric',hour12:false}).formatToParts(new Date()).forEach(function(x){p[x.type]=x.value;});
  if(p.weekday==='Sat'||p.weekday==='Sun')return false; var m=(+p.hour%24)*60+(+p.minute); return m>=570&&m<960; }catch(e){ return false; } }
function _krDay(){ var d=new Date(Date.now()+9*3600e3), w=d.getUTCDay(), h=d.getUTCHours(); return w>=1&&w<=5&&h>=8&&h<16; }
/* 미국 지수 한 개 값 — 장중: 지수 전일 종가 × ETF 실시간 등락률 / 장 닫힘: 선물 / 없으면 마지막 지수 값. 지수 줄·홈 타일 공용 */
function _usIdx(code,etf,fc){ var M=_MACRO||{}, ix=(M.idx||{})[code], fu=(M.fut||{})[fc];
  if(_usOpen()){ var e=IDX.filter(function(y){return y.etf===etf;})[0];
    if(ix&&ix.prev&&e&&e._real&&!e._fb&&e.c!=null) return {v:ix.prev*(1+e.c/100),c:e.c,tip:etf+' 실시간 등락률로 계산'};
    return ix?{v:ix.v,c:ix.c}:null; }
  if(fu&&fu.v) return {v:fu.v,c:fu.c,fut:true,tip:'미국장 닫힘 — 선물(10분 지연, 30분마다 갱신)'};
  return ix?{v:ix.v,c:ix.c}:null; }
function renderIdxBar(){
  var ib=$('#idxbar'); if(!ib)return;
  if(coinMode){uiCoinBar();return;}
  ib.title='누르면 시장지표 화면';
  if(!_MACRO&&!renderIdxBar._m){ renderIdxBar._m=1; _macroLoad(); setInterval(_macroLoad,5*60e3); }
  if(!_FS&&!renderIdxBar._fs){ renderIdxBar._fs=1; _fsLoad(function(j){ if(j)renderIdxBar(); }); }
  function f2(v,d){ return (+v).toLocaleString('en-US',{minimumFractionDigits:d==null?2:d,maximumFractionDigits:d==null?2:d}); }
  function it(nm,v,c,col,tip){ return '<span'+(tip?' title="'+tip+'"':'')+'><span class="ib-nm">'+nm+'</span><span class="ib-v"'+(col?' style="color:'+col+'"':'')+'>'+v+'</span>'+(c==null?'':'<span class="'+cls(c)+'" style="font-weight:700">'+pctTxt(c)+'</span>')+'</span>'; }
  function kr(k,nm){ var x=IDX.filter(function(y){return y.nm===k;})[0]; var ok=x&&x.v&&x._real; return it(nm||k,ok?f2(x.v):'—',ok?x.c:null); }
  var M=_MACRO||{}, I=M.idx||{}, F=M.fut||{}, open=_usOpen();
  function us(nm,code,etf,fc){ var q=_usIdx(code,etf,fc); if(!q)return '';
    return it(nm+(q.fut?'<small style="opacity:.75">선물</small>':''),f2(q.v),q.c,null,q.tip); }
  var K=kr('KOSPI')+kr('KOSDAQ')+kr('USD/KRW','원달러');
  var U=us('나스닥100','.NDX','QQQ','NQcv1')+us('S&P500','.INX','SPY','EScv1');
  var fn=_FS&&_FS.now, X='';
  if(M.VIX&&M.VIX.v)X+=it('VIX',f2(M.VIX.v),M.VIX.c); else if(fn&&fn.vix)X+=it('VIX',f2(fn.vix),null);
  if(M.US10Y&&M.US10Y.v)X+=it('미국10년',f2(M.US10Y.v)+'%',M.US10Y.c);
  var G=(fn&&fn.fg!=null)?it('공포탐욕',Math.round(fn.fg)+' '+fn.zone,null,_fsColor(fn.fg),'CNN 공포탐욕 지수 · 하루 1번 갱신'):'';
  ib.innerHTML='<span class="ib-lb">지수</span>'+(_krDay()?K+U:U+K)+X+G+'<span class="ib-t">마켓 ›</span>';
}
function renderIdx(){
  var el=$('#idxstrip'); if(!el)return;
  el.innerHTML=IDX.map(function(x){ var pc=cls(x.c), col=x.c>0?'var(--up)':x.c<0?'var(--down)':'var(--flat)';
    var badge=(!x._real&&!x._us)?' <span style="font-size:9px;font-weight:800;color:var(--gold);border:1px solid var(--gold);border-radius:4px;padding:0 4px;vertical-align:middle">데모</span>':(x._us?' <span style="font-size:9px;font-weight:800;color:var(--sub);border:1px solid var(--line);border-radius:4px;padding:0 4px;vertical-align:middle">ETF</span>':'');
    var valTxt=(x._us?'$':'')+(x.v||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
    var foot=x._us?('<span>'+(x._fb?'미국 ETF · 전일 종가':'미국 ETF')+'</span><span>'+x.etf+' · 코인 상관</span>'):(x.fx?('<span>하나은행 고시</span><span>'+(x.hi20?'20일 고 '+x.hi20.toLocaleString():'')+'</span>'):('<span>거래대금 '+x.val+'</span><span>거래량 '+x.vol+'</span>'));
    var trs=_idxTrend(x);
    return '<div class="idx"><div class="nm">'+x.nm+badge+'</div>'+(trs.length>1?sparkline(trs,96,44,col):'')
      +'<div class="v num '+pc+'">'+((!x._real&&(x._us||!x.v))?'—':valTxt)+'</div>'
      +'<div class="d num '+pc+'">'+arw(x.c)+' '+Math.abs(x.d||0).toFixed(2)+' ('+pctTxt(x.c)+')</div>'
      +'<div class="foot">'+foot+'</div></div>';
  }).join('');
  if(typeof _glLive==='function')setTimeout(_glLive,0);
  renderIdxBar();
  // footer ticker
  var ft=$('#footTicker'); if(ft)ft.innerHTML=IDX.slice(0,2).filter(function(x){return x.v;}).map(function(x){return x.nm+' <span class="'+cls(x.c)+'">'+x.v.toLocaleString()+' '+arw(x.c)+pctTxt(x.c).replace('+','')+'</span>';}).join('');
}
/* 미국 지수(나스닥·S&P) — ETF(QQQ/SPY) 실데이터로 지수 스트립 채움. 코인↔나스닥 상관 참고용 */
function loadUsIdx(){
  if(!PROXY)return;
  fetch(PROXY+'/quotes?mkt=US&codes=QQQ,SPY').then(function(r){return r.json();}).then(function(q){
    if(!q||!q.quotes)return; var m={}; q.quotes.forEach(function(x){m[x.code]=x;});
    IDX.forEach(function(ix){ if(ix.etf&&m[ix.etf]&&m[ix.etf].px!=null){ var qq=m[ix.etf];
      ix.v=+qq.px; ix.c=+qq.c||0; ix.d=ix.v*(ix.c/100); ix._real=true; ix._fb=false;
      ix.tr=(ix.tr||[]).concat([ix.v]); if(ix.tr.length>9)ix.tr=ix.tr.slice(-9); } });
    renderIdx();
  }).catch(function(){});
}
/* SMART MONEY */
function renderSmart(){ if(typeof _glLive==='function')setTimeout(_glLive,0);
  var el=$('#smartMoney'); if(!el)return; var side=window._smartSide||'buy', sell=(side==='sell');
  var tbl=function(rows){ if(!rows||!rows.length)return '<div style="color:var(--faint);font-size:12px;padding:6px 0">집계 중…</div>'; return '<table><tbody>'+(rows||[]).map(function(r,i){return '<tr><td class="l"><span class="rank">'+(i+1)+'</span> '+r[0]+'</td><td class="'+(sell?'down':'up')+'" style="font-weight:700">'+(sell?'−':'+')+r[1].toLocaleString()+'억</td></tr>';}).join('')+'</tbody></table>'; };
  var tog=function(s,t){ var on=side===s; return '<button class="ibtn smtog" data-s="'+s+'" style="width:auto;padding:0 14px;border:1px solid '+(on?'var(--gold)':'var(--line)')+';border-radius:20px;font-weight:800;font-size:12.5px'+(on?';color:var(--gold)':'')+'">'+t+'</button>'; };
  var lbl=sell?'순매도':'순매수', fList=sell?SMART.foreignSell:SMART.foreign, iList=sell?SMART.instSell:SMART.inst;
  el.innerHTML='<div style="display:flex;gap:6px;margin-bottom:12px">'+tog('buy','순매수')+tog('sell','순매도')+(FLOWMETA&&FLOWMETA.smart&&FLOWMETA.smart.date?'<span style="margin-left:auto;align-self:center;font-size:11px;color:var(--faint)">'+_ymdMD(FLOWMETA.smart.date)+' 확정 · 시총 상위</span>':'')+'</div>'
    +'<div style="display:grid;gap:16px">'
    +'<div><div style="font-size:12px;font-weight:800;margin-bottom:5px">🌐 외국인 '+lbl+' TOP</div>'+tbl(fList)+'</div>'
    +'<div><div style="font-size:12px;font-weight:800;margin-bottom:5px">🏛️ 기관 '+lbl+' TOP</div>'+tbl(iList)+'</div></div>';
  el.querySelectorAll('.smtog').forEach(function(b){ b.onclick=function(){ window._smartSide=b.dataset.s; renderSmart(); }; });
}
/* (12/09) 연기금 카드 — feeds/flow.json pension (한국투자증권 기금 순매수, 시총 상위) */
function renderPension(){
  var el=$('#pensionMoney'); if(!el)return; var side=window._penSide||'buy', sell=(side==='sell'), P=(FLOWMETA&&FLOWMETA.pension)||null;
  var d=$('#pensionDate'); if(d)d.textContent=P&&P.date?_ymdMD(P.date)+' 확정 · 시총 상위':'';
  var rows=sell?SMART.pensionSell:SMART.pension;
  var tog=function(s,t){ var on=side===s; return '<button class="ibtn pentog" data-s="'+s+'" style="width:auto;padding:0 14px;border:1px solid '+(on?'var(--gold)':'var(--line)')+';border-radius:20px;font-weight:800;font-size:12.5px'+(on?';color:var(--gold)':'')+'">'+t+'</button>'; };
  el.innerHTML='<div style="display:flex;gap:6px;margin-bottom:12px">'+tog('buy','순매수')+tog('sell','순매도')+'</div>'
    +((rows&&rows.length)?'<table><tbody>'+rows.map(function(r,i){return '<tr><td class="l"><span class="rank">'+(i+1)+'</span> '+esc(String(r[0]))+'</td><td class="'+(sell?'down':'up')+'" style="font-weight:700">'+(sell?'−':'+')+r[1].toLocaleString()+'억</td></tr>';}).join('')+'</tbody></table>':'<div style="color:var(--faint);font-size:12px;padding:6px 0">집계 중…</div>');
  el.querySelectorAll('.pentog').forEach(function(b){ b.onclick=function(){ window._penSide=b.dataset.s; renderPension(); }; });
}
/* (12/16) 공매도 · 공모주 일정 · 시장 과열 지표 — feeds/extra.json (한국투자증권, flow.yml 이 갱신) */
var EXTRA=null;
function loadExtraFeed(){ try{ fetch('feeds/extra.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(!j)return; EXTRA=j; renderShort(); renderIpo(); renderHeat(); renderRank(); renderDiv(); _xMarginFallback(); if(typeof _glLive==='function')_glLive(); }).catch(function(){}); }catch(e){} }
function _xEmpty(t){ return '<div style="color:var(--faint);font-size:12px;padding:6px 0">'+(t||'집계 중…')+'</div>'; }
function _xPct(v){ return (v==null||!isFinite(v))?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'">'+(v>0?'+':'')+(+v).toFixed(2)+'%</span>'; }
function _xJo(v){ v=+v||0; return v>=10000?(v/10000).toLocaleString('ko-KR',{maximumFractionDigits:1})+'조':v.toLocaleString()+'억'; }
function _xTog(cls,cur,list){ return '<div style="display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap">'+list.map(function(x){ var on=cur===x[0]; return '<button class="ibtn '+cls+'" data-s="'+x[0]+'" style="width:auto;padding:0 14px;border:1px solid '+(on?'var(--gold)':'var(--line)')+';border-radius:20px;font-weight:800;font-size:12.5px'+(on?';color:var(--gold)':'')+'">'+x[1]+'</button>'; }).join('')+'</div>'; }
/* 반대매매 자료가 3일 넘게 묵었으면(깃허브 쪽 중계 실패) 보는 사람 브라우저가 예약기에서 직접 받아 채운다 */
function _xMarginFallback(){ var M=EXTRA&&EXTRA.margin, last=M&&M.length?M[M.length-1][0]:'', lim=new Date(Date.now()-3*864e5+9*3600e3).toISOString().slice(0,10).replace(/-/g,'');
  if(last&&last>=lim)return; if(window._xmfTried)return; window._xmfTried=1;
  fetch('https://vantor-scheduler.wlsghman1.workers.dev/margin').then(function(r){return r.json();}).then(function(j){ if(j&&j.ok&&j.data&&j.data.length){ EXTRA.margin=j.data; renderHeat(); if(typeof _glLive==='function')_glLive(); } }).catch(function(){}); }
function renderShort(){
  var el=$('#shortBox'); if(!el)return; var S=EXTRA&&EXTRA.short, side=window._shSide||'ratio';
  var d=$('#shortDate'); if(d)d.textContent=S&&S.date?_ymdMD(S.date)+' 확정 · 시총 상위 '+S.n+'종목':'';
  if(!S){ el.innerHTML=_xEmpty(); return; }
  var rows=S[side]||[];
  var head='<tr><th class="l">종목</th><th>공매도 비중</th><th>'+(side==='surge'?'직전 5일 평균':'공매도 금액')+'</th><th>등락률</th></tr>';
  el.innerHTML=_xTog('shtog',side,[['ratio','비중 상위'],['surge','갑자기 늘어난 종목'],['amount','금액 상위']])
    +'<div style="font-size:12px;color:var(--sub);margin-bottom:8px">시총 상위 평균 공매도 비중 <b>'+S.avg+'%</b>'+(side==='surge'?' · 비중 3% 이상이면서 직전 5일 평균의 2배 넘은 종목':'')+'</div>'
    +(rows.length?'<div style="overflow-x:auto"><table><thead>'+head+'</thead><tbody>'+rows.map(function(r,i){ return '<tr><td class="l"><span class="rank">'+(i+1)+'</span> '+esc(r.n)+'</td><td style="font-weight:700;color:'+(r.r>=10?'var(--gold)':'inherit')+'">'+r.r.toFixed(2)+'%</td><td>'+(side==='surge'?(r.avg5==null?'—':r.avg5.toFixed(2)+'%'):(+r.a).toLocaleString()+'억')+'</td><td>'+_xPct(r.ch)+'</td></tr>'; }).join('')+'</tbody></table></div>':_xEmpty(side==='surge'?'오늘은 갑자기 늘어난 종목이 없어요':''));
  el.querySelectorAll('.shtog').forEach(function(b){ b.onclick=function(){ window._shSide=b.dataset.s; renderShort(); }; });
}
function _ipoState(x,today){ if(x.list&&x.list<=today)return ['상장','var(--faint)']; if(x.s0<=today&&today<=x.s1)return ['청약 중','var(--up)']; if(today<x.s0)return ['청약 예정','var(--gold)']; return [x.list?'상장 예정':'청약 마감','var(--sub)']; }
function _kstToday(){ var d=new Date(Date.now()+9*3600e3); return d.toISOString().slice(0,10); }
function _mdOf(s){ s=String(s||''); return s.length>=10?(+s.slice(5,7))+'/'+(+s.slice(8,10)):''; }
function renderIpo(){
  var el=$('#ipoBox'); if(!el)return; var L=EXTRA&&EXTRA.ipo;
  var d=$('#ipoDate'); if(d)d.textContent=EXTRA&&EXTRA.checked?EXTRA.checked.slice(5).replace('-','/')+' 확인':'';
  if(!L){ el.innerHTML=_xEmpty(); return; } if(!L.length){ el.innerHTML=_xEmpty('앞으로 45일 안에 잡힌 공모주 청약이 없어요'); return; }
  var t=_kstToday();
  el.innerHTML='<div style="overflow-x:auto"><table><thead><tr><th class="l">종목</th><th>상태</th><th>청약일</th><th>확정 공모가</th><th>환불일</th><th>상장일</th><th class="l">주관사</th></tr></thead><tbody>'
    +L.map(function(x){ var st=_ipoState(x,t); return '<tr><td class="l" style="font-weight:700">'+esc(x.n)+'</td><td style="color:'+st[1]+';font-weight:700">'+st[0]+'</td><td>'+_mdOf(x.s0)+(x.s1&&x.s1!==x.s0?'~'+_mdOf(x.s1):'')+'</td><td>'+(x.px?x.px.toLocaleString()+'원':'미정')+'</td><td>'+(_mdOf(x.pay)||'—')+'</td><td>'+(_mdOf(x.list)||'미정')+'</td><td class="l" style="color:var(--sub)">'+esc(x.mgr)+'</td></tr>'; }).join('')+'</tbody></table></div>';
}
function _spark(vals,color){ if(!vals||vals.length<2)return ''; var w=260,h=46,mn=Math.min.apply(null,vals),mx=Math.max.apply(null,vals),rg=(mx-mn)||1;
  var pts=vals.map(function(v,i){ return (i/(vals.length-1)*w).toFixed(1)+','+(h-3-(v-mn)/rg*(h-6)).toFixed(1); }).join(' ');
  return '<svg viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" style="width:100%;height:46px;display:block"><polyline points="'+pts+'" fill="none" stroke="'+color+'" stroke-width="1.8"/></svg>'; }
/* (12/16) 반대매매 — 금융투자협회 증시자금추이 (EXTRA.margin: [날짜, 예탁금, 미수금, 반대매매(억), 비중%]) */
function _xForced(){ var M=EXTRA&&EXTRA.margin; if(!M||M.length<2)return '';
  var l=M[M.length-1], p=M[M.length-2], s=M.map(function(r){return r[3];}), avg=s.reduce(function(a,b){return a+b;},0)/s.length, hi=Math.max.apply(null,s), dv=l[3]-p[3];
  return '<div style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;min-width:0"><div style="font-size:12.5px;font-weight:800">🔻 반대매매</div><div style="font-size:11px;color:var(--faint);margin:2px 0 6px">미수금을 못 갚아 증권사가 강제로 판 금액 — 급증하면 투매 신호</div>'
    +'<div style="font-size:22px;font-weight:800;font-variant-numeric:tabular-nums">'+(+l[3]).toLocaleString('ko-KR',{maximumFractionDigits:1})+'억</div>'
    +'<div style="font-size:12px;margin:2px 0 6px">전일 <span class="'+(dv>0?'up':dv<0?'down':'')+'">'+(dv>0?'+':'')+dv.toFixed(1)+'억</span> · 미수금 대비 <b>'+l[4]+'%</b> · '+M.length+'일 평균 '+avg.toFixed(1)+'억</div>'
    +_spark(s,'#8b5cf6')+'<div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--faint)"><span>'+_ymdMD(M[0][0])+'</span><span>최고 '+hi.toLocaleString('ko-KR',{maximumFractionDigits:1})+'억 · '+_ymdMD(l[0])+' · 금융투자협회</span></div></div>'; }
/* (12/16) 순위 — 네이버 증권 '순위'·토스 '인기 종목' 참고. EXTRA.ranks (ETF·ETN·동전주·거래대금 30억 미만 제외) */
function renderRank(){
  var el=$('#rankBox'); if(!el)return; var R=EXTRA&&EXTRA.ranks, side=window._rkSide||'pop';
  var d=$('#rankDate'); if(d)d.textContent=R&&R.at?R.at.slice(5).replace('-','/')+' 기준':'';
  if(!R){ el.innerHTML=_xEmpty('장이 열리면 30분마다 갱신돼요'); return; }
  var rows=R[side]||[], col={pop:['관심 등록','reg'],up:['연속 상승','days'],down:['연속 하락','days'],vol:['거래량 증가','inc']}[side];
  var v3=function(r){ if(side==='pop')return (r.reg/10000).toLocaleString('ko-KR',{maximumFractionDigits:1})+'만 명'; if(side==='vol')return '+'+(+r.inc).toLocaleString()+'%'; return r.days>1?r.days+'일째':'—'; };
  el.innerHTML=_xTog('rktog',side,[['pop','🔥 인기'],['up','📈 급등'],['down','📉 급락'],['vol','📊 거래량 급증']])
    +'<div style="font-size:12px;color:var(--sub);margin-bottom:8px">'+({pop:'한국투자 앱에서 관심 종목으로 가장 많이 담은 종목',up:'오늘 많이 오른 종목',down:'오늘 많이 내린 종목',vol:'평소보다 거래량이 크게 늘어난 종목'})[side]+' · ETF·ETN·1,000원 미만·거래대금 30억 미만은 빼고 보여줘요</div>'
    +(rows.length?'<div style="overflow-x:auto"><table><thead><tr><th class="l">종목</th><th>등락률</th><th>'+col[0]+'</th><th>거래대금</th></tr></thead><tbody>'+rows.map(function(r,i){ return '<tr data-code="'+esc(r.c)+'" style="cursor:pointer"><td class="l"><span class="rank">'+(i+1)+'</span> '+esc(r.n)+'</td><td style="font-weight:700">'+_xPct(r.ch)+'</td><td>'+v3(r)+'</td><td>'+(+r.pb).toLocaleString()+'억</td></tr>'; }).join('')+'</tbody></table></div>':_xEmpty('조건에 맞는 종목이 없어요'));
  el.querySelectorAll('.rktog').forEach(function(b){ b.onclick=function(){ window._rkSide=b.dataset.s; renderRank(); }; });
  el.querySelectorAll('tr[data-code]').forEach(function(tr){ tr.onclick=function(){ if(typeof openStock==='function')openStock(tr.dataset.code); }; });
}
/* (12/17) 배당 — 네이버 증권 배당 메뉴 참고. EXTRA.div: 최근 1년 현금배당 ÷ 현재가, 앞으로 90일 기준일 */
function _ymdDot(s){ s=String(s||'').replace(/-/g,''); return s.length>=8?(+s.slice(4,6))+'/'+(+s.slice(6,8)):''; }
function renderDiv(){
  var el=$('#divBox'); if(!el)return; var D=EXTRA&&EXTRA.div, side=window._dvSide||'top';
  var dd=$('#divDate'); if(dd)dd.textContent=D&&D.date?_ymdDot(D.date)+' 기준 · 시총 상위 '+D.n+'종목 중 '+D.paid+'종목 배당':'';
  if(!D){ el.innerHTML=_xEmpty(); return; }
  var tog=_xTog('dvtog',side,[['top','💰 배당수익률 상위'],['cal','📅 다가오는 배당 기준일']]), body;
  if(side==='top'){
    var rows=D.top||[];
    body='<div style="font-size:12px;color:var(--sub);margin-bottom:8px">최근 1년 동안 실제 지급된 현금배당 합계 ÷ 현재가. 특별배당이 있었던 해는 높게 나올 수 있어요.</div>'
      +(rows.length?'<div style="overflow-x:auto"><table><thead><tr><th class="l">종목</th><th>배당수익률</th><th>1년 배당금</th><th>현재가</th><th>횟수</th></tr></thead><tbody>'+rows.map(function(r,i){ return '<tr data-code="'+esc(r.c)+'" style="cursor:pointer"><td class="l"><span class="rank">'+(i+1)+'</span> '+esc(r.n)+'</td><td style="font-weight:800;color:var(--gold)">'+r.y.toFixed(2)+'%</td><td>'+r.amt.toLocaleString()+'원</td><td>'+r.px.toLocaleString()+'원</td><td style="color:var(--sub)">'+r.cnt+'회'+(r.kind?' · '+esc(r.kind):'')+'</td></tr>'; }).join('')+'</tbody></table></div>':_xEmpty());
  } else {
    var cal=D.cal||[];
    body='<div style="font-size:12px;color:var(--sub);margin-bottom:8px">배당 기준일에 주식을 가지고 있어야 배당을 받아요(기준일 2영업일 전까지 매수). 금액이 아직 안 정해진 곳은 직전 같은 종류 배당을 <b>참고값</b>으로 보여줘요. 결산 배당은 회사가 기준일을 2~3월로 옮겨 공시하면 날짜가 바뀔 수 있어요.</div>'
      +(cal.length?'<div style="overflow-x:auto"><table><thead><tr><th class="l">기준일</th><th class="l">종목</th><th>구분</th><th>주당 배당금</th><th>예상 수익률</th><th>지급일</th></tr></thead><tbody>'+cal.map(function(r){ return '<tr data-code="'+esc(r.c)+'" style="cursor:pointer"><td class="l" style="font-weight:700">'+_ymdDot(r.d)+'</td><td class="l">'+esc(r.n)+'</td><td style="color:var(--sub)">'+esc(r.kind||'')+'</td><td>'+(r.amt?r.amt.toLocaleString()+'원':'<span style="color:var(--faint)">미정 · 참고 '+(+r.ref).toLocaleString()+'원</span>')+'</td><td>'+(r.y!=null?r.y.toFixed(2)+'%':'—')+'</td><td>'+(r.pay?_ymdDot(r.pay):'—')+'</td></tr>'; }).join('')+'</tbody></table></div>':_xEmpty('앞으로 90일 안에 잡힌 배당 기준일이 없어요'));
  }
  el.innerHTML=tog+body;
  el.querySelectorAll('.dvtog').forEach(function(b){ b.onclick=function(){ window._dvSide=b.dataset.s; renderDiv(); }; });
  el.querySelectorAll('tr[data-code]').forEach(function(tr){ tr.onclick=function(){ if(typeof openStock==='function')openStock(tr.dataset.code); }; });
}
function renderHeat(){
  var el=$('#heatBox'); if(!el)return; var F=EXTRA&&EXTRA.funds, C=EXTRA&&EXTRA.credit;
  var d=$('#heatDate'); if(d)d.textContent=F&&F.length?_ymdMD(F[F.length-1][0])+' 기준':'';
  if(!F||F.length<2){ el.innerHTML=_xEmpty(); return; }
  var last=F[F.length-1], prev=F[F.length-2], m20=F[Math.max(0,F.length-21)];
  var card=function(nm,i,desc,col){ var v=last[i], dv=v-prev[i], d20=m20[i]?(v/m20[i]-1)*100:null, series=F.map(function(r){return r[i];});
    var hi=Math.max.apply(null,series), lo=Math.min.apply(null,series);
    return '<div style="border:1px solid var(--line);border-radius:12px;padding:12px 14px;min-width:0"><div style="font-size:12.5px;font-weight:800">'+nm+'</div><div style="font-size:11px;color:var(--faint);margin:2px 0 6px">'+desc+'</div>'
      +'<div style="font-size:22px;font-weight:800;font-variant-numeric:tabular-nums">'+_xJo(v)+'</div>'
      +'<div style="font-size:12px;margin:2px 0 6px">전일 <span class="'+(dv>0?'up':dv<0?'down':'')+'">'+(dv>0?'+':'')+dv.toLocaleString()+'억</span> · 20일 '+_xPct(d20)+'</div>'
      +_spark(series,col)+'<div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--faint)"><span>'+_ymdMD(F[0][0])+' · 최저 '+_xJo(lo)+'</span><span>최고 '+_xJo(hi)+' · '+_ymdMD(last[0])+'</span></div></div>'; };
  var ratio=last[2]/last[1]*100, rs=F.map(function(r){ return r[1]?r[2]/r[1]*100:0; }), rhi=Math.max.apply(null,rs), rlo=Math.min.apply(null,rs), pos=rhi>rlo?Math.round((ratio-rlo)/(rhi-rlo)*100):50;
  var ct=C&&C.top||[];
  el.innerHTML='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px">'
    +card('💵 고객 예탁금',1,'주식 사려고 증권사에 넣어둔 돈 — 늘면 대기 매수세','#2ebd85')
    +card('💳 신용융자 잔고',2,'빚내서 산 주식(빚투) — 많을수록 하락 때 매물 위험','#e0a83e')
    +card('⏳ 미수금',3,'외상으로 산 뒤 아직 안 갚은 돈 — 못 갚으면 반대매매','#e0384b')+_xForced()+'</div>'
    +'<div style="margin-top:12px;border:1px solid var(--line);border-radius:12px;padding:12px 14px"><div style="font-size:12.5px;font-weight:800">📏 빚투 비율 = 신용융자 ÷ 예탁금</div>'
    +'<div style="font-size:22px;font-weight:800;margin:4px 0">'+ratio.toFixed(1)+'%</div>'
    +'<div style="position:relative;height:8px;border-radius:4px;background:linear-gradient(90deg,#2ebd85,#e0a83e,#e0384b)"><i style="position:absolute;left:calc('+pos+'% - 6px);top:-4px;width:12px;height:16px;border-radius:3px;background:var(--ink);border:2px solid var(--panel)"></i></div>'
    +'<div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--faint);margin-top:4px"><span>최근 '+F.length+'거래일 최저 '+rlo.toFixed(1)+'%</span><span>최고 '+rhi.toFixed(1)+'%</span></div>'
    +'<div style="font-size:11.5px;color:var(--sub);margin-top:6px">예탁금보다 빚이 빠르게 늘면 과열 신호예요. 막대 위치는 최근 '+F.length+'거래일 안에서의 위치입니다.</div></div>'
    +'<div style="margin-top:16px;font-size:13px;font-weight:800">💳 신용잔고율 상위 — 빚으로 산 비중이 큰 종목 <span style="font-size:11px;color:var(--faint);font-weight:600">'+(C&&C.date?_ymdMD(C.date)+' 기준':'')+'</span></div>'
    +(ct.length?'<div style="overflow-x:auto"><table><thead><tr><th class="l">종목</th><th>신용잔고율</th><th>잔고 증감</th><th>등락률</th></tr></thead><tbody>'+ct.map(function(r,i){ return '<tr><td class="l"><span class="rank">'+(i+1)+'</span> '+esc(r.n)+'</td><td style="font-weight:700">'+r.rate.toFixed(2)+'%</td><td>'+_xPct(r.inc)+'</td><td>'+_xPct(r.ch)+'</td></tr>'; }).join('')+'</tbody></table></div>':_xEmpty());
}
/* MARKET FLOW */
/* (11/17) 시장 폭 막대 — 오늘 오른 종목·내린 종목 수를 막대 하나로 (네이버 증권 방식) */
function _breadthBar(compact){ var b=FLOW.breadth;
  var row=function(nm,u,d,f){ if(u==null||d==null)return ''; f=f||0; var t=u+d+f||1;
    return '<div class="bb-row"><span class="bb-nm">'+nm+'</span><div class="bb-bar"><i class="up" style="width:'+(u/t*100).toFixed(1)+'%"></i><i class="fl" style="width:'+(f/t*100).toFixed(1)+'%"></i><i class="dn" style="width:'+(d/t*100).toFixed(1)+'%"></i></div>'
      +'<span class="bb-n"><b class="up">'+u.toLocaleString()+'</b> · <b class="down">'+d.toLocaleString()+'</b></span></div>'; };
  var h=row('코스피',b.up,b.down,b.flat)+row('코스닥',b.upKq,b.downKq,b.flatKq);
  return h?'<div class="bb'+(compact?' bb-c':'')+'">'+(compact?'':'<div class="bb-t">오른 종목 · 내린 종목</div>')+h+'</div>':(compact?'':'<div style="color:var(--faint);font-size:12px;padding:6px 0">상승·하락 종목 수 불러오는 중…</div>'); }
function renderFlow(){
  var el=$('#marketFlow'); if(!el)return; var b=FLOW.breadth;
  function stat(k,v,c){ return '<div style="text-align:center"><div style="font-size:11px;color:var(--faint);font-weight:700">'+k+'</div><div style="font-size:19px;font-weight:800;margin-top:2px" class="'+(c||'')+'">'+v+'</div></div>'; }
  var nv=function(v){return v==null?'—':v;};
  el.innerHTML=_breadthBar(false)+'<div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:12px;padding-bottom:14px;border-bottom:1px solid var(--line2)">'
    +stat('상승','▲ '+nv(b.up),'up')+stat('하락','▼ '+nv(b.down),'down')+stat('보합',nv(b.flat),'flat')+stat('상한',nv(b.upH),'up')+stat('하한',nv(b.downH),'down')+stat('52주 신고',b.h52u==null?'—':b.h52u,'up')+stat('52주 신저',b.h52d==null?'—':b.h52d,'down')+'</div>'
    +'<div style="font-size:12px;font-weight:800;margin:14px 0 8px">투자자별 매매동향 <span style="color:var(--faint);font-weight:600">(억원'+(FLOWMETA&&FLOWMETA.invDate?' · '+_ymdMD(FLOWMETA.invDate)+' 누적, '+String(FLOWMETA.updated||'').slice(11)+' 기준':'')+')</span></div>'
    +'<div style="overflow-x:auto"><table class="flowtab"><thead><tr><th class="l">시장</th><th>개인</th><th>외국인</th><th>기관</th><th>프로그램</th></tr></thead><tbody>'
    +FLOW.inv.map(function(r){ return '<tr><td class="l" style="font-weight:800">'+r[0]+'</td>'+[r[1],r[2],r[3],r[4]].map(function(v){return '<td class="'+cls(v)+'" style="font-weight:700">'+(v>=0?'+':'')+v.toLocaleString()+'</td>';}).join('')+'</tr>'; }).join('')+(FLOW.inv.length?'':'<tr><td colspan="5" style="color:var(--faint);padding:12px">집계 중…</td></tr>')+'</tbody></table></div>';
  if($('#flowupd'))$('#flowupd').textContent='· '+nowHM();
}
/* CATEGORY */
function catCard(x){ var gc=x.sc>=80?'strong':x.sc>=70?'rise':x.sc>=60?'steady':'steady'; var col=x.sc>=80?'var(--up)':x.sc>=60?'var(--gold)':'var(--sub)';
  return '<div class="cat"><div class="cathd"><span class="ic">'+x.ic+'</span><span class="nm">'+x.nm+'</span><span class="sc" style="color:'+col+'">'+x.sc+'</span></div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:2px">'+mvHtml(x.d).replace('mv ','mv ')+' 업종순위</div>'
    +'<div class="cattop">'+x.top.map(function(t,i){return '<div class="r"><span>'+(i===0?'<span class="crown">👑</span> ':(i+1)+'. ')+t[0]+'</span><b>'+t[1]+'</b></div>';}).join('')+'</div>'
    +'<div class="catfoot"><span>거래대금 <b class="up">+'+x.val+'%</b></span><span>대장주 유지</span></div></div>';
}
function renderCats(){
  var C=getCats();
  var h=$('#homeCats'); if(h)h.innerHTML=C.slice(0,4).map(catCard).join('');
  var a=$('#allCats'); if(a)a.innerHTML=C.map(catCard).join('');
  var heat=$('#catHeat'); if(heat){ heat.innerHTML='<div class="heat">'+C.map(function(x){ var t=(x.sc-40)/55; var col='hsl('+(t*18)+','+(55+t*35)+'%,'+(58-t*16)+'%)'; return '<div class="h" style="background:'+col+'">'+x.sc+'<div class="hs">'+x.nm+'</div></div>'; }).join('')+'</div>'; }
  var cr=$('#catRank'); if(cr){ cr.innerHTML='<table><thead><tr><th class="l">순위</th><th class="l">업종</th><th>SCORE</th><th>1분 변화</th></tr></thead><tbody>'
    +getCats().map(function(x,i){return '<tr><td class="l"><span class="rank">'+(i+1)+'</span></td><td class="l">'+x.ic+' '+x.nm+'</td><td>'+x.sc+'</td><td>'+(x._real?'<span class="mv flat" style="color:var(--gold)">실시간</span>':mvHtml(x.d))+'</td></tr>';}).join('')+'</tbody></table>'; }
  var rs=$('#radarStats'); if(rs){
    /* 값이 없는 종목은 순위에서 빼고, 하나도 없으면 카드에 사유를 적는다(0으로 채우지 않는다) */
    function statCard(title,key,fmt){
      var arr=RADAR.filter(function(r){return hasNum(r[key]);}).sort(function(a,b){return b[key]-a[key];}).slice(0,5);
      var body=arr.length
        ? arr.map(function(r){return '<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line2)"><span>'+r.n+'</span><b class="up">'+fmt(r[key])+'</b></div>';}).join('')
        : '<div style="font-size:12px;color:var(--faint);padding:6px 0">이 지표는 아직 데이터가 없습니다.</div>';
      return '<div class="card"><div class="ch"><h2>'+title+'</h2></div><div class="pad">'+body+'</div></div>';
    }
    rs.innerHTML=statCard('💵 거래대금 가속','accel',function(v){return '×'+v.toFixed(1);})
      +statCard('🔥 체결강도 상위','strength',function(v){return Math.round(v);})
      +statCard('📗 호가 매수우위','bidRatio',function(v){return Math.round(v)+'%';});
  }
}
/* STOCK 상세 분석 (목업 4) */
function stockSubs(r){
  var DM={trade:35,price:30,press:25,flow:5,trend:5};
  function gp(k){ var mx=(r.gmax&&r.gmax[k])?r.gmax[k]:DM[k]; return mx?Math.max(0,Math.min(1,r.g[k]/mx)):0; }
  return {
    MOMENTUM: Math.round(gp('price')*100),
    VOLUME: Math.round(gp('trade')*100),
    'MONEY FLOW': Math.round(gp('press')*55 + gp('flow')*45),
    TREND: Math.round(gp('trend')*70 + gp('price')*30),
    SENTIMENT: Math.round((sStr(r.strength||0)/10*60)+(sBid(r.bidRatio||0)/5*40))
  };
}
function gradeTxt(v){ return v>=85?['매우 양호','up']:v>=70?['양호','up']:v>=55?['보통','flat']:['주의','down']; }
/* 지수이동평균 — 종가 배열 → EMA 배열. 초기값은 첫 종가로 시드(관례) */
function emaSeries(closes,p){ var k=2/(p+1), out=[], e=closes[0];
  for(var i=0;i<closes.length;i++){ e=(i===0)?closes[0]:closes[i]*k+e*(1-k); out.push(e); } return out; }
/* 오더블럭: 강한 임펄스 직전의 반대 캔들(미체결만) → 되돌림 지지/저항 자리 */
function findOrderBlocks(cs,cur){ var n=cs.length; if(n<8)return []; var s=0; for(var i=0;i<n;i++)s+=(cs[i].h-cs[i].l); var avg=s/n; if(!(avg>0))return [];
  var bl=[],br=[]; for(var i=2;i<n-2;i++){ var a=cs[i],b=cs[i+1],bb=Math.abs(b.c-b.o);
    if(a.c<a.o&&b.c>b.o&&bb>avg*1.1&&b.c>a.h)bl.push({type:'bull',top:a.h,bottom:a.l,idx:i});
    if(a.c>a.o&&b.c<b.o&&bb>avg*1.1&&b.c<a.l)br.push({type:'bear',top:a.h,bottom:a.l,idx:i}); }
  function fresh(o){ for(var j=o.idx+2;j<n;j++){ if(o.type==='bull'&&cs[j].l<o.bottom)return false; if(o.type==='bear'&&cs[j].h>o.top)return false; } return true; }
  var out=[]; bl.filter(fresh).filter(function(o){return o.top<=cur;}).slice(-2).forEach(function(o){out.push(o);});
  br.filter(fresh).filter(function(o){return o.bottom>=cur;}).slice(-2).forEach(function(o){out.push(o);}); return out; }
/* ── ICT / 스마트머니(SMC) 탐지 — data=[o,h,l,c,v,ms] ── */
function _smcFVG(data){ var out=[],n=data.length,i,j; for(i=1;i<n-1;i++){ var a=data[i-1],c=data[i+1];
  if(a[1]<c[2]){ var bot=a[1],top=c[2],mit=false; for(j=i+2;j<n;j++){ if(data[j][2]<=bot){mit=true;break;} } out.push({type:'bull',i:i,top:top,bottom:bot,mit:mit}); }
  else if(a[2]>c[1]){ var top2=a[2],bot2=c[1],mit2=false; for(j=i+2;j<n;j++){ if(data[j][1]>=top2){mit2=true;break;} } out.push({type:'bear',i:i,top:top2,bottom:bot2,mit:mit2}); } }
  return out; }
function _smcSwings(data,L){ L=L||2; var sh=[],sl=[],n=data.length,i,k; for(i=L;i<n-L;i++){ var isH=true,isL=true; for(k=1;k<=L;k++){ if(data[i][1]<data[i-k][1]||data[i][1]<data[i+k][1])isH=false; if(data[i][2]>data[i-k][2]||data[i][2]>data[i+k][2])isL=false; } if(isH)sh.push({i:i,p:data[i][1]}); if(isL)sl.push({i:i,p:data[i][2]}); } return {sh:sh,sl:sl}; }
function _smcStructure(data){ var n=data.length, sw=_smcSwings(data,2), ev=[], shs=sw.sh, sls=sw.sl, si=0,li=0, lastH=null,lastL=null,trend=0,i;
  for(i=2;i<n;i++){ while(si<shs.length&&shs[si].i+2<=i){ lastH=shs[si]; si++; } while(li<sls.length&&sls[li].i+2<=i){ lastL=sls[li]; li++; }
    var c=data[i][3];
    if(lastH&&c>lastH.p){ ev.push({i:i,p:lastH.p,dir:'bull',kind:trend===-1?'CHoCH':'BOS',fromI:lastH.i}); trend=1; lastH=null; }
    else if(lastL&&c<lastL.p){ ev.push({i:i,p:lastL.p,dir:'bear',kind:trend===1?'CHoCH':'BOS',fromI:lastL.i}); trend=-1; lastL=null; } }
  return ev; }
function _smcLiquidity(data){ var sw=_smcSwings(data,2),n=data.length,i; var mx=-Infinity,mn=Infinity; for(i=0;i<n;i++){ if(data[i][1]>mx)mx=data[i][1]; if(data[i][2]<mn)mn=data[i][2]; } var tol=(mx-mn)*0.006||1; var out=[];
  function cl(list,type){ var used={},a,b; for(a=0;a<list.length;a++){ if(used[a])continue; var grp=[list[a]]; for(b=a+1;b<list.length;b++){ if(!used[b]&&Math.abs(list[b].p-list[a].p)<=tol){ grp.push(list[b]); used[b]=1; } } if(grp.length>=2){ var avg=0,i0=grp[0].i; grp.forEach(function(g){avg+=g.p;}); out.push({p:avg/grp.length,i0:i0,type:type}); } } }
  cl(sw.sh,'buy'); cl(sw.sl,'sell'); return out; }
function _smcSweeps(data){ var sw=_smcSwings(data,2),n=data.length,out=[],j; // 전고/전저 꼬리로 찍고 종가는 안으로 복귀 = 유동성 스윕(스탑헌트)
  sw.sh.forEach(function(s){ for(j=s.i+1;j<n;j++){ if(data[j][1]>s.p&&data[j][3]<s.p){ out.push({i:j,p:s.p,type:'bear'}); break; } if(data[j][3]>s.p)break; } });
  sw.sl.forEach(function(s){ for(j=s.i+1;j<n;j++){ if(data[j][2]<s.p&&data[j][3]>s.p){ out.push({i:j,p:s.p,type:'bull'}); break; } if(data[j][3]<s.p)break; } });
  return out; }
function _htfOf(tf){ return {'1m':'15m','5m':'1h','15m':'1h','30m':'4h','1h':'4h','4h':'1d','1d':'1w'}[tf]||'4h'; }
function _loadHTF(sym,baseTf){ var htf=_htfOf(baseTf); return fetch('https://fapi.binance.com/fapi/v1/klines?symbol='+sym+'USDT&interval='+htf+'&limit=120').then(function(r){return r.json();}).then(function(a){ return (Array.isArray(a)&&a.length)?{tf:htf,candles:a.map(function(k){return [+k[1],+k[2],+k[3],+k[4],+k[5]||0,k[0]];})}:null; }).catch(function(){return null;}); }
function drawStockChart(cv,r){
  if(!cv)return; var ctx=cv.getContext('2d'); var rect=cv.getBoundingClientRect();
  cv.width=Math.round(rect.width*2); cv.height=cv.classList.contains('chartbig')?Math.max(360,Math.round((rect.height||520)*2)):520; // 확대(전체화면)는 실제 높이로
  function css(v){return getComputedStyle(document.documentElement).getPropertyValue(v).trim();}
  var up=css('--up')||'#e5384d', dn=css('--down')||'#2f6bff', line=css('--line')||'#e7eaf0',
      sub=css('--sub')||'#8a94a6';
  if(r.mk==='COIN'){ up='#2ebd85'; dn='#f6465d'; } // 코인은 크립토 관례(초록↑/빨강↓)
  var LON=r._lon||((r.mk==='COIN'&&window._coinLineOn)?window._coinLineOn:{sr:true,ch:true,tr:true,fib:true,poc:true,ma:true,ob:true,fvg:false,bos:false,liq:false,kz:false,pd:false,ote:false,sweep:false});
  var MA=[[5,'#f5a623'],[20,'#2f9e6e'],[60,'#8b5cf6']]; // 이동평균선 색
  var W=cv.width,H=cv.height; ctx.clearRect(0,0,W,H);
  var seed=parseInt(r.c,10)||1234; function rnd(){ seed=(seed*9301+49297)%233280; return seed/233280; }
  var n, data, last, real=false;
  var _SRC=(window._replayOn&&r.mk==='COIN'&&window._replayCut!=null&&r._candles)?r._candles.slice(0,window._replayCut+1):r._candles; // 바 리플레이: 커서까지만 노출
  if(_SRC&&_SRC.length>1){ // 프록시 /candles 실데이터: [ms,o,h,l,c,v]
    var _len=_SRC.length;
    var _visN=window._chartZoom?Math.max(20,Math.min(_len,window._chartZoom)):90; // 휠 줌 반영(코인·주식 공용)
    var _pan=(!r._noPan&&window._chartPan)?Math.max(0,Math.min(_len-_visN,window._chartPan)):0; // 드래그 팬(과거로 이동)
    var _end=_len-_pan, _start=Math.max(0,_end-_visN);
    data=_SRC.slice(_start,_end).map(function(k){ return [k[1],k[2],k[3],k[4],k[5]||0,k[0]]; }); // +ms
    n=data.length; last=data[n-1][3]; real=true;
  }else{                               // 폴백: 데모 합성 캔들
    n=48; data=[]; var p=r.px*0.94, t0=Date.now();
    for(var i=0;i<n;i++){ var drift=(r.ch/100)*r.px*(i/n)*1.4; var o=p; var mv=(rnd()-0.45)*r.px*0.012; var c=r.px*0.94+drift+mv+(i===n-1?(r.px-(r.px*0.94+drift)):0);
      var h0=Math.max(o,c)+rnd()*r.px*0.006+r.px*0.001, l0=Math.min(o,c)-rnd()*r.px*0.006-r.px*0.001; data.push([o,h0,l0,c,rnd()*1e6,t0-(n-i)*864e5]); p=c; }
    data[n-1][3]=r.px; last=r.px;
  }
  var closes=data.map(function(d){return d[3];});
  // 여백: 우측=가격축, 하단=날짜축
  var RM=76, padL=6, padT=30, BM=26; // RM=우측 가격축, BM=하단 날짜축
  var plotR=W-RM;
  var priceB=Math.round(H*0.66), volT=priceB+18, volB=H-BM;
  var CTYPE=(r.mk==='COIN'&&window._chartType)?window._chartType:'candle';
  var LOG=(r.mk==='COIN'&&window._chartLog)?true:false;
  var HAD=data; if(CTYPE==='heikin'){ HAD=[]; var _pho,_phc; for(var _hi=0;_hi<data.length;_hi++){ var _dd=data[_hi], _hc=(_dd[0]+_dd[1]+_dd[2]+_dd[3])/4, _ho=(_hi===0)?((_dd[0]+_dd[3])/2):((_pho+_phc)/2), _hh=Math.max(_dd[1],_ho,_hc), _hl=Math.min(_dd[2],_ho,_hc); HAD.push([_ho,_hh,_hl,_hc,_dd[4],_dd[5]]); _pho=_ho; _phc=_hc; } }
  var _RD=(CTYPE==='heikin')?HAD:data;
  var lo=Math.min.apply(null,_RD.map(d=>d[2])), hi=Math.max.apply(null,_RD.map(d=>d[1]));
  var emas=MA.map(function(m){return emaSeries(closes,m[0]);});
  emas.forEach(function(e){ e.forEach(function(v){ if(v<lo)lo=v; if(v>hi)hi=v; }); });
  if(r._pos)r._pos.forEach(function(L){ if(L.p>0){ if(L.p<lo)lo=L.p; if(L.p>hi)hi=L.p; } }); // Hoon TP/SL 선은 화면 안에
  var pad=(hi-lo)*0.04; hi+=pad; lo-=pad;
  if(window._chartYScale&&window._chartYScale!==1){ var _cen=(hi+lo)/2, _hr=(hi-lo)/2/window._chartYScale; lo=_cen-_hr; hi=_cen+_hr; } // 가격축 세로 확대/축소
  var gh=priceB-padT;
  var _lhi=Math.log(Math.max(1e-9,hi)), _llo=Math.log(Math.max(1e-9,lo));
  function y(v){ if(LOG){ return padT+(_lhi-Math.log(Math.max(1e-9,v)))/((_lhi-_llo)||1)*gh; } return padT+(hi-v)/((hi-lo)||1)*gh; }
  function xAt(i){ return padL+(i+0.5)*((plotR-padL)/n); }
  // 가격 그리드 + 우측 가격 라벨
  ctx.font='500 17px system-ui,sans-serif';ctx.textBaseline='middle';
  for(var g=0;g<=4;g++){ var yy=padT+gh*g/4, pv=LOG?Math.exp(_lhi-(_lhi-_llo)*g/4):(hi-(hi-lo)*g/4);
    ctx.strokeStyle=line;ctx.globalAlpha=.4;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(padL,yy);ctx.lineTo(plotR,yy);ctx.stroke();ctx.globalAlpha=1;
    ctx.fillStyle=sub;ctx.textAlign='left';
    ctx.fillText(r.ccy==='USD'?('$'+pv.toFixed(2)):Math.round(pv).toLocaleString('en-US'),plotR+6,yy); }
  var cw=(plotR-padL)/n, bw=Math.max(2,cw*0.62);
  // ── ICT/SMC: 킬존(세션) · FVG · 유동성(EQH/EQL) ──
  if(LON.kz && data[0]&&data[0][5]){ var _span=data[n-1][5]-data[0][5]; if(_span>0&&_span<6*864e5){ var _kzHit={l:false,ny:false};
    for(var kk=0;kk<n;kk++){ var _hu=new Date(data[kk][5]).getUTCHours(), _z=(_hu>=7&&_hu<10)?'l':((_hu>=12&&_hu<15)?'ny':null); if(_z){ ctx.fillStyle='rgba(126,87,194,0.09)'; ctx.fillRect(xAt(kk)-cw/2,padT,cw,priceB-padT); if(!_kzHit[_z]){ _kzHit[_z]=true; ctx.font='700 12px system-ui,sans-serif'; ctx.fillStyle='rgba(126,87,194,0.85)'; ctx.textBaseline='top'; ctx.textAlign='left'; ctx.fillText(_z==='l'?'런던 KZ':'뉴욕 KZ', xAt(kk)-cw/2+2, padT+2); ctx.textBaseline='middle'; } } } } }
  if(LON.fvg){ _smcFVG(data).slice(-16).forEach(function(f){ if(f.i>=n)return; var yt=y(f.top),yb=y(f.bottom); if(yb<padT||yt>priceB)return; var x0=xAt(f.i)-cw/2, rgb=f.type==='bull'?'38,198,218':'236,64,166', al=f.mit?0.05:0.17; ctx.fillStyle='rgba('+rgb+','+al+')'; ctx.fillRect(x0,yt,plotR-x0,yb-yt); if(!f.mit){ ctx.strokeStyle='rgba('+rgb+',0.55)'; ctx.lineWidth=1; ctx.strokeRect(x0,yt,plotR-x0,yb-yt); ctx.font='700 11px system-ui,sans-serif'; ctx.fillStyle='rgba('+rgb+',0.95)'; ctx.textBaseline='middle'; ctx.textAlign='right'; ctx.fillText('FVG',plotR-3,(yt+yb)/2); ctx.textAlign='start'; } }); }
  if(LON.liq){ _smcLiquidity(data).forEach(function(L){ var yy=y(L.p); if(yy<padT||yy>priceB)return; var x0=xAt(L.i0); ctx.strokeStyle='rgba(255,167,38,0.9)'; ctx.setLineDash([2,3]); ctx.lineWidth=1.4; ctx.beginPath(); ctx.moveTo(x0,yy); ctx.lineTo(plotR,yy); ctx.stroke(); ctx.setLineDash([]); ctx.font='700 12px system-ui,sans-serif'; ctx.fillStyle='rgba(255,167,38,0.95)'; ctx.textBaseline='bottom'; ctx.textAlign='left'; ctx.fillText(L.type==='buy'?'유동성 EQH':'유동성 EQL', x0+2, yy-2); ctx.textBaseline='middle'; }); }
  // 프리미엄/디스카운트(균형선) · OTE 존
  if((LON.pd||LON.ote)&&n>3){ var _rh=-Infinity,_rl=Infinity,_rhi=0,_rli=0,_q; for(_q=0;_q<n;_q++){ if(data[_q][1]>_rh){_rh=data[_q][1];_rhi=_q;} if(data[_q][2]<_rl){_rl=data[_q][2];_rli=_q;} } var _rng=_rh-_rl;
    if(_rng>0&&LON.pd){ var _eq=(_rh+_rl)/2, yeq=y(_eq), yrh=y(_rh), yrl=y(_rl); ctx.fillStyle='rgba(246,70,93,0.06)'; ctx.fillRect(padL,yrh,plotR-padL,yeq-yrh); ctx.fillStyle='rgba(46,189,133,0.06)'; ctx.fillRect(padL,yeq,plotR-padL,yrl-yeq); ctx.strokeStyle='rgba(160,170,190,0.7)'; ctx.setLineDash([6,4]); ctx.lineWidth=1.2; ctx.beginPath();ctx.moveTo(padL,yeq);ctx.lineTo(plotR,yeq);ctx.stroke(); ctx.setLineDash([]); ctx.font='700 12px system-ui,sans-serif'; ctx.textBaseline='middle'; ctx.textAlign='left'; ctx.fillStyle='rgba(246,70,93,0.9)'; ctx.fillText('프리미엄(비싸게)',padL+3,yrh+10); ctx.fillStyle='rgba(160,170,190,0.95)'; ctx.fillText('균형 50%',padL+3,yeq-8); ctx.fillStyle='rgba(46,189,133,0.9)'; ctx.fillText('디스카운트(싸게)',padL+3,yrl-8); }
    if(_rng>0&&LON.ote){ var _up=(_rhi>_rli), a,b; if(_up){ a=_rh-0.79*_rng; b=_rh-0.62*_rng; } else { a=_rl+0.62*_rng; b=_rl+0.79*_rng; } var oy1=y(Math.max(a,b)), oy2=y(Math.min(a,b)); ctx.fillStyle='rgba(224,181,82,0.16)'; ctx.fillRect(padL,oy1,plotR-padL,oy2-oy1); ctx.strokeStyle='rgba(224,181,82,0.7)'; ctx.setLineDash([4,3]); ctx.lineWidth=1.2; ctx.strokeRect(padL,oy1,plotR-padL,oy2-oy1); ctx.setLineDash([]); ctx.font='700 12px system-ui,sans-serif'; ctx.fillStyle='rgba(224,181,82,0.95)'; ctx.textBaseline='bottom'; ctx.textAlign='left'; ctx.fillText('OTE '+(_up?'롱':'숏')+' 0.62–0.79',padL+3,oy1-2); ctx.textBaseline='middle'; } }
  // 오더블럭 존(임펄스 직전 반대 캔들 → 되돌림 지지/저항)
  if(LON.ob)findOrderBlocks(data.map(function(d){return {o:d[0],h:d[1],l:d[2],c:d[3]};}), last).forEach(function(ob){
    var yt=y(ob.top), yb=y(ob.bottom), ox=xAt(ob.idx)-cw/2, rgb=ob.type==='bull'?'22,163,116':'229,56,77';
    ctx.fillStyle='rgba('+rgb+',0.20)'; ctx.fillRect(ox,yt,plotR-ox,yb-yt);
    ctx.strokeStyle='rgba('+rgb+',0.95)'; ctx.lineWidth=2.4; ctx.setLineDash([6,4]); ctx.strokeRect(ox,yt,plotR-ox,yb-yt); ctx.setLineDash([]);
    var lb=(ob.type==='bull'?'OB 지지':'OB 저항'); ctx.font='800 15px system-ui,sans-serif'; ctx.textBaseline='top'; ctx.textAlign='left';
    var lw=ctx.measureText(lb).width+10; ctx.fillStyle='rgba('+rgb+',0.95)'; ctx.fillRect(ox,yt,lw,20);
    ctx.fillStyle='#fff'; ctx.fillText(lb, ox+5, yt+3); ctx.textBaseline='middle'; });
  // 캔들
  if(CTYPE==='line'){ ctx.strokeStyle=r.mk==='COIN'?'#2ebd85':up; ctx.lineWidth=2.4; ctx.beginPath(); for(var j=0;j<n;j++){ var xx=xAt(j), yy=y(data[j][3]); if(j===0)ctx.moveTo(xx,yy);else ctx.lineTo(xx,yy); } ctx.stroke(); }
  else { var _CD=(CTYPE==='heikin')?HAD:data; for(var j=0;j<n;j++){var d=_CD[j],x=xAt(j),rise=d[3]>=d[0],col=rise?up:dn;ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1;
    ctx.beginPath();ctx.moveTo(x,y(d[1]));ctx.lineTo(x,y(d[2]));ctx.stroke();
    var yo=y(d[0]),yc=y(d[3]);ctx.fillRect(x-bw/2,Math.min(yo,yc),bw,Math.max(2,Math.abs(yc-yo)));} }
  // 이동평균선
  ctx.lineWidth=2.2;
  if(LON.ma)MA.forEach(function(m,mi){ if(n<3)return; var e=emas[mi]; ctx.strokeStyle=m[1]; ctx.beginPath();
    for(var i=0;i<n;i++){ var x=xAt(i), yy=y(e[i]); if(i===0)ctx.moveTo(x,yy);else ctx.lineTo(x,yy);} ctx.stroke(); });
  // 유동성 스윕(스탑헌트)
  if(LON.sweep){ _smcSweeps(data).slice(-10).forEach(function(sp){ if(sp.i>=n)return; var xx=xAt(sp.i), yy=y(sp.p), col=sp.type==='bear'?'#f6465d':'#2ebd85'; ctx.font='800 12px system-ui,sans-serif'; ctx.fillStyle=col; ctx.textAlign='center'; if(sp.type==='bear'){ ctx.textBaseline='bottom'; ctx.fillText('✕스윕',xx,yy-4); } else { ctx.textBaseline='top'; ctx.fillText('✕스윕',xx,yy+4); } ctx.textBaseline='middle'; ctx.textAlign='start'; }); }
  // BOS / CHoCH (구조 전환)
  if(LON.bos){ _smcStructure(data).slice(-8).forEach(function(ev){ var yy=y(ev.p), x0=xAt(ev.fromI), x1=xAt(ev.i), col=ev.dir==='bull'?'rgba(46,189,133,0.95)':'rgba(246,70,93,0.95)'; ctx.strokeStyle=col; ctx.setLineDash([5,3]); ctx.lineWidth=1.6; ctx.beginPath(); ctx.moveTo(x0,yy); ctx.lineTo(x1,yy); ctx.stroke(); ctx.setLineDash([]); ctx.font='800 13px system-ui,sans-serif'; ctx.fillStyle=col; ctx.textBaseline='bottom'; ctx.textAlign='center'; ctx.fillText(ev.kind, x1, yy-3); ctx.textBaseline='middle'; ctx.textAlign='start'; }); }
  // 피보나치 되돌림 — 표시된 구간의 스윙 고/저를 자동 감지해 레벨 표시
  if(_fibOn && n>3){
    var hIdx=0,lIdx=0; for(var fi=0;fi<n;fi++){ if(data[fi][1]>data[hIdx][1])hIdx=fi; if(data[fi][2]<data[lIdx][2])lIdx=fi; }
    var sHi=data[hIdx][1], sLo=data[lIdx][2], upSwing=lIdx<hIdx, diff=sHi-sLo;
    var FIB=[[0,'0'],[0.236,'0.236'],[0.382,'0.382'],[0.5,'0.5'],[0.618,'0.618'],[0.786,'0.786'],[1,'1.0'],[1.618,'1.618 (확장)']];
    ctx.font='600 15px system-ui,sans-serif';ctx.textBaseline='middle';
    FIB.forEach(function(f){ var rt=f[0];
      var pv=upSwing?(sHi-diff*rt):(sLo+diff*rt); var yy=y(pv);
      if(yy<padT-2||yy>priceB+2) return;
      var key=(rt===0.5||rt===0.618), ext=rt>1;
      ctx.strokeStyle=ext?'#8b5cf6':(key?'var(--gold)':'var(--sub)');
      ctx.globalAlpha=key?0.9:(ext?0.8:0.45); ctx.lineWidth=key?1.5:1; ctx.setLineDash(key?[]:[4,4]);
      ctx.beginPath();ctx.moveTo(padL,yy);ctx.lineTo(plotR,yy);ctx.stroke();
      ctx.globalAlpha=1;ctx.setLineDash([]);
      ctx.fillStyle=ext?'#8b5cf6':(key?css('--gold')||'#c19a3e':sub);ctx.textAlign='left';
      ctx.fillText(f[1]+'  '+(r.ccy==='USD'?('$'+pv.toFixed(2)):Math.round(pv).toLocaleString('en-US')), padL+4, yy-7);
    });
    ctx.globalAlpha=1;ctx.setLineDash([]);
    // 스윙 방향 배지
    ctx.fillStyle=sub;ctx.font='600 14px system-ui,sans-serif';ctx.textAlign='right';
    ctx.fillText('피보나치 · '+(upSwing?'상승 스윙(저→고)':'하락 스윙(고→저)'), plotR-4, priceB-6);
  }
  // === 코인 분석선: 선물 터미널과 동일(지지/저항·피보·매물대 POC·회귀 채널·골드 추세선) ===
  if(r.mk==='COIN'){
    var pxf=function(p){ return '$'+(p>=1?(+p).toLocaleString('en-US',{maximumFractionDigits:2}):(+p).toPrecision(4)); };
    var hline=function(price,color,dash,label,align){ if(price<lo||price>hi)return; var yy=y(price);
      ctx.strokeStyle=color;ctx.lineWidth=1.3;ctx.setLineDash(dash||[]);ctx.globalAlpha=.9;
      ctx.beginPath();ctx.moveTo(padL,yy);ctx.lineTo(plotR,yy);ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;
      if(label){ ctx.fillStyle=color;ctx.font='700 14px system-ui,sans-serif';ctx.textBaseline='middle';ctx.textAlign=align||'left';
        ctx.fillText(label, align==='right'?plotR-6:padL+5, yy-9); ctx.textAlign='left'; } };
    if(r._pos)r._pos.forEach(function(L){ if(L.p>0)hline(L.p,L.col,L.dash||[],L.t+' '+pxf(L.p),'right'); }); // Hoon 평단·TP·SL (2026-10-26)
    var _dlo=Math.min.apply(null,data.map(function(d){return d[2];})), _dhi=Math.max.apply(null,data.map(function(d){return d[1];}));
    // 지지/저항 (24h 고·저)
    if(LON.sr){ if(r.hi)hline(r.hi,'#f6465d',[6,5],'저항 '+pxf(r.hi),'left');
      if(r.lo)hline(r.lo,'#2ebd85',[6,5],'지지 '+pxf(r.lo),'left'); }
    // 피보나치 되돌림 0.382·0.5·0.618
    if(LON.fib)[[0.382,'0.382'],[0.5,'0.5'],[0.618,'0.618']].forEach(function(f){ hline(_dhi-f[0]*(_dhi-_dlo),'#a06bff',[4,4],'fib '+f[1],'left'); });
    // 매물대 POC (거래대금 프로파일)
    var _vw=(_dhi-_dlo)/24;
    if(LON.poc&&_vw>0){ var _vol=new Array(24).fill(0);
      for(var _vi=0;_vi<n;_vi++){ var _tp=(data[_vi][1]+data[_vi][2]+data[_vi][3])/3, _ix=Math.floor((_tp-_dlo)/_vw); if(_ix<0)_ix=0; if(_ix>23)_ix=23; _vol[_ix]+=data[_vi][4]; }
      var _mi=0; for(var _k=1;_k<24;_k++)if(_vol[_k]>_vol[_mi])_mi=_k;
      hline(_dlo+(_mi+0.5)*_vw,'#ff9800',[2,3],'매물대 POC','right'); }
    // 회귀 채널(파랑 2선)
    if(LON.ch){
    var _sx=0,_sy=0,_sxy=0,_sxx=0;
    for(var _ci=0;_ci<n;_ci++){ var _cc=data[_ci][3]; _sx+=_ci;_sy+=_cc;_sxy+=_ci*_cc;_sxx+=_ci*_ci; }
    var _den=n*_sxx-_sx*_sx, _slp=_den?(n*_sxy-_sx*_sy)/_den:0, _itc=(_sy-_slp*_sx)/n, _ab=-1e18,_be=1e18;
    for(var _c2=0;_c2<n;_c2++){ var _base=_itc+_slp*_c2; if(data[_c2][1]-_base>_ab)_ab=data[_c2][1]-_base; if(data[_c2][2]-_base<_be)_be=data[_c2][2]-_base; }
    var _diag=function(off,color,wid){ ctx.strokeStyle=color;ctx.lineWidth=wid;ctx.globalAlpha=.9;ctx.beginPath();
      for(var _di=0;_di<n;_di++){ var _yy=y(_itc+_slp*_di+off), _xx=xAt(_di); if(_di===0)ctx.moveTo(_xx,_yy); else ctx.lineTo(_xx,_yy); } ctx.stroke();ctx.globalAlpha=1; };
    _diag(_ab,'#4a9eff',1.4); _diag(_be,'#4a9eff',1.4);
    } // /LON.ch
    // 골드 스윙 추세선(피벗 기준)
    if(LON.tr){
    var _upT=data[n-1][3]>=data[0][3];
    var _piv=function(w,t){ var out=[]; for(var i=w;i<n-w;i++){ var ok=true; for(var j=i-w;j<=i+w;j++){ if(j===i)continue; if(t==='low'&&data[j][2]<data[i][2]){ok=false;break;} if(t==='high'&&data[j][1]>data[i][1]){ok=false;break;} } if(ok)out.push(i); } return out; };
    var _pv=_piv(4,_upT?'low':'high'); if(_pv.length<2)_pv=_piv(3,_upT?'low':'high');
    if(_pv.length>=2){ var _an=_pv[0];
      for(var _p=0;_p<_pv.length;_p++){ if(_upT){ if(data[_pv[_p]][2]<data[_an][2])_an=_pv[_p]; } else { if(data[_pv[_p]][1]>data[_an][1])_an=_pv[_p]; } }
      var _lat=null; for(var _m=_pv.length-1;_m>=0;_m--){ if(_pv[_m]>_an){_lat=_pv[_m];break;} }
      if(_lat==null){ var _idx=_pv.indexOf(_an); if(_idx>0){_lat=_an;_an=_pv[_idx-1];} }
      if(_lat!=null){ var _pa=_upT?data[_an][2]:data[_an][1], _pb=_upT?data[_lat][2]:data[_lat][1], _tslp=(_pb-_pa)/((_lat-_an)||1);
        ctx.strokeStyle='#e0a83e';ctx.lineWidth=2;ctx.globalAlpha=.95;ctx.beginPath();
        for(var _ti=_an;_ti<n;_ti++){ var _ty=y(_pa+_tslp*(_ti-_an)), _tx=xAt(_ti); if(_ti===_an)ctx.moveTo(_tx,_ty); else ctx.lineTo(_tx,_ty); } ctx.stroke();ctx.globalAlpha=1; }
    }
    } // /LON.tr
  }
  // 현재가 라인 + 우측 현재가 태그
  ctx.lineWidth=1.4;ctx.strokeStyle=cls(r.ch)==='up'?up:dn;ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(padL,y(last));ctx.lineTo(plotR,y(last));ctx.stroke();ctx.setLineDash([]);
  var lyt=y(last), lt=(r.ccy==='USD'?('$'+last.toFixed(2)):Math.round(last).toLocaleString('en-US'));
  ctx.fillStyle=cls(r.ch)==='up'?up:dn;ctx.fillRect(plotR,lyt-11,RM,22);
  ctx.fillStyle='#fff';ctx.textAlign='left';ctx.font='700 17px system-ui,sans-serif';ctx.fillText(lt,plotR+6,lyt);
  // 거래량 바
  var vmax=Math.max.apply(null,data.map(d=>d[4]))||1;
  for(var k2=0;k2<n;k2++){var d2=data[k2],x2=xAt(k2),rise2=d2[3]>=d2[0];
    ctx.fillStyle=rise2?up:dn;ctx.globalAlpha=.55;
    var vh=Math.max(1,(d2[4]/vmax)*(volB-volT)); ctx.fillRect(x2-bw/2,volB-vh,bw,vh);}
  ctx.globalAlpha=1;
  // 날짜(X) 라벨 — 4~5개 균등
  ctx.fillStyle=sub;ctx.font='500 16px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='top';
  var steps=Math.min(5,n); for(var s2=0;s2<steps;s2++){ var idx=Math.round(s2*(n-1)/(steps-1||1)); var ms=data[idx][5];
    if(ms){ var dt=new Date(ms); var lbl=(_chartTF==='1'||_chartTF==='5')
        ? (String(dt.getHours()).padStart(2,'0')+':'+String(dt.getMinutes()).padStart(2,'0'))
        : ((dt.getMonth()+1)+'/'+dt.getDate());
      var xl=Math.max(14,Math.min(plotR-14,xAt(idx))); ctx.fillText(lbl,xl,volB+4); } }
  // 이평 범례 (좌상단)
  ctx.font='600 18px system-ui,sans-serif';ctx.textBaseline='top';ctx.textAlign='left';
  var lx=8;
  MA.forEach(function(m,mi){ var val=emas[mi][n-1]; var t='MA'+m[0]+' '+(r.ccy==='USD'?('$'+val.toFixed(2)):Math.round(val).toLocaleString('en-US'));
    ctx.fillStyle=m[1]; ctx.fillText(t,lx,6); lx+=ctx.measureText(t).width+16; });
  // 거래량 라벨
  ctx.fillStyle=sub;ctx.font='500 15px system-ui,sans-serif';ctx.fillText('거래량',8,volT+1);
  // ── 사용자 그림(추세선·수평선·박스) + 드래그 미리보기 ──
  (function(){ function xT(t){ return (n<2)?padL:(padL+(t-data[0][5])/((data[n-1][5]-data[0][5])||1)*(plotR-padL)); }
    function shape(d,prev){ ctx.save(); ctx.strokeStyle=d.color||'#e0b552'; ctx.fillStyle=d.color||'#e0b552'; ctx.lineWidth=2; if(prev)ctx.globalAlpha=0.85;
      if(d.type==='hline'){ var yy=y(d.p); if(yy>=padT&&yy<=priceB){ ctx.beginPath();ctx.moveTo(padL,yy);ctx.lineTo(plotR,yy);ctx.stroke(); ctx.font='700 14px system-ui,sans-serif';ctx.textBaseline='bottom';ctx.textAlign='left'; ctx.fillText(r.ccy==='USD'?('$'+(+d.p).toFixed(2)):Math.round(d.p).toLocaleString('en-US'),padL+3,yy-2); ctx.textBaseline='middle'; } }
      else if(d.type==='trend'){ ctx.beginPath();ctx.moveTo(xT(d.t1),y(d.p1));ctx.lineTo(xT(d.t2),y(d.p2));ctx.stroke(); }
      else if(d.type==='box'){ var x1=xT(d.t1),x2=xT(d.t2),Y1=y(d.p1),Y2=y(d.p2),bx=Math.min(x1,x2),by=Math.min(Y1,Y2),bw2=Math.abs(x2-x1),bh2=Math.abs(Y2-Y1); ctx.setLineDash([5,3]); ctx.strokeRect(bx,by,bw2,bh2); ctx.setLineDash([]); ctx.globalAlpha=(prev?0.5:1)*0.07; ctx.fillRect(bx,by,bw2,bh2); ctx.globalAlpha=1; }
      ctx.restore(); }
    if(typeof _symDraws==='function'){ (_symDraws(r.c)||[]).forEach(function(d){ shape(d,false); }); }
    if(window._drawPreview&&window._drawPreview.cv===cv){ shape(window._drawPreview,true); }
  })();
  // 크로스헤어가 참조할 기하 상태 저장
  CHART={cv:cv,r:r,data:data,n:n,padL:padL,plotR:plotR,padT:padT,priceB:priceB,volT:volT,volB:volB,RM:RM,hi:hi,lo:lo,emas:emas,W:W,H:H,MA:MA,cw:cw,up:up,dn:dn,sub:sub,line:line,tf:_chartTF,log:LOG};
}
/* ── 차트 크로스헤어 + OHLC 툴팁 ── */
var CHART=null;
function crosshairIdx(clientX){
  if(!CHART) return -1; var cv=CHART.cv, rect=cv.getBoundingClientRect();
  var x=(clientX-rect.left)*(cv.width/rect.width);
  var i=Math.round((x-CHART.padL)/((CHART.plotR-CHART.padL)/CHART.n)-0.5);
  return Math.max(0,Math.min(CHART.n-1,i));
}
function drawCrosshair(idx){
  if(!CHART) return; drawStockChart(CHART.cv,CHART.r); // base 재렌더
  var C=CHART, ctx=C.cv.getContext('2d');
  var x=C.padL+(idx+0.5)*((C.plotR-C.padL)/C.n);
  var d=C.data[idx], yc=C.log?(C.padT+(Math.log(C.hi)-Math.log(Math.max(1e-9,d[3])))/((Math.log(C.hi)-Math.log(Math.max(1e-9,C.lo)))||1)*(C.priceB-C.padT)):(C.padT+(C.hi-d[3])/((C.hi-C.lo)||1)*(C.priceB-C.padT));
  ctx.save();ctx.strokeStyle=C.sub;ctx.globalAlpha=.6;ctx.lineWidth=1;ctx.setLineDash([4,3]);
  ctx.beginPath();ctx.moveTo(x,C.padT);ctx.lineTo(x,C.volB);ctx.stroke();           // 수직
  ctx.beginPath();ctx.moveTo(C.padL,yc);ctx.lineTo(C.plotR,yc);ctx.stroke();          // 수평
  ctx.setLineDash([]);ctx.globalAlpha=1;
  // 선택 봉 하이라이트
  ctx.fillStyle=C.sub;ctx.globalAlpha=.10;ctx.fillRect(x-C.cw/2,C.padT,C.cw,C.volB-C.padT);ctx.globalAlpha=1;ctx.restore();
  // HTML 툴팁
  var tip=document.querySelector('#chartTip'); if(!tip) return;
  var r=C.r, isUS=r.ccy==='USD', fmt=function(v){return isUS?('$'+(+v).toLocaleString('en-US',{maximumFractionDigits:2})):Math.round(v).toLocaleString('en-US');};
  var dt=d[5]?new Date(d[5]):null;
  var dlabel=dt?((C.tf==='1'||C.tf==='5')?((dt.getMonth()+1)+'/'+dt.getDate()+' '+String(dt.getHours()).padStart(2,'0')+':'+String(dt.getMinutes()).padStart(2,'0')):(dt.getFullYear()+'.'+(dt.getMonth()+1)+'.'+dt.getDate())):'';
  var chg=idx>0?((d[3]-C.data[idx-1][3])/C.data[idx-1][3]*100):0;
  var vfmt=function(v){ v=+v||0; if(v>=1e8)return (v/1e8).toFixed(1)+'억'; if(v>=1e4)return Math.round(v/1e4)+'만'; return Math.round(v).toLocaleString('en-US'); };
  var amtfmt=function(a){ a=+a||0; if(isUS)return a>=1e9?'$'+(a/1e9).toFixed(2)+'B':(a>=1e6?'$'+(a/1e6).toFixed(1)+'M':'$'+Math.round(a).toLocaleString('en-US')); return a>=1e12?(a/1e12).toFixed(2)+'조':(a>=1e8?Math.round(a/1e8).toLocaleString('en-US')+'억':Math.round(a/1e4).toLocaleString('en-US')+'만'); };
  tip.innerHTML='<div style="font-weight:800;margin-bottom:3px;color:var(--ink)">'+dlabel+'</div>'
    +'<div class="tr"><span>시</span><b>'+fmt(d[0])+'</b></div>'
    +'<div class="tr"><span>고</span><b class="up">'+fmt(d[1])+'</b></div>'
    +'<div class="tr"><span>저</span><b class="down">'+fmt(d[2])+'</b></div>'
    +'<div class="tr"><span>종</span><b class="'+cls(chg)+'">'+fmt(d[3])+' ('+(chg>=0?'+':'')+chg.toFixed(2)+'%)</b></div>'
    +'<div class="tr"><span>량</span><b>'+vfmt(d[4])+'</b></div>'
    +'<div class="tr"><span>대금</span><b style="color:var(--gold)">'+amtfmt(d[4]*d[3])+'</b></div>'
    +C.MA.map(function(m,mi){return '<div class="tr"><span style="color:'+m[1]+'">MA'+m[0]+'</span><b style="color:'+m[1]+'">'+fmt(C.emas[mi][idx])+'</b></div>';}).join('');
  tip.style.display='block';
  // 위치: 크로스헤어 반대편
  var rect=C.cv.getBoundingClientRect(), dispX=x/(C.cv.width/rect.width);
  var left=dispX>rect.width/2 ? 8 : (rect.width-8-150);
  tip.style.left=Math.max(4,left)+'px'; tip.style.top='6px';
}
function hideCrosshair(){ var tip=document.querySelector('#chartTip'); if(tip)tip.style.display='none'; if(CHART)drawStockChart(CHART.cv,CHART.r); }
function attachChartCrosshair(cv){
  if(!cv||cv._chAttached) return; cv._chAttached=true;
  cv.addEventListener('mousemove',function(e){ if(window._chartPanning)return; if(window._drawTool&&window._drawTool!=='move')return; var i=crosshairIdx(e.clientX); if(i>=0)drawCrosshair(i); });
  cv.addEventListener('mouseleave',hideCrosshair);
  cv.addEventListener('click',function(e){ if(window._chartJustPanned){window._chartJustPanned=false;return;} if(window._drawTool&&window._drawTool!=='move')return; var i=crosshairIdx(e.clientX); if(i>=0)showCandleDetail(i); });
  cv.style.cursor='pointer';
  cv.addEventListener('touchstart',function(e){ if(e.touches[0]){var i=crosshairIdx(e.touches[0].clientX); if(i>=0){drawCrosshair(i);} } },{passive:true});
  cv.addEventListener('touchmove',function(e){ if(e.touches[0]){var i=crosshairIdx(e.touches[0].clientX); if(i>=0){drawCrosshair(i); e.preventDefault();} } },{passive:false});
  cv.addEventListener('touchend',hideCrosshair);
}
/* 🧭 진입 환경 컨플루언스(주식) — 매수세·체결강도·이평배열·추세·RSI·투자자수급 (교육용) */
function stockConfluence(r){ var el=$('#stkConf'); if(!el||!r)return;
  mountAskBox('#stkConf', function(){ return (typeof CHART!=='undefined'&&CHART&&CHART.r&&CHART.r.mk!=='COIN')?CHART.r:r; });
  var _cf=[], V=function(l,d,x){_cf.push({l:l,d:d,x:x});};
  var fl=r._flow||{}, bp=(fl.bp!=null?fl.bp:r.bidRatio), stg=(fl.strength!=null?fl.strength:r.strength);
  if(bp!=null)V('매수세(호가)', bp>=55?'long':(bp<=45?'short':'flat'), Math.round(bp)+'%');
  if(stg!=null)V('체결강도', stg>=100?'long':(stg<95?'short':'flat'), Math.round(stg)+(stg>=100?' 매수우위':stg<95?' 매도우위':' 중립'));
  var cs=(r._candles&&r._candles.length>20)?r._candles:null;
  if(cs){ var closes=cs.map(function(k){return +k[4];});
    var ma=function(p){ if(closes.length<p)return null; var s=0; for(var i=closes.length-p;i<closes.length;i++)s+=closes[i]; return s/p; };
    var m5=ma(5),m20=ma(20),m60=ma(60);
    if(m5&&m20&&m60){ var arr=(m5>m20&&m20>m60)?'long':((m5<m20&&m20<m60)?'short':'flat'); V('이평 배열', arr, arr==='long'?'정배열':arr==='short'?'역배열':'혼조'); }
    var n=closes.length,sx=0,sy=0,sxy=0,sxx=0,i2; for(i2=0;i2<n;i2++){sx+=i2;sy+=closes[i2];sxy+=i2*closes[i2];sxx+=i2*i2;} var den=n*sxx-sx*sx,sl=den?(n*sxy-sx*sy)/den:0; V('추세', sl>0?'long':(sl<0?'short':'flat'), sl>0?'우상향':sl<0?'우하향':'횡보');
    var rsi=(typeof _cRsi==='function')?_cRsi(closes,14):null; if(rsi!=null)V('RSI(14)', rsi<=35?'long':(rsi>=65?'short':'flat'), rsi.toFixed(0)+(rsi<=35?' 과매도':rsi>=65?' 과매수':' 중립'));
  }
  if(r.invest)V('투자자 수급', (r.invest==='both'||r.invest==='buy')?'long':(r.invest==='sell'?'short':'flat'), r.invest==='both'?'외인+기관 순매수':r.invest==='buy'?'순매수':r.invest==='sell'?'순매도':'중립');
  if(_cf.length<2){ el.innerHTML=''; return; }
  var lv=_cf.filter(function(f){return f.d==='long';}).length, sv=_cf.filter(function(f){return f.d==='short';}).length, tot=_cf.length;
  var env,ec; if(lv-sv>=2){env='매수 우호';ec='up';} else if(sv-lv>=2){env='매도 우호';ec='down';} else {env='중립·혼조';ec='';}
  var rows=_cf.map(function(f){var a=f.d==='long'?'<span class="up">▲ 매수</span>':f.d==='short'?'<span class="down">▼ 매도</span>':'<span style="color:var(--faint)">– 중립</span>';return '<div class="cfrow"><span style="color:var(--sub)">'+f.l+'</span><span>'+a+' <span style="color:var(--faint);font-size:11px">'+f.x+'</span></span></div>';}).join('');
  el.innerHTML='<div class="stkconf"><div class="cfhead">🧭 진입 환경 <span style="color:var(--faint);font-weight:400">(컨플루언스 · 교육용)</span> <span class="'+ec+'" style="margin-left:auto;font-weight:800">'+env+' '+Math.max(lv,sv)+'/'+tot+'</span></div>'+rows+'<div style="color:var(--faint);font-size:11px;margin-top:8px;line-height:1.5">근거가 몇 개나 겹치는지 보여주는 <b>교육용 참고</b>예요. 매수/매도 지시가 아닙니다 — 손절·비중과 함께 판단하세요.</div></div>';
}
window.stockConfluence=stockConfluence;
/* ── 차트 분석 도우미 (주식·코인 공용, 규칙기반 · 교육용 TA) ──
   answerChartHTML(r,q): r._candles[ms,o,h,l,c,v]를 읽어 교육용 브리핑 HTML 반환.
   1단계=규칙기반(무료·즉시). 2단계에서 window._askEngine='llm'로 두면 같은 창을 Worker LLM으로 대체 가능. */
function _taRead(r){ var cs=r&&r._candles; if(!cs||cs.length<20)return null;
  var closes=[],highs=[],lows=[],vols=[]; for(var i=0;i<cs.length;i++){ closes.push(+cs[i][4]); highs.push(+cs[i][2]); lows.push(+cs[i][3]); vols.push(+cs[i][5]||0); }
  var n=closes.length, px=r.px||closes[n-1];
  function ma(p){ if(n<p)return null; var s=0; for(var i=n-p;i<n;i++)s+=closes[i]; return s/p; }
  var m5=ma(5),m20=ma(20),m60=ma(60);
  var arr=(m5&&m20&&m60)?((m5>m20&&m20>m60)?'정배열':((m5<m20&&m20<m60)?'역배열':'혼조')):null;
  var sx=0,sy=0,sxy=0,sxx=0; for(var i=0;i<n;i++){sx+=i;sy+=closes[i];sxy+=i*closes[i];sxx+=i*i;} var den=n*sxx-sx*sx, sl=den?(n*sxy-sx*sy)/den:0;
  var span=(Math.max.apply(null,closes)-Math.min.apply(null,closes))||1, slPct=sl*n/span; var trend=slPct>0.15?'우상향':(slPct<-0.15?'우하향':'횡보');
  var rsi=(typeof _cRsi==='function')?_cRsi(closes,14):null;
  var resis=[],supp=[]; for(var i=2;i<n-2;i++){ if(highs[i]>=highs[i-1]&&highs[i]>=highs[i-2]&&highs[i]>highs[i+1]&&highs[i]>highs[i+2])resis.push(highs[i]); if(lows[i]<=lows[i-1]&&lows[i]<=lows[i-2]&&lows[i]<lows[i+1]&&lows[i]<lows[i+2])supp.push(lows[i]); }
  var look=Math.min(160,n), pHi=Math.max.apply(null,highs.slice(-look)), pLo=Math.min.apply(null,lows.slice(-look));
  var resAbove=resis.filter(function(v){return v>px*1.001;}).sort(function(a,b){return a-b;})[0]||pHi;
  var supBelow=supp.filter(function(v){return v<px*0.999;}).sort(function(a,b){return b-a;})[0]||pLo;
  var pos=Math.round((px-pLo)/((pHi-pLo)||1)*100);
  var vavg=0,vc=0; for(var i=Math.max(0,n-20);i<n;i++){vavg+=vols[i];vc++;} vavg=vc?vavg/vc:0; var vlast=vols[n-1];
  var volState=(vavg>0)?(vlast>vavg*1.4?'급증':(vlast<vavg*0.6?'위축':'보통')):'—';
  return {px:px,m5:m5,m20:m20,m60:m60,arr:arr,trend:trend,slPct:slPct,rsi:rsi,resAbove:resAbove,supBelow:supBelow,pos:pos,pHi:pHi,pLo:pLo,volState:volState,ccy:r.ccy};
}
function _askIntent(q){ q=(q||'').replace(/\s/g,'');
  if(/팔|매도|손절|익절|정리|던지|파는|팔까|처분|손실|물렸|익절/.test(q))return 'sell';
  if(/살|매수|진입|타점|담|사도|살까|추매|물타|들어가|분할매수|불타/.test(q))return 'buy';
  if(/버텨|버티|보유|홀딩|존버|들고|계속가|가져가/.test(q))return 'hold';
  return 'general';
}
function _askCost(q,ccy){ if(!/평단|평균|단가|샀|산가|매입|매수가|산.?가격|물린/.test(q))return null; var m=q.replace(/,/g,'').match(/([0-9]+(?:\.[0-9]+)?)\s*(억|만|천|달러|불|\$)?/); if(!m)return null; var v=+m[1], u=m[2]; if(u==='억')v*=1e8; else if(u==='만')v*=1e4; else if(u==='천')v*=1e3; return v; }
/* 미니 차트 SVG — 최근 캔들 + 지지·저항·현재가 라인 (답변에 이미지로 표시) */
function _miniChartSVG(r,t){ var cs=r&&r._candles; if(!cs||cs.length<5)return ''; var N=Math.min(50,cs.length), sl=cs.slice(-N);
  var W=340,H=150,PADL=6,PADR=46,PADT=8,PADB=8, cw=W-PADL-PADR, ch=H-PADT-PADB;
  var lo=Infinity,hi=-Infinity,i; for(i=0;i<sl.length;i++){ var l=+sl[i][3],h=+sl[i][2]; if(l<lo)lo=l; if(h>hi)hi=h; }
  lo=Math.min(lo,t.supBelow,t.px); hi=Math.max(hi,t.resAbove,t.px); var pad=(hi-lo)*0.06||1; lo-=pad; hi+=pad;
  var span=(hi-lo)||1; function y(p){ return PADT+(hi-p)/span*ch; } var bw=cw/N; function x(i){ return PADL+i*bw+bw/2; }
  var up='#f6465d', dn='#4a9eff'; if(r.mk==='COIN'){ up='#2ebd85'; dn='#f6465d'; }
  var s='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;max-width:440px;height:auto;display:block;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;margin:2px 0 10px">';
  for(i=0;i<sl.length;i++){ var o=+sl[i][1],hh=+sl[i][2],ll=+sl[i][3],c=+sl[i][4]; var col=c>=o?up:dn, cx=x(i), bwid=Math.max(1,bw*0.62); var yo=y(o),yc=y(c),top=Math.min(yo,yc),hgt=Math.max(1,Math.abs(yc-yo));
    s+='<line x1="'+cx.toFixed(1)+'" y1="'+y(hh).toFixed(1)+'" x2="'+cx.toFixed(1)+'" y2="'+y(ll).toFixed(1)+'" stroke="'+col+'" stroke-width="1"/>';
    s+='<rect x="'+(cx-bwid/2).toFixed(1)+'" y="'+top.toFixed(1)+'" width="'+bwid.toFixed(1)+'" height="'+hgt.toFixed(1)+'" fill="'+col+'"/>'; }
  function hline(p,color,label){ if(p<lo||p>hi)return ''; var yy=y(p); return '<line x1="'+PADL+'" y1="'+yy.toFixed(1)+'" x2="'+(W-PADR).toFixed(1)+'" y2="'+yy.toFixed(1)+'" stroke="'+color+'" stroke-width="1.2" stroke-dasharray="4 3"/><text x="'+(W-PADR+3)+'" y="'+(yy+3.2).toFixed(1)+'" fill="'+color+'" font-size="9.5" font-weight="800">'+label+'</text>'; }
  s+=hline(t.resAbove,'#f6465d','저항'); s+=hline(t.px,'#e0b552','현재'); s+=hline(t.supBelow,'#4a9eff','지지');
  return s+'</svg>'; }
/* 백테스트: 현재와 같은 '이평 배열' 구간이 과거에 N봉 뒤 어떻게 됐나(적중률·평균수익) — 검증용 */
function _condStats(r,t){ var cs=r&&r._candles; if(!cs||cs.length<45)return null; var cl=[],i; for(i=0;i<cs.length;i++)cl.push(+cs[i][4]); var n=cl.length, fwd=10;
  function ma(e,p){ if(e-p+1<0)return null; var s=0,j; for(j=e-p+1;j<=e;j++)s+=cl[j]; return s/p; }
  var regime=t.arr||'혼조', wins=0,tot=0,sum=0;
  for(i=25;i<n-fwd;i++){ var m5=ma(i,5),m20=ma(i,20); if(m5==null||m20==null)continue; var st=(m5>m20*1.001)?'정배열':((m5<m20*0.999)?'역배열':'혼조'); if(st!==regime)continue; var ret=(cl[i+fwd]-cl[i])/cl[i]*100; tot++; sum+=ret; var w=(regime==='정배열')?(ret>0):(regime==='역배열')?(ret<0):(Math.abs(ret)<1); if(w)wins++; }
  if(tot<8)return {n:tot,fwd:fwd,regime:regime,low:true,win:null};
  return {n:tot,fwd:fwd,regime:regime,win:Math.round(wins/tot*100),avg:sum/tot,low:tot<15}; }
/* 📌 방향 관점(bias) 계산 — 분석·스캔 공용. 근거 종합 교육용 요약(신호 아님) */
function _biasOf(t){ if(!t)return null; var dR=((t.resAbove-t.px)/t.px*100), dS=((t.px-t.supBelow)/t.px*100), s=0;
  s+=(t.trend==='우상향'?1:(t.trend==='우하향'?-1:0));
  s+=(t.arr==='정배열'?1:(t.arr==='역배열'?-1:0));
  if(t.rsi!=null){ if(t.rsi<=35)s+=0.5; else if(t.rsi>=65)s-=0.5; }
  if(t.pos>=80)s-=0.5; else if(t.pos<=20)s+=0.5;
  if(dS<=1.5)s+=0.5; if(dR<=1.5)s-=0.5;
  var label,cls; if(s>=1.5){label='매수 우호';cls='up';} else if(s<=-1.5){label='조정 주의';cls='down';} else {label='중립·관망';cls='';}
  return {score:s,label:label,cls:cls,dR:dR,dS:dS}; }
function answerChartHTML(r,q,opts){ opts=opts||{}; var t=_taRead(r); var ccy=r.ccy; var P=function(v){return fmtP(v,ccy);};
  var nm=(typeof esc==='function')?esc(r.n||r.c||''):(r.n||r.c||'');
  var imgNote=opts.img?'<div style="font-size:12px;line-height:1.6;background:rgba(224,181,82,.08);border:1px solid var(--line2);border-radius:10px;padding:9px 11px;margin-bottom:9px">📎 <b>첨부한 차트 사진</b>은 <b>AI 대화형(비전) 단계</b>에서 직접 읽어 분석해요. 지금(규칙기반)은 사진 속 차트를 읽지 못해서, 아래는 <b>지금 열려 있는 '+nm+' 실데이터</b> 기준 분석 + 어떤 차트든 공통으로 보는 체크리스트예요.</div>':'';
  var checklist=opts.img?'<div style="font-size:12px;line-height:1.7;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:10px 12px;margin-top:8px">📋 <b>차트 사진 볼 때 공통 체크</b><br>① <b>구조적 저점(무효화 라인)</b>이 어디인가 ② <b>지지·저항</b> 구간 ③ <b>추세·이평</b> 방향(정/역배열) ④ 움직임에 <b>거래량</b>이 실렸나 ⑤ 돌파면 <b>리테스트로 지지 전환</b>했나(가짜돌파 경계)</div>':'';
  if(!t){ var _minTf=(r._tf&&['1m','5m','15m','30m','1h','4h','1','3','5','10','15','30','60'].indexOf(r._tf)>=0); var _hint=(r.mk!=='COIN'&&_minTf)?' — 국내·해외 <b>분봉</b>은 <b>장중·당일 위주</b>라 봉 수가 적어요. <b>일봉</b>으로 보거나 장중에 다시 시도해 주세요.':' 잠시 후 다시 시도하거나 다른 봉으로 바꿔보세요.'; return imgNote+'<div style="color:var(--faint);font-size:12.5px;padding:4px 0">캔들 데이터가 부족해요'+_hint+'</div>'+checklist; }
  var intent=_askIntent(q), cost=_askCost(q,ccy), costMine=false;
  if(cost==null && opts.cost!=null && opts.cost>0){ cost=opts.cost; costMine=!!opts.costMine; }
  var dR=((t.resAbove-t.px)/t.px*100), dS=((t.px-t.supBelow)/t.px*100);
  var tc=t.trend==='우상향'?'up':(t.trend==='우하향'?'down':''), ac=t.arr==='정배열'?'up':(t.arr==='역배열'?'down':'');
  var rc=t.rsi==null?'':(t.rsi>=65?'down':(t.rsi<=35?'up':''));
  // 📌 방향 관점(bias) — 근거 종합. 매매 지시가 아니라 '어디로 더 기울어 있나' 교육용 요약.
  var _bo=_biasOf(t), bScore=_bo.score;
  var bias,bcls,bcond;
  if(bScore>=1.5){ bias='매수 우호'; bcls='up'; bcond='지지 '+P(t.supBelow)+' 위에서 눌림·반등 확인 관점 — 이 라인 이탈하면 무효.'; }
  else if(bScore<=-1.5){ bias='조정 주의'; bcls='down'; bcond='저항 '+P(t.resAbove)+' 부담·되돌림 주의 — 돌파 후 지지 전환하면 관점 바뀜.'; }
  else { bias='중립·관망'; bcls=''; bcond='박스권 — 저항 '+P(t.resAbove)+' 돌파 또는 지지 '+P(t.supBelow)+' 이탈이 방향키.'; }
  var biasBox='<div style="display:flex;align-items:center;gap:9px;flex-wrap:wrap;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:11px 13px;margin-bottom:9px"><span style="font-weight:800;font-size:14px">📌 방향 관점</span><span class="'+bcls+'" style="font-weight:800;font-size:16px">'+bias+'</span><span style="flex-basis:100%;color:var(--sub);font-size:12.5px;line-height:1.5">'+bcond+' <span style="color:var(--faint)">· 근거 종합 교육용 관점, 매매 신호 아님</span></span></div>';
  var chip=function(k,v,c){ return '<div style="background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:9px;padding:7px 11px;min-width:84px"><div style="font-size:11.5px;color:var(--sub)">'+k+'</div><div style="font-weight:800;font-size:15px" class="'+(c||'')+'">'+v+'</div></div>'; };
  var chips='<div style="display:flex;gap:8px;flex-wrap:wrap;margin:9px 0">'
    +chip('추세',t.trend,tc)+chip('이평배열',t.arr||'—',ac)+chip('RSI(14)',t.rsi!=null?t.rsi.toFixed(0)+(t.rsi>=65?' 과매수':t.rsi<=35?' 과매도':''):'—',rc)
    +chip('거래량',t.volState,'')+chip('레인지 위치',t.pos+'%','')+'</div>';
  var lines='<div style="font-size:14px;line-height:2.0;margin-bottom:10px">'
    +'<div><span style="color:#f6465d;font-weight:700">🔴 저항</span> <b>'+P(t.resAbove)+'</b> <span style="color:var(--sub)">(+'+dR.toFixed(1)+'%) · 돌파·리테스트 시 상방</span></div>'
    +'<div style="color:var(--sub)">· 현재가 <b style="color:var(--ink,#e8ecf3);font-size:15px">'+P(t.px)+'</b></div>'
    +'<div><span style="color:#4a9eff;font-weight:700">🔵 지지</span> <b>'+P(t.supBelow)+'</b> <span style="color:var(--sub)">(−'+dS.toFixed(1)+'%) · 종가 이탈 시 추세 훼손(무효화)</span></div></div>';
  var _c2=function(title,items){ return '<div style="font-size:14px;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:12px 14px;margin-top:9px"><div style="font-weight:800;font-size:14.5px;margin-bottom:8px">'+title+'</div><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:7px;line-height:1.65">'+items.map(function(x){return '<li>'+x+'</li>';}).join('')+'</ul></div>'; };
  // 🆕 신규 진입 관점 (무포지션 기준)
  var ne=[];
  ne.push('관심 구간 — 지지 <b>'+P(t.supBelow)+'</b> 부근 눌림에서 <b>반등 캔들+거래량</b> 확인');
  ne.push('추격 주의 — 저항 <b>'+P(t.resAbove)+'</b> 바로 아래 추격은 손익비 불리');
  ne.push('손절=지지 소폭 아래 · 목표=저항 → <b>손익비로 수량 역산</b>(허용손실 ÷ (진입−손절))');
  if(bScore>=1.5)ne.push('현재 <b class="up">매수 우호</b> — 지지 지지력 확인되면 분할 접근 고려(교육용)');
  else if(bScore<=-1.5)ne.push('현재 <b class="down">조정 주의</b> — 반등이 저항서 막히는지 먼저 보고, 성급한 진입 주의');
  else ne.push('현재 <b>중립·관망</b> — 저항 돌파 or 지지 반등 <b>확인 후</b> 대응이 안전');
  // 💼 평단 보유 대응 (수익률·방향성)
  var hd=[];
  if(cost!=null){ var pnl=cost>0?((t.px-cost)/cost*100):0, pc=pnl>=0?'up':'down', pt=(pnl>=0?'+':'')+pnl.toFixed(1)+'%';
    hd.push('평단 <b>'+P(cost)+'</b>'+(costMine?' <span style="color:var(--faint);font-size:11px">(내 보유·기억됨)</span>':'')+' · 현재 <b>'+P(t.px)+'</b> → 평가 <b class="'+pc+'">'+pt+'</b> ('+(pnl>=0?'평가익':'평가손')+' 구간)');
    if(t.px>=cost){ hd.push('이익 보호 — 저항 <b>'+P(t.resAbove)+'</b> 부근 <b>분할 익절/트레일링 스탑</b> 관점'); hd.push('정리 기준 — 지지 <b>'+P(t.supBelow)+'</b> <b>종가 이탈</b> 시 상승 논리 훼손'); }
    else { hd.push('물타기 전 — 지지 <b>'+P(t.supBelow)+'</b> <b>사수 여부부터</b> (이탈 상태면 추매는 리스크 확대)'); hd.push('손절선 — 무효화 라인 아래로 <b>미리 정해두기</b>(감정 아니라 라인으로)'); hd.push('반등 시 대응 — 저항 <b>'+P(t.resAbove)+'</b>에서 <b>비중 조절</b> 관점도 교육적으로 존재'); } }
  else { hd.push('보유 중이라면 기준은 <b>무효화 라인 '+P(t.supBelow)+'</b> — <b>종가 이탈</b>이 정리 기준');
    hd.push('저항 <b>'+P(t.resAbove)+'</b>에서 분할 익절/트레일링으로 <b>이익 보호</b> 관점');
    hd.push('<span style="color:var(--sub)">질문에 <b>“평단 29만”</b>처럼 넣으면 평가익/손 기준 방향을 계산해줘요.</span>'); }
  var brief=_c2('🆕 신규 진입 시', ne)+_c2('💼 평단 보유 시 (대응 방향)', hd);
  var mini=(typeof _miniChartSVG==='function')?_miniChartSVG(r,t):'';
  var stat=(typeof _condStats==='function')?_condStats(r,t):null, statBox='';
  if(stat){ var reg=stat.regime||'혼조', dirWord=(reg==='정배열')?'상승':(reg==='역배열')?'하락':'횡보', ac=(reg==='정배열')?'up':(reg==='역배열'?'down':'');
    if(stat.win==null){ statBox='<div style="font-size:12px;color:var(--faint);background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:9px 12px;margin-bottom:9px">📊 <b>과거 통계</b> — 이 봉·이 종목 <b>'+reg+'</b> 구간 표본 '+stat.n+'회로 <b>부족</b>(신뢰도 낮음). 더 긴 봉으로 보면 표본이 늘어요.</div>'; }
    else { statBox='<div style="font-size:12.5px;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:10px 12px;margin-bottom:9px"><b>📊 이 조건의 과거 통계</b> <span style="color:var(--faint);font-size:11px">· 검증용</span><br>이 종목·봉의 <b>'+reg+'</b> 구간(표본 <b>'+stat.n+'</b>회) → <b>'+stat.fwd+'봉 뒤</b> '+dirWord+' <b>'+stat.win+'%</b> · 평균 <b class="'+ac+'">'+(stat.avg>=0?'+':'')+stat.avg.toFixed(1)+'%</b>'+(stat.low?' <span style="color:var(--faint)">(표본 적어 참고만)</span>':'')+'<div style="color:var(--faint);font-size:11px;margin-top:4px;line-height:1.5">과거 데이터 기반 <b>사후 통계</b> — 미래 수익을 보장하지 않아요.</div></div>'; } }
  var tfTag=(r._tfLabel)?'<div style="font-size:11.5px;color:var(--faint);margin-bottom:7px">📊 <b style="color:var(--sub)">'+nm+'</b> · <b style="color:var(--sub)">'+((typeof esc==='function')?esc(r._tfLabel):r._tfLabel)+' 봉</b> 기준 분석</div>':'';
  var jnTag=''; try{ if(typeof _cjLoad==='function'&&r.c){ var _mine=_cjLoad().filter(function(x){return (x.sym||'').toUpperCase()===String(r.c).toUpperCase()&&x.status==='closed'&&x.pnl!=null;}); if(_mine.length>=2){ var _w=_mine.filter(function(x){return x.pnl>0;}).length, _sp=_mine.reduce(function(s,x){return s+x.pnl;},0); jnTag='<div style="font-size:12px;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:9px 12px;margin-bottom:9px">📓 <b>내 과거 매매</b> — '+nm+' <b>'+_mine.length+'건</b> · 승률 <b>'+Math.round(_w/_mine.length*100)+'%</b> · 누적 <b class="'+(_sp>=0?'up':'down')+'">'+(_sp>=0?'+':'')+_sp.toFixed(1)+'%</b> <span style="color:var(--faint)">(일지 기준 · 참고용)</span></div>'; } } }catch(e){}
  return '<div style="color:var(--ink,#e8ecf3);font-size:13.5px">'+tfTag+jnTag+imgNote+biasBox+statBox+mini+chips+lines+brief+checklist
    +'<div style="font-size:11.5px;color:var(--sub);margin-top:9px;line-height:1.55">⚠ <b>교육용 기술적 분석</b> · 매매 지시나 수익 보장이 아니에요. 최종 판단은 손절·비중과 함께 본인이.</div></div>';
}
window.answerChartHTML=answerChartHTML;
/* 규칙기반 지표를 LLM에 넘길 짧은 컨텍스트 문자열 */
function _taContext(r){ try{ var t=_taRead(r); if(!t)return ''; var P=function(v){return fmtP(v,r.ccy);}; return (r.n||r.c||'')+' · 추세 '+t.trend+' · 이평 '+(t.arr||'—')+' · RSI '+(t.rsi!=null?t.rsi.toFixed(0):'—')+' · 저항 '+P(t.resAbove)+' · 지지 '+P(t.supBelow)+' · 레인지위치 '+t.pos+'%'; }catch(e){ return ''; } }
/* 2단계: 첨부 사진을 Worker /vision(Claude 비전)으로 보내 대화체 답변 받기 */
window.askVision=function(imgDataUrl,question,ctx){ var m=/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/.exec(imgDataUrl||''); if(!m)return Promise.reject(new Error('img')); if(typeof PROXY==='undefined'||!PROXY)return Promise.reject(new Error('proxy')); var payload={media_type:m[1],data:m[2].replace(/\s+/g,''),question:question||'이 차트 어때?',context:ctx||''}; return fetch(PROXY+'/vision',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}).then(function(r){return r.json();}); };
function _visionHTML(text){ var safe=(typeof esc==='function')?esc(text):text; safe=safe.replace(/\n{2,}/g,'<br><br>').replace(/\n/g,'<br>'); return '<div style="font-size:12.5px;line-height:1.7;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:11px 13px"><div style="font-weight:800;margin-bottom:7px">🤖 AI 차트 읽기 <span style="font-weight:500;font-size:11px;color:var(--faint)">교육용 · 사진 기반</span></div>'+safe+'</div>'; }
function _visionWarn(msg){ return '<div style="font-size:12px;color:var(--faint);margin-bottom:8px;line-height:1.5">⚠ AI 사진 분석을 아직 못 써요: '+((typeof esc==='function')?esc(msg):msg)+'<br>아래는 규칙기반 참고예요.</div>'; }
function _askHTML(){ return '<div class="askbox" style="border:1px solid var(--line2);border-radius:14px;padding:13px 14px;margin-top:14px;background:var(--panel,#0b111a)">'
  +'<div style="display:flex;align-items:center;gap:8px;font-weight:800;font-size:13.5px;margin-bottom:9px">🤖 차트 분석 도우미 <span style="font-weight:500;font-size:11px;color:var(--faint)">교육용 TA · 매매지시 아님</span></div>'
  +'<div style="display:flex;gap:7px;align-items:center"><button class="askClip" title="차트 사진 첨부" style="flex:0 0 auto;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:9px 12px;color:var(--sub);font-family:inherit;font-size:15px;cursor:pointer">📎</button><input class="askFile" type="file" accept="image/*" style="display:none"><input class="askQ" placeholder="예) 이 차트 어때? · 평단 4만인데 뭘 봐야 해? · 손절은 어디?" style="flex:1;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:10px 12px;color:var(--ink,#e8ecf3);font-family:inherit;font-size:13px;outline:none"><button class="askGo" style="background:var(--gold,#e0a83e);color:#1a1400;border:none;border-radius:10px;padding:0 16px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer">분석</button></div>'
  +'<div class="askPrev" style="display:none;margin-top:8px"></div>'
  +'<div class="askChips" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:9px">'+['지금 자리 어때?','지지·저항 어디?','추세 어떤 상태?','진입 본다면?','손절 기준은?'].map(function(c){return '<button class="askChip" style="background:transparent;border:1px solid var(--line2);border-radius:20px;padding:5px 11px;color:var(--sub);font-family:inherit;font-size:11.5px;cursor:pointer">'+c+'</button>';}).join('')+'</div>'
  +'<div class="askAns" style="margin-top:10px"></div></div>'; }
function mountAskBox(anchorSel,getR){ var a=document.querySelector(anchorSel); if(!a)return; var box=a.nextElementSibling; if(!box||!box.classList||!box.classList.contains('askbox')){ var tmp=document.createElement('div'); tmp.innerHTML=_askHTML(); box=tmp.firstChild; a.parentNode.insertBefore(box,a.nextSibling); }
  if(box._wired)return; box._wired=true; var inp=box.querySelector('.askQ'), ans=box.querySelector('.askAns'), clip=box.querySelector('.askClip'), file=box.querySelector('.askFile'), prev=box.querySelector('.askPrev');
  if(clip&&file){ clip.onclick=function(){ file.click(); };
    file.onchange=function(){ var f=file.files&&file.files[0]; if(!f)return; if(!/^image\//.test(f.type||'')){ prev.style.display='block'; prev.innerHTML='<span style="color:var(--faint);font-size:12px">이미지 파일만 첨부할 수 있어요.</span>'; return; } if(f.size>8e6){ prev.style.display='block'; prev.innerHTML='<span style="color:var(--faint);font-size:12px">이미지가 너무 커요(8MB 이하로).</span>'; return; } var rd=new FileReader(); rd.onload=function(){ box._img=rd.result; prev.style.display='block'; prev.innerHTML='<div style="display:inline-flex;align-items:center;gap:8px;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:6px 8px"><img src="'+rd.result+'" style="height:44px;border-radius:6px;display:block"><span style="font-size:11.5px;color:var(--sub)">차트 사진 첨부됨 · 물어보면 함께 분석</span><button class="askImgX" title="첨부 제거" style="background:none;border:none;color:var(--faint);font-size:15px;cursor:pointer;padding:0 2px">✕</button></div>'; var x=prev.querySelector('.askImgX'); if(x)x.onclick=function(){ box._img=null; file.value=''; prev.style.display='none'; prev.innerHTML=''; }; }; rd.readAsDataURL(f); }; }
  function run(q){ q=(q||inp.value||'').trim(); var r=getR&&getR(); if(!r){ ans.innerHTML='<div style="color:var(--faint);font-size:12.5px">종목 데이터를 불러오는 중이에요. 잠시 후 다시.</div>'; return; } if(!q)q=box._img?'이 차트 어때?':'지금 자리 어때?';
    if(box._img && typeof askVision==='function'){ ans.innerHTML='<div style="color:var(--faint);font-size:12.5px">🤖 AI가 차트 사진 읽는 중…</div>'; askVision(box._img,q,_taContext(r)).then(function(j){ if(j&&j.text){ ans.innerHTML=_visionHTML(j.text); } else { ans.innerHTML=(j&&j.error?_visionWarn(j.error):'')+answerChartHTML(r,q,{img:true}); } }).catch(function(){ ans.innerHTML=answerChartHTML(r,q,{img:true}); }); return; }
    ans.innerHTML='<div style="color:var(--faint);font-size:12.5px">분석 중…</div>'; setTimeout(function(){ try{ ans.innerHTML=answerChartHTML(r,q,{}); }catch(e){ ans.innerHTML='<div style="color:var(--faint);font-size:12.5px">분석에 실패했어요. 다시 시도해 주세요.</div>'; } },40); }
  box.querySelector('.askGo').onclick=function(){ run(); };
  inp.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); run(); } });
  box.querySelectorAll('.askChip').forEach(function(b){ b.onclick=function(){ inp.value=b.textContent; run(b.textContent); }; });
}
window.mountAskBox=mountAskBox;
/* ── 메인(홈) 차트 분석 도우미 — 종목 입력/사진 첨부해서 홈에서 바로 분석 ── */
function _homeAskHTML(scope){ var ph=scope==='coin'?'코인 심볼 (예: BTC · ETH · SOL · 1000PEPE)':'종목명·코드 (예: 삼성전자 · 005930 · AAPL · TSLA)';
  var TFS=scope==='coin'?[['1h','1시간'],['5m','5분'],['15m','15분'],['4h','4시간'],['1d','일봉']]:[['D','일봉'],['5','5분'],['15','15분'],['30','30분'],['60','60분']];
  var tfRow='<div class="haTfs" style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:9px"><span style="font-size:11.5px;color:var(--faint);font-weight:700">봉</span>'+TFS.map(function(t,i){var on=i===0;return '<button class="haTf'+(on?' on':'')+'" data-tf="'+t[0]+'" data-lab="'+t[1]+'" style="background:'+(on?'var(--gold,#e0a83e)':'transparent')+';color:'+(on?'#1a1400':'var(--sub)')+';border:1px solid var(--line2);border-radius:16px;padding:4px 12px;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">'+t[1]+'</button>';}).join('')+'<span style="font-size:11.5px;color:var(--faint);font-weight:700;margin-left:6px">내 평단</span><input class="haAvg" inputmode="decimal" placeholder="선택·기억됨" title="내 평균단가 — 한 번 넣으면 이 종목에 자동 반영·동기화" style="width:110px;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:16px;padding:4px 11px;color:var(--ink,#e8ecf3);font-family:inherit;font-size:12px;outline:none"></div>';
  return '<div class="card" style="margin-bottom:16px"><div class="ch"><h2>차트 분석 도우미 <span style="font-weight:600;color:var(--faint);font-size:12px">종목 입력 · 사진 첨부 · 교육용 TA</span></h2></div>'
  +'<div class="pad" style="padding-top:10px"><div class="askbox2">'
  +'<div style="display:flex;gap:7px;flex-wrap:wrap"><input class="haSym" placeholder="'+ph+'" style="flex:1;min-width:150px;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:10px 12px;color:var(--ink,#e8ecf3);font-family:inherit;font-size:13px;outline:none">'
  +'<div style="display:flex;gap:7px;flex:2;min-width:230px"><button class="haClip" title="차트 사진 첨부" style="flex:0 0 auto;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:9px 12px;color:var(--sub);font-size:15px;cursor:pointer">📎</button><input class="haFile" type="file" accept="image/*" style="display:none"><input class="haQ" placeholder="예) 이 차트 어때? · 평단 4만인데 뭘 봐야 해? · 손절은 어디?" style="flex:1;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:10px 12px;color:var(--ink,#e8ecf3);font-family:inherit;font-size:13px;outline:none"><button class="haGo" style="background:var(--gold,#e0a83e);color:#1a1400;border:none;border-radius:10px;padding:0 18px;font-family:inherit;font-weight:800;font-size:13px;cursor:pointer">분석</button></div></div>'
  +tfRow
  +'<div class="haPrev" style="display:none;margin-top:8px"></div>'
  +'<div class="haChips" style="display:flex;gap:7px;flex-wrap:wrap;margin-top:10px">'+['지금 자리 어때?','지지·저항 어디?','추세 어떤 상태?','진입 본다면?','손절 기준은?'].map(function(c){return '<button class="haChip" style="background:transparent;border:1px solid var(--line2);border-radius:20px;padding:6px 13px;color:var(--sub);font-family:inherit;font-size:12.5px;cursor:pointer">'+c+'</button>';}).join('')+'</div>'
  +'<div class="haAns" style="margin-top:12px;font-size:13.5px;color:var(--sub);line-height:1.65">종목/코인을 입력하고 질문하면, 그 차트의 <b>지지·저항·추세·RSI·거래량</b>을 자동으로 읽어 <b>교육용 브리핑</b>을 보여줘요. 사진(📎)만 넣어도 공통 체크리스트를 드려요. <b>매매 지시는 아니에요.</b></div>'
  +'</div></div></div>'; }
function _homeStockItem(raw){ raw=(raw||'').trim(); if(!raw)return null; var t=raw.toLowerCase(); var pool=((typeof RADAR!=='undefined'&&RADAR)?RADAR:[]).concat((typeof ALLSTK!=='undefined'&&ALLSTK)?ALLSTK:((typeof STK!=='undefined'&&STK)?STK:[]));
  var ex=pool.find(function(s){return (s.c||'').toLowerCase()===t||(s.n||'').toLowerCase()===t;}); if(ex)return ex;
  var lm=(typeof _stkMatches==='function'&&_STKLIST)?_stkMatches(raw,1)[0]:null; if(lm&&lm.rank<=1)return {c:lm.c,n:lm.n,mk:lm.mk,ccy:_isKRCode(lm.c)?'KRW':'USD'};
  if(_isKRCode(raw.toUpperCase()))return {c:raw.toUpperCase(),n:raw,ccy:'KRW',mk:'KR'};
  var part=pool.find(function(s){return (s.n||'').toLowerCase().indexOf(t)>=0||(s.c||'').toLowerCase().indexOf(t)>=0;}); if(part)return part;
  if(/^[A-Za-z][A-Za-z.\-]{0,5}$/.test(raw))return {c:raw.toUpperCase(),n:raw.toUpperCase(),ccy:'USD',mk:'NAS'}; return null; }
function homeResolve(scope,s,tf,lab){ if(scope==='coin'){ var sym=(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/USDT$/,''); if(!sym)return Promise.resolve(null); var F='https://fapi.binance.com/fapi/v1/'; var itv=tf||'1h';
    return Promise.all([ fetch(F+'klines?symbol='+sym+'USDT&interval='+itv+'&limit=200').then(function(r){return r.json();}).catch(function(){return null;}), fetch(F+'ticker/24hr?symbol='+sym+'USDT').then(function(r){return r.json();}).catch(function(){return null;}) ]).then(function(a){ var kl=a[0],tk=a[1]; if(!Array.isArray(kl)||!kl.length)return null; var candles=kl.map(function(k){return [k[0],+k[1],+k[2],+k[3],+k[4],+k[5]];}); var px=(tk&&tk.lastPrice)?+tk.lastPrice:candles[candles.length-1][4]; var ch=(tk&&tk.priceChangePercent!=null)?+tk.priceChangePercent:0; return {c:sym,n:sym,mk:'COIN',ccy:'USD',px:px,ch:ch,_candles:candles,_tf:itv,_tfLabel:lab||''}; }); }
  var stf0=tf||'D';
  function _finishStock(it){ if(!it)return null; if(typeof proxyJson!=='function')return null; var isUS=((it.ccy||'').toUpperCase()==='USD'); var stf=stf0; var base='mkt='+(isUS?'US':'KR')+'&code='+encodeURIComponent(it.c)+(isUS?('&exch='+(typeof usExch==='function'?usExch(it.mk):'NAS')):'');
    return proxyJson('/candles?'+base+'&tf='+stf+'&limit=200').then(function(j){ if(!j||!j.candles||j.candles.length<2)return {__nodata:true,n:it.n||it.c,tf:stf,mk:it.mk}; var cs=j.candles,n=cs.length,px=+cs[n-1][4],prev=+cs[n-2][4]; return {c:it.c,n:it.n||it.c,mk:it.mk,ccy:isUS?'USD':'KRW',px:px,ch:prev?((px-prev)/prev*100):0,_candles:cs,_tf:stf,_tfLabel:lab||''}; }).catch(function(){return {__nodata:true,n:it.n||it.c,tf:stf,mk:it.mk};}); }
  var it=_homeStockItem(s); if(it)return Promise.resolve(_finishStock(it));
  // 로컬 풀에 없는 국내 소형주 — 이름→코드 검색(Naver 프록시)
  if(/[가-힣]/.test(s||'')&&typeof proxyJson==='function'){ return proxyJson('/ksearch?q='+encodeURIComponent((s||'').trim())).then(function(j){ var m=(j&&j.items&&j.items[0])||null; if(!m)return null; return _finishStock({c:m.code,n:m.name,mk:m.market||'KR',ccy:'KRW'}); }).catch(function(){return null;}); }
  return Promise.resolve(null); }
function mountHomeAsk(sel,scope){ var host=document.querySelector(sel); if(!host)return; if(!host._filled){ host.innerHTML=_homeAskHTML(scope); host._filled=true; }
  var box=host.querySelector('.askbox2'); if(!box||box._wired)return; box._wired=true;
  var sym=box.querySelector('.haSym'), q=box.querySelector('.haQ'), ans=box.querySelector('.haAns'), clip=box.querySelector('.haClip'), file=box.querySelector('.haFile'), prev=box.querySelector('.haPrev'), avgEl=box.querySelector('.haAvg');
  function _typedAvg(){ return parseFloat((((avgEl&&avgEl.value)||'')+'').replace(/[,\s]/g,''))||0; }
  function _costOpts(r){ var key=((r&&r.c)||sym.value||'').toUpperCase(); var ta=_typedAvg(); if(ta>0){ if(typeof _setHolding==='function')_setHolding(key,ta); return {cost:ta,costMine:true}; } var h=(typeof _getHolding==='function')?_getHolding(key):null; if(h&&h.avg>0){ if(avgEl&&!avgEl.value)avgEl.value=h.avg; return {cost:h.avg,costMine:true}; } return {}; }
  if(clip&&file){ clip.onclick=function(){file.click();};
    file.onchange=function(){ var f=file.files&&file.files[0]; if(!f)return; if(!/^image\//.test(f.type||'')){prev.style.display='block';prev.innerHTML='<span style="color:var(--faint);font-size:12px">이미지 파일만 첨부할 수 있어요.</span>';return;} if(f.size>8e6){prev.style.display='block';prev.innerHTML='<span style="color:var(--faint);font-size:12px">이미지가 너무 커요(8MB 이하).</span>';return;} var rd=new FileReader(); rd.onload=function(){ box._img=rd.result; prev.style.display='block'; prev.innerHTML='<div style="display:inline-flex;align-items:center;gap:8px;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:6px 8px"><img src="'+rd.result+'" style="height:44px;border-radius:6px;display:block"><span style="font-size:11.5px;color:var(--sub)">차트 사진 첨부됨 · 물어보면 함께 분석</span><button class="haImgX" style="background:none;border:none;color:var(--faint);font-size:15px;cursor:pointer;padding:0 2px">✕</button></div>'; var x=prev.querySelector('.haImgX'); if(x)x.onclick=function(){box._img=null;file.value='';prev.style.display='none';prev.innerHTML='';}; }; rd.readAsDataURL(f); }; }
  function run(qq){ qq=(qq||q.value||'').trim(); var s=(sym.value||'').trim();
    var fallCcy=scope==='coin'?'USD':'KRW';
    if(box._img && typeof askVision==='function'){ ans.innerHTML='<span style="color:var(--faint)">🤖 AI가 차트 사진 읽는 중…</span>';
      var go=function(ctx){ askVision(box._img, qq||'이 차트 어때?', ctx).then(function(j){ if(j&&j.text){ ans.innerHTML=_visionHTML(j.text); } else { ans.innerHTML=(j&&j.error?_visionWarn(j.error):'')+answerChartHTML({n:'',ccy:fallCcy}, qq||'이 차트 어때?', {img:true}); } }).catch(function(){ ans.innerHTML=answerChartHTML({n:'',ccy:fallCcy}, qq||'이 차트 어때?', {img:true}); }); };
      if(s){ homeResolve(scope,s,box._tf,box._tfLabel).then(function(r){ var co=_costOpts(r); var ctx=(r?_taContext(r):''); if(co.cost)ctx+=(ctx?' · ':'')+'내 평단 '+co.cost; go(ctx); }).catch(function(){ go(''); }); } else go(''); return; }
    if(!s){ ans.innerHTML='<span style="color:var(--faint)">종목/코인을 입력하거나 사진(📎)을 첨부해 주세요.</span>'; return; }
    ans.innerHTML='<span style="color:var(--faint)">'+((typeof esc==='function')?esc(s):s)+' · '+((box._tfLabel||'')||'')+' 분석 중…</span>';
    homeResolve(scope,s,box._tf,box._tfLabel).then(function(r){ if(!r){ ans.innerHTML='<span style="color:var(--faint)">‘'+((typeof esc==='function')?esc(s):s)+'’를 찾지 못했어요. '+(scope==='coin'?'심볼(예: BTC, SOL)로':'코드(예: 005930)나 정확한 종목명으로')+' 다시 시도해 주세요.</span>'; return; } if(r.__nodata){ var _min=r.tf&&['1m','5m','15m','30m','1h','4h','1','3','5','10','15','30','60'].indexOf(r.tf)>=0; ans.innerHTML='<span style="color:var(--faint)"><b>'+((typeof esc==='function')?esc(r.n):r.n)+'</b> · '+(box._tfLabel||r.tf)+'봉 데이터가 없어요.'+((_min&&r.mk!=='COIN')?' 국내·해외 <b>분봉</b>은 <b>장중·당일 위주</b>라, <b>일봉</b>으로 보거나 장중(09:00~15:30)에 다시 시도해 주세요.':' 잠시 후 다시 시도해 주세요.')+'</span>'; return; } ans.innerHTML=answerChartHTML(r, qq||'지금 자리 어때?', _costOpts(r)); if(typeof _appendFollowup==='function')_appendFollowup(ans,box,r); }).catch(function(){ ans.innerHTML='<span style="color:var(--faint)">데이터를 불러오지 못했어요. 잠시 후 다시.</span>'; }); }
  box._tf=(scope==='coin')?'1h':'D'; var _tfOn=box.querySelector('.haTf.on'); box._tfLabel=_tfOn?_tfOn.dataset.lab:'';
  var _tfBtns=box.querySelectorAll('.haTf');
  _tfBtns.forEach(function(b){ b.onclick=function(){ _tfBtns.forEach(function(x){ x.classList.remove('on'); x.style.background='transparent'; x.style.color='var(--sub)'; }); b.classList.add('on'); b.style.background='var(--gold,#e0a83e)'; b.style.color='#1a1400'; box._tf=b.dataset.tf; box._tfLabel=b.dataset.lab; if((sym.value||'').trim()||box._img)run(); }; });
  box.querySelector('.haGo').onclick=function(){ run(); };
  if(avgEl){ avgEl.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); run(); } }); avgEl.addEventListener('change',function(){ if((sym.value||'').trim())run(); }); }
  sym.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); run(); } });
  q.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); run(); } });
  box.querySelectorAll('.haChip').forEach(function(b){ b.onclick=function(){ q.value=b.textContent; run(b.textContent); }; });
}
window.mountHomeAsk=mountHomeAsk;
try{ mountHomeAsk('#aiAsk','stock'); }catch(e){}
/* ── 📡 관심종목 방향 스캔 (관심종목들 방향 관점 한눈에) ── */
function mountScan(host,scope){ if(!host||host.querySelector('.scGo'))return; var TFS=scope==='coin'?[['1h','1시간'],['15m','15분'],['4h','4시간'],['1d','일봉']]:[['D','일봉'],['15','15분'],['60','60분']];
  var wrap=document.createElement('div'); wrap.className='card'; wrap.style.marginBottom='14px';
  wrap.innerHTML='<div class="ch"><h2>방향 스캔 <span style="font-weight:600;color:var(--faint);font-size:12px">관심종목 방향 관점 한눈에 · 교육용</span></h2></div>'
    +'<div class="pad" style="padding-top:10px"><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px"><span style="font-size:11.5px;color:var(--faint);font-weight:700">봉</span>'+TFS.map(function(t,i){return '<button class="scTf'+(i===0?' on':'')+'" data-tf="'+t[0]+'" style="background:'+(i===0?'var(--gold,#e0a83e)':'transparent')+';color:'+(i===0?'#1a1400':'var(--sub)')+';border:1px solid var(--line2);border-radius:16px;padding:4px 12px;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">'+t[1]+'</button>';}).join('')+'<button class="scGo" style="margin-left:auto;background:var(--gold,#e0a83e);color:#1a1400;border:none;border-radius:10px;padding:6px 18px;font-family:inherit;font-weight:800;font-size:12.5px;cursor:pointer">스캔</button></div><div class="scRes" style="font-size:12.5px;color:var(--sub)">‘스캔’을 누르면 관심종목의 <b>방향 관점</b>을 한 번에 계산해요.</div></div>';
  var anchor=host.querySelector('.sec-sub'); if(anchor&&anchor.parentNode===host){ host.insertBefore(wrap,anchor.nextSibling); } else { host.insertBefore(wrap,host.firstChild); }
  var tf=TFS[0][0], tfBtns=wrap.querySelectorAll('.scTf');
  tfBtns.forEach(function(b){ b.onclick=function(){ tfBtns.forEach(function(x){x.classList.remove('on');x.style.background='transparent';x.style.color='var(--sub)';}); b.classList.add('on');b.style.background='var(--gold,#e0a83e)';b.style.color='#1a1400'; tf=b.dataset.tf; }; });
  var res=wrap.querySelector('.scRes'); wrap.querySelector('.scGo').onclick=function(){ runScan(scope,tf,res); };
}
function runScan(scope,tf,res){ var list=scope==='coin'?((typeof _coinFav==='function')?_coinFav():[]):((typeof WATCH!=='undefined'&&WATCH)?WATCH.slice():[]);
  if(!list.length){ res.innerHTML='<span style="color:var(--faint)">관심종목이 없어요. 목록·상세·RADAR에서 ☆(코인은 ★)로 담아보세요.</span>'; return; }
  list=list.slice(0,24); res.innerHTML='<span style="color:var(--faint)">'+list.length+'종목 스캔 중…</span>';
  function chunk(a,n){var o=[];for(var k=0;k<a.length;k+=n)o.push(a.slice(k,k+n));return o;} var chunks=chunk(list,6), done=[];
  (function next(ci){ if(ci>=chunks.length){ render(); return; }
    Promise.all(chunks[ci].map(function(sym){ return homeResolve(scope,sym,tf,'').then(function(r){ if(!r||r.__nodata||!r._candles)return {sym:sym,err:1}; var t=_taRead(r); if(!t)return {sym:sym,err:1}; return {sym:(r.n||sym),t:t,b:_biasOf(t),px:t.px,ccy:r.ccy}; }).catch(function(){return {sym:sym,err:1};}); }))
    .then(function(rc){ done=done.concat(rc); res.innerHTML='<span style="color:var(--faint)">'+done.length+'/'+list.length+' 스캔…</span>'; next(ci+1); }); })(0);
  function render(){ var ok=done.filter(function(x){return !x.err&&x.b;}); ok.sort(function(a,b){return b.b.score-a.b.score;}); var P=function(v,ccy){return fmtP(v,ccy);};
    var head='<div style="display:flex;font-size:11px;color:var(--faint);font-weight:700;padding:5px 9px;gap:8px"><span style="flex:1">종목</span><span style="width:72px;text-align:center">방향 관점</span><span style="width:52px;text-align:right">추세</span><span style="width:40px;text-align:right">RSI</span><span style="width:66px;text-align:right">현재가</span></div>';
    var rows=ok.map(function(x){ return '<div style="display:flex;align-items:center;gap:8px;padding:8px 9px;border-top:1px solid var(--line2)"><span style="flex:1;font-weight:700;font-size:13px">'+esc(x.sym)+'</span><span class="'+x.b.cls+'" style="width:72px;text-align:center;font-weight:800;font-size:12.5px">'+x.b.label+'</span><span class="'+(x.t.trend==='우상향'?'up':x.t.trend==='우하향'?'down':'')+'" style="width:52px;text-align:right;font-size:12px">'+x.t.trend+'</span><span style="width:40px;text-align:right;font-size:12px">'+(x.t.rsi!=null?x.t.rsi.toFixed(0):'—')+'</span><span style="width:66px;text-align:right;font-weight:700;font-size:12px">'+P(x.px,x.ccy)+'</span></div>'; }).join('');
    var nUp=ok.filter(function(x){return x.b.cls==='up';}).length, nDn=ok.filter(function(x){return x.b.cls==='down';}).length, errs=done.filter(function(x){return x.err;}).length;
    res.innerHTML='<div style="font-size:12px;color:var(--sub);margin-bottom:6px">매수 우호 <b class="up">'+nUp+'</b> · 중립 <b>'+(ok.length-nUp-nDn)+'</b> · 조정 주의 <b class="down">'+nDn+'</b> <span style="color:var(--faint)">(방향 관점순 정렬)</span></div><div style="border:1px solid var(--line2);border-radius:10px;overflow:hidden">'+head+rows+'</div>'+(errs?'<div style="font-size:11px;color:var(--faint);margin-top:6px">'+errs+'종목 데이터 없음(분봉·장마감 등)</div>':'')+'<div style="font-size:11px;color:var(--faint);margin-top:6px">📌 방향 관점 = 근거 종합 교육용 요약 · 매매 신호 아님</div>';
  }
}
window.mountScan=mountScan; window.runScan=runScan;
/* ── 💬 이어묻기 (분석 답변에 후속 대화, Gemini 텍스트) ── */
window.askText=function(q,ctx){ if(typeof PROXY==='undefined'||!PROXY)return Promise.reject(new Error('proxy')); return fetch(PROXY+'/vision',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({question:q||'',context:ctx||''})}).then(function(r){return r.json();}); };
function _appendFollowup(ansEl,box,r){ if(!ansEl||!r||!r._candles)return; box._fuR=r; box._fuThread=[];
  var wrap=document.createElement('div'); wrap.style.marginTop='10px';
  wrap.innerHTML='<div class="fuThread" style="display:flex;flex-direction:column;gap:8px;margin-bottom:8px"></div><div style="display:flex;gap:7px"><input class="fuIn" placeholder="💬 이어서 질문 (예: 그럼 손절은? · 왜 조정 주의야?)" style="flex:1;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:9px 12px;color:var(--ink,#e8ecf3);font-family:inherit;font-size:13px;outline:none"><button class="fuGo" style="background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px;padding:0 15px;color:var(--ink,#e8ecf3);font-family:inherit;font-weight:800;font-size:13px;cursor:pointer">보내기</button></div>';
  ansEl.appendChild(wrap);
  var thread=wrap.querySelector('.fuThread'), inp=wrap.querySelector('.fuIn'), go=wrap.querySelector('.fuGo');
  function bubble(role,html){ var d=document.createElement('div'); d.style.cssText='font-size:12.5px;line-height:1.6;padding:9px 12px;border-radius:10px;border:1px solid var(--line2);'+(role==='u'?'background:rgba(224,181,82,.10);align-self:flex-end;max-width:92%':'background:var(--panel2,#0f151f)'); d.innerHTML=html; thread.appendChild(d); return d; }
  function send(){ var q=(inp.value||'').trim(); if(!q)return; inp.value=''; bubble('u',(typeof esc==='function')?esc(q):q); var load=bubble('a','<span style="color:var(--faint)">…</span>');
    var base=(typeof _taContext==='function')?_taContext(box._fuR):''; var hist=box._fuThread.map(function(t){return (t.role==='u'?'Q: ':'A: ')+t.text;}).join('\n'); var ctx='교육용 TA 대화. '+base+(hist?('\n이전 대화:\n'+hist):'');
    box._fuThread.push({role:'u',text:q}); if(box._fuThread.length>8)box._fuThread=box._fuThread.slice(-8);
    askText(q,ctx).then(function(j){ if(j&&j.text){ load.innerHTML=((typeof esc==='function')?esc(j.text):j.text).replace(/\n/g,'<br>'); box._fuThread.push({role:'a',text:j.text}); } else { load.innerHTML='<span style="color:var(--faint)">'+((j&&j.error)?('답변 실패: '+((typeof esc==='function')?esc(j.error):j.error)):'답변을 받지 못했어요(잠시 후 다시)')+'</span>'; } }).catch(function(){ load.innerHTML='<span style="color:var(--faint)">연결 실패 — 잠시 후 다시</span>'; }); }
  go.onclick=send; inp.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); send(); } });
}
/* ── ❓ 첫 사용 가이드/도움말 ── */
window.openHelp=function(){ var bg=document.createElement('div'); bg.className='modal-bg';
  var S=function(icon,t,b){ return '<div style="padding:9px 0;border-top:1px solid var(--line2)"><div style="font-weight:800;font-size:13.5px">'+icon+' '+t+'</div><div style="font-size:12.5px;color:var(--sub);line-height:1.6;margin-top:3px">'+b+'</div></div>'; };
  bg.innerHTML='<div class="modal" style="max-width:480px;max-height:82vh;overflow:auto"><h3>❓ VANTOR 가이드</h3><div class="msub">교육용 분석 도구예요. <b>매수/매도 지시가 아니라</b> "왜·어디를 보나"를 스스로 판단하는 근거를 모아줘요.</div><div style="padding:2px 20px 8px">'
    +S('🤖','차트 분석 도우미','상단 <b>🤖 분석</b> 탭. 종목·코인 입력(또는 📎 차트 사진)+질문 → 방향 관점·지지/저항·과거 통계·신규진입/평단 관점. <b>내 평단</b> 넣으면 기억되고, 답 아래에서 <b>이어묻기</b>도 돼요.')
    +S('📡','방향 스캔','<b>관심</b> 화면 상단. 관심종목 전체의 <b>방향 관점</b>을 한 표에.')
    +S('📊','과거 통계(백테스트)','분석에 나오는 "이 조건 과거 N봉 뒤 승률" — 그럴듯한 신호도 <b>실제로 맞았는지</b> 정직하게 보여줘요.')
    +S('🔥','청산맵','코인 메뉴. 레버리지 청산가가 몰린 <b>자석 구간</b> 추정(휠 확대·슈퍼바이셀). 추정 모델이에요.')
    +S('📓','매매일지','코인 상세에서 진입 기록·복기 → <b>내 매매 패턴</b>(손절 습관·손익비·연속손실)을 자동 점검.')
    +S('☁️','기기 간 동기화','우상단 ☁️. 코드 하나로 여러 PC·폰에서 관심종목·일지·평단 공유(계정 불필요).')
    +'</div><div class="mfoot"><button class="mbtn pri" id="hlClose">시작하기</button></div></div>';
  document.body.appendChild(bg); function close(){bg.remove();} bg.addEventListener('click',function(e){if(e.target===bg)close();}); bg.querySelector('#hlClose').onclick=close;
  try{localStorage.setItem('aurSeenHelp','1');}catch(e){} };
/* ── 🧪 자가진단 (핵심 순수함수 회귀 테스트) — #selftest 또는 콘솔 _selftest() ── */
window._selftest=function(){ var out=[],ok=0,fail=0; function A(name,cond){ out.push((cond?'✓':'✗')+' '+name); cond?ok++:fail++; }
  var cs=[],px=100; for(var i=0;i<120;i++){ px+=Math.sin(i/9)*1.2+(i>60?0.35:-0.05); var o=px-0.4,h=px+0.9,l=px-0.9,c=px; cs.push([i*3600000,o,h,l,c,1000+i]); }
  var r={c:'TEST',n:'TEST',mk:'COIN',ccy:'USD',px:cs[cs.length-1][4],_candles:cs};
  var t=(typeof _taRead==='function')?_taRead(r):null;
  A('_taRead 반환', !!t);
  if(t){ A('추세 값 유효', ['우상향','우하향','횡보'].indexOf(t.trend)>=0); A('저항>지지', t.resAbove>t.supBelow); A('RSI 0~100', t.rsi==null||(t.rsi>=0&&t.rsi<=100)); A('레인지위치 0~100', t.pos>=0&&t.pos<=100); }
  var b=(typeof _biasOf==='function'&&t)?_biasOf(t):null; A('_biasOf 라벨', !!b&&['매수 우호','중립·관망','조정 주의'].indexOf(b.label)>=0);
  var st=(typeof _condStats==='function'&&t)?_condStats(r,t):null; A('_condStats 반환', !!st);
  A('_askCost 만원 파싱', (typeof _askCost==='function')&&_askCost('평단 4만',' USD')===40000);
  A('_askCost 없으면 null', (typeof _askCost==='function')&&_askCost('지금 어때','USD')===null);
  A('_homeStockItem 코드', (typeof _homeStockItem==='function')&&(_homeStockItem('005930')||{}).c==='005930');
  A('answerChartHTML 문자열', (typeof answerChartHTML==='function')&&typeof answerChartHTML(r,'지금 자리 어때?',{})==='string');
  A('fmtP 통화', (typeof fmtP==='function')&&fmtP(1234,'USD').indexOf('$')===0);
  var msg=out.join('\n')+'\n\n'+ok+' 통과 · '+fail+' 실패';
  try{console.log('%c[VANTOR 자가진단]\n'+msg, fail?'color:#f6465d':'color:#2ebd85');}catch(e){}
  return {ok:ok,fail:fail,details:out}; };
/* ── ☁️ 간단 동기화 (동기화 코드 · 계정/비번 없음) ── */
var _SYNC_URL=(typeof PROXY!=='undefined'&&PROXY?PROXY:'')+'/sync';
var _SYNC_KEYS=['aurWatch','aurScr','aurCmp','aurJournal','aurRisk','aurPfTarget','coinFav','coinAlerts','coinTrades','aurCards','aurtune','aurFont','aurFib','aurBrief','aurHideETF','aurtheme','coinLines','oxbal','oxlev','oxrisk','aurHoldings','aurDraw','coinChartType','coinChartLog','aurBriefBoard','huntTpSl','huntLog','huntHook','huntResetAt','huntLev','huntW','wcPaste'];
/* 내 보유(평단) 저장 — 종목별 평단, 동기화됨 */
function _holdings(){ try{return JSON.parse(localStorage.getItem('aurHoldings')||'{}')||{};}catch(e){return {};} }
function _getHolding(key){ if(!key)return null; var h=_holdings()[String(key).toUpperCase()]; return (h&&h.avg>0)?h:null; }
function _setHolding(key,avg,qty){ if(!key||!(avg>0))return; try{ var m=_holdings(); m[String(key).toUpperCase()]={avg:+avg,qty:(qty>0?+qty:(m[String(key).toUpperCase()]||{}).qty||0),ts:Date.now()}; localStorage.setItem('aurHoldings',JSON.stringify(m)); }catch(e){} }
window._getHolding=_getHolding; window._setHolding=_setHolding;
function _syncCode(){ try{return localStorage.getItem('aurSyncCode')||'';}catch(e){return '';} }
function _syncCollect(){var d={};_SYNC_KEYS.forEach(function(k){var v=localStorage.getItem(k);if(v!=null)d[k]=v;});return {ver:2,ts:Date.now(),data:d};}
function _syncHash(b){return JSON.stringify(_SYNC_KEYS.map(function(k){return [k,b.data[k]==null?null:b.data[k]];}));}
// Full-content hashes for local change detection, not sampled characters.
function _syncSum(v){var s=JSON.stringify(v),a=2166136261,b=5381;for(var i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=(Math.imul(b,33)^s.charCodeAt(i))|0;}return (a>>>0).toString(36)+':'+(b>>>0).toString(36)+':'+s.length;}
var _syncLast='', _syncQueue=Promise.resolve(), _syncBusy=false, _syncBases={};
function _syncBase(code){if(!_syncBases[code]){try{_syncBases[code]=JSON.parse(localStorage.getItem('aurSyncBase:'+code)||'null');}catch(e){}if(!_syncBases[code])_syncBases[code]=_syncSnapshot(_syncCollect().data);}return _syncBases[code];}
function _syncSnapshot(d){var b={};_SYNC_KEYS.forEach(function(k){b[k]=_syncSum(d[k]==null?null:d[k]);});return b;}
function _syncRemember(code,d){_syncBases[code]=_syncSnapshot(d);try{localStorage.setItem('aurSyncBase:'+code,JSON.stringify(_syncBases[code]));}catch(e){}}
if(_syncCode())_syncBase(_syncCode());
async function _syncRequest(key,body){
  var controller=new AbortController(),timer=setTimeout(function(){controller.abort();},20000);
  try{var r=await fetch(_SYNC_URL+'?key='+encodeURIComponent(key),body===undefined?{signal:controller.signal,cache:'no-store'}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal:controller.signal});var j=await r.json();if(!r.ok||!j||!j.ok)throw new Error(j&&j.error||'동기화 서버 응답 오류');return j;}finally{clearTimeout(timer);}
}
function syncPull(code,cb){return _syncRequest(code||_syncCode()).then(function(j){if(cb)cb(j);return j;},function(e){var j={ok:false,error:e.message};if(cb)cb(j);return j;});}
async function _syncReadAll(code){
  var j=await _syncRequest(code);if(!j.found)return j;
  if(!j.data||!j.data.data)throw new Error('저장된 설정 형식 오류');
  var d=j.data.data, refs=d._chunks, groups=[];
  if(refs){
    if(!Array.isArray(refs)||refs.length>1000)throw new Error('설정 조각 목록 오류');
    for(var ref of refs){
      if(!ref||!new RegExp('^'+code+'-P[0-9a-f]{32}$').test(ref.key)||!/^[0-9a-f]{64}$/.test(ref.hash))throw new Error('설정 조각 주소 오류');
      var part=await _syncRequest(ref.key);
      if(!part.found||!part.data||await VantorSync.hash(part.data)!==ref.hash)throw new Error('설정 조각 누락 또는 손상 — 다시 시도해 주세요');
      groups.push(part.data.parts);
    }
  }else if(d._x){
    if(!Number.isInteger(d._x)||d._x<1||d._x>1000)throw new Error('설정 조각 개수 오류');
    for(var i=0;i<d._x;i++){var old=await _syncRequest(code+'-X'+i);if(!old.found||!old.data||!old.data.parts)throw new Error('기존 설정 조각 누락 — 원본 기기에서 다시 올려 주세요');groups.push(old.data.parts);}
  }
  j.data.data=VantorSync.assemble(d,groups);return j;
}
function syncPullAll(code,cb){return _syncReadAll(code||_syncCode()).then(function(j){if(cb)cb(j);return j;},function(e){var j={ok:false,partsBad:true,error:e.message};if(cb)cb(j);return j;});}
function _syncMergeSettings(code,remote){
  var base=_syncBase(code), d=remote.data||{};
  _SYNC_KEYS.forEach(function(k){if(['huntLog','huntTpSl','huntResetAt'].includes(k))return;var local=localStorage.getItem(k);if(d[k]!=null&&_syncSum(local)===base[k])localStorage.setItem(k,d[k]);});
}
function _syncRender(){_huntLogRender();if($('#huntList'))_huntList();_huntPosRender();_huntChartLines();_huntSyncInfo();}
async function _syncRun(code){
  if(!code)return null;_syncBusy=true;_huntSyncInfo();
  try{
    // Read ALL chunks before changing local data or replacing the remote manifest.
    var j=await _syncReadAll(code);if(code!==_syncCode())throw new Error('동기화 코드가 변경됐어요');
    var remote=j.found?j.data:{data:{}};_huntSI.pullErr=false;_huntSI.at=Date.now();
    _huntSI.rn=JSON.parse(remote.data.huntLog||'[]').filter(function(r){return r&&r.at>=_huntResetAt();}).length;
    _syncMergeSettings(code,remote);_huntMerge(remote);window._syncRemote=remote;_syncRender();
    var data=_syncCollect().data;
    if(remote.ver===2&&_syncHash({data:data})===_syncHash(remote)){_syncLast=_syncHash({data:data});_syncRemember(code,data);localStorage.removeItem('aurSyncErr');return {ok:true,ts:remote.ts};}
    var plan=await VantorSync.pack(code,data);
    window._syncDrop=plan.removed;window._syncParts=plan.parts;
    // Immutable chunks first, publish their manifest only after every write succeeds.
    for(var part of plan.parts)await _syncRequest(part.key,part.body);
    if(code!==_syncCode())throw new Error('동기화 코드가 변경됐어요');
    var saved=await _syncRequest(code,plan.blob);
    _syncLast=_syncHash({data:data});_syncRemember(code,data);
    localStorage.setItem('aurSyncTs',String(saved.ts||Date.now()));localStorage.removeItem('aurSyncErr');
    return saved;
  }catch(e){_syncLast='';localStorage.setItem('aurSyncErr',e.message||'연결 실패');return {ok:false,error:e.message};}
  finally{_syncBusy=false;_syncRender();}
}
function syncPush(cb){var code=_syncCode();_syncBase(code);var run=function(){return _syncRun(code);};var p=_syncQueue.then(run,run);_syncQueue=p.catch(function(){});return p.then(function(j){if(cb)cb(j);return j;});}
function syncApply(blob){if(!blob||!blob.data)return 0;var n=0;_SYNC_KEYS.forEach(function(k){if(blob.data[k]!=null){localStorage.setItem(k,blob.data[k]);n++;}});return n;}
function _newSyncCode(){var A='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';function seg(){var s='';for(var i=0;i<4;i++)s+=A[Math.floor(Math.random()*A.length)];return s;}return 'VANTOR-'+seg()+'-'+seg()+'-'+seg();}
// Closing a tab never writes an old snapshot. Unsent edits remain in localStorage.
setInterval(function(){if(_syncCode()&&!_syncBusy)_huntSync();},20000);
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible'&&_syncCode())_huntSync();});
window.addEventListener('online',function(){if(_syncCode())_huntSync();});
window.openSync=function(){ var code=_syncCode(); var bg=document.createElement('div'); bg.className='modal-bg';
  var ts=''; try{var t=+localStorage.getItem('aurSyncTs');if(t)ts=new Date(t).toLocaleString('ko-KR');}catch(e){}
  var inCss='flex:1;font-family:monospace;font-size:14px;background:var(--panel2);border:1px solid var(--line2);border-radius:8px;padding:10px 12px;color:var(--ink);outline:none';
  var body;
  if(code){ body='<div class="msub">이 기기는 아래 코드로 동기화 중이에요. <b style="color:var(--down)">코드를 아는 사람은 내 관심종목·일지에 접근할 수 있으니 남과 공유 금지.</b></div>'
    +'<div style="padding:0 20px"><div style="display:flex;gap:8px;align-items:center;margin:10px 0"><input id="syCode" readonly value="'+code+'" style="'+inCss+';font-weight:800;letter-spacing:1px"><button class="mbtn" id="syCopy">복사</button></div>'
    +(ts?'<div style="font-size:12px;color:var(--faint)">마지막 업로드 '+ts+'</div>':'')
    +'<div style="margin-top:14px;font-size:12.5px;color:var(--sub)">다른 기기에서 <b>같은 코드</b>를 입력하면 이 설정을 그대로 불러와요.</div>'
    +'<div style="display:flex;gap:8px;margin-top:8px"><input id="syIn" placeholder="다른 코드로 불러오기" style="'+inCss+'"><button class="mbtn" id="syLoad">불러오기</button></div></div>'; }
  else { body='<div class="msub">계정·비밀번호 없이 <b>코드 하나</b>로 여러 기기에서 관심종목·매매일지·설정을 공유해요.</div>'
    +'<div style="padding:0 20px"><button class="mbtn pri" id="syNew" style="width:100%;margin-bottom:12px">☁️ 동기화 코드 만들기</button>'
    +'<div style="font-size:12.5px;color:var(--sub);margin-bottom:6px">이미 코드가 있나요?</div>'
    +'<div style="display:flex;gap:8px"><input id="syIn" placeholder="예: VANTOR-ABCD-EFGH-JKLM" style="'+inCss+'"><button class="mbtn" id="syLoad">불러오기</button></div></div>'; }
  bg.innerHTML='<div class="modal" style="max-width:440px"><h3>☁️ 기기 간 동기화</h3>'+body+'<div id="syMsg" style="padding:8px 20px 2px;font-size:12px;color:var(--faint);min-height:16px"></div><div class="mfoot"><button class="mbtn" id="syClose">닫기</button></div></div>';
  document.body.appendChild(bg); function close(){bg.remove();}
  bg.addEventListener('click',function(e){if(e.target===bg)close();});
  var Q=function(s){return bg.querySelector(s);}; Q('#syClose').onclick=close;
  var msg=Q('#syMsg'); function say(t,c){msg.innerHTML=t;msg.style.color=c||'var(--faint)';}
  var cp=Q('#syCopy'); if(cp)cp.onclick=function(){ try{navigator.clipboard.writeText(code);say('복사됐어요 ✓','var(--up)');}catch(e){var i=Q('#syCode');i.select();try{document.execCommand('copy');}catch(_){}say('복사됨');} };
  var nw=Q('#syNew'); if(nw)nw.onclick=function(){ var c=_newSyncCode(); try{localStorage.setItem('aurSyncCode',c);}catch(e){} say('코드 생성 · 업로드 중…'); syncPush(function(j){ if(j&&j.ok){ close(); openSync(); } else say('업로드 실패: '+esc(j&&j.error||'잠시 후 다시 시도해 주세요'),'var(--down)'); }); };
  var ld=Q('#syLoad'); if(ld)ld.onclick=function(){ var c=(Q('#syIn').value||'').trim().toUpperCase(); if(!/^[A-Z0-9-]{8,64}$/.test(c)){say('코드 형식을 확인하세요','var(--down)');return;} say(c+' 불러오는 중…'); syncPullAll(c,function(j){ if(j&&j.ok&&j.found&&j.data){ var loc=_syncCollect(); var n=syncApply(j.data); _syncRemember(c,j.data.data); try{localStorage.setItem('aurSyncCode',c);}catch(e){} _huntMerge(loc); say(n+'개 항목 불러옴 · 새로고침…','var(--up)'); syncPush(function(saved){ if(saved&&saved.ok)setTimeout(function(){location.reload();},300);else say('받았지만 올리기 실패: '+esc(saved&&saved.error||'연결 실패')+' · 이 기기 기록은 보존돼요','var(--down)'); }); } else if(j&&j.ok&&!j.found){ say('그 코드에 저장된 데이터가 없어요','var(--down)'); } else { say('불러오기 실패: '+esc(j&&j.error||'코드를 확인하세요'),'var(--down)'); } }); };
};
/* 캔들 클릭 → 그 봉의 속(몸통·꼬리) 구조 + 해석. 최근 봉이면 5분봉 전환 버튼. */
function bigCandleSVG(o,h,l,c,ccy){
  var W=120,H=240,pad=20,cx=60,bw=44, rng=(h-l)||1;
  function y(v){ return pad+(h-v)/rng*(H-2*pad); }
  var up=c>=o, col=up?'var(--up)':'var(--down)';
  var bt=y(Math.max(o,c)), bb=y(Math.min(o,c));
  return '<svg width="120" height="240" viewBox="0 0 '+W+' '+H+'">'
    +'<line x1="'+cx+'" y1="'+y(h)+'" x2="'+cx+'" y2="'+y(l)+'" stroke="'+col+'" stroke-width="4" stroke-linecap="round"/>'
    +'<rect x="'+(cx-bw/2)+'" y="'+bt+'" width="'+bw+'" height="'+Math.max(bb-bt,3)+'" rx="4" fill="'+col+'"/>'
    +'<line x1="'+(cx+bw/2+6)+'" y1="'+y(o)+'" x2="112" y2="'+y(o)+'" stroke="var(--sub)" stroke-width="1" stroke-dasharray="3 2"/><text x="114" y="'+(y(o)+3)+'" font-size="9" fill="var(--sub)">시</text>'
    +'<line x1="'+(cx+bw/2+6)+'" y1="'+y(c)+'" x2="112" y2="'+y(c)+'" stroke="'+col+'" stroke-width="1" stroke-dasharray="3 2"/><text x="114" y="'+(y(c)+3)+'" font-size="9" fill="'+col+'">종</text>'
    +'<text x="'+cx+'" y="14" text-anchor="middle" font-size="9" fill="var(--sub)">고 '+fmtP(h,ccy)+'</text>'
    +'<text x="'+cx+'" y="236" text-anchor="middle" font-size="9" fill="var(--sub)">저 '+fmtP(l,ccy)+'</text></svg>';
}
function fmtP(v,ccy){ return ccy==='USD'?('$'+(+v).toLocaleString('en-US',{maximumFractionDigits:2})):Math.round(v).toLocaleString('en-US'); }
function showCandleDetail(idx){
  if(!CHART||!CHART.data[idx]) return; var d=CHART.data[idx], r=CHART.r, ccy=r.ccy;
  var o=d[0],h=d[1],l=d[2],c=d[3],v=d[4],ms=d[5];
  var rng=(h-l)||1, body=Math.abs(c-o), up=c>=o;
  var uw=h-Math.max(o,c), lw=Math.min(o,c)-l;
  var chg=idx>0?((c-CHART.data[idx-1][3])/CHART.data[idx-1][3]*100):0;
  var notes=[];
  if(body/rng>=0.7) notes.push(['📏', (up?'장대양봉':'장대음봉')+' — 몸통이 길어 '+(up?'매수':'매도')+'세가 강했던 봉']);
  else if(body/rng<0.15) notes.push(['⚖️','도지형 — 시가·종가가 붙어 매수·매도 힘이 팽팽했던 봉']);
  if(uw>body*1.2&&uw>lw) notes.push(['🔺','윗꼬리 김 — 위로 올렸다 밀렸다(고점 매도 압력)']);
  if(lw>body*1.2&&lw>uw) notes.push(['🔻','아랫꼬리 김 — 아래로 눌렀다 되산다(저점 매수 지지)']);
  notes.push([up?'📈':'📉', up?'양봉 — 종가가 시가보다 위(그 기간 순매수 우위)':'음봉 — 종가가 시가보다 아래(순매도 우위)']);
  var dt=ms?new Date(ms):null;
  var dlabel=dt?((CHART.tf==='1'||CHART.tf==='5')?(dt.getFullYear()+'.'+(dt.getMonth()+1)+'.'+dt.getDate()+' '+String(dt.getHours()).padStart(2,'0')+':'+String(dt.getMinutes()).padStart(2,'0')):(dt.getFullYear()+'.'+(dt.getMonth()+1)+'.'+dt.getDate())):'';
  var recent=(CHART.data.length-1-idx)<=1 && (CHART.tf==='D'); // 최근 일봉만 분봉 드릴 지원
  var bg=document.createElement('div'); bg.className='modal-bg';
  bg.innerHTML='<div class="modal" style="max-width:380px"><h3>🕯 캔들 속 보기</h3><div class="msub">'+dlabel+' · '+tfLabel(CHART.tf)+'</div>'
    +'<div style="display:flex;gap:16px;padding:6px 20px 12px">'
    +'<div style="flex:0 0 auto">'+bigCandleSVG(o,h,l,c,ccy)+'</div>'
    +'<div style="flex:1;font-size:12.5px;line-height:1.9;align-self:center">'
      +'<div style="display:flex;justify-content:space-between"><span style="color:var(--sub)">시가</span><b>'+fmtP(o,ccy)+'</b></div>'
      +'<div style="display:flex;justify-content:space-between"><span style="color:var(--sub)">고가</span><b class="up">'+fmtP(h,ccy)+'</b></div>'
      +'<div style="display:flex;justify-content:space-between"><span style="color:var(--sub)">저가</span><b class="down">'+fmtP(l,ccy)+'</b></div>'
      +'<div style="display:flex;justify-content:space-between"><span style="color:var(--sub)">종가</span><b class="'+cls(chg)+'">'+fmtP(c,ccy)+' ('+(chg>=0?'+':'')+chg.toFixed(2)+'%)</b></div>'
      +'<div style="display:flex;justify-content:space-between"><span style="color:var(--sub)">거래량</span><b>'+(+v).toLocaleString('en-US')+'</b></div>'
    +'</div></div>'
    +'<div style="padding:0 20px 8px">'+notes.map(function(n){return '<div style="display:flex;gap:8px;padding:6px 0;border-top:1px solid var(--line2);font-size:12.5px"><span>'+n[0]+'</span><span style="color:var(--sub);line-height:1.5">'+n[1]+'</span></div>';}).join('')+'</div>'
    +'<div style="padding:2px 20px 10px;font-size:11px;color:var(--faint)">💡 하나의 봉은 그 기간 내내 위·아래로 오간 <b>줄다리기의 결과</b>예요. 몸통=최종 승부, 꼬리=밀렸다 돌아온 흔적. 속을 실제 캔들로 보려면 봉 단위를 낮춰보세요(1분·5분).</div>'
    +'<div class="mfoot">'+(recent?'<button class="mbtn" id="cdMin">📉 5분봉으로 속 보기</button>':'')+'<button class="mbtn pri" id="cdClose">닫기</button></div></div>';
  document.body.appendChild(bg);
  function close(){ bg.remove(); }
  bg.addEventListener('click',function(e){ if(e.target===bg)close(); });
  $('#cdClose',bg).onclick=close;
  var mn=$('#cdMin',bg); if(mn) mn.onclick=function(){ close(); var b=$$('#tfBar button').find(function(x){return x.dataset.tf==='5';}); if(b){$$('#tfBar button').forEach(function(x){x.classList.toggle('on',x===b);}); loadChartTF(r,'5');} };
}
/* ── 상세 화면 라이브 자동 갱신 (열어둔 동안 15초마다 가격·매수/매도세·투자자 갱신) ── */
var _detailTimer=null, _LIVE_MS=7000;
function stopDetailLive(){ if(_detailTimer){clearInterval(_detailTimer);_detailTimer=null;} }
function startDetailLive(r){
  stopDetailLive(); if(!PROXY) return;
  _detailTimer=setInterval(function(){
    if(!SEL||SEL.c!==r.c||!$('#v-stock')||!$('#v-stock').classList.contains('on')){ stopDetailLive(); return; }
    liveRefresh(r);
  },_LIVE_MS);
}
function liveRefresh(r){
  var isUS=r.ccy==='USD';
  var base='mkt='+(isUS?'US':'KR')+'&code='+encodeURIComponent(r.c)+(isUS?'&exch='+usExch(r.mk):'');
  // 가격·현재 봉 (툴팁 보는 중엔 차트 재렌더 스킵 → 크로스헤어 유지)
  proxyJson('/candles?'+base+'&tf='+_chartTF+'&limit=120').then(function(j){
    if(!SEL||SEL.c!==r.c||!j||!j.candles||j.candles.length<2) return;
    r._candles=j.candles; var n=j.candles.length, px=+j.candles[n-1][4], prev=+j.candles[n-2][4];
    if(px>0){ r.px=px; if(_chartTF==='D'&&prev>0)r._dayPrev=prev; if(r._dayPrev>0)r.ch=(px-r._dayPrev)/r._dayPrev*100; }
    var tip=$('#chartTip'); if(!tip||tip.style.display!=='block') drawStockChart($('#sChart'),r);
    var pe=$('#stkPx'); if(pe){ pe.className=cls(r.ch); pe.innerHTML=priceFmt(r,r.px)+' <span style="font-size:16px">'+arw(r.ch)+' '+pctTxt(r.ch)+'</span>'; }
    renderWhy(r);
    [$('#liveDot'),$('#liveDotChart')].forEach(function(lv){ if(lv) lv.style.opacity=lv.style.opacity==='0.35'?'1':'0.35'; }); // 깜빡여 갱신 표시
  });
  if(!isUS) proxyJson('/flow?'+base).then(function(j){
    if(!SEL||SEL.c!==r.c||!j) return;
    applyStockFlow(r,j);
  });
}
/* 차트 아래 매수/매도세 + 투자자 순매수(개인·기관·외국인) 패널 */
function renderPressureFlow(r){
  var el=$('#pressureFlow'); if(!el) return;
  var isUS=r.ccy==='USD';
  if(isUS){ el.innerHTML='<div style="font-size:11px;color:var(--faint);padding:12px 0;border-top:1px solid var(--line);margin-top:10px">미국 종목은 체결강도·투자자별 매매가 제공되지 않습니다 (호가·차트·시세는 실데이터).</div>'; return; }
  var f=r._flow||{strength:r.strength,bp:r.bidRatio}; // /flow 도착 전엔 RADAR 값으로
  var parts=[];
  var hasStr=hasNum(f.strength), hasBp=hasNum(f.bp);
  if(hasStr||hasBp){
    parts.push('<div style="font-size:12px;font-weight:800;margin:12px 0 4px;display:flex;align-items:center;gap:6px">⚡ 매수/매도세'
      +(PROXY?'<span id="liveDot" style="width:7px;height:7px;border-radius:50%;background:#16b364;opacity:1;transition:opacity .4s;box-shadow:0 0 5px #16b364"></span><span style="font-size:10px;color:var(--faint);font-weight:600">LIVE · 7초 갱신</span>':'')+'</div>');
    if(hasStr){ var st=f.strength, buyPct=Math.max(6,Math.min(94,Math.round(st/(st+100)*100)));
      parts.push('<div class="pfrow"><span style="width:60px;font-size:11px;color:var(--sub);font-weight:700">체결강도</span>'
        +'<div class="pfbar"><div style="width:'+buyPct+'%;background:var(--up)"></div><div style="flex:1;background:var(--down)"></div></div>'
        +'<span style="width:72px;text-align:right;font-weight:800;font-size:12px" class="'+(st>=100?'up':'down')+'">'+Math.round(st)+(f.approx?'*':'')+'</span></div>'); }
    if(hasBp){ parts.push('<div class="pfrow"><span style="width:60px;font-size:11px;color:var(--sub);font-weight:700">호가압력</span>'
        +'<div class="pfbar"><div style="width:'+f.bp+'%;background:var(--up)"></div><div style="flex:1;background:var(--down)"></div></div>'
        +'<span style="width:72px;text-align:right;font-weight:800;font-size:12px" class="'+(f.bp>=50?'up':'down')+'">매수 '+f.bp+'%</span></div>'); }
  }
  var inv=[['개인',f.retail],['외국인',f.foreign],['기관',f.inst]].filter(function(x){return hasNum(x[1]);});
  if(inv.length){
    var mx=Math.max.apply(null,inv.map(function(x){return Math.abs(x[1]);}))||1;
    var idt=uiFlowDate(f);
    parts.push('<div style="font-size:12px;font-weight:800;margin:14px 0 5px">🏦 투자자 순매수 <span style="color:var(--faint);font-weight:600">('+idt+'·주)</span></div>');
    inv.forEach(function(x){ var v=x[1], w=Math.round(Math.abs(v)/mx*49), pos=v>=0;
      parts.push('<div class="invbar"><span class="lbl">'+x[0]+'</span>'
        +'<div class="track"><div style="position:absolute;left:50%;top:0;width:1px;height:100%;background:var(--line)"></div>'
        +'<div class="fill" style="'+(pos?('left:50%;width:'+w+'%;background:var(--up)'):('right:50%;width:'+w+'%;background:var(--down)'))+'"></div></div>'
        +'<span style="width:96px;text-align:right;font-weight:700;font-size:12px" class="'+cls(v)+'">'+(v>=0?'+':'')+v.toLocaleString('en-US')+'</span></div>'); });
  }
  if(!parts.length){ el.innerHTML=PROXY?'<div style="font-size:11px;color:var(--faint);padding:10px 0">수급 데이터 불러오는 중…</div>':''; return; }
  el.innerHTML='<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:2px">'+parts.join('')+'</div>';
}
function scoredOf(code,opt){
  var r=RADAR.find(function(x){return x.c===code;}); if(r)return r;
  var s=(typeof ALLSTK!=='undefined'?ALLSTK:STK).find(function(x){return x.c===code;});
  if(s){ var sc=aureumScore(s); return Object.assign({},s,{score:sc.total,g:sc.groups,reasons:sc.reasons,grade:sc.grade,rank:'-',dRank:0}); }
  // 데모·RADAR에 없는 종목(티커 검색) → 스텁 생성. 실데이터는 enrichStock이 채운다.
  var isKR=_isKRCode(code); opt=opt||{};
  if(typeof _STKLIST!=='undefined'&&_STKLIST){ var _hit=_STKLIST.find(function(x){return x[0]===code;}); if(_hit){ if(!opt.n)opt.n=_hit[1]; if(!opt.mk&&_hit[2])opt.mk=_hit[2]; } } // 전체 종목 목록에서 이름
  return { c:code, n:opt.n||code, mk:opt.mk||(isKR?'KOSPI':'NASDAQ'), ccy:isKR?'KRW':'USD',
    px:0, ch:0, score:0, g:{trade:0,price:0,press:0,flow:0,trend:0}, gmax:{trade:35,price:30,press:25,flow:5,trend:5},
    reasons:[], grade:['조회 중','steady'], rank:'-', dRank:0,
    valPct:null,valInc:null,accel:null,rvol:null,openPct:null,highGap:null,momPct:null,
    strength:null,bidRatio:null,progPct:null,invest:null,breakout:null,cooling:false };
}
function priceFmt(r,v){ if(v==null)v=r.px; return r.ccy==='USD'?('$'+(+v).toLocaleString('en-US',{maximumFractionDigits:2})):won(v); }
function backToBrowse(){ stopDetailLive(); var _is=$('#idxstrip'); if(_is)_is.style.display=''; var _db=$('#demoban'); if(_db&&!useReal)_db.style.display=''; renderStockBrowse(); window.scrollTo(0,_stkScroll); }
window.backToBrowse=backToBrowse;
/* ═══════════ 종합 평점 v2 (안정성·고점 근접·이익 → 추천·중립·매수 금지) ═══════════
   공식은 score-core.js (백테스트로 고름). 국내 종목은 매일 장마감 채점 결과(feeds/stock-scores.json)를 쓰고,
   거기 없는 종목(ETF·미국 등)은 워커 일봉·지표로 같은 공식을 그날 기준표(bp)에 대어 그 자리에서 채점한다. */
var _VSC=null, _vscP=null;
function _loadVScores(){ if(_vscP)return _vscP; _vscP=fetch('feeds/stock-scores.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ _VSC=(j&&j.v===2)?j:null; return _VSC; }).catch(function(){ return null; }); return _vscP; }
var _VS_PARTS=(typeof VScore!=='undefined')?VScore.PARTS:[['안정성',60],['고점 근접',40]], _VS_PARTS_V2=[['안정성',40],['고점 근접',30],['이익',30]];
var _VS_PARTS_US=(typeof VScore!=='undefined'&&VScore.PARTS_US)?VScore.PARTS_US:[['모멘텀',67],['흑자',33]];
/* 미장 채점 (feeds/stock-scores-us.json, 미국 장마감 뒤 아침 7시 KST 갱신, 종목 키 = 티커) — 2026-10-10 미장 전용 공식 */
var _VSCU=null, _vscPU=null;
function _loadVScoresUS(){ if(_vscPU)return _vscPU; _vscPU=fetch('feeds/stock-scores-us.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ _VSCU=(j&&j.v===2)?j:null; return _VSCU; }).catch(function(){ return null; }); return _vscPU; }
function _vsPartsOf(us,pa){ return us?_VS_PARTS_US:(pa&&pa.length===3?_VS_PARTS_V2:_VS_PARTS); } // 12/29 v3 전환 전 자료(부분 3개)는 옛 이름으로
function _usd(v){ v=+v; return '$'+v.toLocaleString('en-US',{minimumFractionDigits:v<100?2:0,maximumFractionDigits:2}); }
var _VS_VC={'추천':'#2ebd85','중립':'#f0b90b','매수 금지':'#f6465d'};
function _vsDate(d){ d=String(d||''); return d.length===8?(+d.slice(4,6))+'/'+(+d.slice(6,8)):''; }
function _vsBadge(total,view,size){ var vc=_VS_VC[view]||'var(--faint)', s=size||74;
  return '<div style="width:'+s+'px;height:'+s+'px;border-radius:'+Math.round(s/4.5)+'px;border:'+(s>60?3:2)+'px solid '+vc+';display:flex;flex-direction:column;align-items:center;justify-content:center;flex:none"><b style="font-size:'+Math.round(s*0.37)+'px;line-height:1">'+total+'</b><span style="font-size:'+Math.max(9.5,Math.round(s*0.15))+'px;font-weight:800;color:'+vc+'">'+(view==='매수 금지'?'금지':view)+'</span></div>'; }
function _vsHTML(v,src,cut,us){
  var vc=_VS_VC[v.view]||'var(--faint)';
  var parts=_vsPartsOf(us,v.parts).map(function(p,i){ var x=v.parts[i]||0, w=Math.max(0,Math.min(100,x/p[1]*100));
    return '<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin:5px 0"><span style="width:58px;color:var(--sub)">'+p[0]+'</span>'
      +'<div style="flex:1;height:7px;background:var(--panel2);border-radius:4px;overflow:hidden"><div style="width:'+w.toFixed(0)+'%;height:100%;background:#4a9eff;border-radius:4px"></div></div>'
      +'<b style="width:52px;text-align:right">'+x+'<span style="color:var(--faint);font-weight:600">/'+p[1]+'</span></b></div>'; }).join('');
  var li=function(a,c,ic){ return (a||[]).map(function(t){ return '<div style="font-size:12.5px;line-height:1.7;color:var(--sub)"><span style="color:'+c+';font-weight:800">'+ic+'</span> '+esc(t)+'</div>'; }).join(''); };
  var why=li(v.good,'#2ebd85','＋')+li(v.bad,'#f6465d','－')
    +((v.ref&&v.ref.length)?'<div style="font-size:11.5px;line-height:1.7;color:var(--faint);margin-top:4px">참고(점수 미반영): '+v.ref.map(esc).join(' · ')+'</div>':'');
  var cutTxt=cut?('추천 '+cut.buy+'점↑ · 매수 금지 '+cut.ban+'점 미만 (그날 상위·하위 20%)'):'추천 상위 20% · 매수 금지 하위 20%';
  return '<div class="card" style="margin-top:14px"><div class="ch"><h2>종합 평점</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+src+'</span></div></div>'
    +'<div class="pad" style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-start">'
      +'<div style="display:flex;gap:12px;align-items:center;min-width:220px">'+_vsBadge(v.total,v.view)
        +'<div><div style="font-size:19px;font-weight:800;color:'+vc+'">'+v.view+'</div><div style="font-size:12px;color:var(--faint);margin-top:2px;max-width:210px">'+esc((VScore.VIEW_DESC||{})[v.view]||'')+'</div>'+(v.rank?'<div style="font-size:12px;color:var(--sub);margin-top:4px">전체 '+v.n.toLocaleString()+'종목 중 <b>'+v.rank.toLocaleString()+'위</b></div>':'')+'</div>'
      +'</div>'
      +'<div style="flex:1;min-width:220px">'+parts+'</div>'
      +'<div style="flex:1.3;min-width:240px">'+(why||'<div style="font-size:12.5px;color:var(--faint)">뚜렷한 특징이 없어요</div>')+'</div>'
    +'</div>'
    +(v.perSource?'<div class="ui-caution" style="padding:0 20px 10px">'+esc(v.perSource)+'</div>':'')
    +'<div style="font-size:11px;color:var(--faint);padding:0 20px 14px">'+(us?'미장 공식: 1년 모멘텀 67 · 흑자 33':'안정성 60 · 고점 근접 40')+' = 100점 (PER은 참고만) · '+cutTxt+' · 백테스트로 고른 공식 · 60일 보유 기준(추천 화면 \'검증 결과\') · 교육용 참고 지표이며 매매 신호가 아닙니다.</div></div>';
}
function renderVScore(r){
  var el=$('#vscore'); if(!el||typeof VScore==='undefined')return;
  var code=r.c, isUS=r.ccy==='USD';
  el.innerHTML='<div class="card" style="margin-top:14px"><div class="pad" style="font-size:12.5px;color:var(--faint)">🧭 종합 평점 계산 중…</div></div>';
  function still(){ var e=$('#vscore'); return e&&SEL&&SEL.c===code?e:null; }
  (isUS?_loadVScoresUS():_loadVScores()).then(function(j){
    var it=j&&j.items&&j.items[code];
    if(it){ var e=still(); if(!e)return;
      e.innerHTML=_vsHTML({total:it[0],view:it[1],rank:it[2],n:j.n,parts:it[3],good:it[4],bad:it[5],ref:it[8],perSource:'채점 PER은 네이버 증권 수집값입니다. 종목 정보 PER과 출처·산출 기준이 다를 수 있어요.'}, (isUS?'미국 ':'')+_vsDate(j.date)+' 장마감 기준', j.bp&&j.bp.cut, isUS); return; }
    if(!j||!j.bp||typeof proxyJson!=='function'){ var e0=still(); if(e0)e0.innerHTML=''; return; }
    var base='mkt='+(isUS?'US':'KR')+'&code='+encodeURIComponent(code)+(isUS?'&exch='+usExch(r.mk):'');
    Promise.all([ proxyJson('/candles?'+base+'&tf=D&limit=260').catch(function(){return null;}), proxyJson('/info?'+base).catch(function(){return null;}) ]).then(function(a){
      var e=still(); if(!e)return;
      var inf=a[1]||{}, f=VScore.features({candles:(a[0]&&a[0].candles)||[], per:inf.per||null, h52:inf.h52||null, l52:inf.l52||null}); // 미장 모멘텀은 일봉 251개 이상 필요
      var v=f&&VScore.score(f,j.bp);
      if(!v){ e.innerHTML='<div class="card" style="margin-top:14px"><div class="pad" style="font-size:12.5px;color:var(--faint)">🧭 종합 평점 — 일봉 자료가 부족해 계산하지 못했어요</div></div>'; return; }
      e.innerHTML=_vsHTML(v,'지금 시세로 계산 · '+(isUS?'미국':'국내')+' '+_vsDate(j.date)+' 기준표', j.bp.cut, isUS);
    });
  });
}
/* ═══════════ 추천 (종합 평점 순위) — 메뉴 '추천' + 홈 TOP 5 ═══════════ */
var _recoF={m:'KR',view:'추천',mk:'all',liq:true,sort:0,show:50};
var _RECO_SORTS=[['종합',-1],['안정성',0],['고점 근접',1]], _RECO_SORTS_US=[['종합',-1],['모멘텀',0],['흑자',1]];
var _US={}; // 미장 검증·성과 (feeds/*-us.json)
function _recoUS(){ return _recoF.m==='US'; }
function _recoSc(){ return _recoUS()?_VSCU:_VSC; }
var _BT=null, _BT60=null, _BTL60=null;
function _recoRows(j){ var L={}; if(j&&j.market!=='US')(_STKLIST||[]).forEach(function(x){ L[x[0]]=x; });
  return Object.keys((j&&j.items)||{}).map(function(c){ var it=j.items[c], l=L[c]||[];
    if(j.market==='US')l=[c,it[12]||c,it[13]||''];
    return {c:c,us:j.market==='US',n:l[1]||c,mk:l[2]||'',total:it[0],view:it[1],rank:it[2],parts:it[3],good:it[4]||[],bad:it[5]||[],tv:it[6],day:it[7],ref:it[8]||[]}; }); }
function _recoMini(parts,us){ return _vsPartsOf(us,parts).map(function(p,i){ var w=Math.max(0,Math.min(100,(parts[i]||0)/p[1]*100));
  return '<div title="'+p[0]+' '+parts[i]+'/'+p[1]+'" style="display:flex;align-items:center;gap:4px;font-size:10.5px;color:var(--faint)"><span style="width:48px">'+p[0]+'</span><div style="width:56px;height:5px;background:var(--panel2);border-radius:3px;overflow:hidden"><div style="width:'+w.toFixed(0)+'%;height:100%;background:#4a9eff"></div></div></div>'; }).join(''); }
/* 종목별 실제 성과 (feeds/track-codes.json — scripts/track.mjs eval, 2026-10-12) */
var _TCODES={KR:null,US:null};
function _tcLoad(us){ var k=us?'US':'KR'; if(_TCODES[k])return; _TCODES[k]='…'; _loadJ('feeds/track-codes'+(us?'-us':'')+'.json').then(function(j){ _TCODES[k]=j||{items:{}}; if(_recoUS()===us)renderReco(); }); }
function _tcOf(x){ var t=_TCODES[x.us?'US':'KR']; if(!t||!t.items)return null; var key=x.c;
  if(x.us&&_VSCU&&_VSCU.items&&_VSCU.items[x.c])key=_VSCU.items[x.c][14]||x.c; return t.items[key]||null; }
function _tcLine(x){ var t=_tcOf(x); if(!t)return '';
  if(t.r==null)return '<div style="font-size:11.5px;color:var(--faint);margin-top:2px">📈 '+_vsDate(t.s)+' 새로 추천 · 결과는 다음 거래일부터</div>';
  var ex=t.m==null?null:t.r-t.m, ok=ex!=null&&ex>0;
  return '<div style="font-size:11.5px;color:var(--sub);margin-top:2px">📈 '+_vsDate(t.s)+'부터 추천'+(t.now?'':' (지금은 빠짐)')+' · 그 뒤 <b class="'+(t.r>=0?'up':'down')+'">'+(t.r>=0?'+':'')+t.r.toFixed(2)+'%</b>'
    +(ex!=null?' (시장 대비 <b class="'+(ex>=0?'up':'down')+'">'+(ex>=0?'+':'')+ex.toFixed(2)+'%p</b>) <b style="color:'+(ok?'#2ebd85':'#f6465d')+'">'+(ok?'✓':'✗')+'</b>':'')+'</div>'; }
function _tcTable(x){ var t=_tcOf(x); if(!t||!t.h||!t.h.length)return '';
  var c=function(v){ return v==null?'<td style="color:var(--faint)">대기</td>':'<td><b class="'+(v>=0?'up':'down')+'">'+(v>=0?'+':'')+v.toFixed(2)+'%p</b> '+(v>0?'✓':'✗')+'</td>'; };
  return '<div style="margin:10px 4px 4px"><div style="font-size:12px;font-weight:800;margin-bottom:4px">📊 이 종목 추천일별 결과 <span style="font-weight:600;color:var(--faint);font-size:11px">다음 날 시가에 샀다고 보고, 같은 날 거래 활발 종목 평균 대비</span></div>'
    +'<div style="overflow-x:auto"><table style="width:100%;font-size:12px"><thead><tr><th class="l">추천일</th><th>1일 뒤</th><th>5일 뒤</th><th>20일 뒤</th></tr></thead><tbody>'
    +t.h.slice().reverse().map(function(r){ return '<tr><td class="l">'+_vsDate(r[0])+'</td>'+c(r[1])+c(r[2])+c(r[3])+'</tr>'; }).join('')+'</tbody></table></div></div>'; }
function _tcSummary(trk){ if(!trk||!trk.agg)return '';
  var Hs=[60,20,5,1].filter(function(H){ var g=trk.agg['h'+H]; return g&&g.n; }), P=function(v){ return v==null?'—':'<b class="'+(v>=0?'up':'down')+'">'+(v>=0?'+':'')+(v*100).toFixed(1)+'%p</b>'; }, R=function(v){ return v==null?'—':Math.round(v*100)+'%'; };
  var nx=[1,5,20,60].map(function(H){ var g=trk.agg['h'+H]; return g&&!g.n&&g.next?H+'일 첫 결과 '+_vsDate(g.next)+'경':null; }).filter(Boolean)[0];
  return '<div style="font-size:12.5px;margin:4px 0 8px;padding:9px 12px;border-radius:10px;border:1px solid var(--line2);background:var(--panel2);line-height:1.7">📈 <b>실제 성과</b> <span style="color:var(--faint);font-size:11px">('+_vsDate(trk.start)+'부터 기록 · 시장 평균 대비 · 적중 = 평균보다 나은 비율)</span><br>'
    +(Hs.length?Hs.map(function(H){ var g=trk.agg['h'+H]; return H+'일 — TOP10 '+P(g.top)+' (적중 '+R(g.hitT)+') · 추천 전체 '+P(g.buy)+' ('+R(g.hitB)+') · 매수 금지 '+P(g.ban)+' <span style="color:var(--faint);font-size:11px">'+g.n+'회</span>'; }).join('<br>'):'아직 결과 없음')
    +(nx?' <span style="color:var(--faint);font-size:11px">· '+nx+'</span>':'')+'</div>'; }
function _recoRow(x,i){ var vc=_VS_VC[x.view]||'var(--faint)';
  var hot=x.bad.filter(function(t){return t.indexOf('⚠ 과열')===0;})[0], bad0=x.bad.filter(function(t){return t!==hot;});
  var why=(x.view==='매수 금지'?bad0.concat(x.good):x.good.concat(bad0)).slice(0,2);
  var dy=x.day==null?'':'<span class="'+(x.day>=0?'up':'down')+'" style="font-size:12px;font-weight:700">'+(x.day>=0?'+':'')+x.day.toFixed(2)+'%</span>';
  return '<div onclick="_recoToggle(\''+x.c+'\')" style="display:flex;align-items:center;gap:12px;padding:10px 4px;border-top:1px solid var(--line2);cursor:pointer;flex-wrap:wrap">'
    +'<div style="width:26px;text-align:center;font-weight:800;color:var(--faint);font-size:13px">'+i+'</div>'+_vsBadge(x.total,x.view,48)
    +'<div style="flex:1;min-width:180px"><div style="font-weight:800;font-size:14.5px">'+esc(x.n)+' <span style="font-size:11px;color:var(--faint);font-weight:600">'+x.c+' · '+esc(x.mk)+'</span> '+dy+(hot?' <span title="'+esc(hot)+'" style="font-size:11px;font-weight:800;color:#f0b90b;border:1px solid #f0b90b;border-radius:6px;padding:1px 6px;margin-left:4px">⚠ 과열</span>':'')+'</div>'
      +'<div style="font-size:12px;color:var(--sub);margin-top:2px"><b style="color:'+vc+'">'+x.view+'</b>'+(why.length?' · '+why.map(esc).join(' · '):'')+'</div>'+(x.view==='매수 금지'?_banLine(x):_tcLine(x))+'</div>'
    +'<div style="display:flex;flex-direction:column;gap:2px">'+_recoMini(x.parts,x.us)+'</div><div style="color:var(--faint);font-size:12px">▾</div></div>'
    +'<div id="rx-'+x.c+'" style="display:none"></div>'; }
/* (12/29) 매수 금지 강화 — 위험 이유 칩 + 이 종목이 지난번 매수 금지였을 때 20일 뒤 결과 (track-codes.json bans) */
function _banRisks(x){ var r=[];
  x.bad.forEach(function(t){ if(t.indexOf('변동성 큼')===0)r.push(['📉',t]); else if(t.indexOf('52주 고점')===0)r.push(['⛰️',t.replace('52주 고점 대비 ','고점 대비 ')]); else if(t.indexOf('⚠ 과열')===0)r.push(['🔥','과열']); });
  x.ref.forEach(function(t){ if(t==='하락 추세')r.push(['↘️','하락 추세']); else if(t.indexOf('적자')===0)r.push(['🧾','적자']); else if(t==='외국인·기관 동반 순매도')r.push(['💸','외국인·기관 동반 순매도']); });
  if(!x.us&&x.tv!=null&&x.tv<10)r.push(['💧','거래 적음('+x.tv+'억)']);
  return r; }
function _banLine(x){ var r=_banRisks(x), t=_TCODES[x.us?'US':'KR'], b=t&&t.bans?t.bans[x.c]:null;
  var chips=r.map(function(z){ return '<span style="display:inline-block;font-size:11px;font-weight:700;color:#f6465d;border:1px solid rgba(246,70,93,.45);border-radius:6px;padding:0 6px;margin:2px 4px 0 0">'+z[0]+' '+esc(z[1])+'</span>'; }).join('');
  var hist=!b?'':'<div style="font-size:11.5px;color:var(--sub);margin-top:2px">🚫 최근 '+b.k+'일 매수 금지'+(b.s?' ('+_vsDate(b.s)+'부터 연속)':'')
    +(b.x!=null?' · 그때 샀다면 20일 뒤 시장 대비 <b class="'+(b.x>=0?'up':'down')+'">'+(b.x>=0?'+':'')+b.x.toFixed(1)+'%p</b> <span style="color:var(--faint)">('+b.nx+'번 중 '+Math.round(b.w*b.nx)+'번 시장보다 못함)</span>'+(b.x>0?' <b style="color:#f0b90b">· 이 종목엔 매수 금지가 안 맞았어요</b>':''):' · 20일 결과는 아직')+'</div>';
  return (chips?'<div style="margin-top:2px">'+chips+'</div>':'')+hist; }
function _banHead(trk){ var g=trk&&trk.agg&&trk.agg.h20; if(!g||!g.n)return '';
  var co=(trk.cohorts||[]).filter(function(c){ return c.h20&&!c.h20.pending; }), up=co.filter(function(c){ return c.h20.mkt>0.03; }), dn=co.filter(function(c){ return c.h20.mkt<-0.03; });
  var M=function(a){ var v=a.map(function(c){ return c.h20.ban; }).filter(function(v){ return v!=null; }); return v.length?v.reduce(function(p,q){return p+q;},0)/v.length:null; }, P=function(v){ return v==null?'—':'<b class="'+(v>=0?'up':'down')+'">'+(v>=0?'+':'')+(v*100).toFixed(1)+'%p</b>'; };
  var rg=_regimeOf(_MBK&&_MBK!=='…'?_MBK:null), rk=rg?rg.k:'side';
  var top=rk==='down'?'<div style="font-weight:800;color:#f6465d;margin-bottom:2px">📉 지금은 하락장 — 이 목록은 특히 피하세요. 흔들리는 종목이 하락장에서 더 크게 빠져요.</div>'
    :rk==='up'?'<div style="font-weight:800;color:var(--sub);margin-bottom:2px">📈 지금은 상승장 — 이 목록은 참고만 하세요. 상승장에선 매수 금지 종목이 오히려 더 오르기도 해요.</div>':'';
  return '<div style="font-size:12.5px;margin:6px 0 8px;padding:9px 12px;border-radius:10px;border:1px solid '+(rk==='down'?'#f6465d':'rgba(246,70,93,.45)')+';background:rgba(246,70,93,'+(rk==='down'?'.12':'.06')+');line-height:1.7">'+top+'🚫 <b>매수 금지 목록</b> — 전 종목 하위 20% 점수예요. 종목마다 <b>왜 위험한지</b>(빨간 칸)와 <b>지난번 매수 금지였을 때 실제 결과</b>를 같이 보여줘요.'
    +'<br>지금까지 실제 기록: 매수 금지 종목은 20일 뒤 시장 대비 평균 '+P(g.ban)+', 시장보다 못한 비율 '+Math.round((g.hitN||0)*100)+'% <span style="color:var(--faint);font-size:11px">('+g.n+'회)</span>'
    +(up.length&&dn.length?'<br>시장이 오른 때('+up.length+'회) '+P(M(up))+' · 떨어진 때('+dn.length+'회) '+P(M(dn))+' — <b>상승장에선 흔들리는 종목이 더 오르기도 해서</b> 매수 금지가 꼭 손해는 아니에요. 하락장에서 피해야 할 목록으로 보세요.':'')+'</div>'; }
/* 실제 성과 (feeds/track-summary.json — 매일 그날 추천을 기록하고 20·60거래일 뒤 실제 결과를 계산, scripts/track.mjs) */
var _TRK=null, _AUD=null;
function _trkHTML(t){ if(!t)return '';
  var D=function(d){ return d?_vsDate(d):'—'; }, P=function(x){ return x==null?'—':'<b class="'+(x>=0?'up':'down')+'">'+(x>=0?'+':'')+(x*100).toFixed(2)+'%p</b>'; }, R=function(x){ return x==null?'—':Math.round(x*100)+'%'; };
  var PR=function(x,h){ return x==null?'—':P(x)+' <span style="color:var(--faint);font-size:11px">'+R(h)+'</span>'; };
  var row=function(H){ var a=t.agg['h'+H]||{}, lab=H+'일'+(H<20?' <span style="color:var(--faint);font-size:10.5px">참고</span>':'');
    return a.n?('<tr><td class="l">'+lab+' <span style="color:var(--faint);font-size:11px">'+a.n+'회</span></td><td>'+PR(a.top,a.hitT)+'</td><td>'+PR(a.buy,a.hitB)+'</td><td>'+PR(a.ban,a.hitN)+'</td><td>'+(H<20?'—':(a.lvRet==null?'—':((a.lvRet>=0?'+':'')+(a.lvRet*100).toFixed(2)+'%'))+' · 손절 '+R(a.lvStop))+'</td></tr>')
    :('<tr><td class="l">'+lab+'</td><td colspan="4" style="color:var(--faint);text-align:left">아직 결과 없음 · 첫 결과 '+D(a.next)+'경</td></tr>'); };
  var recentOf=function(H){ return (t.cohorts||[]).filter(function(c){ return c['h'+H]&&!c['h'+H].pending; }).slice(-8).reverse().map(function(c){ var h=c['h'+H]; return '<tr><td class="l">'+D(c.d)+' → '+D(h.end)+'</td><td>'+PR(h.top,h.hitT)+'</td><td>'+PR(h.buy,h.hitB)+'</td><td>'+PR(h.ban,h.hitN)+'</td><td>'+(h.mkt==null?'—':((h.mkt>=0?'+':'')+(h.mkt*100).toFixed(1)+'%'))+'</td></tr>'; }).join(''); };
  var rH=[20,5,1].filter(function(H){ return recentOf(H); })[0], recent=rH?recentOf(rH):'';
  return '<div class="card" style="margin-top:14px"><div class="ch"><h2>실제 성과 (기록)</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+D(t.start)+'부터 '+t.days+'일 기록 · '+esc(t.updated)+' 갱신</span></div></div>'
    +'<div class="pad" style="padding-top:6px;font-size:12.5px;color:var(--sub);line-height:1.65">백테스트가 아니라 <b>그날 실제로 낸 추천</b>의 결과예요. 다음 날 시가에 샀다고 보고 1·5·20·60거래일 뒤 결과를 같은 날 거래 활발 종목 평균과 비교해요. 작은 숫자는 <b>적중</b> — 평균보다 나은(매수 금지는 못한) 종목 비율이에요. 공식은 60일 보유 기준이라 1·5일은 참고용이에요. 기록은 나중에 고치지 않아요.'
    +'<div style="overflow-x:auto;margin-top:8px"><table style="width:100%;font-size:12.5px"><thead><tr><th class="l">보유</th><th>TOP 10</th><th>추천 전체</th><th>매수 금지</th><th>매수·손절 규칙 (추천)</th></tr></thead><tbody>'+row(60)+row(20)+row(5)+row(1)+'</tbody></table></div>'
    +(recent?'<div style="font-size:12px;font-weight:800;margin-top:10px">최근 '+rH+'일 결과</div><div style="overflow-x:auto"><table style="width:100%;font-size:12px"><thead><tr><th class="l">추천일 → 결과일</th><th>TOP 10</th><th>추천</th><th>매수 금지</th><th>시장</th></tr></thead><tbody>'+recent+'</tbody></table></div>':'')
    +'</div></div>'; }
/* (12/29) 옛 공식 vs 지금 공식 — track.mjs 가 날마다 두 공식의 TOP 20 을 같이 기록하고 같은 방식으로 채점 (cohorts[].hH.fc, agg.hH.fc) */
function _fcHTML(t){ if(!t||!t.agg)return ''; var Hs=[20,5,1].filter(function(H){ var g=t.agg['h'+H]; return g&&g.fc&&g.fc.n; }); if(!Hs.length)return '';
  var P=function(x){ return x==null?'—':'<b class="'+(x>=0?'up':'down')+'">'+(x>=0?'+':'')+(x*100).toFixed(2)+'%p</b>'; };
  var row=function(H){ var f=t.agg['h'+H].fc, d=f.v3-f.v2; return '<tr><td class="l">'+H+'일 <span style="color:var(--faint);font-size:11px">'+f.n+'회</span></td><td>'+P(f.v2)+'</td><td>'+P(f.v3)+'</td><td>'+P(d)+'</td><td>'+Math.round(f.win*100)+'%</td></tr>'; };
  var rec=(t.cohorts||[]).filter(function(c){ return c.h20&&!c.h20.pending&&c.h20.fc&&c.h20.fc.v2!=null; }).slice(-8).reverse().map(function(c){ var f=c.h20.fc;
    return '<tr><td class="l">'+_vsDate(c.d)+' → '+_vsDate(c.h20.end)+'</td><td>'+P(f.v2)+'</td><td>'+P(f.v3)+'</td><td>'+(c.h20.mkt==null?'—':((c.h20.mkt>=0?'+':'')+(c.h20.mkt*100).toFixed(1)+'%'))+'</td><td>'+(f.v3>f.v2?'지금 공식':'옛 공식')+'</td></tr>'; }).join('');
  var g=t.agg.h20&&t.agg.h20.fc;
  return '<div class="card" style="margin-top:14px"><div class="ch"><h2>⚖️ 옛 공식 vs 지금 공식</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">매일 두 공식의 TOP 20 을 같이 기록</span></div></div>'
    +'<div class="pad" style="padding-top:6px;font-size:12.5px;color:var(--sub);line-height:1.65"><b>옛 공식</b> = 12/26까지 쓰던 안정성 40 · 고점 근접 30 · 이익(PER) 30, <b>지금 공식</b> = 12/29부터 안정성 60 · 고점 근접 40. 같은 날 같은 조건(거래대금 50억↑·하락 추세 제외)으로 각 공식이 고른 상위 20종목을 다음 날 시가에 샀다고 보고, 같은 날 거래 활발 종목 평균과 비교해요. 12/26 이전 날짜는 그날 자료로 두 공식을 다시 계산한 값이에요.'
    +(g&&g.n>=5?'<div style="margin-top:6px">20일 기준 지금 공식이 '+(g.v3>=g.v2?'<b class="up">평균 '+((g.v3-g.v2)*100).toFixed(2)+'%p 나았고</b>':'<b class="down">평균 '+((g.v2-g.v3)*100).toFixed(2)+'%p 못했고</b>')+', '+g.n+'번 중 '+Math.round(g.win*g.n)+'번 앞섰어요. 두 공식 모두 시장보다 낮았던 건 공식 차이보다 <b>시장 국면</b> 영향이 커서예요(오늘 추천 화면 맨 위 \'시장 국면\' 참고).</div>':'')
    +'<div style="overflow-x:auto;margin-top:8px"><table style="width:100%;font-size:12.5px"><thead><tr><th class="l">보유</th><th>옛 공식 TOP20</th><th>지금 공식 TOP20</th><th>차이</th><th>지금 공식이 나은 날</th></tr></thead><tbody>'+Hs.map(row).join('')+'</tbody></table></div>'
    +(rec?'<div style="font-size:12px;font-weight:800;margin-top:10px">최근 20일 결과</div><div style="overflow-x:auto"><table style="width:100%;font-size:12px"><thead><tr><th class="l">추천일 → 결과일</th><th>옛 공식</th><th>지금 공식</th><th>시장</th><th>나은 쪽</th></tr></thead><tbody>'+rec+'</tbody></table></div>':'')
    +'</div></div>'; }
/* (12/29) 시장 국면 — 시장 폭(feeds/breadth.json: [날짜, 60일선 위 %, 오른 종목 %, 신고가, 신저가, 표본, 동일가중 지수])으로
   지난 20거래일 지수 변화 ±4% · 60일선 위 비율로 상승/하락/횡보. 앞으로를 맞히는 게 아니라 지금 상태를 보여 주고, 이 공식이 국면별로 어땠는지 기록을 붙인다. */
var _MBK=null;
function _regimeOf(b){ var r=b&&b.rows; if(!r||r.length<21)return null; var L=r.length-1, r20=r[L][6]/r[L-20][6]-1, a60=r[L][1];
  return { d:r[L][0], r20:r20, a60:a60, k:r20>=0.04&&a60>=50?'up':(r20<=-0.04||a60<=35)?'down':'side' }; }
function _regimeHTML(trk){ if(_MBK===null){ _MBK='…'; _loadJ('feeds/breadth.json').then(function(j){ _MBK=j||false; if(!_recoUS())renderReco(); }); }
  var g=_regimeOf(_MBK&&_MBK!=='…'?_MBK:null); if(!g)return '';
  var co=((trk&&trk.cohorts)||[]).filter(function(c){ return c.h20&&!c.h20.pending&&c.h20.buy!=null; }), M=function(a){ return a.length?a.reduce(function(p,c){ return p+c.h20.buy; },0)/a.length:null; };
  var up=co.filter(function(c){ return c.h20.mkt>0.03; }), dn=co.filter(function(c){ return c.h20.mkt<-0.03; }), P=function(v){ return v==null?'—':'<b class="'+(v>=0?'up':'down')+'">'+(v>=0?'+':'')+(v*100).toFixed(1)+'%p</b>'; };
  var L={up:['📈','상승장','#2ebd85'],down:['📉','하락장','#f6465d'],side:['➡️','횡보장','var(--sub)']}[g.k];
  var msg=g.k==='up'?'<b>이 추천은 덜 오를 수 있어요.</b> 덜 흔들리는 종목을 고르는 공식이라 시장이 오르는 동안엔 뒤처지는 편이에요.'
    :g.k==='down'?'이 공식이 <b>잘 버티는 구간</b>이에요. 덜 흔들리는 종목이라 시장이 빠질 때 덜 빠지는 편이에요. 그래도 손절 가격은 지키세요.'
    :'방향이 뚜렷하지 않아요. 추천과 시장의 차이가 작게 나는 구간이에요.';
  return '<div style="font-size:12.5px;margin:6px 0 10px;padding:9px 12px;border-radius:10px;border:1px solid var(--line2);background:var(--panel2);line-height:1.7">'
    +L[0]+' <b>시장 국면: <span style="color:'+L[2]+'">'+L[1]+'</span></b> <span style="color:var(--faint);font-size:11px">('+_vsDate(g.d)+' · 거래 활발 종목 동일가중 지수 지난 20일 '+(g.r20>=0?'+':'')+(g.r20*100).toFixed(1)+'% · 60일선 위 종목 '+Math.round(g.a60)+'%)</span><br>'+msg
    +(up.length&&dn.length?'<br><span style="color:var(--faint);font-size:11.5px">기록: 그 뒤 20일 시장이 3% 넘게 오른 추천일 '+up.length+'번은 추천이 시장 대비 '+P(M(up))+', 3% 넘게 떨어진 '+dn.length+'번은 '+P(M(dn))+' · 국면은 지난 20일 기준이라 앞으로를 맞히지는 않아요.</span>':'')+'</div>'; }
/* (12/29) 성적 경고 — track.mjs warn: 20일 결과가 나온 최근 추천일 15번 평균이 시장보다 낮고 10번 이상 졌으면 */
function _warnHTML(t){ var w=t&&t.warn; if(!w||!w.on)return '';
  return '<div style="font-size:12.5px;color:var(--ink);margin:6px 0 10px;padding:9px 12px;border-radius:10px;border:1px solid #f0b90b;background:rgba(240,185,11,.09);line-height:1.65">⚠ <b>추천 성적 부진</b> — 20일 결과가 나온 최근 추천 '+w.n+'번('+_vsDate(w.from)+'~'+_vsDate(w.to)+' 추천분)이 평균 <b class="down">'+(w.avg*100).toFixed(1)+'%p</b> 시장보다 낮았고, '+w.lose+'번이 시장에 졌어요. 이 공식은 <b>덜 흔들리는 종목</b>을 고르는 방식이라 시장이 크게 오를 때 뒤처지고, 떨어질 때 덜 빠져요. 추천만 보고 사지 말고 시장 국면을 같이 보세요.</div>'; }
function _audHTML(a){ if(!a||!a.checks)return ''; var g=function(nm,H){ return a.checks.filter(function(c){return c.nm.indexOf(nm)===0&&c.H===H;})[0]; };
  var line=function(H){ var b=g('기준',H), c=g('②',H), p=g('③',H), o=g('④',H), m=g('⑥',H); if(!b)return '';
    return '<tr><td class="l">'+H+'일</td><td>+'+b.spread.toFixed(2)+'%p</td><td>+'+(c?c.spread:0).toFixed(2)+'%p</td><td>+'+(p?p.spread:0).toFixed(2)+'%p</td><td>+'+(o?o.spread:0).toFixed(2)+'%p (t '+(o?o.t:0)+')</td><td>'+(m?m.pos+'/'+m.months:'—')+'</td></tr>'; };
  return '<div class="card" style="margin-top:14px"><div class="ch"><h2>착시 점검</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+esc(a.updated)+' · 매달 다시 점검</span></div></div>'
    +'<div class="pad" style="padding-top:6px;font-size:12.5px;color:var(--sub);line-height:1.65">추천과 매수 금지의 차이(시장 대비)가 조건을 까다롭게 해도 남는지 봤어요.'
    +'<div style="overflow-x:auto;margin-top:8px"><table style="width:100%;font-size:12.5px"><thead><tr><th class="l">보유</th><th>기본</th><th>거래 비용 0.25% 빼고</th><th>PER 빼고(미래 정보 제거)</th><th>기간 안 겹치게</th><th>추천이 나았던 달</th></tr></thead><tbody>'+line(60)+line(20)+'</tbody></table></div>'
    +'<div style="font-size:11.5px;color:var(--faint);margin-top:6px">t 가 2 이상이면 우연으로 보기 어려워요 · 상장폐지 종목이 빠진 것은 바로잡지 못했어요.</div></div></div>'; }
function _ymd(d){ d=String(d||''); return d.length===8?d.slice(2,4)+'.'+(+d.slice(4,6))+'.'+(+d.slice(6,8)):''; }
function _btHTML(b){ if(!b||!b.all)return '';
  var P=function(x){ return '<b class="'+(x>=0?'up':'down')+'">'+(x>=0?'+':'')+x.toFixed(2)+'%</b>'; };
  var row=function(lab,r){ return '<tr><td class="l">'+lab+'<div style="font-size:10.5px;color:var(--faint)">'+_ymd(r.from)+'~'+_ymd(r.to)+' · '+r.n+'주</div></td><td>'+P(r.groups['추천'].x20)+'</td><td>'+P(r.groups['중립'].x20)+'</td><td>'+P(r.groups['매수 금지'].x20)+'</td><td>'+r.beatWeeks['추천']+'%</td><td>'+r.beatWeeks['매수 금지']+'%</td></tr>'; };
  var fac=(b.factors||[]).map(function(f){ return '<tr><td class="l">'+(f.used?'● ':'○ ')+esc(f.nm)+'</td><td>'+f.first.toFixed(3)+'</td><td>'+f.second.toFixed(3)+'</td><td>'+(f.used?'점수에 사용':(b.market==='US'?'제외 — 최근 예측력 약함':'제외 — 예측력 없음'))+'</td></tr>'; }).join('');
  return '<div class="card" style="margin-top:14px"><div class="ch"><h2>'+(b.market==='US'?'미장 ':'')+'검증 결과 (백테스트 · '+b.horizon+'일 보유)</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+esc(b.updated)+' 검증 · 매달 1일 다시 검증</span></div></div>'
    +'<div class="pad" style="padding-top:6px;font-size:12.5px;color:var(--sub);line-height:1.65">'
    +'<b>'+_ymd(b.all.from)+' ~ '+_ymd(b.all.to)+'</b> 동안 매주 1번 그날까지의 자료로만 채점하고, 이후 <b>'+b.horizon+'거래일 수익률</b>을 같은 날 전체 종목 평균과 비교했어요 (20일 평균 거래대금 '+(b.market==='US'?'$'+Math.round(b.minTv*100)+'M':b.minTv+'억')+'↑, '+b.nObs.toLocaleString()+'건).'
    +'<div style="overflow-x:auto;margin-top:8px"><table style="width:100%;font-size:12.5px"><thead><tr><th class="l">기간</th><th>추천</th><th>중립</th><th>매수 금지</th><th>추천이 시장을 이긴 주</th><th>매수 금지가 시장에 진 주</th></tr></thead><tbody>'
    +row('전체',b.all)+row('앞 절반',b.first)+row('뒤 절반',b.second)+'</tbody></table></div>'
    +'<div style="margin-top:6px">점수와 이후 수익률의 순위 상관(예측력) <b>'+b.all.ic+'</b> (앞 '+b.first.ic+' · 뒤 '+b.second.ic+'). 0이면 무관, 0.05만 넘어도 의미 있는 편이에요. '+(b.market==='US'?'미장 공식은 앞 1.5년으로 고르고 <b>뒤 1.5년이 확인 구간</b>이에요. 국장 공식(안정성·고점 근접)은 미장 뒤 1.5년에 추천이 시장보다 못해서 쓰지 않아요.':'<b>매수 금지 쪽이 더 확실</b>하고, 추천은 평균으로는 낫지만 주마다 들쭉날쭉해요.')+'</div>'
    +'<div style="overflow-x:auto;margin-top:10px"><table style="width:100%;font-size:12.5px"><thead><tr><th class="l">지표</th><th>앞 절반 예측력</th><th>뒤 절반</th><th></th></tr></thead><tbody>'+fac+'</tbody></table></div>'
    +'<div style="font-size:11.5px;color:var(--faint);margin-top:8px">한계: '+(b.limits||[]).map(esc).join(' · ')+'</div></div></div>'; }
/* (11/19) 검증·성과 — 백테스트·매수손절 표를 20일/60일 두 벌 다 늘어놓지 않고 버튼으로 한 벌씩 */
function _valH(){ try{ return localStorage.getItem('vtValH')==='60'?'60':'20'; }catch(e){ return '20'; } }
function _valSet(h){ try{ localStorage.setItem('vtValH',h); }catch(e){} renderReco(); }
window._valSet=_valSet;
function _valHBar(){ var cur=_valH(); return '<div style="display:flex;align-items:center;gap:8px;margin-top:16px"><span style="font-size:12.5px;font-weight:700;color:var(--sub)">백테스트 보유 기간</span><div style="display:inline-flex;background:var(--panel2);border:1px solid var(--line2);border-radius:9px;padding:2px;gap:2px">'
  +[['20','20일'],['60','60일']].map(function(o){ var on=o[0]===cur; return '<button onclick="_valSet(\''+o[0]+'\')" style="border:none;border-radius:7px;padding:5px 12px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;'+(on?'background:#2b6cff;color:#fff':'background:transparent;color:var(--sub)')+'">'+o[1]+'</button>'; }).join('')+'</div></div>'; }
var _PAPER={};
function _paperPanel(US){
  var key=US?'US':'KR', p=_PAPER[key];
  if(p===undefined){ _PAPER[key]=null; _loadJ('feeds/paper-'+key.toLowerCase()+'.json').then(function(j){_PAPER[key]=j||false;if(_recoUS()===US)renderReco();}); }
  var h='<div class="card" style="margin-bottom:14px"><div class="ch"><h2>AI·퀀트 모의계좌 · '+(US?'미국':'국내')+'</h2><button class="qt-btn qt-short" onclick="quantOpen(\''+key+'\')">자세히 보기 →</button></div><div class="pad" style="padding-top:6px;font-size:13px;line-height:1.7">';
  if(!p)return h+'모의계좌 자료 '+(p===false?'확인 대기':'불러오는 중…')+'</div></div>';
  var a=p.account, money=function(n){n=Number(n||0);return (n<0?'-':'')+(US?'$':'₩')+Math.abs(n).toLocaleString('ko-KR',{maximumFractionDigits:US?2:0});};
  var statuses={review_pass:'AI 검토 통과',risk_hold:'AI 위험 보류',waiting_evidence:'기사·공시 본문 확인 대기',quota_wait:'무료 한도 대기',api_error:'AI 연결 오류',api_or_parse_error:'AI 응답 확인 대기',review_invalid:'AI 근거 검증 실패',review_incomplete:'AI 응답 미완료'};
  var reasons={drawdown_pause:'계좌 하락 한도 도달',budget_below_one_share:'배정 금액 부족',quote_or_costs_invalid:'매수·손절 가격 확인 필요',position_already_allocated:'이미 보유 중',quant_conditions_not_met:'선정 조건 미충족'};
  // (11/17) 글자 벽 → 요약 칸 + 보유 표
  var rt=(a.equity/a.initialCapital-1)*100, kpi=function(l,v,c){return '<div class="pp-k"><span>'+l+'</span><b class="num'+(c?' '+c:'')+'">'+v+'</b></div>';};
  h+='<b>'+esc(p.message||'상태 확인 대기')+'</b>'+(a.paused?' · <b>신규 매수 중단</b>':'')
    +'<div class="pp-kpis">'+kpi('평가액',money(a.equity))+kpi('시작 대비',(rt>0?'+':'')+rt.toFixed(2)+'%',cls(rt))+kpi('현금',money(a.cash))+kpi('보유 · 주문 대기',a.positions.length+'종목 · '+a.pending.length+'건')+kpi('최고점 대비 하락',((1-a.equity/a.peakEquity)*100).toFixed(2)+'%')+'</div>'
    +'<div style="color:var(--sub);font-size:12px">20~60거래일 중기 검증 · 종목당 최대 15% · 손절 계획 손실 1% · 계좌 하락 15%면 신규 매수 중단</div>'
    +'<div style="color:var(--faint);font-size:11.5px">'+esc(p.notice||'')+' · 마지막 실행 '+esc(new Date(p.updatedAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'}))+' (한국시간)</div>';
  if(p.status==='waiting_key'||p.status==='waiting_free_tier_confirmation')h+='<div style="margin-top:8px">무료 API 연결 전이에요. 연결될 때까지 신규 모의매수는 대기해요.</div>';
  if(a.positions.length)h+='<div style="overflow-x:auto;margin-top:10px"><table class="pp-tbl"><thead><tr><th class="l">종목</th><th>수량</th><th>보유</th><th>매입단가</th><th>평가가</th><th>수익률</th><th>손절가</th></tr></thead><tbody>'+a.positions.map(function(x){var r=x.costBasis>0&&hasNum(x.lastPrice)?(x.lastPrice/x.costBasis-1)*100:null;return '<tr><td class="l"><b>'+esc(x.name||x.symbol)+'</b></td><td class="num">'+x.quantity+'주</td><td class="num">'+x.heldDays+'일</td><td class="num">'+money(x.costBasis)+'</td><td class="num">'+(hasNum(x.lastPrice)?money(x.lastPrice):'—')+'</td><td class="num '+(r==null?'':cls(r))+'" style="font-weight:700">'+(r==null?'—':(r>0?'+':'')+r.toFixed(2)+'%')+'</td><td class="num">'+money(x.stop)+'</td></tr>';}).join('')+'</tbody></table></div>';
  var reviewed=(p.reviews||[]).slice(-10).reverse();
  if(reviewed.length)h+='<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:700">최근 AI 검토 '+reviewed.length+'건 펼치기</summary>';
  h+=reviewed.map(function(r){var v=r.review||{}, sources=r.sources||[];
    return '<details style="margin-top:8px;border-top:1px solid var(--line2);padding-top:8px"><summary style="cursor:pointer"><b>'+esc(r.name||r.symbol)+'</b> · '+esc(statuses[r.status]||'검토 대기')+(r.entryStatus==='ready'?' · 모의주문 준비':r.entryReason?' · '+esc(reasons[r.entryReason]||'매수 조건 확인 대기'):'')+'</summary>'
      +'<div>'+esc(v.company||'회사 설명은 근거 검토 후 표시돼요.')+'</div><div>'+esc(v.reason||'본문 자료가 충분히 확보되지 않았어요.')+'</div>'
      +sources.filter(function(s){return /^https:\/\//.test(s.url||'');}).map(function(s){return '<a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.title||'확인한 자료')+'</a>';}).join(' · ')+'</details>';}).join('')+(reviewed.length?'</details>':'');
  return h+'</div></div>';
}
/* 적중률 성적표 — 추천 화면 맨 위 (2026-11-18 사용자 결정: 실제 추천 기록 + 백테스트, 국장·미장 함께) */
var _SC=null;
function _scLoad(){ if(_SC)return; _SC='…';
  Promise.all(['feeds/track-summary.json','feeds/track-summary-us.json','feeds/backtest.json','feeds/backtest-us.json'].map(function(u){ return _loadJ(u); }))
    .then(function(a){ _SC={KR:{trk:a[0],bt:a[2]},US:{trk:a[1],bt:a[3]}}; renderReco(); }); }
function _scCol(lab,d){ if(!d)return '';
  var P=function(x){ return x==null?'—':'<b class="'+(x>=0?'up':'down')+'">'+(x>=0?'+':'')+(x*100).toFixed(1)+'%p</b>'; },
      R=function(x){ return x==null?'—':Math.round(x*100)+'%'; }, t=d.trk, b=d.bt, H=null, g=null;
  if(t&&t.agg)[20,5].some(function(h){ var x=t.agg['h'+h]; if(x&&x.n){ H=h; g=x; return true; } return false; });
  var real=g?('<div>실제 추천 '+H+'일 보유 <span style="color:var(--faint);font-size:11px">'+g.n+'회 · '+_vsDate(t.start)+'부터</span></div>'
      +'<div style="margin-left:8px">TOP10 '+P(g.top)+' · 적중 '+R(g.hitT)+'</div><div style="margin-left:8px">추천 전체 '+P(g.buy)+' · 적중 '+R(g.hitB)+'</div>')
    :'<div style="color:var(--faint)">실제 추천 결과 대기 중</div>';
  var ba=b&&b.all&&b.all.groups&&b.all.groups['추천'];
  var bt=ba?('<div style="margin-top:4px">백테스트 3년 '+b.horizon+'일 보유 <span style="color:var(--faint);font-size:11px">'+esc(b.updated)+' 검증</span></div>'
      +'<div style="margin-left:8px">추천 <b class="'+(ba.x20>=0?'up':'down')+'">'+(ba.x20>=0?'+':'')+ba.x20.toFixed(2)+'%</b> · 시장을 이긴 주 '+b.all.beatWeeks['추천']+'%</div>'):'';
  var warn='';
  if(g&&ba){ var off=(g.buy<0)!==(ba.x20<0);
    warn=off?'<div style="margin-top:6px;color:var(--gold);font-weight:700">⚠ 최근 실제 결과가 백테스트와 반대예요'+(g.n<20?' (아직 '+g.n+'회라 표본이 적어요)':'')+'</div>'
            :'<div style="margin-top:6px;color:var(--sub)">✓ 실제 결과가 백테스트와 같은 방향이에요'+(g.n<20?' (아직 '+g.n+'회)':'')+'</div>'; }
  return '<div style="flex:1;min-width:240px;border:1px solid var(--line2);border-radius:10px;padding:10px 12px;background:var(--panel2);font-size:12.5px;line-height:1.7"><div style="font-weight:800;font-size:13.5px;margin-bottom:2px">'+lab+'</div>'+real+bt+warn+'</div>'; }
function _scCard(){ _scLoad(); if(!_SC||_SC==='…')return '';
  return '<div class="card" style="margin-bottom:12px"><div class="ch"><h2>📋 적중률 성적표</h2><div class="r"><span class="more" onclick="showView(\'recoval\')">자세히 ›</span></div></div>'
    +'<div class="pad" style="padding-top:6px"><div style="display:flex;gap:10px;flex-wrap:wrap">'+_scCol('🇰🇷 국장',_SC.KR)+_scCol('🇺🇸 미장',_SC.US)+'</div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:8px">수익은 같은 날 거래 활발 종목 평균 대비 · 적중 = 평균보다 나은 종목 비율 · 실제 기록은 나중에 고치지 않아요 · 백테스트는 매달 1일 다시 검증</div></div></div>'; }
function renderReco(){
  var el=$('#recoBoard'); if(!el)return;
  var US=_recoUS(), F=_recoF;
  var tabs='<div style="display:flex;gap:6px;margin-bottom:12px">'+[['KR','🇰🇷 국장'],['US','🇺🇸 미장']].map(function(o){ var on=F.m===o[0];
    return '<button onclick="_recoSet(\'m\',\''+o[0]+'\')" style="border:1px solid '+(on?'#2b6cff':'var(--line2)')+';border-radius:10px;padding:8px 18px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit;'+(on?'background:#2b6cff;color:#fff':'background:var(--panel2);color:var(--sub)')+'">'+o[1]+'</button>'; }).join('')+'</div>';
  if(!US&&(!_VSC||!_STKLIST)){ el.innerHTML=tabs+'<div class="card"><div class="pad" style="color:var(--faint);font-size:13px">추천 불러오는 중…</div></div>';
    Promise.all([_loadVScores(),_loadStockList(),_loadJ('feeds/backtest.json'),_loadJ('feeds/backtest-60.json'),_loadJ('feeds/backtest-levels-60.json'),_loadJ('feeds/track-summary.json'),_loadJ('feeds/backtest-audit.json')]).then(function(a){ _BT=a[2]; _BT60=a[3]; _BTL60=a[4]; _TRK=a[5]; _AUD=a[6]; if(_recoUS())return; if(a[0])renderReco(); else el.innerHTML=tabs+'<div class="card"><div class="pad" style="color:var(--faint);font-size:13px">추천 자료를 불러오지 못했어요 · 평일 16:40에 갱신돼요</div></div>'; }); return; }
  if(US&&!_VSCU){ el.innerHTML=tabs+'<div class="card"><div class="pad" style="color:var(--faint);font-size:13px">미장 추천 불러오는 중…</div></div>';
    Promise.all([_loadVScoresUS(),_loadJ('feeds/backtest-us.json'),_loadJ('feeds/backtest-us-60.json'),_loadJ('feeds/backtest-levels-us-60.json'),_loadJ('feeds/track-summary-us.json'),_loadJ('feeds/backtest-levels-us.json')]).then(function(a){ _US={bt:a[1],bt60:a[2],btl60:a[3],trk:a[4],btl:a[5]}; if(!_recoUS())return; if(a[0])renderReco(); else el.innerHTML=tabs+'<div class="card"><div class="pad" style="color:var(--faint);font-size:13px">미장 추천 자료를 불러오지 못했어요 · 화~토 아침 7시에 갱신돼요</div></div>'; }); return; }
  _tcLoad(US); if(!_FS)_fsLoad(function(j){ if(j)renderReco(); });
  var j=_recoSc(), all=_recoRows(j), cut=(j.bp&&j.bp.cut)||{}, minTv=US?0.1:5, SORTS=US?_RECO_SORTS_US:_RECO_SORTS;
  var pool=all.filter(function(x){ return (F.mk==='all'||x.mk===F.mk)&&(!F.liq||(x.tv==null||x.tv>=(US?minTv:50))&&(US||x.ref.indexOf('하락 추세')<0)); }); // 국장: 50억↑·하락 추세 제외 (2026-10-13)
  var dist={'추천':0,'중립':0,'매수 금지':0}; pool.forEach(function(x){ dist[x.view]=(dist[x.view]||0)+1; });
  var list=pool.filter(function(x){ return F.view==='all'||x.view===F.view; });
  var si=(SORTS[F.sort]||SORTS[0])[1];
  list.sort(function(a,b){ return si<0?(F.view==='매수 금지'?a.total-b.total:b.total-a.total):(b.parts[si]-a.parts[si]||b.total-a.total); });
  function seg(key,opts){ return '<div style="display:inline-flex;background:var(--panel2);border:1px solid var(--line2);border-radius:9px;padding:2px;gap:2px">'+opts.map(function(o){ var on=String(F[key])===String(o[0]);
    return '<button onclick="_recoSet(\''+key+'\',\''+o[0]+'\')" style="border:none;border-radius:7px;padding:5px 10px;font-size:12px;font-weight:800;cursor:pointer;font-family:inherit;'+(on?'background:#2b6cff;color:#fff':'background:transparent;color:var(--sub)')+'">'+o[1]+'</button>'; }).join('')+'</div>'; }
  var bar='<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:6px">'
    +seg('view',[['추천','추천 '+dist['추천']],['중립','중립 '+dist['중립']],['매수 금지','매수 금지 '+dist['매수 금지']],['all','전체']])
    +seg('mk',US?[['all','전체'],['NASDAQ','나스닥'],['NYSE','NYSE'],['AMEX','AMEX']]:[['all','전체'],['KOSPI','코스피'],['KOSDAQ','코스닥']])
    +seg('sort',SORTS.map(function(s,i){return [i,s[0]+(i?'':'순')];}))
    +'<label style="font-size:12px;color:var(--sub);display:flex;align-items:center;gap:5px;cursor:pointer"><input type="checkbox" '+(F.liq?'checked':'')+' onchange="_recoSet(\'liq\',this.checked?1:0)"> 거래 활발한 종목만 (20일 평균 거래대금 '+(US?'1천만 달러↑':'50억↑ · 하락 추세 제외')+')</label></div>';
  var rows=list.slice(0,F.show).map(function(x,i){ return _recoRow(x,i+1); }).join('');
  var formula=US?'1년 모멘텀 67 · 흑자 33':'안정성 60 · 고점 근접 40';
  var D=US?{trk:_US.trk,bt60:_US.bt60,aud:null,bt:_US.bt,btl60:_US.btl60,btl:_US.btl}:{trk:_TRK,bt60:_BT60,aud:_AUD,bt:_BT,btl60:_BTL60,btl:_BTL};
  // 2026-10-19 사용자 결정: 추천 = [오늘 추천 · 추천 변동 · 검증·성과] 3탭. 오늘 추천은 가격 사다리 20종목, 전 종목 순위·필터는 버튼으로, 검증 표는 '검증·성과' 탭(#recoVal)
  var VAL='<div style="margin-bottom:10px">'+tabs+'</div>'+(US?'':_warnHTML(D.trk))+_tcSummary(D.trk)+(D.trk?_trkHTML(D.trk)+(US?'':_fcHTML(D.trk)):(US?'<div class="card" style="margin-top:14px"><div class="ch"><h2>실제 성과 (기록)</h2></div><div class="pad" style="padding-top:6px;font-size:12.5px;color:var(--faint)">미장 기록은 10/9(미국) 추천부터 시작해요. 20일 결과는 11월 초에 나와요.</div></div>':''))
    +_valHBar()+(_valH()==='60'?_btHTML(D.bt60)+_audHTML(D.aud)+_btlHTML(D.btl60):_btHTML(D.bt)+_audHTML(D.aud)+_btlHTML(D.btl));
  var vb=$('#recoVal'); if(vb)vb.innerHTML=VAL;
  if(!F.full){ el.innerHTML=tabs+'<div class="card reco-primary" data-ui-open="1"><div class="ch"><h2>'+(US?'미장 ':'')+'종목 추천</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+(US?'미국 ':'')+_vsDate(j.date)+' 장마감 기준 · '+j.n.toLocaleString()+'종목 채점</span></div></div>'
    +'<div class="pad" style="padding-top:6px">'+(US?'':_regimeHTML(D.trk)+_warnHTML(D.trk))+'<p class="ui-caution">종가 기준 모의 분석 · 손절·매수 조건을 함께 확인하세요.</p>'+_ladderList(US)+'<details class="ui-market-detail"><summary>시장 심리·적용 규칙 보기</summary>'+_fsLine(US)+'</details>'
    +'<button class="tf" onclick="_recoSet(\'full\',1)" style="width:100%;margin-top:14px">🔎 전 종목 순위·필터 보기 ('+all.length.toLocaleString()+'종목)</button>'
    +(US?'':'<button class="tf" onclick="_recoBan()" style="width:100%;margin-top:8px">🚫 매수 금지 목록 보기 ('+dist['매수 금지']+'종목 · '+(function(){ var g=_regimeOf(_MBK&&_MBK!=='…'?_MBK:null); return g&&g.k==='down'?'하락장 — 특히 피하기':g&&g.k==='up'?'상승장 — 참고만':'위험 이유·지난 결과'; })()+')</button>')
    +'<div style="font-size:11px;color:var(--faint);margin-top:10px">교육용 참고 지표이며 매매 신호가 아닙니다 · 투자 판단과 책임은 본인에게 있습니다 · 검증 결과는 위 [🧪 검증·성과] 탭</div></div></div>'; }
  else el.innerHTML=tabs+'<div class="card reco-primary" data-ui-open="1"><div class="ch"><h2>'+(US?'미장 ':'')+'종목 추천</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+(US?'미국 ':'')+_vsDate(j.date)+' 장마감 기준 · '+j.n.toLocaleString()+'종목 채점</span></div></div>'
    +'<div class="pad" style="padding-top:6px"><button class="tf" onclick="_recoSet(\'full\',0)" style="margin-bottom:10px">← 오늘 추천으로</button>'+(US?'':_regimeHTML(D.trk))+bar
    +(F.view==='매수 금지'&&!US?_banHead(D.trk):'')+'<div style="font-size:11.5px;color:var(--faint);margin:6px 0 2px">'+list.length.toLocaleString()+'종목 · 누르면 이유·차트·매수 가격·뉴스가 펼쳐져요 · '+formula+' = 100점 · 추천 '+(cut.buy||'')+'점↑ · 매수 금지 '+(cut.ban||'')+'점 미만</div>'
    +(US&&j.spy&&j.spy.below?'<div style="font-size:12.5px;color:var(--ink);margin:6px 0;padding:9px 12px;border-radius:10px;border:1px solid #f6465d;background:rgba(246,70,93,.08)">⚠ <b>하락장 주의</b> — S&amp;P500(SPY '+_usd(j.spy.px)+')이 200일선('+_usd(j.spy.ma200)+')보다 '+Math.abs(j.spy.gap)+'% 아래예요. 모멘텀 종목은 하락장에서 한꺼번에 급반전할 수 있어요. 점수는 그대로예요(3년 중 이런 구간이 13주뿐이라 검증 근거 부족).</div>':'')
    +(US&&j.spy&&!j.spy.below?'<div style="font-size:11.5px;color:var(--faint);margin:2px 0">시장 국면: S&amp;P500이 200일선 위('+(j.spy.gap>=0?'+':'')+j.spy.gap+'%) — 정상</div>':'')
    +(US?'<div style="font-size:11.5px;color:var(--sub);margin:2px 0 4px">미장은 국장과 공식이 달라요 — 국장 공식은 미장 최근 1.5년에 통하지 않아 미장 데이터로 따로 골랐어요(아래 검증 결과).</div>':'')
    +(rows||'<div style="padding:16px;color:var(--faint);font-size:13px">조건에 맞는 종목이 없어요</div>')
    +(list.length>F.show?'<button class="tf" onclick="_recoSet(\'show\','+(F.show+50)+')" style="width:100%;margin-top:10px">더 보기 ('+(list.length-F.show).toLocaleString()+'종목 남음)</button>':'')
    +'<div style="font-size:11px;color:var(--faint);margin-top:12px">교육용 참고 지표이며 매매 신호가 아닙니다 · 투자 판단과 책임은 본인에게 있습니다 · '+(US?'화~토 아침 7시(미국 장마감 뒤) 갱신':'평일 16:40 갱신')+'</div></div></div>';
  el.insertAdjacentHTML('beforeend',_scCard()+_paperPanel(US));
  if(typeof initCards==='function')setTimeout(initCards,0);
}
window._recoBan=function(){ _recoF.view='매수 금지'; _recoF.full=true; _recoF.show=50; _recoOpen=null; renderReco(); };
window._recoSet=function(k,v){ if(k==='sort'||k==='show'||k==='liq'||k==='full')v=+v; if(k==='liq'||k==='full')v=!!v; if(k==='full'||k==='m')_recoOpen=null; if(k==='m'&&_recoF.m!==v){ _recoF.mk='all'; _recoF.sort=0; _recoOpen=null; } _recoF[k]=v; if(k!=='show')_recoF.show=50; renderReco(); };
/* 추천 변동 — 추천했던 날 종가 대비 지금 얼마나 변했는지, 추천일별로 (feeds/track-days*.json — scripts/track.mjs eval, 2026-10-15 사용자 요청) */
var _RH={m:'KR',open:null,show:{}}, _RHD={};
function renderRecoHist(){
  var el=$('#recoHist'); if(!el)return; var US=_RH.m==='US', k=_RH.m, j=_RHD[k];
  var tabs='<div style="display:flex;gap:6px;margin-bottom:12px">'+[['KR','🇰🇷 국장'],['US','🇺🇸 미장']].map(function(o){ var on=_RH.m===o[0];
    return '<button onclick="_rhSet(\'m\',\''+o[0]+'\')" style="border:1px solid '+(on?'#2b6cff':'var(--line2)')+';border-radius:10px;padding:8px 18px;font-size:14px;font-weight:800;cursor:pointer;font-family:inherit;'+(on?'background:#2b6cff;color:#fff':'background:var(--panel2);color:var(--sub)')+'">'+o[1]+'</button>'; }).join('')+'</div>';
  if(j===undefined){ _RHD[k]=null; el.innerHTML=tabs+'<div class="card"><div class="pad" style="color:var(--faint);font-size:13px">불러오는 중…</div></div>';
    _loadJ('feeds/track-days'+(US?'-us':'')+'.json').then(function(r){ _RHD[k]=r||false; if(_RH.m===k)renderRecoHist(); }); return; }
  if(j===null){ el.innerHTML=tabs+'<div class="card"><div class="pad" style="color:var(--faint);font-size:13px">불러오는 중…</div></div>'; return; }
  if(!j||!j.days||!j.days.length){ el.innerHTML=tabs+'<div class="card"><div class="pad" style="color:var(--faint);font-size:13px">아직 기록이 없어요 · 추천이 갱신될 때 함께 쌓여요</div></div>'; return; }
  var Mo=function(v){ return v==null?'—':US?_usd(v):(+v).toLocaleString(); };
  var P=function(v,b){ return v==null?'<span style="color:var(--faint)">—</span>':'<'+(b?'b':'span')+' class="'+(v>=0?'up':'down')+'">'+(v>=0?'+':'')+v.toFixed(2)+'%</'+(b?'b':'span')+'>'; };
  var WD='일월화수목금토';
  if(_RH.open==null){ var f=j.days.filter(function(x){return x.e>0;})[0]; _RH.open=f?f.d:j.days[0].d; }
  var cards=j.days.map(function(x){
    var rs=x.i.map(function(r){return r[5];}).filter(function(v){return v!=null;}), avg=rs.length?rs.reduce(function(a,b){return a+b;},0)/rs.length:null;
    var up=rs.filter(function(v){return v>0;}).length, beat=x.mkt==null?null:rs.filter(function(v){return v>x.mkt;}).length;
    var t10=x.i.filter(function(r){return r[6]&&r[5]!=null;}), tav=t10.length?t10.reduce(function(a,r){return a+r[5];},0)/t10.length:null;
    var dt=new Date(+x.d.slice(0,4),+x.d.slice(4,6)-1,+x.d.slice(6,8)), on=_RH.open===x.d, today=!x.e;
    var head='<div onclick="_rhSet(\'open\',\''+x.d+'\')" style="display:flex;flex-wrap:wrap;align-items:center;gap:6px 14px;padding:12px 14px;cursor:pointer">'
      +'<b style="font-size:15px;min-width:92px">'+(on?'▾ ':'▸ ')+_vsDate(x.d)+'('+WD[dt.getDay()]+') 추천</b>'
      +(today?'<span style="font-size:12.5px;color:var(--faint)">오늘 추천 — 변동은 다음 거래일부터</span>'
        :'<span class="rh-x" style="font-size:12.5px;color:var(--sub)">'+x.e+'거래일 지남</span>'
         +'<span style="font-size:13px">추천 '+x.i.length+'종목 평균 '+P(avg,1)+'</span>'
         +(tav!=null?'<span style="font-size:13px">TOP10 '+P(tav,1)+'</span>':'')
         +'<span class="rh-x" style="font-size:13px;color:var(--sub)">시장 평균 '+P(x.mkt)+'</span>'
         +'<span class="rh-x" style="font-size:12.5px;color:var(--sub)">오른 종목 '+up+'/'+rs.length+(beat!=null?' · 시장보다 나음 '+beat+'/'+rs.length:'')+'</span>')+'</div>';
    if(!on)return '<div class="card" style="margin-bottom:8px;padding:0">'+head+'</div>';
    var n=_RH.show[x.d]||30, list=x.i.slice(0,n);
    var rows=list.map(function(r,ix){
      var op=US?'openStock(\''+(r[7]||r[0])+'\',{n:\''+esc(r[1]).replace(/'/g,'')+'\',mk:\''+(r[8]||'')+'\'})':'openStock(\''+r[0]+'\')';
      var ex=r[5]==null||x.mkt==null||today?null:+(r[5]-x.mkt).toFixed(2);
      return '<tr onclick="'+op+'" style="cursor:pointer;border-top:1px solid var(--line2)"><td style="padding:6px 4px;color:var(--faint);text-align:right">'+(ix+1)+'</td>'
        +'<td style="padding:6px 4px;text-align:left"><b>'+esc(r[1])+'</b>'+(r[6]?' <span style="font-size:10px;font-weight:800;color:#2b6cff;border:1px solid #2b6cff;border-radius:5px;padding:0 4px">TOP10</span>':'')+'</td>'
        +'<td style="padding:6px 4px;text-align:center;font-weight:800;color:#2ebd85">'+r[2]+'</td>'
        +'<td style="padding:6px 4px;text-align:right">'+Mo(r[3])+'</td><td style="padding:6px 4px;text-align:right">'+(today?'—':Mo(r[4]))+'</td>'
        +'<td style="padding:6px 4px;text-align:right">'+(today?'—':P(r[5],1))+'</td><td style="padding:6px 4px;text-align:right">'+P(ex)+'</td></tr>'; }).join('');
    return '<div class="card" style="margin-bottom:8px;padding:0">'+head+'<div style="padding:0 14px 12px;overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px;white-space:nowrap">'
      +'<thead><tr style="font-size:11.5px;color:var(--faint)"><th></th><th style="text-align:left;padding:4px">종목</th><th style="padding:4px">점수</th><th style="text-align:right;padding:4px">추천일 종가</th><th style="text-align:right;padding:4px">지금('+_vsDate(j.last)+')</th><th style="text-align:right;padding:4px">변동</th><th style="text-align:right;padding:4px">시장 대비</th></tr></thead><tbody>'+rows+'</tbody></table>'
      +(x.i.length>n?'<button class="tf" onclick="event.stopPropagation();_rhMore(\''+x.d+'\')" style="width:100%;margin-top:8px">더 보기 ('+(x.i.length-n)+'종목 남음)</button>':'')+'</div></div>'; }).join('');
  el.innerHTML=tabs+'<div class="card" style="margin-bottom:10px"><div class="ch"><h2>추천했던 종목 변동</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+(US?'미국 ':'')+_vsDate(j.last)+' 종가 기준</span></div></div>'
    +'<div class="pad" style="padding-top:4px;font-size:12px;color:var(--sub)">그날 추천한 종목을 <b>추천일 종가에 샀다고 치면</b> 지금 얼마인지예요. 시장 평균 = 같은 날 거래 활발 종목 전체의 같은 기간 변동 · 시장 대비 = 변동 − 시장 평균 · 날짜를 누르면 펼쳐지고 종목을 누르면 상세로 가요.'
    +(US?'':' · 10/8·10/12 은 거래대금 5억↑ 기준 추천(10/13부터 50억↑·하락 추세 제외)이라 종목 수가 많아요.')+'</div></div>'+cards
    +'<div style="font-size:11px;color:var(--faint);margin-top:10px">교육용 기록이며 매매 신호가 아닙니다 · 수수료·세금 미반영 · 최근 60개 추천일 · '+(US?'화~토 아침 7시':'평일 16:40')+' 추천 갱신 때 함께 갱신</div>';
  if(typeof initCards==='function')setTimeout(initCards,0);
}
window._rhSet=function(k,v){ if(k==='open')v=_RH.open===v?'':v; if(k==='m'&&_RH.m!==v)_RH.open=null; _RH[k]=v; renderRecoHist(); };
window._rhMore=function(d){ _RH.show[d]=(_RH.show[d]||30)+50; renderRecoHist(); };
/* ═══════════ 추천 — 종목 펼침 (이유·수급·매수/손절 가격·차트·매물대·섹터·성장률·뉴스) ═══════════
   자료: feeds/stock-detail.json(수급 비율·업종·재무, 매일) · stock-news.json(종목 뉴스, 매일) · industries.json(업종 등락, 장중 30분)
         + 워커 일봉(차트·매물대·가격 계산, 지금 시세) */
var _JC={};
/* 추천 화면 맨 위 — 책처럼 펼친 두 쪽: 왼쪽 추천 상위 20 · 오른쪽 매수 금지 하위 20 (feeds/stock-picks*.json, 디스코드 이미지와 같은 목록, 2026-10-13) */
var _PK={};
function _recoBook(US){
  var k=US?'US':'KR', p=_PK[k];
  if(p===undefined){ _PK[k]=null; _loadJ('feeds/stock-picks'+(US?'-us':'')+'.json').then(function(j){ _PK[k]=j||false; if(_recoUS()===US&&typeof renderReco==='function')renderReco(); }); return ''; }
  if(!p||!p.top||!p.top.length)return '';
  function page(arr,weak){ return arr.map(function(x,i){ var d=+x.day||0;
    var op=US?'openStock(\''+x.c+'\',{n:\''+esc(x.n).replace(/'/g,'')+'\',mk:\''+x.mk+'\'})':'openStock(\''+x.c+'\')';
    var why=(weak?(x.bad||[]):(x.good||[]))[0]||'';
    var Mo=function(v){ return v==null?'—':US?_usd(v):(+v).toLocaleString(); };
    if(!weak&&x.lv){ var ex=x.ex; why='1차 '+Mo(x.lv.b1)+' · 2차 '+Mo(x.lv.b2)+' · 손절 '+Mo(x.lv.st)+(x.lv.tg!=null?' · 목표 '+Mo(x.lv.tg):'')+(ex&&ex.ret!=null?' · 예상 '+(ex.ret>=0?'+':'')+(ex.ret*100).toFixed(1)+'%':''); }
    return '<div class="bk-r" onclick="'+op+'"><span class="bk-i">'+(i+1)+'</span><b class="bk-s" style="color:'+(weak?'#f6465d':'#2ebd85')+'">'+x.total+'</b>'
      +'<span class="bk-n"><b>'+esc(x.n)+(function(){ var tc=_TCODES[US?'US':'KR'], pp=!weak&&tc&&tc.items&&tc.items[x.c]&&tc.items[x.c].p; if(!pp||pp.z==null)return ''; var z=pp.z;
        return ' <span title="예상 경로 대비 지금 위치" style="font-size:10.5px;font-weight:800;color:'+(z>0?'#2ebd85':z<0?'#f6465d':'var(--sub)')+'">'+(z===0?'경로 안 ✓':z>0?'경로 위 ↑':'경로 아래 ↓')+'</span>'; })()+'</b><small>'+esc(why)+'</small></span><span class="bk-d '+(d>=0?'up':'down')+'">'+(d>=0?'+':'')+d.toFixed(2)+'%</span></div>'; }).join(''); }
  var liq=US?'거래대금 $'+Math.round(p.minTv*100)+'M↑':'거래대금 '+p.minTv+'억↑'+(p.noDown?' · 하락 추세 제외':'');
  return '<style>.bk{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--line2);border-radius:12px;overflow:hidden;margin:4px 0 12px}'
    +'.bk>div{padding:10px 12px}.bk>div+div{border-left:2px solid var(--line2)}.bk h3{font-size:14px;font-weight:800;margin:0 0 6px}.bk h3 small{font-size:11px;color:var(--faint);font-weight:600;margin-left:6px}'
    +'.bk-r{display:flex;align-items:center;gap:8px;padding:5px 2px;border-top:1px solid var(--line2);cursor:pointer;font-size:13px}.bk-i{width:18px;text-align:right;color:var(--faint);font-weight:700;font-size:11.5px}'
    +'.bk-s{width:24px;text-align:center;font-weight:800}.bk-n{flex:1;min-width:0;display:flex;flex-direction:column}.bk-n b,.bk-n small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.bk-n small{font-size:11px;color:var(--sub)}'
    +'.bk-d{font-size:12px;font-weight:700}@media(max-width:700px){.bk{grid-template-columns:1fr}.bk>div+div{border-left:none;border-top:2px solid var(--line2)}}</style>'
    +'<div class="bk"><div><h3>📈 추천 상위 '+p.top.length+'<small>'+liq+'</small></h3>'+page(p.top,false)+'</div>'
    +'<div><h3>📉 매수 금지 하위 '+(p.weak||[]).length+'<small>점수 낮은 순</small></h3>'+page(p.weak||[],true)+'</div></div>';
}
function _loadJ(u){ if(!_JC[u])_JC[u]=fetch(u,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;}); return _JC[u]; }
var _recoOpen=null;
window._recoToggle=function(c){ var box=document.getElementById('rx-'+c); if(!box)return;
  if(_recoOpen&&_recoOpen!==c){ var ob=document.getElementById('rx-'+_recoOpen); if(ob){ ob.style.display='none'; ob.innerHTML=''; } }
  if(box.style.display!=='none'){ box.style.display='none'; box.innerHTML=''; _recoOpen=null; return; }
  _recoOpen=c; box.style.display='block'; box.innerHTML='<div style="padding:14px;color:var(--faint);font-size:12.5px">분석 불러오는 중…</div>';
  var x=(_recoRows(_recoSc())||[]).filter(function(r){return r.c===c;})[0]; if(!x)return;
  var sf=x.us?'-us':'', cq=x.us?'/candles?mkt=US&code='+encodeURIComponent(c)+'&exch='+usExch(x.mk)+'&tf=D&limit=200':'/candles?mkt=KR&code='+encodeURIComponent(c)+'&tf=D&limit=200';
  Promise.all([_loadJ('feeds/stock-detail'+sf+'.json'),_loadJ('feeds/stock-news'+sf+'.json'),x.us?Promise.resolve(null):_loadJ('feeds/industries.json'),
    (typeof proxyJson==='function'?proxyJson(cq).catch(function(){return null;}):Promise.resolve(null))]).then(function(a){
    if(_recoOpen!==c)return; box.innerHTML=_rxHTML(x,a[0],a[1],a[2],(a[3]&&a[3].candles)||[],_tcTable(x));
    var cv=document.getElementById('rxc-'+c); if(cv&&cv._draw)cv._draw(); });
};
function _tick(p){ var t=p<2000?1:p<5000?5:p<20000?10:p<50000?50:p<200000?100:p<500000?500:1000; return Math.round(p/t)*t; }
var _LVM={}; _loadJ('feeds/levels-model.json').then(function(j){ _LVM.KR=j; }); _loadJ('feeds/levels-model-us.json').then(function(j){ _LVM.US=j; });
function _rxLevels(cs,us){ if(typeof VScore==='undefined'||!VScore.levels)return null; var M=_LVM[us?'US':'KR'], RU=VScore.ruleFor?VScore.ruleFor(M,_FS&&_FS.now?_FS.now.fg:null):{o:(M&&M.rule&&M.rule.o)||{}}, o={}; for(var k in RU.o)o[k]=RU.o[k]; if(us)o.usd=true;
  var L=VScore.levels(cs,o); if(L){ L.zone=RU.zone; L.adj=RU.adj; } if(L&&M&&VScore.expect)L.ex=VScore.expect(L,M,us); if(L)L.M=M; return L; } // 규칙·예상은 feeds/levels-model*.json (매달 스스로 고르는 규칙, 2026-10-13) // 규칙은 score-core.js levels() — 백테스트와 같은 계산
function _rxChart(c,cs,L){ return '<canvas id="rxc-'+c+'" style="width:100%;height:230px;display:block"></canvas>'; }
function _rxDraw(cv,cs,L){
  var dpr=window.devicePixelRatio||1, W=cv.clientWidth||600, H=230; cv.width=W*dpr; cv.height=H*dpr; var g=cv.getContext('2d'); g.scale(dpr,dpr);
  var css=getComputedStyle(document.documentElement), up=(css.getPropertyValue('--up')||'#f6465d').trim()||'#f6465d', dn=(css.getPropertyValue('--down')||'#4a9eff').trim()||'#4a9eff', fa=(css.getPropertyValue('--faint')||'#888').trim(), ln=(css.getPropertyValue('--line2')||'#333').trim();
  var d=cs.slice(-60), VPW=W<500?50:70, PW=W-VPW-46, ph=H-18;
  var lo=Math.min.apply(null,d.map(function(v){return v[3];}).concat(L?[L.st]:[])), hi=Math.max.apply(null,d.map(function(v){return v[2];}));
  var pad=(hi-lo)*0.04; lo-=pad; hi+=pad;
  var y=function(p){ return 6+(hi-p)/(hi-lo)*(ph-6); }, bw=PW/d.length;
  g.strokeStyle=ln; g.lineWidth=1; for(var k=0;k<=4;k++){ var yy=6+k*(ph-6)/4; g.beginPath(); g.moveTo(0,yy); g.lineTo(PW,yy); g.stroke(); g.fillStyle=fa; g.font='10px sans-serif'; var av=hi-(hi-lo)*k/4; g.fillText(L&&L.usd?(av<100?av.toFixed(2):Math.round(av).toLocaleString()):Math.round(av).toLocaleString(),PW+VPW+4,yy+3); }
  // 매물대(오른쪽 가로 막대)
  if(L){ var mx=Math.max.apply(null,L.vp)||1; L.vp.forEach(function(v,i){ var p0=L.lo+i*L.step, p1=p0+L.step, y0=y(p1), y1=y(p0); g.fillStyle='rgba(74,158,255,'+(0.15+0.45*v/mx)+')'; g.fillRect(PW+2,y0,(VPW-6)*v/mx,Math.max(1,y1-y0-1)); }); }
  d.forEach(function(v,i){ var x=i*bw+bw/2, o=v[1],h=v[2],l=v[3],c=v[4], col=c>=o?up:dn; g.strokeStyle=col; g.beginPath(); g.moveTo(x,y(h)); g.lineTo(x,y(l)); g.stroke();
    g.fillStyle=col; g.fillRect(x-Math.max(1,bw*0.35),y(Math.max(o,c)),Math.max(1,bw*0.7),Math.max(1,Math.abs(y(o)-y(c)))); });
  function mline(k,col){ var a=[]; for(var i=0;i<d.length;i++){ var s=cs.slice(Math.max(0,cs.length-d.length+i-k+1),cs.length-d.length+i+1); if(s.length<k){a.push(null);continue;} a.push(s.reduce(function(t,v){return t+v[4];},0)/k); }
    g.strokeStyle=col; g.lineWidth=1.3; g.beginPath(); var st=false; a.forEach(function(v,i){ if(v==null)return; var x=i*bw+bw/2; if(!st){g.moveTo(x,y(v));st=true;} else g.lineTo(x,y(v)); }); g.stroke(); g.lineWidth=1; }
  mline(20,'#f0b90b'); mline(60,'#a78bfa');
  if(L){ var ly=-99; [[L.tg,'#4a9eff','목표'],[L.b1,'#2ebd85','1차'],[L.b2,'#22a06b','2차'],[L.st,'#f6465d','손절']].filter(function(z){ return z[0]!=null; }).forEach(function(z){ var yy=y(z[0]); g.setLineDash([5,4]); g.strokeStyle=z[1]; g.beginPath(); g.moveTo(0,yy); g.lineTo(PW,yy); g.stroke(); g.setLineDash([]);
    var ty=Math.max(yy-3,ly+12); ly=ty; // 가격이 붙어 있으면 이름표가 겹치지 않게 아래로 민다
    var txt=z[2]+' '+(L.usd?_usd(z[0]):z[0].toLocaleString()); g.font='bold 10.5px sans-serif'; var tw=g.measureText(txt).width; g.fillStyle='rgba(0,0,0,.0)';
    g.fillStyle=getComputedStyle(cv).backgroundColor&&getComputedStyle(cv).backgroundColor!=='rgba(0, 0, 0, 0)'?getComputedStyle(cv).backgroundColor:'rgba(127,127,127,.12)'; g.fillRect(PW-tw-8,ty-10,tw+6,13);
    g.fillStyle=z[1]; g.fillText(txt,PW-tw-5,ty); }); }
  g.fillStyle=fa; g.font='10px sans-serif'; g.fillText(d.length+'일 · ━ 20일선(노랑) ━ 60일선(보라) · 오른쪽 막대 = 매물대(120일)',4,H-4);
}
/* 이대로면 — 예상 수익 · 예상 경로 · 지금 경로 대비 위치 (feeds/levels-model*.json · track-codes*.json, 2026-10-13) */
var _RULE_NM=function(k){ if(!k)return ''; var a=k.split('|'), t=a[2], t1=a[3], be=a[4]==='be';
  var tn=function(t){ return t==='hold'?'없음(보유 끝 정리)':t==='hi52'?'52주 고점':t==='hi20'?'최근 20일 고점':t==='vp'?'위쪽 매물대':'1차+'+t.slice(3)+'ATR'; };
  return '1차 매수 '+(a[0]==='ma20'?'20일선':'60일선')+' · 손절 2차 매수−'+a[1].slice(1)+'ATR'+(t1?' · 1차 매도(절반) '+tn(t1):'')+' · '+(t1?'2차 매도':'목표')+' '+tn(t)+(be?' · 1차 매도 뒤 손절을 매수가로':''); };
/* 가격 사다리 (2026-10-19 사용자 결정: 1차·2차 매수 / 1차·2차 매도를 직관적으로) — 손절 ─ 2차 매수 ─ 1차 매수 ─ 현재가 ─ 1차 매도 ─ 2차 매도 를 한 줄 눈금 위에 */
function _ladder(v,US,compact){ if(!v||v.b1==null)return '';
  var M=function(p){ return p==null?'—':US?_usd(p):Math.round(p).toLocaleString(); }, px=v.px;
  var P=[['st','손절','#8a94a6'],['b2','2차 매수','#2b6cff'],['b1','1차 매수','#2b6cff'],['px','현재가','var(--ink)'],['tg1','1차 매도','#e5384d'],['tg','2차 매도','#e5384d']].filter(function(q){ return v[q[0]]!=null; });
  var vals=P.map(function(q){return v[q[0]];}), lo=Math.min.apply(null,vals), hi=Math.max.apply(null,vals), sp=(hi-lo)||1, X=function(p){ return ((p-lo)/sp*92+4).toFixed(1); };
  var seg=function(a,b,col){ if(a==null||b==null)return ''; var x1=Math.min(X(a),X(b)), x2=Math.max(X(a),X(b)); return '<div style="position:absolute;top:'+(compact?9:13)+'px;height:6px;left:'+x1+'%;width:'+(x2-x1)+'%;background:'+col+';border-radius:3px"></div>'; };
  var bar='<div style="position:relative;height:'+(compact?24:32)+'px;margin:'+(compact?'2px 0':'4px 0 2px')+'"><div style="position:absolute;left:2%;right:2%;top:'+(compact?11:15)+'px;height:2px;background:var(--line)"></div>'
    +seg(v.st,v.b2,'rgba(138,148,166,.45)')+seg(v.b2,v.b1,'rgba(43,108,255,.55)')+seg(v.tg1!=null?v.tg1:v.tg,v.tg,'rgba(229,56,77,.55)')
    +P.map(function(q){ var me=q[0]==='px'; return '<div title="'+q[1]+' '+M(v[q[0]])+'" style="position:absolute;left:'+X(v[q[0]])+'%;top:'+(compact?(me?3:6):(me?5:9))+'px;width:'+(me?12:10)+'px;height:'+(me?18:14)+'px;margin-left:-'+(me?6:5)+'px;border-radius:'+(me?'3px':'50%')+';background:'+(me?'var(--panel)':q[2])+';border:2px solid '+q[2]+'"></div>'; }).join('')+'</div>';
  var cells=P.map(function(q){ var p=v[q[0]], d=q[0]==='px'?null:(p/px-1)*100;
    return '<div style="flex:1;min-width:'+(compact?'62px':'78px')+';text-align:center"><div style="font-size:'+(compact?'10.5px':'11.5px')+';font-weight:800;color:'+q[2]+'">'+q[1]+'</div><div style="font-size:'+(compact?'12px':'14px')+';font-weight:800;font-variant-numeric:tabular-nums">'+M(p)+'</div>'
      +(d==null?'<div style="font-size:10.5px;color:var(--faint)">'+(compact?'종가':'기준')+'</div>':'<div style="font-size:10.5px;font-weight:700" class="'+(d>=0?'up':'down')+'">'+(d>=0?'+':'')+d.toFixed(1)+'%</div>')+'</div>'; }).join('');
  if(window.innerWidth<=700){ // 폰: 6칸 대신 매수·매도·손절 3칸 크게 (2026-10-19 사용자 '폰 전체 정리')
    var pc=function(p){ if(p==null)return ''; var d=(p/px-1)*100; return '<small class="'+(d>=0?'up':'down')+'" style="font-weight:700">'+(d>=0?'+':'')+d.toFixed(1)+'%</small>'; };
    var C=function(lab,col,a,b){ return '<div style="flex:1;min-width:0;text-align:center;padding:4px 2px;border-radius:8px;background:var(--panel2)"><div style="font-size:11.5px;font-weight:800;color:'+col+'">'+lab+'</div>'
      +'<div style="font-size:14px;font-weight:800;font-variant-numeric:tabular-nums">'+M(a)+' '+pc(a)+'</div>'+(b!=null?'<div style="font-size:12.5px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--sub)">'+M(b)+' '+pc(b)+'</div>':'')+'</div>'; };
    return bar+'<div style="display:flex;gap:5px">'+C('매수 1차·2차','#2b6cff',v.b1,v.b2)+C(v.tg1!=null?'매도 1차·2차':'목표','#e5384d',v.tg1!=null?v.tg1:v.tg,v.tg1!=null?v.tg:null)+C('손절','#8a94a6',v.st,null)+'</div>'
      +'<div style="font-size:11px;color:var(--faint);text-align:right;margin-top:2px">'+(compact?'종가':'현재가')+' '+M(px)+'</div>'; }
  return bar+'<div style="display:flex;gap:2px;flex-wrap:nowrap;overflow-x:auto">'+cells+'</div>'; }
/* 오늘 추천 = 가격 사다리 목록 (stock-picks*.json top 20) — 누르면 아래로 펼침 */
function _ladderList(US){ var k=US?'US':'KR', p=_PK[k];
  if(p===undefined){ _PK[k]=null; _loadJ('feeds/stock-picks'+(US?'-us':'')+'.json').then(function(j){ _PK[k]=j||false; if(_recoUS()===US&&typeof renderReco==='function')renderReco(); }); return '<div style="color:var(--faint);font-size:12.5px;padding:12px 0">불러오는 중…</div>'; }
  if(!p||!p.top||!p.top.length)return '<div style="color:var(--faint);font-size:12.5px;padding:12px 0">오늘 추천이 아직 없어요</div>';
  var lr=p.lvRule||{}, liq=US?'거래대금 $'+Math.round(p.minTv*100)+'M↑':'거래대금 '+p.minTv+'억↑'+(p.noDown?' · 하락 추세 제외':'');
  var note=lr.adj?'<div style="font-size:12px;margin:2px 0 8px;padding:7px 10px;border-radius:9px;background:var(--panel2);border:1px solid var(--line2)">😱 지금 시장 심리 <b>'+(lr.zone==='fear'?'공포':'탐욕')+'</b>(공포탐욕 '+Math.round(lr.fg)+') — 백테스트로 고른 보정 적용: <b>'+esc(lr.adj)+'</b></div>':'';
  var rows=p.top.map(function(x,i){ var d=+x.day||0, v=x.lv?{st:x.lv.st,b2:x.lv.b2,b1:x.lv.b1,px:x.px,tg1:x.lv.tg1,tg:x.lv.tg}:null, ex=x.ex;
    return '<div class="ld-item'+(i>=3?' ld-extra':'')+'"><div class="ld-r" onclick="_recoToggle(\''+x.c+'\')"><div class="ld-h"><span class="ld-i">'+(i+1)+'</span><b class="ld-s">'+x.total+'</b><b class="ld-n">'+esc(x.n)+'</b><span class="ld-d '+(d>=0?'up':'down')+'">'+(d>=0?'+':'')+d.toFixed(2)+'%</span>'
      +(ex&&ex.ret!=null?'<span class="ld-e">예상 '+(ex.ret>=0?'+':'')+(ex.ret*100).toFixed(1)+'% · 이길 확률 '+Math.round(ex.win*100)+'%</span>':'')+'<span class="ld-tv">20일 평균 거래대금 '+(x.tv20==null?'자료 없음':US?'$'+(x.tv20*100).toLocaleString('en-US',{maximumFractionDigits:1})+'M':Number(x.tv20).toLocaleString('ko-KR',{maximumFractionDigits:1})+'억')+'</span><span class="ld-c">▾</span></div>'
      +(v?_ladder(v,US,true):'<div style="font-size:12px;color:var(--faint)">가격 계산 자료 없음</div>')+'</div><div id="rx-'+x.c+'" style="display:none"></div></div>'; }).join('');
  var weak=(p.weak||[]).map(function(x,i){ var op=US?'openStock(\''+x.c+'\',{n:\''+esc(x.n).replace(/'/g,'')+'\',mk:\''+x.mk+'\'})':'openStock(\''+x.c+'\')';
    return '<span class="wk" onclick="'+op+'"><b>'+x.total+'</b> '+esc(x.n)+'</span>'; }).join('');
  return '<style>.ld-r{padding:10px 4px 8px;border-top:1px solid var(--line2);cursor:pointer}.ld-r:hover{background:var(--panel2)}.ld-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.ld-i{width:20px;text-align:right;color:var(--faint);font-weight:700;font-size:12px}'
    +'.ld-s{min-width:26px;text-align:center;color:#2ebd85;font-size:14px}.ld-n{font-size:15px}.ld-d{font-size:12.5px;font-weight:700}.ld-e{font-size:11.5px;color:var(--sub);margin-left:auto}.ld-c{color:var(--faint);font-size:12px}'
    +'.wk{display:inline-block;font-size:12px;padding:4px 9px;margin:3px;border:1px solid var(--line2);border-radius:999px;cursor:pointer}.wk b{color:#f6465d}</style>'
    +'<div class="ld-legend" style="font-size:12px;color:var(--faint);margin:2px 0 4px">📈 오늘 추천 '+p.top.length+'종목 · '+liq+' · 막대 = <span style="color:#8a94a6">손절</span> · <span style="color:#2b6cff">매수 구간</span> · □ 현재가 · <span style="color:#e5384d">매도 구간</span> · 누르면 이유·차트가 펼쳐져요</div>'
    +'<div class="ld-list">'+rows+'</div><button class="ui-more-reco" type="button" onclick="uiMoreReco(this)" aria-expanded="false">추천 전체 보기</button>'+note+'<details style="margin-top:12px"><summary style="cursor:pointer;font-size:13px;font-weight:800">📉 매수 금지 하위 '+(p.weak||[]).length+' (점수 낮은 순)</summary><div style="margin-top:6px">'+weak+'</div></details>'; }

function _rxExpect(L,US,code){
  var e=L&&L.ex, M=L&&L.M; if(!e)return '';
  var pc=function(v){ return v==null?'—':Math.round(v*100)+'%'; }, sg=function(v){ return v==null?'—':(v>=0?'+':'')+(v*100).toFixed(1)+'%'; };
  var Mo=function(v){ return US?_usd(v):(+v).toLocaleString()+'원'; };
  var rows=e.band.filter(function(b){ return [5,20,60].indexOf(b[0])>=0; }).map(function(b){ return '<tr><td class="l">'+b[0]+'거래일 뒤</td><td>'+Mo(b[2])+' ~ '+Mo(b[4])+'</td><td style="color:var(--faint)">'+Mo(b[1])+' ~ '+Mo(b[5])+'</td></tr>'; }).join('');
  var tc=_TCODES[US?'US':'KR'], p=tc&&tc.items&&tc.items[code]&&tc.items[code].p, ZN={'2':'예상보다 크게 위 ↑↑','1':'예상보다 위 ↑','0':'예상 범위 안 ✓','-1':'예상보다 아래 ↓','-2':'예상보다 크게 아래 ↓↓'};
  var posTxt=p&&p.z!=null?'<div style="margin-top:6px;font-size:12.5px">지금 위치: <b>'+ZN[p.z]+'</b> <span style="color:var(--faint)">('+(+p.d.slice(4,6))+'/'+(+p.d.slice(6,8))+' 추천 뒤 '+p.e+'거래일)</span></div>':'';
  return '<div style="margin-top:10px;padding:10px 12px;border-radius:10px;border:1px solid var(--line2);background:var(--panel,transparent)">'
    +'<div style="font-weight:800;font-size:13px">📊 이대로면</div>'
    +'<div style="font-size:12.5px;line-height:1.7;margin-top:4px">예상 수익 <b class="'+(e.ret>=0?'up':'down')+'">'+sg(e.ret)+'</b> (들어간 돈 기준) · 이긴 비율 '+pc(e.win)+' · 보통 '+e.day+'거래일<br>'
    +'목표 도달 <b>'+pc(e.hit)+'</b>(닿으면 '+sg(e.tgPct)+') · 손절 '+pc(e.stop)+'('+sg(e.stPct)+') · 1차 체결 '+pc(e.fill1)+'</div>'
    +'<table style="width:100%;font-size:12px;margin-top:6px"><thead><tr><th class="l">예상 경로</th><th>가운데 절반(25~75%)</th><th>넓게(10~90%)</th></tr></thead><tbody>'+rows+'</tbody></table>'+posTxt
    +'<div style="font-size:10.5px;color:var(--faint);margin-top:6px">과거 3년 비슷한 변동성의 추천 종목이 실제로 움직인 결과예요. 규칙('+_RULE_NM(M&&M.rule.key)+')과 경로는 매주 스스로 다시 골라요'+(M&&M.updated?' · '+M.updated.slice(0,10)+' 기준':'')+'.</div></div>';
}
function _rxHTML(x,DT,NW,IN,cs,tcT){
  var P=function(v,d){ return v==null?'—':'<b class="'+(v>=0?'up':'down')+'">'+(v>=0?'+':'')+(+v).toFixed(d==null?1:d)+'%</b>'; };
  var US=!!x.us, sc=_recoSc()||{}, dt=(DT&&DT.items&&DT.items[x.c])||{}, fr=dt.fr||[], fin=dt.fin, it=(sc.items||{})[x.c]||[];
  var M=function(v){ return US?_usd(v):(+v).toLocaleString()+'원'; };
  var ind=null; if(dt.ind&&IN&&IN.items)IN.items.forEach(function(r){ if(r[0]===dt.ind)ind=r; });
  var news=(NW&&NW.items&&NW.items[x.c])||[];
  if(!news.length&&typeof relatedNews==='function')news=relatedNews(x.n).slice(0,3).map(function(n){return [n.title,'',null,n.link];});
  var L=_rxLevels(cs,US); if(L)L.usd=US;
  var sec=function(t,body){ return '<div style="flex:1;min-width:250px;background:var(--panel2);border:1px solid var(--line2);border-radius:12px;padding:12px 14px"><div style="font-weight:800;font-size:13px;margin-bottom:8px">'+t+'</div>'+body+'</div>'; };
  // ① 왜 (점수 이유 + 섹터·수급·뉴스를 한 문단으로)
  var why=[];
  if(x.view==='추천')why.push('전 종목 상위 20% 점수('+x.total+'점)라 <b>추천</b>이에요.'); else if(x.view==='매수 금지')why.push('전 종목 하위 20% 점수('+x.total+'점)라 <b>매수 금지</b>예요.'); else why.push(x.total+'점으로 <b>중립</b>이에요.');
  if(x.good.length)why.push('강점: '+x.good.map(esc).join(', ')+'.'); if(x.bad.length)why.push('약점: '+x.bad.map(esc).join(', ')+'.');
  if(US&&dt.indN)why.push('업종은 '+esc(dt.indN)+'이에요.');
  var cons=dt.cons, earn=dt.earn, qf=dt.qfin;
  var _cr=function(r){ return r>=4.5?'적극 매수':r>=3.5?'매수':r>=2.5?'중립':r>=1.5?'매도':'적극 매도'; };
  var _dd=function(d){ var t=new Date(+d.slice(0,4),+d.slice(4,6)-1,+d.slice(6,8)), n=new Date(); n.setHours(0,0,0,0); return Math.round((t-n)/864e5); };
  if(US&&cons&&cons.r!=null)why.push('애널리스트 평균 의견은 <b>'+_cr(cons.r)+'</b>('+cons.r.toFixed(2)+'/5)'+(cons.t&&L?', 평균 목표주가는 현재가보다 '+((cons.t/L.px-1)*100>=0?'+':'')+((cons.t/L.px-1)*100).toFixed(0)+'%예요.':'예요.'));
  if(US&&earn&&_dd(earn[0])>=0&&_dd(earn[0])<=14)why.push('⚠ <b>'+(+earn[0].slice(4,6))+'/'+(+earn[0].slice(6,8))+' 실적 발표</b>('+(_dd(earn[0])===0?'오늘':'D-'+_dd(earn[0]))+')가 있어 그 전후로 크게 움직일 수 있어요.');
  if(US&&it[15]!=null)why.push('1년 전부터 한 달 전까지 '+(it[15]>=0?'+':'')+it[15]+'% 움직였어요.');
  if(ind)why.push('업종('+esc(ind[1])+')은 오늘 '+(ind[2]>=0?'+':'')+ind[2].toFixed(2)+'%, 이 종목은 '+(x.day==null?'—':((x.day>=0?'+':'')+x.day.toFixed(2)+'%'))+(x.day!=null?(x.day>ind[2]?' — 업종보다 강해요.':' — 업종보다 약해요.'):''));
  if(fr[0]!=null&&fr[1]!=null){ var s5=fr[0]+fr[1]; why.push('최근 5일 외국인·기관 순매수는 거래대금의 '+(s5>=0?'+':'')+s5.toFixed(1)+'%'+(s5>=3?'로 매수 우위예요.':s5<=-3?'로 매도 우위예요.':'로 뚜렷하지 않아요.')); }
  if(news.length)why.push('최근 기사: "'+esc(news[0][0])+'"');
  var whyBox='<div style="font-size:13px;line-height:1.75;color:var(--sub)">'+why.join(' ')+'</div><div style="font-size:11px;color:var(--faint);margin-top:6px">'+(US?'점수는 1년 모멘텀·흑자 여부만으로 매겨요. 업종·뉴스는 상황 설명용이에요.':'점수는 안정성·고점 근접만으로 매겨요. PER·업종·수급·뉴스는 상황 설명용이에요.')+'</div>';
  // ② 수급 비율
  var bar=function(lab,v){ var w=Math.min(50,Math.abs(v||0)*2); return '<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin:5px 0"><span style="width:76px;color:var(--sub)">'+lab+'</span><div style="flex:1;position:relative;height:9px;background:var(--panel,#0000);border-radius:5px"><div style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--line2)"></div>'
    +(v==null?'':'<div style="position:absolute;top:0;bottom:0;border-radius:5px;'+(v>=0?'left:50%;':'right:50%;')+'width:'+w+'%;background:'+(v>=0?'var(--up)':'var(--down)')+'"></div>')+'</div><span style="width:58px;text-align:right">'+P(v)+'</span></div>'; };
  var flowBox=US?'<div style="font-size:12px;color:var(--faint);line-height:1.6">미국 시장은 외국인·기관 매매 자료가 공개되지 않아요.</div>':fr.length?(bar('외국인 5일',fr[0])+bar('기관 5일',fr[1])+bar('외국인 20일',fr[2])+bar('기관 20일',fr[3])+(fr.length>4?bar('외국인 60일',fr[4])+bar('기관 60일',fr[5]):'')+'<div style="font-size:11px;color:var(--faint);margin-top:4px">순매수 금액 ÷ 같은 기간 거래대금 · '+_vsDate(DT.date)+' 기준</div>'):'<div style="font-size:12px;color:var(--faint)">수급 자료 없음</div>';
  // ③ 매수·손절 가격
  var lv=function(lab,p,col){ var d=L?(p/L.px-1)*100:null; return '<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-top:1px solid var(--line2)"><span style="font-weight:800;color:'+col+'">'+lab+'</span><span><b style="font-size:15px">'+M(p)+'</b> <span style="font-size:11.5px;color:var(--faint)">현재가 대비 '+(d>=0?'+':'')+d.toFixed(1)+'%</span></span></div>'; };
  var lvBox=L?('<div style="font-size:12px;color:var(--faint);margin-bottom:4px">현재가 '+M(L.px)+' · 하루 평균 변동폭(ATR) '+(US?_usd(Math.round(L.atr*100)/100):Math.round(L.atr).toLocaleString()+'원')+'</div>'+(L.tg!=null?lv('목표 (팔 곳)',L.tg,'#4a9eff'):'')+lv('1차 매수',L.b1,'#2ebd85')+lv('2차 매수',L.b2,'#22a06b')+lv('손절',L.st,'#f6465d')+_rxExpect(L,US,x.c)
    +'<div style="font-size:11px;color:var(--faint);margin-top:6px;line-height:1.6">규칙: '+(L.M?_RULE_NM(L.M.rule.key):'1차 60일선 · 손절 2차−2ATR')+' · 1차 50%·2차 50% 나눠 사기 · 2차 = 그 아래 가장 큰 매물대('+L.b2src+') · 목표에 닿으면 팔고, 아니면 60거래일(약 3개월)째 정리.</div>'+(US?(_lvVerify1(_US.btl60)||_lvVerify1(_US.btl)):_lvVerify())):'<div style="font-size:12px;color:var(--faint)">일봉을 불러오지 못했어요</div>';
  // ④ 섹터
  var secBox=US?(dt.indN?'<div style="font-size:15px;font-weight:800">'+esc(dt.indN)+'</div><div style="font-size:12px;color:var(--sub);margin-top:4px">이 종목 오늘 '+P(x.day,2)+'</div><div style="font-size:11px;color:var(--faint);margin-top:6px">미장은 업종 등락 자료가 없어 업종 이름만 보여줘요</div>':'<div style="font-size:12px;color:var(--faint)">업종 자료 없음</div>'):ind?('<div style="font-size:15px;font-weight:800">'+esc(ind[1])+' '+P(ind[2],2)+'</div><div style="font-size:12px;color:var(--sub);margin-top:4px">상승 '+ind[3]+' · 하락 '+ind[4]+' · 전체 '+ind[5]+'종목</div>'
    +'<div style="font-size:12px;color:var(--sub);margin-top:2px">이 종목 '+P(x.day,2)+'</div>'+_rxIndRank(IN,ind)):'<div style="font-size:12px;color:var(--faint)">업종 자료 없음</div>';
  // ⑤ 성장률
  var finBox='<div style="font-size:12px;color:var(--faint)">재무 자료 없음</div>';
  if(fin&&fin.y&&fin.y.length>=2){ var g=function(a,i){ return (a&&a[i]!=null&&a[i-1])?((a[i]/Math.abs(a[i-1])-1)*100):null; };
    var head='<tr><th class="l"></th>'+fin.y.slice(1).map(function(y){return '<th>'+y.replace('E',' 예상')+'</th>';}).join('')+'</tr>';
    var rw=function(lab,a){ return '<tr><td class="l">'+lab+'</td>'+fin.y.slice(1).map(function(_,k){ return '<td>'+P(g(a,k+1))+'</td>'; }).join('')+'</tr>'; };
    finBox='<table style="width:100%;font-size:12px"><thead>'+head+'</thead><tbody>'+rw((fin.lab?fin.lab[0]:'매출')+' 성장률',fin.rev)+rw((fin.lab?fin.lab[1]:'영업이익')+' 성장률',fin.op)+rw((fin.lab?fin.lab[2]:'EPS')+' 성장률',fin.eps)+'</tbody></table><div style="font-size:11px;color:var(--faint);margin-top:4px">전년 대비 · 연간'+(US?' · 회계연도 기준':' · 예상은 증권사 컨센서스')+'</div>'; }
  // 미장: 애널리스트 · 실적 발표일 · 분기 실적
  var B$=function(v){ if(v==null)return '—'; var a=Math.abs(v); return (v<0?'-':'')+'$'+(a>=1000?(a/1000).toFixed(1)+'B':Math.round(a)+'M'); };
  var consBox=(cons&&cons.r!=null)?('<div style="font-size:15px;font-weight:800">'+_cr(cons.r)+' <span style="font-size:12px;color:var(--faint);font-weight:600">'+cons.r.toFixed(2)+' / 5</span></div>'
      +'<div style="position:relative;height:8px;background:var(--panel,#0000);border:1px solid var(--line2);border-radius:5px;margin:8px 0 4px"><div style="position:absolute;left:'+((cons.r-1)/4*100).toFixed(0)+'%;top:-4px;width:3px;height:14px;background:#4a9eff;border-radius:2px"></div></div><div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--faint)"><span>매도</span><span>중립</span><span>매수</span></div>'
      +(cons.t?'<div style="font-size:12.5px;color:var(--sub);margin-top:8px">평균 목표주가 <b>'+_usd(cons.t)+'</b>'+(L?' · 현재가 대비 '+P((cons.t/L.px-1)*100,0):'')+'</div><div style="font-size:11.5px;color:var(--faint)">최저 '+(cons.lo?_usd(cons.lo):'—')+' ~ 최고 '+(cons.hi?_usd(cons.hi):'—')+'</div>':'')
      +'<div style="font-size:11px;color:var(--faint);margin-top:6px">증권사 평균(1 적극 매도 ~ 5 적극 매수) · '+esc(cons.d||'')+' 기준 · 점수에는 반영 안 함</div>')
    :'<div style="font-size:12px;color:var(--faint)">애널리스트 의견 없음</div>';
  var earnBox=earn?(function(){ var dd=_dd(earn[0]); return '<div style="font-size:15px;font-weight:800">'+(+earn[0].slice(4,6))+'월 '+(+earn[0].slice(6,8))+'일 '+(earn[1]?'<span style="font-size:12px;color:var(--sub)">('+earn[1]+')</span>':'')+'</div>'
      +'<div style="font-size:12.5px;margin-top:4px;font-weight:700;color:'+(dd<=7?'var(--up)':'var(--sub)')+'">'+(dd<0?'발표 지남':dd===0?'오늘 발표':'D-'+dd)+'</div>'
      +(earn[2]?'<div style="font-size:12px;color:var(--sub);margin-top:4px">EPS 예상 '+esc(earn[2])+'</div>':'')+'<div style="font-size:11px;color:var(--faint);margin-top:6px">미국 현지 날짜 · 나스닥 실적 달력 · 발표 전후엔 주가 변동이 커요</div>'; })()
    :'<div style="font-size:12px;color:var(--faint)">앞으로 3주 안에 예정된 발표 없음</div>';
  var qBox='<div style="font-size:12px;color:var(--faint)">분기 실적 없음</div>';
  if(qf&&qf.q&&qf.q.length){ var nq=qf.q.length, yo=function(a){ return (a&&a[nq-1]!=null&&a[0])?((a[nq-1]/Math.abs(a[0])-1)*100):null; };
    qBox='<div style="overflow-x:auto"><table style="width:100%;font-size:12px"><thead><tr><th class="l"></th>'+qf.q.map(function(k){ return '<th>'+k.slice(2,4)+'.'+(+k.slice(5,7))+'</th>'; }).join('')+(nq>=5?'<th>1년 전 대비</th>':'')+'</tr></thead><tbody>'
      +[['매출',qf.rev],['영업이익(EBIT)',qf.op],['순이익',qf.ni]].map(function(r){ return '<tr><td class="l">'+r[0]+'</td>'+r[1].map(function(v){ return '<td'+(v!=null&&v<0?' class="down"':'')+'>'+B$(v)+'</td>'; }).join('')+(nq>=5?'<td>'+P(yo(r[1]),0)+'</td>':'')+'</tr>'; }).join('')
      +'</tbody></table></div><div style="font-size:11px;color:var(--faint);margin-top:4px">분기 끝 날짜 기준 · B = 10억 달러, M = 100만 달러</div>'; }
  // ⑥ 매물대
  var vpBox=L?(L.zones.map(function(z,i){ var inside=L.px>=z.lo&&L.px<z.hi, above=L.px>=z.hi;
      return '<div style="display:flex;justify-content:space-between;font-size:12.5px;padding:4px 0;border-top:'+(i?'1px solid var(--line2)':'none')+'"><span>'+(US?_usd(Math.round(z.lo*100)/100)+' ~ '+_usd(Math.round(z.hi*100)/100):_tick(z.lo).toLocaleString()+' ~ '+_tick(z.hi).toLocaleString()+'원')+'</span><span style="color:var(--faint)">거래량 '+(z.share*100).toFixed(0)+'% · '+(inside?'<b>현재가 위치</b>':above?'아래 지지대':'위 저항대')+'</span></div>'; }).join('')
    +'<div style="font-size:11px;color:var(--faint);margin-top:4px">최근 120일 가격대별 거래량 상위 3구간</div>'):'<div style="font-size:12px;color:var(--faint)">—</div>';
  // ⑦ 뉴스
  var newsBox=news.length?news.map(function(n){ var t=n[2]?String(n[2]):''; var tt=t.length>=12?(+t.slice(4,6))+'/'+(+t.slice(6,8))+' '+t.slice(8,10)+':'+t.slice(10,12):'';
      return '<a href="'+esc(n[3]||'#')+'" target="_blank" rel="noopener" style="display:block;padding:6px 0;border-top:1px solid var(--line2);text-decoration:none;color:var(--ink)"><div style="font-size:12.5px;font-weight:700;line-height:1.5">'+esc(n[0])+'</div><div style="font-size:11px;color:var(--faint)">'+esc(n[1]||'')+(tt?' · '+tt:'')+'</div></a>'; }).join(''):'<div style="font-size:12px;color:var(--faint)">관련 뉴스 없음</div>';
  setTimeout(function(){ var cv=document.getElementById('rxc-'+x.c); if(cv){ cv._draw=function(){ _rxDraw(cv,cs,L); }; cv._draw(); } },0);
  // 펼침 순서 (2026-10-19 사용자 결정: 난해하게 널부러진 느낌 → 정리) — ① 가격 사다리 ② 차트 ③ 왜 ④ 수급·섹터·실적 ⑤ 뉴스 · 나머지는 '자세히'
  var row=function(){ return '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'+Array.prototype.slice.call(arguments).join('')+'</div>'; };
  var ladBox=L?(_ladder({st:L.st,b2:L.b2,b1:L.b1,px:L.px,tg1:L.tg1,tg:L.tg},US,false)
      +(L.adj?'<div style="font-size:12px;margin-top:8px;color:var(--sub)">😱 지금 시장 심리 <b>'+(L.zone==='fear'?'공포':'탐욕')+'</b> → 백테스트로 고른 보정 적용: <b>'+esc(L.adj)+'</b></div>':'')
      +'<div style="font-size:12px;margin-top:8px;line-height:1.7;color:var(--sub)">① <b style="color:#2b6cff">1차 매수</b>에 절반, <b style="color:#2b6cff">2차 매수</b>에 나머지 절반 지정가 · ② '+(L.tg1!=null?'<b style="color:#e5384d">1차 매도</b>에 닿으면 산 물량 절반 매도'+(L.be?'(그 뒤 손절선을 평균 매수가로 올림)':'')+' · ③ <b style="color:#e5384d">2차 매도</b>에 나머지 매도':'<b style="color:#e5384d">목표</b>에 닿으면 매도')+' · <b style="color:#8a94a6">손절</b>에 닿으면 전부 정리 · 60거래일 안에 안 닿으면 정리</div>')
    :'<div style="font-size:12px;color:var(--faint)">일봉이 없어 가격을 계산하지 못했어요</div>';
  return '<div style="padding:12px 4px 16px;border-top:1px dashed var(--line2)">'
    +row(sec('🎯 가격 사다리 — 언제 사고 언제 파나',ladBox))
    +row(sec('📈 차트',(cs.length?_rxChart(x.c,cs,L):'<div style="font-size:12px;color:var(--faint)">일봉을 불러오지 못했어요</div>')))
    +row(sec('🧭 왜 '+x.view+'인가',whyBox))
    +(US?row(sec('🧑‍💼 애널리스트 의견',consBox),sec('🗓 실적 발표',earnBox),sec('📊 성장률',finBox)):row(sec('🧱 거래대금 대비 순매수',flowBox),sec('🏭 섹터',secBox),sec('📊 성장률',finBox)))
    +row(sec('📰 관련 뉴스',newsBox))
    +'<details style="margin-top:10px"><summary style="cursor:pointer;font-size:13px;font-weight:800;padding:6px 2px">📂 자세히 — 예상 수익·경로 · 규칙 검증 · 매물대 · 추천일별 결과'+(US?' · 분기 실적':'')+'</summary>'
      +row(sec('📊 이대로면 · 규칙',lvBox),sec('🪜 매물대',vpBox))+(US?row(sec('📋 분기 실적 (최근 5분기)',qBox)):'')+(tcT||'')+'</details>'
    +'<div style="display:flex;gap:8px;margin-top:10px"><button class="tf" onclick="openStock(\''+x.c+'\''+(US?',{n:\''+esc(x.n).replace(/'/g,'')+'\',mk:\''+x.mk+'\'}':'')+')">종목 화면 열기 →</button><button class="tf" onclick="_recoToggle(\''+x.c+'\')">접기</button></div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:8px">교육용 참고 정보이며 매매 신호가 아닙니다 · 투자 판단과 책임은 본인에게 있습니다.</div></div>';
}
var _BTL=null; _loadJ('feeds/backtest-levels.json').then(function(j){ _BTL=j; }); _loadJ('feeds/backtest-levels-60.json').then(function(j){ _BTL60=j; });
function _lvVerify(){ return _lvVerify1(_BTL60)||_lvVerify1(_BTL); } // 보유 기준 60일(10/8 사용자 결정)
function _lvVerify1(_BTL){ var r=_BTL&&(_BTL.rules||[]).filter(function(x){return x.adopt;})[0]; if(!r)return '';
  return '<div style="font-size:11.5px;color:var(--sub);margin-top:6px;padding:7px 9px;border-radius:8px;background:var(--panel,transparent);border:1px solid var(--line2)">🧪 검증('+_ymd(_BTL.period[0])+'~'+_ymd(_BTL.period[1])+', 추천 종목 '+(r.n||0).toLocaleString()+'건, '+_BTL.horizon+'일): 1차 체결 '+r.fill1+'% · 2차 '+r.fill2+'% · 손절 '+r.stopRate+'% · 승률 '+r.win+'% · 평균 <b class="'+(r.retInv>=0?'up':'down')+'">'+(r.retInv>=0?'+':'')+r.retInv.toFixed(2)+'%</b> · 하위 5% '+r.worst5+'%</div>'; }
function _btlHTML(b){ if(!b||!b.rules)return ''; var P=function(x){ return '<b class="'+(x>=0?'up':'down')+'">'+(x>=0?'+':'')+x.toFixed(2)+'%</b>'; };
  var rows=b.rules.map(function(r){ return '<tr'+(r.adopt?' style="background:var(--panel2)"':'')+'><td class="l">'+(r.adopt?'✅ ':'')+esc(r.nm)+'</td><td>'+r.stopRate+'%</td><td>'+(r.recovered==null?'—':r.recovered+'%')+'</td><td>'+P(r.retInv)+'</td><td>'+r.win+'%</td><td>'+r.worst5+'%</td><td>'+P(r.first.retInv)+' / '+P(r.second.retInv)+'</td></tr>'; }).join('');
  var h=b.rules[0];
  return '<div class="card" style="margin-top:14px"><div class="ch"><h2>매수·손절 가격 검증 ('+b.horizon+'일 보유)</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+esc(b.updated)+' 검증 · 매달 1일 다시 검증</span></div></div>'
    +'<div class="pad" style="padding-top:6px;font-size:12.5px;color:var(--sub);line-height:1.65">매주 \'추천\' 종목 '+b.nPicks.toLocaleString()+'건을 그날까지의 일봉으로 가격을 정해 다음 날부터 '+b.horizon+'거래일 모의매매했어요 (1차 50%·2차 50% 지정가, 손절가 닿으면 매도, '+b.horizon+'일째 종가 정리). 비교: 같은 종목을 다음 날 시가에 사서 보유 '+P(h.hold)+' · 같은 날 전 종목 평균 '+P(h.mkt)+'.'
    +'<div style="overflow-x:auto;margin-top:8px"><table class="btl-t" style="width:100%;font-size:12.5px"><thead><tr><th class="l">규칙</th><th>손절</th><th>손절 후 회복</th><th>평균 수익</th><th>승률</th><th>하위 5%</th><th>앞 / 뒤 절반</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
    +'<div style="font-size:11.5px;color:var(--faint);margin-top:6px">평균 수익 = 실제로 산 돈 기준 · 손절 후 회복 = 손절된 것 중 '+b.horizon+'일 뒤 손절가 위로 돌아온 비율 · 거래 비용·세금 미반영 · 체결은 일봉 시가·저가로 가정</div></div></div>'; }
function _rxIndRank(IN,ind){ var a=(IN.items||[]).filter(function(r){return r[5]>=3;}).sort(function(p,q){return q[2]-p[2];}), k=-1; a.forEach(function(r,i){ if(r[0]===ind[0])k=i; });
  return k<0?'':'<div style="font-size:11.5px;color:var(--faint);margin-top:6px">오늘 업종 등락 순위 '+(k+1)+' / '+a.length+' (3종목 이상 업종) · '+_vsDate(String(IN.updated||'').slice(0,10).replace(/-/g,''))+' '+String(IN.updated||'').slice(11)+' 갱신</div>'; }

/* 홈 — 추천 TOP 5 (디스코드로 가는 것과 같은 목록: feeds/stock-picks.json) */
function renderHomeReco(){
  var el=$('#homeReco'); if(!el)return;
  fetch('feeds/stock-picks.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(p){
    if(!p||p.v!==2||!p.top||!p.top.length){ el.innerHTML=''; return; }
    var rows=p.top.slice(0,5).map(function(x,i){
      return '<div onclick="openStock(\''+x.c+'\')" style="display:flex;align-items:center;gap:10px;padding:8px 2px;border-top:'+(i?'1px solid var(--line2)':'none')+';cursor:pointer">'
        +'<div style="width:20px;text-align:center;font-weight:800;color:var(--faint)">'+(i+1)+'</div>'+_vsBadge(x.total,x.view,40)
        +'<div style="flex:1;min-width:0"><div style="font-weight:800;font-size:14px">'+esc(x.n)+' <span style="font-size:11px;color:var(--faint);font-weight:600">'+esc(x.mk)+'</span></div>'
        +'<div style="font-size:12px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+esc((x.good||[]).slice(0,2).join(' · ')||'—')+'</div></div>'
        +'<div style="text-align:right;font-size:12px;font-weight:700" class="'+((x.day||0)>=0?'up':'down')+'">'+((x.day||0)>=0?'+':'')+(+x.day||0).toFixed(2)+'%</div></div>'; }).join('');
    el.innerHTML='<div class="card"><div class="ch"><h2>오늘의 추천 TOP 5</h2><div class="r"><span class="more" onclick="showView(\'reco\')">전체 보기 ›</span></div></div>'
      +'<div class="pad" style="padding-top:4px">'+rows+'<div style="font-size:11px;color:var(--faint);margin-top:8px">'+_vsDate(p.date)+' 장마감 기준 · 안정성·고점 근접 · 교육용 참고, 매매 신호 아님</div></div></div>';
    if(typeof initCards==='function')setTimeout(initCards,0);
  }).catch(function(){ el.innerHTML=''; });
}
setTimeout(renderHomeReco,800);
/* 브리핑 화면 — 주요 뉴스 (feeds/news-main.json, 장중 30분마다: 네이버 증권 주요뉴스·속보) */
function renderMainNews(){ var el=$('#mainNews'); if(!el)return;
  fetch('feeds/news-main.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){
    var it=(j&&j.items)||[]; if(!it.length){ el.innerHTML=''; return; }
    var row=function(n){ var t=String(n.dt||''), tm=t.length>=12?(+t.slice(4,6))+'/'+(+t.slice(6,8))+' '+t.slice(8,10)+':'+t.slice(10,12):'';
      return '<a href="'+esc(n.url)+'" target="_blank" rel="noopener" style="display:block;padding:9px 0;border-top:1px solid var(--line2);text-decoration:none;color:var(--ink)">'
        +'<div style="font-size:13.5px;font-weight:800;line-height:1.5">'+esc(n.t)+'</div>'
        +(n.sum?'<div style="font-size:12px;color:var(--sub);line-height:1.55;margin-top:2px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">'+esc(n.sum)+'</div>':'')
        +'<div style="font-size:11px;color:var(--faint);margin-top:2px">'+esc(n.src||'')+' · '+tm+(n.cat==='flashnews'?' · 속보':'')+'</div></a>'; };
    var main=it.filter(function(n){return n.cat==='mainnews';}).slice(0,8), flash=it.filter(function(n){return n.cat!=='mainnews';}).slice(0,6);
    el.innerHTML='<div class="card" style="margin-top:16px"><div class="ch"><h2>주요 뉴스 · 기업</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+esc(j.updated||'')+' 갱신 · 네이버 증권</span></div></div>'
      +'<div class="pad" style="padding-top:2px;display:flex;gap:20px;flex-wrap:wrap"><div style="flex:1;min-width:260px"><div style="font-size:12px;font-weight:800;color:var(--faint);margin-bottom:2px">주요 뉴스</div>'+main.map(row).join('')+'</div>'
      +'<div style="flex:1;min-width:260px"><div style="font-size:12px;font-weight:800;color:var(--faint);margin-bottom:2px">실시간 속보</div>'+flash.map(row).join('')+'</div></div></div>';
    if(typeof initCards==='function')setTimeout(initCards,0);
  }).catch(function(){ el.innerHTML=''; }); }
/* ═══════════ 종목 상세 실데이터 보강 (/candles·/info·/flow·/orderbook) ═══════════
   스펙 §0-1(기존 기능 보존): 프록시 미연결·조회 실패 시 데모 화면을 그대로 두고,
   응답이 도착한 항목만 제자리에서 교체한다. 종목을 바꾸면 이전 응답은 버린다. */
let _enrichSeq=0, _realParts={};
var _chartTF='D';
var _fibOn=false; try{ _fibOn=localStorage.getItem('aurFib')==='1'; }catch(e){}
function toggleFib(){ _fibOn=!_fibOn; try{localStorage.setItem('aurFib',_fibOn?'1':'0');}catch(e){}
  var b=$('#fibBtn'); if(b)b.classList.toggle('on',_fibOn);
  if(CHART)drawStockChart(CHART.cv,CHART.r); }
function tfLabel(tf){ return {'1':'1분봉','5':'5분봉','D':'일봉','W':'주봉','M':'월봉'}[tf]||tf; }
/* 봉 전환 — /candles를 해당 tf로 재조회 후 다시 그림. 분봉은 KIS 특성상 장중 위주 */
async function loadChartTF(r,tf){
  _chartTF=tf; var cap=$('#chartCap'); window._chartPan=0; window._chartYScale=1; // 봉 전환 시 뷰 초기화
  if(cap) cap.textContent=tfLabel(tf)+' 불러오는 중…';
  if(!PROXY){ if(cap)cap.textContent=tfLabel(tf)+'(데모)'; drawStockChart($('#sChart'),r); return; }
  var isUS=r.ccy==='USD';
  var base='mkt='+(isUS?'US':'KR')+'&code='+encodeURIComponent(r.c)+(isUS?'&exch='+usExch(r.mk):'');
  var j=await proxyJson('/candles?'+base+'&tf='+tf+'&limit=120');
  if(_chartTF!==tf) return; // 그 사이 다른 봉을 눌렀으면 폐기
  if(j&&Array.isArray(j.candles)&&j.candles.length>1){
    r._candles=j.candles;
    drawStockChart($('#sChart'),r);
    if(cap) cap.textContent=tfLabel(tf)+' '+j.candles.length+'봉 (실시간) · MA5·20·60 · 하단 거래량';
  }else{
    if(cap) cap.textContent=tfLabel(tf)+' 데이터가 없습니다'+((tf==='1'||tf==='5')?' (분봉은 장중 위주라 주말·장외엔 비어있을 수 있음)':'');
  }
}
async function proxyJson(path){
  if(!PROXY) return null;
  try{ var res=await fetch(PROXY+path); if(!res.ok) return null; var j=await res.json(); return (j&&j.error)?null:j; }
  catch(e){ return null; }
}
function usExch(mk){ return mk==='NYSE'?'NYS':mk==='AMEX'?'AMS':'NAS'; }
function setMet(id,v,s,c){
  var el=$('#'+id); if(!el) return;
  var vv=el.querySelector('.v'), ss=el.querySelector('.s');
  if(vv){ vv.textContent=v; vv.className='v '+(c||''); }
  if(ss) ss.textContent=s||'';
}
function addMet(id,k,v,s,c){
  var g=$('#metGrid'); if(!g||$('#'+id)) return;
  var d=document.createElement('div'); d.className='met'; d.id=id;
  d.innerHTML='<div class="k">'+k+'</div><div class="v '+(c||'')+'">'+v+'</div><div class="s">'+(s||'')+'</div>';
  g.appendChild(d);
}
function markReal(part){
  _realParts[part]=true;
  var d=$('#stkDisc'); if(!d) return;
  var nm={chart:'차트',info:'시총·거래량·재무',flow:'투자자 수급·체결강도',book:'호가'};
  var on=Object.keys(_realParts).map(function(k){return nm[k];}).filter(Boolean);
  d.textContent='연결된 자료: '+on.join(' · ')+'. 항목별 기준일·출처를 확인해 주세요. — 표시는 자료 미제공 또는 확인 대기입니다.'+(_realParts.chart?'':' 차트 연결 미확인: 예시일 수 있어요.');
}
function applyStockFlow(r,j){
  ['m-str','m-bid','m-prog','m-inv'].forEach(function(id){setMet(id,'—','자료 미제공');});
    var got=false;
    if(hasNum(j.strength)){
      // 토스는 체결강도를 직접 주지 않아 프록시가 틱룰로 근사한다 → 근사임을 표기
      setMet('m-str',Math.round(j.strength)+(j.strengthApprox?'*':''),
        (j.strengthApprox?'근사· ':'')+(j.strength>=100?'매수 우위':'매도 우위'), j.strength>=100?'up':'down'); got=true;
    }
    if(hasNum(j.bp)){ setMet('m-bid',(j.bp>=55?'+':'')+j.bp+'%',j.bp>=55?'매수 우위':'균형',j.bp>=55?'up':''); got=true; }
    if(hasNum(j.progNet)){
      setMet('m-prog',(j.progNet>=0?'+':'')+(+j.progNet).toLocaleString('en-US'),
        '프로그램 순매수(주)'+(j.progDate?' · '+j.progDate:''), cls(j.progNet)); got=true;
    }
    if(hasNum(j.foreign)&&hasNum(j.inst)){
      var both=j.foreign>0&&j.inst>0, sell=j.foreign<0&&j.inst<0;
      setMet('m-inv', both?'동반매수':sell?'동반매도':'혼조', both?'수급 양호':'', both?'up':sell?'down':''); got=true;
    }
    var ft=flowTabReal(j);
    var el=$('#stab-flow');if(el)el.innerHTML=ft||'<p class="ui-caution">투자자 수급 자료 미제공 · 다음 갱신 때 다시 확인합니다.</p>';if(ft)got=true;
    if(got) markReal('flow');
    // /flow가 체결강도·호가를 안 줄 때(장외 등) RADAR가 이미 가진 값을 유지
    r._flow={strength:hasNum(j.strength)?j.strength:r.strength, bp:hasNum(j.bp)?j.bp:r.bidRatio,
             foreign:j.foreign,inst:j.inst,retail:j.retail,approx:j.strengthApprox,investDate:j.investDate};
    renderPressureFlow(r); renderWhy(r); if(typeof stockConfluence==='function')stockConfluence(r);
}
/* 투자자별 순매수 — 토스는 당일 누적 "수량(주)"을 준다(금액 아님) */
function flowTabReal(j){
  var rows=[['개인',j.retail],['외국인',j.foreign],['기관',j.inst]].filter(function(x){return x[1]!=null;});
  if(!rows.length) return null;
  return '<div style="font-size:12px;font-weight:800;margin:12px 0 8px">투자자별 순매수 <span style="color:var(--faint);font-weight:600">('+esc(uiFlowDate(j))+' · 주)</span></div>'
    +'<table><thead><tr><th class="l">구분</th><th>순매수 수량</th><th>방향</th></tr></thead><tbody>'
    +rows.map(function(x){ var v=+x[1];
      return '<tr><td class="l" style="font-weight:700">'+x[0]+'</td>'
        +'<td class="'+cls(v)+'" style="font-weight:700">'+(v>=0?'+':'')+v.toLocaleString('en-US')+'</td>'
        +'<td class="'+cls(v)+'" style="font-weight:700">'+(v>0?'순매수':v<0?'순매도':'－')+'</td></tr>'; }).join('')
    +'</tbody></table>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:6px">'+esc(uiFlowDate(j))+' · 토스 수급 · 금액이 아닌 수량 기준입니다.</div>';
}
/* 호가 10단 — 잔량 막대 + 매수/매도 총잔량 비율 */
function bookHtml(ob,r){
  if(!ob||!ob.asks||!ob.asks.length||!ob.bids||!ob.bids.length) return null;
  var asks=ob.asks.slice(0,10), bids=ob.bids.slice(0,10);
  var mx=Math.max.apply(null,asks.concat(bids).map(function(x){return x[1];}))||1;
  var tot=(+ob.totalBid||0)+(+ob.totalAsk||0);
  var bp=tot>0?Math.round((+ob.totalBid||0)/tot*100):50;
  function row(x,side){
    var w=Math.max(2,Math.round(x[1]/mx*100)), col=side==='a'?'var(--down)':'var(--up)';
    return '<div style="display:flex;align-items:center;gap:8px;height:24px">'
      +'<div style="flex:1;position:relative;height:17px">'
        +'<div style="position:absolute;right:0;top:0;height:100%;width:'+w+'%;background:'+col+';opacity:.16;border-radius:3px"></div>'
        +'<span style="position:absolute;right:6px;top:0;line-height:17px;font-size:11px;color:var(--sub)">'+(+x[1]).toLocaleString('en-US')+'</span></div>'
      +'<span class="'+(side==='a'?'down':'up')+'" style="width:96px;text-align:right;font-weight:700;font-size:12px">'+priceFmt(r,x[0])+'</span></div>';
  }
  return '<div style="font-size:12px;font-weight:800;margin:12px 0 8px">호가 10단 <span style="color:var(--faint);font-weight:600">(잔량)</span></div>'
    +asks.slice().reverse().map(function(x){return row(x,'a');}).join('')
    +'<div style="display:flex;align-items:center;gap:8px;margin:6px 0;padding:6px 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)">'
      +'<div style="flex:1;height:8px;border-radius:4px;overflow:hidden;display:flex">'
        +'<div style="width:'+bp+'%;background:var(--up)"></div><div style="flex:1;background:var(--down)"></div></div>'
      +'<span style="font-size:11px;font-weight:800;white-space:nowrap">매수 '+bp+'% · 매도 '+(100-bp)+'%</span></div>'
    +bids.map(function(x){return row(x,'b');}).join('')
    +'<div style="font-size:11px;color:var(--faint);margin-top:8px">실시간 데이터 · 총잔량 매수 '+(+ob.totalBid||0).toLocaleString('en-US')+' / 매도 '+(+ob.totalAsk||0).toLocaleString('en-US')+'</div>';
}
async function enrichStock(r){
  if(!PROXY) return;
  var seq=++_enrichSeq; _realParts={};
  var isUS=r.ccy==='USD';
  var base='mkt='+(isUS?'US':'KR')+'&code='+encodeURIComponent(r.c)+(isUS?'&exch='+usExch(r.mk):'');
  var live=function(){ return seq===_enrichSeq; };

  /* 1) 캔들 → 실제 차트 + 헤드라인 시세(마지막 종가·전일대비) */
  proxyJson('/candles?'+base+'&tf=D&limit=120').then(function(j){
    if(!live()||!j||!Array.isArray(j.candles)||j.candles.length<2) return;
    r._candles=j.candles;
    var n=j.candles.length, px=+j.candles[n-1][4], prev=+j.candles[n-2][4];
    if(px>0){ r.px=px; if(_chartTF==='D'&&prev>0)r._dayPrev=prev; if(r._dayPrev>0)r.ch=(px-r._dayPrev)/r._dayPrev*100; }
    drawStockChart($('#sChart'),r);
    var cap=$('#chartCap'); if(cap) cap.textContent='일봉 '+n+'봉 (실시간 데이터) · 이평 MA5·20·60 · 하단 거래량 · 빨강 상승/파랑 하락';
    var pe=$('#stkPx');
    if(pe){ pe.className=cls(r.ch); pe.innerHTML=priceFmt(r,r.px)+' <span style="font-size:16px">'+arw(r.ch)+' '+pctTxt(r.ch)+'</span>'; }
    markReal('chart'); renderWhy(r);
  });

  /* 2) 종목정보 → 시총·거래량·PER/PBR·52주 위치 */
  proxyJson('/info?'+base).then(function(j){
    if(!live()||!j) return;
    var got=false;
    if(j.mcap!=null&&j.mcap>0){ setMet('m-mcap', j.mcapUnit==='억원'?fmtEok(j.mcap):('$'+fmtBig(j.mcap)), r.mk+' 상장', null); got=true; }
    if(j.vol!=null&&j.vol>0){ addMet('m-volume','거래량',(+j.vol).toLocaleString('en-US')+'주','당일 누적 거래량',null); got=true; }
    if(j.per!=null&&j.per>0){ addMet('m-per','PER · 종목 정보',(+j.per).toFixed(2),'시세 프록시 제공 · 재무 기준일 미제공'+((j.pbr!=null&&j.pbr>0)?(' · PBR '+(+j.pbr).toFixed(2)):''),null); got=true; }
    if(j.h52!=null&&j.l52!=null&&j.h52>j.l52){
      var pos=Math.max(0,Math.min(100,Math.round((r.px-j.l52)/(j.h52-j.l52)*100)));
      // 토스는 52주 고저를 직접 주지 않아 프록시가 일봉 200개(≈10개월)에서 산출한다
      addMet('m-52w',(j.h52Approx?'52주 위치*':'52주 위치'),pos+'%',
        (j.h52Approx?'≈10개월 · ':'')+priceFmt(r,j.l52)+' ~ '+priceFmt(r,j.h52),pos>=70?'up':pos<=30?'down':''); got=true;
    }
    if(got) markReal('info');
  });

  /* 3) 수급 → 체결강도·호가 매수비율·투자자 순매수·프로그램매매
        투자자별 매매·프로그램매매는 토스가 국내 종목만 제공한다(호가·캔들은 미국도 제공). */
  if(isUS){
    var fl=$('#stab-flow');
    if(fl) fl.innerHTML='<div style="font-size:12px;color:var(--faint);padding:18px 0">'
      +'미국 종목은 투자자별 매매·프로그램매매 데이터가 제공되지 않습니다. 차트·시세·호가는 실데이터입니다.</div>';
  }
  else proxyJson('/flow?'+base).then(function(j){
    if(!live()||!j) return;
    applyStockFlow(r,j);
  });

  /* 4) 호가 10단 */
  proxyJson('/orderbook?'+base).then(function(j){
    if(!live()) return;
    var el=$('#stab-book'); if(!el) return;
    var h=bookHtml(j,r);
    if(h){ el.innerHTML=h; markReal('book'); return; }
    // 원인 구분: 응답 자체가 없음(프록시 미설정·오류) vs 응답은 왔는데 호가가 빔(장 시간 외)
    el.innerHTML='<div style="font-size:12px;color:var(--faint);padding:18px 0">'
      +(j?'호가가 비어 있습니다 — 장 시간(평일 09:00~15:30) 외이거나 미제공 종목입니다.'
         :'호가를 불러오지 못했습니다 — 시세 프록시가 응답하지 않습니다(키 미등록이거나 일시 오류).')+'</div>';
  });
}
/* 종목명 핵심어 추출 — 접미사 제거해 뉴스 매칭률 ↑ (삼성전자→삼성) */
function newsCore(name){
  return String(name||'').replace(/(우B?$|스팩\d*.*$|\d+호$|홀딩스$|그룹$|지주$)/,'')
    .replace(/(전자|증권|화학|제약|바이오로직스|바이오|에너지솔루션|중공업|건설|생명|카드|금융|은행|해상|산업|엔지니어링|디스플레이|반도체|모비스|오션|에어로스페이스)$/,'').trim();
}
function relatedNews(name){
  var news=_lastNews||[], core=newsCore(name), rel=[];
  news.forEach(function(x){ var t=x.title||'';
    if(t.indexOf(name)>-1) rel.push({n:x,s:2});
    else if(core.length>=2 && t.indexOf(core)>-1) rel.push({n:x,s:1}); });
  rel.sort(function(a,b){return b.s-a.s || b.n.t-a.n.t;});
  return rel.map(function(x){return x.n;});
}
/* 규칙 기반 "왜 움직였나" — 등락·거래관심·수급·뉴스 감성 합성 */
function whyMoved(r){
  if(!hasNum(r.ch)) return '';
  var ch=r.ch, dir=ch>=0?'상승':'하락', mag=Math.abs(ch);
  var strength=mag>=5?'큰 폭으로 ':mag>=2?'뚜렷하게 ':'';
  var parts=['<b>'+r.n+'</b>는 오늘 <b class="'+cls(ch)+'">'+pctTxt(ch)+'</b> '+strength+dir+'했어요.'];
  var rk=(KBOARD||[]).find(function(x){return x.c===r.c;});
  if(rk&&rk.rank<=15) parts.push('거래대금 상위 <b>'+rk.rank+'위</b>로 관심이 집중된 가운데,');
  var f=r._flow||{};
  if(hasNum(f.foreign)&&hasNum(f.inst)){
    if(f.foreign>0&&f.inst>0) parts.push('외국인·기관이 <b class="up">동반 순매수</b>했습니다.');
    else if(f.foreign<0&&f.inst<0) parts.push('외국인·기관이 <b class="down">동반 순매도</b>했습니다.');
    else parts.push('외국인·기관 수급은 혼조였습니다.');
  }
  if(hasNum(f.strength)) parts.push('체결강도 '+Math.round(f.strength)+(f.strength>=100?'(매수 우위)':'(매도 우위)')+'.');
  var rel=relatedNews(r.n).slice(0,8), pos=0,neg=0;
  rel.forEach(function(x){var s=sentiment(x.title); if(s==='pos')pos++;else if(s==='neg')neg++;});
  if(pos||neg) parts.push('관련 뉴스엔 '+(pos>neg?'<b class="up">긍정</b>':pos<neg?'<b class="down">부정</b>':'긍·부정 혼재')+' 신호가 보입니다'+((pos?' +'+pos:'')+(neg?' −'+neg:''))+'.');
  return parts.join(' ');
}
function renderWhy(r){ var el=$('#whyBox'); if(el) el.innerHTML=whyMoved(r)||'등락 데이터를 불러오는 중…'; }
/* 종목 상세 '재무' 탭 — feeds/fin/<kr|us>-<조각>.json (score_all 매일, 전 종목). 국장 억원·미장 백만 달러 */
function _finShard(c){ var h=0; String(c).split('').forEach(function(ch){ h=(Math.imul(h,31)+ch.charCodeAt(0))>>>0; }); return (h%16).toString(16); }
function _renderFin(r,el){ var US=r.ccy==='USD';
  el.innerHTML='<div style="color:var(--faint);font-size:12.5px;padding:16px 0">재무 불러오는 중…</div>';
  _loadJ('feeds/fin/'+(US?'us':'kr')+'-'+_finShard(r.c)+'.json').then(function(j){ if(!SEL||SEL.c!==r.c)return; var d=j&&j.items&&j.items[r.c];
    if(!d){ el.innerHTML='<div style="color:var(--faint);font-size:12.5px;padding:16px 0">이 종목은 재무 자료가 아직 없어요. 매일 채점('+(US?'미장 아침 7시':'국장 16:40')+') 때 채워져요. ETF·리츠·신규 상장은 없을 수 있어요.</div>'; return; }
    var ti=d.ti||{}, TL=[['marketValue','시가총액'],['per','PER'],['cnsPer','추정 PER'],['pbr','PBR'],['eps','EPS'],['bps','BPS'],['dividendYieldRatio','배당수익률'],['dividend','주당배당금'],['foreignRate','외국인 소진율']];
    var h='<div class="metrics" style="margin-top:12px">'+TL.filter(function(t){return ti[t[0]];}).map(function(t){ return '<div class="met"><div class="k">'+t[1]+'</div><div class="v" style="font-size:16px">'+esc(ti[t[0]])+'</div></div>'; }).join('')+'</div>';
    var U=US?'백만 달러':'억원', RW=[['rev','매출'],['op',US?'영업이익(EBIT)':'영업이익'],['ni','순이익'],['opm','영업이익률','%'],['roe','ROE','%'],['debt','부채비율','%']];
    var tbl=function(t,ttl,q){ if(!t||!t.k)return ''; var ks=t.k.map(function(k){ var e=/E$/.test(k), x=k.replace(/E$/,'').replace(/\./g,''); return (q?x.slice(2,4)+'.'+x.slice(4,6):x.slice(0,4))+(e?'<small style="color:var(--gold)"> 예상</small>':''); });
      var fmt=function(v,pc){ return v==null?'<span style="color:var(--faint)">—</span>':'<span class="'+(v<0?'down':'')+'">'+(+v).toLocaleString('ko-KR',{maximumFractionDigits:pc?1:0})+(pc?'%':'')+'</span>'; };
      var gr=function(a){ var v=a.filter(function(x){return x!=null;}); if(v.length<2)return ''; var x0=v[v.length-2],x1=v[v.length-1]; if(!x0||x0<=0)return ''; var g=(x1/x0-1)*100; return ' <small class="'+(g>=0?'up':'down')+'">'+(g>=0?'+':'')+g.toFixed(0)+'%</small>'; };
      return '<div class="card" style="margin-top:12px"><div class="ch"><h2>'+ttl+' <span style="font-size:11.5px;color:var(--faint);font-weight:600">'+U+'</span></h2></div><div class="pad" style="overflow-x:auto"><table class="mxt'+(q?' fin-q':'')+'" style="min-width:420px"><tr><th></th>'+ks.map(function(k){return '<th>'+k+'</th>';}).join('')+'</tr>'
        +RW.filter(function(w){ return t[w[0]]&&t[w[0]].some(function(v){return v!=null;}); }).map(function(w){ return '<tr><td style="font-weight:700">'+w[1]+(w[2]?'':gr(t[w[0]]))+'</td>'+t[w[0]].map(function(v){return '<td>'+fmt(v,!!w[2])+'</td>';}).join('')+'</tr>'; }).join('')+'</table></div></div>'; };
    el.innerHTML=h+tbl(d.y,'📅 연간 실적')+tbl(d.q,'🗓 분기 실적',true)+'<div style="font-size:11px;color:var(--faint);margin:8px 0">자료: 네이버 증권 · '+(j.date?String(j.date).slice(4,6)+'/'+String(j.date).slice(6,8)+' 기준':'')+' · 이름 옆 %는 직전 기간 대비 변화 · "예상"은 증권사 추정치</div>';
  }); }
/* 종목 상세 탭 (10/19 사용자 결정, 네이버 모바일식): 종합 · 수급 · 호가 · 재무 · 점수 · 뉴스
   기존 블록을 그대로 두고 탭에 따라 보이기만 바꾼다(차트·실시간 갱신 코드 그대로). 안쪽 옛 탭 줄(.stabs)은 숨기고 그 버튼을 눌러 기존 동작을 재사용 */
var _stkTab='sum';
function _stkTabs(r){ var el=$('#stockPanel'); if(!el)return; var sg=el.querySelector('.sgrid'); if(!sg||sg.children.length<2)return;
  var L=sg.children[0], R=sg.children[1], rc=R.children, inner=L.querySelector('.stabs'); if(inner)inner.style.display='none';
  var bar=document.createElement('div'); bar.className='stktabs';
  var T=[['sum','종합'],['tv','📈 트뷰'],['flow','수급'],['book','호가'],['fin','재무'],['score','점수'],['news','뉴스']];
  bar.innerHTML=T.map(function(t){ return '<button data-k="'+t[0]+'">'+t[1]+'</button>'; }).join('');
  var mg=$('#metGrid'); mg.parentNode.insertBefore(bar,mg);
  function show(k){ _stkTab=k; $$('.stktabs button').forEach(function(b){ b.classList.toggle('on',b.dataset.k===k); });
    var sum=k==='sum', inn={sum:'chart',flow:'flow',book:'book',score:'score'}[k];
    var vis=function(x,on){ if(x)x.style.display=on?'':'none'; };
    vis(mg,sum); vis($('#vscore'),sum); vis(L,!!inn);
    var fp=el.querySelector('#stkFin'); if(k==='fin'){ if(!fp){ fp=document.createElement('div'); fp.id='stkFin'; sg.parentNode.insertBefore(fp,sg); } fp.style.display=''; _renderFin(r,fp); } else if(fp)fp.style.display='none';
    var tp=el.querySelector('#stkTV'); if(k==='tv'){ if(!tp){ tp=document.createElement('div'); tp.id='stkTV'; tp.style.marginTop='12px'; sg.parentNode.insertBefore(tp,sg); } tp.style.display=''; if(tp._c!==r.c&&window._renderTV){ tp._c=r.c; window._renderTV(r,tp); } } else if(tp)tp.style.display='none';
    vis(rc[0],k==='score'); vis(rc[1],sum); vis(rc[2],k==='news'); vis(rc[3],sum);
    sg.classList.toggle('one',!inn||k==='flow'||k==='book'); sg.style.display=(k==='fin'||k==='tv')?'none':'';
    if(inn&&inner){ var b=inner.querySelector('button[data-t="'+inn+'"]'); if(b)b.click(); }
    if(sum)setTimeout(function(){ drawStockChart($('#sChart'),SEL||r); },0); }
  bar.querySelectorAll('button').forEach(function(b){ b.onclick=function(){ show(b.dataset.k); }; });
  show(_stkTab);
  // 실적 발표 D-day — 전 종목 (feeds/earn.json = 네이버 IR 일정 · earn-us.json = 나스닥 실적 달력 6주, 10/19 사용자 결정)
  var US=r.ccy==='USD', ek=US?'feeds/earn-us.json':'feeds/earn.json';
  _loadJ(ek).then(function(j){ var e=j&&j.items&&j.items[r.c]; if(!e||!e[0]||!SEL||SEL.c!==r.c)return;
    var d=new Date(e[0].slice(0,4)+'-'+e[0].slice(4,6)+'-'+e[0].slice(6,8)+'T00:00:00'), dd=Math.round((d-new Date(new Date().toDateString()))/864e5); if(dd<0||dd>60)return;
    var h=el.querySelector('#stkPx'); if(!h||el.querySelector('.earnDday'))return; var s2=document.createElement('div'); s2.className='earnDday';
    s2.innerHTML='📅 '+(US?'실적 발표':esc(e[1]||'실적 발표'))+' <b>'+(+e[0].slice(4,6))+'/'+(+e[0].slice(6,8))+(US&&e[1]?' '+esc(e[1]):'')+'</b> · <b>'+(dd===0?'오늘':'D-'+dd)+'</b>'+(US&&e[2]?' · EPS 예상 '+esc(e[2]):'')+(US?' <span style="color:var(--faint)">(미국 날짜)</span>':'');
    h.parentNode.insertBefore(s2,h.nextSibling); });
}
function openStock(code,opt){
  var r=Object.assign({},scoredOf(code,opt)); /* 상세는 실제 수급 도착 전 예시 RADAR 값을 섞지 않는다. */
  r.strength=null;r.bidRatio=null;r.progPct=null;r.invest=null;r._flow=null; SEL=r; _stkScroll=window.scrollY; _chartTF='D'; showView('stock',true);
  var el=$('#stockPanel'); if(!el)return;
  var isUS=r.ccy==='USD';
  var subs=stockSubs(r), grd=gradeTxt(r.score);
  var tradedValue=!isUS&&(r.amount||((KBOARD||[]).find(function(x){return x.c===r.c;})||{}).amount);
  var mcap, value, mcapT, valueT;
  if(isUS){ mcap=r.px*(r.c==='NVDA'?4.75e9:r.c==='AAPL'?1.5e10:2.2e9); value=r.px*r.rvol*3e7; mcapT='$'+fmtBig(mcap); valueT='$'+fmtBig(value); }
  else { mcap=Math.round(r.px*(r.c==='005930'?5.97e9:r.c==='000660'?7.28e8:2.2e8)/1e8); value=Math.round(r.px*r.rvol*1.2e6/1e8); mcapT=fmtEok(mcap); valueT=fmtEok(value); }
  // rvol 이 없으면 거래대금 추정치를 만들지 않는다 → '—' 로 두고 /info 실값이 오면 채운다
  if(!hasNum(r.rvol)) valueT='—';
  function met(k,v,s,c,id){ return '<div class="met"'+(id?' id="'+id+'"':'')+'><div class="k">'+k+'</div><div class="v '+(c||'')+'">'+v+'</div><div class="s">'+(s||'')+'</div></div>'; }
  var peers=RADAR.filter(function(x){return x.c!==r.c&&x.mk===r.mk;}).slice(0,4);
  var relHit=relatedNews(r.n); var relNews=relHit.slice(0,5); var relCount=relHit.length;
  if(relNews.length<3){ var seen={}; relNews.forEach(function(x){seen[x.title]=1;}); (_lastNews||[]).forEach(function(x){if(relNews.length<5&&!seen[x.title])relNews.push(x);}); }
  var gaugeDeg=r.score*3.6;
  el.innerHTML=
    '<button class="more" onclick="backToBrowse()" style="background:none;border:none;font-family:inherit;margin-bottom:10px;padding:0;cursor:pointer">◀ 종목 목록</button>'
    +'<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span style="font-size:24px;font-weight:800">'+r.n+'</span>'
      +'<span class="starbtn'+(watchHas(r.c)?' on':'')+'" data-c="'+r.c+'" title="관심종목" style="font-size:22px" onclick="watchToggle(\''+r.c+'\')">'+(watchHas(r.c)?'★':'☆')+'</span>'
      +'<button class="scfil" title="종목 비교에 담기" style="padding:3px 10px;font-size:11.5px" onclick="cmpAdd({c:\''+r.c+'\',n:\''+String(r.n).replace(/'/g,'')+'\',mk:\''+(r.mk||'')+'\',us:'+(isUS?'true':'false')+'})">⚖️ 비교</button>'
      +'<button class="scfil" title="매매일지 쓰기" style="padding:3px 10px;font-size:11.5px" onclick="journalNew({c:\''+r.c+'\',n:\''+String(r.n).replace(/'/g,'')+'\',mk:\''+(r.mk||'')+'\',us:'+(isUS?'true':'false')+'})">📝 일지</button>'
      +'<span style="color:var(--faint);font-size:13px">'+r.c+' · '+r.mk+'</span>'
      +'<span style="margin-left:auto;display:flex;align-items:center;gap:6px;font-size:12px;color:var(--faint);font-weight:700">RADAR SCORE <span class="scorepill">'+r.score+'</span></span></div>'
    +'<div id="stkPx" style="font-size:30px;font-weight:800;margin-top:4px" class="'+(r.px>0?cls(r.ch):'')+'">'+(r.px>0?(priceFmt(r,r.px)+' <span style="font-size:16px">'+arw(r.ch)+' '+pctTxt(r.ch)+'</span>'):(r.ccy!=='USD'&&/ETN/.test(r.n||'')?'<span style="font-size:14px;color:var(--faint);font-weight:700">ETN 은 실시간 시세를 받지 못해요 · <a href="https://m.stock.naver.com/domestic/stock/'+r.c+'/total" target="_blank" rel="noopener" style="color:#4a9eff">네이버 증권에서 보기 →</a></span>':'<span style="font-size:15px;color:var(--faint);font-weight:700">⏳ 시세 불러오는 중…</span>'))+'</div>'
    +'<div class="metrics" id="metGrid">'
      +met('거래대금',tradedValue>0?fmtEok(tradedValue/1e8):'—',tradedValue>0?'실제 거래대금':'실제 거래대금 미제공',null,'m-value')
      +met('시가총액','—','종목 정보 확인 대기',null,'m-mcap')
      +met('체결강도',numOrDash(r.strength,function(v){return Math.round(v);}),hasNum(r.strength)?(r.strength>=100?'매수 우위':'매도 우위'):'데이터 없음',hasNum(r.strength)?(r.strength>=100?'up':'down'):'','m-str')
      +met('호가 압력',numOrDash(r.bidRatio,function(v){return (v>=55?'+':'')+Math.round(v)+'%';}),hasNum(r.bidRatio)?(r.bidRatio>=55?'매수 우위':'균형'):'데이터 없음',hasNum(r.bidRatio)&&r.bidRatio>=55?'up':'','m-bid')
      +met('프로그램',numOrDash(r.progPct,function(v){return (v>=0?'+':'')+v.toFixed(1)+'%';}),hasNum(r.progPct)?'거래대금 대비':'데이터 없음',hasNum(r.progPct)?cls(r.progPct):'','m-prog')
      +met('외국인·기관',r.invest==null?'—':r.invest==='both'?'동반매수':r.invest==='sell'?'동반매도':'혼조',r.invest==null?'데이터 없음':(r.invest==='both'?'수급 양호':''),r.invest==='both'?'up':r.invest==='sell'?'down':'','m-inv')
    +'</div>'
    +'<div id="vscore"></div>'
    +'<div class="sgrid">'
      +'<div>'
        +'<div class="stabs"><button class="on" data-t="chart">차트</button><button data-t="flow">투자자 수급</button><button data-t="book">호가</button><button data-t="score">점수 구성</button></div>'
        +'<div id="stab-chart">'
          +'<div style="display:flex;align-items:center">'
            +'<div class="tfbar" id="tfBar">'
              +['1|1분','5|5분','D|일','W|주','M|월'].map(function(t){var p=t.split('|');return '<button data-tf="'+p[0]+'"'+(p[0]===_chartTF?' class="on"':'')+'>'+p[1]+'</button>';}).join('')
            +'</div>'
            +'<button class="tfbtn2'+(_fibOn?' on':'')+'" id="fibBtn" title="피보나치 되돌림" onclick="toggleFib()" style="margin-left:8px">📐 피보</button>'
            +'<button class="tfbtn2" title="차트 크게 보기" onclick="openChartFs()" style="margin-left:6px">⛶ 확대</button>'
            +(PROXY?'<span style="margin-left:auto;display:flex;align-items:center;gap:5px;font-size:10px;color:var(--faint);font-weight:700"><span id="liveDotChart" style="width:7px;height:7px;border-radius:50%;background:#16b364;box-shadow:0 0 5px #16b364;transition:opacity .4s"></span>LIVE 7초</span>':'')
          +'</div>'
          +'<div style="position:relative"><canvas class="schart" id="sChart"></canvas><div id="chartTip"></div></div>'
          +'<div id="chartCap" style="font-size:11px;color:var(--faint);margin-top:6px">불러오는 중…</div>'
          +'<div id="pressureFlow"></div>'
          +'<div id="stkConf"></div>'
        +'</div>'
        +'<div id="stab-flow" style="display:none"></div>'
        +'<div id="stab-book" style="display:none"></div>'
        +'<div id="stab-score" style="display:none"></div>'
      +'</div>'
      +'<div>'
        +'<div class="card"><div class="ch"><h2>VANTOR 점수</h2></div><div class="pad" style="padding-top:12px">'
          +'<div style="display:flex;align-items:center;gap:16px"><div class="ring" style="background:conic-gradient(var(--gold) '+gaugeDeg+'deg, var(--line) 0)"><div class="rc"><b>'+r.score+'</b><br><span>/100</span></div></div>'
            +'<div><div style="font-size:18px;font-weight:800" class="'+grd[1]+'">'+grd[0]+'</div><div style="font-size:12px;color:var(--sub);margin-top:3px;line-height:1.4">'+(r.score>=80?'모멘텀·수급이 강하고 단기 추세가 살아있는 종목':'추세·수급을 함께 확인하며 접근')+'</div></div></div>'
          +'<div class="subs">'+Object.keys(subs).map(function(k){var v=subs[k];var g=gradeTxt(v);return '<div class="sub"><div class="sk">'+k+'</div><div class="sv">'+v+'</div><div class="sg '+g[1]+'">'+g[0]+'</div></div>';}).join('')+'</div>'
        +'</div></div>'
        +'<div class="card" style="margin-top:16px"><div class="ch"><h2>왜 움직였나</h2></div><div class="pad" style="padding-top:10px"><div id="whyBox" style="font-size:13px;line-height:1.75;color:var(--sub)"></div><div style="font-size:11px;color:var(--faint);margin-top:8px">※ 규칙 기반 자동 요약 — 참고용, 매매 신호 아님</div></div></div>'
        +'<div class="card" style="margin-top:16px"><div class="ch"><h2>관련 뉴스</h2><div class="r">'+(relCount?'<span style="color:var(--gold);font-weight:700">'+relCount+'건 연관</span>':'<span style="color:var(--faint)">시장 뉴스</span>')+'</div></div><div class="pad" style="padding-top:8px"><div class="nlist">'
          +relNews.slice(0,5).map(function(x){var rel=(x.title.indexOf(r.n)>-1||(newsCore(r.n).length>=2&&x.title.indexOf(newsCore(r.n))>-1));return '<a href="'+x.link+'" target="_blank" rel="noopener">'+(rel?'<span style="color:var(--gold);font-weight:800;font-size:10px;margin-right:4px">●연관</span>':'')+'<span class="tm">'+relTime(x.t)+'</span><span class="tt">'+esc(x.title)+'</span></a>';}).join('')+'</div></div></div>'
        +'<div class="card" style="margin-top:16px"><div class="ch"><h2>비교 종목</h2></div><div class="pad" style="padding-top:8px">'
          +peers.map(function(p){return '<div class="cmprow"><span>'+p.n+'</span><span><span class="'+cls(p.ch)+'" style="font-weight:700">'+pctTxt(p.ch)+'</span> <span class="scorepill'+(p.score>=80?'':' s2')+'" style="margin-left:8px">'+p.score+'</span></span></div>';}).join('')+'</div></div>'
      +'</div>'
    +'</div>'
    +'<div class="disc" id="stkDisc" style="margin-top:18px">자료 연결 확인 중 · 연결 전 차트는 예시일 수 있어요. —는 자료 미제공 또는 확인 대기입니다.</div>';
  window._chartZoom=Math.min(90,(r._candles&&r._candles.length)||90); window._chartPan=0; window._chartYScale=1; // 뷰 초기화
  drawStockChart($('#sChart'),r);
  renderWhy(r); if(typeof stockConfluence==='function')stockConfluence(r);
  // 탭
  var flowHtml='<p class="ui-caution">투자자 수급 확인 대기 · 제공된 자료가 있을 때 실제 기준일과 함께 표시합니다.</p>';
  var scoreHtml='<div style="margin-top:12px">'+['trade|거래 활성|35','price|가격 움직임|30','press|실시간 압력|25','flow|수급|5','trend|추세|5'].map(function(g){var p=g.split('|');var v=r.g[p[0]]==null?0:r.g[p[0]];var mx=(r.gmax&&r.gmax[p[0]]!=null)?r.gmax[p[0]]:+p[2];if(!mx)return '';return '<div class="bar"><span class="k">'+p[1]+'</span><div class="track"><div class="fill" style="width:'+Math.min(100,v/mx*100)+'%"></div></div><span class="vv">'+v+'/'+mx+'</span></div>';}).join('')
    +'<div style="font-size:12px;font-weight:800;color:var(--faint);text-transform:uppercase;margin:14px 0 6px">선정 이유</div><ul class="reasons" style="margin-top:0">'+r.reasons.map(function(x){return '<li>'+x+'</li>';}).join('')+'</ul></div>';
  $('#stab-flow').innerHTML=flowHtml; $('#stab-score').innerHTML=scoreHtml;
  $('#stab-book').innerHTML='<div style="font-size:12px;color:var(--faint);padding:18px 0">'+(PROXY?'호가 불러오는 중…':'호가 10단은 시세 프록시 연결 시 표시됩니다.')+'</div>';
  $$('.stabs button').forEach(function(b){ b.onclick=function(){ $$('.stabs button').forEach(function(x){x.classList.toggle('on',x===b);}); ['chart','flow','book','score'].forEach(function(t){$('#stab-'+t).style.display=(t===b.dataset.t)?'':'none';}); if(b.dataset.t==='chart')drawStockChart($('#sChart'),r); }; });
  // 봉 선택(1분·5분·일·주·월)
  $$('#tfBar button').forEach(function(b){ b.onclick=function(){ $$('#tfBar button').forEach(function(x){x.classList.toggle('on',x===b);}); loadChartTF(r,b.dataset.tf); }; });
  renderPressureFlow(r); // 초기(RADAR 값) → /flow 도착 시 실데이터로 교체
  attachChartCrosshair($('#sChart')); // 크로스헤어+OHLC 툴팁
  _attachChartZoom($('#sChart')); // 휠 줌 + 드래그 팬
  renderVScore(r); // 종합 평점 카드 (score-core.js)
  enrichStock(r); // 실데이터 보강(비동기) — 실패해도 위 데모 화면 유지
  startDetailLive(r); // 열어둔 동안 15초마다 가격·매수매도세·투자자 자동 갱신
  _stkTabs(r);
  var _is=$('#idxstrip'); if(_is)_is.style.display='none'; var _db=$('#demoban'); if(_db)_db.style.display='none'; // 상세 땐 시장 지수 스트립 숨김 → 상세가 네비 바로 아래
  window.scrollTo(0,0);
}

/* ═══════════ 네비게이션 ═══════════ */
/* ═══════════ 한눈에 보기 (HOME 맨 위) — 다른 탭을 타일로 요약, 누르면 그 탭 (2026-10-12 사용자 결정) ═══════════ */
var _glAt=0;
function _glJ(u){ return fetch(u,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;}); }
function renderGlance(force){ var el=$('#glance'); if(!el)return; if(!force&&Date.now()-_glAt<120000&&el.innerHTML)return; _glAt=Date.now();
  if(!el.innerHTML)el.innerHTML='<div class="card" style="margin-bottom:14px"><div class="pad" style="color:var(--faint);font-size:12.5px">한눈에 보기 불러오는 중…</div></div>';
  Promise.all([_glJ('feeds/flow.json'),_glJ('feeds/stock-picks.json'),_glJ('feeds/stock-picks-us.json'),_glJ('briefs/index.json'),_glJ('briefs-us/index.json'),_glJ('events.json'),_glJ('feeds/track-summary.json'),_glJ('feeds/news-all.json'),_glJ('feeds/paper-kr.json'),_glJ('feeds/paper-us.json')]).then(function(a){
    var fl=a[0], pk=a[1], pu=a[2], bk=a[3], bu=a[4], ev=a[5], tr=a[6], nw=a[7]; window._glPk=pk; // 관심 0개 타일의 추천 바로 담기용 (11/19)
    var P=function(v,d){ if(v==null||!isFinite(v))return '—'; return '<span class="'+(v>0?'up':v<0?'down':'')+'" style="font-weight:700">'+(v>0?'+':'')+(+v).toFixed(d==null?2:d)+'%</span>'; };
    var E=function(x){ return x==null?'':esc(String(x)); };
    var tile=function(v,icon,title,body,extra){ return '<div class="gl-t" data-gv="'+v+'"'+(extra||'')+'><div class="gl-h">'+icon+' '+title+'<span>›</span></div>'+body+'</div>'; };
    var T=[];
    // 1 시장
    if(fl&&fl.trend){ var row=function(nm,key){ var s=fl.trend[key]; if(!s||s.length<2)return ''; var a1=s[s.length-1][1], a0=s[s.length-2][1]; return '<div class="gl-r"><span>'+nm+'</span><b>'+(+a1).toLocaleString('ko-KR',{maximumFractionDigits:key==='USD/KRW'?1:2})+'</b>'+P((a1/a0-1)*100)+'</div>'; };
      var us=fl.us||{}, ur=function(nm,k){ var q=us[k]; return q?'<div class="gl-r"><span>'+nm+'</span><b>$'+(+q.px).toFixed(2)+'</b>'+P(q.c)+'</div>':''; };
      T.push(tile('market','📈','시장',row('코스피','KOSPI')+row('코스닥','KOSDAQ')+row('원/달러','USD/KRW')+(_MACRO?'':ur('나스닥(QQQ)','QQQ')+ur('S&P(SPY)','SPY')),' id="gl-mkt"')); setTimeout(function(){ if(typeof _glLive==='function')_glLive(); },0); }
    // 2 수급
    if(fl&&fl.inv){ var k=fl.inv[0]||[], q=fl.inv[1]||[], W=function(v){ return v==null?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'" style="font-weight:700">'+(v>0?'+':'')+(+v).toLocaleString()+'억</span>'; };
      var dd=String(fl.invDate||''); T.push(tile('market','💰','수급 <small>'+(dd.length===8?(+dd.slice(4,6))+'/'+(+dd.slice(6,8)):'')+' 코스피</small>','<div class="gl-r"><span>개인</span>'+W(k[1])+'</div><div class="gl-r"><span>외국인</span>'+W(k[2])+'</div><div class="gl-r"><span>기관</span>'+W(k[3])+'</div><div class="gl-r"><span>52주 신고·신저</span><b>'+E(fl.h52u)+' · '+E(fl.h52d)+'</b></div>')); }
    // 3·4 추천
    var reco=function(p,us){ if(!p||!p.top)return; var top=p.top.slice(0,3).map(function(x,i){ return '<div class="gl-r"><span>'+(i+1)+'. '+E(x.n)+'</span><b style="color:#2ebd85">'+x.total+'</b>'+P(x.day)+'</div>'; }).join('');
      T.push(tile('reco',us?'🇺🇸':'🧭',(us?'미장 추천':'국장 추천')+' <small>'+_vsDate(p.date)+(us?'(미국)':'')+'</small>',top+'<div class="gl-s">추천 '+(p.dist&&p.dist['추천'])+' · 매수 금지 '+(p.dist&&p.dist['매수 금지'])+'</div>',us?' data-gus="1"':'')); };
    reco(pk,false); reco(pu,true);
    // 5 브리핑
    var b0=bk&&bk[0], u0=bu&&bu[0];
    if(b0||u0)T.push(tile('brief','📝','브리핑',(b0?'<div class="gl-b"><b>'+E(b0.title)+'</b><div>'+E(String(b0.summary||'').split(/(?<=다\.)\s/)[0]).slice(0,90)+'</div></div>':'')+(u0?'<div class="gl-b"><b>'+E(u0.title)+'</b></div>':'')));
    // 6 이벤트
    if(ev&&ev.events){ var today=_bbToday(), nx=ev.events.filter(function(e){return e.date>=today&&!e.rx&&!e.result;}).slice(0,3), last=ev.events.filter(function(e){return e.result||e.rx;}).slice(-1)[0];
      T.push(tile('events','📅','이벤트 <small>'+E(ev.range)+'</small>',nx.map(function(e){ var d=new Date(e.date+'T00:00:00'); return '<div class="gl-r"><span>'+(d.getMonth()+1)+'/'+d.getDate()+' '+E(e.time)+'</span><b style="font-weight:600">'+E(e.title)+'</b><i style="color:#e0a83e;font-style:normal">'+new Array((e.imp||1)+1).join('★')+'</i></div>'; }).join('')
        +(last?'<div class="gl-s">최근 결과: '+E(last.title)+' — '+(last.result?E(String(last.result.v).replace(/\*\*/g,'').split(' — ')[1]||''):last.rx.items.slice(0,1).map(function(it){return E(it[0])+' '+(it[1]>0?'+':'')+it[1]+(it[2]==='bp'?'bp':'%');}).join(''))+'</div>':''))); }
    // 7 실제 성과
    if(tr&&tr.agg){ var Hs=[60,20,5,1].filter(function(H){ var g=tr.agg['h'+H]; return g&&g.n; }), pp=function(v){ return v==null?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'" style="font-weight:700">'+(v>0?'+':'')+(v*100).toFixed(1)+'%p</span>'; };
      T.push(tile('reco','📊','추천 실제 성과',Hs.length?Hs.slice(0,2).map(function(H){ var g=tr.agg['h'+H]; return '<div class="gl-r"><span>'+H+'일 TOP10</span>'+pp(g.top)+'<b style="font-weight:600">적중 '+(g.hitT==null?'—':Math.round(g.hitT*100)+'%')+'</b></div><div class="gl-r"><span>'+H+'일 추천 전체</span>'+pp(g.buy)+'<b style="font-weight:600">적중 '+(g.hitB==null?'—':Math.round(g.hitB*100)+'%')+'</b></div>'; }).join('')+'<div class="gl-s">시장 평균 대비 · '+_vsDate(tr.start)+'부터 기록</div>':'<div class="gl-s">첫 결과 대기 중</div>')); }
    // 실시간 타일 자리 (레이더·종목·스마트머니·관심) — _glLive 가 채운다
    T.splice(2,0,'<div class="gl-t" data-gv="radar" id="gl-radar"></div>');
    T.push('<div class="gl-t" data-gv="market" id="gl-smart"></div>','<div class="gl-t" data-gv="pension" id="gl-pension"></div>','<div class="gl-t" data-gv="rank" id="gl-rank"></div>','<div class="gl-t" data-gv="short" id="gl-short"></div>','<div class="gl-t" data-gv="heat" id="gl-heat"></div>','<div class="gl-t" data-gv="ipo" id="gl-ipo"></div>','<div class="gl-t" data-gv="div" id="gl-div"></div>','<div class="gl-t" data-gv="stock" id="gl-stock"></div>');
    // 8 뉴스
    if(nw&&nw.KR){ T.push(tile('news','📰','뉴스 <small>'+E(String(nw.updated||'').slice(11))+'</small>',nw.KR.slice(0,4).map(function(n){ return '<div class="gl-n">'+E(n.title)+'</div>'; }).join(''))); }
    T.push('<div class="gl-t" data-gv="watch" id="gl-watch"></div>');
    if(_FS&&_FS.now){ var fn=_FS.now; T.push(tile('macro','😱','시장 심리 <small>'+fn.fgDate.slice(5).replace('-','/')+'</small>','<div class="gl-r"><span>공포탐욕지수</span><b style="color:'+_fsColor(fn.fg)+'">'+Math.round(fn.fg)+' '+fn.zone+'</b></div><div class="gl-r"><span>VIX</span><b>'+fn.vix.toFixed(1)+'</b></div><div class="gl-r"><span>하이일드 스프레드</span><b>'+(fn.hy==null?'—':fn.hy.toFixed(2)+'%')+'</b></div>',' id="gl-fg"')); } else _fsLoad(function(j){ if(j)renderGlance(true); });
    // (11/19) 링크만 있던 '차트 분석 도우미'·'스터디' 두 타일을 하나로 — 마지막 줄에 타일 하나만 남던 것 정리
    T.push(tile('ai','🧰','도구','<div class="gl-r" data-go="ai" style="cursor:pointer"><span>🤖 차트 분석 도우미</span><b style="font-weight:600;color:var(--faint)">›</b></div><div class="gl-s" style="white-space:normal;margin:0 0 6px">종목·차트 사진으로 지지·저항·추세 읽기</div>'
      +'<div class="gl-r" data-go="learn" style="cursor:pointer"><span>📚 스터디</span><b style="font-weight:600;color:var(--faint)">›</b></div><div class="gl-s" style="white-space:normal;margin:0">차트·지표·수급 기초부터 차근차근</div>'));
    // 홈 순서 (10/19 사용자 결정, 네이버·토스식): ① 시장·심리·추천 ② 지금 움직임(레이더·포착·수급·스마트머니) ③ 브리핑·일정·뉴스·관심 ④ 성과·AI·스터디
    var GL_ORDER=['gl-mkt','😱','🧭','🇺🇸','gl-radar','gl-rank','gl-stock','💰','gl-smart','gl-pension','gl-short','gl-heat','📝','📅','gl-ipo','gl-div','📰','gl-watch','📊','🧰'];
    var _gk=function(h){ for(var i=0;i<GL_ORDER.length;i++){ if(h.indexOf(GL_ORDER[i].indexOf('gl-')===0?'id="'+GL_ORDER[i]+'"':'<div class="gl-h">'+GL_ORDER[i])>=0)return i; } return 99; };
    T=T.map(function(h,i){ return [h,_gk(h),i]; }).sort(function(a,b){ return a[1]-b[1]||a[2]-b[2]; }).map(function(x){ return x[0]; });
    /* 폰 첫 화면 = 앱처럼 (2026-11-11 사용자 '가'): 위 요약(코스피·나스닥100·공포탐욕·오늘 추천 1~3위) + 아래 메뉴 아이콘 3×3. PC 는 기존 타일 그대로 */
    var _ap=function(){ var cell=function(nm,v,c,sub,id){ return '<div class="ga-k"'+(id?' id="'+id+'"':'')+'><div class="ga-kn">'+nm+'</div><div class="ga-kv">'+v+'</div><div class="ga-kc">'+(c||'')+(sub?' <small>'+sub+'</small>':'')+'</div></div>'; };
      var ks=[], tr=fl&&fl.trend&&fl.trend.KOSPI;
      if(tr&&tr.length>1){ var a1=tr[tr.length-1][1], a0=tr[tr.length-2][1]; ks.push(cell('코스피',(+a1).toLocaleString('ko-KR',{maximumFractionDigits:2}),P((a1/a0-1)*100),'','ga-kospi')); }
      var nq=(typeof _usIdx==='function')?_usIdx('.NDX','QQQ','NQcv1'):null; if(nq)ks.push(cell('나스닥100',(+nq.v).toLocaleString('en-US',{maximumFractionDigits:0}),P(nq.c),nq.fut?'선물':''));
      if(_FS&&_FS.now)ks.push(cell('공포탐욕','<span style="color:'+_fsColor(_FS.now.fg)+'">'+Math.round(_FS.now.fg)+'</span>',_FS.now.zone));
      var rk=(pk&&pk.top||[]).slice(0,3).map(function(x,i){ return '<div class="ga-r" data-gv="reco"><b>'+(i+1)+'</b><span>'+E(x.n)+'</span><i>'+x.total+'점</i>'+P(x.day)+'</div>'; }).join('');
      var M=[['market','📊','시장'],['macro','🌡️','지표'],['reco','🧭','추천'],['stock','🔎','종목'],['brief','📝','브리핑'],['events','📅','이벤트'],['learn','📚','스터디'],['watch','⭐','관심'],['quant','🤖','퀀트']];
      var acct=uiHomeAccounts(a[8],a[9]);
      return '<div class="gl-app"><div class="ga-sum" data-gv="macro"><div class="ga-ks ui-market-summary">'+ks.join('')+'</div><div id="gaBreadth" style="padding:10px 4px 0">'+_breadthBar(true)+'</div></div>'
        +(rk?'<div class="ga-reco"><div class="ga-h" data-gv="reco">🧭 국내 추천 <small>'+(pk?_vsDate(pk.date):'')+'</small><span>전체 ›</span></div>'+rk+'</div>':'')
        +uiHomeUS(pu)+acct+'<details class="ui-shortcuts"><summary>기능 바로가기</summary><div class="ga-grid">'+M.map(function(m){ return '<button data-gv="'+m[0]+'"><b>'+m[1]+'</b>'+m[2]+'</button>'; }).join('')+'</div></details></div>'; };
    var _apCss='#glance .gl-app{display:block}#glance .gl-full{display:block}'
      +'#glance .ga-sum{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:12px 6px;margin-bottom:10px;cursor:pointer}#glance .ga-ks{display:flex}#glance .ga-k{flex:1;text-align:center;min-width:0;border-left:1px solid var(--line2)}#glance .ga-k:first-child{border-left:0}'
      +'#glance .ga-kn{font-size:11.5px;color:var(--sub);font-weight:700}#glance .ga-kv{font-size:18px;font-weight:800;margin:2px 0;font-variant-numeric:tabular-nums}#glance .ga-kc{font-size:11.5px}#glance .ga-kc small{color:var(--faint);font-size:10px}'
      +'#glance .ga-reco{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:10px 14px;margin-bottom:12px}#glance .ga-h{display:flex;align-items:baseline;gap:6px;font-weight:800;font-size:14px;margin-bottom:4px;cursor:pointer}#glance .ga-h small{color:var(--faint);font-size:11px;font-weight:600}#glance .ga-h span{margin-left:auto;font-size:12px;color:var(--faint);font-weight:600}'
      +'#glance .ga-r{display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid var(--line2);font-size:14px;cursor:pointer}#glance .ga-r b{width:18px;color:var(--gold)}#glance .ga-r span{flex:1;min-width:0;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#glance .ga-r i{font-style:normal;color:#2ebd85;font-weight:700;font-size:12.5px}'
      +'#glance .ga-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}#glance .ga-grid button{display:flex;flex-direction:column;align-items:center;gap:6px;padding:16px 4px 13px;border:1px solid var(--line);border-radius:16px;background:var(--panel);color:var(--ink);font:inherit;font-size:13.5px;font-weight:700;cursor:pointer}#glance .ga-grid button b{font-size:28px;line-height:1}#glance .ga-grid button:active{transform:scale(.96)}';
    el.innerHTML='<style>'+_apCss+'#glance .gl-g{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}@media(max-width:1100px){#glance .gl-g{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:560px){#glance .gl-g{grid-template-columns:1fr}}'
      +'#glance .gl-t{border:1px solid var(--line);border-radius:12px;padding:10px 12px;cursor:pointer;background:var(--card,transparent);min-width:0}#glance .gl-t:hover{border-color:var(--gold)}'
      +'#glance .gl-h{font-weight:800;font-size:13px;margin-bottom:6px;display:flex;align-items:center;gap:4px}#glance .gl-h small{font-weight:600;color:var(--faint);font-size:11px}#glance .gl-h span{margin-left:auto;color:var(--faint)}'
      +'#glance .gl-r{display:flex;gap:6px;align-items:baseline;font-size:12px;line-height:1.75}#glance .gl-r span:first-child{color:var(--sub);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#glance .gl-r b{font-variant-numeric:tabular-nums}'
      +'#glance .gl-s{font-size:11px;color:var(--faint);margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#glance .gl-b{font-size:12px;line-height:1.5;margin-bottom:4px}#glance .gl-b div{color:var(--sub);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}'
      +'#glance .gl-n{font-size:12px;line-height:1.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--sub)}</style>'
      +_ap()+'<div class="card gl-full" style="margin-bottom:14px"><div class="ch"><h2>뉴스·일정과 더 보기</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">누르면 해당 화면으로</span></div></div><div class="pad" style="padding-top:6px"><div class="gl-g">'+T.filter(function(t){return !/data-gv="reco"|id="gl-mkt"|id="gl-fg"/.test(t);}).join('')+'</div></div></div>';
    _glLive();
    $$('#glance .gl-app [data-gv]').forEach(function(t){ t.onclick=function(e){ e.stopPropagation(); if(t.dataset.gv==='reco')_recoF.m=t.dataset.gus?'US':'KR'; if(t.dataset.qmarket){quantOpen(t.dataset.qmarket);return;} showView(t.dataset.gv); }; });
    $$('#glance .gl-t').forEach(function(t){ t.onclick=function(ev){ var go=ev&&ev.target&&ev.target.closest&&ev.target.closest('[data-go]'); if(go){ showView(go.dataset.go); return; } if(t.dataset.gus&&typeof _recoF!=='undefined'){ try{ _recoF.m='US'; }catch(e){} } showView(t.dataset.gv); if(t.dataset.gl){ var lb=document.querySelector('#ltabs button[data-l='+t.dataset.gl+']'); if(lb)lb.click(); } }; });
  });
}
/* 실시간 타일 — 레이더(RADAR)·종목(KBOARD 거래대금 상위)·스마트머니(SMART)·관심(WATCH) */
function _glLive(){ if(!$('#gl-radar'))return;
  var P=function(v){ return (v==null||!isFinite(v))?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'" style="font-weight:700">'+(v>0?'+':'')+(+v).toFixed(2)+'%</span>'; };
  // 시장 타일: 지수 스트립의 실시간 값(IDX)이 있으면 그걸로 (feeds/flow.json 은 30분 단위라 늦을 수 있음)
  var ix=(typeof IDX!=='undefined'&&IDX)||[], live=ix.filter(function(x){ return (x._real||x._us)&&x.v; });
  var _gk0=live.filter(function(x){ return !x._us&&/^(KOSPI|코스피)$/.test(x.nm); })[0], _gkE=$('#ga-kospi'); if(_gk0&&_gkE){ _gkE.querySelector('.ga-kv').textContent=(+_gk0.v).toLocaleString('ko-KR',{maximumFractionDigits:2}); _gkE.querySelector('.ga-kc').innerHTML=P(_gk0.c); }
  if(live.length&&$('#gl-mkt')){ var _ur=function(nm,code,etf,fc){ var q=_usIdx(code,etf,fc); return q?'<div class="gl-r"><span>'+nm+(q.fut?' <small>선물</small>':'')+'</span><b>'+(+q.v).toLocaleString('en-US',{maximumFractionDigits:2})+'</b>'+P(q.c)+'</div>':''; };
    $('#gl-mkt').innerHTML='<div class="gl-h">📈 시장 <small>실시간</small><span>›</span></div>'+_breadthBar(true)+live.filter(function(x){return !x._us;}).slice(0,4).map(function(x){ return '<div class="gl-r"><span>'+esc(x.nm)+'</span><b>'+(+x.v).toLocaleString('en-US',{maximumFractionDigits:2})+'</b>'+P(x.c)+'</div>'; }).join('')
      +_ur('나스닥100','.NDX','QQQ','NQcv1')+_ur('S&P500','.INX','SPY','EScv1'); }
  var H=function(icon,t){ return '<div class="gl-h">'+icon+' '+t+'<span>›</span></div>'; }, NM=function(x){ return esc(String(x.n||x.name||x.c||'')); };
  var rd=(typeof RADAR!=='undefined'&&RADAR)||[];
  $('#gl-radar').innerHTML=H('🎯','단타 레이더')+(rd.length?rd.slice(0,4).map(function(r,i){ return '<div class="gl-r"><span>'+(i+1)+'. '+NM(r)+'</span><b>'+r.score+'</b>'+P(r.ch)+'</div>'; }).join(''):'<div class="gl-s">실시간 시세 연결 중…</div>');
  var kb=(typeof KBOARD!=='undefined'&&KBOARD)||[];
  $('#gl-stock').innerHTML=H('🔎','종목 <small>거래대금 상위</small>')+(kb.length?kb.slice(0,4).map(function(r){ return '<div class="gl-r"><span>'+NM(r)+'</span>'+P(r.ch)+'</div>'; }).join(''):'<div class="gl-s">실시간 시세 연결 중…</div>');
  var sm=(typeof SMART!=='undefined'&&SMART)||{}, W=function(v){ return '<b class="up" style="font-weight:700">+'+(+v).toLocaleString()+'억</b>'; };
  $('#gl-smart').innerHTML=H('💰','스마트 머니 <small>순매수</small>')+((sm.foreign&&sm.foreign.length)?'<div class="gl-r"><span style="color:var(--faint)">외국인</span></div>'+sm.foreign.slice(0,2).map(function(r){ return '<div class="gl-r"><span>'+esc(String(r[0]))+'</span>'+W(r[1])+'</div>'; }).join('')+'<div class="gl-r"><span style="color:var(--faint)">기관</span></div>'+(sm.inst||[]).slice(0,2).map(function(r){ return '<div class="gl-r"><span>'+esc(String(r[0]))+'</span>'+W(r[1])+'</div>'; }).join(''):'<div class="gl-s">집계 중…</div>');
  var pz=(typeof FLOWMETA!=='undefined'&&FLOWMETA&&FLOWMETA.pension)||null, gp=$('#gl-pension');
  if(gp)gp.innerHTML=H('🏦','연기금 <small>'+(pz&&pz.date?_ymdMD(pz.date)+' 확정':'')+'</small>')+(pz&&pz.buy&&pz.buy.length?'<div class="gl-r"><span style="color:var(--faint)">순매수</span></div>'+pz.buy.slice(0,3).map(function(r){ return '<div class="gl-r"><span>'+esc(String(r[0]))+'</span>'+W(r[1])+'</div>'; }).join('')+((pz.sell||[]).length?'<div class="gl-r"><span style="color:var(--faint)">순매도</span></div>'+pz.sell.slice(0,1).map(function(r){ return '<div class="gl-r"><span>'+esc(String(r[0]))+'</span><b class="down" style="font-weight:700">−'+(+r[1]).toLocaleString()+'억</b></div>'; }).join(''):''):'<div class="gl-s">집계 중…</div>');
  var X=(typeof EXTRA!=='undefined'&&EXTRA)||null, gs=$('#gl-short'), gh=$('#gl-heat'), gi=$('#gl-ipo');
  var gr=$('#gl-rank'); if(gr){ var RK=X&&X.ranks; gr.innerHTML=H('🏆','순위 <small>'+(RK&&RK.at?RK.at.slice(11)+' 기준':'')+'</small>')+(RK&&RK.pop&&RK.pop.length?'<div class="gl-r"><span style="color:var(--faint)">🔥 인기</span></div>'+RK.pop.slice(0,2).map(function(r){ return '<div class="gl-r"><span>'+esc(r.n)+'</span>'+P(r.ch)+'</div>'; }).join('')+((RK.up||[]).length?'<div class="gl-r"><span style="color:var(--faint)">📈 급등</span></div>'+RK.up.slice(0,2).map(function(r){ return '<div class="gl-r"><span>'+esc(r.n)+'</span>'+P(r.ch)+'</div>'; }).join(''):''):'<div class="gl-s">장이 열리면 갱신돼요</div>'); }
  var gd=$('#gl-div'); if(gd){ var DV=X&&X.div; gd.innerHTML=H('💸','배당 <small>'+(DV?'최근 1년 기준':'')+'</small>')+(DV&&DV.top&&DV.top.length?'<div class="gl-r"><span style="color:var(--faint)">배당수익률 상위</span></div>'+DV.top.slice(0,3).map(function(r){ return '<div class="gl-r"><span>'+esc(r.n)+'</span><b style="color:var(--gold)">'+r.y.toFixed(1)+'%</b></div>'; }).join('')+((DV.cal||[]).length?'<div class="gl-r"><span>다음 기준일 '+_ymdDot(DV.cal[0].d)+'</span><b style="font-weight:600">'+DV.cal.filter(function(x){return x.d===DV.cal[0].d;}).length+'종목</b></div>':''):'<div class="gl-s">집계 중…</div>'); }
  if(gs){ var S=X&&X.short; gs.innerHTML=H('📉','공매도 <small>'+(S&&S.date?_ymdMD(S.date)+' 확정':'')+'</small>')+(S&&S.ratio&&S.ratio.length?'<div class="gl-r"><span style="color:var(--faint)">비중 상위 · 평균 '+S.avg+'%</span></div>'+S.ratio.slice(0,3).map(function(r){ return '<div class="gl-r"><span>'+esc(r.n)+'</span><b style="font-weight:700">'+r.r.toFixed(1)+'%</b></div>'; }).join('')+(S.surge&&S.surge.length?'<div class="gl-r"><span>급증 '+esc(S.surge[0].n)+'</span><b style="font-weight:600">'+S.surge[0].avg5.toFixed(1)+'→'+S.surge[0].r.toFixed(1)+'%</b></div>':''):'<div class="gl-s">집계 중…</div>'); }
  if(gh){ var F=X&&X.funds; if(F&&F.length>1){ var l=F[F.length-1], pv=F[F.length-2], dd=function(i){ var v=l[i]-pv[i]; return '<span class="'+(v>0?'up':v<0?'down':'')+'" style="font-size:11px">'+(v>0?'+':'')+v.toLocaleString()+'억</span>'; };
      gh.innerHTML=H('🌡️','시장 과열 <small>'+_ymdMD(l[0])+'</small>')+'<div class="gl-r"><span>고객 예탁금</span><b>'+_xJo(l[1])+'</b>'+dd(1)+'</div><div class="gl-r"><span>신용융자(빚투)</span><b>'+_xJo(l[2])+'</b>'+dd(2)+'</div><div class="gl-r"><span>미수금</span><b>'+_xJo(l[3])+'</b>'+dd(3)+'</div><div class="gl-r"><span>빚투 비율</span><b>'+(l[2]/l[1]*100).toFixed(1)+'%</b></div>'+(function(){ var M=X.margin; if(!M||!M.length)return ''; var m=M[M.length-1]; return '<div class="gl-r"><span>반대매매 '+_ymdMD(m[0])+'</span><b>'+(+m[3]).toLocaleString('ko-KR',{maximumFractionDigits:1})+'억</b></div>'; })(); }
    else gh.innerHTML=H('🌡️','시장 과열')+'<div class="gl-s">집계 중…</div>'; }
  if(gi){ var I=X&&X.ipo, t0=_kstToday(), up=(I||[]).filter(function(x){ return !(x.list&&x.list<=t0)&&x.s1>=t0; }).slice(0,3), lst=(I||[]).filter(function(x){ return x.list&&x.list>=t0; }).slice(0,1);
    gi.innerHTML=H('🆕','공모주 일정')+(I?((up.length?up.map(function(x){ var st=_ipoState(x,t0); return '<div class="gl-r"><span>'+esc(x.n)+'</span><b style="font-weight:600;color:'+st[1]+'">'+(st[0]==='청약 중'?'청약 중':_mdOf(x.s0)+' 청약')+'</b></div>'; }).join(''):'<div class="gl-s">다가오는 청약 없음</div>')+(lst.length?'<div class="gl-r"><span>상장 '+esc(lst[0].n)+'</span><b style="font-weight:600">'+_mdOf(lst[0].list)+'</b></div>':'')):'<div class="gl-s">집계 중…</div>'); }
  var wl=(typeof WATCH!=='undefined'&&WATCH)||[], pool=rd.concat(kb), nmOf=function(c){ var x=pool.filter(function(y){return y.c===c;})[0]; if(x)return NM(x); var p=((window._glPk&&window._glPk.top)||[]).filter(function(y){return y.c===c;})[0]; return p?esc(p.n):esc(c); };
  $('#gl-watch').innerHTML=H('⭐','관심 종목 <small>'+wl.length+'개</small>')+(wl.length?wl.slice(0,4).map(function(c){ var x=pool.filter(function(y){return y.c===c;})[0]; return '<div class="gl-r"><span>'+nmOf(c)+'</span>'+(x?P(x.ch):'')+'</div>'; }).join(''):_glWatchEmpty());
}
/* (11/19) 관심 0개면 빈 안내만 있던 타일 — 오늘 추천 1~3위를 바로 ☆ 담을 수 있게 */
function _glWatchEmpty(){ var top=((window._glPk&&window._glPk.top)||[]).slice(0,3);
  return '<div class="gl-s" style="white-space:normal;margin:0 0 4px">아직 없어요 · 종목 옆 ☆ 를 누르면 여기 모여요</div>'
    +(top.length?'<div class="gl-s" style="margin:2px 0">오늘 추천에서 바로 담기</div>'+top.map(function(x){ return '<div class="gl-r" data-wadd="'+esc(x.c)+'" style="cursor:pointer"><span>☆ '+esc(x.n)+'</span><b style="font-weight:600;color:#2ebd85">'+x.total+'점</b></div>'; }).join(''):''); }
document.addEventListener('click',function(e){ var w=e.target.closest&&e.target.closest('#glance [data-wadd]'); if(!w)return; e.stopPropagation(); e.preventDefault();
  var c=w.dataset.wadd; if(!watchHas(c))watchToggle(c); if(typeof _glLive==='function')_glLive(); if(typeof toast==='function')toast('⭐ 관심 종목에 담았어요'); },true);
setTimeout(function(){ if(typeof coinMode!=='undefined'&&!coinMode&&$('#v-home')&&$('#v-home').classList.contains('on')){ document.body.classList.add('home-glance'); renderGlance(); } },0);
setInterval(function(){ var g=$('#glance'); if(g&&g.style.display!=='none'&&$('#v-home')&&$('#v-home').classList.contains('on'))renderGlance(true); },5*60000);
/* ═══ 메뉴 9개 개편 (2026-10-19 사용자 결정: B 정리형 + 폰 하단 탭바) ═══
   메뉴 하나에 화면 여러 개를 묶고, 묶음 안에서는 #subtabs 로 오간다. 옛 화면 id(radar·recohist·ai·news)는 그대로라 기존 링크·#주소도 그대로 된다. */
var NAV_GROUPS={ market:[['market','📊 히트맵·업종'],['rank','🏆 순위'],['radar','🎯 레이더'],['pension','🏦 연기금'],['short','📉 공매도'],['heat','🌡️ 과열 지표'],['breadth','🫀 시장 폭'],['rot','🔄 업종 순환']], reco:[['reco','🧭 오늘 추천'],['recohist','📈 추천 변동'],['recoval','🧪 검증·성과']],
  stock:[['stock','🔎 종목'],['scr','🧮 조건 검색'],['cmp','⚖️ 종목 비교'],['jrnl','📝 매매일지'],['pf','💼 포트폴리오'],['ai','🤖 AI 차트 분석']], brief:[['brief','📋 브리핑'],['news','📰 뉴스']], events:[['events','📅 이벤트'],['ipo','🆕 공모주'],['div','💸 배당']] };
var NAV_OF={}; Object.keys(NAV_GROUPS).forEach(function(g){ NAV_GROUPS[g].forEach(function(x){ NAV_OF[x[0]]=g; }); });
function _renderSubtabs(v){ var el=$('#subtabs'); if(!el)return; var g=NAV_GROUPS[NAV_OF[v]];
  if(!g||coinMode){ el.classList.remove('on'); el.innerHTML=''; return; }
  el.innerHTML=g.map(function(x){ return '<button class="'+(x[0]===v?'on':'')+'" onclick="showView(\''+x[0]+'\')">'+x[1]+'</button>'; }).join(''); el.classList.add('on'); }
var TABBAR=[['home','홈'],['market','시장'],['reco','추천'],['macro','지표'],['watch','관심']];
var CTAB=[['home','홈','🏠'],['huntpsl','Hoon TP/SL','🎯'],['radar','RADAR','📡'],['watch','관심','⭐']];
var CMORE=[['home','홈','🏠'],['huntpsl','Hoon TP/SL','🎯'],['ai','분석','🤖'],['radar','RADAR','📡'],['sector','섹터','🧭'],['news','뉴스','📰'],['watch','관심','⭐'],['learn','기초','📚'],['bt','백테스트','📼'],['flow','흐름','💥'],['liq','청산맵','🔥']];
var _ctabCur='home';
function _menuSvg(v){ var a=document.querySelector('#menu a[data-v="'+v+'"] svg'); return a?a.outerHTML:''; }
var _MORE_SVG='<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
function _renderTabbar(v){ var tb=$('#tabbar'); if(!tb)return;
  if(typeof coinMode!=='undefined'&&coinMode){ var c=_ctabCur, inC=CTAB.some(function(x){return x[0]===c;});
    tb.innerHTML=CTAB.map(function(x){ return '<a class="'+(x[0]===c?'on':'')+'" onclick="coinNav(\''+x[0]+'\')"><b style="font-size:19px;line-height:21px">'+x[2]+'</b><span>'+x[1]+'</span></a>'; }).join('')
      +'<a class="'+(inC?'':'on')+'" onclick="_openMore()">'+_MORE_SVG+'<span>더보기</span></a>'; return; }
  var g=NAV_OF[v]||v, inBar=TABBAR.some(function(x){return x[0]===g;});
  if(!tb._svg||!tb._svg.home){ tb._svg={}; ['home','market','macro','reco','stock','brief','events','learn','watch','quant'].forEach(function(k){ tb._svg[k]=_menuSvg(k); }); }
  if(!tb._svg.home)return;
  tb.innerHTML=TABBAR.map(function(x){ return '<a class="'+(x[0]===g?'on':'')+'" onclick="showView(\''+x[0]+'\')">'+tb._svg[x[0]]+'<span>'+x[1]+'</span></a>'; }).join('')
    +'<a class="'+(inBar?'':'on')+'" onclick="_openMore()">'+_MORE_SVG+'<span>더보기</span></a>';
  tb._cur=g; }
function _closeSheet(){ var sh=$('#moreSheet'); if(sh)sh.classList.remove('on'); }
function _openMore(){ var sh=$('#moreSheet'), tb=$('#tabbar'); if(!sh||!tb)return; var box=sh.querySelector('.ms-box');
  if(typeof coinMode!=='undefined'&&coinMode){ box.innerHTML=CMORE.map(function(x){ return '<a class="'+(x[0]===_ctabCur?'on':'')+'" onclick="_closeSheet();coinNav(\''+x[0]+'\')"><b style="font-size:22px">'+x[2]+'</b><span>'+x[1]+'</span></a>'; }).join(''); sh.classList.add('on'); return; }
  if(!tb._svg)return;
  var L=[['home','홈'],['market','시장'],['macro','시장지표'],['reco','추천'],['stock','종목'],['brief','브리핑·뉴스'],['events','이벤트'],['learn','스터디'],['watch','관심'],['quant','퀀트 트레이딩']];
  box.innerHTML=L.map(function(x){ return '<a class="'+(x[0]===tb._cur?'on':'')+'" onclick="_closeSheet();showView(\''+x[0]+'\')">'+tb._svg[x[0]]+'<span>'+x[1]+'</span></a>'; }).join('');
  sh.classList.add('on'); }
/* 폰 ⋯ 버튼 — 숨긴 아이콘 줄(테마·이미지 저장·화면 편집·관심·동기화·도움말·글자 크기)을 시트로 */
function _openTools(){ var sh=$('#moreSheet'); if(!sh)return; var box=sh.querySelector('.ms-box');
  var B=function(ic,nm,js){ return '<button onclick="_closeSheet();'+js+'"><b>'+ic+'</b>'+nm+'</button>'; }, f=''; try{ f=localStorage.getItem('aurFont')||'m'; }catch(e){}
  box.innerHTML='<div class="ms-tools" style="grid-column:1/-1">'+B('🌙','테마',"document.getElementById('theme').click()")+B('📸','화면 저장','saveViewJpg()')+B('⚙️','화면 편집','openCardEditor()')+B('★','관심종목',"showView('watch')")
    +B('☁️','동기화','openSync()')+B('❓','도움말','openHelp()')+B('A−','글자 작게',"setFont('s')")+B('A+','글자 크게',"setFont('"+(f==='l'?'m':'l')+"')")+'</div>';
  sh.classList.add('on'); }
window._openTools=_openTools;
/* (11/19) PC ⋯ 메뉴 — 바깥을 누르면 닫힌다 */
function _pcMore(ev){ var m=document.querySelector('.pcmore'); if(!m)return; if(ev)ev.stopPropagation(); m.classList.toggle('on',ev?!m.classList.contains('on'):false); }
document.addEventListener('click',function(e){ var m=document.querySelector('.pcmore.on'); if(m&&!m.contains(e.target))m.classList.remove('on'); });
document.addEventListener('keydown',function(e){ if(e.key==='Escape'){ var m=document.querySelector('.pcmore.on'); if(m)m.classList.remove('on'); } });
window._pcMore=_pcMore; window._closeSheet=_closeSheet;
window._openMore=_openMore;

/* ═══ 📟 시장지표 화면 — 심리·금리·환율·미국 지수/선물·국내 시장 폭을 한곳에 (네이버 '시장지표'·Finviz 시장 폭 참고, 10/19) ═══ */
function renderMacro(){ var el=$('#macroPanel'); if(!el)return;
  if(!_FS){ _fsLoad(function(j){ if(j)renderMacro(); }); }
  if(!_MACRO){ _macroLoad(); }
  var n=_FS&&_FS.now, M=_MACRO||{}, I=M.idx||{}, F=M.fut||{};
  var f2=function(v,d){ return v==null?'—':(+v).toLocaleString('en-US',{minimumFractionDigits:d==null?2:d,maximumFractionDigits:d==null?2:d}); };
  var pc=function(c){ return c==null?'':'<span class="'+cls(c)+'" style="font-weight:700">'+pctTxt(c)+'</span>'; };
  var card=function(k,v,s,ch){ return '<div class="card mxc"><div class="k">'+k+'</div><div class="v">'+v+'</div>'+(s?'<div class="s">'+s+'</div>':'')+(ch||'')+'</div>'; };
  var h='<div class="sec-title">시장지표</div><p class="sec-sub">시장 심리·금리·환율·미국 지수·국내 시장 폭을 한 화면에 모았어요. 맨 위 지수 줄을 누르면 여기로 와요.</p>';
  // 1. 시장 심리
  h+='<h3 style="margin:14px 0 8px;font-size:15px">😱 시장 심리</h3><div class="mxg">';
  if(n){ h+=card('공포탐욕지수 (CNN · '+n.fgDate.slice(5).replace('-','/')+')','<span style="color:'+_fsColor(n.fg)+'">'+Math.round(n.fg)+' '+n.zone+'</span>','지난주 '+Math.round(n.fgPrev1w)+' · 한 달 전 '+Math.round(n.fgPrev1m)+' · 0 극단적 공포 ↔ 100 극단적 탐욕',_fsSpark((_FS.fgTrend||[]).slice(-130),{lo:0,hi:100,h:100,c:'#2b6cff',bands:[[0,25,'#f6465d'],[75,100,'#2ebd85']]}));
    var vx=M.VIX&&M.VIX.v?M.VIX:null;
    h+=card('VIX 변동성 지수','<span>'+f2(vx?vx.v:n.vix)+'</span> '+(vx?pc(vx.c):''),'20 넘으면 주의 · 30 넘으면 공포 · 지금 '+n.vixZone,_fsSpark((_FS.vixTrend||[]).slice(-130),{h:100,c:'#e0a82e',lines:[[20,'#f0b90b','20'],[30,'#f6465d','30']]}));
    h+=card('하이일드 스프레드 ('+(n.hyDate||'').slice(5).replace('-','/')+')',(n.hy==null?'—':n.hy.toFixed(2)+'%'),'신용 위험 — 오르면 돈이 위험 자산에서 빠지는 신호',_fsSpark((_FS.hyTrend||[]).slice(-250),{h:100,c:'#a78bfa'}));
  } else h+='<div class="card mxc" style="color:var(--faint)">불러오는 중…</div>';
  h+='</div>'+(n?_fsLine(false):'');
  // 2. 금리·환율
  var fx=IDX.filter(function(x){return x.nm==='USD/KRW';})[0]||{}, fxT=(typeof FLOWMETA!=='undefined'&&FLOWMETA&&FLOWMETA.trend&&FLOWMETA.trend['USD/KRW'])||[];
  h+='<h3 style="margin:16px 0 8px;font-size:15px">💵 금리·환율</h3><div class="mxg">';
  h+=card('원달러 환율',f2(fx.v)+' '+(fx._real?pc(fx.c):''),'하나은행 고시'+(fxT.length?' · 최근 20거래일':''),fxT.length>1?_fsSpark(fxT,{h:90,c:'#f0b90b'}):'');
  h+=card('미국 10년물 국채 금리',(M.US10Y&&M.US10Y.v?f2(M.US10Y.v)+'%':'—')+' '+(M.US10Y?pc(M.US10Y.c):''),'오르면 성장주·기술주에 부담 · 네이버 실시간, 30분마다 모음');
  h+='</div>';
  // 3. 미국 지수·선물
  var open=_usOpen(), row=function(nm,x){ return '<tr><td>'+nm+'</td><td>'+(x?f2(x.v):'—')+'</td><td>'+(x?pc(x.c):'')+'</td></tr>'; };
  h+='<h3 style="margin:16px 0 8px;font-size:15px">🇺🇸 미국 지수·선물 <span style="font-size:12px;color:var(--faint);font-weight:600">'+(open?'정규장 열림':'정규장 닫힘 — 선물이 지금 방향')+'</span></h3>';
  h+='<div class="mxg"><div class="card mxc"><table class="mxt"><tr><th>지수 (마지막 값)</th><th>값</th><th>등락</th></tr>'+row('나스닥 종합',I['.IXIC'])+row('나스닥100',I['.NDX'])+row('S&P500',I['.INX'])+row('다우',I['.DJI'])+'</table></div>'
    +'<div class="card mxc"><table class="mxt"><tr><th>선물 (10분 지연)</th><th>값</th><th>등락</th></tr>'+row('나스닥100 선물',F.NQcv1)+row('S&P500 선물',F.EScv1)+row('다우 선물',F.YMcv1)+'</table></div></div>';
  // 4. 국내 시장 폭
  var b=FLOW.breadth||{}, inv=(typeof FLOWMETA!=='undefined'&&FLOWMETA&&FLOWMETA.inv)||[];
  var eok=function(v){ return '<span class="'+cls(v)+'" style="font-weight:700">'+(v>0?'+':'')+(+v).toLocaleString()+'억</span>'; };
  h+='<h3 style="margin:16px 0 8px;font-size:15px">🇰🇷 국내 시장 폭·수급</h3><div class="mxg">';
  var tot=(b.up||0)+(b.down||0)+(b.flat||0);
  h+=card('오른 종목 vs 내린 종목',useRealMkt&&tot?'<span class="up">'+b.up+'</span> : <span class="down">'+b.down+'</span>':'—',useRealMkt&&tot?'보합 '+(b.flat||0)+' · 상한가 '+(b.upH||0)+' · 하한가 '+(b.downH||0)+' · 오른 비율 '+Math.round(b.up/tot*100)+'%':'실시간 연결 후 표시');
  h+=card('52주 신고가 vs 신저가',b.h52u!=null?'<span class="up">'+b.h52u+'</span> : <span class="down">'+b.h52d+'</span>':'—','신고가가 많으면 시장이 넓게 강한 것');
  if(inv.length)h+='<div class="card mxc"><div class="k">투자자별 순매수 (억원'+(FLOWMETA.invDate?' · '+String(FLOWMETA.invDate).slice(4,6)+'/'+String(FLOWMETA.invDate).slice(6,8):'')+')</div><table class="mxt"><tr><th></th><th>개인</th><th>외국인</th><th>기관</th></tr>'+inv.map(function(r){ return '<tr><td>'+r[0]+'</td><td>'+eok(r[1])+'</td><td>'+eok(r[2])+'</td><td>'+eok(r[3])+'</td></tr>'; }).join('')+'</table></div>';
  h+='</div><div style="font-size:12.5px;margin:6px 0 20px"><span style="cursor:pointer;color:var(--gold)" onclick="_fsOpen()">😱 공포·탐욕 지표 공부하기 (스터디) →</span> · <span style="cursor:pointer;color:var(--gold)" onclick="showView(\'events\')">🗓 이번 주 일정 →</span></div>';
  el.innerHTML=h; if(typeof initCards==='function')setTimeout(initCards,0); }
window.renderMacro=renderMacro;

function showView(v,noScroll){
  if(typeof _mfClose==='function'){ $$('.card.mf-open').forEach(function(x){ _mfClose(x); }); if(history.state&&history.state.mf){ try{ history.replaceState(null,''); }catch(e){} } }
  $$('.view').forEach(function(x){x.classList.remove('on');});
  var el=$('#v-'+v); if(el)el.classList.add('on');
  var _brf=$('#brief'); if(_brf)_brf.style.display=(!coinMode&&v==='home')?'':'none'; // 오늘의 브리핑은 HOME에서만
  var _gl=$('#glance'); if(_gl){ _gl.style.display=(!coinMode&&v==='home')?'':'none'; if(!coinMode&&v==='home')renderGlance(); }
  document.body.classList.toggle('home-glance',!coinMode&&v==='home'); // 홈 = 한눈에 보기 타일만 (10/12)
  var _brb=$('#briefBoard'); if(_brb)_brb.style.display=(!coinMode&&v==='home')?'':'none'; // 증시 요약·안내도 HOME에서만
  var _ecl=$('#econCal'); if(_ecl)_ecl.style.display=(!coinMode&&v==='home')?'':'none'; // 경제 일정도 HOME에서만
  if(!coinMode){ var _is=$('#idxstrip'); if(_is)_is.style.display=''; var _db=$('#demoban'); if(_db&&!useReal&&!useRealMkt)_db.style.display=''; }
  var _g=NAV_OF[v]||v; $$('#menu a').forEach(function(a){a.classList.toggle('on',a.dataset.v===_g);}); _renderSubtabs(v); _renderTabbar(v);
  if(v==='quant')renderQuant();
  if(v==='macro')renderMacro();
  if(v!=='stock')stopDetailLive(); // 상세를 벗어나면 라이브 폴링 중단
  if(typeof initCards==='function')setTimeout(initCards,0); // 새로 보이는 카드에 접기 버튼 부여
  if(v==='news')fetchNews();
  if(v==='stock'&&!noScroll)renderStockBrowse();
  if(v==='watch')renderWatch();
  if(v==='scr'&&typeof renderScreener==='function')renderScreener();
  if(v==='cmp'&&typeof renderCmp==='function')renderCmp();
  if(v==='jrnl'&&typeof renderJournal==='function')renderJournal();
  if(v==='pf'&&typeof renderPf==='function')renderPf();
  if(v==='breadth'&&typeof renderBreadth==='function')renderBreadth();
  if(v==='rot'&&typeof renderRot==='function')renderRot();
  if(v==='learn')renderLearn();
  if(v==='reco')renderReco();
  if(v==='recohist')renderRecoHist();
  if(v==='recoval')renderReco(); // 검증·성과 탭(#recoVal)은 renderReco 가 같이 채운다
  if(v==='events'){ renderWeekCal(); if(typeof _ECAL!=='undefined'&&_ECAL)renderEconCal('#eventsPanel'); else if(typeof _loadEcal==='function')_loadEcal(); }
  if(v==='brief'){ if(typeof renderBriefBoard==='function')renderBriefBoard('#briefPanel'); if(typeof renderBriefing==='function')renderBriefing(); renderMainNews(); }
  if(v==='market')renderHeatmap();
  if(v==='ai'&&typeof mountHomeAsk==='function')mountHomeAsk('#aiAsk','stock');
  if(typeof _mfSoon==='function')_mfSoon();
  if(!noScroll)window.scrollTo({top:0,behavior:'smooth'});
}
let _stkScroll=0;
let stkMkt='KR';
var _stkFilter='all';
var STK_FILTERS=[['all','전체'],['surge','급등 +5%↑'],['plunge','급락 -5%↓'],['up','상승'],['down','하락'],['kospi','코스피'],['kosdaq','코스닥']];
function stkPass(s){ var ch=s.ch||0, mk=(s.mk||'').toUpperCase();
  switch(_stkFilter){
    case 'surge': return ch>=5; case 'plunge': return ch<=-5;
    case 'up': return ch>0; case 'down': return ch<0;
    case 'kospi': return mk.indexOf('KOSDAQ')<0; case 'kosdaq': return mk.indexOf('KOSDAQ')>=0;
    default: return true; }
}
/* 미장 스크리너 — 매일 채점 자료(feeds/stock-scores-us.json) 의 20일 평균 거래대금 상위 100 (2026-10-12 사용자 결정) */
var _usScrF='all', _usScrInd='';
var US_SCR_FILTERS=[['all','전체'],['reco','미장 추천'],['hot','⚠ 과열'],['surge','급등 +5%↑'],['plunge','급락 -5%↓'],['up','상승'],['down','하락']];
function _usScrList(){ if(!_VSCU||!_VSCU.items)return null;
  return Object.keys(_VSCU.items).map(function(c){ var it=_VSCU.items[c]; return {c:c,n:it[12]||c,mk:it[13]||'',ccy:'USD',px:it[17],ch:it[7],tv:it[6],total:it[0],view:it[1],hot:(it[5]||[]).some(function(b){return String(b).indexOf('⚠ 과열')===0;}),ind:it[16]||''}; })
    .filter(function(s){ return s.tv!=null; }).sort(function(a,b){ return b.tv-a.tv; }).slice(0,100); }
function _usScrPass(s){ var ch=s.ch||0; if(_usScrInd&&s.ind!==_usScrInd)return false;
  switch(_usScrF){ case 'reco': return s.view==='추천'; case 'hot': return s.hot; case 'surge': return ch>=5; case 'plunge': return ch<=-5; case 'up': return ch>0; case 'down': return ch<0; default: return true; } }
function _renderUSBrowse(el,head){
  var all=_usScrList();
  if(!all){ el.innerHTML=head+'<div style="color:var(--faint);font-size:12.5px;padding:16px 4px">미장 종목 불러오는 중…</div>'; _loadVScoresUS().then(function(j){ if(stkMkt==='US'&&j)renderStockBrowse(); else if(stkMkt==='US') el.innerHTML=head+'<div style="color:var(--faint);font-size:12.5px;padding:16px 4px">미장 자료를 불러오지 못했어요</div>'; }); return; }
  var inds={}; all.forEach(function(s){ if(s.ind)inds[s.ind]=(inds[s.ind]||0)+1; });
  var indTop=Object.keys(inds).sort(function(a,b){return inds[b]-inds[a];}).slice(0,10);
  var list=all.filter(_usScrPass);
  var chip=function(on,attr,lab){ return '<button class="scfil'+(on?' on':'')+'" '+attr+'>'+lab+'</button>'; };
  el.innerHTML=head
    +'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">'+US_SCR_FILTERS.map(function(f){ return chip(f[0]===_usScrF,'data-uf="'+f[0]+'"',f[1]); }).join('')+'</div>'
    +(indTop.length?'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px"><span style="font-size:11.5px;color:var(--faint);align-self:center">업종</span>'+chip(!_usScrInd,'data-ui=""','전체')+indTop.map(function(k){ return chip(_usScrInd===k,'data-ui="'+esc(k)+'"',esc(k)+' <small style="opacity:.6">'+inds[k]+'</small>'); }).join('')+'</div>':'')
    +'<div style="overflow-x:auto"><table><thead><tr><th class="l">종목</th><th>현재가</th><th>등락률</th><th>20일 평균 거래대금</th><th>미장 평점</th></tr></thead><tbody>'
    +(list.length?list.map(function(s){ var vc=_VS_VC[s.view]||'var(--sub)';
      return '<tr class="rowbtn" data-c="'+esc(s.c)+'" data-n="'+esc(s.n)+'" data-mk="'+esc(s.mk)+'"><td class="l"><div class="sym">'+esc(s.n)+(s.hot?' <span style="font-size:10px;color:#f0b90b;border:1px solid #f0b90b;border-radius:5px;padding:0 4px">⚠ 과열</span>':'')+'<small>'+esc(s.c)+' · '+esc(s.mk)+(s.ind?' · '+esc(s.ind):'')+'</small></div></td>'
        +'<td class="num" id="bpx-'+esc(s.c)+'">'+(s.px!=null?_usd(s.px):'—')+'</td><td class="'+cls(s.ch)+'" id="bch-'+esc(s.c)+'" style="font-weight:700">'+pctTxt(s.ch)+'</td>'
        +'<td class="num" style="color:var(--sub)">$'+Math.round(s.tv*100).toLocaleString('en-US')+'M</td><td class="num"><b style="color:'+vc+'">'+s.total+'</b> <small style="color:'+vc+'">'+esc(s.view)+'</small></td></tr>'; }).join('')
      :'<tr><td colspan="5" style="text-align:center;color:var(--faint);padding:24px">조건에 맞는 종목이 없습니다.</td></tr>')+'</tbody></table></div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:10px" id="browseNote">'+esc(_vsDate(_VSCU.date))+'(미국) 장마감 채점 기준 · 20일 평균 거래대금 상위 100 중 '+list.length+'종목 · 시세 불러오는 중…</div>';
  $$('#stockPanel .rowbtn').forEach(function(tr){tr.onclick=function(){openStock(tr.dataset.c,{n:tr.dataset.n,mk:tr.dataset.mk});};});
  $$('#stockPanel .sbm').forEach(function(b){b.onclick=function(){stkMkt=b.dataset.m;renderStockBrowse();};});
  $$('#stockPanel [data-uf]').forEach(function(b){b.onclick=function(){_usScrF=b.dataset.uf;renderStockBrowse();};});
  $$('#stockPanel [data-ui]').forEach(function(b){b.onclick=function(){_usScrInd=b.dataset.ui;renderStockBrowse();};});
  browseQuotes(list.map(function(s){return s.c;}),'US');
}
function renderStockBrowse(){
  var el=$('#stockPanel'); if(!el)return;
  if(stkMkt==='US'){ return _renderUSBrowse(el,'<div class="sec-title" style="font-size:22px">종목 골라보기 (스크리너)</div><p class="sec-sub">미국은 나스닥·NYSE·AMEX 중 20일 평균 거래대금 상위 100종목이에요. 티커 검색도 됩니다 (예: AAPL).</p>'
    +'<div style="display:flex;gap:6px;margin-bottom:12px"><button class="ibtn sbm" data-m="KR" style="width:auto;padding:0 15px;border:1px solid var(--line);border-radius:20px;font-weight:800;font-size:13px">🇰🇷 국내</button><button class="ibtn sbm" data-m="US" style="width:auto;padding:0 15px;border:1px solid var(--gold);border-radius:20px;font-weight:800;font-size:13px;color:var(--gold)">🇺🇸 미국</button></div>'); }
  // 국내 실데이터: board(거래대금 상위 30) 우선 → 스크리너. 없으면 RADAR/데모.
  // (11/17) 실시간 목록이 오기 전엔 데모(STK) 가격을 보여주지 않는다 — 옛 시험 가격이 실제처럼 보였음.
  var base=(stkMkt==='US')?USTK:((KBOARD&&KBOARD.length)?KBOARD:((useReal&&KISUNIV&&KISUNIV.length)?KISUNIV:[]));
  var real=(stkMkt==='KR'&&((KBOARD&&KBOARD.length)||(useReal&&KISUNIV&&KISUNIV.length)));
  window._browseWait=(stkMkt==='KR'&&!real);
  var list=base.filter(stkPass);
  var showFilters=(stkMkt==='KR'); // 스크리너는 국내 board 대상
  el.innerHTML='<div class="sec-title" style="font-size:22px">종목 골라보기 (스크리너)</div><p class="sec-sub">거래대금 상위 종목을 조건으로 거릅니다. 티커·코드 검색도 됩니다 (예: AAPL, 005930).</p>'
    +'<div style="display:flex;gap:6px;margin-bottom:12px"><button class="ibtn sbm" data-m="KR" style="width:auto;padding:0 15px;border:1px solid '+(stkMkt==='KR'?'var(--gold)':'var(--line)')+';border-radius:20px;font-weight:800;font-size:13px'+(stkMkt==='KR'?';color:var(--gold)':'')+'">🇰🇷 국내</button><button class="ibtn sbm" data-m="US" style="width:auto;padding:0 15px;border:1px solid '+(stkMkt==='US'?'var(--gold)':'var(--line)')+';border-radius:20px;font-weight:800;font-size:13px'+(stkMkt==='US'?';color:var(--gold)':'')+'">🇺🇸 미국</button></div>'
    +(showFilters?('<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px" id="stkFilters">'+STK_FILTERS.map(function(f){return '<button class="scfil'+(f[0]===_stkFilter?' on':'')+'" data-f="'+f[0]+'">'+f[1]+'</button>';}).join('')+'</div>'):'')
    +'<div style="overflow-x:auto"><table><thead><tr><th class="l">종목</th><th class="spk-col">20일</th><th>현재가</th><th>등락률</th><th>거래대금</th></tr></thead><tbody>'
    +(list.length?list.map(function(s){var am=hasNum(s.amount)?s.amount:s.value;var amtT=hasNum(am)?fmtEok(Math.round(am/1e8)):'–';return '<tr class="rowbtn" data-c="'+s.c+'"><td class="l"><div class="sym">'+s.n+'<small>'+s.c+' · '+s.mk+'</small></div></td><td class="spk-col" id="spk-'+s.c+'">'+_spkSvg(_SPK[s.c])+'</td><td class="num" id="bpx-'+s.c+'">'+priceFmt(s,s.px)+'</td><td class="'+cls(s.ch)+'" id="bch-'+s.c+'" style="font-weight:700">'+pctTxt(s.ch)+'</td><td class="num" id="bam-'+s.c+'" style="color:var(--sub)">'+amtT+'</td></tr>';}).join(''):'<tr><td colspan="5" style="text-align:center;color:var(--faint);padding:24px">'+(window._browseWait?(_proxyDown?'⚠️ 실시간 시세 연결 실패 — 1분 뒤 자동으로 다시 시도해요.':'실시간 시세 불러오는 중…'):'조건에 맞는 종목이 없습니다.')+'</td></tr>')+'</tbody></table></div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:10px" id="browseNote">'+(real?('✅ 국내 실시간 · '+list.length+'종목 (거래대금 상위)'):(PROXY?(_proxyDown?'⚠️ 실시간 시세 연결 실패':'시세 불러오는 중…'):'실시간 시세 없음'))+'</div>';
  $$('#stockPanel .rowbtn').forEach(function(tr){tr.onclick=function(){openStock(tr.dataset.c);};});
  $$('#stockPanel .sbm').forEach(function(b){b.onclick=function(){stkMkt=b.dataset.m;renderStockBrowse();};});
  $$('#stockPanel .scfil').forEach(function(b){b.onclick=function(){_stkFilter=b.dataset.f;renderStockBrowse();};});
  browseQuotes(list.map(function(s){return s.c;}),stkMkt);
  if(stkMkt==='KR'&&real)_spkLoad(list.map(function(s){return s.c;}));
}
/* (11/17) 종목 표 20일 추세선 — 일봉 종가. 한 번에 3개씩만 요청하고 그날 안에는 다시 받지 않는다 */
var _SPK={}, _spkBusy=false;
try{ var _spkD=JSON.parse(sessionStorage.getItem('vtSpk')||'null'); if(_spkD&&_spkD.d===new Date().toDateString())_SPK=_spkD.v||{}; }catch(e){}
function _spkSvg(v){ if(!v||v.length<2)return '';
  var mn=Math.min.apply(null,v), mx=Math.max.apply(null,v), W=72, Hh=24, rg=(mx-mn)||1;
  var pts=v.map(function(y,i){return (i/(v.length-1)*W).toFixed(1)+','+(Hh-2-(y-mn)/rg*(Hh-4)).toFixed(1);}).join(' ');
  var col=v[v.length-1]>=v[0]?'var(--up)':'var(--down)';
  return '<svg viewBox="0 0 '+W+' '+Hh+'" width="'+W+'" height="'+Hh+'" style="display:block;margin:auto"><polyline points="'+pts+'" fill="none" stroke="'+col+'" stroke-width="1.5" stroke-linejoin="round"/></svg>'; }
function _spkLoad(codes){ if(_spkBusy||!PROXY)return; var todo=codes.filter(function(c){return !_SPK[c];}); if(!todo.length)return; _spkBusy=true;
  var run=function(){ var c=todo.shift(); if(!c)return Promise.resolve();
    return proxyJson('/candles?mkt=KR&code='+encodeURIComponent(c)+'&tf=D&limit=25').then(function(j){
      var cs=j&&j.candles; if(cs&&cs.length>1){ _SPK[c]=cs.slice(-20).map(function(k){return +k[4];}); var td=document.getElementById('spk-'+c); if(td)td.innerHTML=_spkSvg(_SPK[c]); }
    }).then(run); };
  Promise.all([run(),run(),run()]).then(function(){ _spkBusy=false; try{ sessionStorage.setItem('vtSpk',JSON.stringify({d:new Date().toDateString(),v:_SPK})); }catch(e){} }); }
/* 목록 시세를 /quotes 실데이터로 제자리 갱신 (클릭 전에도 실시간) */
function browseQuotes(codes,mkt){
  if(!PROXY||!codes.length) return;
  var got=0; for(var bi=0;bi<Math.min(codes.length,100);bi+=50) proxyJson('/quotes?mkt='+(mkt==='US'?'US':'KR')+'&codes='+codes.slice(bi,bi+50).join(',')).then(function(j){
    if(!j||!j.quotes) return;
    j.quotes.forEach(function(q){ if(!q||q.px==null)return; got++;
      var pxEl=$('#bpx-'+q.code), chEl=$('#bch-'+q.code); // q.code=심볼, q.c=등락률
      var ccy=(mkt==='US')?'USD':'KRW';
      if(pxEl) pxEl.textContent=(ccy==='USD')?('$'+(+q.px).toLocaleString('en-US',{maximumFractionDigits:2})):won(q.px);
      if(chEl&&hasNum(q.c)){ chEl.textContent=pctTxt(q.c); chEl.className='num '+cls(q.c); }
    });
    var note=$('#browseNote'); if(note&&got&&stkMkt===mkt) note.textContent=(mkt==='US'?'✅ 미국 실시간 시세 '+got+'종목 · 평점은 '+(_VSCU?_vsDate(_VSCU.date)+'(미국) 장마감 채점':'매일 채점')+' · 거래대금 상위 100':'✅ 국내 실시간 시세 · '+got+'종목');
  });
}
function bindNav(a){ a.onclick=function(e){ if(a.dataset.v)showView(a.dataset.v); }; }
$$('#menu a').forEach(bindNav);
$$('.more[data-v]').forEach(bindNav);
window.openStock=openStock; window.renderStockBrowse=renderStockBrowse;

/* ═══════════ 뉴스 (한국/미국 + 번역) ═══════════ */
const NEWS_FEEDS={
  KR:[{u:'https://www.yna.co.kr/rss/economy.xml',s:'연합뉴스'},{u:'https://www.hankyung.com/feed/finance',s:'한국경제'},{u:'https://www.mk.co.kr/rss/30100041/',s:'매일경제'},{u:'https://news.einfomax.co.kr/rss/allArticle.xml',s:'연합인포맥스'},{u:'https://rss.edaily.co.kr/stock_news.xml',s:'이데일리'},{u:'https://rss.mt.co.kr/mt_news.xml',s:'머니투데이'}],
  US:[{u:'https://www.cnbc.com/id/20910258/device/rss/rss.html',s:'CNBC 마켓'},{u:'https://www.cnbc.com/id/100003114/device/rss/rss.html',s:'CNBC 톱뉴스'},{u:'https://www.cnbc.com/id/10000664/device/rss/rss.html',s:'CNBC 이코노미'}]
};
let newsCat='KR', usTr=false, _trC={};
function relTime(d){var s=(Date.now()-d)/1000;if(s<0)s=0;if(s<60)return '방금';if(s<3600)return Math.floor(s/60)+'분 전';if(s<86400)return Math.floor(s/3600)+'시간 전';return Math.floor(s/86400)+'일 전';}
/* rss2json은 pubDate를 UTC 'YYYY-MM-DD HH:MM:SS'(타임존 표기 없음)로 준다.
   그대로 Date.parse 하면 브라우저가 로컬(KST)로 해석해 정확히 9시간 어긋난다 → UTC로 강제 해석 */
function parseNewsTime(pd){
  if(!pd) return Date.now();
  var t;
  if(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(pd)) t=Date.parse(pd.replace(' ','T')+'Z');
  else t=Date.parse(pd);
  if(!isFinite(t)) return Date.now();
  if(t>Date.now()+5*60000) t-=9*3600000; // 시간대 표기 없이 KST 로 적은 피드(예: 연합인포맥스) → 9시간 미래로 읽힘 보정
  return t;
}
function nowHM(){var d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
function decEnt(t){ var x=document.createElement('textarea'); for(var i=0;i<2&&/&[#a-z0-9]+;/i.test(t);i++){ x.innerHTML=t; t=x.value; } return t; }
function esc(t){return String(t).replace(/[&<>"]/g,function(m){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m];});}
function sentiment(t){var neg=['하락','급락','규제','관세','폭락','우려','경고','소송','제재','하향','파산','약세','손실','벌금','위기','충격','부진','논란','적자'];var pos=['상승','급등','호재','승인','유입','신고가','돌파','완화','호조','성장','상향','상장','투자','반등','회복','기대','최고','호실적','흑자','수주'];for(var i=0;i<neg.length;i++)if(t.indexOf(neg[i])>-1)return 'neg';for(var j=0;j<pos.length;j++)if(t.indexOf(pos[j])>-1)return 'pos';return '';}
function toggleTr(){ usTr=!usTr; var b=$('#trbtn'); if(b){b.classList.toggle('on',usTr);b.textContent=usTr?'🌐 번역 켜짐':'🌐 한글 번역';b.style.borderColor=usTr?'var(--gold)':'var(--line)';} fetchNews(); }
async function trOne(t){ if(!t)return t; if(_trC[t])return _trC[t]; try{var r=await fetch('https://api.mymemory.translated.net/get?langpair=en|ko&q='+encodeURIComponent(t.slice(0,480))).then(x=>x.json());var o=(r&&r.responseData&&r.responseData.translatedText)||t;if(/MYMEMORY WARNING|QUERY LENGTH|INVALID/i.test(o))o=t;_trC[t]=o;return o;}catch(e){return t;} }
/* 뉴스 — feeds/news-all.json(깃허브가 30분마다 국내 12·미국 5곳+한글 해외증시 모음, 같은 기사 묶음, scripts/update_news.py) 이 본선.
   그 파일이 없거나 1시간 넘게 묵었으면 예전처럼 브라우저에서 rss2json 으로 몇 곳을 직접 받아 섞는다. 2026-10-12 */
var _newsSrc='', _newsCatF='', _NEWSALL=null, _newsAllAt=0;
/* 뉴스 분류 (2026-10-12 사용자 결정: 업종 18 + 시장 3, 제목 앞엔 가장 강한 1개, 칩 거르기는 걸린 분류 전부)
   낱말 사전 방식 — 회사 이름은 2점, 일반 낱말은 1점. 업종이 하나라도 걸리면 시장 분류(증시·환율·금리)보다 앞선다. */
var NEWS_CATS=[
  ['반도체',2,/삼성전자|SK하이닉스|하이닉스|한미반도체|마이크론|엔비디아|TSMC|ASML|브로드컴|퀄컴|인텔|AMD|Micron|Nvidia|NVIDIA|Broadcom|Qualcomm|Intel/],
  ['반도체',1,/반도체|HBM|D램|디램|낸드|메모리|파운드리|웨이퍼|칩(?!거)|chip|semiconductor|DRAM|NAND/i],
  ['AI',2,/오픈AI|OpenAI|앤트로픽|Anthropic|챗GPT|ChatGPT|제미나이|Gemini|딥시크|DeepSeek/],
  ['AI',1,/(^|[^A-Za-z])AI([^A-Za-z]|$)|인공지능|생성형|데이터센터|GPU|LLM|에이전트|artificial intelligence/],
  ['2차전지',2,/LG에너지솔루션|LG엔솔|삼성SDI|SK온|에코프로|포스코퓨처엠|엘앤에프|CATL/],
  ['2차전지',1,/2차전지|이차전지|배터리|양극재|음극재|리튬|전고체|battery|lithium/i],
  ['자동차',2,/현대차|기아|현대모비스|테슬라|Tesla|GM|포드|Ford|도요타|Toyota|BYD/],
  ['자동차',1,/자동차|완성차|전기차|EV|자율주행|車|automaker/],
  ['조선',2,/HD현대중공업|한화오션|삼성중공업|HD한국조선해양|HD현대미포|한국조선해양/],
  ['조선',1,/조선|선박|LNG선|컨테이너선|수주.*척|해운|shipbuild/i],
  ['항공',2,/대한항공|아시아나|제주항공|티웨이|진에어|보잉|Boeing|에어버스|Airbus/],
  ['항공',1,/항공사|여객기|항공편|저비용항공|LCC|airline/i],
  ['방산',2,/한화에어로스페이스|LIG넥스원|한국항공우주|KAI|현대로템|록히드|Lockheed/],
  ['방산',1,/방산|방위산업|K-?방산|무기(?!한)|전투기|미사일|국방|탄약|defense/i],
  ['바이오',2,/삼성바이오|셀트리온|유한양행|알테오젠|한미약품|일라이릴리|Eli Lilly|화이자|Pfizer|노보노디스크|Novo Nordisk|바이오젠|Biogen/],
  ['바이오',1,/바이오|제약|신약|임상|FDA|비만약|치료제|의약품|biotech|pharma/i],
  ['원전',2,/두산에너빌리티|한국전력기술|한전기술|한수원|뉴스케일|NuScale/],
  ['원전',1,/원전|원자력|SMR|소형모듈원자로|우라늄|nuclear|uranium/i],
  ['전력',2,/LS ELECTRIC|LS일렉트릭|HD현대일렉트릭|효성중공업|한국전력|한전/],
  ['전력',1,/전력|변압기|전력망|송전|배전|전기요금|발전소|power grid|utilit/i],
  ['로봇',2,/레인보우로보틱스|두산로보틱스|보스턴다이내믹스|Boston Dynamics|피규어AI/],
  ['로봇',1,/로봇|휴머노이드|robot/i],
  ['금융',2,/KB금융|신한지주|하나금융|우리금융|메리츠|미래에셋|삼성생명|JP모건|JPMorgan|골드만|Goldman|모건스탠리|Morgan Stanley/],
  ['금융',1,/은행|증권사|보험|금융지주|카드사|저축은행|핀테크|bank/i],
  ['건설',2,/현대건설|삼성물산|GS건설|대우건설|DL이앤씨/],
  ['건설',1,/건설|부동산|아파트|분양|재건축|주택|PF|housing|real estate/i],
  ['화학',2,/LG화학|롯데케미칼|금호석유|한화솔루션|SK이노베이션|S-Oil|에쓰오일/],
  ['화학',1,/화학|석유화학|정유|유가|원유|나프타|에틸렌|oil|crude/i],
  ['철강',2,/포스코홀딩스|POSCO|현대제철|동국제강|고려아연/],
  ['철강',1,/철강|제철|비철|구리|알루미늄|steel|copper/i],
  ['게임',2,/엔씨소프트|넷마블|크래프톤|넥슨|펄어비스|카카오게임즈|닌텐도|Nintendo/],
  ['게임',1,/게임|game/i],
  ['엔터',2,/하이브|HYBE|SM엔터|JYP|YG엔터|넷플릭스|Netflix|디즈니|Disney/],
  ['엔터',1,/엔터|K-?팝|아이돌|콘서트|드라마|OTT|웹툰/],
  ['코인',2,/비트코인|이더리움|리플|XRP|솔라나|업비트|빗썸|코인베이스|Coinbase|Bitcoin|Ethereum/],
  ['코인',1,/가상자산|암호화폐|코인|스테이블코인|crypto|stablecoin/i],
  ['증시',0,/코스피|코스닥|증시|주가|지수|뉴욕증시|나스닥|S&P|다우|stocks?|Wall Street|Dow|Nasdaq/i],
  ['환율',0,/환율|원\/달러|원·달러|달러|엔화|위안|외환|dollar|yen|currency/i],
  ['금리',0,/금리|기준금리|연준|Fed|FOMC|국채|채권|금통위|파월|워시|인플레|물가|CPI|treasur|yield|rate cut|rate hike/i]
];
function newsCats(title){ var sc={}, mk={}; NEWS_CATS.forEach(function(c){ if(c[2].test(title)){ if(c[1]===0)mk[c[0]]=1; else sc[c[0]]=(sc[c[0]]||0)+c[1]; } });
  var sec=Object.keys(sc).sort(function(a,b){ return sc[b]-sc[a]; }), all=sec.concat(Object.keys(mk).filter(function(k){return sec.indexOf(k)<0;}));
  return all; }
var NEWS_CAT_ORDER=['반도체','AI','2차전지','자동차','조선','항공','방산','바이오','원전','전력','로봇','금융','건설','화학','철강','게임','엔터','코인','증시','환율','금리'];
function _newsAll(){ if(_NEWSALL&&Date.now()-_newsAllAt<5*60000)return Promise.resolve(_NEWSALL);
  return fetch('feeds/news-all.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(j){_NEWSALL=j;_newsAllAt=Date.now();} return j; }).catch(function(){return _NEWSALL;}); }
function _newsLive(cat,only){ var feeds=(NEWS_FEEDS[cat==='USKO'?'KR':cat]||[]).filter(function(f){ return !only||only.indexOf(f.s)>=0; });
  return Promise.all(feeds.map(function(f){return fetch('https://api.rss2json.com/v1/api.json?rss_url='+encodeURIComponent(f.u)).then(r=>r.json()).then(j=>({j:j,s:f.s})).catch(()=>null);}))
    .then(function(res){ var all=[]; res.forEach(function(x){if(x&&x.j&&x.j.items)x.j.items.forEach(function(it){all.push({title:decEnt(String(it.title||'')),link:it.link,t:parseNewsTime(it.pubDate),src:x.s,also:[]});});}); return all; }); }
function _newsKey(t){ return String(t).replace(/\[[^\]]*\]|\([^)]*\)/g,'').replace(/[^0-9A-Za-z가-힣]/g,'').toLowerCase().slice(0,28); }
async function fetchNews(){
  var cat=newsCat;
  var full=$('#fullNews'), home=$('#homeNews');
  if(full)full.innerHTML='<div style="color:var(--faint);font-size:12px;padding:8px 0">불러오는 중…</div>';
  try{
    var j=await _newsAll(), base=(j&&j[cat])?j[cat].map(function(x){return {title:x.title,link:x.link,t:x.t,src:x.src,also:x.also||[]};}):[];
    var stale=!j||!j.updated||(Date.now()-Date.parse(j.updated.replace(' ','T')+':00+09:00'))>60*60000;
    // 이데일리·머니투데이는 깃허브 서버 접속을 막아 모음에 안 들어온다 → 국내는 이 두 곳만 브라우저에서 직접
    var live=(stale||!base.length)&&cat!=='USKO'?await _newsLive(cat):(cat==='KR'?await _newsLive('KR',['이데일리','머니투데이']):[]);
    if(cat!==newsCat)return;
    var seen={}, all=[];
    base.concat(live).sort(function(a,b){return b.t-a.t;}).forEach(function(n){ var k=_newsKey(n.title); if(seen[k]){ if(seen[k].src!==n.src&&seen[k].also.indexOf(n.src)<0)seen[k].also.push(n.src); return; } seen[k]=n; all.push(n); });
    if(cat==='KR'){ _lastNews=all.slice(0,18); if(typeof renderBriefing==='function')renderBriefing(); }
    all.forEach(function(n){ n.cats=newsCats(n.title); });
    var srcs={}, cnt={}; all.forEach(function(n){ srcs[n.src]=(srcs[n.src]||0)+1; n.cats.forEach(function(c){ cnt[c]=(cnt[c]||0)+1; }); });
    if(_newsSrc&&!srcs[_newsSrc])_newsSrc=''; if(_newsCatF&&!cnt[_newsCatF])_newsCatF='';
    var shown=all.filter(function(n){ return (!_newsSrc||n.src===_newsSrc||n.also.indexOf(_newsSrc)>=0)&&(!_newsCatF||n.cats.indexOf(_newsCatF)>=0); }).slice(0,50);
    if(cat==='US'&&usTr){ if(full)full.innerHTML='<div style="color:var(--faint);font-size:12px;padding:8px 0">🌐 번역 중…</div>'; var tt=await Promise.all(shown.map(function(n){return trOne(n.title);})); if(cat!==newsCat)return; shown=shown.map(function(n,i){return Object.assign({},n,{title:tt[i]});}); }
    var catTag=function(n){ return n.cats&&n.cats.length?'<b style="color:var(--gold);font-weight:800;margin-right:4px">('+esc(n.cats[0])+')</b>':''; };
    function item(n){var se=sentiment(n.title);var st=se==='pos'?' <span class="up" style="font-size:10px;font-weight:800">▲</span>':se==='neg'?' <span class="down" style="font-size:10px;font-weight:800">▼</span>':'';
      var sr='<small style="color:var(--faint);margin-left:6px;font-size:10.5px">'+esc(n.src)+(n.also&&n.also.length?' 외 '+n.also.length+'곳':'')+'</small>';
      return '<a href="'+esc(n.link||'#')+'" target="_blank" rel="noopener"><span class="tm">'+relTime(n.t)+'</span><span class="tt">'+catTag(n)+esc(n.title)+st+sr+'</span></a>';}
    var chips='<div id="newsSrcChips" style="display:flex;gap:5px;flex-wrap:wrap;margin:0 0 10px">'+['']
      .concat(Object.keys(srcs).sort(function(a,b){return srcs[b]-srcs[a];})).map(function(k){ var on=(_newsSrc===k); return '<button class="scfil'+(on?' on':'')+'" data-ns="'+esc(k)+'" style="font-size:11.5px">'+(k?esc(k)+' <small style="opacity:.6">'+srcs[k]+'</small>':'전체 '+all.length)+'</button>'; }).join('')+'</div>';
    var cchips='<div id="newsCatChips" style="display:flex;gap:5px;flex-wrap:wrap;margin:0 0 10px"><span style="font-size:11.5px;color:var(--faint);align-self:center">분류</span>'+['']
      .concat(NEWS_CAT_ORDER.filter(function(k){return cnt[k];})).map(function(k){ var on=(_newsCatF===k); return '<button class="scfil'+(on?' on':'')+'" data-nc="'+esc(k)+'" style="font-size:11.5px">'+(k?esc(k)+' <small style="opacity:.6">'+cnt[k]+'</small>':'전체')+'</button>'; }).join('')+'</div>';
    if(full){ full.innerHTML=cchips+chips+shown.map(item).join('');
      $$('#newsSrcChips [data-ns]').forEach(function(b){ b.onclick=function(){ _newsSrc=b.dataset.ns; fetchNews(); }; });
      $$('#newsCatChips [data-nc]').forEach(function(b){ b.onclick=function(){ _newsCatF=b.dataset.nc; fetchNews(); }; }); }
    if(home&&cat==='KR')home.innerHTML=all.slice(0,7).map(item).join('');
    if(!all.length){ var nf='<div style="color:var(--faint);font-size:12px;padding:8px 0">뉴스를 불러오지 못했어요 · 잠시 후 다시 시도해요</div>'; if(full)full.innerHTML=nf; if(home&&cat==='KR')home.innerHTML=nf; if($('#newsupd'))$('#newsupd').textContent='· 불러오기 실패'; return; }
    if($('#newsupd'))$('#newsupd').textContent='· '+(j&&j.updated&&!stale?j.updated.slice(11)+' 모음':nowHM()+' 갱신')+' · '+shown.length+'건';
  }catch(e){ if(full)full.innerHTML='<div style="color:var(--faint);font-size:12px">뉴스를 불러오지 못했어요</div>'; }
}
$$('.nc').forEach(function(b){ b.onclick=function(){ newsCat=b.dataset.cat; _newsSrc=''; _newsCatF=''; $$('.nc').forEach(function(x){x.classList.toggle('on',x===b);x.style.borderColor=x===b?'var(--gold)':'var(--line)';}); var tb=$('#trbtn'); if(tb)tb.style.display=newsCat==='US'?'':'none'; fetchNews(); }; });

/* ═══════════ 테마 ═══════════ */
(function(){ var root=document.documentElement, tb=$('#theme'); var sv=null; try{sv=localStorage.getItem('aurtheme');}catch(e){}
  var _TI_SUN='<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/></svg>', _TI_MOON='<svg class="ti" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
  function ap(t){ root.setAttribute('data-theme',t); if(tb)tb.innerHTML=t==='dark'?_TI_SUN:_TI_MOON; }
  if(sv)ap(sv); else if(tb)tb.innerHTML=matchMedia('(prefers-color-scheme:dark)').matches?_TI_SUN:_TI_MOON;
  if(tb)tb.onclick=function(){ var cur=root.getAttribute('data-theme'); var n=(cur==='dark')?'light':(cur==='light'?'dark':(matchMedia('(prefers-color-scheme:dark)').matches?'light':'dark')); ap(n); try{localStorage.setItem('aurtheme',n);}catch(e){} renderIdx(); };
})();

/* ═══════════ 검색 ═══════════ */
/* 국내 종목코드 — 6자리 숫자, 또는 2024년부터 나온 새 형식(0126Z0·0167A0: 숫자로 시작, 영문 섞임) */
function _isKRCode(c){ return /^\d[0-9A-Z]{5}$/.test(String(c||'')); }
/* 검색용 전체 국내 종목 목록 — feeds/stock-list.json [[코드, 이름, 시장], ...] (주 1회 갱신, 첫 검색 때 한 번 받음) */
var _STKLIST=null, _stkListP=null;
var _STKLIST_US=null; // 미장 [티커, 한글 이름, 거래소] — feeds/stock-list-us.json (매일 미장 채점 때 갱신, 10/12)
function _loadStockList(){ if(_stkListP)return _stkListP;
  var us=fetch('feeds/stock-list-us.json').then(function(r){return r.ok?r.json():[];}).then(function(j){ _STKLIST_US=Array.isArray(j)?j:[]; _STKLIST_US.forEach(function(x){ x._k=_skey(x[1]); x._t=x[0].toLowerCase(); }); }).catch(function(){ _STKLIST_US=[]; });
  _stkListP=Promise.all([fetch('feeds/stock-list.json').then(function(r){return r.ok?r.json():[];}).then(function(j){ _STKLIST=Array.isArray(j)?j:[]; _STKLIST.forEach(function(x){ x._k=_skey(x[1]); }); return _STKLIST; }).catch(function(){ _STKLIST=[]; return []; }),us]).then(function(a){ return a[0]; }); return _stkListP; }
/* 비교용 키 — 대소문자·띄어쓰기·하이픈·점 무시 ("kodex200" = "KODEX 200", "s oil" = "S-Oil") */
function _skey(s){ return String(s||'').toLowerCase().replace(/[\s\-·.]/g,''); }
/* 한글로 부르는 영문 종목명 — 앞부분만 바꿔 끼운다 (엘지화학 → LG화학) */
var _SALIAS=[['에스케이','sk'],['엘지','lg'],['케이티앤지','kt&g'],['케이티','kt'],['씨제이','cj'],['에이치디','hd'],['지에스','gs'],['케이비','kb'],['에스오일','soil'],['네이버','naver'],['포스코','posco'],['엔씨소프트','엔씨소프트'],['디비','db'],['비엔케이','bnk'],['제이비','jb'],['에스디','sd'],['에이치엘비','hlb'],['삼전','삼성전자'],['하닉','sk하이닉스'],['현차','현대차'],['기아차','기아']];
function _skeys(raw){ var k=_skey(raw), out=[k]; _SALIAS.forEach(function(a){ if(k.indexOf(a[0])===0)out.push(a[1]+k.slice(a[0].length)); }); return out; }
/* 후보 고르기 — 정확 일치 > 앞부분 일치 > 포함. 같은 등급이면 목록 순서(시가총액 순) */
function _stkMatches(raw,lim){ lim=lim||8; var keys=_skeys(raw); if(!keys[0])return [];
  var res=[], seen={};
  function add(c,n,mk,rank,ord){ if(seen[c]){ if(rank<seen[c].rank){ seen[c].rank=rank; seen[c].ord=ord; } return; } var o={c:c,n:n,mk:mk,rank:rank,ord:ord}; seen[c]=o; res.push(o); }
  function rankOf(nk){ var best=9; keys.forEach(function(k){ if(nk===k)best=Math.min(best,0); else if(nk.indexOf(k)===0)best=Math.min(best,1); else if(nk.indexOf(k)>-1)best=Math.min(best,2); }); return best; }
  var digits=/^\d[0-9a-z]{0,5}$/.test(keys[0])&&/\d/.test(keys[0].slice(0,1));
  (_STKLIST||[]).forEach(function(x,i){ var xc=x[0].toLowerCase(), r=digits?(xc===keys[0]?0:(xc.indexOf(keys[0])===0?1:9)):rankOf(x._k||_skey(x[1])); if(r<9)add(x[0],x[1],x[2]||'KR',r,i); });
  if(!digits)(_STKLIST_US||[]).forEach(function(x,i){ var r=Math.min(rankOf(x._k), x._t===keys[0]?0:(x._t.indexOf(keys[0])===0&&keys[0].length>=2?1:9)); if(r<9)add(x[0],x[1],x[2]||'US',r,50000+i); });
  var pool=(typeof ALLSTK!=='undefined'?ALLSTK:STK)||[];
  pool.forEach(function(x,i){ var r=Math.min(rankOf(_skey(x.n)), _skey(x.c)===keys[0]?0:(!digits&&_skey(x.c).indexOf(keys[0])===0?1:9)); if(r<9)add(x.c,x.n,x.mk,r,100000+i); });
  res.sort(function(a,b){ return a.rank-b.rank||a.ord-b.ord; });
  return res.slice(0,lim); }
function _stkListMk(code){ var L=_STKLIST||[]; for(var i=0;i<L.length;i++){ if(L[i][0]===code)return L[i]; } return null; }
function doSearch(raw){ raw=(raw||'').trim(); if(!raw)return false;
  function open(code,m){ if(coinMode)setMode('stock'); if(m&&!_isKRCode(m.c))openStock(m.c,{n:m.n,mk:m.mk}); else openStock(code); return true; }
  // 1) 국내 종목 목록·보유 풀에서 찾기 (SK·LG·KT·NAVER 같은 영문 이름도 국내 종목이 먼저) — 미장 한글 이름(아이온큐 등)도
  var m=_stkMatches(raw,1)[0];
  if(m&&m.rank<=1) return open(m.c,m);
  // 2) 6자리 숫자 = 국내 코드
  if(_isKRCode(raw.toUpperCase())) return open(raw.toUpperCase());
  // 3) 영문 대문자 = 미국 티커
  if(/^[A-Za-z][A-Za-z.\-]{0,5}$/.test(raw) && raw===raw.toUpperCase()) return open(raw.toUpperCase());
  // 4) 이름 중간 일치
  if(m) return open(m.c,m);
  // 5) 그래도 영문이면 미국 티커로 시도
  if(/^[A-Za-z][A-Za-z.\-]{0,5}$/.test(raw)) return open(raw.toUpperCase());
  return false;
}
/* 검색 자동완성 — 입력하면 아래에 후보 8개, ↑↓ 로 고르고 Enter */
(function(){
  var q=$('#q'); if(!q)return;
  var box=document.createElement('div'); box.id='qSug';
  box.style.cssText='position:absolute;right:0;width:100%;min-width:min(320px,92vw);top:42px;z-index:60;background:var(--panel,#121821);border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.35);overflow:hidden;display:none';
  q.parentNode.appendChild(box);
  var items=[], cur=-1;
  function hide(){ box.style.display='none'; items=[]; cur=-1; }
  function paint(){ box.innerHTML=items.map(function(it,i){ var kr=_isKRCode(it.c);
      return '<div class="qs" data-i="'+i+'" style="display:flex;align-items:center;gap:8px;padding:9px 12px;cursor:pointer;font-size:13px;'+(i===cur?'background:var(--panel2);':'')+(i?'border-top:1px solid var(--line2);':'')+'">'
        +'<span style="font-weight:700;color:var(--ink);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+esc(it.n)+'</span>'
        +'<span style="color:var(--faint);font-size:11.5px;flex:none">'+esc(it.c)+'</span>'
        +'<span style="flex:none;font-size:10.5px;font-weight:800;padding:1px 6px;border-radius:5px;background:var(--panel2);color:'+(kr?'var(--sub)':'#4a9eff')+'">'+esc(it.mk||(kr?'KR':'US'))+'</span></div>'; }).join('');
    box.style.display=items.length?'':'none'; }
  function pick(it){ hide(); q.value=''; q.blur(); if(coinMode)setMode('stock'); if(_isKRCode(it.c))openStock(it.c); else openStock(it.c,{n:it.n,mk:it.mk}); }
  function refresh(){ var v=q.value.trim(); if(!v){ hide(); return; }
    var go=function(){ if(q.value.trim()!==v)return; items=_stkMatches(v,8); cur=items.length?0:-1; paint(); };
    if(_STKLIST)go(); else _loadStockList().then(go); }
  q.addEventListener('input',refresh);
  q.addEventListener('focus',function(){ _loadStockList(); if(q.value.trim())refresh(); });
  q.addEventListener('blur',function(){ setTimeout(hide,150); });
  box.addEventListener('mousedown',function(e){ var el=e.target.closest('.qs'); if(!el)return; e.preventDefault(); pick(items[+el.dataset.i]); });
  q.addEventListener('keydown',function(e){
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ if(!items.length)return; e.preventDefault(); cur=(cur+(e.key==='ArrowDown'?1:-1)+items.length)%items.length; paint(); return; }
    if(e.key==='Escape'){ hide(); return; }
    if(e.key!=='Enter')return;
    e.preventDefault();
    if(items.length&&cur>=0){ pick(items[cur]); return; }
    var self=this, v=self.value;
    var run=function(){ if(doSearch(v)){ hide(); self.value=''; self.blur(); } else { self.style.borderColor='var(--down)'; setTimeout(function(){self.style.borderColor='';},900); } };
    _loadStockList().then(run); }); // 목록을 받은 뒤에 찾는다 — 안 그러면 SK·LG 가 미국 티커로 간다
  setTimeout(_loadStockList,3000); // 홈 질문 상자도 같은 목록을 쓰도록 미리 받아 둔다
})();

/* ═══════════ 초기화 ═══════════ */
/* ═══════════ 코인 모드 (CoinGecko 실시간) ═══════════ */
let coinMode=false;
function fmtBig(v){ v=+v||0; if(v>=1e12)return (v/1e12).toFixed(2)+'T'; if(v>=1e9)return (v/1e9).toFixed(2)+'B'; if(v>=1e6)return (v/1e6).toFixed(1)+'M'; if(v>=1e3)return (v/1e3).toFixed(1)+'K'; return Math.round(v).toLocaleString('en-US'); }
function coinPx(p){ return '$'+(p>=1?(+p).toLocaleString('en-US',{maximumFractionDigits:2}):(+p).toPrecision(3)); }
function cCol(ch){ return ch>=0?'#16b364':'#f6465d'; } // 코인=초록↑/빨강↓(크립토 관례)
async function loadCoins(){
  var rr=$('#coinRadar');
  try{
    // 선물 터미널과 동일한 코인 유니버스(바이낸스 실시간 · 스테이블 없음)
    var COINU=[['BTC','비트코인'],['ETH','이더리움'],['SOL','솔라나'],['XRP','리플'],['DOGE','도지코인'],
      ['BNB','바이낸스코인'],['ADA','카르다노'],['AVAX','아발란체'],['LINK','체인링크'],['AAVE','AAVE'],
      ['NEAR','니어'],['UNI','유니스왑'],['SUI','SUI'],['TAO','TAO'],['BCH','비트코인캐시'],
      ['LTC','라이트코인'],['DOT','폴카닷'],['TRX','트론'],['ATOM','코스모스'],['ZEC','지캐시'],
      ['XLM','스텔라루멘'],['APT','앱토스'],['ARB','아비트럼'],['ICP','ICP'],['HBAR','HBAR'],
      ['ETC','이더리움클래식'],['1000SHIB','1000시바이누']];
    var all=await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr').then(function(r){return r.json();});
    if(!Array.isArray(all))throw 0;
    var mp={}; all.forEach(function(t){ mp[t.symbol]=t; });
    var rows=COINU.map(function(u){ var t=mp[u[0]+'USDT']; if(!t)return null;
      var px=+t.lastPrice, ch=+t.priceChangePercent, hi=+t.highPrice, lo=+t.lowPrice, qv=+t.quoteVolume;
      var rp=(hi>lo)?Math.round((px-lo)/(hi-lo)*100):50, st;
      if(ch<=-3)st='avoid'; else if(rp>=65)st='avoid'; else if(rp<=45)st='buy'; else st=(ch>=2?'buy':'wait');
      return {s:u[0],k:u[1],px:px,ch:ch,qv:qv,st:st}; }).filter(Boolean);
    if(!rows.length)throw 0;
    window._uiCoinRows=rows;window._uiCoinAt=Date.now();if(coinMode)uiCoinBar(); // 터미널과 동일한 고정 순서 유지(pill이 자연스럽게 섞이도록)
    var PILL={buy:['관심','#16b364','22,179,100'],wait:['관망','#e0a83e','224,168,62'],avoid:['주의','#f6465d','246,70,93']};
    rr.innerHTML='<thead><tr><th class="l">#</th><th class="l">코인</th><th>상태</th><th>가격</th><th>24h</th><th>거래대금</th></tr></thead><tbody>'
      +rows.map(function(c,i){ var p=PILL[c.st], col=cCol(c.ch);
        var _fav=(typeof isCoinFav==='function'&&isCoinFav(c.s));
        return '<tr class="rowbtn" data-sym="'+esc(c.s)+'" title="클릭 → 상세 차트"><td class="l"><span class="rank">'+(i+1)+'</span></td>'
          +'<td class="l"><div class="sym"><span class="cfav'+(_fav?' on':'')+'" data-sym="'+esc(c.s)+'" onclick="toggleCoinFav(\''+esc(c.s)+'\',event)" style="cursor:pointer;margin-right:5px;color:'+(_fav?'#f5b301':'var(--faint)')+'">'+(_fav?'★':'☆')+'</span>'+esc(c.s)+' <span style="color:#16b364;font-size:9px;font-weight:800;vertical-align:1px">●LIVE</span><small>'+esc(c.k)+'</small></div></td>'
          +'<td><span style="display:inline-block;padding:2px 9px;border-radius:20px;font-size:11px;font-weight:800;background:rgba('+p[2]+',.15);color:'+p[1]+'">'+p[0]+'</span></td>'
          +'<td class="num">'+coinPx(c.px)+'</td>'
          +'<td class="num" style="color:'+col+';font-weight:700">'+(c.ch>=0?'▲ +':'▼ ')+c.ch.toFixed(2)+'%</td>'
          +'<td class="num" style="color:var(--sub)">$'+fmtBig(c.qv)+'</td></tr>'; }).join('')+'</tbody>';
    $$('#coinRadar .rowbtn').forEach(function(tr){ tr.onclick=function(){ openCoin(tr.dataset.sym); }; });
    if($('#coinupd'))$('#coinupd').textContent='· '+nowHM()+' 실시간';
    // 코인 지표 카드(BTC/ETH/SOL) — 동일 바이낸스 실시간
    var cm=$('#coinMetrics'); if(cm){ var pk=function(sy){return mp[sy+'USDT'];};
      var cards=[['BTC','비트코인'],['ETH','이더리움'],['SOL','솔라나']].map(function(u){ var t=pk(u[0]); if(!t)return ''; var ch=+t.priceChangePercent, col=cCol(ch);
        return '<div class="idx"><div class="nm">'+u[0]+' · '+u[1]+'</div><div class="v num" style="color:'+col+'">'+coinPx(+t.lastPrice)+'</div><div class="d num" style="color:'+col+'">'+(ch>=0?'▲':'▼')+' '+Math.abs(ch).toFixed(2)+'%</div><div class="foot"><span>24h고 '+coinPx(+t.highPrice)+'</span><span>거래 $'+fmtBig(+t.quoteVolume)+'</span></div></div>'; }).join('');
      cm.innerHTML='<div class="idxstrip" style="margin-bottom:0">'+cards+'<div class="idx"><div class="nm">🪙 코인 RADAR</div><div class="v" style="color:var(--gold);font-size:22px">'+rows.length+'종목</div><div class="d" style="color:var(--sub)">바이낸스 실시간</div><div class="foot"><span>Binance</span><span>'+nowHM()+'</span></div></div></div>'; }
  }catch(e){ rr.innerHTML='<tbody><tr><td style="color:var(--faint);padding:14px">코인 데이터를 불러오지 못했어요(잠시 후 자동 재시도)</td></tr></tbody>'; }
  loadCoinMarket();
  loadSectors();
}
/* 🧭 섹터 히트 — 지금 돈이 도는 내러티브(CoinGecko 카테고리 · 24h). 4분 스로틀 */
var _lastSectors=0;
async function loadSectors(){ var el=$('#coinSectors'); if(!el)return;
  if(Date.now()-_lastSectors<240000 && el.querySelector('.secgrid'))return; // 4분 내 재조회 방지(레이트리밋)
  try{ var arr=await fetch('https://api.coingecko.com/api/v3/coins/categories').then(function(r){return r.json();});
    if(!Array.isArray(arr))throw 0; _lastSectors=Date.now();
    var WL=/(artificial intelligence|meme|defi|decentralized finance|real world|layer 1|layer 2|gaming|gamefi|depin|solana ecosystem|ethereum ecosystem|liquid staking|oracle|privacy|modular|restaking|payment|metaverse|derivatives|lending|perpetual|bitcoin ecosystem|data availability|zero knowledge|\bnft\b|\brwa\b|\bai\b|\bl1\b|\bl2\b)/i;
    var seen={}, cats=arr.filter(function(c){ if(c.market_cap_change_24h==null||!(c.market_cap>1.5e9)||!WL.test(c.name))return false; var key=c.name.toLowerCase().replace(/\s*\(.*\)/,''); if(seen[key])return false; seen[key]=1; return true; });
    cats.sort(function(a,b){return b.market_cap_change_24h-a.market_cap_change_24h;});
    var top=cats.slice(0,12);
    if(!top.length){ el.innerHTML='<div class="muted" style="font-size:12px;color:var(--faint)">섹터 데이터가 없어요</div>'; return; }
    el.innerHTML='<div class="secgrid">'+top.map(function(c){ var ch=c.market_cap_change_24h||0, col=cCol(ch);
      var tops=(c.top_3_coins_id||[]).slice(0,3).map(function(id){return (id||'').split('-')[0].toUpperCase();}).filter(Boolean).join(' · ');
      return '<div class="seccard"><div class="secname">'+esc(c.name.replace(/\s*\(.*\)/,''))+'</div><div class="secch" style="color:'+col+'">'+(ch>=0?'▲ +':'▼ ')+Math.abs(ch).toFixed(2)+'%</div><div class="sectop">'+esc(tops)+'</div><div class="secmc">시총 $'+fmtBig(c.market_cap)+'</div></div>'; }).join('')+'</div>';
    if($('#secupd'))$('#secupd').textContent='· '+nowHM();
  }catch(e){ if(!el.querySelector('.secgrid'))el.innerHTML='<div class="muted" style="font-size:12px;color:var(--faint)">섹터를 불러오지 못했어요(잠시 후 재시도)</div>'; }
}
window.loadSectors=loadSectors;
/* ===== 코인 모드 상단 메뉴(홈·RADAR·섹터·뉴스·관심·기초) ===== */
var _stockMenuHTML=null;
var _COIN_MENU='<a class="cmenu-a on" data-cs="home" onclick="coinNav(\'home\')">홈</a>'
  +'<a class="cmenu-a" data-cs="huntpsl" onclick="coinNav(\'huntpsl\')">Hoon TP/SL</a>' // 2026-10-19 사용자 요청: 홈 바로 아래 메뉴 하나 (내용은 사용자 확인 뒤 채움)
  +'<a class="cmenu-a" data-cs="ai" onclick="coinNav(\'ai\')">분석</a>'
  +'<a class="cmenu-a" data-cs="radar" onclick="coinNav(\'radar\')">레이더</a>'
  +'<a class="cmenu-a" data-cs="sector" onclick="coinNav(\'sector\')">섹터</a>'
  +'<a class="cmenu-a" data-cs="news" onclick="coinNav(\'news\')">뉴스</a>'
  +'<a class="cmenu-a" data-cs="watch" onclick="coinNav(\'watch\')">관심</a>'
  +'<a class="cmenu-a" data-cs="learn" onclick="coinNav(\'learn\')">기초</a>'
  +'<a class="cmenu-a" data-cs="bt" onclick="coinNav(\'bt\')">백테스트</a>'
  +'<a class="cmenu-a" data-cs="flow" onclick="coinNav(\'flow\')">흐름</a>'
  +'<a class="cmenu-a" data-cs="liq" onclick="coinNav(\'liq\')">청산맵</a>';
function _applyCoinMenu(on){ var menu=$('#menu'); if(!menu)return;
  if(on){ if(_stockMenuHTML===null)_stockMenuHTML=menu.innerHTML; menu.innerHTML=_COIN_MENU; menu.style.display='flex'; }
  else { if(_stockMenuHTML!==null){ menu.innerHTML=_stockMenuHTML; if(typeof bindNav==='function')$$('#menu a').forEach(bindNav); } menu.style.display='flex'; } }
function _ensureCoinSection(){ var s=$('#coinSection'); if(!s){ var host=$('#coinHost'); if(!host)return null; s=document.createElement('div'); s.id='coinSection'; s.style.display='none'; host.parentNode.insertBefore(s,host); } return s; }
window.coinNav=function(sec){ var body=$('#coinBody'), host=$('#coinHost'), sect=_ensureCoinSection(); if(!sect)return;
  if(typeof _mfClose==='function'){ $$('.card.mf-open').forEach(function(x){ _mfClose(x); }); if(history.state&&history.state.mf){ try{ history.replaceState(null,''); }catch(e){} } _mfSoon(); }
  if(sec!=='liq'){ _ctabCur=sec; if(typeof _renderTabbar==='function')_renderTabbar(); var ch=$('#coinHead'); if(ch)ch.style.display=(sec==='home'||sec==='radar'||sec==='sector')?'':'none'; }
  if(sec==='liq'){ if(typeof openLiqMap==='function')openLiqMap(_coinCur||'BTC'); return; }
  if(window._huntT){ clearInterval(window._huntT); window._huntT=null; }
  if(typeof stopLiq==='function')stopLiq(); if(typeof stopFlow==='function')stopFlow(); if(typeof stopCoinLive==='function')stopCoinLive(); // 다른 섹션으로 가면 엔진 정리
  $$('#menu .cmenu-a').forEach(function(a){ a.classList.toggle('on',a.dataset.cs===sec); });
  if(host){host.style.display='none';host.innerHTML='';}
  if(sec==='home'||sec==='radar'||sec==='sector'){ if(body)body.style.display=''; sect.style.display='none';
    var _cOpen=function(id){ var e=$(id), cd=e&&e.closest('.card'); if(!cd)return false; if(_mfIsM()){ setTimeout(function(){ mfApply(); if(cd.classList.contains('mf'))_mfOpen(cd); else cd.scrollIntoView({behavior:'smooth',block:'start'}); },160); } else cd.scrollIntoView({behavior:'smooth',block:'start'}); return true; };
    if(sec==='radar'){ if(!_cOpen('#coinRadar'))window.scrollTo({top:0,behavior:'smooth'}); }
    else if(sec==='sector'){ _cOpen('#coinSectors'); }
    else window.scrollTo({top:0,behavior:'smooth'});
    return; }
  if(body)body.style.display='none'; sect.style.display=''; window.scrollTo({top:0,behavior:'smooth'});
  if(sec==='ai'){ sect.innerHTML='<div class="sec-title">차트 분석 도우미</div><p class="sec-sub">코인·종목을 입력하거나 <b>차트 사진(📎)</b>을 첨부해 물어보면, 지지·저항·추세·RSI를 읽어 <b>교육용</b>으로 분석해줘요. 매매 지시는 아니에요.</p><div id="aiAskCoin"></div>'; if(typeof mountHomeAsk==='function')mountHomeAsk('#aiAskCoin','coin'); return; }
  if(sec==='huntpsl'){ renderHunt(sect); return; }
  if(sec==='bt'){ if(typeof renderBacktestReplay==='function')renderBacktestReplay(sect); return; }
  if(sec==='flow'){ if(typeof renderFlowMarkers==='function')renderFlowMarkers(sect); return; }
  if(sec==='news')renderCoinNews(sect); else if(sec==='watch')renderCoinWatch(sect); else if(sec==='learn')renderCoinLearn(sect);
};
/* 관심 코인(즐겨찾기) */
function _coinFav(){ try{return JSON.parse(localStorage.getItem('coinFav')||'[]');}catch(e){return [];} }
function _coinFavSet(a){ try{localStorage.setItem('coinFav',JSON.stringify(a));}catch(e){} }
window.isCoinFav=function(sym){ return _coinFav().indexOf(sym)>=0; };
window.toggleCoinFav=function(sym,ev){ if(ev){ev.stopPropagation();} var f=_coinFav(), i=f.indexOf(sym); if(i>=0)f.splice(i,1); else f.push(sym); _coinFavSet(f); var on=f.indexOf(sym)>=0;
  document.querySelectorAll('.cfav[data-sym="'+sym+'"]').forEach(function(el){ el.classList.toggle('on',on); el.textContent=on?'★':'☆'; }); };
/* HUNTPSL (2026-10-19 사용자 요청) — 코인 이름 누르면 현재가, TP(익절)/SL(손절) 가격 입력·저장. 이 기기 localStorage(huntTpSl)에 저장, 3초마다 시세 갱신, 닿으면 표시 */
var _HUNT={sel:null,list:null,px:{},hitShown:{}};
function _huntDB(){ var t=(typeof _huntResetAt==='function')?_huntResetAt():0, d={}; try{ d=JSON.parse(localStorage.getItem('huntTpSl')||'{}'); }catch(e){} Object.keys(d).forEach(function(k){ if(!d[k]||(d[k].at||0)<t)delete d[k]; }); return d; }
function _huntLive(){ var d=_huntDB(), o={}; Object.keys(d).forEach(function(k){ if(!d[k].del)o[k]=d[k]; }); return o; }
function _huntSave(d){ try{ localStorage.setItem('huntTpSl',JSON.stringify(d)); }catch(e){} }
/* 제출 기록 (2026-10-19 사용자 요청: 입력해서 제출하면 기록, 입력칸 아래에 표시) — localStorage huntLog, 최근 200건 */
/* 기록 초기화 기준 시각 (2026-10-19 사용자: "이제까지 기록 삭제, 실전으로") — 이 시각 전 제출·TP/SL 은 모든 기기에서 버린다.
   화면의 [기록 전체 삭제] 는 huntResetAt(동기화 키)을 지금으로 올려 같은 효과 */
var HUNT_RESET_AT=1792407008923;
function _huntResetAt(){ var v=0; try{ v=+localStorage.getItem('huntResetAt')||0; }catch(e){} return Math.max(HUNT_RESET_AT,v); }
function _huntLogs(){ var t=_huntResetAt(); try{ return JSON.parse(localStorage.getItem('huntLog')||'[]').filter(function(r){ return r&&r.at>=t; }); }catch(e){ return []; } }
function _huntLogSave(a){ var t=_huntResetAt(); try{ localStorage.setItem('huntLog',JSON.stringify(a.filter(function(r){ return r&&r.at>=t; }).slice(0,200))); }catch(e){} }
window._huntResetAll=function(){ if(!confirm('Hoon TP/SL 제출 기록·TP/SL·승률을 모두 지울까요? (동기화된 기기도 같이 지워져요)'))return; var t=Date.now(); try{ localStorage.setItem('huntResetAt',String(t)); localStorage.setItem('huntLog','[]'); localStorage.setItem('huntTpSl','{}'); }catch(e){} if(typeof toast==='function')toast('기록을 모두 지웠어요'); _huntLogRender(); if(_HUNT.sel)_huntPick(_HUNT.sel); _huntList(); _huntSyncSoon(); };
/* 포지션 계산 (2026-10-21 사용자 결정) — 레버리지·비중·지정가 진입·물타기·중간 청산.
   기록 r: lev(레버리지, 없으면 1) · w(처음 비중 % — 계좌 대비 증거금) · e(지정 진입가) · st('wait' = 지정가 대기) · f([{p,w,at}] 체결 목록, 물타기마다 추가)
           p0(평단 = 체결가를 비중으로 가중평균) · hit('TP'|'SL'|'CL' 중간 청산) · ck('익절'|'약손절') · px1(청산가) · cxl(대기 주문 취소) · u(마지막 수정 시각, 동기화 때 최신 판정)
   수익률 3가지: 가격% (방향 반영) → 레버리지 수익률 = 가격% × 레버리지 → 계좌% = 레버리지 수익률 × 총 비중 / 100 */
function _huntLev(r){ return +r.lev>0?+r.lev:1; }
function _huntWt(r){ if(r.f&&r.f.length){ var t=0; for(var i=0;i<r.f.length;i++){ if(!(+r.f[i].w>0))return null; t+=+r.f[i].w; } return t; } return +r.w>0?+r.w:null; }
function _huntAvg(f){ if(!f||!f.length)return null; var ok=f.every(function(x){ return +x.w>0; }), sw=0, sp=0; f.forEach(function(x){ var w=ok?+x.w:1; sw+=w; sp+=w*x.p; }); return sw?sp/sw:null; }
function _huntPct(r,x){ if(!x||!r.p0)return null; return (r.side!=='short'?x/r.p0-1:r.p0/x-1)*100; }
function _huntExit(r){ return r.hit==='TP'?r.tp:r.hit==='SL'?r.sl:r.hit==='CL'?r.px1:null; }
function _huntRet(r){ return r.hit?_huntPct(r,_huntExit(r)):null; }
function _huntROE(v,r){ return v==null?null:v*_huntLev(r); }
function _huntAcct(v,r){ var w=_huntWt(r); return v==null||w==null?null:v*_huntLev(r)*w/100; }
/* 승률·평균에 쓰는 값 = 계좌% (비중을 안 넣은 기록은 레버리지 수익률) */
function _huntScore(r){ var v=_huntRet(r); if(v==null)return null; var a=_huntAcct(v,r); return a!=null?a:_huntROE(v,r); }
/* 물타기로 평단이 SL 너머로 가면 SL 도달도 이익일 수 있어 TP 외에는 결과 부호로 판정 */
function _huntWin(r){ if(r.hit==='TP')return true; var v=_huntRet(r); return v!=null&&v>0; }
function _huntDone(r){ return !!r.hit&&!r.cxl; }
function _huntOpen(r){ return !r.del&&!r.cxl&&!r.hit; }
function _huntP3(v,r,big){ var P=function(x,lab){ return x==null?'':'<span style="color:'+cCol(x)+(big?';font-weight:700':'')+'">'+(x>=0?'+':'')+x.toFixed(2)+'%</span>'+(lab?'<small style="color:var(--faint)"> '+lab+'</small>':''); };
  if(v==null)return '—'; var roe=_huntROE(v,r), ac=_huntAcct(v,r), lv=_huntLev(r);
  return P(lv>1?roe:v,lv>1?lv+'x':'')+(ac!=null?'<br>'+P(ac,'계좌'):'')+(lv>1?'<br><small style="color:var(--faint)">가격 '+(v>=0?'+':'')+v.toFixed(2)+'%</small>':''); }
function _huntLogHTML(){ var L=_huntLogs().filter(function(r){ return !r.del&&!r.cxl; }); if(!L.length)return '<div class="muted" style="font-size:12px;padding:6px 0">아직 제출한 기록이 없어요</div>';
  var T=function(t){ var d=new Date(t); return (d.getMonth()+1)+'/'+d.getDate()+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
  return '<div style="overflow-x:auto"><table class="mxt" style="min-width:560px;font-size:12.5px"><tr><th>제출 시각</th><th>코인</th><th>진입(평단)</th><th>TP / SL</th><th>손익비</th><th>지금·결과</th><th>상태</th><th></th></tr>'
    +L.map(function(r){ var px=_HUNT.px[r.s], lg=r.side!=='short', base=r.p0||r.e, rr=(r.tp&&r.sl&&base&&(lg?r.sl<base:r.sl>base))?(Math.abs(r.tp-base)/Math.abs(base-r.sl)).toFixed(2):'—';
      var v=r.hit?_huntRet(r):(r.st==='wait'?null:_huntPct(r,px)), wt=_huntWt(r), nf=(r.f||[]).length;
      var st=r.st==='wait'?'<span style="color:var(--gold)">진입 대기</span><br><small style="color:var(--faint)">$'+_huntFmt(r.e)+'</small>'
        :r.hit?'<b style="color:'+(_huntWin(r)?'#2ebd85':'#f6465d')+'">'+(r.hit==='CL'?(r.ck||'청산'):r.hit+' 도달')+'</b><br><small style="color:var(--faint)">'+T(r.hitAt)+'</small>':'<span style="color:var(--sub)">진행 중</span>';
      if((r.ed||[]).length)st+='<br><small style="color:var(--gold)" title="'+esc(r.ed.map(function(x){ return T(x.at)+' TP '+(x.tp0?_huntFmt(x.tp0):'—')+'→'+(x.tp?_huntFmt(x.tp):'—')+' · SL '+(x.sl0?_huntFmt(x.sl0):'—')+'→'+(x.sl?_huntFmt(x.sl):'—'); }).join('\n'))+'">TP/SL 수정 '+r.ed.length+'회</small>';
      return '<tr><td>'+T(r.at)+'</td><td><b style="cursor:pointer" onclick="_huntPick(\''+r.s+'\')">'+esc(r.s)+'</b><br>'+_huntSideTag(r)+' <small style="font-weight:700;color:'+(lg?'#f6465d':'#2ebd85')+'">'+_huntLev(r)+'x'+(wt!=null?' · '+(+wt.toFixed(2))+'%':'')+'</small></td>'
        +'<td>'+(r.p0?'$'+_huntFmt(r.p0)+(nf>1?'<br><small style="color:var(--gold)">물타기 '+(nf-1)+'회</small>':''):'—')+'</td>'
        +'<td><span style="color:#2ebd85">'+(r.tp?_huntFmt(r.tp):'—')+'</span><br><span style="color:#f6465d">'+(r.sl?_huntFmt(r.sl):'—')+'</span></td><td>1 : '+rr+'</td>'
        +'<td>'+_huntP3(v,r,1)+'</td><td>'+st+'</td><td><span style="cursor:pointer;color:var(--faint)" title="이 기록 지우기" onclick="_huntLogDel(\''+r.s+'\','+r.at+')">✕</span></td></tr>'; }).join('')+'</table></div>'; }
/* 승률 표 (2026-10-19 사용자 요청, 10/21 계좌% 기준) — 승 = TP 도달 또는 이익 청산, 패 = SL 도달 또는 손실 청산. 대기·진행은 따로 셈 */
function _huntStatHTML(){ var L=_huntLogs().filter(function(r){ return !r.del&&!r.cxl; }); if(!L.length)return '';
  var avg=function(a){ return a.length?a.reduce(function(x,y){return x+y;},0)/a.length:null; };
  var grp=function(arr){ var d=arr.filter(_huntDone), W=d.filter(_huntWin), Lo=d.filter(function(r){ return !_huntWin(r); });
    var sc=function(a){ return a.map(_huntScore).filter(function(v){return v!=null;}); }, rs=sc(d);
    return {n:arr.length, done:d.length, w:W.length, l:Lo.length, wait:arr.length-d.length, wr:d.length?W.length/d.length*100:null, avg:avg(rs), sum:rs.reduce(function(a,b){return a+b;},0), aw:avg(sc(W)), al:avg(sc(Lo))}; };
  var P=function(v,b){ return v==null?'<span style="color:var(--faint)">—</span>':'<'+(b?'b':'span')+' style="color:'+cCol(v)+'">'+(v>=0?'+':'')+v.toFixed(2)+'%</'+(b?'b':'span')+'>'; };
  var row=function(nm,g,bold){ return '<tr'+(bold?' style="font-weight:800;background:var(--panel2)"':'')+'><td>'+nm+'</td><td>'+g.n+'</td><td style="color:#2ebd85">'+g.w+'</td><td style="color:#f6465d">'+g.l+'</td><td style="color:var(--faint)">'+g.wait+'</td>'
    +'<td><b style="font-size:14px">'+(g.wr==null?'—':g.wr.toFixed(1)+'%')+'</b></td><td>'+P(g.aw)+'</td><td>'+P(g.al)+'</td><td>'+P(g.avg)+'</td><td>'+P(g.done?g.sum:null,1)+'</td></tr>'; };
  var all=grp(L), syms=[]; L.forEach(function(r){ if(syms.indexOf(r.s)<0)syms.push(r.s); });
  var lg=L.filter(function(r){return r.side!=='short';}), sh=L.filter(function(r){return r.side==='short';});
  return '<div style="font-weight:800;font-size:13.5px;margin:16px 0 4px">🏆 승률 <span style="font-size:11px;color:var(--faint);font-weight:600">승 = TP 도달·이익으로 끝남 · 패 = 손실로 끝남(SL·약손절) · 수익률은 <b>계좌 %</b> (가격% × 레버리지 × 비중, 비중 없는 기록은 레버리지 수익률)</span></div>'
    +'<div style="overflow-x:auto"><table class="mxt" style="min-width:620px;font-size:12.5px"><tr><th>구분</th><th>제출</th><th>승</th><th>패</th><th>대기·진행</th><th>승률</th><th>평균 이익</th><th>평균 손실</th><th>건당 평균</th><th>누적</th></tr>'
    +row('전체',all,true)+(lg.length&&sh.length?row('롱',grp(lg))+row('숏',grp(sh)):'')+syms.map(function(s){ return row(esc(s),grp(L.filter(function(r){return r.s===s;}))); }).join('')+'</table></div>'; }
/* 제출 → 디스코드 웹후크 (2026-10-19 사용자 요청). 주소는 공개 저장소에 넣지 않고 화면 설정칸 → 이 기기 localStorage(huntHook, ☁️ 동기화 코드에 포함) */
/* 기본 웹후크 (2026-10-19 사용자 지정 채널). 화면 칸에 다른 주소를 넣으면 그게 우선 */
var HUNT_HOOK_DEFAULT='https://discord.com/api/webhooks/1561688500552732702/aWyqJfipyNNmCvN_55DSLWGdkIb89eOAG3YcvjZj3jc0dc2EXkshPN2IM5KaVEnsHqJD';
function _huntHook(){ try{ return localStorage.getItem('huntHook')||HUNT_HOOK_DEFAULT; }catch(e){ return HUNT_HOOK_DEFAULT; } }
window._huntHookSet=function(){ var v=(($('#huntHookIn')||{}).value||'').trim(); if(v&&!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+/.test(v)){ if(typeof toast==='function')toast('디스코드 웹후크 주소 형식이 아니에요'); return; }
  try{ if(v)localStorage.setItem('huntHook',v); else localStorage.removeItem('huntHook'); }catch(e){} if(typeof toast==='function')toast(v?'웹후크 저장했어요':'웹후크 지웠어요'); var b=$('#huntHookBox'); if(b)b.outerHTML=_huntHookBox(); _huntSyncSoon(); };
window._huntHookTest=function(){ _huntSend({content:'✅ VANTOR Hoon TP/SL 웹후크 연결 시험'},function(ok){ if(typeof toast==='function')toast(ok?'디스코드로 보냈어요':'보내기 실패 — 주소를 확인하세요'); }); };
function _huntSend(body,cb){ var u=_huntHook(); if(!u){ cb&&cb(false); return; }
  fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}).then(function(r){ cb&&cb(r.ok); }).catch(function(){ cb&&cb(false); }); }
function _huntHookBox(){ var h=_huntHook(), own=(function(){ try{ return localStorage.getItem('huntHook')||''; }catch(e){ return ''; } })();
  return '<details id="huntHookBox" style="margin-top:10px"><summary style="cursor:pointer;font-size:12.5px;font-weight:800">🔔 디스코드 알림 '+'<span style="color:#2ebd85">연결됨 — 제출·TP/SL 도달 때 보내요'+(own?' (직접 넣은 주소)':' (기본 채널)')+'</span>'+'</summary>'
    +'<div style="display:flex;gap:6px;margin-top:6px"><input id="huntHookIn" type="password" value="'+esc(own)+'" placeholder="다른 채널로 보내려면 웹후크 주소 (비우면 기본 채널)" style="flex:1;padding:8px 10px;border:1px solid var(--line);border-radius:9px;background:var(--panel2);color:var(--ink);font:inherit;font-size:12.5px">'
    +'<button class="tf" onclick="_huntHookSet()">저장</button><button class="tf" onclick="_huntHookTest()">시험</button></div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:4px">디스코드 채널 설정 → 연동 → 웹후크에서 주소 복사. 이 기기(와 같은 동기화 코드 기기)에만 저장되고 사이트 코드엔 안 들어가요.</div></details>'; }
function _huntWR(){ var L=_huntLogs().filter(function(x){ return !x.del&&_huntDone(x); }), w=L.filter(_huntWin).length; return L.length?(w/L.length*100).toFixed(1)+'% ('+w+'승 '+(L.length-w)+'패)':'아직 결과 없음'; }
function _huntF(v){ return v==null?'—':(v>=0?'+':'')+v.toFixed(2)+'%'; }
function _huntSideTag(r){ var lg=r.side!=='short'; return '<b style="display:inline-block;padding:1px 7px;border-radius:5px;font-size:11.5px;font-weight:800;color:#fff;background:'+(lg?'#f6465d':'#2ebd85')+'">'+(lg?'롱':'숏')+'</b>'; }
function _huntPosTxt(r){ var wt=_huntWt(r); return _huntLev(r)+'x'+(wt!=null?' · 비중 '+(+wt.toFixed(2))+'%':''); }
/* 이 결과가 계좌에 주는 영향 한 줄: 가격% → 레버리지 → 계좌 */
function _huntImpact(v,r){ if(v==null)return '—'; var a=_huntAcct(v,r); return _huntF(v)+(_huntLev(r)>1?' → '+_huntF(_huntROE(v,r))+' ('+_huntLev(r)+'x)':'')+(a!=null?' → 계좌 '+_huntF(a):''); }
function _huntNotify(r){ if(!_huntHook())return; var lg=r.side!=='short', base=r.p0||r.e, wait=r.st==='wait', tmp={side:r.side,p0:base,lev:r.lev,w:r.w};
  var rr=(r.tp&&r.sl&&base)?(Math.abs(r.tp-base)/Math.abs(base-r.sl)).toFixed(2):'—';
  _huntSend({embeds:[{title:'🎯 Hoon TP/SL '+(wait?'지정가 대기':'진입')+' — '+r.s+' '+(lg?'롱':'숏'),color:lg?0xf6465d:0x2ebd85,
    fields:[{name:wait?'진입 지정가 (대기)':'진입가',value:'$'+_huntFmt(base),inline:true},{name:'레버리지·비중',value:_huntPosTxt(r),inline:true},{name:'손익비',value:'1 : '+rr,inline:true},
      {name:'TP',value:r.tp?'$'+_huntFmt(r.tp)+'\n'+_huntImpact(_huntPct(tmp,r.tp),tmp):'—',inline:true},{name:'SL',value:r.sl?'$'+_huntFmt(r.sl)+'\n'+_huntImpact(_huntPct(tmp,r.sl),tmp):'—',inline:true},
      {name:'지금까지 승률',value:_huntWR(),inline:true}],
    footer:{text:'VANTOR · 바이낸스 선물 시세'},timestamp:new Date(r.at).toISOString()}]},function(ok){ if(!ok&&typeof toast==='function')toast('디스코드 전송 실패'); }); }
/* 지정가 체결 · 물타기 → 디스코드 (2026-10-21) */
function _huntNotifyFill(r){ if(!_huntHook())return; _huntSend({embeds:[{title:'📥 진입 체결 — '+r.s+' '+(r.side!=='short'?'롱':'숏'),color:0xe0b552,
    fields:[{name:'진입가',value:'$'+_huntFmt(r.p0),inline:true},{name:'레버리지·비중',value:_huntPosTxt(r),inline:true},{name:'TP / SL',value:(r.tp?'$'+_huntFmt(r.tp):'—')+' / '+(r.sl?'$'+_huntFmt(r.sl):'—'),inline:true}],
    footer:{text:'VANTOR Hoon TP/SL'},timestamp:new Date().toISOString()}]}); }
function _huntNotifyAdd(r,add,old){ if(!_huntHook())return; _huntSend({embeds:[{title:'➕ 물타기 — '+r.s+' '+(r.side!=='short'?'롱':'숏'),color:0xe0b552,
    fields:[{name:'추가',value:'$'+_huntFmt(add.p)+(+add.w>0?' · 비중 +'+add.w+'%':''),inline:true},{name:'평단',value:'$'+_huntFmt(old)+' → $'+_huntFmt(r.p0),inline:true},{name:'레버리지·총 비중',value:_huntPosTxt(r),inline:true},
      {name:'TP',value:r.tp?'$'+_huntFmt(r.tp)+'\n'+_huntImpact(_huntPct(r,r.tp),r):'—',inline:true},{name:'SL',value:r.sl?'$'+_huntFmt(r.sl)+'\n'+_huntImpact(_huntPct(r,r.sl),r):'—',inline:true}],
    footer:{text:'VANTOR Hoon TP/SL'},timestamp:new Date(add.at).toISOString()}]}); }
/* TP·SL 도달·중간 청산 → 디스코드 (2026-10-19 사용자 결정, 10/21 청산 추가) — 이 화면을 열어 둔 기기가 감지한 순간 1번 */
function _huntNotifyHit(r){ if(!_huntHook())return; var ret=_huntRet(r), win=_huntWin(r), t0=r.openAt||r.at;
  var mins=Math.round((r.hitAt-t0)/60000), dur=mins<60?mins+'분':mins<1440?(mins/60).toFixed(1)+'시간':(mins/1440).toFixed(1)+'일';
  var ttl=r.hit==='CL'?((win?'💰 ':'✂️ ')+(r.ck||'청산')+(win?' (이익)':' (손실)')):(r.hit==='TP'?'✅ TP 도달':(win?'🟢 SL 도달 (물타기 평단 기준 이익 · 승)':'❌ SL 도달'));
  _huntSend({embeds:[{title:ttl+' — '+r.s+' '+(r.side!=='short'?'롱':'숏'),color:win?0x2ebd85:0xf6465d,
    fields:[{name:'결과',value:_huntImpact(ret,r),inline:false},{name:'평단 → 청산',value:'$'+_huntFmt(r.p0)+' → $'+_huntFmt(_huntExit(r)),inline:true},{name:'레버리지·비중',value:_huntPosTxt(r),inline:true},{name:'걸린 시간',value:dur,inline:true},
      {name:'누적 승률',value:_huntWR(),inline:true}],
    footer:{text:'VANTOR Hoon TP/SL'},timestamp:new Date(r.hitAt).toISOString()}]}); }
function _huntLogRender(){ var e=$('#huntLog'); if(e)e.innerHTML=_huntLogHTML(); var st=$('#huntStat'); if(st)st.innerHTML=_huntStatHTML()+(_huntLogs().length?'<div style="text-align:right;margin-top:6px"><span onclick="_huntResetAll()" style="cursor:pointer;font-size:11.5px;color:var(--faint)">🗑 기록 전체 삭제</span></div>':''); }
window._huntLogDel=function(sym,at){ var L=_huntLogs(); L.forEach(function(r){ if(r.s===sym&&r.at===at){ r.del=1; r.delAt=Date.now(); } }); _huntLogSave(L); _huntLogRender(); _huntSyncSoon(); };
/* ☁️ 기기 간 동기화 (2026-10-19 사용자 결정) — 동기화 코드가 있으면 HUNTPSL 을 열 때·30초마다 서버 기록을 받아 '합친다'.
   기존 동기화는 통째 덮어쓰기라 PC·폰 기록이 서로 지워질 수 있어서, 이 두 값만 합치기: 기록 = (코인+제출 시각) 기준 합집합·지운 표시 우선·도달 정보 보존, 코인별 TP/SL = 더 최근 것 */
function _huntMerge(remote){ if(!remote||!remote.data)return false; var ch=false;
  var rr=+remote.data.huntResetAt||0; if(rr>_huntResetAt()){ try{ localStorage.setItem('huntResetAt',String(rr)); }catch(e){} ch=true; }
  /* 기록 = (코인+제출 시각) 합집합. 같은 기록이면 마지막 수정(u)이 더 늦은 쪽(물타기·체결·청산 반영본), 지운 표시·결과는 어느 쪽에 있든 살린다 */
  try{ var R=JSON.parse(remote.data.huntLog||'[]'), L=_huntLogs(), key=function(r){ return r.s+'|'+r.at; }, m={}, U=function(r){ return r.u||r.hitAt||r.at||0; };
    L.forEach(function(r){ m[key(r)]=r; });
    R.forEach(function(r){ var k=key(r), a=m[k]; if(!a){ m[k]=r; ch=true; return; }
      if(U(r)>U(a)){ var keep=a; a=m[k]=JSON.parse(JSON.stringify(r)); ch=true; if(keep.del&&!a.del){ a.del=1; a.delAt=keep.delAt; } if(keep.hit&&!a.hit){ a.hit=keep.hit; a.hitAt=keep.hitAt; a.px1=keep.px1; a.ck=keep.ck; } if(keep.cxl)a.cxl=1; }
      if(r.del&&!a.del){ a.del=1; a.delAt=r.delAt; ch=true; } if(r.hit&&!a.hit){ a.hit=r.hit; a.hitAt=r.hitAt; a.px1=r.px1; a.ck=r.ck; ch=true; } if(r.cxl&&!a.cxl){ a.cxl=1; ch=true; } });
    var out=Object.keys(m).map(function(k){ return m[k]; }).sort(function(x,y){ return y.at-x.at; }); _huntLogSave(out); }catch(e){}
  try{ var RT=JSON.parse(remote.data.huntTpSl||'{}'), T=_huntDB();
    Object.keys(RT).forEach(function(k){ var r=RT[k], a=T[k]; if(!a||(r.at||0)>(a.at||0)||(r.hit&&!a.hit&&r.at===a.at)){ T[k]=r; ch=true; } });
    _huntSave(T); }catch(e){}
  return ch; }
var _huntSyncT=null, _huntSI={};
/* 동기화 상태 (10/27 '동기화해도 안 나옴') — 코드 끝 4자리·마지막 받기·서버/이 기기 건수·올리기 실패 이유 */
function _huntSyncInfo(){ var el=$('#huntSyncSt'); if(!el)return; var c=_syncCode(), err='', T=function(t){ return t?new Date(t).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'—'; }; try{ err=localStorage.getItem('aurSyncErr')||''; }catch(e){}
  el.innerHTML='☁️ '+(_syncBusy?'동기화 중':'마지막 동기화')+' (…'+esc(c.slice(-4))+') · 받기 '+T(_huntSI.at)+(_huntSI.rn!=null?' · 서버 '+_huntSI.rn+'건 / 이 기기 '+_huntLogs().length+'건':'')
    +(err?' · <b style="color:#f6465d">올리기 실패: '+esc(err)+'</b>':'')+(_huntSI.pullErr?' · <b style="color:#f6465d">받기 실패</b>':'')
    +((window._syncParts||[]).length?' · <span style="color:var(--faint)">큰 설정 '+window._syncDrop.length+'개는 '+window._syncParts.length+'조각'+(_syncBusy?' 올리는 중':' 저장')+'</span>':''); }
function _huntSyncSoon(){ if(!_syncCode())return; clearTimeout(_huntSyncT); _huntSyncT=setTimeout(function(){ _huntSync(); },150); }
function _huntSync(cb){return syncPush(cb);}
function _huntFmt(v){ v=+v; if(!isFinite(v))return '—'; return v>=100?v.toLocaleString('en-US',{maximumFractionDigits:2}):v>=1?v.toFixed(4):v.toPrecision(4); }
async function renderHunt(el){
  el.innerHTML='<div class="sec-title">Hoon TP/SL</div><p class="sec-sub">코인을 누르고 롱/숏·<b>진입가</b>(비우면 현재가)·<b>레버리지</b>·<b>비중</b>·<b>TP</b>·<b>SL</b>을 넣어 제출하세요. 진행 중 포지션은 <b>익절·약손절·물타기</b> 버튼으로 관리하고, 수익률은 가격%·레버리지 수익률·계좌%로 보여줘요. ☁️ 동기화 코드를 쓰면 PC·폰 기록이 합쳐져요.</p>'
    +'<div class="card"><div class="pad"><input id="huntQ" placeholder="코인 검색 (예: BTC, SOL)" autocomplete="off" style="width:100%;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--panel2);color:var(--ink);font:inherit;font-size:14px" oninput="_huntList()">'+_huntHookBox()+'<div id="huntSel" style="margin-top:12px"></div><div style="margin-top:14px"><div style="font-weight:800;font-size:13.5px;margin-bottom:4px">📝 제출 기록 <span style="font-size:11px;color:var(--faint);font-weight:600">'+(_syncCode()?'<span id="huntSyncSt">☁️ 동기화 중</span>':'이 기기에만 저장 — 상단 ☁️에서 동기화 코드를 만들면 기기끼리 공유')+' · 3초마다 지금 손익·도달 갱신</span></div><div id="huntLog"></div><div id="huntStat"></div></div><div style="font-weight:800;font-size:13.5px;margin-top:16px">코인 목록</div><div id="huntList" style="margin-top:4px"><div class="muted" style="font-size:12px">불러오는 중…</div></div></div></div>';
  try{ var all=await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr').then(function(r){return r.json();});
    _HUNT.list=all.filter(function(t){ return /USDT$/.test(t.symbol); }).map(function(t){ return {s:t.symbol.replace(/USDT$/,''),p:+t.lastPrice,c:+t.priceChangePercent,v:+t.quoteVolume}; }).sort(function(a,b){ return b.v-a.v; });
    _HUNT.list.forEach(function(x){ _HUNT.px[x.s]=x.p; });
  }catch(e){ _HUNT.list=[]; }
  _huntList(); _huntLogRender(); if(_HUNT.sel)_huntPick(_HUNT.sel);
  if(window._huntT)clearInterval(window._huntT);
  window._huntT=setInterval(_huntTick,3000);
  _huntSync(); if(window._huntS)clearInterval(window._huntS); window._huntS=setInterval(function(){ if(!$('#huntList')){ clearInterval(window._huntS); window._huntS=null; return; } _huntSync(); },30000); }
/* 코인 목록 옆 표시 = 그 코인의 진행 중 기록(가장 최근) */
function _huntActive(sym){ return _huntLogs().filter(function(r){ return r.s===sym&&_huntOpen(r); }); }
function _huntList(){ var el=$('#huntList'); if(!el||!_HUNT.list)return; var q=(($('#huntQ')||{}).value||'').trim().toUpperCase(), fav=_coinFav(), act={};
  _huntLogs().forEach(function(r){ if(_huntOpen(r)&&!act[r.s])act[r.s]=r; });
  var arr=_HUNT.list.filter(function(x){ return !q||x.s.indexOf(q)>=0; });
  if(!q){ var top=arr.filter(function(x){ return act[x.s]||fav.indexOf(x.s)>=0; }); arr=top.concat(arr.filter(function(x){ return top.indexOf(x)<0; }).slice(0,40)); } else arr=arr.slice(0,40);
  el.innerHTML=arr.length?arr.map(function(x){ var d=act[x.s];
    return '<div class="rowbtn" onclick="_huntPick(\''+x.s+'\')" style="display:flex;align-items:center;gap:10px;padding:10px 4px;border-bottom:1px solid var(--line2);cursor:pointer'+(_HUNT.sel===x.s?';background:var(--panel2)':'')+'"><b style="min-width:70px">'+esc(x.s)+'</b>'
      +(d?'<span style="font-size:11px;color:var(--sub)">'+_huntSideTag(d)+' '+(d.st==='wait'?'<b style="color:var(--gold)">대기</b> ':'')+(d.tp?'TP '+_huntFmt(d.tp):'')+(d.tp&&d.sl?' · ':'')+(d.sl?'SL '+_huntFmt(d.sl):'')+'</span>':'')
      +'<span style="margin-left:auto;font-variant-numeric:tabular-nums">$<span data-hp="'+x.s+'">'+_huntFmt(_HUNT.px[x.s])+'</span></span><span style="width:64px;text-align:right;font-size:12px;font-weight:700;color:'+cCol(x.c)+'">'+(x.c>=0?'+':'')+x.c.toFixed(2)+'%</span></div>'; }).join('')
    :'<div class="muted" style="font-size:12px">찾는 코인이 없어요</div>'; }
/* 입력 (2026-10-20 사용자: 코인 진입 화면처럼 한 화면에서, 10/21 레버리지·비중·진입가 추가) — 방향 [롱|숏] + 진입가 + 레버리지·비중 + TP·SL 가격/% 칸.
   % 와 손익비의 기준 = 진입가 칸(비우면 현재가). _HUNT.src.tp/sl = 마지막으로 고친 칸('px'|'pct'). % 는 이익·손실 방향 기준 거리(+ = 맞는 쪽, 가격 기준 — 레버리지 전). */
_HUNT.side='long'; _HUNT.src={tp:'px',sl:'px'};
(function(){ try{ _HUNT.lev=+localStorage.getItem('huntLev')||10; _HUNT.w=localStorage.getItem('huntW')||''; }catch(e){ _HUNT.lev=10; _HUNT.w=''; } })();
var _huntR=function(p){ return +(+p).toPrecision(6); };
function _huntSgn(k){ var lg=_HUNT.side!=='short'; return k==='tp'?(lg?1:-1):(lg?-1:1); }
function _huntPctOf(k,p,px){ return p&&px?+((p/px-1)*100*_huntSgn(k)).toFixed(2):null; }
function _huntPxOf(k,c,px){ return c!==''&&c!=null&&isFinite(+c)&&px?_huntR(px*(1+_huntSgn(k)*(+c)/100)):null; }
function _huntEntryIn(){ return +(($('#huntE')||{}).value)||0; }
function _huntBase(){ return _huntEntryIn()||_HUNT.px[_HUNT.sel]; }
window._huntSide=function(sd){ _HUNT.side=sd; $$('.hs-side button').forEach(function(b){ var on=b.dataset.sd===sd; b.classList.toggle('on',on); b.style.background=on?(sd==='long'?'#f6465d':'#2ebd85'):'transparent'; b.style.color=on?'#fff':'var(--sub)'; });
  ['tp','sl'].forEach(function(k){ _huntSync1(k); }); _huntCalc(); };
/* k 의 짝 칸을 맞춘다 — src 가 px 면 % 를, pct 면 가격을 다시 쓴다 */
function _huntSync1(k){ var px=_huntBase(), P=$('#hunt'+(k==='tp'?'Tp':'Sl')), C=$('#hunt'+(k==='tp'?'Tp':'Sl')+'C'); if(!P||!C||!px)return;
  if(_HUNT.src[k]==='pct'){ var v=_huntPxOf(k,C.value,px); if(document.activeElement!==P)P.value=v==null?'':v; }
  else { var c=_huntPctOf(k,+P.value,px); if(document.activeElement!==C)C.value=c==null?'':c; } }
window._huntIn=function(k,src){ _HUNT.src[k]=src;
  if(k==='tp'&&src==='px'){ var px=_huntBase(), v=+(($('#huntTp')||{}).value)||0; if(v&&px&&v!==px){ var sd=v>px?'long':'short'; if(sd!==_HUNT.side){ _HUNT.side=sd; window._huntSide(sd); return; } } }
  _huntSync1(k); _huntCalc(); };
window._huntEIn=function(){ ['tp','sl'].forEach(function(k){ _huntSync1(k); }); _huntCalc(); };
window._huntENow=function(){ var e=$('#huntE'); if(e){ e.value=''; window._huntEIn(); } };
window._huntLevSet=function(v,fromIn){ v=+v; if(!(v>=1))return; _HUNT.lev=Math.min(125,Math.round(v)); try{ localStorage.setItem('huntLev',_HUNT.lev); }catch(e){} var i=$('#huntLev'); if(i&&!fromIn)i.value=_HUNT.lev;
  $$('.hs-lev button').forEach(function(b){ b.classList.toggle('on',+b.dataset.v===_HUNT.lev); }); _huntCalc(); };
window._huntWSet=function(v,fromIn){ _HUNT.w=(v===''||!isFinite(+v))?'':String(+v); try{ localStorage.setItem('huntW',_HUNT.w); }catch(e){} var i=$('#huntW'); if(i&&!fromIn)i.value=_HUNT.w;
  $$('.hs-w button').forEach(function(b){ b.classList.toggle('on',b.dataset.v===_HUNT.w); }); _huntCalc(); };
function _huntVals(){ var a=+(($('#huntTp')||{}).value)||0, b=+(($('#huntSl')||{}).value)||0; return {tp:a||null,sl:b||null}; }
function _huntPick(sym){ _HUNT.sel=sym; var el=$('#huntSel'); if(!el)return; var d=_huntLive()[sym]||{}, px=_HUNT.px[sym];
  if(d.side)_HUNT.side=d.side; _HUNT.src={tp:'px',sl:'px'};
  var box='padding:9px 10px;border:1px solid var(--line);border-radius:9px;background:var(--panel2);color:var(--ink);font:inherit;font-size:15px;font-variant-numeric:tabular-nums;width:100%;min-width:0';
  var lab=function(t,col,extra){ return '<div style="font-size:12px;font-weight:800;color:'+(col||'var(--sub)')+';margin-bottom:3px;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 6px"><span style="white-space:nowrap">'+t+'</span>'+(extra||'')+'</div>'; };
  var pair=function(k,t,col,v){ var id=k==='tp'?'huntTp':'huntSl';
    return '<div style="margin-top:8px">'+lab(t,col)+'<div style="display:grid;grid-template-columns:1fr 92px;gap:6px">'
      +'<div style="position:relative"><input id="'+id+'" type="number" step="any" inputmode="decimal" value="'+(v||'')+'" placeholder="가격" oninput="_huntIn(\''+k+'\',\'px\')" style="'+box+';padding-left:20px"><span style="position:absolute;left:9px;top:50%;transform:translateY(-50%);font-size:13px;color:var(--faint)">$</span></div>'
      +'<div style="position:relative"><input id="'+id+'C" type="number" step="any" inputmode="decimal" value="'+(v?_huntPctOf(k,v,px):'')+'" placeholder="%" oninput="_huntIn(\''+k+'\',\'pct\')" style="'+box+';padding-right:22px;text-align:right"><span style="position:absolute;right:9px;top:50%;transform:translateY(-50%);font-size:13px;color:var(--faint)">%</span></div></div></div>'; };
  var sideBtn=function(sd,t){ var on=sd===_HUNT.side; return '<button data-sd="'+sd+'" class="'+(on?'on':'')+'" onclick="_huntSide(\''+sd+'\')" style="flex:1;border:none;padding:8px 0;font:inherit;font-size:13.5px;font-weight:800;cursor:pointer;background:'+(on?(sd==='long'?'#f6465d':'#2ebd85'):'transparent')+';color:'+(on?'#fff':'var(--sub)')+'">'+t+'</button>'; };
  var chip=function(cls,fn,v,t,on){ return '<button class="tf'+(on?' on':'')+'" data-v="'+v+'" onclick="'+fn+'(\''+v+'\')" style="padding:4px 8px;font-size:12px">'+t+'</button>'; };
  var levs=[1,3,5,10,20,25,50].map(function(v){ return chip('',"_huntLevSet",v,v+'x',v===_HUNT.lev); }).join('');
  var ws=['5','10','20','30','50'].map(function(v){ return chip('',"_huntWSet",v,v+'%',v===_HUNT.w); }).join('');
  el.innerHTML='<div style="border:1px solid var(--gold);border-radius:12px;padding:12px 14px">'
    +'<div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap"><b style="font-size:18px">'+esc(sym)+'</b><span style="font-size:12px;color:var(--faint)">현재가</span><b id="huntPx" style="font-size:24px;font-variant-numeric:tabular-nums">$'+_huntFmt(px)+'</b><span style="margin-left:auto;font-size:11px;color:var(--faint)">3초마다 갱신 · 바이낸스 선물</span></div>'
    +_huntChartBox()
    +'<div class="hs-side" style="display:flex;border:1px solid var(--line);border-radius:9px;overflow:hidden;margin-top:10px">'+sideBtn('long','롱')+sideBtn('short','숏')+'</div>'
    +'<div style="margin-top:8px">'+lab('진입가','var(--sub)','<span style="font-weight:600;color:var(--faint)">비우면 현재가로 바로 진입 · 넣으면 그 가격에 닿을 때 체결</span>')
      +'<div style="display:grid;grid-template-columns:1fr auto;gap:6px"><div style="position:relative"><input id="huntE" type="number" step="any" inputmode="decimal" placeholder="현재가" oninput="_huntEIn()" style="'+box+';padding-left:20px"><span style="position:absolute;left:9px;top:50%;transform:translateY(-50%);font-size:13px;color:var(--faint)">$</span></div><button class="tf" onclick="_huntENow()">현재가</button></div></div>'
    +'<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px">'
      +'<div>'+lab('레버리지')+'<div style="position:relative"><input id="huntLev" type="number" min="1" max="125" step="1" inputmode="numeric" value="'+_HUNT.lev+'" oninput="_huntLevSet(this.value,1)" style="'+box+';padding-right:22px;text-align:right"><span style="position:absolute;right:9px;top:50%;transform:translateY(-50%);font-size:13px;color:var(--faint)">x</span></div></div>'
      +'<div>'+lab('비중','var(--sub)','<span style="font-weight:600;color:var(--faint)">계좌 대비 증거금</span>')+'<div style="position:relative"><input id="huntW" type="number" min="0" max="100" step="any" inputmode="decimal" value="'+esc(_HUNT.w)+'" placeholder="예: 10" oninput="_huntWSet(this.value,1)" style="'+box+';padding-right:22px;text-align:right"><span style="position:absolute;right:9px;top:50%;transform:translateY(-50%);font-size:13px;color:var(--faint)">%</span></div></div></div>'
    +'<div class="hs-lev" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:6px">'+levs+'</div><div class="hs-w" style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">'+ws+'</div>'
    +pair('tp','TP (익절)','#2ebd85',d.tp)+pair('sl','SL (손절)','#f6465d',d.sl)
    +'<div id="huntRR" style="font-size:12.5px;color:var(--sub);margin-top:8px;line-height:1.6"></div>'
    +'<div style="display:flex;gap:8px;margin-top:10px"><button class="tf" onclick="_huntStore()" style="flex:1">제출</button><button class="tf" onclick="_huntDel()">지우기</button></div>'
    +'<div id="huntPos"></div></div>';
  _huntCalc(); _huntPosRender(); _huntList(); _huntChartLoad(sym); }
function _huntCalc(){ var px=_huntBase(), r=$('#huntRR'); if(!r||!px)return; ['tp','sl'].forEach(function(k){ if(_HUNT.src[k]==='pct')_huntSync1(k); });
  var v=_huntVals(), tp=v.tp, sl=v.sl, lg=_HUNT.side!=='short', bad=(tp&&(lg?tp<=px:tp>=px))||(sl&&(lg?sl>=px:sl<=px));
  if(bad){ r.innerHTML='<span style="color:#f6465d">'+(lg?'롱은 TP 가 진입가보다 위, SL 이 아래여야 해요':'숏은 TP 가 진입가보다 아래, SL 이 위여야 해요')+'</span>'; return; }
  var tmp={side:_HUNT.side,p0:px,lev:_HUNT.lev,w:+_HUNT.w||null}, h=[];
  if(tp&&sl)h.push('손익비 <b>1 : '+(Math.abs(tp-px)/Math.abs(px-sl)).toFixed(2)+'</b> ('+(lg?'롱':'숏')+' '+_HUNT.lev+'x'+(tmp.w?' · 비중 '+tmp.w+'%':'')+')');
  if(tp)h.push('<span style="color:#2ebd85">TP 도달</span> '+_huntImpact(_huntPct(tmp,tp),tmp));
  if(sl)h.push('<span style="color:#f6465d">SL 도달</span> '+_huntImpact(_huntPct(tmp,sl),tmp));
  if(sl&&_HUNT.lev>1){ var liqF=Math.max(0.0005,1/_HUNT.lev-0.005), sd=Math.abs(px-sl)/px; if(sd>=liqF)h.push('<span style="color:#f6465d">⚠️ '+_HUNT.lev+'x 에선 SL 전에 청산돼요 (청산까지 약 '+(liqF*100).toFixed(2)+'%) — 레버리지를 낮추세요</span>'); }
  r.innerHTML=h.join('<br>'); _huntChartLines(); }
function _huntStore(){ var s=_HUNT.sel; if(!s)return; var v=_huntVals(), tp=v.tp, sl=v.sl, px=_HUNT.px[s], e=_huntEntryIn(), base=e||px; var db=_huntDB();
  var lg0=_HUNT.side!=='short'; if(base&&((tp&&(lg0?tp<=base:tp>=base))||(sl&&(lg0?sl>=base:sl<=base)))){ if(typeof toast==='function')toast((lg0?'롱':'숏')+' 방향과 TP/SL 위치가 맞지 않아요 — 확인해 주세요'); return; }
  if(!tp&&!sl&&!confirm('TP/SL 없이 진입할까요?\n진행 중 포지션의 [TP/SL 수정]에서 차트를 보며 나중에 넣을 수 있어요.'))return;
  if(!px){ if(typeof toast==='function')toast('현재가를 아직 못 받았어요 — 잠시 뒤 다시'); return; }
  var now=Date.now(), w=+_HUNT.w>0?+_HUNT.w:null, side=lg0?'long':'short';
  db[s]={tp:tp,sl:sl,p0:base,at:now,side:side,lev:_HUNT.lev,w:w}; _huntSave(db);
  var rec={s:s,tp:tp,sl:sl,at:now,u:now,side:side,lev:_HUNT.lev,w:w};
  if(e&&Math.abs(e-px)/px>0.0002){ rec.e=e; rec.st='wait'; rec.tr=e<px?'down':'up'; rec.p00=px; }
  else { rec.f=[{p:px,w:w,at:now}]; rec.p0=px; rec.openAt=now; }
  var L=_huntLogs(); L.unshift(rec); _huntLogSave(L); _huntNotify(rec);
  if(typeof toast==='function')toast(s+(rec.st==='wait'?' 지정가 대기 등록했어요':' 진입 제출했어요')); _huntPick(s); _huntLogRender(); _huntSyncSoon(); }
function _huntDel(){ var s=_HUNT.sel, db=_huntDB(); db[s]={del:1,at:Date.now()}; _huntSave(db); _huntPick(s); _huntSyncSoon(); }
/* 진행 중 포지션 (2026-10-21) — 선택한 코인의 대기·진행 기록마다 [익절]·[약손절]·[물타기]·[주문 취소] */
function _huntPosRender(){ var el=$('#huntPos'); if(!el||!_HUNT.sel)return; var A=_huntActive(_HUNT.sel), px=_HUNT.px[_HUNT.sel]; if(!A.length){ el.innerHTML=''; return; }
  var box='padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:var(--panel2);color:var(--ink);font:inherit;font-size:14px;font-variant-numeric:tabular-nums;width:100%;min-width:0';
  el.innerHTML='<div style="font-weight:800;font-size:13px;margin-top:14px">📌 진행 중 ('+A.length+')</div>'+A.map(function(r){ var id=r.at, lg=r.side!=='short', wait=r.st==='wait', v=wait?null:_huntPct(r,px), open=_HUNT.addOpen===id;
    return '<div style="border:1px solid var(--line);border-radius:10px;padding:9px 11px;margin-top:6px">'
      +'<div style="display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;font-size:12.5px">'+_huntSideTag(r)+'<b style="color:'+(lg?'#f6465d':'#2ebd85')+'">'+_huntPosTxt(r)+'</b>'
        +(wait?'<span style="color:var(--gold)">진입 대기 $'+_huntFmt(r.e)+'</span>':'<span>평단 <b>$'+_huntFmt(r.p0)+'</b>'+((r.f||[]).length>1?' <small style="color:var(--gold)">물타기 '+(r.f.length-1)+'회</small>':'')+'</span>')
        +'<span style="color:var(--faint)">TP '+(r.tp?_huntFmt(r.tp):'—')+' · SL '+(r.sl?_huntFmt(r.sl):'—')+'</span>'
        +(wait?'':'<span style="margin-left:auto" data-hpos="'+id+'">'+_huntImpact(v,r)+'</span>')+'</div>'
      +'<div style="display:flex;gap:6px;margin-top:7px;flex-wrap:wrap">'+(wait?'<button class="tf" onclick="_huntCancel('+id+')" style="flex:1">주문 취소</button>'
        :'<button class="tf" onclick="_huntClose('+id+',\'익절\')" style="flex:1;color:#2ebd85">익절</button><button class="tf" onclick="_huntClose('+id+',\'약손절\')" style="flex:1;color:#f6465d">약손절</button><button class="tf" onclick="_huntAddOpen('+id+')" style="flex:1">물타기</button>')+'<button class="tf" onclick="_huntEdOpen('+id+')" style="flex:1'+(_HUNT.edOpen===id?';border-color:var(--gold);color:var(--gold)':'')+'">TP/SL 수정</button></div>'
      +(_HUNT.edOpen===id?_huntEdBox(r,px):'')
      +(open&&!wait?'<div style="display:grid;grid-template-columns:1fr 1fr auto;gap:6px;margin-top:7px"><div style="position:relative"><input id="huntAddP" type="number" step="any" inputmode="decimal" value="'+_huntR(px)+'" placeholder="가격" style="'+box+';padding-left:18px"><span style="position:absolute;left:8px;top:50%;transform:translateY(-50%);font-size:12px;color:var(--faint)">$</span></div>'
        +'<div style="position:relative"><input id="huntAddW" type="number" step="any" inputmode="decimal" value="'+(r.w||'')+'" placeholder="추가 비중" style="'+box+';padding-right:20px;text-align:right"><span style="position:absolute;right:8px;top:50%;transform:translateY(-50%);font-size:12px;color:var(--faint)">%</span></div>'
        +'<button class="tf" onclick="_huntAdd('+id+')">추가</button></div><div style="font-size:11px;color:var(--faint);margin-top:3px">가격은 지금 시세로 채워져 있어요. 다른 가격에 탔으면 고쳐 넣으세요. TP/SL 가격은 그대로, 평단·%만 다시 계산해요.</div>':'')
      +'</div>'; }).join(''); }
/* 진행 중 TP/SL 수정 (2026-10-26 사용자: 진입한 상태에서 수정 · 현재가로 먼저 진입하고 차트 보며 TP/SL) — 수정 이력은 r.ed 에 남기고 승패 판정은 그대로 */
function _huntEdBox(r,px){ var base=r.p0||r.e, lg=r.side!=='short', box='padding:7px 9px;border:1px solid var(--line);border-radius:8px;background:var(--panel2);color:var(--ink);font:inherit;font-size:14px;font-variant-numeric:tabular-nums;width:100%;min-width:0';
  var f=function(k,t,col,v){ var id='huntEd'+(k==='tp'?'Tp':'Sl'), sg=k==='tp'?(lg?1:-1):(lg?-1:1), pc=v&&base?(v/base-1)*100*sg:null;
    return '<div><div style="font-size:11.5px;font-weight:800;color:'+col+';margin-bottom:2px">'+t+'</div><div style="display:grid;grid-template-columns:1fr 70px;gap:4px"><div style="position:relative"><input id="'+id+'" type="number" step="any" inputmode="decimal" value="'+(v||'')+'" placeholder="비우면 없음" oninput="_huntEdIn(\''+k+'\',\'px\','+r.at+')" style="'+box+';padding-left:18px"><span style="position:absolute;left:8px;top:50%;transform:translateY(-50%);font-size:12px;color:var(--faint)">$</span></div>'
      +'<div style="position:relative"><input id="'+id+'C" type="number" step="any" inputmode="decimal" value="'+(pc!=null?+pc.toFixed(2):'')+'" placeholder="%" oninput="_huntEdIn(\''+k+'\',\'pct\','+r.at+')" style="'+box+';padding-right:18px;text-align:right"><span style="position:absolute;right:7px;top:50%;transform:translateY(-50%);font-size:12px;color:var(--faint)">%</span></div></div></div>'; };
  return '<div style="margin-top:7px;padding:8px;border:1px dashed var(--gold);border-radius:9px"><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">'+f('tp','TP (익절)','#2ebd85',r.tp)+f('sl','SL (손절)','#f6465d',r.sl)+'</div>'
    +'<div id="huntEdRR" style="font-size:11.5px;color:var(--sub);margin-top:5px;line-height:1.55"></div>'
    +'<div style="display:flex;gap:6px;margin-top:6px"><button class="tf" onclick="_huntEdSave('+r.at+')" style="flex:1">저장</button><button class="tf" onclick="_huntEdOpen('+r.at+')">닫기</button></div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:3px">%는 '+(r.st==='wait'?'진입 지정가':'평단')+' 기준이에요. 위 차트에 바꾼 선이 바로 보여요.</div></div>'; }
function _huntEdVals(){ var a=+(($('#huntEdTp')||{}).value)||0, b=+(($('#huntEdSl')||{}).value)||0; return {tp:a||null,sl:b||null}; }
window._huntEdOpen=function(at){ _HUNT.edOpen=_HUNT.edOpen===at?null:at; _HUNT.addOpen=null; _huntPosRender(); _huntEdCalc(at); _huntChartLines(); };
window._huntEdIn=function(k,src,at){ var o=_huntFind(at), r=o.r; if(!r)return; var base=r.p0||r.e, lg=r.side!=='short', sg=k==='tp'?(lg?1:-1):(lg?-1:1), P=$('#huntEd'+(k==='tp'?'Tp':'Sl')), C=$('#huntEd'+(k==='tp'?'Tp':'Sl')+'C'); if(!P||!C||!base)return;
  if(src==='pct'){ P.value=C.value!==''&&isFinite(+C.value)?_huntR(base*(1+sg*(+C.value)/100)):''; } else { C.value=+P.value?+((+P.value/base-1)*100*sg).toFixed(2):''; }
  _huntEdCalc(at); _huntChartLines(); };
function _huntEdPast(r,v,px){ var lg=r.side!=='short'; if(!px||r.st==='wait')return ''; if(v.tp&&(lg?v.tp<=px:v.tp>=px))return 'TP'; if(v.sl&&(lg?v.sl>=px:v.sl<=px))return 'SL'; return ''; }
function _huntEdCalc(at){ var el=$('#huntEdRR'), o=_huntFind(at), r=o.r; if(!el||!r)return; var v=_huntEdVals(), base=r.p0||r.e, h=[], past=_huntEdPast(r,v,_HUNT.px[r.s]);
  if(v.tp)h.push('<span style="color:#2ebd85">TP</span> '+_huntImpact(_huntPct({side:r.side,p0:base},v.tp),r));
  if(v.sl)h.push('<span style="color:#f6465d">SL</span> '+_huntImpact(_huntPct({side:r.side,p0:base},v.sl),r));
  if(v.tp&&v.sl&&base)h.push('손익비 1 : '+(Math.abs(v.tp-base)/Math.abs(base-v.sl)).toFixed(2));
  if(past)h.push('<span style="color:#f6465d">⚠️ 지금 가격($'+_huntFmt(_HUNT.px[r.s])+')이 이미 '+past+' 너머라 저장하면 곧바로 도달 처리돼요</span>');
  el.innerHTML=h.join(' · '); }
window._huntEdSave=function(at){ var o=_huntFind(at), r=o.r; if(!r||!_huntOpen(r))return; var v=_huntEdVals(), base=r.p0||r.e, lg=r.side!=='short', past=_huntEdPast(r,v,_HUNT.px[r.s]);
  if(r.st==='wait'&&base&&((v.tp&&(lg?v.tp<=base:v.tp>=base))||(v.sl&&(lg?v.sl>=base:v.sl<=base)))){ if(typeof toast==='function')toast((lg?'롱':'숏')+' 방향과 TP/SL 위치가 맞지 않아요 — 확인해 주세요'); return; }
  if(past&&!confirm('지금 가격이 이미 '+past+' 너머예요. 저장하면 다음 갱신(3초) 때 도달로 처리돼요. 저장할까요?'))return;
  if(v.tp===(r.tp||null)&&v.sl===(r.sl||null)){ _HUNT.edOpen=null; _huntPosRender(); _huntChartLines(); return; }
  var now=Date.now(), ed={at:now,tp0:r.tp||null,sl0:r.sl||null,tp:v.tp,sl:v.sl}; (r.ed=r.ed||[]).push(ed); r.tp=v.tp; r.sl=v.sl; r.u=now; _huntLogSave(o.L);
  var db=_huntDB(); if(db[r.s]&&!db[r.s].del){ db[r.s].tp=v.tp; db[r.s].sl=v.sl; _huntSave(db); }
  _huntNotifyEdit(r,ed); _HUNT.edOpen=null; if(typeof toast==='function')toast(r.s+' TP/SL 을 바꿨어요'); _huntPosRender(); _huntLogRender(); _huntList(); _huntChartLines(); _huntSyncSoon(); };
function _huntNotifyEdit(r,ed){ if(!_huntHook())return; var base=r.p0||r.e, tmp={side:r.side,p0:base,lev:r.lev,w:r.w}, f=function(a,b){ return (a?'$'+_huntFmt(a):'없음')+' → '+(b?'**$'+_huntFmt(b)+'**\n'+_huntImpact(_huntPct(tmp,b),tmp):'**없음**'); };
  _huntSend({embeds:[{title:'✏️ TP/SL 수정 — '+r.s+' '+(r.side!=='short'?'롱':'숏'),color:0xe0b552,
    fields:[{name:r.st==='wait'?'진입 지정가 (대기)':'평단',value:'$'+_huntFmt(base),inline:true},{name:'레버리지·비중',value:_huntPosTxt(r),inline:true},{name:'수정 횟수',value:(r.ed||[]).length+'회',inline:true},
      {name:'TP',value:f(ed.tp0,ed.tp),inline:true},{name:'SL',value:f(ed.sl0,ed.sl),inline:true}],
    footer:{text:'VANTOR · 바이낸스 선물 시세'},timestamp:new Date(ed.at).toISOString()}]},function(ok){ if(!ok&&typeof toast==='function')toast('디스코드 전송 실패'); }); }
/* Hoon 차트 (2026-10-26) — 선택한 코인의 통합 시세 봉 + 평단·TP·SL 선. 실시간 = 바이낸스 /market 소켓 (지수 봉 1초) */
var _HCH={tf:'15m',r:null,ws:null,t:0,pend:null,tok:null};
try{ _HCH.tf=localStorage.getItem('huntTf')||'15m'; }catch(e){}
function _huntChartBox(){ var tfs=[['1m','1분'],['5m','5분'],['15m','15분'],['1h','1시간'],['4h','4시간'],['1d','일']];
  return '<div style="margin-top:10px;border:1px solid var(--line2);border-radius:10px;padding:6px 6px 4px"><div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;margin-bottom:4px">'
    +tfs.map(function(t){ return '<button class="tf hch-tf'+(t[0]===_HCH.tf?' on':'')+'" data-tf="'+t[0]+'" onclick="_huntChartTf(\''+t[0]+'\')" style="padding:3px 8px;font-size:11.5px">'+t[1]+'</button>'; }).join('')
    +'<span id="hchLive" style="margin-left:auto;font-size:10.5px;color:var(--faint)">불러오는 중…</span></div><canvas id="huntCv" style="width:100%;height:240px;display:block"></canvas>'
    +'<div style="font-size:10.5px;color:var(--faint);margin-top:2px">통합 시세 봉 · <span style="color:#e0b552">평단</span> · <span style="color:#2ebd85">TP</span> · <span style="color:#f6465d">SL</span> (점선 = 입력 중인 값)</div></div>'; }
window._huntChartTf=function(tf){ _HCH.tf=tf; try{ localStorage.setItem('huntTf',tf); }catch(e){} $$('.hch-tf').forEach(function(b){ b.classList.toggle('on',b.dataset.tf===tf); }); if(_HUNT.sel)_huntChartLoad(_HUNT.sel,1); };
function _huntChartStop(){ if(_HCH.ws){ try{ _HCH.ws.onclose=null; _HCH.ws.close(); }catch(e){} _HCH.ws=null; } }
function _huntChartDraw(){ var cv=$('#huntCv'); if(!cv){ _huntChartStop(); return; } if(_HCH.r&&typeof drawStockChart==='function')drawStockChart(cv,_HCH.r); }
function _huntChartSoon(){ var now=Date.now(); if(now-_HCH.t>300){ _HCH.t=now; _huntChartDraw(); } else if(!_HCH.pend){ _HCH.pend=setTimeout(function(){ _HCH.pend=null; _HCH.t=Date.now(); _huntChartDraw(); },300); } }
function _huntChartLines(){ var r=_HCH.r; if(!r||r.c!==_HUNT.sel)return; var P=[], A=_huntActive(r.c);
  A.forEach(function(x){ var ed=_HUNT.edOpen===x.at, v=ed?_huntEdVals():null;
    if(x.st==='wait')P.push({p:x.e,col:'#e0b552',dash:[6,4],t:'진입 대기'}); else if(x.p0)P.push({p:x.p0,col:'#e0b552',t:'평단'});
    if(ed){ if(v.tp)P.push({p:v.tp,col:'#2ebd85',dash:[3,3],t:'TP 수정'}); if(v.sl)P.push({p:v.sl,col:'#f6465d',dash:[3,3],t:'SL 수정'}); }
    else { if(x.tp)P.push({p:x.tp,col:'#2ebd85',t:'TP'}); if(x.sl)P.push({p:x.sl,col:'#f6465d',t:'SL'}); } });
  if(!_HUNT.edOpen){ var d=_huntVals(), e=_huntEntryIn(); if(e)P.push({p:e,col:'#e0b552',dash:[3,3],t:'진입가 입력'}); if(d.tp)P.push({p:d.tp,col:'#2ebd85',dash:[3,3],t:'TP 입력'}); if(d.sl)P.push({p:d.sl,col:'#f6465d',dash:[3,3],t:'SL 입력'}); }
  r._pos=P; _huntChartSoon(); }
function _huntChartLoad(sym,force){ if(!$('#huntCv'))return; if(!force&&_HCH.r&&_HCH.r.c===sym&&_HCH.r._tf===_HCH.tf&&_HCH.ws){ _huntChartDraw(); _huntChartLines(); return; }
  _huntChartStop(); var s=sym+'USDT', tf=_HCH.tf, my={}; _HCH.tok=my; var lv=$('#hchLive');
  _coinIdxKlines(s,tf,150).then(function(kl){ if(_HCH.tok!==my||_HUNT.sel!==sym)return; var c=Array.isArray(kl)?kl.map(function(k){ return [k[0],+k[1],+k[2],+k[3],+k[4],+k[5]]; }):[];
    var lv2=$('#hchLive'); if(c.length<5){ if(lv2)lv2.textContent='차트를 못 받았어요'; return; }
    _HCH.r={c:sym,n:sym,mk:'COIN',ccy:'USD',px:c[c.length-1][4],ch:(c[c.length-1][4]/c[0][1]-1)*100,_candles:c,_idx:!!kl._idx,_tf:tf,_noPan:1,_lon:{ma:true}};
    _huntChartLines();
    try{ var lo=s.toLowerCase(), ws=new WebSocket('wss://fstream.binance.com/market/stream?streams='+lo+'@indexPriceKline_'+tf+'/'+lo+'@kline_'+tf); _HCH.ws=ws;
      ws.onopen=function(){ var l=$('#hchLive'); if(l)l.textContent='● 실시간'; };
      ws.onmessage=function(e){ if(!$('#huntCv')){ _huntChartStop(); return; } if(_HCH.tok!==my)return; var m; try{ m=JSON.parse(e.data); }catch(x){ return; } var k=m&&m.data&&m.data.k, r=_HCH.r; if(!k||!r)return;
        var idx=(m.stream||'').indexOf('indexPrice')>=0, cs=r._candles, lb=cs[cs.length-1], kt=k.t;
        if(r._idx?idx:!idx){ if(lb[0]===kt){ lb[1]=+k.o; lb[2]=+k.h; lb[3]=+k.l; lb[4]=+k.c; } else if(kt>lb[0]){ cs.push([kt,+k.o,+k.h,+k.l,+k.c,0]); if(cs.length>400)cs.shift(); } r.px=+k.c; r.ch=(r.px/cs[0][1]-1)*100; }
        if(!idx){ var b=cs[cs.length-1]; if(b[0]===kt)b[5]=+k.v; }
        _huntChartSoon(); };
      ws.onclose=function(){ if(_HCH.ws===ws){ _HCH.ws=null; var l=$('#hchLive'); if(l)l.textContent='다시 연결 중…'; setTimeout(function(){ if(_HUNT.sel===sym&&$('#huntCv')&&_HCH.tok===my)_huntChartLoad(sym,1); },3000); } };
    }catch(e){} }); }
function _huntFind(at){ var L=_huntLogs(), r=null; L.forEach(function(x){ if(x.s===_HUNT.sel&&x.at===at)r=x; }); return {L:L,r:r}; }
window._huntAddOpen=function(at){ _HUNT.addOpen=_HUNT.addOpen===at?null:at; _huntPosRender(); };
window._huntClose=function(at,kind){ var o=_huntFind(at), r=o.r, px=_HUNT.px[_HUNT.sel]; if(!r||!_huntOpen(r)||r.st==='wait'||!px)return;
  var v=_huntPct(r,px); if(!confirm(kind+' — 지금 가격 $'+_huntFmt(px)+' 로 청산할까요?\n결과 '+_huntImpact(v,r).replace(/<[^>]+>/g,'')))return;
  var now=Date.now(); r.hit='CL'; r.ck=kind; r.px1=px; r.hitAt=now; r.u=now; _huntLogSave(o.L); _huntNotifyHit(r);
  if(typeof toast==='function')toast(r.s+' '+kind+' 청산 — '+(_huntWin(r)?'승':'패')+'으로 기록했어요'); _huntPosRender(); _huntLogRender(); _huntList(); _huntSyncSoon(); };
window._huntCancel=function(at){ var o=_huntFind(at), r=o.r; if(!r||r.st!=='wait')return; if(!confirm('진입 대기 주문을 취소할까요? (승률에 안 들어가요)'))return;
  r.cxl=1; r.u=Date.now(); _huntLogSave(o.L); if(typeof toast==='function')toast('대기 주문을 취소했어요'); _huntPosRender(); _huntLogRender(); _huntList(); _huntSyncSoon(); };
window._huntAdd=function(at){ var o=_huntFind(at), r=o.r; if(!r||!_huntOpen(r)||r.st==='wait')return; var p=+(($('#huntAddP')||{}).value)||0, w=+(($('#huntAddW')||{}).value)||0;
  if(!p){ if(typeof toast==='function')toast('물탄 가격을 넣어 주세요'); return; }
  if(!r.f||!r.f.length)r.f=[{p:r.p0,w:r.w||null,at:r.openAt||r.at}];
  if(_huntWt(r)!=null&&!(w>0)){ if(typeof toast==='function')toast('추가 비중(%)을 넣어 주세요'); return; }
  var now=Date.now(), add={p:p,w:w>0?w:null,at:now}, old=r.p0; r.f.push(add); r.p0=_huntR(_huntAvg(r.f)); r.u=now;
  _huntLogSave(o.L); _huntNotifyAdd(r,add,old); _HUNT.addOpen=null;
  if(typeof toast==='function')toast('평단 $'+_huntFmt(old)+' → $'+_huntFmt(r.p0)); _huntPosRender(); _huntLogRender(); _huntSyncSoon(); };
async function _huntTick(){ if(!coinMode||!$('#huntList')){ clearInterval(window._huntT); window._huntT=null; return; }
  var syms=[]; if(_HUNT.sel)syms.push(_HUNT.sel); _huntLogs().forEach(function(r){ if(syms.indexOf(r.s)<0)syms.push(r.s); }); if(!syms.length)return;
  try{ var arr=await fetch('https://fapi.binance.com/fapi/v1/ticker/price').then(function(r){return r.json();});
    Object.keys(arr).forEach(function(i){ var t=arr[i]; if(/USDT$/.test(t.symbol))_HUNT.px[t.symbol.replace(/USDT$/,'')]=+t.price; });
    /* 기록마다: 지정가 대기 → 진입가에 닿으면 체결 / 진행 중 → TP·SL 닿으면 결과 (판정 시세 = 바이낸스 선물) */
    var L=_huntLogs(), lc=false, fills=[], hits=[], now=Date.now();
    L.forEach(function(r){ var p=_HUNT.px[r.s]; if(!_huntOpen(r)||!p)return; var lg=r.side!=='short';
      if(r.st==='wait'){ var tr=r.tr||(lg?'down':'up'); if(tr==='down'?p<=r.e:p>=r.e){ delete r.st; r.f=[{p:r.e,w:r.w||null,at:now}]; r.p0=r.e; r.openAt=now; r.u=now; lc=true; fills.push(r); } return; }
      var h=r.tp&&(lg?p>=r.tp:p<=r.tp)?'TP':r.sl&&(lg?p<=r.sl:p>=r.sl)?'SL':null; if(h){ r.hit=h; r.hitAt=now; r.px1=p; r.u=now; lc=true; hits.push(r); } });
    if(lc){ _huntLogSave(L); fills.forEach(function(r){ _huntNotifyFill(r); if(typeof toast==='function')toast('📥 '+r.s+' 진입 체결 — $'+_huntFmt(r.p0)); });
      hits.forEach(function(r){ _huntNotifyHit(r); if(typeof toast==='function')toast('🎯 '+r.s+' '+r.hit+' 도달 — $'+_huntFmt(r.px1)); }); _huntSyncSoon(); _huntList(); _huntPosRender(); }
    _huntLogRender();
    $$('[data-hp]').forEach(function(e){ var v=_HUNT.px[e.getAttribute('data-hp')]; if(v)e.textContent=_huntFmt(v); });
    $$('[data-hpos]').forEach(function(e){ var o=_huntFind(+e.getAttribute('data-hpos')); if(o.r&&o.r.p0)e.innerHTML=_huntImpact(_huntPct(o.r,_HUNT.px[o.r.s]),o.r); });
    var hp=$('#huntPx'); if(hp&&_HUNT.sel)hp.textContent='$'+_huntFmt(_HUNT.px[_HUNT.sel]); _huntCalc();
  }catch(e){} }
window._huntList=_huntList; window._huntPick=_huntPick; window._huntPosRender=_huntPosRender; window._huntCalc=_huntCalc; window._huntStore=_huntStore; window._huntDel=_huntDel;
async function renderCoinWatch(el){ var f=_coinFav();
  var h='<div class="sec-title">관심 코인</div><p class="sec-sub">코인 옆 <b>☆</b>를 눌러 추가한 종목을 실시간으로 봅니다.</p>';
  if(!f.length){ el.innerHTML=h+'<div class="card"><div class="pad" style="color:var(--faint);font-size:13px;padding:18px">아직 관심 코인이 없어요. <b>RADAR</b>나 <b>홈</b>에서 코인 옆의 <b>☆</b>를 눌러 추가하세요.</div></div>'; return; }
  el.innerHTML=h+'<div class="card"><div class="pad" id="cwList"><div class="muted" style="font-size:12px">불러오는 중…</div></div></div>';
  try{ var all=await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr').then(function(r){return r.json();}); var mp={}; all.forEach(function(t){mp[t.symbol]=t;});
    var rows=f.map(function(sym){ var t=mp[sym+'USDT']; if(!t)return ''; var ch=+t.priceChangePercent, col=cCol(ch);
      return '<div class="rowbtn" style="display:flex;justify-content:space-between;align-items:center;padding:11px 4px;border-bottom:1px solid var(--line2);cursor:pointer" onclick="openCoin(\''+esc(sym)+'\')"><span><span class="cfav on" data-sym="'+esc(sym)+'" onclick="toggleCoinFav(\''+esc(sym)+'\',event)" style="cursor:pointer;color:#f5b301">★</span> <b>'+esc(sym)+'</b></span><span style="display:flex;gap:14px;align-items:center"><span class="num">'+coinPx(+t.lastPrice)+'</span><span class="num" style="color:'+col+';font-weight:700;min-width:66px;text-align:right">'+(ch>=0?'▲ +':'▼ ')+Math.abs(ch).toFixed(2)+'%</span></span></div>';
    }).join(''); var le=$('#cwList'); if(le)le.innerHTML=rows||'<div class="muted" style="font-size:12px">해당 코인 시세가 없어요</div>';
  }catch(e){ var le2=$('#cwList'); if(le2)le2.innerHTML='<div class="muted" style="font-size:12px">불러오지 못했어요</div>'; }
  if(typeof mountScan==='function')mountScan(el,'coin'); }
window.renderCoinWatch=renderCoinWatch;
/* 코인 뉴스 & 트렌딩 */
async function renderCoinNews(el){
  var srcs=[['Coinness','실시간 국문 속보','https://coinness.live/'],['CoinDesk','글로벌 표준','https://www.coindesk.com/'],['The Block','온체인·기관','https://www.theblock.co/'],['Blockmedia','국내 블록체인','https://www.blockmedia.co.kr/'],['CoinGecko','시세·데이터','https://www.coingecko.com/'],['Binance Square','거래소 피드·공지','https://www.binance.com/en/square/news']];
  var h='<div class="sec-title">코인 뉴스 & 트렌딩</div><p class="sec-sub">지금 검색·거래가 몰리는 코인과 빠른 뉴스 소스.</p>'
    +'<div class="row a"><div class="card"><div class="ch"><h2>트렌딩 <span style="font-weight:600;color:var(--faint);font-size:12px">검색 급증 · CoinGecko</span></h2></div><div class="pad" id="cnTrend"><div class="muted" style="font-size:12px">불러오는 중…</div></div></div>'
    +'<div class="card"><div class="ch"><h2>빠른 뉴스 소스</h2></div><div class="pad">'+srcs.map(function(s){return '<a href="'+s[2]+'" target="_blank" rel="noopener" class="rowbtn" style="display:flex;justify-content:space-between;align-items:center;padding:11px 4px;border-bottom:1px solid var(--line2)"><span><b>'+s[0]+'</b> <span class="muted" style="font-size:11.5px">· '+s[1]+'</span></span><span class="muted">↗</span></a>';}).join('')+'<p class="muted" style="font-size:11px;margin-top:10px;line-height:1.5">외부 사이트로 이동합니다. 속보는 <b>Coinness</b>, 심층은 <b>The Block</b>가 빠릅니다.</p></div></div></div>';
  el.innerHTML=h;
  try{ var t=await fetch('https://api.coingecko.com/api/v3/search/trending').then(function(r){return r.json();}); var coins=(t&&t.coins)||[];
    var te=$('#cnTrend'); if(te)te.innerHTML=coins.slice(0,12).map(function(c,i){ var it=c.item||{}; var chp=(it.data&&it.data.price_change_percentage_24h&&it.data.price_change_percentage_24h.usd);
      return '<div class="rowbtn" style="display:flex;justify-content:space-between;align-items:center;padding:9px 4px;border-bottom:1px solid var(--line2);cursor:pointer" onclick="openCoin(\''+esc((it.symbol||'').toUpperCase())+'\')"><span><span class="muted">'+(i+1)+'</span> <b>'+esc((it.symbol||'').toUpperCase())+'</b> <span class="muted" style="font-size:11px">'+esc(it.name||'')+'</span></span><span class="num" style="'+(chp!=null?('color:'+cCol(chp)):'color:var(--faint)')+';font-weight:700">'+(chp!=null?((chp>=0?'+':'')+chp.toFixed(1)+'%'):('#'+(it.market_cap_rank||'-')))+'</span></div>';
    }).join('')||'<div class="muted" style="font-size:12px">트렌딩 없음</div>';
  }catch(e){ var te2=$('#cnTrend'); if(te2)te2.innerHTML='<div class="muted" style="font-size:12px">트렌딩을 불러오지 못했어요</div>'; } }
window.renderCoinNews=renderCoinNews;
/* 기초 자료 — 선물 기초 + 📈 선 그리는 법 */
function renderCoinLearn(el){
  var card=function(title,body){ return '<div class="lacc"><button class="lacc-h" onclick="_toggleLacc(this)"><span class="lacc-t">'+title+'</span><span class="lacc-x">＋</span></button><div class="lacc-b">'+body+'</div></div>'; };
  var cat=function(t){ return '<div class="lcat">'+t+'</div>'; };
  var svgSR='<svg viewBox="0 0 220 96" style="width:100%;max-width:300px;height:auto"><rect width="220" height="96" fill="transparent"/><line x1="8" y1="24" x2="212" y2="24" stroke="#f6465d" stroke-width="2" stroke-dasharray="5 4"/><line x1="8" y1="76" x2="212" y2="76" stroke="#2ebd85" stroke-width="2" stroke-dasharray="5 4"/><polyline points="12,70 40,40 66,72 96,30 120,74 150,34 180,70 208,40" fill="none" stroke="var(--sub)" stroke-width="2"/><text x="10" y="18" fill="#f6465d" font-size="10" font-weight="700">저항</text><text x="10" y="90" fill="#2ebd85" font-size="10" font-weight="700">지지</text></svg>';
  var svgTrend='<svg viewBox="0 0 220 96" style="width:100%;max-width:300px;height:auto"><line x1="10" y1="86" x2="210" y2="30" stroke="#e0a83e" stroke-width="2"/><polyline points="14,80 44,58 60,74 92,46 110,64 146,34 168,52 206,26" fill="none" stroke="var(--sub)" stroke-width="2"/><circle cx="14" cy="84" r="3" fill="#e0a83e"/><circle cx="60" cy="72" r="3" fill="#e0a83e"/><circle cx="110" cy="62" r="3" fill="#e0a83e"/><text x="120" y="88" fill="#e0a83e" font-size="10" font-weight="700">저점 잇기 = 상승추세선</text></svg>';
  var svgChan='<svg viewBox="0 0 220 96" style="width:100%;max-width:300px;height:auto"><line x1="10" y1="80" x2="210" y2="34" stroke="#4a9eff" stroke-width="2"/><line x1="10" y1="52" x2="210" y2="8" stroke="#4a9eff" stroke-width="2"/><polyline points="14,74 44,52 60,70 92,40 110,58 146,30 168,46 206,18" fill="none" stroke="var(--sub)" stroke-width="2"/><text x="120" y="92" fill="#4a9eff" font-size="10" font-weight="700">평행 두 선 = 채널</text></svg>';
  var svgFib='<svg viewBox="0 0 220 96" style="width:100%;max-width:300px;height:auto"><line x1="8" y1="16" x2="212" y2="16" stroke="#a06bff" stroke-width="1.5"/><line x1="8" y1="40" x2="212" y2="40" stroke="#a06bff" stroke-width="1.5" stroke-dasharray="3 3"/><line x1="8" y1="56" x2="212" y2="56" stroke="#a06bff" stroke-width="2"/><line x1="8" y1="80" x2="212" y2="80" stroke="#a06bff" stroke-width="1.5"/><text x="176" y="38" fill="#a06bff" font-size="9">0.382</text><text x="184" y="54" fill="#a06bff" font-size="9" font-weight="700">0.5</text><text x="176" y="72" fill="#a06bff" font-size="9" font-weight="700">0.618</text><polyline points="12,82 60,18 120,58 200,30" fill="none" stroke="var(--sub)" stroke-width="2"/></svg>';
  var html='<div class="sec-title">기초 자료 — 코인 선물 & 차트</div><p class="sec-sub">교육용 자료입니다. 매매 신호가 아니라 <b>스스로 판단</b>하는 근거를 기릅니다. 제목을 누르면 펼쳐져요.</p>';
  html+='<div style="display:flex;justify-content:flex-end;margin-bottom:10px"><button class="tf" onclick="_toggleAllLacc(this)">전체 펼치기</button></div>';
  html+=cat('📈 선 그리는 법');
  html+=card('① 지지·저항',
    '<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:180px">'
    +'<b>지지</b> = 내려오다 <b>멈추고 반등</b>하는 가격대(매수세). <b>저항</b> = 오르다 <b>막히는</b> 가격대(매도세).<br>'
    +'· 최근 <b>고점 2~3개</b>를 수평으로 이으면 저항, <b>저점 2~3개</b>를 이으면 지지.<br>'
    +'· 한 번 뚫리면 <b>역할이 바뀜</b>(저항→지지). 거래량 많은 가격대일수록 강합니다.<br>'
    +'· 대시보드 차트의 빨강/초록 점선이 24h 저항·지지예요.</div>'+svgSR+'</div>');
  html+=card('② 추세선',
    '<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:180px">'
    +'<b>상승추세선</b> = <b>저점끼리</b> 이은 선(우상향). <b>하락추세선</b> = <b>고점끼리</b> 이은 선(우하향).<br>'
    +'· 점 <b>2개면 그리고, 3번째로 확인</b>. 선을 <b>지지/저항</b>처럼 씁니다(추세 유지 시나리오).<br>'
    +'· 추세선이 깨지면 추세 전환 신호일 수 있어요. 차트의 <b>금색 선</b>이 스윙 추세선.</div>'+svgTrend+'</div>');
  html+=card('③ 채널',
    '<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:180px">'
    +'추세선과 <b>평행선</b>을 반대편에 그으면 <b>채널</b>. 상단=저항, 하단=지지.<br>'
    +'· <b>상승 채널</b>이면 하단 매수·상단 매도가 기본 시나리오.<br>'
    +'· 가격이 채널을 <b>이탈</b>하면 추세 가속 또는 전환. 차트의 <b>파란 두 선</b>이 회귀 채널.</div>'+svgChan+'</div>');
  html+=card('④ 피보나치 되돌림 & 매물대',
    '<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:180px">'
    +'상승 후 눌릴 때 <b>0.382 / 0.5 / 0.618</b>에서 지지받는 경향. <b>0.618</b>을 "황금 되돌림"이라 함(보라 점선).<br>'
    +'· 저점→고점에 피보를 걸면 되돌림 눌림목 구간이 보여요.<br>'
    +'· <b>매물대(POC)</b> = 거래량이 가장 많이 쌓인 가격대(주황선) → 강한 지지·저항.<br>'
    +'· 여러 근거가 <b>겹치는 자리</b>일수록 신뢰↑ (피보+지지+매물대 겹침 = 좋은 타점).</div>'+svgFib+'</div>');
  /* 🚀 실전 매매법 — 추세 이탈 매매법 (사용자 강의 기반, 교육용 TA · 신호 아님) */
  var svgBreak='<svg viewBox="0 0 220 100" style="width:100%;max-width:320px;height:auto"><rect width="220" height="100" fill="transparent"/><line x1="12" y1="90" x2="150" y2="30" stroke="#e0a83e" stroke-width="2"/><polyline points="16,86 40,70 58,76 82,54 100,60 122,40 140,46 150,38" fill="none" stroke="#2ebd85" stroke-width="2"/><polyline points="150,38 164,52 176,48 190,64 204,60" fill="none" stroke="#f6465d" stroke-width="2"/><circle cx="150" cy="38" r="4" fill="none" stroke="#f6465d" stroke-width="2"/><text x="120" y="96" fill="#e0a83e" font-size="9" font-weight="700">저점 잇기 = 추세선</text><text x="150" y="24" fill="#f6465d" font-size="9" font-weight="700">이탈 첫 캔들</text></svg>';
  html+=cat('🚀 실전 매매법 — 추세 이탈');
  html+=card('① 핵심 아이디어 & 정본 5단계',
    '<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center"><div style="flex:1;min-width:180px">'
    +'<b>고점·저점은 아무도 모른다</b> → 예측하지 말고 <b>추세(흐름)를 따라간다</b>. 아는 건 하나 — "이 코인은 조정 없이 한 방향으로 가는 중".<br><br>'
    +'<b>정본 5단계</b><br>'
    +'1. <b>힘 좋은 코인</b> 선별(시원하게 오르거나 떨어지는 것).<br>'
    +'2. <b>추세선</b> 긋기 — 상승은 <b>저점끼리</b>, 하락은 <b>고점끼리</b>.<br>'
    +'3. 진행 방향과 <b>같은 방향</b>으로 진입(상승=롱, 하락=숏).<br>'
    +'4. <b>짧게 먹고 빠진다</b>(이익 1 : 손실 2~3).<br>'
    +'5. <b>추세선을 벗어나면 더 이상 하지 않는다</b>(관망).</div>'+svgBreak+'</div>'
    +'<div style="color:var(--faint);font-size:11px;margin-top:8px">봉은 <b>5·15·30분·1시간</b>에서 편한 것. <b>1분봉은 속임수가 많아 비권장.</b> ⚠ 교육용 · 매매 지시 아님.</div>');
  html+=card('② 진입 · 익절 · 손절 (은행처럼 짧게)',
    '추세선 <b>위(롱)/아래(숏)</b>에 있는 동안, 진행 방향으로 계속 얇게 먹습니다.<br>'
    +'· <b>익절(TP)</b> — 진입 기준 <b>+1%</b>면 바로 익절. 레버리지 반영: 3배=3%, 10배=10%.<br>'
    +'· <b>손절(SL)</b> — 진입 기준 <b>−2~3%</b>. 오르는 중에도 약간의 눌림은 있으니 그 정도는 견디고, 그 이상 빠지면 조정이 아닌 <b>하락</b>으로 보고 컷.<br>'
    +'· 진입 → +1% 익절 → 재진입 → +1% … <b>반복</b>. 어차피 짧게 나올 거라 <b>진입 타점은 덜 중요</b>(단, 추세가 살아있어야 함).<br>'
    +'· <b>손익비 1:2~3</b>이라도 <b>거의 다 익절</b>이 전제 — 추세 좋은 코인 올라타면 승률이 높아 <b>기댓값은 +</b>. <b>승률 유지가 생명</b> → 추세 죽으면 즉시 관망.');
  html+=card('③ 이탈 후 판별 — 다시 상승? 손절? (심화)',
    '<div style="color:var(--sub);font-size:12px;margin-bottom:8px">추세선을 이탈해도 <b>다시 오르는 경우가 아주 많습니다.</b> 이탈 후 3패턴을 구분하는 <b>딱 하나의 기준 = 저점을 "어떻게" 이탈하나</b>.</div>'
    +'<b>① 기간조정형(재상승) — 가장 쉬움</b><br>'
    +'저점 안 깨고 <b>평화롭게 옆으로</b>(숨고르기). 조정 시간이 올라온 시간보다 짧고, 추세선만 이탈·저점은 유지 → <b>지지선에서 롱</b>. (조정이 너무 길거나 저점 깨지면 주의)<br><br>'
    +'<b>② 페이크형(저점 털고 재상승) — 가장 어려움</b><br>'
    +'이탈 후 <b>저점을 2~3번 갱신</b>하며 공포를 준 뒤 다시 상승(세력형). 보통 <b>3번째 저점 터는 순간이 진짜 바닥</b> → <b>깨진 저점 자리에서 롱, 스탑은 짧게</b>(하방 열림).<br><br>'
    +'<b>③ 급락형(추세전환) — 빠져야 함</b><br>'
    +'기간조정 없이 <b>장대음봉으로 저점을 짧고 강하게 이탈</b> → 조정이 아니라 하락. <b>롱 버리고 숏 전환</b>(또는 손절·종목 교체).<br><br>'
    +'<div style="background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:8px;padding:10px 12px"><b>📌 결정적 신호</b><br>'
    +'· <b>저점을 지지하며 평화롭게</b> 흐름 = 조정 → <b class="up">재상승</b>.<br>'
    +'· <b>장대음봉으로 짧고 강하게</b> 저점 이탈 = <b class="down">하락(전환)</b>.<br>'
    +'※ 변형(리테스트 후 급락)도 같은 기준 — 저점을 강한 음봉으로 깨면 급락.</div>');
  html+=card('④ 리스크 · 심리 (제일 중요)',
    '· <b>익절은 짧게, 손절은 더 짧게.</b> 큰 걸 바라는 순간 진다 — <b>야금야금</b>(홈런 X).<br>'
    +'· <b>한 번에 다 걸지 말 것</b> → 분할 진입·분할 익절.<br>'
    +'· <b>절대 잃지 않기 = 계좌 생존 최우선.</b> 계좌가 살아있어야 다음 기회가 온다.<br>'
    +'· 승률 100%는 없다 — 짧은 손절·익절로 큰 손실을 막고 <b>반복</b>하면 계좌가 불어난다.<br>'
    +'· 힘 좋은 코인 발견하면 멀거니 보다 놓치지 말고 <b>따라 타서</b> 얇게 수익.');
  html+=cat('🧩 패턴 & 전략');
  html+=card('① 가짜 이탈(페이크아웃) & 트랩',
    '지지/저항을 <b>살짝 깨고 도로 돌아오는</b> 속임수 패턴이에요.<br>'
    +'· <b>베어 트랩</b> — 하단(지지)을 이탈했다가 회복 → 이탈 보고 숏 친 사람·손절한 롱이 <b>갇히고</b>, 그 손절·숏커버가 위로 미는 연료가 됩니다.<br>'
    +'· <b>불 트랩</b> — 상단(저항)을 돌파했다 흘러내림 → 추격 롱이 갇힘. 방향만 반대예요.<br>'
    +'· <b>트리거</b> = 봉을 <b>종가로 되돌려 마감</b>(꼬리만 나갔다 들어온 건 무효).<br>'
    +'· <b>무효화</b> = 꼬리 저점/고점을 다시 종가로 이탈하면 논리 깨짐 → 여기가 손절 기준.<br>'
    +'· <b>확신 근거</b> = 반등에 <b>거래량 실림</b> + <b>RSI 다이버전스</b>가 겹치면 신뢰도↑.');
  html+=card('② 레인지(횡보) 매매 & 돌파',
    '박스권(횡보) 안에선 벽을 오가는 게 기본이에요.<br>'
    +'· <b>레인지 매매</b> — 하단 지지 확인 → 목표는 <b>박스 상단</b> / 상단 저항 → 목표는 하단.<br>'
    +'· <b>돌파 매매</b> — 박스 상단을 <b>종가로 돌파 + 되돌아와 지지로 리테스트(역할전환)</b> 되면 추세 재개 신호. 봉 하나 삐죽으론 판단 금물.<br>'
    +'· <b>측정이동(Measured Move)</b> — 돌파 목표는 대충 찍지 말고 <b>박스 높이를 돌파 지점에 더한</b> 값으로. 근거 있는 1차 목표가 됩니다.<br>'
    +'· 박스를 <b>확실히 넘고 지지로 굳으면</b> 그때 "추세 전환"을 논할 수 있어요(그전엔 여전히 레인지).');
  html+=card('③ 시간봉 보는 법 (탑다운)',
    '<b>1·15·30분봉만</b> 뚫어져라 봐도 실력은 안 늘어요 — 맥락(구조)이 안 보이거든요.<br>'
    +'· <b>높은 시간봉(일·4시간) = 지도</b> → 어디가 큰 지지/저항인지, 추세인지 레인지인지 <b>방향·위치</b>를 정함.<br>'
    +'· <b>낮은 시간봉(5·15분) = 시계</b> → 그 자리에서 <b>언제</b> 들어갈지 타이밍만.<br>'
    +'· 방향은 <b>위에서</b>, 트리거만 <b>아래에서</b> — 이게 <b>탑다운(Top-down)</b> 분석입니다.<br>'
    +'· 높은 시간봉 지지가 더 잘 지켜지는 이유 = <b>참여자·주문·기억</b>이 훨씬 많이 쌓여 있어서예요.<br>'
    +'· 저 시간봉만 돌리면 <b>수수료·펀딩·감정 소모</b>가 커져 오버트레이딩의 지름길입니다.');
  html+=card('④ 계단식 상승 (저점 높이기)',
    '<b>저점이 계속 높아지는(Higher Lows)</b> 상승 구조예요. 작은 박스를 만들며 <b>한 계단씩</b> 올라갑니다.<br>'
    +'· 상승추세의 <b>건강한 눌림</b> 형태 — 이 저점 라인(계단)이 깨지지 않는 한 추세 유효.<br>'
    +'· 계단(저점)이 깨지면 <b>추세 훼손 경고</b>. 저점 라인을 손절·추세 판단 기준으로 씁니다.<br>'
    +'· 저항 앞에서 저점을 높이며 숨고르기 = <b>돌파 준비(에너지 응축)</b>로 보기도 해요.');
  html+=card('⑤ 기간조정 vs 가격조정',
    '조정에는 두 종류가 있어요.<br>'
    +'· <b>가격조정</b> = 가격이 <b>아래로 빠지며</b>(세로) 과열을 식힘.<br>'
    +'· <b>기간조정</b> = 가격은 <b>옆으로 횡보하며</b>(가로) 시간으로 과열을 식힘.<br>'
    +'· 급등 후 저항 앞 <b>좁은 박스에서 며칠 횡보</b> = 기간조정 → 매물 소화·응축 후 재상승 발판이 되기도.<br>'
    +'· "며칠 옆으로 기는데 안 빠지네" = 대개 가격조정이 아니라 기간조정입니다.');
  html+=card('⑥ 가짜 돌파 & 추세 복귀 확인',
    '하락 채널·추세선을 <b>살짝 뛰어넘어도</b> 곧바로 "상승 전환"으로 단정하면 안 돼요.<br>'
    +'· 먼저 <b>다시 채널·추세 안으로 복귀하는지</b>를 봐야 합니다 → 복귀하면 <b>가짜 돌파(페이크)</b>.<br>'
    +'· 진짜 돌파는 <b>돌파 후 그 자리를 지지로 리테스트</b>(역할전환)하고 이어가요.<br>'
    +'· "넘었다!"가 아니라 "넘고 <b>안 돌아오나</b>"를 확인 — 한 박자 늦게 들어가도 늦지 않습니다.');
  html+=card('⑦ 채널 이탈 ≠ 추세 전환 (구조적 저점)',
    '<b>상승채널을 하방으로 이탈</b>해도 자동으로 하락 전환은 아니에요.<br>'
    +'· <b>직전 저점(구조적 지지)</b>을 안 깨고 지키면 조정 후 <b>재상승</b>이 흔합니다(채널은 잠깐의 숨고르기였던 것).<br>'
    +'· 그래서 "채널 이탈"보다 <b>구조적 저점 사수 여부</b>가 추세 유효/무효의 진짜 기준.<br>'
    +'· 큰 상승 구조엔 "여기 깨지면 추세 끝"이라는 <b>단 하나의 라인</b>이 있어요 — 그 라인만 지키면 중간 흔들림은 노이즈.');
  html+=cat('⚙️ 선물 기초');
  html+=card('롱·숏·레버리지',
    '<b>롱</b> = 오를 것에 베팅(싸게 사서 비싸게). <b>숏</b> = 내릴 것에 베팅(비싸게 팔고 싸게 되사기). 선물은 <b>양방향</b> 수익 가능.<br><br>'
    +'<b>레버리지</b> = 증거금 대비 배율. <b>청산까지 버티는 역행폭 ≈ 1/레버리지</b>.<br>· 10배 → 약 −10%에서 청산 · 25배 → 약 −4% · 100배 → <b>약 −1%만 역행해도 청산</b>.<br>배율↑ = 청산가가 진입가에 <b>바짝 붙음</b>. 초보는 <b>3~5배 이하</b> 권장.');
  html+=card('💥 청산 · 펀딩비 · 롱숏 비율',
    '<b>청산가 근사식</b> — 롱 ≈ 진입×(1−1/레버리지), 숏 ≈ 진입×(1+1/레버리지). (수수료·유지증거금 제외)<br><br>'
    +'<b>펀딩비</b> — <span class="up">+</span>면 롱이 숏에게 지불(롱 과열), <span class="down">−</span>면 숏이 롱에게 지불(숏 과열). 8시간마다 정산.<br><br>'
    +'<b>롱숏 비율·Top Trader</b> — 시장 쏠림. <b>극단값은 역방향 청산</b>을 주의(과도한 롱쏠림 = 하방 청산 연료).');
  html+=cat('🛡️ 리스크 관리');
  html+=card('손절 · 리스크 관리 (제일 중요)',
    '진입과 <b>동시에</b> 손절을 정합니다. 손절 자리는 임의의 %가 아니라 <b>"이 가격이면 내 판단이 틀렸다"</b>는 곳(지지 이탈, 스윙 저점 아래).<br><br>'
    +'· <b>1회 리스크는 시드의 1~2%</b>로 — 상세의 🧮 계산기가 수량을 역산해줍니다.<br>'
    +'· <b>손익비 2:1 이상</b>을 노리되, 손절폭이 너무 좁으면 숫자만 커 보이고 쉽게 털립니다.<br>'
    +'· 손절 없는 매매 한 번이 수십 번의 수익을 지웁니다. <b>계좌를 지키는 게 1순위.</b>');
  html+=cat('🌐 시황 · 매크로 읽기');
  html+=card('순환매 & BTC 도미넌스',
    '<b>BTC 도미넌스</b> = 전체 코인 시총 중 비트코인 비중이에요.<br>'
    +'· 유동성이 <b>BTC → 알트로</b> 돌면 도미넌스↓ = <b>알트 강세(알트장)</b>.<br>'
    +'· BTC가 저항 앞에서 쉬는 동안 돈이 알트로 흐르면 = <b>순환매</b> 장.<br>'
    +'· 도미넌스 방향으로 "지금 돈이 어디로 도는지" 읽어요. 알트만 오르고 BTC는 횡보면 순환매 신호.');
  html+=card('금리 · 매크로가 크립토에 미치는 영향',
    'BTC는 <b>위험자산</b>이라 금리·유동성에 민감해요.<br>'
    +'· <b>10년물 국채금리 ↑</b> = 위험자산 부담(조정 가능) · <b>안정</b> = 재반등 여력.<br><br>'
    +'<b>4분면 (서비스 경기 × 물가)</b><br>'
    +'· 경기 유지 + 물가 <span class="down">하락</span> = <b class="up">최상</b> (주식·BTC·알트 우호적)<br>'
    +'· 경기 강세 + 물가 <span class="up">상승</span> = 과열·물가부담, 인하기대 약화 → <b class="down">조정 가능</b><br>'
    +'· 경기 둔화 + 물가 <span class="down">하락</span> = 인하기대↑ → 초반 긍정적<br>'
    +'· 경기 둔화 + 물가 <span class="up">상승</span> = 스태그플레이션형, <b class="down">위험자산 최악</b><br><br>'
    +'※ <b>경향</b>일 뿐 확정 아님. 단기 변동성은 금리가 흔들지만, <b>큰 방향</b>은 금리만으로 정해지지 않아요.');
  html+=card('온체인 — 현물 매수압력 & 레버리지',
    '같은 상승이라도 <b>질</b>이 달라요.<br>'
    +'· <b>현물(시장가) 매수압력이 오르며</b> 반등 = <b class="up">건강한 반등</b> (진짜 돈이 들어옴).<br>'
    +'· 매수압력이 <b>빠지며</b> 반등 = 약한 반등(되돌림·숏커버 위주일 수 있음).<br>'
    +'· <b>레버리지(미결제약정)가 과하지 않으면</b> 청산 연쇄 위험↓ = 더 건강한 상승.<br>'
    +'· CryptoQuant 등 온체인 데이터로 "돈의 성격"을 확인해요.');
  html+=card('경제지표 & 이벤트 캘린더',
    '지표 발표 <b>전후로 단기 변동성 급증</b> → 이벤트 리스크예요.<br>'
    +'· 크립토가 보는 주요 지표: <b>ISM 비제조업(물가·고용), 서비스 PMI, 실업수당청구, 고용지수, 실업률, CPI/PCE</b>.<br>'
    +'· 연준 이벤트: <b>FOMC, 잭슨홀, 연준 위원 발언</b>(매파/비둘기).<br>'
    +'· "언제 발표"인지 <b>미리 알고</b>, 그 시각엔 무리한 진입·높은 레버리지 자제.<br>'
    +'· 발표로 <b>단기 변동</b>은 나와도, 그게 곧 <b>추세 전환</b>은 아님 — 구조와 함께 보세요.');
  html+=card('고점 후 조정 — 분산 vs 재축적',
    '고점 뒤 조정엔 성격이 다른 <b>두 종류</b>가 있어요(와이코프 개념).<br>'
    +'· <b>분산(Distribution·손바뀜)</b> — 큰손이 추격 매수자에게 물량 넘기고 빠짐 → 이후 <b class="down">하락 전환</b>.<br>'
    +'· <b>재축적(Re-accumulation·숨고르기)</b> — 급등 후 나오는 매도 물량을 받아주며 옆으로 → <b class="up">재상승 발판</b>.<br>'
    +'· 실시간엔 둘이 비슷해 보여요. <b>구조적 저점을 사수하면 재축적, 이탈하면 분산</b>으로 사후에 갈립니다 — 그 라인을 기준점으로.');
  html+=card('다이버전스는 "맥락"이다',
    'RSI <b>하락 다이버전스</b>(가격↑ 인데 RSI↓)는 보통 반전 경고예요. 근데 <b>단독으로 단정 금물</b>.<br>'
    +'· <b>급등 후 매물 소화(재축적)</b> 국면에선 같은 다이버전스가 <b>양성</b>일 수 있어요 — 힘이 빠진 게 아니라 물량을 소화하는 중.<br>'
    +'· <b>시장가 매도·거래량·OI·구조</b>와 함께 봐야 의미가 정해집니다. 지표 하나만 보고 "반전"이라 외치면 자주 틀려요.<br>'
    +'· 원칙: <b>지표는 근거를 보태는 재료</b>, 방향을 정하는 건 <b>구조와 컨플루언스</b>.');
  html+=cat('🧭 실전 시황 읽기 (사례)');
  html+=card('하락 중 반등 — 되돌림인가, 전환인가 (BTC 예시)',
    '<div style="color:var(--sub);font-size:12px;margin-bottom:8px">아래는 <b>하락 흐름에서 나온 반등</b>을 어떻게 읽는지 보여주는 교육용 사례예요(특정 시점 예시·예측 아님).</div>'
    +'<b>상황</b> — 76K 후반에서 추가 하락이 있었지만, 현재는 76.5K 부근에서 한 차례 강하게 받아준 뒤 77.1K까지 되돌림이 나온 모습입니다.<br><br>'
    +'<b>판단</b> — 이번 반등만으로는 흐름이 바뀌었다고 보기엔 이릅니다. 내려오는 과정에서 새로 만들어진 <b>고점들이 계속 낮아지고</b>(고점 하락), 현재 가격 위로 <b>단기 이평선들이 내려오고</b> 있으며, <b>77.2K~77.5K</b> 구간부터는 다시 매도 물량이 붙을 수 있는 자리입니다.<br><br>'
    +'<b>볼 것 = 반등의 "높이"</b> — 77.2K 부근에서 다시 저항받고 <b>77K 아래로 밀리면</b> 이번 움직임 역시 <b class="down">하락 중간의 되돌림</b>으로 볼 수 있습니다. 그 경우 76.7K를 거쳐 앞서 받아줬던 <b>76.5K를 다시 확인</b>할 가능성이 있습니다.<br>'
    +'· 반대로 <b>77.2K를 넘어 77.5K까지 회복</b>하면 단기적으로 매도세가 <b class="up">꺾이는 흐름</b>이 나올 수 있어, 그때는 대응을 다르게 해야 합니다.<br><br>'
    +'<b>결론</b> — 아래에서 반등은 나왔지만 아직 하락 구조를 뒤집을 정도의 힘은 없다고 판단됩니다. 가장 중요하게 볼 구간은 <b>77K 초반에서 반등이 다시 막히는지</b> 확인하는 것입니다.<br><br>'
    +'<div style="background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:8px;padding:10px 12px"><b>📌 여기서 배우는 원칙</b><br>'
    +'① <b>고점이 계속 낮아지면(LH)</b> 아직 하락 구조 — 반등 하나로 단정 금물.<br>'
    +'② 반등은 <b>"높이"로 판별</b> — 직전 고점·이평 저항을 <b>넘고 지켜내는지</b>가 되돌림/전환을 가른다.<br>'
    +'③ <b>단기 이평선이 위에서 눌러주면</b> 그 구간이 저항 역할.<br>'
    +'④ <b>조건부 A/B</b>로 미리 대응 정하기 — "X 넘고 유지면 전환 관점, Y 막히고 이탈이면 되돌림 지속".<br>'
    +'⑤ <b>반등 ≠ 전환</b> — 구조를 뒤집는 힘(거래량·종가 회복)이 확인되기 전엔 되돌림 가능성을 우선.</div>');
  el.innerHTML=html;
}
window.renderCoinLearn=renderCoinLearn;
/* ── 📼 백테스트 리플레이 (과거 시뮬 · 교육용 · 매매신호 아님) ── */
function _btRun(cs,rule){ var cl=cs.map(function(k){return +k[4];}), n=cl.length, tr=[], pos=null;
  function ma(i,p){ if(i-p+1<0)return null; var s=0,j; for(j=i-p+1;j<=i;j++)s+=cl[j]; return s/p; }
  for(var i=25;i<n;i++){ var sig=0;
    if(rule==='rsi'){ var r=_cRsi(cl.slice(0,i+1),14), rp=_cRsi(cl.slice(0,i),14); if(r==null||rp==null)continue; if(rp<30&&r>=30)sig=1; else if(rp>70&&r<=70)sig=-1; }
    else { var m5=ma(i,5),m20=ma(i,20),m5p=ma(i-1,5),m20p=ma(i-1,20); if(m5==null||m20==null||m5p==null||m20p==null)continue; if(m5>m20&&m5p<=m20p)sig=1; else if(m5<m20&&m5p>=m20p)sig=-1; }
    if(sig!==0){ if(pos&&pos.dir!==sig){ var ex=cl[i], pnl=pos.dir===1?(ex-pos.entryP)/pos.entryP*100:(pos.entryP-ex)/pos.entryP*100; tr.push({dir:pos.dir,iE:pos.iEntry,iX:i,entryP:pos.entryP,exitP:ex,pnl:pnl}); pos=null; }
      if(!pos)pos={dir:sig,iEntry:i,entryP:cl[i]}; } }
  if(pos){ var ex2=cl[n-1], pnl2=pos.dir===1?(ex2-pos.entryP)/pos.entryP*100:(pos.entryP-ex2)/pos.entryP*100; tr.push({dir:pos.dir,iE:pos.iEntry,iX:n-1,entryP:pos.entryP,exitP:ex2,pnl:pnl2,open:true}); }
  return tr; }
function _btSVG(cs,tr){ var N=cs.length; if(N<5)return ''; var W=680,H=360,PADL=6,PADR=52,PADT=34,PADB=30, cw=W-PADL-PADR, ch=H-PADT-PADB;
  var lo=Infinity,hi=-Infinity,i; for(i=0;i<N;i++){var l=+cs[i][3],h=+cs[i][2]; if(l<lo)lo=l; if(h>hi)hi=h;} var pad=(hi-lo)*0.08||1; lo-=pad; hi+=pad; var span=(hi-lo)||1;
  function y(p){return PADT+(hi-p)/span*ch;} var bw=cw/N; function x(i){return PADL+i*bw+bw/2;} var up='#2ebd85',dn='#f6465d';
  var s='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto;display:block;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:10px">';
  for(i=0;i<N;i++){ var o=+cs[i][1],hh=+cs[i][2],ll=+cs[i][3],c=+cs[i][4]; var col=c>=o?up:dn,cx=x(i),bwid=Math.max(1,bw*0.6),yo=y(o),yc=y(c),top=Math.min(yo,yc),hgt=Math.max(1,Math.abs(yc-yo)); s+='<line x1="'+cx.toFixed(1)+'" y1="'+y(hh).toFixed(1)+'" x2="'+cx.toFixed(1)+'" y2="'+y(ll).toFixed(1)+'" stroke="'+col+'" stroke-width="0.8"/><rect x="'+(cx-bwid/2).toFixed(1)+'" y="'+top.toFixed(1)+'" width="'+bwid.toFixed(1)+'" height="'+hgt.toFixed(1)+'" fill="'+col+'"/>'; }
  tr.forEach(function(t){ var xe=x(t.iE),xx=x(t.iX),ye=y(t.entryP),yx=y(t.exitP),pc=t.pnl>=0?up:dn;
    s+='<line x1="'+xe.toFixed(1)+'" y1="'+ye.toFixed(1)+'" x2="'+xx.toFixed(1)+'" y2="'+yx.toFixed(1)+'" stroke="'+pc+'" stroke-width="1" stroke-dasharray="3 3" opacity="0.5"/>';
    if(t.dir===1){ var yl=y(+cs[t.iE][3]); s+='<text x="'+xe.toFixed(1)+'" y="'+(yl+13).toFixed(1)+'" fill="'+up+'" font-size="13" font-weight="800" text-anchor="middle">▲</text><text x="'+xe.toFixed(1)+'" y="'+(yl+24).toFixed(1)+'" fill="'+up+'" font-size="8.5" font-weight="800" text-anchor="middle">롱 진입</text>'; }
    else { var yh=y(+cs[t.iE][2]); s+='<text x="'+xe.toFixed(1)+'" y="'+(yh-13).toFixed(1)+'" fill="'+dn+'" font-size="13" font-weight="800" text-anchor="middle">▼</text><text x="'+xe.toFixed(1)+'" y="'+(yh-4).toFixed(1)+'" fill="'+dn+'" font-size="8.5" font-weight="800" text-anchor="middle">숏 진입</text>'; }
    s+='<circle cx="'+xx.toFixed(1)+'" cy="'+yx.toFixed(1)+'" r="2.8" fill="'+pc+'"/><text x="'+xx.toFixed(1)+'" y="'+(yx-6).toFixed(1)+'" fill="'+pc+'" font-size="9.5" font-weight="800" text-anchor="middle">종료 '+(t.pnl>=0?'+':'')+t.pnl.toFixed(1)+'%</text>'; });
  return s+'</svg>'; }
function _btStatsHTML(tr,ruleLab){ var n=tr.length; if(!n)return '<div class="muted" style="font-size:12px">이 구간에선 규칙에 걸린 거래가 없어요.</div>';
  var wins=tr.filter(function(x){return x.pnl>0;}).length, wr=wins/n*100, sum=tr.reduce(function(s,x){return s+x.pnl;},0), pnls=tr.map(function(x){return x.pnl;}), best=Math.max.apply(null,pnls), worst=Math.min.apply(null,pnls);
  var sc=function(k,v,c){return '<div style="flex:1;min-width:64px;text-align:center;padding:8px 4px;background:var(--panel2);border:1px solid var(--line);border-radius:9px"><div class="muted" style="font-size:10.5px;font-weight:700">'+k+'</div><div class="'+(c||'')+'" style="font-size:15px;font-weight:800;margin-top:2px">'+v+'</div></div>';};
  var verdict= n<6?'<span class="muted">표본 부족('+n+'회) — 신뢰도 낮음</span>':(sum>0&&wr>=50?'<span class="up">이 구간·이 규칙은 가정상 <b>플러스</b>였음</span>':'<span class="down">이 구간·이 규칙은 가정상 <b>안 통했음</b></span>');
  return '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">'+sc('거래',n+'회')+sc('승률',wr.toFixed(0)+'%',wr>=50?'up':'down')+sc('누적',(sum>=0?'+':'')+sum.toFixed(1)+'%',sum>=0?'up':'down')+sc('최고',(best>=0?'+':'')+best.toFixed(1)+'%','up')+sc('최악',worst.toFixed(1)+'%','down')+'</div>'
    +'<div style="font-size:12.5px;color:var(--sub);margin-bottom:6px">📊 '+ruleLab+' · '+verdict+'</div>'
    +'<div style="font-size:11px;color:var(--faint);line-height:1.5">⚠ <b>과거 데이터 가정</b>(수수료·슬리피지·펀딩 제외) · <b>실제 매매 신호가 아니에요</b>. 과거가 미래를 보장하지 않습니다. 내 전략이 "이 구간에서" 어땠는지 <b>검증·복기</b>용이에요.</div>'; }
function renderBacktestReplay(el){ var sym=(_coinCur||'BTC');
  var TFS=[['1h','1시간'],['15m','15분'],['4h','4시간'],['1d','일봉']];
  var h='<div class="sec-title">백테스트 리플레이 <span style="color:var(--faint);font-weight:500;font-size:12px">· 과거 시뮬레이션(가정) · 신호 아님</span></div>'
    +'<p class="sec-sub"><b>과거 데이터</b>에 규칙을 돌려 어디서 진입·청산했고 <b>가상으로</b> 얼마였는지 봐요. TradingView 전략은 그대로 못 가져오지만, <b>규칙만 알려주면</b> 여기 똑같이 재현할 수 있어요.</p>'
    +'<div class="card"><div class="pad"><div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center;margin-bottom:10px">'
    +'<input id="btSym" value="'+esc(sym)+'" placeholder="심볼" style="width:110px;background:var(--panel2);border:1px solid var(--line2);border-radius:10px;padding:8px 11px;color:var(--ink);font-family:inherit;font-size:13px;outline:none">'
    +'<span style="font-size:11.5px;color:var(--faint);font-weight:700">봉</span>'+TFS.map(function(t,i){return '<button class="btTf'+(i===0?' on':'')+'" data-tf="'+t[0]+'" style="background:'+(i===0?'var(--gold,#e0a83e)':'transparent')+';color:'+(i===0?'#1a1400':'var(--sub)')+';border:1px solid var(--line2);border-radius:16px;padding:4px 11px;font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">'+t[1]+'</button>';}).join('')
    +'<span style="font-size:11.5px;color:var(--faint);font-weight:700;margin-left:4px">규칙</span><select id="btRule" style="background:var(--panel2);border:1px solid var(--line2);border-radius:10px;padding:6px 9px;color:var(--ink);font-family:inherit;font-size:12px;outline:none"><option value="ma">이평 크로스(추세추종)</option><option value="rsi">RSI 반전(역추세)</option></select>'
    +'<button id="btGo" style="margin-left:auto;background:var(--gold,#e0a83e);color:#1a1400;border:none;border-radius:10px;padding:7px 18px;font-family:inherit;font-weight:800;font-size:12.5px;cursor:pointer">▶ 실행</button></div>'
    +'<div id="btChart"><div class="muted" style="font-size:12px">‘실행’을 누르면 최근 120봉에 규칙을 돌려요.</div></div><div id="btStats" style="margin-top:10px"></div></div></div>';
  el.innerHTML=h; el._btTf='1h';
  var tfBtns=el.querySelectorAll('.btTf'); tfBtns.forEach(function(b){ b.onclick=function(){ tfBtns.forEach(function(x){x.classList.remove('on');x.style.background='transparent';x.style.color='var(--sub)';}); b.classList.add('on');b.style.background='var(--gold,#e0a83e)';b.style.color='#1a1400'; el._btTf=b.dataset.tf; }; });
  function run(){ var sym2=((el.querySelector('#btSym').value||'BTC').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/USDT$/,'')), tf=el._btTf||'1h', rule=el.querySelector('#btRule').value, ruleLab=el.querySelector('#btRule').selectedOptions[0].text+' · '+esc(sym2)+' '+tf; var ch=el.querySelector('#btChart'), st=el.querySelector('#btStats');
    ch.innerHTML='<div class="muted" style="font-size:12px">불러오는 중…</div>'; st.innerHTML='';
    fetch('https://fapi.binance.com/fapi/v1/klines?symbol='+sym2+'USDT&interval='+tf+'&limit=200').then(function(r){return r.json();}).then(function(kl){ if(!Array.isArray(kl)||kl.length<40){ ch.innerHTML='<div class="muted" style="font-size:12px">데이터가 부족해요(심볼 확인).</div>'; return; } var cs=kl.map(function(k){return [k[0],+k[1],+k[2],+k[3],+k[4],+k[5]];}); var view=cs.slice(-80); var tr=_btRun(view,rule); ch.innerHTML=_btSVG(view,tr); st.innerHTML=_btStatsHTML(tr,ruleLab); }).catch(function(){ ch.innerHTML='<div class="muted" style="font-size:12px">불러오지 못했어요.</div>'; }); }
  el.querySelector('#btGo').onclick=run; el.querySelector('#btSym').addEventListener('keydown',function(e){ if(e.key==='Enter'){e.preventDefault();run();} }); el.querySelector('#btRule').onchange=run;
  run();
}
window.renderBacktestReplay=renderBacktestReplay;
/* ── 💥 대량 흐름 마커 (실시간 큰손 진입/청산을 캔들 차트에 · 관찰용 · 신호 아님) ── */
var _flowEng=null;
function stopFlow(){ if(_flowEng&&_flowEng.stop){try{_flowEng.stop();}catch(e){}} _flowEng=null; }
window.stopFlow=stopFlow;
function renderFlowMarkers(el){ var sym=(_coinCur||'BTC');
  el.innerHTML='<div class="sec-title">대량 흐름 마커 <span style="color:var(--faint);font-weight:500;font-size:12px">· 실시간 큰손 진입·청산 · 관찰용(신호 아님)</span></div>'
    +'<p class="sec-sub"><b>대량 체결</b>(공격적 매수=롱 진입 / 매도=숏 진입)과 <b>청산</b>을 캔들에 마커로 표시해요. 바이낸스는 <b>실시간</b>만 줘서 <b>켜둔 동안 쌓여요</b>(과거 이력 없음).</p>'
    +'<div class="card"><div class="pad"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:8px">'
    +'<input id="flSym" value="'+esc(sym)+'" style="width:110px;background:var(--panel2);border:1px solid var(--line2);border-radius:10px;padding:8px 11px;color:var(--ink);font-family:inherit;font-size:13px;outline:none">'
    +'<span style="font-size:11.5px;color:var(--faint);font-weight:700">최소 규모</span><select id="flThr" style="background:var(--panel2);border:1px solid var(--line2);border-radius:10px;padding:6px 9px;color:var(--ink);font-family:inherit;font-size:12px"><option value="100000">1.3억↑</option><option value="300000" selected>4억↑</option><option value="700000">9억↑</option><option value="1500000">20억↑</option></select>'
    +'<span style="font-size:11px;color:#8b96a7">● <span id="flLive">연결 중…</span></span></div>'
    +'<canvas id="flCv" style="width:100%;height:300px;display:block"></canvas>'
    +'<div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px;font-size:11.5px;color:var(--faint)"><span style="color:#2ebd85">▲ 롱 진입(대량 매수)</span><span style="color:#f6465d">▼ 숏 진입(대량 매도)</span><span style="color:#e0b552">✕ 청산</span></div>'
    +'<div style="font-weight:800;font-size:12.5px;margin-top:12px">🔴 실시간 대량 체결·청산</div><div id="flFeed" style="max-height:220px;overflow:auto;margin-top:6px"></div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:8px;line-height:1.5">⚠ 큰손 흐름 <b>관찰</b>이에요. "롱 진입 많다=사라"가 아니라, 대량 매수/매도가 <b>어디서</b> 나오는지 보는 거예요. 청산은 반대 압력 신호일 수 있어요(롱 청산=하방·숏 청산=상방).</div>'
    +'</div></div>';
  stopFlow(); _flowEng=_makeFlowEngine(sym); _flowEng.start();
  el.querySelector('#flSym').addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); var s=(this.value||'BTC').toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/USDT$/,''); stopFlow(); _flowEng=_makeFlowEngine(s); _flowEng.start(); } });
  el.querySelector('#flThr').onchange=function(){ if(_flowEng&&_flowEng.setThr)_flowEng.setThr(+this.value); };
}
window.renderFlowMarkers=renderFlowMarkers;
function _makeFlowEngine(sym){ var $=function(s){return document.querySelector(s);};
  var st={sym:(sym||'BTC').toUpperCase(),candles:[],price:0,markers:[],thr:300000,feed:[],ws1:null,ws2:null};
  var stopped=false,timers=[],dirty=true,cv,ctx,W=0,H=0,DPR=Math.min(2,window.devicePixelRatio||1),PADL=6,PADR=64,PADT=30,PADB=18;
  function fmtKR(usd){ var k=usd*1380; if(k>=1e12)return (k/1e12).toFixed(1)+'조'; if(k>=1e8)return (k/1e8).toFixed(k>=1e9?0:1)+'억'; if(k>=1e4)return Math.round(k/1e4)+'만'; return Math.round(k)+''; }
  function fmtPx(v){ if(v>=1000)return v.toLocaleString('en-US',{maximumFractionDigits:1}); if(v>=1)return v.toFixed(3); return v.toFixed(5); }
  function loadK(){ return fetch('https://fapi.binance.com/fapi/v1/klines?symbol='+st.sym+'USDT&interval=1m&limit=90').then(function(r){return r.json();}).then(function(a){ if(Array.isArray(a)&&a.length){ st.candles=a.map(function(k){return {t:k[0],o:+k[1],h:+k[2],l:+k[3],c:+k[4]};}); st.price=st.candles[st.candles.length-1].c; dirty=true; } }).catch(function(){}); }
  function addMark(p,usd,side,type){ st.markers.push({t:Date.now(),p:p,usd:usd,side:side,type:type}); if(st.markers.length>60)st.markers.shift(); st.feed.unshift({t:Date.now(),p:p,usd:usd,side:side,type:type}); if(st.feed.length>50)st.feed.pop(); st.price=p; dirty=true; renderFeed(); }
  function renderFeed(){ var el=$('#flFeed'); if(!el)return; el.innerHTML=st.feed.map(function(f){ var lab=f.type==='liq'?((f.side==='long'?'롱':'숏')+' 청산'):((f.side==='long'?'롱':'숏')+' 진입'); var col=f.type==='liq'?'#e0b552':(f.side==='long'?'#2ebd85':'#f6465d'); var tm=new Date(f.t); return '<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 2px;border-bottom:1px solid var(--line2);font-size:12px"><span style="color:'+col+';font-weight:700">'+lab+'</span><span class="muted">'+fmtPx(f.p)+'</span><span style="font-weight:800;color:'+col+'">'+fmtKR(f.usd)+'원</span><span class="muted" style="font-size:10.5px">'+('0'+tm.getHours()).slice(-2)+':'+('0'+tm.getMinutes()).slice(-2)+':'+('0'+tm.getSeconds()).slice(-2)+'</span></div>'; }).join('')||'<div class="muted" style="font-size:12px;padding:8px 2px">대량 체결·청산 대기 중… (큰 거래가 나오면 여기 표시)</div>'; }
  function connect(){ var lo=st.sym.toLowerCase()+'usdt';
    try{ st.ws1=new WebSocket('wss://fstream.binance.com/market/ws/'+lo+'@aggTrade'); st.ws1.onopen=function(){ var l=$('#flLive'); if(l)l.textContent='실시간 연결됨'; }; st.ws1.onmessage=function(e){ var m; try{m=JSON.parse(e.data);}catch(x){return;} var p=+m.p,q=+m.q; if(!(p>0)||!(q>0))return; var usd=p*q; if(usd>=st.thr)addMark(p,usd,m.m?'short':'long','entry'); }; }catch(e){}
    try{ st.ws2=new WebSocket('wss://fstream.binance.com/market/ws/'+lo+'@forceOrder'); st.ws2.onmessage=function(e){ var m; try{m=JSON.parse(e.data);}catch(x){return;} var o=m.o||m; if(!o||!o.p)return; var p=+o.p,q=+(o.q||o.l||0),usd=p*q; if(usd>=Math.max(50000,st.thr*0.5))addMark(p,usd,o.S==='SELL'?'long':'short','liq'); }; }catch(e){}
  }
  function resize(){ if(!cv)return; var r=cv.getBoundingClientRect(); if(r.width<20)return; W=r.width;H=r.height; cv.width=W*DPR;cv.height=H*DPR; ctx.setTransform(DPR,0,0,DPR,0,0); dirty=true; }
  function draw(){ if(stopped)return; if(!dirty){ requestAnimationFrame(draw); return; } dirty=false; ctx.clearRect(0,0,W,H); var cs=st.candles; if(!cs.length){ requestAnimationFrame(draw); return; }
    var lo=Infinity,hi=-Infinity,i; for(i=0;i<cs.length;i++){ if(cs[i].l<lo)lo=cs[i].l; if(cs[i].h>hi)hi=cs[i].h; } for(i=0;i<st.markers.length;i++){ if(st.markers[i].p<lo)lo=st.markers[i].p; if(st.markers[i].p>hi)hi=st.markers[i].p; } var pad=(hi-lo)*0.08||1; lo-=pad; hi+=pad; var span=(hi-lo)||1;
    var cl=PADL,cr=W-PADR,cw=cr-cl,ct=PADT,cb=H-PADB,chh=cb-ct; function y(p){ return ct+(hi-p)/span*chh; }
    var t0=cs[0].t, tN=Date.now(); function xT(t){ return cl+(t-t0)/((tN-t0)||1)*cw; }
    var n=cs.length,bw=cw/ (n+2);
    for(i=0;i<n;i++){ var c=cs[i],cx=xT(c.t),up=c.c>=c.o,col=up?'#2ebd85':'#f6465d',bwid=Math.max(1,bw*0.6),yo=y(c.o),yc=y(c.c),top=Math.min(yo,yc),hg=Math.max(1,Math.abs(yc-yo)); ctx.strokeStyle=col;ctx.fillStyle=col;ctx.lineWidth=1; ctx.beginPath();ctx.moveTo(cx,y(c.h));ctx.lineTo(cx,y(c.l));ctx.stroke(); ctx.fillRect(cx-bwid/2,top,bwid,hg); }
    // price line
    if(st.price){ var yp=y(st.price); ctx.strokeStyle='rgba(224,181,82,0.8)';ctx.setLineDash([2,3]);ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(cl,yp);ctx.lineTo(cr,yp);ctx.stroke();ctx.setLineDash([]); ctx.fillStyle='#e0b552';ctx.fillRect(cr,yp-8,PADR,16);ctx.fillStyle='#1a1400';ctx.font='700 10px sans-serif';ctx.textAlign='left';ctx.fillText(fmtPx(st.price),cr+4,yp+3);ctx.textAlign='start'; }
    // markers
    ctx.textAlign='center'; st.markers.forEach(function(mk){ var mx=xT(mk.t); if(mx<cl)mx=cl; if(mx>cr)mx=cr; var my=y(mk.p); if(mk.type==='liq'){ ctx.fillStyle='#e0b552'; ctx.font='800 12px sans-serif'; ctx.fillText('✕',mx,my+4); ctx.font='700 8px sans-serif'; ctx.fillText(fmtKR(mk.usd),mx,my-8); } else if(mk.side==='long'){ ctx.fillStyle='#2ebd85'; ctx.font='800 13px sans-serif'; ctx.fillText('▲',mx,my+16); ctx.font='800 8.5px sans-serif'; ctx.fillText('롱 '+fmtKR(mk.usd),mx,my+27); } else { ctx.fillStyle='#f6465d'; ctx.font='800 13px sans-serif'; ctx.fillText('▼',mx,my-10); ctx.font='800 8.5px sans-serif'; ctx.fillText('숏 '+fmtKR(mk.usd),mx,my-20); } });
    ctx.textAlign='start';
    ctx.fillStyle='#5a6576';ctx.font='10px sans-serif';ctx.textAlign='left'; for(var g=0;g<=4;g++){ var pp=hi-(hi-lo)*g/4, yy=ct+chh*g/4; ctx.strokeStyle='rgba(33,42,56,0.4)';ctx.beginPath();ctx.moveTo(cl,yy);ctx.lineTo(cr,yy);ctx.stroke(); ctx.fillStyle='#5a6576';ctx.fillText(fmtPx(pp),cr+4,yy+3); } ctx.textAlign='start';
    requestAnimationFrame(draw); }
  function start(){ cv=$('#flCv'); if(!cv)return; ctx=cv.getContext('2d'); renderFeed(); resize(); [60,200,500,1200].forEach(function(ms){ timers.push(setTimeout(resize,ms)); });
    loadK(); connect(); requestAnimationFrame(draw);
    timers.push(setInterval(function(){ loadK(); },30000)); timers.push(setInterval(function(){ dirty=true; },1000)); window.addEventListener('resize',resize); }
  function stop(){ stopped=true; [st.ws1,st.ws2].forEach(function(w){ if(w){try{w.onclose=null;w.close();}catch(e){}} }); timers.forEach(function(t){clearTimeout(t);clearInterval(t);}); timers=[]; }
  function setThr(v){ st.thr=+v||300000; }
  return { start:start, stop:stop, setThr:setThr }; }
window._toggleLacc=function(btn){ var it=btn.closest('.lacc'); if(!it)return; it.classList.toggle('open'); var x=btn.querySelector('.lacc-x'); if(x)x.textContent=it.classList.contains('open')?'−':'＋'; };
window._toggleAllLacc=function(btn){ var root=btn.closest('#coinSection')||document, accs=root.querySelectorAll('.lacc'); var anyClosed=[].some.call(accs,function(a){return !a.classList.contains('open');});
  accs.forEach(function(a){ a.classList.toggle('open',anyClosed); var x=a.querySelector('.lacc-x'); if(x)x.textContent=anyClosed?'−':'＋'; }); btn.textContent=anyClosed?'전체 접기':'전체 펼치기'; };
/* ===== 🔥 청산맵(네이티브 이식: 구 VANTOR 터미널 liqmap) ===== */
function _liqHTML(){ return '<div id="lqRoot">'
  +'<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px"><div style="font-weight:800;font-size:17px">청산맵 <span style="color:#8b96a7;font-weight:500;font-size:13px">· Liquidation Heatmap</span></div><span style="font-size:11px;color:#8b96a7">● <span id="lqLiveTxt">연결 중…</span></span><input id="lqSearch" placeholder="🔍 코인 검색 (예: ADA·1000PEPE·SUI)" style="margin-left:auto;background:#0f151f;border:1px solid #222d3d;border-radius:10px;padding:9px 13px;color:#e8ecf3;font-family:inherit;font-size:13px;outline:none;min-width:200px"></div>'
  +'<div id="lqSyms" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"></div>'
  +'<div id="lqTfs" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px"></div>'
  +'<div id="lqCtl" style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;background:#0f151f;border:1px solid #222d3d;border-radius:12px;padding:9px 13px;margin-bottom:14px">'
    +'<div style="display:flex;align-items:center;gap:8px"><span style="font-size:11px;color:#8b96a7;font-weight:700">히트맵 강도</span>'
      +'<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;color:#c9d3e0"><i style="width:15px;height:11px;border-radius:3px;display:inline-block;background:rgba(28,60,180,.5)"></i>약</span>'
      +'<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;color:#c9d3e0"><i style="width:15px;height:11px;border-radius:3px;display:inline-block;background:rgba(60,110,220,.75)"></i>중</span>'
      +'<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;color:#c9d3e0"><i style="width:15px;height:11px;border-radius:3px;display:inline-block;background:rgba(150,150,120,.9)"></i>강</span>'
      +'<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;color:#c9d3e0"><i style="width:15px;height:11px;border-radius:3px;display:inline-block;background:linear-gradient(90deg,#e0a83e,#16b364)"></i>극강</span></div>'
    +'<div style="display:flex;align-items:center;gap:8px;min-width:210px;flex:1"><span style="font-size:11px;color:#8b96a7;font-weight:700;white-space:nowrap">유동성 임계값 = <b id="lqThreshV" style="color:#e8ecf3">0.15</b></span>'
      +'<input id="lqThresh" type="range" min="0" max="0.9" step="0.01" value="0.15" style="flex:1;min-width:90px;accent-color:#6f8bff;cursor:pointer"></div>'
    +'<label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#c9d3e0;cursor:pointer;user-select:none"><input id="lqSbs" type="checkbox" checked style="accent-color:#6f8bff;cursor:pointer"><b>슈퍼 바이셀</b> <span style="color:#8b96a7">압력전환 ▲▼</span></label>'
    +'<div style="display:flex;align-items:center;gap:4px;margin-left:auto"><span style="font-size:11px;color:#8b96a7;font-weight:700">확대</span>'
      +'<button id="lqZin" class="lqpill" style="padding:5px 11px;font-size:14px;line-height:1">＋</button>'
      +'<button id="lqZout" class="lqpill" style="padding:5px 11px;font-size:14px;line-height:1">－</button>'
      +'<button id="lqZrst" class="lqpill" style="padding:5px 10px;font-size:11px">전체</button></div>'
  +'</div>'
  +'<div id="lqDeriv"></div>'
  +'<div class="lqStats" style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px">'
  +'<div class="lqStat"><div class="lqk"><span style="color:#2ebd85">■</span> 숏 청산 최대</div><div class="lqv" id="lqStShort">—</div><div class="lqs" id="lqStShortAmt">가격이 오르면 청산</div></div>'
  +'<div class="lqStat"><div class="lqk"><span style="color:#f6465d">■</span> 롱 청산 최대</div><div class="lqv" id="lqStLong">—</div><div class="lqs" id="lqStLongAmt">가격이 내리면 청산</div></div>'
  +'<div class="lqStat"><div class="lqk">현재가</div><div class="lqv" id="lqStPx">—</div><div class="lqs" id="lqStChg">24h</div></div>'
  +'<div class="lqStat"><div class="lqk">미결제약정 OI</div><div class="lqv" id="lqStTot">—</div><div class="lqs" id="lqStCnt">실측 청산 0건 · $0</div></div></div>'
  +'<div class="lqMain" style="display:grid;grid-template-columns:1fr 300px;gap:14px">'
  +'<div style="position:relative"><div style="font-size:12px;color:#8b96a7;margin-bottom:6px"><b id="lqLgSym">BTC</b> · <span id="lqLgTf">15분</span> · Binance 무기한 · 히트맵(추정+실측)·레버리지 청산대·매물대·오더블럭</div><canvas id="lqChart" style="width:100%;height:460px;display:block"></canvas></div>'
  +'<div><div style="font-weight:800;font-size:13px;margin-bottom:8px">🔥 실시간 청산 <span style="color:#8b96a7;font-weight:500">· $50k↑</span></div><div id="lqFeed" style="max-height:460px;overflow-y:auto"></div></div></div>'
  +'<p style="font-size:11px;color:#5a6576;margin-top:12px;line-height:1.6"><b>읽는 법</b> — 밝은 가로 띠 = 청산 물량이 몰린 <b>자석 구간</b>. 현재가 위쪽 띠는 숏 청산대(뚫리면 상방 스퀴즈), 아래쪽 띠는 롱 청산대(깨지면 하방 가속). <b>데이터</b> — 가격·거래량·OI로 레버리지별 청산가를 역산한 <b>추정 모델</b> + 실시간 청산 스트림(WS) 실측. 개별 레버리지는 비공개라 추정이며 <b>교육·참고용</b>입니다. <b>확대</b> — 차트 위에서 <b>휠(스크롤)</b>로 확대·축소, <b>드래그</b>로 이동, ＋／－／전체 버튼도 사용. <b>유동성 임계값</b> — 값을 올리면 약한 띠를 걸러 <b>굵은 자석 구간</b>만 보임(약→중→강→극강 4단계). <b>슈퍼 바이셀 ▲▼</b> — 거래량·캔들로 잡은 <b>매수/매도 압력 전환</b> 관찰 표시로, 매매 신호가 아니라 흐름을 읽는 <b>교육용 보조지표</b>입니다.</p></div>'; }
function stopLiq(){ var e=window._liqEngine; if(e&&e.stop){try{e.stop();}catch(x){}} window._liqEngine=null; }
window.stopLiq=stopLiq;
window.openLiqMap=function(sym){ var sect=_ensureCoinSection(); if(!sect)return; var body=$('#coinBody'), host=$('#coinHost');
  if(body)body.style.display='none'; if(host){host.style.display='none';host.innerHTML='';}
  sect.style.display=''; window.scrollTo({top:0,behavior:'smooth'});
  $$('#menu .cmenu-a').forEach(function(a){a.classList.toggle('on',a.dataset.cs==='liq');});
  sect.innerHTML=_liqHTML(); stopLiq();
  window._liqEngine=_makeLiqEngine((sym||_coinCur||'BTC').toUpperCase().replace(/USDT$/,'')); window._liqEngine.start(); };
function _makeLiqEngine(initSym){
  var $=function(s){return document.querySelector(s);};
  var SYMS=['BTC','ETH','SOL','BNB','XRP','DOGE']; if(SYMS.indexOf(initSym)<0)SYMS.unshift(initSym);
  var TFS=[['1m','1분'],['5m','5분'],['15m','15분'],['1h','1시간'],['4h','4시간'],['12h','12시간'],['1d','24시간'],['3d','3일']];
  var st={sym:initSym||'BTC',tf:'15m',candles:[],price:0,chg:0,bins:new Map(),model:new Map(),binUsd:50,binFixed:false,oiUsd:0,tot:0,cnt:0,ws:null,feed:[],hover:null,deriv:null,visN:0,pan:0,thresh:0.15,sbs:true};
  var stopped=false, timers=[], dirty=true;
  function fmtPx(v){ if(!v&&v!==0)return '—'; if(v>=1000)return v.toLocaleString('en-US',{maximumFractionDigits:1}); if(v>=1)return v.toFixed(3); return v.toFixed(5); }
  function fmtUsd(v){ if(v>=1e9)return '$'+(v/1e9).toFixed(2)+'B'; if(v>=1e6)return '$'+(v/1e6).toFixed(2)+'M'; if(v>=1e3)return '$'+(v/1e3).toFixed(1)+'K'; return '$'+Math.round(v); }
  function fmtKrw(v){ var k=v*1380; if(k>=1e12)return (k/1e12).toFixed(1)+'조'; if(k>=1e8)return Math.round(k/1e8)+'억'; if(k>=1e4)return Math.round(k/1e4)+'만'; return Math.round(k)+''; }
  function binOf(p){ return Math.round(p/st.binUsd); } function binPx(b){ return b*st.binUsd; }
  function niceStep(x){ if(!(x>0))return 1; var e=Math.pow(10,Math.floor(Math.log10(x))); var f=x/e; var s=f<1.5?1:(f<3.5?2:(f<7.5?5:10)); return s*e; }
  function fixBin(){ var cs=st.candles; if(!cs.length)return; var lo=Infinity,hi=-Infinity; for(var i=0;i<cs.length;i++){ if(cs[i].l<lo)lo=cs[i].l; if(cs[i].h>hi)hi=cs[i].h; } st.binUsd=niceStep((hi-lo)*1.3/150)||st.binUsd; st.binFixed=true; }
  function addModel(p,side,w,idx){ if(!(p>0))return; var b=binOf(p),c=st.model.get(b)||{long:0,short:0,tw:0,wsum:0}; c[side]+=w; c.tw+=w*(idx||0); c.wsum+=w; st.model.set(b,c); }
  function buildModelHeat(){ st.model=new Map(); var cs=st.candles; if(!cs.length||!st.price)return; var tiers=[[10,0.16],[25,0.26],[50,0.31],[100,0.27]]; var n=cs.length;
    for(var i=0;i<n;i++){ var c=cs[i], notion=(c.v||0)*c.c; if(notion<=0)continue; var recency=0.30+0.70*(i/(n-1||1)); var upBias=c.c>=c.o?0.55:0.45; var entry=(c.h+c.l+c.c)/3;
      for(var t=0;t<tiers.length;t++){ var L=tiers[t][0], w=tiers[t][1]*recency*notion, lLiq=entry*(1-1/L), sLiq=entry*(1+1/L);
        if(lLiq<st.price) addModel(lLiq,'long', w*upBias, i); if(sLiq>st.price) addModel(sLiq,'short',w*(1-upBias), i); } } }
  function allBins(){ var m=new Map(), liveMax=0; st.bins.forEach(function(v){ var s=v.long+v.short; if(s>liveMax)liveMax=s; }); var modelMax=0; st.model.forEach(function(v){ var s=v.long+v.short; if(s>modelMax)modelMax=s; }); var boost=(liveMax>0&&modelMax>0)?(modelMax/liveMax*1.4):1; var last=(st.candles.length-1)||0;
    st.model.forEach(function(v,b){ m.set(b,{long:v.long,short:v.short,col:v.wsum>0?(v.tw/v.wsum):last}); }); st.bins.forEach(function(v,b){ var c=m.get(b)||{long:0,short:0,col:last}; c.long+=v.long*boost; c.short+=v.short*boost; m.set(b,c); }); return m; }
  function findOB(cs,cur){ var n=cs.length; if(n<8)return []; var s=0; for(var i=0;i<n;i++)s+=(cs[i].h-cs[i].l); var avg=s/n; if(!(avg>0))return []; var bulls=[],bears=[];
    for(var i=2;i<n-2;i++){ var a=cs[i],b=cs[i+1],bb=Math.abs(b.c-b.o); if(a.c<a.o&&b.c>b.o&&bb>avg*1.1&&b.c>a.h) bulls.push({type:'bull',top:a.h,bottom:a.l,idx:i}); if(a.c>a.o&&b.c<b.o&&bb>avg*1.1&&b.c<a.l) bears.push({type:'bear',top:a.h,bottom:a.l,idx:i}); }
    function fresh(ob){ for(var j=ob.idx+2;j<n;j++){ if(ob.type==='bull'&&cs[j].l<ob.bottom)return false; if(ob.type==='bear'&&cs[j].h>ob.top)return false; } return true; }
    var out=[]; bulls.filter(fresh).filter(function(o){return o.top<=cur;}).slice(-2).forEach(function(o){out.push(o);}); bears.filter(fresh).filter(function(o){return o.bottom>=cur;}).slice(-2).forEach(function(o){out.push(o);}); return out; }
  function api(sym){ return sym+'USDT'; }
  function tfMin(){ return {'1m':1,'5m':5,'15m':15,'1h':60,'4h':240,'12h':720,'1d':1440,'3d':4320}[st.tf]||15; }
  function loadKlines(){ return fetch('https://fapi.binance.com/fapi/v1/klines?symbol='+api(st.sym)+'&interval='+st.tf+'&limit=200').then(function(r){return r.json();}).then(function(a){ if(!Array.isArray(a))throw 0; st.candles=a.map(function(k){return {t:k[0],o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5]};}); var last=st.candles[st.candles.length-1]; st.price=last.c; var first24=st.candles[Math.max(0,st.candles.length-Math.round((24*60)/tfMin()))]; st.chg=first24?((last.c-first24.o)/first24.o*100):0; if(!st.binFixed)fixBin(); buildModelHeat(); }); }
  function loadTicker(){ return fetch('https://fapi.binance.com/fapi/v1/ticker/24hr?symbol='+api(st.sym)).then(function(r){return r.json();}).then(function(t){ if(t&&t.lastPrice){ st.price=+t.lastPrice; st.chg=+t.priceChangePercent; } }).catch(function(){}); }
  function loadOI(){ return fetch('https://fapi.binance.com/fapi/v1/openInterest?symbol='+api(st.sym)).then(function(r){return r.json();}).then(function(o){ if(o&&o.openInterest){ st.oiUsd=+o.openInterest*(st.price||1); } }).catch(function(){}); }
  function loadDeriv(){ var s=api(st.sym), F='https://fapi.binance.com/fapi/v1/', D='https://fapi.binance.com/futures/data/'; Promise.all([
      fetch(F+'premiumIndex?symbol='+s).then(function(r){return r.json();}).catch(function(){return null;}),
      fetch(D+'globalLongShortAccountRatio?symbol='+s+'&period=5m&limit=1').then(function(r){return r.json();}).catch(function(){return null;}),
      fetch(D+'topLongShortPositionRatio?symbol='+s+'&period=5m&limit=1').then(function(r){return r.json();}).catch(function(){return null;}),
      fetch(D+'openInterestHist?symbol='+s+'&period=5m&limit=2').then(function(r){return r.json();}).catch(function(){return null;})
    ]).then(function(r){ if(stopped)return; st.deriv={ fund:r[0], ls:(r[1]&&r[1][0]), top:(r[2]&&r[2][0]), oih:r[3] }; renderDeriv(); }); }
  function renderDeriv(){ var el=$('#lqDeriv'); if(!el)return; var d=st.deriv; if(!d){ el.innerHTML=''; return; }
    function chip(inner){ return '<div style="flex:1;min-width:150px;background:#0f151f;border:1px solid #222d3d;border-radius:12px;padding:9px 12px">'+inner+'</div>'; }
    function k(t){ return '<div style="color:#8b96a7;font-size:11px;font-weight:600;margin-bottom:5px">'+t+'</div>'; } var html='';
    if(d.ls){ var la=+d.ls.longAccount*100, sa=+d.ls.shortAccount*100; html+=chip(k('롱/숏 계정 비율')+'<div style="height:8px;border-radius:5px;overflow:hidden;display:flex;background:#f6465d"><span style="width:'+la.toFixed(1)+'%;background:#2ebd85"></span></div><div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800;margin-top:5px"><span style="color:#2ebd85">롱 '+la.toFixed(1)+'%</span><span style="color:#f6465d">숏 '+sa.toFixed(1)+'%</span></div>'); }
    if(d.top){ var tl=+d.top.longAccount*100, dom=tl>=50?'롱':'숏', domc=tl>=50?'#2ebd85':'#f6465d', domv=tl>=50?tl:100-tl; html+=chip(k('상위 트레이더 (스마트머니)')+'<div style="font-size:17px;font-weight:800;color:'+domc+'">'+dom+' '+domv.toFixed(1)+'% 우위</div><div style="font-size:11px;color:#5a6576;margin-top:2px">롱 '+tl.toFixed(1)+'% · 숏 '+(100-tl).toFixed(1)+'%</div>'); }
    if(d.fund&&d.fund.lastFundingRate!=null){ var fr=+d.fund.lastFundingRate*100, fc=fr>=0?'#2ebd85':'#f6465d'; var nt=d.fund.nextFundingTime?Math.max(0,d.fund.nextFundingTime-Date.now()):0, hh=Math.floor(nt/3600000), mm=Math.floor(nt%3600000/60000); html+=chip(k('펀딩비 (8시간)')+'<div style="font-size:17px;font-weight:800;color:'+fc+'">'+(fr>=0?'+':'')+fr.toFixed(4)+'%</div><div style="font-size:11px;color:#5a6576;margin-top:2px">'+(fr>=0?'롱→숏 지불':'숏→롱 지불')+' · 다음 '+hh+'h'+mm+'m</div>'); }
    if(d.oih&&d.oih.length>=2){ var a=+d.oih[0].sumOpenInterestValue, b=+d.oih[1].sumOpenInterestValue, ch=a>0?((b-a)/a*100):0, oc=ch>=0?'#2ebd85':'#f6465d'; html+=chip(k('미결제약정 OI 추이')+'<div style="font-size:17px;font-weight:800">'+fmtUsd(b)+'</div><div style="font-size:11px;font-weight:700;color:'+oc+';margin-top:2px">'+(ch>=0?'▲ +':'▼ ')+ch.toFixed(2)+'% (5m)</div>'); }
    el.innerHTML=html?('<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px">'+html+'</div>'):''; }
  function connectWS(){ if(st.ws){ try{st.ws.onclose=null;st.ws.close();}catch(e){} st.ws=null; } if(stopped)return; var stream=api(st.sym).toLowerCase()+'@forceOrder', ws; try{ ws=new WebSocket('wss://fstream.binance.com/market/ws/'+stream); }catch(e){ return; } st.ws=ws;
    ws.onopen=function(){ var lt=$('#lqLiveTxt'); if(lt)lt.textContent='Binance 선물 실시간 연결됨'; };
    ws.onclose=function(){ if(!stopped&&st.ws===ws){ var lt=$('#lqLiveTxt'); if(lt)lt.textContent='재연결 중…'; setTimeout(function(){ if(!stopped&&st.ws===ws)connectWS(); },2500); } };
    ws.onmessage=function(ev){ var m; try{ m=JSON.parse(ev.data); }catch(e){ return; } var o=m.o||m; if(!o||!o.p)return; ingest(+o.p, +(o.q||o.l||0), (o.S==='SELL')?'long':'short'); }; }
  function ingest(p,q,side){ if(!p||!q)return; var usd=p*q, b=binOf(p), cur=st.bins.get(b)||{long:0,short:0}; cur[side]+=usd; st.bins.set(b,cur); st.tot+=usd; st.cnt++; if(usd>=50000){ st.feed.unshift({side:side,p:p,usd:usd,t:Date.now()}); if(st.feed.length>60)st.feed.pop(); renderFeed(); } dirty=true; }
  function renderFeed(){ var el=$('#lqFeed'); if(!el)return; el.innerHTML=st.feed.map(function(f){ var cls=f.side==='long'?'long':'short', lab=f.side==='long'?'롱 청산':'숏 청산'; return '<div class="frow"><span class="side '+cls+'">'+lab+'</span><span class="px">'+fmtPx(f.p)+'</span><span class="amt" style="color:'+(f.side==='long'?'#f6465d':'#2ebd85')+'">'+fmtUsd(f.usd)+'</span></div>'; }).join('')||'<div style="color:#5a6576;font-size:12px;padding:10px 2px">청산 대기 중… 큰 청산이 발생하면 여기 표시됩니다.</div>'; }
  function topLevels(){ var longs=[],shorts=[], HB=allBins(); HB.forEach(function(v,b){ if(v.long>0)longs.push([b,v.long]); if(v.short>0)shorts.push([b,v.short]); }); longs.sort(function(a,b){return b[1]-a[1];}); shorts.sort(function(a,b){return b[1]-a[1];}); return {longs:longs,shorts:shorts}; }
  function usdScale(){ var tot=0; st.model.forEach(function(v){ tot+=v.long+v.short; }); return (st.oiUsd>0&&tot>0)?(st.oiUsd/tot):0; }
  function amtLabel(w){ var s=usdScale(); if(s>0){ var u=w*s; return '추정 '+fmtUsd(u)+' · 약 '+fmtKrw(u)+'원'; } return '유동성 집중'; }
  function renderStats(){ if(stopped)return; var t=topLevels(), sT=t.shorts[0], lT=t.longs[0]; var g=function(id){return $('#'+id);}; if(g('lqStShort'))g('lqStShort').textContent=sT?fmtPx(binPx(sT[0])):'—'; if(g('lqStShortAmt'))g('lqStShortAmt').textContent=sT?amtLabel(sT[1]):'가격이 오르면 청산'; if(g('lqStLong'))g('lqStLong').textContent=lT?fmtPx(binPx(lT[0])):'—'; if(g('lqStLongAmt'))g('lqStLongAmt').textContent=lT?amtLabel(lT[1]):'가격이 내리면 청산'; if(g('lqStPx'))g('lqStPx').textContent=fmtPx(st.price); var chg=st.chg||0; if(g('lqStChg'))g('lqStChg').innerHTML='<span style="color:'+(chg>=0?'#2ebd85':'#f6465d')+'">'+(chg>=0?'▲ +':'▼ ')+chg.toFixed(2)+'% 24h</span>'; if(g('lqStTot'))g('lqStTot').textContent=st.oiUsd>0?fmtUsd(st.oiUsd):'—'; if(g('lqStCnt'))g('lqStCnt').textContent='실측 청산 '+st.cnt.toLocaleString()+'건 · '+fmtUsd(st.tot); }
  function visRange(){ var N=st.candles.length; if(!N)return {i0:0,i1:0,N:0}; var vn=st.visN>0?Math.min(st.visN,N):N; if(vn<8)vn=Math.min(8,N); var i1=N-st.pan; if(i1>N)i1=N; if(i1<vn)i1=vn; var i0=i1-vn; if(i0<0){i0=0;i1=Math.min(N,vn);} return {i0:i0,i1:i1,N:N}; }
  function computeSBS(){ var cs=st.candles, n=cs.length, out=[]; if(n<6)return out; var s=0; for(var i=0;i<n;i++)s+=(cs[i].h-cs[i].l); var avg=s/n; if(!(avg>0))return out;
    for(var i=2;i<n-1;i++){ var a=cs[i-1], b=cs[i], body=Math.abs(b.c-b.o), vol=b.v*b.c; var vs=0,c=0; for(var j=Math.max(0,i-10);j<i;j++){vs+=cs[j].v*cs[j].c;c++;} var vavg=c?vs/c:vol; var strongVol=vol>vavg*1.4, bigBody=body>avg*0.85;
      if(a.c<a.o && b.c>b.o && b.c>a.o && bigBody && strongVol) out.push({i:i,type:'buy',p:b.l}); else if(a.c>a.o && b.c<b.o && b.c<a.o && bigBody && strongVol) out.push({i:i,type:'sell',p:b.h}); } return out; }
  function zoomBy(f,anchor){ var N=st.candles.length; if(!N)return; var cur=st.visN>0?st.visN:N; var nv=Math.round(cur*f); nv=Math.max(12,Math.min(N,nv)); st.visN=(nv>=N)?0:nv; if(st.visN===0)st.pan=0; else { var maxPan=N-st.visN; if(st.pan>maxPan)st.pan=maxPan; if(st.pan<0)st.pan=0; } dirty=true; }
  var cv,ctx,DPR=Math.min(2,window.devicePixelRatio||1),W=0,H=0,PADR=76,PADL=8,PADT=14,PADB=26;
  function resize(){ if(!cv)return; var r=cv.getBoundingClientRect(); if(r.width<20)return; W=r.width; H=r.height; cv.width=W*DPR; cv.height=H*DPR; ctx.setTransform(DPR,0,0,DPR,0,0); dirty=true; }
  function hoverAt(clientX){ var r=cv.getBoundingClientRect(), mx=clientX-r.left; var vr=visRange(); if(!vr.N)return; var vn=vr.i1-vr.i0; var cl=PADL, cr=W-PADR, bw=(cr-cl)/vn, k=Math.floor((mx-cl)/bw), idx=vr.i0+k; st.hover=(k>=0&&k<vn)?idx:null; dirty=true; }
  function draw(){ if(stopped)return; if(!dirty){ requestAnimationFrame(draw); return; } dirty=false; ctx.clearRect(0,0,W,H); var cs=st.candles; if(!cs.length){ requestAnimationFrame(draw); return; }
    var vr=visRange(), i0=vr.i0, i1=vr.i1, vn=i1-i0; if(vn<1){ requestAnimationFrame(draw); return; }
    var lo=Infinity,hi=-Infinity; for(var i=i0;i<i1;i++){ if(cs[i].l<lo)lo=cs[i].l; if(cs[i].h>hi)hi=cs[i].h; } var pad=(hi-lo)*0.08; lo-=pad; hi+=pad; if(st.price&&st.pan===0){ lo=Math.min(lo,st.price*0.985); hi=Math.max(hi,st.price*1.015); }
    var cl=PADL, cr=W-PADR, cw=cr-cl, ct=PADT, cb=H-PADB, ch=cb-ct; function y(p){ return ct+(hi-p)/(hi-lo)*ch; } var bw=cw/vn; function xIdx(i){ return cl+(i-i0)*bw+bw/2; }
    var HB=allBins(), maxV=0; HB.forEach(function(v){ var s=v.long+v.short; if(s>maxV)maxV=s; }); var thr=Math.max(0.02,st.thresh||0);
    if(maxV>0){ var hpx=Math.max(1.2,ch/((hi-lo)/st.binUsd)); HB.forEach(function(v,b){ var p=binPx(b); if(p<lo||p>hi)return; var sum=v.long+v.short; if(sum<=0)return; var ratio=sum/maxV; if(ratio<thr)return; var yy=y(p), inten=Math.pow(ratio,0.95), a=Math.min(0.95,0.015+inten*1.05); var R,G,B; if(ratio>=0.8){ R=224; G=Math.round(150+18*((ratio-0.8)/0.2)); B=62; } else if(ratio>=0.6){ R=150; G=150; B=120; } else { R=Math.round(24+74*inten); G=Math.round(40+86*inten); B=Math.round(150+95*inten); } var col=(v.col!=null)?v.col:(i1-1), xStart=cl+((col-i0)/((vn-1)||1))*cw; if(xStart<cl)xStart=cl; if(xStart>cr-3)xStart=cr-3; ctx.fillStyle='rgba('+R+','+G+','+B+','+a.toFixed(3)+')'; ctx.fillRect(xStart,yy-hpx/2,cr-xStart,hpx*0.9); if(inten>0.16){ var edge=v.long>=v.short?'246,70,93':'46,189,133', ew=Math.min(cw*0.42,cw*inten*0.5); ctx.fillStyle='rgba('+edge+','+(0.3+inten*0.55).toFixed(3)+')'; ctx.fillRect(cr-ew,yy-hpx/2,ew,Math.max(1,hpx*0.6)); } }); }
    var vp={}, vpMax=0, pocBin=null; for(var i=i0;i<i1;i++){ var c3=cs[i], q3=c3.v*c3.c; if(q3<=0)continue; var b0=binOf(c3.l), b1b=binOf(c3.h), span=Math.max(1,b1b-b0+1), per=q3/span; for(var pb=b0;pb<=b1b;pb++){ vp[pb]=(vp[pb]||0)+per; if(vp[pb]>vpMax){vpMax=vp[pb];pocBin=pb;} } }
    if(vpMax>0){ var hpx2=Math.max(1.2,ch/((hi-lo)/st.binUsd)), vpW=cw*0.14; for(var pk in vp){ var pp=binPx(+pk); if(pp<lo||pp>hi)continue; var yy2=y(pp), w2=vp[pk]/vpMax*vpW; ctx.fillStyle='rgba(190,205,225,0.09)'; ctx.fillRect(cl,yy2-hpx2/2,w2,hpx2*0.9); } if(pocBin!=null){ var pocP=binPx(pocBin); if(pocP>=lo&&pocP<=hi){ var yy3=y(pocP); ctx.strokeStyle='rgba(190,205,225,0.35)'; ctx.setLineDash([2,4]); ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(cl,yy3); ctx.lineTo(cl+vpW,yy3); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle='rgba(190,205,225,0.6)'; ctx.font='9px sans-serif'; ctx.textAlign='left'; ctx.fillText('POC 매물대',cl+vpW+3,yy3+3); ctx.textAlign='start'; } } }
    if(st.price){ var levs=[[100,'100x'],[50,'50x'],[25,'25x'],[10,'10x']]; ctx.save(); ctx.setLineDash([4,4]); ctx.font='10px sans-serif'; levs.forEach(function(L){ var frac=1/L[0]; [['short',st.price*(1+frac),'46,189,133'],['long',st.price*(1-frac),'246,70,93']].forEach(function(d){ var pp=d[1]; if(pp<lo||pp>hi)return; var yy=y(pp); ctx.strokeStyle='rgba('+d[2]+',0.22)'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(cl,yy); ctx.lineTo(cr,yy); ctx.stroke(); ctx.fillStyle='rgba('+d[2]+',0.7)'; ctx.fillText(L[1],cl+4,yy-2); }); }); ctx.restore(); }
    var volH=ch*0.22, maxVol=0; for(var iv=i0;iv<i1;iv++){ var q=cs[iv].v*cs[iv].c; if(q>maxVol)maxVol=q; } if(maxVol>0){ var vw=Math.max(1.5,bw*0.9); for(var iv2=i0;iv2<i1;iv2++){ var c2=cs[iv2], q2=c2.v*c2.c, bh=Math.max(0.6,q2/maxVol*volH), x2=xIdx(iv2); ctx.fillStyle=(c2.c>=c2.o)?'rgba(46,189,133,0.42)':'rgba(246,70,93,0.42)'; ctx.fillRect(x2-vw/2, cb-bh, vw, bh); } }
    var obs=findOB(cs, st.price); obs.forEach(function(ob){ if(ob.idx>=i1)return; var yt=y(ob.top), ybt=y(ob.bottom); if(ob.top<lo||ob.bottom>hi)return; var ox=Math.max(cl,xIdx(ob.idx)-bw/2), rgb=ob.type==='bull'?'46,189,133':'246,70,93'; ctx.fillStyle='rgba('+rgb+',0.20)'; ctx.fillRect(ox,yt,cr-ox,ybt-yt); ctx.strokeStyle='rgba('+rgb+',0.95)'; ctx.lineWidth=1.8; ctx.setLineDash([5,3]); ctx.strokeRect(ox,yt,cr-ox,ybt-yt); ctx.setLineDash([]); var lb=(ob.type==='bull'?'🟩 OB 지지':'🟥 OB 저항'); ctx.font='800 11px sans-serif'; var lw=ctx.measureText(lb).width+8; ctx.fillStyle='rgba('+rgb+',0.92)'; ctx.fillRect(ox,yt,lw,15); ctx.fillStyle='#0b0f16'; ctx.textAlign='left'; ctx.fillText(lb,ox+4,yt+11); ctx.textAlign='start'; });
    for(var i2=i0;i2<i1;i2++){ var c=cs[i2], x=xIdx(i2), up=c.c>=c.o, col2=up?'#2ebd85':'#f6465d'; ctx.strokeStyle=col2; ctx.fillStyle=col2; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(x,y(c.h)); ctx.lineTo(x,y(c.l)); ctx.stroke(); var bodyW=Math.max(1,bw*0.62), yo=y(c.o), yc=y(c.c); ctx.fillRect(x-bodyW/2,Math.min(yo,yc),bodyW,Math.max(1,Math.abs(yc-yo))); }
    if(st.sbs){ var mk=computeSBS(); ctx.font='800 12px sans-serif'; ctx.textAlign='center'; mk.forEach(function(m){ if(m.i<i0||m.i>=i1)return; var x=xIdx(m.i); if(m.type==='buy'){ var yy=y(cs[m.i].l)+13; ctx.fillStyle='#2ebd85'; ctx.fillText('▲',x,yy); } else { var yy2=y(cs[m.i].h)-6; ctx.fillStyle='#f6465d'; ctx.fillText('▼',x,yy2); } }); ctx.textAlign='start'; }
    if(st.price){ var yp=y(st.price); if(st.price>=lo&&st.price<=hi){ ctx.strokeStyle='rgba(46,189,133,0.95)'; ctx.setLineDash([2,3]); ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(cl,yp); ctx.lineTo(cr,yp); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle='#2ebd85'; ctx.fillRect(cr,yp-9,PADR,18); ctx.fillStyle='#04120c'; ctx.font='700 11px sans-serif'; ctx.textAlign='left'; ctx.fillText(fmtPx(st.price),cr+5,yp+4); ctx.textAlign='start'; } }
    var t=topLevels(), NEAR=0.015, nearHit=false, pulse=0.4+0.6*Math.abs(Math.sin(Date.now()/350)); [[t.shorts[0],'46,189,133','숏'],[t.longs[0],'246,70,93','롱']].forEach(function(d){ if(!d[0])return; var p=binPx(d[0][0]); if(p<lo||p>hi)return; var yy=y(p); var dist=st.price?Math.abs(p-st.price)/st.price:9, near=dist<=NEAR; if(near){ nearHit=true; ctx.strokeStyle='rgba('+d[1]+','+(0.35+pulse*0.6).toFixed(2)+')'; ctx.lineWidth=2; ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(cl,yy); ctx.lineTo(cr,yy); ctx.stroke(); } ctx.fillStyle='rgba('+d[1]+',0.98)'; ctx.font='700 10.5px sans-serif'; var sc=usdScale(), label=(near?'⚠ ':'◀ ')+d[2]+' 청산벽'+(sc>0?(' 추정 '+fmtUsd(d[0][1]*sc)):'')+(near?' 근접 '+(dist*100).toFixed(2)+'%':''); ctx.textAlign='right'; ctx.fillText(label,cr-6,yy-3); ctx.textAlign='start'; }); if(nearHit)dirty=true;
    ctx.fillStyle='#5a6576'; ctx.font='10px sans-serif'; ctx.textAlign='left'; for(var g=0;g<=5;g++){ var pp2=hi-(hi-lo)*g/5, yy4=ct+ch*g/5; ctx.strokeStyle='rgba(33,42,56,0.5)'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(cl,yy4); ctx.lineTo(cr,yy4); ctx.stroke(); ctx.fillStyle='#5a6576'; ctx.fillText(fmtPx(pp2),cr+5,yy4+3); }
    ctx.textAlign='center'; var step=Math.max(1,Math.ceil(vn/7)); for(var kk=i0;kk<i1;kk+=step){ var dd=new Date(cs[kk].t), xk=xIdx(kk), big=tfMin()>=1440; var lab=(dd.getMonth()+1)+'/'+dd.getDate()+(big?'':(' '+('0'+dd.getHours()).slice(-2)+':'+('0'+dd.getMinutes()).slice(-2))); ctx.fillStyle='#5a6576'; ctx.fillText(lab,xk,H-9); } ctx.textAlign='start';
    if(st.hover!=null && st.hover>=i0 && st.hover<i1){ var hc=cs[st.hover], hx=xIdx(st.hover), hup=hc.c>=hc.o, dcol=hup?'#2ebd85':'#f6465d'; ctx.strokeStyle='rgba(90,120,240,0.6)'; ctx.setLineDash([3,3]); ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(hx,ct); ctx.lineTo(hx,cb); ctx.stroke(); ctx.setLineDash([]); var hd=new Date(hc.t), ds=(hd.getMonth()+1)+'/'+hd.getDate()+' '+('0'+hd.getHours()).slice(-2)+':'+('0'+hd.getMinutes()).slice(-2); var q4=hc.v*hc.c, chg2=((hc.c-hc.o)/hc.o*100), vol=hc.v; var rows=[['시간',ds,'#c9d3e0'],['시가',fmtPx(hc.o),'#8b96a7'],['고가',fmtPx(hc.h),'#2ebd85'],['저가',fmtPx(hc.l),'#f6465d'],['종가',fmtPx(hc.c)+' ('+(chg2>=0?'+':'')+chg2.toFixed(2)+'%)',dcol],['거래량',vol.toLocaleString('en-US',{maximumFractionDigits:0})+' '+st.sym,'#c9d3e0'],['거래대금',fmtUsd(q4)+' · '+fmtKrw(q4)+'원','#6f8bff']]; ctx.font='11px sans-serif'; var bw2=196, bh2=rows.length*16+10, bx=hx+12; if(bx+bw2>cr)bx=hx-12-bw2; if(bx<cl)bx=cl+4; var by=ct+6; ctx.fillStyle='rgba(9,13,20,0.95)'; ctx.fillRect(bx,by,bw2,bh2); ctx.strokeStyle='rgba(90,120,240,0.5)'; ctx.lineWidth=1; ctx.strokeRect(bx,by,bw2,bh2); rows.forEach(function(l,li){ var ly=by+17+li*16; ctx.textAlign='left'; ctx.fillStyle='#5a6576'; ctx.fillText(l[0],bx+9,ly); ctx.textAlign='right'; ctx.fillStyle=l[2]; ctx.fillText(l[1],bx+bw2-9,ly); }); ctx.textAlign='start'; }
    requestAnimationFrame(draw); }
  function buildPills(){ var sp=$('#lqSyms'), tp=$('#lqTfs'); if(sp){ sp.innerHTML=SYMS.map(function(s){return '<button class="lqpill'+(s===st.sym?' on':'')+'" data-s="'+s+'">'+s+'</button>';}).join(''); sp.querySelectorAll('.lqpill').forEach(function(b){ b.onclick=function(){ switchSym(b.dataset.s); }; }); } if(tp){ tp.innerHTML=TFS.map(function(t){return '<button class="lqpill'+(t[0]===st.tf?' on':'')+'" data-t="'+t[0]+'">'+t[1]+'</button>';}).join(''); tp.querySelectorAll('.lqpill').forEach(function(b){ b.onclick=function(){ switchTf(b.dataset.t); }; }); } }
  function switchSym(s){ if(s===st.sym)return; st.sym=s; st.binFixed=false; st.bins=new Map(); st.model=new Map(); st.oiUsd=0; st.tot=0; st.cnt=0; st.feed=[]; st.candles=[]; st.deriv=null; st.visN=0; st.pan=0; buildPills(); var lg=$('#lqLgSym'); if(lg)lg.textContent=s; renderFeed(); renderDeriv(); loadKlines().then(function(){ return loadOI(); }).then(renderStats).catch(function(){}); connectWS(); loadDeriv(); dirty=true; }
  function switchTf(t){ if(t===st.tf)return; st.tf=t; st.binFixed=false; st.bins=new Map(); st.visN=0; st.pan=0; buildPills(); var lg=$('#lqLgTf'); if(lg)lg.textContent=(TFS.filter(function(x){return x[0]===t;})[0]||['','15분'])[1]; loadKlines().then(function(){dirty=true;}).catch(function(){}); }
  function searchCoin(raw){ var inp=$('#lqSearch'), s=(raw||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').replace(/USDT$/,''); if(!s)return; if(inp)inp.placeholder='🔍 '+s+' 확인 중…'; fetch('https://fapi.binance.com/fapi/v1/ticker/price?symbol='+s+'USDT').then(function(r){return r.json();}).then(function(j){ if(j&&j.price){ if(SYMS.indexOf(s)<0){ SYMS.unshift(s); if(SYMS.length>9)SYMS.pop(); } switchSym(s); if(inp){ inp.value=''; inp.placeholder='🔍 코인 검색 (예: ADA·1000PEPE·SUI)'; } } else { if(inp)inp.placeholder='❌ 없는 심볼: '+s; } }).catch(function(){ if(inp)inp.placeholder='❌ 검색 실패 · 다시'; }); }
  function start(){ cv=$('#lqChart'); if(!cv)return; ctx=cv.getContext('2d'); var lg=$('#lqLgSym'); if(lg)lg.textContent=st.sym; cv.style.cursor='grab';
    var drag=null; function bwNow(){ var vn=st.visN>0?st.visN:(st.candles.length||1); return (W-PADR-PADL)/(vn||1); }
    function panBy(dx,pan0){ var N=st.candles.length; var vn=st.visN>0?st.visN:N; var steps=Math.round(dx/(bwNow()||1)); var maxPan=Math.max(0,N-vn); var np=pan0+steps; if(np<0)np=0; if(np>maxPan)np=maxPan; if(np!==st.pan){ st.pan=np; dirty=true; } }
    cv.addEventListener('wheel',function(e){ e.preventDefault(); zoomBy(e.deltaY>0?1.12:0.89); },{passive:false});
    cv.addEventListener('mousedown',function(e){ drag={x:e.clientX,pan0:st.pan,moved:false}; cv.style.cursor='grabbing'; });
    window.addEventListener('mouseup',function(){ if(drag){ drag=null; if(cv)cv.style.cursor='grab'; } });
    cv.addEventListener('mousemove',function(e){ if(drag){ var dx=e.clientX-drag.x; if(Math.abs(dx)>2)drag.moved=true; panBy(dx,drag.pan0); st.hover=null; } else { hoverAt(e.clientX); } });
    cv.addEventListener('mouseleave',function(){ st.hover=null; dirty=true; });
    cv.addEventListener('touchstart',function(e){ if(e.touches[0]){ drag={x:e.touches[0].clientX,pan0:st.pan,moved:false}; hoverAt(e.touches[0].clientX); } },{passive:true});
    cv.addEventListener('touchmove',function(e){ if(!e.touches[0])return; if(drag){ var dx=e.touches[0].clientX-drag.x; if(Math.abs(dx)>3){ drag.moved=true; panBy(dx,drag.pan0); st.hover=null; } else hoverAt(e.touches[0].clientX); } },{passive:true});
    cv.addEventListener('touchend',function(){ drag=null; },{passive:true});
    var zin=$('#lqZin'); if(zin)zin.onclick=function(){ zoomBy(0.7); }; var zout=$('#lqZout'); if(zout)zout.onclick=function(){ zoomBy(1.4); }; var zrst=$('#lqZrst'); if(zrst)zrst.onclick=function(){ st.visN=0; st.pan=0; dirty=true; };
    var thr=$('#lqThresh'); if(thr)thr.oninput=function(){ st.thresh=+thr.value; var tv=$('#lqThreshV'); if(tv)tv.textContent=(+thr.value).toFixed(2); dirty=true; };
    var sbsC=$('#lqSbs'); if(sbsC)sbsC.onchange=function(){ st.sbs=sbsC.checked; dirty=true; };
    var inp=$('#lqSearch'); if(inp)inp.addEventListener('keydown',function(e){ if(e.key==='Enter'){ e.preventDefault(); searchCoin(inp.value); } });
    buildPills(); renderFeed(); resize(); [60,200,500,1200,2500].forEach(function(ms){ timers.push(setTimeout(resize,ms)); });
    loadKlines().then(function(){ dirty=true; return loadOI(); }).then(function(){ renderStats(); }).catch(function(){ var lt=$('#lqLiveTxt'); if(lt)lt.textContent='캔들 로드 실패(잠시 후 재시도)'; });
    connectWS(); loadDeriv(); requestAnimationFrame(draw);
    timers.push(setInterval(function(){ loadTicker().then(function(){ dirty=true; }); },5000));
    timers.push(setInterval(function(){ loadKlines().then(function(){ return loadOI(); }).then(function(){dirty=true;}).catch(function(){}); },30000));
    timers.push(setInterval(loadDeriv,30000)); timers.push(setInterval(renderStats,1000)); }
  function stop(){ stopped=true; if(st.ws){ try{st.ws.onclose=null;st.ws.close();}catch(e){} st.ws=null; } timers.forEach(function(t){ clearTimeout(t); clearInterval(t); }); timers=[]; }
  window.addEventListener('resize',resize);
  return { start:start, stop:stop };
}
async function loadCoinMarket(){
  var el=$('#coinMarket'); if(!el)return; var h='';
  try{ var fg=await fetch('https://api.alternative.me/fng/?limit=1').then(r=>r.json()); var v=+fg.data[0].value, kc={'Extreme Fear':'극단적 공포','Fear':'공포','Neutral':'중립','Greed':'탐욕','Extreme Greed':'극단적 탐욕'}[fg.data[0].value_classification]||fg.data[0].value_classification;
    h+='<div style="display:flex;align-items:baseline;gap:10px"><span style="font-size:34px;font-weight:800;color:var(--gold)">'+v+'</span><span style="font-weight:800">'+kc+'</span></div><div style="height:9px;border-radius:5px;background:linear-gradient(90deg,#f6465d,#e0a83e,#16b364);position:relative;margin:10px 0"><i style="position:absolute;left:'+v+'%;top:-3px;width:4px;height:15px;background:var(--ink);border-radius:2px;transform:translateX(-2px)"></i></div><div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--faint)"><span>0 극단공포</span><span>50</span><span>100 극단탐욕</span></div>';
  }catch(e){}
  try{ var g=await fetch('https://api.coingecko.com/api/v3/global').then(r=>r.json()); var d=g.data, mc=d.total_market_cap.usd, ch=d.market_cap_change_percentage_24h_usd;
    h+='<div style="margin-top:16px;border-top:1px solid var(--line2);padding-top:12px">'
      +'<div style="display:flex;justify-content:space-between;padding:5px 0"><span style="color:var(--sub)">전체 시가총액</span><b>$'+fmtBig(mc)+' <span style="color:'+cCol(ch)+'">'+(ch>=0?'+':'')+ch.toFixed(2)+'%</span></b></div>'
      +'<div style="display:flex;justify-content:space-between;padding:5px 0"><span style="color:var(--sub)">BTC 도미넌스</span><b>'+d.market_cap_percentage.btc.toFixed(1)+'%</b></div>'
      +'<div style="display:flex;justify-content:space-between;padding:5px 0"><span style="color:var(--sub)">ETH 도미넌스</span><b>'+d.market_cap_percentage.eth.toFixed(1)+'%</b></div></div>';
  }catch(e){}
  el.innerHTML=h||'<div style="color:var(--faint);font-size:12px">시장 데이터를 불러오지 못했어요</div>';
}
/* 코인 상세 — VANTOR 네이티브(주식 상세와 동일 디자인). Binance 실데이터 + drawStockChart 재사용 */
var _coinCur=null;
async function openCoin(sym){
  sym=(sym||'BTC').toUpperCase().replace(/USDT$/,''); _coinCur=sym;
  var host=$('#coinHost'), body=$('#coinBody'); if(!host)return;
  host.style.display='block'; if(body)body.style.display='none'; var _cs=$('#coinSection'); if(_cs)_cs.style.display='none'; if(typeof stopLiq==='function')stopLiq(); if(typeof stopFlow==='function')stopFlow(); window.scrollTo({top:0,behavior:'smooth'});
  host.innerHTML='<button class="more" onclick="closeCoin()" style="background:none;border:none;font-family:inherit;padding:0;margin-bottom:10px;cursor:pointer">◀ 코인 목록</button><div style="padding:30px;color:var(--faint)">'+esc(sym)+' 불러오는 중…</div>';
  var s=sym+'USDT', F='https://fapi.binance.com/fapi/v1/', D='https://fapi.binance.com/futures/data/';
  var TF=window._coinTF||'1h'; window._coinTF=TF;
  var TFLIM={'1m':500,'5m':500,'15m':500,'30m':500,'1h':500,'4h':500,'1d':500};
  var TFLAB={'1m':'1분','5m':'5분','15m':'15분','30m':'30분','1h':'1시간','4h':'4시간','1d':'1일'};
  if(!window._coinLineOn){ try{window._coinLineOn=JSON.parse(localStorage.getItem('coinLines'))||null;}catch(e){} if(!window._coinLineOn)window._coinLineOn={sr:true,ch:true,tr:true,fib:true,poc:true,ma:true,ob:true,fvg:false,bos:false,liq:false,kz:false,pd:false,ote:false,sweep:false}; }
  if(window._chartType===undefined){ try{window._chartType=localStorage.getItem('coinChartType')||'candle';}catch(e){window._chartType='candle';} }
  if(window._chartLog===undefined){ try{window._chartLog=(localStorage.getItem('coinChartLog')==='1');}catch(e){window._chartLog=false;} }
  try{
    var res=await Promise.all([
      fetch(F+'ticker/24hr?symbol='+s).then(function(r){return r.json();}).catch(function(){return null;}),
      _coinIdxKlines(s,TF,(TFLIM[TF]||120)),
      fetch(F+'premiumIndex?symbol='+s).then(function(r){return r.json();}).catch(function(){return null;}),
      fetch(F+'openInterest?symbol='+s).then(function(r){return r.json();}).catch(function(){return null;}),
      fetch(D+'globalLongShortAccountRatio?symbol='+s+'&period=5m&limit=1').then(function(r){return r.json();}).catch(function(){return null;})
    ]);
    if(_coinCur!==sym)return; // 그새 다른 코인 선택
    var tk=res[0], kl=res[1], fund=res[2], oi=res[3], ls=res[4];
    if(!tk||!tk.lastPrice){ host.innerHTML='<button class="more" onclick="closeCoin()" style="background:none;border:none;font-family:inherit;cursor:pointer">◀ 코인 목록</button><div style="padding:24px;color:var(--down)">'+esc(sym)+' 데이터를 불러오지 못했어요</div>'; return; }
    var px=+tk.lastPrice, ch=+tk.priceChangePercent, hi=+tk.highPrice, lo=+tk.lowPrice, qv=+tk.quoteVolume;
    var candles=Array.isArray(kl)?kl.map(function(k){return [k[0],+k[1],+k[2],+k[3],+k[4],+k[5]];}):[];
    var r={c:sym,n:sym,mk:'COIN',ccy:'USD',px:(kl&&kl._idx&&candles.length)?candles[candles.length-1][4]:px,ch:ch,hi:hi,lo:lo,_candles:candles,_idx:!!(kl&&kl._idx)}; window._coinR=r;
    var fr=(fund&&fund.lastFundingRate!=null)?(+fund.lastFundingRate*100):null;
    var oiUsd=(oi&&oi.openInterest)?(+oi.openInterest*px):null;
    var la=(ls&&ls[0])?(+ls[0].longAccount*100):null;
    var rp=Math.max(0,Math.min(100,Math.round((px-lo)/((hi-lo)||1)*100)));
    var summaryBox='<div class="sect">📊 24H 시세 요약</div><div class="lqcard" style="margin-top:0">'
      +'<div class="kv"><span class="muted">24h 레인지 위치</span><span class="num"><span class="bar"><i style="left:'+rp+'%"></i></span> '+rp+'%</span></div>'
      +'<div class="kv"><span class="muted">매수세 (호가)</span><span class="num" id="cBpTxt"><span class="muted">로딩…</span></span></div>'
      +'<div class="kv"><span class="muted">저항 (돌파목표)</span><span class="num" style="font-weight:700">'+coinPx(hi)+'</span></div>'
      +'<div class="kv"><span class="muted">지지</span><span class="num" style="font-weight:700">'+coinPx(lo)+'</span></div>'
      +'<p class="rsub" id="cRangeNote">레인지 '+rp+'%'+(rp>=85?' (고점권·추격 롱 손익비 불리)':rp<=25?' (저점권)':'')+' · 펀딩 '+(fr==null?'—':((fr>=0?'+':'')+fr.toFixed(4)+'%'))+'.</p></div>';
    var tfRow='<div class="tfrow" id="cTfRow" style="display:flex;gap:5px;flex-wrap:wrap;margin:12px 0 7px">'+['1m','5m','15m','30m','1h','4h','1d'].map(function(t){return '<button class="tf'+(t===TF?' on':'')+'" onclick="setCoinTF(\''+t+'\')">'+TFLAB[t]+'</button>';}).join('')+'<button class="tf" onclick="openChartFs()" title="차트 크게 보기" style="margin-left:auto">⛶ 확대</button></div>';
    var LK=[['sr','지지/저항','#2ebd85'],['ch','채널','#4a9eff'],['tr','추세선','#e0a83e'],['fib','피보','#a06bff'],['poc','매물대','#ff9800'],['ma','이평','#f5a623'],['ob','오더블럭','#22a374'],['fvg','FVG','#26c6da'],['bos','BOS/CHoCH','#ec40a6'],['liq','유동성','#ffa726'],['kz','킬존','#7e57c2'],['pd','프리미엄/디스카운트','#a0aabe'],['ote','OTE','#e0b552'],['sweep','유동성 스윕','#ff5db1']];
    var mobTools='<button class="tf mob-tools-btn" style="margin:0 0 8px" onclick="var w=this.parentNode;w.classList.toggle(\'mob-tools-open\');this.textContent=w.classList.contains(\'mob-tools-open\')?\'✏️ 선·그림 도구 접기\':\'✏️ 선·그림 도구 펼치기\'">✏️ 선·그림 도구 펼치기</button>';
    var legend='<div class="clegend">'+'<span class="muted" style="font-weight:700;font-size:11px;align-self:center">선 표시 ›</span>'+LK.map(function(k){var on=window._coinLineOn[k[0]]!==false;return '<span class="lgd'+(on?'':' off')+'" onclick="toggleCoinLine(\''+k[0]+'\')"><i style="background:'+k[2]+'"></i>'+k[1]+'</span>';}).join('')+'</div>';
    var drawbar='<div class="drawbar" style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin:2px 0 6px"><span class="muted" style="font-weight:700;font-size:11px">✏️ 그림 ›</span>'+[['move','🖱 이동'],['trend','／ 추세선'],['hline','― 수평선'],['box','▭ 박스']].map(function(t){return '<button class="tf drawbtn'+(t[0]==='move'?' on':'')+'" data-tool="'+t[0]+'" onclick="setDrawTool(\''+t[0]+'\')" style="padding:4px 10px;font-size:12px">'+t[1]+'</button>';}).join('')+'<button class="tf" onclick="undoDraw()" style="padding:4px 10px;font-size:12px">↩ 취소</button><button class="tf" onclick="clearDraws()" style="padding:4px 10px;font-size:12px">🗑 전체</button></div>';
    var typebar='<div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin:0 0 10px"><span class="muted" style="font-weight:700;font-size:11px">차트 ›</span>'+[['candle','캔들'],['heikin','하이킨아시'],['line','라인']].map(function(t){return '<button class="tf ctypebtn'+((window._chartType||'candle')===t[0]?' on':'')+'" data-ct="'+t[0]+'" onclick="setChartType(\''+t[0]+'\')" style="padding:4px 10px;font-size:12px">'+t[1]+'</button>';}).join('')+'<button class="tf'+(window._chartLog?' on':'')+'" id="ctLogBtn" onclick="toggleChartLog()" style="padding:4px 10px;font-size:12px" title="로그 스케일">log</button><button class="tf" onclick="replayStart()" style="padding:4px 10px;font-size:12px" title="과거 한 봉씩 재생">🎬 리플레이</button></div><div id="replayCtl"></div>';
    var alertBox='<div class="lqcard" style="margin-top:12px"><div class="lqh">🔔 가격 알림</div><div class="alrow"><select id="cAlDir"><option value="above">이상</option><option value="below">이하</option></select><input id="cAlPrice" type="number" inputmode="decimal" placeholder="목표 가격"><button class="tf" onclick="addCoinAlert()">＋ 추가</button></div><div id="cAlList" style="margin-top:8px"></div><div class="muted" style="font-size:11px;margin-top:6px;line-height:1.5">이 탭이 켜져 있을 때 목표가 도달하면 알림이 뜹니다.</div></div>';
    var _fav=(typeof isCoinFav==='function'&&isCoinFav(sym));
    var mark=(fund&&fund.markPrice)?+fund.markPrice:px; window._fundNextTime=(fund&&fund.nextFundingTime)?+fund.nextFundingTime:0; window._coinFundingPct=fr;
    var infoBar='<div class="cinfobar"><span>마크가 <b>'+coinPx(mark)+'</b></span><span class="cib-sep"></span><span>펀딩 <b class="'+(fr==null?'':(fr>=0?'up':'down'))+'">'+(fr==null?'—':((fr>=0?'+':'')+fr.toFixed(4)+'%'))+'</b></span><span class="cib-sep"></span><span>다음 정산 <b id="cFundCd">—</b></span><span class="cib-live">● 실시간</span></div>';
    host.innerHTML=
      '<div style="display:flex;align-items:center;gap:10px;margin-bottom:12px"><button class="more" onclick="closeCoin()" style="background:none;border:none;font-family:inherit;padding:0;cursor:pointer">◀ 코인 목록</button>'
        +'<button class="cliqbtn" style="margin-left:auto" onclick="openLiqMap(\''+esc(sym)+'\')">🔥 청산맵</button></div>'
      +'<div class="cticker"><div class="cid"><div class="csym">'+esc(sym)
        +' <span class="clive" id="cLiveDot" title="30초 자동 갱신">● LIVE</span>'
        +' <span class="cfav'+(_fav?' on':'')+'" data-sym="'+esc(sym)+'" onclick="toggleCoinFav(\''+esc(sym)+'\',event)" title="관심 추가">'+(_fav?'★':'☆')+'</span></div>'
        +'<div class="csub">'+esc(sym)+'USDT · Binance 무기한 선물</div></div>'
        +'<div class="cpxwrap"><div id="cDetPx">'+_coinPxHtml(px,ch)+'</div></div></div>'
      +'<div class="metrics" id="cDetMet">'+_coinMetricsHtml(hi,lo,qv,fr,oiUsd,la)+'</div>'
      +infoBar
      +tfRow+'<div>'+mobTools+legend+drawbar+'</div>'+typebar
      +'<canvas class="schart" id="coinChartCv"></canvas>'
      +'<p id="cChartCap" style="color:var(--faint);font-size:11.5px;margin:8px 2px 0">📊 통합 시세(바이낸스 지수 · 거래소 여러 곳 가중평균) '+TFLAB[TF]+'봉 · 거래량은 바이낸스 선물 · 위 버튼으로 시간봉·선 전환 · 휠·드래그로 확대/축소·이동 · 오른쪽 가격축 세로 드래그, 아래 시간축 가로 드래그로 늘리기/줄이기 · 더블클릭 리셋. 청산 히트맵은 🔥 청산맵에서.</p>'
      +'<div id="cChartTip" style="margin:9px 2px 0;font-size:12.5px;font-weight:600;color:var(--ink);background:color-mix(in srgb,var(--gold) 10%,var(--panel2));border:1px solid color-mix(in srgb,var(--gold) 30%,transparent);border-radius:10px;padding:9px 12px;line-height:1.55;cursor:pointer" title="클릭하면 다음 팁" onclick="_nextChartTip()"></div>'
      +summaryBox
      +alertBox
      +'<div id="coinTopsig" class="sigcard" style="display:none"></div>'
      +'<div class="sect">📊 수급 · 매매 판단 · 도구</div>'
      +'<div id="coinFlow" class="flowcard"><div class="muted" style="font-size:12px;padding:6px 0">롱·숏 & 매물대 불러오는 중…</div></div>'
      +'<div class="sect">📓 매매 일지 <span style="font-weight:400;color:var(--faint);font-size:11px;text-transform:none">· 진입 근거 남기고 복기</span></div>'
      +'<div id="cJournal" class="flowcard"></div>';
    window._chartZoom=Math.min(90,candles.length||90); window._chartPan=0; window._chartYScale=1; // 뷰 초기화
    var cv=host.querySelector('#coinChartCv'); if(cv&&typeof drawStockChart==='function'){ drawStockChart(cv,r); _attachChartZoom(cv); if(typeof _attachDraw==='function')_attachDraw(cv,function(){return window._coinR;}); }
    window._replayOn=false; window._replayCut=null; if(window._replayTimer){clearInterval(window._replayTimer);window._replayTimer=null;}
    if(typeof startCoinLive==='function')startCoinLive(sym,TF);
    window._drawTool='move';
    if(typeof coinFlow==='function')coinFlow(sym,s,px);
    if(typeof mountAskBox==='function')mountAskBox('#coinFlow', function(){ return window._coinR; });
    if(typeof coinDepth==='function')coinDepth(sym);
    if(typeof renderCoinAlerts==='function')renderCoinAlerts(sym);
    if(typeof renderCoinJournal==='function')renderCoinJournal();
    if(typeof _startCoinRefresh==='function')_startCoinRefresh();
    if(typeof _startChartTips==='function')_startChartTips();
    if(typeof _startFundCd==='function')_startFundCd();
  }catch(e){ if(_coinCur===sym)host.innerHTML='<button class="more" onclick="closeCoin()" style="background:none;border:none;font-family:inherit;cursor:pointer">◀ 코인 목록</button><div style="padding:24px;color:var(--down)">불러오기 실패</div>'; }
}
function closeCoin(){ if(typeof stopLiq==='function')stopLiq(); if(typeof stopFlow==='function')stopFlow(); if(typeof stopCoinLive==='function')stopCoinLive(); if(typeof _stopChartTips==='function')_stopChartTips(); if(typeof _stopFundCd==='function')_stopFundCd(); var host=$('#coinHost'), body=$('#coinBody'); if(host){host.style.display='none';host.innerHTML='';} var _cs=$('#coinSection'); if(_cs)_cs.style.display='none'; if(body)body.style.display=''; if(typeof coinNav==='function'){ $$('#menu .cmenu-a').forEach(function(a){a.classList.toggle('on',a.dataset.cs==='home');}); } _coinCur=null; if(typeof _cTakerWS!=='undefined'&&_cTakerWS){try{_cTakerWS.close()}catch(e){}_cTakerWS=null;} if(typeof _stopCoinRefresh==='function')_stopCoinRefresh(); }
window.openCoin=openCoin; window.closeCoin=closeCoin;
/* 💡 차트 팁 — 차트 볼 때 도움 팁 회전(클릭 시 다음) */
var CHART_TIPS=[
 '지지·저항은 <b>선이 아니라 구간(존)</b>으로 보세요. 딱 떨어지는 한 가격이 아니라 반응하는 띠입니다.',
 '한 번 뚫린 저항은 다음에 <b>지지로 역할이 바뀝니다</b>(역할전환). 반대도 마찬가지예요.',
 '<b>가짜 이탈(페이크아웃)</b>: 지지를 살짝 깨고 <b>봉 종가로 되돌아오면</b> 오히려 상방 트랩 신호. 꼬리만 나갔다 들어온 건 무효.',
 '돌파는 <b>봉 마감</b>으로 확인하세요. 장중에 삐죽 나온 꼬리로 "뚫렸다"고 판단하면 자주 당합니다.',
 '돌파 후 <b>그 자리를 지지로 리테스트</b>하면 진짜 돌파. 리테스트 실패면 불트랩일 수 있어요.',
 '<b>거래량</b>이 실렸는지 보세요. 거래량 없는 돌파·반등은 신뢰도가 낮습니다.',
 '방향은 <b>높은 시간봉(일·4시간)</b>에서, 진입 타이밍만 낮은 봉에서. 낮은 봉만 보면 노이즈에 휘둘려요.',
 '높은 시간봉의 지지/저항이 더 잘 지켜집니다 — <b>참여자·주문이 더 많이 쌓여</b> 있기 때문이에요.',
 '레인지(횡보)에선 <b>하단 지지→상단 목표</b>, 상단 저항→하단 목표가 기본 시나리오.',
 '박스 돌파 목표는 <b>측정이동</b>: 박스 높이를 돌파 지점에 더한 값이 근거 있는 1차 목표.',
 'RSI <b>다이버전스</b>(가격 저점↓인데 RSI 저점↑)는 반전 신호가 될 수 있어요. 단독 말고 지지와 겹칠 때.',
 '<b>매물대(POC)</b>는 거래량이 가장 많이 쌓인 가격 — 강한 지지·저항으로 작동합니다.',
 '펀딩비가 <b>극단적으로 높으면</b> 한쪽 쏠림 과열 → 반대방향 청산 스퀴즈를 조심하세요.',
 '진입 전 체크: <b>셋업·손절·손익비·1~2% 룰·청산가·심리</b> 전부 "예"일 때만. 하나라도 아니오면 관망.',
 '손절은 % 로 찍지 말고 <b>"이 가격이면 내 판단이 틀렸다"</b>는 구조 자리(스윙 저점 아래 등)에 두세요.',
 '<b>계단식 상승(저점 높이기)</b>은 건강한 상승 구조예요. 저점 라인이 안 깨지는 한 추세 유효, 깨지면 경고.',
 '<b>기간조정</b> = 안 빠지고 옆으로 횡보하며 시간으로 식히는 것. 급등 후 저항 앞 좁은 박스가 대표적.',
 '<b>BTC 도미넌스</b>가 내리면 알트로 돈이 도는 <b>순환매·알트장</b> 신호. BTC 횡보 중 알트만 오를 때 특히.',
 '<b>10년물 국채금리↑</b>는 위험자산(코인)에 하방 압력. 금리 안정되면 재반등 여력. 큰 방향은 금리만으론 안 정해져요.',
 '같은 반등도 <b>현물 매수압력이 오르며</b> 반등하면 건강, <b>빠지며</b> 반등하면 약함. 온체인으로 "돈의 성격"을 봐요.',
 'CPI·FOMC·잭슨홀 <b>지표 발표 시각</b>엔 변동성 급증. 그 시간대엔 무리한 진입·고배율 자제가 안전해요.',
 '추세선을 넘어도 <b>다시 안으로 복귀하는지</b> 먼저 보세요. 복귀하면 가짜 돌파 — "넘고 안 돌아오나"가 진짜.',
 '<b>상승채널 하방 이탈 ≠ 하락 전환</b>. 직전 저점(구조적 지지)을 지키면 재상승 흔해요. 진짜 기준은 그 저점 사수 여부.',
 '고점 후 조정엔 <b>분산(손바뀜→하락)</b> vs <b>재축적(숨고르기→재상승)</b>. 구조적 저점 사수면 재축적, 이탈이면 분산.',
 'RSI 하락 다이버전스도 <b>맥락</b>이에요. 급등 후 매물 소화 중엔 양성일 수 있어요. 지표 하나로 단정 금물.'
];
var _chartTipIdx=0, _chartTipTimer=null;
function _showChartTip(){ var el=$('#cChartTip'); if(!el)return; el.innerHTML='💡 <b style="color:var(--gold)">차트 팁</b> · '+CHART_TIPS[_chartTipIdx%CHART_TIPS.length]; }
window._nextChartTip=function(){ _chartTipIdx++; _showChartTip(); };
function _startChartTips(){ _stopChartTips(); _chartTipIdx=Math.floor(Math.random()*CHART_TIPS.length); _showChartTip(); _chartTipTimer=setInterval(function(){ if(!$('#cChartTip')){_stopChartTips();return;} _chartTipIdx++; _showChartTip(); },11000); }
function _stopChartTips(){ if(_chartTipTimer){clearInterval(_chartTipTimer);_chartTipTimer=null;} }
/* 다음 펀딩 정산 카운트다운 */
var _fundCdTimer=null;
function _updateFundCd(){ var el=$('#cFundCd'); if(!el)return; var t=window._fundNextTime||0, d=t-Date.now(); if(!(t>0)){el.textContent='—';return;} if(d<=0){el.textContent='정산 임박';return;} var h=Math.floor(d/3600000), m=Math.floor(d%3600000/60000), sec=Math.floor(d%60000/1000); el.textContent=(h>0?h+'시간 ':'')+m+'분 '+('0'+sec).slice(-2)+'초'; }
function _startFundCd(){ _stopFundCd(); _updateFundCd(); _fundCdTimer=setInterval(function(){ if(!$('#cFundCd')){_stopFundCd();return;} _updateFundCd(); },1000); }
function _stopFundCd(){ if(_fundCdTimer){clearInterval(_fundCdTimer);_fundCdTimer=null;} }
/* ===== 코인 상세 분석 도구(선물 터미널 이식): 수급·타점·레버리지·포지션 계산기 ===== */
function _cEma(v,p){var k=2/(p+1),e=v[0],o=[e],i;for(i=1;i<v.length;i++){e=v[i]*k+e*(1-k);o.push(e);}return o;}
function _cRsi(cl,p){if(!cl||cl.length<p+1)return null;var g=0,l=0,i;for(i=1;i<=p;i++){var dd=cl[i]-cl[i-1];if(dd>=0)g+=dd;else l-=dd;}g/=p;l/=p;for(i=p+1;i<cl.length;i++){var d2=cl[i]-cl[i-1],gg=d2>0?d2:0,ll=d2<0?-d2:0;g=(g*(p-1)+gg)/p;l=(l*(p-1)+ll)/p;}if(l===0)return 100;return 100-100/(1+g/l);}
function _cMacd(cl){if(!cl||cl.length<35)return null;var e12=_cEma(cl,12),e26=_cEma(cl,26),md=[],i;for(i=0;i<cl.length;i++)md.push(e12[i]-e26[i]);var sig=_cEma(md,9);var h=md[md.length-1]-sig[sig.length-1],hp=md[md.length-2]-sig[sig.length-2];return {hist:h,rising:h>hp,bull:h>0};}
function _cSig(kl){if(!kl||kl.length<12)return null;var n=kl.length,sx=0,sy=0,sxy=0,sxx=0,i;for(i=0;i<n;i++){var c=+kl[i][4];sx+=i;sy+=c;sxy+=i*c;sxx+=i*i;}var den=n*sxx-sx*sx,sl=den?(n*sxy-sx*sy)/den:0,itc=(sy-sl*sx)/n;var ab=-1e18,be=1e18;for(i=0;i<n;i++){var r=itc+sl*i,h=+kl[i][2]-r,l=+kl[i][3]-r;if(h>ab)ab=h;if(l<be)be=l;}var last=itc+sl*(n-1),lo=last+be,up=last+ab,chH=(ab-be)||1,dir=sl>=0?'long':'short',e,tg,sp,rr;if(dir==='long'){e=lo;tg=up;sp=lo-chH*0.15;rr=(tg-e)/((e-sp)||1);}else{e=up;tg=lo;sp=up+chH*0.15;rr=(e-tg)/((sp-e)||1);}return {dir:dir,entry:e,target:tg,stop:sp,rr:rr};}
function _cVolP(kl){if(!Array.isArray(kl)||!kl.length)return null;var lo=Infinity,hi=-Infinity;kl.forEach(function(k){var l=+k[3],h=+k[2];if(l<lo)lo=l;if(h>hi)hi=h;});var bins=24,w=(hi-lo)/bins;if(!(w>0))return null;var vol=new Array(bins).fill(0);kl.forEach(function(k){var tp=(+k[2]+ +k[3]+ +k[4])/3,v=+k[5];var idx=Math.floor((tp-lo)/w);if(idx<0)idx=0;if(idx>=bins)idx=bins-1;vol[idx]+=v;});var mi=0;for(var i=1;i<bins;i++)if(vol[i]>vol[mi])mi=i;return {low:lo+mi*w,high:lo+(mi+1)*w};}
function _cFmt(n,d){return (+n).toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});}
function _cDecOf(p){p=Math.abs(+p);if(!isFinite(p))return 2;if(p>=100)return 2;if(p>=1)return 3;if(p>=0.1)return 4;if(p>=0.01)return 5;return 6;}
function _cMoney(v){v=+v||0;return '$'+v.toLocaleString('en-US',{maximumFractionDigits:v<1000?2:0});}
function _cAmt(v){v=+v||0;if(v>=1e12)return (v/1e12).toFixed(2)+'T';if(v>=1e9)return (v/1e9).toFixed(2)+'B';if(v>=1e6)return (v/1e6).toFixed(2)+'M';if(v>=1e3)return (v/1e3).toFixed(1)+'K';return v.toFixed(0);}
var _cTakerWin=[],_cTakerB=0,_cTakerS=0,_cTakerSym=null,_cTakerWS=null,_cTakerLast=0;
function _updateCoinTaker(force){var now=Date.now(),cut=now-90000;while(_cTakerWin.length&&_cTakerWin[0].t<cut){var o=_cTakerWin.shift();_cTakerB-=o.b;_cTakerS-=o.s;}if(!force&&now-_cTakerLast<700)return;_cTakerLast=now;var el=document.getElementById('cLivetaker');if(!el)return;var b=_cTakerB,s=_cTakerS,cnt=_cTakerWin.length,tot=b+s;if(tot<=0)return;var bp=b/tot*100;var gf=el.querySelector('.gf');if(gf)gf.style.width=bp.toFixed(1)+'%';var gl=el.querySelector('.gl');if(gl)gl.textContent='매수 '+bp.toFixed(1)+'%';var gr=el.querySelector('.gr');if(gr)gr.textContent='매도 '+(100-bp).toFixed(1)+'%';var amt=document.getElementById('cLiveamt');if(amt)amt.innerHTML='매수 <b class="up">$'+_cAmt(b)+'</b> · 매도 <b class="down">$'+_cAmt(s)+'</b> · '+cnt+'건 <span class="muted">(최근 90초 공격적 체결)</span>';}
function _openCoinTaker(bn){if(_cTakerWS){try{_cTakerWS.onclose=null;_cTakerWS.close()}catch(e){}_cTakerWS=null;}if(_cTakerSym!==bn){_cTakerWin=[];_cTakerB=0;_cTakerS=0;_cTakerSym=bn;}try{var ws=new WebSocket('wss://fstream.binance.com/market/ws/'+bn.toLowerCase()+'@aggTrade');_cTakerWS=ws;
  ws.onopen=function(){ var amt=document.getElementById('cLiveamt'); if(amt&&/대기 중/.test(amt.textContent))amt.innerHTML='실시간 연결됨 · 체결 대기 중… <span class="muted">(최근 90초 공격적 체결)</span>'; };
  ws.onmessage=function(ev){try{var m=JSON.parse(ev.data);var p=+m.p;if(!p)return;var qv=(+m.q||0)*p;if(qv<=0)return;var isBuy=(m.m===false);_cTakerWin.push({t:(m.T||Date.now()),b:isBuy?qv:0,s:isBuy?0:qv});if(isBuy)_cTakerB+=qv;else _cTakerS+=qv;_updateCoinTaker(false);}catch(e){}};
  ws.onclose=function(){ if(_cTakerWS===ws&&_cTakerSym===bn){ setTimeout(function(){ if(_cTakerSym===bn&&(!_cTakerWS||_cTakerWS.readyState>1))_openCoinTaker(bn); },2500); } };
  ws.onerror=function(){ try{ws.close();}catch(e){} };
}catch(e){}}
var _cLev=25;try{var _csl=+localStorage.getItem('oxlev');if(_csl)_cLev=_csl;}catch(e){}
window.setCLev=function(n){_cLev=n;try{localStorage.setItem('oxlev',n);}catch(e){}renderCoinLev();coinCalcPos();};
function renderCoinLev(){var el=document.getElementById('cLevblk');if(!el)return;var sg=window._csig,d=sg?_cDecOf(sg.entry):2,mx=75;var steps=[5,10,20,25,50,75].filter(function(v){return v<=Math.max(mx,_cLev);});var btns=steps.map(function(v){return '<button class="tf'+(v===_cLev?' on':'')+'" onclick="setCLev('+v+')">'+v+'x</button>';}).join('');var body='';
  if(sg&&sg.entry&&isFinite(sg.entry)){var isLong=sg.dir==='long',mmr=0.005,liqFrac=Math.max(0.0005,1/_cLev-mmr),liq=isLong?sg.entry*(1-liqFrac):sg.entry*(1+liqFrac),stopDist=Math.abs(sg.entry-sg.stop)/sg.entry*100,liqDist=liqFrac*100,safe=stopDist*1.2<liqDist,safeLev=Math.max(1,Math.floor(1/(stopDist/100*1.2+mmr)));if(safeLev>mx)safeLev=mx;
    body='<div class="lqrow"><span class="muted">청산가 ('+_cLev+'x · '+(isLong?'롱':'숏')+' 진입 '+_cFmt(sg.entry,d)+')</span><span class="num down">'+_cFmt(liq,d)+'</span></div>'
      +'<div class="lqrow"><span class="muted">손절까지 '+stopDist.toFixed(2)+'% · 청산까지 '+liqDist.toFixed(2)+'%</span><span class="num '+(safe?'up':'down')+'">'+(safe?'✅ 손절이 먼저':'⚠️ 청산이 먼저')+'</span></div>'
      +'<div class="lqrow"><span class="muted">이 타점 안전 최대 레버리지</span><span class="num up">'+safeLev+'x</span></div>'
      +(safe?'<div class="muted" style="font-size:11px;margin-top:4px">손절이 청산보다 앞에 있어 계획된 손절이 정상 작동합니다.</div>':'<div style="font-size:11px;margin-top:4px;color:var(--down)">⚠️ '+_cLev+'x에선 손절 전에 청산됩니다. <b>'+safeLev+'x 이하</b>로 낮추세요.</div>');
  }else body='<div class="muted" style="font-size:11.5px">신호가 계산되면 청산·안전 레버리지가 표시됩니다.</div>';
  el.innerHTML='<div class="lqh">⚙️ 레버리지 · 타점 안전도 <span class="muted" style="font-weight:400">(격리 근사)</span></div><div style="margin:6px 0 8px;display:flex;flex-wrap:wrap;gap:4px">'+btns+'</div>'+body+'<div class="muted" style="font-size:11px;margin-top:6px;line-height:1.5">청산=격리 근사(유지증거금 0.5% 가정·수수료 제외). 정확값은 거래소 청산가로 재확인.</div>';}
window.showCHz=function(tf){document.querySelectorAll('#coinHost .hzt').forEach(function(b){b.classList.toggle('on',b.dataset.tf===tf);});var out=document.getElementById('cHzout');if(!out)return;var sg=(window._chz||{})[tf],d=window._chzDec||2;if(!sg){out.innerHTML='<div class="muted" style="font-size:12px;padding:4px 0">이 구간 데이터가 부족해요.</div>';return;}var isLong=sg.dir==='long',tgtPct=Math.abs(sg.target-sg.entry)/sg.entry*100,stpPct=Math.abs(sg.entry-sg.stop)/sg.entry*100,rr=stpPct?tgtPct/stpPct:0;
  out.innerHTML='<div class="lqrow"><span class="muted">방향</span><span class="'+(isLong?'up':'down')+'" style="font-weight:800">'+(isLong?'▲ 롱 (오르면 이익)':'▼ 숏 (내리면 이익)')+'</span></div>'
   +'<div class="lqrow"><span class="muted">'+(isLong?'매수 진입가':'숏 진입가')+'</span><span class="num" style="font-weight:800">'+_cFmt(sg.entry,d)+'</span></div>'
   +'<div class="lqrow"><span class="muted">🎯 목표가 (익절)</span><span class="num up">'+_cFmt(sg.target,d)+' <span class="muted" style="font-size:11px">(+'+tgtPct.toFixed(2)+'%)</span></span></div>'
   +'<div class="lqrow"><span class="muted">✕ 손절가</span><span class="num down">'+_cFmt(sg.stop,d)+' <span class="muted" style="font-size:11px">(−'+stpPct.toFixed(2)+'%)</span></span></div>'
   +'<div class="muted" style="font-size:11.5px;margin-top:7px;line-height:1.6;background:var(--panel);border-radius:8px;padding:8px 10px">💡 <b>손익비 '+rr.toFixed(1)+' : 1</b> — 목표 닿으면 <b class="up">+'+tgtPct.toFixed(2)+'%</b>, 손절되면 <b class="down">−'+stpPct.toFixed(2)+'%</b>. 보통 <b>2:1 이상</b>이면 유리.</div>';};
window.coinCalcPos=function(){var out=document.getElementById('cCalcOut');if(!out)return;var g=function(id){return +(document.getElementById(id)||{}).value||0;};var bal=g('cBal'),rk=g('cRisk'),en=g('cEntry'),st=g('cStop');try{localStorage.setItem('oxbal',bal||'');localStorage.setItem('oxrisk',rk||'');}catch(e){}
  if(!(bal>0&&rk>0&&en>0&&st>0&&en!==st)){out.innerHTML='<div class="muted" style="font-size:11.5px">시드·리스크·진입·손절을 채우면 자동 계산됩니다.</div>';return;}
  var lev=_cLev||1,riskAmt=bal*rk/100,stopDist=Math.abs(en-st)/en,notional=riskAmt/stopDist,qty=notional/en,margin=notional/lev,marginPct=margin/bal*100,liqFrac=Math.max(0.0005,1/lev-0.005),stopFirst=stopDist<liqFrac;
  function R(k,v){return '<div class="calcrow"><span class="muted">'+k+'</span><span class="num">'+v+'</span></div>';}
  var h=R('리스크 금액','<b class="down">'+_cMoney(riskAmt)+'</b> · '+rk+'%')+R('손절까지 거리',(stopDist*100).toFixed(2)+'%')+R('포지션 명목가치',_cMoney(notional))+R('진입 수량',qty.toLocaleString('en-US',{maximumFractionDigits:qty<1?4:2}))+R('필요 증거금 ('+lev+'x)',_cMoney(margin)+' <span class="'+(marginPct>100?'down':'muted')+'">('+marginPct.toFixed(marginPct<10?1:0)+'%)</span>');
  if(marginPct>100)h+='<div class="calcwarn">⚠️ 필요 증거금이 시드를 초과합니다. 레버리지↑ 또는 리스크%↓.</div>';
  else if(!stopFirst)h+='<div class="calcwarn">⚠️ '+lev+'x에선 손절 전에 청산됩니다. 레버리지를 낮추세요.</div>';
  else h+='<div class="calcok">✅ 손절 맞으면 딱 '+_cMoney(riskAmt)+'('+rk+'%)만 잃습니다.</div>';
  out.innerHTML=h;};
async function coinFlow(sym,bn,px){var box=document.getElementById('coinFlow');if(!box)return;var d=_cDecOf(px);
  try{var B='https://fapi.binance.com/futures/data/',F='https://fapi.binance.com/fapi/v1/';
    var r=await Promise.all([
      fetch(B+'globalLongShortAccountRatio?symbol='+bn+'&period=5m&limit=1').then(function(r){return r.json();}).catch(function(){return [];}),
      fetch(B+'topLongShortAccountRatio?symbol='+bn+'&period=5m&limit=1').then(function(r){return r.json();}).catch(function(){return [];}),
      fetch(B+'takerlongshortRatio?symbol='+bn+'&period=5m&limit=1').then(function(r){return r.json();}).catch(function(){return [];}),
      fetch(F+'klines?symbol='+bn+'&interval=15m&limit=200').then(function(r){return r.json();}).catch(function(){return [];}),
      fetch(F+'klines?symbol='+bn+'&interval=4h&limit=120').then(function(r){return r.json();}).catch(function(){return [];}),
      fetch(B+'openInterestHist?symbol='+bn+'&period=1h&limit=6').then(function(r){return r.json();}).catch(function(){return [];}),
      fetch(F+'klines?symbol='+bn+'&interval=5m&limit=200').then(function(r){return r.json();}).catch(function(){return [];}),
      fetch(F+'klines?symbol='+bn+'&interval=1h&limit=200').then(function(r){return r.json();}).catch(function(){return [];})
    ]);
    if(_coinCur!==sym)return;
    var g=(r[0]&&r[0][0])||{},tt=(r[1]&&r[1][0])||{},tk=(r[2]&&r[2][0])||{},kl=r[3]||[],kl4=r[4]||[],oih=r[5]||[],kl5=r[6]||[],kl1h=r[7]||[];
    var gL=+g.longAccount*100||50,gS=100-gL,tL=+tt.longAccount*100||50,tS=100-tL,bV=+tk.buyVol||0,sV=+tk.sellVol||0,tot=bV+sV,bP=tot?bV/tot*100:50;
    var poc=_cVolP(kl),closes=kl.map(function(k){return +k[4];});
    var h='<div class="lqh">실시간 체결 & 롱·숏 수급 <span class="muted" style="font-weight:400">(체결=실시간 · 비율=5분)</span></div>';
    h+='<div class="rlab2"><span>⚡ 실시간 체결 흐름</span><span class="livebadge">● LIVE</span></div>';
    h+='<div id="cLivetaker" class="gbar"><div class="gf" style="width:50%"></div><span class="gl">매수 –</span><span class="gr">매도 –</span></div>';
    h+='<div class="rsub" id="cLiveamt">체결 대기 중… <span class="muted">(최근 90초 공격적 체결)</span></div>';
    h+='<div class="rlab2" style="margin-top:13px"><span>롱 / 숏 계정 비율</span><span class="muted" style="font-weight:600">5분</span></div>';
    h+='<div class="gbar"><div class="gf" data-w="'+gL.toFixed(1)+'"></div><span class="gl">롱 '+gL.toFixed(1)+'%</span><span class="gr">숏 '+gS.toFixed(1)+'%</span></div>';
    h+='<div class="rlab2" style="margin-top:11px"><span>Top Trader 롱 / 숏</span></div>';
    h+='<div class="gbar"><div class="gf" data-w="'+tL.toFixed(1)+'"></div><span class="gl">롱 '+tL.toFixed(1)+'%</span><span class="gr">숏 '+tS.toFixed(1)+'%</span></div>';
    h+='<div class="rsub">Taker 거래량(5분) — 매수 <b class="up">'+bV.toFixed(1)+'</b> / 매도 <b class="down">'+sV.toFixed(1)+'</b> <span class="'+(bP>=50?'up':'down')+'">('+(bP>=50?'매수 우위':'매도 우위')+')</span></div>';
    if(poc)h+='<div class="rsub">📊 매물대 집중(POC) <b>'+_cFmt(poc.low,d)+' ~ '+_cFmt(poc.high,d)+'</b> — 이 구간 거래량 최다(지지·저항↑)</div>';
    var _chips='';
    var rv=_cRsi(closes,14); if(rv!=null){ var rz=rv>=70?'과매수':rv<=30?'과매도':'중립', rc=rv>=70?'down':rv<=30?'up':''; _chips+='<div class="cind"><div class="cind-k">RSI(14)</div><div class="cind-v '+rc+'">'+rv.toFixed(1)+'</div><div class="cind-s">'+rz+'</div></div>'; }
    var mc=_cMacd(closes); if(mc)_chips+='<div class="cind"><div class="cind-k">MACD</div><div class="cind-v '+(mc.bull?'up':'down')+'">'+(mc.bull?'상승 우위':'하락 우위')+'</div><div class="cind-s">'+(mc.rising?'강해지는 중':'약해지는 중')+'</div></div>';
    if(Array.isArray(oih)&&oih.length>=2){ var o1=+oih[oih.length-1].sumOpenInterest,o0=+oih[0].sumOpenInterest,oc=o0?((o1-o0)/o0*100):0; _chips+='<div class="cind"><div class="cind-k">OI 6h</div><div class="cind-v '+(oc>=0?'up':'down')+'">'+(oc>=0?'+':'')+oc.toFixed(1)+'%</div><div class="cind-s">'+(oc>=0?'포지션 증가':'감소')+'</div></div>'; }
    if(_chips)h+='<div class="cindgrid">'+_chips+'</div>';
    var t5=_cSig(kl5),t15=_cSig(kl),t1h=_cSig(kl1h),t4=_cSig(kl4);
    window._chz={'5m':t5,'15m':t15,'1h':t1h,'4h':t4};window._chzDec=d;
    var HZ=[['초단기','5m',t5],['단기','15m',t15],['중기','1h',t1h],['장기','4h',t4]];
    var dirs=HZ.map(function(z){return z[2]?z[2].dir:null;}).filter(Boolean),longs=dirs.filter(function(x){return x==='long';}).length,shorts=dirs.length-longs,consensus=longs>=shorts?'long':'short',allAgree=dirs.length>0&&(longs===dirs.length||shorts===dirs.length);
    h+='<div style="border-top:1px solid var(--line);margin-top:10px;padding-top:9px"><div class="lqh">🎯 타점 — 구간 선택 <span class="muted" style="font-weight:400">(버튼을 누르면 진입·목표·손절)</span></div>'
      +'<div class="hztabs">'+HZ.map(function(z){var dc=z[2]?(z[2].dir==='long'?'up':'down'):'muted',ar=z[2]?(z[2].dir==='long'?'▲롱':'▼숏'):'-';return '<button class="hzt" data-tf="'+z[1]+'" onclick="showCHz(\''+z[1]+'\')">'+z[0]+'<span class="'+dc+'">'+ar+'</span></button>';}).join('')+'</div><div id="cHzout"></div>'
      +'<div class="muted" style="font-size:11px;margin-top:5px;line-height:1.5">'+(allAgree?('✅ 네 구간 방향이 모두 '+(longs?'상승':'하락')+' → 신뢰 높음'):'⚠️ 구간별 방향이 엇갈립니다 — 볼 구간을 정하고 그 버튼만 보세요.')+'</div></div>';
    var n=kl.length,sx=0,sy=0,sxy=0,sxx=0,i;for(i=0;i<n;i++){var cc=+kl[i][4];sx+=i;sy+=cc;sxy+=i*cc;sxx+=i*i;}
    var den=n*sxx-sx*sx,sl=den?(n*sxy-sx*sy)/den:0,itc=(sy-sl*sx)/n,above=-1e18,below=1e18;
    for(i=0;i<n;i++){var r0=itc+sl*i,hh=+kl[i][2]-r0,ll=+kl[i][3]-r0;if(hh>above)above=hh;if(ll<below)below=ll;}
    var last=itc+sl*(n-1),lower=last+below,upper=last+above,chH=(above-below)||1,stop=lower-chH*0.15;
    h+='<div id="cLevblk" class="lqcard" style="margin-top:10px"></div>';
    var _bal='',_rk='1';try{_bal=localStorage.getItem('oxbal')||'';_rk=localStorage.getItem('oxrisk')||'1';}catch(e){}
    var _pd=Math.max(2,_cDecOf(px));
    h+='<div class="lqcard" style="margin-top:10px"><div class="lqh">🧮 포지션 계산기 <span class="muted" style="font-weight:400">(리스크 관리 · '+_cLev+'x)</span></div>'
     +'<div class="calcgrid"><label>시드 (USDT)<input id="cBal" type="number" inputmode="decimal" placeholder="예: 1000" value="'+_bal+'" oninput="coinCalcPos()"></label>'
     +'<label>1회 리스크 %<input id="cRisk" type="number" inputmode="decimal" placeholder="1~2" value="'+_rk+'" oninput="coinCalcPos()"></label>'
     +'<label>진입가<input id="cEntry" type="number" inputmode="decimal" value="'+(+lower.toFixed(_pd))+'" oninput="coinCalcPos()"></label>'
     +'<label>손절가<input id="cStop" type="number" inputmode="decimal" value="'+(+stop.toFixed(_pd))+'" oninput="coinCalcPos()"></label></div><div id="cCalcOut"></div>'
     +'<div class="muted" style="font-size:11px;margin-top:6px;line-height:1.5">레버리지는 위 ⚙️의 '+_cLev+'x 사용. 손절 시 리스크%만 잃도록 수량 역산.</div>'
     +'<button class="tf" style="margin-top:9px" onclick="coinLogTrade()">📓 이 설정 일지에 기록</button></div>';
    h+='<div class="lqcard" style="margin-top:10px"><button class="tf" onclick="runCoinBacktest()">🔬 이 지표 과거에 맞았나 검증</button><div id="cBtBox" style="margin-top:8px"></div></div>';
    box.innerHTML=h;
    box.querySelectorAll('.gf[data-w]').forEach(function(f){var w=f.dataset.w;requestAnimationFrame(function(){f.style.width=w+'%';});});
    var e,tg,sp;if(consensus==='long'){e=lower;tg=upper;sp=stop;}else{e=upper;tg=lower;sp=upper+chH*0.15;}
    window._csig={dir:consensus,entry:e,stop:sp,target:tg,px:px};
    renderCoinLev();coinCalcPos();showCHz('15m');_updateCoinTaker(true);
    var ts=document.getElementById('coinTopsig');
    // 🧭 진입 환경(컨플루언스) — 매수세·수급·지표가 몇 개나 겹치는지(교육용, 신호 아님)
    var _cf=[]; var _vote=function(l,d,x){ _cf.push({l:l,d:d,x:x}); };
    _vote('실시간 매수세', bP>=55?'long':(bP<=45?'short':'flat'), bP>=55?'매수 우위':bP<=45?'매도 우위':'균형');
    _vote('Top Trader', tL>=52?'long':(tL<=48?'short':'flat'), '롱 '+tL.toFixed(0)+'%');
    if(rv!=null)_vote('RSI(14)', rv<=35?'long':(rv>=65?'short':'flat'), rv.toFixed(0)+(rv<=35?' 과매도':rv>=65?' 과매수':' 중립'));
    if(mc)_vote('MACD', mc.bull?'long':'short', mc.bull?'상승 우위':'하락 우위');
    var _fp=window._coinFundingPct; if(_fp!=null)_vote('펀딩 극단', _fp>=0.05?'short':(_fp<=-0.03?'long':'flat'), (_fp>=0?'+':'')+_fp.toFixed(4)+'%'+(_fp>=0.05?' 롱과열':_fp<=-0.03?' 숏과열':' 보통'));
    var _vols=kl.map(function(k){return +k[5];}), _vn=_vols.length; if(_vn>=25){ var _vr=_vols.slice(-5).reduce(function(a,b){return a+b;},0)/5, _vp2=_vols.slice(-25,-5).reduce(function(a,b){return a+b;},0)/20, _volUp=_vr>_vp2*1.1; _vote('거래량 동력', _volUp?consensus:'flat', _volUp?'실림(동력↑)':'빈약'); }
    _vote('타점 4구간', consensus, (consensus==='long'?longs:shorts)+'/'+dirs.length+' 일치');
    var _lv=_cf.filter(function(f){return f.d==='long';}).length, _sv=_cf.filter(function(f){return f.d==='short';}).length, _tot=_cf.length;
    var _env,_ec; if(_lv-_sv>=2){_env='매수 우호';_ec='up';} else if(_sv-_lv>=2){_env='매도 우호';_ec='down';} else {_env='중립·혼조';_ec='';}
    var _cfRows=_cf.map(function(f){ var a=f.d==='long'?'<span class="up">▲ 롱</span>':f.d==='short'?'<span class="down">▼ 숏</span>':'<span class="muted">– 중립</span>'; return '<div class="cfrow"><span class="muted">'+f.l+'</span><span>'+a+' <span class="muted" style="font-size:11px">'+f.x+'</span></span></div>'; }).join('');
    var _cfBox='<div class="cfbox"><div class="cfhead">🧭 진입 환경 <span class="muted" style="font-weight:400;text-transform:none">(컨플루언스 · 교육용)</span> <span class="'+_ec+'" style="margin-left:auto;font-weight:800">'+_env+' '+Math.max(_lv,_sv)+'/'+_tot+'</span></div>'+_cfRows+'<div class="muted" style="font-size:11px;margin-top:8px;line-height:1.5">근거가 <b>몇 개나 겹치는지(컨플루언스)</b>를 보여주는 <b>교육용 참고</b>예요. "지금 사라"는 신호가 아닙니다. 진입은 항상 <b>손절·손익비</b>와 함께 — 아래 🎯 타점에서 진입가·손절을 확인하세요.</div></div>';
    if(ts){var cnt2=(consensus==='long'?longs:shorts)+'/'+dirs.length,verdict=allAgree?((consensus==='long'?'▲ 롱 우세':'▼ 숏 우세')+' ('+cnt2+')'):'⚖ 혼조 · 관망';
      ts.className='sigcard '+(allAgree?(consensus==='long'?'sig-long':'sig-short'):'');ts.style.display='block';
      ts.innerHTML='<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><span class="sigdir '+(allAgree?(consensus==='long'?'up':'down'):'')+'"'+(allAgree?'':' style="color:var(--gold)"')+'>'+verdict+'</span><span class="muted" style="font-size:11.5px">4구간 종합 · 교육용</span></div><div class="muted" style="font-size:11.5px;margin-top:5px;line-height:1.5">'+(allAgree?'네 구간 방향 일치 — 아래 🎯 타점에서 구간별 진입가를 확인하세요.':'⚠️ 구간 방향이 엇갈립니다 — 확신 진입보다 관망 권장.')+'</div>'+_cfBox;}
    _openCoinTaker(bn);
  }catch(e){if(_coinCur===sym)box.innerHTML='<div class="muted" style="font-size:12px;padding:2px 0">수급 데이터를 불러오지 못했어요</div>';}
}
window.coinFlow=coinFlow;
/* 코인 상세 지표 카드 HTML(오픈·갱신 공용) */
function _coinFUsd(a){ a=+a||0; return a>=1e9?'$'+(a/1e9).toFixed(2)+'B':(a>=1e6?'$'+(a/1e6).toFixed(1)+'M':'$'+Math.round(a).toLocaleString('en-US')); }
function _coinPxHtml(px,ch){ var cls=ch>=0?'up':'down'; return '<span class="cpx">'+coinPx(px)+'</span> <span class="chgpill '+cls+'">'+(ch>=0?'▲ +':'▼ ')+Math.abs(ch).toFixed(2)+'%</span>'; }
function _coinMetricsHtml(hi,lo,qv,fr,oiUsd,la){
  var cmet=function(k,v,su,c){ return '<div class="met"><div class="k">'+k+'</div><div class="v '+(c||'')+'">'+v+'</div><div class="s">'+(su||'')+'</div></div>'; };
  return cmet('24h 고가',coinPx(hi),'',null)+cmet('24h 저가',coinPx(lo),'',null)+cmet('거래대금',_coinFUsd(qv),'24h',null)
    +cmet('펀딩비',fr==null?'—':((fr>=0?'+':'')+fr.toFixed(4)+'%'),fr==null?'':(fr>=0?'롱→숏 지불':'숏→롱 지불'),fr==null?'':(fr>=0?'up':'down'))
    +cmet('미결제약정',oiUsd==null?'—':_coinFUsd(oiUsd),'OI',null)
    +cmet('롱/숏 계정',la==null?'—':('롱 '+la.toFixed(0)+'%'),la==null?'':('숏 '+(100-la).toFixed(0)+'%'),la==null?'':(la>=50?'up':'down'));
}
/* 시간봉 전환 */
window.setCoinTF=function(tf){ if(window._coinTF===tf)return; window._coinTF=tf; if(_coinCur)openCoin(_coinCur); };
/* 선 표시 토글(차트만 다시 그림) */
window.toggleCoinLine=function(k){ if(!window._coinLineOn)window._coinLineOn={sr:true,ch:true,tr:true,fib:true,poc:true,ma:true,ob:true,fvg:false,bos:false,liq:false,kz:false,pd:false,ote:false,sweep:false}; window._coinLineOn[k]=(window._coinLineOn[k]===false); try{localStorage.setItem('coinLines',JSON.stringify(window._coinLineOn));}catch(e){}
  var host=$('#coinHost'), LK=['sr','ch','tr','fib','poc','ma','ob','fvg','bos','liq','kz','pd','ote','sweep'];
  if(host){ var lgds=host.querySelectorAll('.clegend .lgd'); lgds.forEach(function(el,i){ var key=LK[i]; if(key)el.classList.toggle('off', window._coinLineOn[key]===false); }); }
  var cv=$('#coinChartCv'); if(cv&&window._coinR&&typeof drawStockChart==='function')drawStockChart(cv,window._coinR);
};
/* 상세 자동 갱신(30초) — 가격·지표·차트 + 알림 체크 */
var _coinRefTimer=null;
function _startCoinRefresh(){ _stopCoinRefresh(); _coinRefTimer=setInterval(function(){ if(coinMode&&_coinCur){ refreshCoinDetail(); } else _stopCoinRefresh(); }, 30000); }
function _stopCoinRefresh(){ if(_coinRefTimer){clearInterval(_coinRefTimer);_coinRefTimer=null;} }
async function refreshCoinDetail(){ var sym=_coinCur; if(!sym)return; var s=sym+'USDT', F='https://fapi.binance.com/fapi/v1/', D='https://fapi.binance.com/futures/data/';
  var TF=window._coinTF||'1h', TFLIM={'1m':500,'5m':500,'15m':500,'30m':500,'1h':500,'4h':500,'1d':500};
  try{ var res=await Promise.all([
      fetch(F+'ticker/24hr?symbol='+s).then(function(r){return r.json();}).catch(function(){return null;}),
      _coinIdxKlines(s,TF,(TFLIM[TF]||120)),
      fetch(F+'premiumIndex?symbol='+s).then(function(r){return r.json();}).catch(function(){return null;}),
      fetch(F+'openInterest?symbol='+s).then(function(r){return r.json();}).catch(function(){return null;}),
      fetch(D+'globalLongShortAccountRatio?symbol='+s+'&period=5m&limit=1').then(function(r){return r.json();}).catch(function(){return null;})
    ]);
    if(_coinCur!==sym)return; var tk=res[0]; if(!tk||!tk.lastPrice)return;
    var px=+tk.lastPrice, ch=+tk.priceChangePercent, hi=+tk.highPrice, lo=+tk.lowPrice, qv=+tk.quoteVolume;
    var kl=res[1], fund=res[2], oi=res[3], ls=res[4];
    var fr=(fund&&fund.lastFundingRate!=null)?(+fund.lastFundingRate*100):null, oiUsd=(oi&&oi.openInterest)?(+oi.openInterest*px):null, la=(ls&&ls[0])?(+ls[0].longAccount*100):null;
    var pxEl=$('#cDetPx'); if(pxEl)pxEl.innerHTML=_coinPxHtml(px,ch);
    var metEl=$('#cDetMet'); if(metEl)metEl.innerHTML=_coinMetricsHtml(hi,lo,qv,fr,oiUsd,la);
    var candles=Array.isArray(kl)?kl.map(function(k){return [k[0],+k[1],+k[2],+k[3],+k[4],+k[5]];}):[];
    var r={c:sym,n:sym,mk:'COIN',ccy:'USD',px:(kl&&kl._idx&&candles.length)?candles[candles.length-1][4]:px,ch:ch,hi:hi,lo:lo,_candles:candles,_idx:!!(kl&&kl._idx)}; window._coinR=r;
    var cv=$('#coinChartCv'); if(cv&&typeof drawStockChart==='function')drawStockChart(cv,r);
    var dot=$('#cLiveDot'); if(dot){dot.style.opacity='.35';setTimeout(function(){if($('#cLiveDot'))$('#cLiveDot').style.opacity='1';},400);}
    if(typeof coinDepth==='function')coinDepth(sym);
    checkCoinAlerts(sym,px);
  }catch(e){}
}
window.refreshCoinDetail=refreshCoinDetail;
/* 🔔 가격 알림 */
function _loadCoinAlerts(){ try{return JSON.parse(localStorage.getItem('coinAlerts')||'{}');}catch(e){return {};} }
function _saveCoinAlerts(a){ try{localStorage.setItem('coinAlerts',JSON.stringify(a));}catch(e){} }
window.addCoinAlert=function(){ var sym=_coinCur; if(!sym)return; var dir=($('#cAlDir')||{}).value||'above', price=+($('#cAlPrice')||{}).value||0; if(!(price>0)){alert('목표 가격을 입력하세요');return;}
  var all=_loadCoinAlerts(); if(!all[sym])all[sym]=[]; all[sym].push({dir:dir,price:price,id:(Date.now()+''+Math.floor(price))}); _saveCoinAlerts(all);
  var pe=$('#cAlPrice'); if(pe)pe.value=''; renderCoinAlerts(sym); };
window.removeCoinAlert=function(sym,id){ var all=_loadCoinAlerts(); if(all[sym]){ all[sym]=all[sym].filter(function(a){return a.id!==id;}); _saveCoinAlerts(all); } renderCoinAlerts(sym); };
function renderCoinAlerts(sym){ var el=$('#cAlList'); if(!el)return; var all=_loadCoinAlerts(), list=all[sym]||[];
  if(!list.length){ el.innerHTML='<div class="muted" style="font-size:11.5px">설정된 알림이 없어요.</div>'; return; }
  el.innerHTML=list.map(function(a){ return '<div class="lqrow"><span class="muted">'+(a.dir==='above'?'▲ 이상':'▼ 이하')+' <b style="color:var(--ink)">'+coinPx(a.price)+'</b></span><button class="tf" style="padding:3px 8px;font-size:11px" onclick="removeCoinAlert(\''+esc(sym)+'\',\''+a.id+'\')">삭제</button></div>'; }).join(''); }
window.renderCoinAlerts=renderCoinAlerts;
function checkCoinAlerts(sym,px){ var all=_loadCoinAlerts(), list=all[sym]||[]; if(!list.length)return; var hit=[], keep=[];
  list.forEach(function(a){ if((a.dir==='above'&&px>=a.price)||(a.dir==='below'&&px<=a.price))hit.push(a); else keep.push(a); });
  if(hit.length){ all[sym]=keep; _saveCoinAlerts(all); renderCoinAlerts(sym);
    hit.forEach(function(a){ var msg='🔔 '+sym+' '+(a.dir==='above'?'▲':'▼')+' '+coinPx(a.price)+' 도달 (현재 '+coinPx(px)+')'; if(typeof toast==='function')toast(msg); try{ if(window.Notification&&Notification.permission==='granted')new Notification(msg); }catch(e){} }); }
}
window.checkCoinAlerts=checkCoinAlerts;
/* 매수세 (호가 depth) */
async function coinDepth(sym){ var s=sym+'USDT'; try{ var dd=await fetch('https://fapi.binance.com/fapi/v1/depth?symbol='+s+'&limit=20').then(function(r){return r.json();});
  if(_coinCur!==sym||!dd||!dd.bids)return; var sum=function(a){return a.slice(0,10).reduce(function(t,r){return t+ +r[1];},0);};
  var b=sum(dd.bids), a=sum(dd.asks), bp=Math.round(b/((b+a)||1)*100);
  var el=$('#cBpTxt'); if(el)el.innerHTML='<span class="fill"><span style="width:'+bp+'%"></span></span> '+bp+'% '+(bp>=55?'<span class="up">(매수우위)</span>':bp<=35?'<span class="down">(매도우위)</span>':'<span class="muted">(균형)</span>'); }catch(e){} }
window.coinDepth=coinDepth;
/* 차트 조작(코인·주식 공용, CHART 전역):
   본문=드래그 팬·휠 시간축 줌 / 가격축(오른쪽)=세로 스케일 / 시간축(하단)=가로 스케일 */
var _chDrag={active:false,mode:'pan',sx:0,sy:0,sPan:0,sZoom:90,sYS:1,moved:false,cv:null};
function _chLen(){ return (typeof CHART!=='undefined'&&CHART&&CHART.r&&CHART.r._candles)?CHART.r._candles.length:0; }
function _chRedraw(cv){ if(cv._ivRAF)cancelAnimationFrame(cv._ivRAF); cv._ivRAF=requestAnimationFrame(function(){ if(typeof CHART!=='undefined'&&CHART&&CHART.r)drawStockChart(cv,CHART.r); }); }
function _chRegion(cv,e){ var w=cv.clientWidth||0, h=cv.clientHeight||0; if(w<60||h<60)return 'main'; // 레이아웃 전이면 본문 취급
  var ox=(e.offsetX!=null?e.offsetX:0), oy=(e.offsetY!=null?e.offsetY:0); // CSS 픽셀 기준
  if(ox>w-40) return 'y';   // 오른쪽 가격축 스트립(~40px)
  if(oy>h-24) return 'x';   // 하단 시간축 스트립(~24px)
  return 'main'; }
var _clamp=function(v,a,b){ return Math.max(a,Math.min(b,v)); };
function _attachChartZoom(cv){
  if(!window._chDragBound){ window._chDragBound=true; // 전역 1회: 드래그 이동/종료
    window.addEventListener('mousemove',function(e){ var dg=_chDrag; if(!dg.active)return; var len=_chLen();
      if(dg.mode==='yscale'){ var dy=e.clientY-dg.sy; if(Math.abs(dy)>2){dg.moved=true;window._chartPanning=true;} var ns=_clamp(dg.sYS*(1+(-dy)/220),0.25,10); if(ns!==(window._chartYScale||1)){window._chartYScale=ns;_chRedraw(dg.cv);} return; }
      if(!len)return;
      if(dg.mode==='xzoom'){ var dxx=e.clientX-dg.sx; if(Math.abs(dxx)>2){dg.moved=true;window._chartPanning=true;} var nzx=_clamp(Math.round(dg.sZoom*(1-dxx/320)),20,len); if(nzx!==(window._chartZoom||90)){window._chartZoom=nzx;_chRedraw(dg.cv);} return; }
      var dx=e.clientX-dg.sx; if(Math.abs(dx)>3){dg.moved=true;window._chartPanning=true;}
      var visN=Math.max(20,Math.min(len,window._chartZoom||90)), cwCss=(dg.cv.clientWidth||600)/visN, dC=Math.round(dx/cwCss), maxPan=Math.max(0,len-visN), np=_clamp(dg.sPan+dC,0,maxPan);
      if(np!==(window._chartPan||0)){ window._chartPan=np; _chRedraw(dg.cv); } });
    window.addEventListener('mouseup',function(){ var dg=_chDrag; if(!dg.active)return; dg.active=false; window._chartPanning=false; if(dg.moved)window._chartJustPanned=true; if(dg.cv)dg.cv.style.cursor='grab'; }); }
  if(!cv||cv._wheelBound)return; cv._wheelBound=true; cv.style.cursor='grab';
  cv.addEventListener('wheel', function(e){ var len=_chLen(); if(!len)return; e.preventDefault();
    if(_chRegion(cv,e)==='y'){ var ns=_clamp((window._chartYScale||1)*(e.deltaY<0?1.1:0.9),0.25,10); window._chartYScale=ns; _chRedraw(cv); return; } // 가격축 위 휠=세로 스케일
    var cur=window._chartZoom||90, factor=e.deltaY<0?0.85:1.18, nz=_clamp(Math.round(cur*factor),20,len); if(nz===cur)return; window._chartZoom=nz; _chRedraw(cv);
  }, {passive:false});
  cv.addEventListener('mousedown', function(e){ if(e.button!==0&&e.button!==1)return; if(window._drawTool&&window._drawTool!=='move'&&e.button===0)return; if(e.button===1)e.preventDefault();
    var rg=_chRegion(cv,e); if(rg!=='y'&&!_chLen())return;
    _chDrag.active=true; _chDrag.moved=false; _chDrag.mode=(rg==='y'?'yscale':rg==='x'?'xzoom':'pan'); _chDrag.sx=e.clientX; _chDrag.sy=e.clientY; _chDrag.sPan=window._chartPan||0; _chDrag.sZoom=window._chartZoom||90; _chDrag.sYS=window._chartYScale||1; _chDrag.cv=cv;
    cv.style.cursor=(rg==='y'?'ns-resize':rg==='x'?'ew-resize':'grabbing'); });
  cv.addEventListener('mousemove', function(e){ if(_chDrag.active)return; var rg=_chRegion(cv,e); cv.style.cursor=(rg==='y'?'ns-resize':rg==='x'?'ew-resize':'grab'); }); // 커서 힌트
  cv.addEventListener('auxclick', function(e){ if(e.button===1)e.preventDefault(); });
  cv.addEventListener('dblclick', function(){ window._chartYScale=1; window._chartPan=0; _chRedraw(cv); }); // 더블클릭=세로/팬 리셋
}
window._attachCoinWheel=_attachChartZoom; window._attachChartZoom=_attachChartZoom;
/* ── ✏️ 차트 그림 도구 (추세선·수평선·박스, 저장·동기화 · 가격/시간 좌표로 저장돼 줌·TF 바뀌어도 유지) ── */
function _draws(){ try{return JSON.parse(localStorage.getItem('aurDraw')||'{}')||{};}catch(e){return {};} }
function _drawsSave(m){ try{localStorage.setItem('aurDraw',JSON.stringify(m));}catch(e){} }
function _symDraws(sym){ return (_draws()[sym])||[]; }
function _addDraw(sym,d){ if(!sym)return; var m=_draws(); (m[sym]=m[sym]||[]).push(d); if(m[sym].length>80)m[sym].shift(); _drawsSave(m); }
window.setDrawTool=function(t){ window._drawTool=(window._drawTool===t)?'move':t; var host=document.querySelector('#coinHost')||document; host.querySelectorAll('.drawbtn').forEach(function(b){ b.classList.toggle('on', b.dataset.tool===window._drawTool); }); var cv=document.querySelector('#coinChartCv'); if(cv)cv.style.cursor=(window._drawTool&&window._drawTool!=='move')?'crosshair':'grab'; };
window.undoDraw=function(){ var r=window._coinR; if(!r)return; var m=_draws(); if(m[r.c]&&m[r.c].length){ m[r.c].pop(); _drawsSave(m); var cv=document.querySelector('#coinChartCv'); if(cv)drawStockChart(cv,r); } };
window.clearDraws=function(){ var r=window._coinR; if(!r)return; if(!confirm('이 종목의 그림을 모두 지울까요?'))return; var m=_draws(); delete m[r.c]; _drawsSave(m); var cv=document.querySelector('#coinChartCv'); if(cv)drawStockChart(cv,r); };
function _attachDraw(cv,getR){ if(!cv||cv._drawAttached)return; cv._drawAttached=true;
  function toData(e){ var C=CHART; if(!C||C.cv!==cv)return null; var rect=cv.getBoundingClientRect(); if(!rect.width)return null; var cx=(e.clientX-rect.left)*(cv.width/rect.width), cy=(e.clientY-rect.top)*(cv.height/rect.height); var f=(cx-C.padL)/((C.plotR-C.padL)||1); var t=C.data[0][5]+f*((C.data[C.n-1][5]-C.data[0][5])||1); var fy=(cy-C.padT)/((C.priceB-C.padT)||1); var p=C.log?Math.exp(Math.log(C.hi)-fy*(Math.log(C.hi)-Math.log(Math.max(1e-9,C.lo)))):(C.hi-fy*(C.hi-C.lo)); return {t:t,p:p}; }
  var dg=null;
  cv.addEventListener('mousedown',function(e){ var tool=window._drawTool; if(!tool||tool==='move'||e.button!==0)return; e.stopPropagation(); e.preventDefault(); var d=toData(e); if(!d)return; var r=getR&&getR(); if(tool==='hline'){ if(r){_addDraw(r.c,{type:'hline',p:d.p,color:'#e0b552'}); drawStockChart(cv,r);} return; } dg={tool:tool,t1:d.t,p1:d.p}; });
  cv.addEventListener('mousemove',function(e){ if(!dg)return; var d=toData(e); if(!d)return; window._drawPreview={cv:cv,type:dg.tool,t1:dg.t1,p1:dg.p1,t2:d.t,p2:d.p,color:'#e0b552'}; var r=getR&&getR(); if(r)drawStockChart(cv,r); });
  window.addEventListener('mouseup',function(){ if(!dg)return; var pv=window._drawPreview; window._drawPreview=null; var r=getR&&getR(); if(pv&&r&&(Math.abs(pv.t2-pv.t1)>1||Math.abs(pv.p2-pv.p1)>0)){ _addDraw(r.c,{type:dg.tool,t1:pv.t1,p1:pv.p1,t2:pv.t2,p2:pv.p2,color:'#e0b552'}); } dg=null; if(r)drawStockChart(cv,r); });
}
window._attachDraw=_attachDraw;
/* 차트 통합 시세 (2026-10-21 사용자: "통합 6개소보다 안 맞는다" → 차트만 통합, TP/SL 판정은 바이낸스 유지)
   바이낸스 선물 '지수 가격'(indexPriceKlines) = OKX·코인베이스·바이비트·비트겟·쿠코인·MEXC·게이트 등 현물 거래소 가중평균.
   봉 모양(시가·고가·저가·종가)은 지수, 거래량은 지수에 없어서 바이낸스 선물 것을 같은 시각 봉에 붙인다. 지수가 없으면 선물 봉 그대로(_idx 없음). */
function _coinIdxKlines(s,tf,lim){ var F='https://fapi.binance.com/fapi/v1/', j=function(u){ return fetch(u).then(function(r){return r.json();}).catch(function(){return null;}); };
  return Promise.all([j(F+'indexPriceKlines?pair='+s+'&interval='+tf+'&limit='+lim), j(F+'klines?symbol='+s+'&interval='+tf+'&limit='+lim)]).then(function(a){ var ix=a[0], kl=a[1];
    if(!Array.isArray(kl))kl=[]; if(!Array.isArray(ix)||ix.length<Math.min(20,kl.length||20))return kl;
    var vol={}; kl.forEach(function(k){ vol[k[0]]=k[5]; }); var out=ix.map(function(k){ return [k[0],k[1],k[2],k[3],k[4],vol[k[0]]!=null?vol[k[0]]:'0']; }); out._idx=1; return out; }); }
/* ── B. 초단위 실시간 틱 (코인 차트 현재 봉을 kline WS로 라이브) ── */
var _coinLiveWS=null, _coinLiveRaf=null;
function stopCoinLive(){ if(_coinLiveWS){ var w=_coinLiveWS.ws||_coinLiveWS; try{w.onclose=null;w.close();}catch(e){} _coinLiveWS=null; } if(_coinLiveRaf){ clearTimeout(_coinLiveRaf); _coinLiveRaf=null; } }
window.stopCoinLive=stopCoinLive;
function startCoinLive(sym,tf){ stopCoinLive(); if(!sym)return; var s=sym.toUpperCase()+'USDT', itv=tf||'1h', tok={}; _coinLiveWS=tok;
  function redraw(){ var r=window._coinR; if(!r)return; if(window._drawTool&&window._drawTool!=='move')return; if(window._chartPanning)return; var cv=document.querySelector('#coinChartCv'); if(cv&&typeof drawStockChart==='function')drawStockChart(cv,r); }
  /* 실시간 = 바이낸스 선물 소켓 (2026-10-26: 바이낸스가 시세 소켓을 /market/ws 로 옮겨 옛 /ws 주소는 조용히 0건 → 차트가 트레이딩뷰를 못 따라옴)
     지수 봉(indexPriceKline, 1초마다) = 봉 모양, 선물 봉(kline) = 거래량. 차트가 지수가 아니면(지수 못 받은 코인) 선물 봉으로 모양까지.
     소켓이 5초 넘게 조용하면 예전처럼 3초 간격으로 마지막 2봉을 다시 받는다. */
  var last=0, pend=null, drawT=0;
  function put(kt,o,h,l,c,v){ var r=window._coinR; if(!r||r.c!==sym||!r._candles||!r._candles.length)return; var cs=r._candles, lb=cs[cs.length-1];
    if(lb[0]===kt){ if(o!=null){ lb[1]=o; lb[2]=h; lb[3]=l; lb[4]=c; r.px=c; } if(v!=null)lb[5]=v; }
    else if(kt>lb[0]&&o!=null){ cs.push([kt,o,h,l,c,v||0]); if(cs.length>600)cs.shift(); r.px=c; }
    var now=Date.now(); if(now-drawT>250){ drawT=now; redraw(); } else if(!pend){ pend=setTimeout(function(){ pend=null; drawT=Date.now(); redraw(); },250); } }
  function poll(){ if(_coinLiveWS!==tok)return; if(Date.now()-last<5000){ _coinLiveRaf=setTimeout(poll,3000); return; }
    _coinIdxKlines(s,itv,2).then(function(a){ if(_coinLiveWS!==tok)return; if(Array.isArray(a))a.forEach(function(k){ put(k[0],+k[1],+k[2],+k[3],+k[4],+k[5]); }); _coinLiveRaf=setTimeout(poll,3000); }); }
  try{ var lo=s.toLowerCase(), ws=new WebSocket('wss://fstream.binance.com/market/stream?streams='+lo+'@indexPriceKline_'+itv+'/'+lo+'@kline_'+itv); tok.ws=ws;
    ws.onmessage=function(e){ if(_coinLiveWS!==tok)return; var m; try{ m=JSON.parse(e.data); }catch(x){ return; } var k=m&&m.data&&m.data.k; if(!k)return; last=Date.now(); var r=window._coinR, isIdx=(m.stream||'').indexOf('indexPrice')>=0;
      if(isIdx){ if(r&&r._idx)put(k.t,+k.o,+k.h,+k.l,+k.c,null); } else { if(r&&r._idx)put(k.t,null,null,null,null,+k.v); else put(k.t,+k.o,+k.h,+k.l,+k.c,+k.v); } };
    ws.onclose=function(){ if(_coinLiveWS===tok)setTimeout(function(){ if(_coinLiveWS===tok){ var r=window._coinR; startCoinLive(sym,itv); } },3000); };
  }catch(e){}
  _coinLiveRaf=setTimeout(poll,5000);
}
window.startCoinLive=startCoinLive;
/* ── C. 차트 종류(캔들/하이킨아시/라인) + 로그 스케일 ── */
window.setChartType=function(t){ window._chartType=t; try{localStorage.setItem('coinChartType',t);}catch(e){} document.querySelectorAll('.ctypebtn').forEach(function(b){b.classList.toggle('on',b.dataset.ct===t);}); var cv=document.querySelector('#coinChartCv'); if(cv&&window._coinR&&typeof drawStockChart==='function')drawStockChart(cv,window._coinR); };
window.toggleChartLog=function(){ window._chartLog=!window._chartLog; try{localStorage.setItem('coinChartLog',window._chartLog?'1':'0');}catch(e){} var b=document.querySelector('#ctLogBtn'); if(b)b.classList.toggle('on',window._chartLog); var cv=document.querySelector('#coinChartCv'); if(cv&&window._coinR&&typeof drawStockChart==='function')drawStockChart(cv,window._coinR); };
/* ── 4. 바 리플레이 (과거를 한 봉씩 재생 · 하인드사이트 없이 연습) ── */
function _replayRender(){ var r=window._coinR; if(!r)return; var cv=document.querySelector('#coinChartCv'); if(cv&&typeof drawStockChart==='function')drawStockChart(cv,r); }
function _replayBar(){ var el=document.querySelector('#replayCtl'); if(!el)return; if(!window._replayOn){ el.innerHTML=''; return; } var r=window._coinR, max=(r&&r._candles?r._candles.length-1:0), cur=window._replayCut||0; var dt=(r&&r._candles&&r._candles[cur])?new Date(r._candles[cur][0]):null; var dl=dt?((dt.getMonth()+1)+'/'+dt.getDate()+' '+('0'+dt.getHours()).slice(-2)+':'+('0'+dt.getMinutes()).slice(-2)):''; var playing=!!window._replayTimer;
  el.innerHTML='<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;background:var(--panel2);border:1px solid var(--line2);border-radius:10px;padding:8px 10px;margin:0 0 10px"><b style="font-size:12.5px">🎬 리플레이</b><button class="tf" onclick="replayStep(-1)" style="padding:4px 10px;font-size:12px">◀ 이전</button><button class="tf" onclick="replayPlay()" style="padding:4px 10px;font-size:12px">'+(playing?'⏸ 정지':'▶ 재생')+'</button><button class="tf" onclick="replayStep(1)" style="padding:4px 10px;font-size:12px">다음 ▶</button><span class="muted" style="font-size:12px">'+(cur+1)+' / '+(max+1)+' · '+dl+'</span><button class="tf" onclick="replayEnd()" style="margin-left:auto;padding:4px 10px;font-size:12px">✕ 종료</button></div><div class="muted" style="font-size:11px;margin:-4px 0 8px;line-height:1.5">과거의 그 시점까지만 보여줘요 — 다음에 어떻게 될지 <b>가리고</b> 판단 연습(하인드사이트 없이).</div>'; }
window.replayStart=function(){ var r=window._coinR; if(!r||!r._candles||r._candles.length<40)return; window._replayOn=true; window._replayCut=Math.max(25,r._candles.length-60); window._chartPan=0; if(typeof stopCoinLive==='function')stopCoinLive(); _replayRender(); _replayBar(); };
window.replayStep=function(d){ var r=window._coinR; if(!r||!window._replayOn||!r._candles)return; var max=r._candles.length-1; window._replayCut=Math.max(25,Math.min(max,(window._replayCut==null?max:window._replayCut)+d)); _replayRender(); _replayBar(); if(window._replayCut>=max&&window._replayTimer)window.replayPause(); };
window.replayPlay=function(){ if(window._replayTimer){ window.replayPause(); return; } window._replayTimer=setInterval(function(){ window.replayStep(1); },700); _replayBar(); };
window.replayPause=function(){ if(window._replayTimer){ clearInterval(window._replayTimer); window._replayTimer=null; } _replayBar(); };
window.replayEnd=function(){ window.replayPause(); window._replayOn=false; window._replayCut=null; var r=window._coinR; if(r&&r.c&&typeof startCoinLive==='function')startCoinLive(r.c,window._coinTF||'1h'); _replayRender(); _replayBar(); };
/* 📓 매매 일지 (localStorage, 종목 공용) */
function _cjLoad(){ try{return JSON.parse(localStorage.getItem('coinTrades')||'[]');}catch(e){return [];} }
function _cjSave(t){ try{localStorage.setItem('coinTrades',JSON.stringify(t));}catch(e){} }
window.coinLogTrade=function(){ var g=function(id){return (document.getElementById(id)||{}).value||'';}; var sg=window._csig||{};
  var en=+g('cEntry')||(sg.entry||0), st=+g('cStop')||(sg.stop||0), tg=sg.target||0, sym=_coinCur||'';
  if(!sym||!(en>0)){ alert('진입가가 필요합니다(계산기에 입력).'); return; }
  var memo=prompt('진입 근거 메모 (선택)')||''; var t=_cjLoad();
  t.unshift({id:Date.now(),sym:sym,dir:(sg.dir||'long'),en:en,st:st,tg:tg,memo:memo.trim(),status:'open',exitP:null,pnl:null,lesson:''});
  _cjSave(t); renderCoinJournal(); var jr=$('#cJournal'); if(jr)jr.scrollIntoView({block:'center',behavior:'smooth'}); };
window.coinCloseTrade=function(id){ var t=_cjLoad(), it=t.find(function(x){return x.id===id;}); if(!it)return;
  var ex=prompt('청산가 입력 ('+it.sym+' '+(it.dir==='long'?'롱':'숏')+' · 진입 '+it.en+')'); if(ex==null)return; ex=+ex; if(!(ex>0)){alert('숫자를 입력하세요');return;}
  it.pnl=it.dir==='long'?(ex-it.en)/it.en*100:(it.en-ex)/it.en*100; it.status='closed'; it.exitP=ex;
  var ls=prompt('이번 매매에서 배운 점 (복기 · 선택)'); it.lesson=(ls||'').trim(); _cjSave(t); renderCoinJournal(); };
window.coinDelTrade=function(id){ if(!confirm('이 기록을 삭제할까요?'))return; _cjSave(_cjLoad().filter(function(x){return x.id!==id;})); renderCoinJournal(); };
/* 📊 매매일지 인사이트 — 내 성향 자기점검(교육용, 매매지시 아님) */
function _journalInsights(trades){ var cl=(trades||[]).filter(function(x){return x.status==='closed'&&x.pnl!=null;}); if(cl.length<3)return null; var out=[];
  function wr(a){ return a.length?a.filter(function(x){return x.pnl>0;}).length/a.length*100:null; }
  var L=cl.filter(function(x){return x.dir==='long';}), S=cl.filter(function(x){return x.dir==='short';});
  if(L.length>=2&&S.length>=2){ var wl=wr(L),ws=wr(S); if(Math.abs(wl-ws)>=20)out.push('<b>'+(wl>ws?'롱':'숏')+'</b>에서 승률이 높아요(롱 '+wl.toFixed(0)+'% · 숏 '+ws.toFixed(0)+'%). 약한 쪽은 진입 조건을 더 깐깐하게.'); }
  var noStop=cl.filter(function(x){return !x.st;});
  if(noStop.length>=2){ var avgNo=noStop.reduce(function(s,x){return s+x.pnl;},0)/noStop.length; out.push('<b>손절 없이</b> 들어간 매매 '+noStop.length+'건 평균 '+(avgNo>=0?'+':'')+avgNo.toFixed(1)+'%'+(avgNo<0?' — 손절 미설정이 손실로 이어지는 패턴.':'.')); }
  var wins=cl.filter(function(x){return x.pnl>0;}), loss=cl.filter(function(x){return x.pnl<0;});
  if(wins.length&&loss.length){ var aw=wins.reduce(function(s,x){return s+x.pnl;},0)/wins.length, al=Math.abs(loss.reduce(function(s,x){return s+x.pnl;},0)/loss.length); out.push('평균 이익 <b class="up">+'+aw.toFixed(1)+'%</b> vs 평균 손실 <b class="down">−'+al.toFixed(1)+'%</b>'+(al>aw*1.2?' — <b>손실이 더 커요</b>. 손절을 더 빨리(손익비 관리).':' — 손익비 양호 👍')); }
  var streak=0,mx=0,i; for(i=0;i<cl.length;i++){ if(cl[i].pnl<0){streak++;if(streak>mx)mx=streak;}else streak=0; }
  if(mx>=3)out.push('<b>연속 손실 최대 '+mx+'회</b> 기록 — 연속 손실 땐 <b>사이즈 축소·휴식</b>이 정석.');
  var les=cl.filter(function(x){return x.lesson;}).length; out.push('복기(배운 점) 기록 <b>'+les+'/'+cl.length+'</b>건'+(les<cl.length*0.5?' — <b>복기율</b>을 높이면 실력이 빨리 늘어요.':' — 복기 습관 좋아요 👍'));
  return out.slice(0,5); }
function renderCoinJournal(){ var el=$('#cJournal'); if(!el)return; var t=_cjLoad(), closed=t.filter(function(x){return x.status==='closed';});
  var _ins=_journalInsights(t), _insHtml=(_ins&&_ins.length)?('<div style="background:var(--panel2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;margin-bottom:10px"><div style="font-weight:800;font-size:13px;margin-bottom:6px">📊 내 매매 패턴 <span class="muted" style="font-weight:400;font-size:11px">· 교육용 자기점검</span></div><ul style="margin:0;padding-left:17px;font-size:12.5px;line-height:1.6;display:flex;flex-direction:column;gap:5px">'+_ins.map(function(x){return '<li>'+x+'</li>';}).join('')+'</ul></div>'):'';
  var wins=closed.filter(function(x){return x.pnl>0;}).length, wr=closed.length?wins/closed.length*100:0, sumPnl=closed.reduce(function(s,x){return s+(x.pnl||0);},0);
  var rs=closed.map(function(x){ if(!x.st)return null; var risk=Math.abs(x.en-x.st)/x.en*100; return risk?x.pnl/risk:null; }).filter(function(v){return v!=null;});
  var sumR=rs.reduce(function(s,v){return s+v;},0);
  var sc=function(k,v,c){return '<div style="flex:1;min-width:70px;text-align:center;padding:8px 4px;background:var(--panel2);border:1px solid var(--line);border-radius:9px"><div class="muted" style="font-size:10.5px;font-weight:700">'+k+'</div><div class="'+(c||'')+'" style="font-size:15px;font-weight:800;margin-top:2px">'+v+'</div></div>';};
  var stats='<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">'+sc('총 기록',t.length+'건')+sc('청산',closed.length+'건')+sc('승률',closed.length?wr.toFixed(0)+'%':'—',closed.length?(wr>=50?'up':'down'):'')+sc('누적 손익',(sumPnl>=0?'+':'')+sumPnl.toFixed(1)+'%',closed.length?(sumPnl>=0?'up':'down'):'')+sc('누적 R',(sumR>=0?'+':'')+sumR.toFixed(1)+'R',rs.length?(sumR>=0?'up':'down'):'')+'</div>';
  if(!t.length){ el.innerHTML=stats+'<div class="muted" style="font-size:12px;padding:4px 0">아직 기록이 없어요. 위 🧮 계산기의 <b>📓 이 설정 일지에 기록</b>을 눌러 진입 근거를 남기고, 청산 후 복기하세요.</div>'; return; }
  el.innerHTML=stats+_insHtml+t.map(function(x){ var dc=x.dir==='long'?'up':'down', dn=x.dir==='long'?'롱':'숏';
    var head='<div style="display:flex;justify-content:space-between;align-items:center;font-weight:700"><span><b class="'+dc+'">'+dn+'</b> '+esc(x.sym)+'</span>'+(x.status==='closed'?'<span class="num '+(x.pnl>=0?'up':'down')+'">'+(x.pnl>=0?'+':'')+x.pnl.toFixed(2)+'%</span>':'<span style="font-size:11px;color:var(--gold);font-weight:800">진행중</span>')+'</div>';
    var lv='진입 '+x.en+(x.st?' · 손절 '+x.st:'')+(x.tg?' · 목표 '+(+x.tg).toFixed(4):'')+(x.exitP?' · 청산 '+x.exitP:'');
    var memo=x.memo?'<div class="muted" style="font-size:11.5px;margin-top:4px">📝 '+esc(x.memo)+'</div>':'';
    var lesson=x.lesson?'<div style="font-size:11.5px;margin-top:3px;color:var(--gold)">💡 '+esc(x.lesson)+'</div>':'';
    var btns='<div style="display:flex;gap:5px;margin-top:7px">'+(x.status==='open'?'<button class="tf" style="padding:4px 9px;font-size:11px" onclick="coinCloseTrade('+x.id+')">청산 기록</button>':'')+'<button class="tf" style="padding:4px 9px;font-size:11px" onclick="coinDelTrade('+x.id+')">삭제</button></div>';
    return '<div class="lqcard" style="margin-top:8px">'+head+'<div class="muted" style="font-size:12px;margin-top:3px">'+lv+'</div>'+memo+lesson+btns+'</div>'; }).join('');
}
window.renderCoinJournal=renderCoinJournal;
/* 🔬 백테스트 — 지표 정직 검증 */
function _cjSlope(v){var n=v.length,sx=0,sy=0,sxy=0,sxx=0;for(var i=0;i<n;i++){sx+=i;sy+=v[i];sxy+=i*v[i];sxx+=i*i;}var den=n*sxx-sx*sx;return den?(n*sxy-sx*sy)/den:0;}
window.runCoinBacktest=async function(){ var bt=$('#cBtBox'); if(!bt)return; var sym=_coinCur; if(!sym)return; bt.innerHTML='<div class="muted" style="font-size:12px">과거 500봉 분석 중…</div>';
  try{ var kl=await fetch('https://fapi.binance.com/fapi/v1/klines?symbol='+sym+'USDT&interval=4h&limit=500').then(function(r){return r.json();});
    if(!Array.isArray(kl)||kl.length<80){bt.innerHTML='<div class="muted" style="font-size:12px">데이터가 부족합니다.</div>';return;}
    var cl=kl.map(function(k){return +k[4];}), fwd=6, osN=0,osUp=0,osSum=0,obN=0,obDn=0,obSum=0,upN=0,upUp=0;
    for(var i=30;i<cl.length-fwd;i++){ var rsi=_cRsi(cl.slice(0,i+1),14), ret=(cl[i+fwd]-cl[i])/cl[i]*100;
      if(rsi!=null){ if(rsi<=30){osN++; if(ret>0)osUp++; osSum+=ret;} if(rsi>=70){obN++; if(ret<0)obDn++; obSum+=ret;} }
      if(_cjSlope(cl.slice(i-30,i+1))>0){upN++; if(ret>0)upUp++;} }
    var P=function(a,b){return b?a/b*100:0;};
    var verdict=function(prob,n){ if(n<8)return '<span class="muted">표본 부족('+n+')</span>'; if(prob>=58)return '<span class="up">신뢰할만(엣지 있음)</span>'; if(prob<=42)return '<span class="down">오히려 반대로 감</span>'; return '<span class="down">엣지 약함 · 동전던지기</span>'; };
    var R=function(k,v){return '<div class="lqrow"><span class="muted" style="max-width:52%">'+k+'</span><span class="num" style="font-size:12px;text-align:right">'+v+'</span></div>';};
    bt.innerHTML='<div class="lqh">🔬 이 지표, 과거에 맞았나? <span class="muted" style="font-weight:400">('+esc(sym)+' · 4h·500봉 · 이후 24h)</span></div>'
      +R('과매도(RSI≤30) 후 반등', osN+'회 · 상승 '+P(osUp,osN).toFixed(0)+'% · 평균 '+(osN?(osSum/osN).toFixed(2):'0')+'%<br>'+verdict(P(osUp,osN),osN))
      +R('과매수(RSI≥70) 후 하락', obN+'회 · 하락 '+P(obDn,obN).toFixed(0)+'% · 평균 '+(obN?(obSum/obN).toFixed(2):'0')+'%<br>'+verdict(P(obDn,obN),obN))
      +R('상승추세 방향 지속', '다음 24h 상승 '+P(upUp,upN).toFixed(0)+'%<br>'+verdict(P(upUp,upN),upN))
      +'<div class="muted" style="font-size:11px;margin-top:7px;line-height:1.5">⚠️ 과거 통계일 뿐 미래를 보장하지 않습니다. 확률이 50% 근처거나 표본이 적으면 그 지표는 이 종목에서 <b>신뢰도가 낮다</b>는 뜻이에요. 지표 맹신 금물.</div>';
  }catch(e){bt.innerHTML='<div class="muted" style="font-size:12px">분석에 실패했어요.</div>';}
};
function setMode(m){ coinMode=(m==='coin'); renderIdxBar(); if(m!=='coin')closeCoin();
  try{ var _rt=document.documentElement; // 코인 모드는 다크 터미널 느낌으로 기본 전환, 나가면 원복
    if(coinMode){ if(window._preCoinTheme===undefined)window._preCoinTheme=_rt.getAttribute('data-theme'); _rt.setAttribute('data-theme','dark'); }
    else if(window._preCoinTheme!==undefined){ if(window._preCoinTheme)_rt.setAttribute('data-theme',window._preCoinTheme); else _rt.removeAttribute('data-theme'); window._preCoinTheme=undefined; } }catch(e){}
  $$('.segmode button').forEach(function(b){b.classList.toggle('on',b.dataset.m===m);});
  var strip=$('#idxstrip'); if(strip)strip.style.display=coinMode?'none':''; document.body.classList.toggle('coin-on',!!coinMode);
  _applyCoinMenu(coinMode); // 코인 모드 전용 상단 메뉴(홈/RADAR/섹터/뉴스/관심/기초)
  var db=$('#demoban'); if(db)db.style.display=(coinMode||(useReal&&!_proxyDown))?'none':''; // 12/29: 이미 연결된 뒤 주식 모드로 들어오면 안내가 다시 떠 안 사라지던 문제
  var brf=$('#brief'); if(brf)brf.style.display=coinMode?'none':'';           // 주식 브리핑은 코인 모드에서 숨김
  var brb=$('#briefBoard'); if(brb)brb.style.display=coinMode?'none':'';       // 증시 요약·안내도 코인 모드에서 숨김
  var ecl=$('#econCal'); if(ecl)ecl.style.display=coinMode?'none':'';           // 경제 일정도 코인 모드에서 숨김
  var msum=$('#marketSummary'); if(msum)msum.style.display=coinMode?'none':'';  // 주식 시장요약도 숨김
  var _glc=$('#glance'); if(_glc){ var _onHome=$('#v-home')&&$('#v-home').classList.contains('on'); _glc.style.display=(coinMode||!_onHome)?'none':''; if(!coinMode&&_onHome)renderGlance(); document.body.classList.toggle('home-glance',!coinMode&&_onHome); }
  $$('.view').forEach(function(v){v.classList.remove('on');});
  if(coinMode){ $('#v-coin').classList.add('on'); openCoinTerminal(); coinNav('home'); }
  else { $('#v-home').classList.add('on'); $$('#menu a').forEach(function(a){a.classList.toggle('on',a.dataset.v==='home');}); _renderTabbar('home'); }
  _renderSubtabs(coinMode?'':'home'); if(coinMode)_ctabCur='home'; _renderTabbar('home');
  window.scrollTo({top:0,behavior:'smooth'});
  if(typeof mountHomeAsk==='function'){ try{ mountHomeAsk('#aiAsk','stock'); }catch(e){} }
}
/* 코인 모드 = VANTOR 터미널을 화면에 꽉 차게(full-bleed, 창 아닌 통째 임베드) */
/* 코인 모드 = VANTOR 네이티브 코인 대시보드(주식과 동일 디자인) */
function openCoinTerminal(){
  if(typeof loadCoins==='function')loadCoins();
  if(typeof initCards==='function')setTimeout(initCards,300); // 코인 카드에도 접기 버튼·접힘상태 적용
  if(!window._coinTimer)window._coinTimer=setInterval(function(){ if(coinMode&&typeof loadCoins==='function')loadCoins(); },60000);
}
$$('.segmode button').forEach(function(b){ b.onclick=function(){ setMode(b.dataset.m); }; });

/* ═══════════════════════════════════════════════════════════
   LEARN 탭 — 교육용 학습 콘텐츠 (캔들·패턴·지표·매매원칙·엘리엇 파동)
   ※ 전부 공개된 표준 기술적 분석 개념을 VANTOR가 독자 서술. 매매 신호 아님.
   ═══════════════════════════════════════════════════════════ */
var _learnTab='basic';
/* 캔들 SVG — vals 0..118(위=0). up:true=상승(빨강)/false=하락(파랑)/null=중립(골드) */
function lc(o){ var W=64,H=118,cx=32,bw=o.bw||22;
  var col=o.up===true?'var(--up)':o.up===false?'var(--down)':'var(--gold)';
  var bt=Math.min(o.bt,o.bb),bb=Math.max(o.bt,o.bb),bh=Math.max(bb-bt,2.4);
  return '<svg width="'+(o.w||62)+'" height="'+(o.h||116)+'" viewBox="0 0 '+W+' '+H+'">'
    +'<line x1="'+cx+'" y1="'+o.h0+'" x2="'+cx+'" y2="'+o.l0+'" stroke="'+col+'" stroke-width="5" stroke-linecap="round"/>'
    +'<rect x="'+(cx-bw/2)+'" y="'+bt+'" width="'+bw+'" height="'+bh+'" rx="3.5" fill="'+col+'"/></svg>'; }
function ltile(svg,nm,ds,tone){ var b=tone==='up'?'lb-up':tone==='down'?'lb-down':'lb-neu';
  var lbl=tone==='up'?'상승 반전':tone==='down'?'하락 반전':'관망/전환';
  return '<div class="ltile">'+svg+'<div class="nm">'+nm+'</div><div class="ds">'+ds+'</div><span class="lbadge '+b+'">'+lbl+'</span></div>'; }
function lpath(pts,col,neck){ var nl=neck?'<line x1="'+neck[0]+'" y1="'+neck[1]+'" x2="'+neck[2]+'" y2="'+neck[1]+'" stroke="var(--sub)" stroke-width="2" stroke-dasharray="5 4"/>':'';
  return '<svg width="100%" height="120" viewBox="0 0 240 130" preserveAspectRatio="xMidYMid meet"><polyline points="'+pts+'" fill="none" stroke="'+col+'" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>'+nl+'</svg>'; }

function learnBasic(){
  return '<div class="lcard"><h3>차트의 3대 기본</h3><p class="lead">보조지표 다 끄고 이 3개만 제대로 봐도 절반은 먹고 들어갑니다.</p>'
    +'<div class="lrow"><div class="ic">🕯</div><div><p class="tt">캔들 (Candlestick)</p><p class="bd">한 봉의 <b>시가·고가·저가·종가</b>. 종가&gt;시가면 <b>양봉(빨강)</b>, 종가&lt;시가면 <b>음봉(파랑)</b>. 캔들 하나만 보지 말고 <b>위치·거래량·추세</b>를 함께.</p></div></div>'
    +'<div class="lrow"><div class="ic">📐</div><div><p class="tt">이동평균선 (MA)</p><p class="bd">일정 기간 평균가를 이은 선. 주가가 MA <b>위=상승추세</b>, <b>아래=하락추세</b>. 5·20·60·120일을 많이 씀. VANTOR 차트엔 MA5·20·60이 겹쳐 그려집니다.</p></div></div>'
    +'<div class="lrow"><div class="ic">📊</div><div><p class="tt">거래량 (Volume)</p><p class="bd">얼마나 많은 사람이 참여했나. 가격 움직임은 <b>반드시 거래량으로 검증</b> — 돌파 + 대량거래 = 신뢰.</p></div></div></div>'
    +'<div class="lcard"><h3>🎯 confluence — 신호 겹침이 핵심</h3><p class="lead">한 지표만 믿지 마세요. <b>여러 신호가 같은 방향</b>을 가리킬 때가 진짜 자리입니다.</p>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.7">예) <b style="color:var(--ink)">지지 구간 + RSI 과매도 + 반전 캔들 + 거래량 증가</b> → 네 가지가 겹치면 신뢰도가 높아집니다. VANTOR RADAR의 100점 점수도 같은 원리 — 여러 지표를 합산해 평가합니다.</p></div>'
    +'<div class="lcard"><h3>◆ VANTOR로 바로 실습</h3><p class="lead">배운 걸 실제 시장에서 확인해보세요.</p><div class="chips" style="display:flex;flex-wrap:wrap;gap:8px">'
    +'<span class="rulechip" style="cursor:pointer;background:var(--gold);color:#3a2c07" onclick="showView(\'radar\')">🎯 지금 강한 종목 RADAR →</span>'
    +'<span class="rulechip" style="cursor:pointer" onclick="showView(\'stock\')">🕯 종목 차트에서 이평·거래량 보기 →</span>'
    +'<span class="rulechip" style="cursor:pointer" onclick="showView(\'market\')">🌊 오늘 시장 흐름 →</span>'
    +'</div></div>';
}
function learnCandle(){
  var anat='<div class="ltile">'+lc({h0:10,bt:30,bb:74,l0:106,up:true,bw:36,w:88,h:120})+'<div class="nm" style="color:var(--up)">양봉 (상승)</div><div class="ds">종가 &gt; 시가 · 매수세 우위<br>위꼬리·몸통·아래꼬리</div></div>'
    +'<div class="ltile">'+lc({h0:10,bt:30,bb:74,l0:106,up:false,bw:36,w:88,h:120})+'<div class="nm" style="color:var(--down)">음봉 (하락)</div><div class="ds">종가 &lt; 시가 · 매도세 우위<br>몸통이 길수록 힘이 강함</div></div>';
  var REV=[
    {nm:'망치형',ds:'바닥에서 긴 아래꼬리',tone:'up',s:{h0:18,bt:22,bb:46,l0:108,up:true,bw:26}},
    {nm:'역망치형',ds:'바닥에서 긴 위꼬리',tone:'up',s:{h0:10,bt:70,bb:94,l0:100,up:true,bw:26}},
    {nm:'교수형',ds:'천장의 망치 모양',tone:'down',s:{h0:18,bt:22,bb:46,l0:108,up:false,bw:26}},
    {nm:'유성형',ds:'천장의 역망치',tone:'down',s:{h0:10,bt:70,bb:94,l0:100,up:false,bw:26}},
    {nm:'도지',ds:'몸통 거의 없음·힘의 균형',tone:'neu',s:{h0:16,bt:57,bb:60,l0:104,up:null,bw:34}},
    {nm:'잠자리도지',ds:'바닥 반전 유력',tone:'up',s:{h0:20,bt:20,bb:23,l0:108,up:true,bw:34}},
    {nm:'장대양봉',ds:'강한 매수 유입',tone:'up',s:{h0:12,bt:16,bb:104,l0:110,up:true,bw:30}},
    {nm:'장대음봉',ds:'강한 매도 출회',tone:'down',s:{h0:12,bt:16,bb:104,l0:110,up:false,bw:30}}
  ];
  return '<div class="lcard"><h3>캔들 기본 구조</h3><p class="lead">몸통 = 시가~종가, 꼬리 = 밀렸다 되돌아온 흔적. 한국식(상승=빨강 / 하락=파랑).</p><div class="lgrid lg2">'+anat+'</div></div>'
    +'<div class="lcard"><h3>반전 신호 캔들 8종</h3><p class="lead">바닥/천장에서 나오면 추세 전환 힌트 — <b>거래량 급증과 함께</b> 나와야 신뢰도 ↑.</p>'
    +'<div class="lgrid lg4">'+REV.map(function(p){return ltile(lc(p.s),p.nm,p.ds,p.tone);}).join('')+'</div>'
    +'<div class="llegend"><span><i class="lsw" style="background:var(--up)"></i> 상승 반전</span><span><i class="lsw" style="background:var(--down)"></i> 하락 반전</span><span><i class="lsw" style="background:var(--gold)"></i> 관망/전환</span></div>'
    +'<div style="margin-top:14px"><span class="rulechip" style="cursor:pointer;background:var(--gold);color:#3a2c07" onclick="showView(\'stock\')">🕯 차트에서 캔들을 눌러 \'속 보기\' 실습 →</span></div></div>';
}
function learnPattern(){
  var CH=[
    {nm:'헤드앤숄더',ds:'천장 3봉, 가운데 최고 → 하락 전환',tone:'down',pts:'0,120 40,66 70,92 118,26 168,92 200,66 240,120',neck:[40,92,200]},
    {nm:'역헤드앤숄더',ds:'바닥 3저점, 가운데 최저 → 상승 전환',tone:'up',pts:'0,10 40,74 70,48 118,104 168,48 200,74 240,10',neck:[40,48,200]},
    {nm:'쌍봉 (M)',ds:'같은 높이 두 번 못 뚫음 → 하락',tone:'down',pts:'0,120 48,36 96,92 148,36 200,92 240,120',neck:[48,92,200]},
    {nm:'쌍바닥 (W)',ds:'같은 바닥 두 번 지지 → 상승',tone:'up',pts:'0,12 48,104 96,52 148,104 200,52 240,12',neck:[48,52,200]},
    {nm:'상승 삼각수렴',ds:'고점 수평 + 저점 상승 → 위로 돌파 우세',tone:'up',pts:'0,110 40,40 80,40 118,74 158,40 198,54 240,40'},
    {nm:'하락 쐐기',ds:'고점·저점 하락하나 수렴 → 반등 가능',tone:'up',pts:'0,20 44,70 78,40 128,86 168,64 210,100 240,84'}
  ];
  return '<div class="lcard"><h3>차트 패턴 (여러 봉의 그림)</h3><p class="lead">며칠~몇 주에 걸쳐 그려지는 모양. <b>목선(넥라인) 돌파</b>가 확정 신호, 되돌림 지지 확인 후 진입이 안전.</p>'
    +'<div class="lgrid lg3">'+CH.map(function(p){var col=p.tone==='up'?'var(--up)':'var(--down)';var b=p.tone==='up'?'lb-up':'lb-down';var lbl=p.tone==='up'?'상승 반전':'하락 반전';
      return '<div class="ltile">'+lpath(p.pts,col,p.neck)+'<div class="nm">'+p.nm+'</div><div class="ds">'+p.ds+'</div><span class="lbadge '+b+'">'+lbl+'</span></div>';}).join('')+'</div>'
    +'<div class="llegend"><span><i class="lsw" style="background:var(--up)"></i> 상승 반전</span><span><i class="lsw" style="background:var(--down)"></i> 하락 반전</span></div></div>';
}
function structSwingSVG(){
  return '<svg width="100%" height="140" viewBox="0 0 260 150" preserveAspectRatio="xMidYMid meet">'
    +'<polyline points="14,120 60,40 100,86 150,22 195,70 246,14" fill="none" stroke="var(--sub)" stroke-width="3" stroke-linejoin="round"/>'
    +[['60,40','H','var(--up)'],['150,22','H','var(--up)']].map(function(p){var xy=p[0].split(',');return '<circle cx="'+xy[0]+'" cy="'+xy[1]+'" r="11" fill="var(--panel)" stroke="'+p[2]+'" stroke-width="2"/><text x="'+xy[0]+'" y="'+(+xy[1]+4)+'" text-anchor="middle" font-size="11" font-weight="800" fill="'+p[2]+'">'+p[1]+'</text>';}).join('')
    +[['100,86','L','var(--down)'],['195,70','L','var(--down)']].map(function(p){var xy=p[0].split(',');return '<circle cx="'+xy[0]+'" cy="'+xy[1]+'" r="11" fill="var(--panel)" stroke="'+p[2]+'" stroke-width="2"/><text x="'+xy[0]+'" y="'+(+xy[1]+4)+'" text-anchor="middle" font-size="11" font-weight="800" fill="'+p[2]+'">'+p[1]+'</text>';}).join('')
    +'<text x="60" y="20" text-anchor="middle" font-size="10" fill="var(--sub)">봉우리</text><text x="100" y="108" text-anchor="middle" font-size="10" fill="var(--sub)">골</text></svg>';
}
function structTrendSVG(up){
  var pts=up?'12,120 45,95 40,105 80,68 74,80 116,44 110,56 150,22':'12,22 45,48 40,38 80,72 74,60 116,96 110,84 150,120';
  return '<svg width="100%" height="120" viewBox="0 0 160 140" preserveAspectRatio="xMidYMid meet"><polyline points="'+pts+'" fill="none" stroke="'+(up?'var(--up)':'var(--down)')+'" stroke-width="3.2" stroke-linejoin="round"/></svg>';
}
function structBoxSVG(){
  return '<svg width="100%" height="120" viewBox="0 0 160 140" preserveAspectRatio="xMidYMid meet">'
    +'<line x1="8" y1="34" x2="152" y2="34" stroke="var(--down)" stroke-width="1.5" stroke-dasharray="5 4"/><line x1="8" y1="104" x2="152" y2="104" stroke="var(--up)" stroke-width="1.5" stroke-dasharray="5 4"/>'
    +'<polyline points="12,104 34,40 56,100 78,38 100,102 122,40 144,100" fill="none" stroke="var(--sub)" stroke-width="3" stroke-linejoin="round"/>'
    +'<text x="150" y="30" text-anchor="end" font-size="9" fill="var(--down)">저항</text><text x="150" y="118" text-anchor="end" font-size="9" fill="var(--up)">지지</text></svg>';
}
function structBreakSVG(){
  return '<svg width="100%" height="140" viewBox="0 0 260 150" preserveAspectRatio="xMidYMid meet">'
    +'<line x1="100" y1="86" x2="252" y2="86" stroke="var(--down)" stroke-width="1.4" stroke-dasharray="5 4"/>'
    +'<polyline points="14,120 60,50 100,86 150,34 200,96 246,120" fill="none" stroke="var(--up)" stroke-width="3" stroke-linejoin="round"/>'
    +'<polyline points="200,96 246,120" fill="none" stroke="var(--down)" stroke-width="3"/>'
    +'<circle cx="100" cy="86" r="10" fill="var(--panel)" stroke="var(--down)" stroke-width="2"/><text x="100" y="90" text-anchor="middle" font-size="10" font-weight="800" fill="var(--down)">직전 골</text>'
    +'<text x="214" y="112" font-size="12" fill="var(--down)" font-weight="800">✗ 이탈</text>'
    +'<text x="105" y="78" font-size="9" fill="var(--sub)">이 아래로 종가 이탈 = 구조 훼손 · 손절</text></svg>';
}
function structCloseSVG(){
  return '<svg width="100%" height="130" viewBox="0 0 260 150" preserveAspectRatio="xMidYMid meet">'
    +'<line x1="10" y1="52" x2="250" y2="52" stroke="var(--sub)" stroke-width="1.4" stroke-dasharray="5 4"/><text x="12" y="44" font-size="10" fill="var(--sub)">저항(스윙 고점)</text>'
    // 거부: 위꼬리만 넘고 종가는 아래
    +'<line x1="80" y1="30" x2="80" y2="96" stroke="var(--down)" stroke-width="3" stroke-linecap="round"/><rect x="70" y="62" width="20" height="30" rx="3" fill="var(--down)"/><text x="80" y="118" text-anchor="middle" font-size="10" fill="var(--down)">✗ 꼬리만 (거부)</text>'
    // 점령: 종가가 위로
    +'<line x1="180" y1="26" x2="180" y2="80" stroke="var(--up)" stroke-width="3" stroke-linecap="round"/><rect x="170" y="30" width="20" height="30" rx="3" fill="var(--up)"/><text x="180" y="118" text-anchor="middle" font-size="10" fill="var(--up)">✓ 종가 돌파 (점령)</text></svg>';
}
function structZoneSVG(){
  return '<svg width="100%" height="150" viewBox="0 0 260 160" preserveAspectRatio="xMidYMid meet">'
    +'<rect x="30" y="18" width="200" height="54" fill="var(--down)" opacity="0.12"/><rect x="30" y="72" width="200" height="54" fill="var(--up)" opacity="0.12"/>'
    +'<line x1="30" y1="18" x2="230" y2="18" stroke="var(--down)" stroke-width="1.4" stroke-dasharray="5 4"/><text x="34" y="14" font-size="9" fill="var(--down)">스윙 고점</text>'
    +'<line x1="30" y1="72" x2="230" y2="72" stroke="var(--gold)" stroke-width="1.6"/><text x="34" y="68" font-size="9" fill="var(--gold)">절반선(50%)</text>'
    +'<line x1="30" y1="126" x2="230" y2="126" stroke="var(--up)" stroke-width="1.4" stroke-dasharray="5 4"/><text x="34" y="138" font-size="9" fill="var(--up)">스윙 저점</text>'
    +'<text x="228" y="48" text-anchor="end" font-size="11" font-weight="800" fill="var(--down)">프리미엄 · 매도 자리</text>'
    +'<text x="228" y="104" text-anchor="end" font-size="11" font-weight="800" fill="var(--up)">디스카운트 · 매수 자리</text></svg>';
}
function structImpulseSVG(){
  return '<svg width="100%" height="140" viewBox="0 0 260 150" preserveAspectRatio="xMidYMid meet">'
    +'<line x1="60" y1="60" x2="250" y2="60" stroke="var(--sub)" stroke-width="1" stroke-dasharray="4 4" opacity="0.6"/>'
    // 임펄스(긴 상승) + 되돌림(짧은 눌림), 얕게 유지되며 계단 상승
    +'<polyline points="14,124 60,58 92,84 140,34 168,58 214,18" fill="none" stroke="var(--up)" stroke-width="3.2" stroke-linejoin="round"/>'
    +'<text x="34" y="86" font-size="10" fill="var(--up)" font-weight="700">임펄스</text>'
    +'<text x="96" y="100" font-size="10" fill="var(--sub)">되돌림(얕음)</text>'
    +'<circle cx="92" cy="84" r="5" fill="var(--panel)" stroke="var(--up)" stroke-width="2"/><circle cx="168" cy="58" r="5" fill="var(--panel)" stroke="var(--up)" stroke-width="2"/>'
    +'<text x="248" y="14" text-anchor="end" font-size="10" fill="var(--up)" font-weight="800">건강한 상승추세</text></svg>';
}
function learnStruct(){
  return '<div class="lcard"><h3>🏗 봉우리와 골 — 모든 판단의 출발점</h3><p class="lead">차트 읽기는 두 점에서 시작합니다. <b>봉우리(스윙 고점)</b>와 <b>골(스윙 저점)</b>.</p>'
    +'<div class="wavebox">'+structSwingSVG()+'</div>'
    +'<div class="lrow"><div class="ic">🔺</div><div><p class="tt">봉우리 = 스윙 고점</p><p class="bd">그 봉의 <b>고가가 좌우 이웃 봉들의 고가보다 높은</b> 지점. 시장이 위에서 밀려 내려온 자리.</p></div></div>'
    +'<div class="lrow"><div class="ic">🔻</div><div><p class="tt">골 = 스윙 저점</p><p class="bd">그 봉의 <b>저가가 좌우보다 낮은</b> 지점. 매수세가 받쳐 되돌아온 자리.</p></div></div>'
    +'<p class="bd" style="color:var(--sub);font-size:12.5px;margin-top:6px">추세 판단·지지저항·손절 위치가 전부 이 두 점에서 출발합니다. (스윙 고점은 <b style="color:var(--ink)">오른쪽 봉이 닫혀야</b> 확정 — 확인엔 약간의 지연이 따릅니다)</p></div>'
    +'<div class="lcard"><h3>✅ \'넘었다\'의 기준 — 꼬리가 아니라 종가</h3><p class="lead">돌파를 꼬리로 판단하면 속고, 종가로 판단하면 속지 않습니다.</p>'
    +'<div class="wavebox">'+structCloseSVG()+'</div>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">• 위꼬리만 저항을 살짝 찌르고 <b style="color:var(--ink)">종가는 아래</b>로 마감 = <b class="down">거부(가짜 돌파)</b>. 시험만 한 것.<br>'
    +'• <b style="color:var(--ink)">종가가 저항 위</b>에서 마감 = <b class="up">점령(진짜 돌파)</b>. 자리를 차지한 것.<br>'
    +'크립토·단타일수록 꼬리 페이크가 잦아, <b style="color:var(--ink)">봉이 닫힌 종가</b>로 확인하는 습관이 손실을 크게 줄입니다.</p></div>'
    +'<div class="lcard"><h3>🎮 추세장 vs 박스장 — 먼저 "지금 어떤 게임인지" 묻기</h3><p class="lead">시장은 두 상태를 오갑니다. 상태에 맞지 않는 기법을 쓰면 양쪽에서 깎입니다.</p>'
    +'<div class="lgrid lg3">'
    +'<div class="ltile">'+structTrendSVG(true)+'<div class="nm" style="color:var(--up)">상승 추세</div><div class="ds">봉우리·골이 <b>계단식으로 높아짐</b></div></div>'
    +'<div class="ltile">'+structBoxSVG()+'<div class="nm" style="color:var(--gold)">박스(횡보)</div><div class="ds">비슷한 저항·지지 사이 <b>왕복</b></div></div>'
    +'<div class="ltile">'+structTrendSVG(false)+'<div class="nm" style="color:var(--down)">하락 추세</div><div class="ds">봉우리·골이 <b>계단식으로 낮아짐</b></div></div>'
    +'</div>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.7;margin-top:12px">시장은 생각보다 <b style="color:var(--ink)">오래 박스에 머뭅니다</b>. 추세용 기법(눌림목 매수 등)을 박스에서 휘두르면 위에서 사서 아래서 손절 — 양쪽에서 털립니다. <b style="color:var(--ink)">"추세냐 박스냐"</b>를 먼저 판단하고 기법을 골라야 합니다.</p></div>'
    +'<div class="lcard"><h3>🫁 추세의 호흡 — 임펄스와 되돌림</h3><p class="lead">추세는 <b>추세 방향으로 크게(임펄스)</b> 갔다가 <b>반대로 조금(되돌림)</b> 쉬며 나아갑니다.</p>'
    +'<div class="wavebox">'+structImpulseSVG()+'</div>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">되돌림의 <b style="color:var(--ink)">깊이</b>가 추세의 건강을 말해줍니다.<br>'
    +'• <b class="up">얕은 되돌림</b>(직전 고점 위에서 멈춤) = 매수세가 강함, 추세 <b>건강</b> → 눌림목 매수 유효.<br>'
    +'• <b class="down">깊은 되돌림</b>(직전 스윙 저점을 종가로 이탈) = 추세 <b>훼손</b> 신호 → 눌림 매수 근거 사라짐.<br>'
    +'즉 <b style="color:var(--ink)">"같은 버티기"라도</b> 얕게 눌리면 맞고, 깊게 무너지면 틀립니다. 되돌림 깊이가 홀딩/손절을 가릅니다.</p></div>'
    +'<div class="lcard"><h3>🔭 멀티 타임프레임 — 어느 화면이 진짜인가</h3><p class="lead">1분·5분·일봉 버튼은 캔들 하나가 담는 시간을 바꿉니다. 화면마다 그림이 달라 보여요.</p>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">같은 종목도 <b style="color:var(--ink)">15분봉은 상승, 5분봉은 하락</b>으로 보일 수 있습니다. 둘 다 진짜예요 — 보는 시간의 크기가 다를 뿐.<br>'
    +'• <b style="color:var(--ink)">큰 타임프레임</b>(일·주)으로 <b>방향(추세·구조)</b>을 정하고<br>'
    +'• <b style="color:var(--ink)">작은 타임프레임</b>(5·15분)으로 <b>진입 타이밍</b>을 잡습니다.<br>'
    +'큰 그림과 <b style="color:var(--ink)">반대로</b> 들어가면 손절나기 쉽습니다. "숲(큰 봉)에서 방향, 나무(작은 봉)에서 진입".</p>'
    +'<p class="bd" style="color:var(--sub);font-size:12.5px;margin-top:8px">🧩 <b style="color:var(--ink)">프랙탈</b>: 큰 봉 하나는 작은 봉 여러 개의 <b>요약</b>입니다(1시간봉 1개 = 15분봉 4개). 그래서 <b>같은 구조 문법</b>이 모든 봉에서 통합니다.</p>'
    +'<div style="margin-top:10px"><span class="rulechip" style="cursor:pointer" onclick="showView(\'stock\')">🔭 차트 봉 선택(1분·일·주)으로 큰흐름→진입 순서 보기 →</span></div></div>'
    +'<div class="lcard"><h3>💰 거래 범위 — 싼 절반에서 사고, 비싼 절반에서 판다</h3><p class="lead">스윙 고점~저점을 절반선으로 자르면, 지금 가격이 \'비싼 자리\'인지 \'싼 자리\'인지 보입니다.</p>'
    +'<div class="wavebox">'+structZoneSVG()+'</div>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">• 절반선 <b class="up">아래 = 디스카운트(싼 절반)</b> → 매수하기 유리한 자리<br>'
    +'• 절반선 <b class="down">위 = 프리미엄(비싼 절반)</b> → 매도(숏)하기 유리한 자리<br>'
    +'같은 목표가라도 <b style="color:var(--ink)">진입 자리에 따라 손익비가 뒤집힙니다</b>. 비싼 자리에서 매수하면 손절은 멀고 목표는 가까워요. 이건 반전 신호가 아니라 <b style="color:var(--ink)">\'자리 자격\' 필터</b>입니다.</p></div>'
    +'<div class="lcard"><h3>💥 구조가 깨지는 순간 = 손절 자리</h3><p class="lead">추세는 조건이 유지되는 동안만 살아있습니다. 그 조건이 깨지는 가격이 손절가.</p>'
    +'<div class="wavebox">'+structBreakSVG()+'</div>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">• <b style="color:var(--ink)">상승추세</b>는 \'고점 higher + 저점 higher\'가 유지되는 동안 유효. <b>직전 골(스윙 저점)을 종가로 이탈</b>하면 구조 훼손 → 손절은 그 골 살짝 아래.<br>'
    +'• <b style="color:var(--ink)">하락추세</b>는 반대 — 직전 봉우리를 종가로 <b>돌파</b>하면 훼손.<br>'
    +'• 핵심: <b style="color:var(--ink)">"내 판단이 틀렸음이 증명되는 가격"</b>이 곧 손절가입니다. 감이 아니라 구조로 정합니다.</p>'
    +'<div style="margin-top:12px"><span class="rulechip" style="cursor:pointer;background:var(--gold);color:#3a2c07" onclick="showView(\'stock\')">🏗 차트에서 봉우리·골 직접 찾아보기 →</span></div></div>';
}
function learnInd(){
  return '<div class="lcard"><h3>핵심 지표 5</h3><p class="lead">지표는 많을수록 신호가 충돌합니다. 아래 중 <b>2~3개</b>만 골라 쓰세요.</p>'
    +'<div class="lrow"><div class="ic">📐</div><div><p class="tt">이동평균선 · 골든/데드크로스</p><p class="bd">단기선이 장기선을 위로 뚫으면 <b style="color:var(--up)">골든크로스</b>, 아래로 뚫으면 <b style="color:var(--down)">데드크로스</b>. 팁: 골든크로스 <b>당일 추격 금지</b> → 며칠 뒤 20일선 되돌림 지지 확인 후.</p></div></div>'
    +'<div class="lrow"><div class="ic">📊</div><div><p class="tt">거래량</p><p class="bd">돌파에 <b>거래량이 실려야</b> 진짜. 가격은 오르는데 거래량이 줄면 힘 빠지는 신호(다이버전스).</p></div></div>'
    +'<div class="lrow"><div class="ic">🧭</div><div><p class="tt">지지 / 저항</p><p class="bd">\'선\'이 아니라 <b>폭 있는 구간</b>으로. <b>뚫린 저항은 이후 지지로 전환</b>.</p></div></div>'
    +'<div class="lrow"><div class="ic">⚡</div><div><p class="tt">RSI (속도)</p><p class="bd">0~100. <b>70 위=과매수</b>, <b>30 아래=과매도</b>. 강한 추세장에선 과매수에서 더 갈 수 있으니 단독 사용 금지.</p></div></div>'
    +'<div class="lrow"><div class="ic">〰️</div><div><p class="tt">MACD (모멘텀)</p><p class="bd">두 이평선 차이로 추세 힘·전환을 봄. 시그널선 상향 교차=상승 모멘텀.</p></div></div></div>'
    +'<div class="lcard"><h3>📦 매물대 · 거래량 프로파일</h3><p class="lead">가격축이 아니라 <b>거래량이 어느 가격대에 몰렸나</b>를 봅니다.</p>'
    +'<div class="wavebox">'+volProfileSVG()+'</div>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">과거 <b style="color:var(--ink)">거래량이 두껍게 쌓인 가격대 = 매물대</b>. 그 가격에 물린 사람·익절 대기자가 많아 힘이 셉니다.<br>'
    +'• 아래에서 올라와 만나면 → <b class="down">저항</b>(본전 오면 팔려는 매물)<br>'
    +'• 위에서 내려와 만나면 → <b class="up">지지</b>(싸지면 다시 사려는 대기)<br>'
    +'• <b style="color:var(--ink)">얇은 구간은 빠르게 통과</b>, 두꺼운 구간에서 싸움이 벌어집니다. 가장 두꺼운 지점을 POC(최대 거래가격)라 불러요.</p></div>';
}
/* 매물대(거래량 프로파일) 도해 — 가격대별 거래량 가로막대, 두꺼운 곳=매물대 */
function volProfileSVG(){
  var bars=[[30,18],[46,30],[62,52],[78,88],[94,72],[110,40],[126,24],[142,58],[158,34],[174,20]];
  var mx=88;
  return '<svg width="100%" height="150" viewBox="0 0 260 160" preserveAspectRatio="xMidYMid meet">'
    +bars.map(function(b){ var w=b[1]/mx*150, poc=b[1]>=mx; return '<rect x="30" y="'+b[0]+'" width="'+w+'" height="12" rx="2" fill="'+(poc?'var(--gold)':'var(--sub)')+'" opacity="'+(poc?1:0.5)+'"/>'; }).join('')
    +'<text x="188" y="98" font-size="10" font-weight="800" fill="var(--gold)">← POC (최대 매물대)</text>'
    +'<text x="30" y="12" font-size="9" fill="var(--sub)">↑ 가격 · 막대 길이 = 그 가격대 거래량</text></svg>';
}
function learnTips(){
  var T=[['사기 전에 손절가부터 정한다','진입 근거가 깨지는 가격 = 손절가. 예: 지지 50,000 → "종가 49,000 아래면 축소".'],
    ['손실은 짧게, 수익은 길게','손익비 2:1 이상만. -2%에서 끊고 +12%까지 끌고 가는 식.'],
    ['추격보다 되돌림 지지','돌파 직후 추격보다 20/60일선 눌림 지지 확인 후 진입 — 손절 기준이 명확해짐.'],
    ['지표는 2~3개만','5~6개 겹치면 신호 충돌 → 오히려 독. 명확히 해석 가능한 것만.'],
    ['스윙은 60일선이 마지노선','중기 추세 최종 방어선. 종가로 이탈하면 추세 훼손 의심.']];
  return '<div class="lcard"><h3>매매 실전 원칙</h3><p class="lead">기법보다 중요한 건 잃지 않는 습관. 초보 생존율을 올리는 순서.</p>'
    +T.map(function(t,i){return '<div class="ltip"><div class="n">'+(i+1)+'</div><div><p class="h">'+t[0]+'</p><p class="p">'+t[1]+'</p></div></div>';}).join('')+'</div>'
    +'<div class="lcard"><h3>진입 전 체크리스트</h3><div class="chips" style="display:flex;flex-wrap:wrap;gap:6px">'
    +['추세 방향은?','지지/저항 위치?','거래량 실렸나?','손절가 정했나?','손익비 2:1↑?','오늘 지표 발표 있나?'].map(function(c){return '<span class="rulechip" style="background:var(--panel2);color:var(--sub)">□ '+c+'</span>';}).join('')+'</div></div>'
    +'<div class="lcard"><h3>🎯 진입 — 어디서 방아쇠를 당기나</h3><p class="lead">아무 데서나 사지 않습니다. \'근거가 겹치는 자리\'에서 신호를 기다립니다.</p>'
    +'<div class="ltip"><div class="n">1</div><div><p class="h">큰 흐름과 같은 방향</p><p class="p">상위 타임프레임이 상승추세면 <b>매수만</b> 노립니다. 역방향 진입은 확률이 낮아요.</p></div></div>'
    +'<div class="ltip"><div class="n">2</div><div><p class="h">되돌림·지지 자리까지 기다림</p><p class="p">추격 대신 <b>디스카운트(싼 절반)·이평선·지지 구간</b>으로 눌릴 때. 자리가 좋아야 손절이 짧아집니다.</p></div></div>'
    +'<div class="ltip"><div class="n">3</div><div><p class="h">방아쇠는 확인 신호</p><p class="p">그 자리에서 <b>반전 캔들 + 거래량</b>, 또는 짧은 봉의 구조 전환(저점 높아짐)이 나올 때 진입. 근거 없이 미리 사지 않기.</p></div></div></div>'
    +'<div class="lcard"><h3>🛡 손절·수익 관리 — 산 다음이 진짜</h3><p class="lead">진입보다 어려운 건 그 뒤. 계획대로 지키는 게 실력입니다.</p>'
    +'<div class="ltip"><div class="n">1</div><div><p class="h">손절은 구조 아래 · 미리 걸어둠</p><p class="p">직전 스윙 저점 <b>살짝 아래</b>에 Stop-Market으로. 마음속 손절은 안 지켜집니다.</p></div></div>'
    +'<div class="ltip"><div class="n">2</div><div><p class="h">본절(브레이크이븐) 이동</p><p class="p">가격이 목표의 절반쯤 가면 손절을 <b>진입가로</b> 올려 \'잃지 않는 자리\'를 만듭니다.</p></div></div>'
    +'<div class="ltip"><div class="n">3</div><div><p class="h">추적 손절(트레일링)</p><p class="p">추세가 이어지면 손절을 <b>새로 생긴 스윙 저점 아래로</b> 따라 올려 수익을 지키며 끌고 갑니다.</p></div></div>'
    +'<div class="ltip"><div class="n">4</div><div><p class="h">분할 익절</p><p class="p">일부는 1차 목표에서 실현, 나머지는 추세에 태워 손익비를 극대화. 전부 한 곳에서 팔지 않기.</p></div></div></div>';
}
function learnMind(){
  var emo=[
    ['😱','FOMO · 추격매수','급등을 보고 "지금 안 사면 늦는다"며 꼭대기에 진입. 남이 사는 게 아니라 <b>내 근거</b>로 산다.'],
    ['🔥','뇌동 · 복수매매','잃고 흥분해 계획 없이 더 크게 베팅. <b>한 번의 감정 매매</b>가 수십 번의 수익을 지운다.'],
    ['💧','물타기','지는 포지션에 계속 추가 — 손절 근거를 무시하는 것. 평단만 낮아지고 손실은 커진다.'],
    ['🔁','오버트레이딩','안 해도 될 매매를 반복. 수수료·세금·펀딩이 계좌를 갉아먹는다.'],
    ['🪞','확증편향','내 포지션에 유리한 뉴스·차트만 본다. <b>반대 근거를 일부러</b> 찾아봐야 한다.']
  ];
  var mdd=[['−10%','+11%'],['−25%','+33%'],['−50%','+100%'],['−80%','+400%']];
  return '<div class="lcard"><h3>🧠 왜 \'아는데\' 못 지키나 — 손실회피</h3><p class="lead">매매의 승패는 대부분 분석이 아니라 <b>심리</b>에서 갈립니다. 트레이더의 74~89%가 잃고, 원인은 대체로 행동이에요.</p>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">사람은 <b style="color:var(--ink)">손실의 고통을 이익의 약 2배</b>로 느낍니다(손실회피). 그래서 무의식적으로:<br>'
    +'• <b class="down">지는 포지션은 오래</b> 붙든다 — "곧 오르겠지" 하며 더 떨어지길 기다림<br>'
    +'• <b class="up">이기는 포지션은 빨리</b> 던진다 — 작은 수익에 안도하며 도망<br>'
    +'이게 바로 <b style="color:var(--ink)">손익비를 거꾸로</b> 만드는 범인입니다(손실 크게·수익 작게). 규칙을 세우는 이유가 이 본능을 이기기 위해서예요.</p></div>'
    +'<div class="lcard"><h3>💥 계좌를 녹이는 감정 매매 5</h3><p class="lead">아래 5개만 피해도 생존율이 크게 오릅니다.</p>'
    +emo.map(function(x){return '<div class="lrow"><div class="ic">'+x[0]+'</div><div><p class="tt">'+x[1]+'</p><p class="bd">'+x[2]+'</p></div></div>';}).join('')+'</div>'
    +'<div class="lcard"><h3>💰 자금관리 — 실력보다 생존이 먼저</h3><p class="lead">고수와 하수를 가르는 건 기법이 아니라 <b>한 번에 얼마를 거느냐</b>입니다.</p>'
    +'<div class="ltip"><div class="n">1</div><div><p class="h">1~2% 룰</p><p class="p">한 매매의 <b>손실</b>이 계좌의 1~2%를 넘지 않게. <b>수량 = 허용손실 ÷ (진입가−손절가)</b>. 이러면 10연패해도 계좌 대부분이 남아요.</p></div></div>'
    +'<div class="ltip"><div class="n">2</div><div><p class="h">최대낙폭(MDD)의 함정</p><p class="p">크게 잃으면 복구가 기하급수로 어려워집니다:</p>'
    +'<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:6px">'+mdd.map(function(m){return '<span class="rulechip" style="background:var(--panel2);color:var(--sub)"><b class="down">'+m[0]+'</b> → <b class="up">'+m[1]+'</b> 필요</span>';}).join('')+'</div>'
    +'<p class="p" style="margin-top:6px">−50% 나면 <b>+100%</b>를 벌어야 본전. 그래서 <b style="color:var(--ink)">크게 잃지 않는 것</b>이 복리의 핵심입니다.</p></div></div>'
    +'<div class="ltip"><div class="n">3</div><div><p class="h">분할 · 작게 시작</p><p class="p">한 번에 몰빵 대신 나눠 진입·청산. 배우는 단계엔 <b>아플 만큼 크지 않게</b> 베팅해 판단력을 지킵니다.</p></div></div></div>'
    +'<div class="lcard"><h3>🏆 꾸준히 버는 1~3%의 공통점</h3>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">화려한 기법이 아니라 <b style="color:var(--ink)">지루한 습관</b>입니다 — 작게 시작 · <b>매매일지</b>로 복기 · 규칙 준수 · 손실 관리. 기법은 20%, 심리·자금관리가 80%예요.</p>'
    +'<div style="margin-top:8px"><span class="rulechip" style="cursor:pointer;background:var(--gold);color:#3a2c07" onclick="setMode&&setMode(\'coin\')">📓 VANTOR 매매일지로 복기 시작하기 →</span></div></div>';
}
/* 엘리엇 파동 다이어그램 (독자 작성) */
function waveImpulseSVG(){
  return '<svg width="100%" height="180" viewBox="0 0 480 200" preserveAspectRatio="xMidYMid meet">'
    +'<polyline points="20,180 90,90 60,120 180,40 150,80 300,20 260,70 360,45 340,60 420,25" fill="none" stroke="var(--up)" stroke-width="3.5" stroke-linejoin="round"/>'
    +'<polyline points="420,25 450,80 435,55 470,95" fill="none" stroke="var(--down)" stroke-width="3.5" stroke-linejoin="round"/>'
    +[['90,90','1'],['180,40','3'],['300,20','5'],['60,120','2'],['150,80','4']].map(function(p){var xy=p[0].split(',');return '<circle cx="'+xy[0]+'" cy="'+xy[1]+'" r="12" fill="var(--panel)" stroke="var(--up)" stroke-width="2"/><text x="'+xy[0]+'" y="'+(+xy[1]+4)+'" text-anchor="middle" font-size="12" font-weight="800" fill="var(--up)">'+p[1]+'</text>';}).join('')
    +[['450,80','A'],['470,95','C']].map(function(p){var xy=p[0].split(',');return '<circle cx="'+xy[0]+'" cy="'+xy[1]+'" r="11" fill="var(--panel)" stroke="var(--down)" stroke-width="2"/><text x="'+xy[0]+'" y="'+(+xy[1]+4)+'" text-anchor="middle" font-size="11" font-weight="800" fill="var(--down)">'+p[1]+'</text>';}).join('')
    +'<text x="200" y="195" font-size="12" fill="var(--sub)">상승 5파(동인) → 하락 3파(조정 A·B·C)</text></svg>';
}
/* 작은 파동 패턴 도해 — pts, 라벨(옵션) */
function wsvg(pts,col,labels){ col=col||'var(--gold)';
  var lb=(labels||[]).map(function(l){return '<circle cx="'+l[0]+'" cy="'+l[1]+'" r="9" fill="var(--panel)" stroke="'+col+'" stroke-width="1.8"/><text x="'+l[0]+'" y="'+(+l[1]+3.5)+'" text-anchor="middle" font-size="9.5" font-weight="800" fill="'+col+'">'+l[2]+'</text>';}).join('');
  return '<svg width="100%" height="110" viewBox="0 0 200 130" preserveAspectRatio="xMidYMid meet"><polyline points="'+pts+'" fill="none" stroke="'+col+'" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>'+lb+'</svg>'; }
function wtile(svg,nm,ds){ return '<div class="ltile">'+svg+'<div class="nm">'+nm+'</div><div class="ds">'+ds+'</div></div>'; }
function learnWave(){
  return '<div class="lcard"><h3>🌊 엘리엇 파동이론이란</h3><p class="lead">1930년대 랠프 넬슨 엘리엇이 정리한 이론. <b>시장은 군중 심리에 따라 같은 모양이 반복</b>된다고 봅니다. 큰 파동 안에 같은 모양의 작은 파동이 들어있는 <b>프랙탈(자기닮음) 구조</b>가 핵심.</p>'
    +'<div class="wavebox">'+waveImpulseSVG()+'</div>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.7">한 사이클 = <b style="color:var(--up)">상승 5파(1·2·3·4·5)</b> + <b style="color:var(--down)">하락 3파(A·B·C)</b>. 추세 방향으로 가는 <b>동인파동(1·3·5)</b>과 되돌리는 <b>조정파동(2·4)</b>이 번갈아 나옵니다.</p></div>'
    +'<div class="lcard"><h3>절대 법칙 3가지 (깨지면 카운트가 틀린 것)</h3><p class="lead">이 3개는 예외 없이 지켜져야 합니다. 어기면 파동 번호를 잘못 센 겁니다.</p>'
    +'<div class="ltip"><div class="n">1</div><div><p class="h">2파는 1파의 시작점을 깨지 않는다</p><p class="p">2파 되돌림이 1파 출발점 아래로 내려가면, 그건 2파가 아닙니다.</p></div></div>'
    +'<div class="ltip"><div class="n">2</div><div><p class="h">3파는 가장 짧은 파동이 될 수 없다</p><p class="p">1·3·5 중 3파가 제일 짧으면 안 됨. 보통 <b>3파가 가장 길고 강력</b>합니다(주도 상승).</p></div></div>'
    +'<div class="ltip"><div class="n">3</div><div><p class="h">4파는 1파의 영역을 침범하지 않는다</p><p class="p">4파 저점이 1파 고점 아래로 내려오면 안 됨. (예외: 다이아고날 패턴)</p></div></div></div>'
    +'<div class="lcard"><h3>동인파동 · 조정파동</h3>'
    +'<div class="lrow"><div class="ic">🚀</div><div><p class="tt">임펄스(충격) 파동 — 1·3·5</p><p class="bd">추세 방향으로 5개 파동. <b>3파가 보통 가장 강하고 길다</b>. 1·3·5 중 하나는 다른 것보다 길게 늘어나는 <b>연장(extension)</b>이 자주 나옵니다.</p></div></div>'
    +'<div class="lrow"><div class="ic">🔄</div><div><p class="tt">조정 파동 — 2·4, A·B·C</p><p class="bd">추세를 되돌리는 구간. 대표 형태 <b>지그재그(5-3-5)</b>, <b>플랫(3-3-5)</b>, <b>삼각수렴(3-3-3-3-3)</b>. 2파와 4파는 서로 다른 형태로 나오는 경향(교대 규칙).</p></div></div>'
    +'<div class="lrow"><div class="ic">📐</div><div><p class="tt">피보나치와의 관계</p><p class="bd">되돌림은 <b>0.382·0.5·0.618</b>, 확장은 <b>1.618·2.618</b>을 자주 씁니다. 예) 2파는 1파의 0.5~0.618 되돌림, 3파는 1파의 1.618배 확장이 흔함.</p></div></div></div>'
    +'<div class="lcard"><h3>조정파동 3대 형태</h3><p class="lead">되돌림(2·4·A·B·C)이 그려지는 대표 모양. 하락 조정 예시.</p><div class="lgrid lg3">'
    +wtile(wsvg('12,20 78,105 45,58 108,120',null,[[78,105,'A'],[45,58,'B'],[108,120,'C']]),'지그재그 (5-3-5)','급격한 조정. A·C가 길고 B는 얕게 되돌림.')
    +wtile(wsvg('12,30 72,100 55,34 112,108',null,[[72,100,'A'],[55,34,'B'],[112,108,'C']]),'플랫 (3-3-5)','옆으로 횡보. B가 A 시작점 부근까지 되돌림.')
    +wtile(wsvg('10,32 40,96 62,44 84,86 104,56 120,72',null,[[40,96,'a'],[62,44,'b'],[84,86,'c'],[104,56,'d'],[120,72,'e']]),'삼각수렴 (3-3-3-3-3)','수렴하며 힘 응축. 주로 4파·B파에 등장.')
    +'</div></div>'
    +'<div class="lcard"><h3>동인파동 심화 — 연장 · 다이아고날</h3><p class="lead">임펄스가 변형되는 두 경우.</p><div class="lgrid lg2">'
    +wtile(wsvg('12,120 40,90 30,105 62,35 50,60 100,15 90,40 118,25',null,[[62,35,'3']]),'3파 연장 (extension)','1·3·5 중 하나가 크게 늘어남. 보통 3파가 연장돼 가장 김.')
    +wtile(wsvg('16,116 44,74 34,96 66,50 54,72 86,34 78,52 104,22 96,38 116,14','var(--up)'),'다이아고날 (쐐기)','수렴하는 5파. 절대법칙 3번의 유일한 예외(4파가 1파 침범 허용).')
    +'</div></div>'
    +'<div class="lcard"><h3>🧮 피보나치 실전 적용 예시</h3><p class="lead">숫자로 보면 쉽습니다. 1파가 10,000 → 12,000원 상승했다고 가정.</p>'
    +'<div class="lrow"><div class="ic">②</div><div><p class="tt">2파 되돌림 목표</p><p class="bd">1파 상승폭(2,000)의 <b>0.5~0.618</b> 되돌림 → 10,760~11,000원 부근에서 <b>2파 저점</b>을 기대. 여기가 진입 후보.</p></div></div>'
    +'<div class="lrow"><div class="ic">③</div><div><p class="tt">3파 목표</p><p class="bd">2파 저점에서 1파의 <b>1.618배</b> 확장 → 흔히 가장 강한 상승. 예: 저점 11,000 + (2,000×1.618) ≈ <b>14,240원</b>.</p></div></div>'
    +'<div class="lrow"><div class="ic">⑤</div><div><p class="tt">5파 · 마무리</p><p class="bd">5파는 1파와 <b>비슷한 길이</b>거나 3파의 0.618배가 흔함. 5파에서 RSI가 3파보다 낮아지면(다이버전스) 상승 소진 경계.</p></div></div>'
    +'<p class="bd" style="color:var(--faint);font-size:11.5px;margin-top:8px">※ 어디까지나 확률적 목표치. 실제론 되돌림이 얕거나 깊을 수 있으니 손절가와 함께 씁니다.</p></div>'
    +'<div class="lcard"><h3>💡 실전에서 조심할 점</h3>'
    +'<p class="bd" style="color:var(--sub);font-size:13px;line-height:1.8">• 파동은 <b style="color:var(--ink)">지나고 나서야 명확</b>합니다. 실시간 카운트는 여러 시나리오를 열어두세요.<br>'
    +'• <b style="color:var(--ink)">내 포지션에 유리하게 억지로 세지 말 것</b> — 절대법칙 위반이 대표적 실수.<br>'
    +'• 3파를 노리는 게 정석(가장 강함). 5파 끝·C파 끝은 추세 전환 경계.<br>'
    +'• RSI 다이버전스(3파·5파 사이 고점 낮아짐)가 5파 소진을 암시하기도 합니다.</p>'
    +'<p class="bd" style="color:var(--faint);font-size:11.5px;margin-top:10px">※ 엘리엇 파동은 확률적 도구입니다. 확정 신호가 아니며, 손절·손익비 원칙과 함께 쓰세요.</p>'
    +'<div style="margin-top:12px"><span class="rulechip" style="cursor:pointer;background:var(--gold);color:#3a2c07" onclick="showView(\'stock\')">🌊 차트에서 파동·이평 직접 세어보기 →</span></div></div>';
}
function learnEcon(){
  return '<div class="lcard"><h3>📅 경제지표 읽는 법</h3><p class="lead"><b>실제 · 예상치 · 이전</b> 3개 숫자로 판단합니다.</p>'
    +'<div class="lrow"><div class="ic">🎯</div><div><p class="tt">실제 vs 예상치</p><p class="bd">발표 <b>실제값이 예상치와 얼마나 다른가</b>(서프라이즈)가 핵심. 예상과 같으면 이미 반영돼 반응 작음.</p></div></div>'
    +'<div class="lrow"><div class="ic">💵</div><div><p class="tt">물가 지표 (CPI·PPI·PCE)</p><p class="bd">예상보다 <b>높으면 인플레 → 금리 인상 압력 → 증시 부담</b>(대체로 악재). 낮으면 반대.</p></div></div>'
    +'<div class="lrow"><div class="ic">🐂</div><div><p class="tt">중요도(별·황소)</p><p class="bd">3개짜리(CPI·FOMC·고용)는 발표 순간 변동성 큼 — 초보는 발표 전후 관망 권장.</p></div></div></div>'
    +'<div class="lcard"><h3>꼭 아는 핵심 지표</h3><div class="lgrid lg2">'
    +[['🇺🇸','CPI · 소비자물가','인플레 1순위. 증시·금리 최대 변수. 매월.'],
      ['🏦','FOMC · 기준금리','연준 금리 결정 + 파월 발언. 연 8회, 변동성 최대.'],
      ['👷','비농업고용(NFP)','매월 첫 금요일. 고용 강도 → 금리 경로.'],
      ['🛒','소매판매·PCE','경기 체력. PCE=연준 선호 물가지표.'],
      ['🏭','ISM/PMI','50 위=경기 확장, 아래=수축.'],
      ['🇰🇷','한국 금리·수출입','한은 금통위, 월초 수출 동향이 코스피에 직결.']].map(function(x){
      return '<div class="lrow" style="border:none;padding:8px 0"><div class="ic">'+x[0]+'</div><div><p class="tt">'+x[1]+'</p><p class="bd">'+x[2]+'</p></div></div>';}).join('')+'</div>'
    +'<div style="margin-top:12px"><a class="rulechip" style="cursor:pointer" onclick="showView(\'news\')">📰 VANTOR 뉴스 탭에서 실시간 헤드라인 보기 →</a></div></div>';
}
/* ═══ 📊 실전 차트 — 개념 모양 그림 + 실제 종목 예시 (2026-10-14 사용자 결정) ═══
   예시 장면은 scripts/learn_examples.mjs 가 시총 상위 300종목 2년 일봉에서 골라 feeds/learn-examples.json 에 담는다(매주 토 갱신). */
var _LX=null, _LXM=null;
var _LXC={up:'var(--up)',down:'var(--down)',gold:'#e0a82e',ok:'#2ebd85',info:'#4a9eff',stop:'#f6465d',res:'#f6465d',sup:'#4a9eff'};
function _lxEsc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
function _lxWon(p){ return Math.round(p).toLocaleString()+'원'; }
function _lxDate(s){ return s?(+s.slice(2,4))+'.'+(+s.slice(4,6))+'.'+(+s.slice(6,8)):''; }
/* 실제 차트 SVG: 캔들·20일선(노랑)·60일선(보라)·가로선·표시점·매물대·거래량·(RSI)·(예상 경로) */
function _lxSVG(ex){
  var cs=ex.cs, n=cs.length, band=ex.ex&&ex.ex.band, FUT=band?Math.round(n*0.42):0;
  var W=(window.innerWidth||1000)<700?420:720, PL=8, VPW=ex.vp?(W<500?40:56):0, PR=8+VPW, top=10, PH=250, VH=54, RH=ex.rsi?64:0, gap=10, H=top+PH+gap+VH+(RH?gap+RH:0)+22;
  var CW=W-PL-PR, bw=CW/(n+FUT), X=function(i){ return PL+i*bw+bw/2; };
  var lo=Infinity, hi=-Infinity; cs.forEach(function(v){ if(v[3]<lo)lo=v[3]; if(v[2]>hi)hi=v[2]; });
  (ex.lines||[]).forEach(function(z){ lo=Math.min(lo,z.p); hi=Math.max(hi,z.p); });
  if(band)band.forEach(function(b){ lo=Math.min(lo,b[1]); hi=Math.max(hi,b[5]); });
  var pd=(hi-lo)*0.06; lo-=pd; hi+=pd; var Y=function(p){ return top+(hi-p)/(hi-lo)*PH; };
  var s='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto;display:block;background:var(--panel2);border:1px solid var(--line);border-radius:12px" font-family="inherit">';
  for(var k=0;k<=4;k++){ var yy=top+k*PH/4, pv=hi-(hi-lo)*k/4; s+='<line x1="'+PL+'" y1="'+yy+'" x2="'+(W-PR)+'" y2="'+yy+'" stroke="var(--line)" stroke-width="1"/><text x="'+(PL+2)+'" y="'+(yy-3)+'" font-size="10" fill="var(--faint)">'+Math.round(pv).toLocaleString()+'</text>'; }
  (ex.shade||[]).forEach(function(z){ s+='<rect x="'+(X(z.i0)-bw/2)+'" y="'+top+'" width="'+((z.i1-z.i0+1)*bw)+'" height="'+PH+'" fill="var(--gold)" opacity=".07"/><text x="'+(X(z.i0)+3)+'" y="'+(top+PH-4)+'" font-size="10" fill="var(--faint)">'+_lxEsc(z.t)+'</text>'; });
  if(ex.zone){ var zc=_LXC[ex.zone.c]||'#4a9eff'; s+='<rect x="'+PL+'" y="'+Y(ex.zone.p1)+'" width="'+CW+'" height="'+Math.max(2,Y(ex.zone.p0)-Y(ex.zone.p1))+'" fill="'+zc+'" opacity=".13"/><text x="'+(PL+4)+'" y="'+(Y(ex.zone.p1)-4)+'" font-size="11" font-weight="800" fill="'+zc+'">'+_lxEsc(ex.zone.t)+'</text>'; }
  if(ex.vp){ var mx=Math.max.apply(null,ex.vp.v)||1; ex.vp.v.forEach(function(v,i){ var p0=ex.vp.lo+i*ex.vp.step, p1=p0+ex.vp.step, y0=Math.max(top,Y(p1)), y1=Math.min(top+PH,Y(p0)); if(y1<=y0)return; s+='<rect x="'+(W-VPW-4)+'" y="'+y0+'" width="'+((VPW-4)*v/mx).toFixed(1)+'" height="'+Math.max(1,y1-y0-1).toFixed(1)+'" fill="#4a9eff" opacity="'+(0.18+0.5*v/mx).toFixed(2)+'"/>'; }); s+='<text x="'+(W-VPW-4)+'" y="'+(top+PH-4)+'" font-size="9.5" fill="var(--faint)">매물대</text>'; }
  if(band){ var L0=n-1, bx=function(d){ return X(L0+d*FUT/60); }, last=cs[n-1][4];
    var poly=function(a,b,op){ var pts=[[X(L0),Y(last)]].concat(band.map(function(r){return [bx(r[0]),Y(r[a])];})), back=band.slice().reverse().map(function(r){return [bx(r[0]),Y(r[b])];}).concat([[X(L0),Y(last)]]);
      return '<polygon points="'+pts.concat(back).map(function(p){return p[0].toFixed(1)+','+p[1].toFixed(1);}).join(' ')+'" fill="var(--gold)" opacity="'+op+'"/>'; };
    s+=poly(1,5,'.10')+poly(2,4,'.18')+'<polyline points="'+[[X(L0),Y(last)]].concat(band.map(function(r){return [bx(r[0]),Y(r[3])];})).map(function(p){return p[0].toFixed(1)+','+p[1].toFixed(1);}).join(' ')+'" fill="none" stroke="var(--gold)" stroke-width="1.5" stroke-dasharray="4 3"/>';
    s+='<line x1="'+(X(L0)+bw/2)+'" y1="'+top+'" x2="'+(X(L0)+bw/2)+'" y2="'+(top+PH)+'" stroke="var(--faint)" stroke-dasharray="2 3"/><text x="'+(X(L0)+bw+3)+'" y="'+(top+12)+'" font-size="10.5" font-weight="800" fill="var(--gold)">앞으로 60거래일 예상 경로</text>'; }
  cs.forEach(function(v,i){ var o=v[1],h=v[2],l=v[3],c=v[4], col=c>=o?'var(--up)':'var(--down)', x=X(i), w=Math.max(1,bw*0.66);
    s+='<line x1="'+x.toFixed(1)+'" y1="'+Y(h).toFixed(1)+'" x2="'+x.toFixed(1)+'" y2="'+Y(l).toFixed(1)+'" stroke="'+col+'" stroke-width="1"/><rect x="'+(x-w/2).toFixed(1)+'" y="'+Y(Math.max(o,c)).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+Math.max(1,Math.abs(Y(o)-Y(c))).toFixed(1)+'" fill="'+col+'"/>'; });
  function ml(a,col){ var p=[]; a.forEach(function(v,i){ if(v!=null)p.push(X(i).toFixed(1)+','+Y(v).toFixed(1)); }); return p.length?'<polyline points="'+p.join(' ')+'" fill="none" stroke="'+col+'" stroke-width="1.6" opacity=".9"/>':''; }
  s+=ml(ex.m20||[],'#f0b90b')+ml(ex.m60||[],'#a78bfa');
  var used=[]; (ex.lines||[]).forEach(function(z){ var c=_LXC[z.c]||'var(--sub)', y=Y(z.p), x0=X(z.i0)-bw/2, x1=band?W-PR:X(z.i1)+bw/2;
    s+='<line x1="'+x0.toFixed(1)+'" y1="'+y.toFixed(1)+'" x2="'+x1.toFixed(1)+'" y2="'+y.toFixed(1)+'" stroke="'+c+'" stroke-width="1.6" stroke-dasharray="6 4"/>';
    var ty=y-4; used.forEach(function(u){ if(Math.abs(u-ty)<13)ty=u+13; }); used.push(ty); var tw=z.t.length*10.5+8, tx=Math.max(PL,x1-tw);
    s+='<rect x="'+tx+'" y="'+(ty-11)+'" width="'+tw+'" height="15" rx="3" fill="var(--panel)" opacity=".88"/><text x="'+(tx+4)+'" y="'+ty+'" font-size="11" font-weight="800" fill="'+c+'">'+_lxEsc(z.t)+'</text>'; });
  var placed=[]; (ex.pts||[]).forEach(function(z){ var c=_LXC[z.c]||'var(--ink)', x=X(z.i), y=Y(z.p), dn=z.dir==='below', ay=dn?y+6:y-6, ty=dn?y+30:y-22, tw=z.t.length*10.5+10, tx=Math.min(W-PR-tw,Math.max(PL,x-tw/2));
    for(var g=0;g<6&&placed.some(function(q){ return tx<q[0]+q[2]&&q[0]<tx+tw&&Math.abs(q[1]-ty)<19; });g++)ty+=dn?20:-20; placed.push([tx,ty,tw]); // 이름표가 겹치면 한 줄씩 밀어낸다
    s+='<path d="M'+x.toFixed(1)+' '+ay.toFixed(1)+' l-5 '+(dn?9:-9)+' h10 z" fill="'+c+'"/><rect x="'+tx.toFixed(1)+'" y="'+(ty-12)+'" width="'+tw+'" height="17" rx="4" fill="'+c+'"/><text x="'+(tx+5).toFixed(1)+'" y="'+(ty+1)+'" font-size="11" font-weight="800" fill="#fff">'+_lxEsc(z.t)+'</text>'; });
  var vy=top+PH+gap, vmx=Math.max.apply(null,cs.map(function(v){return v[5];}))||1, hl={}; (ex.vhl||[]).forEach(function(i){hl[i]=1;});
  s+='<text x="'+(PL+2)+'" y="'+(vy+10)+'" font-size="10" fill="var(--faint)">거래량</text>';
  cs.forEach(function(v,i){ var h=v[5]/vmx*(VH-4), w=Math.max(1,bw*0.66); s+='<rect x="'+(X(i)-w/2).toFixed(1)+'" y="'+(vy+VH-h).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+Math.max(.5,h).toFixed(1)+'" fill="'+(hl[i]?'#e0a82e':(v[4]>=v[1]?'var(--up)':'var(--down)'))+'" opacity="'+(hl[i]?1:.45)+'"/>'; });
  if(RH){ var ry=vy+VH+gap, R=function(v){ return ry+(100-v)/100*RH; }; s+='<rect x="'+PL+'" y="'+R(70)+'" width="'+CW+'" height="'+(R(30)-R(70))+'" fill="var(--line)" opacity=".35"/>';
    [30,70].forEach(function(v){ s+='<line x1="'+PL+'" y1="'+R(v)+'" x2="'+(W-PR)+'" y2="'+R(v)+'" stroke="var(--faint)" stroke-dasharray="3 3"/><text x="'+(W-PR-16)+'" y="'+(R(v)-2)+'" font-size="9.5" fill="var(--faint)">'+v+'</text>'; });
    var rp=[]; ex.rsi.forEach(function(v,i){ if(v!=null)rp.push(X(i).toFixed(1)+','+R(v).toFixed(1)); }); s+='<polyline points="'+rp.join(' ')+'" fill="none" stroke="#a78bfa" stroke-width="1.6"/><text x="'+(PL+2)+'" y="'+(ry+10)+'" font-size="10" fill="var(--faint)">RSI(14)</text>'; }
  var by=H-6; [0,Math.floor(n/2),n-1].forEach(function(i,k){ s+='<text x="'+X(i).toFixed(1)+'" y="'+by+'" font-size="10" fill="var(--faint)" text-anchor="'+(k===0?'start':k===2?'end':'middle')+'">'+_lxDate(cs[i][0])+'</text>'; });
  return s+'</svg>';
}
/* 개념 모양 그림 (작게) */
function _lxIdea(pts,col,extra){ return '<svg viewBox="0 0 240 130" style="width:100%;max-width:220px;height:auto;display:block;margin:0 auto">'+(extra||'')+'<polyline points="'+pts+'" fill="none" stroke="'+col+'" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/></svg>'; }
function _lxHL(y,c,t,x0,x1){ return '<line x1="'+(x0||0)+'" y1="'+y+'" x2="'+(x1||240)+'" y2="'+y+'" stroke="'+c+'" stroke-width="2" stroke-dasharray="6 4"/>'+(t?'<text x="'+((x0||0)+2)+'" y="'+(y-4)+'" font-size="12" font-weight="800" fill="'+c+'">'+t+'</text>':''); }
var LX_LESSONS=[
  {k:'trend',t:'1. 추세 — 고점과 저점이 같이 높아지나',idea:_lxIdea('0,118 34,86 54,98 92,58 114,72 152,36 176,50 220,12','var(--up)'),
   look:['저점이 앞 저점보다 높고(저점↑), 고점도 앞 고점보다 높으면 <b>상승 추세</b>예요.','가격 > 20일선 > 60일선 순서로 놓이면 <b>정배열</b> — 추세가 살아 있다는 뜻이에요.','추세 안에서는 20일선 근처로 눌릴 때가 보통 다시 사는 자리가 돼요.'],
   warn:'저점이 앞 저점 아래로 내려가는 순간 추세는 끝났다고 봐요.'},
  {k:'box',t:'2. 지지·저항 — 여러 번 막힌 가격',idea:_lxIdea('0,70 30,24 60,100 96,26 128,98 162,24 196,100 240,60','var(--gold)',_lxHL(22,'#f6465d','저항')+_lxHL(102,'#4a9eff','지지')),
   look:['위에서 여러 번 막힌 가격이 <b>저항</b>, 아래에서 여러 번 받친 가격이 <b>지지</b>예요.','많이 닿을수록 그 가격에 사고팔려는 사람이 많다는 뜻이라 더 단단해요.','박스 안에서는 지지 근처가 싸고, 저항 근처가 비싸요.'],
   warn:'박스는 언젠가 깨져요. 어느 쪽으로 깨지는지가 다음 방향이에요.'},
  {k:'breakout',k2:'fake',t:'3. 돌파는 거래량으로 확인',t1:'진짜 돌파 — 거래량 실림',t2:'가짜 돌파 — 거래량 없음',idea:_lxIdea('0,96 40,60 72,90 112,58 146,86 170,30 200,20 240,8','var(--up)',_lxHL(56,'#f6465d','저항')+'<rect x="164" y="104" width="12" height="24" fill="#e0a82e"/><rect x="40" y="118" width="10" height="10" fill="var(--faint)"/><rect x="110" y="116" width="10" height="12" fill="var(--faint)"/>'),
   look:['저항을 넘는 날 거래량이 평소의 2~3배 이상이면 많은 사람이 동의한 돌파예요(그림의 노란 막대).','거래량 없이 살짝 넘은 돌파는 금방 다시 선 아래로 돌아오는 경우가 많아요.','돌파 뒤 며칠 동안 선 위에서 버티는지 보세요.'],
   warn:'거래량 없는 돌파를 따라 사면 물리기 쉬워요. 다만 직접 검증해 보니 거래량만으로 결과가 크게 갈리지는 않았어요 — 🧪 배운 것·꿀팁 탭 참고.'},
  {k:'retest',t:'4. 저항이 지지로 바뀐다',idea:_lxIdea('0,104 40,64 70,90 104,60 132,40 160,58 196,24 240,6','var(--up)',_lxHL(60,'var(--gold)','저항 → 지지')),
   look:['한 번 뚫린 저항선은 다음에 <b>지지선</b> 역할을 해요.','돌파 뒤 그 선까지 되돌아와서 받치면(되돌림 지지) 비교적 안전한 매수 자리예요.','되돌림 때 거래량이 줄어들면 더 좋아요 — 파는 사람이 적다는 뜻이에요.'],
   warn:'되돌림에서 선 아래로 종가가 내려가면 돌파 실패로 봐요.'},
  {k:'golden',k2:'dead',t:'5. 이동평균선 교차 — 골든크로스·데드크로스',t1:'골든크로스 (20일선이 60일선 위로)',t2:'데드크로스 (20일선이 60일선 아래로)',idea:'<svg viewBox="0 0 240 130" style="width:100%;max-width:240px;height:auto;display:block;margin:0 auto"><polyline points="0,110 60,96 110,70 160,40 240,14" fill="none" stroke="#f0b90b" stroke-width="5" stroke-linecap="round"/><polyline points="0,70 80,74 140,64 240,46" fill="none" stroke="#a78bfa" stroke-width="5" stroke-linecap="round"/><circle cx="120" cy="66" r="9" fill="none" stroke="var(--up)" stroke-width="3"/></svg>',
   look:['노랑 = 20일선(짧은 흐름), 보라 = 60일선(긴 흐름).','짧은 선이 긴 선을 위로 뚫으면 <b>골든크로스</b>, 아래로 뚫으면 <b>데드크로스</b>예요.','이미 많이 오른 뒤에 나오는 신호라 늦어요. 방향 확인용으로 써요.'],
   warn:'횡보장에서는 교차가 자주 나와 헛신호가 많아요.'},
  {k:'dbottom',t:'6. 쌍바닥 (W 모양)',idea:_lxIdea('0,10 44,104 90,50 140,104 186,50 240,12','var(--up)',_lxHL(48,'var(--gold)','목선',30,240)),
   look:['비슷한 높이에서 두 번 받친 바닥 — 그 가격을 지키려는 매수세가 있다는 뜻이에요.','두 바닥 사이 가장 높은 곳을 이은 선이 <b>목선</b>. 목선을 넘어야 완성이에요.','둘째 바닥에서 거래량이 줄면 파는 힘이 약해진 신호예요.'],
   warn:'목선을 넘기 전에는 아직 쌍바닥이 아니에요. 셋째 바닥으로 깨질 수도 있어요.'},
  {k:'vp',t:'7. 매물대 — 거래가 많이 몰린 가격',idea:'<svg viewBox="0 0 240 130" style="width:100%;max-width:240px;height:auto;display:block;margin:0 auto"><rect x="170" y="20" width="20" height="12" fill="#4a9eff" opacity=".4"/><rect x="170" y="36" width="44" height="12" fill="#4a9eff" opacity=".5"/><rect x="170" y="52" width="66" height="12" fill="#4a9eff" opacity=".85"/><rect x="170" y="68" width="30" height="12" fill="#4a9eff" opacity=".45"/><rect x="170" y="84" width="14" height="12" fill="#4a9eff" opacity=".3"/><polyline points="0,20 40,30 80,44 110,58 130,60 160,34" fill="none" stroke="var(--up)" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
   look:['오른쪽 가로 막대가 <b>매물대</b> — 그 가격에서 거래가 얼마나 많았는지예요.','막대가 긴 가격은 많은 사람이 그 값에 샀다는 뜻이라, 위에서 내려오면 <b>지지</b>, 아래에서 올라가면 <b>저항</b>이 되기 쉬워요.','우리 추천의 <b>2차 매수가</b>가 바로 1차 아래 가장 큰 매물대예요.'],
   warn:'매물대도 거래량 실린 하락에는 뚫려요.'},
  {k:'rsi',t:'8. RSI — 너무 많이 빠졌나',idea:'<svg viewBox="0 0 240 130" style="width:100%;max-width:240px;height:auto;display:block;margin:0 auto"><rect x="0" y="34" width="240" height="56" fill="var(--line)" opacity=".4"/>'+_lxHL(34,'var(--faint)','70')+_lxHL(90,'var(--faint)','30')+'<polyline points="0,50 40,70 80,104 110,116 140,96 170,64 240,46" fill="none" stroke="#a78bfa" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/></svg>',
   look:['RSI는 최근 14일 동안 오른 힘과 내린 힘의 비율(0~100)이에요.','30 아래 = 너무 많이 빠짐(과매도), 70 위 = 너무 많이 오름(과매수).','30 아래로 내려갔다가 <b>다시 30 위로 올라오는 날</b>이 반등 확인이에요.'],
   warn:'하락 추세에서는 RSI가 30 아래에 오래 머물 수 있어요. 내려간 것만 보고 사지 마세요.'},
  {k:'breakdown',t:'9. 지지가 깨지면 — 손절 자리',idea:_lxIdea('0,40 36,70 70,44 106,72 140,46 176,74 204,108 240,124','var(--down)',_lxHL(72,'#4a9eff','지지')),
   look:['오래 지켜 온 지지선을 거래량 실린 종가로 깨면 그 아래로 한 번 더 밀리는 경우가 많아요.','지지선 아래가 <b>손절 자리</b>예요. 미리 정해 두면 큰 손실을 막아요.','우리 추천의 손절가도 같은 생각 — 2차 매수가(매물대) 아래로 3ATR 더 내려가면 정리해요.'],
   warn:'손절 뒤 다시 오르는 경우도 있어요. 그래도 규칙대로 하는 게 오래 살아남는 방법이에요.'}
];
function _lxCard(ex,title){ if(!ex)return '<div class="ltile" style="color:var(--faint)">예시를 아직 못 찾았어요</div>';
  return '<div style="text-align:left">'+(title?'<div style="font-weight:800;font-size:13.5px;margin:2px 0 6px">'+title+'</div>':'')
    +'<div style="font-size:12.5px;color:var(--sub);margin-bottom:6px"><b style="color:var(--ink);cursor:pointer;text-decoration:underline dotted" onclick="openStock(\''+ex.c+'\')">'+_lxEsc(ex.n)+'</b> · '+_lxDate(ex.from)+' ~ '+_lxDate(ex.to)+'</div>'
    +_lxSVG(ex)+'<div style="font-size:12.5px;line-height:1.6;margin-top:7px;padding:8px 10px;border-radius:9px;background:var(--panel2)">👉 '+_lxEsc(ex.res)+'</div></div>'; }
function _lxLesson(l,X){
  var real=l.k2?_lxCard(X[l.k],l.t1)+'<div style="height:14px"></div>'+_lxCard(X[l.k2],l.t2):_lxCard(X[l.k]);
  return '<div class="lcard"><h3>'+l.t+'</h3>'
    +'<div style="display:grid;grid-template-columns:minmax(150px,240px) 1fr;gap:16px;align-items:center;margin:6px 0 14px" class="lx-top"><div class="ltile" style="padding:10px"><div style="font-size:10.5px;font-weight:800;color:var(--faint)">개념 그림</div>'+l.idea+'</div>'
    +'<div><div style="font-size:12px;font-weight:800;color:var(--faint);margin-bottom:4px">🔍 이렇게 봐요</div><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.75;color:var(--sub)">'+l.look.map(function(x){return '<li>'+x+'</li>';}).join('')+'</ul>'
    +'<div style="font-size:12.5px;margin-top:6px;color:var(--sub)">⚠️ '+l.warn+'</div></div></div>'
    +'<div style="font-size:12px;font-weight:800;color:var(--faint);margin-bottom:6px">📈 실제 종목에서</div>'+real+'</div>';
}
function _lxRuleTxt(key){ var a=(key||'ma20|s3|atr6').split('|'), m=a[0]==='ma60'?'60일선':'20일선', t=a[2]||'';
  return { b1:m+' 부근. 지금 가격이 '+m+' 위면 '+m+'까지 눌릴 때 절반을 사요('+(a[0]==='ma60'?'현재가에서 3ATR':'현재가에서 1ATR')+'보다 깊게는 안 내려가요). '+m+' 아래면 현재가.', s:(a[1]||'s3').slice(1),
    tg:t==='hi52'?'52주 고점. 닿으면 팔아요.':t==='vp'?'1차 위 가장 큰 매물대. 닿으면 팔아요.':t.indexOf('atr')===0?'1차에서 '+t.slice(3)+'ATR 위. 닿으면 팔아요.':'목표 없이 보유 기간 끝에 정리해요.' }; }
function _lxToday(X,M){ var t=X.today; if(!t)return ''; var R=_lxRuleTxt((t.lv&&t.lv.rule)||X.rule);
  var e=t.ex||{}, lv=t.lv||{}, pc=function(v){ return v==null?'—':Math.round(v*100)+'%'; }, sg=function(v){ return v==null?'—':(v>=0?'+':'')+(v*100).toFixed(1)+'%'; };
  var b20=(e.band||[]).filter(function(b){return b[0]===20;})[0], b60=(e.band||[]).filter(function(b){return b[0]===60;})[0];
  var rows=[['노랑·보라 선','20일선·60일선. 지금 가격이 어느 선 위에 있는지로 추세를 봐요.'],
    ['오른쪽 막대','매물대. 가장 긴 막대 가격대에서 지지·저항이 생기기 쉬워요.'],
    ['1차 '+_lxWon(lv.b1),R.b1],
    ['2차 '+_lxWon(lv.b2),'1차 아래 가장 큰 매물대(없으면 1차에서 1.5ATR 아래). 더 빠지면 여기서 나머지 절반을 사요.'],
    ['손절 '+_lxWon(lv.st),'2차에서 '+R.s+'ATR 아래. ATR = 하루 평균 움직임 폭이에요. 여기 닿으면 정리해요.'],
    ['목표 '+_lxWon(lv.tg),R.tg],
    ['노란 띠','앞으로 60거래일 예상 경로. 진한 띠 = 가운데 절반(25~75%), 옅은 띠 = 넓게(10~90%). 과거 비슷한 종목들이 실제로 움직인 범위예요.']];
  return '<div class="lcard"><h3>10. 오늘 추천 1위 차트 읽기 — '+_lxEsc(t.n)+'</h3><p class="lead">'+_lxDate(t.date)+' 국장 추천 1위예요. 추천 화면에서 종목을 펼쳤을 때 나오는 가격들이 차트 어디에 있는지 같이 봐요.</p>'
    +_lxSVG(t)
    +'<div style="margin-top:10px;font-size:12.5px">'+rows.map(function(r){return '<div style="display:grid;grid-template-columns:118px 1fr;gap:10px;padding:7px 4px;border-top:1px solid var(--line2);text-align:left"><b>'+r[0]+'</b><span style="color:var(--sub);line-height:1.6">'+r[1]+'</span></div>';}).join('')+'</div>'
    +'<div style="font-size:12.5px;line-height:1.7;margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--panel2)"><b>📊 이대로면</b> — 예상 수익 <b>'+sg(e.ret)+'</b>(들어간 돈 기준) · 이긴 비율 '+pc(e.win)+' · 목표 도달 '+pc(e.hit)+' · 손절 '+pc(e.stop)+' · 보통 '+(e.day||'—')+'거래일'
    +(b20?'<br>20거래일 뒤 가운데 범위 '+_lxWon(b20[2])+' ~ '+_lxWon(b20[4]):'')+(b60?' · 60거래일 뒤 '+_lxWon(b60[2])+' ~ '+_lxWon(b60[4]):'')
    +'<br><span style="color:var(--faint);font-size:11.5px">매일 실제 가격이 이 띠 안(✓)·위(↑)·아래(↓) 어디 있는지 추천 화면에 표시돼요.</span></div>'
    +'<div style="margin-top:10px"><span class="rulechip" style="cursor:pointer;background:var(--gold);color:#fff" onclick="showView(\'reco\')">📋 오늘 추천 전체 보기 →</span></div></div>';
}
function _lxRule(X,M){ var f=M&&M.rule&&M.rule.second, pc=function(v){ return v==null?'—':Math.round(v*100)+'%'; }, sg=function(v){ return v==null?'—':(v>=0?'+':'')+(v*100).toFixed(1)+'%'; };
  return '<div class="lcard"><h3>11. 규칙대로 하면 실제로 어떻게 되나</h3><p class="lead">같은 1차·2차·손절·목표 규칙을 과거 차트에 그대로 적용한 두 장면이에요. 하나는 목표에 닿았고, 하나는 손절됐어요. <b>손절도 규칙의 일부</b>예요.</p>'
    +_lxCard(X.ruleHit,'✅ 목표 도달')+'<div style="height:14px"></div>'+_lxCard(X.ruleStop,'⛔ 손절')
    +(f?'<div style="font-size:12.5px;line-height:1.7;margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--panel2)">과거 2년 추천 종목 '+(f.n||0).toLocaleString()+'건에 이 규칙을 적용한 평균: 수익 <b>'+sg(f.ret)+'</b> · 이긴 비율 '+pc(f.win)+' · 목표 도달 '+pc(f.hit)+' · 손절 '+pc(f.stop)+' · 보통 '+f.day+'거래일. 열 번 중 두 번쯤은 손절돼요.</div>':'')+'</div>';
}
function learnReal(){
  if(_LX)return _lxBody(_LX,_LXM);
  var el=$('#learnBody');
  Promise.all([fetch('feeds/learn-examples.json?t='+Date.now()).then(function(r){return r.json();}),fetch('feeds/levels-model.json?t='+Date.now()).then(function(r){return r.json();}).catch(function(){return null;})])
    .then(function(a){ _LX=a[0]; _LXM=a[1]; if(el&&(_learnTab==='real'||_learnTab==='lab'))el.innerHTML=_learnTab==='lab'?learnLab():_lxBody(_LX,_LXM); })
    .catch(function(){ if((_learnTab==='real'||_learnTab==='lab')&&el)el.innerHTML='<div class="lcard">예시 자료를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>'; });
  return '<div class="lcard" style="color:var(--faint)">실제 차트 예시 불러오는 중…</div>';
}
function _lxBody(X,M){
  return '<div class="lcard"><h3>📊 실전 차트 분석</h3><p class="lead">개념마다 <b>모양 그림</b>으로 먼저 보고, 바로 아래 <b>실제 종목 차트</b>에서 같은 장면을 찾아봐요. 1~9는 차트 분석 전반, 10~11은 우리 추천을 읽는 법이에요. 이 신호들이 실제로 얼마나 맞는지는 <b style="cursor:pointer;text-decoration:underline dotted" onclick="document.querySelector(\'#ltabs button[data-l=lab]\').click()">🧪 배운 것·꿀팁</b> 탭에 정리했어요.</p>'
    +'<div style="font-size:12px;color:var(--sub);line-height:1.7">차트 보는 법: 빨강 = 오른 날, 파랑 = 내린 날 · <b style="color:#f0b90b">노랑 선</b> = 20일선 · <b style="color:#a78bfa">보라 선</b> = 60일선 · 아래 막대 = 거래량(<b style="color:#e0a82e">노란 막대</b> = 주목할 날) · 종목 이름을 누르면 지금 차트로 가요.</div>'
    +'<div style="font-size:11.5px;color:var(--faint);margin-top:6px">예시는 시가총액 상위 300종목의 최근 2년 차트에서 개념에 딱 맞는 장면을 골라 온 거예요. 결과를 알고 고른 교과서 장면이라, 같은 모양이 늘 같은 결과로 끝나지는 않아요. 매주 토요일 새로 골라요'+(X.updated?' · '+X.updated.slice(0,10)+' 기준':'')+'.</div></div>'
    +LX_LESSONS.map(function(l){ return _lxLesson(l,X); }).join('')+_lxToday(X,M)+_lxRule(X,M);
}
/* ═══ 🧪 배운 것·꿀팁 — VANTOR 백테스트에서 배운 것 + 교과서 신호 직접 검증(feeds/learn-examples.json stats) + 실전 꿀팁 (2026-10-14) ═══ */
var LAB_SIG=[ // k, 이름, 교과서가 말하는 방향(+1 오른다 / −1 내린다)
  ['boStrong','거래량 3배↑ 실린 돌파',1],['boWeak','거래량 없는 돌파',-1],['breakdown','40일 바닥 이탈(거래량 1.5배↑)',-1],
  ['golden','골든크로스',1],['dead','데드크로스',-1],['aligned','정배열(가격>20일>60일)',1],['reverse','역배열',-1],
  ['rsiUp','RSI 30 아래→위 회복',1],['rsiHot','RSI 70 돌파(과매수)',-1],['nearHi','52주 고점 5% 안',1],['nearLo','52주 저점 5% 안("싸다")',1],
  ['jump','하루 +15%↑ 급등한 날 종가에',1],['plunge','하루 −10%↓ 급락한 날 종가에',1]];
function _labTable(st){ if(!st||!st.rows||!st.rows.all)return '<div style="color:var(--faint)">검증 자료가 아직 없어요.</div>';
  var R=st.rows, pc=function(v){ return (v>=0?'+':'')+(v*100).toFixed(1)+'%'; }, pp=function(v){ return (v>=0?'+':'')+(v*100).toFixed(1)+'%p'; }, b=R.all;
  var row=function(nm,r,exp){ var v, col='var(--sub)';
    if(exp==null){ v='<span style="color:var(--faint)">기준</span>'; }
    else if(r.ex>0&&r.win<b.win-0.05){ v='⚠ 평균만 높음'; col='var(--gold)'; }
    else if(Math.abs(r.ex)<0.01){ v='≈ 차이 거의 없음'; }
    else if(r.ex*exp>0){ v='✓ 교과서대로'; col='var(--up)'; } else { v='✗ 반대로 나옴'; col='var(--down)'; }
    if(exp!=null&&r.n<500)v+=' <span style="color:var(--faint);font-weight:400">(표본 적음)</span>';
    return '<tr><td class="l" style="text-align:left;padding:6px 6px;font-weight:700">'+nm+'</td><td style="padding:6px">'+r.n.toLocaleString()+'</td><td style="padding:6px">'+pc(r.avg)+'</td><td style="padding:6px">'+Math.round(r.win*100)+'%</td><td style="padding:6px">'+pc(r.p10)+'</td><td style="padding:6px;font-weight:800">'+(exp==null?'—':pp(r.ex))+'</td><td style="padding:6px;text-align:left;font-weight:800;color:'+col+'">'+v+'</td></tr>'; };
  return '<div style="overflow-x:auto"><table style="width:100%;min-width:560px;font-size:12.5px;border-collapse:collapse"><thead><tr style="color:var(--faint);font-size:11.5px"><th style="text-align:left;padding:6px">신호</th><th>횟수</th><th>'+st.h+'일 뒤 평균</th><th>오른 비율</th><th>나쁜 10%</th><th>시장 대비</th><th style="text-align:left">판정</th></tr></thead><tbody>'
    +row('아무 날이나 샀을 때',b,null)+LAB_SIG.filter(function(s){return R[s[0]];}).map(function(s){ return row(s[1],R[s[0]],s[2]); }).join('')+'</tbody></table></div>'; }
var LAB_LEARN=[
  ['🪨','덜 흔들리는 종목이 더 나았어요','3년 검증에서 최근 20일 변동이 작은 종목이 이후 시장보다 꾸준히 나았어요. 그래서 우리 점수의 60%가 "안정성"이에요. 많이 출렁이는 종목은 기대만큼 안 벌어요.'],
  ['🏔','52주 고점 근처는 비싸 보여도 강한 종목','고점에서 덜 빠진 종목이 더 갔어요. 고점 근처에서 "너무 올랐다"고 피하는 것보다, 많이 빠진 종목을 "싸다"고 줍는 쪽이 못했어요(아래 직접 검증에서도 52주 고점 근처가 저점 근처보다 나았어요).'],
  ['💰','이익 대비 싼 종목, 적자는 최하','PER이 낮은 종목이 나았어요. 적자 기업은 이익이 없으니 점수에서 가장 낮게 봐요.'],
  ['🧭','이평 추세·외국인·기관 수급은 예측력이 거의 없었어요','많이들 보는 지표지만 3년 검증에서 앞으로의 수익과 거의 관계가 없었어요(오히려 살짝 반대). 그래서 점수에서 빼고 참고로만 보여줘요.'],
  ['🚫','"뭘 살까"보다 "뭘 피할까"가 더 확실해요','60거래일 기준 추천(상위 20%)은 시장보다 +2.6%p, 매수 금지(하위 20%)는 −4.7%p였어요. 나쁜 종목을 걸러내는 효과가 더 컸어요.'],
  ['⏳','짧게 볼수록 운이에요','20일로 보면 추천이 시장을 이긴 주가 절반 정도라 들쭉날쭉해요. 60일로 늘리면 신호가 훨씬 또렷해져요. 며칠 결과로 판단하지 마세요.'],
  ['📊','거래대금이 작은 종목은 빼세요','추천 묶음의 20일 성적이 거래대금 5억↑만 걸렀을 때 시장보다 +0.8%p, 50억↑로 올리자 +1.9%p가 됐어요. 거래가 적은 종목은 점수가 좋아도 잘 안 움직여요.'],
  ['✂️','손절이 너무 촘촘하면 손해예요','2차 매수가에서 1ATR 아래에 손절을 두면 39%가 걸렸고, 그중 54%는 다시 올라왔어요. 하루 평균 움직임의 2~3배는 여유를 줘야 해요.'],
  ['🔁','목표가에 팔면 돈이 더 빨리 돌아요','한 종목만 보면 끝까지 들고 있는 게 더 벌 때도 있지만, 목표가에 팔고 다음 종목으로 넘어가면 같은 기간에 돈이 더 일했어요(회전).'],
  ['🇺🇸','미장은 다르게 움직여요','국장 공식을 미장에 그대로 쓰면 추천이 시장보다 못했어요. 미장은 "1년 상승세(최근 한 달 제외) + 흑자"가 통했어요. 시장마다 따로 검증해야 해요.'],
  ['🔥','1년에 3배 넘게 오른 종목은 조심','평균은 좋아 보여도 중간값은 시장보다 −5%p, 나쁜 5%는 −40~−53%였어요. 그래서 미장 추천에 "⚠ 과열 주의"를 붙여요.'],
  ['😱','극단적 공포는 평균적으로 기회, 그래도 나눠서','공포탐욕지수 10 미만이던 날 S&P500을 샀다면 60일 뒤 평균 +11.5%로 아무 날(+3.5%)보다 훨씬 나았어요. 하지만 VIX 30 첫 돌파 22번 중 10번은 60일 뒤에도 더 빠져 있었어요(2008년 −25%). 공포 구간에선 한 번에 말고 나눠 사요. 자세한 건 😱 공포·탐욕 탭.'],
  ['🧭','시장 심리는 "언제", 공식은 "무엇을"','공포 구간에 낸 추천도 시장보다 나았어요(국장 60일 +12.6% vs 시장 +8.3%). 종목 고르는 공식은 국면과 상관없이 통해서 그대로 두고, 공포탐욕은 사는 시기·크기를 정하는 데만 써요.'],
  ['📉','좋은 공식도 몇 달씩 안 맞아요','3년 검증을 통과한 공식도 최근 3달은 20일 성적이 마이너스였어요. 그래서 실제 추천 성과를 매일 기록하고, 규칙은 매주 다시 검증해요.']];
var LAB_TIPS=[
  ['🎯','사기 전에 손절가부터','얼마에 살지보다 어디서 틀렸다고 인정할지를 먼저 정해요. 들어간 뒤에는 기준이 흐려져요.'],
  ['🪜','반씩 나눠 사기','1차에서 절반, 더 빠지면 2차에서 절반. 바로 오르면 절반은 벌고, 빠지면 평균 단가가 낮아져요.'],
  ['🧺','한 종목에 몰지 않기','아무 날이나 사도 20일 뒤 나쁜 10%는 −14% 넘게 빠졌어요. 추천 20개 중 여러 개로 나누면 한 종목의 사고가 전체를 망치지 않아요.'],
  ['🚀','급등 추격 금지','하루 +15% 넘게 오른 날 종가에 따라 사면 몇몇 대박 때문에 평균은 높아 보여도, 오른 비율은 아무 날보다 낮고 중간값은 마이너스, 나쁜 10%는 −30%쯤이었어요(위 표). 놓쳤으면 보내 주세요.'],
  ['🕯','장중보다 종가로 판단','지지 이탈·돌파는 장중에 잠깐 뚫는 일이 많아요. 판단은 종가 기준으로 해요.'],
  ['🧩','신호는 겹칠 때만','위 표처럼 신호 하나는 시장 평균과 거의 차이가 없어요. 위치(지지·매물대) + 거래량 + 추세가 같은 쪽을 가리킬 때만 의미가 있어요.'],
  ['📅','실적·이벤트 날짜 확인','실적 발표·금통위·CPI 같은 날은 차트 규칙이 잘 안 먹혀요. 이벤트 탭에서 미리 보고 그 전후는 크기를 줄여요.'],
  ['📒','기록하기','왜 샀는지, 어디서 손절할지 한 줄 적어 두면 나중에 같은 실수를 덜 해요(코인 매매일지처럼).']];
function _labRows(a){ return a.map(function(x){ return '<div class="lrow"><div class="ic">'+x[0]+'</div><div><p class="tt">'+x[1]+'</p><p class="bd">'+x[2]+'</p></div></div>'; }).join(''); }
function learnLab(){
  if(!_LX){ learnReal(); return '<div class="lcard" style="color:var(--faint)">불러오는 중…</div>'; }
  var st=_LX.stats;
  return '<div class="lcard"><h3>🧪 VANTOR가 검증하면서 배운 것</h3><p class="lead">추천 공식을 만들면서 국장 약 2,600종목 3년 자료로 직접 확인한 내용이에요. 교과서와 다른 것도 있어요.</p>'+_labRows(LAB_LEARN)+'</div>'
    +'<div class="lcard"><h3>📐 교과서 신호, 진짜 맞을까?</h3><p class="lead">시가총액 상위 300종목의 최근 2년에서 신호가 난 <b>모든 날</b>을 모아, '+(st?st.h:20)+'거래일 뒤 결과를 봤어요. <b>시장 대비</b>는 같은 날 전체 종목 평균을 뺀 값이라, 시장이 다 같이 오르내린 건 빠져 있어요.</p>'
    +_labTable(st)
    +'<div style="font-size:12.5px;line-height:1.7;margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--panel2)"><b>읽는 법</b> — 대부분 시장 대비 ±1~2%p 안이에요. "⚠ 평균만 높음"은 대박 몇 개가 평균을 끌어올렸을 뿐 오른 비율은 아무 날보다 낮은 신호예요. <b>신호 하나만으로는 결과가 거의 갈리지 않는다</b>는 뜻이에요. 그래서 우리 추천은 이런 신호 대신 검증에서 통한 안정성·고점 근접으로 점수를 매겨요. 실전 차트 탭의 예시들은 "이렇게 생겼다"를 보여 주는 교과서 장면이지, 늘 그렇게 된다는 뜻은 아니에요.</div>'
    +'<div style="font-size:11.5px;color:var(--faint);margin-top:8px">주의: 대상이 지금 살아남은 대형주라 전체적으로 좋게 나오고(오른 비율·평균이 높음), 2년간 강세장이었어요. 횟수가 500번 아래인 신호는 우연일 수 있어요. 매주 토요일 다시 계산해요'+(_LX.updated?' · '+_LX.updated.slice(0,10)+' 기준':'')+'.</div></div>'
    +'<div class="lcard"><h3>💡 실전 꿀팁</h3><p class="lead">위 검증과 매매 규칙을 만들면서 정리한 습관이에요.</p>'+_labRows(LAB_TIPS)+'</div>';
}
/* ═══ 😱 공포·탐욕 — 시장 심리 지표 요약 + 직접 검증(feeds/fear-study.json, scripts/fear_study.py) (2026-10-18) ═══ */
var _FS=null;
function _fsLoad(cb){ if(_FS){ cb&&cb(_FS); return; } _loadJ('feeds/fear-study.json').then(function(j){ _FS=j; cb&&cb(j); }); }
function _fsZoneKey(v){ return v<25?0:v<45?1:v<55?2:3; } // picks.fg 행 순서: 극단적 공포·공포·중립·탐욕(55↑)
function _fsColor(v){ return v<25?'#f6465d':v<45?'#f0b90b':v<55?'var(--sub)':'#2ebd85'; }
/* 추천 화면·홈 공용 한 줄: 지금 심리 + 과거 같은 구간에서 우리 추천 60일 성적 */
function _fsLine(US){ var j=_FS; if(!j||!j.now)return '';
  var n=j.now, pk=j.picks&&j.picks[US?'us60':'kr60'], g=pk&&pk.fg&&pk.fg[_fsZoneKey(n.fg)], sg=function(v){ return (v>=0?'+':'')+v.toFixed(1)+'%'; };
  var tip=n.fg<25?'과거엔 대체로 기회였지만 더 빠진 적도 있어요 → <b>한 번에 사지 말고 나눠서</b>':n.fg>=75?'과열 구간 → 새로 사는 크기는 줄이기':'';
  var mob='<div class="fsl-m" onclick="_fsOpen()" style="font-size:12.5px;margin:4px 0 8px;padding:8px 11px;border-radius:10px;border:1px solid '+(n.fg<25?'#f6465d':'var(--line2)')+';background:'+(n.fg<25?'rgba(246,70,93,.07)':'var(--panel2)')+'">😱 심리 <b style="color:'+_fsColor(n.fg)+'">'+Math.round(n.fg)+' '+n.zone+'</b>'+(g&&g.n?' · 같은 구간 추천 60일 <b class="'+(g.pick>=0?'up':'down')+'">'+sg(g.pick)+'</b>':'')+(n.fg<25?' · <b>나눠 사기</b>':n.fg>=75?' · 크기 줄이기':'')+' <span style="color:var(--gold)">›</span></div>';
  return mob+'<div class="fsl-full" style="font-size:12.5px;line-height:1.7;margin:6px 0 10px;padding:9px 12px;border-radius:10px;border:1px solid '+(n.fg<25?'#f6465d':'var(--line2)')+';background:'+(n.fg<25?'rgba(246,70,93,.07)':'var(--panel2)')+'">'
    +'<b>😱 시장 심리</b> — 공포탐욕지수 <b style="color:'+_fsColor(n.fg)+'">'+Math.round(n.fg)+' '+n.zone+'</b> <span style="color:var(--faint)">(지난주 '+Math.round(n.fgPrev1w)+')</span> · VIX <b>'+n.vix.toFixed(1)+'</b> · 하이일드 스프레드 <b>'+(n.hy==null?'—':n.hy.toFixed(2)+'%')+'</b>'
    +(g&&g.n?'<br>과거 3년 같은 구간에 낸 '+(US?'미장':'국장')+' 추천: 60거래일 뒤 평균 <b class="'+(g.pick>=0?'up':'down')+'">'+sg(g.pick)+'</b> (시장 '+sg(g.mkt)+', '+g.n+'주)':'')
    +(tip?' · '+tip:'')+' <span style="cursor:pointer;color:var(--gold);white-space:nowrap" onclick="_fsOpen()">자세히 →</span></div>'; }
function _fsOpen(){ showView('learn'); var b=document.querySelector('#ltabs button[data-l=fear]'); if(b)b.click(); }
function _fsSpark(s,o){ if(!s||s.length<2)return ''; var W=o.w||520,H=o.h||120,P=26, v=s.map(function(x){return x[1];}), lo=o.lo!=null?o.lo:Math.min.apply(null,v), hi=o.hi!=null?o.hi:Math.max.apply(null,v); if(hi===lo)hi=lo+1;
  var X=function(i){ return P+i*(W-P-6)/(s.length-1); }, Y=function(y){ return 6+(hi-y)*(H-22)/(hi-lo); };
  var bands=(o.bands||[]).map(function(b){ var y1=Y(Math.min(hi,b[1])), y0=Y(Math.max(lo,b[0])); return '<rect x="'+P+'" y="'+y1+'" width="'+(W-P-6)+'" height="'+Math.max(0,y0-y1)+'" fill="'+b[2]+'" opacity=".13"/>'; }).join('');
  var lines=(o.lines||[]).map(function(l){ return '<line x1="'+P+'" x2="'+(W-6)+'" y1="'+Y(l[0])+'" y2="'+Y(l[0])+'" stroke="'+l[1]+'" stroke-dasharray="4 3"/><text x="'+(W-8)+'" y="'+(Y(l[0])-3)+'" text-anchor="end" font-size="10" fill="'+l[1]+'">'+l[2]+'</text>'; }).join('');
  var path=s.map(function(x,i){ return (i?'L':'M')+X(i).toFixed(1)+' '+Y(x[1]).toFixed(1); }).join('');
  var tk=[0,Math.floor(s.length/2),s.length-1].map(function(i){ return '<text x="'+X(i)+'" y="'+(H-3)+'" font-size="10" fill="var(--faint)" text-anchor="'+(i?(i===s.length-1?'end':'middle'):'start')+'">'+String(s[i][0]).slice(2,7).replace('-','.')+'</text>'; }).join('');
  var last=s[s.length-1];
  return '<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;max-width:'+W+'px;height:auto;display:block">'+bands+lines
    +'<text x="2" y="'+(Y(hi)+8)+'" font-size="10" fill="var(--faint)">'+hi+'</text><text x="2" y="'+Y(lo)+'" font-size="10" fill="var(--faint)">'+lo+'</text>'
    +'<path d="'+path+'" fill="none" stroke="'+(o.c||'#2b6cff')+'" stroke-width="1.6"/><circle cx="'+X(s.length-1)+'" cy="'+Y(last[1])+'" r="3.5" fill="'+(o.c||'#2b6cff')+'"/>'+tk+'</svg>'; }
function _fsTable(rows,cols){ var c=function(x,k){ if(!x)return '<td>—</td>'; var v=x[k]; return '<td style="padding:6px">'+(k==='up'?v+'%':k==='n'?x.n.toLocaleString()+' <span style="color:var(--faint)">('+x.ep+'번)</span>':'<span class="'+(v>0?'up':v<0?'down':'')+'">'+(v>0?'+':'')+v+'%</span>')+'</td>'; };
  var base=rows[rows.length-1];
  return '<div style="overflow-x:auto"><table style="width:100%;min-width:560px;font-size:12.5px;border-collapse:collapse"><thead><tr style="color:var(--faint);font-size:11.5px"><th style="text-align:left;padding:6px">구간</th><th>날 수 (묶음)</th><th>20일 뒤 평균</th><th>60일 뒤 평균</th><th>60일 뒤 오른 비율</th><th>60일 뒤 나쁜 10%</th></tr></thead><tbody>'
    +rows.map(function(r){ var b=r===base, hot=!b&&r.h60&&base.h60&&r.h60.avg>base.h60.avg+1; return '<tr style="border-top:1px solid var(--line2)'+(b?';color:var(--faint)':'')+'"><td style="text-align:left;padding:6px;font-weight:700">'+r.nm+(hot?' ✓':'')+'</td>'+c(r.h20,'n')+c(r.h20,'avg')+c(r.h60,'avg')+c(r.h60,'up')+c(r.h60,'p10')+'</tr>'; }).join('')+'</tbody></table></div>'; }
function _fsPicks(p){ if(!p)return '<div style="color:var(--faint)">추천 검증 자료가 아직 없어요.</div>';
  var sg=function(v){ return '<span class="'+(v>0?'up':v<0?'down':'')+'">'+(v>0?'+':'')+v.toFixed(1)+'%</span>'; };
  var tb=function(k,nm){ var x=p[k]; if(!x)return ''; return '<tr style="border-top:1px solid var(--line2)"><td colspan="5" style="text-align:left;padding:8px 6px 4px;font-weight:800">'+nm+' <span style="color:var(--faint);font-weight:400">'+x.from.slice(2,7).replace('-','.')+'~'+x.to.slice(2,7).replace('-','.')+'</span></td></tr>'
    +x.fg.concat([x.all]).map(function(r){ return r.n?'<tr><td style="text-align:left;padding:5px 6px'+(r.nm==='전체'?';color:var(--faint)':'')+'">'+(r.nm==='전체'?'전체(아무 주)':r.nm)+'</td><td>'+r.n+'주</td><td>'+sg(r.mkt)+'</td><td style="font-weight:800">'+sg(r.pick)+'</td><td>'+sg(r.ex)+'p · 이긴 주 '+r.win+'%</td></tr>':''; }).join(''); };
  return '<div style="overflow-x:auto"><table style="width:100%;min-width:560px;font-size:12.5px;border-collapse:collapse"><thead><tr style="color:var(--faint);font-size:11.5px"><th style="text-align:left;padding:6px">그 주의 공포탐욕</th><th>횟수</th><th>시장 평균</th><th>우리 추천</th><th>차이</th></tr></thead><tbody>'
    +tb('kr60','🇰🇷 국장 추천 · 60거래일 뒤')+tb('us60','🇺🇸 미장 추천 · 60거래일 뒤')+tb('kr20','🇰🇷 국장 추천 · 20거래일 뒤')+tb('us20','🇺🇸 미장 추천 · 20거래일 뒤')+'</tbody></table></div>'; }
var FS_SUM=[ // 2026-10-18 방진호 님이 보낸 '소몽카페' 라이브 슬라이드 5장 요약
  ['🚨','증시 리스크 경계 모드 진입 (단기 유의)','VIX(앞으로 한 달 변동성에 거는 값)가 20을 넘었어요. 보통 20 = 주의, 30 = 공포로 봐요. 26년 3월 미-이란 전쟁 때는 30까지 갔어요. "당분간 고변동이 본격화될 수 있다"는 신호예요.'],
  ['📉','위기 선행지표, 하이일드 스프레드 박스권 돌파','신용이 낮은 회사채 금리가 국채보다 얼마나 높은지(하이일드 스프레드)가 3.2% 박스를 뚫고 3.3%가 됐어요. 돈 빌리기 어려워진다는 뜻이라 위기를 먼저 알려 주는 지표예요. 25년 3월 관세 쇼크(4.5%↑), 26년 3월 미-이란 쇼크 때 올랐고, 이번엔 코어위브발 AI 자금 조달 우려가 원인으로 꼽혀요.'],
  ['😱','공포탐욕지수 18 — 하반기 첫 극단적 공포','CNN 공포탐욕지수가 지난주 46(중립)에서 18(극단적 공포)로 떨어졌어요(10/17 아침 기준). 25 아래가 극단적 공포예요. 이런 구간은 1년에 1~2번 와요(25년 10월, 26년 3~4월, 26년 10월).'],
  ['💎','"10 이하는 절호의 기회" — 극단적 공포는 지나고 보면 기회','역대 가장 낮았던 날: ① 1 — 2020.3.23 코로나 ② 2 — 2008.9.17 금융위기 ③ 3 — 2020.3.12 코로나 ④ 4 — 2025.4.5 관세 전쟁 ⑤ 5 — 2008.9.29·2008.10.10·2011.8.8(미국 신용등급 강등)·2022.6.16 ⑨ 6 — 2018.12.24 미중 무역전쟁·2020.3.16. 지나고 보면 대부분 좋은 매수 자리였다는 주장이에요.'],
  ['🏦','공포지수 한 자리일 때 연금·절세 계좌로 매수','상반기 1번, 하반기 1번쯤 오는 기회라 장기·절세 계좌(연금저축·IRP)에서 미국 지수 ETF를 사거나, 적립식 금액을 늘리는 방법을 권해요. 예: TIGER 미국S&P500(360750, 올해 +3.6%, 고점 대비 −11.6%), KODEX 미국S&P500(379800), TIGER 미국나스닥100(133690, 올해 +8.4%, −15.4%), KODEX 미국나스닥100(379810), ACE 미국S&P500(360200) 등(10/18 기준).']];
function learnFear(){
  if(!_FS){ _fsLoad(function(){ if(_learnTab==='fear'){ var el=$('#learnBody'); if(el)el.innerHTML=_FS?learnFear():'<div class="lcard">자료를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>'; } }); return '<div class="lcard" style="color:var(--faint)">불러오는 중…</div>'; }
  var j=_FS, n=j.now, sg=function(v){ return v==null?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'">'+(v>0?'+':'')+v+'%</span>'; };
  var ev=function(a,nm){ return '<div style="overflow-x:auto"><table style="width:100%;min-width:480px;font-size:12.5px;border-collapse:collapse"><thead><tr style="color:var(--faint);font-size:11.5px"><th style="text-align:left;padding:6px">'+nm+'</th><th>그날 값</th><th>20일 뒤</th><th>60일 뒤</th><th>그 뒤 60일 안 최저</th></tr></thead><tbody>'
    +a.map(function(e){ return '<tr style="border-top:1px solid var(--line2)"><td style="text-align:left;padding:5px 6px">'+e.d+'</td><td>'+e.v+'</td><td>'+sg(e.r20)+'</td><td style="font-weight:800">'+sg(e.r60)+'</td><td>'+sg(e.dd)+'</td></tr>'; }).join('')+'</tbody></table></div>'; };
  var vx=j.spxVixEvents||[], vxBad=vx.filter(function(e){return e.r60!=null&&e.r60<0;}).length, sp=j.spxFg, ks=j.ksFg, pk=j.picks||{};
  var a10=sp[0].h60, ka=ks[0].h60, kr60=pk.kr60&&pk.kr60.fg[0], us60=pk.us60&&pk.us60.fg[0], kr20=pk.kr20&&pk.kr20.fg[0];
  var LEARN=[
    ['✓','극단적 공포는 평균적으로 좋은 매수 자리였어요','공포탐욕지수 10 미만이던 날 S&P500을 샀으면 60거래일 뒤 평균 +'+a10.avg+'%, '+a10.up+'%가 올랐어요(아무 날: 평균 +'+sp[sp.length-1].h60.avg+'%, '+sp[sp.length-1].h60.up+'%). 코스피도 60일 뒤 평균 '+ka.avg+'%였어요. 다만 2020.9 이후 6년 자료이고 묶음은 '+a10.ep+'번뿐이에요.'],
    ['⚠','하지만 늘 바로 오르진 않아요','VIX가 30을 처음 넘은 날 '+vx.length+'번(1990~) 중 '+vxBad+'번은 60일 뒤에도 더 빠져 있었어요. 2008년 9월은 −25%, 2020년 2월은 그 뒤 −25%까지 더 빠졌어요. 공포가 "시작"된 날보다 이미 깊어진 뒤가 나았어요.'],
    ['🪜','그래서 한 번에 말고 나눠서','슬라이드 말처럼 적립식·분할 매수가 맞는 방법이에요. 공포 구간에 들어오면 나눠 사기 시작하고, 더 빠지면 더 사는 식으로요. 연금·절세 계좌처럼 오래 묻어 둘 돈이 이 전략에 맞아요.'],
    ['🧭','종목 고르는 공식은 그대로 둬요',(kr60?'공포탐욕 25 미만인 주에 낸 국장 추천은 60일 뒤 평균 '+kr60.pick+'%(시장 '+kr60.mkt+'%), ':'')+(us60?'미장 추천은 '+us60.pick+'%(시장 '+us60.mkt+'%)였어요. ':'')+'공포 구간에도 추천이 시장보다 나았어요. 다만 20일로 보면 국장 차이가 '+(kr20?kr20.ex:'—')+'%p로 거의 없고, 횟수도 17~18주라 공식을 바꿀 근거는 부족해요. 공포탐욕은 "무엇을"이 아니라 <b>"언제·얼마나"</b>를 정하는 데 써요.'],
    ['🔥','반대로 극단적 탐욕(75↑)은 조심','코스피는 공포탐욕 75 이상이던 날 산 경우 60일 뒤 평균 '+ks[5].h60.avg+'%(아무 날 '+ks[ks.length-1].h60.avg+'%), S&P500도 '+sp[5].h60.avg+'%로 평균보다 낮았어요.']];
  var now='<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-top:6px">'
    +[['공포탐욕지수 (CNN)',Math.round(n.fg),n.zone+' · 지난주 '+Math.round(n.fgPrev1w)+' · 한 달 전 '+Math.round(n.fgPrev1m),_fsColor(n.fg)],
      ['VIX',n.vix.toFixed(1),'20 주의 · 30 공포 · '+n.vixDate.slice(5).replace('-','/')+' 마감',n.vix>=30?'#f6465d':n.vix>=20?'#f0b90b':'var(--ink)'],
      ['하이일드 스프레드',n.hy==null?'—':n.hy.toFixed(2)+'%','20일 '+(n.hy20>=0?'+':'')+n.hy20+'%p · 3.2% 위면 경계',n.hy>=3.2?'#f0b90b':'var(--ink)']].map(function(t){
      return '<div style="border:1px solid var(--line2);border-radius:12px;padding:10px 12px"><div style="font-size:12px;color:var(--sub)">'+t[0]+'</div><div style="font-size:26px;font-weight:900;color:'+t[3]+'">'+t[1]+'</div><div style="font-size:11.5px;color:var(--faint)">'+t[2]+'</div></div>'; }).join('')+'</div>';
  return '<div class="lcard"><h3>😱 공포·탐욕 — 시장 심리 지표</h3><p class="lead">방진호 님이 보낸 라이브 슬라이드 5장을 요약하고, 그 주장이 맞는지 과거 자료로 직접 확인했어요. 지금 값은 매일 아침 갱신돼요.</p>'+now
    +'<div style="margin-top:12px">'+_fsSpark(j.fgTrend,{lo:0,hi:100,c:'#2b6cff',bands:[[0,25,'#f6465d'],[75,100,'#2ebd85']],lines:[[25,'#f6465d','25 극단적 공포'],[10,'#f6465d','10']]})+'<div style="font-size:11.5px;color:var(--faint);text-align:center">공포탐욕지수 최근 1년</div></div>'
    +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:10px;margin-top:8px"><div>'+_fsSpark(j.vixTrend,{c:'#e0a82e',lines:[[20,'#f0b90b','20 주의'],[30,'#f6465d','30 공포']]})+'<div style="font-size:11.5px;color:var(--faint);text-align:center">VIX 최근 1년</div></div>'
    +'<div>'+_fsSpark(j.hyTrend,{c:'#a78bfa',lines:[[3.2,'#f0b90b','3.2 박스 상단']]})+'<div style="font-size:11.5px;color:var(--faint);text-align:center">하이일드 스프레드 최근 2년 (%)</div></div></div></div>'
    +'<div class="lcard"><h3>📝 슬라이드 요약</h3>'+_labRows(FS_SUM)+'</div>'
    +'<div class="lcard"><h3>🧪 직접 검증 — VANTOR가 배운 것</h3>'+_labRows(LEARN)+'</div>'
    +'<div class="lcard"><h3>📐 공포탐욕지수 구간별, 그날 샀다면</h3><p class="lead">'+j.fgFrom.slice(0,7).replace('-','.')+' 이후 매일의 공포탐욕지수로 나눠, 그날 종가에 지수를 샀을 때 20·60거래일 뒤 결과예요. 국장은 미국 전날 값을 보고 다음 날 산 걸로 쳤어요. (묶음) = 20거래일 넘게 떨어진 별개 구간 수예요. ✓ = 60일 평균이 아무 날보다 1%p 넘게 나은 구간.</p>'
    +'<b style="font-size:13px">🇺🇸 S&P500</b>'+_fsTable(sp)+'<div style="height:10px"></div><b style="font-size:13px">🇰🇷 코스피</b>'+_fsTable(ks)
    +'<div style="font-size:11.5px;color:var(--faint);margin-top:6px">코스피는 25~26년 큰 상승장이 섞여 60일 숫자가 크게 나와요. 공포탐욕 과거 자료는 CNN 이 주는 2020.9 이후만 있어요.</div></div>'
    +'<div class="lcard"><h3>📐 VIX 구간별 (1990년부터, 36년)</h3><p class="lead">더 긴 자료로 같은 질문을 해 봤어요. VIX 30 이상이던 날 산 경우 평균은 좋았지만, 나쁜 10%는 여전히 크게 빠졌어요.</p>'
    +'<b style="font-size:13px">🇺🇸 S&P500</b>'+_fsTable(j.spxVix)+'<div style="height:10px"></div><b style="font-size:13px">🇰🇷 코스피 (2000년부터)</b>'+_fsTable(j.ksVix)+'</div>'
    +'<div class="lcard"><h3>📅 사건별로 보기</h3><p class="lead">구간 평균에 가려진 개별 사건이에요. 공포탐욕 25 아래로 "처음" 들어간 날(직전 60거래일 안에 없던 경우)과 VIX가 30을 처음 넘은 날이에요.</p>'
    +ev(j.spxEvents,'S&P500 · 공포탐욕 25 아래 첫날')+'<div style="height:10px"></div>'+ev(j.ksEvents,'코스피 · (미국 다음 날)')+'<div style="height:10px"></div>'+ev(vx,'S&P500 · VIX 30 첫 돌파')+'</div>'
    +'<div class="lcard"><h3>🧭 우리 추천에 적용 — 공포 구간에도 통했나</h3><p class="lead">3년 백테스트의 매주 추천을 그 주 공포탐욕지수로 나눴어요. 시장 평균 = 그 주 거래 활발한 종목 전체 평균.</p>'+_fsPicks(pk)
    +'<div style="font-size:12.5px;line-height:1.7;margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--panel2)"><b>적용한 것</b> — 추천 공식은 그대로 두고, 추천 화면과 디스코드 추천 이미지 위에 <b>지금 시장 심리 + 과거 같은 구간에서 우리 추천 성적</b>을 한 줄로 보여 줘요. 극단적 공포(25 미만)면 "나눠서 사기", 극단적 탐욕(75 이상)이면 "크기 줄이기"를 같이 띄워요. 추천 성적 표는 매달 1일 백테스트 때 다시 계산해요.</div>'
    +'<div style="font-size:11.5px;color:var(--faint);margin-top:8px">한계: 공포탐욕 과거 자료가 6년뿐이고, 극단적 공포 구간은 몇 번 되지 않아요. 지나간 결과이고 앞으로도 그렇다는 보장은 없어요 · 갱신 '+esc(j.updated)+'</div></div>';
}
function renderLearn(){
  var el=$('#learnBody'); if(!el) return;
  var fn={fear:learnFear,lab:learnLab,real:learnReal,basic:learnBasic,candle:learnCandle,pattern:learnPattern,struct:learnStruct,ind:learnInd,tips:learnTips,mind:learnMind,wave:learnWave,econ:learnEcon}[_learnTab]||learnBasic;
  el.innerHTML=fn();
}
window.renderLearn=renderLearn;
$$('#ltabs button').forEach(function(b){ b.onclick=function(){ _learnTab=b.dataset.l; $$('#ltabs button').forEach(function(x){x.classList.toggle('on',x===b);}); renderLearn(); }; });

/* ═══════════ 카드 접기/숨김 상태 (렌더보다 먼저 정의 — renderSummary가 참조) ═══════════ */
var CARDPREF={collapsed:{},hidden:{}};
try{ var _cp=JSON.parse(localStorage.getItem('aurCards')||'null'); if(_cp)CARDPREF=Object.assign({collapsed:{},hidden:{}},_cp); }catch(e){}
if(!CARDPREF.d1012){ CARDPREF.collapsed['실시간포착급등급락거래폭발']=true; CARDPREF.d1012=1; try{ localStorage.setItem('aurCards',JSON.stringify(CARDPREF)); }catch(e){} } // 홈 정리(10/12): 실시간 포착은 처음엔 접어 둠
/* 홈 정리(11/19 사용자 '가'): 지수 줄과 같은 숫자 — PC '시장'·'시장 심리' 타일, 폰 큰 숫자 3칸 — 은 처음엔 숨김. 화면 편집에서 다시 켤 수 있다 */
var GL_HIDE=[['gl_mkt','홈 · 시장 타일 (PC, 지수 줄과 같은 숫자)','#glance #gl-mkt'],['gl_fg','홈 · 시장 심리 타일 (PC, 지수 줄과 같은 숫자)','#glance #gl-fg'],['ga_ks','홈 · 큰 숫자 3칸 (휴대폰, 지수 줄과 같은 숫자)','#glance .ga-ks','#glance #gaBreadth{padding-top:0!important}#glance .ga-sum{padding-top:8px!important;padding-bottom:8px!important}']];
if(!CARDPREF.d1119){ GL_HIDE.forEach(function(g){ CARDPREF.hidden[g[0]]=1; }); CARDPREF.d1119=1; try{ localStorage.setItem('aurCards',JSON.stringify(CARDPREF)); }catch(e){} }
/* 11/19 2차 정리(사용자 '가'): 추천 화면의 AI·퀀트 모의계좌(퀀트 트레이딩 메뉴와 같은 내용), 이벤트 화면의 '이번주 증시 이벤트' 표(위클리 캘린더와 같은 주)는 처음엔 숨김 */
if(!CARDPREF.d1119b){ ['AI퀀트모의계좌국내','AI퀀트모의계좌미국','이번주증시이벤트'].forEach(function(id){ CARDPREF.hidden[id]=1; }); CARDPREF.d1119b=1; try{ localStorage.setItem('aurCards',JSON.stringify(CARDPREF)); }catch(e){} }
function saveCardPref(){ try{localStorage.setItem('aurCards',JSON.stringify(CARDPREF));}catch(e){} }

/* ═══════════ 초기화 ═══════════ */
renderIdx(); _renderTabbar('home'); renderTune(); renderRadar(); renderSmart(); renderFlow(); renderCats(); renderStrongSectors(); fetchNews(); updateWatchBadge(); if(typeof renderRailWatch==='function')renderRailWatch(); if(typeof renderRailBtc==='function')renderRailBtc(); if(typeof renderHomeMarket==='function')renderHomeMarket();

/* ═══════════ 카드 편집기 ═══════════ */
function cardId(card){
  var h=card.querySelector('.ch h2'); var txt=h?h.textContent:'';
  if(txt.indexOf('이번주 증시 이벤트')===0)return '이번주증시이벤트'; // (11/19) 제목 뒤 날짜가 매주 바뀌어 숨김 설정이 풀리지 않게
  // (11/17) 제목 한글화 — 저장된 숨김·순서 설정이 끊기지 않게 옛 영어 이름으로 id 를 만든다
  [['시장 흐름','MARKET FLOW'],['단타 레이더','DAY TRADE RADAR'],['스마트 머니','SMART MONEY'],['시장 뉴스','MARKET NEWS'],['레이더 TOP 10','RADAR TOP 10'],['카테고리 순위 변화','CATEGORY 순위 변화'],['카테고리 점수 히트맵','CATEGORY SCORE 히트맵'],['코인 레이더','COIN RADAR'],['레이더 엔진 튜닝','RADAR 엔진 튜닝'],['VANTOR 점수','VANTOR SCORE']].forEach(function(r){ if(txt.indexOf(r[0])===0)txt=r[1]+txt.slice(r[0].length); });
  return (txt||'').replace(/[^\w가-힣]/g,'').slice(0,24)||('card'+([].indexOf.call(document.querySelectorAll('.card'),card)));
}
function applyCollapse(card,c){ card.classList.toggle('collapsed',!!c); }
/* 이미지 저장 (JPG) — 칸마다 📷, 상단 📸 는 지금 화면 전체 (10/12 사용자 결정). html2canvas 는 처음 누를 때만 불러온다 */
var _h2cP=null;
function _h2c(){ if(window.html2canvas)return Promise.resolve(window.html2canvas); if(_h2cP)return _h2cP;
  _h2cP=new Promise(function(ok,no){ var sc=document.createElement('script'); sc.src='https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js'; sc.onload=function(){ ok(window.html2canvas); }; sc.onerror=function(){ _h2cP=null; no(new Error('load')); }; document.head.appendChild(sc); }); return _h2cP; }
function _shotName(t){ var d=new Date(), p=function(n){return String(n).padStart(2,'0');};
  return 'vantor-'+String(t||'').replace(/[^0-9A-Za-z가-힣]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40)+'-'+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'-'+p(d.getHours())+p(d.getMinutes())+'.jpg'; }
function saveJpg(el,title){ if(!el)return; var bg=getComputedStyle(document.body).backgroundColor||'#ffffff';
  if(typeof toast==='function')toast('📷 이미지 만드는 중…');
  _h2c().then(function(h2c){ return h2c(el,{backgroundColor:bg,scale:Math.min(2,window.devicePixelRatio||1)*1.5,useCORS:true,logging:false,
      ignoreElements:function(n){ return n.classList&&(n.classList.contains('cardshot')||n.classList.contains('cardtog')); }}); })
    .then(function(cv){ var a=document.createElement('a'); a.download=_shotName(title); a.href=cv.toDataURL('image/jpeg',0.92); document.body.appendChild(a); a.click(); a.remove(); if(typeof toast==='function')toast('✅ '+a.download+' 저장'); })
    .catch(function(){ if(typeof toast==='function')toast('이미지를 만들지 못했어요 · 잠시 후 다시 눌러 주세요'); else alert('이미지를 만들지 못했어요'); }); }
function saveViewJpg(){ var v=$('.view.on'), mc=document.querySelector('.maincol'); var tgt=(document.body.classList.contains('home-glance')&&$('#glance'))?$('#glance'):(v||mc);
  var h=(tgt&&tgt.querySelector('h2,.sec-title'))||null; saveJpg(tgt,h?h.textContent:'화면'); }
window.saveJpg=saveJpg; window.saveViewJpg=saveViewJpg;
function initCards(){
  $$('.card').forEach(function(card){
    var ch=card.querySelector('.ch'), h=card.querySelector('.ch h2'); if(!ch||!h)return;
    var id=cardId(card); card.dataset.card=id;
    if(CARDPREF.hidden[id]){ card.style.display='none'; } else if(card.style.display==='none'){ card.style.display=''; }
    if(!ch.querySelector('.cardshot')){ var sb=document.createElement('button'); sb.className='cardshot'; sb.title='이 칸을 JPG 이미지로 저장'; sb.textContent='📷';
      var rb0=ch.querySelector('.r'); if(rb0)rb0.appendChild(sb); else ch.appendChild(sb);
      sb.onclick=function(ev){ ev.stopPropagation(); saveJpg(card,(h.textContent||'vantor').trim()); }; }
    if(!ch.querySelector('.cardtog')){
      var btn=document.createElement('button'); btn.className='cardtog'; btn.title='접기/펴기'; btn.textContent='▾';
      var rbox=ch.querySelector('.r'); if(rbox)rbox.appendChild(btn); else ch.appendChild(btn);
      btn.onclick=function(ev){ ev.stopPropagation(); var c=!card.classList.contains('collapsed'); applyCollapse(card,c); CARDPREF.collapsed[id]=c; if(!c)delete CARDPREF.collapsed[id]; saveCardPref(); applyCollapseCss(); };
    }
    applyCollapse(card,CARDPREF.collapsed[id]);
  });
  applyCollapseCss();
}
/* id별 CSS로 접힘 강제 — 재렌더 순간에도 즉시 접힌 채(깜빡임 없이) 유지 */
function applyCollapseCss(){
  var ids=Object.keys((CARDPREF&&CARDPREF.collapsed)||{});
  var css=ids.map(function(id){ var sel='.card[data-card="'+id+'"]'; return sel+'>*:not(.ch){display:none!important}'+sel+' .cardtog{transform:rotate(-90deg)}'; }).join('');
  (GL_HIDE||[]).forEach(function(g){ if(CARDPREF.hidden[g[0]])css+=g[2]+'{display:none!important}'+(g[3]||''); });
  var st=document.getElementById('collapseStyle'); if(!st){ st=document.createElement('style'); st.id='collapseStyle'; document.head.appendChild(st); }
  st.textContent=css;
}
/* 새로 렌더되는 카드에도 접힘 상태 자동 재적용(모든 탭·비동기 렌더 포함) */
(function(){ if(window._cardObs||!window.MutationObserver)return; var t=null;
  var obs=new MutationObserver(function(muts){ var need=false;
    for(var i=0;i<muts.length&&!need;i++){ var an=muts[i].addedNodes;
      for(var j=0;j<an.length;j++){ var nd=an[j]; if(nd.nodeType!==1)continue;
        if((nd.classList&&nd.classList.contains('card'))||(nd.querySelector&&nd.querySelector('.card'))){ need=true; break; } } }
    if(need){ clearTimeout(t); t=setTimeout(function(){ if(typeof initCards==='function')initCards(); },60); } });
  try{ obs.observe(document.body,{childList:true,subtree:true}); window._cardObs=obs; }catch(e){}
})();
function openCardEditor(){
  var cards=$$('.card').filter(function(c){return c.querySelector('.ch h2');});
  // 중복 id 제거(대표 1개씩)
  var seen={}, list=GL_HIDE.map(function(g){ return {id:g[0],nm:g[1]}; });
  cards.forEach(function(c){ var id=cardId(c), nm=c.querySelector('.ch h2').textContent.trim(); if(seen[id])return; seen[id]=1; list.push({id:id,nm:nm}); });
  var bg=document.createElement('div'); bg.className='modal-bg';
  bg.innerHTML='<div class="modal"><h3>⚙️ 화면 편집</h3><div class="msub">보고 싶은 항목만 켜두세요. 카드 제목의 ▾ 로 접을 수도 있어요.</div>'
    +list.map(function(x){return '<div class="edrow'+(CARDPREF.hidden[x.id]?'':' on')+'" data-id="'+x.id+'"><span class="sw"></span><span class="nm">'+x.nm+'</span></div>';}).join('')
    +'<div class="mfoot"><button class="mbtn" id="edReset">전체 켜기</button><button class="mbtn pri" id="edDone">완료</button></div></div>';
  document.body.appendChild(bg);
  bg.addEventListener('click',function(e){ if(e.target===bg)close(); });
  function close(){ bg.remove(); }
  $$('.edrow',bg).forEach(function(row){ row.onclick=function(){ var id=row.dataset.id; var on=row.classList.toggle('on');
    if(on)delete CARDPREF.hidden[id]; else CARDPREF.hidden[id]=1; saveCardPref(); initCards(); }; });
  $('#edReset',bg).onclick=function(){ CARDPREF.hidden={}; saveCardPref(); $$('.edrow',bg).forEach(function(r){r.classList.add('on');}); initCards(); };
  $('#edDone',bg).onclick=close;
}
window.openCardEditor=openCardEditor;
/* 앱을 별도 팝업 창으로 — 모니터링용. 현재 보는 화면(뷰)을 그대로 열어줌 */
function openPopup(){
  var v=(document.querySelector('.view.on')||{}).id||''; v=v.replace('v-','');
  var url=location.href.split('#')[0]+(v?('#'+v):'');
  var w=Math.min((screen.availWidth||1400)-40,1180), h=Math.min((screen.availHeight||900)-40,860);
  var win=window.open(url,'bamtol_popup','width='+w+',height='+h+',menubar=no,toolbar=no,location=no,resizable=yes');
  if(!win){ if(typeof toast==='function')toast('팝업이 차단됐어요 — 브라우저 팝업 허용을 켜주세요'); }
  else { try{win.focus();}catch(e){} }
}
window.openPopup=openPopup;
/* 팝업(또는 링크)로 열릴 때 #뷰 해시가 있으면 그 화면으로 */
(function(){ var h=(location.hash||'').replace('#','');
  if(h && $('#v-'+h)) setTimeout(function(){ try{showView(h);}catch(e){} },300); })();

/* ═══════════ 오늘의 시장 한 줄 요약 (상단) ═══════════ */
function renderSummary(){
  var el=$('#marketSummary'); if(!el) return;
  if(CARDPREF.hidden['시장요약']){ el.innerHTML=''; return; }
  var ks=IDX.find(function(x){return x.nm==='KOSPI';})||{}, kq=IDX.find(function(x){return x.nm==='KOSDAQ';})||{};
  var b=FLOW.breadth||{}, up=b.up||0, dn=b.down||0;
  var mood=(ks.c||0)>=0.3?['강세','up','📈']:(ks.c||0)<=-0.3?['약세','down','📉']:['혼조','flat','➖'];
  var topCat=(getCats()||[]).slice().sort(function(a,b){return b.sc-a.sc;})[0];
  var topStk=(RADAR||[])[0];
  var breadthTxt=(up+dn)>0?('상승 '+up+' · 하락 '+dn):'';
  var line='오늘 시장은 '+mood[2]+' <span class="'+mood[1]+'">'+mood[0]+'</span>';
  if(ks.nm)line+=' · 코스피 <span class="'+cls(ks.c)+'">'+pctTxt(ks.c||0)+'</span>';
  el.innerHTML='<div class="msum" data-card="시장요약"><div class="hl">'+line+'</div>'
    +'<div class="chips">'
    +(breadthTxt?'<div class="chip">🌊 <small>등락</small> '+breadthTxt+'</div>':'')
    +(topCat?'<div class="chip" onclick="showView(\'market\')">🔥 <small>강한 업종</small> '+topCat.ic+' '+topCat.nm+' <span class="up">'+pctTxt(topCat.chg)+'</span></div>':'')
    +(topStk?'<div class="chip" onclick="openStock(\''+topStk.c+'\')">🎯 <small>RADAR 1위</small> '+topStk.n+' <span class="scorepill" style="min-width:0;padding:1px 6px">'+topStk.score+'</span></div>':'')
    +'</div></div>';
}
/* ═══════════ 오늘의 브리핑 (토글: 밤사이·장전 / 장마감) ═══════════ */
var briefMode='pre', BRIEF_US=null, BRIEF_BTC=null, BRIEF_ETH=null;
var TECHNM={NVDA:'엔비디아',TSLA:'테슬라',AAPL:'애플',MSFT:'MS',AMZN:'아마존',META:'메타',GOOGL:'구글',AMD:'AMD',AVGO:'브로드컴',NFLX:'넷플릭스'};
function setBriefMode(m){ briefMode=m; renderBriefing(); }
window.setBriefMode=setBriefMode;
async function loadBriefData(){
  var A='SPY,QQQ,DIA,SMH,IWM,VIXY,XLK,XLE,XLF,XLV,LIT,UUP,TLT,USO,GLD,SLV';
  var B='NVDA,TSLA,AAPL,MSFT,AMZN,META,GOOGL,AMD,AVGO,NFLX';
  try{ var res=await Promise.all([
      fetch(PROXY+'/quotes?mkt=US&codes='+A).then(function(r){return r.json();}).catch(function(){return null;}),
      fetch(PROXY+'/quotes?mkt=US&codes='+B).then(function(r){return r.json();}).catch(function(){return null;})]);
    var m={}; res.forEach(function(q){ if(q&&q.quotes)q.quotes.forEach(function(x){ if(x&&x.c!=null)m[x.code]=x; }); });
    if(Object.keys(m).length)BRIEF_US=m; }catch(e){}
  try{ var bt=await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr?symbols=%5B%22BTCUSDT%22,%22ETHUSDT%22%5D').then(function(r){return r.json();});
    if(Array.isArray(bt))bt.forEach(function(t){ if(t.symbol==='BTCUSDT')BRIEF_BTC={px:+t.lastPrice,c:+t.priceChangePercent}; if(t.symbol==='ETHUSDT')BRIEF_ETH={px:+t.lastPrice,c:+t.priceChangePercent}; }); if(typeof renderRailBtc==='function')renderRailBtc(); }catch(e){}
  renderBriefing();
}
function _bp(label,val){ return '<div class="bpill"><span class="bl">'+label+'</span>'+val+'</div>'; }
function _pc(c){ c=+c||0; return '<span class="'+cls(c)+'">'+arw(c)+' '+pctTxt(c)+'</span>'; }
function _dec(s){ try{ var d=document.createElement('textarea'); d.innerHTML=s; s=d.value; d.innerHTML=s; return d.value; }catch(e){ return s; } }
function _bnews(k){ return (_lastNews||[]).slice(0,k).map(function(n){return '<a class="bnews" href="'+n.link+'" target="_blank" rel="noopener"><span class="tm">'+relTime(n.t)+'</span>'+esc(_dec(n.title))+'</a>';}).join(''); }
function _row(cap,inner){ return inner?('<div class="brow"><span class="bcap">'+cap+'</span>'+inner+'</div>'):''; }
var briefCollapsed={os:true,kr:true}; // 기본 접힘 — 헤더 한 줄 요약만 보이게(한눈에 깔끔)
try{ var _bc=JSON.parse(localStorage.getItem('aurBrief')||'null'); if(_bc)briefCollapsed=_bc; }catch(e){}
function toggleBriefSec(k){ briefCollapsed[k]=!briefCollapsed[k]; try{localStorage.setItem('aurBrief',JSON.stringify(briefCollapsed));}catch(e){} renderBriefing(); }
window.toggleBriefSec=toggleBriefSec;
function _sec(key,title,summary,inner){ var col=briefCollapsed[key]?' collapsed':'';
  return '<div class="bsec'+col+'"><div class="bsec-h" onclick="toggleBriefSec(\''+key+'\')"><span class="tw">▾</span> <b>'+title+'</b>'+(summary?'<span class="bsum">'+summary+'</span>':'')+'</div><div class="bsec-b">'+(inner||'')+'</div></div>'; }
function _preComment(U){
  var q=U['QQQ'], spy=U['SPY'], dia=U['DIA'], smh=U['SMH'], tlt=U['TLT'], uso=U['USO'], gld=U['GLD'];
  if(!q||q.c==null)return '미국 지수 데이터를 불러오는 중…';
  var mood=q.c>=0.3?'강세':(q.c<=-0.3?'약세':'혼조');
  var s='📌 밤사이 미국 증시는 <b>'+mood+'</b> 마감했습니다(S&P '+pctTxt(spy?spy.c:0)+', 나스닥 '+pctTxt(q.c)+', 다우 '+pctTxt(dia?dia.c:0)+').';
  var techs=Object.keys(TECHNM).map(function(k){return U[k]?{k:k,c:U[k].c}:null;}).filter(Boolean).sort(function(a,b){return b.c-a.c;});
  if(techs.length){ var tp=techs[0], bt=techs[techs.length-1];
    s+=' 특징주는 <b>'+TECHNM[tp.k]+'</b> '+pctTxt(tp.c)+(bt.c<-0.1?', '+TECHNM[bt.k]+' '+pctTxt(bt.c):'')+'.'; }
  var mb=[]; if(uso&&uso.c!=null)mb.push('유가 '+pctTxt(uso.c)); if(gld&&gld.c!=null)mb.push('금 '+pctTxt(gld.c)); if(tlt&&tlt.c!=null)mb.push('미국채 '+pctTxt(tlt.c));
  if(mb.length)s+=' '+mb.join(', ')+'.';
  var imp;
  if(smh&&smh.c>=1)imp='반도체 강세로 <b>삼성전자·SK하이닉스 등 반도체주</b>에 우호적. 외국인 수급 주목.';
  else if(q.c>=0.5)imp='기술·성장주 우호적 흐름, 코스닥 개별 모멘텀주 관심.';
  else if(q.c<=-0.5)imp='위험자산 약세, 방어주·현금 비중 확대 유효.';
  else imp='방향성 제한적, 개별 실적·수급 이슈 종목 중심 대응.';
  return s+'<br><b>→ 오늘 한국 증시:</b> '+imp;
}
function renderBriefing(){
  var el=$('#briefAutoBody'); if(!el)return; // 병합된 '📰 오늘의 브리핑' 카드 안에 렌더
  if(typeof TECHNM==='undefined'||typeof briefCollapsed==='undefined')return; // 초기화 전 조기 호출 방지
  if(CARDPREF&&CARDPREF.hidden&&CARDPREF.hidden['브리핑']){ el.innerHTML=''; return; }
  var U=BRIEF_US||{}, osBody, krBody;
  { // ── 🌏 해외(밤사이) ──
    // 미국 지수
    var us=''; [['S&P500','SPY'],['나스닥','QQQ'],['다우','DIA'],['반도체','SMH'],['러셀2000','IWM']].forEach(function(p){ var q=U[p[1]]; if(q&&q.c!=null)us+=_bp(p[0],_pc(q.c)); });
    var vix=U['VIXY']; if(vix&&vix.c!=null)us+=_bp('VIX',(vix.c>=0?'<span class="down">▲불안</span>':'<span class="up">▼안정</span>'));
    // 특징주(등락순)
    var tech='', tl=Object.keys(TECHNM).map(function(k){return U[k]?{k:k,c:U[k].c}:null;}).filter(Boolean).sort(function(a,b){return b.c-a.c;});
    tl.forEach(function(x){ tech+=_bp(TECHNM[x.k],_pc(x.c)); });
    // 섹터
    var sec=''; [['반도체','SMH'],['기술','XLK'],['에너지','XLE'],['금융','XLF'],['헬스케어','XLV'],['2차전지','LIT']].forEach(function(p){ var q=U[p[1]]; if(q&&q.c!=null)sec+=_bp(p[0],_pc(q.c)); });
    // 금리·달러·원자재
    var mac=''; [['달러','UUP'],['미국채','TLT'],['WTI유가','USO'],['금','GLD'],['은','SLV']].forEach(function(p){ var q=U[p[1]]; if(q&&q.c!=null)mac+=_bp(p[0],_pc(q.c)); });
    var usd=(IDX||[]).find(function(x){return /USD/.test(x.nm);}); if(usd&&usd.c!=null)mac=_bp('환율','<b>'+(usd.v?(+usd.v).toLocaleString():'')+'</b> '+_pc(usd.c))+mac;
    // 코인
    var coin=''; if(BRIEF_BTC)coin+=_bp('비트코인','<b>$'+Math.round(BRIEF_BTC.px).toLocaleString()+'</b> '+_pc(BRIEF_BTC.c)); if(BRIEF_ETH)coin+=_bp('이더리움','<b>$'+Math.round(BRIEF_ETH.px).toLocaleString()+'</b> '+_pc(BRIEF_ETH.c));
    osBody=_row('📈 미국 지수',us||'<span style="color:var(--faint);font-size:12px">불러오는 중…</span>')
      +_row('💻 특징주',tech)
      +_row('🏭 섹터',sec)
      +_row('💵 금리·달러·원자재',mac)
      +_row('₿ 코인',coin)
      +'<div class="bcomment">'+_preComment(U)+'</div>'
      +(_bnews(6)?_row('📰 밤사이 뉴스','')+_bnews(6):'');
  }
  { // ── 🇰🇷 국내(마감) ──
    var ks=(IDX||[]).find(function(x){return x.nm==='KOSPI';})||{}, kq=(IDX||[]).find(function(x){return x.nm==='KOSDAQ';})||{};
    var b=FLOW.breadth||{};
    var idxrow=_bp('코스피','<b>'+(ks.v?(+ks.v).toLocaleString():'')+'</b> '+_pc(ks.c||0))+_bp('코스닥','<b>'+(kq.v?(+kq.v).toLocaleString():'')+'</b> '+_pc(kq.c||0))
      +_bp('등락','<span class="up">▲'+(b.up||0)+'</span>/<span class="down">▼'+(b.down||0)+'</span>')
      +(b.upH!=null?_bp('상한/하한','<span class="up">'+(b.upH||0)+'</span>/<span class="down">'+(b.downH||0)+'</span>'):'')
      +(b.h52u!=null?_bp('52주 신고/신저','<span class="up">'+(b.h52u||0)+'</span>/<span class="down">'+(b.h52d||0)+'</span>'):'');
    // 수급 (KOSPI·KOSDAQ 외국인·기관)
    function invPill(mkt){ var r=(FLOW.inv||[]).find(function(x){return x[0]===mkt;}); if(!r)return '';
      return _bp(mkt+' 외인','<b class="'+cls(r[2])+'">'+(r[2]>=0?'+':'')+(+r[2]).toLocaleString()+'억</b>')+_bp(mkt+' 기관','<b class="'+cls(r[3])+'">'+(r[3]>=0?'+':'')+(+r[3]).toLocaleString()+'억</b>'); }
    var supply=invPill('KOSPI')+invPill('KOSDAQ');
    // 업종 강/약
    var cats=(getCats()||[]).slice().sort(function(a,b){return b.sc-a.sc;});
    var strongSec='',weakSec=''; cats.slice(0,3).forEach(function(c){strongSec+=_bp(c.ic||'🔥',' '+c.nm+' '+_pc(c.chg));}); cats.slice(-2).forEach(function(c){weakSec+=_bp(c.ic||'💧',' '+c.nm+' '+_pc(c.chg));});
    // 급등락
    var up='',dn=''; if(KBOARD&&KBOARD.length){ var g=KBOARD.filter(function(x){return hasNum(x.ch);}).sort(function(a,b){return b.ch-a.ch;});
      g.slice(0,5).forEach(function(x){ if(x.ch>0)up+=_bp('▲',' <b>'+x.n+'</b> '+_pc(x.ch)); });
      g.slice(-3).reverse().forEach(function(x){ if(x.ch<0)dn+=_bp('▼',' <b>'+x.n+'</b> '+_pc(x.ch)); }); }
    // 외국인·기관 순매수 TOP
    var frBuy=(SMART&&SMART.foreign||[]).slice(0,3).map(function(a){return _bp('외인',' <b>'+a[0]+'</b> +'+a[1].toLocaleString()+'억');}).join('');
    var inBuy=(SMART&&SMART.inst||[]).slice(0,3).map(function(a){return _bp('기관',' <b>'+a[0]+'</b> +'+a[1].toLocaleString()+'억');}).join('');
    // 코멘트
    var kc=ks.c||0, kInv=(FLOW.inv||[]).find(function(x){return x[0]==='KOSPI';}), frg=kInv?kInv[2]:null, strong=cats[0];
    var cmt2='📌 코스피 <b>'+pctTxt(kc)+'</b> '+(kc>=0.3?'상승':(kc<=-0.3?'하락':'보합'))+' 마감';
    if(frg!=null)cmt2+=', 외국인 '+(frg>=0?'순매수':'순매도')+'('+(frg>=0?'+':'')+(+frg).toLocaleString()+'억)'+(frg>=0?' 주도':'');
    cmt2+='. 상승 '+(b.up||0)+'·하락 '+(b.down||0)+'.';
    if(strong)cmt2+=' <b>'+strong.nm+'</b> 업종이 '+pctTxt(strong.chg)+'로 강세.';
    krBody=_row('📊 지수',idxrow)
      +_row('🏦 수급',supply||'<span style="color:var(--faint);font-size:12px">집계 중</span>')
      +_row('🔥 강세 업종',strongSec)
      +_row('💧 약세 업종',weakSec)
      +_row('⚡ 급등',up||'<span style="color:var(--faint);font-size:12px">—</span>')
      +_row('⚡ 급락',dn||'<span style="color:var(--faint);font-size:12px">—</span>')
      +_row('💰 외인 순매수',frBuy)
      +_row('💰 기관 순매수',inBuy)
      +'<div class="bcomment">'+cmt2+'</div>'
      +(_bnews(6)?_row('📰 오늘 뉴스','')+_bnews(6):'');
  }
  // 헤더 한 줄 요약(접혀 있어도 핵심은 한눈에)
  function sm(c){ c=+c||0; return '<span class="'+cls(c)+'">'+(c>=0?'+':'')+c.toFixed(2)+'%</span>'; }
  var _U=BRIEF_US||{}, osSum=[];
  if(_U.QQQ&&_U.QQQ.c!=null)osSum.push('나스닥 '+sm(_U.QQQ.c));
  if(_U.SPY&&_U.SPY.c!=null)osSum.push('S&P '+sm(_U.SPY.c));
  if(typeof BRIEF_BTC!=='undefined'&&BRIEF_BTC)osSum.push('BTC '+sm(BRIEF_BTC.c));
  var _ks=(IDX||[]).find(function(x){return x.nm==='KOSPI';})||{}, _kq=(IDX||[]).find(function(x){return x.nm==='KOSDAQ';})||{};
  var krSum=['코스피 '+sm(_ks.c),'코스닥 '+sm(_kq.c)];
  el.innerHTML=_sec('os','🌏 해외·밤사이',osSum.join(' · '),osBody)+_sec('kr','🇰🇷 국내·마감',krSum.join(' · '),krBody);
}

/* ═══════════ 📰 증시 요약 · 안내 (앱에서 직접 입력·저장, 동기화됨) ═══════════ */
/* 관리자 표시 — 주소에 ?admin 을 한 번 붙여 열면 이 기기에서 기억(?admin=off 로 해제). 실제 잠금은 공지 PIN. */
function _isAdmin(){ try{ var q=location.search; if(/[?&]admin=off\b/.test(q))localStorage.removeItem('aurAdmin'); else if(/[?&]admin\b/.test(q))localStorage.setItem('aurAdmin','1'); return localStorage.getItem('aurAdmin')==='1'; }catch(e){ return /[?&]admin\b/.test(location.search); } }
function _bbEsc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
/* 안내 공지 — 전체공개(worker /notice KV). PIN 아는 사람만 수정, 읽기는 누구나. */
var _PUBNOTICE=[];
function _loadPubNotice(){ try{ if(typeof PROXY==='undefined'||!PROXY)return; fetch(PROXY+'/notice',{cache:'no-store'}).then(function(r){return r.json();}).then(function(j){ if(j&&Array.isArray(j.items)){ _PUBNOTICE=j.items; if(typeof renderBriefBoard==='function')renderBriefAll(); var bg=document.querySelector('.modal-bg'); if(bg&&bg._isNotice&&typeof _bbRenderModal==='function')_bbRenderModal(bg); } }).catch(function(){}); }catch(e){} }
function _bbLoad(){ return _PUBNOTICE.slice(); }
function _bbSaveRemote(items,cb){ if(typeof PROXY==='undefined'||!PROXY){cb&&cb(false);return;}
  var pin=''; try{pin=localStorage.getItem('aurNoticePin')||'';}catch(e){}
  if(!pin){ pin=(window.prompt('공지 수정 PIN (처음이면 새로 정하세요, 4자 이상):')||'').trim(); if(pin.length<4){alert('PIN은 4자 이상이어야 해요.');cb&&cb(false);return;} try{localStorage.setItem('aurNoticePin',pin);}catch(e){} }
  fetch(PROXY+'/notice',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pin:pin,items:items})}).then(function(r){return r.json();}).then(function(j){ if(j&&j.ok){ _PUBNOTICE=j.items||items; cb&&cb(true); } else { if(j&&/PIN/.test(j.error||'')){ try{localStorage.removeItem('aurNoticePin');}catch(e){} alert('PIN이 맞지 않아요. 다시 시도해 주세요.'); } else { alert('저장 실패: '+((j&&j.error)||'네트워크')); } cb&&cb(false); } }).catch(function(){ alert('네트워크 오류로 저장 실패'); cb&&cb(false); }); }
function _bbSave(a){ _PUBNOTICE=a; _bbSaveRemote(a, function(ok){ if(!ok){ _loadPubNotice(); } else { if(typeof renderBriefBoard==='function')renderBriefAll(); var bg=document.querySelector('.modal-bg'); if(bg&&bg._isNotice)_bbRenderModal(bg); } }); }
function _bbToday(){ var d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function _bbMeta(type){ return type==='notice'?{ic:'📢',lab:'이벤트·안내',cl:'#e0a83e'}:{ic:'📊',lab:'시황 요약',cl:'#4a9eff'}; }
var _BRIEFS=null;
function _loadBriefs(){ try{ fetch('briefs/index.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(Array.isArray(j)&&j.length){ _BRIEFS=j.slice().sort(function(a,b){return (b.date||'').localeCompare(a.date||'');}); renderBriefAll(); } }).catch(function(){}); }catch(e){} }
var _BB_SLOTS=[{k:'am',lab:'시작'},{k:'noon',lab:'장중'},{k:'pm',lab:'장마감'}];
var _bbSlot=null, _bbSlotUser=false;
function _bbMedia(b){
  if(!b)return '';
  if(b.img)return '<a href="'+_bbEsc(b.img)+'" target="_blank" rel="noopener"><img src="'+_bbEsc(b.img)+'" alt="브리핑" style="width:100%;border-radius:12px;border:1px solid var(--line2);display:block"></a>';
  if(b.html)return '<a href="'+_bbEsc(b.html)+'" target="_blank" rel="noopener" style="display:block;text-decoration:none;border:1px solid var(--line2);border-radius:12px;padding:14px 16px;background:var(--panel2,#0f151f)">'+(b.summary?'<div style="font-size:13px;color:var(--sub);line-height:1.6;margin-bottom:8px">'+_bbEsc(b.summary)+'</div>':'')+'<div style="font-weight:800;font-size:13px;color:#4a9eff">브리핑 전체 열기 →</div></a>';
  return '';
}
/* ── 브리핑을 텍스트(스타일 HTML)로 렌더 — 이미지 대신 ── */
var _BRIEFDATA={};
function _bbFetchData(path,cb){ if(_BRIEFDATA[path]){cb&&cb(_BRIEFDATA[path]);return;} fetch(path,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(j){_BRIEFDATA[path]=j; cb&&cb(j);} }).catch(function(){}); }
function _brfMd(s){ return _bbEsc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\n{2,}/g,'<br><br>').replace(/\n/g,'<br>'); }
function _brfStyleInject(){ if(document.getElementById('brfStyle'))return; var st=document.createElement('style'); st.id='brfStyle'; st.textContent=
".brf{background:#fff;color:#1b2028;border-radius:14px;padding:18px;font-family:'Malgun Gothic','맑은 고딕',sans-serif}"
+".brf .bhead{display:flex;justify-content:space-between;align-items:flex-end;gap:10px;flex-wrap:wrap;border-bottom:2px solid #eceef1;padding-bottom:12px}"
+".brf h3{font-size:20px;font-weight:800;letter-spacing:-.3px;margin:0;color:#111}.brf .src{color:#98a1ad;font-size:12px;font-weight:600}"
+".brf .lead{font-size:14px;line-height:1.6;color:#39414d;margin:14px 0 2px}.brf b{color:#111;font-weight:800}"
+".brf .box{border:1px solid #e7eaee;border-radius:12px;padding:14px;margin-top:12px}.brf .box h4{font-size:15.5px;font-weight:800;margin:0 0 10px;color:#111}"
+".brf .tag{font-size:10.5px;font-weight:800;color:#5b6470;background:#eef1f4;border-radius:5px;padding:2px 6px}.brf .tag.us{color:#1d4ed8;background:#e7eefe}.brf .tag.kr{color:#b4531a;background:#fdeede}"
+".brf .tiles{display:flex;gap:8px;flex-wrap:wrap}.brf .tile{flex:1;min-width:110px;border-radius:10px;padding:10px 12px;background:#eaf7ef}"
+".brf .tile .t{font-size:11.5px;color:#5b6470;font-weight:600}.brf .tile .v{font-size:18px;font-weight:800;margin:2px 0;color:#12a150}.brf .tile .s{font-size:11px;color:#8a929d}"
+".brf .sub2{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.brf .sbox{flex:1;min-width:130px;border-radius:10px;padding:10px 12px}.brf .sbox.g{background:#eaf7ef}.brf .sbox.n{background:#f4f5f7}"
+".brf .sbox .h{font-weight:800;font-size:13px;margin-bottom:5px}.brf .sbox .l{font-size:12.5px;line-height:1.6;color:#3a424e}"
+".brf .note{font-size:12px;color:#6b7480;line-height:1.5;margin-top:10px;padding-top:9px;border-top:1px dashed #e2e5ea}"
+".brf .warn{border:1px solid #f0d38a;background:#fef8e7;border-radius:12px;padding:14px;margin-top:12px}.brf .warn h4{font-size:15px;font-weight:800;margin:0 0 7px;color:#111}.brf .warn .l{font-size:13px;line-height:1.7;color:#4a4331}"
+".brf .pills{display:flex;gap:7px;flex-wrap:wrap;margin-bottom:9px}.brf .pill{border-radius:8px;padding:6px 11px;font-size:12.5px;font-weight:700}.brf .pill.g{background:#eaf7ef;color:#12784a}.brf .pill.r{background:#fdeaeb;color:#c23}.brf .pill.n{background:#f1f3f6;color:#3a424e}"
+".brf .ktext{font-size:13px;line-height:1.7;color:#3a424e}"
+".brf .two{display:flex;gap:10px;flex-wrap:wrap;margin-top:12px}.brf .two .box{flex:1;min-width:200px;margin-top:0}"
+".brf .ev{margin-top:12px;border:1px solid #e7eaee;border-radius:12px;padding:14px}.brf .ev h4{font-size:14.5px;font-weight:800;margin:0 0 9px;color:#111}"
+".brf .evrow{display:flex;gap:10px;padding:7px 0;border-top:1px solid #eef1f4}.brf .evrow:first-of-type{border-top:none}.brf .evk{flex:none;width:92px;font-weight:800;font-size:12px;color:#1d4ed8}.brf .evb{font-size:12px;line-height:1.5;color:#3a424e}"
+".brf .chk{margin-top:12px;background:#eef4ff;border:1px solid #d3e1ff;border-radius:12px;padding:14px}.brf .chk h4{font-size:14.5px;font-weight:800;margin:0 0 9px;color:#111}"
+".brf .crow{display:flex;gap:9px;align-items:flex-start;padding:5px 0}.brf .cn{flex:none;width:20px;height:20px;border-radius:50%;background:#2563eb;color:#fff;font-weight:800;font-size:11px;display:flex;align-items:center;justify-content:center}.brf .cb{font-size:12.5px;line-height:1.5;color:#26303f}"
+".brf .foot{margin-top:14px;text-align:center;color:#a4acb6;font-size:11px}";
  document.head.appendChild(st); }
function _briefHTML(d){ _brfStyleInject();
  var E=_bbEsc, M=_brfMd;
  var tiles=(d.us&&d.us.tiles||[]).map(function(t){return '<div class="tile"><div class="t">'+E(t.t)+'</div><div class="v '+uiSign(t.v)+'">'+E(t.v)+'</div><div class="s">'+E(t.s||'')+'</div></div>';}).join('');
  var lines=function(a){return (a||[]).map(M).join('<br>');};
  var us=d.us?('<div class="box"><h4><span class="tag us">US</span> '+E(d.us.title||'미국장')+'</h4><div class="tiles">'+tiles+'</div>'
    +((d.us.cpu||d.us.quiet)?('<div class="sub2">'+(d.us.cpu?'<div class="sbox g"><div class="h">'+E(d.us.cpuTitle||'🔥 주도')+'</div><div class="l">'+lines(d.us.cpu)+'</div></div>':'')+(d.us.quiet?'<div class="sbox n"><div class="h">'+E(d.us.quietTitle||'😐 상대적 약세')+'</div><div class="l">'+lines(d.us.quiet)+'</div></div>':'')+'</div>'):'')
    +(d.us.note?'<div class="note">'+M(d.us.note)+'</div>':'')+'</div>'):'';
  var core=d.core?('<div class="warn"><h4>⚠️ '+E(d.core.title||'핵심')+'</h4><div class="l">'+M(d.core.body)+'</div></div>'):'';
  var pills=(d.kr&&d.kr.pills||[]).map(function(p){return '<div class="pill '+uiSign(p.t)+'">'+E(p.t)+'</div>';}).join('');
  var kr=d.kr?('<div class="box"><h4><span class="tag kr">KR</span> '+E(d.kr.title||'국내장')+'</h4>'+(d.kr.pills?'<div class="pills">'+pills+'</div>':'')+'<div class="ktext">'+M(d.kr.text||'')+'</div></div>'):'';
  var two=(d.supply||d.gap)?('<div class="two">'+(d.supply?'<div class="box"><h4>'+E(d.supply.title||'🧱 수급')+'</h4><div class="ktext">'+M(d.supply.body)+'</div></div>':'')+(d.gap?'<div class="box"><h4>'+E(d.gap.title||'🌙 이벤트 갭')+' <span class="tag">추가</span></h4><div class="ktext">'+M(d.gap.body)+'</div></div>':'')+'</div>'):'';
  var evs=(d.events&&d.events.length)?('<div class="ev"><h4>📅 오늘 진행되는 이벤트</h4>'+d.events.map(function(e){return '<div class="evrow"><div class="evk">'+E(e.k)+'</div><div class="evb">'+M(e.b)+'</div></div>';}).join('')+'</div>'):'';
  var chk=(d.checks&&d.checks.length)?('<div class="chk"><h4>📌 개장 후 확인할 '+d.checks.length+'가지</h4>'+d.checks.map(function(c,i){return '<div class="crow"><div class="cn">'+(i+1)+'</div><div class="cb">'+M(c)+'</div></div>';}).join('')+'</div>'):'';
  return '<div class="brf"><div class="bhead"><h3>'+E(d.title||'증시 브리핑')+'</h3><div class="src">'+E(d.src||'VANTOR')+' · '+E(d.date)+'</div></div>'
    +(d.lead?'<div class="lead">'+M(d.lead)+'</div>':'')+us+core+kr+two+evs+chk
    +'<div class="foot">'+E(d.foot||'VANTOR 브리핑 · 교육용 참고 · 투자 판단은 스스로')+'</div></div>';
}
window._bbExportImg=function(){ var node=document.querySelector('#brfRender .brf'); if(!node){alert('추출할 브리핑이 없어요.');return;} if(typeof html2canvas==='undefined'){alert('이미지 변환 모듈을 불러오는 중이에요. 잠시 후 다시 눌러주세요.');return;}
  html2canvas(node,{scale:2,backgroundColor:'#ffffff',useCORS:true}).then(function(cv){ cv.toBlob(function(blob){ var url=URL.createObjectURL(blob); var a=document.createElement('a'); a.href=url; a.download=(node.getAttribute('data-name')||'브리핑')+'.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){URL.revokeObjectURL(url);},2000); }); }).catch(function(e){ alert('이미지 추출 실패: '+e); }); };
/* 앱 자동 시황 — 실시간 데이터로 규칙기반 브리핑 생성(세션·서버 불필요). 매매신호 아님 */
function _autoBriefData(){
  try{
    if(typeof IDX==='undefined'||!IDX)return null;
    var ks=IDX.find(function(x){return x.nm==='KOSPI';})||{}, kq=IDX.find(function(x){return x.nm==='KOSDAQ';})||{};
    if(!ks.v||!ks._real)return null; // 실데이터 아니면(데모/장 전) 생성 안 함
    var _wd=new Date(Date.now()+9*3600000).getUTCDay(); if(_wd===0||_wd===6)return null; // 주말
    if(typeof _ECAL!=='undefined'&&_ECAL&&(_ECAL.events||[]).some(function(e){return e.market==='KR'&&e.time==='휴장'&&e.date===_bbToday();}))return null; // 국내 휴장일
    var b=(typeof FLOW!=='undefined'&&FLOW&&FLOW.breadth)?FLOW.breadth:{};
    var U=(typeof BRIEF_US!=='undefined'&&BRIEF_US)?BRIEF_US:{};
    var radar=(typeof KBOARD!=='undefined'&&KBOARD&&KBOARD.length)?KBOARD:((typeof RADAR!=='undefined'&&RADAR)?RADAR:[]);
    var kc=+ks.c||0, kqc=+kq.c||0, up=b.up||0, dn=b.down||0, widePos=up>dn;
    var lead3=radar.slice().filter(function(x){return x&&x.n;}).sort(function(a,b){return (b.value||0)-(a.value||0);}).slice(0,3);
    var leadTxt=lead3.map(function(x){return x.n+' '+((+x.ch||0)>=0?'+':'')+(+x.ch||0).toFixed(2)+'%';}).join(' · ');
    var ksv=+ks.v||0, sup=ksv?Math.floor(ksv/100)*100:0, res=ksv?Math.ceil(ksv/100)*100:0;
    var smh=(U.SMH&&U.SMH.c!=null)?+U.SMH.c:null;
    var dir;
    if(kc>=0.3&&widePos)dir='지수 상승 + 오른 종목이 더 많은 **폭 넓은 상승** — 시장 전반 온기.';
    else if(kc>=0.3&&!widePos)dir='지수는 올랐지만 **하락 종목이 더 많은 폭 좁은 상승** — 대형주 주도, 지속력 확인 필요.';
    else if(kc<=-0.3&&widePos)dir='지수는 하락이지만 **오른 종목이 더 많음** — 대형주만 조정, 개별·중소형 순환매 가능.';
    else if(kc<=-0.3&&!widePos)dir='지수·종목 폭 모두 약세 — **전반적 약세** 국면.';
    else dir='지수 보합권 — 방향성 제한적, 개별 이슈 종목 중심.';
    var relTxt=kqc>kc+0.15?'코스닥이 코스피보다 강함 → **중소형 위험선호**.':(kqc<kc-0.15?'코스닥이 코스피보다 약함 → **대형주 방어** 성격.':'대형·중소형 등락 폭 비슷.');
    var semiTxt=smh==null?'':(smh>=0.5?' 간밤 미 반도체(SMH '+((smh>=0?'+':'')+smh.toFixed(2))+'%) 강세가 우호적.':(smh<=-0.5?' 간밤 미 반도체(SMH '+smh.toFixed(2)+'%) 약세는 부담.':' 간밤 미 반도체는 중립.'));
    var levelTxt=ksv?('관찰선 — 지지 **'+sup.toLocaleString()+'** · 저항 **'+res.toLocaleString()+'**: '+sup.toLocaleString()+'선 종가 이탈 시 단기 관점 무효, '+res.toLocaleString()+'선 안착 시 상방 재개 관점.'):'';
    var trendTxt='추세 이탈 관점 — 지수·주도주가 직전 박스/추세선을 **이탈하는 첫 캔들의 방향과 거래량 동반** 여부로 판단(이탈 실패=되돌림이면 관망).';
    var view=[dir+' '+relTxt+semiTxt, levelTxt, trendTxt].filter(Boolean).join(' ');
    var usTiles=[];
    [['QQQ','나스닥(QQQ)'],['SMH','반도체(SMH)'],['DIA','다우(DIA)']].forEach(function(p){ var q=U[p[0]]; if(q&&q.c!=null)usTiles.push({t:p[1],v:((+q.c)>=0?'+':'')+(+q.c).toFixed(2)+'%',s:'간밤'}); });
    var d=new Date(), kstH=(d.getUTCHours()+9)%24, t=_bbToday().split('-');
    var slotLab= kstH<9?'개장 전':(kstH<12?'오전':(kstH<15?'장중':(kstH<18?'마감':'마감 후')));
    var data={ date:_bbToday(), slot:'auto', title:(+t[1])+'월 '+(+t[2])+'일 자동 시황 ('+slotLab+')', src:'VANTOR 자동',
      lead:'코스피 **'+(kc>=0?'+':'')+kc.toFixed(2)+'%** ('+(+ks.v).toLocaleString()+') · 코스닥 '+(kqc>=0?'+':'')+kqc.toFixed(2)+'%. 상승 '+up+' vs 하락 '+dn+'.'+(leadTxt?(' 주도: '+leadTxt+'.'):''),
      kr:{ title:'국내 지수·수급', pills:[{t:'코스피 '+(+ks.v).toLocaleString()+' ('+(kc>=0?'+':'')+kc.toFixed(2)+'%)',cl:kc>=0?'g':'r'},{t:'상승 '+up+' vs 하락 '+dn,cl:widePos?'g':'r'},{t:'코스닥 '+(+kq.v||0).toLocaleString()+' ('+(kqc>=0?'+':'')+kqc.toFixed(2)+'%)',cl:'n'}].concat(ksv?[{t:'관찰선 지지 '+sup.toLocaleString()+' · 저항 '+res.toLocaleString(),cl:'n'}]:[]), text: leadTxt?('**거래대금 주도주**: '+leadTxt+'.'):'실시간 데이터 기준.' },
      core:{ title:'방향 관점 (규칙기반)', body: view+' ※ 앱이 실시간 데이터로 만든 자동 요약 — 매매신호 아님, 참고용.' },
      checks:['상승/하락 폭이 넓어지는지(순환매 vs 대형주)','주도주(반도체 등) 방향 지속','외국인·기관 수급','간밤/오늘 밤 미국장·환율'] };
    if(usTiles.length)data.us={ title:'미국장(간밤·참고)', tiles:usTiles, note:'간밤 미국 지수 등락(참고).' };
    return data;
  }catch(e){ return null; }
}
function renderBriefAll(){ renderBriefBoard('#briefBoard'); renderBriefBoard('#briefPanel'); renderUSBrief(); renderRecos(); }
/* 미장 브리핑 (briefs-us/, scripts/us_brief.py — 장 전·장 중·장 마감, 규칙 기반 자동 작성, 2026-10-10) */
var _USB=null, _usbSlot=null, _USBD={};
var _USB_SLOTS=[{k:'pre',lab:'장 전'},{k:'mid',lab:'장 중'},{k:'close',lab:'장 마감'}];
function renderUSBrief(){
  var el=document.getElementById('usBriefPanel'); if(!el)return;
  if(_USB===null){ _USB=[]; fetch('briefs-us/index.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():[];}).then(function(j){ _USB=Array.isArray(j)?j:[]; renderUSBrief(); }).catch(function(){}); return; }
  if(!_USB.length){ el.innerHTML=''; return; }
  var date=_USB[0].date, todays={}; _USB.forEach(function(b){ if(b.date===date)todays[b.slot]=b; });
  if(!_usbSlot||!todays[_usbSlot]){ _usbSlot=['close','mid','pre'].filter(function(k){return todays[k];})[0]; }
  var sel=todays[_usbSlot], d=_USBD[sel.file];
  if(!d){ el.innerHTML='<div class="card" style="margin-top:14px"><div class="pad" style="color:var(--faint);font-size:12.5px">미장 브리핑 불러오는 중…</div></div>';
    fetch('briefs-us/'+sel.file,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(j){ _USBD[sel.file]=j; renderUSBrief(); } }); return; }
  var E=esc, M=function(t){ return E(t).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>'); }, C=function(v){ var n=parseFloat(v); return isNaN(n)||Math.abs(n)<0.005?'var(--sub)':(n>0?'var(--up)':'var(--down)'); };
  var tabs='<div style="display:flex;background:var(--panel2);border:1px solid var(--line2);border-radius:11px;padding:3px;margin-bottom:12px">'+_USB_SLOTS.map(function(s){ var has=!!todays[s.k], on=s.k===_usbSlot;
    return '<button '+(has?'onclick="_usbSet(\''+s.k+'\')"':'disabled')+' style="flex:1;border:none;border-radius:8px;padding:8px 0;font-size:13px;font-weight:800;cursor:'+(has?'pointer':'default')+';font-family:inherit;'+(on?'background:#2b6cff;color:#fff':'background:transparent;color:'+(has?'var(--sub)':'var(--faint)')+';'+(has?'':'opacity:.5'))+'">'+s.lab+'</button>'; }).join('')+'</div>';
  var tiles=(d.us.tiles||[]).map(function(t){ return '<div style="flex:1;min-width:110px;background:var(--panel2);border:1px solid var(--line2);border-radius:12px;padding:9px 12px"><div style="font-size:11.5px;color:var(--faint)">'+E(t.t)+'</div><div style="font-size:18px;font-weight:800;color:'+(String(t.v).indexOf('%')>=0?C(t.v):'var(--ink)')+'">'+E(t.v)+'</div><div style="font-size:11px;color:var(--faint)">'+E(t.s||'')+'</div></div>'; }).join('');
  var box=function(h,body){ return '<div style="flex:1;min-width:230px;background:var(--panel2);border:1px solid var(--line2);border-radius:12px;padding:11px 14px"><div style="font-weight:800;font-size:13px;margin-bottom:6px">'+h+'</div><div style="font-size:12.5px;line-height:1.75;color:var(--sub)">'+body+'</div></div>'; };
  var li=function(a){ return (a||[]).map(function(x){ var m=String(x).match(/([+-][\d.]+%)$/); return '<div>'+M(String(x).replace(/ [+-][\d.]+%$/,''))+(m?' <b style="color:'+C(m[1])+'">'+m[1]+'</b>':'')+'</div>'; }).join(''); };
  var sec=function(a){ return (a||[]).map(function(r){ return '<div>'+E(r[0])+' <b style="color:'+C(r[1])+'">'+(r[1]>=0?'+':'')+r[1].toFixed(2)+'%</b> <span style="color:var(--faint);font-size:11px">'+r[2]+'종목</span></div>'; }).join(''); };
  var big=(d.big||[]).map(function(r){ return '<span style="display:inline-block;margin:2px 10px 2px 0">'+E(r.n)+' <b style="color:'+C(r.ch)+'">'+(r.ch==null?'—':(r.ch>=0?'+':'')+r.ch.toFixed(2)+'%')+'</b></span>'; }).join('');
  var ev=(d.events||[]).map(function(e){ return '<div>📅 '+E(e.k)+' '+M(e.b)+'</div>'; }).join('')+(d.earnings||[]).map(function(e){ return '<div>📊 <b>'+E(e.s)+'</b> '+E(e.n)+' '+E(e.t)+(e.eps?' · EPS 예상 '+E(e.eps):'')+'</div>'; }).join('');
  var pk=(d.picks||[]).map(function(x){ return '<span style="display:inline-block;margin:2px 10px 2px 0;cursor:pointer" onclick="_recoF.m=\'US\';showView(\'reco\')">'+E(x.n)+' <b>'+x.total+'점</b>'+(x.hot?' <span style="color:#f0b90b">⚠과열</span>':'')+'</span>'; }).join('');
  var warn=(d.spy&&d.spy.below)?'<div style="margin:10px 0;padding:9px 12px;border:1px solid #f6465d;border-radius:10px;background:rgba(246,70,93,.08);font-size:12.5px">⚠ <b>하락장 주의</b> — S&amp;P500이 200일선보다 '+Math.abs(d.spy.gap)+'% 아래예요.</div>':'';
  el.innerHTML='<div class="card" style="margin-top:14px"><div class="ch"><h2>미장 브리핑</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+E(d.made||'')+' · 규칙 기반 자동 작성</span></div></div><div class="pad" style="padding-top:6px">'+tabs
    +'<div style="font-size:16px;font-weight:800;margin-bottom:6px">'+E(d.title)+'</div>'+warn
    +'<div class="ui-brief-lead" style="font-size:13.5px;line-height:1.75;color:var(--sub)">'+M(d.lead)+'</div>'
    +'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">'+tiles+'</div>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'+box(E(d.us.cpuTitle),li(d.us.cpu))+box(E(d.us.quietTitle),li(d.us.quiet))+box('🏭 업종 (시총 가중)',sec(d.sectors.up)+'<hr style="border:none;border-top:1px solid var(--line2);margin:4px 0">'+sec(d.sectors.down))+'</div>'
    +(big?'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'+box('🏛 시가총액 상위 10',big)+'</div>':'')
    +(ev?'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'+box('🗓 일정 · 실적 발표',ev)+'</div>':'')
    +(pk?'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">'+box('🧭 미장 추천 TOP 5 (최근 채점)',pk)+'</div>':'')
    +'<div style="margin-top:10px">'+box('📌 확인할 것',(d.checks||[]).map(function(c,i){ return '<div>'+(i+1)+'. '+E(c)+'</div>'; }).join(''))+'</div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:10px">'+(d.us.note?E(d.us.note)+' · ':'')+'시세는 네이버 증권(선물 10분 지연) · 교육용 참고이며 매매 신호가 아닙니다 · 장 전 21:50 · 장 중 01:30 · 장 마감 06:30경(한국 시간, 서머타임 끝나면 1시간 늦게)</div></div></div>';
  if(typeof initCards==='function')setTimeout(initCards,0);
}
window._usbSet=function(k){ _usbSlot=k; renderUSBrief(); };
/* 오늘의 방향 관점 — feeds/stock-recos.json (자동 생성, 하루 3번) */
var _RECOS=null;
function _loadRecos(){ try{ fetch('feeds/stock-recos.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(Array.isArray(j)){ _RECOS=j; renderRecos(); } }).catch(function(){}); }catch(e){} }
function renderRecos(){ var el=document.getElementById('recoPanel'); if(!el)return; var r=(_RECOS||[])[0]; if(!r||!r.summary){ el.innerHTML=''; return; }
  el.innerHTML='<div class="card" style="margin-top:16px"><div class="ch"><h2>'+_bbEsc(r.title||'오늘의 방향 관점')+'</h2><div class="r"><span style="font-size:11.5px;color:var(--faint)">'+_bbEsc(r.date||'')+'</span></div></div>'
    +'<div class="pad" style="padding-top:6px;font-size:13.5px;line-height:1.75;color:var(--sub)">'+_brfMd(r.summary)+'</div>'
    +'<div style="font-size:11px;color:var(--faint);padding:0 20px 14px">교육용 관찰이며 매매 신호가 아닙니다.</div></div>'; }
function renderBriefBoard(sel){
  var el=$(sel||'#briefBoard'); if(!el)return;
  var compact=(el.id==='briefBoard');
  var briefs=(_BRIEFS||[]);
  var ab0=(typeof _autoBriefData==='function')?_autoBriefData():null; // 앱 실시간 자동 시황
  var activeDate=ab0?_bbToday():((briefs[0]&&briefs[0].date)||_bbToday()); // 실시간 데이터 있으면 오늘 기준, 없으면 최신 브리핑
  var today=activeDate;
  var todays={}; briefs.forEach(function(b){ if(b.date===activeDate)todays[b.slot||'am']=b; });
  if(!_bbSlotUser||!_BB_SLOTS.some(function(s){return s.k===_bbSlot;})){ var order=['pm','noon','am']; _bbSlot='am'; for(var i=0;i<order.length;i++){ if(todays[order[i]]){ _bbSlot=order[i]; break; } } }
  if(compact){ var _tb=briefs.filter(function(b){return b.date===_bbToday();}), _tw=null; ['pm','noon','am'].some(function(k){ _tw=_tb.filter(function(b){return (b.slot||'am')===k;})[0]||null; return !!_tw; });
    var lt=_tw||(ab0?{date:ab0.date,slot:'auto',title:ab0.title,summary:ab0.lead}:briefs[0]), body;
    var _mk=(typeof IDX!=='undefined'&&IDX)?(IDX.find(function(x){return x.nm==='KOSPI';})||{}):{}, _mc=+_mk.c||0;
    var _bdg=_mk._real?(_mc>=0.1?'<span class="bh-badge up">📈 상승세</span>':(_mc<=-0.1?'<span class="bh-badge dn">📉 약세</span>':'<span class="bh-badge fl">➖ 보합</span>')):'';
    if(lt){ var llab=(lt.slot==='auto')?'실시간':(((_BB_SLOTS.filter(function(s){return s.k===(lt.slot||'am');})[0])||{}).lab||'');
      body='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px"><span style="font-size:11px;font-weight:800;color:#0b0f16;background:#4a9eff;padding:2px 8px;border-radius:6px">📊 '+llab+'</span><span class="bh-date">'+_bbEsc(lt.date)+'</span><span style="font-weight:800;font-size:15px">'+_bbEsc(lt.title||'')+'</span></div>'
        +(lt.summary?'<div class="bh-sum">'+((typeof _brfMd==='function')?_brfMd(lt.summary):_bbEsc(lt.summary))+'</div>':'')
        +'<button class="tf" onclick="showView(\'brief\')" style="width:100%;margin-top:12px;background:rgba(255,255,255,.14);color:#fff;border-color:rgba(255,255,255,.22);font-weight:800">📰 전체 브리핑 보기 →</button>';
    } else { body='<div style="color:#9fb0c6;font-size:12.5px;padding:6px 2px;line-height:1.6">아직 오늘 브리핑이 없어요. 장 시작·점심·마감 무렵에 자동으로 올라와요.</div>'; }
    el.innerHTML='<div class="card brief-hero" data-card="브리핑" style="margin-bottom:14px"><div class="ch"><h2>오늘의 브리핑</h2>'+(_bdg?'<div class="r">'+_bdg+'</div>':'')+'</div><div class="pad" style="padding-top:6px">'+body+'</div></div>';
    return;
  }
  var tabs='<div style="display:flex;background:var(--panel2,#0f151f);border:1px solid var(--line2);border-radius:11px;padding:3px;margin-bottom:12px">'
    +_BB_SLOTS.map(function(s){ var has=!!todays[s.k], on=s.k===_bbSlot;
      return '<button onclick="_bbSetSlot(\''+s.k+'\')" style="flex:1;border:none;border-radius:8px;padding:8px 0;font-size:13px;font-weight:800;cursor:pointer;transition:background .15s,color .15s;'
        +(on?'background:#2b6cff;color:#fff;box-shadow:0 1px 5px rgba(43,108,255,.35);':'background:transparent;color:'+(has?'var(--sub)':'var(--faint)')+';'+(has?'':'opacity:.5;'))
        +'">'+s.lab+(has&&!on?' <span style="color:#2ebd85;font-size:9px;vertical-align:middle">●</span>':'')+'</button>';
    }).join('')+'</div>';
  var sel=todays[_bbSlot], selLab=((_BB_SLOTS.filter(function(s){return s.k===_bbSlot;})[0])||{}).lab||'';
  var media;
  if(sel&&sel.data){
    var dd=_BRIEFDATA[sel.data];
    if(dd){ media='<div id="brfRender" data-name="'+_bbEsc(sel.title||'브리핑')+'">'+_briefHTML(dd)+'</div>'
      +'<div style="margin-top:10px;text-align:right"><button class="tf" onclick="_bbExportImg()">🖼 이미지로 추출</button></div>'; }
    else { media='<div style="padding:16px;color:var(--faint);font-size:12.5px">브리핑 불러오는 중…</div>'; _bbFetchData(sel.data,function(){ renderBriefAll(); }); }
  }
  else if(sel){ media='<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0"><span style="font-size:11.5px;color:var(--faint)">'+_bbEsc(sel.date)+'</span><span style="font-weight:800;font-size:13.5px">'+_bbEsc(sel.title||'')+'</span></div>'+_bbMedia(sel); }
  else { var latest=briefs[0]; var ab=ab0;
    if(ab){ media='<div id="brfRender" data-name="'+_bbEsc(ab.title)+'">'+_briefHTML(ab)+'</div>'
      +'<div style="margin-top:10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><span style="font-size:10.5px;color:var(--faint)">🔄 앱 자동 생성 · 실시간 데이터 · 규칙기반</span><button class="tf" onclick="_bbExportImg()">🖼 이미지로 추출</button></div>'; }
    else { media='<div style="padding:16px;border:1px dashed var(--line2);border-radius:12px;text-align:center;color:var(--faint);font-size:12.5px;line-height:1.6;margin-top:8px">아직 <b>'+selLab+' 브리핑</b>이 아직 없어요.<br>시간대별로 자동으로 올라와요.'
      +(latest?'<br><br><a href="'+_bbEsc(latest.img||latest.html)+'" target="_blank" rel="noopener" style="color:#4a9eff;font-weight:700">최근 브리핑('+_bbEsc(latest.date)+') 열기 →</a>':'')+'</div>'; }
  }
  var list=_bbLoad().slice().sort(function(a,b){ return (b.date||'').localeCompare(a.date||'')||(b.id||0)-(a.id||0); });
  var notices='';
  list.slice(0,6).forEach(function(it){ var m=_bbMeta(it.type); var bd=_bbEsc(it.body).replace(/\n/g,'<br>');
    notices+='<div style="padding:10px 0;border-top:1px solid var(--line2)"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">'
      +'<span style="font-size:11px;font-weight:800;color:#0b0f16;background:'+m.cl+';padding:2px 8px;border-radius:6px">'+m.ic+' '+m.lab+'</span>'
      +'<span style="font-size:11.5px;color:var(--faint)">'+_bbEsc(it.date)+'</span>'
      +(it.title?'<span style="font-weight:800;font-size:13px">'+_bbEsc(it.title)+'</span>':'')+'</div>'
      +'<div style="font-size:12.5px;color:var(--sub);line-height:1.65">'+bd+'</div></div>';
  });
  var noticeSec=notices?('<div style="margin-top:6px"><div style="font-weight:800;font-size:12.5px;color:var(--faint);margin:8px 0 2px">📢 안내 <span style="font-weight:600;color:#4a9eff;font-size:10px">🌐 전체공개</span></div>'+notices+'</div>'):'';
  el.innerHTML='<div class="card" data-card="브리핑" style="margin-bottom:14px"><div class="ch"><h2>오늘의 브리핑</h2>'
    +(_isAdmin()?'<div class="r"><button class="tf" onclick="openBriefBoard()">✏️ 편집</button></div>':'')+'</div>'
    +'<div class="pad" style="padding-top:4px">'
    +'<div style="display:flex;gap:6px;margin-bottom:2px">'+tabs+'</div>'
    +media
    +'<div style="margin-top:12px;border-top:1px solid var(--line2);padding-top:6px"><div style="font-weight:800;font-size:12.5px;color:var(--faint);margin-bottom:2px">📊 실시간 지수·수급</div><div id="briefAutoBody"></div></div>'
    +noticeSec
    +'<div style="color:var(--faint);font-size:10.5px;margin-top:10px;line-height:1.5">시간대별 브리핑 + 실시간 지수 + 직접 쓰는 공지. 교육용 참고 · 투자 판단은 스스로.</div></div></div>';
  if(typeof renderBriefing==='function')renderBriefing();
}
window._bbSetSlot=function(k){ _bbSlot=k; _bbSlotUser=true; renderBriefAll(); };
window.renderBriefBoard=renderBriefBoard;
var _bbEditId=null;
function _bbRenderModal(bg){
  var list=_bbLoad().slice().sort(function(a,b){ return (b.date||'').localeCompare(a.date||'')||(b.id||0)-(a.id||0); });
  var ed=_bbEditId?_bbLoad().find(function(x){return x.id===_bbEditId;}):null;
  var rows=list.map(function(it){ var m=_bbMeta(it.type);
    return '<div style="display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-top:1px solid var(--line2)">'
      +'<div style="flex:1;min-width:0"><div style="font-size:11px;color:var(--faint)">'+m.ic+' '+m.lab+' · '+_bbEsc(it.date)+'</div>'
      +'<div style="font-weight:700;font-size:13px">'+_bbEsc(it.title||'(제목 없음)')+'</div>'
      +'<div style="font-size:11.5px;color:var(--sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">'+_bbEsc(it.body)+'</div></div>'
      +'<button class="tf" onclick="_bbEdit('+it.id+')">✏️</button><button class="tf" onclick="_bbDel('+it.id+')">🗑</button></div>';
  }).join('')||'<div style="color:var(--faint);font-size:12px;padding:8px 0">등록된 항목이 없어요.</div>';
  bg.querySelector('.modal').innerHTML='<h3>📰 증시 요약 · 안내 편집</h3>'
    +'<div class="msub">🌐 <b>전체 공개 공지</b> — 저장하면 방문자 모두에게 보여요. 처음 저장 시 <b>PIN</b>을 정하고, 이후 그 PIN을 아는 사람만 수정할 수 있어요.</div>'
    +'<div style="padding:4px 20px 8px">'
    +'<div style="display:flex;gap:8px;margin-bottom:8px"><select id="bbType" class="tf" style="flex:1">'
      +'<option value="brief"'+(ed&&ed.type==='notice'?'':' selected')+'>📊 시황 요약</option>'
      +'<option value="notice"'+(ed&&ed.type==='notice'?' selected':'')+'>📢 이벤트·안내</option></select>'
    +'<input id="bbDate" class="tf" type="date" value="'+_bbEsc(ed?ed.date:_bbToday())+'" style="flex:1"></div>'
    +'<input id="bbTitle" class="tf" placeholder="제목 (예: 9월 22일 마감 요약 / 추석 휴장 안내)" value="'+_bbEsc(ed?ed.title:'')+'" style="width:100%;margin-bottom:8px">'
    +'<textarea id="bbBody" class="tf" placeholder="내용을 입력하세요. 줄바꿈 그대로 표시됩니다." style="width:100%;min-height:120px;line-height:1.6;resize:vertical">'+_bbEsc(ed?ed.body:'')+'</textarea>'
    +'<div style="display:flex;gap:8px;margin-top:10px">'
      +'<button class="mbtn pri" onclick="_bbSaveForm()" style="flex:1">'+(ed?'수정 저장':'추가')+'</button>'
      +(ed?'<button class="mbtn" onclick="_bbCancelEdit()">취소</button>':'')+'</div>'
    +'<div style="margin-top:14px;font-weight:700;font-size:12.5px;color:var(--faint)">등록된 항목</div>'+rows
    +'</div><div class="mfoot"><button class="mbtn pri" id="bbClose">닫기</button></div>';
  bg.querySelector('#bbClose').onclick=function(){bg.remove();};
}
window.openBriefBoard=function(){ _bbEditId=null; var bg=document.createElement('div'); bg.className='modal-bg'; bg._isNotice=true;
  bg.innerHTML='<div class="modal" style="max-width:520px;max-height:86vh;overflow:auto"></div>';
  document.body.appendChild(bg); bg.addEventListener('click',function(e){if(e.target===bg)bg.remove();}); _bbRenderModal(bg); _loadPubNotice(); };
function _bbCurrentBg(){ return document.querySelector('.modal-bg'); }
window._bbEdit=function(id){ _bbEditId=id; var bg=_bbCurrentBg(); if(bg)_bbRenderModal(bg); };
window._bbCancelEdit=function(){ _bbEditId=null; var bg=_bbCurrentBg(); if(bg)_bbRenderModal(bg); };
window._bbDel=function(id){ if(!confirm('이 항목을 삭제할까요?'))return; var a=_bbLoad().filter(function(x){return x.id!==id;}); _bbSave(a); if(_bbEditId===id)_bbEditId=null; var bg=_bbCurrentBg(); if(bg)_bbRenderModal(bg); renderBriefAll(); };
window._bbSaveForm=function(){ var bg=_bbCurrentBg(); if(!bg)return;
  var type=bg.querySelector('#bbType').value, date=bg.querySelector('#bbDate').value||_bbToday();
  var title=bg.querySelector('#bbTitle').value.trim(), body=bg.querySelector('#bbBody').value.trim();
  if(!title&&!body){ alert('제목이나 내용을 입력해 주세요.'); return; }
  var a=_bbLoad();
  if(_bbEditId){ var it=a.find(function(x){return x.id===_bbEditId;}); if(it){ it.type=type; it.date=date; it.title=title; it.body=body; } _bbEditId=null; }
  else { a.push({id:Date.now(),type:type,date:date,title:title,body:body}); }
  _bbSave(a); _bbRenderModal(bg); renderBriefAll(); };
/* ═══════════ 📅 이번주 경제 일정 (경제 캘린더) ═══════════ */
var _ECAL=null, _ecalMkt='all', _ecalImp=0;
var _ECAL_PREV=null;
function _loadEcal(){ try{ fetch('feeds/events-prev.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(j&&j.events){ _ECAL_PREV=j; if(_ECAL)renderEconCal('#eventsPanel'); } }).catch(function(){}); }catch(e){}
  try{ fetch('events.json',{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){ if(j&&j.events){ _ECAL=j; renderEconCal('#econCal'); renderEconCal('#eventsPanel'); if(typeof renderHomeEvents==='function')renderHomeEvents(); } }).catch(function(){}); }catch(e){} }
/* 이벤트 결과 — 한 줄 요약 + 눌러서 펼치기. result = 숫자 지표(BLS·FRED), rx = 발표 뒤 첫 장 시장 반응 (scripts/event_results.py) */
function _evRes(e,RV,MD0){ var r=e.result, x=e.rx; if(!r&&!x)return '';
  var sg=function(it){ var v=it[1], u=it[2]==='bp'?'bp':'%'; return '<span class="'+(v>0?'up':v<0?'down':'')+'" style="font-weight:700">'+(v>0?'+':'')+(u==='bp'?v:v.toFixed(2))+u+'</span>'; };
  var c=r?(RV[r.verdict]||RV.neutral):RV.neutral, short, word='';
  if(r){ var p=String(r.v).split(' — '); short=p[0].split(' · ')[0]; word=p[1]||''; }
  var dd=x?new Date(x.day+'T00:00:00'):null, dlab=dd?((dd.getMonth()+1)+'/'+dd.getDate()+(x.mk==='US'?' 미국장':' 국내장')):'';
  var rxShort=x?x.items.slice(0,2).map(function(it){ return _bbEsc(it[0])+' '+sg(it); }).join(' · '):'';
  var sum=r?(MD0(short)+(word?' — '+_bbEsc(word):'')+(x?' <span style="color:var(--faint)">|</span> '+rxShort:'')):('<span style="color:var(--sub)">발표 뒤 '+dlab+'</span> '+rxShort);
  var det=(r?'<div style="margin-top:4px">'+MD0(r.v)+(r.src?' <span style="color:var(--faint);font-size:10.5px">('+_bbEsc(r.src==='FRED'?'FRED':r.src)+')</span>':'')+'</div>':'')
    +(x?'<div style="margin-top:5px"><b style="font-size:11px">발표 뒤 첫 장 ('+dlab+')</b><div style="display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:2px">'+x.items.map(function(it){ return '<span>'+_bbEsc(it[0])+' '+sg(it)+'</span>'; }).join('')+'</div>'
      +'<div style="color:var(--faint);font-size:10.5px;margin-top:3px">그날 시장 전체 움직임이라 이 이벤트만의 영향은 아니에요.</div></div>':'');
  return '<details style="font-size:12px;line-height:1.55;margin-top:6px;padding:6px 9px;border-radius:7px;background:'+c.bg+';color:'+c.c+'"><summary style="cursor:pointer;list-style-position:inside"><b style="font-size:10px;background:'+c.c+';color:#fff;padding:1px 6px;border-radius:5px;margin-right:6px">결과</b>'+sum+'</summary>'
    +'<div style="color:var(--text,#26303f)">'+det+'</div></details>'; }
function renderEconCal(sel){
  var el=$(sel||'#econCal'); if(!el)return; if(!_ECAL){ el.innerHTML=''; return; }
  var TYPE={data:{lab:'경제지표',c:'#f6465d'},earnings:{lab:'실적발표',c:'#4a9eff'},policy:{lab:'정책',c:'#2ebd85'},event:{lab:'이벤트',c:'#e0a83e'}};
  var MKT={US:{lab:'US',c:'#1d4ed8',bg:'#e7eefe'},KR:{lab:'KR',c:'#b4531a',bg:'#fdeede'}};
  var RV={hot:{c:'#c0334a',bg:'#fdeaeb'},cool:{c:'#12784a',bg:'#eaf7ef'},up:{c:'#12784a',bg:'#eaf7ef'},down:{c:'#c0334a',bg:'#fdeaeb'},neutral:{c:'#5b6470',bg:'#f1f3f6'}};
  var MD0=(typeof _brfMd==='function')?_brfMd:function(x){return _bbEsc(x);};
  var WD=['일','월','화','수','목','금','토'], today=_bbToday();
  var evs=(_ECAL.events||[]).filter(function(e){ return (_ecalMkt==='all'||e.market===_ecalMkt)&&((e.imp||1)>=_ecalImp); });
  var days={}; evs.forEach(function(e){ (days[e.date]=days[e.date]||[]).push(e); });
  var dayBlocks=function(days){ var body='';
  Object.keys(days).sort().forEach(function(d){ var dt=new Date(d+'T00:00:00'), md=(dt.getMonth()+1)+'월 '+dt.getDate()+'일', isT=d===today, dn=(_ECAL.dayNotes&&_ECAL.dayNotes[d])||'';
    body+='<div style="margin-top:12px"><div style="font-weight:800;font-size:13px;margin-bottom:6px">'+md+' ('+WD[dt.getDay()]+')'+(dn?' <span style="font-weight:600;color:var(--faint);font-size:11px">'+_bbEsc(dn)+'</span>':'')+(isT?' <span style="font-size:10px;font-weight:800;color:#fff;background:#f6465d;padding:1px 6px;border-radius:5px">TODAY</span>':'')+'</div>';
    days[d].sort(function(a,b){ var k=function(t){t=t||''; return /^\d\d:\d\d$/.test(t)?t:(/개장/.test(t)?'08:59':'00:00');}; return ((b.imp||1)-(a.imp||1))||k(a.time).localeCompare(k(b.time)); }).forEach(function(e){ var tp=TYPE[e.type]||TYPE.event, mk=MKT[e.market]||MKT.US;
      body+='<div style="border:1px solid var(--line2);border-left:3px solid '+tp.c+';border-radius:8px;padding:9px 11px;margin-bottom:6px">'
        +'<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap"><span style="font-size:11.5px;color:var(--faint);font-weight:700">'+_bbEsc(e.time||'')+'</span>'
        +'<span style="font-size:10px;font-weight:800;color:'+mk.c+';background:'+mk.bg+';padding:1px 6px;border-radius:5px">'+mk.lab+'</span>'
        +'<span style="color:#e0a83e;font-size:11px;letter-spacing:-1px">'+new Array((e.imp||1)+1).join('★')+'</span>'
        +'<span style="font-weight:800;font-size:13px">'+_bbEsc(e.title)+'</span>'
        +'<span style="font-size:10px;font-weight:700;color:'+tp.c+';margin-left:auto">'+tp.lab+'</span></div>'
        +(e.note?'<div style="font-size:12px;color:var(--sub);line-height:1.55;margin-top:5px">'+_bbEsc(e.note)+'</div>':'')
        +_evRes(e,RV,MD0)
        +'</div>';
    }); body+='</div>';
  }); return body; };
  var dates=Object.keys(days).sort(), body=dayBlocks(days);
  if(!dates.length)body='<div style="color:var(--faint);font-size:12.5px;padding:8px 2px">해당 조건의 일정이 없어요.</div>';
  var chip=function(k,lab){ return '<button class="tf" onclick="_ecalSet(\''+k+'\')" style="'+((_ecalMkt===k)?'background:#2b6cff;color:#fff;border-color:transparent;':'')+'">'+lab+'</button>'; };
  var MD=(typeof _brfMd==='function')?_brfMd:function(x){return _bbEsc(x);};
  var intro=_ECAL.intro?('<div style="font-size:12.5px;line-height:1.6;color:var(--sub);margin:6px 0 4px">'+MD(_ECAL.intro)+'</div>'):'';
  var keys=(_ECAL.keys&&_ECAL.keys.length)?('<div style="margin-top:14px;background:#eef4ff;border:1px solid #d3e1ff;border-radius:12px;padding:13px 15px"><div style="font-weight:800;font-size:13.5px;color:#1a2440;margin-bottom:8px">📌 이번주 핵심 '+_ECAL.keys.length+'가지</div>'
    +_ECAL.keys.map(function(k,i){return '<div style="display:flex;gap:9px;align-items:flex-start;padding:5px 0"><div style="flex:none;width:20px;height:20px;border-radius:50%;background:#2563eb;color:#fff;font-weight:800;font-size:11px;display:flex;align-items:center;justify-content:center">'+(i+1)+'</div><div style="font-size:12.5px;line-height:1.55;color:#26303f"><b style="color:#0f1830">'+MD(k.t)+'</b> — '+MD((el.id==='econCal')&&k.b&&k.b.length>36?k.b.slice(0,36)+'…':k.b)+'</div></div>';}).join('')+'</div>'):'';
  var lens=_ECAL.lens?('<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:12px">'
    +'<div style="flex:1;min-width:200px;background:#eaf7ef;border:1px solid #bce6cd;border-radius:11px;padding:12px 14px"><div style="font-weight:800;font-size:12.5px;color:#12784a;margin-bottom:5px">▼ '+_bbEsc(_ECAL.lens.cool.title)+'</div><div style="font-size:12px;line-height:1.55;color:#2c5c43">'+MD(_ECAL.lens.cool.body)+'</div></div>'
    +'<div style="flex:1;min-width:200px;background:#fdeaeb;border:1px solid #f3c2c6;border-radius:11px;padding:12px 14px"><div style="font-weight:800;font-size:12.5px;color:#c0334a;margin-bottom:5px">▲ '+_bbEsc(_ECAL.lens.hot.title)+'</div><div style="font-size:12px;line-height:1.55;color:#8f2e3d">'+MD(_ECAL.lens.hot.body)+'</div></div></div>'):'';
  var compact=(el.id==='econCal');
  var filtersRow='<div style="display:flex;gap:6px;margin:6px 0 2px">'+chip('all','전체')+chip('US','미국')+chip('KR','한국')+'</div>';
  var moreBtn='<button class="tf" onclick="showView(\'events\')" style="width:100%;margin-top:10px;background:#2b6cff;color:#fff;border-color:transparent;font-weight:800">📅 전체 일정 보기 →</button>';
  var foot='<div style="color:var(--faint);font-size:10.5px;margin-top:12px;line-height:1.5">시간은 한국시간(KST) · 발표 일정·수치는 변동될 수 있어요 · 투자 참고용, 매수/매도 권유 아님.</div>';
  var prevBox='';
  if(!compact&&_ECAL_PREV&&_ECAL_PREV.events&&_ECAL_PREV.range!==_ECAL.range){
    var pev=_ECAL_PREV.events.filter(function(e){ return (_ecalMkt==='all'||e.market===_ecalMkt)&&((e.imp||1)>=_ecalImp); }), pd={};
    pev.forEach(function(e){ (pd[e.date]=pd[e.date]||[]).push(e); });
    var nRes=pev.filter(function(e){return e.result||e.rx;}).length;
    if(pev.length)prevBox='<details style="margin-top:14px;border:1px solid var(--line2);border-radius:10px;padding:8px 12px"><summary style="cursor:pointer;font-weight:800;font-size:13px">🗂 지난주 결과 <span style="font-weight:600;color:var(--faint);font-size:12px">'+_bbEsc(_ECAL_PREV.range||'')+' · 일정 '+pev.length+'건 · 결과 '+nRes+'건</span></summary>'+dayBlocks(pd)+'</details>';
  }
  var inner=compact?(keys+lens):(intro+filtersRow+body+prevBox+keys+lens);
  el.innerHTML='<div class="card" style="margin-bottom:14px"><div class="ch"><h2>이번주 증시 이벤트 <span style="font-weight:600;color:var(--faint);font-size:12px">'+_bbEsc(_ECAL.range||'')+'</span></h2>'
    +(compact?'':'<div class="r"><button class="tf" onclick="_ecalImpToggle()" style="'+((_ecalImp>=3)?'background:#e0a83e;color:#0b0f16;border-color:transparent;':'')+'">★★★만</button></div>')+'</div>'
    +'<div class="pad" style="padding-top:4px">'+inner+(compact?'':foot)+'</div></div>';
}
function renderHomeEvents(){ var el=document.getElementById('homeEvents'); if(!el)return; if(typeof _ECAL==='undefined'||!_ECAL||!_ECAL.events){el.innerHTML='';return;}
  var today=_bbToday(), WD=['일','월','화','수','목','금','토'], FLAG={US:'🇺🇸',KR:'🇰🇷',EU:'🇪🇺',CN:'🇨🇳',JP:'🇯🇵'};
  var up=(_ECAL.events||[]).filter(function(e){return (e.date||'')>=today;});
  var evs=(up.length?up:(_ECAL.events||[])).slice().sort(function(a,b){ return (a.date||'').localeCompare(b.date||'')||((b.imp||1)-(a.imp||1))||(a.time||'').localeCompare(b.time||''); }).slice(0,5);
  if(!evs.length){el.innerHTML='';return;}
  var rows=evs.map(function(e){ var dt=new Date((e.date||today)+'T00:00:00'), md=(dt.getMonth()+1)+'/'+dt.getDate(), wd=WD[dt.getDay()]||'';
    return '<tr class="rowbtn" onclick="showView(\'events\')"><td class="l num" style="color:var(--sub);white-space:nowrap">'+md+' ('+wd+') '+_bbEsc(e.time||'')+'</td><td style="text-align:center">'+(FLAG[e.market]||'🌐')+'</td><td class="l" style="font-weight:700">'+_bbEsc(e.title)+'</td><td style="color:#e0a83e;letter-spacing:-1px;white-space:nowrap">'+new Array(((e.imp||1)+1)).join('★')+'</td><td class="l" style="color:var(--sub);font-size:11.5px">'+_bbEsc((e.note||'')).slice(0,46)+'</td></tr>'; }).join('');
  el.innerHTML='<div class="card" style="margin-bottom:14px"><div class="ch"><h2>이번주 주요 이벤트</h2><div class="r"><span class="more" data-v="events">더보기 ›</span></div></div><div class="pad" style="padding-top:6px"><div style="overflow-x:auto"><table><thead><tr><th class="l">날짜/시간</th><th>국가</th><th class="l">이벤트</th><th>중요도</th><th class="l">시장 영향</th></tr></thead><tbody>'+rows+'</tbody></table></div></div></div>';
}
/* ═══ 🗓 위클리 캘린더 + 🎤 전망·발언 평가 (feeds/calendar.json·claims.json 손으로 정리, scripts/watch_eval.py 가 뉴스·주가 반응·채점) (2026-10-18) ═══ */
var _WC=null, _wcWk=null;
var WC_CAT={ev:['주요 이벤트','#f6465d','rgba(246,70,93,.12)'],pol:['정책/통화','#d39a12','rgba(240,185,11,.16)'],data:['지표','#1f9d63','rgba(46,189,133,.14)'],earn:['실적','#2b7fd9','rgba(74,158,255,.14)'],talk:['발언','#9a6bff','rgba(167,139,250,.16)'],ipo:['상장/공모','#0e9aa7','rgba(14,154,167,.13)']};
function _wcLoad(){ if(_WC)return; _WC={};
  Promise.all([_loadJ('feeds/calendar.json'),_loadJ('feeds/claims.json'),_loadJ('feeds/watch-eval.json'),_loadJ('feeds/claims-auto.json')]).then(function(a){ _WC={cal:a[0],cl:a[1],ev:a[2]||{},au:a[3]}; renderWeekCal(); }); }
function _wcSg(v,u){ return v==null?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'" style="font-weight:700">'+(v>0?'+':'')+v.toFixed(2)+(u||'%')+'</span>'; }
/* 그날 칸 정렬 = 중요한 순 (2026-11-11 사용자: CPI 같은 핵심 일정이 위로). ★ 수 먼저, 같으면 정책·금리 > 지표 > 이벤트 > 실적 > 발언 > 상장 */
var WC_RANK={pol:6,data:5,ev:4,earn:3,talk:2,ipo:1};
function _wcRank(it){ return (it.imp||0)*10+(WC_RANK[it.c]||0); }
function _wcMD(d){ var t=new Date(d+'T00:00:00'); return (t.getMonth()+1)+'/'+t.getDate()+'('+'일월화수목금토'[t.getDay()]+')'; }
window._wcSet=function(i){ _wcWk=i; renderWeekCal(); };
window._wcDay=function(h){ if(!_mfIsM())return; h.parentElement.classList.toggle('wc-open'); };
/* 📋 일정 붙여넣기 (2026-10-26 사용자: 자동으로 못 받는 일정 — 보호예수·전시회·추가상장 등 — 은 목록을 붙여 넣어 보충)
   한 줄 = 일정 하나. '▪️'·'•'·'-' 같은 머리표와 '美)' 같은 나라 표시를 읽어 분류하고, 자동 일정에 이미 있는 것(이름이 겹치는 것)은 빼고 그날 칸 '전체 보기' 안에 넣는다.
   저장 = 이 기기(localStorage wcPaste) + ☁️ 동기화 코드를 쓰면 다른 기기에도. 14일 지난 날짜는 자동으로 지운다. */
function _wcPasteDB(){ try{ return JSON.parse(localStorage.getItem('wcPaste')||'{}')||{}; }catch(e){ return {}; } }
function _wcPasteSave(d){ var lim=new Date(Date.now()-14*864e5).toISOString().slice(0,10); Object.keys(d).forEach(function(k){ if(k<lim)delete d[k]; }); try{ localStorage.setItem('wcPaste',JSON.stringify(d)); }catch(e){} }
function _wcParseLine(raw){ var t=String(raw||'').replace(/[▪▫•·●■▶▲–—\-\*✅☑✔]|︎|️/g,' ').replace(/\s+/g,' ').trim(); if(t.length<2)return null;
  var mk='', m=t.match(/^(美|미|中|중|日|일|유로|英|영|獨|독|EU)\s*\)\s*/); if(m){ mk=m[1]; t=t.slice(m[0].length); }
  var lt=t.replace(/\s*\(현지시간\)\s*/,'').trim(), c='ev';
  if(/실\s*적\s*발\s*표|실적|잠정실적|컨퍼런스콜|IR/.test(lt))c='earn';
  else if(/개최|전시|박람|콘펙스|컨퍼런스|콘퍼런스|포럼|교류회|세미나|엑스포|EXPO|SHOW|쇼\b/i.test(lt))c='ev';
  else if(/상장|청약|보호예수|거래정지|병합|분할|수요예측|의무보유|스팩/.test(lt))c='ipo';
  else if(/금리|금통위|FOMC|통화정책|중앙은행|연준|ECB|BOJ/.test(lt))c='pol';
  else if(/연설|발언|기자회견|청문회|증언|인터뷰/.test(lt))c='talk';
  else if(/지수|조사|총생산|GDP|고용|물가|매매|주문|입찰|동향|수지|재고|판매|생산|소득|소비|PMI|청구|취업|실업|수출|수입/.test(lt))c='data';
  var nm=lt.replace(/\s*(실\s*적\s*발\s*표|실적발표|신규\s*상장|공모청약|추가상장.*|변경상장.*|거래정지.*|보호예수\s*해제)\s*$/,'').trim();
  return {c:c,t:(mk?(/^(美|미)$/.test(mk)?'美 ':mk+') '):'')+lt.replace(/\s+/g,' '),nm:nm,p:1}; }
function _wcPasteFor(ds,auto){ var L=(_wcPasteDB()[ds]||[]); if(!L.length)return [];
  var N=function(x){ return String(x||'').replace(/\(.*?\)/g,'').replace(/^\s*((\d+\/)?\d+\s*(월|분기|년)\s*)+/,'').replace(/[\s·,.\-]/g,''); };
  var have=(auto||[]).map(function(i){ return N((i.t||'').replace(/^(美|韓)\s*/,'').replace(/^[^:]*:\s*/,''))+'|'+(i.t||'').replace(/[\s]/g,'')+'|'+(i.kw||[]).join('|').replace(/\s+/g,''); }).join(' | ');
  return L.filter(function(it){ var k=N(it.nm||it.t); return !(k.length>=2&&have.indexOf(k)>=0); }); }
function _wcNextDay(){ var d=new Date(Date.now()+9*3600e3), h=d.getUTCHours(); if(h>=15)d=new Date(d.getTime()+864e5); while(d.getUTCDay()===0||d.getUTCDay()===6)d=new Date(d.getTime()+864e5); return d.toISOString().slice(0,10); }
window._wcPasteOpen=function(){ var b=$('#wcPasteBox'); if(!b)return; if(b.innerHTML){ b.innerHTML=''; return; } var db=_wcPasteDB(), ks=Object.keys(db).sort();
  b.innerHTML='<div style="border:1px dashed var(--gold);border-radius:10px;padding:10px;margin-bottom:10px"><div style="font-size:12.5px;font-weight:800;margin-bottom:6px">📋 일정 붙여넣기 <span style="font-weight:600;color:var(--faint);font-size:11.5px">한 줄에 일정 하나 · 자동 일정에 이미 있는 건 빼고 그날 칸 \'전체 보기\' 안에 넣어요</span></div>'
    +'<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px"><span style="font-size:12px">날짜</span><input id="wcPasteD" type="date" value="'+_wcNextDay()+'" style="padding:5px 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel2);color:var(--ink);font:inherit;font-size:13px"></div>'
    +'<textarea id="wcPasteT" rows="6" placeholder="▪️ 신한지주 실적발표&#10;▪️ 美) 9월 내구재주문(현지시간)" oninput="this.style.height=\'auto\';this.style.height=Math.min(this.scrollHeight,420)+\'px\'" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--panel2);color:var(--ink);font:inherit;font-size:13px;resize:none"></textarea>'
    +'<div style="display:flex;gap:6px;margin-top:6px"><button class="tf" onclick="_wcPasteApply()" style="flex:1">반영</button><button class="tf" onclick="_wcPasteClear()">이 날짜 지우기</button><button class="tf" onclick="_wcPasteOpen()">닫기</button></div>'
    +(ks.length?'<div style="font-size:11px;color:var(--faint);margin-top:6px">붙여넣은 날짜: '+ks.map(function(k){ return _wcMD(k)+' '+db[k].length+'건'; }).join(' · ')+'</div>':'')+'</div>'; };
window._wcPasteApply=function(){ var d=(($('#wcPasteD')||{}).value||''), txt=(($('#wcPasteT')||{}).value||''); if(!/^\d{4}-\d\d-\d\d$/.test(d)){ if(typeof toast==='function')toast('날짜를 골라 주세요'); return; }
  var L=txt.split(/\r?\n/).map(_wcParseLine).filter(Boolean); if(!L.length){ if(typeof toast==='function')toast('붙여 넣은 일정이 없어요'); return; }
  var db=_wcPasteDB(), cur=db[d]||[], seen={}; cur.concat(L).forEach(function(it){ seen[it.t]=it; }); db[d]=Object.keys(seen).map(function(k){ return seen[k]; }); _wcPasteSave(db);
  if(typeof syncPush==='function'&&_syncCode())syncPush();
  var W=(_WC&&_WC.cal&&_WC.cal.weeks)||[]; W.forEach(function(w,i){ if(w.from<=d&&d<=w.to)_wcWk=i; });
  var auto=(function(){ var w=W[_wcWk]; return (w&&w.days&&w.days[d])||[]; })(), add=_wcPasteFor(d,auto).length;
  if(typeof toast==='function')toast(_wcMD(d)+' — '+L.length+'건 중 '+add+'건 보충 (나머지는 자동 일정에 이미 있어요)'); renderWeekCal(); };
window._wcPasteClear=function(){ var d=(($('#wcPasteD')||{}).value||''), db=_wcPasteDB(); if(!db[d]){ if(typeof toast==='function')toast('그 날짜에 붙여넣은 일정이 없어요'); return; } if(!confirm(_wcMD(d)+' 에 붙여넣은 일정 '+db[d].length+'건을 지울까요?'))return; delete db[d]; _wcPasteSave(db); if(typeof syncPush==='function'&&_syncCode())syncPush(); renderWeekCal(); };
function renderWeekCal(){
  var el=$('#weekCal'); if(!el)return; if(!_WC){ _wcLoad(); return; } if(!_WC.cal){ el.innerHTML=''; return; }
  var C=_WC.cal, EV=(_WC.ev&&_WC.ev.cal)||{}, ER=(_WC.ev&&_WC.ev.earn)||{}, today=_bbToday(), W=C.weeks||[];
  if(_wcWk==null){ _wcWk=W.length-1; W.forEach(function(w,i){ if(w.from<=today&&today<=w.to)_wcWk=i; }); }
  var w=W[_wcWk]; if(!w){ el.innerHTML=''; return; }
  var chip=function(it,key){ var c=WC_CAT[it.c]||WC_CAT.ev, e=EV[key]||{}, rx=e.rx||{}, nw=e.news||[];
    var rxs=Object.keys(rx).map(function(tk){ var r=rx[tk]; return '<span style="white-space:nowrap">'+_bbEsc(tk)+' '+_wcSg(r.r)+(r.x!=null?' <small style="color:var(--faint)">(QQQ 대비 '+(r.x>0?'+':'')+r.x.toFixed(1)+'%p)</small>':'')+'</span>'; }).join(' · ');
    var det=(rxs?'<div style="margin-top:4px">📈 반응 '+rxs+'</div>':'')+(nw.length?'<div style="margin-top:4px">'+nw.slice(0,5).map(function(n){ return '<a href="'+_bbEsc(n.link)+'" target="_blank" rel="noopener" style="display:block;color:var(--sub);text-decoration:none;line-height:1.5">· '+_bbEsc(n.title)+' <small style="color:var(--faint)">'+_bbEsc(n.src||'')+'</small></a>'; }).join('')+'</div>':'');
    return '<div style="border-left:3px solid '+c[1]+';background:'+c[2]+';border-radius:6px;padding:5px 8px;margin-bottom:5px;font-size:12px;line-height:1.45;overflow-wrap:anywhere;min-width:0">'
      +'<b>'+_bbEsc(it.t)+'</b>'+(it.imp?' <span style="color:#f6465d;letter-spacing:-1px">'+new Array(it.imp+1).join('★')+'</span>':'')
      +(it.sub?'<div style="color:var(--sub);font-size:11.5px">'+_bbEsc(it.sub)+'</div>':'')
      +(det?'<details style="margin-top:3px"><summary style="cursor:pointer;font-size:11px;color:var(--faint)">결과 '+(rxs?'· 반응 ':'')+(nw.length?'· 기사 '+nw.length+'건':'')+'</summary>'+det+'</details>':'')+'</div>'; };
  var days=[], d0=new Date(w.from+'T00:00:00');
  for(var i=0;i<7;i++){ var t=new Date(d0.getTime()+i*864e5), ds=t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0')+'-'+String(t.getDate()).padStart(2,'0'); days.push(ds); }
  var grid=days.filter(function(ds,i){ return i<5||(w.days[ds]&&w.days[ds].length); }).map(function(ds){ var a=w.days[ds]||[], isT=ds===today;
    var _top=a.slice().sort(function(x,y){ return _wcRank(y)-_wcRank(x); })[0], _n=a.length+_wcPasteFor(ds,a).length;
    return '<div class="wc-day'+(isT?' wc-open':'')+'" style="border:1px solid '+(isT?'#f6465d':'var(--line2)')+';border-radius:10px;padding:8px;min-width:0"><div class="wc-dh" onclick="_wcDay(this)" style="font-weight:800;font-size:12.5px;margin-bottom:6px">'+_wcMD(ds)+(isT?' <span style="font-size:10px;color:#fff;background:#f6465d;padding:1px 5px;border-radius:5px">TODAY</span>':'')
      +'<span class="wc-sum">'+(_top?_bbEsc(_top.t)+(_top.imp?' <i>'+new Array(_top.imp+1).join('★')+'</i>':''):'일정 없음')+(_n>1?' <small>외 '+(_n-1)+'건</small>':'')+'</span></div><div class="wc-body">'
      +(function(){ /* 중요 항목은 바로, 나머지(lo)·붙여넣은 일정은 '전체 N건 보기' 안 (2026-10-26) — key 는 원래 순서(ds#k) 유지: watch-eval 결과와 맞물림 */
        var vis=[], lo=[]; a.map(function(it,k){ return [it,k]; }).sort(function(x,y){ return _wcRank(y[0])-_wcRank(x[0])||x[1]-y[1]; }).forEach(function(p){ (p[0].lo?lo:vis).push(chip(p[0],ds+'#'+p[1])); });
        var ps=_wcPasteFor(ds,a); ps.forEach(function(it){ lo.push(chip(it,'p#'+ds)); });
        return (vis.length?vis.join(''):(lo.length?'':'<div style="font-size:11.5px;color:var(--faint)">—</div>'))
          +(lo.length?'<details style="margin-top:2px"><summary style="cursor:pointer;font-size:11.5px;color:var(--sub);font-weight:700">전체 '+(vis.length+lo.length)+'건 보기 <span style="color:var(--faint);font-weight:600">(+'+lo.length+(ps.length?' · 붙여넣기 '+ps.length:'')+')</span></summary><div style="margin-top:5px">'+lo.join('')+'</div></details>':''); })()+'</div></div>'; }).join('');
  var leg=Object.keys(WC_CAT).map(function(k){ var c=WC_CAT[k]; return '<span style="font-size:11px;padding:1px 7px;border-radius:5px;background:'+c[2]+';color:'+c[1]+';font-weight:800">'+c[0]+'</span>'; }).join(' ');
  var earn=(C.earnings||[]).map(function(e){ var r=ER[e.tk+'@'+e.d], past=e.d<today;
    return '<div style="display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:4px 0;border-top:1px solid var(--line2)'+(past&&!r?';color:var(--faint)':'')+'"><b style="min-width:70px">'+_wcMD(e.d)+'</b><span style="flex:1">'+_bbEsc(e.n)+' <small style="color:var(--faint)">'+_bbEsc(e.tk||'')+'</small></span>'+(r?'<span>다음 날 '+_wcSg(r.r)+(r.x!=null?' <small style="color:var(--faint)">QQQ 대비 '+(r.x>0?'+':'')+r.x.toFixed(1)+'%p</small>':'')+'</span>':'<span style="color:var(--faint);font-size:11.5px">'+(past?'반응 집계 중':'예정')+'</span>')+'</div>'; }).join('');
  var up=(C.upcoming||[]).slice().sort(function(a,b){return a.d<b.d?-1:1;}).map(function(u){ var c=WC_CAT[u.c]||WC_CAT.ev; return '<div style="font-size:12.5px;padding:4px 0;border-top:1px solid var(--line2);'+(u.d<today?'color:var(--faint);text-decoration:line-through':'')+'"><b style="display:inline-block;min-width:70px">'+(u.approx?'11월 중순':_wcMD(u.d))+'</b><span style="color:'+c[1]+';font-weight:800;font-size:11px;margin-right:5px">'+c[0]+'</span>'+_bbEsc(u.t)+'</div>'; }).join('');
  var tabs=W.length>1?'<div style="display:flex;gap:6px;margin-bottom:8px">'+W.map(function(x,i){ return '<button class="tf" onclick="_wcSet('+i+')" style="'+(i===_wcWk?'background:#2b6cff;color:#fff;border-color:transparent':'')+'">'+_wcMD(x.from)+'~</button>'; }).join('')+'</div>':'';
  el.innerHTML=uiTodayEvents(C,today)+'<div class="card" style="margin-bottom:14px"><div class="ch"><h2>위클리 캘린더 <span style="font-weight:600;color:var(--faint);font-size:12px">'+_wcMD(w.from)+' ~ '+_wcMD(w.to)+'</span></h2><div class="r"><span style="font-size:11px;color:var(--faint)">'+_bbEsc(w.src||'')+'</span> <button class="tf" onclick="_wcPasteOpen()" style="padding:3px 8px;font-size:11.5px;margin-left:6px">📋 일정 붙여넣기</button></div></div><div class="pad" style="padding-top:6px"><div id="wcPasteBox"></div>'+tabs
    +'<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px">'+leg+'</div>'
    +(w.focus&&w.focus.length?'<div style="font-size:12.5px;margin-bottom:10px;padding:8px 12px;border-radius:10px;background:var(--panel2)"><b>🎯 이번 주 포인트</b> — '+w.focus.map(function(f,i){ return '①②③④⑤'[i]+' '+_bbEsc(f); }).join(' &nbsp; ')+'</div>':'')
    +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px">'+grid+'</div>'
    +'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-top:12px">'
    +'<div style="border:1px solid var(--line2);border-radius:10px;padding:10px 12px"><div style="font-weight:800;font-size:13px;margin-bottom:4px">📊 주요 기업 실적 발표 일정</div><div style="font-size:11px;color:var(--faint);margin-bottom:4px">'+_bbEsc(C.earningsNote||'')+' · 지나면 다음 날 주가 반응을 자동으로 채워요</div>'+earn+'</div>'
    +'<div style="border:1px solid var(--line2);border-radius:10px;padding:10px 12px"><div style="font-weight:800;font-size:13px;margin-bottom:4px">📌 다가오는 일정</div>'+up+'</div></div>'
    +'<div style="font-size:11px;color:var(--faint);margin-top:8px">시간은 미국 기준 · 지난 일정은 [결과]를 누르면 관련 기사와 주가 반응이 나와요(기사는 30분마다, 반응은 매일 아침 모아요). 아래 \'이번주 증시 이벤트\'는 자동 수집 경제지표예요.</div></div></div>'
    +renderClaims();
}
/* 뉴스에서 자동으로 모은 발언 (scripts/watch_eval.py auto_collect → feeds/claims-auto.json). 낙관·비관은 낱말 분류, 20거래일 뒤 지수 방향으로 채점 */
var _auWho='all', _auN=20;
window._auSet=function(k,v){ if(k==='who'){ _auWho=v; _auN=20; } else _auN+=30; renderWeekCal(); };
function _claimsAuto(){ var A=_WC&&_WC.au; if(!A||!A.items||!A.items.length)return '<div style="font-size:12px;color:var(--faint);margin-top:8px">🤖 뉴스 자동 수집: 아직 모인 발언이 없어요. 30분마다 기사를 훑어요.</div>';
  var W=A.who||{}, names=Object.keys(W).sort(function(a,b){ return W[b].n-W[a].n; });
  var TN={'1':['낙관','var(--up)'],'-1':['비관','var(--down)'],'0':['중립','var(--faint)']}, ST={hit:'✓ 맞음',miss:'✗ 틀림',wait:'⏳'};
  var list=A.items.filter(function(x){ return _auWho==='all'||x.who===_auWho; });
  var chips='<div style="display:flex;gap:5px;flex-wrap:wrap;margin:6px 0 8px"><button class="tf" onclick="_auSet(\'who\',\'all\')" style="'+(_auWho==='all'?'background:#2b6cff;color:#fff;border-color:transparent':'')+'">전체 '+A.items.length+'</button>'
    +names.map(function(n){ var w=W[n], sc=w.hit+w.miss; return '<button class="tf" onclick="_auSet(\'who\',\''+n.replace(/'/g,'')+'\')" style="'+(_auWho===n?'background:#2b6cff;color:#fff;border-color:transparent':'')+'">'+_bbEsc(n)+' '+w.n+(sc?' · 적중 '+Math.round(w.hit/sc*100)+'%':'')+'</button>'; }).join('')+'</div>';
  var rows=list.slice(0,_auN).map(function(x){ var t=TN[String(x.tone||0)];
    return '<div style="display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:5px 0;border-top:1px solid var(--line2);flex-wrap:wrap"><b style="min-width:44px;color:var(--faint);font-weight:600">'+x.d.slice(5).replace('-','/')+'</b><b style="min-width:84px">'+_bbEsc(x.who)+'</b>'
      +'<span style="font-size:11px;font-weight:800;color:'+t[1]+';min-width:28px">'+t[0]+'</span><a href="'+_bbEsc(x.link)+'" target="_blank" rel="noopener" style="flex:1;min-width:200px;color:var(--ink);text-decoration:none">'+_bbEsc(x.title)+' <small style="color:var(--faint)">'+_bbEsc(x.src||'')+'</small></a>'
      +(x.tone?'<span style="font-size:11.5px;white-space:nowrap;color:'+(x.st==='hit'?'var(--up)':x.st==='miss'?'var(--down)':'var(--sub)')+'">'+(ST[x.st]||'⏳')+' '+(x.r!=null?(x.mk==='KR'?'코스피 ':'S&P ')+(x.r>0?'+':'')+x.r+'%':'')+(x.st==='wait'&&x.left?' · '+x.left+'일 남음':'')+'</span>':'')+'</div>'; }).join('');
  return '<div style="margin-top:14px;border-top:1px dashed var(--line2);padding-top:10px"><div style="font-weight:800;font-size:13.5px">🤖 뉴스에서 자동으로 모은 발언</div>'
    +'<div style="font-size:11.5px;color:var(--faint);line-height:1.6;margin-top:2px">유명 투자자·연준·재무장관·빅테크 CEO 이름과 발언(따옴표·"말했다"·says 등)이 들어간 기사 제목을 30분마다 모아요. 제목 낱말로 낙관·비관을 나누고, 20거래일 뒤 지수(한국 인물은 코스피, 그 밖은 S&P500)가 그 방향이면 ✓예요. <b>제목만 보고 자동으로 나눈 거라 틀릴 수 있어요</b> — 중립은 채점하지 않아요.</div>'
    +chips+rows+(list.length>_auN?'<button class="tf" onclick="_auSet(\'n\')" style="width:100%;margin-top:6px">더 보기 ('+(list.length-_auN)+')</button>':'')+'</div>'; }
function renderClaims(){ var CL=_WC&&_WC.cl, R=(_WC&&_WC.ev&&_WC.ev.claims)||{}, WHO=(_WC&&_WC.ev&&_WC.ev.who)||{}; if(!CL||!CL.items||!CL.items.length)return '';
  var ST={hit:['✓ 적중','var(--up)'],miss:['✗ 빗나감','var(--down)'],wait:['⏳ 진행 중','var(--gold)'],nodata:['— 자료 없음','var(--faint)']};
  var cards=CL.items.slice().sort(function(a,b){return a.d<b.d?1:-1;}).map(function(it){ var rs=R[it.id]||[], sc=WHO[it.who];
    return '<div style="border:1px solid var(--line2);border-radius:12px;padding:12px 14px;margin-bottom:10px">'
      +'<div style="display:flex;gap:8px;align-items:baseline;flex-wrap:wrap"><b style="font-size:14px">'+_bbEsc(it.who)+'</b><span style="font-size:13px;font-weight:700">'+_bbEsc(it.title)+'</span><span style="margin-left:auto;font-size:11px;color:var(--faint)">'+_wcMD(it.d)+' · '+_bbEsc(it.src)+'</span></div>'
      +(it.role?'<div style="font-size:11.5px;color:var(--faint);margin-top:2px">'+_bbEsc(it.role)+'</div>':'')
      +'<ul style="margin:8px 0 0 18px;padding:0;font-size:12.5px;line-height:1.65">'+it.points.map(function(p){ return '<li>'+_bbEsc(p)+'</li>'; }).join('')+'</ul>'
      +(it.view?'<div style="font-size:12.5px;line-height:1.65;margin-top:8px;padding:8px 11px;border-radius:9px;background:var(--panel2)"><b>🧭 VANTOR 평가</b> — '+_bbEsc(it.view)+'</div>':'')
      +'<div style="margin-top:8px">'+(it.checks||[]).map(function(c,i){ var r=rs[i]||{st:'wait'}, s=ST[r.st]||ST.wait;
        return '<div style="display:flex;gap:8px;align-items:baseline;font-size:12.5px;padding:5px 0;border-top:1px solid var(--line2);flex-wrap:wrap"><b style="color:'+s[1]+';min-width:78px">'+s[0]+'</b><span style="flex:1;min-width:180px">'+_bbEsc(c.q)+'<br><small style="color:var(--faint)">'+_bbEsc(c.how)+'</small></span><span style="font-size:12px;color:var(--sub)">'+_bbEsc(r.txt||'')+'</span></div>'; }).join('')+'</div>'
      +(sc&&(sc.hit+sc.miss)?'<div style="font-size:11.5px;color:var(--faint);margin-top:4px">'+_bbEsc(it.who)+' 지금까지 적중 '+sc.hit+' / 채점 '+(sc.hit+sc.miss)+'</div>':'')+'</div>'; }).join('');
  return '<div class="card" style="margin-bottom:14px"><div class="ch"><h2>전망·발언 기록 & 평가</h2><div class="r"><span style="font-size:11px;color:var(--faint)">기한이 되면 실제 시세로 자동 채점</span></div></div><div class="pad" style="padding-top:6px">'
    +'<div style="font-size:12px;color:var(--sub);margin-bottom:10px;line-height:1.6">유명 투자자·방송이 말한 전망을 모아 두고, 확인할 수 있는 주장은 <b>언제 무엇이 되면 맞은 건지</b> 미리 정해 기한이 되면 S&P500·코스피·VIX 실제 값으로 채점해요. 매일 아침 갱신.</div>'+cards+_claimsAuto()+'</div></div>'; }

/* ═══ 폰 = 앱처럼 (2026-11-11 사용자 '목록 → 눌러서 상세'): 폭 700px 이하에서 화면 안의 제목 있는 칸이 2개 이상이면
   칸마다 제목 한 줄로 접어 목록처럼 보이고, 누르면 그 칸이 화면 전체로 열린다. 왼쪽 위 ‹ 뒤로 / 폰 뒤로가기로 닫힘.
   자동 갱신으로 칸이 새로 그려져도 열려 있던 칸(제목 기준)은 다시 연다. PC 는 영향 없음. ═══ */
var _MF=null, _mfT=null;
function _mfIsM(){ return window.matchMedia&&matchMedia('(max-width:700px)').matches; }
function _mfHead(c){ for(var i=0;i<c.children.length;i++){ var x=c.children[i]; if(x.classList.contains('ch')&&x.querySelector('h2'))return x; if(x.tagName==='H2')return x; } return null; }
function _mfKey(c){ var hd=_mfHead(c), h=hd&&(hd.tagName==='H2'?hd:hd.querySelector('h2')); if(!h)return ''; var t=''; for(var i=0;i<h.childNodes.length;i++){ var n=h.childNodes[i]; if(n.nodeType===3){ t+=n.textContent; } else if(n.tagName!=='SPAN'&&n.tagName!=='SMALL'){ t+=n.textContent; } } return t.trim().slice(0,24); }
function _mfCards(v){ return [].filter.call(v.querySelectorAll('.card'),function(c){ return !c.closest('#quantBoard')&&!c.hasAttribute('data-ui-open')&&_mfHead(c)&&!c.parentElement.closest('.card')&&!c.classList.contains('off')&&c.style.display!=='none'&&(c.offsetParent!==null||c.classList.contains('mf-open')); }); }
function _mfOpen(c,noPush){ if(c.classList.contains('mf-open'))return; $$('.card.mf-open').forEach(function(x){ if(x!==c)_mfClose(x,true); });
  c.classList.add('mf-open'); if(c.dataset.card){ c.dataset.mfcard=c.dataset.card; c.removeAttribute('data-card'); } document.body.classList.add('mf-lock'); _MF=_mfKey(c); c.scrollTop=0;
  if(!noPush){ try{ history.pushState({mf:1},''); }catch(e){} } }
function _mfClose(c,silent){ c.classList.remove('mf-open'); if(c.dataset.mfcard){ c.dataset.card=c.dataset.mfcard; delete c.dataset.mfcard; } if(!$('.card.mf-open'))document.body.classList.remove('mf-lock'); if(!silent)_MF=null; }
window._mfBack=function(e){ if(e)e.stopPropagation(); if(history.state&&history.state.mf){ history.back(); } else { $$('.card.mf-open').forEach(function(x){ _mfClose(x); }); } };
window.addEventListener('popstate',function(){ var o=$$('.card.mf-open'); if(o.length){ o.forEach(function(x){ _mfClose(x); }); } });
function mfApply(){ var v=$('.view.on'); if(!v)return; var on=_mfIsM(), cs=_mfCards(v); _coinAppGrid();
  if(cs.length<2)on=false;
  $$('.card.mf').forEach(function(c){ if(!on||cs.indexOf(c)<0){ c.classList.remove('mf'); if(c.classList.contains('mf-open'))_mfClose(c,true); } });
  if(!on){ if(!$('.card.mf-open'))document.body.classList.remove('mf-lock'); return; }
  cs.forEach(function(c){ c.classList.add('mf'); var ch=_mfHead(c); ch.classList.add('mf-h');
    if(!ch.querySelector('.mf-back')){ var bk=document.createElement('button'); bk.className='mf-back'; bk.type='button'; bk.textContent='‹ 뒤로'; bk.onclick=_mfBack; ch.insertBefore(bk,ch.firstChild); }
    if(!c._mfOn){ c._mfOn=1; ch.addEventListener('click',function(e){ if(!c.classList.contains('mf')||c.classList.contains('mf-open'))return; if(e.target.closest('button,a,input,select,label,textarea,.mktseg'))return; _mfOpen(c); }); }
    _mfPreview(c,ch);
    if(_MF&&!c.classList.contains('mf-open')&&_mfKey(c)===_MF)_mfOpen(c,true); }); }
/* (11/19) 폰 목록에서 제목만 보여 눌러야 알던 것 — 칸 내용의 첫 줄(표면 첫 행)을 제목 아래 한 줄로 */
function _mfPreview(c,ch){ var t='', tr=c.querySelector('tbody tr');
  var lead=c.querySelector('.brf .lead,.ui-brief-lead,.bh-sum');if(lead)t=lead.textContent.trim().split(/(?<=[.!?。])\s+/).slice(0,3).join('\n');
  var clean=function(s){ return String(s||'').replace(/☆|★|📷|▾|›/g,' ').replace(/\s+/g,' ').trim(); };
  if(!t&&tr){ t=[].map.call(tr.children,function(td){ return clean(td.textContent); }).filter(Boolean).slice(0,4).join(' · '); }
  if(!t){ var parts=[], w=document.createTreeWalker(c,NodeFilter.SHOW_TEXT,{acceptNode:function(n){
      var el=n.parentElement; if(!el||ch.contains(el)||el.closest('button,select,label,script,style,.mktseg,[onclick]'))return NodeFilter.FILTER_REJECT;
      return clean(n.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT; }});
    while(w.nextNode()&&parts.join(' ').length<90)parts.push(clean(w.currentNode.nodeValue));
    t=parts.join(' '); }
  t=Array.from(t).slice(0,lead?360:70).join('');
  var pv=ch.querySelector('.mf-pv'); if(!t){ if(pv)pv.remove(); return; }
  if(!pv){ pv=document.createElement('div'); pv.className='mf-pv'; ch.appendChild(pv); }
  pv.classList.toggle('ui-brief-preview',!!lead);if(pv.textContent!==t)pv.textContent=t; }
function _coinAppGrid(){ var cm=$('#coinMetrics'); if(!cm||$('#cAppGrid')||typeof CMORE==='undefined')return;
  var g=document.createElement('div'); g.id='cAppGrid'; g.className='ga-grid c-app';
  g.innerHTML=CMORE.filter(function(x){ return x[0]!=='home'; }).map(function(x){ return '<button type="button" onclick="coinNav(\''+x[0]+'\')"><b>'+x[2]+'</b>'+x[1]+'</button>'; }).join('');
  cm.parentNode.insertBefore(g,cm.nextSibling); }
function _mfSoon(){ clearTimeout(_mfT); _mfT=setTimeout(mfApply,120); }
(function(){ var mc=document.querySelector('.maincol'); if(mc&&window.MutationObserver)new MutationObserver(function(ms){ for(var i=0;i<ms.length;i++){ var t=ms[i].target; if(t.nodeType===1&&t.closest&&t.closest('.card.mf-open .pad'))continue; _mfSoon(); return; } }).observe(mc,{childList:true,subtree:true});
  window.addEventListener('resize',_mfSoon); setTimeout(mfApply,800); })();
window.renderHomeEvents=renderHomeEvents;
window.renderEconCal=renderEconCal;
window._ecalSet=function(k){ _ecalMkt=k; renderEconCal('#econCal'); renderEconCal('#eventsPanel'); };
window._ecalImpToggle=function(){ _ecalImp=(_ecalImp>=3)?0:3; renderEconCal('#econCal'); renderEconCal('#eventsPanel'); };
initCards(); renderSummary(); renderBriefAll(); renderBriefing(); _loadBriefs(); _loadEcal(); _loadPubNotice(); _loadRecos(); loadFlowFeed(); setInterval(loadFlowFeed,300000); loadExtraFeed(); setInterval(loadExtraFeed,600000);
if(PROXY){ loadKisRadar(); loadKisMarket(); loadBriefData(); loadUsIdx(); setInterval(loadKisRadar,60000); setInterval(loadKisMarket,60000); setInterval(loadBriefData,90000); setInterval(loadUsIdx,60000); } // 실데이터: RADAR·MARKET 1분, 브리핑 US 90초, 나스닥·S&P 1분
setInterval(fetchNews,300000);
/* ===== 첫 진입 스플래시 — 풀블리드 좌우 분할 + 캔들 배경 ===== */
var _spRAF=null, _spRun=false;
function _spCanvasStart(){ var cv=document.getElementById('spCanvas'); if(!cv)return; if(_spRun)return; var ctx=cv.getContext('2d'), DPR=Math.min(2,window.devicePixelRatio||1), W=0,H=0;
  function size(){ W=cv.clientWidth; H=cv.clientHeight; cv.width=Math.max(1,W*DPR); cv.height=Math.max(1,H*DPR); ctx.setTransform(DPR,0,0,DPR,0,0); }
  size(); if(!cv._spResize){ cv._spResize=1; window.addEventListener('resize',function(){ if(_spRun)size(); }); }
  var reduce=false; try{reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){}
  var mk=function(){ var x=Math.random()*W; return {x:x,y:Math.random()*H,w:3+Math.random()*3.5,bh:10+Math.random()*40,wick:18+Math.random()*46,sp:0.12+Math.random()*0.45,up:Math.random()>0.5,left:x<W/2}; };
  var N=Math.max(24,Math.floor((W||900)/44)), C=[]; for(var i=0;i<N;i++)C.push(mk());
  function frame(){ if(!_spRun)return; ctx.clearRect(0,0,W,H);
    for(var i=0;i<C.length;i++){ var c=C[i]; c.y-=c.sp; if(c.y<-c.wick){ C[i]=mk(); C[i].y=H+30; c=C[i]; }
      var base=c.left?(c.up?'229,56,77':'150,40,58'):(c.up?'46,189,133':'224,181,82');
      ctx.strokeStyle='rgba('+base+',0.11)'; ctx.lineWidth=1; ctx.beginPath(); ctx.moveTo(c.x,c.y-c.wick/2); ctx.lineTo(c.x,c.y+c.wick/2); ctx.stroke();
      ctx.fillStyle='rgba('+base+',0.15)'; ctx.fillRect(c.x-c.w/2,c.y-c.bh/2,c.w,c.bh); }
    if(!reduce)_spRAF=requestAnimationFrame(frame); else _spRun=false; }
  _spRun=true; frame(); }
function _spCanvasStop(){ _spRun=false; if(_spRAF)cancelAnimationFrame(_spRAF); _spRAF=null; }
window.enterMode=function(m){ try{ var r=document.getElementById('spRemember'); if(r&&r.checked)localStorage.setItem('aurEntry',m); else localStorage.removeItem('aurEntry'); }catch(e){}
  var card=document.querySelector('#splash .sp-'+m); if(card)card.classList.add('sp-picked'); // 선택 반쪽 팝
  if(typeof setMode==='function')setMode(m);
  var sp=document.getElementById('splash'); if(sp){ setTimeout(function(){ sp.classList.add('hide'); },220); setTimeout(function(){ sp.style.display='none'; if(card)card.classList.remove('sp-picked'); _spCanvasStop(); },800); } };
window.showSplash=function(){ var sp=document.getElementById('splash'); if(sp){ sp.style.display=''; void sp.offsetWidth; sp.classList.remove('hide'); _spCanvasStart(); } };
(function(){ var sp=document.getElementById('splash'); if(!sp)return; var pre=null; try{pre=localStorage.getItem('aurEntry');}catch(e){}
  var hm=(location.hash||'').replace('#',''); if(hm==='quant')pre='stock'; if(hm==='coin'||hm==='stock')pre=hm; // 주소 #coin/#stock 로 바로 진입 (옛 coin.html 이 여기로 넘김)
  if(pre==='stock'||pre==='coin'){ if(typeof setMode==='function')setMode(pre); sp.classList.add('hide'); sp.style.display='none'; }
  else { _spCanvasStart(); }
  var lg=document.querySelector('.nav .logo'); if(lg){ lg.style.cursor='pointer'; lg.title='시작 화면 다시 열기 (주식/코인 선택)'; lg.addEventListener('click',function(){ window.showSplash(); }); }
})();
/* ===== 글자 크기 설정 (소·중·대 = S/M/L · body zoom) ===== */
window.setFont=function(f){ var z={s:0.9,m:1,l:1.12}[f]; if(z==null){f='m';z=1;} try{document.body.style.zoom=z;}catch(e){} try{localStorage.setItem('aurFont',f);}catch(e){}
  document.querySelectorAll('.fontseg button').forEach(function(b){ b.classList.toggle('on',b.dataset.f===f); }); };
(function(){ var f='m'; try{f=localStorage.getItem('aurFont')||'m';}catch(e){} if(['s','m','l'].indexOf(f)<0)f='m'; if(typeof window.setFont==='function')window.setFont(f); })();
/* ===== 차트 확대(전체화면) — 주식·코인 공용 ===== */
window.openChartFs=function(){ if(typeof CHART==='undefined'||!CHART||!CHART.r)return; var r=CHART.r, src=CHART.cv;
  var fs=document.getElementById('chartFs');
  if(!fs){ fs=document.createElement('div'); fs.id='chartFs';
    fs.innerHTML='<div class="cfs-bar"><span class="cfs-title" id="cfsTitle"></span><button class="cfs-x" onclick="closeChartFs()">✕ 닫기</button></div>'
      +'<div class="cfs-body"><canvas id="cfsCanvas" class="schart chartbig"></canvas></div>'
      +'<div class="cfs-hint">휠 확대·축소 · 드래그 좌우 이동 · 오른쪽 가격축 세로·아래 시간축 가로 드래그 · 더블클릭 리셋</div>';
    document.body.appendChild(fs);
    fs.addEventListener('click',function(e){ if(e.target===fs)closeChartFs(); });
    document.addEventListener('keydown',function(e){ if(e.key==='Escape'){ var f=document.getElementById('chartFs'); if(f&&f.style.display==='flex')closeChartFs(); } });
  }
  fs._srcCv=src; fs.style.display='flex';
  var tt=document.getElementById('cfsTitle'); if(tt)tt.textContent=(r.n||r.c||'차트')+(r.mk==='COIN'?' · Binance '+((window._coinTF||'1h')):'');
  var cv=document.getElementById('cfsCanvas');
  void fs.offsetHeight; // 레이아웃 강제 계산
  var _drawFs=function(){ if(fs.style.display!=='flex')return; if(typeof drawStockChart==='function')drawStockChart(cv,r); };
  _drawFs(); if(typeof _attachChartZoom==='function')_attachChartZoom(cv); if(typeof attachChartCrosshair==='function')attachChartCrosshair(cv);
  setTimeout(_drawFs,70); setTimeout(_drawFs,250); }; // 레이아웃 안정 후 재그림
window.closeChartFs=function(){ var fs=document.getElementById('chartFs'); if(!fs)return; fs.style.display='none';
  var src=fs._srcCv; if(src&&typeof drawStockChart==='function'&&typeof CHART!=='undefined'&&CHART&&CHART.r){ drawStockChart(src,CHART.r); } };
/* 부팅: 첫 방문 가이드(1회) + #selftest 자가진단 */
(function(){ try{
  if(location.hash==='#selftest'&&typeof _selftest==='function'){ setTimeout(function(){ var r=_selftest(); var b=document.createElement('div'); b.style.cssText='position:fixed;left:10px;bottom:10px;z-index:3000;background:'+(r.fail?'#3a1720':'#12261b')+';border:1px solid '+(r.fail?'#f6465d':'#2ebd85')+';color:#e8ecf3;font:12px/1.5 monospace;padding:10px 12px;border-radius:8px;max-width:280px;white-space:pre-wrap'; b.textContent='🧪 자가진단 '+r.ok+' 통과 · '+r.fail+' 실패\n'+r.details.join('\n'); b.onclick=function(){b.remove();}; document.body.appendChild(b); },150); }
  var seen=false; try{seen=localStorage.getItem('aurSeenHelp')==='1';}catch(e){}
  if(!seen&&typeof openHelp==='function'){ setTimeout(function(){ if(document.querySelector('#splash')&&getComputedStyle(document.querySelector('#splash')).display!=='none')return; openHelp(); },900); }
}catch(e){} })();

// Resume durable local edits after a browser restart, even outside the Hoon screen.
setTimeout(function(){if(_syncCode())_huntSync();},1000);

/* ═══ (11/17) 표 정렬 — 칸 제목을 누르면 정렬 (Koyfin 방식). 다시 그려져도 고른 정렬을 유지한다 ═══ */
var _TS_SEL='#stockPanel table,#fullRadar,.pp-tbl,#watchPanel table,.qt-scroll table', _TS={}, _tsBusy=false;
function _tsKey(t){ var c=t.closest('[id]'); return (t.id||'')+'|'+(c?c.id:'')+'|'+[].map.call(t.tHead?t.tHead.rows[0].cells:[],function(x){return x.textContent.replace(/[▲▼]/g,'').trim();}).join(','); }
function _tsVal(td){ if(!td)return null; var t=(td.innerText||'').replace(/\s+/g,' ').trim(); if(!t||t==='—'||t==='–')return null;
  var m=t.replace(/[,₩$+]/g,'').replace(/[−]/g,'-').match(/-?\d+(\.\d+)?/); if(!m)return t;
  var v=parseFloat(m[0]); if(/조/.test(t))v*=10000; return v; }
function _tsApply(t){ var st=_TS[_tsKey(t)]; if(!st||!t.tBodies[0])return; _tsBusy=true;
  try{ var hd=t.tHead.rows[0].cells, n=hd.length, tb=t.tBodies[0];
    var rows=[].filter.call(tb.rows,function(r){return r.cells.length===n;}); if(rows.length<2)return;
    rows.sort(function(a,b){ var x=_tsVal(a.cells[st.c]), y=_tsVal(b.cells[st.c]);
      if(x==null&&y==null)return 0; if(x==null)return 1; if(y==null)return -1;
      var r=(typeof x==='number'&&typeof y==='number')?x-y:String(x).localeCompare(String(y),'ko'); return st.d*r; });
    rows.forEach(function(r){tb.appendChild(r);});
    [].forEach.call(hd,function(h,i){ h.classList.toggle('ts-on',i===st.c); h.dataset.ts=i===st.c?(st.d>0?'▲':'▼'):''; });
  } finally { setTimeout(function(){_tsBusy=false;},0); } }
document.addEventListener('click',function(e){ var th=e.target.closest&&e.target.closest('thead th'); if(!th)return; var t=th.closest('table'); if(!t||!t.matches(_TS_SEL))return;
  var k=_tsKey(t), c=th.cellIndex, st=_TS[k];
  _TS[k]=(st&&st.c===c)?{c:c,d:-st.d}:{c:c,d:-1}; // 처음 누르면 큰 값부터
  _tsApply(t); });
new MutationObserver(function(){ if(_tsBusy)return; for(var _k in _TS){ break; } if(_k===undefined)return; document.querySelectorAll(_TS_SEL).forEach(function(t){ if(_TS[_tsKey(t)])_tsApply(t); }); }).observe(document.body,{childList:true,subtree:true});
