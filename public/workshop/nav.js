/* Workshop session navigation, shared by every session page.
   Load it with one line before </body>:  <script src="/workshop/nav.js" defer></script>
   It adds, at the foot of the page: previous / next tab (if the page has #tabs) and
   previous / next session (from the list below), and puts an arrow on the "All sessions" link.
   It also adds a three-line menu button at the top left that opens the full two-day plan (PLAN, further below).
   To add a session page, add it to S in workshop order. */
(function(){
  var S=[
    ['/workshop/s1-opening.html','Opening'],
    ['/workshop/s2-dpdp.html','Consent and Data Protection in the Urban MIS'],
    ['/workshop/s3-instances.html','One instance or several'],
    ['/workshop/s4-listing.html','Listing structure: from the settlement to the person'],
    ['/workshop/s5-questionnaires.html','Standard questionnaires'],
    ['/workshop/s6-translation.html','Translation'],
    ['/workshop/d1-summary.html','Day 1 summary and decisions'],
    ['/workshop/s7-tasklist.html','Task list design'],
    ['/workshop/s10-support.html','Changes and support']
  ];
  /* the shared plain style; pages should link it in <head>, this is a fallback */
  if(!document.querySelector('link[href="/workshop/workshop.css"]')){var ln=document.createElement('link');ln.rel='stylesheet';ln.href='/workshop/workshop.css';document.head.appendChild(ln)}
  var here=location.pathname.replace(/\/+$/,''), at=-1;
  S.forEach(function(s,k){ if(s[0]===here) at=k });

  var css=document.createElement('style');
  css.textContent='.pnav{display:flex;flex-direction:column;gap:10px;margin-top:28px;padding-top:14px;border-top:1px solid var(--line,#d7dbe6)}'+
    '.pnav .row2{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}'+
    '.pnav a{font-weight:600;text-decoration:none;color:var(--navy,#1240e0)}.pnav a:hover{text-decoration:underline}'+
    '.pnav .tabn a{padding:8px 14px;border-radius:8px;border:1px solid var(--line,#d7dbe6);background:var(--surface,#fff)}'+
    '.pnav .sesn{font-size:.86rem}.pnav .sesn a{color:var(--muted,#5b6275)}';
  document.head.appendChild(css);

  var back=document.querySelector('a.back');
  if(back&&back.textContent.indexOf('←')<0) back.textContent='← '+back.textContent.trim();

  var nav=document.getElementById('pnav');
  if(!nav){
    nav=document.createElement('nav'); nav.id='pnav'; nav.className='pnav'; nav.setAttribute('aria-label','Page navigation');
    /* at the foot of the content: <main> on the plain pages, the last .wrap on session pages */
    (document.querySelector('main')||[].slice.call(document.querySelectorAll('.wrap')).pop()||document.body).appendChild(nav);
  }
  var tabs=[].slice.call(document.querySelectorAll('#tabs a')).map(function(a){return [a.getAttribute('href').slice(1),a.textContent]});
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function link(s,before,after){return s?'<a href="'+s[0]+'">'+before+esc(s[1])+after+'</a>':'<span></span>'}
  function draw(){
    var h='';
    if(tabs.length){
      var cur=(location.hash||'').slice(1), i=0;
      tabs.forEach(function(t,k){ if(t[0]===cur) i=k });
      h+='<div class="row2 tabn">'+link(tabs[i-1]&&['#'+tabs[i-1][0],tabs[i-1][1]],'← ','')+link(tabs[i+1]&&['#'+tabs[i+1][0],tabs[i+1][1]],'',' →')+'</div>';
    }
    h+='<div class="row2 sesn">'+link(at>0?S[at-1]:null,'← ','')+'<a href="/workshop/">All sessions</a>'+link(at>=0&&at<S.length-1?S[at+1]:null,'',' →')+'</div>';
    nav.innerHTML=h;
  }
  window.addEventListener('hashchange',draw); draw();

  /* ---- Session menu: a three-line button at the top left opens the full two-day plan in a left panel.
     The page that is open is highlighted. When a session gets its own page, change its link here too. ---- */
  var PLAN=[
    ['Day 1 · Thursday 3 December'],
    ['/workshop/s1-opening.html','S1','09:30','Opening'],
    ['/workshop/s2-dpdp.html','S2','10:00','Consent and Data Protection in the Urban MIS'],
    ['/workshop/s3-instances.html','S3','11:15','One instance or several'],
    ['/workshop/s4-listing.html','S4','13:30','Listing structure: from the settlement to the person'],
    ['/workshop/s5-questionnaires.html','S5','14:30','Standard questionnaires'],
    ['/workshop/s6-translation.html','S6','16:00','Translation'],
    ['/workshop/d1-summary.html','','16:45','Day 1 summary and decisions'],
    ['Day 2 · Friday 4 December'],
    ['/workshop/session.html#d2','','09:30','Recap of Day 1 decisions'],
    ['/workshop/s7-tasklist.html','S7','09:45','Task list design'],
    ['/workshop/session.html#s8','S8','11:15','Status changes, allowed days, dashboards and reports'],
    ['/workshop/session.html#s9','S9','12:30','Offline use'],
    ['/workshop/s10-support.html','S10–11','13:45','Changes and support: customisation control, and support and coordination'],
    ['/workshop/session.html#s12','S12','16:00','Domain name'],
    ['/workshop/session.html#close','','16:30','Closing']
  ];
  var mcss=document.createElement('style');
  mcss.textContent='.wsmenu-b{flex:none;display:inline-flex;flex-direction:column;justify-content:center;gap:4px;width:38px;height:38px;padding:0 9px;margin-right:10px;border:1px solid currentColor;border-radius:8px;background:transparent;color:inherit;cursor:pointer;vertical-align:middle;opacity:.9}'+
    '.wsmenu-b i{display:block;height:2px;border-radius:2px;background:currentColor}'+
    '.wsmenu-b:focus-visible,.wsmenu a:focus-visible,.wsmenu-x:focus-visible{outline:2px solid var(--navy,#1240e0);outline-offset:2px}'+
    '.wsmenu-o{position:fixed;inset:0;z-index:998;background:rgba(0,0,0,.45)}'+
    '.wsmenu{position:fixed;top:0;bottom:0;left:0;z-index:999;width:min(330px,88vw);overflow-y:auto;background:var(--surface,var(--bg,#fff));color:var(--ink,#0d1020);border-right:1px solid var(--line,var(--rule,#d7dbe6));padding:16px 14px 28px;box-shadow:4px 0 24px rgba(0,0,0,.18);font-size:15px;line-height:1.4;text-align:left}'+
    '.wsmenu-h{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px}'+
    '.wsmenu-h b{font-weight:600;font-size:17px}'+
    '.wsmenu-x{font:inherit;font-size:13px;font-weight:600;padding:6px 10px;border-radius:8px;border:1px solid var(--line,var(--rule,#d7dbe6));background:transparent;color:inherit;cursor:pointer}'+
    '.wsmenu p{margin:16px 6px 6px;font-size:11px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--muted,var(--mute,#5b6275))}'+
    '.wsmenu a{display:grid;grid-template-columns:44px 1fr;gap:2px 8px;padding:9px 8px;border-radius:8px;border-left:3px solid transparent;color:inherit;text-decoration:none}'+
    '.wsmenu a:hover{background:var(--teal-soft,var(--pale,#eef2ff))}'+
    '.wsmenu a small{font-size:12px;color:var(--muted,var(--mute,#5b6275));font-variant-numeric:tabular-nums;padding-top:2px}'+
    '.wsmenu a span{min-width:0}.wsmenu a em{font-style:normal;font-weight:600;color:var(--navy,var(--cobt,#1240e0));margin-right:6px}'+
    '.wsmenu a[aria-current="page"]{background:var(--teal-soft,var(--pale,#eef2ff));border-left-color:var(--navy,var(--cobt,#1240e0));font-weight:600}'+
    '.wsmenu a.home{grid-template-columns:1fr;font-weight:600;color:var(--navy,var(--cobt,#1240e0))}';
  document.head.appendChild(mcss);

  var mb=document.createElement('button');
  mb.type='button'; mb.className='wsmenu-b'; mb.setAttribute('aria-label','Open the session menu'); mb.setAttribute('aria-expanded','false');
  mb.innerHTML='<i></i><i></i><i></i>';
  var row=document.querySelector('.brand-row');
  var topw=document.querySelector('.top .wrap');
  if(row) row.insertBefore(mb,row.firstChild);
  else if(topw){ topw.insertBefore(mb,topw.firstChild); mb.style.display='flex'; mb.style.marginBottom='12px' }
  else if(back&&back.parentNode) back.parentNode.insertBefore(mb,back);
  else { mb.style.cssText='position:fixed;top:10px;left:10px;z-index:997;background:var(--surface,#fff);color:var(--ink,#0d1020)'; document.body.appendChild(mb) }

  var panel=null, shade=null;
  function isHere(href){
    var i=href.indexOf('#'), path=i<0?href:href.slice(0,i), hash=i<0?'':href.slice(i);
    if(path!==here) return false;
    return !hash || hash===location.hash;
  }
  function closeMenu(){ if(panel){panel.remove();shade.remove();panel=shade=null;mb.setAttribute('aria-expanded','false');mb.focus()} }
  function openMenu(){
    if(panel) return;
    shade=document.createElement('div'); shade.className='wsmenu-o'; shade.onclick=closeMenu;
    panel=document.createElement('nav'); panel.className='wsmenu'; panel.setAttribute('aria-label','Workshop sessions');
    var h='<div class="wsmenu-h"><b>Urban MIS Workshop</b><button type="button" class="wsmenu-x">Close</button></div><a class="home" href="/workshop/">All sessions and welcome note</a>';
    PLAN.forEach(function(s){
      if(s.length===1){h+='<p>'+esc(s[0])+'</p>';return}
      h+='<a href="'+s[0]+'"'+(isHere(s[0])?' aria-current="page"':'')+'><small>'+s[2]+'</small><span>'+(s[1]?'<em>'+s[1]+'</em>':'')+esc(s[3])+'</span></a>';
    });
    panel.innerHTML=h;
    document.body.appendChild(shade); document.body.appendChild(panel);
    panel.querySelector('.wsmenu-x').onclick=closeMenu;
    panel.addEventListener('click',function(e){ if(e.target.closest('a')) setTimeout(closeMenu,0) });
    mb.setAttribute('aria-expanded','true');
    var cur=panel.querySelector('[aria-current]'); (cur||panel.querySelector('a')).focus(); if(cur&&cur.scrollIntoView) cur.scrollIntoView({block:'center'});
  }
  mb.onclick=function(){ panel?closeMenu():openMenu() };
  document.addEventListener('keydown',function(e){ if(e.key==='Escape'&&panel) closeMenu() });
})();
