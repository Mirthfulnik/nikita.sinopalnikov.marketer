/* Аналитика сайта: согласие на cookie, счётчики и целевые действия. Один файл на все страницы.
   Русские страницы — Яндекс Метрика, английская и грузинская версии — Google Analytics 4.
   Счётчики загружаются только на основном домене и только после «Принять».
   Проверка: откройте страницу с ?ns_debug=1 — события пишутся в консоль; список всегда в window.nsTrackLog.
   Описание событий — в файле «События аналитики.md». */

/* ===== Настройки ===== */
var NS_YM_ID=115048871;   // номер счётчика Яндекс Метрики
var NS_GA_ID='G-VGMPL7TDBT';   // идентификатор Google Analytics 4
/* ===================== */

window.nsConsent=window.nsConsent||(function(){
  // согласия раздельные: русская версия — Яндекс Метрика, английская и грузинская — Google Analytics
  var subs=[];
  function ru(){var h=document.documentElement;return (h.getAttribute('data-pl')||h.lang||'ru')==='ru'}
  function key(){return ru()?'pf-consent-ym':'pf-consent-ga'}
  function get(){try{return localStorage.getItem(key())}catch(e){return null}}
  function clear(){var re=ru()?/^_ym/:/^(_ga|_gid|_gat)/;document.cookie.split(';').forEach(function(c){var n=c.split('=')[0].trim();if(!re.test(n))return;var h=location.hostname;['',h,'.'+h,'.'+h.replace(/^www\./,'')].forEach(function(d){document.cookie=n+'=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'+(d?'; domain='+d:'')})})}
  function set(v){try{localStorage.setItem(key(),v);localStorage.removeItem('pf-consent')}catch(e){}if(v==='no')clear();subs.forEach(function(f){f(v)})}
  return {get:get,set:set,on:function(f){subs.push(f)}};
})();

(function(){
  var HOST='nikita-sinopalnikov-marketer.ru', html=document.documentElement;
  var on=location.hostname.replace(/^www\./,'')===HOST, dbg=/[?&]ns_debug=1/.test(location.search);
  var gaOn=false, ymOn=false, ready=false, queue=[];
  var $=function(id){ return document.getElementById(id); };
  window.nsTrackLog=[];

  function lang(){ return html.getAttribute('data-pl')||html.lang||'ru'; }
  var PAGE=/^\/charts\//.test(location.pathname)?'charts':/^\/isrc\//.test(location.pathname)?'isrc':/^\/legal\//.test(location.pathname)?'legal':'';
  // на главной три раздела в одном документе: home, business, artists
  function section(){
    if(PAGE) return PAGE;
    if(location.hash==='#artists') return 'artists';
    var b=$('v-biz'); return location.hash==='#business'||(b&&!b.hidden)?'business':'home';
  }

  /* ---------- счётчики ---------- */
  function gaPage(){
    if(!gaOn||lang()==='ru') return; var s=section();
    gtag('event','page_view',{page_location:location.origin+location.pathname+(s==='business'||s==='artists'?s:''),page_title:document.title,language:lang()});
  }
  function loadGA(){
    if(gaOn||!NS_GA_ID) return; gaOn=true;
    var s=document.createElement('script'); s.async=true; s.src='https://www.googletagmanager.com/gtag/js?id='+NS_GA_ID; document.head.appendChild(s);
    window.dataLayer=window.dataLayer||[]; window.gtag=function(){dataLayer.push(arguments)};
    gtag('js',new Date()); gtag('config',NS_GA_ID,{send_page_view:false}); gaPage();
  }
  function loadYM(){
    if(ymOn||!NS_YM_ID) return; ymOn=true;
    window.ym=window.ym||function(){(ym.a=ym.a||[]).push(arguments)}; ym.l=1*new Date();
    var s=document.createElement('script'); s.async=true; s.src='https://mc.yandex.ru/metrika/tag.js?id='+NS_YM_ID; document.head.appendChild(s);
    ym(NS_YM_ID,'init',{clickmap:true,trackLinks:true,accurateTrackBounce:true,webvisor:true,trackHash:true,referrer:document.referrer,url:location.href});
  }
  function activate(){ if(!on||nsConsent.get()!=='yes') return; if(lang()==='ru') loadYM(); else loadGA(); }

  function send(name,p){
    if(lang()==='ru'){ if(ymOn) ym(NS_YM_ID,'reachGoal',name,p); }
    else if(gaOn) gtag('event',name,p);
  }
  function track(name,p){
    p=p||{}; p.section=p.section||section();
    for(var k in p) if(p[k]===''||p[k]==null) delete p[k];
    nsTrackLog.push([name,p]); if(dbg) console.log('[track]',name,p);
    if(ready) send(name,p); else queue.push([name,p]);
  }
  window.nsTrack=track;

  /* ---------- уведомление о cookie ---------- */
  var css=document.createElement('style');
  css.textContent='.ckb{position:fixed;z-index:60;left:max(24px,env(safe-area-inset-left,0px));bottom:max(24px,env(safe-area-inset-bottom,0px));width:min(380px,calc(100% - 48px));background:#0B0B0C;color:#fff;border-radius:20px;padding:16px 18px;box-shadow:0 14px 40px rgba(0,0,0,.28);font:14px/1.5 var(--f-body);display:flex;flex-direction:column;gap:12px;opacity:0;transform:translateY(18px) scale(.98);transform-origin:left bottom;transition:opacity .6s ease,transform .7s cubic-bezier(.22,.8,.24,1)}'+
    '.ckb.show{opacity:1;transform:none}'+
    '@media (max-width:1180px){.ckb.nav{bottom:calc(max(16px,env(safe-area-inset-bottom,0px)) + 64px)}}'+
    '@media (max-width:560px){.ckb{left:12px;width:calc(100% - 24px)}.ckb:not(.nav){bottom:max(12px,env(safe-area-inset-bottom,0px))}}'+
    '.ckb[hidden]{display:none}.ckb p{margin:0}'+
    '.ckb a{color:#fff;text-decoration:underline;text-decoration-color:var(--orange);text-underline-offset:3px}.ckb a:hover{color:var(--orange)}'+
    '.ckb-b{display:flex;gap:8px}.ckb button{flex:1;height:44px;border-radius:999px;font:600 15px/1 var(--f-body);cursor:pointer}'+
    '.ckb-y{background:var(--orange);color:#0B0B0C;border:0}.ckb-n{background:transparent;color:#fff;border:1px solid rgba(255,255,255,.45)}.ckb-n:hover{border-color:#fff}'+
    '.ckb button:focus-visible,.ckb a:focus-visible{outline:3px solid var(--orange);outline-offset:2px}'+
    '@media (prefers-reduced-motion:reduce){.ckb{transform:none;transition:opacity .3s ease}}';
  document.head.appendChild(css);
  var ckb=$('ckb'), ckT=null;   // на главной разметка уже в HTML (с переводами), на чартах и ISRC создаём сами
  if(!ckb&&PAGE!=='legal'){
    ckb=document.createElement('div'); ckb.className='ckb'; ckb.id='ckb'; ckb.hidden=true;
    ckb.setAttribute('role','region'); ckb.setAttribute('aria-label','Cookie');
    ckb.innerHTML='<p>Сайт использует cookie, чтобы понимать, какие разделы интересны посетителям. Нажимая «Принять», вы даёте <a href="/legal/consent/" target="_blank" rel="noopener">согласие на обработку персональных данных</a> на условиях <a href="/legal/privacy/" target="_blank" rel="noopener">Политики конфиденциальности</a>.</p>'+
      '<div class="ckb-b"><button type="button" class="ckb-y" data-ck="yes">Принять</button><button type="button" class="ckb-n" data-ck="no">Отказаться</button></div>';
    document.body.appendChild(ckb);
  }
  if(ckb&&$('fnav')) ckb.classList.add('nav');
  function showBanner(v){
    if(!ckb) return; clearTimeout(ckT);
    if(v){ ckb.hidden=false; void ckb.offsetWidth; ckT=setTimeout(function(){ ckb.classList.add('show'); },30); }
    else { ckb.classList.remove('show'); ckT=setTimeout(function(){ ckb.hidden=true; },650); }
  }
  nsConsent.on(function(v){ showBanner(false); if(v==='yes') activate(); else if(gaOn||ymOn) setTimeout(function(){ location.reload(); },650); });
  if(nsConsent.get()==null) ckT=setTimeout(function(){ showBanner(true); },1200);
  // события первых миллисекунд ждут в очереди, пока страница определит язык и подключится счётчик
  setTimeout(function(){ activate(); ready=true; queue.forEach(function(q){ send(q[0],q[1]); }); queue=[]; },60);

  /* ---------- разделы главной и просмотр кейсов ---------- */
  var lastSec='';
  function onSection(first){
    var s=section(); watchCases(); if(s===lastSec) return; lastSec=s;
    if(!first) gaPage();
    if(s==='business'||s==='artists') track('section_view',{section:s});
  }
  if(!PAGE){ window.addEventListener('hashchange',function(){ setTimeout(onSection,50); }); setTimeout(function(){ onSection(true); },80); }

  // кейс считается просмотренным, если пробыл в центре экрана 2 секунды
  var cio=null, seen=[];
  function watchCases(){
    if(!('IntersectionObserver' in window)) return;
    if(!cio) cio=new IntersectionObserver(function(es){ es.forEach(function(e){
      var el=e.target; clearTimeout(el.__ns);
      if(e.isIntersecting) el.__ns=setTimeout(function(){ cio.unobserve(el); track('case_view',{project:txt(el.querySelector('h2,h3'))}); },2000);
    }); },{rootMargin:'-45% 0px -45% 0px'});
    var va=$('v-art'), list=[].slice.call(document.querySelectorAll('.proj')).concat(va&&va.shadowRoot?[].slice.call(va.shadowRoot.querySelectorAll('.proj')):[]);
    list.forEach(function(el){ if(seen.indexOf(el)<0){ seen.push(el); cio.observe(el); } });
  }

  /* ---------- нажатия ---------- */
  function txt(el){ return el?(el.textContent||'').replace(/[↓↗→←]/g,'').replace(/\s+/g,' ').trim().slice(0,100):''; }
  function capOf(el){ var t=el.closest('.tile,.drum-item,li,figure'); var b=t&&t.querySelector('.cap b,b,figcaption'); return txt(b)||txt(t); }
  function projOf(el){ var p=el.closest('.proj,section,article'); return p?txt(p.querySelector('h2,h3')):''; }
  // какой чарт открыт: данные лежат в самой странице
  var CH={}; if(PAGE==='charts') try{ var sd=JSON.parse($('seed').textContent); CH={platform:sd.platform,country:sd.country}; }catch(e){}
  function chart(p){ p=p||{}; p.platform=CH.platform; p.country=CH.country; return p; }
  function slug(path){ return path.replace(/^\/charts\/|\/$/g,'')||'overview'; }

  function link(el){
    var raw=el.getAttribute('href'), host=el.hostname.replace(/^www\./,''), path=el.pathname;
    if(/^mailto:/.test(raw)) return track('contact_email');
    if(/^https?:\/\/t\.me\/nikitasinopalnikov/i.test(el.href)) return track('contact_telegram',{place:el.id==='fnav-c'?'floating_button':'link'});
    if(el.classList.contains('play')) return track('music_play',{track:capOf(el),url:el.href});
    if(el.hasAttribute('data-lang')){ if(el.getAttribute('aria-current')!=='page') track('lang_switch',{lang:el.getAttribute('data-lang')}); return; }
    if(raw==='#mega-how') return track('chart_method_open',chart());
    if(raw.charAt(0)==='#'){
      if(el.classList.contains('stat')) return track('stat_click',{to:raw.slice(1)});
      if(raw==='#'||raw==='#business'||raw==='#artists') track('nav_click',{to:raw==='#'?'home':raw.slice(1),place:el.closest('.fnav')?'floating_button':'page'});
      return;
    }
    if(!/^https?:/.test(el.href)) return;
    if(host!==location.hostname.replace(/^www\./,'')&&host!==HOST){
      if(PAGE==='isrc'&&el.closest('.lnk')) return track('isrc_open_service',{service:/spotify/.test(host)?'spotify':/deezer/.test(host)?'deezer':host});
      return track('outbound_click',{label:txt(el)||el.getAttribute('aria-label'),url:el.href,project:PAGE?'':projOf(el)});
    }
    if(/^\/legal\//.test(path)) return;
    if(/^\/charts\//.test(path)){
      if(PAGE==='charts'){ if(path!==location.pathname) track('chart_select',{chart:slug(path),place:el.closest('#chips')?'buttons':el.closest('.hs')?'cards':el.classList.contains('allch')?'back':'list'}); return; }
      return track('tool_open',{tool:'charts',place:el.classList.contains('t5go')?'top5':'footer'});
    }
    if(/^\/isrc\//.test(path)){ if(PAGE!=='isrc') track('tool_open',{tool:'isrc',place:'footer'}); return; }
    if(PAGE&&/^\/(en\/|ka\/)?$/.test(path)) track('portfolio_open',{place:el.closest('footer')?'footer':'header'});
  }

  var drumSent=false;
  function click(el){   // true — действие найдено, дальше вверх по дереву не идём
    var tag=el.tagName;
    if(el.hasAttribute('data-ck')){ nsConsent.set(el.getAttribute('data-ck')); return true; }
    if(el.hasAttribute('data-cookie-settings')){ showBanner(true); var y=ckb&&ckb.querySelector('.ckb-y'); if(y) y.focus(); return true; }
    if(tag==='A'&&el.getAttribute('href')){ link(el); return true; }
    if(tag==='SUMMARY'){
      var d=el.parentNode; if(d.open&&!d.classList.contains('closing')) return true;   // закрытие не считаем
      if(d.id==='mega-how') track('chart_method_open',chart());
      else if(PAGE) track('faq_open',{question:txt(el)});
      else track('case_details_open',{project:projOf(el)});
      return true;
    }
    if(el.hasAttribute('data-zoom')){ track('cover_zoom',{track:capOf(el)}); return true; }
    if(tag!=='BUTTON') return false;
    if(el.hasAttribute('data-lang')){ setTimeout(activate,30); return true; }
    if(el.hasAttribute('data-f')) track('case_filter',{filter:el.getAttribute('data-f')});
    else if(el.classList.contains('nb')){ if(el.getAttribute('aria-expanded')!=='true') track('compare_open',{card:txt((el.closest('.card')||el).querySelector('h4')),project:projOf(el.closest('.proj')||el)}); }
    else if(el.hasAttribute('data-drum')){ if(!drumSent){ drumSent=true; track('drum_interact',{how:'arrows'}); } }
    else if(el.classList.contains('rbtn')){ if(el.getAttribute('aria-expanded')!=='true') track('chart_track_open',chart({position:+txt(el.querySelector('.num')),track:txt(el.querySelector('.ti b')),artist:txt(el.querySelector('.ti span'))})); }
    else if(el.classList.contains('copy')) track('isrc_copy');
    return true;
  }
  document.addEventListener('click',function(e){
    var path=e.composedPath?e.composedPath():[e.target];
    for(var i=0;i<path.length;i++){ var el=path[i]; if(el&&el.nodeType===1&&click(el)) return; }
  },true);
  document.addEventListener('change',function(e){
    if(e.target.id==='fCountry'&&e.target.value) track('chart_region_select',{chart:slug(e.target.value),region:txt(e.target.options[e.target.selectedIndex])});
  },true);
  document.addEventListener('pointerdown',function(e){
    if(drumSent) return; var path=e.composedPath?e.composedPath():[];
    for(var i=0;i<path.length;i++){ var el=path[i]; if(el&&el.classList&&el.classList.contains('drum')){ drumSent=true; track('drum_interact',{how:'drag'}); return; } }
  },true);

  /* ---------- глубина прокрутки ---------- */
  var depth={};
  window.addEventListener('scroll',function(){
    var max=html.scrollHeight-innerHeight; if(max<200||PAGE==='legal') return;
    var r=scrollY/max*100, sec=section();
    [50,90].forEach(function(q){ var k=sec+q; if(r>=q&&!depth[k]){ depth[k]=1; track('scroll_'+q); } });
  },{passive:true});
})();
