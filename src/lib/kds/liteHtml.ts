// HTML/CSS/JS de la "KDS liviana" para WebView viejas (Android 4/5).
// Sin React, sin CSS grid/flex modernos (usa inline-block/float), sin mask,
// sin backdrop-filter, sin dvh, sin Intl en el cliente. JS en ES5 + XMLHttpRequest.
import type { KdsOrderLite } from "./liteServer";

export function escapeHtml(s: string): string {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Mismo lenguaje visual (alto contraste), pero con layout compatible con WebView antiguas.
const CSS = `
  *{ box-sizing:border-box; -webkit-box-sizing:border-box; }
  html,body{ margin:0; padding:0; background:#fff; color:#000; font-family:system-ui,-apple-system,Arial,sans-serif; -webkit-text-size-adjust:100%; }
  .topbar{ background:#fff; border-bottom:2px solid #8a97ad; padding:10px 14px; position:fixed; top:0; left:0; right:0; z-index:20; }
  .topbar .t{ font-size:18px; font-weight:800; color:#000; display:inline-block; }
  .topbar .r{ float:right; }
  .topbar .r .btn{ display:inline-block; vertical-align:middle; margin-left:8px; padding:8px 12px; border-radius:9px; border:1px solid #8a97ad; background:#eceff5; color:#000; font-weight:700; font-size:13px; cursor:pointer; text-decoration:none; }
  .topbar .r .btn.on{ background:#16a34a; color:#fff; border-color:#16a34a; }
  .cf:after{ content:""; display:block; clear:both; }
  .wrap{ padding:76px 12px 24px; }
  .sect-title{ font-size:14px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:#000; margin:0 0 10px; }
  .sect-title .count{ display:inline-block; margin-left:8px; background:#eceff5; border:1px solid #8a97ad; color:#000; padding:2px 10px; border-radius:999px; font-size:12px; font-weight:800; }
  .hard-sep{ height:2px; background:#8a97ad; margin:16px 0; }

  .grid{ font-size:0; }  /* elimina el espacio entre inline-block */
  .col{ display:inline-block; vertical-align:top; width:33.333%; padding:0 12px 14px 0; box-sizing:border-box; }
  @media (min-width:1500px){ .col{ width:25%; } }
  @media (max-width:899px){ .col{ width:50%; } }
  @media (max-width:599px){ .col{ width:100%; } }
  .card{ background:#fff; border:1px solid #8a97ad; border-left:7px solid #64748b; border-radius:14px; overflow:hidden; font-size:15px; }
  /* Franja izquierda y cabecera de color (antigüedad) */
  .card.a-gray{ border-left-color:#475569; }
  .card.a-yellow{ border-left-color:#f59e0b; }
  .card.a-red{ border-left-color:#f97316; }
  .card.a-redx{ border-left-color:#ef4444; }
  .card.a-green{ border-left-color:#22c55e; }
  .card .band{ padding:9px 12px; background:#64748b; }
  .card .band:after{ content:""; display:block; clear:both; }
  .card.a-gray .band{ background:#475569; }
  .card.a-yellow .band{ background:#f59e0b; }
  .card.a-red .band{ background:#f97316; }
  .card.a-redx .band{ background:#ef4444; }
  .card.a-green .band{ background:#22c55e; }
  .card .num{ float:left; width:42px; height:42px; line-height:42px; text-align:center; font-size:24px; font-weight:900; -webkit-text-stroke:0.7px #fff; background:#0d1526; color:#fff; border-radius:11px; }
  .card.sel .num{ background:#2563eb; }
  .card .type{ float:right; line-height:42px; color:#fff; font-size:18px; font-weight:900; -webkit-text-stroke:0.7px #fff; text-transform:uppercase; letter-spacing:.04em; }
  .card .type .ic{ width:20px; height:20px; fill:none; stroke:currentColor; stroke-width:2.4; vertical-align:-4px; margin-right:6px; }

  /* Cuerpo blanco */
  .card .body{ padding:14px 16px; }
  .card.done .body{ background:#eceff5; }
  .card .timerwrap{ text-align:center; margin-bottom:8px; }
  .card .timer{ display:inline-block; font-size:33px; font-weight:900; -webkit-text-stroke:0.8px #000; background:#eceff5; color:#000; border-radius:12px; padding:6px 20px; }
  .card.done .timer{ background:#dfe4ec; }
  .card .cust{ font-size:23px; font-weight:900; -webkit-text-stroke:0.6px #000; color:#000; margin:0 0 2px; line-height:1.18; word-break:break-word; }
  .card .created{ font-size:13px; font-weight:700; color:#1b2534; margin-top:3px; }
  .card .created .cic{ width:13px; height:13px; fill:none; stroke:currentColor; stroke-width:2; vertical-align:-2px; margin-right:4px; }
  .card .done-t{ font-size:13px; font-weight:700; color:#1b2534; margin-top:2px; }
  .card .items{ list-style:none; margin:12px 0 0; padding:12px 0 0; border-top:1px dashed #8a97ad; }
  .card .items li{ color:#000; font-size:16px; font-weight:600; line-height:1.3; margin:0 0 5px; padding-left:19px; position:relative; }
  .card .items li strong{ font-weight:800; }
  .card .items li .note{ display:block; margin-top:3px; font-size:15px; font-weight:800; color:#9a3412; background:#fff7ed; border-left:3px solid #f97316; padding:3px 8px; line-height:1.3; }
  .card .items li:before{ content:""; position:absolute; left:0; top:7px; width:7px; height:7px; background:#475569; }
  .card.a-yellow .items li:before{ background:#f59e0b; }
  .card.a-red .items li:before{ background:#f97316; }
  .card.a-redx .items li:before{ background:#ef4444; }
  .card.a-green .items li:before{ background:#22c55e; }
  .card .ready{ display:block; width:100%; margin-top:8px; padding:10px; border:0; border-radius:10px; background:#16a34a; color:#fff; font-weight:800; font-size:15px; cursor:pointer; text-align:center; }
  .card.sel{ box-shadow:0 0 0 3px #2563eb; }
  .empty{ color:#1b2534; font-size:14px; padding:6px 0; }
  .topbar .khelp{ display:inline-block; vertical-align:middle; margin-left:12px; font-size:12px; font-weight:700; color:#1b2534; }
  @media (max-width:599px){ .topbar .khelp{ display:none; } }
  /* Indicador flotante del teclado */
  .keyhint{ display:none; position:fixed; left:7%; right:7%; bottom:18px; background:#0d1526; color:#fff; font-size:16px; font-weight:800; padding:12px 16px; border-radius:12px; text-align:center; z-index:60; }
  .keyhint b{ font-size:21px; }
  /* Overlay a pantalla completa (número gigante al escribir / seleccionar) */
  .numpad{ display:none; position:fixed; left:0; top:0; right:0; bottom:0; width:100%; height:100%; background:#fff; color:#000; z-index:100; }
  .numpad.on{ display:table; }
  .numpad .cell{ display:table-cell; vertical-align:middle; text-align:center; padding:0 16px; }
  .numpad .np-num{ font-size:220px; font-weight:800; line-height:1; }
  .numpad .np-sub{ font-size:42px; font-weight:800; margin-top:14px; }
  @media (max-width:899px){ .numpad .np-num{ font-size:150px; } .numpad .np-sub{ font-size:30px; } }
  @media (max-width:599px){ .numpad .np-num{ font-size:110px; } .numpad .np-sub{ font-size:24px; } }
`;

// Script ES5 (var, XMLHttpRequest, concatenación). Debe funcionar en WebView viejas.
const JS = `
(function(){
  var DATA = window.__KDS_DATA || {pend:[],comp:[],now:0};
  var OFFSET = (DATA.now||0) - Math.floor(new Date().getTime()/1000);
  var buf = '', selId = null, hintTimer = null; // control por teclado
  function esc(s){ s=(s==null?'':''+s); return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function pad(n){ return (n<10?'0':'')+n; }
  function fmt(sec){ if(sec<0)sec=0; var h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60),s=sec%60; return pad(h)+':'+pad(m)+':'+pad(s); }
  function ageClass(sec, done){ if(done){ if(sec<600)return'a-green'; if(sec<1200)return'a-yellow'; if(sec<2400)return'a-red'; return'a-redx'; } if(sec<600)return'a-gray'; if(sec<1200)return'a-yellow'; if(sec<2400)return'a-red'; return'a-redx'; }
  function nowSec(){ return Math.floor(new Date().getTime()/1000) + OFFSET; }
  function completeOn(){ try{ return localStorage.getItem('kdsComplete')==='1'; }catch(e){ return false; } }
  function icon(cls){
    if(cls==='t-delivery') return '<svg class="ic" viewBox="0 0 24 24"><circle cx="6" cy="17" r="2.5"></circle><circle cx="17" cy="17" r="2.5"></circle><path d="M8.5 17H14l2-7h3"></path><path d="M14 10l-1.5-4H9"></path></svg>';
    if(cls==='t-mesa') return '<svg class="ic" viewBox="0 0 24 24"><path d="M7 2v20"></path><path d="M5 2v6a2 2 0 0 0 4 0V2"></path><path d="M17 2c-1.5 0-3 1.5-3 5s1.5 4 3 4v11"></path></svg>';
    return '<svg class="ic" viewBox="0 0 24 24"><path d="M6 7h12l-1 13H7L6 7Z"></path><path d="M9 7a3 3 0 0 1 6 0"></path></svg>';
  }

  function cardHtml(o){
    var completed = !!o.completed;
    var sec = completed ? Math.max(0,(o.done||0)-(o.created||0)) : Math.max(0, nowSec()-(o.created||0));
    var cls = ageClass(sec, completed);
    var items = '';
    if(o.lines && o.lines.length){
      items = '<ul class="items">';
      for(var i=0;i<o.lines.length;i++){ var L=o.lines[i]; items += '<li><strong>'+esc(L.t)+'</strong>'+esc(L.m)+(L.c?'<span class="note">\\uD83D\\uDCDD '+esc(L.c)+'</span>':'')+'</li>'; }
      items += '</ul>';
    }
    var doneT = (completed && o.doneHM) ? '<div class="done-t">Completado '+esc(o.doneHM)+'</div>' : '';
    var readyBtn = (!completed && completeOn()) ? '<button class="ready" data-id="'+esc(o.id)+'">\\u2713 Marcar listo</button>' : '';
    var numHtml = (o.n!=null) ? '<span class="num">'+esc(o.n)+'</span>' : '';
    var clock = '<svg class="cic" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>';
    var createdT = o.createdHM ? '<div class="created">'+clock+esc(o.createdHM)+'</div>' : '';
    return '<div class="col"><div id="card-'+esc(o.id)+'" class="card '+cls+(completed?' done':'')+(selId===o.id?' sel':'')+'" data-id="'+esc(o.id)+'" data-created="'+(o.created||0)+'" data-done="'+(o.done||0)+'" data-completed="'+(completed?1:0)+'">'
      + '<div class="band">'+numHtml+'<span class="type '+esc(o.typeCls)+'">'+icon(o.typeCls)+esc(o.typeText)+'</span></div>'
      + '<div class="body">'
      +   '<div class="timerwrap"><span class="timer">'+fmt(sec)+'</span></div>'
      +   '<div class="cust">'+esc(o.customer)+'</div>'
      +   createdT + doneT + items + readyBtn
      + '</div>'
      + '</div></div>';
  }
  function listHtml(arr){
    if(!arr || !arr.length) return '<div class="empty">Sin pedidos.</div>';
    var h=''; for(var i=0;i<arr.length;i++){ h+=cardHtml(arr[i]); } return h;
  }
  function render(){
    document.getElementById('gridPend').innerHTML = listHtml(DATA.pend);
    document.getElementById('gridComp').innerHTML = listHtml(DATA.comp);
    document.getElementById('cntPend').innerHTML = (DATA.pend?DATA.pend.length:0);
    document.getElementById('cntComp').innerHTML = (DATA.comp?DATA.comp.length:0);
    bindReady();
  }
  function tick(){
    var n = nowSec();
    var cards = document.getElementsByClassName('card');
    for(var i=0;i<cards.length;i++){
      var c = cards[i];
      if(c.getAttribute('data-completed')==='1') continue;
      var created = parseInt(c.getAttribute('data-created')||'0',10)||0;
      var sec = Math.max(0, n-created);
      var t = c.getElementsByClassName('timer')[0];
      if(t) t.innerHTML = fmt(sec);
      var want = ageClass(sec,false);
      c.className = 'card '+want+(c.getAttribute('data-id')===selId?' sel':'');
    }
  }
  function bindReady(){
    var btns = document.getElementsByClassName('ready');
    for(var i=0;i<btns.length;i++){
      btns[i].onclick = function(){
        var id = this.getAttribute('data-id');
        this.disabled = true; this.innerHTML = '...';
        try{ window.scrollTo(0,0); }catch(e){}
        var x = new XMLHttpRequest();
        x.open('POST','/api/kds/ready',true);
        x.setRequestHeader('Content-Type','application/json');
        x.onreadystatechange = function(){ if(x.readyState===4){ poll(); } };
        x.send(JSON.stringify({id:id}));
      };
    }
  }
  function poll(){
    var x = new XMLHttpRequest();
    x.open('GET','/api/kds/data?t='+new Date().getTime(),true);
    x.onreadystatechange = function(){
      if(x.readyState===4 && x.status===200){
        try{ var d = JSON.parse(x.responseText); if(d && d.ok){ DATA = d; OFFSET = (d.now||0)-Math.floor(new Date().getTime()/1000); render(); } }catch(e){}
      }
    };
    x.send();
  }
  var tg = document.getElementById('tgComplete');
  function setTg(on){ if(!tg)return; tg.innerHTML = on ? 'Boton Listo: ON' : 'Boton Listo: OFF'; tg.className = on ? 'btn on' : 'btn'; }
  if(tg){
    setTg(completeOn());
    tg.onclick = function(){ var on=!completeOn(); try{ localStorage.setItem('kdsComplete', on?'1':'0'); }catch(e){} setTg(on); render(); };
  }
  var rf = document.getElementById('btnRefresh'); if(rf){ rf.onclick = function(){ poll(); }; }

  // ── Control por teclado: N° + Enter selecciona, P marca Listo ──────────
  // Overlay a pantalla completa con el número gigante.
  var npTimer=null;
  function npShow(num, sub, bg, fg){ var el=document.getElementById('numpad'); if(!el)return; document.getElementById('npNum').innerHTML=num; document.getElementById('npSub').innerHTML=sub||''; el.style.background=bg||'#fff'; el.style.color=fg||'#000'; el.className='numpad on'; }
  function npHide(){ if(npTimer){ clearTimeout(npTimer); npTimer=null; } var el=document.getElementById('numpad'); if(el) el.className='numpad'; }
  function npAuto(){ if(npTimer)clearTimeout(npTimer); npTimer=setTimeout(function(){ npHide(); }, 1800); }
  function orderColor(o){ var completed=!!o.completed; var sec=completed?Math.max(0,(o.done||0)-(o.created||0)):Math.max(0,nowSec()-(o.created||0)); var cls=ageClass(sec, true); var m={'a-gray':'#475569','a-yellow':'#f59e0b','a-red':'#f97316','a-redx':'#ef4444','a-green':'#22c55e'}; var bg=m[cls]||'#64748b'; var fg=(cls==='a-redx'||cls==='a-gray')?'#fff':'#0d1526'; return { bg:bg, fg:fg }; }
  function setHint(html){ var el=document.getElementById('keyhint'); if(!el)return; if(!html){ el.style.display='none'; el.innerHTML=''; } else { el.innerHTML=html; el.style.display='block'; } }
  function flash(msg){ setHint(msg); if(hintTimer)clearTimeout(hintTimer); hintTimer=setTimeout(function(){ if(!buf) setHint(''); },2000); }
  function allOrders(){ var a=[]; if(DATA.pend)a=a.concat(DATA.pend); if(DATA.comp)a=a.concat(DATA.comp); return a; }
  function findByNum(n){ var a=allOrders(); for(var i=0;i<a.length;i++){ if(a[i].n===n) return a[i]; } return null; }
  function applySel(){ var cs=document.getElementsByClassName('card'); for(var i=0;i<cs.length;i++){ var c=cs[i], on=(c.getAttribute('data-id')===selId); var has=(' '+c.className+' ').indexOf(' sel ')>=0; if(on&&!has)c.className+=' sel'; else if(!on&&has)c.className=c.className.replace(/\\s*\\bsel\\b/,''); } }
  function selectNum(n){ var o=findByNum(n); if(o){ selId=o.id; applySel(); var c=orderColor(o); npShow(''+n, esc(o.customer||''), c.bg, c.fg); npAuto(); var el=document.getElementById('card-'+o.id); if(el&&el.scrollIntoView){ try{ el.scrollIntoView(); }catch(e){} } } else { selId=null; applySel(); npShow(''+n, 'no está en pantalla', '#0d1526', '#fff'); npAuto(); } }
  function post(url,id){ try{ window.scrollTo(0,0); }catch(e){} var x=new XMLHttpRequest(); x.open('POST',url,true); x.setRequestHeader('Content-Type','application/json'); x.onreadystatechange=function(){ if(x.readyState===4){ poll(); } }; x.send(JSON.stringify({id:id})); }
  function markReadyId(id){ post('/api/kds/ready', id); }
  function markPreparingId(id){ post('/api/kds/unready', id); }
  function findSel(){ var a=allOrders(); for(var i=0;i<a.length;i++){ if(a[i].id===selId) return a[i]; } return null; }
  function pressP(){ npHide(); if(!selId){ flash('Escribe el N° del pedido y pulsa <b>Enter</b> primero'); return; } var o=findSel(); if(o&&!o.completed){ markReadyId(selId); flash('Pedido #'+(o.n||'')+' marcado Listo \\u2713'); } else { flash('Ese pedido ya estaba listo'); } selId=null; applySel(); }
  function pressC(){ npHide(); if(!selId){ flash('Escribe el N° del pedido y pulsa <b>Enter</b> primero'); return; } var o=findSel(); if(o&&o.completed){ markPreparingId(selId); flash('Pedido #'+(o.n||'')+' regresado a Pendientes \\u21A9'); } else { flash('Ese pedido ya está en Pendientes'); } selId=null; applySel(); }
  function killEvt(e){ if(e.preventDefault)e.preventDefault(); e.returnValue=false; return false; }
  function npType(){ if(npTimer){ clearTimeout(npTimer); npTimer=null; } if(buf){ npShow(''+buf, 'Pulsa Enter para seleccionar', '#fff', '#000'); } else { npHide(); } }
  document.onkeydown = function(e){
    e = e || window.event;
    var src = e.target || e.srcElement; var tag = src ? (src.tagName||'') : '';
    if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT') return;
    if(e.ctrlKey||e.metaKey||e.altKey) return;
    var k = e.keyCode || e.which; var key = e.key || '';
    if(k>=48&&k<=57){ buf=(buf+(k-48)).substring(0,6); npType(); return killEvt(e); }
    if(k>=96&&k<=105){ buf=(buf+(k-96)).substring(0,6); npType(); return killEvt(e); }
    if(k===8){ if(buf){ buf=buf.substring(0,buf.length-1); npType(); return killEvt(e); } return; }
    if(k===27){ buf=''; selId=null; applySel(); npHide(); return; }
    if(k===13){ if(buf){ var n=parseInt(buf,10); buf=''; selectNum(n); } else if(selId){ pressP(); } return killEvt(e); }
    // Completar (Listo): C, o "-" (pad numérico o teclado principal).
    if(k===67 || key==='-' || (!key && (k===189||k===173||k===109))){ pressP(); return killEvt(e); }
    // Devolver a Pendientes: P, o "/" (pad numérico o teclado principal).
    if(k===80 || key==='/' || (!key && (k===191||k===111))){ pressC(); return killEvt(e); }
  };

  render(); tick();
  setInterval(tick, 1000);
  setInterval(poll, 4000);
  setInterval(function(){ location.reload(); }, 15*60*1000); // limpieza en equipos débiles
})();
`;

export function kdsPage(data: { pend: KdsOrderLite[]; comp: KdsOrderLite[]; now: number }, storeName: string): string {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>KDS Cocina</title><style>${CSS}</style></head>
<body>
  <div class="topbar cf">
    <span class="t">KDS Cocina</span>
    <span class="khelp">⌨️ N° + Enter · Listo: C Enter − · Pendientes: P /</span>
    <span class="r">
      <span class="btn" id="tgComplete">Boton Listo: OFF</span>
      <span class="btn" id="btnRefresh">↻ Actualizar</span>
    </span>
  </div>
  <div class="keyhint" id="keyhint"></div>
  <div class="numpad" id="numpad"><div class="cell"><div class="np-num" id="npNum"></div><div class="np-sub" id="npSub"></div></div></div>
  <div class="wrap">
    <h2 class="sect-title">📌 Pendientes <span class="count" id="cntPend">0</span></h2>
    <div class="grid" id="gridPend"></div>
    <div class="hard-sep"></div>
    <h2 class="sect-title">✅ Completados <span class="count" id="cntComp">0</span></h2>
    <div class="grid" id="gridComp"></div>
  </div>
  <script>window.__KDS_DATA = ${json};</script>
  <script>${JS}</script>
</body></html>`;
}

export function pairPage(error?: string): string {
  const err = error ? `<div class="err">${escapeHtml(error)}</div>` : "";
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Vincular KDS · QuieroComer</title>
<style>
  *{ box-sizing:border-box; }
  html,body{ margin:0; height:100%; background:#A8DEEF; font-family:-apple-system,system-ui,Segoe UI,Roboto,Arial,sans-serif; }
  .wrap{ text-align:center; padding-top:9%; }
  .genie{ font-size:52px; line-height:1; margin-bottom:10px; }
  .box{ display:inline-block; width:360px; max-width:88%; text-align:center; background:#fff; border:1px solid rgba(244,166,35,.6); border-radius:14px; padding:28px 24px; box-shadow:0 12px 40px rgba(100,60,10,.15); }
  .brand{ font-size:27px; font-weight:600; color:#1a1a1a; margin:0 0 2px; }
  .brand span{ color:#F4A623; }
  .sub{ font-size:11px; letter-spacing:2px; text-transform:uppercase; color:#8a7550; margin:0 0 18px; }
  .box p{ color:#51607a; font-size:14px; margin:0 0 16px; line-height:1.5; }
  .box input{ width:100%; font-size:26px; letter-spacing:5px; text-align:center; text-transform:uppercase; padding:13px; border:1px solid #e0d5c3; border-radius:10px; margin-bottom:12px; color:#1a1a1a; outline:none; }
  .box button{ width:100%; padding:14px; border:0; border-radius:10px; background:#F4A623; color:#1a1a1a; font-size:17px; font-weight:800; cursor:pointer; }
  .err{ background:#FEF2F2; border:1px solid #FECACA; color:#dc2626; border-radius:8px; padding:9px 12px; font-size:13px; font-weight:700; margin:0 0 12px; }
</style></head>
<body>
  <div class="wrap">
    <div class="genie">🧞</div>
    <form class="box" method="post" action="/api/kds/pair">
      <h1 class="brand">Quiero<span>Comer</span></h1>
      <div class="sub">KDS · Vincular pantalla</div>
      ${err}
      <p>Escribe el código que aparece en el panel (Centro de pedidos → Vincular tablet).</p>
      <input name="code" autocomplete="off" placeholder="CÓDIGO" maxlength="12">
      <button type="submit">Vincular</button>
    </form>
  </div>
</body></html>`;
}
