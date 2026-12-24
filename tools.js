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
   +'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:8px">'+area('reason','산 이유',e.reason,'예: 박스권 돌파 + 거래량 3배, 외국인·기관 동반 매수 3일째')+area('memo','메모 (선택)',e.memo,'예: 실적 발표 1/28, 그 전에 절반 정리')+'</div>'
   +'<div style="display:flex;gap:6px;margin-top:10px"><button class="scfil jfok" style="border-color:var(--gold);color:var(--gold);font-weight:800">저장</button><button class="scfil jfno">취소</button></div></div>'; }
function closeHTML(e,q){ var px=q&&q.px||'';
  return '<div style="margin-top:8px;padding:10px;border:1px dashed var(--line);border-radius:10px"><div style="font-weight:800;font-size:12.5px;margin-bottom:6px">정리 기록 — '+E(e.n)+'</div><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">'
   +fld('exitDate','정리일',today(),'date','',140)+fld('exitPx','정리가',px?(+px):'','number','',110)+'</div>'
   +'<div style="display:flex;margin-top:8px">'+area('exitNote','돌아보기 (한 줄)','','예: 목표가 도달해서 계획대로 / 손절선 깨졌는데 미루다 더 잃음')+'</div>'
   +'<div style="display:flex;gap:6px;margin-top:8px"><button class="scfil jcok" data-id="'+e.id+'" style="border-color:var(--gold);color:var(--gold);font-weight:800">정리 저장</button><button class="scfil jcno">취소</button></div></div>'; }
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
}
function collect(){ var o={}; document.querySelectorAll('#jForm .jf').forEach(function(x){ var k=x.dataset.k, v=x.value; o[k]=x.type==='number'?(v===''?null:+v):v; }); return o; }
function prefill(x){ quotes([x]).then(function(m){ var q=m[x.c], el=document.querySelector('#jrnlBox .jf[data-k="px"]'), h=document.getElementById('jfHint');
  if(q&&el&&!el.value){ el.value=q.px; if(JR.pre)JR.pre.px=q.px; }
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
        +(JR.close===e.id?closeHTML(e,q):'<div style="display:flex;gap:10px;margin-top:6px;font-size:11.5px"><a href="#" class="jclose" data-id="'+e.id+'" style="color:var(--gold);font-weight:800">정리 기록</a><a href="#" class="jedit" data-id="'+e.id+'" style="color:var(--faint)">고치기</a><a href="#" class="jdel" data-id="'+e.id+'" style="color:var(--faint)">지우기</a></div>')+'</div>'; }).join('');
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
    var host=document.getElementById('metGrid'); if(!host||!r||(r.tp==null&&r.rc==null))return;
    var old=document.getElementById('consCard'); if(old)old.remove();
    var rc=r.rc, lab=(window._rcTxt||String)(rc), pos=rc==null?null:Math.max(0,Math.min(100,(rc-1)/4*100));
    var d=document.createElement('div'); d.id='consCard'; d.className='card'; d.style.cssText='margin-top:12px;padding:12px 14px';
    d.innerHTML='<div style="display:flex;gap:18px;flex-wrap:wrap;align-items:center"><div><div style="font-size:11.5px;color:var(--faint)">🎯 증권사 평균 목표주가</div><div style="font-size:20px;font-weight:800">'+(r.tp==null?'—':money(r.tp,us))+(r.up==null?'':' <span style="font-size:14px">'+pc(r.up,1)+'</span>')+'</div><div style="font-size:11px;color:var(--faint)">현재가 대비 여력 · 최근 장 마감 기준</div></div>'
      +(rc==null?'':'<div style="flex:1;min-width:220px"><div style="font-size:11.5px;color:var(--faint)">투자의견 평균 <b style="color:var(--text)">'+E(lab)+'</b> ('+rc.toFixed(2)+' / 5)</div>'
        +'<div style="position:relative;height:8px;border-radius:4px;margin:8px 0 3px;background:linear-gradient(90deg,#3b82f6,#9ca3af 50%,#e5384d)"><i style="position:absolute;left:calc('+pos+'% - 6px);top:-3px;width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid var(--text)"></i></div>'
        +'<div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--faint)"><span>적극 매도</span><span>중립</span><span>적극 매수</span></div></div>')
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
        +'<div style="font-size:11px;color:var(--faint);margin-top:6px">현재가는 실시간 시세, 목표가·의견·배당률·점수·RSI는 최근 장 마감 기준. 보유 종목은 📝 매매일지(수량 포함)와 AI 차트 분석에 저장한 평단에서 모아요.</div>';
      el.querySelectorAll('tr[data-c]').forEach(function(tr){ tr.onclick=function(){ var r=rows.find(function(x){return x.c===tr.dataset.c;}); if(r&&typeof openStock==='function')openStock(r.c,r.us?{n:r.n,mk:r.mk}:undefined); }; });
    });
  });
}
window.renderPf=renderPf;
window.renderCmp=renderCmp;
window.renderJournal=renderJournal;
})();
