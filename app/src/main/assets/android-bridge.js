/* Interface original v9; somente o transporte de mídia é substituído. */
(() => {
  'use strict';
  if (!window.XtNative || typeof XtNative.postMessage !== 'function') {
    const d = document.createElement('div'); d.style.cssText='position:fixed;inset:0;z-index:999999;background:#10131b;color:white;display:grid;place-items:center;text-align:center;padding:24px'; d.textContent='Esta entrada é exclusiva do aplicativo Android. Use index.php no navegador.'; document.body.append(d); return;
  }
  const $ = id => document.getElementById(id);
  const send = (op, data={}) => XtNative.postMessage(JSON.stringify({op,...data}));
  const css = document.createElement('style');
  css.textContent=`
    html,body{background:transparent!important}body:before,body:after{display:none!important}
    #xt-native-backdrop{position:fixed;inset:0;z-index:0;background:var(--bgc,#08090e);pointer-events:none}
    #xt-native-backdrop:before{content:"";position:absolute;inset:0;background-image:var(--wall);background-size:var(--wall-size,cover);background-position:center;background-repeat:no-repeat;opacity:var(--wall-op,1)}
    #xt-native-backdrop:after{content:"";position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,rgba(8,9,14,calc(var(--dark,.4)*.3)) 0%,rgba(5,6,10,var(--dark,.4)) 100%)}
    video[data-xt-native-active]{display:block!important;opacity:0!important;background:transparent!important}
    #videoContainer.xt-hole,#vodPlayerHost.xt-hole,#epgFull.xt-hole,#pip.xt-hole{background:transparent!important}
    #videoPanel.xt-hole{position:relative;background:transparent!important;backdrop-filter:none!important;isolation:isolate}
    #videoPanel.xt-hole:before{content:"";position:absolute;inset:0;background:rgba(10,12,18,.68);backdrop-filter:blur(12px);border-radius:inherit;z-index:-1;clip-path:var(--xt-panel-mask,none);pointer-events:none}
    #videoContainer.xt-fs{position:fixed!important;inset:0!important;width:100%!important;height:100%!important;max-height:none!important;max-width:none!important;aspect-ratio:auto!important;border-radius:0!important;z-index:2200!important;overflow:hidden}
    #videoContainer.xt-fs .ticker.ticker-p{display:block}
    #xt-native-controls{position:absolute;z-index:35;bottom:36px;left:4%;right:4%;display:flex;align-items:center;gap:9px;padding:10px;background:rgba(0,0,0,.7);border-radius:10px;color:white}
    #xt-native-controls input{flex:1;min-width:0;accent-color:var(--accent)}#xt-native-controls button{padding:5px 12px}
    #xt-native-controls.hidden{display:none!important}
  `;
  document.head.append(css);
  const backdrop=document.createElement('div');backdrop.id='xt-native-backdrop';document.body.prepend(backdrop);
  const adapters={}; let sequence=0; const pending=new Map(); let fullscreen=null, anchor=null, livePlaceholder=null, priorFocus=null, returningLive=false;
  const emit=(v,event)=>v.dispatchEvent(new Event(event));
  function adapter(v,slot) {
    const s={slot,v,src:'',token:0,paused:true,ended:false,duration:NaN,currentTime:0,readyState:0,muted:slot==='pip'||slot==='epg',controls:false,error:null,loaded:false,ext:'',onError:null};
    adapters[slot]=s;
    const attr=v.getAttribute.bind(v), remove=v.removeAttribute.bind(v), set=v.setAttribute.bind(v);
    function stop(){s.token=++sequence;s.src='';s.paused=true;s.ended=false;s.loaded=false;s.readyState=0;s.currentTime=0;s.duration=NaN;s.error=null;s.onError=null;remove('data-xt-native-active');send('stop',{slot,token:s.token});schedule();}
    function source(x){stop();s.src=String(x||'');if(s.src)set('data-xt-native-active','1');schedule();}
    function play(){if(!s.src)return Promise.reject(new Error('Sem mídia'));s.paused=false;s.ended=false;if(!s.loaded){s.loaded=true;s.token=++sequence;send('play',{slot,token:s.token,url:s.src,ext:s.ext,muted:s.muted,title:s.title||'',live:!!s.live,autoFallback:!!s.autoFallback});}else send('resume',{slot,token:s.token});schedule();return Promise.resolve();}
    function pause(){if(!s.loaded)return;s.paused=true;send('pause',{slot,token:s.token});emit(v,'pause');}
    Object.defineProperties(v,{
      src:{configurable:true,get:()=>s.src,set:source},currentSrc:{configurable:true,get:()=>s.src},paused:{configurable:true,get:()=>s.paused},ended:{configurable:true,get:()=>s.ended},duration:{configurable:true,get:()=>s.duration},readyState:{configurable:true,get:()=>s.readyState},error:{configurable:true,get:()=>s.error},
      currentTime:{configurable:true,get:()=>s.currentTime,set:x=>{if(Number.isFinite(Number(x))){s.currentTime=Number(x);send('seek',{slot,token:s.token,position:s.currentTime});}}},
      muted:{configurable:true,get:()=>s.muted,set:x=>{s.muted=!!x;send('mute',{slot,token:s.token,muted:s.muted});}},
      controls:{configurable:true,get:()=>s.controls,set:x=>{s.controls=!!x;updateControls();}}
    });
    v.getAttribute=n=>String(n).toLowerCase()==='src'?(s.src||null):attr(n);
    v.setAttribute=(n,x)=>String(n).toLowerCase()==='src'?source(x):set(n,x);
    v.removeAttribute=n=>String(n).toLowerCase()==='src'?stop():remove(n);
    v.play=play;v.pause=pause;v.load=()=>{if(!s.src)stop();};s.source=source;s.play=play;s.stop=stop;
    return s;
  }
  const main=adapter($('video'),'main'), epg=adapter($('epgBgVideo'),'epg'), pip=adapter($('pipVideo'),'pip');
  const controls=document.createElement('div');controls.id='xt-native-controls';controls.className='hidden';controls.innerHTML='<button type="button" aria-label="Reproduzir ou pausar">▶</button><span>0:00</span><input type="range" min="0" max="1" step="1" value="0" aria-label="Posição do vídeo"><span>0:00</span>'; $('videoContainer').append(controls);
  const [pp,elapsed,seek,total]=controls.children; let dragging=false;
  const fmt=x=>Number.isFinite(x)?`${Math.floor(x/60)}:${String(Math.floor(x%60)).padStart(2,'0')}`:'--:--';
  function updateControls(){if(!controls)return;const hide=!main.controls||$('fsOverlay').classList.contains('hidden');controls.classList.toggle('hidden',hide);if(hide)return;const icon=main.paused?'▶':'Ⅱ',passed=fmt(main.currentTime),length=fmt(main.duration);if(pp.textContent!==icon)pp.textContent=icon;if(elapsed.textContent!==passed)elapsed.textContent=passed;if(total.textContent!==length)total.textContent=length;const max=String(Number.isFinite(main.duration)?Math.max(1,main.duration):1);if(seek.max!==max)seek.max=max;seek.disabled=!Number.isFinite(main.duration)||main.duration<=0;if(!dragging)seek.value=main.currentTime;}
  controls.addEventListener('click',e=>e.stopPropagation());pp.onclick=()=>main.paused?main.v.play():main.v.pause();seek.onpointerdown=()=>dragging=true;seek.onpointerup=()=>dragging=false;seek.onchange=()=>{dragging=false;main.v.currentTime=Number(seek.value);};
  new MutationObserver(updateControls).observe($('fsOverlay'),{attributes:true,attributeFilter:['class']});
  window.XTNativeEvent = e=>{
    if(e.op==='prefs'){window.XTAndroidPrefs=e.prefs||{};document.documentElement.classList.toggle('m21-light',!!window.XTAndroidPrefs.performanceLight);if(window.XTApplyPrefs)window.XTApplyPrefs(window.XTAndroidPrefs);schedule();return;}
    if(e.op==='categorySettings'){window.XTCategorySettings?.();return;}
    if(e.op==='resumeChoice'){const p=pending.get(e.id);if(p){pending.delete(e.id);clearTimeout(p.timer);p.resolve(e.choice||'cancel');}return;}
    if(e.op==='api'){const p=pending.get(e.id);if(!p)return;pending.delete(e.id);clearTimeout(p.timer);if(e.ok){try{p.resolve(JSON.parse(e.body));}catch(_){p.reject(Error('Resposta inválida do servidor'));}}else p.reject(Error(e.error||'Falha na conexão'));return;}
    const s=adapters[e.slot];if(!s||e.token!==s.token)return;
    if(e.op==='error'){s.paused=true;s.readyState=0;s.error={code:4};emit(s.v,'error');if(s.onError)s.onError();return;}
    if(e.op!=='state')return;
    const wasReady=s.readyState,wasPaused=s.paused,wasEnded=s.ended;
    s.paused=e.paused;s.ended=e.ended;s.currentTime=e.position||0;s.duration=e.duration>=0?e.duration:NaN;s.readyState=e.ready?4:0;
    if(!wasReady&&s.readyState){emit(s.v,'loadedmetadata');emit(s.v,'canplay');if(!s.paused)emit(s.v,'playing');}
    else if(wasPaused&&!s.paused&&s.readyState)emit(s.v,'playing');
    else if(!wasPaused&&s.paused&&!s.ended)emit(s.v,'pause');
    emit(s.v,'timeupdate');if(!wasEnded&&s.ended)emit(s.v,'ended');updateControls();
  };
  function fsChange(){document.dispatchEvent(new Event('fullscreenchange'));schedule();}
  function requestFs(el){
    if(fullscreen===el)return Promise.resolve();
    if(fullscreen&&fullscreen!==document.documentElement)restoreFs();
    returningLive=false;fullscreen=el;
    if(el!==document.documentElement){
      const live=el===$('videoContainer')&&$('videoPanel').contains(el)&&$('catalogScreen').classList.contains('active')&&!$('liveLayout').classList.contains('hidden')&&!el.classList.contains('vod-full');
      priorFocus=live?document.activeElement:null;
      // Preserve the existing flex/grid slot; the catalog remains mounted, without a duplicate list.
      if(live){livePlaceholder=document.createElement('div');livePlaceholder.className='video-container';livePlaceholder.setAttribute('aria-hidden','true');livePlaceholder.style.cssText='visibility:hidden;pointer-events:none;';el.before(livePlaceholder);anchor=livePlaceholder;}
      else{anchor=document.createComment('xt-player-position');el.before(anchor);}
      document.body.append(el);el.classList.add('xt-fs');
    }
    send('fullscreen',{enabled:true});fsChange();return Promise.resolve();
  }
  function restoreFs(){
    const old=fullscreen;
    if(old&&old!==document.documentElement){
      returningLive=!!livePlaceholder&&anchor===livePlaceholder&&!!anchor.parentNode;
      old.classList.remove('xt-fs');if(anchor&&anchor.parentNode)anchor.replaceWith(old);
      anchor=null;livePlaceholder=null;
    }
    fullscreen=null;
  }
  function exitFs(){
    restoreFs();send('fullscreen',{enabled:false});fsChange();
    if(returningLive){
      // Apply clipping and preview geometry in the same DOM update, not a later polling tick.
      layout();
      const focus=priorFocus&&priorFocus.isConnected&&priorFocus.getClientRects().length?priorFocus:$('videoContainer');
      focus?.focus({preventScroll:true});
    }
    priorFocus=null;return Promise.resolve();
  }
  Object.defineProperty(document,'fullscreenElement',{configurable:true,get:()=>fullscreen});Object.defineProperty(document,'webkitFullscreenElement',{configurable:true,get:()=>fullscreen});
  document.exitFullscreen=exitFs;document.webkitExitFullscreen=exitFs;document.documentElement.requestFullscreen=()=>requestFs(document.documentElement);$('videoContainer').requestFullscreen=()=>requestFs($('videoContainer'));
  try{screen.orientation.lock=()=>{send('orientation',{value:'landscape'});return Promise.resolve();};}catch(_){}
  // Clip only the original background layers, allowing the native TextureViews to show through.
  function rect(el){if(!el||!el.getClientRects().length)return null;const r=el.getBoundingClientRect();return r.width>0&&r.height>0?{x:r.x,y:r.y,w:r.width,h:r.height}:null;}
  function localClip(el,holes){if(!el)return;const r=el.getBoundingClientRect();const W=r.width,H=r.height;if(!W||!H||!holes.length){if(el.style.clipPath)el.style.clipPath='';delete el.dataset.xtClip;return;}
    const parts=holes.map(q=>({l:Math.max(0,q.x-r.x),t:Math.max(0,q.y-r.y),r:Math.min(W,q.x+q.w-r.x),b:Math.min(H,q.y+q.h-r.y)})).filter(q=>q.r>q.l&&q.b>q.t);
    if(!parts.length){if(el.style.clipPath)el.style.clipPath='';delete el.dataset.xtClip;return;}
    const xs=[...new Set(parts.flatMap(q=>[q.l,q.r]))].sort((a,b)=>a-b);let p=`M0 0H${W}V${H}H0Z`;
    for(let i=0;i<xs.length-1;i++){const l=xs[i],rr=xs[i+1];const ys=parts.filter(q=>q.l<rr&&q.r>l).map(q=>[q.t,q.b]).sort((a,b)=>a[0]-b[0]);let merged=[];for(const z of ys){const last=merged.at(-1);if(last&&z[0]<=last[1])last[1]=Math.max(last[1],z[1]);else merged.push(z.slice());}for(const [t,b] of merged)p+=` M${l} ${t}H${rr}V${b}H${l}Z`;}
    const value=`path(evenodd,"${p}")`;if(el.dataset.xtClip!==value){el.style.clipPath=value;el.dataset.xtClip=value;}
  }
  let last='',queued=false;
  function layout(){queued=false;const out=[];for(const [s,el] of [[main,$('videoContainer')],[epg,$('epgFull')],[pip,$('pip')]]){const r=s.src&&rect(s.v);const visible=!!r;el.classList.toggle('xt-hole',visible);if(visible)out.push({slot:s.slot,...r,alpha:s===pip?(el.classList.contains('menu')?0.95:1-Math.max(0,Math.min(100,Number(window.XTAndroidPrefs?.pipTransparency??50)))/100):1});}
    const mr=out.find(r=>r.slot==='main'), er=out.find(r=>r.slot==='epg'), pr=out.find(r=>r.slot==='pip');
    const vp=$('videoPanel'),host=$('vodPlayerHost');const inPanel=!!mr&&vp.contains($('videoContainer'));vp.classList.toggle('xt-hole',inPanel);host.classList.toggle('xt-hole',!!mr&&host.contains($('videoContainer')));
    if(inPanel){const p=vp.getBoundingClientRect(),x=mr.x-p.x,y=mr.y-p.y;const m=`path(evenodd,"M0 0H${p.width}V${p.height}H0Z M${x} ${y}H${x+mr.w}V${y+mr.h}H${x}Z")`;if(vp.style.getPropertyValue('--xt-panel-mask')!==m)vp.style.setProperty('--xt-panel-mask',m);}
    localClip(backdrop,out);localClip($('gifLayer'),out);
    const app=$('app');const external=[];if(mr&&!app.contains($('videoContainer')))external.push(mr);if(er&&!app.contains($('epgFull')))external.push(er);if(pr&&!app.contains($('pip')))external.push(pr);localClip(app,external);
    if(pip.src){$('pip').style.opacity='1';}
    const data={width:innerWidth,height:innerHeight,views:out,fullVideo:fullVideo()};const sig=JSON.stringify(data);
    if(sig!==last||returningLive){last=sig;send('layout',{...data,liveReturn:returningLive});returningLive=false;}
  }
  function fullVideo(){const el=$('videoContainer');return fullscreen===el||el.classList.contains('vod-full');}
  function needsPolling(){return !fullVideo()||!!pip.src||!!epg.src;}
  function schedule(){if(!queued&&!document.hidden){queued=true;requestAnimationFrame(layout);}}
  window.addEventListener('resize',schedule);document.addEventListener('scroll',()=>{if(needsPolling())schedule();},true);document.addEventListener('pointermove',()=>{if(needsPolling()&&(main.src||pip.src||epg.src))schedule();},{passive:true});document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule();});
  new MutationObserver(records=>{
    if(!(main.src||pip.src||epg.src))return;
    if(needsPolling()||records.some(r=>r.target===$('videoContainer')||r.target===$('vodPlayerHost')||r.target===$('pip')||r.target===$('epgFull')||r.target===document.body))schedule();
  }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','data-xt-native-active']});
  function layoutTick(){if(needsPolling()&&(main.src||pip.src||epg.src))schedule();setTimeout(layoutTick,window.XTAndroidPrefs?.performanceLight?650:400);}
  if(window.ResizeObserver){const observer=new ResizeObserver(schedule);for(const el of [main.v,epg.v,pip.v,$('videoContainer')])observer.observe(el);}
  setTimeout(layoutTick,400);schedule();
  // For VOD, hardware decoding and timing remain in Media3; web controls use the same events.
  document.addEventListener('keydown',e=>{if(!main.controls)return;if(['MediaPlayPause'].includes(e.key)&&e.target.tagName!=='INPUT'){e.preventDefault();if(e.key==='MediaPlayPause')pp.click();else main.v.currentTime=Math.max(0,main.currentTime+(e.key==='ArrowRight'?10:-10));}});
  window.XTAndroid={
    playMain(src,ext,error,live=false,autoFallback=false){main.source(src);main.ext=ext;main.live=live;main.autoFallback=autoFallback;main.onError=error;main.play().catch(()=>{});},
    makeRadio(title){const el=document.createElement('audio');if(adapters.radio)adapters.radio.stop();const a=adapter(el,'radio');a.title=title;return a.v;},
    api(url){return new Promise((resolve,reject)=>{const id=++sequence;const timer=setTimeout(()=>{pending.delete(id);reject(Error('Tempo de conexão esgotado'));},35000);pending.set(id,{resolve,reject,timer});send('api',{id,url});});},
    orientation(value){send('orientation',{value});},exit(){send('exit');},settings(key){send('settings',{key});},aspect(){send('aspect');},tracks(){send('tracks');},diagnostic(){send('diagnostic');},configure(intro){send('configure',{intro,dnsReset:window.APP_CONFIG?.dns_reset});},resumeChoice(position){return new Promise(resolve=>{const id=++sequence;const timer=setTimeout(()=>{pending.delete(id);resolve('cancel');},120000);pending.set(id,{resolve,timer});send('resumeChoice',{id,position});});}
  };
})();
