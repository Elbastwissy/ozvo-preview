/* OZVO pages. One document, each page is a view named in the address.
   A tap turns the page; going back returns to the place it was left; the menu follows the finger. */
(function(){
  var D=document, W=window, root=D.documentElement;
  var calm=matchMedia('(prefers-reduced-motion: reduce)').matches;
  var views=[].slice.call(D.querySelectorAll('.view')), ids=views.map(function(v){return v.id;});
  /* the hash names a view, not an element: no native jump to an anchor */
  views.forEach(function(v){v.setAttribute('data-view',v.id);v.id='view-'+v.id;});
  var ALIAS={house:'firm',correspondence:'contact',verify:'contact',questions:'legal',notices:'legal'};
  function name(){ var h=(location.hash||'#home').slice(1); h=ALIAS[h]||h; return ids.indexOf(h)<0?'home':h; }
  function view(h){ return views[ids.indexOf(h)]; }

  /* Safari shows :active only when something listens for touches */
  D.addEventListener('touchstart',function(){},{passive:true});

  /* header: the shade follows the first 56 px of scroll; reading down hides it, one move up brings it back */
  var hd=D.querySelector('.hd'), lastY=0, turnY=0, hf=0, up=false, sh=-1, moved=false;
  function header(){
    hf=0; var y=Math.max(0,scrollY), v=Math.round(Math.min(1,y/56)*25)/25;
    if(v!==sh){ sh=v; hd.style.setProperty('--sh',v); }
    if((y>24)!==moved){ moved=y>24; root.classList.toggle('moved',moved); }
    if((y>lastY)!==(lastY>turnY)) turnY=lastY;
    var u=up; if(y<90) u=false; else if(y-turnY>24) u=true; else if(turnY-y>24) u=false;
    if(open) u=false; if(u!==up){ up=u; hd.classList.toggle('up',u); }
    lastY=y;
  }
  hd.addEventListener('focusin',function(){ up=false; hd.classList.remove('up'); });

  /* places: each step in the history remembers where the reader was */
  var place={}, cur=null;
  try{ place=JSON.parse(sessionStorage.getItem('ozvo')||'{}'); }catch(e){}
  if('scrollRestoration' in history) history.scrollRestoration='manual';
  function key(){ return history.state&&history.state.k; }
  function keep(){ try{ sessionStorage.setItem('ozvo',JSON.stringify(place)); }catch(e){} }
  W.addEventListener('scroll',function(){ if(cur&&cur===key()) place[cur]=scrollY; if(!hf) hf=requestAnimationFrame(header); },{passive:true});
  W.addEventListener('pagehide',keep);

  /* the picture of the next page is fetched before it is needed, so a page never opens half empty */
  function ready(h){
    var i=view(h)&&view(h).querySelector('.ph img'); if(!i) return Promise.resolve();
    i.loading='eager'; return i.decode?i.decode().catch(function(){}):Promise.resolve();
  }
  ['pointerdown','mouseover','focusin'].forEach(function(t){ D.addEventListener(t,function(e){ var a=e.target.closest&&e.target.closest('a[href^="#"]'); if(a) ready(a.getAttribute('href').slice(1)); },{passive:true}); });
  var save=navigator.connection&&navigator.connection.saveData;
  if(!save) W.addEventListener('load',function(){ setTimeout(function(){ ['firm','desk','standards'].reduce(function(p,h){ return p.then(function(){ return ready(h); }); },Promise.resolve()); },3500); });

  var sheet=D.getElementById('sheet'), btn=D.getElementById('menu-btn'), open=false;
  function setMenu(o){
    if(o===open) return; open=o; sheet.style.transform='';
    sheet.classList.toggle('open',o); root.classList.toggle('menu',o); btn.setAttribute('aria-expanded',o?'true':'false');
    btn.firstElementChild.textContent=o?btn.getAttribute('data-close'):btn.getAttribute('data-open');
    D.getElementById('main').inert=o;
    if(o) sheet.style.touchAction=sheet.scrollHeight>sheet.clientHeight+1?'auto':'';
    header();
  }
  btn.addEventListener('click',function(){ setMenu(!open); });
  D.addEventListener('keydown',function(ev){ if(ev.key==='Escape'&&open){ setMenu(false); btn.focus(); } });
  W.addEventListener('resize',function(){ if(open&&innerWidth>=900) setMenu(false); });
  /* push the menu up to close it: it follows the finger and lets go with a flick or past a fifth of the way */
  (function(){
    var t=null;
    sheet.addEventListener('touchstart',function(e){ if(!open||e.touches.length>1||sheet.style.touchAction==='auto') return; t={y:e.touches[0].clientY,at:e.timeStamp,d:0}; },{passive:true});
    sheet.addEventListener('touchmove',function(e){
      if(!t) return; t.d=e.touches[0].clientY-t.y; if(Math.abs(t.d)<6) return;
      sheet.classList.add('drag'); sheet.style.transform='translateY('+(t.d<0?t.d:t.d*.12)+'px)'; if(e.cancelable) e.preventDefault();
    },{passive:false});
    function end(e){ if(!t) return; var d=t.d,v=d/Math.max(1,e.timeStamp-t.at); t=null; sheet.classList.remove('drag'); if(d<-sheet.clientHeight*.2||(d<-24&&v<-.5)) setMenu(false); else sheet.style.transform=''; }
    sheet.addEventListener('touchend',end); sheet.addEventListener('touchcancel',end);
  })();

  var n=0, job=0;
  function paint(h,y,turn){
    var nav=h.split('-')[0];
    views.forEach(function(v){ v.classList.remove('turn'); v.classList.toggle('on',v.getAttribute('data-view')===h); });
    [].forEach.call(D.querySelectorAll('[data-go]'),function(a){
      if(a.getAttribute('data-go')===nav) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current');
    });
    var on=D.querySelector('.view.on h1'), t=on&&h!=='home'?on.textContent.trim():'';
    D.title=t?t+' | OZVO':'OZVO | Proprietary trading in digital assets';
    setMenu(false); cur=key();
    W.scrollTo(0,y); lastY=turnY=y; up=false; hd.classList.remove('up'); header();
    if(turn){ if(!calm) view(h).classList.add('turn'); on.setAttribute('tabindex','-1'); on.focus({preventScroll:true}); }
    W.dispatchEvent(new Event('ozvo:view'));
  }
  function show(first){
    var h=name(), k=key(), back=!!k, me=++job;
    if(!back){ k=Date.now().toString(36)+(n++); try{ history.replaceState({k:k},''); }catch(e){} }
    if(first===true) return paint(h,back?place[k]||0:0,false);
    /* wait a moment for the picture, never long */
    Promise.race([ready(h),new Promise(function(r){ setTimeout(r,280); })]).then(function(){ if(me===job) paint(h,back?place[k]||0:0,!back); });
  }
  W.addEventListener('hashchange',show);
  D.addEventListener('click',function(e){
    var a=e.target.closest&&e.target.closest('a[href^="#"]'); if(!a) return;
    var h=a.getAttribute('href').slice(1);
    if(h==='main'){ e.preventDefault(); var m=D.getElementById('main'); m.setAttribute('tabindex','-1'); m.focus(); return; }
    /* a link to the page you are on takes you to its top */
    if((ALIAS[h]||h)===name()){ e.preventDefault(); setMenu(false); W.scrollTo({top:0,behavior:calm?'auto':'smooth'}); }
  });
  show(true);

  [].forEach.call(D.querySelectorAll('[data-copy]'),function(b){
    var back; b.addEventListener('click',function(){
      var t=b.getAttribute('data-copy');
      var lab=b.querySelector('.cp-t'), use=b.querySelector('use');
      function set(ok){ lab.textContent=ok?'Copied':'Copy'; use.setAttribute('href',ok?'#i-ok':'#i-copy'); b.classList.toggle('ok',ok); }
      function done(ok){ set(ok); clearTimeout(back); back=setTimeout(function(){ set(false); },1800); }
      function old(){ var i=D.createElement('textarea'); i.value=t; i.setAttribute('readonly',''); i.style.cssText='position:fixed;top:0;opacity:0;font-size:16px'; D.body.appendChild(i); i.select(); var ok=false; try{ ok=D.execCommand('copy'); }catch(e){} i.remove(); done(ok); }
      if(navigator.clipboard&&W.isSecureContext) navigator.clipboard.writeText(t).then(function(){ done(true); },old); else old();
    });
  });

  /* Verify: checks the domain of an address or website, in the page only. Nothing is sent anywhere. */
  var f=document.getElementById('vf');
  if(f){
    var q=document.getElementById('vq'), out=document.getElementById('vres'), tpl=document.getElementById('vmsg');
    function msg(k){ var s=tpl.content.querySelector('[data-k="'+k+'"]'); out.innerHTML=s?s.innerHTML:''; out.setAttribute('data-k',k); }
    function host(v){
      v=(v||'').trim().toLowerCase(); if(!v) return '';
      if(v.indexOf('@')>-1) v=v.slice(v.lastIndexOf('@')+1);
      v=v.replace(/^[a-z]+:\/\//,'').split(/[\/?#:\s]/)[0].replace(/^www\./,'').replace(/\.+$/,'');
      return v;
    }
    q.addEventListener('input',function(){ if(out.textContent){ out.textContent=''; out.removeAttribute('data-k'); } });
    f.addEventListener('submit',function(ev){
      ev.preventDefault();
      var h=host(q.value);
      if(!h) return msg('empty');
      if(h==='ozvo.io'||/\.ozvo\.io$/.test(h)) return msg('ok');
      var n=h.replace(/0/g,'o').replace(/2/g,'z').replace(/[^a-z.]/g,'');
      if(/o.?z.?v.?o/.test(n)||/ozvo/.test(n)) return msg('look');
      msg('no');
    });
  }
})();
