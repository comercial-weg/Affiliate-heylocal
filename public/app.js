(function(){
'use strict';

/* Leaderboard for participants (phone + web). The server reads tab Rekap Point and
   merges points per username (TikTok + Shopee = one account); this page only polls
   /api/state. Add #cek to the URL for diagnostics, #contoh for example data. */
var API='api/state';
var LS_STATE='locallady-leaderboard-state-v1', LS_ME='locallady-leaderboard-me';
var PAGE=50;           /* rows shown before "Tampilkan semua" */
var MAX=3000;          /* progress bars run to the highest tier */
var TIERS=[{n:3,min:1500},{n:2,min:2000},{n:1,min:3000}];
/* Momen boost (15 poin per konten), dates in WIB */
var BOOST=[{from:'2026-12-10',to:'2026-12-15',name:'Twin Date',label:'10–15 Des'},{from:'2026-12-25',to:'2026-12-31',name:'Payday',label:'25–31 Des'}];

function $(id){return document.getElementById(id);}
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
var nf=new Intl.NumberFormat('id-ID');
function fmt(v){return nf.format(Math.max(0,v||0));}
var dayFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta'});
function norm(s){return String(s==null?'':s).trim().replace(/^@+/,'').replace(/\s+/g,'').toLowerCase();}
function tierOf(v){var t=0;TIERS.forEach(function(x){if(v>=x.min)t=x.n;});return t;}
function nextTier(v){for(var i=0;i<TIERS.length;i++) if(v<TIERS[i].min) return TIERS[i];return null;}
function boostNow(){var k=dayFmt.format(new Date());return BOOST.filter(function(b){return k>=b.from&&k<=b.to;})[0]||null;}
function tierChip(v){var t=tierOf(v);return t?el('span','tier t'+t,'Tier '+t):null;}

/* ---------- example data: only on …/#contoh ---------- */
function sampleState(){
  var seed=7;
  function rnd(){seed|=0;seed=seed+0x6D2B79F5|0;var t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}
  function pick(a){return a[Math.floor(rnd()*a.length)];}
  var a=['nadia','putri','sari','dewi','ayu','rina','salsa','intan','maya','tika','lia','nabila','aulia','zahra','fitri','kirana'];
  var b=['.hijab','_ootd','style','daily','.id','_review','locallady','.fits','_modest','official'];
  var top=[],used={};
  for(var i=0;i<86;i++){
    var u;do{u=pick(a)+pick(b)+(rnd()<.4?Math.floor(rnd()*99):'');}while(used[u]);used[u]=1;
    var t=i<8?140+Math.floor(rnd()*160):4+Math.floor(rnd()*150),bonus=Math.round(t*1.6*rnd());
    top.push({u:u,t:t,v:t*11+bonus,b:bonus});
  }
  top.sort(function(x,y){return y.v-x.v||y.t-x.t;});
  var tiers={1:0,2:0,3:0},contents=0;
  top.forEach(function(r,k){r.r=k&&top[k-1].v===r.v?top[k-1].r:k+1;contents+=r.t;var n=tierOf(r.v);if(n)tiers[n]++;});
  return {sample:true,updatedAt:null,totals:{creators:top.length,contents:contents,tiers:tiers},top:top};
}

/* ---------- render ---------- */
var current=null,live=null,showAll=false;
function demo(){return location.hash==='#contoh';}
function show(){render(demo()?sampleState():(live||{top:[]}));}

function bar(v,labels){
  var wrap=document.createDocumentFragment();
  var b=el('div','bar'),f=el('div','fill');
  f.style.width=Math.min(100,v/MAX*100)+'%';b.appendChild(f);
  TIERS.slice(0,-1).forEach(function(t){var k=el('i','tick');k.style.left=(t.min/MAX*100)+'%';b.appendChild(k);});
  wrap.appendChild(b);
  if(labels){
    var l=el('div','bar-l');
    TIERS.forEach(function(t){var s=el('span',null,fmt(t.min));s.style.left=(t.min/MAX*100)+'%';l.appendChild(s);});
    wrap.appendChild(l);
  }
  return wrap;
}
function podEl(r,place,mine){
  var p=el('div','pod p'+place+(r?'':' ghost')+(mine?' mine':''));
  if(place===1) p.appendChild(el('span','crown','👑'));
  p.appendChild(el('div','md',String(r?r.r:place)));
  p.appendChild(el('div','nm',r?'@'+r.u:'—'));
  var v=el('div','v',r?fmt(r.v):'0');v.appendChild(el('small',null,'poin'));p.appendChild(v);
  p.appendChild(el('div','t',r?r.t+' konten':'menunggu'));
  if(r) p.id='u-'+r.u;
  return p;
}
function rowEl(r,mine){
  var li=el('li','row'+(mine?' mine':''));li.id='u-'+r.u;
  li.appendChild(el('span','rk',String(r.r)));
  var who=el('div','who'),nm=el('div','nm','@'+r.u),tc=tierChip(r.v);
  if(tc) nm.appendChild(tc);
  who.appendChild(nm);
  who.appendChild(el('div','ct',r.t+' konten'+(r.b>0?' · +'+fmt(r.b)+' bonus views':'')));
  who.appendChild(bar(r.v,false));
  li.appendChild(who);
  var vl=el('div','vl');vl.appendChild(el('b',null,fmt(r.v)));vl.appendChild(el('small',null,'poin'));
  li.appendChild(vl);
  return li;
}
function myUser(){return norm($('q').value);}
function findMe(top){
  var q=myUser();if(!q) return null;
  for(var i=0;i<top.length;i++) if(top[i].u===q) return {r:top[i],i:i};
  return null;
}
function render(s){
  current=s;
  var top=s.top||[],tot=s.totals||{};
  var me=findMe(top),mine=me?me.r.u:null;

  // header
  if(s.sample) note('Data contoh, bukan ranking asli.');
  ticker();
  var tiers=tot.tiers||{};
  $('s-creators').textContent=fmt(tot.creators!=null?tot.creators:top.length);
  $('s-contents').textContent=fmt(tot.contents);
  $('s-tier').textContent=fmt((tiers[1]||0)+(tiers[2]||0)+(tiers[3]||0));

  // podium: places shown 2 · 1 · 3
  var pod=$('podium');pod.textContent='';
  [1,0,2].forEach(function(i){pod.appendChild(podEl(top[i],i+1,top[i]&&top[i].u===mine));});
  pod.hidden=!top.length;

  // list from 4th place
  var list=$('list');list.textContent='';
  var rest=top.slice(3),n=showAll?rest.length:Math.min(PAGE,rest.length);
  if(me&&me.i>=3&&me.i-3>=n){showAll=true;n=rest.length;}
  for(var i=0;i<n;i++) list.appendChild(rowEl(rest[i],rest[i].u===mine));
  var more=$('more');
  more.hidden=rest.length<=n;
  more.textContent='Tampilkan semua ('+fmt(top.length)+' kreator)';
  $('empty').hidden=top.length>0;

  // tier levels (no prizes yet)
  var tb=$('tiers');tb.textContent='';
  TIERS.slice().reverse().forEach(function(t){
    var d=el('div','tl t'+t.n);
    d.appendChild(el('span','n','Tier '+t.n));
    d.appendChild(el('span','min','≥ '+fmt(t.min)+' poin'));
    d.appendChild(el('span','cnt',fmt(tiers[t.n]||0)+' kreator'));
    tb.appendChild(d);
  });

  renderMe(top,me);
}

/* ---------- running text (boost + reminders) ---------- */
/* Each message is [text, bold part, text]. During a boost it leads with the boost;
   before the next boost it announces it; after the last one the bar hides. */
function tickerItems(){
  var k=dayFmt.format(new Date()),bn=boostNow(),next=BOOST.filter(function(b){return k<b.from;})[0];
  if(!bn&&!next) return [];
  var it=[];
  if(bn) it.push(['Momen boost '+bn.name+' ('+bn.label+'): ','15 poin per konten','. Upload sekarang!']);
  else it.push(['Momen boost berikutnya: '+next.name+' '+next.label+', ','15 poin per konten','. Siapkan kontenmu!']);
  it.push(['Bonus views sampai ','+15 poin',' per konten (lebih dari 100rb views)']);
  it.push(['Kumpulkan ','1.500 poin',' untuk masuk Tier 3']);
  it.push(['Poin dicatat setiap Sabtu · ','final 2–3 Januari','']);
  return it;
}
var tickKey='';
function reducedMotion(){try{return window.matchMedia('(prefers-reduced-motion: reduce)').matches;}catch(e){return false;}}
function itemEl(m){
  var s=el('span','marq-i');
  s.appendChild(document.createTextNode(m[0]));
  s.appendChild(el('b',null,m[1]));
  if(m[2]) s.appendChild(document.createTextNode(m[2]));
  return s;
}
function ticker(){
  var items=tickerItems(),key=JSON.stringify(items),box=$('boost');
  box.hidden=!items.length;
  if(!items.length||key===tickKey) return; // unchanged: let the text keep running
  tickKey=key;
  var t=$('boost-t');t.textContent='';
  var g=el('div','marq-g');
  items.forEach(function(m){g.appendChild(itemEl(m));});
  t.appendChild(g);
  if(reducedMotion()) return; // no animation: the messages are shown once, as lines
  // one group must be at least as wide as the bar, or a gap shows before the loop restarts
  var w=box.querySelector('.marq').clientWidth,guard=0;
  while(g.scrollWidth<w&&guard++<6) items.forEach(function(m){g.appendChild(itemEl(m));});
  var copy=g.cloneNode(true);copy.setAttribute('aria-hidden','true');t.appendChild(copy);
  t.style.setProperty('--dur',Math.max(12,g.scrollWidth/55)+'s'); // ~55 px per second
}
var tkT=0;
window.addEventListener('resize',function(){clearTimeout(tkT);tkT=setTimeout(function(){tickKey='';ticker();},250);});
// web fonts make the text wider: measure again once they are in
try{document.fonts.ready.then(function(){tickKey='';ticker();});}catch(e){}

/* "Cek posisi kamu": rank, points, progress to the next tier, how many contents that is */
function renderMe(top,me){
  var box=$('me'),miss=$('miss'),q=myUser();
  $('q-clear').hidden=!q;
  box.textContent='';miss.textContent='';
  box.hidden=!me;miss.hidden=!q||!!me;
  $('hint').hidden=!!q;
  if(!q) return;
  if(!me){
    var sug=top.filter(function(r){return r.u.indexOf(q)>=0;}).slice(0,5);
    if(sug.length){
      miss.appendChild(document.createTextNode('Maksud kamu: '));
      sug.forEach(function(r,i){
        var a=el('button','see','@'+r.u);a.type='button';a.style.marginTop='0';
        a.addEventListener('click',function(){setQuery(r.u);});
        if(i) miss.appendChild(document.createTextNode(' · '));
        miss.appendChild(a);
      });
    }else{
      miss.textContent='@'+q+' belum ada di ranking. Pastikan kontenmu sudah dikirim lewat formulir dan sudah dicek valid oleh tim.';
    }
    return;
  }
  var r=me.r;
  try{localStorage.setItem(LS_ME,r.u);}catch(e){}
  var top1=el('div','top'),rk=el('div','rk');
  rk.appendChild(el('small',null,'Rank'));rk.appendChild(el('b',null,'#'+r.r));
  top1.appendChild(rk);
  var info=el('div');
  var nm=el('div','nm','@'+r.u),tc=tierChip(r.v);if(tc) nm.appendChild(tc);
  info.appendChild(nm);
  var pt=el('div','pt');pt.appendChild(el('b',null,fmt(r.v)));pt.appendChild(document.createTextNode(' poin · '+r.t+' konten'));
  info.appendChild(pt);
  top1.appendChild(info);
  box.appendChild(top1);
  box.appendChild(bar(r.v,true));
  var nx=nextTier(r.v),msg=el('div','msg');
  if(nx){
    var need=nx.min-r.v,per=boostNow()?15:10;
    msg.appendChild(document.createTextNode('Butuh '));
    msg.appendChild(el('b',null,fmt(need)+' poin lagi'));
    msg.appendChild(document.createTextNode(' ke Tier '+nx.n+' (≈ '+fmt(Math.ceil(need/per))+' konten'+(per===15?' selama momen boost':'')+').'));
  }else msg.textContent='Kamu sudah di tier tertinggi. Pertahankan posisimu!';
  box.appendChild(msg);
  if(me.i>0){
    var above=top[me.i-1],gap=above.v-r.v;
    if(gap>0) box.appendChild(el('div','msg',fmt(gap)+' poin lagi untuk menyalip @'+above.u+' (#'+above.r+').'));
  }
  var see=el('button','see','Lihat di ranking');see.type='button';
  see.addEventListener('click',function(){var n=$('u-'+r.u);if(n) n.scrollIntoView({behavior:'smooth',block:'center'});});
  box.appendChild(see);
}
function setQuery(v){$('q').value=v;if(current) render(current);}
var qT=0;
$('q').addEventListener('input',function(){
  clearTimeout(qT);qT=setTimeout(function(){
    if(!myUser()){try{localStorage.removeItem(LS_ME);}catch(e){}}
    if(current) render(current);
  },150);
});
$('q-clear').addEventListener('click',function(){$('q').value='';try{localStorage.removeItem(LS_ME);}catch(e){}if(current)render(current);$('q').focus();});
$('more').addEventListener('click',function(){showAll=true;if(current)render(current);});

/* ---------- storage: last good state, per browser ---------- */
function loadLocal(){try{var r=localStorage.getItem(LS_STATE);return r?JSON.parse(r):null;}catch(e){return null;}}
function saveLocal(s){try{localStorage.setItem(LS_STATE,JSON.stringify(s));}catch(e){}}

/* ---------- notes + diagnostics ---------- */
function note(text){var n=$('note');n.textContent=text||'';n.hidden=!text;}
var LABEL={gsheet:'Rekap Point',sheet:'Rekap Point (link)'};
function showDiag(snap){
  var d=$('diag');
  if(location.hash!=='#cek'){d.hidden=true;return;}
  var src=snap.sources||{},bits=Object.keys(src).map(function(k){
    var s=src[k],l=LABEL[k]||k;
    if(!s.ok&&!s.stale) return l+': '+(s.error||'gagal');
    var t=l+': '+fmt(s.valid)+' valid · '+fmt(s.invalid||0)+' tidak valid · '+s.skipped+' dilewati';
    if(s.skippedLines&&s.skippedLines.length) t+=' (baris '+s.skippedLines.join(', ')+')';
    return t+(s.stale?' · data lama':'')+(s.used===false?' · cadangan':'');
  });
  if(snap.error) bits.push(snap.error);
  d.textContent=bits.join(' | ')||'Belum ada info sumber';d.hidden=false;
}

/* ---------- polling ---------- */
/* Source problems are not shown to participants: the page keeps the last data it
   has. The team sees them on #cek and /healthz. */
var failed=0,pollMs=60000;
function onSnapshot(snap){
  failed=0;
  if(snap.pollMs) pollMs=Math.max(15000,snap.pollMs);
  if(snap.state){live=snap.state;saveLocal(snap.state);note('');show();}
  else if(!live){show();note('Data sedang disiapkan. Coba buka lagi sebentar.');}
  showDiag(snap);
}
function poll(){
  fetch(API,{cache:'no-store'}).then(function(r){
    return r.json().catch(function(){return {};}).then(function(j){if(!r.ok){showDiag(j);throw new Error('HTTP '+r.status);}return j;});
  }).then(onSnapshot).catch(function(e){
    console.error(e);failed++;
    if(failed>=3&&live&&!demo()) note('Koneksi terputus. Menampilkan data terakhir.');
  }).then(function(){setTimeout(poll,pollMs);});
}
/* back in the tab after a while: refresh right away */
document.addEventListener('visibilitychange',function(){
  if(document.visibilityState!=='visible') return;
  fetch(API,{cache:'no-store'}).then(function(r){return r.ok?r.json():null;}).then(function(j){if(j)onSnapshot(j);}).catch(function(){});
});
window.addEventListener('hashchange',function(){showAll=false;note('');show();if(location.hash!=='#cek')$('diag').hidden=true;});

try{var saved=localStorage.getItem(LS_ME);if(saved) $('q').value='@'+saved;}catch(e){}
live=loadLocal();
show();
poll();
})();
