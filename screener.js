/* ═══════════ 🔎 조건 검색기 (2026-12-24 사용자 결정: 사이트 안에서 디테일하게, 핀비즈 스크리너 참고) ═══════════
 * 국내: feeds/stock-scores.json 전 종목(점수·거래대금·등락·변동성·52주 고점 대비·PER·추세·수급)
 *       + 시총 상위 종목만 있는 값(외국인·기관 = flow.smart.map, 연기금 = flow.pension.map,
 *         공매도 = extra.short.map, 배당 = extra.div.map)
 * 미국: feeds/stock-scores-us.json 전 종목(위 공통값 + 1년 상승률·업종·현재가)
 * 저장한 조건은 localStorage 'aurScr' (기기 동기화 대상)                                          */
(function(){
var S={mkt:'KR',sort:'total',dir:-1,limit:100,f:null,data:{KR:null,US:null},busy:false,sel:{}};
var DEF={KR:{q:'',mk:'',views:['추천','중립'],score:'',tv:30,dmin:'',dmax:'',vol:'',hi:'',pmin:'',pmax:'',prof:false,trend:'',flow:'',
             fb:false,ib:false,pb:false,smax:'',ssurge:false,div:'',frmin:''},
         US:{q:'',mk:'',views:['추천','중립'],score:'',tv:10,dmin:'',dmax:'',vol:'',hi:'',pmin:'',pmax:'',prof:false,trend:'',mom:'',ind:''}};
var TECH={r5min:'',r5max:'',r20min:'',r20max:'',r60min:'',r60max:'',vrmin:'',ma20:'',ma60:'',ma120:'',al:false,cx:'',rsimin:'',rsimax:'',mcmin:'',onlyNew:false,pt:'',upmin:'',rcmin:'',rsmin:'',rq:''};
var PT=[[1,'박스권 돌파','📦'],[2,'눌림목','🪜'],[4,'신고가 첫 진입','🏔️'],[8,'갭 상승 유지','⤴️'],[16,'장대 양봉','🕯️']];
Object.keys(TECH).forEach(function(k){ DEF.KR[k]=TECH[k]; DEF.US[k]=TECH[k]; });
var PRESETS={
 KR:[['🔥 거래 활발한 추천주',{views:['추천'],tv:100,trend:'상승 추세'}],
     ['🚀 52주 고점 근처 강세',{hi:-5,trend:'상승 추세',tv:50}],
     ['💎 싸고 흑자인 종목',{pmin:0.1,pmax:10,prof:true,vol:3,tv:30}],
     ['🤝 외국인·기관·연기금 동반 매수',{fb:true,ib:true,pb:true,tv:30}],
     ['⚠ 공매도 갑자기 증가',{ssurge:true,views:['추천','중립','매수 금지'],tv:30}],
     ['💸 고배당 + 덜 흔들림',{div:4,vol:2.5,tv:30}],
     ['🧊 많이 빠졌는데 수급 들어옴',{hi:'',hiMax:-40,flow:'외국인·기관 동반 순매수',tv:30}],
     ['💥 거래량 터진 종목',{vrmin:3,tv:30,views:['추천','중립','매수 금지']}],
     ['✨ 골든크로스 초입',{cx:'g',ma60:'up',tv:30}],
     ['🩹 RSI 과매도 반등',{rsimax:35,dmin:0.5,tv:30,views:['추천','중립','매수 금지']}],
     ['📈 정배열 + 60일선 위',{al:true,ma60:'up',tv:30}],
     ['📦 박스권 돌파',{pt:'1',tv:30,views:['추천','중립','매수 금지']}],
     ['🪜 상승 중 눌림목',{pt:'2',tv:30}],
     ['🎯 목표가 여력 큰 종목',{upmin:30,rcmin:'3.5',tv:30}],
     ['💪 상대강도 상위 + 60일선 위',{rsmin:80,ma60:'up',tv:30}],
     ['👑 주도주 (주도 업종 + 상대강도 80↑)',{rq:'0',rsmin:80,tv:30}]],
 US:[['🔥 거래 활발한 추천주',{views:['추천'],tv:50}],
     ['🚀 1년 강세 + 고점 근처',{mom:50,hi:-5,tv:20}],
     ['💎 싸고 흑자인 종목',{pmin:0.1,pmax:15,prof:true,tv:20}],
     ['🛡️ 덜 흔들리는 대형주',{vol:1.5,tv:200}],
     ['💥 거래량 터진 종목',{vrmin:3,tv:20,views:['추천','중립','매수 금지']}],
     ['✨ 골든크로스 초입',{cx:'g',ma60:'up',tv:20}],
     ['🩹 RSI 과매도 반등',{rsimax:35,dmin:0.5,tv:20,views:['추천','중립','매수 금지']}],
     ['📈 정배열 + 60일선 위',{al:true,ma60:'up',tv:20}],
     ['📦 박스권 돌파',{pt:'1',tv:20,views:['추천','중립','매수 금지']}],
     ['🪜 상승 중 눌림목',{pt:'2',tv:20}],
     ['🎯 목표가 여력 큰 종목',{upmin:30,rcmin:'3.5',tv:20}],
     ['💪 상대강도 상위 + 60일선 위',{rsmin:80,ma60:'up',tv:20}],
     ['👑 주도주 (주도 업종 + 상대강도 80↑)',{rq:'0',rsmin:80,tv:20}]]};
var TR=['상승 추세','횡보','하락 추세'], FL=['외국인·기관 동반 순매수','외국인·기관 엇갈림','외국인·기관 동반 순매도'];
// feeds/scr*.json 행: [점수,의견,거래대금,등락,추세번호,수급번호,변동성,고점대비,PER,5일,20일,60일,거래량배수,20일선%,60일선%,120일선%,정배열,크로스,RSI,시총,외국인지분율,미니차트]
function techOf(a){ return {r5:a[9],r20:a[10],r60:a[11],vr:a[12],d20:a[13],d60:a[14],d120:a[15],al:a[16],cx:a[17],rsi:a[18],mc:a[19],fr:a[20],sp:a[21]||'',pt:a[22]==null?null:a[22],tp:a[23]==null?null:a[23],up:a[24]==null?null:a[24],rc:a[25]==null?null:a[25],rs:a[26]==null?null:a[26]}; }
function rcTxt(v){ return v==null?'':v>=4.5?'적극 매수':v>=3.5?'매수':v>=2.5?'중립':v>=1.5?'매도':'적극 매도'; }
window._rcTxt=rcTxt;
function joinTech(D,scr,prev){
  var it=(scr&&scr.items)||{}; D.tech=Object.keys(it).length>0; D.techDate=scr&&scr.date;
  D.rows.forEach(function(r){ var a=it[r.c]; if(a)Object.assign(r,techOf(a)); });
  var pv=(prev&&prev.items)||{}, today={}; D.rows.forEach(function(r){ today[r.c]=r; });
  D.prev=null;
  if(prev&&prev.date&&prev.date!==D.date&&Object.keys(pv).length){
    D.prev={date:prev.date,rows:{}};
    Object.keys(pv).forEach(function(c){ var a=pv[c], t=today[c]; if(!t)return;
      var o=Object.assign({},t,{total:a[0],view:a[1],tv:a[2],day:a[3],vol:a[6],hi:a[7],per:a[8],
        ref:[a[4]==null?'':TR[a[4]],a[5]==null?'':FL[a[5]]].filter(Boolean)},techOf(a));
      D.prev.rows[c]=o; }); }
  return D; }
function cfg(){ if(!S.f)S.f=JSON.parse(JSON.stringify(DEF[S.mkt])); return S.f; }
function num(v){ return v===''||v==null||!isFinite(+v)?null:+v; }
function load(m){
  if(S.data[m])return Promise.resolve(S.data[m]);
  var J=window._loadJ||function(u){return fetch(u,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});};
  if(m==='US')return Promise.all([J('feeds/stock-scores-us.json'),J('feeds/scr-us.json'),J('feeds/scr-prev-us.json'),J('feeds/breadth-us.json')]).then(function(a){ var sc=a[0]; if(!sc||!sc.items)return null;
    var rows=Object.keys(sc.items).map(function(c){ var s=sc.items[c];
      return {c:c,n:s[12]||c,mk:s[13]||'',total:s[0],view:s[1],tv:s[6]==null?null:s[6]*100,day:s[7],ref:s[8]||[],vol:s[9],hi:s[10],per:s[11],mom:s[15],ind:s[16]||'',px:s[17]}; });
    return joinRot(joinTech(S.data.US={date:sc.date,upd:sc.updated,rows:rows},a[1],a[2]),a[3]); });
  return Promise.all([J('feeds/stock-scores.json'),J('feeds/stock-list.json'),J('feeds/flow.json'),J('feeds/extra.json'),J('feeds/scr.json'),J('feeds/scr-prev.json'),J('feeds/breadth.json')]).then(function(a){
    var sc=a[0],ls=a[1]||[],fl=a[2]||{},ex=a[3]||{}; if(!sc||!sc.items)return null;
    var meta={}; ls.forEach(function(x){ meta[x[0]]=x; });
    var sm=(fl.smart||{}).map||{}, pm=(fl.pension||{}).map||{}, shm=(ex.short||{}).map||{}, dm=(ex.div||{}).map||{};
    var rows=Object.keys(sc.items).map(function(c){ var s=sc.items[c], m=meta[c]||[], f=sm[c], sh=shm[c];
      return {c:c,n:m[1]||c,mk:m[2]||'',total:s[0],view:s[1],tv:s[6],day:s[7],ref:s[8]||[],vol:s[9],hi:s[10],per:s[11],
        fn:f?f[0]:null,in_:f?f[1]:null,pn:c in pm?pm[c]:null,sr:sh?sh[0]:null,s5:sh?sh[1]:null,dy:c in dm?dm[c]:null,big:!!(f||sh||c in pm)}; });
    return joinRot(joinTech(S.data.KR={date:sc.date,upd:sc.updated,rows:rows,
      big:{smart:(fl.smart||{}).date,pension:(fl.pension||{}).date,short:(ex.short||{}).date,div:(ex.div||{}).date,
           has:Object.keys(sm).length+Object.keys(pm).length+Object.keys(shm).length+Object.keys(dm).length>0}},a[4],a[5]),a[6]); });
}
/* 업종 순환 칸 (2026-12-24) — feeds/breadth 의 업종 20일·60일 중앙값을 전체 업종 중앙값과 비교: 0 주도 · 1 약해지는 중 · 2 바닥 탈출 · 3 소외 */
var RQ=[['주도','#e5384d'],['약해지는 중','#d4a017'],['바닥 탈출','#10b981'],['소외','#3b82f6']];
function joinRot(D,B){ if(!D)return D; var R=B&&B.rot; if(!R||!R.mem||!R.inds)return D;
  var cur=R.inds.map(function(x){ return x.pts[x.pts.length-1]; }), ok=cur.filter(function(p){return p[0]!=null&&p[1]!=null;});
  if(!ok.length)return D; var md=function(a){ a=a.slice().sort(function(x,y){return x-y;}); return a[Math.floor(a.length/2)]; };
  var m0=md(ok.map(function(p){return p[0];})), m1=md(ok.map(function(p){return p[1];}));
  var q=cur.map(function(p){ if(p[0]==null||p[1]==null)return null; var x=p[1]>=m1, y=p[0]>=m0; return x&&y?0:x?1:y?2:3; });
  var set=function(r){ var i=R.mem[r.c]; if(i==null)return; r.rq=q[i]; r.indn=R.inds[i].n; };
  D.rows.forEach(set); if(D.prev)Object.keys(D.prev.rows).forEach(function(c){ var p=D.prev.rows[c]; if(p&&!p.c)p.c=c; set(p); });
  D.rot=true; return D; }
function trendOf(r){ return r.ref.filter(function(t){return /추세|횡보/.test(t);})[0]||''; }
function flowOf(r){ return r.ref.filter(function(t){return /외국인·기관/.test(t);})[0]||''; }
function surge(r){ return r.sr!=null&&r.s5!=null&&r.sr>=3&&r.sr>=r.s5*2; }
function pass(r,f){
  if(f.q){ var q=f.q.toLowerCase(); if(String(r.n).toLowerCase().indexOf(q)<0&&r.c.toLowerCase().indexOf(q)<0)return false; }
  if(f.mk&&String(r.mk).toUpperCase().indexOf(f.mk)<0)return false;
  if(f.views&&f.views.length&&f.views.indexOf(r.view)<0)return false;
  var v;
  if((v=num(f.score))!=null&&!(r.total>=v))return false;
  if((v=num(f.tv))!=null&&!(r.tv>=v))return false;
  if((v=num(f.dmin))!=null&&!(r.day>=v))return false;
  if((v=num(f.dmax))!=null&&!(r.day<=v))return false;
  if((v=num(f.vol))!=null&&!(r.vol<=v))return false;
  if((v=num(f.hi))!=null&&!(r.hi>=v))return false;
  if((v=num(f.hiMax))!=null&&!(r.hi<=v))return false;
  if(f.prof&&!(r.per>0))return false;
  if((v=num(f.pmin))!=null&&!(r.per!=null&&r.per>=v))return false;
  if((v=num(f.pmax))!=null&&!(r.per!=null&&r.per>0&&r.per<=v))return false;
  if(f.trend&&trendOf(r)!==f.trend)return false;
  if(f.flow&&flowOf(r)!==f.flow)return false;
  if(!techPass(r,f))return false;
  if(S.mkt==='US'){
    if((v=num(f.mom))!=null&&!(r.mom!=null&&r.mom>=v))return false;
    if(f.ind&&String(r.ind).indexOf(f.ind)<0)return false;
    return true; }
  if(f.fb&&!(r.fn>0))return false;
  if(f.ib&&!(r.in_>0))return false;
  if(f.pb&&!(r.pn>0))return false;
  if((v=num(f.smax))!=null&&!(r.sr!=null&&r.sr<=v))return false;
  if(f.ssurge&&!surge(r))return false;
  if((v=num(f.div))!=null&&!(r.dy!=null&&r.dy>=v))return false;
  return true;
}
function rng(x,lo,hi){ var a=num(lo), b=num(hi); if(a==null&&b==null)return true; if(x==null)return false; return (a==null||x>=a)&&(b==null||x<=b); }
function side(d,w){ if(!w)return true; if(d==null)return false; return w==='up'?d>0:d<0; }
function techPass(r,f){ var v;
  if(!rng(r.r5,f.r5min,f.r5max)||!rng(r.r20,f.r20min,f.r20max)||!rng(r.r60,f.r60min,f.r60max))return false;
  if((v=num(f.vrmin))!=null&&!(r.vr!=null&&r.vr>=v))return false;
  if(!side(r.d20,f.ma20)||!side(r.d60,f.ma60)||!side(r.d120,f.ma120))return false;
  if(f.al&&r.al!==1)return false;
  if(f.cx==='g'&&!(r.cx>0))return false;
  if(f.cx==='d'&&!(r.cx<0))return false;
  if(!rng(r.rsi,f.rsimin,f.rsimax))return false;
  if((v=num(f.mcmin))!=null&&!(r.mc!=null&&r.mc>=v))return false;
  if((v=num(f.frmin))!=null&&!(r.fr!=null&&r.fr>=v))return false;
  if((v=num(f.pt))!=null&&!(r.pt!=null&&(r.pt&v)))return false;
  if((v=num(f.upmin))!=null&&!(r.up!=null&&r.up>=v))return false;
  if((v=num(f.rcmin))!=null&&!(r.rc!=null&&r.rc>=v))return false;
  if((v=num(f.rsmin))!=null&&!(r.rs!=null&&r.rs>=v))return false;
  if(f.rq!==''&&f.rq!=null&&!(r.rq!=null&&String(r.rq)===String(f.rq)))return false;
  return true; }
function bigOnly(f){ return S.mkt==='KR'&&(f.fb||f.ib||f.pb||num(f.smax)!=null||f.ssurge||num(f.div)!=null); }
var COLS={
 KR:[['n','종목','l'],['sp','60일 차트'],['total','점수'],['day','등락'],['r5','5일'],['r20','20일'],['r60','60일'],['rs','상대강도'],['rq','업종 칸','l'],['tv','거래대금'],['vr','거래량'],['rsi','RSI'],['mc','시총'],['pt','차트 모양','l'],['up','목표가 여력'],['rc','증권사 의견'],['vol','변동성'],['hi','고점 대비'],['per','PER'],['trend','추세','l'],['fn','외국인'],['in_','기관'],['pn','연기금'],['sr','공매도'],['dy','배당']],
 US:[['n','종목','l'],['sp','60일 차트'],['total','점수'],['day','등락'],['px','현재가'],['r5','5일'],['r20','20일'],['r60','60일'],['rs','상대강도'],['rq','업종 칸','l'],['tv','거래대금'],['vr','거래량'],['rsi','RSI'],['mc','시총'],['pt','차트 모양','l'],['up','목표가 여력'],['rc','증권사 의견'],['vol','변동성'],['hi','고점 대비'],['per','PER'],['mom','1년'],['trend','추세','l'],['ind','업종','l']]};
var SPA='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function sparkSvg(s){ if(!s||s.length<2)return '<span style="color:var(--faint)">—</span>';
  var W=72,H=20,n=s.length, pts=[];
  for(var i=0;i<n;i++){ var v=SPA.indexOf(s[i]); if(v<0)v=0; pts.push((i*(W-2)/(n-1)+1).toFixed(1)+','+(H-1-v*(H-2)/63).toFixed(1)); }
  var up=SPA.indexOf(s[n-1])>=SPA.indexOf(s[0]), c=up?'#e5384d':'#3b82f6';
  return '<svg width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'" style="vertical-align:middle;display:block"><polyline fill="none" stroke="'+c+'" stroke-width="1.3" stroke-linejoin="round" points="'+pts.join(' ')+'"/></svg>'; }
function mcTxt(v){ if(v==null)return '—'; if(S.mkt==='US')return v>=1000000?'$'+(v/1000000).toFixed(2)+'T':v>=1000?'$'+(v/1000).toFixed(1)+'B':'$'+Math.round(v)+'M'; return v>=10000?(v/10000).toFixed(1)+'조':Math.round(v).toLocaleString()+'억'; }
function sortVal(r,k){ if(k==='rq')return r.rq==null?null:-r.rq; if(k==='trend')return trendOf(r); if(k==='sp')return r.r60; if(k==='pt')return r.pt||null; if(k==='n')return r.n; return r[k]; }
function pct(v,d){ return v==null||!isFinite(v)?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'">'+(v>0?'+':'')+(+v).toFixed(d==null?2:d)+'%</span>'; }
function eok(v){ return v==null?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'">'+(v>0?'+':'')+(Math.abs(v)>=10?Math.round(v):(+v).toFixed(1)).toLocaleString()+'</span>'; }
function tvTxt(v){ if(v==null)return '—'; if(S.mkt==='US')return v>=1000?'$'+(v/1000).toFixed(1)+'B':'$'+Math.round(v)+'M'; return v>=10000?(v/10000).toFixed(1)+'조':Math.round(v).toLocaleString()+'억'; }
function viewBadge(v){ var c=v==='추천'?'#2ebd85':v==='매수 금지'?'#e5384d':'var(--faint)'; return '<span style="font-size:10.5px;font-weight:800;color:'+c+'">'+esc(v||'')+'</span>'; }
function cell(r,k){
  switch(k){
   case 'n': var on=typeof watchHas==='function'&&watchHas(r.c);
     return '<button class="scrw" data-c="'+esc(r.c)+'" data-n="'+esc(r.n)+'" title="관심종목" style="background:none;border:0;cursor:pointer;color:'+(on?'var(--gold)':'var(--faint)')+';font-size:14px;padding:0 4px 0 0">'+(on?'★':'☆')+'</button><button class="scrcmp" data-c="'+esc(r.c)+'" title="종목 비교에 담기" style="background:none;border:0;cursor:pointer;color:var(--faint);font-size:12px;padding:0 4px 0 0">⚖</button>'+esc(r.n)+(S.newSet&&S.newSet[r.c]?' <span title="전 거래일엔 이 조건에 없던 종목" style="font-size:10px;font-weight:800;color:#fff;background:#e5384d;border-radius:4px;padding:0 4px">NEW</span>':'')+' <small style="color:var(--faint)">'+esc(S.mkt==='US'?r.c:String(r.mk).replace('KOSPI','코스피').replace('KOSDAQ','코스닥'))+'</small>';
   case 'sp': return sparkSvg(r.sp);
   case 'r5': case 'r20': case 'r60': return pct(r[k],1);
   case 'vr': return r.vr==null?'—':(r.vr>=3?'<b style="color:#e5384d">'+r.vr.toFixed(1)+'배</b>':r.vr.toFixed(1)+'배');
   case 'rsi': return r.rsi==null?'—':'<span style="'+(r.rsi>=70?'color:#e5384d;font-weight:700':r.rsi<=30?'color:#3b82f6;font-weight:700':'')+'">'+Math.round(r.rsi)+'</span>';
   case 'mc': return mcTxt(r.mc);
   case 'rq': return r.rq==null?'<span style="color:var(--faint)">—</span>':'<span title="'+esc(r.indn||'')+'" style="font-size:11px;font-weight:800;color:'+RQ[r.rq][1]+'">'+RQ[r.rq][0]+'</span> <small style="color:var(--faint)">'+esc((r.indn||'').slice(0,8))+'</small>';
   case 'rs': return r.rs==null?'—':'<b style="'+(r.rs>=80?'color:#e5384d':r.rs<=20?'color:#3b82f6':'font-weight:600')+'">'+r.rs+'</b>';
   case 'up': return r.up==null?'—':'<span title="평균 목표주가 '+(r.tp||'')+'">'+pct(r.up,0)+'</span>';
   case 'rc': return r.rc==null?'—':'<span style="font-size:11.5px;'+(r.rc>=3.5?'color:#e5384d;font-weight:700':r.rc<2.5?'color:#3b82f6;font-weight:700':'')+'">'+rcTxt(r.rc)+'</span> <small style="color:var(--faint)">'+r.rc.toFixed(1)+'</small>';
   case 'pt': return r.pt?PT.filter(function(p){return r.pt&p[0];}).map(function(p){ return '<span title="'+p[1]+'" style="font-size:11px;margin-right:4px">'+p[2]+' '+p[1]+'</span>'; }).join(''):'<span style="color:var(--faint)">—</span>';
   case 'total': return '<b>'+(r.total==null?'—':r.total)+'</b> '+viewBadge(r.view);
   case 'day': return pct(r.day);
   case 'tv': return tvTxt(r.tv);
   case 'vol': return r.vol==null?'—':'±'+(+r.vol).toFixed(1)+'%';
   case 'hi': return r.hi==null?'—':(+r.hi).toFixed(1)+'%';
   case 'per': return r.per>0?(+r.per).toFixed(1)+'배':'<span style="color:var(--faint)">적자</span>';
   case 'trend': return '<span style="font-size:11.5px">'+esc(trendOf(r))+'</span>';
   case 'fn': case 'in_': case 'pn': return eok(r[k]);
   case 'sr': return r.sr==null?'—':(surge(r)?'<b style="color:#e5384d">'+r.sr.toFixed(1)+'%↑</b>':r.sr.toFixed(1)+'%');
   case 'dy': return r.dy==null?'—':r.dy.toFixed(2)+'%';
   case 'px': return r.px==null?'—':'$'+(+r.px).toLocaleString('en-US',{maximumFractionDigits:2});
   case 'mom': return pct(r.mom,0);
   case 'ind': return '<span style="font-size:11px;color:var(--sub)">'+esc(r.ind)+'</span>';
  } return ''; }
function inp(k,ph,w){ var f=cfg(); return '<input class="scri" data-k="'+k+'" type="number" step="any" inputmode="decimal" placeholder="'+ph+'" value="'+(f[k]==null?'':esc(String(f[k])))+'" style="width:'+(w||70)+'px">'; }
function sel(k,opts){ var f=cfg(); return '<select class="scrs" data-k="'+k+'">'+opts.map(function(o){ return '<option value="'+esc(o[0])+'"'+(f[k]===o[0]?' selected':'')+'>'+esc(o[1])+'</option>'; }).join('')+'</select>'; }
function chk(k,label){ var f=cfg(); return '<label class="scrc"><input type="checkbox" data-k="'+k+'"'+(f[k]?' checked':'')+'> '+label+'</label>'; }
function row(label,html,tip){ return '<div class="scrrow"><div class="scrl">'+label+(tip?'<small>'+tip+'</small>':'')+'</div><div class="scrv">'+html+'</div></div>'; }
function saved(){ try{ return JSON.parse(localStorage.getItem('aurScr')||'[]')||[]; }catch(e){ return []; } }
function formHTML(D){
  var f=cfg(), US=S.mkt==='US', vs=['추천','중립','매수 금지'];
  var h='<div class="scrgrid">'
   +row('이름·코드','<input class="scrt" data-k="q" placeholder="예: 삼성, 005930" value="'+esc(f.q||'')+'" style="width:160px">')
   +row('시장',sel('mk',US?[['','전체'],['NASDAQ','나스닥'],['NYSE','뉴욕'],['AMEX','아멕스']]:[['','전체'],['KOSPI','코스피'],['KOSDAQ','코스닥']]))
   +row('종합 의견',vs.map(function(v){ return '<label class="scrc"><input type="checkbox" class="scrv-c" value="'+v+'"'+((f.views||[]).indexOf(v)>-1?' checked':'')+'> '+v+'</label>'; }).join(''))
   +row('추천 점수',inp('score','최소')+' 점 이상','0~100')
   +row('거래대금',inp('tv','최소')+(US?' 백만 달러 이상':' 억원 이상'),'최근 20일 하루 평균')
   +row('오늘 등락',inp('dmin','최소')+' ~ '+inp('dmax','최대')+' %')
   +row('하루 변동성',inp('vol','최대')+' % 이하','하루 평균 흔들림(±)')
   +row('52주 고점 대비',inp('hi','예: -10')+' % 이상 '+'<span style="color:var(--faint)">또는</span> '+inp('hiMax','예: -40')+' % 이하','0 = 신고가')
   +row('PER',inp('pmin','최소')+' ~ '+inp('pmax','최대')+' 배 '+chk('prof','흑자만'))
   +row('추세',sel('trend',[['','전체'],['상승 추세','상승 추세'],['횡보','횡보'],['하락 추세','하락 추세']]))
   +row('외국인·기관',sel('flow',[['','전체'],['외국인·기관 동반 순매수','동반 순매수'],['외국인·기관 엇갈림','엇갈림'],['외국인·기관 동반 순매도','동반 순매도']]),'최근 흐름');
  var T=D&&D.tech, cur=US?' 백만 달러 이상':' 억원 이상';
  h+='<div class="scrbig"><div style="font-size:11.5px;color:var(--sub);margin-bottom:6px"><b>차트·기술 지표</b>'
    +(T?' <span style="color:var(--faint)">('+_d(D.techDate)+' 장 마감 기준)</span>':' <span style="color:var(--gold)">— 오늘 장 마감 채점부터 전 종목에 값이 채워져요</span>')+'</div>'
    +row('기간 수익률',['5','20','60'].map(function(n){ return '<span style="white-space:nowrap;margin-right:10px">'+n+'일 '+inp('r'+n+'min','최소',58)+' ~ '+inp('r'+n+'max','최대',58)+' %</span>'; }).join(''),'오늘 종가 기준')
    +row('거래량 급증',inp('vrmin','예: 3')+' 배 이상','오늘 거래량 ÷ 20일 평균')
    +row('이동평균선',sel('ma20',[['','20일선 무관'],['up','20일선 위'],['dn','20일선 아래']])+' '+sel('ma60',[['','60일선 무관'],['up','60일선 위'],['dn','60일선 아래']])+' '+sel('ma120',[['','120일선 무관'],['up','120일선 위'],['dn','120일선 아래']])+'<br>'+chk('al','정배열만 (주가 > 20 > 60 > 120일선)'))
    +row('골든·데드크로스',sel('cx',[['','무관'],['g','골든크로스 (5일 안)'],['d','데드크로스 (5일 안)']]),'20일선이 60일선을 뚫은 날')
    +row('상대강도',inp('rsmin','예: 80')+' 점 이상','최근 3·6개월 수익률을 전체 종목과 비교한 1~99점 · 80 이상 = 상위 20%')
    +row('업종 순환 칸',sel('rq',[['','무관']].concat(RQ.map(function(x,i){ return [String(i),x[0]]; }))),'시장 › 🔄 업종 순환의 네 칸 · 그 칸에 있는 업종의 종목만')
    +row('RSI',inp('rsimin','최소')+' ~ '+inp('rsimax','최대'),'30 이하 과매도 · 70 이상 과열')
    +row('차트 모양',sel('pt',[['','무관']].concat(PT.map(function(p){ return [String(p[0]),p[2]+' '+p[1]]; }))),'<a href="#" class="scrpthelp" style="color:var(--gold)">모양 설명</a>')
    +'<div class="scrpth" style="display:none;font-size:11.5px;color:var(--sub);line-height:1.7;margin:0 0 8px;padding:8px 10px;border:1px dashed var(--line);border-radius:8px">'
      +'📦 <b>박스권 돌파</b>: 20일 동안 12% 안에서 오르내리다 오늘 그 위로 마감 + 거래량 1.5배 이상<br>'
      +'🪜 <b>눌림목</b>: 20일선이 오르는 60일선 위에 있고, 5일 전보다 내려 20일선 −3%~+2% 근처<br>'
      +'🏔️ <b>신고가 첫 진입</b>: 52주 고점의 1% 안으로 들어옴, 직전 20일은 고점에서 3% 넘게 떨어져 있었음<br>'
      +'⤴️ <b>갭 상승 유지</b>: 어제 고가보다 2% 이상 높게 시작해, 양봉으로 어제 고가 위에서 마감<br>'
      +'🕯️ <b>장대 양봉</b>: 시가 대비 +5% 이상 양봉 + 거래량 2배 이상</div>'
    +row('증권사 목표주가',inp('upmin','예: 20')+' % 이상 여력 '+sel('rcmin',[['','의견 무관'],['3.5','매수 이상'],['4.5','적극 매수만']]),'평균 목표가 ÷ 현재가 · 의견 5점 만점')
    +row('시가총액',inp('mcmin','최소',90)+cur)
    +(US?'':row('외국인 지분율',inp('frmin','최소')+' % 이상'))
    +row('새로 들어온 종목',chk('onlyNew','NEW 만 보기'),D&&D.prev?_d(D.prev.date)+'엔 이 조건에 없던 종목':'전 거래일 자료가 쌓이면 표시')
    +'</div>';
  if(US) h+=row('1년 상승률',inp('mom','최소')+' % 이상')+row('업종','<input class="scrt" data-k="ind" placeholder="예: 반도체" value="'+esc(f.ind||'')+'" style="width:140px">');
  else { var B=D&&D.big||{};
    h+='<div class="scrbig"><div style="font-size:11.5px;color:var(--sub);margin-bottom:6px">아래 조건은 <b>시가총액 상위 종목</b>만 값이 있어요. 하나라도 켜면 그 종목들 안에서만 찾습니다.'
      +(B.has?' <span style="color:var(--faint)">(외국인·기관 '+_d(B.smart)+' · 연기금 '+_d(B.pension)+' · 공매도 '+_d(B.short)+' · 배당 '+_d(B.div)+' 기준)</span>':' <span style="color:var(--gold)">— 종목별 값은 다음 자동 갱신부터 채워져요</span>')+'</div>'
      +row('순매수 (전 거래일)',chk('fb','외국인')+chk('ib','기관')+chk('pb','연기금'))
      +row('공매도 비중',inp('smax','최대')+' % 이하 '+chk('ssurge','갑자기 늘어난 종목만'),'직전 5일 평균의 2배↑')
      +row('배당수익률',inp('div','최소')+' % 이상','최근 1년')
      +'</div>'; }
  return h+'</div>'; }
function _d(s){ s=String(s||''); return s.length===8?(+s.slice(4,6))+'/'+(+s.slice(6)):'—'; }
function render(){
  var el=document.getElementById('scrBox'); if(!el)return;
  if(S.busy)return; var m=S.mkt;
  if(!S.data[m]){ S.busy=true; el.innerHTML='<div style="color:var(--faint);font-size:12px;padding:10px 0">종목 자료 불러오는 중…</div>';
    load(m).then(function(){ S.busy=false; render(); }); return; }
  var D=S.data[m], f=cfg(), sv=saved().filter(function(x){return x.mkt===m;});
  var dd=document.getElementById('scrDate'); if(dd)dd.textContent=(D.upd||_d(D.date))+' 장 마감 기준 · '+D.rows.length.toLocaleString()+'종목';
  var top=(typeof _xTog==='function'?_xTog('scrmk',m,[['KR','🇰🇷 국내'],['US','🇺🇸 미국']]):'')
   +'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">'+PRESETS[m].map(function(p,i){ return '<button class="scfil scrp" data-i="'+i+'">'+esc(p[0])+'</button>'; }).join('')
   +sv.map(function(x,i){ return '<span class="scfil" style="display:inline-flex;gap:6px;align-items:center;border-color:var(--gold)"><a class="scrsv" data-i="'+i+'" style="cursor:pointer">💾 '+esc(x.name)+'</a><a class="scrdel" data-i="'+i+'" title="지우기" style="cursor:pointer;color:var(--faint)">✕</a></span>'; }).join('')+'</div>';
  el.innerHTML=top+'<details class="scrform"'+(S.formOpen!=null?(S.formOpen?' open':''):(window.innerWidth>700?' open':''))+'><summary style="cursor:pointer;font-weight:800;font-size:13px;margin-bottom:8px">조건 '+'<span style="color:var(--faint);font-weight:600;font-size:11.5px">— 바꾸면 바로 걸러져요</span></summary>'+formHTML(D)
   +'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px"><button class="scfil scrreset">처음 조건으로</button><button class="scfil scrsave">💾 이 조건 저장</button><button class="scfil scrcsv">⬇ 결과 엑셀(CSV)</button><button class="scfil scrbt" style="border-color:var(--gold);color:var(--gold);font-weight:800">🧪 이 조건 과거 성과</button><button class="scfil scrbtc">🧪 조건끼리 비교</button></div></details>'
   +'<div id="scrBt"></div><div id="scrRes" style="margin-top:12px"></div>';
  bind(el); renderRes();
  var dt=el.querySelector('.scrform'); if(dt)dt.ontoggle=function(){ S.formOpen=dt.open; };
}
function filtered(){ var D=S.data[S.mkt], f=cfg(), big=bigOnly(f);
  var out=D.rows.filter(function(r){ return (!big||r.big)&&pass(r,f); }), k=S.sort, d=S.dir;
  S.newSet=null;
  if(D.prev){ S.newSet={}; var P=D.prev.rows, fp=f;
    if(D.prevNoCons==null){ D.prevNoCons=!Object.keys(P).some(function(c){ return P[c]&&(P[c].up!=null||P[c].rc!=null); }); }
    if(D.prevNoCons)fp=Object.assign({},f,{upmin:'',rcmin:''}); // 전 거래일 자료에 목표주가가 없으면 그 조건은 빼고 비교 (안 그러면 전부 NEW)
    out.forEach(function(r){ var p=P[r.c]; if(p&&!((!big||p.big)&&pass(p,fp)))S.newSet[r.c]=1; }); }
  if(f.onlyNew)out=out.filter(function(r){ return S.newSet&&S.newSet[r.c]; });
  out.sort(function(a,b){ var x=sortVal(a,k), y=sortVal(b,k); if(x==null&&y==null)return 0; if(x==null)return 1; if(y==null)return -1; return (typeof x==='string'?x.localeCompare(y):x-y)*d; });
  return out; }
function renderRes(){
  var box=document.getElementById('scrRes'); if(!box)return;
  var out=filtered(), cols=COLS[S.mkt].filter(function(c){ return S.mkt==='US'||!/^(fn|in_|pn|sr|dy)$/.test(c[0])||S.data.KR.big.has; });
  var shown=out.slice(0,S.limit);
  box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-size:12.5px"><b>'+out.length.toLocaleString()+'종목</b>'
    +(S.newSet?' <span style="font-size:11px;color:var(--sub)">· NEW '+Object.keys(S.newSet).length+'</span>':'')+'<span style="color:var(--faint);font-size:11px;margin-left:auto">열 제목을 누르면 정렬 · 종목을 누르면 종목 화면'+(S.mkt==='KR'?' · 외국인·기관·연기금 단위 억원':'')+'</span></div>'
    +(out.length?selBar()+'<div style="overflow-x:auto"><table class="scrtab"><thead><tr><th><input type="checkbox" class="scrall" title="보이는 종목 모두 선택"'+(shown.length&&shown.every(function(r){return S.sel[r.c];})?' checked':'')+'></th><th>#</th>'+cols.map(function(c){ var on=S.sort===c[0];
        return '<th class="'+(c[2]||'')+' scrh" data-k="'+c[0]+'" style="cursor:pointer;white-space:nowrap'+(on?';color:var(--gold)':'')+'">'+c[1]+(on?(S.dir<0?' ▼':' ▲'):'')+'</th>'; }).join('')+'</tr></thead><tbody>'
      +shown.map(function(r,i){ return '<tr data-code="'+esc(r.c)+'" style="cursor:pointer"><td class="scrselc"><input type="checkbox" class="scrsel" data-c="'+esc(r.c)+'"'+(S.sel[r.c]?' checked':'')+'></td><td style="color:var(--faint)">'+(i+1)+'</td>'+cols.map(function(c){ return '<td class="'+(c[2]||'')+'" style="white-space:nowrap">'+cell(r,c[0])+'</td>'; }).join('')+'</tr>'; }).join('')
      +'</tbody></table></div>'+(out.length>shown.length?'<div style="text-align:center;margin-top:10px"><button class="scfil scrmore">'+(out.length-shown.length).toLocaleString()+'종목 더 보기</button></div>':'')
     :'<div style="color:var(--faint);font-size:12.5px;padding:14px 0">조건에 맞는 종목이 없어요. 조건을 조금 넓혀 보세요.</div>');
  box.querySelectorAll('.scrh').forEach(function(th){ th.onclick=function(){ var k=th.dataset.k; if(S.sort===k)S.dir=-S.dir; else { S.sort=k; S.dir=(k==='n'||k==='trend'||k==='ind'||k==='vol'||k==='per')?1:-1; } renderRes(); }; });
  box.querySelectorAll('.scrw').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); if(typeof watchToggle==='function'){ watchToggle(b.dataset.c,b.dataset.n); renderRes(); } }; });
  box.querySelectorAll('.scrcmp').forEach(function(b){ b.onclick=function(e){ e.stopPropagation(); var r=S.data[S.mkt].rows.find(function(x){return x.c===b.dataset.c;}); if(r&&typeof cmpAdd==='function')cmpAdd({c:r.c,n:r.n,mk:r.mk,us:S.mkt==='US'}); }; });
  box.querySelectorAll('tr[data-code]').forEach(function(tr){ tr.onclick=function(){ var c=tr.dataset.code;
    if(S.mkt==='US'){ var r=S.data.US.rows.find(function(x){return x.c===c;})||{}; openStock(c,{n:r.n,mk:r.mk}); } else openStock(c); }; });
  var mo=box.querySelector('.scrmore'); if(mo)mo.onclick=function(){ S.limit+=100; renderRes(); };
  box.querySelectorAll('.scrselc').forEach(function(td){ td.onclick=function(e){ e.stopPropagation(); }; });
  box.querySelectorAll('.scrsel').forEach(function(x){ x.onchange=function(){ if(x.checked)S.sel[x.dataset.c]=1; else delete S.sel[x.dataset.c]; renderRes(); }; });
  var all=box.querySelector('.scrall'); if(all)all.onchange=function(){ shown.forEach(function(r){ if(all.checked)S.sel[r.c]=1; else delete S.sel[r.c]; }); renderRes(); };
  var rowsOf=function(){ return S.data[S.mkt].rows.filter(function(r){ return S.sel[r.c]; }); };
  var bw=box.querySelector('.scrselw'); if(bw)bw.onclick=function(){ var add=0;
    rowsOf().forEach(function(r){ if(typeof watchHas==='function'&&!watchHas(r.c)&&typeof watchToggle==='function'){ watchToggle(r.c,r.n); add++; } });
    if(typeof toast==='function')toast(add?'관심종목에 '+add+'개 담았어요':'이미 모두 관심종목에 있어요'); S.sel={}; renderRes(); };
  var bc=box.querySelector('.scrselc2'); if(bc)bc.onclick=function(){ var rs=rowsOf();
    if(rs.length>4&&typeof toast==='function')toast('종목 비교는 4개까지라 앞의 4개만 담아요');
    rs.slice(0,4).forEach(function(r){ if(typeof cmpAdd==='function')cmpAdd({c:r.c,n:r.n,mk:r.mk,us:S.mkt==='US'}); }); S.sel={}; renderRes(); };
  var bx=box.querySelector('.scrselx'); if(bx)bx.onclick=function(){ S.sel={}; renderRes(); };
}
function selBar(){ var n=Object.keys(S.sel).length; if(!n)return '';
  return '<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:0 0 8px;padding:8px 10px;border:1px solid var(--gold);border-radius:8px;font-size:12.5px"><b>선택 '+n+'개</b>'
    +'<button class="scfil scrselw">☆ 관심종목에 담기</button><button class="scfil scrselc2">⚖ 종목 비교에 담기 (최대 4)</button><button class="scfil scrselx">선택 해제</button></div>'; }
var _t=null; function later(){ clearTimeout(_t); _t=setTimeout(function(){ S.limit=100; renderRes(); },250); }
function bind(el){
  var f=cfg();
  el.querySelectorAll('.scrmk').forEach(function(b){ b.onclick=function(){ if(S.mkt===b.dataset.s)return; S.mkt=b.dataset.s; S.f=null; S.sel={}; S.sort='total'; S.dir=-1; render(); }; });
  el.querySelectorAll('.scri,.scrt').forEach(function(x){ x.oninput=function(){ f[x.dataset.k]=x.value; later(); }; });
  el.querySelectorAll('.scrs').forEach(function(x){ x.onchange=function(){ f[x.dataset.k]=x.value; later(); }; });
  el.querySelectorAll('.scrc input[data-k]').forEach(function(x){ x.onchange=function(){ f[x.dataset.k]=x.checked; later(); }; });
  el.querySelectorAll('.scrv-c').forEach(function(x){ x.onchange=function(){ f.views=[].slice.call(el.querySelectorAll('.scrv-c')).filter(function(y){return y.checked;}).map(function(y){return y.value;}); later(); }; });
  var ph=el.querySelector('.scrpthelp'); if(ph)ph.onclick=function(e){ e.preventDefault(); var b=el.querySelector('.scrpth'); b.style.display=b.style.display==='none'?'':'none'; };
  el.querySelectorAll('.scrp').forEach(function(b){ b.onclick=function(){ S.f=Object.assign(JSON.parse(JSON.stringify(DEF[S.mkt])),PRESETS[S.mkt][+b.dataset.i][1]); S.limit=100; render(); }; });
  var sv=saved().filter(function(x){return x.mkt===S.mkt;});
  el.querySelectorAll('.scrsv').forEach(function(a){ a.onclick=function(){ S.f=JSON.parse(JSON.stringify(sv[+a.dataset.i].f)); render(); }; });
  el.querySelectorAll('.scrdel').forEach(function(a){ a.onclick=function(){ var x=sv[+a.dataset.i]; if(!confirm('"'+x.name+'" 조건을 지울까요?'))return;
    var all=saved().filter(function(y){return !(y.mkt===x.mkt&&y.name===x.name);}); localStorage.setItem('aurScr',JSON.stringify(all)); render(); }; });
  el.querySelector('.scrbt').onclick=function(){ runBt(); };
  el.querySelector('.scrbtc').onclick=function(){ BTC.sel=null; runBtCmp(); };
  el.querySelector('.scrreset').onclick=function(){ S.f=null; render(); };
  el.querySelector('.scrsave').onclick=function(){ var nm=(prompt('저장할 이름 (예: 내 단타 조건)')||'').trim(); if(!nm)return;
    var all=saved().filter(function(y){return !(y.mkt===S.mkt&&y.name===nm);}); all.push({name:nm.slice(0,30),mkt:S.mkt,f:cfg()});
    localStorage.setItem('aurScr',JSON.stringify(all.slice(-20))); if(typeof toast==='function')toast('"'+nm+'" 저장했어요'); render(); };
  el.querySelector('.scrcsv').onclick=function(){ var out=filtered(), cols=COLS[S.mkt].filter(function(c){return c[0]!=='sp';});
    var txt=function(r,k){ var v=k==='trend'?trendOf(r):r[k]; return v==null?'':String(v).replace(/"/g,'""'); };
    var csv='\ufeff코드,'+cols.map(function(c){return c[1];}).join(',')+',의견\n'+out.map(function(r){ return '"'+r.c+'",'+cols.map(function(c){return '"'+txt(r,c[0])+'"';}).join(',')+',"'+(r.view||'')+'"'; }).join('\n');
    var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'})); a.download='조건검색_'+(S.mkt==='US'?'미국':'국내')+'_'+(S.data[S.mkt].date||'')+'.csv'; a.click(); };
}
/* ═══════════ 🧪 조건 백테스트 (2026-12-24 ④) — feeds/scr-bt(-us).json ═══════════ */
var BT={KR:null,US:null};
var BT_OUT={score:'추천 점수',views:'종합 의견',per:'PER',prof:'흑자만',flow:'외국인·기관 흐름',mom:'1년 상승률',ind:'업종',fb:'외국인 순매수',ib:'기관 순매수',pb:'연기금 순매수',smax:'공매도 비중',ssurge:'공매도 급증',div:'배당수익률',frmin:'외국인 지분율',mcmin:'시가총액',upmin:'목표가 여력',rcmin:'증권사 의견',rq:'업종 순환 칸',onlyNew:'NEW 만 보기',q:'이름·코드'};
function btIgnored(f){ var o=[];
  Object.keys(BT_OUT).forEach(function(k){ var v=f[k];
    if(k==='views'){ if(v&&v.length&&v.length<3)o.push(BT_OUT[k]); return; }
    if(v===true||(typeof v==='string'&&v.trim()!=='')||(typeof v==='number'&&isFinite(v)))o.push(BT_OUT[k]); });
  if(num(f.pmin)!=null||num(f.pmax)!=null)o.push('PER');
  return o.filter(function(x,i){return o.indexOf(x)===i;}); }
function btPass(a,f,mk){ var v; // a = [코드번호,날짜번호,거래대금,등락,변동성,고점대비,추세,5일,20일,60일,거래량배수,20선,60선,120선,정배열,크로스,RSI,모양,5일뒤,20일뒤,상대강도]
  if(f.mk&&String(mk).toUpperCase().indexOf(f.mk)<0)return false;
  if((v=num(f.tv))!=null&&!(a[2]>=v))return false;
  if((v=num(f.dmin))!=null&&!(a[3]>=v))return false;
  if((v=num(f.dmax))!=null&&!(a[3]<=v))return false;
  if((v=num(f.vol))!=null&&!(a[4]<=v))return false;
  if((v=num(f.hi))!=null&&!(a[5]>=v))return false;
  if((v=num(f.hiMax))!=null&&!(a[5]<=v))return false;
  if(f.trend&&TR[a[6]]!==f.trend)return false;
  var r={r5:a[7],r20:a[8],r60:a[9],vr:a[10],d20:a[11],d60:a[12],d120:a[13],al:a[14],cx:a[15],rsi:a[16],pt:a[17],rs:a[20]==null?null:a[20],mc:null,fr:null};
  var g=Object.assign({},f,{mcmin:'',frmin:''});
  if(!techPass(r,g))return false;
  return true; }
function stats(xs){ xs=xs.filter(function(v){return v!=null&&isFinite(v);}); if(!xs.length)return null; var s=xs.slice().sort(function(a,b){return a-b;});
  return {n:xs.length,avg:xs.reduce(function(t,v){return t+v;},0)/xs.length,med:s[Math.floor(s.length/2)],win:xs.filter(function(v){return v>0;}).length/xs.length*100,lo:s[Math.floor(s.length*0.1)],hi:s[Math.floor(s.length*0.9)]}; }
function runBt(){
  var box=document.getElementById('scrBt'); if(!box)return; var m=S.mkt, f=cfg();
  box.innerHTML='<div class="scrbig" style="margin-top:12px;font-size:12px;color:var(--faint)">과거 표본 불러오는 중…</div>';
  var J=window._loadJ||function(u){return fetch(u,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});};
  (BT[m]?Promise.resolve(BT[m]):J(m==='US'?'feeds/scr-bt-us.json':'feeds/scr-bt.json').then(function(j){ BT[m]=j; return j; })).then(function(B){
    if(!B||!B.rows||!B.rows.length){ box.innerHTML='<div class="scrbig" style="margin-top:12px;font-size:12.5px">🧪 과거 표본이 아직 없어요. <b>오늘 장 마감 채점('+(m==='US'?'내일 07:00':'16:40')+')</b> 뒤부터 바로 쓸 수 있어요.</div>'; return; }
    var mkOf={}; (S.data[m]&&S.data[m].rows||[]).forEach(function(r){ mkOf[r.c]=r.mk; });
    var hit=[], all5=[], all20=[];
    B.rows.forEach(function(a){ all5.push(a[18]); all20.push(a[19]); if(btPass(a,f,mkOf[B.codes[a[0]]]||''))hit.push(a); });
    var h5=stats(hit.map(function(a){return a[18];})), h20=stats(hit.map(function(a){return a[19];})), b5=stats(all5), b20=stats(all20);
    var ign=btIgnored(f), d0=B.dates[0], d1=B.dates[B.dates.length-1], codes={}; hit.forEach(function(a){ codes[a[0]]=1; });
    var nm={}; (S.data[m]&&S.data[m].rows||[]).forEach(function(r){ nm[r.c]=r.n; });
    var P=function(v,d){ return v==null?'—':pct(v,d==null?1:d); };
    var cell=function(t,h,b){ return '<div class="met"><div class="k">'+t+'</div><div class="v">'+(h?P(h.avg):'—')+'</div><div class="s">'+(h?'중앙값 '+P(h.med)+' · 오른 비율 '+h.win.toFixed(0)+'%<br>기준(전체 평균) '+P(b&&b.avg)+' → '+(h&&b?'<b>'+(h.avg-b.avg>=0?'+':'')+(h.avg-b.avg).toFixed(1)+'%p</b>':'—'):'')+'</div></div>'; };
    var recent=hit.slice().sort(function(x,y){return y[1]-x[1];}).slice(0,12);
    box.innerHTML='<div class="scrbig" style="margin-top:12px"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px"><b style="font-size:13px">🧪 이 조건 과거 성과</b><span style="font-size:11px;color:var(--faint)">'+_d(B.dates[0])+' ~ '+_d(d1)+' · 5거래일마다 한 번씩 조건을 대 봤을 때 · 거래대금 '+(m==='US'?'500만 달러':'10억')+' 이상 시점만</span></div>'
      +(hit.length?'<div class="metrics" style="margin-bottom:8px">'
        +'<div class="met"><div class="k">조건에 맞은 횟수</div><div class="v">'+hit.length.toLocaleString()+'번</div><div class="s">'+Object.keys(codes).length+'종목 · 전체 표본 '+B.rows.length.toLocaleString()+'번</div></div>'
        +cell('5거래일 뒤 평균',h5,b5)+cell('20거래일 뒤 평균',h20,b20)
        +'<div class="met"><div class="k">20일 뒤 범위</div><div class="v" style="font-size:15px">'+(h20?P(h20.lo,0)+' ~ '+P(h20.hi,0):'—')+'</div><div class="s">아래 10% ~ 위 10%</div></div></div>'
        +(hit.length<30?'<div style="font-size:12px;color:#e5384d;margin-bottom:6px">⚠️ 맞은 횟수가 '+hit.length+'번뿐이라 우연일 수 있어요. 조건을 조금 넓혀 30번 이상에서 보세요.</div>':'')
        +'<div style="font-size:12px;font-weight:800;margin:6px 0 4px">최근 신호</div><div style="overflow-x:auto"><table class="scrtab"><thead><tr><th class="l">날짜</th><th class="l">종목</th><th>그날 등락</th><th>5일 뒤</th><th>20일 뒤</th></tr></thead><tbody>'
          +recent.map(function(a){ var c=B.codes[a[0]]; return '<tr><td class="l">'+_d(B.dates[a[1]])+'</td><td class="l">'+esc(nm[c]||c)+' <small style="color:var(--faint)">'+esc(c)+'</small></td><td>'+P(a[3],2)+'</td><td>'+P(a[18])+'</td><td>'+P(a[19])+'</td></tr>'; }).join('')+'</tbody></table></div>'
       :'<div style="font-size:12.5px;padding:6px 0">과거 표본에서 이 조건에 맞은 적이 없어요. 조건을 조금 넓혀 보세요.</div>')
      +'<div style="font-size:11.5px;color:var(--sub);margin-top:8px;line-height:1.6">'+(ign.length?'⚪ <b>백테스트에서 빠진 조건</b>: '+ign.join(', ')+' — 과거 시점 값이 없어서 이 계산에는 반영하지 않았어요(차트·거래량·이동평균·RSI·차트 모양·상대강도·등락·고점 대비·변동성·거래대금만 반영).<br>':'')
        +'수수료·세금·체결 차이는 빼지 않았어요. 지난 몇 달이 하락장이면 기준(전체 평균)도 마이너스이니, <b>기준보다 얼마나 나았는지(%p)</b>를 보세요. 52주 고점은 국내는 받아 둔 약 8개월 안에서 계산해요.</div></div>';
  });
}
window.renderScreener=render;
window._scrState=S;
window._scrLoad=load;

/* ═══════════ 🧪 조건끼리 비교 (2026-12-24 ⑦) — 지금 조건·저장한 조건·빠른 조건 2~4개를 같은 과거 표본으로 ═══════════ */
var BTC={sel:null};
function btcOpts(){ var m=S.mkt, o=[{k:'cur',n:'지금 조건',f:cfg()}];
  saved().filter(function(x){return x.mkt===m;}).forEach(function(x,i){ o.push({k:'sv'+i,n:'💾 '+x.name,f:Object.assign(JSON.parse(JSON.stringify(DEF[m])),x.f)}); });
  PRESETS[m].forEach(function(p,i){ o.push({k:'pr'+i,n:p[0],f:Object.assign(JSON.parse(JSON.stringify(DEF[m])),p[1])}); });
  return o; }
function runBtCmp(){
  var box=document.getElementById('scrBt'); if(!box)return; var m=S.mkt, O=btcOpts();
  if(!BTC.sel){ var sv=O.filter(function(o){return o.k.indexOf('sv')===0;}); BTC.sel=['cur'].concat((sv.length?sv:O.filter(function(o){return o.k.indexOf('pr')===0;})).slice(0,3).map(function(o){return o.k;})); }
  box.innerHTML='<div class="scrbig" style="margin-top:12px;font-size:12px;color:var(--faint)">과거 표본 불러오는 중…</div>';
  var J=window._loadJ||function(u){return fetch(u,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});};
  (BT[m]?Promise.resolve(BT[m]):J(m==='US'?'feeds/scr-bt-us.json':'feeds/scr-bt.json').then(function(j){ BT[m]=j; return j; })).then(function(B){
    if(!B||!B.rows||!B.rows.length){ box.innerHTML='<div class="scrbig" style="margin-top:12px;font-size:12.5px">🧪 과거 표본이 아직 없어요. <b>오늘 장 마감 채점('+(m==='US'?'내일 07:00':'16:40')+')</b> 뒤부터 쓸 수 있어요.</div>'; return; }
    var mkOf={}; (S.data[m]&&S.data[m].rows||[]).forEach(function(r){ mkOf[r.c]=r.mk; });
    var b5=stats(B.rows.map(function(a){return a[18];})), b20=stats(B.rows.map(function(a){return a[19];}));
    var picked=O.filter(function(o){ return BTC.sel.indexOf(o.k)>=0; });
    var res=picked.map(function(o){ var hit=B.rows.filter(function(a){ return btPass(a,o.f,mkOf[B.codes[a[0]]]||''); });
      return {o:o,n:hit.length,s5:stats(hit.map(function(a){return a[18];})),s20:stats(hit.map(function(a){return a[19];})),ign:btIgnored(o.f)}; });
    var best=function(get){ var v=res.filter(function(r){return r.n>=30;}).map(get).filter(function(x){return x!=null;}); return v.length>1?Math.max.apply(null,v):null; };
    var b20a=best(function(r){return r.s20&&r.s20.avg;}), b5a=best(function(r){return r.s5&&r.s5.avg;}), bw=best(function(r){return r.s20&&r.s20.win;});
    var P=function(v){ return v==null?'—':pct(v,1); }, crown=function(v,b){ return b!=null&&v!=null&&Math.abs(v-b)<1e-9?' 👑':''; };
    box.innerHTML='<div class="scrbig" style="margin-top:12px"><div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px"><b style="font-size:13px">🧪 조건끼리 비교</b><span style="font-size:11px;color:var(--faint)">'+_d(B.dates[0])+' ~ '+_d(B.dates[B.dates.length-1])+' · 같은 과거 표본 '+B.rows.length.toLocaleString()+'번</span></div>'
      +'<div style="font-size:11.5px;color:var(--sub);margin-bottom:6px">비교할 조건을 2~4개 고르세요.</div><div style="display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;margin-bottom:10px">'
        +O.map(function(o){ var on=BTC.sel.indexOf(o.k)>=0; return '<label style="cursor:pointer;white-space:nowrap"><input type="checkbox" class="btcchk" value="'+o.k+'"'+(on?' checked':'')+(!on&&BTC.sel.length>=4?' disabled':'')+'> '+esc(o.n)+'</label>'; }).join('')+'</div>'
      +(res.length?'<div style="overflow-x:auto"><table class="scrtab"><thead><tr><th class="l">조건</th><th>맞은 횟수</th><th>5일 뒤 평균</th><th>20일 뒤 평균</th><th>20일 중앙값</th><th>20일 오른 비율</th><th>기준보다 (20일)</th><th class="l">빠진 조건</th></tr></thead><tbody>'
        +res.map(function(r){ var a5=r.s5&&r.s5.avg, a20=r.s20&&r.s20.avg, w=r.s20&&r.s20.win;
          return '<tr><td class="l" style="white-space:nowrap"><b>'+esc(r.o.n)+'</b></td><td>'+r.n.toLocaleString()+(r.n<30?' <small style="color:#e5384d">적음</small>':'')+'</td><td>'+P(a5)+crown(a5,b5a)+'</td><td>'+P(a20)+crown(a20,b20a)+'</td><td>'+P(r.s20&&r.s20.med)+'</td><td>'+(w==null?'—':w.toFixed(0)+'%')+crown(w,bw)+'</td>'
            +'<td>'+(a20==null||!b20?'—':'<b class="'+(a20-b20.avg>=0?'up':'down')+'">'+(a20-b20.avg>=0?'+':'')+(a20-b20.avg).toFixed(1)+'%p</b>')+'</td><td class="l" style="font-size:11px;color:var(--faint)">'+esc(r.ign.join(', ')||'없음')+'</td></tr>'; }).join('')
        +'<tr style="color:var(--faint)"><td class="l">기준 (표본 전체 평균)</td><td>'+B.rows.length.toLocaleString()+'</td><td>'+P(b5&&b5.avg)+'</td><td>'+P(b20&&b20.avg)+'</td><td>'+P(b20&&b20.med)+'</td><td>'+(b20?b20.win.toFixed(0)+'%':'—')+'</td><td>0</td><td></td></tr></tbody></table></div>'
       :'<div style="font-size:12.5px;color:var(--faint)">위에서 조건을 골라 주세요.</div>')
      +'<div style="font-size:11.5px;color:var(--sub);margin-top:8px;line-height:1.6">👑 = 맞은 횟수 30번 이상인 조건 중 가장 좋은 값. 빠진 조건(점수·PER·수급·목표주가·업종 순환 칸 등)은 과거 값이 없어 계산에서 뺐어요. 수수료·세금은 빼지 않았어요.</div></div>';
    box.querySelectorAll('.btcchk').forEach(function(x){ x.onchange=function(){ if(x.checked){ if(BTC.sel.length<4)BTC.sel.push(x.value); } else BTC.sel=BTC.sel.filter(function(k){return k!==x.value;}); runBtCmp(); }; });
  }); }
})();
