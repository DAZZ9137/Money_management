// ───────── 투자 메뉴(요약·현황 분석·매매 이력·시장 지표) ─────────
// 화면 코드는 미리보기 6~7차에서 확정한 구성 그대로. 아래 ivBuild()가 앱 실제 자료(증권사 PDF·ETF쇼핑·월말 시세·시장 지표)를
// 화면 코드가 쓰는 형태(P·G)로 바꿔 넣는다. 화면 코드는 이 함수 안에 갇혀 있어 앱의 다른 이름과 겹치지 않는다.
const IV_APP = () => S;
const IV = (() => {
// ───────── 기본 ─────────
const $=s=>document.querySelector(s);
let M=[],N=0,LAST=-1,FX=1,TODAY='',G={};
const ymd=i=>'20'+M[i].slice(0,2)+'-'+M[i].slice(3);
const mIdx=d=>{const k=d.slice(2,4)+'.'+d.slice(5,7);const i=M.indexOf(k);return i>=0?i:(d<ymd(0)?0:LAST)};
const won=v=>v==null||!isFinite(v)?'-':Math.round(v).toLocaleString('ko-KR');
const man=v=>{if(v==null||!isFinite(v))return'-';const a=Math.abs(v),s=v<0?'−':'';return a>=1e8?s+(a/1e8).toFixed(2)+'억':a>=1e4?s+Math.round(a/1e4).toLocaleString('ko-KR')+'만':s+Math.round(a).toLocaleString('ko-KR')};
const sgn=v=>v>0?'+':v<0?'−':'';
const pct=(v,d=2)=>v==null||!isFinite(v)?'-':sgn(v)+Math.abs(v).toFixed(d)+'%';
const smon=v=>v==null||!isFinite(v)?'-':sgn(v)+man(Math.abs(v));
const cls=v=>v>0?'up':v<0?'dn':'';
const sum=a=>a.reduce((s,x)=>s+(x||0),0);
const dfmt=d=>d.slice(2).replace(/-/g,'.');
const hb=k=>`<button class="hb" type="button" data-term="${k}" aria-label="${k} 설명">ⓘ</button>`;
const NA=why=>`<div class="na-box"><b>계산 불가</b> — ${why}</div>`;
const qb=(terms,title)=>`<button class="qb" type="button" data-qt="${terms.join('|')}" data-qn="${title}" aria-label="${title} 용어 설명">?</button>`;
const sec=(title,terms,small,body,extra='')=>`<section class="card"${extra}><h2>${title}${small?` <small>${small}</small>`:''}${qb(terms,title.replace(/<[^>]+>/g,''))}</h2>${body}</section>`;
const ETF=/KODEX|TIGER|VOO|QQQ|SCHD|TQQQ|SOXL|SGOV/;
// ───────── 데이터 ─────────
let P={};
// ───────── 상태 ─────────
const S={menu:'sum',who:'me',tab:'all',owner:'all',acct:'all',per:'1y',from:'',to:'',ex:{mk:new Set(),ty:new Set(),at:new Set()},dfOpen:false,
 chart:'asset',hv:'stock',sort:'val',dir:-1,ix:'A',std:null,txk:'all',txq:'',mkr:'ytd',mon:''};
const PERS=[['1m','1개월',1],['3m','3개월',3],['6m','6개월',6],['ytd','올해'],['1y','1년',12],['2y','2년',24],['3y','3년',36],['5y','5년',60],['all','전체'],['mon','월 선택'],['cus','직접 설정']];
function rng(){
 let a,b=LAST,d0,d1=TODAY;
 if(S.per==='cus'){d0=S.from;d1=S.to;if(d1<d0)[d0,d1]=[d1,d0];a=mIdx(d0);b=mIdx(d1)}
 else if(S.per==='mon'){const[y,m]=S.mon.split('-').map(Number);d0=S.mon+'-01';d1=`${S.mon}-${String(new Date(y,m,0).getDate()).padStart(2,'0')}`;a=b=mIdx(d0)}
 else{const p=PERS.find(x=>x[0]===S.per);a=S.per==='ytd'?ytdI():S.per==='all'?0:Math.max(0,LAST-p[2]+1);d0=ymd(a)+'-01'}
 const label=S.per==='cus'?`${dfmt(d0)}~${dfmt(d1)}`:S.per==='mon'?`${S.mon.slice(0,4)}년 ${+S.mon.slice(5)}월`:PERS.find(x=>x[0]===S.per)[1];
 const cs=Math.max(0,Math.min(a,b-1));
 return{a,b,cs,d0,d1,label,ml:`${M[a]}~${M[b]}`,months:b-a+1};
}
const inR=(d,R)=>d>=R.d0&&d<=R.d1;
function accSel(p){return p.accts.filter(a=>(S.owner==='all'||a.owner===S.owner)&&(S.acct==='all'||a.id===S.acct)&&!S.ex.at.has(a.type))}
const mkName=mk=>mk==='KR'?'국내':'미국';
const rowPass=(mk,ty)=>!S.ex.mk.has(mkName(mk))&&!S.ex.ty.has(ty);
const typeOf=n=>{for(const p of Object.values(P)){const h=p.hold.find(x=>x[0]===n);if(h)return h[3]}return ETF.test(n)?'ETF':'개별주'};
function data(){
 const p=P[S.who],acc=accSel(p),ids=acc.map(a=>a.id),idS=new Set(ids);
 const rows=p.hold.filter(h=>idS.has(h[5])&&rowPass(h[2],h[3])).map(h=>{const[n,code,mk,type,sector,acct,q,avg,px,fxb]=h;const us=mk==='US';const cost=q*avg*(us?fxb:1),val=q*px*(us?FX:1);const a=p.accts.find(x=>x.id===acct);return{n,code,mk,type,sector,acct,an:a.name,owner:a.owner,atype:a.type,q,avg,px,cost,val,pl:val-cost,us,fxb}});
 const cash=p.cash?sum(ids.map(id=>p.cash[id])):null;
 return{p,acc,ids,rows,cash};
}
function series(p,ids){
 const A=p.grade==='A',z=()=>Array(N).fill(0),o={dep:z(),tot:z(),cash:A?z():null,us:z()};
 ids.forEach(id=>{const s=p.ser[id];for(let i=0;i<N;i++){o.dep[i]+=A?s.dep[i]:s.nb[i];o.tot[i]+=A?s.tot[i]:s.val[i];if(A)o.cash[i]+=s.cash[i];o.us[i]+=s.us[i]}});
 o.val=o.tot.map((t,i)=>t-(A?o.cash[i]:0));o.kr=o.val.map((v,i)=>v-o.us[i]);
 o.flow=o.dep.map((d,i)=>i?d-o.dep[i-1]:d);
 o.pl=o.tot.map((t,i)=>i?t-o.tot[i-1]-o.flow[i]:0);
 // 월 수익률: 전월 말 가치가 10만 원 미만이면 기준이 너무 작아 계산하지 않고, 한 달 ±100%를 넘는 값은 자료 시차로 보고 뺀다(곱해 나가는 값이 터지지 않게)
 o.r=o.tot.map((t,i)=>{if(!i||o.tot[i-1]<1e5)return 0;const r=o.pl[i]/o.tot[i-1];return Math.abs(r)>1?0:r});
 return o;
}
const twr=(s,a,b)=>{let x=1;for(let i=Math.max(a,1);i<=b;i++)x*=1+s.r[i];return(x-1)*100};
const perPL=(s,a,b)=>sum(s.pl.slice(Math.max(a,1),b+1));
function sellsSel(p,ids,R){const S_=new Set(ids);return p.sells.filter(x=>S_.has(x[1])&&(!R||inR(x[0],R))&&rowPass(x[4],typeOf(x[2]))).map(x=>{const us=x[4]==='US';const amt=x[5]*x[6]*(us?FX:1);return{d:x[0],acct:x[1],n:x[2],code:x[3],mk:x[4],q:x[5],px:x[6],amt,real:x[7],days:x[8],left:x[9],now:x[10],cost:amt-x[7],us}})}
function divsSel(p,ids,R){if(!p.divs)return null;const S_=new Set(ids);return p.divs.filter(x=>S_.has(x[1])&&(!R||inR(x[0],R)))}
// ───────── 그래프 (그린 뒤 실제 폭에 맞춰 다시 계산) ─────────
const CH=[];const chart=sp=>{CH.push(sp);return`<div class="cw" data-ch="${CH.length-1}"></div>`};
const AX=58;
function txtW(s,fs=10.5){let w=0;for(const ch of String(s))w+=/[ㄱ-힝]/.test(ch)?fs*1.05:/[,.]/.test(ch)?fs*.35:ch===' '?fs*.3:/[+−%~]/.test(ch)?fs*.72:fs*.66;return w+6}
function nice(x){const e=Math.pow(10,Math.floor(Math.log10(x||1))),f=x/e;return(f<=1?1:f<=2?2:f<=5?5:10)*e}
function scale(vals){let lo=Math.min(0,...vals),hi=Math.max(0,...vals);if(hi===lo)hi=lo+1;const st=nice((hi-lo)/4);return{lo:Math.floor(lo/st)*st,hi:Math.ceil(hi/st)*st,st}}
function legend(items){return`<div class="legend">${items.map((it,j)=>`<button type="button" data-ser="${j}"><i style="background:${it.c}${it.ln?';height:3px':''}"></i>${it.name}</button>`).join('')}</div>`}
function barSVG(sp,avail,mul=1){
 const{labels,series,signed,strip=[],fmt=man,h=220}=sp,n=labels.length,ns=series.length,FS=11;let miss=0;
 const lw=Math.max(18,...series.flatMap(s=>s.v.map(v=>v==null?0:txtW(fmt(v),FS))));
 const xw=Math.max(...labels.map(l=>txtW(l,11)));
 const sw=strip.length?Math.max(...strip.flatMap(st=>st.v.map(v=>txtW(st.fmt(v))))):0;
 const avW=Math.max(220,avail-AX);
 let gw=(avW-lw)/n;const need=Math.max(ns>1?lw+4:lw+10,sw+8,xw+6,ns*16+10)*mul;if(gw<need)gw=need;
 const PD=Math.ceil(lw/2),W=Math.ceil(gw*n)+2*PD,bw=Math.min(40,(gw-10)/ns);
 const vals=series.flatMap(s=>s.v).filter(v=>v!=null);const{lo,hi,st}=scale(vals);
 const SH=strip.length*16,LV=ns>1?3:1,lab=16*LV+4,T=SH+(SH?10:4)+lab,Bm=24+(lo<0?lab:0),H=h+T+(lo<0?lab:0);
 const y=v=>T+(H-T-Bm)*(1-(v-lo)/(hi-lo));
 let g='',ax='',tx='';const boxes=[];
 const hit=(x0,x1,y0,y1)=>boxes.some(b=>x0<b[1]&&x1>b[0]&&y0<b[3]&&y1>b[2]);
 for(let v=lo;v<=hi+1e-9;v+=st){g+=`<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/>`;ax+=`<text x="${AX-6}" y="${y(v)+4}" font-size="10.5" text-anchor="end">${fmt(v)}</text>`}
 g+=`<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line)" stroke-width="1.5"/>`;
 strip.forEach((s_,k)=>{const yy=14+k*16;ax+=`<text class="sn" x="4" y="${yy}" font-size="10.5">${s_.name}</text>`;g+=`<line x1="0" x2="${W}" y1="${yy+4}" y2="${yy+4}" stroke="var(--grid)" stroke-dasharray="2 3"/>`;s_.v.forEach((v,i)=>{g+=`<text class="${s_.tone?cls(v):''}" x="${gw*i+gw/2}" y="${yy}" font-size="10.5" font-weight="700" text-anchor="middle">${v==null?'-':s_.fmt(v)}</text>`})});
 // 막대 먼저, 숫자는 높이가 큰 막대부터 자리 배정
 const L_=[];
 series.forEach((s,j)=>s.v.forEach((v,i)=>{if(v==null)return;const x=gw*i+gw/2-bw*ns/2+j*bw,c=signed?(v>=0?'var(--up)':'var(--dn)'):s.c;
  g+=`<rect class="s${j}" x="${x+1}" y="${Math.min(y(v),y(0))}" width="${Math.max(1,bw-2)}" height="${Math.max(1,Math.abs(y(v)-y(0)))}" rx="2" fill="${c}"><title>${labels[i]} ${s.name} ${fmt(v)}</title></rect>`;
  L_.push({j,i,v,cx:x+bw/2,t:fmt(v),w:txtW(fmt(v),FS)})}));
 if(ns>1){for(let i=0;i<n;i++){const grp=L_.filter(l=>l.i===i);if(grp.length<2||!grp.every(l=>l.v>0))continue;const m=Math.min(...grp.map(l=>y(0)-y(l.v))),gap=.5/(grp.length-1);if(m*gap<FS+6)continue;
   grp.forEach(l=>{const fr=.18+gap*l.j,ty=y(0)-m*fr+FS/2-1;l.fixed=ty;boxes.push([l.cx-l.w/2,l.cx+l.w/2,ty-FS-2,ty+4]);tx+=`<text class="s${l.j} vl" x="${l.cx}" y="${ty}" font-size="${FS}" text-anchor="middle">${l.t}</text>`})}}
 L_.filter(l=>l.fixed==null).forEach(l=>{const top=y(l.v),z=y(0),len=Math.abs(top-z),inside=len>FS+8;
  const cands=l.v>=0?[top-4,...(inside?[top+FS+4]:[]),top-4-16,top-4-32,...(len>3*FS+8?[top+FS+4+16]:[])]:[top+FS+4,...(inside?[top-4]:[]),top+FS+4+16,top+FS+4+32];
  let ty=null;for(const c of cands){const x0=l.cx-l.w/2,x1=l.cx+l.w/2;if(!hit(x0,x1,c-FS-2,c+4)){ty=c;break}}if(ty==null){miss++;ty=cands[0]}
  boxes.push([l.cx-l.w/2,l.cx+l.w/2,ty-FS-2,ty+4]);
  tx+=`<text class="s${l.j} vl" x="${l.cx}" y="${ty}" font-size="${FS}" text-anchor="middle">${l.t}</text>`});
 if(miss&&mul<6)return barSVG(sp,avail,mul*1.35);
 labels.forEach((l,i)=>{g+=`<text x="${gw*i+gw/2}" y="${H-7}" font-size="11" text-anchor="middle">${l}</text>`});
 const lg=series.length>1||signed?legend(series.map(s=>({name:s.name,c:signed?'linear-gradient(90deg,var(--up) 50%,var(--dn) 50%)':s.c}))):'';
 return`${lg}<div class="cs"><svg class="ax" width="${AX}" height="${H}" viewBox="0 0 ${AX} ${H}">${ax}</svg><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="막대 그래프"><g transform="translate(${PD},0)">${g}${tx}</g></svg></div>${W>avW+2?'<p class="scr">← 옆으로 밀어 이전 달 보기 · 최근 달이 오른쪽</p>':''}`;
}
function lineSVG(sp,avail,mul=1){
 const{labels,lines,fmt,h=220}=sp,n=labels.length,nl=lines.length;
 const lw=Math.max(...lines.flatMap(l=>l.v.map(v=>v==null?0:txtW(fmt(v)))));
 const avW=Math.max(220,avail-AX),padL=lw/2+4,padR=lw/2+6;
 let gap=(avW-padL-padR)/Math.max(1,n-1);if(gap<(lw+8)*mul)gap=(lw+8)*mul;
 const W=Math.ceil(padL+padR+gap*(n-1)),x=i=>padL+gap*i;
 const all=lines.flatMap(l=>l.v).filter(v=>v!=null);let lo=Math.min(...all),hi=Math.max(...all);const st=nice((hi-lo)/4||1);lo=Math.floor(lo/st)*st;hi=Math.ceil(hi/st)*st;if(hi===lo)hi=lo+st;
 const T=14+nl*13,B=24+nl*8,H=h+T+nl*8,y=v=>T+(H-T-B)*(1-(v-lo)/(hi-lo));
 let g='',ax='';for(let v=lo;v<=hi+1e-9;v+=st){g+=`<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/>`;ax+=`<text x="${AX-6}" y="${y(v)+4}" font-size="10.5" text-anchor="end">${fmt(v)}</text>`}
 lines.forEach((l,j)=>{g+=`<polyline class="s${j}" points="${l.v.map((v,i)=>v==null?'':x(i)+','+y(v)).join(' ')}" fill="none" stroke="${l.c}" stroke-width="2.2" ${l.dash?'stroke-dasharray="5 4"':''}/>`;l.v.forEach((v,i)=>{if(v!=null)g+=`<circle class="s${j}" cx="${x(i)}" cy="${y(v)}" r="2.8" fill="${l.c}"><title>${labels[i]} ${l.name} ${fmt(v)}</title></circle>`})});
 const bx=[];let miss=0;const hit=(a,b,c,d)=>bx.some(q=>a<q[1]&&b>q[0]&&c<q[3]&&d>q[2]);
 for(let i=0;i<n;i++){lines.map((l,j)=>({j,v:l.v[i]})).filter(o=>o.v!=null).sort((a,b)=>y(a.v)-y(b.v)).forEach(o=>{const t=fmt(o.v),w=txtW(t),xx=x(i),py=y(o.v);const cands=[py-7,py+16,py-23,py+32,py-39,py+48];let ly=null;for(const c of cands){if(!hit(xx-w/2,xx+w/2,c-12,c+4)){ly=c;break}}if(ly==null){miss++;ly=cands[0]}bx.push([xx-w/2,xx+w/2,ly-12,ly+4]);g+=`<text class="s${o.j} vl" x="${xx}" y="${ly}" font-size="10.5" text-anchor="middle" style="fill:${nl>1?lines[o.j].c:'var(--ink)'}">${t}</text>`})}
 if(miss&&mul<6)return lineSVG(sp,avail,mul*1.35);
 labels.forEach((lb,i)=>{g+=`<text x="${x(i)}" y="${H-7}" font-size="11" text-anchor="middle">${lb}</text>`});
 return`${nl>1?legend(lines.map(l=>({name:l.name,c:l.c,ln:1}))):''}<div class="cs"><svg class="ax" width="${AX}" height="${H}" viewBox="0 0 ${AX} ${H}">${ax}</svg><svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="선 그래프">${g}</svg></div>${W>avW+2?'<p class="scr">← 옆으로 밀어 이전 기간 보기</p>':''}`;
}
function sparkSVG(sp,avail){
 const{pts,fmt}=sp,W=Math.max(100,avail),H=104,T=14,B=38;if(pts.length<2)return'<p class="note">자료 부족</p>';const vs=pts.map(p=>p[1]);const lo=Math.min(...vs),hi=Math.max(...vs)||1;
 const x=i=>4+(W-8)*i/Math.max(1,pts.length-1),y=v=>T+(H-T-B)*(1-(v-lo)/((hi-lo)||1));
 const up=vs.at(-1)>=vs[0],c=up?'var(--up)':'var(--dn)';const im=vs.indexOf(hi),il=vs.indexOf(lo);
 const tx=(i,v,dy,lab)=>{const xx=x(i);const an=xx<50?'start':xx>W-50?'end':'middle';return`<text class="vl" x="${xx}" y="${y(v)+dy}" font-size="10" text-anchor="${an}">${lab} ${fmt(v)}</text>`};
 const days=(Date.parse(pts.at(-1)[0])-Date.parse(pts[0][0]))/864e5;
 const key=d=>days<=45?d:days<=800?d.slice(0,7):days<=2000?d.slice(0,5)+String(Math.floor((+d.slice(5,7)-1)/3)):d.slice(0,5)+String(Math.floor((+d.slice(5,7)-1)/6));
 const lab=d=>days<=45?`${+d.slice(5,7)}.${+d.slice(8,10)}`:`${d.slice(2,4)}.${+d.slice(5,7)}`;
 const cand=[];pts.forEach((p,i)=>{if(i===0||key(p[0])!==key(pts[i-1][0]))cand.push(i)});
 const MIN=days>800?29:33;let step=1;while(cand.length/step>1&&(W-8)/(cand.length/step)<MIN)step++;
 let ticks='',px=-99;cand.filter((_,k)=>k%step===0).forEach(i=>{const xx=x(i);if(xx>W-12||xx-px<MIN)return;px=xx;ticks+=`<line x1="${xx}" x2="${xx}" y1="${H-20}" y2="${H-16}" stroke="var(--line)"/><text x="${Math.max(xx,11)}" y="${H-4}" font-size="${days>800?9:9.5}" text-anchor="middle">${lab(pts[i][0])}</text>`});
 return`<svg class="spk" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" data-n="${pts.length}"><line x1="4" x2="${W-4}" y1="${H-20}" y2="${H-20}" stroke="var(--grid)"/><polyline points="${pts.map((p,i)=>x(i)+','+y(p[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="1.6"/>${tx(im,hi,-4,'최고')}${tx(il,lo,12,'최저')}${ticks}<g class="tip" style="display:none"><line y1="${T+2}" y2="${H-20}" stroke="var(--ink)" stroke-dasharray="3 3"/><circle r="3.5" fill="var(--ink)"/><rect class="bub" rx="6" height="30" fill="var(--ink)"/><text class="t1" font-size="10" style="fill:var(--card)"></text><text class="t2" font-size="11.5" font-weight="800" style="fill:var(--card)"></text></g><rect class="hit" x="0" y="0" width="${W}" height="${H}" fill="transparent" style="cursor:crosshair"/></svg>`;
}
function sparkTip(e){const svg=e.target.closest('svg.spk');if(!svg)return;const el=svg.closest('.cw'),sp=CH[+el.dataset.ch],pts=sp.pts,W=+svg.getAttribute('width'),H=104,T=14,B=38;const r=svg.getBoundingClientRect(),cx=(e.clientX-r.left)*W/r.width;const i=Math.max(0,Math.min(pts.length-1,Math.round((cx-4)/(W-8)*(pts.length-1))));const vs=pts.map(p=>p[1]),lo=Math.min(...vs),hi=Math.max(...vs);const xx=4+(W-8)*i/Math.max(1,pts.length-1),yy=T+(H-T-B)*(1-(pts[i][1]-lo)/((hi-lo)||1));
 const g=svg.querySelector('.tip');g.style.display='';g.querySelector('line').setAttribute('x1',xx);g.querySelector('line').setAttribute('x2',xx);const c=g.querySelector('circle');c.setAttribute('cx',xx);c.setAttribute('cy',yy);
 const t1=g.querySelector('.t1'),t2=g.querySelector('.t2');t1.textContent=pts[i][0].replace(/-/g,'.');t2.textContent=sp.fmt(pts[i][1]);const bw=Math.max(t1.getComputedTextLength(),t2.getComputedTextLength())+14;
 let bx=Math.min(Math.max(xx-bw/2,1),W-bw-1);const by=yy>H/2-6?2:H-20-32;const bb=g.querySelector('.bub');bb.setAttribute('x',bx);bb.setAttribute('y',by);bb.setAttribute('width',bw);t1.setAttribute('x',bx+7);t1.setAttribute('y',by+12);t2.setAttribute('x',bx+7);t2.setAttribute('y',by+25);
 g.querySelector('line').setAttribute('y1',by===2?32:T);g.querySelector('line').setAttribute('y2',by===2?H-20:by)}
document.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')sparkTip(e)});document.addEventListener('pointerdown',e=>{if(e.target.closest('svg.spk'))sparkTip(e);else document.querySelectorAll('#ivr svg.spk .tip').forEach(t=>t.style.display='none')});
document.addEventListener('pointerout',e=>{const svg=e.target.closest&&e.target.closest('svg.spk');if(svg&&e.pointerType==='mouse'&&!svg.contains(e.relatedTarget))svg.querySelector('.tip').style.display='none'});
function drawCharts(){document.querySelectorAll('#ivr .cw[data-ch]').forEach(el=>{const sp=CH[+el.dataset.ch];const w=el.clientWidth;el.innerHTML=sp.type==='line'?lineSVG(sp,w):sp.type==='spark'?sparkSVG(sp,w):barSVG(sp,w);const sc=el.querySelector('.cs');if(sc)sc.scrollLeft=sc.scrollWidth})}
let rzT;addEventListener('resize',()=>{clearTimeout(rzT);rzT=setTimeout(drawCharts,150)});
function donut(items,center,sub){
 const tot=sum(items.map(i=>i.v))||1;let a=-Math.PI/2,g='';
 items.forEach(it=>{const d=it.v/tot*Math.PI*2;if(d<=0)return;const a2=a+d,r=60,ri=38,big=d>Math.PI?1:0,p=(rr,an)=>[75+rr*Math.cos(an),75+rr*Math.sin(an)];const[x1,y1]=p(r,a),[x2,y2]=p(r,a2-1e-4),[x3,y3]=p(ri,a2-1e-4),[x4,y4]=p(ri,a);g+=`<path d="M${x1},${y1}A${r},${r} 0 ${big} 1 ${x2},${y2}L${x3},${y3}A${ri},${ri} 0 ${big} 0 ${x4},${y4}Z" fill="${it.c}"><title>${it.n} ${won(it.v)}원 ${(it.v/tot*100).toFixed(1)}%</title></path>`;a=a2});
 g+=`<text x="75" y="73" font-size="15" font-weight="800" text-anchor="middle" style="fill:var(--ink)">${center}</text><text x="75" y="90" font-size="10" text-anchor="middle">${sub}</text>`;
 return`<div class="donut"><svg viewBox="0 0 150 150" role="img" aria-label="도넛 그래프">${g}</svg><div class="dl">${items.map(it=>`<div><i style="background:${it.c}"></i><span title="${it.n}">${it.n}</span><em>${man(it.v)}<b>${(it.v/tot*100).toFixed(1)}%</b></em></div>`).join('')}</div></div>`;
}
const PAL=['#243B6B','#2C7AB8','#E8553A','#F2B183','#8B95A1','#13795B','#7048E8','#B25E09'];
function hbars(items,fmt){const mx=Math.max(...items.map(i=>Math.abs(i.v)),1);return`<div class="hbar">${items.map(it=>`<div><span title="${it.n}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${it.n}</span><div class="t"><span style="width:${Math.abs(it.v)/mx*100}%;background:${it.c||(it.v>=0?'var(--up)':'var(--dn)')}"></span></div><b class="${it.cls||''}">${fmt(it)}</b></div>`).join('')}</div>`}
// ───────── 필터 · 메뉴 ─────────
const MENUS={sum:['① 투자 요약',[['all','종합'],['own','명의자별'],['acct','계좌별'],['type','계좌 유형별']]],anal:['② 현황 분석',[['hold','보유 종목'],['alloc','자산배분'],['perf','투자성과'],['risk','위험관리']]],trade:['③ 매매 이력',[['tx','전체 거래'],['real','실현손익'],['ana','매매 분석'],['div','배당·이자'],['flow','입출금']]],mkt:['시장 지표',[['mk','지수·환율·원자재']]]};
function renderFilters(){
 const f=$('#iv-filters');if(S.menu==='mkt'){f.style.display='none';return}f.style.display='';
 const p=P[S.who],owners=[...new Set(p.accts.map(a=>a.owner))],acc=p.accts.filter(a=>S.owner==='all'||a.owner===S.owner);
 const types=[...new Set(p.accts.map(a=>a.type))],R=rng(),tr=S.menu==='trade';
 const exN=S.ex.mk.size+S.ex.ty.size+S.ex.at.size;
 const ck=(g,v)=>`<label><input type="checkbox" data-dfg="${g}" value="${v}" ${S.ex[g].has(v)?'':'checked'}>${v}</label>`;
 const point=['hold','risk'].includes(S.tab);
 const wheel=(key,list,cur,unit)=>`<div class="whw"><div class="wh" data-wh="${key}" data-cur="${list.indexOf(cur)}" tabindex="0" aria-label="${unit} 선택"><div class="whp"></div>${list.map(v=>`<div class="whi">${v}${unit}</div>`).join('')}<div class="whp"></div></div></div>`;
 const YRS=[...new Set(M.map(m=>2000+ +m.slice(0,2)))],MS=[...Array(12)].map((_,i)=>i+1),DS=[...Array(31)].map((_,i)=>i+1);
 const cus=S.per==='mon'?`<div class="cus"><div class="whg"><span class="whl">볼 달</span>${wheel('my',YRS,+S.mon.slice(0,4),'년')}${wheel('mm',MS,+S.mon.slice(5,7),'월')}</div><span class="note" style="margin:0">위아래로 밀어 한 달 고르기 · 그달 1일~말일</span></div>`
 :S.per==='cus'?`<div class="cus"><label class="fl">시작일<input type="date" id="iv-cf" value="${S.from}" min="${ymd(0)}-01" max="${TODAY}"></label><span class="whs">~</span><label class="fl">종료일<input type="date" id="iv-ct" value="${S.to}" min="${ymd(0)}-01" max="${TODAY}"></label><span class="note" style="margin:0">눌러서 달력에서 고르기${tr?' · 거래일 기준':' · 월 단위 화면은 시작일이 든 달 ~ 종료일이 든 달'}</span></div>`:'';
 const chips=[...[...S.ex.mk].map(v=>'시장 '+v),...[...S.ex.ty].map(v=>v),...[...S.ex.at].map(v=>v)].map(v=>`<span class="xchip">${v} 제외</span>`).join('');
 f.innerHTML=`<div class="fr fr1">
 ${owners.length>1?`<label class="fl">명의자<select id="iv-fo"><option value="all">전체 (${owners.join('·')})</option>${owners.map(o=>`<option ${S.owner===o?'selected':''}>${o}</option>`).join('')}</select></label>`:''}
 <label class="fl">계좌<select id="iv-fa"><option value="all">전체 계좌 (${acc.length}개)</option>${acc.map(a=>`<option value="${a.id}" ${S.acct===a.id?'selected':''}>${a.name} · ${a.type}</option>`).join('')}</select></label>
 <div class="fl"><span>상세 필터</span><details class="df" ${S.dfOpen?'open':''}><summary class="${exN?'act':''}">${exN?`${exN}개 제외`:'전체 선택됨'} <span aria-hidden="true">▾</span></summary><div class="dfp" role="dialog" aria-label="상세 필터">
 <div class="r"><b>시장</b>${ck('mk','국내')}${ck('mk','미국')}</div>
 <div class="r"><b>자산 유형</b>${ck('ty','개별주')}${ck('ty','ETF')}</div>
 <div class="r"><b>계좌 유형</b>${types.map(t=>ck('at',t)).join('')}</div>
 <div class="r rb"><button class="btn" type="button" id="iv-dfr" style="min-height:32px">모두 선택</button><button class="btn" type="button" id="iv-dfc" style="min-height:32px">닫기</button></div></div></details></div>
 <div class="asof"><span class="grade g${p.grade}">${p.grade}</span> 데이터 품질 ${p.grade}등급 (${p.src}) ${hb('데이터 품질 등급')}<br>${p.asof}</div></div>
 ${point?`<div class="fr fr2"><span class="note" style="margin:0">조회 기간 없음 — 이 탭은 <b>현재 기준(${G.ASOF})</b> 값입니다. 기간별 변화는 투자성과·매매 이력에서 봅니다.</span></div>`:`<div class="fr fr2"><div class="fl" style="flex:1 1 100%"><span>조회 기간 <b style="color:var(--ink)">${R.label}</b> (${tr?dfmt(R.d0)+'~'+dfmt(R.d1):R.ml})${S.tab==='alloc'?' · <span class="badge est">월별 자산배분 변화 그래프에만 적용</span>':''}</span><div class="pwrap"><div class="pseg">${PERS.map(([k,l])=>`<button type="button" data-per="${k}" class="${S.per===k?'on':''}${S.pop===k?' open':''}">${k==='mon'&&S.per==='mon'?'월 선택 · '+S.mon.slice(2).replace('-','.'):k==='cus'&&S.per==='cus'?'직접 · '+dfmt(S.from)+'~'+dfmt(S.to):l}${k==='mon'||k==='cus'?' ▸':''}</button>`).join('')}</div>${periodPop(tr)}</div></div></div>`}
 ${chips||S.ex.mk.size||S.ex.ty.size?`<div class="fr fr3">${chips}${S.ex.mk.size||S.ex.ty.size?'<span class="fnote">시장·자산 유형 필터는 보유 종목·거래·배분에 적용됩니다. 투자자산·순입금 추이는 계좌 단위 자료라 계좌·계좌 유형 필터만 적용됩니다.</span>':''}</div>`:''}`;
 $('#iv-fo')&&($('#iv-fo').onchange=e=>{S.owner=e.target.value;S.acct='all';render()});
 $('#iv-fa').onchange=e=>{S.acct=e.target.value;render()};
 const df=f.querySelector('.df');df.ontoggle=()=>{S.dfOpen=df.open};
}
function renderTabs(){
 $('#iv-menu').innerHTML=Object.entries(MENUS).map(([k,[l]])=>`<button type="button" data-menu="${k}" class="${S.menu===k?'on':''}">${l}</button>`).join('');
 $('#iv-h1').textContent=MENUS[S.menu][0].replace(/^[①②③] /,'');
 $('#iv-tabs').innerHTML=MENUS[S.menu][1].map(([k,l])=>`<button role="tab" type="button" data-tab="${k}" class="${S.tab===k?'on':''}">${l}</button>`).join('');
 $('#iv-tabs').style.display=S.menu==='mkt'?'none':'';
}
function render(){CH.length=0;renderFilters();renderTabs();const d=data();const V={all:vSum,own:vGroup,acct:vGroup,type:vGroup,hold:vHold,alloc:vAlloc,perf:vPerf,risk:vRisk,tx:vTx,real:vReal,ana:vAna,div:vDiv,flow:vFlow,mk:vMkt};$('#iv-view').innerHTML=V[S.tab](d)+(S.menu==='mkt'?'':calcBox());drawCharts()}
// ───────── ① 투자 요약 · 종합 ─────────
function trendChart(p,s,R){
 const A=p.grade==='A',{cs,b}=R,L=M.slice(cs,b+1),sl=x=>x.slice(cs,b+1);
 const cs_=A?[['asset','투자자산 추이'],['gain','누적 투자손익'],['rate','누적손익률'],['mpl','월별 투자손익'],['flow','월별 순입금']]:[['asset','순매수금액 vs 평가금액'],['gain','누적 매매손익'],['rate','누적 매매손익률'],['flow','월별 순매수']];
 if(!cs_.find(c=>c[0]===S.chart))S.chart='asset';
 const dep=sl(s.dep),tot=sl(s.tot),gain=tot.map((t,i)=>t-dep[i]),rate=gain.map((g,i)=>dep[i]>0?g/dep[i]*100:null);
 let cum=0;const pl=sl(s.pl),cumPL=pl.map(v=>cum+=v);
 const body=S.chart==='asset'?chart({labels:L,series:[{name:A?'누적 순입금':'누적 순매수금액',v:dep,c:'#9AA5B1'},{name:A?'총 투자자산':'평가금액',v:tot,c:'#243B6B'}],strip:[{name:'차이',v:gain,fmt:smon,tone:1},{name:'차이율',v:rate,fmt:v=>pct(v,1),tone:1}]})
 :S.chart==='gain'?chart({labels:L,series:[{name:A?'누적 투자손익':'누적 매매손익',v:gain}],signed:true,fmt:smon})
 :S.chart==='rate'?chart({type:'line',labels:L,lines:[{name:A?'단순 누적손익률':'누적 매매손익률',v:rate,c:'var(--brand)'}],fmt:v=>pct(v,1)})
 :S.chart==='mpl'?chart({labels:L,series:[{name:'월간 투자손익',v:pl}],signed:true,fmt:smon,strip:[{name:'누적',v:cumPL,fmt:smon,tone:1}]})
 :chart({labels:L,series:[{name:A?'월간 순입금':'월간 순매수',v:sl(s.flow),c:'#6E86B8'}],strip:[{name:A?'누적 순입금':'누적 순매수',v:dep,fmt:man}]});
 const terms=A?['누적 순입금','총 투자자산','차이·차이율','누적 투자손익','단순 누적손익률','월간 투자손익','월간 순입금']:['누적 순매수금액','평가금액','차이·차이율','누적 매매손익','월간 순매수'];
 return sec(A?'투자자산 추이':'평가금액 추이',terms,`월말 기준 · ${M[cs]}~${M[b]}`,`<div class="seg2">${cs_.map(([c,l])=>`<button type="button" data-chart="${c}" class="${S.chart===c?'on':''}">${l}</button>`).join('')}</div>${body}${S.chart==='asset'?`<p class="note">위 띠: 차이 = ${A?'총 투자자산 − 누적 순입금':'평가금액 − 누적 순매수금액'}, 차이율 = 차이 ÷ ${A?'누적 순입금':'누적 순매수금액'}. 빨강 이익 / 파랑 손실.</p>`:''}`);
}
function vSum(d){
 const{p,rows,cash,ids}=d,A=p.grade==='A',s=series(p,ids),R=rng(),{a,b}=R;
 const val=sum(rows.map(r=>r.val)),cost=sum(rows.map(r=>r.cost)),pl=val-cost;
 const tot=s.tot[b],dep=s.dep[b],gain=tot-dep,ppl=perPL(s,a,b),pr=twr(s,a,b);
 const SL=sellsSel(p,ids,R),real=sum(SL.map(x=>x.real)),DV=divsSel(p,ids,R),div=DV?sum(DV.filter(x=>x[3]==='배당').map(x=>x[4])):null;
 const at=b===LAST?'':` (${M[b]} 말)`;
 const big=(l,t,v,c,sub)=>`<div class="hk"><div class="l">${l} ${hb(t)}</div><div class="big ${c}">${v}</div><div class="s">${sub}</div></div>`;
 const hero=A?big('총 투자자산'+at,'총 투자자산',won(tot)+'원','',`평가금액 ${man(s.val[b])} + 예수금 ${man(s.cash[b])}`)+big('누적 투자손익'+at,'누적 투자손익',sgn(gain)+won(Math.abs(gain))+'원',cls(gain),'총 투자자산 − 누적 순입금')+big('단순 누적손익률','단순 누적손익률',pct(gain/dep*100),cls(gain),'투자 시점 미반영 · 운용수익률 아님')
  :big('평가금액'+at,'평가금액',won(tot)+'원','','예수금 미확인 → 총 투자자산 대신 평가금액')+big('누적 매매손익'+at,'누적 매매손익',sgn(gain)+won(Math.abs(gain))+'원',cls(gain),'평가금액 − 누적 순매수금액 (배당·비용 제외)')+big('누적 매매손익률','누적 매매손익률',pct(gain/dep*100),cls(gain),'누적 매매손익 ÷ 누적 순매수금액');
 const k=(l,v,sub,c='',t=l)=>`<div class="kpi"><div class="l">${l} ${hb(t)}</div><div class="v ${c}">${v}</div><div class="s">${sub}</div></div>`;
 const row2=`<div class="kpis">${A?k('누적 순입금',man(dep)+'원','투자원금으로 보는 값'):k('누적 순매수금액',man(dep)+'원','매수 − 매도 누적 · 투자원금 아님')}${k('매입금액',man(cost)+'원','현재 보유 종목 취득원가')}${k('평가금액',man(val)+'원',`현재 ${rows.length}종목`)}${k('평가손익',smon(pl)+'원','평가수익률 '+pct(pl/cost*100),cls(pl))}${k('예수금',A?man(cash)+'원':'미확인',A?'현금 비중 '+(cash/(val+cash)*100).toFixed(1)+'%':'ETF쇼핑 자료에 없음',A?'':'na')}</div>`;
 const row3=`<div class="kpis">${k('기간 투자손익',A?smon(ppl)+'원':'계산 불가',A?R.label+' · 입금 효과 제외':'입출금 자료 없음',A?cls(ppl):'na')}${k('기간 수익률',A?pct(pr):'계산 불가',A?'시간가중(TWR) · '+R.ml:'입출금 자료 없음',A?cls(pr):'na','시간가중수익률(TWR)')}${k('기간 실현손익',smon(real)+'원',SL.length+'건 매도'+(A?' · 비용 차감':' · 비용 미반영'),cls(real),'누적 실현손익')}${k('기간 배당수익',A?smon(div)+'원':'자료 없음',A?'세후 · '+R.label:'ETF쇼핑 배당 내보내기 미지원',A?cls(div):'na','배당수익')}</div>`;
 const heroC=sec('투자 현황',A?['총 투자자산','누적 투자손익','단순 누적손익률','누적 순입금','매입금액','평가금액','평가손익','예수금','기간 투자손익','시간가중수익률(TWR)','누적 실현손익','배당수익']:['평가금액','누적 매매손익','누적 매매손익률','누적 순매수금액','매입금액','평가손익','누적 실현손익'],'',`<div class="hero">${hero}</div>`);
 // 월간 결산
 const i=G.CUR&&LAST>0?LAST-1:LAST,nS=sellsSel(p,ids,{d0:ymd(i)+'-01',d1:ymd(i)+'-31'}),nR=sum(nS.map(x=>x.real)),ch=s.tot[i]-s.tot[i-1],mpl=s.pl[i];
 const nDv=A?sum(divsSel(p,ids,{d0:ymd(i)+'-01',d1:ymd(i)+'-31'}).map(x=>x[4])):null;
 const top=mergeRows(rows).sort((x,y)=>y.val-x.val)[0];
 const close=sec(`최근 월간 결산 <span class="badge">20${M[i].replace('.','년 ')}월 · 확정</span>`,A?['월말 투자자산','전월 대비','월간 순입금','월간 투자손익','누적 실현손익','배당수익']:['평가금액','전월 대비','월간 순매수','누적 매매손익','누적 실현손익'],'매월 2일 시세 수집 후 확정 · 조회 기간과 무관',
 `<div class="kpis wide">${A?`${k('전월 말 → 당월 말',man(s.tot[i-1])+' → '+man(s.tot[i]),'투자자산 증감 '+smon(ch),cls(ch),'월말 투자자산')}${k('당월 순입금',smon(s.flow[i]),'외부 입금 − 출금','','월간 순입금')}${k('당월 투자손익',smon(mpl),'당월 수익률 '+pct(s.r[i]*100),cls(mpl),'월간 투자손익')}${k('당월 실현손익 · 배당',smon(nR)+' · '+smon(nDv),'매도 '+nS.length+'건','','누적 실현손익')}`
 :`${k('전월 말 → 당월 말 평가금액',man(s.tot[i-1])+' → '+man(s.tot[i]),'증감 '+smon(ch),cls(ch),'평가금액')}${k('당월 순매수',smon(s.flow[i]),'매수 − 매도','','월간 순매수')}${k('당월 매매손익 변화',smon(mpl),'순매수 기준 추정',cls(mpl),'누적 매매손익')}${k('당월 실현손익',smon(nR),'매도 '+nS.length+'건',cls(nR),'누적 실현손익')}`}</div>
 <ul class="summ">${A?`<li>${M[i]}월 투자자산은 전월보다 <b>${smon(ch)}원</b> ${ch>=0?'늘었고':'줄었고'}, 그중 순입금이 <b>${smon(s.flow[i])}원</b>, 투자손익이 <b class="${cls(mpl)}">${smon(mpl)}원</b>입니다.</li>`:`<li>${M[i]}월 평가금액은 전월보다 <b>${smon(ch)}원</b> 변했고, 그중 순매수가 <b>${smon(s.flow[i])}원</b>입니다. 예수금·입금 자료가 없어 손익은 순매수 기준 추정입니다.</li>`}${top?`<li>최대 보유 종목 비중은 ${(top.val/val*100).toFixed(1)}% (${top.n})입니다.</li>`:''}<li>설정된 관리 기준이 없어 기준 초과 항목은 판정하지 않았습니다.</li></ul>`);
 const goal=sec('투자 목표 달성 현황 <span class="badge">2단계</span>',['투자 목표'],'','<p class="note" style="margin:0">계좌 등록부에 투자 목적(노후자금·교육자금 등)과 목표 금액을 입력하면 목적별 현재 자산·달성률이 여기에 나옵니다.</p>');
 // 넣은 돈은 큰데 평가가 거의 없는 계좌: 자료(해외·다른 통화·누락된 PDF)가 빠졌을 가능성을 알린다
 const sus=A?d.acc.filter(a=>{const x=p.ser[a.id];return x.dep[b]>=1e6&&x.tot[b]<x.dep[b]*0.3}):[];
 const warn=sus.length?`<section class="card"><p class="note" style="margin:0"><b class="dn">⚠ 평가 누락 가능</b> 넣은 돈에 비해 평가가 30% 미만인 계좌가 있습니다. 손실이 아니라 자료가 빠진 것일 수 있습니다: ${sus.map(a=>`${String(a.name).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}(순입금 ${man(p.ser[a.id].dep[b])} → 평가 ${man(p.ser[a.id].tot[b])})`).join(', ')}. 해외·외화 보유분이나 그 계좌의 최근 거래내역 PDF를 확인해 주세요.</p></section>`:'';
 return heroC+warn+row2+row3+trendChart(p,s,R)+close+groupTable(d,'acct',R,true)+goal;
}
// ───────── 명의자별 · 계좌별 · 계좌 유형별 ─────────
function groups(d,key,R){
 const{p,acc,rows}=d,A=p.grade==='A',g=new Map();
 acc.forEach(a=>{const k=key==='own'?a.owner:key==='type'?a.type:a.name;const o=g.get(k)||{k,accts:[]};o.accts.push(a);g.set(k,o)});
 return[...g.values()].map(o=>{const ids=o.accts.map(a=>a.id),s=series(p,ids),rs=rows.filter(r=>ids.includes(r.acct));
  o.s=s;o.ids=ids;o.tot=s.tot[R.b];o.dep=s.dep[R.b];o.gain=o.tot-o.dep;o.rate=o.dep>0?o.gain/o.dep*100:null;
  o.val=sum(rs.map(r=>r.val));o.cost=sum(rs.map(r=>r.cost));o.pl=o.val-o.cost;o.cash=A?sum(ids.map(id=>p.cash[id])):null;
  o.ppl=perPL(s,R.a,R.b);o.ptw=A?twr(s,R.a,R.b):null;
  o.real=sum(sellsSel(p,ids,R).map(x=>x.real));o.div=A?sum(divsSel(p,ids,R).filter(x=>x[3]==='배당').map(x=>x[4])):null;return o}).sort((x,y)=>y.tot-x.tot);
}
function groupTable(d,key,R,brief){
 const{p}=d,A=p.grade==='A',G_=groups(d,key,R),gT=sum(G_.map(o=>o.tot))||1;
 const hd=A?['누적 순입금','총 투자자산','누적 투자손익','단순 누적손익률','기간 투자손익','기간 수익률',...(brief?['기간 실현손익','기간 배당수익','예수금']:['평가금액','평가손익','기간 실현손익']),'비중']
  :['누적 순매수금액','평가금액','누적 매매손익','누적 매매손익률','기간 매매손익 변화',...(brief?['기간 실현손익']:['매입금액','평가손익','기간 실현손익']),'비중'];
 const tr=G_.map(o=>{const R_=x=>`<span class="${cls(x)}">${smon(x)}</span>`,c=A?[man(o.dep),`<b>${man(o.tot)}</b>`,`<b class="${cls(o.gain)}">${smon(o.gain)}</b>`,`<b class="${cls(o.gain)}">${pct(o.rate)}</b>`,R_(o.ppl),`<span class="${cls(o.ptw)}">${pct(o.ptw)}</span>`,...(brief?[R_(o.real),smon(o.div),man(o.cash)]:[man(o.val),R_(o.pl),R_(o.real)]),(o.tot/gT*100).toFixed(1)+'%']
  :[man(o.dep),`<b>${man(o.tot)}</b>`,`<b class="${cls(o.gain)}">${smon(o.gain)}</b>`,`<b class="${cls(o.gain)}">${pct(o.rate)}</b>`,R_(o.ppl),...(brief?[R_(o.real)]:[man(o.cost),R_(o.pl),R_(o.real)]),(o.tot/gT*100).toFixed(1)+'%'];
  const a0=o.accts[0];return`<tr><td><button type="button" class="hb" style="font-size:14px;color:var(--ink);font-weight:700;padding:0;text-align:left" data-gk="${key}|${key==='acct'?a0.id:o.k}">${o.k}</button><div class="sub">${key==='acct'?`${a0.owner} · ${a0.broker} · ${a0.type}`:o.accts.length+'개 계좌'}</div></td>${c.map(x=>`<td>${x}</td>`).join('')}</tr>`}).join('');
 const t=G_.reduce((x,o)=>({tot:x.tot+o.tot,dep:x.dep+o.dep,ppl:x.ppl+o.ppl,real:x.real+o.real}),{tot:0,dep:0,ppl:0,real:0});
 const title=brief?'계좌별 현황':key==='own'?'명의자별 상세':key==='acct'?'계좌별 상세':'계좌 유형별 상세';
 return sec(title,A?['누적 순입금','총 투자자산','누적 투자손익','단순 누적손익률','기간 투자손익','시간가중수익률(TWR)','누적 실현손익','배당수익','예수금']:['누적 순매수금액','평가금액','누적 매매손익','누적 매매손익률','누적 실현손익'],`이름을 누르면 그 조건으로 필터 · 기간 = ${R.label} · 단위 만원`,
 `<div class="tw"><table><thead><tr><th>${key==='own'?'명의자':key==='type'?'계좌 유형':'계좌'}</th>${hd.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${tr}</tbody><tfoot><tr><td>합계</td><td>${man(t.dep)}</td><td>${man(t.tot)}</td><td class="${cls(t.tot-t.dep)}">${smon(t.tot-t.dep)}</td><td class="${cls(t.tot-t.dep)}">${pct((t.tot-t.dep)/t.dep*100)}</td><td class="${cls(t.ppl)}">${smon(t.ppl)}</td>${'<td></td>'.repeat(hd.length-6)}<td>100%</td></tr></tfoot></table></div>
 ${A?'':'<p class="note">B등급: 누적 순매수금액 = 매입금액 − 실현손익, 누적 매매손익 = 평가손익 + 실현손익.</p>'}`);
}
function vGroup(d){
 const{p}=d,A=p.grade==='A',key=S.tab,R=rng(),G_=groups(d,key,R),gT=sum(G_.map(o=>o.tot))||1,{cs,b}=R;
 const nm={own:'명의자',acct:'계좌',type:'계좌 유형'}[key];
 const one=G_.length<2?`<div class="na-box"><b>${nm} 1개</b> — 현재 조건에서 비교할 ${nm}이 하나뿐입니다.${key==='own'&&S.who==='ming'?' 진 화면에서는 본인·시환·시율을 나눠 볼 수 있습니다.':''}</div>`:'';
 const cards=`<div class="gcards">${G_.map((o,i)=>`<button type="button" class="gc" data-gk="${key}|${key==='acct'?o.accts[0].id:o.k}"><div class="gl"><span class="n">${o.k}</span><span class="m">${key==='acct'?`${o.accts[0].owner} · ${o.accts[0].broker} · ${o.accts[0].type}`:o.accts.map(a=>a.name).join(', ')}</span><span class="m">${A?'누적 순입금':'누적 순매수금액'} ${man(o.dep)}</span></div><div class="gr"><span class="v">${man(o.tot)}원</span><span class="${cls(o.gain)}" style="font-weight:700">${smon(o.gain)} · ${pct(o.rate)}</span><span class="m">비중 ${(o.tot/gT*100).toFixed(1)}%</span></div><div class="bar5"><span style="width:${o.tot/gT*100}%;background:${PAL[i%8]}"></span></div></button>`).join('')}</div>`;
 const cardSec=sec(`${nm}별 한눈에 <small>${M[b]} 말 기준 · 카드를 누르면 그 조건으로 필터</small>`,A?['총 투자자산','누적 투자손익','단순 누적손익률','누적 순입금']:['평가금액','누적 매매손익','누적 매매손익률','누적 순매수금액'],'',one+cards);
 const L=G_.map(o=>o.k.length>8?o.k.slice(0,8)+'…':o.k);
 const cmp=sec(`${nm}별 ${A?'투자원금 vs 총 투자자산':'순매수금액 vs 평가금액'}`,['차이·차이율',A?'누적 순입금':'누적 순매수금액',A?'총 투자자산':'평가금액'],`${M[b]} 말`,chart({labels:L,series:[{name:A?'누적 순입금':'누적 순매수금액',v:G_.map(o=>o.dep),c:'#9AA5B1'},{name:A?'총 투자자산':'평가금액',v:G_.map(o=>o.tot),c:'#243B6B'}],strip:[{name:'차이',v:G_.map(o=>o.gain),fmt:smon,tone:1},{name:'차이율',v:G_.map(o=>o.rate),fmt:v=>pct(v,1),tone:1}]}));
 const per=sec(`${nm}별 기간 ${A?'투자손익':'매매손익 변화'}`,A?['기간 투자손익','시간가중수익률(TWR)']:['누적 매매손익'],`${R.label} (${R.ml}) · 입금 효과 제외`,chart({labels:L,series:[{name:A?'기간 투자손익':'기간 매매손익 변화',v:G_.map(o=>o.ppl)}],signed:true,fmt:smon,strip:A?[{name:'기간 수익률',v:G_.map(o=>o.ptw),fmt:v=>pct(v,1),tone:1}]:[]}));
 const trend=sec(`${nm}별 ${A?'총 투자자산':'평가금액'} 추이`,[A?'월말 투자자산':'평가금액'],`${UNM[unitOf(R)]} 말 · ${M[cs]}~${M[b]} · 범례를 누르면 숨김`,(()=>{const B=bks(cs,b,unitOf(R));return'<div class="seg2">'+unitSeg(R)+'</div>'+chart({type:'line',labels:B.map(k=>k.k),lines:G_.map((o,i)=>({name:o.k,v:lastB(B,o.s.tot),c:PAL[i%8]})),fmt:man,h:260})})());
 return cardSec+`<div class="grid g2">${cmp}${per}</div>`+trend+groupTable(d,key,R,false);
}
// ───────── ② 현황 분석 · 보유 종목 ─────────
function mergeRows(rows){const m=new Map();rows.forEach(r=>{const k=r.mk+'|'+r.code;const o=m.get(k)||{...r,q:0,cost:0,val:0,accts:[]};o.q+=r.q;o.cost+=r.cost;o.val+=r.val;o.accts.push(r.an);m.set(k,o)});return[...m.values()].map(o=>({...o,pl:o.val-o.cost,avg:o.us?o.cost/o.q/o.fxb:o.cost/o.q}))}
function vHold(d){
 const{rows,cash,p,ids}=d,cost=sum(rows.map(r=>r.cost)),val=sum(rows.map(r=>r.val)),pl=val-cost,owners=[...new Set(d.acc.map(a=>a.owner))];
 const HV=[['stock','종목별 통합'],['acct','계좌별'],['mk','시장별 (국내·미국)'],['ty','자산 유형별'],...(owners.length>1?[['own','명의자별']]:[])];if(!HV.find(h=>h[0]===S.hv))S.hv='stock';
 const allS=sellsSel(p,ids,null);const realOf=(n,accts)=>{const x=allS.filter(s=>s.n===n&&(!accts||accts.includes(s.acct)));return x.length?sum(x.map(s=>s.real)):null};
 const key={val:'val',cost:'cost',pl:'pl',ret:'ret',w:'w',real:'real'}[S.sort];
 const prep=list=>list.map(r=>({...r,ret:r.pl/r.cost*100,w:r.val/val*100})).sort((a,b)=>S.dir*((a[key]??-1e15)-(b[key]??-1e15)));
 const row=(r,acctId)=>{const real=realOf(r.n,acctId?[acctId]:null);return`<tr class="click" data-code="${r.mk}|${r.code}"><td>${mkb(r.code,r.mk,r.type)}<b>${r.n}</b><div class="sub">${r.code} · ${r.type}${acctId?' · '+r.an:r.accts.length>1?' · '+r.accts.length+'개 계좌 합산':' · '+r.accts[0]}</div></td><td>${r.q.toLocaleString()}</td><td>${r.us?'$'+r.avg.toFixed(2):won(r.avg)}</td><td>${r.us?'$'+r.px.toFixed(2):won(r.px)}</td><td>${man(r.cost)}</td><td><b>${man(r.val)}</b></td><td class="${cls(r.pl)}">${smon(r.pl)}</td><td class="${cls(r.ret)}"><b>${pct(r.ret)}</b></td><td>${r.w.toFixed(1)}%</td><td class="${cls(real)}">${real==null?'<span class="na">-</span>':smon(real)}</td></tr>`};
 let body='';
 if(S.hv==='stock')body=prep(mergeRows(rows)).map(r=>row(r)).join('');
 else{const gk=r=>S.hv==='acct'?r.an:S.hv==='mk'?mkName(r.mk):S.hv==='ty'?r.type:r.owner;const gm=new Map();rows.forEach(r=>{const k=gk(r);(gm.get(k)||gm.set(k,[]).get(k)).push(r)});
  body=[...gm.entries()].map(([k,rs])=>({k,rs,v:sum(rs.map(r=>r.val)),c:sum(rs.map(r=>r.cost))})).sort((x,y)=>y.v-x.v).map(g=>{const items=S.hv==='acct'?prep(g.rs.map(r=>({...r,accts:[r.an]}))):prep(mergeRows(g.rs));const gp=g.v-g.c;
   return`<tr class="grp"><td>${g.k} <span class="sub">${items.length}종목</span></td><td></td><td></td><td></td><td>${man(g.c)}</td><td>${man(g.v)}</td><td class="${cls(gp)}">${smon(gp)}</td><td class="${cls(gp)}">${pct(gp/g.c*100)}</td><td>${(g.v/val*100).toFixed(1)}%</td><td></td></tr>`+items.map(r=>row(r,S.hv==='acct'?r.acct:null)).join('')}).join('')}
 const th=(k,l)=>`<th data-sort="${k}">${l}${S.sort===k?(S.dir<0?' ▼':' ▲'):''}</th>`;
 return`<div class="kpis">
 <div class="kpi main"><div class="l">평가금액 ${hb('평가금액')}</div><div class="v">${won(val)}원</div><div class="s">보유 ${mergeRows(rows).length}종목 · ${G.ASOF}</div></div>
 <div class="kpi"><div class="l">매입금액 ${hb('매입금액')}</div><div class="v">${won(cost)}원</div><div class="s">이동평균법 · 매수 수수료 포함</div></div>
 <div class="kpi"><div class="l">평가손익 ${hb('평가손익')}</div><div class="v ${cls(pl)}">${sgn(pl)}${won(Math.abs(pl))}원</div><div class="s ${cls(pl)}">평가수익률 ${pct(pl/cost*100)}</div></div>
 <div class="kpi"><div class="l">예수금 ${hb('예수금')}</div><div class="v ${cash==null?'na':''}">${cash==null?'미확인':won(cash)+'원'}</div><div class="s">${cash==null?'ETF쇼핑 자료에 예수금 없음':'월말 잔고'}</div></div></div>`+
 sec('보유 종목',['평가금액','매입금액','평균매입단가','평가손익','평가수익률','비중','누적 실현손익','환차손익'],'행을 누르면 종목 상세 · 열 이름을 누르면 정렬',
 `<div class="seg2" id="iv-hv"><span class="note" style="margin:0 4px 0 0">묶어 보기</span>${HV.map(([k,l])=>`<button type="button" data-hv="${k}" class="${S.hv===k?'on':''}">${l}</button>`).join('')}</div>
 <div class="tw"><table><thead><tr><th>종목</th><th>보유수량</th><th>평균매입단가</th><th>현재가</th>${th('cost','매입금액')}${th('val','평가금액')}${th('pl','평가손익')}${th('ret','평가수익률')}${th('w','비중')}${th('real','누적 실현손익')}</tr></thead><tbody>${body||'<tr><td colspan="10" class="na">조건에 맞는 종목 없음</td></tr>'}</tbody>
 <tfoot><tr><td>합계</td><td></td><td></td><td></td><td>${man(cost)}</td><td>${man(val)}</td><td class="${cls(pl)}">${smon(pl)}</td><td class="${cls(pl)}">${pct(pl/cost*100)}</td><td>100%</td><td></td></tr></tfoot></table></div>
 <p class="note">${S.hv==='stock'?'같은 종목이 여러 계좌에 있으면 합산 원가 ÷ 합산 수량으로 평균매입단가를 다시 계산합니다.':'파란 줄이 묶음 소계입니다. 비중 분모 = 보유 종목 평가금액 합계.'} 미국 종목은 달러 가격, 금액은 원화(환율 포함). 국내·미국·ETF만 보려면 위 상세 필터를 쓰세요.</p>`);
}
// ── 자산배분
function vAlloc(d){
 const{rows,cash,p,acc,ids}=d,A=p.grade==='A',val=sum(rows.map(r=>r.val)),base=val+(cash||0),R=rng();
 const by=f=>{const m={};rows.forEach(r=>{const k=f(r);m[k]=(m[k]||0)+r.val});return Object.entries(m).sort((a,b)=>b[1]-a[1])};
 const mk=by(r=>mkName(r.mk)).map(([n,v])=>({n,v,c:n==='국내'?'#2C7AB8':'#E8553A'}));
 const ty=by(r=>r.type).map(([n,v],i)=>({n,v,c:PAL[i]}));if(cash!=null)ty.push({n:'현금(예수금)',v:cash,c:'#8B95A1'});
 const at=by(r=>r.atype).map(([n,v],i)=>({n,v,c:PAL[i+1]}));
 const cur=[{n:'원화(KRW)',v:sum(rows.filter(r=>!r.us).map(r=>r.val))+(cash||0),c:'#2C7AB8'},{n:'달러(USD)',v:sum(rows.filter(r=>r.us).map(r=>r.val)),c:'#E8553A'}];
 const secT=by(r=>r.type==='ETF'?'ETF(복합·미분류)':r.sector).map(([n,v])=>({n,v,c:n.startsWith('ETF')?'#8B95A1':'#243B6B'}));
 const top=mergeRows(rows).sort((a,b)=>b.val-a.val).slice(0,10).map(r=>({n:r.n,v:r.val,c:r.mk==='KR'?'#2C7AB8':'#E8553A'}));
 const own=[...new Set(acc.map(a=>a.owner))],ow=own.map((o,i)=>({n:o,v:sum(rows.filter(r=>r.owner===o).map(r=>r.val)),c:PAL[i]}));
 // 월별 변화 (계좌 단위 자료 → 시장 필터 적용)
 const s=series(p,ids),{cs,b}=R,u_=unitOf(R),BK=bks(cs,b,u_),L=BK.map(k=>k.k),useKR=!S.ex.mk.has('국내'),useUS=!S.ex.mk.has('미국');
 const kr=lastB(BK,s.kr).map(v=>useKR?v:0),us=lastB(BK,s.us).map(v=>useUS?v:0),cs_=A?lastB(BK,s.cash):null;
 const totAt=i=>(useKR?s.kr[i]:0)+(useUS?s.us[i]:0)+(A?s.cash[i]:0);const tt=kr.map((v,i)=>v+us[i]+(cs_?cs_[i]:0)),dlt=tt.map((v,i)=>i?v-tt[i-1]:(BK[0].i0>0?v-totAt(BK[0].i0-1):null)),usw=tt.map((v,i)=>v?us[i]/v*100:null);
 const ser_=[...(useKR?[{name:'국내',v:kr,c:'#2C7AB8'}]:[]),...(useUS?[{name:'미국',v:us,c:'#E8553A'}]:[]),...(A?[{name:'예수금',v:cs_,c:'#8B95A1'}]:[])].filter(x=>x.v.some(v=>v));
 const tbl=`<div class="tw" style="max-height:340px;margin-top:10px"><table><thead><tr><th>${UNM[u_]}</th>${useKR?'<th>국내</th>':''}${useUS?'<th>미국</th>':''}${A?'<th>예수금</th>':''}<th>합계</th><th>직전 대비</th>${useKR?'<th>국내 비중</th>':''}${useUS?'<th>미국 비중</th>':''}</tr></thead><tbody>${L.map((l,i)=>[l,i]).reverse().map(([l,i])=>`<tr><td>${l}</td>${useKR?`<td>${man(kr[i])}</td>`:''}${useUS?`<td>${man(us[i])}</td>`:''}${A?`<td>${man(cs_[i])}</td>`:''}<td><b>${man(tt[i])}</b></td><td class="${cls(dlt[i])}">${smon(dlt[i])}</td>${useKR?`<td>${tt[i]?(kr[i]/tt[i]*100).toFixed(1)+'%':'-'}</td>`:''}${useUS?`<td>${usw[i]==null?'-':usw[i].toFixed(1)+'%'}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
 const dn=(t,terms,sub,items,c,cs2)=>sec(t,terms,sub,donut(items,c,cs2));
 return`<div class="grid g4">
 ${own.length>1?dn('명의자별',['자산배분'],'분모: 평가금액',ow,man(val),'평가금액'):''}
 ${dn('시장별',['시장별 배분','자산배분'],'상장 시장 · 분모: 평가금액',mk,man(val),'평가금액')}
 ${dn('자산 유형별',['자산배분','예수금'],`분모: ${cash!=null?'총 투자자산':'평가금액'}`,ty,man(base),cash!=null?'총 투자자산':'평가금액')}
 ${dn('계좌 유형별',['계좌 유형','자산배분'],'분모: 평가금액',at,man(val),'평가금액')}
 ${sec('통화별',['통화별 배분','환율 노출도'],'거래 통화 기준',donut(cur,man(cur[0].v+cur[1].v),cash!=null?'총 투자자산':'평가금액')+'<p class="note">국내 상장 미국 ETF(TIGER 미국S&amp;P500 등)는 원화로 거래돼 \'원화\'에 들어갑니다.</p>')}
 </div>
 <div class="grid g2">${sec('종목별 비중 상위 10',['최대 종목 비중','투자 집중도'],'금액 · 비중(분모: 평가금액)',hbars(top,it=>`${man(it.v)} · ${(it.v/val*100).toFixed(1)}%`))}
 ${sec('업종별 <span class="badge">2단계 · 업종 자료 수집 예정</span>',['업종별 배분'],'',hbars(secT,it=>`${man(it.v)} · ${(it.v/val*100).toFixed(1)}%`)+'<p class="note">ETF는 구성종목 자료가 없어 \'복합·미분류\'로 묶습니다.</p>')}</div>
 ${sec(UNM[u_]+'별 자산배분 변화',['시장별 배분','전월 대비','예수금','묶는 단위'],`${UNM[u_]} 말 · ${M[cs]}~${M[b]} · 국내/미국${A?'/예수금':''}`,'<div class="seg2">'+unitSeg(R)+'</div>'+chart({labels:L,series:ser_,strip:[{name:'합계',v:tt,fmt:man},{name:'직전 대비',v:dlt,fmt:smon,tone:1},...(useUS?[{name:'미국 비중',v:usw,fmt:v=>v==null?'-':v.toFixed(1)+'%'}]:[])]})+tbl+`<p class="note">위 띠 = 그달 합계, 전월 말 대비 증감, 미국 비중. 증감에는 입금·매매·가격 변동이 모두 들어 있습니다. 표는 최근 달이 위.</p>`)}`;
}
// ── 투자성과
function perfRow(p,s,ids,a,b){const A=p.grade==='A',R={d0:ymd(a)+'-01',d1:b===LAST?TODAY:ymd(b)+'-31'};const SL=sellsSel(p,ids,R);return{begin:a?s.tot[a-1]:0,flow:sum(s.flow.slice(a,b+1)),pl:perPL(s,a,b),end:s.tot[b],tw:twr(s,a,b),real:sum(SL.map(x=>x.real)),div:A?sum(divsSel(p,ids,R).filter(x=>x[3]==='배당').map(x=>x[4])):null,fee:A?sum(SL.map(x=>x.amt*(x.us?.0025:.0023))):null}}
function vPerf(d){
 const{rows,p,ids}=d,s=series(p,ids),R=rng(),{a,b,cs}=R,A=p.grade==='A',L=M.slice(cs,b+1);
 const base=Math.max(a-1,0),bi=M.slice(base,b+1);let x=100;const my=[100];for(let i=base+1;i<=b;i++){x*=1+s.r[i];my.push(x)}
 const ks=G.KOSPI.slice(base,b+1).map(v=>v/G.KOSPI[base]*100),sp=G.SPXK.slice(base,b+1).map(v=>v/G.SPXK[base]*100);
 const ret=my.at(-1)-100,kr_=ks.at(-1)-100,sr_=sp.at(-1)-100,ppl=perPL(s,a,b);
 const sim=ix=>{let u=0;return s.flow.map((f,i)=>{u+=f/ix[i];return u*ix[i]})},vk=sim(G.KOSPI),vs=sim(G.SPXK);
 const per=[['선택 기간 · '+R.label,a,b],['최근 1개월',LAST,LAST],['최근 3개월',LAST-2,LAST],['최근 6개월',LAST-5,LAST],['올해',ytdI(),LAST],['최근 1년',LAST-11,LAST],['최근 3년',LAST-35,LAST],['전체',0,LAST]].filter(([l,x0],k)=>k===0||l==='전체'||x0>=0);
 const tbl=A?`<div class="tw"><table><thead><tr><th>구분</th><th>기초 투자자산</th><th>순입금</th><th>투자손익</th><th>기말 투자자산</th><th>기간 수익률(TWR)</th><th>실현손익</th><th>배당수익</th><th>매매 비용(추정)</th></tr></thead><tbody>${per.map(([l,x0,x1],k)=>{const r=perfRow(p,s,ids,x0,x1);return`<tr${k?'':' class="grp"'}><td><b>${l}</b><div class="sub">${M[x0]}~${M[x1]}</div></td><td>${man(r.begin)}</td><td>${smon(r.flow)}</td><td class="${cls(r.pl)}"><b>${smon(r.pl)}</b></td><td>${man(r.end)}</td><td class="${cls(r.tw)}"><b>${pct(r.tw)}</b></td><td class="${cls(r.real)}">${smon(r.real)}</td><td class="up">${smon(r.div)}</td><td class="dn">−${man(r.fee)}</td></tr>`}).join('')}</tbody></table></div><p class="note">기말 − 기초 − 순입금 = 투자손익. 월말 관측값 기준이며 입금은 월말에 들어온 것으로 봅니다.</p>`
 :NA('기간 투자손익·기간 수익률(TWR)에는 예수금과 외부 입출금 기록이 필요합니다. ETF쇼핑 자료에는 없어서 계산하지 않습니다. 증권사 거래내역 PDF를 올리면 A등급으로 바뀌어 계산됩니다.');
 const gain=s.tot.map((t,i)=>t-s.dep[i]);
 const pl=s.pl.slice(cs,b+1);let cum=0;const cp=pl.map(v=>cum+=v);
 const mtbl=A?`<div class="tw" style="max-height:300px;margin-top:10px"><table><thead><tr><th>월</th><th>월말 투자자산</th><th>순입금</th><th>투자손익</th><th>월 수익률</th><th>누적 투자손익(기간)</th></tr></thead><tbody>${L.map((l,i)=>[l,i]).reverse().map(([l,i])=>`<tr><td>${l}</td><td>${man(s.tot[cs+i])}</td><td>${smon(s.flow[cs+i])}</td><td class="${cls(pl[i])}"><b>${smon(pl[i])}</b></td><td class="${cls(pl[i])}">${pct(s.r[cs+i]*100)}</td><td class="${cls(cp[i])}">${smon(cp[i])}</td></tr>`).join('')}</tbody></table></div>`:'';
 const contrib=mergeRows(rows).map(x=>({n:x.n,v:x.pl+sum(sellsSel(p,ids,null).filter(t=>t.n===x.n).map(t=>t.real))}));sellsSel(p,ids,null).forEach(t=>{if(!contrib.find(c=>c.n===t.n))contrib.push({n:t.n,v:sum(sellsSel(p,ids,null).filter(z=>z.n===t.n).map(z=>z.real))})});
 contrib.sort((x,y)=>y.v-x.v);const topC=contrib.filter(c=>c.v>0).slice(0,5),botC=contrib.filter(c=>c.v<0).reverse().slice(0,5);
 const k=(l,t,v,c,sub)=>`<div class="kpi${l.startsWith('!')?' main':''}"><div class="l">${l.replace('!','')} ${hb(t)}</div><div class="v ${c}">${v}</div><div class="s">${sub}</div></div>`;
 return`<div class="kpis">${k('!'+(A?'기간 투자손익':'누적 매매손익'),A?'기간 투자손익':'누적 매매손익',smon(A?ppl:gain[b])+'원',cls(A?ppl:gain[b]),A?R.label+' · '+R.ml+' · 입금 효과 제외':'평가금액 − 누적 순매수금액')}
 ${k('기간 수익률','시간가중수익률(TWR)',A?pct(ret):'계산 불가',A?cls(ret):'na',A?'시간가중 · 월말 기준':'입출금 자료 없음')}
 ${k('KOSPI 대비','벤치마크',A?sgn(ret-kr_)+Math.abs(ret-kr_).toFixed(2)+'%p':'계산 불가',A?cls(ret-kr_):'na','KOSPI '+pct(kr_))}
 ${k('S&amp;P500 대비','벤치마크',A?sgn(ret-sr_)+Math.abs(ret-sr_).toFixed(2)+'%p':'계산 불가',A?cls(ret-sr_):'na','S&amp;P500(원화) '+pct(sr_))}</div>
 ${sec('기간별 투자성과',['기간 투자손익','시간가중수익률(TWR)','누적 실현손익','배당수익','매매 비용'],'첫 줄이 위에서 고른 기간',tbl)}
 ${sec(A?'월별 투자손익':'누적 매매손익 추이',A?['월간 투자손익','월간 순입금','시간가중수익률(TWR)']:['누적 매매손익'],A?'당월 말 − 전월 말 − 당월 순입금 · 빨강 수익 / 파랑 손실':'월말 평가금액 − 누적 순매수금액',(A?chart({labels:L,series:[{name:'월간 투자손익',v:pl}],signed:true,fmt:smon,strip:[{name:'월 수익률',v:s.r.slice(cs,b+1).map(r=>r*100),fmt:v=>pct(v,1),tone:1},{name:'누적',v:cp,fmt:smon,tone:1}]}):chart({labels:L,series:[{name:'누적 매매손익',v:gain.slice(cs,b+1)}],signed:true,fmt:smon}))+mtbl)}
 ${sec(`시장지수 대비 <span class="seg2" style="margin:0" id="iv-ixs"><button type="button" data-ix="A" class="${S.ix==='A'?'on':''}">A. 수익률 비교</button><button type="button" data-ix="B" class="${S.ix==='B'?'on':''}">B. 같은 돈을 지수에 넣었다면</button></span>`,['벤치마크','시간가중수익률(TWR)','S&P 500 원화 환산'],'',
 S.ix==='A'?(A?chart({type:'line',labels:bi,lines:[{name:'내 포트폴리오(TWR)',v:my,c:'var(--brand)'},{name:'KOSPI',v:ks,c:'#9AA5B1'},{name:'S&P500(원화)',v:sp,c:'#E8590C',dash:true}],fmt:v=>v.toFixed(1)})+`<p class="note">기준 100 = ${M[base]} 말. 지수는 실제 월말 종가(배당 미포함), S&amp;P500은 월말 환율로 원화 환산.</p>`:NA('수익률 비교에는 입출금을 걸러낸 시간가중수익률이 필요합니다. B(가상투자 추정)는 볼 수 있습니다.'))
 :`${A?'':'<p><span class="badge est">추정</span> 실제 입출금 대신 월별 순매수금액을 지수에 넣었다고 가정했습니다.</p>'}${chart({labels:L,series:[{name:A?'실제 총 투자자산':'실제 평가금액',v:s.tot.slice(cs,b+1),c:'#243B6B'},{name:'KOSPI였다면',v:vk.slice(cs,b+1),c:'#9AA5B1'},{name:'S&P500이었다면',v:vs.slice(cs,b+1),c:'#E8590C'}],strip:[{name:'KOSPI 대비',v:s.tot.slice(cs,b+1).map((t,i)=>t-vk[cs+i]),fmt:smon,tone:1},{name:'S&P 대비',v:s.tot.slice(cs,b+1).map((t,i)=>t-vs[cs+i]),fmt:smon,tone:1}]})}<p class="note">위 띠 = 실제 금액 − 지수에 넣었다면의 금액. 지수는 배당 미포함, 원화 기준.</p>`)}
 ${sec('종목별 손익 기여',['수익 기여도'],`누적 · 평가손익 + 실현손익${A?' (배당 별도)':''}`,`<div class="grid g2"><div><p class="note" style="margin:0 0 6px"><b class="up">수익 기여 상위</b></p>${hbars(topC.map(c=>({...c,cls:'up'})),it=>smon(it.v))}</div><div><p class="note" style="margin:0 0 6px"><b class="dn">손실 기여 상위</b></p>${botC.length?hbars(botC.map(c=>({...c,cls:'dn'})),it=>smon(it.v)):'<p class="note">손실 종목 없음</p>'}</div></div>`)}`;
}
// ── 위험관리
function vRisk(d){
 const{rows,cash,p,ids}=d,val=sum(rows.map(r=>r.val)),base=val+(cash||0),ms=mergeRows(rows).sort((a,b)=>b.val-a.val),R=rng();
 const w=k=>sum(ms.slice(0,k).map(r=>r.val))/val*100,sh=f=>sum(rows.filter(f).map(r=>r.val))/val*100;
 const s=series(p,ids);let ix=100,pk=100,mdd=0;for(let i=Math.max(R.a,1);i<=R.b;i++){ix*=1+s.r[i];pk=Math.max(pk,ix);mdd=Math.min(mdd,(ix-pk)/pk*100)}
 const std=S.std||{};
 const rowsR=[['최대 종목 비중',w(1),'top1',ms[0]?.n],['상위 3개 종목 비중',w(3),'top3'],['상위 5개 종목 비중',w(5),'top5'],['개별주 비중',sh(r=>r.type==='개별주'),'stk'],['ETF 비중',sh(r=>r.type==='ETF'),'etf'],['레버리지 상품 비중',sh(r=>r.sector==='레버리지'),'lev'],['인버스 상품 비중',sh(r=>r.sector==='인버스'),'inv'],['외화자산 비중(달러)',sh(r=>r.us),'fx'],['예수금 비중',cash==null?null:cash/base*100,'cash']];
 const tr=rowsR.map(([n,v,k,ex])=>{const lim=std[k],over=v!=null&&lim!=null&&v>lim;return`<tr><td><b>${n}</b>${ex?`<div class="sub">${ex}</div>`:''}</td><td><b>${v==null?'<span class="na">미확인</span>':v.toFixed(2)+'%'}</b></td><td style="text-align:left"><div class="bar5"><span style="width:${Math.min(100,v||0)}%"></span>${lim!=null?`<i style="left:${lim}%"></i>`:''}</div></td><td>${lim!=null?lim+'%':'<span class="na">미설정</span>'}</td><td>${lim==null||v==null?'-':over?`<b class="up">초과 +${(v-lim).toFixed(1)}%p</b>`:'기준 이내'}</td></tr>`}).join('');
 const A=p.grade==='A';
 return`<div class="kpis"><div class="kpi main"><div class="l">최대 종목 비중 ${hb('최대 종목 비중')}</div><div class="v">${w(1).toFixed(2)}%</div><div class="s">${ms[0]?.n||'-'}</div></div><div class="kpi"><div class="l">상위 5개 종목 비중 ${hb('투자 집중도')}</div><div class="v">${w(5).toFixed(2)}%</div><div class="s">보유 ${ms.length}종목</div></div><div class="kpi"><div class="l">최대낙폭(MDD) ${hb('최대낙폭(MDD)')}</div><div class="v ${A?'dn':'na'}">${A?pct(mdd):'계산 불가'}</div><div class="s">${A?R.label+' · 월말 관측값 기준':'입출금 자료 없음'}</div></div><div class="kpi"><div class="l">외화자산 비중 ${hb('환율 노출도')}</div><div class="v">${sh(r=>r.us).toFixed(2)}%</div><div class="s">분모: 평가금액</div></div></div>
 ${sec(`위험관리 지표 <button class="btn" style="min-height:32px" id="iv-stdb" type="button">관리 기준 ${S.std?'해제':'예시 적용'}</button>`,['최대 종목 비중','투자 집중도','환율 노출도','레버리지 상품','관리 기준'],'분모: 보유 종목 평가금액 (예수금 비중만 총 투자자산)',`<div class="tw"><table class="risk"><thead><tr><th>지표</th><th>현재</th><th style="text-align:left">비중</th><th>사용자 기준</th><th>상태</th></tr></thead><tbody>${tr}</tbody></table></div><p class="note">관리 기준은 사용자가 직접 정합니다. 기준이 없으면 '위험' 판정을 하지 않습니다. 매수·매도를 권하지 않습니다.</p>`)}
 <div class="grid g2">${sec('집중도 · 상위 종목 누적',['투자 집중도'],'분모: 평가금액',hbars(ms.slice(0,8).map((r,i)=>({n:r.n,v:sum(ms.slice(0,i+1).map(x=>x.val))/val*100,c:'#243B6B'})),it=>it.v.toFixed(1)+'% 누적'))}
 ${sec('보류 중인 지표',['변동성'],'',`<ul class="calc"><li><b>변동성</b>: 일별 시세 확보 후 (3단계)</li><li><b>ETF 구성종목 중복</b>: ETF 구성종목 자료 확보 후 (3단계)</li><li><b>산업·국가 집중도</b>: 업종 자료 수집 후 (2단계)</li><li><b>목표 자산배분 차이</b>: 목표 비중 입력 기능 (2단계)</li></ul>`)}</div>`;
}
function calcBox(){const A=P[S.who].grade==='A';return`<details class="card calc"><summary>이 화면의 계산 기준과 주의사항</summary><ul>
<li>평가금액 = 보유수량 × 월말 종가(미국은 × 월말 환율). 매입금액 = 남은 수량 × 평균매입단가(이동평균).</li>
<li>평가수익률 = 평가손익 ÷ 매입금액. 미국 종목은 원화 기준(환율 변동 포함).</li>
<li>증권사 PDF의 미국 종목은 시세 파일에 티커가 있으면 종가로, 없으면 산 달러 금액 × 환율로(원가 평가) 넣습니다. 달러 외 통화는 뺍니다.</li>
<li>월 수익률은 전월 말 가치가 10만 원 미만이거나 한 달 ±100%를 넘으면 자료 시차로 보고 0으로 둡니다(기간 수익률이 터지는 것을 막기 위한 것).</li>
<li>${A?'투자손익 = 기말 투자자산 − 기초 투자자산 − 외부 순입금. 본인 타 계좌에서 들어온 돈은 외부 입금으로 보되 표시를 남깁니다.':'이 계좌들은 B등급(매매 기록만)입니다. 예수금·입출금·배당·비용이 필요한 지표는 계산하지 않고 이유를 표시합니다.'}</li>
<li>조회 기간: 월 단위 화면은 시작 월 말 ~ 종료 월 말, 매매 이력은 거래일 기준. 보유 종목·위험관리는 기준일 시점 값.</li>
</ul></details>`}
// ───────── ③ 매매 이력 ─────────
function txs(p,ids,R){
 const S_=new Set(ids),A=p.grade==='A',out=[],an=id=>p.accts.find(a=>a.id===id).name;
 p.hold.forEach((h,i)=>{if(!S_.has(h[5]))return;const st=p.start[h[5]],us=h[2]==='US';[0,1].forEach(k=>{const mi=Math.min(LAST,st+Math.floor((LAST-st)*(k?.85:.35))+i%3);const q=k?Math.ceil(h[6]*.4):Math.floor(h[6]*.6);const amt=q*h[7]*(us?h[9]:1);out.push({d:`${ymd(mi)}-${String(5+i*2%20).padStart(2,'0')}`,acct:h[5],an:an(h[5]),k:'매수',n:h[0],code:h[1],mk:h[2],ty:h[3],q,px:h[7],amt,fee:A?Math.round(amt*.00015):null,real:null,left:k?h[6]:q})})});
 sellsSel(p,ids,null).forEach(x=>out.push({d:x.d,acct:x.acct,an:an(x.acct),k:'매도',n:x.n,code:x.code,mk:x.mk,ty:typeOf(x.n),q:x.q,px:x.px,amt:x.amt,fee:A?Math.round(x.amt*(x.us?.0025:.0023)):null,real:x.real,left:x.left}));
 const dv=divsSel(p,ids,null);if(dv)dv.forEach(x=>out.push({d:x[0],acct:x[1],an:an(x[1]),k:x[3],n:x[2],amt:x[4],fee:null,real:null}));
 if(A)ids.forEach(id=>{const dep=p.ser[id].dep;dep.forEach((v,i)=>{const f=i?v-dep[i-1]:v;if(Math.abs(f)<1)return;const self=i%9===4&&f>0;out.push({d:`${ymd(i)}-10`,acct:id,an:an(id),k:f>0?'입금':'출금',n:self?'본인 타 계좌에서 입금':f>0?'이체입금':'이체출금',amt:Math.abs(f),fee:null,real:null,self})})});
 return out.filter(t=>(!R||inR(t.d,R))&&(!t.mk||rowPass(t.mk,t.ty))).sort((a,b)=>b.d.localeCompare(a.d));
}
function vTx(d){
 const{p,ids}=d,A=p.grade==='A',R=rng();let L=txs(p,ids,R);
 const kinds=[['all','전체'],['매수','매수'],['매도','매도'],['dv','배당·이자'],['io','입출금']];
 L=L.filter(t=>S.txk==='all'||(S.txk==='dv'?['배당','이자'].includes(t.k):S.txk==='io'?['입금','출금'].includes(t.k):t.k===S.txk));
 if(S.txq)L=L.filter(t=>t.n.includes(S.txq)||(t.code||'').includes(S.txq));
 const sk=k=>sum(L.filter(t=>t.k===k).map(t=>t.amt));
 const tr=L.slice(0,400).map(t=>`<tr><td>${dfmt(t.d)}</td><td style="text-align:left">${t.an}</td><td style="text-align:left"><span class="badge" style="${t.k==='매도'?'color:var(--dn)':t.k==='매수'?'color:var(--up)':''}">${t.k}</span></td><td style="text-align:left;white-space:normal">${t.mk?mkb(t.code,t.mk,t.ty):''}${t.n}${t.self?' <span class="badge est">확인 필요</span>':''}</td><td>${t.q?t.q.toLocaleString():''}</td><td>${t.px?(t.mk==='US'?'$'+t.px:won(t.px)):''}</td><td>${won(t.amt)}</td><td>${t.fee==null?(t.q&&!A?'<span class="na">미확인</span>':''):won(t.fee)}</td><td class="${cls(t.real)}">${t.real==null?'':smon(t.real)}</td><td>${t.left!=null?t.left.toLocaleString():''}</td></tr>`).join('');
 return sec('전체 거래',['수수료·세금','누적 실현손익','거래 후 보유수량','본인 타 계좌 입금'],`거래일 ${dfmt(R.d0)}~${dfmt(R.d1)} (위 조회 기간에서 변경) · 합계도 같은 조건`,
 `<div class="seg2">${kinds.map(([k,l])=>`<button type="button" data-txk="${k}" class="${S.txk===k?'on':''}">${l}</button>`).join('')}<input id="iv-txq" placeholder="종목 검색" value="${S.txq}" style="min-height:34px;border:1px solid var(--line);border-radius:16px;padding:0 12px;background:var(--card);margin-left:auto" aria-label="종목 검색"></div>
 <div class="kpis" style="margin-bottom:10px"><div class="kpi"><div class="l">거래 건수</div><div class="v">${L.length}건</div><div class="s">${R.label}</div></div><div class="kpi"><div class="l">매수금액</div><div class="v">${man(sk('매수'))}</div><div class="s">${L.filter(t=>t.k==='매수').length}건</div></div><div class="kpi"><div class="l">매도금액</div><div class="v">${man(sk('매도'))}</div><div class="s">${L.filter(t=>t.k==='매도').length}건</div></div><div class="kpi"><div class="l">실현손익</div><div class="v ${cls(sum(L.map(t=>t.real)))}">${smon(sum(L.map(t=>t.real)))}</div><div class="s">${A?'수수료·세금 '+man(sum(L.map(t=>t.fee)))+' 포함 차감':'비용 미반영'}</div></div></div>
 <div class="tw"><table><thead><tr><th>거래일</th><th>계좌</th><th>유형</th><th>종목·내용</th><th>수량</th><th>단가</th><th>거래금액(원)</th><th>수수료·세금</th><th>실현손익</th><th>거래 후 보유수량</th></tr></thead><tbody>${tr||'<tr><td colspan="10" class="na">조건에 맞는 거래 없음</td></tr>'}</tbody></table></div>
 <p class="note">${A?"입금 중 본인 타 증권 계좌에서 온 돈은 '확인 필요'로 표시합니다(상대 계좌 미등록).":'ETF쇼핑 자료는 매수·매도만 있어 배당·입출금·수수료는 표시되지 않습니다.'} 미국 종목 거래금액은 원화 환산 추정입니다.${L.length>400?' 표는 최근 400건까지 표시합니다.':''}</p>`);
}
function vReal(d){
 const{p,ids}=d,A=p.grade==='A',R=rng(),L=sellsSel(p,ids,R),{cs,b}=R,ML=M.slice(cs,b+1);
 const gain=sum(L.filter(x=>x.real>0).map(x=>x.real)),loss=sum(L.filter(x=>x.real<0).map(x=>x.real)),costS=sum(L.map(x=>x.cost));
 const mv=ML.map(m=>sum(L.filter(x=>x.d.slice(2,4)+'.'+x.d.slice(5,7)===m).map(x=>x.real)));let c=0;const cm=mv.map(v=>c+=v);
 const bs={};L.forEach(x=>{const o=bs[x.n]||(bs[x.n]={n:x.n,mk:x.mk,real:0,cost:0,amt:0,cnt:0,last:''});o.real+=x.real;o.cost+=x.cost;o.amt+=x.amt;o.cnt++;if(x.d>o.last)o.last=x.d});const st=Object.values(bs).sort((x,y)=>y.real-x.real);
 return`<div class="kpis"><div class="kpi main"><div class="l">기간 실현손익 ${hb('누적 실현손익')}</div><div class="v ${cls(gain+loss)}">${smon(gain+loss)}원</div><div class="s">${R.label} · ${A?'수수료·세금 차감 후':'비용 미반영'}</div></div><div class="kpi"><div class="l">실현이익 합계</div><div class="v up">${smon(gain)}</div><div class="s">${L.filter(x=>x.real>0).length}건</div></div><div class="kpi"><div class="l">실현손실 합계</div><div class="v dn">${smon(loss)}</div><div class="s">${L.filter(x=>x.real<0).length}건</div></div><div class="kpi"><div class="l">실현수익률 (금액 기준) ${hb('실현수익률')}</div><div class="v ${cls(gain+loss)}">${pct((gain+loss)/costS*100)}</div><div class="s">실현손익 ÷ 매도분 취득원가</div></div></div>
 ${sec('월별 실현손익',['누적 실현손익'],`${M[cs]}~${M[b]} · 빨강 이익 / 파랑 손실`,chart({labels:ML,series:[{name:'월 실현손익',v:mv}],signed:true,fmt:smon,strip:[{name:'누적',v:cm,fmt:smon,tone:1}]}))}
 ${sec('종목별 실현손익',['누적 실현손익','실현수익률'],'조회 기간 내 매도 기준',`<div class="tw"><table><thead><tr><th>종목</th><th>매도 건수</th><th>매도금액</th><th>매도분 취득원가</th><th>실현손익</th><th>실현수익률</th><th>최근 매도일</th></tr></thead><tbody>${st.map(o=>`<tr><td><span class="mk ${o.mk}">${o.mk}</span><b>${o.n}</b></td><td>${o.cnt}</td><td>${man(o.amt)}</td><td>${man(o.cost)}</td><td class="${cls(o.real)}"><b>${smon(o.real)}</b></td><td class="${cls(o.real)}">${pct(o.real/o.cost*100)}</td><td>${dfmt(o.last)}</td></tr>`).join('')||'<tr><td colspan="7" class="na">조회 기간에 매도 없음</td></tr>'}</tbody></table></div>`)}`;
}
function vAna(d){
 const{p,ids}=d,A=p.grade==='A',R=rng(),L=sellsSel(p,ids,R);if(!L.length)return sec('매매 분석',['수익 거래 비율'],'',NA('조회 기간에 매도 거래가 없습니다. 기간을 넓혀 보세요.'));
 const W=L.filter(x=>x.real>0),Lo=L.filter(x=>x.real<0);
 const ag=sum(W.map(x=>x.real))/(W.length||1),al=Math.abs(sum(Lo.map(x=>x.real)))/(Lo.length||1),pf=sum(W.map(x=>x.real))/(Math.abs(sum(Lo.map(x=>x.real)))||1);
 const avgRet=sum(L.map(x=>x.real/x.cost*100))/L.length,amtRet=sum(L.map(x=>x.real))/sum(L.map(x=>x.cost))*100;
 const fees=A?sum(txs(p,ids,R).filter(t=>t.k==='매도'||t.k==='매수').map(t=>t.fee)):null;
 const B=[['당일 매매',0,0],['1~7일',1,7],['8~30일',8,30],['31~90일',31,90],['91~180일',91,180],['181~365일',181,365],['366일 이상',366,1e9]];
 const bt=B.map(([l,a,b])=>{const x=L.filter(s=>s.days>=a&&s.days<=b),w=x.filter(s=>s.real>0),r=sum(x.map(s=>s.real));return`<tr><td>${l}</td><td>${x.length}</td><td class="${cls(r)}">${x.length?smon(r):'-'}</td><td>${x.length?(w.length/x.length*100).toFixed(0)+'%':'-'}</td><td class="${cls(r)}">${x.length?pct(sum(x.map(s=>s.real/s.cost*100))/x.length,1):'-'}</td></tr>`}).join('');
 const after=L.map(x=>{const nowK=x.now*(x.us?FX:1)*x.q,diff=nowK-x.amt,chg=(x.now/x.px-1)*100;return`<tr><td>${mkb(x.code,x.mk,typeOf(x.n))}<b>${x.n}</b><div class="sub">매도 ${dfmt(x.d)}</div></td><td>${x.q}</td><td>${x.us?'$'+x.px:won(x.px)}</td><td class="${cls(x.real)}">${smon(x.real)}</td><td>${x.us?'$'+x.now:won(x.now)}</td><td class="${cls(chg)}">${pct(chg,1)}</td><td class="${cls(diff)}">${smon(diff)}</td><td>${x.days}일</td></tr>`}).join('');
 const k=(l,t,v,sub,m)=>`<div class="kpi${m?' main':''}"><div class="l">${l} ${hb(t)}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`;
 return`<div class="kpis">${k('수익 거래 비율','수익 거래 비율',(W.length/L.length*100).toFixed(1)+'%',`수익 ${W.length} · 손실 ${Lo.length} · ${R.label}`,1)}${k('손익비','손익비',Lo.length&&W.length?(ag/al).toFixed(2):'-',Lo.length?`평균 이익 ${smon(ag)} / 평균 손실 −${man(al)}`:'손실 거래 없음')}${k('Profit Factor','Profit Factor',Lo.length?pf.toFixed(2):'-',Lo.length?'총 실현이익 ÷ 총 실현손실':'손실 거래 없음')}${k('평균 보유기간','평균 보유기간',Math.round(sum(L.map(x=>x.days))/L.length)+'일','처음 산 날 → 판 날')}${k('매매 비용','매매 비용',A?man(fees)+'원':'미확인',A?'수수료·세금':'B등급 · 비용 자료 없음')}</div>
 ${sec('수익률 두 가지',['거래별 평균 수익률','실현수익률'],'단순 평균과 금액 기준은 다릅니다',`<div class="kpis"><div class="kpi"><div class="l">거래별 평균 수익률</div><div class="v ${cls(avgRet)}">${pct(avgRet)}</div><div class="s">매도 ${L.length}건의 수익률을 단순 평균</div></div><div class="kpi"><div class="l">금액 기준 실현수익률</div><div class="v ${cls(amtRet)}">${pct(amtRet)}</div><div class="s">실현손익 합 ÷ 매도분 취득원가 합</div></div></div>`)}
 ${sec('보유기간별 성과',['보유기간','수익 거래 비율','실현수익률'],R.label,`<div class="tw"><table><thead><tr><th>보유기간</th><th>거래 건수</th><th>실현손익</th><th>수익 거래 비율</th><th>평균 실현수익률</th></tr></thead><tbody>${bt}</tbody></table></div>`)}
 ${sec('매도 후 주가 변화',['매도 후 주가 변화','계속 보유 시 차액','보유기간'],'최근 수집일 종가 기준 · 판단의 옳고 그름을 단정하지 않습니다',`<div class="tw"><table><thead><tr><th>종목 · 매도일</th><th>수량</th><th>매도가</th><th>실현손익</th><th>최근 종가</th><th>매도 후 변화</th><th>계속 보유 시 차액</th><th>보유기간</th></tr></thead><tbody>${after}</tbody></table></div>`)}
 <p class="note">분석 단위: 같은 날·같은 계좌·같은 종목 매도를 1건으로 묶음. 취득원가: 이동평균법.</p>`;
}
function vDiv(d){
 const{p,ids}=d,R=rng();if(!p.divs)return sec('배당·이자',['배당수익'],'',NA('ETF쇼핑은 배당 내역 내보내기를 지원하지 않습니다. 증권사 거래내역 PDF를 올리면 배당·이자가 자동으로 집계됩니다.'));
 const L=divsSel(p,ids,R),dv=L.filter(x=>x[3]==='배당'),it=L.filter(x=>x[3]==='이자'),{cs,b}=R,ML=M.slice(cs,b+1);
 const mv=ML.map(m=>sum(dv.filter(x=>x[0].slice(2,4)+'.'+x[0].slice(5,7)===m).map(x=>x[4])));let c=0;const cm=mv.map(v=>c+=v);
 const bs={};dv.forEach(x=>{bs[x[2]]=(bs[x[2]]||0)+x[4]});const tot=sum(dv.map(x=>x[4]));
 return`<div class="kpis"><div class="kpi main"><div class="l">기간 배당수익 (세후) ${hb('배당수익')}</div><div class="v up">${smon(tot)}원</div><div class="s">${dv.length}건 · ${R.label}</div></div><div class="kpi"><div class="l">월평균 배당수익</div><div class="v">${won(tot/R.months)}원</div><div class="s">${R.months}개월 평균</div></div><div class="kpi"><div class="l">이자수익 ${hb('이자수익')}</div><div class="v up">${smon(sum(it.map(x=>x[4])))}원</div><div class="s">예탁금 이용료</div></div><div class="kpi"><div class="l">세전 배당 · 세금</div><div class="v na">2단계</div><div class="s">원천징수 분리 표시 예정</div></div></div>
 <div class="grid g2">${sec('월별 배당수익',['배당수익'],`${M[cs]}~${M[b]}`,chart({labels:ML,series:[{name:'배당수익',v:mv,c:'#243B6B'}],fmt:v=>won(v),strip:[{name:'누적',v:cm,fmt:man}]}))}${sec('종목별 배당수익',['배당수익'],'금액 · 비중',hbars(Object.entries(bs).sort((a,b)=>b[1]-a[1]).map(([n,v])=>({n,v,c:'#243B6B'})),x=>won(x.v)+' · '+(x.v/tot*100).toFixed(1)+'%'))}</div>
 ${sec('지급 이력',['배당수익','이자수익'],'',`<div class="tw"><table><thead><tr><th>지급일</th><th style="text-align:left">계좌</th><th style="text-align:left">종목</th><th style="text-align:left">구분</th><th>금액(세후)</th></tr></thead><tbody>${L.map(x=>`<tr><td>${dfmt(x[0])}</td><td style="text-align:left">${p.accts.find(a=>a.id===x[1]).name}</td><td style="text-align:left">${x[2]}</td><td style="text-align:left">${x[3]}</td><td>${won(x[4])}</td></tr>`).join('')||'<tr><td colspan="5" class="na">조회 기간에 지급 없음</td></tr>'}</tbody></table></div>`)}`;
}
function vFlow(d){
 const{p,ids}=d,A=p.grade==='A',s=series(p,ids),R=rng(),{cs,b}=R,ML=M.slice(cs,b+1);
 if(!A)return sec('입출금',['누적 순매수금액'],'',NA('ETF쇼핑 자료에는 외부 입금·출금 기록이 없습니다. 아래는 대신 볼 수 있는 월별 순매수금액(매수 − 매도)입니다.'))+sec('월별 순매수금액 <span class="badge est">대체 지표</span>',['월간 순매수','누적 순매수금액'],`${M[cs]}~${M[b]}`,chart({labels:ML,series:[{name:'월간 순매수',v:s.flow.slice(cs,b+1),c:'#6E86B8'}],fmt:smon,strip:[{name:'누적 순매수',v:s.dep.slice(cs,b+1),fmt:man}]}));
 const L=txs(p,ids,R).filter(t=>t.k==='입금'||t.k==='출금'),inS=sum(L.filter(t=>t.k==='입금').map(t=>t.amt)),outS=sum(L.filter(t=>t.k==='출금').map(t=>t.amt)),selfS=sum(L.filter(t=>t.self).map(t=>t.amt));
 return`<div class="kpis"><div class="kpi main"><div class="l">기간 순입금 ${hb('월간 순입금')}</div><div class="v">${smon(inS-outS)}원</div><div class="s">${R.label} · 입금 − 출금</div></div><div class="kpi"><div class="l">입금</div><div class="v">${won(inS)}원</div><div class="s">${L.filter(t=>t.k==='입금').length}건</div></div><div class="kpi"><div class="l">출금</div><div class="v">${won(outS)}원</div><div class="s">${L.filter(t=>t.k==='출금').length}건</div></div><div class="kpi"><div class="l">본인 타 계좌에서 입금 ${hb('본인 타 계좌 입금')}</div><div class="v" style="color:var(--warn)">${won(selfS)}원</div><div class="s">상대 계좌 미등록 · 외부 입금으로 처리</div></div><div class="kpi"><div class="l">누적 순입금 ${hb('누적 순입금')}</div><div class="v">${man(s.dep[b])}원</div><div class="s">${M[b]} 말 · 처음부터</div></div></div>
 ${sec('월별 순입금',['월간 순입금','누적 순입금'],`${M[cs]}~${M[b]}`,chart({labels:ML,series:[{name:'월간 순입금',v:s.flow.slice(cs,b+1),c:'#6E86B8'}],fmt:smon,strip:[{name:'누적 순입금',v:s.dep.slice(cs,b+1),fmt:man}]}))}
 ${sec('입출금 내역',['본인 타 계좌 입금'],'주식 매수·매도는 포함하지 않음',`<div class="tw"><table><thead><tr><th>일자</th><th style="text-align:left">계좌</th><th style="text-align:left">구분</th><th style="text-align:left">내용</th><th>금액</th></tr></thead><tbody>${L.map(t=>`<tr><td>${dfmt(t.d)}</td><td style="text-align:left">${t.an}</td><td style="text-align:left">${t.k}</td><td style="text-align:left">${t.n}${t.self?' <span class="badge est">확인 필요</span>':''}</td><td class="${t.k==='출금'?'dn':''}">${t.k==='출금'?'−':''}${won(t.amt)}</td></tr>`).join('')||'<tr><td colspan="5" class="na">조회 기간에 입출금 없음</td></tr>'}</tbody></table></div>`)}`;
}
// ───────── 시장 지표 (원래 앱 구성) ─────────
const MK_R=[['wtd','이번 주'],['mtd','이번 달'],['ytd','올해'],['1y','최근 1년'],['3y','3년'],['5y','5년'],['all','전체']];
const addD=(d,n)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10)};
function rangeStart(last,rk){const d=new Date(last+'T00:00:00Z');if(rk==='wtd'){const w=(d.getUTCDay()+6)%7;return addD(last,-w)}if(rk==='mtd')return last.slice(0,8)+'01';if(rk==='ytd')return last.slice(0,4)+'-01-01';if(rk==='1y')return addD(last,-365);if(rk==='3y')return addD(last,-365*3);if(rk==='5y')return addD(last,-365*5);return'0000'}
const fmtMk=(v,u)=>u==='%'?v.toFixed(3)+'%':u==='$'?'$'+v.toLocaleString('en-US',{maximumFractionDigits:2}):u==='원'?v.toLocaleString('ko-KR',{maximumFractionDigits:2})+'원':v.toLocaleString('ko-KR',{maximumFractionDigits:2});
const LINKS={국내:[['네이버 증권','https://finance.naver.com/'],['네이버 증권(모바일)','https://m.stock.naver.com/'],['한국거래소','https://data.krx.co.kr/']],해외:[['네이버 해외증시','https://m.stock.naver.com/worldstock/'],['인베스팅닷컴','https://kr.investing.com/'],['TradingView','https://kr.tradingview.com/']],코인:[['업비트','https://upbit.com/exchange'],['빗썸','https://www.bithumb.com/'],['코인마켓캡','https://coinmarketcap.com/ko/']]};
function vMkt(){
 const rk=S.mkr,items=Object.entries(G.MKT);
 const card=([sym,it])=>{const pts=it.pts.map(([o,v])=>[addD(it.d0,o),v]);const[ld,lv]=it.last,pv=it.prev?.[1],ch=pv?lv-pv:null,chp=pv?(lv/pv-1)*100:null;const st=rangeStart(ld,rk);const before=pts.filter(p=>p[0]<st).at(-1);const rp=[...(before?[before]:[]),...pts.filter(p=>p[0]>=st)];const rch=rp.length>1?(rp.at(-1)[1]/rp[0][1]-1)*100:null;
  return`<section class="card mkc"><h2 style="margin-bottom:2px">${it.name} <small>${sym}</small>${qb(['전일 대비','기간 등락률',sym==='KRW=X'?'원/달러 환율':sym==='^TNX'?'미국 10년 국채 금리':'지수'],it.name)}</h2><div class="mv">${fmtMk(lv,it.unit)}</div>
  <div class="${cls(ch)}" style="font-size:13px;font-weight:600">${ch==null?'':`전일 대비 ${sgn(ch)}${fmtMk(Math.abs(ch),it.unit==='%'?'%p':it.unit).replace('%p%','%p')} (${pct(chp)})`}</div>
  ${chart({type:'spark',pts:rp,fmt:v=>fmtMk(v,it.unit)})}<div style="font-size:13px">${MK_R.find(x=>x[0]===rk)[1]} <b class="${cls(rch)}">${pct(rch)}</b> <span class="note">(${rp[0]?.[0]||'-'} 종가 대비 · 시작 ${rp[0]?fmtMk(rp[0][1],it.unit):'-'})</span></div></section>`};
 const ADD={'국내':[['^KS200','코스피 200',1],['^KQ150','코스닥 150',3]],'해외':[['^NDX','나스닥 100',2],['^SOX','필라델피아 반도체',4],['^VIX','VIX (변동성 지수)',5],['^HSI','항셍',7]],'가상자산':[['BTC-KRW','비트코인(원)',0],['ETH-KRW','이더리움(원)',1],['XRP-KRW','XRP(원)',2],['SOL-KRW','솔라나(원)',3]]};
 const pend=([sym,n])=>`<section class="card mkc"><h2 style="margin-bottom:2px">${n} <small>${sym}</small><span class="badge est">추가 예정</span></h2><div class="mv na">자료 수집 전</div><p class="note">앱 반영 시 매일 자동 수집에 추가합니다. 다른 지표와 같은 형식(현재값·전일 대비·그래프·기간 등락률)으로 나옵니다.</p></section>`;
 const ORD={'^KS11':0,'^KQ11':2,'^GSPC':0,'^IXIC':1,'^DJI':3,'^N225':6};
 const lastOf=g=>{const ds=items.filter(([,it])=>it.group===g).map(([,it])=>it.last[0]).sort();return ds.length?ds.at(-1):null};
 const grp=g=>{const ld=lastOf(g);const L=[...items.filter(([,it])=>it.group===g).map(e=>[ORD[e[0]]??9,card(e)]),...(ADD[g]||[]).map(a=>[a[2],pend(a)])].sort((a,b)=>a[0]-b[0]);return`<h2 class="sec">${g} <small class="note">${L.length}개${ld?` · ${ld} 종가 기준`:''}</small></h2><div class="mkg">${L.map(x=>x[1]).join('')}</div>`};
 const fetched=new Date(G.MKT['^KS11']?G.ASOF:G.ASOF);
 const tvCfg={width:'100%',height:520,symbolsGroups:[['미국',[['FOREXCOM:SPXUSD','S&P 500'],['FOREXCOM:NSXUSD','나스닥 100'],['FOREXCOM:DJI','다우']]],['코인',[['UPBIT:BTCKRW','비트코인(원)'],['UPBIT:ETHKRW','이더리움(원)'],['UPBIT:XRPKRW','리플(원)']]],['환율',[['FX_IDC:USDKRW','원/달러'],['FX_IDC:JPYKRW','원/엔'],['FX_IDC:EURKRW','원/유로']]],['원자재',[['TVC:USOIL','WTI 원유'],['TVC:GOLD','금(온스)'],['TVC:SILVER','은']]]].map(([n,s])=>({name:n,symbols:s.map(([a,b])=>({name:a,displayName:b}))})),showSymbolLogo:true,isTransparent:true,colorTheme:document.documentElement.dataset.theme==='dark'?'dark':'light',locale:'kr'};
 return`<section class="card lk"><h2 style="margin-bottom:6px">주요 사이트 바로가기 <small>자세한 차트·실시간 시세</small></h2>${Object.entries(LINKS).map(([k,l])=>`<div class="links" style="margin:4px 0"><span class="k">${k}</span>${l.map(([n,u])=>`<a href="${u}" target="_blank" rel="noopener noreferrer">${n} ↗</a>`).join('')}</div>`).join('')}</section>
 <div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between"><div class="seg2" style="margin:0" id="iv-mkr">${MK_R.map(([k,l])=>`<button type="button" data-mkr="${k}" class="${k===rk?'on':''}">${l}</button>`).join('')}</div><span class="note" style="margin:0">기준: 각 시장 마지막 거래일 종가 (묶음마다 제목 옆에 표시) · 매일 자동 수집 · 전일 대비 = 그 전 거래일 종가 대비</span></div>
 ${grp('국내')}${grp('해외')}${grp('가상자산')}${grp('환율·원자재')}
 ${sec('지수 비교 (기준 100)',['지수','S&P 500 원화 환산','벤치마크'],'월말 · 최근 1년 · 투자성과의 지수 비교와 같은 자료',chart({type:'line',labels:M.slice(LAST-12),lines:[{name:'KOSPI',v:G.KOSPI.slice(LAST-12).map(v=>v/G.KOSPI[LAST-12]*100),c:'#2C7AB8'},{name:'S&P500(원화)',v:G.SPXK.slice(LAST-12).map(v=>v/G.SPXK[LAST-12]*100),c:'#E8590C'}],fmt:v=>v.toFixed(1)}))}
 <details class="card"><summary style="cursor:pointer;font-weight:700">실시간 위젯 (TradingView · 해외·코인·환율·원자재) <small class="note">지연 시세일 수 있음 · 인터넷 연결 필요</small></summary><iframe class="tv" title="실시간 시세" style="height:520px;margin-top:10px" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups" src="https://s.tradingview.com/embed-widget/market-quotes/?locale=kr#${encodeURIComponent(JSON.stringify(tvCfg))}"></iframe><p class="note">TradingView 무료 위젯은 한국거래소(KRX) 지수를 제공하지 않아 국내 지수는 위쪽 카드(일봉 종가)로 봅니다.</p></details>
`;
}

// ───────── 6차: 단위 묶기 · 시장 구분 · 시장 지표 개편 (앞 정의를 덮어씀) ─────────
S.unit=null;S.pop=null;S.dm=S.mon;S.dFrom=S.from;S.dTo=S.to;S.cmp=['^KS11','^GSPC'];S.cmpR='1y';
const UNITS=[['m','월'],['q','분기'],['h','반기'],['y','연']];
const UNM={m:'월',q:'분기',h:'반기',y:'연'};
function unitOf(R){return S.unit||((R.b-R.cs+1)>24?'q':'m')}
function bks(cs,b,u){const out=[];for(let i=cs;i<=b;i++){const yy=M[i].slice(0,2),mm=+M[i].slice(3);const k=u==='m'?M[i]:u==='q'?`${yy}.${Math.ceil(mm/3)}Q`:u==='h'?`${yy} ${mm<=6?'상':'하'}`:'20'+yy;const o=out.at(-1);if(o&&o.k===k)o.i1=i;else out.push({k,i0:i,i1:i})}return out}
const lastB=(B,a)=>B.map(k=>a[k.i1]),sumB=(B,a)=>B.map(k=>sum(a.slice(k.i0,k.i1+1))),prodB=(B,r)=>B.map(k=>{let x=1;for(let i=k.i0;i<=k.i1;i++)x*=1+r[i];return x-1});
const unitSeg=R=>{const u=unitOf(R);return`<span class="useg" title="막대·선을 묶는 단위">${UNITS.map(([k,l])=>`<button type="button" data-unit="${k}" class="${u===k?'on':''}">${l}</button>`).join('')}</span>`};
// 월별 값(길이 N) 만들기: 날짜가 든 항목을 월 위치에 합산
const byMonth=(list,dOf,vOf)=>{const a=Array(N).fill(0);list.forEach(x=>{const d=dOf(x),i=M.indexOf(d.slice(2,4)+'.'+d.slice(5,7));if(i>=0)a[i]+=vOf(x)});return a};
// ── 시장 구분 표시
const EXCH={'005930':'코스피','000660':'코스피','373220':'코스피','005380':'코스피','105560':'코스피','069500':'코스피','122630':'코스피','035420':'코스피','247540':'코스닥','360750':'코스피','379810':'코스피','035720':'코스피','028300':'코스닥','068270':'코스피',NVDA:'나스닥',TSLA:'나스닥',AAPL:'나스닥',MSFT:'나스닥',QQQ:'나스닥',TQQQ:'나스닥',SOXL:'뉴욕',VOO:'뉴욕',SCHD:'뉴욕',SGOV:'뉴욕'};
const XC={코스피:'xk',코스닥:'xq',나스닥:'xn',뉴욕:'xy'};
function codeOf(n){for(const p of Object.values(P)){const h=p.hold.find(x=>x[0]===n);if(h)return h[1];const s=p.sells.find(x=>x[2]===n);if(s)return s[3]}return null}
function mkb(code,mk,ty){const x=EXCH[code]||(mk==='US'?'미국':mk==='KR'?'국내':'');if(!x)return'';return`<span class="mk ${XC[x]||''}">${x}</span>${ty==='ETF'?'<span class="mk xe">ETF</span>':''}`}
// ── 투자자산 추이 (단위 묶기)
function trendChart(p,s,R){
 const A=p.grade==='A',{cs,b}=R,u=unitOf(R),B=bks(cs,b,u),L=B.map(k=>k.k),U=UNM[u];
 const cs_=A?[['asset','투자자산 추이'],['gain','누적 투자손익'],['rate','누적손익률'],['mpl',U+'별 투자손익'],['flow',U+'별 순입금']]:[['asset','순매수금액 vs 평가금액'],['gain','누적 매매손익'],['rate','누적 매매손익률'],['flow',U+'별 순매수']];
 if(!cs_.find(c=>c[0]===S.chart))S.chart='asset';
 const dep=lastB(B,s.dep),tot=lastB(B,s.tot),gain=tot.map((t,i)=>t-dep[i]),rate=gain.map((g,i)=>dep[i]>0?g/dep[i]*100:null);
 let cum=0;const pl=sumB(B,s.pl),cumPL=pl.map(v=>cum+=v);
 const body=S.chart==='asset'?chart({labels:L,series:[{name:A?'누적 순입금':'누적 순매수금액',v:dep,c:'#9AA5B1'},{name:A?'총 투자자산':'평가금액',v:tot,c:'#243B6B'}],strip:[{name:'차이',v:gain,fmt:smon,tone:1},{name:'차이율',v:rate,fmt:v=>pct(v,1),tone:1}]})
 :S.chart==='gain'?chart({labels:L,series:[{name:A?'누적 투자손익':'누적 매매손익',v:gain}],signed:true,fmt:smon})
 :S.chart==='rate'?chart({type:'line',labels:L,lines:[{name:A?'단순 누적손익률':'누적 매매손익률',v:rate,c:'var(--brand)'}],fmt:v=>pct(v,1)})
 :S.chart==='mpl'?chart({labels:L,series:[{name:U+'별 투자손익',v:pl}],signed:true,fmt:smon,strip:[{name:'누적',v:cumPL,fmt:smon,tone:1}]})
 :chart({labels:L,series:[{name:A?U+'별 순입금':U+'별 순매수',v:sumB(B,s.flow),c:'#6E86B8'}],fmt:smon,strip:[{name:A?'누적 순입금':'누적 순매수',v:dep,fmt:man}]});
 const terms=A?['누적 순입금','총 투자자산','차이·차이율','누적 투자손익','단순 누적손익률','월간 투자손익','월간 순입금','묶는 단위']:['누적 순매수금액','평가금액','차이·차이율','누적 매매손익','월간 순매수','묶는 단위'];
 return sec(A?'투자자산 추이':'평가금액 추이',terms,`${U} 단위 · ${M[cs]}~${M[b]}`,`<div class="seg2">${cs_.map(([c,l])=>`<button type="button" data-chart="${c}" class="${S.chart===c?'on':''}">${l}</button>`).join('')}${unitSeg(R)}</div>${body}${S.chart==='asset'?`<p class="note">위 띠: 차이 = ${A?'총 투자자산 − 누적 순입금':'평가금액 − 누적 순매수금액'}, 차이율 = 차이 ÷ ${A?'누적 순입금':'누적 순매수금액'}. ${u==='m'?'':U+' 단위는 그 '+U+' 마지막 달 말 값입니다. '}빨강 이익 / 파랑 손실.</p>`:''}`);
}
// ── 투자성과 (단위 묶기)
function vPerf(d){
 const{rows,p,ids}=d,s=series(p,ids),R=rng(),{a,b,cs}=R,A=p.grade==='A',u=unitOf(R),U=UNM[u],B=bks(cs,b,u),LB=B.map(k=>k.k);
 const base=Math.max(a-1,0);const myF=Array(N).fill(null);let x=100;myF[base]=100;for(let i=base+1;i<=b;i++){x*=1+s.r[i];myF[i]=x}
 const ksF=G.KOSPI.map(v=>v/G.KOSPI[base]*100),spF=G.SPXK.map(v=>v/G.SPXK[base]*100);
 const B2=[{k:M[base]+' (기준)',i0:base,i1:base},...bks(base+1>b?b:base+1,b,u)].filter((k,i,arr)=>i===0||k.i1>arr[0].i1),L2=B2.map(k=>k.k);
 const ret=myF[b]-100,kr_=ksF[b]-100,sr_=spF[b]-100,ppl=perPL(s,a,b);
 const sim=ix=>{let q=0;return s.flow.map((f,i)=>{q+=f/ix[i];return q*ix[i]})},vk=sim(G.KOSPI),vs=sim(G.SPXK);
 const per=[['선택 기간 · '+R.label,a,b],['최근 1개월',LAST,LAST],['최근 3개월',LAST-2,LAST],['최근 6개월',LAST-5,LAST],['올해',ytdI(),LAST],['최근 1년',LAST-11,LAST],['최근 3년',LAST-35,LAST],['전체',0,LAST]].filter(([l,x0],k)=>k===0||l==='전체'||x0>=0);
 const tbl=A?`<div class="tw"><table><thead><tr><th>구분</th><th>기초 투자자산</th><th>순입금</th><th>투자손익</th><th>기말 투자자산</th><th>기간 수익률(TWR)</th><th>실현손익</th><th>배당수익</th><th>매매 비용(추정)</th></tr></thead><tbody>${per.map(([l,x0,x1],k)=>{const r=perfRow(p,s,ids,x0,x1);return`<tr${k?'':' class="grp"'}><td><b>${l}</b><div class="sub">${M[x0]}~${M[x1]}</div></td><td>${man(r.begin)}</td><td>${smon(r.flow)}</td><td class="${cls(r.pl)}"><b>${smon(r.pl)}</b></td><td>${man(r.end)}</td><td class="${cls(r.tw)}"><b>${pct(r.tw)}</b></td><td class="${cls(r.real)}">${smon(r.real)}</td><td class="up">${smon(r.div)}</td><td class="dn">−${man(r.fee)}</td></tr>`}).join('')}</tbody></table></div><p class="note">기말 − 기초 − 순입금 = 투자손익. 월말 관측값 기준이며 입금은 월말에 들어온 것으로 봅니다.</p>`
 :NA('기간 투자손익·기간 수익률(TWR)에는 예수금과 외부 입출금 기록이 필요합니다. ETF쇼핑 자료에는 없어서 계산하지 않습니다. 증권사 거래내역 PDF를 올리면 A등급으로 바뀌어 계산됩니다.');
 const gain=s.tot.map((t,i)=>t-s.dep[i]);
 const pl=sumB(B,s.pl),rB=prodB(B,s.r);let cum=0;const cp=pl.map(v=>cum+=v);
 const mtbl=A?`<div class="tw" style="max-height:300px;margin-top:10px"><table><thead><tr><th>${U}</th><th>${U} 말 투자자산</th><th>순입금</th><th>투자손익</th><th>${U} 수익률</th><th>누적 투자손익(기간)</th></tr></thead><tbody>${B.map((k,i)=>[k,i]).reverse().map(([k,i])=>`<tr><td>${k.k}</td><td>${man(s.tot[k.i1])}</td><td>${smon(sum(s.flow.slice(k.i0,k.i1+1)))}</td><td class="${cls(pl[i])}"><b>${smon(pl[i])}</b></td><td class="${cls(pl[i])}">${pct(rB[i]*100)}</td><td class="${cls(cp[i])}">${smon(cp[i])}</td></tr>`).join('')}</tbody></table></div>`:'';
 const allS=sellsSel(p,ids,null);const contrib=mergeRows(rows).map(x=>({n:x.n,v:x.pl+sum(allS.filter(t=>t.n===x.n).map(t=>t.real))}));allS.forEach(t=>{if(!contrib.find(c=>c.n===t.n))contrib.push({n:t.n,v:sum(allS.filter(z=>z.n===t.n).map(z=>z.real))})});
 contrib.sort((x,y)=>y.v-x.v);const topC=contrib.filter(c=>c.v>0).slice(0,5),botC=contrib.filter(c=>c.v<0).reverse().slice(0,5);
 const k=(l,t,v,c,sub)=>`<div class="kpi${l.startsWith('!')?' main':''}"><div class="l">${l.replace('!','')} ${hb(t)}</div><div class="v ${c}">${v}</div><div class="s">${sub}</div></div>`;
 return`<div class="kpis">${k('!'+(A?'기간 투자손익':'누적 매매손익'),A?'기간 투자손익':'누적 매매손익',smon(A?ppl:gain[b])+'원',cls(A?ppl:gain[b]),A?R.label+' · '+R.ml+' · 입금 효과 제외':'평가금액 − 누적 순매수금액')}
 ${k('기간 수익률','시간가중수익률(TWR)',A?pct(ret):'계산 불가',A?cls(ret):'na',A?'시간가중 · 월말 기준':'입출금 자료 없음')}
 ${k('KOSPI 대비','벤치마크',A?sgn(ret-kr_)+Math.abs(ret-kr_).toFixed(2)+'%p':'계산 불가',A?cls(ret-kr_):'na','KOSPI '+pct(kr_))}
 ${k('S&amp;P500 대비','벤치마크',A?sgn(ret-sr_)+Math.abs(ret-sr_).toFixed(2)+'%p':'계산 불가',A?cls(ret-sr_):'na','S&amp;P500(원화) '+pct(sr_))}</div>
 ${sec('기간별 투자성과',['기간 투자손익','시간가중수익률(TWR)','누적 실현손익','배당수익','매매 비용'],'첫 줄이 위에서 고른 기간',tbl)}
 ${sec(A?U+'별 투자손익':'누적 매매손익 추이',A?['월간 투자손익','월간 순입금','시간가중수익률(TWR)','묶는 단위']:['누적 매매손익','묶는 단위'],A?'기말 − 기초 − 순입금 · 빨강 수익 / 파랑 손실':U+' 말 평가금액 − 누적 순매수금액',`<div class="seg2">${unitSeg(R)}</div>`+(A?chart({labels:LB,series:[{name:U+'별 투자손익',v:pl}],signed:true,fmt:smon,strip:[{name:U+' 수익률',v:rB.map(r=>r*100),fmt:v=>pct(v,1),tone:1},{name:'누적',v:cp,fmt:smon,tone:1}]}):chart({labels:LB,series:[{name:'누적 매매손익',v:lastB(B,gain)}],signed:true,fmt:smon}))+mtbl)}
 ${sec(`시장지수 대비 <span class="seg2" style="margin:0" id="iv-ixs"><button type="button" data-ix="A" class="${S.ix==='A'?'on':''}">A. 수익률 비교</button><button type="button" data-ix="B" class="${S.ix==='B'?'on':''}">B. 같은 돈을 지수에 넣었다면</button></span>`,['벤치마크','시간가중수익률(TWR)','S&P 500 원화 환산','묶는 단위'],'',
 `<div class="seg2">${unitSeg(R)}</div>`+(S.ix==='A'?(A?chart({type:'line',labels:L2,lines:[{name:'내 포트폴리오(TWR)',v:lastB(B2,myF),c:'var(--brand)'},{name:'KOSPI',v:lastB(B2,ksF),c:'#9AA5B1'},{name:'S&P500(원화)',v:lastB(B2,spF),c:'#E8590C',dash:true}],fmt:v=>v.toFixed(1)})+`<p class="note">기준 100 = ${M[base]} 말. 지수는 실제 월말 종가(배당 미포함), S&amp;P500은 월말 환율로 원화 환산.</p>`:NA('수익률 비교에는 입출금을 걸러낸 시간가중수익률이 필요합니다. B(가상투자 추정)는 볼 수 있습니다.'))
 :`${A?'':'<p><span class="badge est">추정</span> 실제 입출금 대신 월별 순매수금액을 지수에 넣었다고 가정했습니다.</p>'}${chart({labels:LB,series:[{name:A?'실제 총 투자자산':'실제 평가금액',v:lastB(B,s.tot),c:'#243B6B'},{name:'KOSPI였다면',v:lastB(B,vk),c:'#9AA5B1'},{name:'S&P500이었다면',v:lastB(B,vs),c:'#E8590C'}],strip:[{name:'KOSPI 대비',v:B.map(q=>s.tot[q.i1]-vk[q.i1]),fmt:smon,tone:1},{name:'S&P 대비',v:B.map(q=>s.tot[q.i1]-vs[q.i1]),fmt:smon,tone:1}]})}<p class="note">위 띠 = 실제 금액 − 지수에 넣었다면의 금액. 지수는 배당 미포함, 원화 기준.</p>`))}
 ${sec('종목별 손익 기여',['수익 기여도'],`누적 · 평가손익 + 실현손익${A?' (배당 별도)':''}`,`<div class="grid g2"><div><p class="note" style="margin:0 0 6px"><b class="up">수익 기여 상위</b></p>${hbars(topC.map(c=>({...c,cls:'up'})),it=>smon(it.v))}</div><div><p class="note" style="margin:0 0 6px"><b class="dn">손실 기여 상위</b></p>${botC.length?hbars(botC.map(c=>({...c,cls:'dn'})),it=>smon(it.v)):'<p class="note">손실 종목 없음</p>'}</div></div>`)}`;
}
// ── 실현손익
function vReal(d){
 const{p,ids}=d,A=p.grade==='A',R=rng(),L=sellsSel(p,ids,R),{cs,b}=R,u=unitOf(R),U=UNM[u],B=bks(cs,b,u);
 const gain=sum(L.filter(x=>x.real>0).map(x=>x.real)),loss=sum(L.filter(x=>x.real<0).map(x=>x.real)),costS=sum(L.map(x=>x.cost));
 const mv=sumB(B,byMonth(L,x=>x.d,x=>x.real));let c=0;const cm=mv.map(v=>c+=v);
 const bs={};L.forEach(x=>{const o=bs[x.n]||(bs[x.n]={n:x.n,code:x.code,mk:x.mk,real:0,cost:0,amt:0,cnt:0,last:''});o.real+=x.real;o.cost+=x.cost;o.amt+=x.amt;o.cnt++;if(x.d>o.last)o.last=x.d});const st=Object.values(bs).sort((x,y)=>y.real-x.real);
 return`<div class="kpis"><div class="kpi main"><div class="l">기간 실현손익 ${hb('누적 실현손익')}</div><div class="v ${cls(gain+loss)}">${smon(gain+loss)}원</div><div class="s">${R.label} · ${A?'수수료·세금 차감 후':'비용 미반영'}</div></div><div class="kpi"><div class="l">실현이익 합계</div><div class="v up">${smon(gain)}</div><div class="s">${L.filter(x=>x.real>0).length}건</div></div><div class="kpi"><div class="l">실현손실 합계</div><div class="v dn">${smon(loss)}</div><div class="s">${L.filter(x=>x.real<0).length}건</div></div><div class="kpi"><div class="l">실현수익률 (금액 기준) ${hb('실현수익률')}</div><div class="v ${cls(gain+loss)}">${pct((gain+loss)/costS*100)}</div><div class="s">실현손익 ÷ 매도분 취득원가</div></div></div>
 ${sec(U+'별 실현손익',['누적 실현손익','묶는 단위'],`${M[cs]}~${M[b]} · 빨강 이익 / 파랑 손실`,`<div class="seg2">${unitSeg(R)}</div>`+chart({labels:B.map(k=>k.k),series:[{name:U+' 실현손익',v:mv}],signed:true,fmt:smon,strip:[{name:'누적',v:cm,fmt:smon,tone:1}]}))}
 ${sec('종목별 실현손익',['누적 실현손익','실현수익률','시장 구분'],'조회 기간 내 매도 기준',`<div class="tw"><table><thead><tr><th>종목</th><th>매도 건수</th><th>매도금액</th><th>매도분 취득원가</th><th>실현손익</th><th>실현수익률</th><th>최근 매도일</th></tr></thead><tbody>${st.map(o=>`<tr><td>${mkb(o.code,o.mk,typeOf(o.n))}<b>${o.n}</b></td><td>${o.cnt}</td><td>${man(o.amt)}</td><td>${man(o.cost)}</td><td class="${cls(o.real)}"><b>${smon(o.real)}</b></td><td class="${cls(o.real)}">${pct(o.real/o.cost*100)}</td><td>${dfmt(o.last)}</td></tr>`).join('')||'<tr><td colspan="7" class="na">조회 기간에 매도 없음</td></tr>'}</tbody></table></div>`)}`;
}
// ── 배당·이자
function vDiv(d){
 const{p,ids}=d,R=rng();if(!p.divs)return sec('배당·이자',['배당수익'],'',NA('ETF쇼핑은 배당 내역 내보내기를 지원하지 않습니다. 증권사 거래내역 PDF를 올리면 배당·이자가 자동으로 집계됩니다.'));
 const L=divsSel(p,ids,R),dv=L.filter(x=>x[3]==='배당'),it=L.filter(x=>x[3]==='이자'),{cs,b}=R,u=unitOf(R),U=UNM[u],B=bks(cs,b,u);
 const mv=sumB(B,byMonth(dv,x=>x[0],x=>x[4]));let c=0;const cm=mv.map(v=>c+=v);
 const bs={};dv.forEach(x=>{bs[x[2]]=(bs[x[2]]||0)+x[4]});const tot=sum(dv.map(x=>x[4]));
 const nm=n=>{const cd=codeOf(n);return cd?mkb(cd,/^\d/.test(cd)?'KR':'US',typeOf(n))+n:n};
 return`<div class="kpis"><div class="kpi main"><div class="l">기간 배당수익 (세후) ${hb('배당수익')}</div><div class="v up">${smon(tot)}원</div><div class="s">${dv.length}건 · ${R.label}</div></div><div class="kpi"><div class="l">월평균 배당수익</div><div class="v">${won(tot/R.months)}원</div><div class="s">${R.months}개월 평균</div></div><div class="kpi"><div class="l">이자수익 ${hb('이자수익')}</div><div class="v up">${smon(sum(it.map(x=>x[4])))}원</div><div class="s">예탁금 이용료</div></div><div class="kpi"><div class="l">세전 배당 · 세금</div><div class="v na">2단계</div><div class="s">원천징수 분리 표시 예정</div></div></div>
 <div class="grid g2">${sec(U+'별 배당수익',['배당수익','묶는 단위'],`${M[cs]}~${M[b]}`,`<div class="seg2">${unitSeg(R)}</div>`+chart({labels:B.map(k=>k.k),series:[{name:'배당수익',v:mv,c:'#243B6B'}],fmt:v=>v>=1e5?man(v):won(v),strip:[{name:'누적',v:cm,fmt:man}]}))}${sec('종목별 배당수익',['배당수익'],'금액 · 비중',hbars(Object.entries(bs).sort((a,b)=>b[1]-a[1]).map(([n,v])=>({n,v,c:'#243B6B'})),x=>won(x.v)+' · '+(x.v/tot*100).toFixed(1)+'%'))}</div>
 ${sec('지급 이력',['배당수익','이자수익','시장 구분'],'',`<div class="tw"><table><thead><tr><th>지급일</th><th style="text-align:left">계좌</th><th style="text-align:left">종목</th><th style="text-align:left">구분</th><th>금액(세후)</th></tr></thead><tbody>${L.map(x=>`<tr><td>${dfmt(x[0])}</td><td style="text-align:left">${p.accts.find(a=>a.id===x[1]).name}</td><td style="text-align:left">${nm(x[2])}</td><td style="text-align:left">${x[3]}</td><td>${won(x[4])}</td></tr>`).join('')||'<tr><td colspan="5" class="na">조회 기간에 지급 없음</td></tr>'}</tbody></table></div>`)}`;
}
// ── 입출금
function vFlow(d){
 const{p,ids}=d,A=p.grade==='A',s=series(p,ids),R=rng(),{cs,b}=R,u=unitOf(R),U=UNM[u],B=bks(cs,b,u),LB=B.map(k=>k.k);
 if(!A)return sec('입출금',['누적 순매수금액'],'',NA('ETF쇼핑 자료에는 외부 입금·출금 기록이 없습니다. 아래는 대신 볼 수 있는 순매수금액(매수 − 매도)입니다.'))+sec(U+'별 순매수금액 <span class="badge est">대체 지표</span>',['월간 순매수','누적 순매수금액','묶는 단위'],`${M[cs]}~${M[b]}`,`<div class="seg2">${unitSeg(R)}</div>`+chart({labels:LB,series:[{name:U+'별 순매수',v:sumB(B,s.flow),c:'#6E86B8'}],fmt:smon,strip:[{name:'누적 순매수',v:lastB(B,s.dep),fmt:man}]}));
 const L=txs(p,ids,R).filter(t=>t.k==='입금'||t.k==='출금'),inS=sum(L.filter(t=>t.k==='입금').map(t=>t.amt)),outS=sum(L.filter(t=>t.k==='출금').map(t=>t.amt)),selfS=sum(L.filter(t=>t.self).map(t=>t.amt));
 return`<div class="kpis"><div class="kpi main"><div class="l">기간 순입금 ${hb('월간 순입금')}</div><div class="v">${smon(inS-outS)}원</div><div class="s">${R.label} · 입금 − 출금</div></div><div class="kpi"><div class="l">입금</div><div class="v">${won(inS)}원</div><div class="s">${L.filter(t=>t.k==='입금').length}건</div></div><div class="kpi"><div class="l">출금</div><div class="v">${won(outS)}원</div><div class="s">${L.filter(t=>t.k==='출금').length}건</div></div><div class="kpi"><div class="l">본인 타 계좌에서 입금 ${hb('본인 타 계좌 입금')}</div><div class="v" style="color:var(--warn)">${won(selfS)}원</div><div class="s">상대 계좌 미등록 · 외부 입금으로 처리</div></div><div class="kpi"><div class="l">누적 순입금 ${hb('누적 순입금')}</div><div class="v">${man(s.dep[b])}원</div><div class="s">${M[b]} 말 · 처음부터</div></div></div>
 ${sec(U+'별 순입금',['월간 순입금','누적 순입금','묶는 단위'],`${M[cs]}~${M[b]}`,`<div class="seg2">${unitSeg(R)}</div>`+chart({labels:LB,series:[{name:U+'별 순입금',v:sumB(B,s.flow),c:'#6E86B8'}],fmt:smon,strip:[{name:'누적 순입금',v:lastB(B,s.dep),fmt:man}]}))}
 ${sec('입출금 내역',['본인 타 계좌 입금'],'주식 매수·매도는 포함하지 않음',`<div class="tw"><table><thead><tr><th>일자</th><th style="text-align:left">계좌</th><th style="text-align:left">구분</th><th style="text-align:left">내용</th><th>금액</th></tr></thead><tbody>${L.map(t=>`<tr><td>${dfmt(t.d)}</td><td style="text-align:left">${t.an}</td><td style="text-align:left">${t.k}</td><td style="text-align:left">${t.n}${t.self?' <span class="badge est">확인 필요</span>':''}</td><td class="${t.k==='출금'?'dn':''}">${t.k==='출금'?'−':''}${won(t.amt)}</td></tr>`).join('')||'<tr><td colspan="5" class="na">조회 기간에 입출금 없음</td></tr>'}</tbody></table></div>`)}`;
}
// ── 선 그래프: 선이 3개 이상이고 점이 많으면 끝 값만 오른쪽에 적음
function lineSVG(sp,avail,mul=1){
 const{labels,lines,fmt,h=230,fit,base0}=sp,n=labels.length,nl=lines.length,endOnly=fit||nl>=3&&n>6;
 const lw=Math.max(...lines.flatMap(l=>l.v.map(v=>v==null?0:txtW(fmt(v)))));
 const nw=endOnly?Math.max(...lines.map(l=>txtW(l.name.slice(0,8)+' '+fmt(l.v.at(-1)??0)))):0;
 const avW=Math.max(220,avail-AX),padL=endOnly?14:lw/2+4,padR=endOnly?nw+14:lw/2+6;
 const minGap=fit?0:endOnly?26:(lw+8)*mul;let gap=(avW-padL-padR)/Math.max(1,n-1);if(gap<minGap)gap=minGap;
 const W=Math.ceil(padL+padR+gap*(n-1)),x=i=>padL+gap*i;
 const all=lines.flatMap(l=>l.v).filter(v=>v!=null).concat(base0?[0]:[]);let lo=Math.min(...all),hi=Math.max(...all);const st=nice((hi-lo)/4||1);lo=Math.floor(lo/st)*st;hi=Math.ceil(hi/st)*st;if(hi===lo)hi=lo+st;
 const T=endOnly?14:14+nl*14,B=endOnly?24:24+nl*9,H=h+(endOnly?Math.max(0,nl*16-h*.6):0)+T+(endOnly?0:nl*9),y=v=>T+(H-T-B)*(1-(v-lo)/(hi-lo));
 let g='',ax='';for(let v=lo;v<=hi+1e-9;v+=st){g+=`<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/>`;ax+=`<text x="${AX-6}" y="${y(v)+4}" font-size="10.5" text-anchor="end">${fmt(v)}</text>`}
 if(base0)g+=`<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" stroke="var(--ink)" stroke-width="1.3" stroke-dasharray="4 3" opacity=".6"/><text x="${W-2}" y="${y(0)-4}" font-size="10" text-anchor="end" class="sn">0% 시작점</text>`;
 const DASH=['','6 4','2 3','8 3 2 3','1 0'];
 lines.forEach((l,j)=>{g+=`<polyline class="s${j}" points="${l.v.map((v,i)=>v==null?'':x(i)+','+y(v)).join(' ')}" fill="none" stroke="${l.c}" stroke-width="2.4" ${l.dash?'stroke-dasharray="5 4"':nl>=3&&DASH[j%5]?`stroke-dasharray="${DASH[j%5]}"`:''}/>`;l.v.forEach((v,i)=>{if(v!=null)g+=`<circle class="s${j}" cx="${x(i)}" cy="${y(v)}" r="${nl>=3?2.4:3}" fill="${l.c}"><title>${labels[i]} ${l.name} ${fmt(v)}</title></circle>`})});
 let miss=0;
 if(endOnly){const E=lines.map((l,j)=>({j,v:l.v.at(-1)})).filter(o=>o.v!=null).map(o=>({...o,yy:y(o.v)})).sort((a,b)=>a.yy-b.yy);let prev=-99;E.forEach(o=>{let ly=Math.max(o.yy+4,prev+15);prev=ly;const xx=x(n-1)+8;g+=`<line class="s${o.j}" x1="${x(n-1)+3}" x2="${xx-2}" y1="${o.yy}" y2="${ly-4}" stroke="${lines[o.j].c}"/><text class="s${o.j} vl" x="${xx}" y="${ly}" font-size="10.5" style="fill:${lines[o.j].c}">${lines[o.j].name.slice(0,8)} ${fmt(o.v)}</text>`})}
 else{const bx=[];const hit=(a,b,c,d)=>bx.some(q=>a<q[1]&&b>q[0]&&c<q[3]&&d>q[2]);
  for(let i=0;i<n;i++){lines.map((l,j)=>({j,v:l.v[i]})).filter(o=>o.v!=null).sort((a,b)=>y(a.v)-y(b.v)).forEach(o=>{const t=fmt(o.v),w=txtW(t)+4,xx=x(i),py=y(o.v);const cands=[py-8,py+18,py-25,py+35,py-42,py+52];let ly=null;for(const c of cands){if(!hit(xx-w/2,xx+w/2,c-13,c+5)){ly=c;break}}if(ly==null){miss++;ly=cands[0]}bx.push([xx-w/2,xx+w/2,ly-13,ly+5]);g+=`<text class="s${o.j} vl" x="${xx}" y="${ly}" font-size="10.5" text-anchor="middle" style="fill:${nl>1?lines[o.j].c:'var(--ink)'}">${t}</text>`})}
  if(miss&&mul<6)return lineSVG(sp,avail,mul*1.35)}
 labels.forEach((lb,i)=>{g+=`<text x="${x(i)}" y="${H-7}" font-size="11" text-anchor="middle">${lb}</text>`});
 if(fit)g+=`<g class="ltip" style="display:none"><line y1="${T}" y2="${H-B}" stroke="var(--ink)" stroke-dasharray="3 3"/><rect rx="6" fill="var(--ink)"/><text font-size="10.5" style="fill:var(--card)"></text></g><rect class="lhit" x="0" y="0" width="${W}" height="${H}" fill="transparent" data-px="${padL}" data-gap="${gap}" data-n="${n}"/>`;
 return`${nl>1?legend(lines.map(l=>({name:l.name,c:l.c,ln:1}))):''}<div class="cs"><svg class="ax" width="${AX}" height="${H}" viewBox="0 0 ${AX} ${H}">${ax}</svg><svg class="${fit?'lfit':''}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="선 그래프">${g}</svg></div>${fit?'':endOnly?'<p class="scr">선이 많아 끝 값만 적었습니다 · 점에 손가락이나 마우스를 대면 그달 값이 나옵니다</p>':W>avW+2?'<p class="scr">← 옆으로 밀어 이전 기간 보기</p>':''}`;
}
// ── 시장 지표 작은 그래프: 시간 비례 가로축 · 같은 간격 눈금 · 양 끝 날짜
const tms=d=>Date.parse(d+'T00:00:00Z');
function sparkSVG(sp,avail){
 const{pts,fmt}=sp,W=Math.max(100,avail),H=104,T=14,B=38;if(pts.length<2)return'<p class="note">자료 부족</p>';
 const vs=pts.map(p=>p[1]),lo=Math.min(...vs),hi=Math.max(...vs),t0=tms(pts[0][0]),t1=tms(pts.at(-1)[0]);
 const x=t=>4+(W-8)*(t-t0)/((t1-t0)||1),y=v=>T+(H-T-B)*(1-(v-lo)/((hi-lo)||1));
 const up=vs.at(-1)>=vs[0],c=up?'var(--up)':'var(--dn)';const im=vs.indexOf(hi),il=vs.indexOf(lo);
 const v0=vs[0],rp_=v=>v0?` (${pct((v/v0-1)*100,1)})`:'';const tx=(i,v,dy,lab)=>{const xx=x(tms(pts[i][0]));const an=xx<60?'start':xx>W-60?'end':'middle';return`<text class="vl" x="${xx}" y="${y(v)+dy}" font-size="10" text-anchor="${an}">${lab} ${fmt(v)}${rp_(v)}</text>`};
 const days=(t1-t0)/864e5,sd=d=>`${d.slice(2,4)}.${+d.slice(5,7)}.${+d.slice(8,10)}`;
 // 눈금 단위: 45일 이하 = 주, 1년 이하 = 1·2·3개월, 3년 이하 = 6개월, 그 이상 = 1년
 const opts=days<=45?[['w',7],['w',14]]:days<=400?[['m',1],['m',2],['m',3]]:days<=1200?[['m',6],['m',12]]:[['m',12],['m',24]];
 const endW=42;let ticks=[];
 for(const[k,st]of opts){const tk=[];if(k==='w'){for(let t=t0+st*864e5;t<t1;t+=st*864e5)tk.push(t)}else{const d0=new Date(t0);let yy=d0.getUTCFullYear(),mm=d0.getUTCMonth()+1;for(;;){const t=Date.UTC(yy,mm,1);if(t>=t1)break;const m1=new Date(t).getUTCMonth();if(m1%st===0)tk.push(t);mm++}}
  const ok=tk.filter(t=>x(t)>endW+6&&x(t)<W-endW-6);const gapOK=ok.every((t,i)=>!i||x(t)-x(ok[i-1])>=34);ticks=ok;if(gapOK)break}
 const tl=t=>{const d=new Date(t).toISOString().slice(0,10);return days<=45?`${+d.slice(5,7)}.${+d.slice(8,10)}`:`${d.slice(2,4)}.${+d.slice(5,7)}`};
 let tg=`<text x="4" y="${H-4}" font-size="9" text-anchor="start" class="sn">${sd(pts[0][0])}</text><text x="${W-4}" y="${H-4}" font-size="9" text-anchor="end" class="sn">${sd(pts.at(-1)[0])}</text>`;
 ticks.forEach(t=>{const xx=x(t);tg+=`<line x1="${xx}" x2="${xx}" y1="${H-20}" y2="${H-16}" stroke="var(--line)"/><text x="${xx}" y="${H-4}" font-size="9.5" text-anchor="middle">${tl(t)}</text>`});
 return`<svg class="spk" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><line x1="4" x2="${W-4}" y1="${H-20}" y2="${H-20}" stroke="var(--grid)"/><polyline points="${pts.map(p=>x(tms(p[0]))+','+y(p[1])).join(' ')}" fill="none" stroke="${c}" stroke-width="1.6"/>${tx(im,hi,-4,'최고')}${tx(il,lo,12,'최저')}${tg}<g class="tip" style="display:none"><line y1="${T}" y2="${H-20}" stroke="var(--ink)" stroke-dasharray="3 3"/><circle r="3.5" fill="var(--ink)"/><rect class="bub" rx="6" height="30" fill="var(--ink)"/><text class="t1" font-size="10" style="fill:var(--card)"></text><text class="t2" font-size="11.5" font-weight="800" style="fill:var(--card)"></text></g><rect class="hit" x="0" y="0" width="${W}" height="${H}" fill="transparent" style="cursor:crosshair"/></svg>`;
}
function sparkTip(e){const svg=e.target.closest('svg.spk');if(!svg)return;const el=svg.closest('.cw'),sp=CH[+el.dataset.ch],pts=sp.pts,W=+svg.getAttribute('width'),H=104,T=14,B=38;
 const r=svg.getBoundingClientRect(),cx=(e.clientX-r.left)*W/r.width,t0=tms(pts[0][0]),t1=tms(pts.at(-1)[0]),tt=t0+(cx-4)/(W-8)*(t1-t0);
 let i=0,bd=1e18;pts.forEach((p,k)=>{const dd=Math.abs(tms(p[0])-tt);if(dd<bd){bd=dd;i=k}});
 const vs=pts.map(p=>p[1]),lo=Math.min(...vs),hi=Math.max(...vs);const xx=4+(W-8)*(tms(pts[i][0])-t0)/((t1-t0)||1),yy=T+(H-T-B)*(1-(pts[i][1]-lo)/((hi-lo)||1));
 const g=svg.querySelector('.tip');g.style.display='';const ln=g.querySelector('line');ln.setAttribute('x1',xx);ln.setAttribute('x2',xx);const c=g.querySelector('circle');c.setAttribute('cx',xx);c.setAttribute('cy',yy);
 const t1e=g.querySelector('.t1'),t2e=g.querySelector('.t2');t1e.textContent=pts[i][0].replace(/-/g,'.');t2e.textContent=sp.fmt(pts[i][1]);const bw=Math.max(t1e.getComputedTextLength(),t2e.getComputedTextLength())+14;
 const bx=Math.min(Math.max(xx-bw/2,1),W-bw-1),by=yy>H/2-6?2:H-20-32;const bb=g.querySelector('.bub');bb.setAttribute('x',bx);bb.setAttribute('y',by);bb.setAttribute('width',bw);t1e.setAttribute('x',bx+7);t1e.setAttribute('y',by+12);t2e.setAttribute('x',bx+7);t2e.setAttribute('y',by+25);
 ln.setAttribute('y1',by===2?32:T);ln.setAttribute('y2',by===2?H-20:by)}
// ── 시장 지표 화면
const CMP_R=[['1m','1개월',30],['3m','3개월',91],['6m','6개월',182],['1y','1년',365],['3y','3년',1095],['5y','5년',1826]];
function vMkt(){
 const rk=S.mkr,items=Object.entries(G.MKT).filter(([,it])=>it.series?.length&&it.last);
 const ptsOf=it=>it.series;
 const card=([sym,it])=>{const pts=ptsOf(it);const[ld,lv]=it.last,pv=it.prev?.[1],ch=pv?lv-pv:null,chp=pv?(lv/pv-1)*100:null;const st=rangeStart(ld,rk);const before=pts.filter(p=>p[0]<st).at(-1);const rp=[...(before?[before]:[]),...pts.filter(p=>p[0]>=st)];const rch=rp.length>1?(rp.at(-1)[1]/rp[0][1]-1)*100:null;
  return`<section class="card mkc"><h2 style="margin-bottom:2px">${it.name} <small>${sym}</small>${qb(['전일 대비','기간 등락률',sym==='KRW=X'?'원/달러 환율':sym==='^TNX'?'미국 10년 국채 금리':'지수'],it.name)}</h2><div class="mv">${fmtMk(lv,it.unit)}</div>
  <div class="${cls(ch)}" style="font-size:13px;font-weight:600">${ch==null?'':`전일 대비 ${sgn(ch)}${fmtMk(Math.abs(ch),it.unit==='%'?'%p':it.unit).replace('%p%','%p')} (${pct(chp)})`}</div>
  ${chart({type:'spark',pts:rp,fmt:v=>fmtMk(v,it.unit)})}${(()=>{const hi=rp.length?Math.max(...rp.map(p=>p[1])):null,dd=hi?(rp.at(-1)[1]/hi-1)*100:null;return`<div class="mkf" title="${rp[0]?.[0]||''} 종가 대비">${MK_R.find(x=>x[0]===rk)[1]} <b class="${cls(rch)}">${pct(rch)}</b> · 시작 ${rp[0]?fmtMk(rp[0][1],it.unit).replace(/(\.\d)\d+/,'$1'):'-'}</div><div class="mkf">최고점 대비 <b class="${cls(dd)}">${dd==null?'-':Math.abs(dd)<0.005?'최고점':pct(dd)}</b></div>`})()}</section>`};
 const WANT={'국내':[['^KS11','KOSPI'],['^KS200','코스피 200'],['^KQ11','KOSDAQ'],['^KQ150','코스닥 150']],'해외':[['^GSPC','S&P 500'],['^IXIC','나스닥 종합'],['^NDX','나스닥 100'],['^DJI','다우존스'],['^SOX','필라델피아 반도체'],['^VIX','VIX (변동성 지수)'],['^N225','닛케이 225'],['^HSI','항셍']],'가상자산':[['BTC-KRW','비트코인(원)'],['ETH-KRW','이더리움(원)'],['XRP-KRW','XRP(원)'],['SOL-KRW','솔라나(원)']],'환율·원자재':[['KRW=X','원/달러 환율'],['CL=F','WTI 원유'],['GC=F','금 선물'],['^TNX','미국 10년 국채 금리']]};
 const has=s=>!!(G.MKT[s]?.series?.length&&G.MKT[s].last);
 const pend=(sym,n)=>{const er=G.MKT[sym]?.error;return`<section class="card mkc"><h2 style="margin-bottom:2px">${n} <small>${sym}</small><span class="badge est">${er?'수집 실패':'수집 대기'}</span></h2><div class="mv na">자료 없음</div><p class="note">${er?'최근 수집에 실패했습니다. 다음 자동 수집 때 다시 시도합니다.':'자동 수집 목록에 추가했습니다. 다음 수집(평일 07:30·17:30) 뒤 표시됩니다.'}</p></section>`};
 const lastOf=g=>{const ds=WANT[g].filter(([s])=>has(s)).map(([s])=>G.MKT[s].last[0]).sort();return ds.length?ds.at(-1):null};
 const grp=g=>{const ld=lastOf(g);return`<h2 class="sec">${g} <small class="note">${WANT[g].length}개${ld?` · ${ld} 종가 기준`:''}</small></h2><div class="mkg">${WANT[g].map(([s,n])=>has(s)?card([s,G.MKT[s]]):pend(s,n)).join('')}</div>`};
 // 지수 비교: 고른 지표만, 비교 전용 기간
 const sel=S.cmp.filter(s=>G.MKT[s]),cr=CMP_R.find(x=>x[0]===S.cmpR),PALC=['#2C7AB8','#E8590C','#13795B','#7048E8','#B25E09'];
 const lastD=items.map(([,it])=>it.last[0]).sort().at(-1)||TODAY,tEnd=tms(lastD),tStart=tEnd-cr[2]*864e5,NP=13;
 const grid=[...Array(NP)].map((_,i)=>tStart+(tEnd-tStart)*i/(NP-1));
 const gl=grid.map(t=>{const d=new Date(t).toISOString().slice(0,10);return cr[2]<=95?`${+d.slice(5,7)}.${+d.slice(8,10)}`:`${d.slice(2,4)}.${+d.slice(5,7)}`});
 const at=(pts,t)=>{let v=null;for(const p of pts){if(tms(p[0])<=t)v=p[1];else break}return v??pts[0][1]};
 const cl=sel.map((s,j)=>{const pts=ptsOf(G.MKT[s]),v0=at(pts,grid[0]);return{name:G.MKT[s].name,v:grid.map(t=>(at(pts,t)/v0-1)*100),c:PALC[j%5]}});
 const chips=items.map(([s,it])=>`<button type="button" data-cmp="${s}" class="${sel.includes(s)?'on':''}" ${!sel.includes(s)&&sel.length>=5?'disabled':''}>${it.name}</button>`).join('');
 const later=Object.values(WANT).flat().filter(([s])=>!has(s)).map(([,n])=>n);
 const cmp=sec('지수 비교 (시작점 대비 등락률)',['지수','기간 등락률','벤치마크'],`최대 5개 · ${sel.length}개 선택`,`<div class="cmpc">${chips}</div>${later.length?`<details class="more"><summary>자료 수집 후 고를 수 있는 지표 ${later.length}개</summary>`:'<details class="more" hidden><summary></summary>'}<div class="cmpc">${later.map(n=>`<button type="button" disabled>${n}</button>`).join('')}</div></details><div class="seg2" style="margin-top:8px">${CMP_R.map(([k,l])=>`<button type="button" data-cmpr="${k}" class="${S.cmpR===k?'on':''}">${l}</button>`).join('')}</div>${cl.length?chart({type:'line',fit:true,base0:true,labels:gl,lines:cl,fmt:v=>pct(v,1)}):'<p class="note">비교할 지표를 1개 이상 고르세요.</p>'}<p class="note">${new Date(grid[0]).toISOString().slice(0,10)} 종가를 0%로 맞추고 그 뒤 얼마나 오르내렸는지 비교합니다. 0% 선 위는 상승, 아래는 하락. 각 지표 현지 통화 기준(환율 미반영). 그래프를 누르면 그 시점 값이 나옵니다.</p>`);
 const tvCfg={width:'100%',height:520,symbolsGroups:[['미국',[['FOREXCOM:SPXUSD','S&P 500'],['FOREXCOM:NSXUSD','나스닥 100'],['FOREXCOM:DJI','다우']]],['코인',[['UPBIT:BTCKRW','비트코인(원)'],['UPBIT:ETHKRW','이더리움(원)'],['UPBIT:XRPKRW','리플(원)']]],['환율',[['FX_IDC:USDKRW','원/달러'],['FX_IDC:JPYKRW','원/엔'],['FX_IDC:EURKRW','원/유로']]],['원자재',[['TVC:USOIL','WTI 원유'],['TVC:GOLD','금(온스)'],['TVC:SILVER','은']]]].map(([n,s])=>({name:n,symbols:s.map(([a,b])=>({name:a,displayName:b}))})),showSymbolLogo:true,isTransparent:true,colorTheme:document.documentElement.dataset.theme==='dark'?'dark':'light',locale:'kr'};
 return`<div class="lkg">${Object.entries(LINKS).map(([k,l])=>`<div class="lkb"><b>${k}</b>${l.map(([n,u])=>`<a href="${u}" target="_blank" rel="noopener noreferrer">${n}</a>`).join('')}</div>`).join('')}</div>
 <div class="row" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between"><div class="seg2" style="margin:0" id="iv-mkr">${MK_R.map(([k,l])=>`<button type="button" data-mkr="${k}" class="${k===rk?'on':''}">${l}</button>`).join('')}</div><span class="note" style="margin:0">각 시장 마지막 거래일 종가 기준 · 매일 자동 수집 · 그래프를 누르면 그날 날짜·값</span></div>
 ${grp('국내')}${grp('해외')}${grp('가상자산')}${grp('환율·원자재')}
 ${cmp}
 <details class="card"><summary style="cursor:pointer;font-weight:700">실시간 위젯 (TradingView · 해외·코인·환율·원자재) <small class="note">지연 시세일 수 있음 · 인터넷 연결 필요</small></summary><iframe class="tv" title="실시간 시세" style="height:520px;margin-top:10px" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups" src="https://s.tradingview.com/embed-widget/market-quotes/?locale=kr#${encodeURIComponent(JSON.stringify(tvCfg))}"></iframe></details>`;
}
// ── 조회 기간: 월 선택·직접 설정은 버튼 오른쪽에 열리는 작은 창
function periodPop(tr){
 if(!S.pop)return'';
 const wheel=(key,list,cur,unit)=>`<div class="whw"><div class="wh" data-wh="${key}" data-cur="${list.indexOf(cur)}" tabindex="0" aria-label="${unit} 선택"><div class="whp"></div>${list.map(v=>`<div class="whi">${v}${unit}</div>`).join('')}<div class="whp"></div></div></div>`;
 const YRS=[...new Set(M.map(m=>2000+ +m.slice(0,2)))],MS=[...Array(12)].map((_,i)=>i+1);
 const body=S.pop==='mon'?`<div class="pt">볼 달 고르기</div><div class="whg">${wheel('my',YRS,+S.dm.slice(0,4),'년')}${wheel('mm',MS,+S.dm.slice(5,7),'월')}</div><div class="pv" id="iv-popv">${S.dm.slice(0,4)}년 ${+S.dm.slice(5)}월 · 1일~말일</div>`
  :`<div class="pt">기간 직접 설정</div><div class="pdates"><label class="fl">시작일<input type="date" id="iv-pf" value="${S.dFrom}" min="${ymd(0)}-01" max="${TODAY}"></label><span class="whs">~</span><label class="fl">종료일<input type="date" id="iv-pt" value="${S.dTo}" min="${ymd(0)}-01" max="${TODAY}"></label></div><div class="pv">${tr?'거래일 기준':'월 단위 화면은 시작일이 든 달 ~ 종료일이 든 달'}</div>`;
 return`<div class="pop" id="iv-pop" role="dialog" aria-label="기간 고르기">${body}<div class="pbtn"><button type="button" class="btn" id="iv-popx">취소</button><button type="button" class="btn pri" id="iv-popok">확인</button></div></div>`;
}
function placePop(){const pop=$('#iv-pop');if(!pop)return;const wrap=pop.parentElement,b=wrap.querySelector(`[data-per="${S.pop}"]`);if(!b)return;const ww=wrap.clientWidth,pw=pop.offsetWidth;let left=b.offsetLeft+b.offsetWidth+8,top=b.offsetTop-6;if(left+pw>ww){left=Math.max(0,Math.min(b.offsetLeft,ww-pw));top=b.offsetTop+b.offsetHeight+6}pop.style.left=left+'px';pop.style.top=top+'px'}
function bindPop(){
 document.querySelectorAll('#iv-pop .wh').forEach(w=>{const H_=36;w.scrollTop=(+w.dataset.cur)*H_;let tm;w.onscroll=()=>{clearTimeout(tm);tm=setTimeout(()=>{const i=Math.round(w.scrollTop/H_);const v=+w.querySelectorAll('.whi')[i].textContent.replace(/\D/g,'');let[y,m]=S.dm.split('-').map(Number);if(w.dataset.wh==='my')y=v;else m=v;let mm=`${y}-${String(m).padStart(2,'0')}`;if(mm>TODAY.slice(0,7))mm=TODAY.slice(0,7);if(mm<ymd(0))mm=ymd(0);S.dm=mm;const pv=$('#iv-popv');if(pv)pv.textContent=`${mm.slice(0,4)}년 ${+mm.slice(5)}월 · 1일~말일`},120)}});
 const pf=$('#iv-pf'),pt=$('#iv-pt');if(pf){pf.onchange=e=>{S.dFrom=e.target.value};pt.onchange=e=>{S.dTo=e.target.value}}
 placePop();
}
const _render0=render;
render=function(){const y0=window.scrollY;_render0();bindPop();if(Math.abs(window.scrollY-y0)>1)window.scrollTo(0,y0)};

function lineTip(e){const svg=e.target.closest('svg.lfit');if(!svg)return;const hit=svg.querySelector('.lhit'),el=svg.closest('.cw'),sp=CH[+el.dataset.ch];const W=+svg.getAttribute('width'),H=+svg.getAttribute('height');const r=svg.getBoundingClientRect(),cx=(e.clientX-r.left)*W/r.width;const px=+hit.dataset.px,gap=+hit.dataset.gap,n=+hit.dataset.n;const i=Math.max(0,Math.min(n-1,Math.round((cx-px)/(gap||1))));const xx=px+gap*i;
 const g=svg.querySelector('.ltip');g.style.display='';const ln=g.querySelector('line');ln.setAttribute('x1',xx);ln.setAttribute('x2',xx);const t=g.querySelector('text');t.innerHTML='';
 const rows=[sp.labels[i],...sp.lines.map(l=>`${l.name} ${sp.fmt(l.v[i])}`)];rows.forEach((s_,k)=>{const ts=document.createElementNS('http://www.w3.org/2000/svg','tspan');ts.textContent=s_;ts.setAttribute('dy',k?14:0);ts.setAttribute('font-weight',k?700:400);t.appendChild(ts)});
 const bw=Math.max(...[...t.querySelectorAll('tspan')].map(z=>z.getComputedTextLength()))+14,bh=rows.length*14+8;const bx=Math.min(Math.max(xx+8,2),W-bw-2)>xx-4&&xx+8+bw>W?xx-bw-8:xx+8;const by=8;
 const rc=g.querySelector('rect');rc.setAttribute('x',bx);rc.setAttribute('y',by);rc.setAttribute('width',bw);rc.setAttribute('height',bh);t.setAttribute('y',by+15);t.querySelectorAll('tspan').forEach(z=>z.setAttribute('x',bx+7))}
document.addEventListener('pointerdown',e=>{if(e.target.closest('svg.lfit'))lineTip(e);else document.querySelectorAll('#ivr svg.lfit .ltip').forEach(t=>t.style.display='none')});
document.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&e.target.closest('svg.lfit'))lineTip(e)});

// ───────── 용어 사전 [분류, 용어, 뜻, 계산식, 예시, 주의, 필요 등급] ─────────
const T=[
['투자자산','총 투자자산','평가금액과 예수금을 더한 투자계좌의 전체 가치','평가금액 + 예수금','평가 900만 + 예수금 200만 = 1,100만','배당·매도대금은 예수금에 이미 들어 있어 다시 더하지 않음','A'],
['투자자산','월말 투자자산','그달 마지막 거래일 기준 총 투자자산','월말 평가금액 + 월말 예수금','','진행 중인 달은 잠정','A'],
['투자자산','누적 순입금','투자계좌에 외부에서 넣은 돈에서 뺀 돈을 뺀 금액. 투자원금이라고 부를 때는 이 값','누적 외부 입금 − 누적 외부 출금','1,000만 입금 후 200만 출금 → 800만','본인 타 계좌에서 온 돈은 외부 입금으로 보되 표시','A'],
['투자자산','누적 순매수금액','지금까지 산 금액에서 판 금액을 뺀 값. 예수금 자료가 없을 때 비교 기준','누적 매수금액 − 누적 매도금액 (= 매입금액 − 실현손익)','800만 매수, 300만 매도 → 500만','투자원금과 다름. 매도대금을 다시 쓰면 커질 수 있음','B'],
['투자자산','매입금액','현재 보유 종목의 남은 취득원가','남은 수량 × 평균매입단가','100주 평균 1만원 중 40주 매도 → 60만','판 종목은 빠짐. 매수 수수료 포함','B'],
['투자자산','평가금액','보유 종목을 평가 기준 가격으로 계산한 시장가치','보유수량 × 평가 기준 가격 (미국은 × 환율)','삼성전자 180주 × 98,100원','진행 중인 달은 최근 수집일 종가(잠정)','B'],
['투자자산','평균매입단가','보유 종목 취득원가를 수량으로 나눈 값','취득원가 ÷ 보유수량','','여러 계좌 통합 시 합산 원가 ÷ 합산 수량으로 재계산','B'],
['투자자산','예수금','증권계좌에 남아 있는 현금','계좌 현금 잔고','','키움 원화대용 이동은 예수금으로 되돌려 계산','A'],
['투자자산','비중','전체에서 그 항목이 차지하는 비율','항목 금액 ÷ 분모 × 100','','표마다 분모(평가금액/총 투자자산)를 확인','B'],
['손익·수익률','차이·차이율','투자원금(또는 순매수금액)과 현재 가치의 차이','차이 = 현재 가치 − 투자원금, 차이율 = 차이 ÷ 투자원금','넣은 돈 1,000만, 지금 1,100만 → +100만, +10%','A등급: 총 투자자산 − 누적 순입금 / B등급: 평가금액 − 누적 순매수금액','B'],
['손익·수익률','평가손익','아직 팔지 않은 종목의 손익','평가금액 − 매입금액','100만에 산 주식이 120만 → +20만','매도 시 수수료·세금으로 실현손익은 달라질 수 있음','B'],
['손익·수익률','평가수익률','보유 종목의 매입금액 대비 평가손익 비율','평가손익 ÷ 매입금액 × 100','','미국 종목은 원화 기준(환율 포함)','B'],
['손익·수익률','누적 실현손익','매도로 확정한 손익의 합','매도금액 − 매도분 취득원가 − 비용','','B등급은 비용 미반영','B'],
['손익·수익률','실현수익률','매도분 취득원가 대비 실현손익 비율','실현손익 ÷ 매도분 취득원가','','거래별 단순 평균과 금액 기준은 다름','B'],
['손익·수익률','누적 투자손익','투자 시작 이후 실제로 번 돈 전체(실현·평가손익·배당 포함)','총 투자자산 − 누적 순입금','넣은 돈 1,000만, 지금 1,100만 → +100만','B등급은 누적 매매손익으로 대신 표시','A'],
['손익·수익률','단순 누적손익률','누적 투자손익을 누적 순입금으로 나눈 비율','누적 투자손익 ÷ 누적 순입금','+100만 ÷ 1,000만 = +10%','입금 시점을 반영하지 않아 운용수익률이 아님. 분모 0 이하면 표시 안 함','A'],
['손익·수익률','누적 매매손익','B등급 계좌의 투자 결과. 실현손익과 평가손익의 합','평가금액 − 누적 순매수금액','','배당·수수료·세금은 빠짐','B'],
['손익·수익률','누적 매매손익률','누적 매매손익을 누적 순매수금액으로 나눈 비율','누적 매매손익 ÷ 누적 순매수금액','','투자원금 대비 수익률이 아님','B'],
['손익·수익률','기간 투자손익','선택 기간 동안 투자로 늘거나 준 돈','기말 투자자산 − 기초 투자자산 − 기간 순입금','','입금으로 늘어난 부분은 제외','A'],
['손익·수익률','월간 투자손익','그달 투자로 늘거나 준 돈','당월 말 투자자산 − 전월 말 투자자산 − 당월 순입금','','진행 중인 달은 잠정','A'],
['손익·수익률','시간가중수익률(TWR)','입출금 효과를 뺀 운용 성과. 기간 수익률·지수 비교에 사용','월별 수익률을 이어 곱함 (월 수익률 = 월간 투자손익 ÷ 전월 말 투자자산)','','월말 관측값 기준이라 일별 계산과 다를 수 있음','A'],
['손익·수익률','연초 대비 수익률(YTD)','올해 1월부터 지금까지의 시간가중수익률','1월~현재 월별 수익률을 이어 곱함','','조회 기간에서 \'올해\'를 고르면 같은 값','A'],
['손익·수익률','금액가중수익률(XIRR)','입출금 시점과 금액을 반영한 연 환산 수익률','입출금·기말 가치 기준 내부수익률','','기간이 짧으면 크게 출렁임 (2단계)','A'],
['손익·수익률','환차손익','원/달러 환율 변화로 생긴 손익','(평가 환율 − 매수 환율) × 달러 매입금액','','평가손익 안에 이미 포함. 따로 더하지 않음','B'],
['손익·수익률','수익 기여도','전체 손익 중 각 종목이 만든 금액','종목 평가손익 + 실현손익(+배당)','','순손익이 0 근처면 비율 대신 금액으로 봄','B'],
['손익·수익률','배당수익','실제로 받은 배당금(세후)','지급된 배당 합계','','예수금에 이미 포함되므로 총 투자자산에 다시 더하지 않음','A'],
['손익·수익률','이자수익','예수금에 붙는 이자(예탁금 이용료)','지급된 이자 합계','','','A'],
['흐름','월간 순입금','그달 외부에서 넣은 돈 − 뺀 돈','당월 입금 − 당월 출금','','본인 타 계좌 입금은 확인 필요 표시','A'],
['흐름','월간 순매수','그달 매수금액 − 매도금액','당월 매수 − 당월 매도','','입금 자료가 없을 때 대신 보는 값','B'],
['흐름','전월 대비','전월 말 대비 이번 달 말의 증감','당월 말 값 − 전월 말 값','','입금·매매·가격 변동이 모두 섞인 값. 투자손익과 다름','B'],
['흐름','본인 타 계좌 입금','본인 명의 다른 증권 계좌에서 옮겨 온 돈','','','상대 계좌를 등록하면 내부 이체로 바꿔 외부 입금에서 뺄 수 있음','A'],
['자산배분·위험','자산배분','투자자산을 시장·유형·계좌 등으로 나눈 구성','항목 평가금액 ÷ 분모','','분모(평가금액/총 투자자산)를 함께 확인','B'],
['자산배분·위험','시장별 배분','국내 상장과 미국 상장 종목의 비중','시장별 평가금액 ÷ 평가금액','','국내 상장 미국 ETF는 국내로 분류','B'],
['자산배분·위험','계좌 유형','일반·ISA·연금저축 등 세제 혜택 기준 구분','','','계좌 등록부에서 지정','B'],
['자산배분·위험','통화별 배분','거래 통화(원화·달러) 기준 비중','통화별 금액 ÷ 기준 자산','','실제 환율 노출과는 다를 수 있음','B'],
['자산배분·위험','업종별 배분','개별주의 업종 기준 비중','업종별 평가금액 ÷ 평가금액','','ETF는 복합·미분류 (2단계에서 업종 자료 수집)','B'],
['자산배분·위험','최대 종목 비중','가장 많이 보유한 종목의 비중','최대 종목 평가금액 ÷ 평가금액','','같은 종목은 계좌를 합쳐 계산','B'],
['자산배분·위험','투자 집중도','상위 몇 종목에 자산이 몰린 정도','상위 n종목 평가금액 합 ÷ 평가금액','','ETF 안의 중복 투자는 반영 안 됨','B'],
['자산배분·위험','레버리지 상품','지수 움직임의 2~3배를 따르는 상품','','','장기 보유 시 지수 수익률과 크게 달라질 수 있음','B'],
['자산배분·위험','관리 기준','사용자가 직접 정하는 비중 한도','','단일 종목 25% 등','기준이 없으면 판정하지 않음. 매수·매도 권유 아님','B'],
['자산배분·위험','최대낙폭(MDD)','투자성과 지수가 고점에서 가장 크게 떨어진 비율','(저점 − 직전 고점) ÷ 직전 고점','100 → 150 → 120 이면 −20%','월말 관측값 기준. 조회 기간 안에서 계산','A'],
['자산배분·위험','변동성','수익률이 얼마나 출렁이는지','일별 수익률 표준편차','','일별 시세 확보 후 (3단계)','A'],
['자산배분·위험','환율 노출도','환율 변화의 영향을 받는 자산 비중','달러 자산 ÷ 기준 자산','','국내 상장 미국 ETF도 실제로는 환율 영향을 받을 수 있음','B'],
['자산배분·위험','벤치마크','성과를 비교하는 기준 지수(KOSPI·S&P500 등)','','','지수는 배당 미포함 가격지수','B'],
['자산배분·위험','데이터 품질 등급','계좌 자료의 완전성. A 증권사 PDF, B ETF쇼핑, C 뱅샐 스냅샷','','','등급이 모자란 지표는 계산 불가로 표시','B'],
['매매 분석','수익 거래 비율','매도 중 이익을 낸 매도의 비율','수익 거래 건수 ÷ 전체 매도 건수','','분석 단위(같은 날·계좌·종목 묶음)에 따라 달라짐','B'],
['매매 분석','손익비','이길 때 평균 이익이 질 때 평균 손실의 몇 배인지','평균 이익금액 ÷ 평균 손실금액','','수익 거래 비율과 함께 봄','B'],
['매매 분석','Profit Factor','번 돈 합계가 잃은 돈 합계의 몇 배인지','총 실현이익 ÷ 총 실현손실 절댓값','','1보다 크면 실현 기준 이익','B'],
['매매 분석','평균 보유기간','처음 산 날부터 판 날까지의 평균 일수','Σ보유일 ÷ 매도 건수','','다 팔았다 다시 사면 다시 산 날부터','B'],
['매매 분석','보유기간','처음 산 날(수량이 0에서 늘어난 날)부터 판 날까지','매도일 − 최초 매수일','','이동평균법 기준','B'],
['매매 분석','거래별 평균 수익률','매도 건마다의 수익률을 단순 평균','Σ(건별 실현손익 ÷ 건별 취득원가) ÷ 건수','','작은 거래도 큰 거래와 같은 무게','B'],
['매매 분석','매도 후 주가 변화','판 뒤 지금까지 주가가 얼마나 움직였는지','최근 종가 ÷ 매도가 − 1','','잘잘못 판정이 아님. 복기 참고용','B'],
['매매 분석','계속 보유 시 차액','팔지 않고 들고 있었다면 지금과의 금액 차이','최근 종가 × 매도 수량 − 매도금액','','배당·세금은 빠진 단순 비교','B'],
['매매 분석','매매 비용','매매할 때 낸 수수료와 세금','수수료 + 거래세 + (미국) 양도세 제외 비용','','B등급은 자료 없음. 표의 비용은 추정 포함','A'],
['매매 분석','수수료·세금','거래 한 건에 붙은 수수료와 거래세','','','B등급은 미확인','A'],
['매매 분석','거래 후 보유수량','그 거래가 끝난 뒤 남은 수량','','','0이면 전량 매도','B'],
['시장','지수','시장 전체 가격 흐름을 나타내는 값(KOSPI·S&P500 등)','','','배당 미포함 가격지수','B'],
['시장','S&P 500 원화 환산','S&P500 지수에 그날 원/달러 환율을 곱해 원화 투자자 입장으로 바꾼 값','S&P500 × 원/달러 환율','','미국 종목 원화 수익률과 비교할 때 사용','B'],
['시장','원/달러 환율','1달러를 사는 데 드는 원화','','','미국 종목 평가금액에 곱하는 값','B'],
['시장','미국 10년 국채 금리','미국 정부가 10년 동안 빌리는 돈의 금리','','','금리가 오르면 성장주에 부담이 되는 경향','B'],
['시장','전일 대비','직전 거래일 종가 대비 오늘 종가의 변화','오늘 종가 − 전일 종가','','금리는 %p로 표시','B'],
['시장','기간 등락률','선택한 기간 시작 직전 종가 대비 최근 종가의 변화율','최근 종가 ÷ 시작 종가 − 1','','',''],
['기타','묶는 단위','그래프 막대·점 하나를 몇 달 단위로 묶을지 정하는 값(월·분기·반기·연)','잔액류(투자자산·순입금) = 그 단위 마지막 달 말 값, 흐름류(손익·입금·배당) = 그 단위 합계','26년 2분기 = 4~6월','기간이 2년을 넘으면 처음에는 분기로 시작',''],
['기타','시장 구분','종목이 상장된 시장(코스피·코스닥·나스닥·뉴욕)','','','ETF는 따로 ETF 표시. 앱 반영 시 시세 자료의 시장 정보로 채움',''],
['기타','투자 목표','계좌별 목적(노후·교육 등)과 목표 금액','현재 자산 ÷ 목표 금액','','2단계 기능','B'],
];
const termItem=(t,c)=>`<div class="term ${c?'cur':''}" id="iv-t-${t[1]}"><b>${t[1]}</b> ${t[6]?`<span class="badge">${t[6]==='A'?'A등급 필요':'B등급부터'}</span>`:''}<div class="d">${t[2]}</div>${t[3]?`<div class="f">계산식: ${t[3]}</div>`:''}${t[4]?`<div class="d">예: ${t[4]}</div>`:''}${t[5]?`<div class="c">주의: ${t[5]}</div>`:''}</div>`;
function openGloss(focus){
 const curN=new Set([...document.querySelectorAll('#iv-view [data-qt]')].flatMap(b=>b.dataset.qt.split('|')));
 const draw=q=>{const f=t=>!q||(t[1]+t[2]+t[3]).includes(q);const cur=T.filter(t=>curN.has(t[1])),rest=T.filter(t=>!curN.has(t[1]));const cats=[...new Set(rest.map(t=>t[0]))];
  $('#iv-gl').innerHTML=`<div class="cat">현재 화면에 나오는 용어</div>${cur.filter(f).map(t=>termItem(t,1)).join('')||'<p class="note">없음</p>'}${cats.map(c=>{const x=rest.filter(t=>t[0]===c&&f(t));return x.length?`<div class="cat">${c}</div>${x.map(t=>termItem(t)).join('')}`:''}).join('')}`};
 $('#iv-panel').innerHTML=`<button class="x" type="button" aria-label="닫기">×</button><h3>항목·용어 설명</h3><p class="note" style="margin:0">정의 · 계산식 · 예시 · 주의사항. 지금 보는 화면의 용어가 먼저 나옵니다.</p><input id="iv-gq" placeholder="용어 검색 (예: 수익률, 예수금)" aria-label="용어 검색"><div id="iv-gl"></div>`;
 draw('');$('#iv-gq').oninput=e=>draw(e.target.value.trim());$('#iv-ovl').classList.add('on');
 if(focus){const el=document.getElementById('iv-t-'+focus);if(el){el.scrollIntoView({block:'center'});el.style.outline='2px solid var(--brand)'}}
}
function openTerms(list,title){
 const items=list.map(n=>T.find(t=>t[1]===n)).filter(Boolean);
 $('#iv-panel').innerHTML=`<button class="x" type="button" aria-label="닫기">×</button><h3>${title}</h3><p class="note" style="margin:0">이 상자에 나오는 용어 ${items.length}개</p>${items.map(t=>termItem(t)).join('')}<p style="margin-top:16px"><button class="btn" type="button" id="iv-allg">전체 용어 설명 보기</button></p>`;
 $('#iv-ovl').classList.add('on');$('#iv-panel').scrollTop=0;
}
function openStock(key){
 const d=data(),rs=d.rows.filter(r=>r.mk+'|'+r.code===key);if(!rs.length)return;const m=mergeRows(rs)[0];
 const hist=txs(d.p,d.ids,null).filter(t=>t.n===m.n);
 $('#iv-panel').innerHTML=`<button class="x" type="button" aria-label="닫기">×</button><h3>${mkb(m.code,m.mk,m.type)}${m.n}</h3><p class="note" style="margin:0">${m.code} · ${m.type} · ${m.sector}</p>
 <div class="kpis" style="margin:14px 0"><div class="kpi" style="background:var(--soft)"><div class="l">평가금액</div><div class="v">${man(m.val)}</div></div><div class="kpi" style="background:var(--soft)"><div class="l">평가손익</div><div class="v ${cls(m.pl)}">${smon(m.pl)}</div><div class="s ${cls(m.pl)}">${pct(m.pl/m.cost*100)}</div></div></div>
 <div class="cat">계좌별 보유 현황</div><div class="tw"><table><thead><tr><th>계좌</th><th>수량</th><th>평균매입단가</th><th>평가금액</th><th>수익률</th></tr></thead><tbody>${rs.map(r=>`<tr><td>${r.an}<div class="sub">${r.owner} · ${r.atype}</div></td><td>${r.q}</td><td>${r.us?'$'+r.avg.toFixed(2):won(r.avg)}</td><td>${man(r.val)}</td><td class="${cls(r.pl)}">${pct(r.pl/r.cost*100)}</td></tr>`).join('')}</tbody></table></div>
 <div class="cat">매수·매도 이력 (전체 기간)</div><div class="tw" style="max-height:300px"><table><thead><tr><th>거래일</th><th>유형</th><th>수량</th><th>단가</th><th>실현손익</th></tr></thead><tbody>${hist.map(t=>`<tr><td>${dfmt(t.d)}</td><td>${t.k}</td><td>${t.q||''}</td><td>${t.px?(t.mk==='US'?'$'+t.px:won(t.px)):won(t.amt)}</td><td class="${cls(t.real)}">${t.real==null?'':smon(t.real)}</td></tr>`).join('')}</tbody></table></div>
 <p class="note">실제 앱에서는 평균매입단가·보유수량 변화 그래프와 투자 메모(2단계)가 이 자리에 붙습니다.</p>`;
 $('#iv-ovl').classList.add('on');
}
// ───────── 이벤트 ─────────
document.addEventListener('click',e=>{
 if(!e.target.closest||!e.target.closest('#ivr'))return;
 const t=e.target;
 const mn=t.closest('[data-menu]');if(mn){S.menu=mn.dataset.menu;S.tab=MENUS[S.menu][1][0][0];render();scrollTo(0,0);return}
 const tab=t.closest('[data-tab]');if(tab){S.tab=tab.dataset.tab;render();return}
 const pe=t.closest('[data-per]');if(pe){const k=pe.dataset.per;if(k==='mon'||k==='cus'){if(S.pop===k)S.pop=null;else{S.pop=k;S.dm=S.mon;const R=rng();S.dFrom=S.per==='cus'?S.from:R.d0;S.dTo=S.per==='cus'?S.to:R.d1}}else{S.per=k;S.pop=null}render();return}
 if(t.id==='iv-popok'){if(S.pop==='mon'){S.per='mon';S.mon=S.dm}else{let[a,b]=[S.dFrom,S.dTo];if(b<a)[a,b]=[b,a];S.per='cus';S.from=a;S.to=b}S.pop=null;render();return}
 if(t.id==='iv-popx'){S.pop=null;render();return}
 if(S.pop&&!t.closest('#iv-pop')){S.pop=null;const pp=$('#iv-pop');if(pp)pp.remove();document.querySelectorAll('#ivr [data-per].open').forEach(x=>x.classList.remove('open'))}
 const un=t.closest('[data-unit]');if(un){S.unit=un.dataset.unit;render();return}
 const cm=t.closest('[data-cmp]');if(cm){const v=cm.dataset.cmp;S.cmp=S.cmp.includes(v)?S.cmp.filter(x=>x!==v):S.cmp.length<5?[...S.cmp,v]:S.cmp;render();return}
 const cr=t.closest('[data-cmpr]');if(cr){S.cmpR=cr.dataset.cmpr;render();return}
 if(t.id==='iv-dfc'){S.dfOpen=false;const d=document.querySelector('#ivr .df');if(d)d.open=false;return}
 if(!t.closest('.df')&&S.dfOpen){S.dfOpen=false;const d=document.querySelector('#ivr .df');if(d)d.open=false}
 if(t.id==='iv-dfr'){S.ex={mk:new Set(),ty:new Set(),at:new Set()};render();return}
 const ch=t.closest('[data-chart]');if(ch){S.chart=ch.dataset.chart;render();return}
 const tk=t.closest('[data-txk]');if(tk){S.txk=tk.dataset.txk;render();return}
 const hv=t.closest('[data-hv]');if(hv){S.hv=hv.dataset.hv;render();return}
 const so=t.closest('[data-sort]');if(so){S.dir=S.sort===so.dataset.sort?-S.dir:-1;S.sort=so.dataset.sort;render();return}
 const ixb=t.closest('[data-ix]');if(ixb){S.ix=ixb.dataset.ix;render();return}
 const mr=t.closest('[data-mkr]');if(mr){S.mkr=mr.dataset.mkr;render();return}
 const q=t.closest('[data-qt]');if(q){openTerms(q.dataset.qt.split('|'),q.dataset.qn);return}
 if(t.id==='iv-allg'){openGloss();return}
 const term=t.closest('[data-term]');if(term){openGloss(term.dataset.term);return}
 const ser=t.closest('[data-ser]');if(ser){const w=ser.closest('.cw');const off=ser.classList.toggle('off');w.querySelectorAll('.s'+ser.dataset.ser).forEach(n=>n.style.display=off?'none':'');return}
 const gk=t.closest('[data-gk]');if(gk){const[k,v]=gk.dataset.gk.split('|');const p=P[S.who];if(k==='own'){S.owner=v;S.acct='all'}else if(k==='acct'){S.acct=v}else{S.ex.at=new Set(p.accts.map(a=>a.type).filter(x=>x!==v))}S.tab='all';render();scrollTo(0,0);return}
 const row=t.closest('tr.click');if(row){openStock(row.dataset.code);return}
 if(t.id==='iv-stdb'){S.std=S.std?null:{top1:25,top5:70,lev:10};render();return}
 if(t.classList.contains('x')||t.id==='iv-ovl'){$('#iv-ovl').classList.remove('on');return}
});
document.addEventListener('change',e=>{if(!e.target.closest('#ivr'))return;const c=e.target.closest('[data-dfg]');if(c){const g=c.dataset.dfg;c.checked?S.ex[g].delete(c.value):S.ex[g].add(c.value);S.dfOpen=true;S.acct=S.acct!=='all'&&S.ex.at.has(P[S.who].accts.find(a=>a.id===S.acct)?.type)?'all':S.acct;render()}});
document.addEventListener('input',e=>{if(e.target.id==='iv-txq'){S.txq=e.target.value.trim();render();const q=document.getElementById('iv-txq');q.focus();q.setSelectionRange(q.value.length,q.value.length)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const o=$('#iv-ovl');if(o)o.classList.remove('on')}});

// ───────── 앱 자료 연결 ─────────
const ytdI=()=>{const y=TODAY.slice(2,4);const i=M.findIndex(m=>m.slice(0,2)===y);return i<0?0:i};
const KR_ETF_RE=/^(KODEX|TIGER|ACE|SOL|RISE|KBSTAR|HANARO|ARIRANG|KOSEF|PLUS|1Q|TIME|WON|BNK|KIWOOM|에셋플러스|마이티|TRUSTON|파워|히어로즈|UNICORN|ITF|FOCUS|DAISHIN|TIMEFOLIO|마이다스|흥국|VITA|HK|KCGI|대신|SMART|KoAct|BNK)\b/i;
let ivKey='';
const ymOfD=d=>d.slice(0,7);
const lastPerMonth=(series,yms)=>{const m={};for(const[d,v]of series||[])m[d.slice(0,7)]=v;let prev=null;return yms.map(ym=>{if(m[ym]!=null)prev=m[ym];return prev})};
function ivBuild(){
 const A=IV_APP(),Pr=A.prices,v=investMonthly();
 if(!v||!v.accts.length)return false;
 const mk=A.market?.data;const key=[A.imCache?.key,mk?.fetchedAt||''].join('|');
 if(key===ivKey&&P.me)return true;
 ivKey=key;
 const now=new Date(Date.now()+9*3600e3);TODAY=now.toISOString().slice(0,10);
 const first=v.accts.map(a=>a.out[0].ym).sort()[0],last=v.accts.map(a=>a.out.at(-1).ym).sort().at(-1);
 const yms=imMonths(first,last);
 M=yms.map(ym=>ym.slice(2,4)+'.'+ym.slice(5,7));N=M.length;LAST=N-1;
 FX=imFx(Pr,last)||1;
 const krEtf=new Set(Pr.data.krEtf||[]),usEtf=new Set(Pr.data.usEtf||[]);
 const tyOf=(m,code,name)=>(m==='KR'?(krEtf.has(code)||KR_ETF_RE.test(name||'')):usEtf.has(code))?'ETF':'개별주';
 const accts=[],ser={},hold=[],cash={},sells=[],buys=[],io=[];let divs=null;
 const allCash=v.accts.every(a=>a.hasCash);
 for(const a of v.accts){
  const broker=a.src==='증권사 PDF'?(BROKERS[a.id.split(':')[0]]||a.name.split(' ')[0]):a.name.replace(/^.*?\)\s*/,'').split(' ')[0];
  const type=a.type==='연금'?'연금저축':a.type;
  accts.push({id:a.id,name:a.name,broker,type,owner:a.owner});
  const z=()=>Array(N).fill(0),s_={dep:z(),tot:z(),cash:z(),us:z(),nb:z(),val:z()};
  const byYm={};for(const o of a.out)byYm[o.ym]=o;
  let lo=null,nb=0;
  yms.forEach((ym,i)=>{const o=byYm[ym];if(o){lo=o;nb+=(o.buy||0)-(o.sell||0)}if(!lo)return;
   const us=lo.hold.filter(h=>h.mk==='US').reduce((x,h)=>x+h.val,0);
   s_.dep[i]=lo.prin;s_.tot[i]=lo.tot;s_.cash[i]=a.hasCash?lo.cash:0;s_.us[i]=us;s_.nb[i]=a.hasCash?nb:lo.prin;s_.val[i]=lo.val});
  ser[a.id]=s_;
  const lo2=a.out.at(-1);
  for(const h of lo2.hold){const us=h.mk==='US';const px=h.px==null?h.cost/h.q/(us?FX:1):h.px;hold.push([h.name,h.code||h.name,h.mk,tyOf(h.mk,h.code,h.name),'미분류',a.id,h.q,h.cost/h.q/(us?FX:1),px,us?FX:undefined])}
  if(a.hasCash)cash[a.id]=lo2.cash||0;
  for(const t of a.sells){const us=t.mk==='US';const nowPx=t.code?imPx(Pr,t.mk,t.code,last):null;const days=t.openD?Math.max(0,Math.round((Date.parse(t.d)-Date.parse(t.openD))/864e5)):0;
   sells.push([t.d,a.id,t.name,t.code||t.name,t.mk,t.q,t.pxN,t.realized,days,t.left??0,nowPx??t.pxN,t.proceeds])}
 }
 // 증권사 PDF: 매수·배당·입출금 원장
 const rows=A.store.broker?.rows||[],pdfIds=new Set(v.accts.filter(a=>a.hasCash).map(a=>a.id));
 if(pdfIds.size){divs=[];
  for(const x of rows){if(!pdfIds.has(x.acct))continue;const code=x.c?String(x.c).replace(/^A/,''):null;
   if(x.t==='BUY'&&(!x.cur||x.cur==='KRW'))buys.push({d:x.d,acct:x.acct,n:x.n,code,mk:'KR',ty:tyOf('KR',code,x.n),q:x.q,px:x.p,amt:x.a,fee:(x.f||0)});
   else if(x.t==='DIV'||x.t==='INT')divs.push([x.d,x.acct,x.n||(x.t==='INT'?'예탁금 이용료':'배당'),x.t==='DIV'?'배당':'이자',(x.a||0)-(x.x||0)-(x.it||0)]);
   else if(x.t==='IN'||x.t==='OUT')io.push({d:x.d,acct:x.acct,k:x.t==='IN'?'입금':'출금',n:x.k+(x.scope==='int'?' (본인 계좌)':''),amt:x.a,self:x.scope==='int'&&x.t==='IN'})}
  divs.sort((a,b)=>b[0].localeCompare(a[0]))}
 for(const a of A.store.etf?.accts||[])for(const x of a.trades||[])if(x.side==='B'){const fx=x.mk==='US'?(imFx(Pr,x.d.slice(0,7))||FX):1;buys.push({d:x.d,acct:a.id,n:x.n,code:x.code,mk:x.mk,ty:tyOf(x.mk,x.code,x.n),q:x.q,px:x.px,amt:x.px*x.q*fx,fee:null})}
 const lastTr=(rows.length?rows.map(x=>x.d).sort().at(-1):String(A.store.etf?.at||'')).slice(0,10);
 const miss=[...new Set(v.accts.flatMap(a=>a.miss||[]))];
 P={me:{name:'',grade:allCash?'A':'B',src:allCash?'증권사 PDF':v.accts.some(a=>a.hasCash)?'증권사 PDF·ETF쇼핑':'ETF쇼핑',
  asof:`거래 ${lastTr||'-'} · 시세 ${last===TODAY.slice(0,7)?last+' 진행 중(잠정)':last+' 월말'} · 환율 ${won(FX)}원${miss.length?` · 시세 없는 종목 ${miss.length}개는 원가로 평가`:''}`,
  accts,hold,cash:allCash?cash:null,ser,sells:sells.sort((a,b)=>b[0].localeCompare(a[0])),divs,buys,io,
  exch:{kr:Pr.data.krMkt||{},us:Pr.data.usEx||{}}}};
 for(const p of Object.values(P)){p.start={};for(const a of p.accts){const s=p.ser[a.id][p.grade==='A'?'dep':'nb'];const i=s.findIndex(x=>x!==0);p.start[a.id]=i<0?0:i}}
 const items=mk?.items||{};
 const ks=lastPerMonth(items['^KS11']?.series,yms),sp=lastPerMonth(items['^GSPC']?.series,yms),fxS=lastPerMonth(items['KRW=X']?.series,yms);
 const fill=a=>{let f=a.find(x=>x!=null)??1;return a.map(x=>x==null?f:(f=x))};
 const upd=(Pr.data.updated||'').slice(0,10),cur=last===TODAY.slice(0,7);
 G={M,FX,ASOF:cur?`${last} 진행 중 · ${upd||'최근'} 종가`:`${last} 월말`,CUR:cur,KOSPI:fill(ks),SPXK:fill(sp.map((x,i)=>x==null||fxS[i]==null?null:x*fxS[i])),MKT:items,noIdx:!items['^KS11']};
 if(!S.mon)S.mon=last;if(!S.from){S.from=`${yms[Math.max(0,N-12)]}-01`;S.to=TODAY}
 S.dm=S.mon;
 return true;
}
// 거래 원장: 실제 매수·입출금(증권사 PDF), ETF쇼핑 매수, 매도(이동평균 계산 결과), 배당
function txs(p,ids,R){
 const S_=new Set(ids),A=p.grade==='A',out=[],an=id=>p.accts.find(a=>a.id===id)?.name||id;
 for(const b of p.buys)if(S_.has(b.acct))out.push({d:b.d,acct:b.acct,an:an(b.acct),k:'매수',n:b.n,code:b.code,mk:b.mk,ty:b.ty,q:b.q,px:b.px,amt:b.amt,fee:b.fee,real:null,left:null});
 sellsSel(p,ids,null).forEach(x=>out.push({d:x.d,acct:x.acct,an:an(x.acct),k:'매도',n:x.n,code:x.code,mk:x.mk,ty:typeOf(x.n),q:x.q,px:x.px,amt:x.amt,fee:null,real:x.real,left:x.left}));
 const dv=divsSel(p,ids,null);if(dv)dv.forEach(x=>out.push({d:x[0],acct:x[1],an:an(x[1]),k:x[3],n:x[2],amt:x[4],fee:null,real:null}));
 for(const t of p.io)if(S_.has(t.acct))out.push({...t,an:an(t.acct),fee:null,real:null});
 return out.filter(t=>(!R||inR(t.d,R))&&(!t.mk||rowPass(t.mk,t.ty))).sort((a,b)=>b.d.localeCompare(a.d));
}
function sellsSel(p,ids,R){const S_=new Set(ids);return p.sells.filter(x=>S_.has(x[1])&&(!R||inR(x[0],R))&&rowPass(x[4],typeOf(x[2]))).map(x=>{const us=x[4]==='US';const amt=x[11]??x[5]*x[6]*(us?FX:1);return{d:x[0],acct:x[1],n:x[2],code:x[3],mk:x[4],q:x[5],px:x[6],amt,real:x[7],days:x[8],left:x[9],now:x[10],cost:amt-x[7],us}})}
function mkb(code,mk,ty){const e=P.me?.exch||{};const r=mk==='KR'?e.kr[code]:e.us[code];const x=r==='KOSPI'?'코스피':r==='KOSDAQ'?'코스닥':r==='NASDAQ'?'나스닥':r==='NYSE'?'뉴욕':mk==='KR'?'국내':mk==='US'?'미국':'';if(!x)return'';return`<span class="mk ${XC[x]||mk}">${x}</span>${ty==='ETF'?'<span class="mk xe">ETF</span>':''}`}
function renderTabs(){$('#iv-tabs').innerHTML=MENUS[S.menu][1].map(([k,l])=>`<button role="tab" type="button" data-tab="${k}" class="${S.tab===k?'on':''}">${l}</button>`).join('');$('#iv-tabs').style.display=S.menu==='mkt'?'none':''}
function mount(el,menu){
 const A=IV_APP();
 if(A.prices?.status!=='ok'){el.innerHTML=`<section class="card"><p class="muted">${A.prices?.status==='error'?'월말 시세 파일을 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 열어 주세요.':'월말 시세를 불러오는 중입니다…'}</p></section>`;loadPrices();return}
 if(!A.market||A.market.status==='idle')loadMarket().then(()=>{if(A.view==='invest')renderApp()});
 if(!ivBuild()){el.innerHTML='<section class="card"><h2>투자 데이터가 아직 없습니다</h2><p class="muted">설정 → ① 자료 넣기에서 증권사 거래내역 PDF나 ETF쇼핑 포트폴리오 엑셀을 넣으면 나옵니다.</p></section>';return}
 if(S.menu!==menu){S.menu=menu;S.tab=MENUS[menu][1][0][0]}
 el.innerHTML=`<div id="ivr"><div class="ivtop"><div class="ivtabs" role="tablist" id="iv-tabs"></div><button class="btn" id="iv-gbtn" type="button">? 항목·용어 설명</button></div><div class="filters" id="iv-filters"></div><div id="iv-view" class="grid"></div><div class="ovl" id="iv-ovl"><div class="panel" id="iv-panel"></div></div></div>`;
 $('#iv-gbtn').onclick=()=>openGloss();
 render();
}
return{mount};
})();
