/* Molly TV V12: dois layouts fixos, sem editor de posições. */
(function(){'use strict';
const colors={purple:['#c84dff','#7212c9','#250535'],blue:['#728dff','#2946cc','#0a164d'],cyan:['#37dbff','#027eae','#053040'],green:['#75ef4e','#228523','#10350b'],yellow:['#ffd76a','#af710d','#3b2304'],orange:['#ffae65','#c74c08','#3d1404'],red:['#ff617d','#b90d3e','#400a16'],teal:['#42ebcf','#078779','#05342e'],white:['#ffffff','#aeb6c2','#4a525d'],black:['#7a7a7a','#252525','#050505']};
let lastSig='',timer=null,last=null;
  function openLink(c) {
    if(c.action==='image'){if(/^https?:\/\//i.test(String(c.url||''))||/^uploads\/[A-Za-z0-9_.-]+$/i.test(String(c.url||'')))document.dispatchEvent(new CustomEvent('xt:notice',{detail:{title:c.label,text:c.text||'',image:c.url}}));return;}
    if(c.action!=='notice'&&!/^https?:\/\//i.test(String(c.url||'')))return;
    if (c.action === 'notice') {
      document.dispatchEvent(new CustomEvent('xt:notice', { detail: { title: c.label, text: c.text || '' } }));
    } else if (c.action === 'same' && c.url) {
      location.href = c.url;
    } else if (c.action === 'popup' && c.url) {
      linkModal(c);
    } else if (c.url) {
      window.open(c.url, '_blank', 'noopener');
    }
  }

  function linkModal(c) {
    var m = document.getElementById('linkModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'linkModal';
      m.className = 'link-modal';
      m.innerHTML = '<div class="link-box"><div class="link-head"><b id="linkTitle"></b><a id="linkOpen" target="_blank" rel="noopener">Abrir em nova janela ↗</a><button type="button" id="linkClose" aria-label="Fechar">&times;</button></div><iframe id="linkFrame" sandbox="allow-scripts allow-forms allow-popups" referrerpolicy="no-referrer"></iframe><p class="link-hint">Se a página ficar em branco, o site não permite abrir aqui — use “Abrir em nova janela”.</p></div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (e) { if (e.target === m) close(); });
      m.querySelector('#linkClose').onclick = close;
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !m.classList.contains('hidden')) { e.stopPropagation(); close(); } }, true);
    }
    function close() { m.classList.add('hidden'); m.querySelector('#linkFrame').src = 'about:blank'; }
    m.querySelector('#linkTitle').textContent = c.label || '';
    m.querySelector('#linkOpen').href = c.url;
    m.querySelector('#linkFrame').src = c.url;
    m.classList.remove('hidden');
  }


function custom(c,st){const b=document.createElement('button');b.type='button';b.className='v12-shortcut v12-custom'+(st==='locked'?' sec-locked':'');const ico=document.createElement('span');const icon=String(c.icon||'').trim();if(/^https?:\/\//i.test(icon)||/^uploads\//.test(icon)){const img=document.createElement('img');img.src=icon;img.alt='';ico.append(img);}else ico.textContent=icon||'◆';const label=document.createElement('span');label.textContent=c.label||'Botão';b.append(ico,label);b.onclick=()=>{if(st==='locked'){document.dispatchEvent(new CustomEvent('xt:notice',{detail:{title:c.label,text:c.text||'Indisponível no momento.'}}));return;}openLink(c);};return b;}
function banner(ad,enabled){const slot=document.getElementById('homeAdSlot');if(timer!==null){clearInterval(timer);timer=null;}if(!slot)return;slot.replaceChildren();slot.classList.toggle('on',enabled);if(!enabled)return;const images=ad&&ad.enabled&&Array.isArray(ad.images)?ad.images:[];if(!images.length)return;let n=0;const frame=document.createElement('div');frame.className='v12-ad-frame';const dots=document.createElement('div');dots.className='v12-ad-dots';slot.append(frame);function render(){const was=frame.contains(document.activeElement);const it=images[n];const link=/^https?:\/\//i.test(String(it.link||''))?it.link:'';const host=document.createElement(link?'a':'div');if(link){host.href=link;host.target='_blank';host.rel='noopener';host.setAttribute('aria-label','Abrir anúncio');}const img=document.createElement('img');img.src=it.src;img.alt='Anúncio '+(n+1);img.style.objectFit=ad.fit==='cover'?'cover':'contain';host.append(img);frame.replaceChildren(host);dots.replaceChildren(...images.map((_,i)=>{const dot=document.createElement('i');dot.classList.toggle('active',i===n);return dot;}));if(was&&link)host.focus();}render();if(images.length>1)timer=setInterval(()=>{if(document.hidden||window.m22PlaybackFullscreen?.()||!document.getElementById('homeScreen')?.classList.contains('active')||frame.contains(document.activeElement))return;n=(n+1)%images.length;render();},Math.max(2,Math.min(60,Number(ad.seconds)||6))*1000);}
function apply(layout,opts){opts=opts||{};layout=layout||{};last=[layout,opts];const h=layout.home||{};const theme=['theme4','gold'].includes(h.theme)?'theme4':'theme1';const palette=Object.prototype.hasOwnProperty.call(colors,h.palette)?h.palette:'purple';const [hi,mid,dark]=colors[palette];const body=document.body;body.removeAttribute('data-theme');body.style.setProperty('--v12-hi',hi);body.style.setProperty('--v12-mid',mid);body.style.setProperty('--v12-dark',dark);body.dataset.v12Palette=palette;const root=document.getElementById('homeScreen');if(!root)return;root.dataset.v12Theme=theme;body.style.setProperty('--v13-fill',String(1-Math.max(0,Math.min(100,Number(h.transparency)||0))/100));body.style.setProperty('--v13-border',h.outline===false?'transparent':'var(--v12-hi)');
try{if(window.XtNative&&typeof XtNative.postMessage==='function')XtNative.postMessage(JSON.stringify({op:'themeColor',color:palette}));}catch(_){}
const signature=JSON.stringify([theme,palette,h.transparency,h.outline,h.custom||[],opts.serverKey||'',opts.homeAd||null,!!opts.preview]);if(signature===lastSig&&!opts.force)return;lastSig=signature;const host=document.getElementById('v12Shortcuts');if(host){host.querySelectorAll('.v12-custom').forEach(x=>x.remove());for(const c of (h.custom||[]).slice(0,2)){const st=c.state&&c.state!=='open'?c.state:(c.vis?.[opts.serverKey]||'open');if(st==='hidden'&&!opts.preview)continue;host.append(custom(c,st));}}banner(opts.homeAd,theme==='theme4');}
window.XTLayout={apply,force:()=>{if(last)apply(last[0],{...last[1],force:true});}};
const account=document.getElementById('accountBtn');if(account)account.onclick=()=>document.getElementById('settingsBtn')?.click();
window.addEventListener('message',ev=>{const d=ev.data;if(ev.origin!==location.origin||!d||d.type!=='xt-preview'||!window.XT_PREVIEW)return;if(window.XTApp)XTApp.show('homeScreen');if(d.vars)Object.entries(d.vars).forEach(([k,v])=>document.body.style.setProperty(k,v));if(d.layout)apply(d.layout,{preview:true,homeAd:d.homeAd,force:true});document.getElementById('radioBtn')?.classList.remove('hidden','sec-hidden');});
const initial=window.APP_CONFIG||{};apply(initial.layout,{homeAd:initial.homeAd});
})();
