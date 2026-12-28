/* ═══════════ ⚖️ 종목 비교 · 📝 매매일지 (2026-12-24 사용자 결정: ⑤ + ⑦) ═══════════
 * 비교: 국내·미국 최대 4종목, 일봉은 프록시 /candles (최대 100거래일), 지표는 조건 검색 자료(stock-scores·scr·flow)
 * 일지: 매수 기록(이유·손절·목표) → 현재가로 진행 상황 → 정리 기록(정리가·회고) → 돌아보기 요약
 * 저장: localStorage 'aurCmp' · 'aurJournal' (기기 동기화 대상)                                        */
(function(){
var COLORS=['#8b5cf6','#0ea5e9','#f97316','#10b981'];
function J(u){ return (window._loadJ||function(x){return fetch(x,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).catch(function(){return null;});})(u); }
function E(t){ return typeof esc==='function'?esc(t==null?'':t):String(t==null?'':t); }
function ld(k,d){ try{ var v=JSON.parse(localStorage.getItem(k)||'null'); return v==null?d:v; }catch(e){ return d; } }
function sv(k,v){ localStorage.setItem(k,JSON.stringify(v)); }
function pc(v,d){ return v==null||!isFinite(v)?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'">'+(v>0?'+':'')+(+v).toFixed(d==null?2:d)+'%</span>'; }
function money(v,us){ if(v==null||!isFinite(v))return '—'; return us?'$'+(+v).toLocaleString('en-US',{maximumFractionDigits:2}):Math.round(v).toLocaleString()+'원'; }
function dkey(ms){ var d=new Date(+ms+9*3600e3); return d.toISOString().slice(0,10); }
function today(){ return dkey(Date.now()); }

/* ── 종목 찾기 (국내·미국 목록에서 이름/코드) ── */
var LIST=null;
function list(){ if(LIST)return Promise.resolve(LIST);
  return Promise.all([J('feeds/stock-list.json'),J('feeds/stock-list-us.json')]).then(function(a){
    LIST=[]; (a[0]||[]).forEach(function(x){ LIST.push({c:x[0],n:x[1],mk:x[2],us:false}); }); (a[1]||[]).forEach(function(x){ LIST.push({c:x[0],n:x[1],mk:x[2],us:true}); }); return LIST; }); }
function search(q){ q=(q||'').trim().toLowerCase(); if(!q||!LIST)return [];
  var a=[],b=[]; LIST.forEach(function(x){ var n=String(x.n).toLowerCase(), c=String(x.c).toLowerCase();
    if(n===q||c===q)a.unshift(x); else if(n.indexOf(q)===0||c.indexOf(q)===0)a.push(x); else if(n.indexOf(q)>-1)b.push(x); });
  return a.concat(b).slice(0,8); }
function picker(host,ph,onPick){
  host.innerHTML='<div style="position:relative;display:inline-block"><input class="scrt tlq" placeholder="'+ph+'" style="width:220px" autocomplete="off"><div class="tlsug" style="display:none;position:absolute;z-index:30;top:100%;left:0;min-width:260px;margin-top:4px;background:var(--card,#fff);border:1px solid var(--line);border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);overflow:hidden"></div></div>';
  var inp=host.querySelector('.tlq'), box=host.querySelector('.tlsug'), items=[];
  function close(){ box.style.display='none'; }
  function show(){ items=search(inp.value); if(!items.length){ close(); return; }
    box.innerHTML=items.map(function(x,i){ return '<div class="tlit" data-i="'+i+'" style="padding:8px 12px;cursor:pointer;font-size:12.5px;'+(i?'border-top:1px solid var(--line)':'')+'"><b>'+E(x.n)+'</b> <small style="color:var(--faint)">'+E(x.c)+' · '+(x.us?'미국 ':'')+E(String(x.mk).replace('KOSPI','코스피').replace('KOSDAQ','코스닥'))+'</small></div>'; }).join('');
    box.style.display='';
    box.querySelectorAll('.tlit').forEach(function(d){ d.onmousedown=function(e){ e.preventDefault(); var x=items[+d.dataset.i]; inp.value=''; close(); onPick(x); }; }); }
  inp.oninput=function(){ list().then(show); };
  inp.onfocus=function(){ list().then(show); };
  inp.onblur=function(){ setTimeout(close,150); };
  inp.onkeydown=function(e){ if(e.key==='Enter'&&items[0]){ e.preventDefault(); var x=items[0]; inp.value=''; close(); onPick(x); } if(e.key==='Escape')close(); };
}
function base(x){ return 'mkt='+(x.us?'US':'KR')+'&code='+encodeURIComponent(x.c)+(x.us?'&exch='+(typeof usExch==='function'?usExch(x.mk):'NAS'):''); }
var CC={}; // 일봉 캐시 (페이지 열려 있는 동안)
function candles(x){ var k=(x.us?'US:':'KR:')+x.c; if(CC[k])return CC[k];
  CC[k]=(typeof proxyJson==='function'?proxyJson('/candles?'+base(x)+'&tf=D&limit=260'):Promise.resolve(null)).then(function(j){ return (j&&j.candles||[]).filter(function(r){return r&&+r[4]>0;}); });
  CC[k].then(function(cs){ if(!cs.length)delete CC[k]; }); return CC[k]; }
function quotes(arr){ var kr=arr.filter(function(x){return !x.us;}).map(function(x){return x.c;}), us=arr.filter(function(x){return x.us;}).map(function(x){return x.c;});
  var uniq=function(a){ return a.filter(function(v,i){return a.indexOf(v)===i;}); }, jobs=[];
  if(kr.length&&typeof proxyJson==='function')jobs.push(proxyJson('/quotes?mkt=KR&codes='+uniq(kr).join(',')));
  if(us.length&&typeof proxyJson==='function')jobs.push(proxyJson('/quotes?mkt=US&codes='+uniq(us).join(',')));
  return Promise.all(jobs).then(function(a){ var m={}; a.forEach(function(j){ ((j&&j.quotes)||[]).forEach(function(q){ if(q&&q.px>0)m[q.code]=q; }); }); return m; }).catch(function(){ return {}; }); }

/* ═══════════ ⚖️ 종목 비교 ═══════════ */
var CMP={per:60};
function cmpList(){ return ld('aurCmp',[]).slice(0,4); }
window.cmpAdd=function(x){ var L=cmpList(); if(L.some(function(y){return y.c===x.c&&!!y.us===!!x.us;})){ if(typeof toast==='function')toast('이미 비교에 있어요'); return; }
  if(L.length>=4){ if(typeof toast==='function')toast('비교는 4종목까지예요. 하나를 빼고 담아 주세요'); return; }
  L.push({c:x.c,n:x.n||x.c,mk:x.mk||'',us:!!x.us}); sv('aurCmp',L);
  if(typeof toast==='function')toast('⚖️ "'+(x.n||x.c)+'" 비교에 담았어요 ('+L.length+'/4)');
  var v=document.getElementById('v-cmp'); if(v&&v.classList.contains('on'))renderCmp(); };
function scrRow(x){ var ld2=window._scrLoad; if(!ld2)return Promise.resolve(null);
  return ld2(x.us?'US':'KR').then(function(D){ return D&&D.rows.find(function(r){return r.c===x.c;})||null; }).catch(function(){return null;}); }
function stdev(cs){ var c=cs.map(function(r){return +r[4];}), r=[]; for(var i=Math.max(1,c.length-20);i<c.length;i++)r.push(c[i]/c[i-1]-1);
  if(r.length<5)return null; var m=r.reduce(function(s,x){return s+x;},0)/r.length; return Math.sqrt(r.reduce(function(s,x){return s+(x-m)*(x-m);},0)/r.length)*100; }
function renderCmp(){
  var el=document.getElementById('cmpBox'); if(!el)return;
  var L=cmpList();
  el.innerHTML='<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><span id="cmpPick"></span>'
    +'<span style="font-size:11.5px;color:var(--faint)">이름이나 코드로 찾아 담기 · 국내·미국 섞어도 돼요 · 조건 검색 표의 ⚖ 로도 담을 수 있어요</span></div>'
    +'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">'+L.map(function(x,i){ return '<span class="scfil" style="display:inline-flex;gap:6px;align-items:center;border-color:'+COLORS[i]+'"><i style="width:10px;height:10px;border-radius:50%;background:'+COLORS[i]+';display:inline-block"></i><a class="cmpgo" data-i="'+i+'" style="cursor:pointer">'+E(x.n)+'</a><a class="cmpdel" data-i="'+i+'" title="빼기" style="cursor:pointer;color:var(--faint)">✕</a></span>'; }).join('')
    +(L.length?'<button class="scfil cmpclr">모두 비우기</button>':'')+'</div>'
    +(typeof _xTog==='function'?_xTog('cmpper',String(CMP.per),[['20','1개월'],['60','3개월'],['100','최근 100거래일']]):'')
    +'<div id="cmpChart"></div><div id="cmpTab" style="margin-top:12px"></div>';
  picker(document.getElementById('cmpPick'),'+ 종목 담기 (예: 삼성전자, NVDA)',function(x){ cmpAdd(x); renderCmp(); });
  el.querySelectorAll('.cmpdel').forEach(function(a){ a.onclick=function(){ var L2=cmpList(); L2.splice(+a.dataset.i,1); sv('aurCmp',L2); renderCmp(); }; });
  el.querySelectorAll('.cmpgo').forEach(function(a){ a.onclick=function(){ var x=L[+a.dataset.i]; if(typeof openStock==='function')openStock(x.c,x.us?{n:x.n,mk:x.mk}:undefined); }; });
  var clr=el.querySelector('.cmpclr'); if(clr)clr.onclick=function(){ sv('aurCmp',[]); renderCmp(); };
  el.querySelectorAll('.cmpper').forEach(function(b){ b.onclick=function(){ CMP.per=+b.dataset.s; renderCmp(); }; });
  var ch=document.getElementById('cmpChart');
  if(!L.length){ ch.innerHTML='<div style="color:var(--faint);font-size:12.5px;padding:24px 0;text-align:center">비교할 종목을 2~4개 담아 보세요.<br>같은 날을 0%로 맞춰 누가 더 올랐는지 한 차트에 겹쳐 그려요.</div>'; return; }
  ch.innerHTML='<div style="color:var(--faint);font-size:12px;padding:20px 0">차트 불러오는 중…</div>';
  Promise.all(L.map(function(x){ return Promise.all([candles(x),scrRow(x)]); })).then(function(a){
    if(!document.getElementById('cmpChart'))return;
    drawCmp(L,a.map(function(z){return z[0];}),CMP.per); tableCmp(L,a,CMP.per); });
}
function drawCmp(L,CS,per){
  var ch=document.getElementById('cmpChart');
  // 날짜 맞추기: 각 종목의 최근 per 거래일, 공통 시작일 = 그중 가장 늦은 첫날
  var ser=CS.map(function(cs){ return cs.slice(-per-1).map(function(r){ return [dkey(r[0]),+r[4]]; }); });
  var ok=ser.filter(function(s){return s.length>1;}); if(!ok.length){ ch.innerHTML='<div style="color:var(--faint);font-size:12.5px;padding:20px 0">일봉을 받지 못했어요. 잠시 뒤 다시 열어 주세요.</div>'; return; }
  var start=ok.map(function(s){return s[0][0];}).sort().pop();
  var days={}; ser.forEach(function(s){ s.forEach(function(p){ if(p[0]>=start)days[p[0]]=1; }); }); var D=Object.keys(days).sort(), idx={}; D.forEach(function(d,i){ idx[d]=i; });
  var lines=ser.map(function(s){ s=s.filter(function(p){return p[0]>=start;}); if(s.length<2)return null; var b=s[0][1]; return s.map(function(p){ return [idx[p[0]],(p[1]/b-1)*100,p[0],p[1]]; }); });
  var lo=0,hi=0; lines.forEach(function(l){ (l||[]).forEach(function(p){ lo=Math.min(lo,p[1]); hi=Math.max(hi,p[1]); }); });
  var pad=(hi-lo)*0.08||1; lo-=pad; hi+=pad;
  var W=Math.max(320,ch.clientWidth||700), H=280, L0=46, R0=12, T0=10, B0=26, iw=W-L0-R0, ih=H-T0-B0, nx=Math.max(1,D.length-1);
  var X=function(i){ return L0+i*iw/nx; }, Y=function(v){ return T0+(hi-v)*ih/(hi-lo); };
  var step=Math.pow(10,Math.floor(Math.log10((hi-lo)/4))), ticks=[]; [1,2,5,10].some(function(m){ if((hi-lo)/(step*m)<=6){ step*=m; return true; } });
  for(var t=Math.ceil(lo/step)*step;t<=hi;t+=step)ticks.push(+t.toFixed(6));
  var g='<svg width="'+W+'" height="'+H+'" style="display:block;font-family:inherit">'
    +ticks.map(function(t){ return '<line x1="'+L0+'" x2="'+(W-R0)+'" y1="'+Y(t)+'" y2="'+Y(t)+'" stroke="var(--line)" stroke-width="'+(t===0?1.4:0.6)+'"'+(t===0?'':' stroke-dasharray="3 3"')+'/><text x="'+(L0-6)+'" y="'+(Y(t)+4)+'" text-anchor="end" font-size="10.5" fill="var(--faint)">'+(t>0?'+':'')+(Math.abs(step)<1?t.toFixed(1):Math.round(t))+'%</text>'; }).join('')
    +[0,Math.floor(nx/2),nx].map(function(i,k){ var d=D[i]||''; return '<text x="'+X(i)+'" y="'+(H-8)+'" text-anchor="'+(k===0?'start':k===2?'end':'middle')+'" font-size="10.5" fill="var(--faint)">'+d.slice(5).replace('-','/')+'</text>'; }).join('')
    +lines.map(function(l,i){ return l?'<polyline fill="none" stroke="'+COLORS[i]+'" stroke-width="2" stroke-linejoin="round" points="'+l.map(function(p){return X(p[0]).toFixed(1)+','+Y(p[1]).toFixed(1);}).join(' ')+'"/>':''; }).join('')
    +'<line class="cmpx" x1="0" x2="0" y1="'+T0+'" y2="'+(H-B0)+'" stroke="var(--faint)" stroke-width="0.8" style="display:none"/></svg>'
    +'<div class="cmptip" style="min-height:20px;font-size:12px;margin-top:4px;color:var(--sub)">차트 위에 마우스를 올리거나 눌러 날짜별 수익률을 보세요.</div>';
  ch.innerHTML=g;
  var svg=ch.querySelector('svg'), xl=ch.querySelector('.cmpx'), tip=ch.querySelector('.cmptip');
  function at(ev){ var rc=svg.getBoundingClientRect(), cx=((ev.touches?ev.touches[0].clientX:ev.clientX)-rc.left); var i=Math.round((cx-L0)/iw*nx); i=Math.max(0,Math.min(nx,i));
    xl.setAttribute('x1',X(i)); xl.setAttribute('x2',X(i)); xl.style.display='';
    tip.innerHTML='<b>'+E(D[i])+'</b> · '+lines.map(function(l,k){ if(!l)return ''; var p=null; l.forEach(function(q){ if(q[0]<=i)p=q; }); return p?'<span style="color:'+COLORS[k]+';font-weight:800">'+E(L[k].n)+'</span> '+pc(p[1],1):''; }).filter(Boolean).join(' · '); }
  svg.onmousemove=at; svg.ontouchstart=at; svg.ontouchmove=at;
}
function tableCmp(L,A,per){
  var box=document.getElementById('cmpTab'); if(!box)return;
  var rows=L.map(function(x,i){ var cs=A[i][0]||[], r=A[i][1]||{}, c=cs.map(function(q){return +q[4];}), n=c.length, w=c.slice(-per-1);
    return {x:x,col:COLORS[i],px:n?c[n-1]:null,day:n>1?(c[n-1]/c[n-2]-1)*100:null,ret:w.length>1?(w[w.length-1]/w[0]-1)*100:null,
      dd:w.length?(w[w.length-1]/Math.max.apply(null,w)-1)*100:null,vol:stdev(cs),r:r}; });
  var best=function(k,dir){ var v=rows.map(function(o){return typeof k==='function'?k(o):o[k];}).filter(function(v){return v!=null&&isFinite(v);}); if(v.length<2)return null; return dir>0?Math.max.apply(null,v):Math.min.apply(null,v); };
  var defs=[
    ['현재가',function(o){return money(o.px,o.x.us);}],
    ['오늘',function(o){return pc(o.day);}],
    ['기간 수익률',function(o){return pc(o.ret,1);},function(o){return o.ret;},1],
    ['기간 고점 대비',function(o){return pc(o.dd,1);},function(o){return o.dd;},1],
    ['하루 변동성',function(o){return o.vol==null?'—':'±'+o.vol.toFixed(1)+'%';},function(o){return o.vol;},-1],
    ['추천 점수',function(o){return o.r.total==null?'—':'<b>'+o.r.total+'</b> <small>'+E(o.r.view||'')+'</small>';},function(o){return o.r.total;},1],
    ['상대강도 (1~99)',function(o){return o.r.rs==null?'—':'<b>'+o.r.rs+'</b>';},function(o){return o.r.rs;},1],
    ['PER',function(o){return o.r.per>0?(+o.r.per).toFixed(1)+'배':(o.r.per==null?'—':'적자');}],
    ['RSI',function(o){return o.r.rsi==null?'—':Math.round(o.r.rsi);}],
    ['60일선 대비',function(o){return pc(o.r.d60,1);}],
    ['증권사 목표가 여력',function(o){return o.r.up==null?'—':pc(o.r.up,0);},function(o){return o.r.up;},1],
    ['증권사 의견',function(o){return o.r.rc==null?'—':E((window._rcTxt||String)(o.r.rc))+' <small style="color:var(--faint)">'+o.r.rc.toFixed(1)+'</small>';},function(o){return o.r.rc;},1],
    ['52주 고점 대비',function(o){return o.r.hi==null?'—':(+o.r.hi).toFixed(1)+'%';}],
    ['시가총액',function(o){ var v=o.r.mc; if(v==null)return '—'; return o.x.us?(v>=1e6?'$'+(v/1e6).toFixed(2)+'T':v>=1000?'$'+(v/1000).toFixed(1)+'B':'$'+Math.round(v)+'M'):(v>=10000?(v/10000).toFixed(1)+'조':Math.round(v).toLocaleString()+'억'); }],
    ['추세',function(o){ return E(((o.r.ref||[]).filter(function(t){return /추세|횡보/.test(t);})[0])||'—'); }],
    ['외국인·기관 (억)',function(o){ return o.x.us?'—':(o.r.fn==null?'—':pc0(o.r.fn)+' · '+pc0(o.r.in_)); }]];
  function pc0(v){ return v==null?'—':'<span class="'+(v>0?'up':v<0?'down':'')+'">'+(v>0?'+':'')+(Math.abs(v)>=10?Math.round(v):(+v).toFixed(1))+'</span>'; }
  box.innerHTML='<div style="overflow-x:auto"><table class="scrtab"><thead><tr><th class="l">항목</th>'+rows.map(function(o){ return '<th style="white-space:nowrap;color:'+o.col+'">'+E(o.x.n)+'</th>'; }).join('')+'</tr></thead><tbody>'
    +defs.map(function(d){ var b=d[2]?best(d[2],d[3]):null; return '<tr><td class="l" style="white-space:nowrap;color:var(--sub)">'+d[0]+'</td>'+rows.map(function(o){ var v=d[2]?d[2](o):null, top=b!=null&&v===b;
      return '<td style="white-space:nowrap'+(top?';background:rgba(212,160,23,.13);font-weight:800':'')+'">'+d[1](o)+(top?' 👑':'')+'</td>'; }).join('')+'</tr>'; }).join('')
    +'</tbody></table></div><div style="font-size:11px;color:var(--faint);margin-top:6px">👑 = 그 항목에서 가장 좋은 값(수익률 높음·변동성 낮음 등). 점수·PER·RSI·시총은 최근 장 마감 기준, 차트·가격은 실시간 일봉.</div>';
}

/* ═══════════ 📝 매매일지 ═══════════ */
var JR={edit:null,close:null,form:false,pre:null,q:{}};
function jl(){ return ld('aurJournal',[]); }
function jsave(L){ sv('aurJournal',L); }
window.journalNew=function(x){ JR.form=true; JR.edit=null; JR.pre=x||null; if(typeof showView==='function')showView('jrnl'); else renderJournal(); };
function fld(k,label,val,type,ph,w){ return '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--sub)">'+label+'<input class="scri jf" data-k="'+k+'" type="'+(type||'text')+'"'+(type==='number'?' step="any" inputmode="decimal"':'')+' value="'+E(val==null?'':val)+'" placeholder="'+E(ph||'')+'" style="width:'+(w||120)+'px"></label>'; }
function area(k,label,val,ph){ return '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--sub);flex:1 1 100%">'+label+'<textarea class="scrt jf" data-k="'+k+'" rows="2" placeholder="'+E(ph||'')+'" style="width:100%;resize:none;overflow:hidden;font-family:inherit;line-height:1.5;padding:8px 10px">'+E(val||'')+'</textarea></label>'; }
function grow(t){ t.style.height='auto'; t.style.height=(t.scrollHeight+2)+'px'; }
function formHTML(e){
  return '<div class="scrbig" id="jForm" style="margin-bottom:12px"><div style="font-weight:800;font-size:13px;margin-bottom:8px">'+(JR.edit?'✏️ 기록 고치기':'📝 새 매수 기록')+'</div>'
   +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">'
   +'<div style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--sub)">종목<div id="jfStock" style="font-size:13px;color:var(--text);font-weight:800;min-height:20px">'+(e.n?E(e.n)+' <small style="color:var(--faint)">'+E(e.c)+'</small> <a href="#" class="jfre" style="font-size:11px;color:var(--gold)">바꾸기</a>':'')+'</div><span id="jfPick"'+(e.n?' style="display:none"':'')+'></span></div>'
   +fld('date','매수일',e.date||today(),'date','',140)
   +fld('px','매수가',e.px,'number',e.us?'달러':'원',110)
   +fld('qty','수량 (선택)',e.qty,'number','주',80)
   +fld('stop','손절가',e.stop,'number','이 아래면 판다',110)
   +fld('target','목표가',e.target,'number','여기서 판다',110)
   +'<span id="jfHint" style="font-size:11px;color:var(--faint);padding-bottom:8px"></span></div>'
   +calcHTML()
   +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">'+area('reason','산 이유',e.reason,'예: 박스권 돌파 + 거래량 3배, 외국인·기관 동반 매수 3일째')+area('memo','메모 (선택)',e.memo,'예: 실적 발표 1/28, 그 전에 절반 정리')+'</div>'
   +'<div style="display:flex;gap:6px;margin-top:10px"><button class="scfil jfok" style="border-color:var(--gold);color:var(--gold);font-weight:800">저장</button><button class="scfil jfno">취소</button></div></div>'; }
function closeHTML(e,q){ var px=q&&q.px||'';
  return '<div style="margin-top:8px;padding:10px;border:1px dashed var(--line);border-radius:10px"><div style="font-weight:800;font-size:12.5px;margin-bottom:6px">정리 기록 — '+E(e.n)+'</div><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">'
   +fld('exitDate','정리일',today(),'date','',140)+fld('exitPx','정리가',px?(+px):'','number','',110)+'</div>'
   +'<div style="display:flex;margin-top:8px">'+area('exitNote','돌아보기 (한 줄)','','예: 목표가 도달해서 계획대로 / 손절선 깨졌는데 미루다 더 잃음')+'</div>'
   +'<div style="display:flex;gap:6px;margin-top:8px"><button class="scfil jcok" data-id="'+e.id+'" style="border-color:var(--gold);color:var(--gold);font-weight:800">정리 저장</button><button class="scfil jcno">취소</button></div></div>'; }
/* ── 물타기·불타기 계산 (2026-12-24) — 추가 매수 → 새 평단·본전까지·손절 때 손실 ── */
function addHTML(e,px){ var h=function(k,l,v,w,t){ return '<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--sub)">'+l+'<input class="scri jaf" data-k="'+k+'" type="'+(t||'number')+'" step="any" value="'+E(v==null?'':v)+'" style="width:'+w+'px"></label>'; };
  return '<div class="jaddbox" data-id="'+e.id+'" data-px="'+(px||'')+'" style="margin-top:8px;padding:10px;border:1px dashed var(--line);border-radius:10px"><div style="font-weight:800;font-size:12.5px;margin-bottom:6px">➕ 추가 매수 — '+E(e.n)+' <small style="color:var(--faint);font-weight:600">지금 평단 '+money(e.px,e.us)+(e.qty?' × '+e.qty+'주':'')+'</small></div>'
   +(e.qty?'':'<div style="font-size:11.5px;color:#e5384d;margin-bottom:6px">이 기록엔 수량이 없어서 평단을 계산할 수 없어요. [고치기]로 수량부터 넣어 주세요.</div>')
   +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">'+h('d','매수일',today(),140,'date')+h('ap','추가 매수가',px||'',110)+h('aq','추가 수량','',80)+'</div>'
   +'<div class="jaout" style="font-size:12.5px;margin-top:8px"></div>'
   +'<div style="display:flex;gap:6px;margin-top:8px"><button class="scfil jaok" data-id="'+e.id+'" style="border-color:var(--gold);color:var(--gold);font-weight:800">기록하고 평단 바꾸기</button><button class="scfil jano">취소</button></div></div>'; }
function addCalc(box){ if(!box)return null; var e=jl().find(function(y){return y.id===box.dataset.id;}); if(!e)return null;
  var v=function(k){ var x=box.querySelector('[data-k="'+k+'"]'); return x&&x.value!==''?+x.value:null; }, ap=v('ap'), aq=v('aq'), out=box.querySelector('.jaout'), now=+box.dataset.px||ap;
  if(!(e.qty>0)||!(ap>0)||!(aq>0)){ out.innerHTML='<span style="color:var(--faint)">추가 매수가와 수량을 넣으면 새 평단이 나와요.</span>'; return null; }
  var nq=e.qty+aq, avg=(e.px*e.qty+ap*aq)/nq, kind=ap<e.px?'물타기':'불타기', be=now>0?(avg/now-1)*100:null;
  var lossOld=e.stop>0?(e.stop-e.px)*e.qty:null, lossNew=e.stop>0?(e.stop-avg)*nq:null;
  out.innerHTML='<div style="display:flex;gap:16px;flex-wrap:wrap">'
    +'<div><span style="color:var(--faint);font-size:11.5px">'+kind+' 뒤 평단</span><div style="font-size:16px;font-weight:800">'+money(avg,e.us)+' <small style="font-size:11.5px">('+pc((avg/e.px-1)*100,1)+')</small></div></div>'
    +'<div><span style="color:var(--faint);font-size:11.5px">수량</span><div style="font-size:14px;font-weight:700">'+e.qty+' → '+nq+'주</div></div>'
    +'<div><span style="color:var(--faint);font-size:11.5px">본전까지</span><div style="font-size:14px;font-weight:700">'+(be==null?'—':be<=0?'이미 본전 위':pc(be,1)+' 올라야')+'</div></div>'
    +(lossNew!=null?'<div><span style="color:var(--faint);font-size:11.5px">손절가('+money(e.stop,e.us)+') 때 손익</span><div style="font-size:14px;font-weight:700"><span class="'+(lossOld<0?'down':'up')+'">'+money(lossOld,e.us)+'</span> → <span class="'+(lossNew<0?'down':'up')+'">'+money(lossNew,e.us)+'</span></div></div>':'')+'</div>'
    +(kind==='물타기'&&lossNew!=null&&lossNew<lossOld*1.5?'<div style="font-size:11px;color:#e5384d;margin-top:4px">⚠️ 손절가에 닿으면 손실이 '+((lossNew/lossOld-1)*100).toFixed(0)+'% 커져요. 물타기 전에 손절가를 지킬 건지 먼저 정하세요.</div>':'')
    +(kind==='물타기'&&e.stop>0&&ap<=e.stop?'<div style="font-size:11px;color:#e5384d;margin-top:4px">⚠️ 추가 매수가가 이미 손절가 아래예요. 계획대로라면 정리할 자리예요.</div>':'');
  return {ap:ap,aq:aq,nq:nq,avg:avg}; }
function ret(e,px){ return e.px>0&&px>0?(px/e.px-1)*100:null; }
function held(a,b){ return Math.max(0,Math.round((new Date(b||today())-new Date(a))/864e5)); }
function bar(e,px){ if(!(e.stop>0&&e.target>0&&px>0&&e.target>e.stop))return '';
  var p=Math.max(0,Math.min(100,(px-e.stop)/(e.target-e.stop)*100)), b=Math.max(0,Math.min(100,(e.px-e.stop)/(e.target-e.stop)*100));
  return '<div style="position:relative;height:8px;border-radius:4px;background:linear-gradient(90deg,#3b82f633,#e5384d33);margin:6px 0 2px"><i style="position:absolute;left:'+b+'%;top:-2px;width:2px;height:12px;background:var(--faint)"></i><i style="position:absolute;left:calc('+p+'% - 6px);top:-2px;width:12px;height:12px;border-radius:50%;background:var(--gold);box-shadow:0 0 0 2px var(--card,#fff)"></i></div>'
    +'<div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--faint)"><span>손절 '+money(e.stop,e.us)+' ('+pc(ret(e,e.stop),1)+')</span><span>매수 '+money(e.px,e.us)+'</span><span>목표 '+money(e.target,e.us)+' ('+pc(ret(e,e.target),1)+')</span></div>'; }
function status(e,px){ if(!(px>0))return '';
  if(e.stop>0&&px<=e.stop)return '<span style="font-size:11px;font-weight:800;color:#fff;background:#3b82f6;border-radius:4px;padding:1px 6px">손절선 아래</span>';
  if(e.target>0&&px>=e.target)return '<span style="font-size:11px;font-weight:800;color:#fff;background:#e5384d;border-radius:4px;padding:1px 6px">목표가 도달</span>';
  return ''; }
function kept(e){ // 손절선 지킴 = 손실로 정리한 매매가 손절가 이상에서 나옴 (손절가 미설정이면 판정 안 함)
  if(!(e.stop>0)||!(e.exitPx>0)||!(e.exitPx<e.px))return null; return e.exitPx>=e.stop*0.99; }
function renderJournal(){
  var el=document.getElementById('jrnlBox'); if(!el)return;
  var L=jl(), open=L.filter(function(e){return !(e.exitPx>0);}), done=L.filter(function(e){return e.exitPx>0;}).sort(function(a,b){return String(b.exitDate).localeCompare(String(a.exitDate));});
  var wins=done.filter(function(e){return e.exitPx>e.px;}).length, rs=done.map(function(e){return ret(e,e.exitPx);}).filter(function(v){return v!=null;});
  var avg=rs.length?rs.reduce(function(s,x){return s+x;},0)/rs.length:null, aw=rs.filter(function(v){return v>0;}), al=rs.filter(function(v){return v<=0;});
  var kk=done.map(kept).filter(function(v){return v!=null;}), kOk=kk.filter(Boolean).length;
  var card=function(k,v,s){ return '<div class="met"><div class="k">'+k+'</div><div class="v">'+v+'</div><div class="s">'+(s||'')+'</div></div>'; };
  el.innerHTML='<div class="metrics" style="margin-bottom:12px">'
     +card('진행 중',open.length+'건','<span id="jOpenAvg">현재가 불러오는 중…</span>')
     +card('정리한 매매',done.length+'건',done.length?('승 '+wins+' · 패 '+(done.length-wins)):'아직 없음')
     +card('승률',done.length?Math.round(wins/done.length*100)+'%':'—',done.length?'정리한 매매 기준':'')
     +card('평균 수익률',avg==null?'—':pc(avg,1),aw.length&&al.length?'이길 때 '+pc(aw.reduce(function(s,x){return s+x;},0)/aw.length,1)+' · 질 때 '+pc(al.reduce(function(s,x){return s+x;},0)/al.length,1):'')
     +card('손절선 지킴',kk.length?kOk+'/'+kk.length:'—',kk.length?'손실 매매 중 손절가 근처 이상에서 정리':'손절가 적은 손실 매매가 생기면 계산')+'</div>'
    +(JR.form?formHTML(JR.edit?(L.find(function(e){return e.id===JR.edit;})||{}):Object.assign({},JR.pre||{})):'<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px"><button class="scfil jnew" style="border-color:var(--gold);color:var(--gold);font-weight:800">+ 새 매수 기록</button>'+(L.length?'<button class="scfil jcsv">⬇ 엑셀(CSV)</button>':'')+'</div>')
    +'<div style="font-weight:800;font-size:13px;margin:6px 0">진행 중 '+open.length+'</div><div id="jOpen">'+(open.length?'':'<div style="color:var(--faint);font-size:12.5px;padding:8px 0 14px">살 때 이유·손절가·목표가를 적어 두면, 여기서 지금 어디쯤인지 보여 드려요. 종목 화면의 📝 버튼으로도 바로 쓸 수 있어요.</div>')+'</div>'
    +'<div style="font-weight:800;font-size:13px;margin:16px 0 6px">정리한 매매 '+done.length+' <small style="color:var(--faint);font-weight:600">— 산 이유와 돌아보기를 나란히</small></div>'
    +(done.length?'<div style="overflow-x:auto"><table class="scrtab"><thead><tr><th class="l">종목</th><th>기간</th><th>매수 → 정리</th><th>수익률</th><th>손절선</th><th class="l">산 이유</th><th class="l">돌아보기</th><th></th></tr></thead><tbody>'
      +done.map(function(e){ var k=kept(e); return '<tr><td class="l" style="white-space:nowrap"><b>'+E(e.n)+'</b> <small style="color:var(--faint)">'+E(e.c)+'</small></td><td style="white-space:nowrap">'+E(String(e.date).slice(5))+' ~ '+E(String(e.exitDate).slice(5))+' <small style="color:var(--faint)">'+held(e.date,e.exitDate)+'일</small></td>'
        +'<td style="white-space:nowrap">'+money(e.px,e.us)+' → '+money(e.exitPx,e.us)+'</td><td>'+pc(ret(e,e.exitPx),1)+'</td><td>'+(k==null?'<span style="color:var(--faint)">—</span>':k?'✅ 지킴':'⚠️ 넘김')+'</td>'
        +'<td class="l" style="min-width:180px;white-space:pre-wrap;font-size:12px">'+E(e.reason||'')+'</td><td class="l" style="min-width:180px;white-space:pre-wrap;font-size:12px">'+E(e.exitNote||'')+'</td>'
        +'<td style="white-space:nowrap"><a href="#" class="jreopen" data-id="'+e.id+'" style="font-size:11px;color:var(--faint)">정리 취소</a> · <a href="#" class="jdel" data-id="'+e.id+'" style="font-size:11px;color:var(--faint)">지우기</a></td></tr>'; }).join('')+'</tbody></table></div>'
      :'<div style="color:var(--faint);font-size:12.5px;padding:4px 0">정리 기록이 쌓이면 승률·평균 수익률·손절선을 지켰는지 위에서 계산해요.</div>');
  bindJ(el,L);
  if(JR.form){ var pk=document.getElementById('jfPick'); if(pk)picker(pk,'종목 찾기 (이름·코드)',function(x){ JR.pre=Object.assign({},collect(),{c:x.c,n:x.n,mk:x.mk,us:x.us}); renderJournal(); prefill(x); });
    if(JR.pre&&JR.pre.c&&!JR.pre.px&&!JR.edit)prefill(JR.pre); }
  drawOpen(open);
  if(JR.form)calcBind();
}
/* ── 살 수량 계산기 (2026-12-24 ⑥) — 한 번에 잃어도 되는 돈 ÷ (매수가 − 손절가) ── */
function riskCfg(){ return Object.assign({acct:'',risk:1},ld('aurRisk',{})); }
function calcHTML(){ var c=riskCfg();
  return '<div id="jCalc" style="margin-top:10px;padding:10px;border:1px dashed var(--line);border-radius:10px">'
   +'<div style="font-weight:800;font-size:12.5px;margin-bottom:6px">🧮 살 수량 계산기 <small style="color:var(--faint);font-weight:600">— 손절가에 닿았을 때 잃는 돈을 미리 정해 두고 수량을 거꾸로 계산해요</small></div>'
   +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">'
   +'<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--sub)">계좌 금액<input class="scri jcalc" data-k="acct" type="number" step="any" inputmode="decimal" value="'+E(c.acct)+'" placeholder="원 (미국 종목도 원화)" style="width:150px"></label>'
   +'<label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--sub)">한 번에 감당할 손실<input class="scri jcalc" data-k="risk" type="number" step="0.1" inputmode="decimal" value="'+E(c.risk)+'" style="width:70px"></label><span style="font-size:11.5px;color:var(--sub);padding-bottom:8px">% (보통 0.5~2%)</span>'
   +'<span id="jcStops" style="font-size:11px;color:var(--faint);padding-bottom:8px"></span></div>'
   +'<div id="jcOut" style="font-size:12.5px;margin-top:8px"></div></div>'; }
function fxRate(){ var a=(typeof IDX!=='undefined'&&IDX)||[], u=a.find&&a.find(function(x){return x&&x.nm==='USD/KRW';}); return u&&u.v>0?+u.v:1350; }
function calcRun(){ var o=document.getElementById('jcOut'); if(!o)return; var f=collect(), c=riskCfg(), us=!!(JR.pre&&JR.pre.us);
  var acct=+c.acct, risk=+c.risk, px=+f.px, stop=+f.stop, fx=us?fxRate():1;
  if(!(acct>0)||!(risk>0)){ o.innerHTML='<span style="color:var(--faint)">계좌 금액과 손실 한도를 넣으면 계산해요. 이 값은 이 기기(와 기기 동기화)에만 저장돼요.</span>'; return; }
  if(!(px>0)||!(stop>0)){ o.innerHTML='<span style="color:var(--faint)">매수가와 손절가를 넣으면 살 수량이 나와요. 아래 손절가 제안을 눌러도 돼요.</span>'; return; }
  if(stop>=px){ o.innerHTML='<span style="color:#e5384d">손절가가 매수가보다 낮아야 해요.</span>'; return; }
  var lossWon=acct*risk/100, per=(px-stop)*fx, q=Math.floor(lossWon/per), inv=q*px*fx, pctA=inv/acct*100;
  if(q<1){ o.innerHTML='<span style="color:#e5384d">손절 폭이 커서 1주도 못 사요. 손절가를 올리거나 손실 한도를 늘려 보세요.</span>'; return; }
  var cap=inv>acct; if(cap){ q=Math.floor(acct/(px*fx)); inv=q*px*fx; pctA=inv/acct*100; }
  o.innerHTML='<div style="display:flex;gap:16px;flex-wrap:wrap;align-items:center">'
    +'<div><span style="color:var(--faint);font-size:11.5px">살 수량</span><div style="font-size:18px;font-weight:800">'+q.toLocaleString()+'주</div></div>'
    +'<div><span style="color:var(--faint);font-size:11.5px">투입 금액</span><div style="font-size:14px;font-weight:700">'+Math.round(inv).toLocaleString()+'원 <small style="color:var(--faint)">계좌의 '+pctA.toFixed(1)+'%</small></div></div>'
    +'<div><span style="color:var(--faint);font-size:11.5px">손절 때 손실</span><div style="font-size:14px;font-weight:700" class="down">−'+Math.round(q*per).toLocaleString()+'원 <small style="color:var(--faint)">('+pc(ret({px:px},stop),1)+')</small></div></div>'
    +'<button class="scfil jcfill" style="border-color:var(--gold);color:var(--gold);font-weight:800">이 수량 넣기</button></div>'
    +(cap?'<div style="font-size:11px;color:#e5384d;margin-top:4px">손실 기준으로는 계좌보다 많이 사야 해서, 계좌 금액만큼으로 줄였어요.</div>':'')
    +(pctA>30&&!cap?'<div style="font-size:11px;color:var(--gold);margin-top:4px">⚠️ 한 종목에 계좌의 30% 넘게 들어가요. 손절 폭이 좁아서 수량이 커졌어요.</div>':'')
    +(us?'<div style="font-size:11px;color:var(--faint);margin-top:4px">원달러 '+Math.round(fx).toLocaleString()+'원으로 환산</div>':'');
  var b=o.querySelector('.jcfill'); if(b)b.onclick=function(){ var el=document.querySelector('#jForm .jf[data-k="qty"]'); if(el){ el.value=q; if(typeof toast==='function')toast(q+'주 넣었어요'); } }; }
function calcStops(){ var x=JR.pre, box=document.getElementById('jcStops'); if(!box||!x||!x.c)return;
  candles(x).then(function(cs){ if(!cs||cs.length<20||!document.getElementById('jcStops'))return;
    var c=cs.map(function(r){return +r[4];}), lo=cs.slice(-10).map(function(r){return +r[3];});
    var ma20=c.slice(-20).reduce(function(s,v){return s+v;},0)/20, low10=Math.min.apply(null,lo), rnd=function(v){ return x.us?+v.toFixed(2):Math.round(v); };
    var now=c[c.length-1], opts=[['20일선',rnd(ma20)],['최근 10일 저점',rnd(low10)],['−5%',rnd(now*0.95)]].filter(function(o){ return o[1]<now*0.995; }); // 지금가보다 아래인 것만
    box.innerHTML='손절가 제안: '+opts.map(function(o){ return '<a href="#" class="jcstop" data-v="'+o[1]+'" style="color:var(--gold)">'+o[0]+' '+money(o[1],x.us)+'</a>'; }).join(' · ');
    box.querySelectorAll('.jcstop').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); var el=document.querySelector('#jForm .jf[data-k="stop"]'); if(el){ el.value=a.dataset.v; calcRun(); } }; }); }); }
function calcBind(){ var f=document.getElementById('jForm'); if(!f)return;
  f.querySelectorAll('.jcalc').forEach(function(x){ x.oninput=function(){ var c=riskCfg(); c[x.dataset.k]=x.value; sv('aurRisk',c); calcRun(); }; });
  f.querySelectorAll('.jf[data-k="px"],.jf[data-k="stop"]').forEach(function(x){ x.addEventListener('input',calcRun); });
  calcRun(); calcStops(); }
function collect(){ var o={}; document.querySelectorAll('#jForm .jf').forEach(function(x){ var k=x.dataset.k, v=x.value; o[k]=x.type==='number'?(v===''?null:+v):v; }); return o; }
function prefill(x){ quotes([x]).then(function(m){ var q=m[x.c], el=document.querySelector('#jrnlBox .jf[data-k="px"]'), h=document.getElementById('jfHint');
  if(q&&el&&!el.value){ el.value=q.px; if(JR.pre)JR.pre.px=q.px; calcRun(); }
  if(h&&q)h.textContent='지금 '+money(q.px,x.us)+' · 손절 −5% '+money(q.px*0.95,x.us)+' · 목표 +10% '+money(q.px*1.1,x.us)+' (참고)'; }); }
function drawOpen(open){
  var box=document.getElementById('jOpen'), oa0=document.getElementById('jOpenAvg'); if(!open.length&&oa0)oa0.textContent='—'; if(!box||!open.length)return;
  var paint=function(Q){ var rs=[];
    box.innerHTML=open.map(function(e){ var q=Q[e.c], px=q&&q.px, r=ret(e,px); if(r!=null)rs.push(r);
      return '<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-bottom:8px"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'
        +'<b style="font-size:14px;cursor:pointer" class="jgo" data-id="'+e.id+'">'+E(e.n)+'</b><small style="color:var(--faint)">'+E(e.c)+' · '+E(e.date)+' 매수 · '+held(e.date)+'일째'+(e.qty?' · '+e.qty+'주':'')+'</small>'+status(e,px)
        +'<span style="margin-left:auto;font-size:13px">'+(px?money(px,e.us)+' '+pc(r,1)+(e.qty&&r!=null?' <small style="color:var(--faint)">('+(r>0?'+':'')+money((px-e.px)*e.qty,e.us)+')</small>':''):'<span style="color:var(--faint)">현재가 불러오는 중…</span>')+'</span></div>'
        +bar(e,px)
        +(e.reason?'<div style="font-size:12px;margin-top:6px;white-space:pre-wrap"><span style="color:var(--faint)">산 이유</span> '+E(e.reason)+'</div>':'')
        +(e.memo?'<div style="font-size:12px;margin-top:2px;white-space:pre-wrap"><span style="color:var(--faint)">메모</span> '+E(e.memo)+'</div>':'')
        +(e.adds&&e.adds.length?'<div style="font-size:11.5px;margin-top:4px;color:var(--sub)"><span style="color:var(--faint)">추가 매수</span> '+e.adds.map(function(a2){ return E(String(a2.date).slice(5))+' '+money(a2.px,e.us)+'×'+a2.qty; }).join(' · ')+' <small style="color:var(--faint)">(처음 '+money(e.px0,e.us)+'×'+(e.qty0||'?')+')</small></div>':'')
        +(JR.add===e.id?addHTML(e,px):JR.close===e.id?closeHTML(e,q):'<div style="display:flex;gap:10px;margin-top:6px;font-size:11.5px"><a href="#" class="jclose" data-id="'+e.id+'" style="color:var(--gold);font-weight:800">정리 기록</a><a href="#" class="jadd" data-id="'+e.id+'" style="color:var(--gold)">➕ 추가 매수</a><a href="#" class="jedit" data-id="'+e.id+'" style="color:var(--faint)">고치기</a><a href="#" class="jdel" data-id="'+e.id+'" style="color:var(--faint)">지우기</a></div>')+'</div>'; }).join('');
    var oa=document.getElementById('jOpenAvg'); if(oa)oa.innerHTML=rs.length?'평균 '+pc(rs.reduce(function(s,x){return s+x;},0)/rs.length,1):'현재가 없음';
    bindJ(box,jl()); };
  paint(JR.q); quotes(open).then(function(m){ JR.q=m; if(document.getElementById('jOpen'))paint(m); });
}
function bindJ(el,L){
  var find=function(id){ return L.find(function(e){return e.id===id;}); };
  el.querySelectorAll('textarea.jf').forEach(function(t){ grow(t); t.oninput=function(){ grow(t); }; });
  var nw=el.querySelector('.jnew'); if(nw)nw.onclick=function(){ JR.form=true; JR.edit=null; JR.pre=null; renderJournal(); };
  var re=el.querySelector('.jfre'); if(re)re.onclick=function(e){ e.preventDefault(); document.getElementById('jfPick').style.display=''; document.getElementById('jfStock').style.display='none'; };
  var no=el.querySelector('.jfno'); if(no)no.onclick=function(){ JR.form=false; JR.edit=null; JR.pre=null; renderJournal(); };
  var ok=el.querySelector('.jfok'); if(ok)ok.onclick=function(){ var o=collect(), cur=JR.edit?find(JR.edit):null, st=JR.pre||cur||{};
    if(!st.c){ if(typeof toast==='function')toast('종목을 먼저 골라 주세요'); return; }
    if(!(o.px>0)){ if(typeof toast==='function')toast('매수가를 적어 주세요'); return; }
    if(o.stop>0&&o.stop>=o.px){ if(typeof toast==='function')toast('손절가는 매수가보다 낮아야 해요'); return; }
    if(o.target>0&&o.target<=o.px){ if(typeof toast==='function')toast('목표가는 매수가보다 높아야 해요'); return; }
    var all=jl(), rec=Object.assign({},cur||{id:'j'+Date.now().toString(36),ts:Date.now()},{c:st.c,n:st.n,mk:st.mk||'',us:!!st.us},o);
    if(cur)all=all.map(function(e){return e.id===cur.id?rec:e;}); else all.push(rec);
    jsave(all); JR.form=false; JR.edit=null; JR.pre=null; if(typeof toast==='function')toast('📝 저장했어요'); renderJournal(); };
  el.querySelectorAll('.jedit').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); JR.form=true; JR.edit=a.dataset.id; JR.pre=null; renderJournal(); window.scrollTo({top:(document.getElementById('jrnlBox').getBoundingClientRect().top+window.scrollY-80),behavior:'smooth'}); }; });
  el.querySelectorAll('.jdel').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); var x=find(a.dataset.id); if(!x||!confirm('"'+x.n+'" '+x.date+' 기록을 지울까요?'))return; jsave(jl().filter(function(y){return y.id!==x.id;})); renderJournal(); }; });
  el.querySelectorAll('.jclose').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); JR.close=a.dataset.id; drawOpen(jl().filter(function(y){return !(y.exitPx>0);})); }; });
  el.querySelectorAll('.jadd').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); JR.add=a.dataset.id; JR.close=null; drawOpen(jl().filter(function(y){return !(y.exitPx>0);})); }; });
  el.querySelectorAll('.jano').forEach(function(a){ a.onclick=function(){ JR.add=null; drawOpen(jl().filter(function(y){return !(y.exitPx>0);})); }; });
  el.querySelectorAll('.jaf').forEach(function(x){ x.oninput=function(){ addCalc(x.closest('.jaddbox')); }; });
  el.querySelectorAll('.jaddbox').forEach(function(b){ addCalc(b); });
  el.querySelectorAll('.jaok').forEach(function(a){ a.onclick=function(){ var box=a.closest('.jaddbox'), r=addCalc(box); if(!r){ if(typeof toast==='function')toast('추가 매수가와 수량을 적어 주세요'); return; }
    jsave(jl().map(function(y){ if(y.id!==a.dataset.id)return y; var z=Object.assign({},y);
      if(!z.adds){ z.adds=[]; z.px0=z.px; z.qty0=z.qty; }
      z.adds=z.adds.concat([{date:box.querySelector('[data-k="d"]').value||today(),px:r.ap,qty:r.aq}]); z.px=+r.avg.toFixed(z.us?4:2); z.qty=r.nq; return z; }));
    JR.add=null; if(typeof toast==='function')toast('추가 매수를 기록하고 평단을 바꿨어요'); renderJournal(); }; });
  el.querySelectorAll('.jcno').forEach(function(a){ a.onclick=function(){ JR.close=null; drawOpen(jl().filter(function(y){return !(y.exitPx>0);})); }; });
  el.querySelectorAll('.jcok').forEach(function(a){ a.onclick=function(){ var wrap=a.parentNode.parentNode, o={}; wrap.querySelectorAll('.jf').forEach(function(x){ o[x.dataset.k]=x.type==='number'?(x.value===''?null:+x.value):x.value; });
    if(!(o.exitPx>0)){ if(typeof toast==='function')toast('정리가를 적어 주세요'); return; }
    jsave(jl().map(function(y){ return y.id===a.dataset.id?Object.assign({},y,o):y; })); JR.close=null; if(typeof toast==='function')toast('정리 기록을 남겼어요'); renderJournal(); }; });
  el.querySelectorAll('.jreopen').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); if(!confirm('정리 기록을 지우고 진행 중으로 되돌릴까요?'))return; jsave(jl().map(function(y){ if(y.id!==a.dataset.id)return y; var z=Object.assign({},y); delete z.exitPx; delete z.exitDate; delete z.exitNote; return z; })); renderJournal(); }; });
  el.querySelectorAll('.jgo').forEach(function(a){ a.onclick=function(){ var x=find(a.dataset.id); if(x&&typeof openStock==='function')openStock(x.c,x.us?{n:x.n,mk:x.mk}:undefined); }; });
  var cv=el.querySelector('.jcsv'); if(cv)cv.onclick=function(){ var hd=['종목코드','종목','시장','매수일','매수가','수량','손절가','목표가','산 이유','메모','정리일','정리가','수익률%','돌아보기'];
    var q=function(v){ return '"'+String(v==null?'':v).replace(/"/g,'""')+'"'; };
    var csv='\ufeff'+hd.join(',')+'\n'+jl().map(function(e){ var r=e.exitPx>0?ret(e,e.exitPx):null; return [e.c,e.n,e.us?'미국':'국내',e.date,e.px,e.qty,e.stop,e.target,e.reason,e.memo,e.exitDate,e.exitPx,r==null?'':r.toFixed(2),e.exitNote].map(q).join(','); }).join('\n');
    var a2=document.createElement('a'); a2.href=URL.createObjectURL(new Blob([csv],{type:'text/csv'})); a2.download='매매일지_'+today()+'.csv'; a2.click(); };
}
/* ═══════════ 증권사 목표주가 카드 (종목 화면, 2026-12-24 ⑧) ═══════════ */
function consCard(code,opt){
  var us=!!(opt&&opt.mk&&/^(NASDAQ|NYSE|AMEX)$/i.test(opt.mk))||/^[A-Z.]+$/.test(String(code));
  var x={c:code,us:us};
  scrRow(x).then(function(r){
    var host=document.getElementById('metGrid'); if(!host||!r||(r.tp==null&&r.rc==null&&r.rs==null))return;
    var old=document.getElementById('consCard'); if(old)old.remove();
    var rc=r.rc, lab=(window._rcTxt||String)(rc), pos=rc==null?null:Math.max(0,Math.min(100,(rc-1)/4*100));
    var d=document.createElement('div'); d.id='consCard'; d.className='card'; d.style.cssText='margin-top:12px;padding:12px 14px';
    d.innerHTML='<div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center"><div><div style="font-size:11.5px;color:var(--faint)">🎯 증권사 평균 목표주가</div><div style="font-size:20px;font-weight:800">'+(r.tp==null?'—':money(r.tp,us))+(r.up==null?'':' <span style="font-size:14px">'+pc(r.up,1)+'</span>')+'</div><div style="font-size:11px;color:var(--faint)">현재가 대비 여력 · 최근 장 마감 기준</div></div>'
      +(rc==null?'':'<div style="flex:1;min-width:220px"><div style="font-size:11.5px;color:var(--faint)">투자의견 평균 <b style="color:var(--text)">'+E(lab)+'</b> ('+rc.toFixed(2)+' / 5)</div>'
        +'<div style="position:relative;height:8px;border-radius:4px;margin:8px 0 3px;background:linear-gradient(90deg,#3b82f6,#9ca3af 50%,#e5384d)"><i style="position:absolute;left:calc('+pos+'% - 6px);top:-3px;width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid var(--text)"></i></div>'
        +'<div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--faint)"><span>적극 매도</span><span>중립</span><span>적극 매수</span></div></div>')
      +(r.rs==null?'':'<div><div style="font-size:11.5px;color:var(--faint)">💪 상대강도</div><div style="font-size:20px;font-weight:800;color:'+(r.rs>=80?'#e5384d':r.rs<=20?'#3b82f6':'var(--text)')+'">'+r.rs+' <small style="font-size:12px;color:var(--faint);font-weight:600">/ 99</small></div><div style="font-size:11px;color:var(--faint)">최근 3·6개월 수익률이 전체 종목 중 상위 '+Math.max(1,100-r.rs)+'%</div></div>')
      +'</div><div style="font-size:11px;color:var(--faint);margin-top:6px">네이버 증권의 증권사 컨센서스 평균입니다. 보고서가 적은 종목은 한두 곳의 의견일 수 있어요.</div>';
    host.parentNode.insertBefore(d,host.nextSibling); });
}
function hookStock(){ if(typeof openStock!=='function'||openStock._cons)return; var _os=openStock; window.openStock=function(c,opt){ var r=_os.apply(this,arguments); try{ consCard(c,opt); }catch(e){} return r; }; window.openStock._cons=1; }
hookStock(); window.addEventListener('DOMContentLoaded',hookStock); window.addEventListener('load',hookStock); // app.js 가 이 파일보다 뒤에 실린다

/* ═══════════ 💼 포트폴리오 요약 (2026-12-24 ⑥) ═══════════
 * 자료: 매매일지 진행 중 기록(수량 있는 것) + AI 차트 분석에 저장된 평단(aurHoldings, 수량 있는 것)
 * 미국 종목은 원달러 환율로 원화 환산                                                         */
var PF_COL=['#8b5cf6','#0ea5e9','#f97316','#10b981','#e5384d','#d4a017','#6366f1','#14b8a6','#ec4899','#84cc16'];
var KRIND=null;
function krInd(){ if(KRIND)return Promise.resolve(KRIND);
  return Promise.all([J('feeds/stock-detail.json'),J('feeds/industries.json')]).then(function(a){ var nm={}; ((a[1]||{}).items||[]).forEach(function(x){ nm[x[0]]=x[1]; });
    KRIND={}; var it=(a[0]||{}).items||{}; Object.keys(it).forEach(function(c){ var k=it[c]&&it[c].ind; if(k!=null)KRIND[c]=nm[k]||('업종 '+k); }); return KRIND; }); }
function fx(){ try{ var x=(typeof IDX!=='undefined'&&IDX||[]).filter(function(y){return y.nm==='USD/KRW';})[0]; if(x&&x.v>500)return {v:+x.v,real:!!x._real}; }catch(e){} return {v:1350,real:false}; }
function positions(){
  var map={}, noQty=[];
  jl().filter(function(e){return !(e.exitPx>0);}).forEach(function(e){
    if(!(e.qty>0)){ noQty.push(e); return; }
    var k=(e.us?'US:':'KR:')+e.c, p=map[k]||(map[k]={c:e.c,n:e.n,mk:e.mk,us:!!e.us,qty:0,cost:0,src:'매매일지',stop:null,target:null});
    p.qty+=+e.qty; p.cost+=e.px*e.qty; if(e.stop>0)p.stop=e.stop; if(e.target>0)p.target=e.target; });
  var H=(typeof _holdings==='function')?_holdings():ld('aurHoldings',{});
  Object.keys(H).forEach(function(key){ var h=H[key]; if(!(h&&h.avg>0&&h.qty>0))return;
    var hit=(LIST||[]).filter(function(x){return String(x.c).toUpperCase()===key;})[0]; if(!hit)return;
    var k=(hit.us?'US:':'KR:')+hit.c; if(map[k])return;
    map[k]={c:hit.c,n:hit.n,mk:hit.mk,us:hit.us,qty:+h.qty,cost:h.avg*h.qty,src:'저장한 평단',stop:null,target:null}; });
  return {list:Object.keys(map).map(function(k){ var p=map[k]; p.avg=p.cost/p.qty; return p; }),noQty:noQty};
}
function donut(parts,size){ var R=size/2, r=R*0.62, tot=parts.reduce(function(s,p){return s+p.v;},0), a=-Math.PI/2, out='';
  if(!(tot>0))return '';
  if(parts.length===1)return '<svg width="'+size+'" height="'+size+'"><circle cx="'+R+'" cy="'+R+'" r="'+((R+r)/2)+'" fill="none" stroke="'+parts[0].c+'" stroke-width="'+(R-r)+'"/></svg>';
  parts.forEach(function(p){ var b=a+p.v/tot*Math.PI*2, L=(b-a)>Math.PI?1:0;
    var P=function(rr,t){ return (R+rr*Math.cos(t)).toFixed(2)+','+(R+rr*Math.sin(t)).toFixed(2); };
    out+='<path d="M'+P(R,a)+' A'+R+','+R+' 0 '+L+' 1 '+P(R,b)+' L'+P(r,b)+' A'+r+','+r+' 0 '+L+' 0 '+P(r,a)+' Z" fill="'+p.c+'"><title>'+E(p.n)+' '+(p.v/tot*100).toFixed(1)+'%</title></path>'; a=b; });
  return '<svg width="'+size+'" height="'+size+'">'+out+'</svg>'; }
function renderPf(){
  var el=document.getElementById('pfBox'); if(!el)return;
  el.innerHTML='<div style="color:var(--faint);font-size:12px;padding:10px 0">보유 종목 불러오는 중…</div>';
  list().then(function(){
    var P=positions(), L0=P.list;
    if(!L0.length){ el.innerHTML='<div style="color:var(--faint);font-size:12.5px;padding:24px 0;text-align:center;line-height:1.8">아직 보유 종목이 없어요.<br>📝 매매일지에 <b>수량</b>까지 적은 매수 기록이 여기에 모여요.'+(P.noQty.length?'<br>수량이 빠진 진행 중 기록 '+P.noQty.length+'건이 있어요 — 일지에서 [고치기]로 수량을 넣어 주세요.':'')+'<br><button class="scfil pfnew" style="margin-top:10px;border-color:var(--gold);color:var(--gold);font-weight:800">+ 매수 기록 쓰기</button></div>';
      var b=el.querySelector('.pfnew'); if(b)b.onclick=function(){ journalNew(); }; return; }
    var hasKR=L0.some(function(p){return !p.us;}), hasUS=L0.some(function(p){return p.us;});
    Promise.all([quotes(L0),window._scrLoad&&hasKR?window._scrLoad('KR'):null,window._scrLoad&&hasUS?window._scrLoad('US'):null,hasKR?krInd():null]).then(function(a){
      var Q=a[0]||{}, SK={}, SU={}, IND=a[3]||{}, F=fx();
      ((a[1]||{}).rows||[]).forEach(function(r){ SK[r.c]=r; }); ((a[2]||{}).rows||[]).forEach(function(r){ SU[r.c]=r; });
      var rows=L0.map(function(p){ var q=Q[p.c], px=q&&q.px||null, s=(p.us?SU:SK)[p.c]||{}, k=p.us?F.v:1;
        var val=px?px*p.qty:null, cost=p.cost;
        return Object.assign({},p,{px:px,s:s,valK:val==null?cost*k:val*k,costK:cost*k,pnl:val==null?null:(val-cost)*k,ret:px?(px/p.avg-1)*100:null,
          ind:p.us?(s.ind||'기타'):(IND[p.c]||'기타'),dyK:(!p.us&&s.dy!=null&&val!=null)?val*s.dy/100:null}); });
      rows.sort(function(x,y){return y.valK-x.valK;});
      var tot=rows.reduce(function(t,r){return t+r.valK;},0), cost=rows.reduce(function(t,r){return t+r.costK;},0), pnl=tot-cost;
      var dy=rows.reduce(function(t,r){return t+(r.dyK||0);},0), dyN=rows.filter(function(r){return r.dyK!=null;}).length;
      var top=rows[0], tw=tot>0?top.valK/tot*100:0;
      var inds={}; rows.forEach(function(r){ inds[r.ind]=(inds[r.ind]||0)+r.valK; });
      var IL=Object.keys(inds).map(function(k){return {n:k,v:inds[k]};}).sort(function(a2,b){return b.v-a2.v;});
      var usW=rows.filter(function(r){return r.us;}).reduce(function(t,r){return t+r.valK;},0)/(tot||1)*100;
      var won=function(v){ return v==null?'—':(Math.abs(v)>=1e8?(v/1e8).toFixed(2)+'억원':Math.round(v).toLocaleString()+'원'); };
      var card=function(k,v,s2){ return '<div class="met"><div class="k">'+k+'</div><div class="v">'+v+'</div><div class="s">'+(s2||'')+'</div></div>'; };
      var warn=[];
      if(tw>=30)warn.push('<b>'+E(top.n)+'</b> 한 종목이 '+tw.toFixed(0)+'%예요. 한 종목이 30%를 넘으면 그 종목 하나에 계좌가 크게 흔들려요.');
      if(IL.length>1&&IL[0].v/tot>=0.5)warn.push('<b>'+E(IL[0].n)+'</b> 업종이 '+(IL[0].v/tot*100).toFixed(0)+'%로 절반을 넘어요.');
      rows.forEach(function(r){ if(r.stop&&r.px&&r.px<=r.stop)warn.push('<b>'+E(r.n)+'</b>이(가) 일지에 적은 손절가 아래에 있어요.'); });
      rows.forEach(function(r){ if(r.s.rc!=null&&r.s.rc<2.5)warn.push('<b>'+E(r.n)+'</b> 증권사 의견 평균이 중립 아래('+r.s.rc.toFixed(1)+')예요.'); });
      el.innerHTML='<div class="metrics" style="margin-bottom:12px">'
         +card('평가금액',won(tot),rows.length+'종목'+(hasUS?' · 미국은 '+F.v.toLocaleString()+'원/$ 환산'+(F.real?'':' (환율 미수신, 임시값)'):''))
         +card('평가손익','<span class="'+(pnl>0?'up':pnl<0?'down':'')+'">'+(pnl>0?'+':'')+won(pnl)+'</span>',pc(cost>0?pnl/cost*100:null,2)+' · 투자금 '+won(cost))
         +card('가장 큰 비중',E(top.n),tw.toFixed(1)+'%')
         +card('미국 비중',usW.toFixed(0)+'%','국내 '+(100-usW).toFixed(0)+'%')
         +card('예상 연 배당',dyN?won(dy):'—',dyN?'국내 '+dyN+'종목, 최근 1년 배당률 기준':'국내 배당 자료 있는 종목 없음')+'</div>'
        +(warn.length?'<div style="border:1px solid #e5384d55;background:#e5384d0d;border-radius:10px;padding:9px 12px;font-size:12.5px;line-height:1.7;margin-bottom:12px">⚠️ '+warn.join('<br>⚠️ ')+'</div>':'')
        +'<div style="display:flex;gap:24px;flex-wrap:wrap;align-items:center;margin-bottom:14px">'
          +'<div style="display:flex;gap:14px;align-items:center"><div>'+donut(rows.map(function(r,i){return {n:r.n,v:r.valK,c:PF_COL[i%PF_COL.length]};}),150)+'</div><div style="font-size:12px;line-height:1.9">'+rows.map(function(r,i){ return '<div><i style="display:inline-block;width:9px;height:9px;border-radius:2px;background:'+PF_COL[i%PF_COL.length]+';margin-right:6px"></i>'+E(r.n)+' <b>'+(r.valK/tot*100).toFixed(1)+'%</b></div>'; }).join('')+'</div></div>'
          +'<div style="flex:1;min-width:240px"><div style="font-size:12px;font-weight:800;margin-bottom:6px">업종 쏠림</div>'+IL.map(function(x){ var w=x.v/tot*100; return '<div style="display:flex;align-items:center;gap:8px;font-size:12px;margin-bottom:5px"><span style="width:110px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">'+E(x.n)+'</span><span style="flex:1;height:8px;border-radius:4px;background:var(--line);position:relative"><i style="position:absolute;left:0;top:0;bottom:0;width:'+w+'%;border-radius:4px;background:'+(w>=50?'#e5384d':'var(--gold)')+'"></i></span><b style="width:44px;text-align:right">'+w.toFixed(0)+'%</b></div>'; }).join('')+'</div></div>'
        +'<div style="overflow-x:auto"><table class="scrtab"><thead><tr><th class="l">종목</th><th>비중</th><th>수량</th><th>평단</th><th>현재가</th><th>수익률</th><th>평가손익(원)</th><th>목표가 여력</th><th>증권사 의견</th><th>배당률</th><th>점수</th><th>RSI</th><th class="l">업종</th><th class="l">출처</th></tr></thead><tbody>'
          +rows.map(function(r){ return '<tr data-c="'+E(r.c)+'" data-us="'+(r.us?1:0)+'" style="cursor:pointer"><td class="l" style="white-space:nowrap"><b>'+E(r.n)+'</b> <small style="color:var(--faint)">'+E(r.c)+'</small></td><td>'+(r.valK/tot*100).toFixed(1)+'%</td><td>'+r.qty.toLocaleString()+'</td><td style="white-space:nowrap">'+money(r.avg,r.us)+'</td><td style="white-space:nowrap">'+money(r.px,r.us)+'</td><td>'+pc(r.ret,1)+'</td>'
            +'<td style="white-space:nowrap">'+(r.pnl==null?'—':'<span class="'+(r.pnl>0?'up':r.pnl<0?'down':'')+'">'+(r.pnl>0?'+':'')+Math.round(r.pnl).toLocaleString()+'</span>')+'</td><td>'+(r.s.up==null?'—':pc(r.s.up,0))+'</td><td style="white-space:nowrap">'+(r.s.rc==null?'—':E((window._rcTxt||String)(r.s.rc)))+'</td><td>'+(r.s.dy==null?'—':r.s.dy.toFixed(2)+'%')+'</td>'
            +'<td>'+(r.s.total==null?'—':r.s.total)+'</td><td>'+(r.s.rsi==null?'—':Math.round(r.s.rsi))+'</td><td class="l" style="white-space:nowrap;font-size:11.5px">'+E(r.ind)+'</td><td class="l" style="font-size:11px;color:var(--faint);white-space:nowrap">'+E(r.src)+'</td></tr>'; }).join('')
          +'</tbody></table></div>'
        +(P.noQty.length?'<div style="font-size:11.5px;color:var(--faint);margin-top:8px">수량이 빠진 매매일지 진행 중 기록 '+P.noQty.length+'건('+P.noQty.map(function(e){return E(e.n);}).join(', ')+')은 비중 계산에서 뺐어요. 일지에서 [고치기]로 수량을 넣으면 포함돼요.</div>':'')
        +'<div id="pfReb"></div><div id="pfCorr"></div>'
        +'<div style="font-size:11px;color:var(--faint);margin-top:6px">현재가는 실시간 시세, 목표가·의견·배당률·점수·RSI는 최근 장 마감 기준. 보유 종목은 📝 매매일지(수량 포함)와 AI 차트 분석에 저장한 평단에서 모아요.</div>';
      pfReb(rows,tot,F); pfCorr(rows,tot);
      el.querySelectorAll('tr[data-c]').forEach(function(tr){ tr.onclick=function(){ var r=rows.find(function(x){return x.c===tr.dataset.c;}); if(r&&typeof openStock==='function')openStock(r.c,r.us?{n:r.n,mk:r.mk}:undefined); }; });
    });
  });
}
window.renderPf=renderPf;
/* ── ② 리밸런싱 계산기 — 목표 비중(aurPfTarget) 대비 사고팔 수량 ── */
function pfReb(rows,tot,F){ var box=document.getElementById('pfReb'); if(!box)return;
  var T=ld('aurPfTarget',{}), key=function(r){ return (r.us?'US:':'KR:')+r.c; };
  var draw=function(){ var sum=0; rows.forEach(function(r){ var t=T[key(r)]; if(t!=null&&t!=='')sum+=+t; });
    var anyT=rows.some(function(r){ var t=T[key(r)]; return t!=null&&t!==''; });
    var body=rows.map(function(r){ var cw=r.valK/tot*100, t=T[key(r)], tw=t==null||t===''?null:+t, k=r.us?F.v:1;
      var diff=tw==null?null:tot*tw/100-r.valK, q=diff==null||!r.px?null:Math.trunc(diff/(r.px*k));
      return '<tr><td class="l" style="white-space:nowrap"><b>'+E(r.n)+'</b></td><td>'+cw.toFixed(1)+'%</td><td><input class="scri pft" data-k="'+E(key(r))+'" type="number" step="0.1" value="'+(tw==null?'':tw)+'" placeholder="%" style="width:64px"></td>'
        +'<td>'+(tw==null?'—':pc(tw-cw,1).replace(/%/,'%p'))+'</td><td style="white-space:nowrap">'+(q==null?'—':q===0?'<span style="color:var(--faint)">'+(Math.abs(tw-cw)<0.5?'그대로':'1주 미만 차이')+'</span>':'<b class="'+(q>0?'up':'down')+'">'+(q>0?'매수 ':'매도 ')+Math.abs(q).toLocaleString()+'주</b>')+'</td>'
        +'<td style="white-space:nowrap">'+(q==null||q===0?'—':(q>0?'+':'−')+Math.round(Math.abs(q*r.px*k)).toLocaleString()+'원')+'</td></tr>'; }).join('');
    box.innerHTML='<div style="font-weight:800;font-size:13px;margin:18px 0 4px">⚖️ 리밸런싱 계산기</div><div style="font-size:11.5px;color:var(--faint);margin-bottom:6px">종목마다 원하는 비중을 적으면 지금 평가금액('+Math.round(tot).toLocaleString()+'원) 기준으로 몇 주를 사고팔지 계산해요. 목표 합계가 100%보다 작으면 나머지는 현금으로 남기는 것으로 봐요.</div>'
      +'<div style="display:flex;gap:6px;margin-bottom:6px"><button class="scfil pfteq">똑같이 나누기</button><button class="scfil pftcur">지금 비중으로 채우기</button><button class="scfil pftclr">지우기</button></div>'
      +'<div style="overflow-x:auto"><table class="scrtab"><thead><tr><th class="l">종목</th><th>지금 비중</th><th>목표 비중</th><th>차이</th><th>할 일</th><th>금액</th></tr></thead><tbody>'+body+'</tbody></table></div>'
      +(anyT?'<div style="font-size:11.5px;margin-top:4px;'+(sum>100.05?'color:#e5384d':'color:var(--sub)')+'">목표 합계 '+sum.toFixed(1)+'%'+(sum>100.05?' — 100%를 넘어요. 넘는 만큼 현금이 더 필요해요.':sum<99.95?' · 현금 '+(100-sum).toFixed(1)+'% ('+Math.round(tot*(100-sum)/100).toLocaleString()+'원)':'')+' · 수수료·세금 제외, 1주 단위로 내림</div>':'');
    box.querySelectorAll('.pft').forEach(function(x){ x.onchange=function(){ if(x.value==='')delete T[x.dataset.k]; else T[x.dataset.k]=+x.value; sv('aurPfTarget',T); draw(); }; });
    box.querySelector('.pfteq').onclick=function(){ var w=+(100/rows.length).toFixed(1); rows.forEach(function(r){ T[key(r)]=w; }); sv('aurPfTarget',T); draw(); };
    box.querySelector('.pftcur').onclick=function(){ rows.forEach(function(r){ T[key(r)]=+(r.valK/tot*100).toFixed(1); }); sv('aurPfTarget',T); draw(); };
    box.querySelector('.pftclr').onclick=function(){ rows.forEach(function(r){ delete T[key(r)]; }); sv('aurPfTarget',T); draw(); }; };
  draw(); }
/* ── ① 분산 점검 — 최근 100거래일 하루 수익률 상관관계 ── */
function corr(a,b){ var n=a.length; if(n<20)return null; var ma=0,mb=0,i; for(i=0;i<n;i++){ma+=a[i];mb+=b[i];} ma/=n; mb/=n; var sab=0,sa=0,sb=0; for(i=0;i<n;i++){ var x=a[i]-ma,y=b[i]-mb; sab+=x*y; sa+=x*x; sb+=y*y; } return sa&&sb?sab/Math.sqrt(sa*sb):null; }
function dkey(t){ var d=new Date(+t>1e11?+t:+t*1000); return isNaN(d)?String(t):d.toISOString().slice(0,10); }
function pfCorr(rows,tot){ var box=document.getElementById('pfCorr'); if(!box)return; var R2=rows.slice(0,10);
  if(R2.length<2){ box.innerHTML=''; return; }
  box.innerHTML='<div style="font-weight:800;font-size:13px;margin:18px 0 4px">🔗 분산 점검</div><div style="font-size:12px;color:var(--faint)">일봉 불러오는 중… (5~10초)</div>';
  Promise.all(R2.map(function(r){ return candles({c:r.c,us:r.us,mk:r.mk}); })).then(function(A){
    var M=A.map(function(cs){ var m={}; for(var i=1;i<(cs||[]).length;i++)m[dkey(cs[i][0])]=cs[i][4]/cs[i-1][4]-1; return m; });
    var n=R2.length, C=[], i, j;
    for(i=0;i<n;i++){ C[i]=[]; for(j=0;j<n;j++){ if(i===j){C[i][j]=1;continue;} if(j<i){C[i][j]=C[j][i];continue;}
      var ks=Object.keys(M[i]).filter(function(k){return M[j][k]!=null;}); C[i][j]=corr(ks.map(function(k){return M[i][k];}),ks.map(function(k){return M[j][k];})); } }
    var w=R2.map(function(r){return r.valK;}), ws=w.reduce(function(t,v){return t+v;},0); w=w.map(function(v){return v/ws;});
    var q=0; for(i=0;i<n;i++)for(j=0;j<n;j++)q+=w[i]*w[j]*(C[i][j]==null?0:C[i][j]); var eff=q>0?1/q:n;
    var pairs=[]; for(i=0;i<n;i++)for(j=i+1;j<n;j++)if(C[i][j]!=null)pairs.push([i,j,C[i][j]]); pairs.sort(function(a,b){return b[2]-a[2];});
    var hi=pairs.filter(function(p){return p[2]>=0.7;}), avg=pairs.length?pairs.reduce(function(t,p){return t+p[2];},0)/pairs.length:null;
    var col=function(v){ if(v==null)return 'transparent'; return v>=0?'rgba(229,56,77,'+(Math.min(1,v)*0.75).toFixed(2)+')':'rgba(59,130,246,'+(Math.min(1,-v)*0.75).toFixed(2)+')'; };
    var nm=function(r){ return E(r.n.length>7?r.n.slice(0,7)+'…':r.n); };
    box.innerHTML='<div style="font-weight:800;font-size:13px;margin:18px 0 4px">🔗 분산 점검 <small style="color:var(--faint);font-weight:600">— 최근 100거래일 하루 수익률이 얼마나 같이 움직였나</small></div>'
      +'<div class="metrics" style="margin:6px 0 10px"><div class="met"><div class="k">사실상 몇 종목?</div><div class="v">'+eff.toFixed(1)+'개</div><div class="s">'+n+'종목을 갖고 있지만 비중·상관을 따지면 이만큼처럼 움직여요</div></div>'
      +'<div class="met"><div class="k">평균 상관</div><div class="v">'+(avg==null?'—':avg.toFixed(2))+'</div><div class="s">1 = 똑같이 움직임 · 0 = 따로 · −1 = 반대</div></div>'
      +'<div class="met"><div class="k">같이 움직이는 쌍</div><div class="v">'+hi.length+'</div><div class="s">상관 0.7 이상</div></div></div>'
      +(hi.length?'<div style="border:1px solid #e5384d55;background:#e5384d0d;border-radius:10px;padding:9px 12px;font-size:12.5px;line-height:1.7;margin-bottom:10px">⚠️ '+hi.slice(0,5).map(function(p){ return '<b>'+E(R2[p[0]].n)+'</b> ↔ <b>'+E(R2[p[1]].n)+'</b> '+p[2].toFixed(2); }).join('<br>⚠️ ')+'<br><span style="color:var(--sub);font-size:11.5px">이 쌍은 떨어질 때도 같이 떨어지기 쉬워요. 나눠 산 효과가 작아요.</span></div>'
        :'<div style="font-size:12.5px;color:var(--sub);margin-bottom:10px">✅ 0.7 넘게 같이 움직이는 쌍은 없어요.</div>')
      +'<div style="overflow-x:auto"><table class="scrtab" style="width:auto"><thead><tr><th></th>'+R2.map(function(r){return '<th style="font-size:11px">'+nm(r)+'</th>';}).join('')+'</tr></thead><tbody>'
        +R2.map(function(r,i2){ return '<tr><td class="l" style="font-size:11.5px;white-space:nowrap"><b>'+nm(r)+'</b></td>'+R2.map(function(_,j2){ var v=C[i2][j2]; return '<td style="text-align:center;background:'+(i2===j2?'var(--line)':col(v))+';font-size:11.5px;min-width:56px">'+(i2===j2?'':v==null?'—':v.toFixed(2))+'</td>'; }).join('')+'</tr>'; }).join('')+'</tbody></table></div>'
      +'<div style="font-size:11px;color:var(--faint);margin-top:4px">빨강 = 같이 움직임, 파랑 = 반대로 움직임. 국내·미국은 장 시간이 달라 날짜가 겹치는 날만 비교해요.'+(rows.length>10?' 비중 큰 10종목만 계산했어요.':'')+'</div>'; }); }
window.renderCmp=renderCmp;
window.renderJournal=renderJournal;

/* ═══════════ 🫀 시장 폭 · 🔄 업종 순환 (2026-12-24 ④⑤) — feeds/breadth(-us).json ═══════════
 * 거래대금 하한(국내 10억·미국 500만 달러)을 넘은 종목만으로 장 마감 채점 때 계산 */
var MB={mkt:'KR',KR:null,US:null,sel:null};
function mbLoad(m){ if(MB[m])return Promise.resolve(MB[m]); return J(m==='US'?'feeds/breadth-us.json':'feeds/breadth.json').then(function(j){ if(j)MB[m]=j; return j; }); }
function mbTabs(id){ return '<div style="display:flex;gap:6px;margin-bottom:10px">'+[['KR','국내'],['US','미국']].map(function(t){ return '<button class="scfil mbmk" data-s="'+t[0]+'" style="'+(MB.mkt===t[0]?'border-color:var(--gold);color:var(--gold);font-weight:800':'')+'">'+t[1]+'</button>'; }).join('')+'</div>'; }
function mbBind(el,fn){ el.querySelectorAll('.mbmk').forEach(function(b){ b.onclick=function(){ MB.mkt=b.dataset.s; MB.sel=null; fn(); }; }); }
function dd(d){ d=String(d); return d.slice(4,6)+'/'+d.slice(6,8); }
// 작은 선 차트: series=[{v:[...],col,lab}], 가로 dates, ref=기준선 값들
function lineSvg(dates,series,o){ o=o||{}; var W=640,H=o.h||150,P=30,all=[];
  series.forEach(function(s){ s.v.forEach(function(v){ if(v!=null)all.push(v); }); }); (o.ref||[]).forEach(function(v){all.push(v);});
  if(!all.length)return ''; var lo=o.lo!=null?o.lo:Math.min.apply(null,all), hi=o.hi!=null?o.hi:Math.max.apply(null,all); if(hi===lo){hi+=1;lo-=1;}
  var X=function(i){ return P+(W-P-6)*(dates.length<2?0:i/(dates.length-1)); }, Y=function(v){ return 6+(H-24)*(1-(v-lo)/(hi-lo)); };
  var g='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto;display:block">';
  [lo,(lo+hi)/2,hi].forEach(function(v){ g+='<line x1="'+P+'" x2="'+W+'" y1="'+Y(v)+'" y2="'+Y(v)+'" stroke="currentColor" stroke-opacity=".08"/><text x="'+(P-4)+'" y="'+(Y(v)+3)+'" font-size="9" text-anchor="end" fill="currentColor" fill-opacity=".5">'+(Math.abs(v)>=100?Math.round(v):(+v).toFixed(o.dec==null?0:o.dec))+'</text>'; });
  (o.ref||[]).forEach(function(v){ g+='<line x1="'+P+'" x2="'+W+'" y1="'+Y(v)+'" y2="'+Y(v)+'" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 3"/>'; });
  if(o.bars){ var bw=Math.max(1,(W-P)/dates.length*0.7); o.bars.forEach(function(v,i){ if(v==null)return; var y0=Y(0),y1=Y(v); g+='<rect x="'+(X(i)-bw/2)+'" y="'+Math.min(y0,y1)+'" width="'+bw+'" height="'+Math.max(1,Math.abs(y1-y0))+'" fill="'+(v>=0?'#e5384d':'#3b82f6')+'" fill-opacity=".7"/>'; }); }
  series.forEach(function(s){ var d=''; s.v.forEach(function(v,i){ if(v==null)return; d+=(d?'L':'M')+X(i).toFixed(1)+' '+Y(v).toFixed(1); }); g+='<path d="'+d+'" fill="none" stroke="'+s.col+'" stroke-width="'+(s.w||1.8)+'"/>'; });
  [0,Math.floor((dates.length-1)/2),dates.length-1].forEach(function(i){ if(dates[i])g+='<text x="'+X(i)+'" y="'+(H-4)+'" font-size="9" text-anchor="middle" fill="currentColor" fill-opacity=".5">'+dd(dates[i])+'</text>'; });
  return g+'</svg>'; }
function avgN(a,n){ return a.map(function(_,i){ var s=a.slice(Math.max(0,i-n+1),i+1).filter(function(v){return v!=null;}); return s.length?s.reduce(function(t,v){return t+v;},0)/s.length:null; }); }
function renderBreadth(){
  var el=document.getElementById('breadthBox'); if(!el)return; el.innerHTML=mbTabs()+'<div style="color:var(--faint);font-size:12.5px">불러오는 중…</div>'; mbBind(el,renderBreadth);
  mbLoad(MB.mkt).then(function(B){ var el2=document.getElementById('breadthBox'); if(!el2)return;
    if(!B||!B.rows||!B.rows.length){ el2.innerHTML=mbTabs()+'<div style="color:var(--faint);font-size:12.5px;padding:10px 0">아직 자료가 없어요. 장 마감 채점(국내 16:40 · 미국 07:00) 뒤부터 나와요.</div>'; mbBind(el2,renderBreadth); return; }
    var R=B.rows, D=R.map(function(r){return r[0];}), a60=R.map(function(r){return r[1];}), up=R.map(function(r){return r[2];}), nhl=R.map(function(r){return r[3]-r[4];}), ix=R.map(function(r){return r[6];});
    var L=R[R.length-1], k=Math.max(0,R.length-21), dIx=ix[R.length-1]/ix[k]*100-100, dA=a60[R.length-1]-a60[k];
    var up5=avgN(up,5), lastUp5=up5[up5.length-1];
    var tone=a60[R.length-1]>=60?['튼튼','#e5384d','오르는 종목이 넓게 퍼져 있어요']:a60[R.length-1]<=30?['약함','#3b82f6','대부분 종목이 60일선 아래예요']:['보통','var(--gold)','종목마다 엇갈려요'];
    var warn=dIx>0&&dA<=-10?'⚠️ <b>속 빈 상승</b> — 최근 20거래일 동일가중 지수는 '+pc(dIx,1)+'인데 60일선 위 종목은 '+Math.abs(dA).toFixed(0)+'%p 줄었어요. 소수 종목만 끌어올리는 중일 수 있어요.'
      :dIx<0&&dA>=10?'💡 <b>바닥 다지기</b> — 지수는 '+pc(dIx,1)+'인데 60일선 위 종목은 '+dA.toFixed(0)+'%p 늘었어요. 속에서는 회복하는 종목이 늘고 있어요.':'';
    var card=function(kk,v,s){ return '<div class="met"><div class="k">'+kk+'</div><div class="v">'+v+'</div><div class="s">'+(s||'')+'</div></div>'; };
    el2.innerHTML=mbTabs()
      +'<div class="metrics" style="margin-bottom:10px">'
      +card('시장 체력','<span style="color:'+tone[1]+'">'+tone[0]+'</span>',tone[2])
      +card('60일선 위 종목',L[1]+'%','20거래일 전보다 '+(dA>=0?'+':'')+dA.toFixed(0)+'%p')
      +card('오른 종목 비율',L[2]+'%','5일 평균 '+(lastUp5==null?'—':lastUp5.toFixed(0)+'%'))
      +'<a href="#mbHL" class="mbhl" style="text-decoration:none;color:inherit">'+card('신고가 − 신저가',(L[3]-L[4]>0?'+':'')+(L[3]-L[4]),'120일 신고가 '+L[3]+' · 신저가 '+L[4]+' <span style="color:var(--gold)">목록 ↓</span>')+'</a>'
      +card('동일가중 지수',pc(dIx,1),'최근 20거래일 · 종목 '+L[5]+'개 평균')+'</div>'
      +(warn?'<div class="scrbig" style="font-size:12.5px;margin-bottom:10px">'+warn+'</div>':'')
      +'<div style="font-weight:800;font-size:12.5px;margin:6px 0 2px">60일선 위에 있는 종목 비율 (%)</div><div style="font-size:11px;color:var(--faint)">60% 넘으면 대부분 종목이 오름세, 30% 밑이면 대부분 내림세. 점선 30·50·70.</div>'+lineSvg(D,[{v:a60,col:'#8b5cf6'}],{lo:0,hi:100,ref:[30,50,70]})
      +'<div style="font-weight:800;font-size:12.5px;margin:12px 0 2px">동일가중 지수 <small style="color:var(--faint);font-weight:600">(모든 종목을 같은 비중으로 평균, 시작 = 100)</small></div>'+lineSvg(D,[{v:ix,col:'#d4a017'}],{ref:[100],dec:1,h:120})
      +'<div style="font-weight:800;font-size:12.5px;margin:12px 0 2px">120일 신고가 수 − 신저가 수</div><div style="font-size:11px;color:var(--faint)">빨강 = 신고가가 더 많은 날, 파랑 = 신저가가 더 많은 날</div>'+lineSvg(D,[],{bars:nhl,ref:[0],h:120})
      +'<div style="font-weight:800;font-size:12.5px;margin:12px 0 2px">그날 오른 종목 비율 (5일 평균, %)</div>'+lineSvg(D,[{v:up5,col:'#0ea5e9'}],{lo:0,hi:100,ref:[50],h:120})
      +'<div id="mbHL"></div>'
      +'<div style="font-size:11px;color:var(--faint);margin-top:8px">'+_d2(B.date)+' 장 마감 기준 · 거래대금 '+(MB.mkt==='US'?'500만 달러':'10억 원')+' 넘는 종목 '+L[5]+'개로 계산 · 지수(코스피·S&P)와 다르게 작은 종목도 같은 무게예요.</div>';
    mbBind(el2,renderBreadth);
    var hl=el2.querySelector('.mbhl'); if(hl)hl.onclick=function(e){ e.preventDefault(); var t=document.getElementById('mbHL'); if(t)t.scrollIntoView({behavior:'smooth'}); };
    mbHL(B); }); }
/* ── ⑧ 오늘 신고가·신저가 종목 목록 (업종별) ── */
function mbHL(B){ var box=document.getElementById('mbHL'), H=B.hl; if(!box||!H)return; var mkt=MB.mkt;
  (window._scrLoad?window._scrLoad(mkt).catch(function(){return null;}):Promise.resolve(null)).then(function(D){ if(!document.getElementById('mbHL')||MB.mkt!==mkt)return;
    var nm={}; ((D&&D.rows)||[]).forEach(function(r){ nm[r.c]=r; }); var mem=(B.rot&&B.rot.mem)||{}, inds=(B.rot&&B.rot.inds)||[];
    var grp=function(codes){ var g={}; codes.forEach(function(c){ var r=nm[c]||{c:c,n:c}, k=mem[c]!=null?inds[mem[c]].n:(r.ind||'기타'); (g[k]=g[k]||[]).push(r); });
      return Object.keys(g).map(function(k){ return {n:k,L:g[k].sort(function(a,b){return (b.tv||0)-(a.tv||0);})}; }).sort(function(a,b){return b.L.length-a.L.length;}); };
    var side=function(t,codes,col,emptyTxt){ var G=grp(codes);
      return '<div style="flex:1 1 320px;min-width:280px"><div style="font-weight:800;font-size:13px;color:'+col+';margin-bottom:6px">'+t+' '+codes.length+'</div>'
        +(G.length?G.map(function(g){ return '<div style="margin-bottom:8px"><div style="font-size:11.5px;color:var(--sub);font-weight:700">'+E(g.n)+' <small style="color:var(--faint)">'+g.L.length+'</small></div><div style="display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px">'
          +g.L.map(function(r){ return '<a href="#" class="mbgo" data-c="'+E(r.c)+'" style="color:var(--text);text-decoration:none"><b>'+E(r.n||r.c)+'</b> '+pc(r.day,1)+(r.rs!=null?' <small style="color:var(--faint)">RS '+r.rs+'</small>':'')+'</a>'; }).join('')+'</div></div>'; }).join('')
         :'<div style="font-size:12px;color:var(--faint)">'+emptyTxt+'</div>')+'</div>'; };
    box.innerHTML='<div style="font-weight:800;font-size:13px;margin:18px 0 2px">🏔️ 오늘 신고가 · 신저가 종목</div><div style="font-size:11px;color:var(--faint);margin-bottom:8px">종가가 직전 '+(H.win-1)+'거래일(약 6개월) 최고·최저를 넘은 종목, 업종별로 묶고 거래대금 큰 순. 누르면 종목 화면.</div>'
      +'<div style="display:flex;gap:20px;flex-wrap:wrap">'+side('🔺 신고가',H.h,'#e5384d','오늘 신고가 종목이 없어요.')+side('🔻 신저가',H.l,'#3b82f6','오늘 신저가 종목이 없어요.')+'</div>';
    box.querySelectorAll('.mbgo').forEach(function(a){ a.onclick=function(e){ e.preventDefault(); var r=nm[a.dataset.c]||{}; if(mkt==='US')openStock(a.dataset.c,{n:r.n,mk:r.mk}); else openStock(a.dataset.c); }; }); }); }
function _d2(d){ d=String(d||''); return d.length===8?d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6):d; }
var QD=[['주도','#e5384d','20일·60일 모두 강함 — 지금 돈이 몰린 업종'],['약해지는 중','#d4a017','60일은 강했지만 최근 20일 식는 중 — 차익 실현'],['바닥 탈출','#10b981','60일은 약했지만 최근 20일 살아나는 중 — 다음 주도 후보'],['소외','#3b82f6','둘 다 약함 — 돈이 빠져나간 업종']];
function quad(p,m){ var x=p[1]>=m[1], y=p[0]>=m[0]; return x&&y?0:x?1:y?2:3; }
function renderRot(){
  var el=document.getElementById('rotBox'); if(!el)return; el.innerHTML=mbTabs()+'<div style="color:var(--faint);font-size:12.5px">불러오는 중…</div>'; mbBind(el,renderRot);
  Promise.all([mbLoad(MB.mkt),window._scrLoad?window._scrLoad(MB.mkt).catch(function(){return null;}):null]).then(function(a){ var B=a[0], S2=a[1], el2=document.getElementById('rotBox'); if(!el2)return;
    var R=B&&B.rot; if(!R||!R.inds||!R.inds.length){ el2.innerHTML=mbTabs()+'<div style="color:var(--faint);font-size:12.5px;padding:10px 0">아직 자료가 없어요. 장 마감 채점 뒤부터 나와요.</div>'; mbBind(el2,renderRot); return; }
    var inds=R.inds.filter(function(x){ return x.pts[x.pts.length-1][0]!=null&&x.pts[x.pts.length-1][1]!=null; });
    var cur=function(x){ return x.pts[x.pts.length-1]; }, med=function(a){ a=a.slice().sort(function(p,q){return p-q;}); return a[Math.floor(a.length/2)]; };
    var m=[med(inds.map(function(x){return cur(x)[0];})),med(inds.map(function(x){return cur(x)[1];}))];
    var mAt=R.offs.map(function(_,j){ var v=inds.filter(function(x){return x.pts[j][0]!=null;}); return v.length?[med(v.map(function(x){return x.pts[j][0];})),med(v.map(function(x){return x.pts[j][1];}))]:m; }); // 그 시점의 업종 중앙값 기준
    var nm={}; ((S2&&S2.rows)||[]).forEach(function(r){ nm[r.c]=r; });
    var W=640,H=420,P=34,xs=[],ys=[]; inds.forEach(function(x){ x.pts.slice(-2).forEach(function(p){ if(p[0]!=null){ys.push(p[0]);xs.push(p[1]);} }); }); // 축은 오늘·5일 전 위치 기준 (꼬리는 밖으로 나가면 잘림)
    var bigN=inds.slice().sort(function(a,b){return b.cnt-a.cnt;}).slice(0,12).map(function(x){return x.n;});
    var x0=Math.min.apply(null,xs),x1=Math.max.apply(null,xs),y0=Math.min.apply(null,ys),y1=Math.max.apply(null,ys), px=(x1-x0)*0.06||1, py=(y1-y0)*0.06||1; x0-=px;x1+=px;y0-=py;y1+=py;
    var X=function(v){ return P+(W-P-8)*(v-x0)/(x1-x0); }, Y=function(v){ return 8+(H-P-8)*(1-(v-y0)/(y1-y0)); };
    var g='<svg viewBox="0 0 '+W+' '+H+'" style="width:100%;height:auto;display:block"><defs><clipPath id="rotclip"><rect x="'+P+'" y="8" width="'+(W-P-8)+'" height="'+(H-P-8)+'"/></clipPath></defs>';
    [[X(m[1]),8,W-8,Y(m[0]),0],[X(m[1]),Y(m[0]),W-8,H-P,1],[P,8,X(m[1]),Y(m[0]),2],[P,Y(m[0]),X(m[1]),H-P,3]].forEach(function(q){ g+='<rect x="'+q[0]+'" y="'+q[1]+'" width="'+Math.max(0,q[2]-q[0])+'" height="'+Math.max(0,q[3]-q[1])+'" fill="'+QD[q[4]][1]+'" fill-opacity=".06"/>'; });
    g+='<text x="'+(W-12)+'" y="22" font-size="12" font-weight="800" text-anchor="end" fill="'+QD[0][1]+'">주도</text><text x="'+(W-12)+'" y="'+(H-P-8)+'" font-size="12" font-weight="800" text-anchor="end" fill="'+QD[1][1]+'">약해지는 중</text><text x="'+(P+6)+'" y="22" font-size="12" font-weight="800" fill="'+QD[2][1]+'">바닥 탈출</text><text x="'+(P+6)+'" y="'+(H-P-8)+'" font-size="12" font-weight="800" fill="'+QD[3][1]+'">소외</text>';
    g+='<line x1="'+X(m[1])+'" x2="'+X(m[1])+'" y1="8" y2="'+(H-P)+'" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="3 3"/><line x1="'+P+'" x2="'+(W-8)+'" y1="'+Y(m[0])+'" y2="'+Y(m[0])+'" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="3 3"/>';
    g+='<text x="'+((W+P)/2)+'" y="'+(H-6)+'" font-size="10" text-anchor="middle" fill="currentColor" fill-opacity=".6">→ 60일 수익률 (긴 흐름)</text><text x="10" y="'+((H-P)/2)+'" font-size="10" text-anchor="middle" fill="currentColor" fill-opacity=".6" transform="rotate(-90 10 '+((H-P)/2)+')">→ 20일 수익률 (최근 힘)</text>';
    inds.forEach(function(x,i){ var c=cur(x), q=quad(c,m), col=QD[q][1], on=MB.sel===x.n, op=MB.sel&&!on?'.25':'1';
      var d=''; x.pts.forEach(function(p){ if(p[0]==null)return; d+=(d?'L':'M')+X(p[1]).toFixed(1)+' '+Y(p[0]).toFixed(1); });
      var lab=on||(!MB.sel&&bigN.indexOf(x.n)>=0);
      g+='<g class="rotpt" data-n="'+E(x.n)+'" style="cursor:pointer" opacity="'+op+'"><title>'+E(x.n)+' · 20일 '+c[0]+'% · 60일 '+c[1]+'%</title><path clip-path="url(#rotclip)" d="'+d+'" fill="none" stroke="'+col+'" stroke-width="'+(on?2.5:1)+'" stroke-opacity="'+(on?.9:.22)+'"/>'
        +(on?x.pts.slice(0,-1).map(function(p,j){ return p[0]==null?'':'<circle cx="'+X(p[1])+'" cy="'+Y(p[0])+'" r="3" fill="'+col+'"/><text x="'+(X(p[1])+5)+'" y="'+(Y(p[0])-4)+'" font-size="9" fill="currentColor" fill-opacity=".7">'+R.offs[j]+'일 전</text>'; }).join(''):'')
        +'<circle cx="'+X(c[1])+'" cy="'+Y(c[0])+'" r="'+(on?7:Math.min(9,3+Math.sqrt(x.cnt)))+'" fill="'+col+'" fill-opacity=".85" stroke="#fff" stroke-width="1"/>'
        +(lab?'<text x="'+(X(c[1])+8)+'" y="'+(Y(c[0])+3)+'" font-size="'+(on?12:10)+'" font-weight="'+(on?800:600)+'" fill="currentColor">'+E(x.n)+'</text>':'')+'</g>'; });
    g+='</svg>';
    var rows=inds.map(function(x){ var c=cur(x), p=x.pts[0]; return {x:x,c:c,q:quad(c,m),pq:p[0]==null?null:quad(p,mAt[0])}; });
    var list=QD.map(function(qd,qi){ var rs=rows.filter(function(r){return r.q===qi;}).sort(function(a,b){return b.c[0]-a.c[0];});
      return '<div style="flex:1 1 280px;min-width:260px"><div style="font-weight:800;font-size:12.5px;color:'+qd[1]+'">'+qd[0]+' '+rs.length+'</div><div style="font-size:11px;color:var(--faint);margin-bottom:4px">'+qd[2]+'</div>'
        +(rs.length?rs.map(function(r){ var moved=r.pq!=null&&r.pq!==r.q?' <small style="color:var(--gold)">← 20일 전 '+QD[r.pq][0]+'</small>':'';
          return '<div class="rotrow" data-n="'+E(r.x.n)+'" style="display:flex;gap:6px;font-size:12px;padding:3px 0;border-bottom:1px solid var(--line);cursor:pointer'+(MB.sel===r.x.n?';font-weight:800':'')+'"><span style="flex:1">'+E(r.x.n)+' <small style="color:var(--faint)">'+r.x.cnt+'</small>'+moved+'</span><span>20일 '+pc(r.c[0],1)+'</span><span>60일 '+pc(r.c[1],1)+'</span></div>'; }).join(''):'<div style="font-size:12px;color:var(--faint)">없음</div>')+'</div>'; }).join('');
    var sel=MB.sel&&inds.find(function(x){return x.n===MB.sel;}), detail='';
    if(sel){ detail='<div class="scrbig" style="margin:10px 0"><div style="display:flex;align-items:center;gap:8px;margin-bottom:6px"><b>'+E(sel.n)+'</b><small style="color:var(--faint)">'+sel.cnt+'종목 · 거래대금 큰 순</small><a href="#" class="rotx" style="margin-left:auto;font-size:11px;color:var(--faint)">닫기</a></div>'
      +'<div style="font-size:11.5px;color:var(--sub);margin-bottom:6px">흐름: '+sel.pts.map(function(p,i){ return (R.offs[i]?R.offs[i]+'일 전':'오늘')+' '+(p[0]==null?'—':QD[quad(p,mAt[i])][0]); }).join(' → ')+'</div>'
      +'<div style="overflow-x:auto"><table class="scrtab"><thead><tr><th class="l">종목</th><th>점수</th><th>등락</th><th>20일</th><th>60일</th><th>상대강도</th></tr></thead><tbody>'
      +sel.top.map(function(c){ var r=nm[c]||{}; return '<tr class="rotgo" data-c="'+E(c)+'" style="cursor:pointer"><td class="l"><b>'+E(r.n||c)+'</b> <small style="color:var(--faint)">'+E(c)+'</small></td><td>'+(r.total==null?'—':r.total)+'</td><td>'+pc(r.day)+'</td><td>'+pc(r.r20,1)+'</td><td>'+pc(r.r60,1)+'</td><td>'+(r.rs==null?'—':r.rs)+'</td></tr>'; }).join('')+'</tbody></table></div></div>'; }
    el2.innerHTML=mbTabs()+'<div style="font-size:11.5px;color:var(--sub);margin-bottom:6px">점 = 업종 오늘 위치 (클수록 종목 많음, 이름은 큰 업종 12개만), 흐린 꼬리 = '+R.offs.filter(Boolean).join('·')+'거래일 전부터 지나온 길. 점에 마우스를 올리면 이름과 수익률이 나와요. 가운데 점선은 전체 업종의 중앙값이에요. 보통 <b>바닥 탈출 → 주도 → 약해지는 중 → 소외</b> 순서로 시계 방향으로 돕니다. 점이나 업종 이름을 누르면 종목이 나와요.</div>'
      +g+detail+'<div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:10px">'+list+'</div>'
      +'<div style="font-size:11px;color:var(--faint);margin-top:8px">'+_d2(B.date)+' 장 마감 기준 · 업종마다 거래대금 하한을 넘는 종목 3개 이상만 · 수익률은 업종 안 종목들의 중앙값</div>';
    mbBind(el2,renderRot);
    var pick=function(n){ MB.sel=MB.sel===n?null:n; renderRot(); };
    el2.querySelectorAll('.rotpt,.rotrow').forEach(function(t){ t.onclick=function(){ pick(t.getAttribute('data-n')); }; });
    var rx=el2.querySelector('.rotx'); if(rx)rx.onclick=function(e){ e.preventDefault(); MB.sel=null; renderRot(); };
    el2.querySelectorAll('.rotgo').forEach(function(tr){ tr.onclick=function(){ var c=tr.dataset.c, r=nm[c]||{}; if(MB.mkt==='US')openStock(c,{n:r.n,mk:r.mk}); else openStock(c); }; }); }); }
window.renderBreadth=renderBreadth; window.renderRot=renderRot;
/* ── 📈 트뷰 차트 (12/28 방진호 결정: 미국=트레이딩뷰 공식 위젯, 국내=트뷰 차트 엔진 + 한국투자 시세) ──
   트레이딩뷰 위젯은 외부 사이트에 한국거래소 시세를 안 내줘서("This symbol isn't available here") 국내는 엔진으로 그린다. */
var TV={tf:'D',ind:{ma:true,bb:false,rsi:true}}; try{ var _ti=JSON.parse(localStorage.getItem('aurTvInd')||'null'); if(_ti)TV.ind=Object.assign(TV.ind,_ti); }catch(e){}
function _tvDark(){ var t=document.documentElement.getAttribute('data-theme'); return t?t==='dark':matchMedia('(prefers-color-scheme:dark)').matches; }
function _tvScript(src,test){ return new Promise(function(ok,no){ if(test())return ok(); var s=document.createElement('script'); s.src=src; s.onload=function(){ test()?ok():no(new Error('load')); }; s.onerror=no; document.head.appendChild(s); }); }
var _TVX={NASDAQ:'NASDAQ',NAS:'NASDAQ',NYSE:'NYSE',NYS:'NYSE',AMEX:'AMEX',AMS:'AMEX'};
/* 거래소는 미국 점수 자료(거래소 코드)에서 찾고, 그래도 없으면(ETF 등) 거래소 없이 넘겨 트레이딩뷰가 스스로 찾게 한다.
   12/28 검증: 나스닥으로 고정하면 KO·SPY 가 '잘못된 심볼'로 떴다. */
function _tvSym(r){ var t=String(r.c).replace('/','.'); // r.mk 는 거래소 모르면 'NASDAQ' 기본값이 들어와 믿지 않는다(KO 실측)
  return _loadJ('feeds/stock-scores-us.json').then(function(j){ var e=j&&j.items&&j.items[r.c], m=e&&_TVX[e[13]]; return m?m+':'+t:t; }).catch(function(){ return t; }); }
function _tvUS(r,box){
  box.innerHTML='<div style="font-size:12px;color:var(--faint);margin-bottom:8px">트레이딩뷰 공식 차트 · 시세 15분 지연 · 왼쪽 도구로 선 긋기, 위쪽 <b>지표</b>에서 원하는 지표 추가 · <span id="tvSymL"></span></div><div id="tvUS" style="height:560px;border:1px solid var(--line);border-radius:10px;overflow:hidden"></div>';
  Promise.all([_tvScript('https://s3.tradingview.com/tv.js',function(){return !!window.TradingView;}),_tvSym(r)]).then(function(a){ var sym=a[1];
    if(!document.getElementById('tvUS'))return; var sl=document.getElementById('tvSymL'); if(sl)sl.textContent='종목 '+sym;
    new TradingView.widget({container_id:'tvUS',symbol:sym,interval:'D',timezone:'Asia/Seoul',locale:'kr',theme:_tvDark()?'dark':'light',autosize:true,allow_symbol_change:false,withdateranges:true,hide_side_toolbar:false,save_image:true,studies:['MASimple@tv-basicstudies']});
  }).catch(function(){ box.querySelector('#tvUS').innerHTML='<div style="padding:30px;color:var(--faint)">트레이딩뷰 차트를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.</div>'; }); }
function _tvSMA(c,n){ var o=[],s=0; for(var i=0;i<c.length;i++){ s+=c[i].close; if(i>=n)s-=c[i-n].close; if(i>=n-1)o.push({time:c[i].time,value:s/n}); } return o; }
function _tvBB(c,n,k){ var u=[],l=[]; for(var i=n-1;i<c.length;i++){ var s=0,q=0,j; for(j=i-n+1;j<=i;j++)s+=c[j].close; var m=s/n; for(j=i-n+1;j<=i;j++)q+=Math.pow(c[j].close-m,2); var sd=Math.sqrt(q/n); u.push({time:c[i].time,value:m+k*sd}); l.push({time:c[i].time,value:m-k*sd}); } return [u,l]; }
function _tvRSI(c,n){ var o=[],g=0,L=0; for(var i=1;i<c.length;i++){ var d=c[i].close-c[i-1].close, up=Math.max(d,0), dn=Math.max(-d,0); if(i<=n){ g+=up; L+=dn; if(i===n){ g/=n; L/=n; o.push({time:c[i].time,value:L?100-100/(1+g/L):100}); } } else { g=(g*(n-1)+up)/n; L=(L*(n-1)+dn)/n; o.push({time:c[i].time,value:L?100-100/(1+g/L):100}); } } return o; }
/* 한국투자 시세는 가끔 빈 응답(초당 호출 제한)이 와서 두 번까지 다시 묻는다 — 12/28 검증에서 주봉 1회 실패 */
function _tvGet(q){ var good=function(j){ return j&&j.candles&&j.candles.length>1; }, wait=function(ms){ return new Promise(function(ok){ setTimeout(ok,ms); }); };
  return proxyJson(q).then(function(j){ if(good(j))return j; return wait(1200).then(function(){ return proxyJson(q); }).then(function(j2){ if(good(j2))return j2; return wait(2500).then(function(){ return proxyJson(q); }); }); }); }
function _tvKR(r,box){
  if(!document.getElementById('tvCss')){ var st=document.createElement('style'); st.id='tvCss'; st.textContent='#tvKR table,#tvRSI table{border-collapse:collapse;margin:0}#tvKR td,#tvRSI td,#tvKR tr,#tvRSI tr{padding:0!important;border:0!important;background:none!important;height:auto!important;line-height:0}'; document.head.appendChild(st); } /* 사이트 표 스타일(모바일 td 여백)이 차트 표에 먹어 아래 날짜 줄이 잘리던 것 */
  var dark=_tvDark(), css=function(v,d){ return getComputedStyle(document.documentElement).getPropertyValue(v).trim()||d; };
  var UP=css('--up','#e5384d'), DN=css('--down','#2f6bff'), TX=dark?'#c9d1dc':'#475569', GR=dark?'rgba(255,255,255,.06)':'rgba(0,0,0,.06)';
  var btn=function(k,t,on){ return '<button class="scfil'+(on?' on':'')+'" data-'+k+'>'+t+'</button>'; };
  box.innerHTML='<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:8px">'
    +['D|일','W|주','M|월'].map(function(t){var p=t.split('|');return btn('tf="'+p[0]+'"',p[1],TV.tf===p[0]);}).join('')
    +'<span style="width:10px"></span>'+btn('ind="ma"','이평 5·20·60',TV.ind.ma)+btn('ind="bb"','볼린저',TV.ind.bb)+btn('ind="rsi"','RSI',TV.ind.rsi)
    +'<span id="tvLeg" style="margin-left:auto;font-size:12px;color:var(--sub)"></span></div>'
    +'<div id="tvKR" style="height:440px;border:1px solid var(--line);border-radius:10px 10px 0 0;overflow:hidden"></div>'
    +'<div id="tvRSI" style="height:120px;border:1px solid var(--line);border-top:0;border-radius:0 0 10px 10px;overflow:hidden;'+(TV.ind.rsi?'':'display:none')+'"></div>'
    +'<div id="tvCap" style="font-size:11px;color:var(--faint);margin-top:6px">불러오는 중…</div>';
  box.querySelectorAll('[data-tf]').forEach(function(b){ b.onclick=function(){ TV.tf=b.dataset.tf; _tvKR(r,box); }; });
  box.querySelectorAll('[data-ind]').forEach(function(b){ b.onclick=function(){ var k=b.dataset.ind; TV.ind[k]=!TV.ind[k]; try{localStorage.setItem('aurTvInd',JSON.stringify(TV.ind));}catch(e){} _tvKR(r,box); }; });
  var tf=TV.tf;
  Promise.all([_tvScript('https://unpkg.com/lightweight-charts@4.2.3/dist/lightweight-charts.standalone.production.js',function(){return !!window.LightweightCharts;}), _tvGet('/candles?mkt=KR&code='+encodeURIComponent(r.c)+'&tf='+tf+'&limit=100')]).then(function(a){
    var j=a[1], el=document.getElementById('tvKR'); if(!el||TV.tf!==tf)return;
    var cap=document.getElementById('tvCap');
    if(!j||!j.candles||j.candles.length<2){ cap.innerHTML='시세를 받지 못했어요. <a href="#" id="tvRetry" style="color:var(--gold);font-weight:700">다시 불러오기</a>'; var rt=document.getElementById('tvRetry'); if(rt)rt.onclick=function(e){ e.preventDefault(); _tvKR(r,box); }; return; }
    var seen={}, c=[], v=[];
    j.candles.forEach(function(k){ var t=new Date(+k[0]+9*36e5).toISOString().slice(0,10); if(seen[t])return; seen[t]=1; c.push({time:t,open:+k[1],high:+k[2],low:+k[3],close:+k[4]}); v.push({time:t,value:+k[5]||0,color:(+k[4]>=+k[1])?UP+'66':DN+'66'}); });
    c.sort(function(x,y){return x.time<y.time?-1:1;}); v.sort(function(x,y){return x.time<y.time?-1:1;});
    var LC=window.LightweightCharts, opt=function(h){ return {autoSize:true,layout:{background:{color:'transparent'},textColor:TX,fontFamily:'inherit'},grid:{vertLines:{color:GR},horzLines:{color:GR}},rightPriceScale:{borderColor:GR,minimumWidth:78},timeScale:{borderColor:GR,timeVisible:false},crosshair:{mode:0},localization:{locale:'ko-KR',priceFormatter:function(p){return p<0?'':Math.round(p).toLocaleString();}}}; };
    var ch=LC.createChart(el,opt(440));
    var cs=ch.addCandlestickSeries({upColor:UP,downColor:DN,borderUpColor:UP,borderDownColor:DN,wickUpColor:UP,wickDownColor:DN}); cs.setData(c);
    var vs=ch.addHistogramSeries({priceScaleId:'vol',priceFormat:{type:'volume'},lastValueVisible:false,priceLineVisible:false}); ch.priceScale('vol').applyOptions({scaleMargins:{top:.8,bottom:0}}); vs.setData(v);
    cs.priceScale().applyOptions({scaleMargins:{top:.06,bottom:.24}});
    var lines={};
    if(TV.ind.ma)[[5,'#f5a623'],[20,'#2f9e6e'],[60,'#8b5cf6']].forEach(function(m){ if(c.length>=m[0]){ var s=ch.addLineSeries({color:m[1],lineWidth:1.5,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false}); s.setData(_tvSMA(c,m[0])); lines['MA'+m[0]]=s; } });
    if(TV.ind.bb&&c.length>=20){ var bb=_tvBB(c,20,2); [bb[0],bb[1]].forEach(function(d,i){ var s=ch.addLineSeries({color:'#94a3b8',lineWidth:1,lineStyle:2,lastValueVisible:false,priceLineVisible:false,crosshairMarkerVisible:false}); s.setData(d); lines[i?'BB하단':'BB상단']=s; }); }
    var rc=null, rel=document.getElementById('tvRSI');
    if(TV.ind.rsi&&rel){ rc=LC.createChart(rel,opt(120)); rc.applyOptions({localization:{locale:'ko-KR',priceFormatter:function(p){return p.toFixed(0);}}}); var rs=rc.addLineSeries({color:'#8b5cf6',lineWidth:1.5,priceLineVisible:false,autoscaleInfoProvider:function(){return {priceRange:{minValue:0,maxValue:100}};}}); rs.setData(_tvRSI(c,14)); rs.createPriceLine({price:70,color:UP,lineWidth:1,lineStyle:2,axisLabelVisible:false}); rs.createPriceLine({price:30,color:DN,lineWidth:1,lineStyle:2,axisLabelVisible:false}); lines.RSI=rs;
      var sync=false; ch.timeScale().subscribeVisibleLogicalRangeChange(function(x){ if(sync||!x)return; sync=true; rc.timeScale().setVisibleLogicalRange(x); sync=false; }); rc.timeScale().subscribeVisibleLogicalRangeChange(function(x){ if(sync||!x)return; sync=true; ch.timeScale().setVisibleLogicalRange(x); sync=false; }); }
    var leg=document.getElementById('tvLeg'), last=c[c.length-1];
    function legend(t){ var k=c.find(function(x){return x.time===t;})||last, i=c.indexOf(k), p=i>0?c[i-1].close:k.open, ch2=p?(k.close-p)/p*100:0, col=ch2>=0?UP:DN, f=function(x){return Math.round(x).toLocaleString();};
      leg.innerHTML=k.time+' · 시 '+f(k.open)+' 고 '+f(k.high)+' 저 '+f(k.low)+' 종 <b style="color:'+col+'">'+f(k.close)+' ('+(ch2>=0?'+':'')+ch2.toFixed(2)+'%)</b>'; }
    legend(last.time); ch.subscribeCrosshairMove(function(pm){ var t=pm&&pm.time; if(t&&typeof t==='object')t=t.year+'-'+String(t.month).padStart(2,'0')+'-'+String(t.day).padStart(2,'0'); legend(t||last.time); });
    ch.timeScale().fitContent(); if(rc)rc.timeScale().fitContent();
    cap.textContent={D:'일봉',W:'주봉',M:'월봉'}[tf]+' '+c.length+'개 · 한국투자 시세'+(tf==='D'?'(장중 15초마다 갱신)':'')+' · 휠로 확대·축소, 끌어서 이동, 마우스를 올리면 그날 시가·고가·저가·종가 · 빨강 상승/파랑 하락';
    if(tf==='D'){ var live=setInterval(function(){ if(!document.body.contains(el)||TV.tf!==tf){ clearInterval(live); return; } var h=new Date(Date.now()+9*36e5), m=h.getUTCHours()*60+h.getUTCMinutes(), wd=h.getUTCDay(); if(wd===0||wd===6||m<540||m>935)return;
      proxyJson('/candles?mkt=KR&code='+encodeURIComponent(r.c)+'&tf=D&limit=2').then(function(q){ var k=q&&q.candles&&q.candles[q.candles.length-1]; if(!k||!document.body.contains(el))return; var t=new Date(+k[0]+9*36e5).toISOString().slice(0,10); if(t<last.time)return;
        var bar={time:t,open:+k[1],high:+k[2],low:+k[3],close:+k[4]}; if(t===last.time){ c[c.length-1]=bar; } else { c.push(bar); } last=c[c.length-1]; cs.update(Object.assign({},bar)); vs.update({time:t,value:+k[5]||0,color:(bar.close>=bar.open)?UP+'66':DN+'66'}); legend(last.time); }); },15000); }
    /* 크기는 autoSize 로 상자에 맞춤(모바일에서 아래 날짜 줄이 잘리던 것 12/28 수정) */
  }).catch(function(){ var cap=document.getElementById('tvCap'); if(cap)cap.textContent='차트 엔진을 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.'; }); }
window._renderTV=function(r,box){ if(!r||!box)return; if(r.ccy==='USD')_tvUS(r,box); else _tvKR(r,box); };
})();
