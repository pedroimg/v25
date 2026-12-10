(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const root = () => document.fullscreenElement || document.webkitFullscreenElement || document.body;
  const config = () => window.APP_CONFIG || {};
  let panel, kind, previous, deadline=0, duration=20, message='', visible=false;
  let phase=0, next=0, context, tone;
  const clock=document.createElement('button');
  clock.id='m15Clock'; clock.type='button'; clock.hidden=true;
  document.body.append(clock);
  function close() {
    if(!panel)return false;
    panel.remove(); panel=null; kind='';
    if(previous?.isConnected)previous.focus();
    return true;
  }
  function open(type,title){
    close();previous=document.activeElement;kind=type;
    panel=document.createElement('section');panel.className='m15-modal';panel.setAttribute('role','dialog');panel.setAttribute('aria-label',title);
    const box=document.createElement('div');box.className='m15-card';
    const h=document.createElement('h2');h.textContent=title;box.append(h);panel.append(box);root().append(panel);return box;
  }
  function button(box,label,fn){
    const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;box.append(b);return b;
  }
  function stopSound(){
    if(tone){try{tone.stop();}catch(_){}tone=null;}
    if(window.XtNative)XtNative.postMessage(JSON.stringify({op:'timerQuiet'}));
  }
  function silence(){stopSound();deadline=0;next=0;phase=0;close();tick();}
  function sound(){
    if(window.XtNative){XtNative.postMessage(JSON.stringify({op:'timerBell'}));return;}
    if(!context)return;
    context.resume().catch(()=>{});
    const now=context.currentTime, gain=context.createGain();tone=context.createOscillator();
    tone.frequency.value=740;tone.connect(gain);gain.connect(context.destination);
    gain.gain.setValueAtTime(0,now);
    for(let i=0;i<10;i++){
      gain.gain.setValueAtTime(.12,now+i*.5);
      gain.gain.exponentialRampToValueAtTime(.001,now+i*.5+.34);
    }
    tone.start();tone.stop(now+5);
  }
  function alarm(){
    const box=open('alarm',message || config().timer_text || 'Seu temporizador terminou');
    const ok=button(box,'OK',silence);ok.focus();sound();
  }
  function format(seconds){return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');}
  function tick(){
    if(window.m22PlaybackFullscreen?.()&&!deadline&&!panel)return;
    const now=Date.now(),remaining=Math.max(0,Math.ceil((deadline-now)/1000));
    const host=root();
    if(clock.parentNode!==host)host.append(clock);
    const hide=!visible || !deadline || phase!==0;if(clock.hidden!==hide)clock.hidden=hide;
    const value=format(remaining);if(clock.textContent!==value)clock.textContent=value;
    const enabled=$('homeScreen')?.classList.contains('active') || (!$('fsOverlay')?.classList.contains('hidden') && !window.XTAndroid);
    const index=enabled?0:-1,pe=enabled?'auto':'none';if(clock.tabIndex!==index)clock.tabIndex=index;if(clock.style.pointerEvents!==pe)clock.style.pointerEvents=pe;
    const out=$('m15Remaining'),status=deadline?'Restam '+value:'Desligado';if(out&&out.textContent!==status)out.textContent=status;
    if(!deadline||now<next)return;
    if(phase===0 || phase===2){phase++;next=now+10000;alarm();}
    else if(phase===1){stopSound();if(kind==='alarm')close();phase=2;next=deadline+60000;}
    else {stopSound();if(kind==='alarm')close();deadline=0;phase=0;}
  }
  function timer(){
    const box=open('timer','Timer de cozinha');
    box.classList.add('kitchen-timer');
    const help=document.createElement('p');help.textContent='É um aviso pra lembrar da panela no fogo.';box.append(help);
    const status=document.createElement('p');status.id='m15Remaining';box.append(status);
    const field=(label,type)=>{const l=document.createElement('label'),input=document.createElement('input');input.type=type;l.append(document.createTextNode(label),input);box.append(l);return input;};
    const mins=field('Minutos','number');mins.min=1;mins.max=1440;mins.value=deadline?Math.max(1,Math.ceil((deadline-Date.now())/60000)):duration;
    button(box,'− 1 min',()=>mins.stepDown());button(box,'+ 1 min',()=>mins.stepUp());
    const note=field('Lembrete (opcional)','text');note.maxLength=140;note.value=message;
    const show=field('Mostrar contagem na tela','checkbox');show.checked=visible;show.onchange=()=>{visible=show.checked;tick();};
    const start=(value)=>{
      if(!Number.isInteger(value)||value<1||value>1440){mins.focus();return;}
      if(!window.XtNative){try{context ||= new (window.AudioContext||window.webkitAudioContext)();context.resume().catch(()=>{});}catch(_){}}
      stopSound();duration=value;message=note.value.trim();visible=show.checked;
      deadline=Date.now()+duration*60000;phase=0;next=deadline;close();tick();
    };
    button(box,'Salvar',()=>start(Number(mins.value))).focus();
    if(deadline){button(box,'Reiniciar '+duration+' min',()=>start(duration));button(box,'Desligar',silence);}
    button(box,'Voltar',close);tick();
  }
  function gifs(){
    const box=open('gifs','Animação de tela');
    (config().radio_gifs||[]).forEach((src,i)=>{
      const b=button(box,'Animação '+(i+1),()=>{
        const screen=open('gif','Animação de tela');screen.className='m15-slideshow';screen.replaceChildren();
        const im=new Image();im.alt='Animação '+(i+1);
        im.onerror=()=>{im.alt='Animação temporariamente fora do ar.';};
        im.src=src;screen.append(im);
        const overlay=document.createElement('div');overlay.className='m23-gif-controls';overlay.hidden=true;screen.append(overlay);
        const list=document.createElement('div');list.className='m23-gif-list';overlay.append(list);
        const controls=document.createElement('div');controls.className='m23-gif-bar';overlay.append(controls);
        let hideTimer;const api=()=>window.m23Radio;
        const refresh=()=>{const selected=api()?.current();[...list.children].forEach((b,i)=>{b.classList.toggle('on',i===selected);b.setAttribute('aria-pressed',String(i===selected));});};
        const arm=()=>{clearTimeout(hideTimer);hideTimer=setTimeout(()=>{overlay.hidden=true;screen.focus();},7000);};
        (api()?.list()||[]).forEach((r,i)=>{const b=button(list,r.name||'Rádio',()=>{api()?.play(i);refresh();arm();});});
        const prev=button(controls,'⏮ Anterior',()=>{api()?.step(-1);refresh();arm();});
        button(controls,'▶ Reproduzir',()=>{if((api()?.current()??-1)<0)api()?.step(1);refresh();arm();});
        button(controls,'Próxima ⏭',()=>{api()?.step(1);refresh();arm();});
        button(controls,'■ Parar',()=>{api()?.stop();});
        const leave=button(controls,'Voltar',back);
        const reveal=()=>{overlay.hidden=false;refresh();(list.children[api()?.current()]||prev).focus();arm();};
        screen.onclick=e=>{if(!overlay.contains(e.target))reveal();else arm();};
        screen.addEventListener('keydown',()=>{if(!overlay.hidden)arm();},true);
        screen.onkeydown=e=>{
          if(overlay.contains(e.target) || !['Enter',' ','Select','Accept'].includes(e.key))return;
          e.preventDefault();e.stopPropagation();
          if(!e.repeat)screen.onkeyup=up=>{
            if(up.key!==e.key)return;
            up.preventDefault();up.stopPropagation();screen.onkeyup=null;reveal();
          };
        };
        screen.tabIndex=-1;screen.focus();
      });
      const thumb=new Image();thumb.src=src;thumb.loading='lazy';thumb.alt='';b.prepend(thumb);
    });
    button(box,'Voltar',close);box.querySelector('button')?.focus();
  }
  function back(){if(!panel)return false;const fromGif=kind==='gif';if(kind==='alarm')silence();else close();if(fromGif)$('m15Gifs').focus();return true;}
  document.addEventListener('keydown',e=>{
    if(!panel)return;
    if(kind==='alarm' && (e.key==='Enter'||e.key===' ')){
      e.preventDefault();e.stopImmediatePropagation();
      const release=up=>{if(up.key!==e.key)return;up.preventDefault();up.stopImmediatePropagation();window.removeEventListener('keyup',release,true);silence();};
      if(!e.repeat)window.addEventListener('keyup',release,true);
      return;
    }
    if(['Escape','GoBack','BrowserBack'].includes(e.key)){e.preventDefault();e.stopImmediatePropagation();back();return;}
    if(e.target.matches('select')&&['ArrowDown','ArrowUp'].includes(e.key))return;
    if(!['ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Tab'].includes(e.key))return;
    if(window.m22FieldEditing?.(e.target) && ['ArrowLeft','ArrowRight'].includes(e.key))return;
    e.preventDefault();e.stopImmediatePropagation();
    const els=[...panel.querySelectorAll('input,select,button')].filter(el=>!el.closest('[hidden]')&&el.getClientRects().length), offset=(e.key==='ArrowUp'||e.key==='ArrowLeft'||e.shiftKey)?-1:1;
    const index=els.indexOf(document.activeElement),next=index+offset;if(kind==='weather'&&panel.querySelector('.m25-weather-card')&&['ArrowDown','ArrowUp'].includes(e.key)){panel.querySelector('.m25-weather-card').scrollBy({top:e.key==='ArrowDown'?100:-100,behavior:'auto'});return;}if(index<0)els[0]?.focus();else if(next>=0&&next<els.length)els[next].focus();
  },true);
  clock.onclick=timer;
  document.querySelectorAll('[data-m15-timer]').forEach(b=>b.onclick=e=>{e.stopPropagation();timer();});
  $('rdNowLogo')?.after($('m15Gifs'));
  $('m15Gifs').onclick=gifs;
  document.querySelectorAll('[data-m15-timer]').forEach(b=>b.textContent='Timer de cozinha');
  function ask(text,accept){
    const box=open('confirm',text);
    button(box,'Sim',()=>{close();accept();});
    button(box,'Não',close).focus();
  }
  // V23.1: o indicador usa a consulta de revisão que já existe, sem novo fetch.
  let hostingOk=false, nativeOnline=null;
  function connection(){
    const el=$('m15Connection');if(!el||!$('serverScreen')?.classList.contains('active'))return;
    const internet=hostingOk||(nativeOnline!==null?nativeOnline:navigator.onLine!==false);
    el.textContent=hostingOk?'Internet OK · Hospedagem OK':internet?'Internet OK':'● Sem internet';
    // Separado de data-online: não reativa o teste automático de velocidade.
    el.dataset.hosting=String(hostingOk);
    if(el.dataset.online!==String(internet))el.dataset.online=String(internet);
  }
  window.m23HostingState=ok=>{hostingOk=ok===true;if(hostingOk)nativeOnline=true;connection();};
  window.m16Network=online=>{nativeOnline=!!online;if(!nativeOnline)hostingOk=false;connection();};
  function checkConnection(){if(document.hidden||!$('serverScreen')?.classList.contains('active'))return;try{window.XtNative?.postMessage(JSON.stringify({op:'connectionState'}));}catch(_){}connection();}
  new MutationObserver(checkConnection).observe($('serverScreen'),{attributes:true,attributeFilter:['class']});
  setInterval(checkConnection,20000);document.addEventListener('visibilitychange',checkConnection);setTimeout(checkConnection,300);
  const stamp=document.createElement('small');stamp.style.cssText='display:block;opacity:.72;font-size:.8em';$('m15Connection')?.after(stamp);
  function clockDate(){if($('serverScreen')?.classList.contains('active'))stamp.textContent=new Date().toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});}
  clockDate();setInterval(clockDate,15000);
  window.addEventListener('online',()=>{nativeOnline=null;connection();});
  window.addEventListener('offline',()=>{nativeOnline=false;hostingOk=false;connection();});
  window.addEventListener('m23Synced',connection);setTimeout(connection,800);
  function configure(){ $('m15Gifs').hidden=!config().radio_gifs?.length; }
  window.MollyTools={open,timer,back,ask,radioStopped:()=>{if(kind==='gif')back();},dialog:()=>panel,configure,clock:()=>clock.hidden?'':clock.textContent};
  configure();setInterval(tick,500);
})();

(() => {
  const $=id=>document.getElementById(id), preview={};
  const css=document.createElement('style');
  document.head.append(css);
  function appearance(){
    const cfg=window.APP_CONFIG||{},v={...cfg.v17,...preview};
    const android=!!window.XtNative;
    const walls=v.walls||[], valid=walls.filter(Boolean);
    const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const part=k=>parts.find(p=>p.type===k)?.value;
    const day=Date.UTC(+part('year'),+part('month')-1,+part('day'));
    const offset=Math.max(0,Math.floor((day-(Date.parse(v.start)||day))/86400000));
    const wall=v.daily?valid[offset%valid.length]:walls[v.fixed||0];
    const image=wall && /^(?:https?:\/\/|uploads\/)/i.test(wall)?'body{--wall:url('+JSON.stringify(new URL(wall,location.href).href)+')!important}':'';
    const level=k=>Math.min(100,Math.max(0,Number(v[k]??100)))/100;
    css.textContent=image+
      '#items button img{object-fit:contain!important;object-position:center!important;border-radius:0!important}'+
      '#homeScreen .iptv-grid{transform:translateY(-1vh) scale('+(.45+.50*level('size'))+')}'+
      '#homeScreen.v12-home .iptv-grid,#homeScreen.v12-home .iptv-col-mid,#homeScreen.v12-home .iptv-col-right,#homeScreen.v12-home .v12-right{gap:'+(1.15*level('gap'))+'vw!important}'+
      '#homeScreen .iptv-side-btn{flex:1 1 0;min-height:0}'+
      '#homeScreen .iptv-grid button{opacity:'+level('opacity')+'}'+
      '#homeScreen .iptv-grid button>*{transform:scale('+(.35+.65*level('content'))+')}'+
      '#serverScreen.active,#serverScreen .v11-login{overflow:hidden!important}#serverScreen .v11-login{grid-template-rows:minmax(0,1fr);height:100%!important;box-sizing:border-box}#serverScreen .v11-right{min-height:0;overflow:hidden;display:flex;flex-direction:column}#paidChoices{overflow-y:auto;min-height:0}'+
      (v[android?'support_android':'support_web']===false?'#loginSupportWrap{display:none!important}':'');
    window.dispatchEvent(new Event('m17Options'));
  }
  window.addEventListener('message',e=>{if(window.XT_PREVIEW&&e.origin===location.origin&&e.source===parent&&e.data?.menu17){for(const k of ['opacity','size','content','gap'])if(Number.isFinite(e.data.menu17[k]))preview[k]=e.data.menu17[k];appearance();}});
  let pendingAppearance=false;function refreshAppearance(){if(window.m22PlaybackFullscreen?.()){pendingAppearance=true;return;}pendingAppearance=false;appearance();}
  appearance();setInterval(refreshAppearance,60000);window.addEventListener('m17Config',refreshAppearance);
  document.addEventListener('fullscreenchange',()=>{if(pendingAppearance&&!window.m22PlaybackFullscreen?.())refreshAppearance();});
  new MutationObserver(()=>{if(pendingAppearance&&!window.m22PlaybackFullscreen?.())refreshAppearance();}).observe($('videoContainer'),{attributes:true,attributeFilter:['class']});
})();

(() => {
  const $=id=>document.getElementById(id),active=id=>!document.hidden&&$(id)?.classList.contains('active');
  const weather=document.createElement('button');weather.type='button';weather.style.cssText='position:absolute;top:1.5vh;left:2vw;z-index:3;max-width:32vw;border:0;background:#101520cc;color:white;border-radius:8px;padding:5px 9px;font-size:clamp(11px,1.3vw,19px)';
  $('homeScreen').append(weather);
  let city=null,reading=null,forecast=null,readAt=0,running=false,retryAt=0,detailBox=null,forecastController=null;
  try{city=JSON.parse(localStorage.getItem('m17city'));const cached=JSON.parse(localStorage.getItem('m25weather')||'null');if(city&&cached?.key===cityKey(city)){forecast=cached.data;reading=forecast.current;readAt=cached.at;}}catch(_){}
  function cityKey(p){return p?.uf+'|'+p?.name+'|'+p?.lat+'|'+p?.lon;}
  const lang=()=>window.XTAndroidPrefs?.lang||(()=>{try{return JSON.parse(localStorage.getItem('xt_v11_lang'))||'pt';}catch(_){return 'pt';}})();
  const tr=(pt,en,es)=>lang()==='en'?en:lang()==='es'?es:pt;
  const locale=()=>tr('pt-BR','en-US','es-ES');
  const fmt=(v,unit='')=>v==null||!Number.isFinite(Number(v))?'—':Number(v).toLocaleString(locale(),{maximumFractionDigits:1})+(unit?' '+unit:'');
  function symbol(code){return code==null?'·':code===0?'☀️':code<=3?'⛅':code<=48?'🌫️':code>=95?'⛈️':code>=71&&code<=77?'❄️':'🌧️';}
  async function json(url,externalSignal){const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),10000),abort=()=>ctl.abort();if(externalSignal?.aborted)abort();else externalSignal?.addEventListener('abort',abort,{once:true});try{const r=await fetch(url,{signal:ctl.signal});if(!r.ok)throw Error();return await r.json();}finally{clearTimeout(timer);externalSignal?.removeEventListener('abort',abort);}}
  function renderHome(){weather.textContent=city?(reading?symbol(reading.weather_code)+' '+Math.round(reading.temperature_2m)+' °C · '+city.name:tr('Tempo','Weather','Tiempo')+' · '+city.name):'☀ '+tr('Escolher cidade','Choose city','Elegir ciudad');}
  async function refresh(){
    weather.hidden=!window.APP_CONFIG?.v17?.weather;
    if(weather.hidden||!active('homeScreen')){forecastController?.abort();return;}
    renderHome();if(!city||!Number.isFinite(Number(city.lat))||!Number.isFinite(Number(city.lon))||running||Date.now()-readAt<3600000||Date.now()<retryAt)return;
    const place=city;running=true;const ctl=new AbortController();forecastController=ctl;
    try{const q=new URLSearchParams({latitude:place.lat,longitude:place.lon,timezone:'auto',forecast_days:'7',current:'temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m,wind_direction_10m',hourly:'temperature_2m,weather_code,precipitation_probability,precipitation',daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,uv_index_max,sunrise,sunset'});
      const r=await json('https://api.open-meteo.com/v1/forecast?'+q,ctl.signal);
      if(!r.current||!r.daily||!r.hourly)throw Error('forecast');
      if(place===city&&active('homeScreen')){forecast=r;reading=r.current;readAt=Date.now();retryAt=0;try{localStorage.setItem('m25weather',JSON.stringify({key:cityKey(city),at:readAt,data:r}));}catch(_){}renderHome();if(detailBox?.isConnected)renderDetails(detailBox);}}
    catch(_){if(place===city&&!ctl.signal.aborted)retryAt=Date.now()+60000;}
    finally{running=false;if(forecastController===ctl)forecastController=null;if(place!==city&&active('homeScreen'))refresh();}
  }
  function add(box,text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;box.append(b);return b;}
  const states='AC:Acre|AL:Alagoas|AP:Amapá|AM:Amazonas|BA:Bahia|CE:Ceará|DF:Distrito Federal|ES:Espírito Santo|GO:Goiás|MA:Maranhão|MT:Mato Grosso|MS:Mato Grosso do Sul|MG:Minas Gerais|PA:Pará|PB:Paraíba|PR:Paraná|PE:Pernambuco|PI:Piauí|RJ:Rio de Janeiro|RN:Rio Grande do Norte|RS:Rio Grande do Sul|RO:Rondônia|RR:Roraima|SC:Santa Catarina|SP:São Paulo|SE:Sergipe|TO:Tocantins'.split('|').map(s=>s.split(':'));
  const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  let municipalities=null,municipalJob=null;
  async function loadCities(){if(municipalities)return municipalities;if(!municipalJob)municipalJob=json('/molly3.0/assets/municipios-ibge.json').then(rows=>{if(!Array.isArray(rows)||rows.length<5500)throw Error('municipalities');return municipalities=rows;}).finally(()=>municipalJob=null);return municipalJob;}
  function choose(){
    detailBox=null;const box=MollyTools.open('weather',tr('Escolher estado e cidade','Choose state and city','Elegir estado y ciudad')),state=document.createElement('select'),name=document.createElement('input'),results=document.createElement('div');
    states.forEach(([uf,label])=>state.add(new Option(label,uf)));state.value=city?.uf||'SP';name.placeholder=tr('Nome da cidade','City name','Nombre de la ciudad');name.setAttribute('aria-label',name.placeholder);box.append(state,name);results.className='m25-city-results';let timer,version=0;
    async function select(row){const [id,label,uf]=row;const v=++version;results.replaceChildren();const info=document.createElement('p');info.textContent=tr('Localizando cidade…','Locating city…','Localizando ciudad…');results.append(info);
      try{let place;if(city?.name===label&&city?.uf===uf&&Number.isFinite(city.lat))place=city;else{const r=await json('https://geocoding-api.open-meteo.com/v1/search?countryCode=BR&language=pt&count=100&name='+encodeURIComponent(label));place=(r.results||[]).find(p=>p.country_code==='BR'&&norm(p.admin1)===norm(states.find(x=>x[0]===uf)?.[1])&&norm(p.name)===norm(label));}if(!place)throw Error('city');if(!box.isConnected||version!==v)return;
        forecastController?.abort();city={id,name:label,uf,lat:place.latitude??place.lat,lon:place.longitude??place.lon};localStorage.setItem('m17city',JSON.stringify(city));reading=forecast=null;readAt=retryAt=0;localStorage.removeItem('m25weather');MollyTools.back();refresh();}
      catch(_){if(box.isConnected&&version===v)info.textContent=tr('Não foi possível localizar a cidade. Verifique a internet e tente novamente.','Could not locate the city. Check your connection and try again.','No se pudo localizar la ciudad. Comprueba la conexión.');}}
    async function suggest(){const v=++version,term=norm(name.value),uf=state.value;results.replaceChildren();if(term.length<3)return;try{const rows=await loadCities();if(v!==version||!box.isConnected)return;const matching=rows.filter(r=>r[2]===uf&&norm(r[1]).includes(term)).sort((a,b)=>Number(!norm(a[1]).startsWith(term))-Number(!norm(b[1]).startsWith(term))||a[1].localeCompare(b[1],'pt-BR')).slice(0,35);for(const row of matching)add(results,row[1]+' · '+row[2],()=>select(row));if(!matching.length)results.textContent=tr('Nenhuma cidade encontrada.','No city found.','No se encontró ninguna ciudad.');}catch(_){if(v===version)results.textContent=tr('Base local indisponível.','Local database unavailable.','Base local no disponible.');}}
    function queue(){clearTimeout(timer);version++;timer=setTimeout(suggest,200);}name.addEventListener('input',queue);state.addEventListener('change',queue);box.append(results);add(box,tr('Buscar','Search','Buscar'),suggest);add(box,tr('Voltar','Back','Volver'),MollyTools.back);state.focus();loadCities().catch(()=>{});
  }
  function renderDetails(box){
    const prior=document.activeElement?.dataset.weatherFocus;const h=box.querySelector('h2');box.replaceChildren(h);box.classList.add('m25-weather-card');
    function section(title,entries){const el=document.createElement('section'),head=document.createElement('h3');head.textContent=title;el.append(head);const grid=document.createElement('div');grid.className='m25-weather-grid';for(const [label,value] of entries){const card=document.createElement('div'),l=document.createElement('small'),v=document.createElement('strong');l.textContent=label;v.textContent=value;card.append(l,v);grid.append(card);}el.append(grid);box.append(el);}
    const r=reading,d=forecast?.daily,hour=forecast?.hourly;
    if(r&&d){const deg=Number(r.wind_direction_10m);const direction=Number.isFinite(deg)?(lang()==='en'?['N','NE','E','SE','S','SW','W','NW']:['N','NE','E','SE','S','SO','O','NO'])[Math.round(deg/45)%8]:'—';
      section(symbol(r.weather_code)+' '+fmt(r.temperature_2m,'°C'),[[tr('Sensação térmica','Feels like','Sensación térmica'),fmt(r.apparent_temperature,'°C')],[tr('Mínima / Máxima','Low / High','Mínima / Máxima'),fmt(d.temperature_2m_min?.[0],'°C')+' / '+fmt(d.temperature_2m_max?.[0],'°C')],[tr('Umidade','Humidity','Humedad'),fmt(r.relative_humidity_2m,'%')],[tr('Vento','Wind','Viento'),fmt(r.wind_speed_10m,'km/h')+' · '+direction],[tr('Chance de chuva','Rain chance','Probabilidad de lluvia'),fmt(d.precipitation_probability_max?.[0],'%')],[tr('Volume de chuva','Rainfall','Precipitación'),fmt(d.precipitation_sum?.[0],'mm')],[tr('Índice UV máximo','Max UV index','Índice UV máximo'),fmt(d.uv_index_max?.[0])],[tr('Nascer / pôr do sol','Sunrise / sunset','Amanecer / atardecer'),(d.sunrise?.[0]?.slice(11,16)||'—')+' / '+(d.sunset?.[0]?.slice(11,16)||'—')]]);
      function table(title,headers,rows){const head=document.createElement('h3');head.textContent=title;box.append(head);const t=document.createElement('table');t.className='m25-weather-table';const row=(values,tag)=>{const tr=document.createElement('tr');for(const value of values){const td=document.createElement(tag);td.textContent=value;tr.append(td);}return tr;};const thead=document.createElement('thead');thead.append(row(headers,'th'));const body=document.createElement('tbody');rows.forEach(values=>body.append(row(values,'td')));t.append(thead,body);box.append(t);}
      const dateLabel=x=>{const date=new Date(x.slice(0,10)+'T12:00:00');return date.toLocaleDateString(locale(),{weekday:'short',day:'2-digit',month:'2-digit'});};
      table(tr('Próximos 7 dias','Next 7 days','Próximos 7 días'),[tr('Dia','Day','Día'),tr('Mín. / Máx.','Low / High','Mín. / Máx.'),tr('Chuva','Rain','Lluvia')],(d.time||[]).map((t,i)=>[symbol(d.weather_code?.[i])+' '+dateLabel(t),fmt(d.temperature_2m_min?.[i],'°')+' / '+fmt(d.temperature_2m_max?.[i],'°'),fmt(d.precipitation_probability_max?.[i],'%')+' · '+fmt(d.precipitation_sum?.[i],'mm')]));
      if(hour?.time){const now=r.time||'';const today=d.time?.[0],tomorrow=d.time?.[1];const rows=hour.time.map((t,i)=>({t,i})).filter(({t})=>(t.startsWith(today)||t.startsWith(tomorrow))&&t>=now.slice(0,13)+':00').map(({t,i})=>[dateLabel(t)+' '+t.slice(11,16),symbol(hour.weather_code?.[i])+' '+fmt(hour.temperature_2m?.[i],'°C'),fmt(hour.precipitation_probability?.[i],'%')+' · '+fmt(hour.precipitation?.[i],'mm')]);table(tr('Hoje e amanhã · por hora','Today and tomorrow · hourly','Hoy y mañana · por hora'),[tr('Horário','Time','Hora'),tr('Temperatura','Temperature','Temperatura'),tr('Chuva','Rain','Lluvia')],rows);}
      const updated=document.createElement('p');updated.textContent=tr('Última atualização: ','Last updated: ','Última actualización: ')+new Date(readAt).toLocaleString(locale());box.append(updated);
    }else{const p=document.createElement('p');p.textContent=tr('Previsão indisponível no momento.','Forecast unavailable at the moment.','Pronóstico no disponible.');box.append(p);}
    const controls=document.createElement('div');const change=add(controls,tr('Alterar cidade','Change city','Cambiar ciudad'),choose),back=add(controls,tr('Voltar','Back','Volver'),MollyTools.back);change.dataset.weatherFocus='change';back.dataset.weatherFocus='back';box.prepend(controls);box.prepend(h);const source=document.createElement('small');source.textContent=tr('Dados meteorológicos: Open-Meteo','Weather data: Open-Meteo','Datos meteorológicos: Open-Meteo');box.append(source);
    if(prior)(prior==='back'?back:change).focus({preventScroll:true});else change.focus({preventScroll:true});
  }
  weather.onclick=()=>{if(!city)return choose();detailBox=MollyTools.open('weather',city.name+' · '+city.uf);renderDetails(detailBox);refresh();};
  new MutationObserver(refresh).observe($('homeScreen'),{attributes:true,attributeFilter:['class']});
  window.addEventListener('m17Options',refresh);window.addEventListener('m25Language',()=>{renderHome();if(detailBox?.isConnected)renderDetails(detailBox);});document.addEventListener('visibilitychange',refresh);setInterval(refresh,60000);refresh();

  const result=document.createElement('small'),status=$('m15Connection');
  status.style.display='inline';result.style.cssText='margin-left:8px;font-size:.73em;opacity:.8';result.id='m18Speed';(document.querySelector('.v13-login-brand')||status.parentElement).append(result);
  let controller=null,testTimer,visited=false;
  function cancel(){clearTimeout(testTimer);controller?.abort();}
  async function test(out,upload){
    cancel();const ctl=new AbortController();controller=ctl;const limit=setTimeout(()=>ctl.abort(),25000);
    async function sample(path,body){
      const start=performance.now(),r=await fetch(path+'?t='+Date.now(),{method:body?'POST':'GET',body,cache:'no-store',signal:ctl.signal});
      if(!r.ok)throw Error();const bytes=await r.arrayBuffer();return {ms:Math.max(1,performance.now()-start),bytes:bytes.byteLength};
    }
    try{out.textContent=tr('Medindo…','Measuring…','Midiendo…');const pings=[];
      for(let i=0;i<3;i++)pings.push((await sample('ping17.txt')).ms);
      const ping=pings.sort((a,b)=>a-b)[1];
      let bytes=0,start=0,now=0;
      // Start timing on the first received chunk. Include later request gaps.
      do{
        const r=await fetch('download18.bin?t='+Date.now(),{cache:'no-store',signal:ctl.signal});
        if(!r.ok)throw Error();
        if(r.body && r.body.getReader){
          const reader=r.body.getReader();
          let received=0;
          while(true){
            const part=await reader.read();if(part.done)break;
            now=performance.now();received+=part.value.length;
            if(start)bytes+=part.value.length;else start=now;
            if(now-start>=7000){await reader.cancel();break;}
          }
          if(!received)throw Error();
        }else{
          const chunk=await r.arrayBuffer();if(!chunk.byteLength)throw Error();
          now=performance.now();if(start)bytes+=chunk.byteLength;else start=now;
        }
      }while(now-start<7000 && bytes<64*1024*1024);
      if(!bytes || now<=start)throw Error();
      let txt='Ping '+Math.round(ping)+' ms · Download '+(bytes*.008/(now-start)).toFixed(1)+' Mbps';
      if(upload){const body=new Uint8Array(262144);const up=await sample('upload17.php',body);txt+=' · Upload '+(body.length*.008/up.ms).toFixed(1)+' Mbps';}out.textContent=txt;
    }catch(_){if(controller===ctl)out.textContent=ctl.signal.aborted&&!upload?'':tr('Teste indisponível.','Test unavailable.','Prueba no disponible.');}finally{clearTimeout(limit);if(controller===ctl)controller=null;}
  }
  let loginWasActive=false;
  function login(){const here=$('serverScreen').classList.contains('active');if(here===loginWasActive)return;loginWasActive=here;cancel();visited=false;result.textContent='';if(here)schedule();}
  function schedule(){if(visited||!active('serverScreen')||status.dataset.online!=='true')return;clearTimeout(testTimer);testTimer=setTimeout(()=>{if(!visited&&active('serverScreen')){visited=true;test(result,false);}},1500);}
  new MutationObserver(login).observe($('serverScreen'),{attributes:true,attributeFilter:['class']});
  new MutationObserver(schedule).observe(status,{attributes:true,attributeFilter:['data-online']});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();if(active('serverScreen'))result.textContent='';}else schedule();});
  const parent=$('settingsScreen').querySelector('.settings-actions');add(parent,'Ferramentas',()=>{const box=MollyTools.open('tools','Ferramentas');add(box,'Teste de internet',()=>{const panel=MollyTools.open('network','Teste de internet'),out=document.createElement('p');panel.append(out);add(panel,'Voltar',()=>{cancel();MollyTools.back();}).focus();test(out,true);}).focus();add(box,'Voltar',MollyTools.back);});window.addEventListener("m17LoginChecked",schedule);login();schedule();
})();
