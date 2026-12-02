/* Workshop session navigation, shared by every session page.
   Load it with one line before </body>:  <script src="/workshop/nav.js" defer></script>
   It adds, at the foot of the page: previous / next tab (if the page has #tabs) and
   previous / next session (from the list below), and puts an arrow on the "All sessions" link.
   To add a session page, add it to S in workshop order. */
(function(){
  var S=[
    ['/workshop/s1-opening.html','Opening'],
    ['/workshop/s2-dpdp.html','Consent and Data Protection in the Urban MIS'],
    ['/workshop/s3-instances.html','One instance or several'],
    ['/workshop/s4-listing.html','Listing structure: from the settlement to the person'],
    ['/workshop/s5-questionnaires.html','Standard questionnaires'],
    ['/workshop/s6-translation.html','Translation'],
    ['/workshop/d1-summary.html','Day 1 summary and decisions']
  ];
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
    (document.querySelector('.wrap')||document.body).appendChild(nav);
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
})();
