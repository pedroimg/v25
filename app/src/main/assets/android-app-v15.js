(async () => {
  'use strict';
  if (!window.XTAndroid) return;
  let deviceRecovery='', vault={};
  function persist(){nativePost('saveAccounts',{data:vault});}
  if(!window.XT_PREVIEW){
    await new Promise((resolve,reject)=>{
      const limit=setTimeout(()=>reject(Error('Identificação indisponível. Reabra o aplicativo.')),8000);
      window.m15Identity=(mac,token,proof,saved)=>{
        clearTimeout(limit);
        localStorage.setItem('xt_webmac',JSON.stringify(mac));localStorage.setItem('xt_device_token',JSON.stringify(token));
        deviceRecovery=proof;vault=JSON.parse(saved||"{}");resolve();
      };
      XtNative.postMessage(JSON.stringify({op:'deviceIdentity'}));
    });
  }
  let hostingDown=!!window.MollyLocal, sending=false;
  async function flushRegistrations(signal){
    if(sending)return;sending=true;
    try{for(const job of [...(vault.queue||[])]){
      if(signal&&(signal.aborted||!adminScreen()))break;
      const result=await macCall('mac_manual',job,signal);
      if(!result?.ok)continue;
      if(result.server && job.server!==result.server){
        const entry=vault.accounts?.find(e=>e.server.key===job.server);if(entry)entry.server.key=result.server;
        const last=lsGet('xt15_last',null);if(last?.uid===job.server)lsSet('xt15_last',{...last,uid:result.server});
      }
      vault.queue=vault.queue.filter(x=>x!==job);persist();
    }}finally{sending=false;}
  }
  setInterval(async()=>{
    if(!inSession)return;
    const current=vault.accounts?.find(e=>e.server.key===(cfg.serverKeys||[])[serverIndex]);
    if(current?.test && current.test_until && current.test_until<=Date.now()/1000){logout({keepList:true});return;}

  },60000);
  // V22: navigating to a text field is not permission to open the IME.
  const textFieldSelector='input:not([type]),input[type="text"],input[type="search"],input[type="password"],input[type="number"],input[type="email"],input[type="tel"],input[type="url"],textarea';
  const keyboardFields=new WeakMap();
  let editingField=null, enterHeld=false;
  const textField=el=>el?.matches?.(textFieldSelector)&&!el.disabled;
  function armField(el){
    if(!textField(el)||keyboardFields.has(el)||el.readOnly)return;
    keyboardFields.set(el,{mode:el.getAttribute('inputmode')});
    el.setAttribute('inputmode','none');el.readOnly=true;
  }
  function lockField(el){if(!keyboardFields.has(el))return;el.setAttribute('inputmode','none');el.readOnly=true;if(editingField===el)editingField=null;}
  function editField(el,show){
    if(!textField(el))return;armField(el);const original=keyboardFields.get(el);if(!original)return;
    editingField=el;el.readOnly=false;
    if(original.mode===null)el.removeAttribute('inputmode');else el.setAttribute('inputmode',original.mode);
    syncKeyboardFocus();if(show){el.focus();nativePost('keyboard');}
  }
  document.querySelectorAll(textFieldSelector).forEach(armField);
  new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes){if(node.nodeType!==1)continue;armField(node);node.querySelectorAll(textFieldSelector).forEach(armField);}}).observe(document.body,{childList:true,subtree:true});
  let lastKeyboardWaiting=null;
  function syncKeyboardFocus(){const el=document.activeElement,waiting=keyboardFields.has(el)&&editingField!==el;if(waiting===lastKeyboardWaiting)return;lastKeyboardWaiting=waiting;nativePost('textFocus',{waiting});}
  document.addEventListener('focusin',e=>{if(editingField!==e.target)armField(e.target);syncKeyboardFocus();},true);
  function touchField(e){if(textField(e.target)){const wasFocused=document.activeElement===e.target&&editingField!==e.target;editField(e.target,wasFocused);}}
  document.addEventListener('pointerdown',touchField,true);
  document.addEventListener('touchstart',touchField,{capture:true,passive:true});
  document.addEventListener('focusout',e=>{if(keyboardFields.has(e.target))lockField(e.target);setTimeout(syncKeyboardFocus,0);},true);
  window.m22KeyboardClosed=()=>{if(editingField)lockField(editingField);syncKeyboardFocus();};
  window.m22OpenFocusedField=()=>{const el=document.activeElement;if(textField(el)&&keyboardFields.has(el)&&editingField!==el)editField(el,true);};
  // Window capture precedes the dialog, login and list keyboard handlers.
  window.addEventListener('keydown',e=>{
    const el=e.target;if(!textField(el))return;armField(el);
    if((e.key==='Enter'||e.key==='Accept')&&keyboardFields.has(el)&&(editingField!==el||enterHeld)){
      e.preventDefault();e.stopImmediatePropagation();if(!e.repeat&&!enterHeld){enterHeld=true;editField(el,true);}
    }
  },true);
  window.addEventListener('keyup',e=>{if(enterHeld&&(e.key==='Enter'||e.key==='Accept')){enterHeld=false;e.preventDefault();e.stopImmediatePropagation();}},true);
  window.addEventListener('blur',()=>{enterHeld=false;});
  window.m22FieldEditing=el=>editingField===el;
  syncKeyboardFocus();
  let remoteChannel=null;
  let lastChannelFocus=null;
  function syncChannelFocus(){
    const focused=!!document.activeElement?.matches('#catalogScreen.active #items button[data-native-item]');if(lastChannelFocus===focused)return;lastChannelFocus=focused;nativePost('channelFocus',{focused});
  }
  document.addEventListener('focusin',syncChannelFocus);
  document.addEventListener('focusout',()=>setTimeout(syncChannelFocus,0));
  window.m18ChannelKey=down=>{
    if(down){
      remoteChannel=document.activeElement;
      if(!remoteChannel?.matches('#catalogScreen.active #items button[data-native-item]')){remoteChannel=null;syncChannelFocus();return;}
      remoteChannel.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
    }else if(remoteChannel){
      if(document.activeElement===remoteChannel)remoteChannel.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',bubbles:true,cancelable:true}));
      remoteChannel=null;
    }
  };
  async function portalJson(url,options={},timeout=4500){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout), parent=options.signal;
    const abort=()=>controller.abort();if(parent?.aborted)abort();else parent?.addEventListener('abort',abort,{once:true});
    try{return await (await fetch(url,{...options,signal:controller.signal})).json();}finally{clearTimeout(timer);parent?.removeEventListener('abort',abort);}
  }
  let lastAppliedLanguage;
  let cfg = window.APP_CONFIG || {};
  if (!window.XT_PREVIEW) Promise.resolve().then(()=>XTAndroid.configure(cfg.intro || {}));
  const $ = id => document.getElementById(id);

  let multiAllowed=!!cfg.multi_default, resumePending=true, trialBusy=false, freeBusy=false;
  const freeCounts=new Map();
  let epgSeed=null;
  function freeEmpty(section,count){
    if(paidMode)return false;
    freeCounts.set(section,count);
    if([...freeCounts.values()].some(n=>n>0))return false;
    logout({keepList:true});toast(freeFailure,5000);return true;
  }
  let server = null;
  let serverName = '';
  let macClientName = '';
  let macSession = false;
  let serverIndex = -1;
  let creds = null;
  let expDate = '';
  let kind = 'live';
  let groups = [];
  let items = [];
  let selectedCategory = 'all';
  let activeItem = null;
  function lastLiveKey(){return 'xt25_live|'+userKey();}
  function savedLive(){return lsGet(lastLiveKey(),null);}
  let epgTimer=0,epgSequence=0;
  const epgCache=new Map(),epgPending=new Map();
  function epgKey(channel){return userKey()+'|'+itemIdOf(channel,'live');}
  function epgCached(channel){const key=epgKey(channel), memory=epgCache.get(key);return memory||lsGet('xt25_epg|'+key,null);}
  function storeEpg(channel,data){const key=epgKey(channel),entry={data,until:Date.now()+300000};epgCache.set(key,entry);if(epgCache.size>80)epgCache.delete(epgCache.keys().next().value);
    try{const index=lsGet('xt25_epg_index',[]).filter(k=>k!==key);index.push(key);while(index.length>80)localStorage.removeItem('xt25_epg|'+index.shift());lsSet('xt25_epg|'+key,entry);lsSet('xt25_epg_index',index);}catch(_){}
  }
  function focusEpg(channel,button){clearTimeout(epgTimer);epgSequence++;if(isAdultItem(channel)||hiddenItem(channel,'live'))return;epgTimer=setTimeout(()=>{if(document.activeElement===button&&kind==='live'&&$('catalogScreen').classList.contains('active')&&!isVideoFullscreen())loadChannelEpg(channel);},500);}

  let previewStreamKey = null;
  let hls = null;
  let ts = null;
  let paidMode = false;
  let isTest = false;          // sessão de teste automático
  let fsOverlayTimer = null;
  let nativeLiveQueue = [];
  const visibleLiveIds = new Set();
  let nativeEpisodePending = false;
  let nativeUiSignature = "";
  let currentEpisodesList = [];
  let currentEpisodeIdx = -1;
  let inSession = false;      // há login ativo
  let keepMe = false;         // "Manter conectado" marcado
  let keepTs = 0;             // instante do login que vale para o prazo de 2 dias
  let expTs = 0;              // vencimento (unix, segundos); 0 = sem vencimento
  let lastRefreshTry = 0;
  let lastPlay = null;        // última reprodução (para tentar de novo após atualizar DNS/senha)
  const KEEP_MS = 2 * 24 * 3600 * 1000;

  const screens = ['serverScreen', 'homeScreen', 'catalogScreen', 'gamesScreen', 'radioScreen', 'settingsScreen', 'contractScreen'];

  let catalogToken = 0;
  const catalogJobs = new Map();
  const preparedFolders = new Map();
  const sectionsToPrepare = {
    live: ['TV ao vivo', 'get_live_categories', 'get_live_streams'],
    movies: ['Filmes', 'get_vod_categories', 'get_vod_streams'],
    series: ['Séries', 'get_series_categories', 'get_series']
  };
  let loadVodTitles = null;
  function rememberFolders(action, rows) {
    preparedFolders.set(endpoint('player_api.php', {action}), {rows, until: Date.now() + 900000});
  }
  async function foldersFor(action, token) {
    const saved = preparedFolders.get(endpoint('player_api.php', {action}));
    if (saved && saved.until > Date.now()) return saved.rows;
    const rows = await api('player_api.php', {action}, {catalog:true, token});
    if (!Array.isArray(rows)) throw Error('Categorias indisponíveis.');
    if (token === catalogToken) rememberFolders(action, rows);
    return rows;
  }

  async function prepareMenu() {
    document.getElementById('catalogPreparation')?.remove();
    preparedFolders.clear();freeCounts.clear();epgSeed=null;
    show('preparing');
    const token = catalogToken;
    const panel = document.createElement('section');
    panel.id = 'catalogPreparation';
    panel.tabIndex = -1;
    panel.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#101521;color:white;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:14px;text-align:center;padding:24px';
    panel.innerHTML = '<h2>Carregando conteúdos</h2><progress style="width:min(420px,75vw);accent-color:#61d5a8"></progress><div role="status"></div>';
    document.body.append(panel);
    panel.focus();
    const bar = panel.querySelector('progress'), status = panel.querySelector('[role=status]');
    const steps = Object.entries(sectionsToPrepare).filter(([k]) => secState(k) === 'open');
    bar.max = Math.max(1, steps.length * 2+2);
    bar.value = 0;
    let total=0, guideId=null;
    try {
      for (const [section, [label, folders, titles]] of steps) {
        status.textContent = 'Carregando '+(section==='live'?'canais':label.toLowerCase());
        const rows = await foldersFor(folders, token);
        if (token !== catalogToken) return false;
        bar.value++;

        const list = await api('player_api.php', {action:titles}, {catalog:true, token,fresh:!paidMode});
        if (token !== catalogToken) return false;
        if (!Array.isArray(list) || (list.length && !rows.length)) throw Error('Categorias indisponíveis.');
        total+=list.length;freeCounts.set(section,list.length);
        if(section==='live' && list.length){
          const last=savedLive()?.id;
          const channel=list.find(x=>String(x.stream_id)===last)||list[0];
          guideId=channel.stream_id;
        }
        bar.value++;
      }
      if(!paidMode && !total)throw Error(freeFailure);
      if(guideId){
        status.textContent='Carregando guia de programação';
        try{const data=await api('player_api.php',{action:'get_short_epg',stream_id:guideId,limit:8},{noRefresh:true});
          if(token===catalogToken)epgSeed={id:String(guideId),data,until:Date.now()+300000};}catch(_){}
      }
      if(token!==catalogToken)return false;
      bar.value++;status.textContent='Preparando menu';
      show('homeScreen');
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      if(!inSession || !$('homeScreen').classList.contains('active'))return false;
      bar.value=bar.max;
      const first=[...$('homeScreen').querySelectorAll('[data-screen]'),...$('homeScreen').querySelectorAll('button')].find(b=>b.offsetWidth && !b.disabled);
      first?.focus();
    } catch (err) {
      if (token !== catalogToken) return false;
      const message=paidMode?paidFailure:freeFailure;logout({keepList:true,preserveLast:paidMode});
      toast(message,5000);
      return false;
    } finally {
      panel.remove();
    }
    return true;
  }
  window.mollyCatalogReady = (id, error) => {
    const job = catalogJobs.get(id);
    if (job) error ? job.reject(new Error(error)) : job.resolve();
  };
  window.mollyCatalogCleared = () => {
    preparedFolders.clear();epgCache.clear();epgSeed=null;for(const k of lsGet('xt25_epg_index',[]))localStorage.removeItem('xt25_epg|'+k);lsSet('xt25_epg_index',[]);
    for (const job of catalogJobs.values()) job.reject(new Error('Cache limpo. Tente novamente.'));
  };
  function cancelCatalogs() {
    catalogToken++;
    for (const [id, job] of catalogJobs) {
      job.reject(new Error('Carregamento cancelado.'));
      nativePost('catalogFinish', {id, valid:false});
    }
    catalogJobs.clear();
  }
  async function readCatalog(url,fresh=false) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b=>b.toString(16).padStart(2,'0')).join('');
    let valid = false;
    let timeout;
    try {
      await new Promise((resolve,reject) => {
        catalogJobs.set(id,{resolve,reject});
        timeout = setTimeout(()=>reject(new Error('O catálogo demorou para responder. Tente novamente.')),120000);
        XtNative.postMessage(JSON.stringify({op:'catalogOpen',id,url,fresh}));
      });
      const response = await fetch('/molly3.0/.molly-catalog/'+id,{cache:'no-store'});
      if (!response.ok) throw new Error('O catálogo expirou. Abra a categoria novamente.');
      const data = await response.json();
      if (looksUnauth(data)) return data;
      if (!Array.isArray(data)) throw new Error('O servidor enviou um catálogo inválido.');
      if (data.some(row=>!row || typeof row !== 'object' || Array.isArray(row)))
        throw new Error('O servidor enviou registros inválidos no catálogo.');
      valid = data.length > 0;
      return data;
    } finally {
      clearTimeout(timeout);
      if (catalogJobs.delete(id)) nativePost('catalogFinish',{id,valid});
    }
  }

  function show(id) {
    if (id !== 'catalogScreen') {
      clearTimeout(epgTimer);epgSequence++;
      cancelCatalogs();
      try { pipClose(); closeEpgFull(); } catch (_) {}
      if(id==='serverScreen')try{radioStop();}catch(_){}
    }
    XTAndroid.orientation('landscape');
    screens.forEach(x => {
      const el = $(x);
      if (el) el.classList.toggle('active', x === id);
    });
    const loginHeader = $('loginHeader');
    if (loginHeader) loginHeader.classList.toggle('hidden', id !== 'serverScreen');
    document.body.classList.toggle('on-login', id === 'serverScreen');
    if ((id === 'homeScreen' || id === 'serverScreen') && typeof applyExtras === 'function') { try { applyExtras(); } catch (_) {} }
    if (id === 'serverScreen' && typeof renderLists === 'function') { try { renderLists(); } catch (_) {} }
    updateTicker();
    if(id==='homeScreen'||id==='serverScreen')setTimeout(()=>syncAdmin(true),0);
  }

  function normalize(u) {
    u = (u || '').trim();
    return u.replace(/\/+$/, '');
  }

  function endpoint(path, params = {}) {
    const base = normalize(server) + '/' + path.replace(/^\/+/, '');
    const q = new URLSearchParams({
      ...params,
      username: creds.username,
      password: creds.password
    });
    return base + '?' + q.toString();
  }

  const looksUnauth = j => !!(j?.user_info && String(j.user_info.auth)==='0');
  const invalidLogin = j => !j?.user_info || String(j.user_info.auth)!=='1' || /expired|disabled|banned/i.test(String(j.user_info.status)) || (Number(j.user_info.exp_date)>100000&&Number(j.user_info.exp_date)<Date.now()/1000);

  // opts.noRefresh: não tentar buscar credenciais novas se falhar (usado no login)
  async function api(path, params = {}, opts = {}) {
    if (opts.catalog && opts.token !== undefined && opts.token !== catalogToken) throw new Error('Carregamento cancelado.');
    let res;
    try {
      const url = endpoint(path, params);
      res = opts.catalog ? await readCatalog(url,opts.fresh) : await XTAndroid.api(url);
    } catch (e) {
      if (/HTTP (401|403)\b/.test(String(e)) && !opts.noRefresh && !opts.retried && inSession && await tryRefreshCreds()) {
        return api(path, params, { ...opts, retried: true });
      }
      throw e;
    }
    if (!opts.noRefresh && !opts.retried && inSession && looksUnauth(res) && await tryRefreshCreds()) {
      return api(path, params, { ...opts, retried: true });
    }
    return res;
  }

  function errorText(err) {
    const s = String(err);
    if(/HTTP \d{3}|https?:\/\//i.test(s))return 'Não foi possível conectar ao servidor. Tente novamente ou entre em contato com o suporte.';
    if (!window.XTAndroid && location.protocol === 'https:' && server && server.startsWith('http:')) {
      return 'O navegador bloqueou conteúdo HTTP em página HTTPS. Acesse via HTTP.';
    }
    if (/cors|fetch|network|failed/i.test(s)) {
      return 'Não foi possível conectar ao servidor IPTV. Verifique sua conexão ou a disponibilidade do provedor.';
    }
    return s.replace(/^Error:\s*/, '');
  }

  function formatExpiry(expTimestamp) {
    if (!expTimestamp || expTimestamp === '0' || expTimestamp === 0) return 'Ilimitada';
    const num = Number(expTimestamp);
    if (!isNaN(num) && num > 100000) {
      const d = new Date(num * 1000);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    }
    return String(expTimestamp);
  }

  function saveSession() {
    try {
      sessionStorage.setItem('xt_session', JSON.stringify({
        server, serverName, serverIndex, creds, paidMode, expDate, expTs, isTest
      }));
    } catch (_) {}
    persistKeep();
  }

  // ---- "Manter conectado": guarda o login no aparelho por 2 dias fixos (a partir do login)
  function persistKeep() {
    if (!keepMe || !creds || !paidMode) return;
    lsSet('xt_keep', { server, serverName, serverIndex, creds, paidMode: true, expDate, expTs, isTest, ts: keepTs });
  }
  function clearKeepStore() {
    try { localStorage.removeItem('xt_keep'); } catch (_) {}
  }
  function loadKeep() {
    const k = lsGet('xt_keep', null);
    if (!k || !k.creds || !k.server || !k.ts) return null;
    if (Date.now() - k.ts > KEEP_MS) { clearKeepStore(); return null; }
    return k;
  }

  // ==========================================================================
  // "Minhas listas": listas pagas salvas no aparelho (uma por servidor/usuário).
  // Estrutura simples e portável (JSON em xt_lists) para o futuro app Android reaproveitar.
  // ==========================================================================
  const listsGet = () => { const l = lsGet('xt_lists', []); return Array.isArray(l) ? l : []; };
  function listSave() {
    if (!paidMode || !creds || serverIndex < 0 || isTest || macSession) return;
    const l = listsGet();
    const id = ((cfg.serverKeys||[])[serverIndex]||serverIndex) + '|' + creds.username;
    const e = { id, serverUid:(cfg.serverKeys||[])[serverIndex]||'', serverIndex, serverName, username: creds.username, password: creds.password, test: !!isTest, dns: isTest ? server : '', expDate, expTs, ts: Date.now() };
    const i = l.findIndex(x => x.id === id);
    if (i >= 0) l[i] = Object.assign(l[i], e); else l.push(e);
    lsSet('xt_lists', l);
  }
  function listRemove(id) { lsSet('xt_lists', listsGet().filter(x => x.id !== id)); }
  function activeListId() { return (inSession && paidMode && creds && serverIndex >= 0) ? ((cfg.serverKeys||[])[serverIndex]||serverIndex) + '|' + creds.username : ''; }

  async function enterFromList(it) {
    const keepNow = true;
    if(it.serverUid){const idx=(cfg.serverKeys||[]).indexOf(it.serverUid);if(idx<0){toast('Servidor removido.',4000);return;}it={...it,serverIndex:idx};}
    try {
      let dns = it.dns;
      let popup = null, name = it.serverName;
      if (!it.test) {
        const x = await (await fetch('api.php?action=paid_server&index=' + encodeURIComponent(it.serverIndex) + '&t=' + Date.now(), { cache: 'no-store' })).json();
        if (!x.ok || !x.dns) throw Error('Servidor não encontrado');
        dns = x.dns; name = x.name || name; popup = x.popup || null;
      }
      server = normalize(dns);
      creds = { username: it.username, password: it.password };
      const authData = await api('player_api.php', {}, { noRefresh: true });
      if (invalidLogin(authData)) {
        if (it.test) { listRemove(it.id); renderLists(); toast('Seu período de teste terminou.', 5000); }
        else toast(paidFailure,5000);
        creds = null; server = null;
        return;
      }
      await enter(dns, it.username, it.password, true, name, it.serverIndex, authData.user_info || null,
        { popup, hit: true, keep: keepNow, expiry: !it.test, test: !!it.test });
    } catch (e) {
      creds = null; server = null;
      toast(paidFailure,5000);
    }
  }

  function renderLists() {
    renderActivation($('paidChoices')?._entries || []);
  }

  // ---- Teste automático de um servidor pago
  async function autoTest(s,idx){
    if(hostingDown){toast('Teste automático temporariamente fora do ar. Tente novamente mais tarde.',5000);return;}
    if(trialBusy || freeBusy)return;
    if(s.test_blocked){queueNotice({title:'Teste bloqueado',text:s.test_message||'Teste temporariamente bloqueado.'});return;}
    trialBusy=true;resumePending=false;
    const busy=document.createElement('div');busy.className='m15-busy';
    busy.innerHTML='<progress></progress><strong>Gerando seu teste automático…</strong>';
    document.body.append(busy);
    const key=s.uid||(cfg.serverKeys||[])[idx];
    try{
      const result=await macCall('mac_test',{server_index:idx,server:key});
      if(!result){toast('Teste automático temporariamente fora do ar. Tente novamente mais tarde.',5000);return;}
      if(result && !result.ok && !result.used){
        queueNotice({title:result.blocked?'Teste bloqueado':'Teste automático',text:result.error||'Teste indisponível.'});
        return;
      }
      busy.lastChild.textContent='Confirmando o acesso…';
      let entry=result?.found && result.server?.key===key ? result : null;
      for(let attempt=0;attempt<5;attempt++){
        if(attempt)await new Promise(done=>setTimeout(done,attempt*1000));
        if(!entry){
          const lookup=await macCall('mac_lookup');
          entry=lookup?.entries?.find(e=>e.test && e.server?.key===key);
          if(lookup?.ok)renderMacCard(lookup.entries||[]);
        }
        if(entry && await macEnter(entry,true,()=>busy.remove()))return;
      }
      toast(result?.error || 'Ainda não foi possível confirmar o acesso ao servidor.',6000);
    }finally{busy.remove();trialBusy=false;}
  }

  function freeKey(index){return index<0?'free':String((cfg.serverKeys||[])[index]||'');}
  function freeEnabled(index){if(index<0)return !!cfg.has_free&&(cfg.free_button_state||'open')==='open';const row=(cfg.paid_servers||[]).find(r=>r.index===index||r.uid===freeKey(index));return !!row&&row.type==='free'&&row.visible_android!==false&&row.login_visible!==false&&(row.button_state||'open')==='open';}
  function freeCacheSave(index,x){const key=freeKey(index);if(!key)return;vault.freeAccess=vault.freeAccess||{};if(x?.ok&&x.dns&&x.username&&freeEnabled(index)&&(index<0||x.free)){vault.freeAccess[key]={ok:true,free:true,dns:x.dns,username:x.username,password:x.password||'',name:x.name||x.server_name,server_name:x.server_name||x.name};}else delete vault.freeAccess[key];persist();}
  async function fetchFree(index,signal,allowOffline=true){
    if(!freeEnabled(index))throw Error(freeFailure);
    const key=freeKey(index);let x;
    try{x=await portalJson(index<0?'free.php?t='+Date.now():'api.php?action=paid_server&index='+encodeURIComponent(index)+'&t='+Date.now(),{cache:'no-store',signal});}
    catch(e){if(signal?.aborted||!allowOffline)throw e;const cached=vault.freeAccess?.[key];if(cached&&freeEnabled(index))return cached;throw e;}
    if(signal?.aborted)throw Error('cancelled');
    freeCacheSave(index,x);if(!x?.ok||!x.dns||!x.username||(index>=0&&!x.free))throw Error(freeFailure);return x;
  }
  async function warmFree(signal){const rows=(cfg.paid_servers||[]).filter(r=>r.type==='free'&&freeEnabled(r.index));const indices=[...(freeEnabled(-1)?[-1]:[]),...rows.map(r=>r.index)];
    const allowed=new Set(indices.map(freeKey));let changed=false;for(const key of Object.keys(vault.freeAccess||{}))if(!allowed.has(key)){delete vault.freeAccess[key];changed=true;}if(changed)persist();
    for(const i of indices){if(signal?.aborted||!adminScreen())break;try{await fetchFree(i,signal,false);}catch(_){}}
  }
  // ---- Servidor extra do tipo grátis (entra direto, sem digitar)
  async function enterExtraFree(s, idx) {
    if(freeBusy || trialBusy)return;freeBusy=true;resumePending=false;
    try {
      const x = await fetchFree(idx);
      if (!x.ok || !x.free || !x.username) throw Error('Servidor indisponível');
      server = normalize(x.dns);
      creds = { username: x.username, password: x.password };
      const result=await api('player_api.php',{},{noRefresh:true});
      if(invalidLogin(result))throw Error(freeFailure);
      const info=result.user_info;
      await enter(x.dns, x.username, x.password, false, x.name || s.name, idx, info, { popup: x.popup || null, hit: true, keep: false });
    } catch (e) {
      creds = null; server = null;
      toast(freeFailure,5000);
    }finally{freeBusy=false;}
  }

  async function enter(s, u, p, isPaid, sName, sIdx = -1, userInfo = null, opts = {}) {
    server = normalize(s);
    creds = { username: u, password: p };
    paidMode = !!isPaid;
    serverName = sName || (paidMode ? 'Servidor Pago' : 'Servidor Grátis');
    serverIndex = sIdx;
    inSession = true;
    macSession = !!opts.mac || !!opts.test;
    if(macSession && paidMode){const key=(cfg.serverKeys||[])[sIdx];lsSet('xt_lists',listsGet().filter(e=>!((e.serverUid?e.serverUid===key:e.serverIndex===sIdx)&&e.username===u)));}

    if (userInfo && userInfo.exp_date !== undefined) {
      expTs = Number(userInfo.exp_date) > 100000 ? Number(userInfo.exp_date) : 0;
      expDate = formatExpiry(userInfo.exp_date);
    } else if (!expDate) {
      expDate = 'Ativa';
    }

    isTest = !!opts.test;
    if (opts.keep !== undefined) {
      keepMe = !!opts.keep && paidMode;
      keepTs = keepMe ? Date.now() : 0;
      if (!keepMe) clearKeepStore();
    }

    resumePending=false;lsSet('xt15_order',paidMode?{uid:(cfg.serverKeys||[])[sIdx]}:null);lsSet('xt15_last',paidMode?{uid:(cfg.serverKeys||[])[sIdx],user:u,mac:macSession}:null);
    saveSession();
    listSave();
    updateUserDisplays();
    if (!await prepareMenu()) return;
    renderWhatsappButtons();
    updateTicker();

    if (opts.hit) sendHit();
    if(macSession)macPing(true);
    if (opts.popup) queueNotice(opts.popup);
    if (opts.expiry) { const n = expiryNotice(); if (n) queueNotice(n); }
  }

  // ---- Estatística anônima: só um código do aparelho + qual servidor
  function deviceId() {
    let id = lsGet('xt_dev', '');
    if (typeof id !== 'string' || !/^[a-f0-9]{16,40}$/.test(id)) {
      const a = new Uint8Array(12);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(a);
      else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
      id = [...a].map(b => b.toString(16).padStart(2, '0')).join('');
      lsSet('xt_dev', id);
    }
    return id;
  }
  function sendHit() {
    try {
      const key = serverIndex >= 0 ? String(serverIndex) : 'free';
      fetch('api.php?action=hit&server=' + encodeURIComponent(key) + '&device=' + deviceId() + '&t=' + Date.now(), { keepalive: true, cache: 'no-store' }).catch(() => {});
    } catch (_) {}
  }

  // ---- Fila de avisos (pop-up do servidor, vencimento)
  const noticeQueue = [];
  const noticeOpen = () => !!($('noticeModal') && !$('noticeModal').classList.contains('hidden'));
  function queueNotice(n) {
    if (!n || (!n.text && !n.image && !n.title)) return;
    noticeQueue.push(n);
    if (!noticeOpen()) nextNotice();
  }
  function nextNotice() {
    const n = noticeQueue.shift();
    const m = $('noticeModal');
    if (!n) { m.classList.add('hidden'); return; }
    $('noticeTitle').textContent = n.title || '';
    $('noticeTitle').classList.toggle('hidden', !n.title);
    const img = $('noticeImg');
    if (n.image) {
      img.src = n.image;
      img.classList.remove('hidden');
      img.onerror = () => img.classList.add('hidden');
    } else {
      img.removeAttribute('src');
      img.classList.add('hidden');
    }
    $('noticeText').textContent = n.text || '';
    $('noticeText').classList.toggle('hidden', !n.text);
    const act = $('noticeActions');
    act.innerHTML = '';
    (n.buttons || []).forEach(b => {
      if (b.fn) {
        const bt = document.createElement('button');
        bt.type = 'button'; bt.className = 'wa-btn'; bt.textContent = b.label;
        bt.onclick = () => { closeNotice(); b.fn(); };
        act.append(bt);
        return;
      }
      const a = document.createElement('a');
      a.className = 'wa-btn';
      a.href = b.href;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = b.label;
      act.append(a);
    });
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'primary notice-ok';
    ok.textContent = 'OK';
    ok.onclick = closeNotice;
    act.append(ok);
    m.classList.remove('hidden');
    ok.focus();
  }
  function closeNotice() { nextNotice(); }
  function clearNotices() {
    noticeQueue.length = 0;
    if ($('noticeModal')) $('noticeModal').classList.add('hidden');
  }
  if ($('noticeClose')) $('noticeClose').onclick = closeNotice;
  if ($('noticeModal')) $('noticeModal').addEventListener('click', e => { if (e.target === $('noticeModal')) closeNotice(); });

  // Aviso de vencimento: só servidores pagos, faltando 2 dias e faltando 1 dia
  function expiryNotice() {
    if (!paidMode || isTest || !expTs || !creds) return null;
    const left = Math.ceil((expTs * 1000 - Date.now()) / 86400000);
    if (left !== 1 && left !== 2) return null;
    const wa = supportVisible($('serverScreen').classList.contains('active')) && cfg.contract?.button_state==='open' ? (cfg.contract.whatsapp||'') : '';
    const msg = encodeURIComponent('Olá! Quero renovar minha conta. Usuário: ' + creds.username);
    return {
      title: '⚠️ Atenção!',
      text: 'Sua conta vence em ' + (left === 2 ? 'dois dias' : 'um dia') + '.\nAntecipe a renovação!\nVencimento: ' + formatExpiry(expTs),
      buttons: wa ? [{ label: '💬 Renovar pelo WhatsApp', href: 'https://wa.me/' + wa + '?text=' + msg }] : []
    };
  }

  // ---- Notificações discretas
  function toast(msg, ms = 3800) {
    const h = $('toastHost');
    if (!h) return;
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    h.append(t);
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 350); }, ms);
  }

  // ---- Conteúdo adulto: pastas detectadas pelo nome; senha pedida ao abrir a pasta
  let adultCats = new Set();
  let adultRe = null;
  let adultReSrc = '';
  const normTxt = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const adultOn = () => true;
  function isAdultName(name) {
    if (!adultOn()) return false;
    const src = ['adulto, adultos, xxx, +18, 18+, porn, porno, pornografia, erotic, erotico, erotica, sexo, hentai, adult, adults', String((cfg.adult || {}).words || '')].join(',');
    if (src !== adultReSrc) {
      adultReSrc = src;
      const ws = src.split(/[,;\n]+/).map(w => normTxt(w).trim()).filter(Boolean)
        .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      adultRe = ws.length ? new RegExp('(^|[^a-z0-9+])(' + ws.join('|') + ')($|[^a-z0-9+])') : null;
    }
    return !!(adultRe && adultRe.test(normTxt(name)));
  }
  function rebuildAdultSet() {
    adultCats = new Set();
    if (!adultOn()) return;
    (groups || []).forEach(g => { if (isAdultName(g.category_name || g.name)) adultCats.add(String(g.category_id)); });
  }
  function isAdultItem(it) {
    if (isAdultName(it.name || it.title)) return true;
    if (!adultCats.size) return false;
    if (adultCats.has(String(it.category_id))) return true;
    return Array.isArray(it.category_ids) && it.category_ids.some(c => adultCats.has(String(c)));
  }


  // cadeado nas pastas adultas (a pasta aparece, mas pede senha ao abrir)
  const lockLabel = (id, label) => (adultCats.has(String(id)) ? '🔒 ' : '') + label;

  let pinResolve = null;
  const pinOpen = () => !!($('pinModal') && !$('pinModal').classList.contains('hidden'));
  function askAdultPin() {
    const m = $('pinModal');
    if (!m) return Promise.resolve(false);
    if (pinResolve) { const old = pinResolve; pinResolve = null; old(false); }
    $('pinError').textContent = '';
    $('pinInput').value = '';
    m.classList.remove('hidden');
    setTimeout(() => { try { $('pinInput').focus(); } catch (_) {} }, 60);
    return new Promise(res => { pinResolve = res; });
  }
  function closePin(ok) {
    $('pinModal').classList.add('hidden');
    $('pinInput').value = '';
    const r = pinResolve;
    pinResolve = null;
    if (r) r(ok);
  }
  if ($('pinOk')) {
    $('pinOk').onclick = async () => {
      const typed = $('pinInput').value;
      if (!typed) return;
      const btn = $('pinOk');
      if (btn.disabled) return;
      btn.disabled = true;
      let ok = false, offline = false;
      try {
        const r = await fetch('api.php?action=adult_check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: typed }), cache: 'no-store' });
        ok = !!(await r.json()).ok;
      } catch (_) { offline = true; }
      btn.disabled = false;
      if (ok) { closePin(true); return; }
      $('pinError').textContent = offline ? 'Sem conexão para verificar a senha.' : 'Senha incorreta.';
      $('pinInput').value = '';
      $('pinInput').classList.remove('shake');
      void $('pinInput').offsetWidth;
      $('pinInput').classList.add('shake');
      $('pinInput').focus();
    };
    $('pinCancel').onclick = () => closePin(false);
    $('pinClose').onclick = () => closePin(false);
    $('pinModal').addEventListener('click', e => { if (e.target === $('pinModal')) closePin(false); });
    $('pinInput').addEventListener('input', () => { $('pinInput').value = $('pinInput').value.replace(/\D+/g, ''); });
    $('pinInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('pinOk').click(); } });
  }

  // ---- Atualização automática de DNS / usuário / senha
  // Grátis: busca usuário, senha e DNS novos no admin. Pago: busca só o DNS novo (mantém usuário e senha do cliente).
  async function tryRefreshCreds(force = false, strict = false, originalKey = null, signal = null) {
    if (!inSession || !creds || !adminScreen()) return false;
    const now = Date.now();
    if (!force && now - lastRefreshTry < 15000) return false;
    lastRefreshTry = now;
    try {
      if(macSession){const key=originalKey??(serverIndex>=0?(cfg.serverKeys||[])[serverIndex]:'free');const r=await macCall('mac_lookup',undefined,signal);if(!r?.ok){if(strict)throw Error('lookup');return false;}if(signal?.aborted||!inSession||!adminScreen())return false;hostingDown=false;vault.accounts=(r.entries||[]).concat((vault.accounts||[]).filter(e=>(vault.queue||[]).some(j=>j.server===e.server.key)&&!(r.entries||[]).some(x=>x.server.key===e.server.key)));persist();applyMulti(r.multi??cfg.multi_default);const en=vault.accounts.find(e=>e.server?.key===key);if(!en){lsSet('xt15_last',null);lsSet('xt15_order',null);logout({keepList:true});return false;}const changed=server!==normalize(en.server.dns)||creds.username!==en.username||creds.password!==en.password;server=normalize(en.server.dns);creds={username:en.username,password:en.password};isTest=!!en.test;macClientName=en.name||'';serverName=en.server.name||serverName;saveSession();updateUserDisplays();return changed;}
      if (!paidMode && serverIndex < 0) {
        const x = await fetchFree(-1,signal,false);
        if (!x.ok || !x.dns) {if(strict)throw Error('free');return false;}
        if(signal?.aborted||!adminScreen()||!inSession)return false;
        const changed = normalize(x.dns) !== normalize(server) || x.username !== creds.username || x.password !== creds.password;
        if (!changed) return false;
        server = normalize(x.dns);
        creds = { username: x.username, password: x.password };
        if (x.server_name) serverName = x.server_name;
      } else if (serverIndex >= 0) {
        const x = !paidMode?await fetchFree(serverIndex,signal,false):await portalJson('api.php?action=paid_server&index=' + encodeURIComponent(serverIndex) + '&t=' + now,{cache:'no-store',signal});
        if (!x.ok || !x.dns) {if(strict)throw Error('paid');return false;}
        if(signal?.aborted||!adminScreen()||!inSession)return false;
        const chg = normalize(x.dns) !== normalize(server) || (x.free && (x.username !== creds.username || x.password !== creds.password));
        if (!chg) return false;
        server = normalize(x.dns);
        if (x.free && x.username) creds = { username: x.username, password: x.password };
        if (x.name) serverName = x.name;
      } else {
        return false;
      }
      saveSession();
      updateUserDisplays();
      return true;
    } catch (err) {
      if(strict)throw err;
      return false;
    }
  }

  // confere em segundo plano a cada 5 minutos se o admin mudou algo


  function updateUserDisplays() {
    if ($('expiryText')) {
      $('expiryText').classList.toggle('hidden', !paidMode);
      $('expiryText').textContent = isTest
        ? (pref('lang','pt')==='en'?'Paid server trial period':pref('lang','pt')==='es'?'Periodo de prueba del servidor de pago':'Período teste do servidor pago')
        : (expDate && expDate !== 'Ativa'
          ? (pref('lang','pt')==='en'?'Current Playlist Expiry: ':pref('lang','pt')==='es'?'Validez de la lista: ':'Validade da lista: ') + expDate
          : (pref('lang','pt')==='en'?'Active playlist':pref('lang','pt')==='es'?'Lista activa':'Playlist ativa'));
    }
    if ($('expiryRow')) $('expiryRow').classList.toggle('hidden', !paidMode);
    const accounts=$('macAccountList');
    if(accounts){
      accounts.textContent='';
      for(const entry of (vault.accounts || [])){
        const line=document.createElement('div');
        const active=entry.server?.key===((cfg.serverKeys||[])[serverIndex]||'free') && entry.username===creds?.username;
        line.textContent=(entry.server?.name||'Servidor')+(entry.username?' · '+entry.username:'')+(active?' · Em uso':'');
        accounts.append(line);
      }
    }
    if ($('currentServerName')) $('currentServerName').textContent = serverName;
    if ($('currentUserText')) $('currentUserText').textContent = creds ? creds.username : '—';
    if ($('currentExpiryText')) $('currentExpiryText').textContent = expDate || '—';
    updateServerLabels();
  }

  // Mostra "Servidor: X" em todos os elementos marcados (home, catálogo, detalhes, player, suporte)
  function updateServerLabels() {
    const txt = serverName ? 'Servidor: ' + serverName + (macClientName && inSession ? ' · ' + macClientName : '') : '';
    document.querySelectorAll('.js-server-name').forEach(el => { el.textContent = txt; });
  }

  function logout(opts) {
    preparedFolders.clear();
    resumePending=false;if(!opts?.preserveLast)lsSet('xt15_last',null);macClientName = ''; macSession=false; try { sessionStorage.setItem('xt_mac_noauto', '1'); } catch (_) {}
    const keepList = !!(opts && opts.keepList);
    const aid = activeListId();
    if (!keepList && aid) listRemove(aid);
    sessionStorage.removeItem('xt_session');
    clearKeepStore();
    keepMe = false;
    keepTs = 0;
    inSession = false;
    expTs = 0;
    lastPlay = null;
    clearNotices();
    closeLoginModal();
    server = null;
    creds = null;
    expDate = '';
    closeVodPlayer();
    closeVodDetail();
    stopVideo();
    isTest = false;
    show('serverScreen');
    renderLists();
    refreshActivation();
  }

  function stopVideo() {
    endSwitchEffect();
    if ($('chBadge')) { $('chBadge').classList.add('hidden'); $('chBadge').classList.remove('show'); }
    if (hls) { hls.destroy(); hls = null; }
    if (ts) { ts.destroy(); ts = null; }
    const v = $('video');
    if (v) {
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    previewStreamKey = null;
    if ($('videoPlaceholder')) $('videoPlaceholder').classList.remove('hidden');
    if ($('fsOverlay')) $('fsOverlay').classList.add('hidden');
  }

  function loadServerChoices() { renderLists(); }

  const paidFailure='Não foi possível conectar ao servidor. Tente novamente ou entre em contato com o suporte.';
  const freeFailure='A lista grátis está indisponível no momento. Tente novamente em instantes.';
  function applyMulti(value){
    multiAllowed=!!value;
    for(const id of ['fsMulti','multiBtn']) if($(id)) $(id).style.setProperty('display',multiAllowed?'':'none','important');
    if(!multiAllowed && pipItem) pipClose();
  }
  function renderActivation(entries) {
    const host = $('paidChoices'), freeBox = $('v11ExtraFree'); if (!host || !freeBox) return;
    const focus=document.activeElement,focusPos=host.contains(focus)?[...host.querySelectorAll('button')].indexOf(focus):-1;
    host._entries = entries; host.replaceChildren(); freeBox.replaceChildren();
    const saved = listsGet(); const last=lsGet('xt15_order',null);
    const rank=sv=>entries.some(e=>e.server?.key===sv.uid)?(last?.uid===sv.uid?0:1):last?.uid===sv.uid&&saved.some(x=>x.serverUid===sv.uid)?0:2;
    const choices=(cfg.paid_servers||[]).filter(s=>s.visible_android!==false);
    for(const entry of entries){
      const key=entry.server?.key,index=(cfg.serverKeys||[]).indexOf(key);
      if(index>=0 && !choices.some(s=>s.uid===key))
        choices.push({uid:key,name:entry.server.name,index,type:entry.server.type||'paid',login_visible:false,test:!!entry.test});
    }
    const servers=choices.sort((a,b)=>rank(a)-rank(b));
    const btn = (text, fn, cls) => { const b=document.createElement('button'); b.type='button'; b.textContent=text; b.className=cls || 'primary'; b.onclick=()=>{resumePending=false;return fn();}; return b; };
    const useFree=$('useFree');const freeState=cfg.free_button_state||'open';const blockedNotice=text=>queueNotice({title:'Indisponível',text:text||'Indisponível no momento.'});
    if (useFree) { useFree.hidden=!cfg.has_free||freeState==='hidden'; useFree.style.display=useFree.hidden?'none':'';useFree.classList.toggle('sec-locked',freeState==='locked'); }
    let hasFree=!!cfg.has_free&&freeState!=='hidden';
    servers.forEach((sv,i) => {
      const idx=sv.index ?? i, key=sv.uid || (cfg.serverKeys||[])[idx], name=sv.name || 'Servidor '+(i+1);
      if (sv.type==='free' && !entries.some(e=>e.server?.key===key)) { if(sv.button_state==='hidden')return;hasFree=true;freeBox.append(btn('▶ Acesse grátis — '+name,()=>sv.button_state==='locked'?blockedNotice(sv.button_message):enterExtraFree(sv,idx),sv.button_state==='locked'?'primary sec-locked':'primary'));return; }
      const entry=entries.find(e=>e.server?.key===key);
      const list=!entry?saved.find(e=>(e.serverUid?e.serverUid===key:e.serverIndex===idx)&&!e.test):null;
      const end=entry?.expiry ? Date.parse(entry.expiry+'T23:59:59')/1000 : (list?.expTs||0);
      const expired=(entry?._status==='expired') || (entry?._status!=='active'&&!!end&&end<Date.now()/1000);
      const active=!expired&&(entry?._status==='active'||(!entry&&list&&end>Date.now()/1000));
      const state=expired?'expired':active?'active':entry||list?'unknown':'new';
      const row=document.createElement('div');row.className='v11-server';row.dataset.state=state;
      const info=document.createElement('div'), title=document.createElement('strong'), meta=document.createElement('small');title.textContent=name;info.append(title);if(entry?.name && !entry.test){meta.textContent=entry.name;info.append(meta);}
      const date=document.createElement('small');const actual=entry?._expiry || (end?formatExpiry(end):'');if(actual)date.textContent='Vencimento: '+actual;else if(entry?.test)date.textContent='Acesso de teste'; if(date.textContent)info.append(date);
      const actions=document.createElement('div');actions.className='v11-actions';const status=document.createElement('span');status.className='v11-status';status.textContent=expired?'VENCIDO':active?'ATIVO':entry||list?'CADASTRADO':'NÃO CADASTRADO';actions.append(status);
      if (entry || list) {
        if(!expired || supportVisible(true))actions.append(btn(expired?'Renovar':'Acessar',()=>expired?openSupportModal():entry?macEnter(entry):enterFromList(list)));
        if (expired && entry?.test && sv.test) actions.append(btn('Teste automático',()=>autoTest(sv,idx),sv.test_blocked?'test-btn test-blocked':'test-btn'));
      } else {
        actions.append(btn('Entrar',()=>{selectedPaidIndex=idx;selectedPaidName=name;openLoginModal(name);}));
        if (sv.test) actions.append(btn('Teste automático',()=>autoTest(sv,idx),sv.test_blocked?'test-btn test-blocked':'test-btn'));
      }
      row.append(info,actions);host.append(row);
    });
    if (!host.children.length) { const m=document.createElement('p');m.textContent='Nenhum servidor pago cadastrado.';host.append(m); }
    $('v11FreeNotice').hidden=!hasFree; $('v11FreeArea').hidden=!hasFree;
    if(focusPos>=0)host.querySelectorAll('button')[focusPos]?.focus();
    const welcome=$('welcomeText');if(welcome)welcome.textContent=cfg.welcomeText||'Informe o endereço MAC abaixo ao seu revendedor para ativar o aplicativo.';
    const support=$('loginSupportWrap');if(support&&supportVisible(true)&&(cfg.contract?.button_state||'open')==='open'&&cfg.contract?.qr&&!support.querySelector('img')){const im=document.createElement('img');im.src=cfg.contract.qr;im.alt='QR Code de suporte';support.append(im);}
  }
  async function cacheDirectory(config,strict=false,signal){
    const directory={};
    await Promise.all((config.paid_servers||[]).filter(row=>row.type!=='free').map(async row=>{
      if(signal?.aborted||!adminScreen()){if(strict)throw Error('screen');return;}
      try{const result=await portalJson('api.php?action=paid_server&index='+row.index,{cache:'no-store',signal});if(result.ok)directory[row.uid]=result.dns;else if(strict)throw Error('directory');}catch(err){if(strict)throw err;}
    }));
    if(signal?.aborted||!adminScreen())return;
    vault.directory={...vault.directory,...directory};persist();
  }
  async function refreshActivation() {
    if(window.XT_PREVIEW){renderActivation([]);return;}
    try {const x=await portalJson('api.php?action=config',{cache:'no-store'});if(x.ok){hostingDown=false;cfg=x;cacheDirectory(x);localStorage.setItem('m16config',JSON.stringify(x));window.APP_CONFIG=cfg;applyAppearanceFromConfig();window.MollyTools?.configure();}}catch(_){}
    try{await macAutoLogin();}finally{window.m17LoginChecked=true;window.dispatchEvent(new Event('m17LoginChecked'));}
  }
  let selectedPaidIndex = -1;
  let selectedPaidName = '';

  // Login em pop-up: campos com os atributos corretos para o navegador oferecer salvar usuário e senha
  function openLoginModal(name) {
    resumePending=false;
    setManualDnsVisible(false);
    XTAndroid.orientation('auto');
    $('loginTitle').textContent = name;
    $('loginBtn').disabled=false;
    $('loginError').textContent = '';
    $('username').value = '';
    $('password').value = '';
    $('keepChk').checked = false;
    $('loginModal').classList.remove('hidden');
    setTimeout(() => { $('username').focus(); }, 60);
  }
  function closeLoginModal() {
    XTAndroid.orientation('landscape');
    const m = $('loginModal');
    if (!m) return;
    m.classList.add('hidden');
    if ($('username')) $('username').value = '';
    if ($('password')) $('password').value = '';
    if ($('loginError')) $('loginError').textContent = '';
  }
  const loginModalOpen = () => !!($('loginModal') && !$('loginModal').classList.contains('hidden'));
  ['username', 'password'].forEach(id => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('loginBtn').click(); } });
  });
  if ($('loginClose')) $('loginClose').onclick = closeLoginModal;
  if ($('loginModal')) $('loginModal').addEventListener('click', e => { if (e.target === $('loginModal')) closeLoginModal(); });

  if ($('useFree')) {
    $('useFree').disabled = !cfg.has_free;
    $('useFree').addEventListener('click',()=>{if(cfg.free_button_state==='locked'){queueNotice({title:'Indisponível',text:cfg.free_button_message||'Indisponível no momento.'});return;}if(cfg.free_button_state!=='hidden')loadFree(true,{hit:true,keep:false});});
  }

  async function loadFree(enterAfter = true, o = {}) {
    if(freeBusy || trialBusy)return false;freeBusy=true;resumePending=false;
    try {
      const x = await fetchFree(-1);
      if (!x.ok) throw Error(x.error || 'Servidor grátis não configurado');

      // Consulta dados da conta no Xtream para pegar validade
      server = normalize(x.dns);
      creds = { username: x.username, password: x.password };
      const result=await api('player_api.php',{},{noRefresh:true});
      if(invalidLogin(result))throw Error(freeFailure);
      const info=result.user_info;

      if (enterAfter) {
        await enter(x.dns, x.username, x.password, false, x.server_name || 'Servidor Grátis', -1, info,
          { popup: x.popup || null, hit: !!o.hit, keep: o.keep });
      }
      return true;
    } catch (e) {
      if (inSession) toast('Não foi possível atualizar: ' + errorText(e), 5000);
      else toast(freeFailure,5000);
      return false;
    }finally{freeBusy=false;}
  }

  const manualDns=document.createElement('input');manualDns.type='url';manualDns.placeholder='Endereço do servidor IPTV';
  function setManualDnsVisible(visible) {
    manualDns.hidden=!visible;
    if(visible)manualDns.style.removeProperty('display');
    else manualDns.style.setProperty('display','none','important');
  }
  setManualDnsVisible(false);$('username').before(manualDns);
  if ($('loginBtn')) {
    $('loginBtn').onclick = async () => {
      const u = $('username').value.trim();
      const p = $('password').value;
      if (!u || !p) {
        $('loginError').textContent = 'Informe usuário e senha.';
        return;
      }
      const b = $('loginBtn');
      b.disabled = true;
      b.textContent = 'Verificando...';
      try {
        const key=(cfg.serverKeys||[])[selectedPaidIndex];
        let srvData;
        try{srvData=await portalJson('api.php?action=paid_server&index='+selectedPaidIndex,{cache:'no-store'});}
        catch(_){
          const old=(vault.accounts||[]).find(e=>e.server.key===key);
          const dns=old?.server.dns || (vault.directory||{})[key] || manualDns.value.trim();
          if(!/^https?:\/\//i.test(dns)){setManualDnsVisible(true);throw Error('Informe o endereço do servidor IPTV.');}
          srvData={ok:true,dns,name:selectedPaidName};hostingDown=true;
        }
        if (!srvData.ok || !srvData.dns) throw Error(srvData.error || 'Servidor não encontrado');

        server = normalize(srvData.dns);
        creds = { username: u, password: p };
        const authData = await api('player_api.php', {}, { noRefresh: true });
        if (invalidLogin(authData)) {
          throw Error('Usuário ou senha incorretos.');
        }
        const uid=key||normalize(srvData.dns);
        if(!key){cfg.serverKeys=[...(cfg.serverKeys||[]),uid];cfg.paid_servers=[...(cfg.paid_servers||[]),{uid,index:selectedPaidIndex,name:selectedPaidName}];localStorage.setItem('m16config',JSON.stringify(cfg));}
        const account={server:{key:uid,dns:srvData.dns,name:srvData.name,type:'paid'},username:u,password:p};
        vault.accounts=(vault.accounts||[]).filter(e=>e.server.key!==uid).concat(account);
        const previous=(vault.queue||[]).find(j=>j.server===uid);
        vault.queue=(vault.queue||[]).filter(j=>j.server!==uid).concat({request_id:previous?.request_id||Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),server:uid,dns:srvData.dns,username:u,password:p,created:previous?.created||Math.floor(Date.now()/1000)});
        persist();flushRegistrations();setManualDnsVisible(false);manualDns.value='';
        const keep = $('keepChk').checked;
        closeLoginModal();
        enter(srvData.dns, u, p, true, srvData.name || selectedPaidName, selectedPaidIndex, authData.user_info || null,
          { popup: srvData.popup || null, hit: true, expiry: true, keep });
      } catch (e) {
        $('loginError').textContent = errorText(e);
        server = null;
        creds = null;
      } finally {
        b.disabled = false;
        b.textContent = 'Entrar';
      }
    };
  }

  loadServerChoices();

  // ==========================================================================
  // APLICAR ALTERAÇÕES DO PAINEL ADMIN DINAMICAMENTE (LOGO, FUNDO, ÍCONES)
  // ==========================================================================
  function applyAppearanceFromConfig() {
    window.dispatchEvent(new Event('m17Config'));
    const a = cfg.appearance || {};
    if (a.accent) document.body.style.setProperty('--accent', a.accent);
    document.body.style.setProperty('--wall', a.background ? 'url('+JSON.stringify(new URL(a.background,location.href).href)+')' : 'none');
    if (a.bg_opacity !== undefined) document.body.style.setProperty('--wall-op', String(Math.max(0, Math.min(100, +a.bg_opacity)) / 100));
    if (a.bg_dark !== undefined) document.body.style.setProperty('--dark', String(Math.max(0, Math.min(100, +a.bg_dark)) / 100));
    document.body.style.setProperty('--bgc', /^#[0-9a-f]{6}$/i.test(a.bg_color || '') ? a.bg_color : '#08090e');
    document.body.style.setProperty('--wall-size', ['cover','contain','auto'].includes(a.bg_fit) ? a.bg_fit : 'cover');
    let gif = $('gifLayer');
    if (a.gif_layer) { if (!gif) { gif=document.createElement('div'); gif.id='gifLayer'; gif.className='gif-layer'; document.body.prepend(gif); } gif.style.backgroundImage='url('+JSON.stringify(String(a.gif_layer))+')'; gif.style.opacity=String(Math.max(0,Math.min(100,Number(a.gif_opacity ?? 100)))/100); gif.style.backgroundSize=['cover','contain','auto'].includes(a.gif_fit)?a.gif_fit:'cover'; } else if(gif) gif.remove();
    try { applyExtras(); } catch (_) {}

    if (a.name) {
      document.title = a.name;
      if ($('loginBrandName')) $('loginBrandName').textContent = a.name;
      document.querySelectorAll('.login-logo').forEach(box => {
        if (a.logo) {
          box.innerHTML = '';
          const im = document.createElement('img');
          im.src = a.logo;
          im.alt = a.name || '';
          box.append(im);
        } else {box.innerHTML='<span class="brand-mark">▶</span> <b id="loginBrandName"></b>';box.querySelector('b').textContent=a.name||'Molly TV';}
      });
    }
    if (a.version && $('appVersionText')) {
      $('appVersionText').textContent = a.version;
    }

    if (a.logo) {
      const homeBrand = document.querySelector('.home-center-brand');
      if (homeBrand) { let im=$('homeLogoImg'); if(!im){homeBrand.querySelector('.home-logo-fallback')?.remove();im=document.createElement('img');im.id='homeLogoImg';homeBrand.append(im);}im.src=a.logo;im.alt=a.name||''; }
      const catBrand = document.querySelector('.catalog-brand');
      if (catBrand) catBrand.innerHTML = `<img id="catLogoImg" src="${esc(a.logo)}" alt=""><div class="srv-badge js-server-name"></div>`;
    } else {const homeBrand=document.querySelector('.home-center-brand');$('homeLogoImg')?.remove();if(homeBrand&&!homeBrand.querySelector('.home-logo-fallback')){const d=document.createElement('div');d.className='home-logo-fallback';d.innerHTML='▶ <span></span>';homeBrand.append(d);}const title=homeBrand?.querySelector('.home-logo-fallback span');if(title)title.textContent=a.name||'Molly TV';const cat=$('catLogoImg');if(cat){const title=document.createElement('b');title.textContent=a.name||'Molly TV';cat.replaceWith(title);}}

    const defaultIcons={"iconWrapLive": "<svg class=\"tile-svg\" viewBox=\"0 0 64 64\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><polyline points=\"22 8 32 18 42 8\"/><rect x=\"8\" y=\"18\" width=\"48\" height=\"36\" rx=\"6\"/><polygon points=\"27 29 41 36 27 43 27 29\" fill=\"currentColor\" stroke=\"none\"/></svg>", "iconWrapMovies": "<svg class=\"tile-svg\" viewBox=\"0 0 64 64\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"10\" y=\"24\" width=\"44\" height=\"28\" rx=\"4\"/><path d=\"M10 24L52 12l2 8-44 12z\"/><path d=\"m20 21 5-6m9 2 5-6\"/></svg>", "iconWrapSeries": "<svg class=\"tile-svg\" viewBox=\"0 0 64 64\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"8\" y=\"12\" width=\"48\" height=\"40\" rx=\"4\"/><path d=\"M18 12v40M46 12v40M8 23h10M8 40h10m28-17h10M46 40h10\"/><path d=\"m27 24 13 8-13 8z\"/></svg>", "iconWrapGames": "<svg class=\"tile-svg\" viewBox=\"0 0 64 64\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"28\" cy=\"28\" r=\"14\"/><path d=\"M28 21l6 4-2 7h-8l-2-7z\"/><line x1=\"39\" y1=\"39\" x2=\"52\" y2=\"52\"/><line x1=\"44\" y1=\"35\" x2=\"54\" y2=\"45\"/><line x1=\"35\" y1=\"44\" x2=\"45\" y2=\"54\"/></svg>", "iconWrapPlaylist": "<svg class=\"tile-svg\" viewBox=\"0 0 64 64\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"3.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><rect x=\"9\" y=\"8\" width=\"46\" height=\"13\" rx=\"4\"/><rect x=\"9\" y=\"25\" width=\"46\" height=\"13\" rx=\"4\"/><rect x=\"9\" y=\"42\" width=\"46\" height=\"13\" rx=\"4\"/><path d=\"M16 14h1m7 0h1m-9 17h1m7 0h1m-9 17h1m7 0h1\"/></svg>", "iconWrapSettings": "<svg class=\"tile-svg-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><circle cx=\"12\" cy=\"12\" r=\"3\"/><path d=\"M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z\"/></svg>", "iconWrapReload": "<svg class=\"tile-svg-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><polyline points=\"23 4 23 10 17 10\"/><path d=\"M20.49 15a9 9 0 1 1-2.12-9.36L23 10\"/></svg>", "iconWrapLogout": "<svg class=\"tile-svg-sm\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\"><path d=\"M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4\"/><polyline points=\"16 17 21 12 16 7\"/><line x1=\"21\" y1=\"12\" x2=\"9\" y2=\"12\"/></svg>"};
    const iconMap = [
      ['iconWrapLive', a.icon_live],
      ['iconWrapMovies', a.icon_movies],
      ['iconWrapSeries', a.icon_series],
      ['iconWrapGames', a.icon_games],
      ['iconWrapPlaylist', a.icon_playlist],
      ['iconWrapSettings', a.icon_settings],
      ['iconWrapReload', a.icon_reload],
      ['iconWrapLogout', a.icon_logout]
    ];
    iconMap.forEach(([wrapId, url]) => {
      const el = $(wrapId);
      if (el && url) {
        el.innerHTML = `<img class="tile-custom-icon" src="${esc(url)}" alt="">`;
      } else if(el && defaultIcons[wrapId] && el.querySelector('img.tile-custom-icon')) el.innerHTML=defaultIcons[wrapId];
    });

    loadServerChoices();
    renderWhatsappButtons();
    updateTicker();
  }

  // ==========================================================================
  // RECARREGAR PORTAL (PUXA NOVO LOGIN/SENHA GRÁTIS + CONFIG DO ADMIN)
  // ==========================================================================
  if ($('reloadBtn')) {
    $('reloadBtn').onclick = async () => {
      const btn = $('reloadBtn');
      const spanText = btn.querySelector('span:last-child');
      const oldLabel = spanText ? spanText.textContent : 'Recarregar portal';
      if (spanText) spanText.textContent = 'Atualizando...';
      btn.disabled = true;btn.classList.add("v13-loading");

      try {
        if (!paidMode && serverIndex < 0) {
          // Grátis: puxa usuário, senha, DNS, personalização e o pop-up do admin
          const ok = await loadFree(true, {});
          if (!ok) throw Error('Servidor grátis indisponível');
        } else {
          // Pago: puxa configurações e o DNS novo, mantendo o usuário e a senha do cliente
          const r = await fetch('api.php?action=config&t=' + Date.now());
          const newCfg = await r.json();
          if (newCfg.ok) {
            cfg = newCfg;
            window.APP_CONFIG = cfg;
            applyAppearanceFromConfig();window.MollyTools?.configure();
          }
          let popup = null;
          if (serverIndex >= 0) {
            const srvRes = await fetch('api.php?action=paid_server&index=' + encodeURIComponent(serverIndex) + '&t=' + Date.now());
            const srvData = await srvRes.json();
            if (srvData.ok && srvData.dns) {
              server = normalize(srvData.dns);
              serverName = srvData.name || serverName;
              popup = srvData.popup || null;
              if (srvData.free && srvData.username) creds = { username: srvData.username, password: srvData.password };
            }
          }
          const authData = await api('player_api.php', {}, { noRefresh: true });
          if (invalidLogin(authData)) throw Error('Usuário ou senha incorretos, ou conta vencida.');
          if (authData.user_info && authData.user_info.exp_date !== undefined) {
            expTs = Number(authData.user_info.exp_date) > 100000 ? Number(authData.user_info.exp_date) : 0;
            expDate = formatExpiry(authData.user_info.exp_date);
          }
          saveSession();
          updateUserDisplays();
          renderWhatsappButtons();
          if (popup) queueNotice(popup);
        }
        if (spanText) spanText.textContent = 'Atualizado ✓';
        setTimeout(() => { if (spanText) spanText.textContent = oldLabel; }, 1600);
      } catch (e) {
        toast('Erro ao recarregar portal: ' + errorText(e), 5000);
        if (spanText) spanText.textContent = oldLabel;
      } finally {
        btn.disabled = false;btn.classList.remove("v13-loading");
      }
    };
  }

  // Navegação dos botões da Home
  document.querySelectorAll('[data-screen]').forEach(b => {
    b.onclick = () => { autoFullscreen(b.dataset.screen); openCatalog(b.dataset.screen); };
  });
  document.querySelectorAll('[data-nav]').forEach(b => {
    b.onclick = () => { autoFullscreen(b.dataset.nav); openCatalog(b.dataset.nav); };
  });

  if ($('navHome')) {
    $('navHome').onclick = () => {
      closeVodPlayer();
      closeVodDetail();
      stopVideo();
      show('homeScreen');
    };
  }

  // ---- Jogos nativos (ou link externo, conforme o admin)
  let gamesCache = null;
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function hexRgb(h) { const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(h || ''); return m ? parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16) : '0,0,0'; }
  function renderGames() {
    const box = $('gamesList');
    if (!box || !gamesCache) return;
    const st = gamesCache.style || {};
    const gs = $('gamesScreen');
    gs.style.setProperty('--g-acc', st.accent || '#fbff00');
    gs.style.setProperty('--g-pri', st.primary || '#ff0000');
    gs.style.setProperty('--g-sec', st.secondary || '#fff');
    gs.style.setProperty('--g-card', 'rgba(' + hexRgb(st.cardBg) + ',' + Math.max(0.35, (st.cardOp || 13) / 100) + ')');
    gs.style.setProperty('--g-bd', st.cardBorder || '#fff');
    gs.style.setProperty('--g-rad', Math.min(28, st.radius || 20) + 'px');
    // tema completo da página de jogos (igual ao jogos.php)
    const safeUrl = u => /^https?:\/\//i.test(u || '') || /^uploads\//.test(u || '') ? String(u).replace(/["'()\\\s]/g, encodeURIComponent) : '';
    const ov = Math.min(100, Math.max(0, st.overlay == null ? 6 : st.overlay)) / 100;
    const bgu = safeUrl(st.bg);
    gs.style.setProperty('background', (bgu ? 'linear-gradient(rgba(0,0,0,' + ov + '),rgba(0,0,0,' + ov + ')), url("' + bgu + '") center/cover no-repeat fixed, ' : '') + (/^#[0-9a-f]{3,8}$/i.test(st.pageBg || '') ? st.pageBg : '#121212'), 'important');
    if (st.font && /^[\w \-]{1,40}$/.test(st.font)) gs.style.setProperty('font-family', '"' + st.font + '", system-ui, sans-serif');
    gs.style.setProperty('font-size', Math.min(22, Math.max(12, st.fontSize || 16)) + 'px');
    gs.style.setProperty('--g-shadow', st.shadow ? '0 6px 22px rgba(0,0,0,.55)' : 'none');
    const ttl = gs.querySelector('.gm-title');
    if (ttl) {
      ttl.textContent = '';
      const lg = safeUrl(st.logo);
      if (lg) { const im = document.createElement('img'); im.src = lg; im.alt = ''; im.style.cssText = 'height:42px;vertical-align:middle;margin-right:8px'; ttl.append(im); }
      ttl.append(document.createTextNode(st.title ? String(st.title).toUpperCase() : '⚽ JOGOS DO DIA'));
    }
    const q = ($('gamesSearch').value || '').trim().toLowerCase();
    const list = (gamesCache.games || []).filter(g => !q || (g.casa + ' ' + g.fora + ' ' + g.liga).toLowerCase().includes(q));
    if (!list.length) { box.innerHTML = (q ? '<div class="gm-empty">Nenhum jogo encontrado.</div>' : '<div class="gm-empty">Agenda atual indisponível. Tente abrir Jogos novamente em alguns minutos.</div>'); return; }
    let day = '', h = '';
    list.forEach(g => {
      if (g.dia !== day) { day = g.dia; h += '<div class="gm-day">' + esc(day) + '</div>'; }
      const ch = (g.canais || []).slice(0, 4).map(c => '<span>' + esc(c.length > 20 ? c.slice(0, 18) + '..' : c) + '</span>').join('');
      h += '<div tabindex="0" class="gm-card ' + esc(g.status) + '">' + (g.status === 'live' ? '<em class="gm-live">AO VIVO</em>' : '') +
        '<div class="gm-team"><img src="' + esc(g.img1) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'"><b>' + esc(g.casa) + '</b></div>' +
        '<div class="gm-mid"><small>' + esc((g.liga || '').slice(0, 22)) + '</small><i class="gm-date">' + esc(g.data) + '</i><strong class="gm-time">' + esc(g.hora) + '</strong><div class="gm-ch">' + ch + '</div></div>' +
        '<div class="gm-team"><img src="' + esc(g.img2) + '" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'"><b>' + esc(g.fora) + '</b></div></div>';
    });
    box.innerHTML = h;
  }
  async function loadGames(force) {
    const box = $('gamesList');
    if (force || !gamesCache) {
      box.innerHTML = '<div class="gm-empty">Carregando jogos...</div>';
      try {
        gamesCache = await (await fetch('api.php?action=games&t=' + Date.now(), { cache: 'no-store' })).json();
        if (!gamesCache.ok) throw Error('x');
      } catch (_) {
        gamesCache = null;
        box.innerHTML = '<div class="gm-empty">Não foi possível carregar os jogos aqui.<br><a class="gm-open" href="jogos.php" target="_blank" rel="noopener">Abrir em outra aba ↗</a></div>';
        return;
      }
    }
    renderGames();
  }
  document.addEventListener('keydown',e=>{
    if(!e.target.matches('.gm-card'))return;
    const cards=Array.from($('gamesList').querySelectorAll('.gm-card')),index=cards.indexOf(e.target);
    if(e.key==='Enter'){e.preventDefault();e.stopImmediatePropagation();return;}
    const delta={ArrowDown:1,ArrowUp:-1}[e.key];if(!delta||!cards[index+delta])return;
    e.preventDefault();e.stopImmediatePropagation();cards[index+delta].focus();
  },true);
  function openGames() {
    const g = cfg.games || {};
    if (g.mode === 'url' && g.url) {
      if (g.target === 'popup') window.open(g.url, 'games', 'width=520,height=800');
      else window.open(g.url, '_blank', 'noopener');
      return;
    }
    if (secState('games') !== 'open') { showLocked(); return; }
    closeVodPlayer(); closeVodDetail(); stopVideo();
    show('gamesScreen');
    loadGames(true);
  }
  if ($('gamesBtn')) $('gamesBtn').onclick = openGames;
  if ($('gamesSearch')) $('gamesSearch').oninput = renderGames;
  if ($('gamesReload')) $('gamesReload').onclick = () => loadGames(true);
  document.querySelectorAll('[data-navhome]').forEach(b => {
    b.onclick = () => { closeVodPlayer(); closeVodDetail(); stopVideo(); show('homeScreen'); };
  });

  if ($('changePlaylistBtn')) $('changePlaylistBtn').onclick = () => logout({ keepList: true });
  if ($('logoutBtn')) $('logoutBtn').onclick = () => XTAndroid.exit();
  if ($('settingsChange')) $('settingsChange').onclick = () => logout({ keepList: true });
  if ($('settingsBtn')) $('settingsBtn').onclick = () => { updateUserDisplays(); show('settingsScreen'); };
  if($('settingsChange')){for(const [label,key] of [['Idioma','lang'],['Formato de transmissão','format'],['DNS do player','dns'],['Desempenho do aplicativo','performance'],['Ocultação de categorias','categories'],['Multitela','pip'],['Limpar cache','cache']]){const b=document.createElement('button');b.type='button';b.className='soft v11-native-setting';b.textContent=label;b.onclick=()=>XTAndroid.settings(key);$('settingsScreen').querySelector('.m18-preferences').append(b);}}
  function playbackFullscreen(){const el=$('videoContainer');return !!el&&(document.fullscreenElement===el||el.classList.contains('vod-full')||el.classList.contains('xt-fs'));}
  window.m22PlaybackFullscreen=playbackFullscreen;
  let languageDirty=true;
  new MutationObserver(()=>{languageDirty=true;}).observe(document.body,{subtree:true,childList:true,characterData:true});
  function languageTick(){try{if(!document.hidden&&languageDirty){const modal=playbackFullscreen()?(window.MollyTools?.dialog()||nativeModalRoot()):null;if(!playbackFullscreen()||modal){languageDirty=false;applyLanguage(modal||document.body);}}}catch(_){}setTimeout(languageTick,window.XTAndroidPrefs?.performanceLight?2200:1100);}
  setTimeout(languageTick,1100);
  if ($('settingsBack')) $('settingsBack').onclick = () => show('homeScreen');
  if ($('contractBack')) $('contractBack').onclick = () => show('homeScreen');

  // ==========================================================================
  // BOTÃO WHATSAPP PARA SUPORTE OU CONTRATAÇÃO (NA TELA DE CONFIGURAÇÕES E HOME)
  // ==========================================================================
  function supportVisible(login) {
    const platform = window.XtNative ? 'android' : 'web';
    return cfg.contract?.button_state !== 'hidden' && cfg.v17?.[(login ? 'support_' : 'support_home_') + platform] !== false;
  }
  function renderWhatsappButtons() {
    const supportState=cfg.contract?.button_state||'open';const hasContact=supportState!=='hidden'&&(supportState==='locked'||!!(cfg.contract?.whatsapp||cfg.contract?.qr));
    const html = hasContact
      ? '<button type="button" class="wa-btn" data-open-support>💬 Suporte / Contratar</button>'
      : '';
    ['settingsWhatsappArea', 'homeWhatsappWrap', 'loginSupportWrap'].forEach(id => {
      const el = $(id);
      if (!el) return;
      el.innerHTML = supportVisible(id==='loginSupportWrap') ? html : '';
      if(!supportVisible(id==='loginSupportWrap'))return;
      const btn = el.querySelector('[data-open-support]');
      if(btn){btn.classList.toggle('sec-locked',supportState==='locked');btn.onclick=()=>supportState==='locked'?queueNotice({title:'Suporte / Contratar',text:cfg.contract?.button_message||'Indisponível no momento.'}):openSupportModal();}
      if(id==='loginSupportWrap'&&supportState==='open'&&cfg.contract?.qr){const im=document.createElement('img');im.src=cfg.contract.qr;im.alt='QR Code de suporte';el.append(im);}
    });
  }

  // Modal pop-up com a imagem do QR Code (upload ou link cadastrado no admin) + botão do WhatsApp
  function openSupportModal() {
    if(!supportVisible($('serverScreen').classList.contains('active')))return;
    const c=cfg.contract||{};if(c.button_state==='hidden')return;if(c.button_state==='locked'){queueNotice({title:'Suporte / Contratar',text:c.button_message||'Indisponível no momento.'});return;}
    const wa = c.whatsapp || '';
    const qr = c.qr || '';
    const msg = encodeURIComponent(c.message || 'Olá! Preciso de suporte ou quero contratar um plano.');

    const img = $('qrImg');
    if (qr) {
      img.src = qr;
      img.classList.remove('hidden');
      img.onerror = () => img.classList.add('hidden');
    } else {
      img.removeAttribute('src');
      img.classList.add('hidden');
    }
    $('qrMsg').textContent = qr
      ? 'Aponte a câmera do celular para o QR Code' + (wa ? ' ou fale conosco pelo WhatsApp.' : '.')
      : 'Fale conosco pelo WhatsApp.';
    $('qrWaWrap').innerHTML = wa
      ? `<a class="wa-btn" target="_blank" rel="noopener" href="https://wa.me/${esc(wa)}?text=${msg}">💬 Falar pelo WhatsApp</a>`
      : '';
    $('qrModal').classList.remove('hidden');
    $('qrClose').focus();
  }

  function closeSupportModal() {
    const m = $('qrModal');
    if (m && !m.classList.contains('hidden')) m.classList.add('hidden');
  }
  const supportOpen = () => !!($('qrModal') && !$('qrModal').classList.contains('hidden'));

  if ($('qrClose')) $('qrClose').onclick = closeSupportModal;
  if ($('qrModal')) $('qrModal').addEventListener('click', e => { if (e.target === $('qrModal')) closeSupportModal(); });

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  function hexToRgba(hex, alpha) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return `rgba(0,0,0,${alpha})`;
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }

  let tickerSig = '';

  // Aplica o estilo do texto rolante numa faixa (a da página e a de dentro do player)
  function styleTicker(bar, textEl, t, lines) {
    textEl.textContent = lines.join('     •     ');
    const fill=String(t.color||'#ffffff');
    textEl.style.setProperty('color',fill,'important');
    textEl.style.setProperty('-webkit-text-fill-color',fill,'important');
    textEl.style.fontFamily = t.font || 'Arial';
    textEl.style.fontSize = (t.size || 22) + 'px';
    textEl.style.fontWeight = t.bold ? 'bold' : 'normal';
    const ow = Number(t.outline_width) || 0;
    // Older Android WebViews can paint stroke over the glyph fill. Draw the
    // configured outline behind the text instead, preserving its fill color.
    textEl.style.webkitTextStroke = '0';
    const outline=t.outline||'#000';
    textEl.style.textShadow=ow>0?[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]].map(([x,y])=>`${x*ow}px ${y*ow}px 0 ${outline}`).join(','):'none';
    bar.style.background = hexToRgba(t.bg || '#000000', Math.max(0, Math.min(100, t.opacity ?? 55)) / 100);
    bar.style.opacity = '1';
    // velocidade = pixels por segundo
    const speed = Math.max(10, Number(t.speed) || 80);
    const dist = Math.max(window.innerWidth, 320) + Math.max(textEl.scrollWidth, 320);
    textEl.style.animationDuration = Math.max(6, dist / speed) + 's';
  }

  function updateTicker() {
    const bar = $('ticker');
    const t = paidMode ? cfg.ticker_paid : cfg.ticker_free;
    const lines = (t && Array.isArray(t.lines)) ? t.lines.filter(Boolean) : [];
    const on = !!(t && t.enabled && lines.length && server);

    const playerBar = $('tickerPlayer');
    if (!on) {
      bar.classList.add('hidden');
      if (playerBar) playerBar.classList.add('hidden');
      document.body.classList.remove('has-ticker', 'ticker-off');
      clearTimeout(window.tickerTimer);
      tickerSig = '';
      return;
    }

    bar.classList.toggle('hidden', !$('serverScreen') || $('serverScreen').classList.contains('active'));
    if (playerBar) playerBar.classList.remove('hidden');

    const sig = JSON.stringify(t) + '|' + (paidMode ? 'p' : 'f');
    if (sig !== tickerSig) {
      tickerSig = sig;
      styleTicker(bar, $('tickerText'), t, lines);
      if (playerBar) {
        styleTicker(playerBar, $('tickerPlayerText'), t, lines);
        $('tickerPlayerText').style.animationDuration = $('tickerText').style.animationDuration;
      }
      restartTickerCycle(t);
    }
    const onLogin = $('serverScreen') && $('serverScreen').classList.contains('active');
    document.body.classList.toggle('has-ticker', !onLogin);
    document.body.style.setProperty('--ticker-h', (onLogin ? 0 : (bar.offsetHeight || 40)) + 'px');
  }

  // Ciclo "tempo visível / tempo escondido" (se escondido = 0, fica sempre visível)
  function restartTickerCycle(t) {
    clearTimeout(window.tickerTimer);
    document.body.classList.remove('ticker-off');
    const showMs = Math.max(1, Number(t.show) || 12) * 1000;
    const hideMs = Math.max(0, Number(t.hide) || 0) * 1000;
    if (hideMs <= 0) return;
    const step = visible => {
      document.body.classList.toggle('ticker-off', !visible);
      window.tickerTimer = setTimeout(() => step(!visible), visible ? showMs : hideMs);
    };
    window.tickerTimer = setTimeout(() => step(false), showMs);
  }

  // ==========================================================================
  // CATÁLOGO UNIFICADO (TV AO VIVO, FILMES E SÉRIES NA MESMA LISTA VERTICAL)
  // ==========================================================================
  async function openCatalog(k) {
    if (secState(k) !== 'open') { showLocked(); return; }
    clearTimeout(epgTimer);epgSequence++;
    closeVodPlayer();
    closeVodDetail();
    stopVideo();
    pipClose(); closeEpgFull();
    activeItem=null;kind = k;
    nativeLiveQueue=[];
    selectedCategory = 'all';
    vodCat = 'all';
    loadVodTitles = null;
    vodList = []; vodRendered = 0;
    vodQuery = '';
    cancelCatalogs();
    const token = catalogToken;
    groups = []; items = []; visibleLiveIds.clear();
    show('catalogScreen');

    // Destacar aba ativa no topo
    ['navLive', 'navMovies', 'navSeries'].forEach(id => {
      if ($(id)) $(id).classList.remove('active-tab');
    });
    if (k === 'live' && $('navLive')) $('navLive').classList.add('active-tab');
    if (k === 'movies' && $('navMovies')) $('navMovies').classList.add('active-tab');
    if (k === 'series' && $('navSeries')) $('navSeries').classList.add('active-tab');

    const vod = k !== 'live';
    $('liveLayout').classList.toggle('hidden', vod);
    $('vodLayout').classList.toggle('hidden', !vod);

    // Painéis inferiores do layout de TV ao vivo (EPG)
    $('epgBox').classList.toggle('hidden', k !== 'live');
    $('vodInlineDetail').classList.add('hidden');
    $('nextEpisode').classList.add('hidden');

    if (k === 'live') {
      $('epgChannelName').textContent = 'Guia de Programação (EPG)';
      $('epgList').textContent = 'Selecione um canal para visualizar a grade.';
    }

    $('search').value = '';
    $('playerMessage').textContent = '';
    if (vod) {
      $('vodCats').innerHTML = '<div class="vod-loading">Carregando...</div>';
      $('vodGrid').innerHTML = '<div class="vod-loading">Carregando lista...</div>';
      $('vodTitle').textContent = '';
    } else {
      $('categories').innerHTML = '<div style="padding:14px;color:#94a3b8">Carregando pastas...</div>';
      $('items').innerHTML = '<div style="padding:14px;color:#94a3b8">Carregando lista...</div>';
    }

    try {
      const [, catAction, streamAction] = sectionsToPrepare[k];
      const rows = await foldersFor(catAction, token);
      if (token !== catalogToken) return;
      groups = rows;
      rebuildAdultSet();

      async function readTitles() {
        const list = await api('player_api.php', {action:streamAction}, {catalog:true,token});
        if (token !== catalogToken) return;
        if (!Array.isArray(list) || (list.length && !rows.length))
          throw Error('Não foi possível validar as categorias desta lista.');
        if(freeEmpty(k,list.length))return;
        items = list;
      }

      if (vod) {
        let pending = null;
        loadVodTitles = () => {
          if (!pending) pending = readTitles().then(() => {
            if (token !== catalogToken) return;
            const focus = document.activeElement;
            const refocus = $('vodCats').contains(focus);
            loadVodTitles = null;
            renderVodCats();
            if (refocus) Array.from($('vodCats').children).find(b => b.dataset.id === focus.dataset.id)?.focus();
            renderVodGrid();
          }).catch(err => {
            if (token !== catalogToken) return;
            if(!paidMode){logout({keepList:true});toast(freeFailure,5000);return;}
            pending = null;
            $('vodGrid').textContent = errorText(err);
            const retry = document.createElement('button');
            retry.textContent = 'Tentar novamente';
            retry.onclick = renderVodGrid;
            $('vodGrid').append(retry);
          });
        };
        vodSort = $('vodSort')?.value || 'added';
        renderVodCats();
        renderVodGrid();
        $('vodCats').querySelector('[data-id="all"]')?.focus();
      } else {
        await readTitles();
        if (token !== catalogToken) return;
        const saved=savedLive(),lastId=saved?.id;
        const last=items.find(x=>itemIdOf(x,'live')===lastId&&!hiddenItem(x,'live')&&!isAdultItem(x)&&recentLive().includes(lastId));
        if(last){
          const requested=String(saved.category||'all');
          if(!adultCats.has(requested)&&!hiddenCats('live').has(requested)){
            selectedCategory=requested;
            if(!filterByCategory(items).some(x=>itemIdOf(x,'live')===lastId))selectedCategory='all';
          }
          activeItem=last;previewStreamKey=lastId;
        }
        renderCategories();renderVerticalList(items,last?lastId:null);
        if(last){const selected=Array.from($('items').children).find(b=>b.dataset.nativeItem===lastId);selected?.focus();selected?.scrollIntoView({block:'nearest'});playStream(last,'live');loadChannelEpg(last);}

      }
    } catch (e) {
      if (token !== catalogToken) return;
      cancelCatalogs();
      if(!paidMode){logout({keepList:true});toast(freeFailure,5000);return;}
      const msg = errorText(e);
      $('playerMessage').textContent = msg;
      if (vod) {
        $('vodCats').innerHTML = '';
        $('vodGrid').innerHTML = `<div class="vod-loading" style="color:#fca5a5">${esc(msg)}</div>`;
      } else {
        $('categories').innerHTML = '';
        $('items').innerHTML = `<div style="padding:14px;color:#fca5a5">${esc(msg)}</div>`;
      }
      const retry = document.createElement('button');
      retry.textContent = 'Tentar novamente';
      retry.onclick = () => openCatalog(k);
      $(vod ? 'vodGrid' : 'items').append(retry);
    }
  }

  function renderCategories() {
    const c = $('categories');
    c.innerHTML = '';

    // Contar itens por categoria
    visibleLiveIds.clear();
    const hidden = hiddenCats(kind);
    const counts = Object.create(null);
    let total = 0;
    (items || []).forEach(it => {
      if(hiddenItem(it,kind,hidden))return;if(!isAdultItem(it))total++;
      if(!isAdultItem(it))visibleLiveIds.add(itemIdOf(it,'live'));
      const cid = String(it.category_id ?? '');
      if (cid) counts[cid] = (counts[cid] || 0) + 1;
      // Alguns servidores Xtream retornam category_ids como array
      if (Array.isArray(it.category_ids)) {
        it.category_ids.forEach(subId => {
          const sKey = String(subId);
          if (sKey && sKey !== cid) counts[sKey] = (counts[sKey] || 0) + 1;
        });
      }
    });

    const addCatBtn = (id, label, count) => {
      const b = document.createElement('button');
      b.dataset.v11Cat=id; if (selectedCategory === id) b.classList.add('selected');
      b.innerHTML = `<span class="cat-name">${esc(lockLabel(id, label))}</span><span class="cat-count">${count}</span>`;
      b.onclick = async () => {
        if (id !== selectedCategory && adultCats.has(id)) {
          if (!(await askAdultPin())) return;
        }
        selectedCategory = id;
        c.querySelectorAll('button').forEach(x=>x.classList.toggle('selected',x===b));
        renderVerticalList(items);
      };
      c.append(b);
    };

    addCatBtn('__fav','Favoritos',[...getFavs('live')].filter(id=>visibleLiveIds.has(id)).length);
    addCatBtn('__recent','Últimos assistidos',recentLive().filter(id=>visibleLiveIds.has(id)).length);
    addCatBtn('all', 'Todos', total);

    (groups || []).forEach(g => {
      const gid = String(g.category_id);
      if(hidden.has(gid))return;
      const cnt = counts[gid] || 0;
      addCatBtn(gid, g.category_name || g.name || 'Sem nome', cnt);
    });
  }

  function filterByCategory(list) {
    const hidden=hiddenCats(kind);
    list=(list||[]).filter(x=>!hiddenItem(x,kind,hidden));
    if(selectedCategory==='__fav'){const fav=getFavs('live');return list.filter(x=>!isAdultItem(x)&&fav.has(itemIdOf(x,'live')));}
    if(selectedCategory==='__recent'){const r=recentLive();return list.filter(x=>!isAdultItem(x)&&r.includes(itemIdOf(x,'live'))).sort((a,b)=>r.indexOf(itemIdOf(a,'live'))-r.indexOf(itemIdOf(b,'live')));}
    if (selectedCategory === 'all') return list.filter(x => !isAdultItem(x));
    return (list || []).filter(x => {
      if (!adultCats.has(selectedCategory) && isAdultItem(x)) return false;
      if (String(x.category_id) === selectedCategory) return true;
      if (Array.isArray(x.category_ids) && x.category_ids.map(String).includes(selectedCategory)) return true;
      return false;
    });
  }

  function renderVerticalList(list,restoreId=null) {
    const c = $('items');
    c.innerHTML = '';
    c.onscroll = null;
    const query = normTxt($('search').value).trim();
    const categoryItems = filterByCategory(list);
    const filtered = query ? categoryItems.filter(x=>!isAdultItem(x)&&normTxt(x.name || x.title).includes(query)) : categoryItems;
    if(kind === "live") nativeLiveQueue = filtered;

    if (!filtered.length) {
      c.innerHTML = '<div style="padding:14px;color:#94a3b8">Nenhum conteúdo encontrado nesta pasta.</div>';
      return;
    }

    const rank=restoreId?filtered.findIndex(x=>itemIdOf(x,'live')===restoreId):-1;
    let start=rank>=100?Math.floor(rank/100)*100:0,offset=start;
    const more=document.createElement('button'),earlier=document.createElement('button');more.type=earlier.type='button';
    function earlierLabel(){earlier.textContent='Carregar canais anteriores ('+start+')';}
    function prependBatch(){if(!start)return;const focused=document.activeElement===earlier;earlier.remove();const end=start;start=Math.max(0,start-100);const frag=document.createDocumentFragment();for(let i=start;i<end;i++)appendItemButton(frag,filtered[i],i+1);const first=frag.firstChild;c.prepend(frag);if(start){earlierLabel();c.prepend(earlier);}if(focused)first?.focus();}
    earlier.onclick=prependBatch;
    const appendBatch = () => {
      const moveFocus=document.activeElement===more;more.remove();const batch=document.createDocumentFragment();const stop=Math.min(offset+100,filtered.length);
      while(offset<stop){appendItemButton(batch,filtered[offset],offset+1);offset++;}const first=batch.firstChild;c.append(batch);
      if(offset<filtered.length){more.textContent='Carregar mais canais ('+(filtered.length-offset)+')';c.append(more);}
      if(moveFocus)first?.focus();
    };
    more.onclick=appendBatch;
    c.onscroll=()=>{if(offset<filtered.length&&c.scrollTop+c.clientHeight>=c.scrollHeight-120)appendBatch();};
    if(start){earlierLabel();c.append(earlier);}appendBatch();

  }

  function appendItemButton(container, x, num) {
    const b = document.createElement('button');
    const itemKey = String(x.stream_id || x.series_id || x.id || num);
    b.dataset.nativeItem = itemKey;
    if (activeItem && String(activeItem.stream_id || activeItem.series_id || activeItem.id) === itemKey) {
      b.classList.add('active-item');
    }

    const numSpan = document.createElement('span');
    numSpan.className = 'item-num';
    numSpan.textContent = x.num || num;

    const thumbUrl = x.stream_icon || x.cover || '';
    const img = document.createElement('img');
    if (thumbUrl) {
      img.src = thumbUrl;
      img.loading = 'lazy';
      img.onerror = () => { img.style.display = 'none'; };
    } else {
      img.style.display = 'none';
    }

    const span = document.createElement('span');
    span.className = 'item-title';
    span.textContent = x.name || x.title || 'Sem título';

    b.append(numSpan, img, span);
    if(kind==='live'){
      const star=document.createElement('span');star.className='m25-favorite-star';star.textContent='★';star.hidden=!getFavs('live').has(itemKey);star.setAttribute('aria-hidden','true');b.append(star);
      b.addEventListener('focus',()=>focusEpg(x,b));
      b.addEventListener('blur',()=>{clearTimeout(epgTimer);epgSequence++;});
    }

    b.onclick = () => {
      $('items').querySelector('.active-item')?.classList.remove('active-item');
      b.classList.add('active-item');

      if (kind === 'live') {
        // Se o canal JÁ está aberto na prévia, clicar novamente abre em TELA CHEIA!
        if (previewStreamKey === itemKey && $('video').getAttribute('src')) {
          enterFullScreen();
          return;
        }
        activeItem = x;
        previewStreamKey = itemKey;
        playStream(x, 'live');
        loadChannelEpg(x);
      } else if (kind === 'movies') {
        activeItem = x;
        openMovieDetails(x);
      } else if (kind === 'series') {
        activeItem = x;
        openSeriesDetails(x);
      }
    };

    if(kind==='live'){
      let timer=null,held=false,sx=0,sy=0;const clear=()=>{clearTimeout(timer);timer=null;};
      const favorite=()=>{if(held)return;held=true;clear();const on=toggleFav('live',itemKey);b.querySelector('.m25-favorite-star').hidden=!on;syncFavBtns();nativeSync();const count=$('categories').querySelector('[data-v11-cat="__fav"] .cat-count');if(count)count.textContent=[...getFavs('live')].filter(id=>visibleLiveIds.has(id)).length;
        if(!on&&selectedCategory==='__fav'){const next=b.nextElementSibling||b.previousElementSibling;b.remove();next?.focus();}
      };
      b.addEventListener('keydown',e=>{
        if(e.key==='Enter' || e.key===' '){if(!e.repeat){clear();held=false;timer=setTimeout(favorite,650);}e.preventDefault();e.stopPropagation();}
      });
      b.addEventListener('keyup',e=>{if(e.key==='Enter'||e.key===' '){clear();e.preventDefault();e.stopPropagation();if(!held)b.click();}});
      b.addEventListener('blur',clear);
      b.addEventListener('contextmenu',e=>{e.preventDefault();favorite();});b.addEventListener('pointerdown',e=>{held=false;sx=e.clientX;sy=e.clientY;timer=setTimeout(favorite,650);});b.addEventListener('pointermove',e=>{if(Math.hypot(e.clientX-sx,e.clientY-sy)>10)clear();});['pointerup','pointercancel','pointerleave'].forEach(e=>b.addEventListener(e,clear));b.addEventListener('click',e=>{if(held){e.preventDefault();e.stopImmediatePropagation();held=false;}},true);
    }
    container.append(b);
  }

  // ==========================================================================
  // FILMES / SÉRIES — LAYOUT ESTILO IBO PRO
  // (categorias à esquerda, grade de pôsteres, detalhes e player em tela cheia)
  // ==========================================================================
  let vodCat = 'all';
  let vodSort = 'added';
  let vodQuery = '';
  let vodList = [];
  let vodRendered = 0;
  const VOD_CHUNK = 60;
  let vodDetailOpen = false;
  let detailToken = 0;
  let detailReturnFocus = null;
  let currentVod = null;       // { kind, item, streamId, name, ext, posKey, resId, seriesId, epIdx }
  let vodEpisodes = [];        // lista plana de episódios da série aberta
  let vodEnteredFs = false;
  let pendingSeek = 0;
  let lastPosSave = 0;

  const isVod = () => kind === 'movies' || kind === 'series';
  const isVodFull = () => !!($('videoContainer') && $('videoContainer').classList.contains('vod-full'));

  function pref(k,d){return (window.XTAndroidPrefs||{})[k]??lsGet('xt_v11_'+k,d);}
  function hiddenName(k){return 'xt_hidden|'+userKey()+'|'+k;}
  function hiddenCats(k){return new Set(lsGet(hiddenName(k),[]).map(String));}
  function hiddenItem(x,k,h=hiddenCats(k)){return h.has(String(x.category_id))||(Array.isArray(x.category_ids)&&x.category_ids.some(i=>h.has(String(i))));}
  function recentLive(){return lsGet('xt_recent|'+userKey(),[]).map(String);}
  function rememberLive(x){if(isAdultItem(x)||hiddenItem(x,'live'))return;const id=itemIdOf(x,'live');if(id)lsSet('xt_recent|'+userKey(),[id,...recentLive().filter(i=>i!==id)].slice(0,50));}
  async function categorySettings(){
    if(!creds)return;
    const cats=[];for(const [k,label,act] of [['live','TV ao vivo','get_live_categories'],['movies','Filmes','get_vod_categories'],['series','Séries','get_series_categories']]){
      try{const data=await api('player_api.php',{action:act});if(Array.isArray(data))cats.push({k,label,rows:data.filter(c=>!isAdultName(c.category_name||c.name))});}catch(_){}
    }
    const modal=document.createElement('div');modal.className='v11-category-modal';const content=document.createElement('div');modal.append(content);const h=document.createElement('h3');h.textContent='Ocultação de categorias';content.append(h);
    const checks=[];cats.forEach(g=>{const hidden=hiddenCats(g.k);const t=document.createElement('h4');t.textContent=g.label;content.append(t);g.rows.forEach(r=>{const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';const id=String(r.category_id);c.checked=hidden.has(id);l.append(c,document.createTextNode(String(r.category_name||r.name||'Sem nome')));checks.push({k:g.k,id,c});content.append(l);});});
    const save=document.createElement('button'),cancel=document.createElement('button');save.textContent='Salvar';cancel.textContent='Cancelar';save.className='primary';save.onclick=()=>{cats.forEach(g=>lsSet(hiddenName(g.k),checks.filter(r=>r.k===g.k&&r.c.checked).map(r=>r.id)));modal.remove();if($('catalogScreen').classList.contains('active'))openCatalog(kind);toast('Preferências salvas.',2000);};cancel.onclick=()=>modal.remove();content.append(save,cancel);document.body.append(modal);cancel.focus();
  }
  window.XTCategorySettings=categorySettings;
  window.XTApplyPrefs=(p)=>{window.XTAndroidPrefs=p;document.documentElement.classList.toggle('m21-light',!!p.performanceLight);
    const serverLine=document.querySelector('#homeScreen .js-server-name');
    if(serverLine){
      let badge=$('m19DnsBadge');
      if(!badge){badge=document.createElement('span');badge.id='m19DnsBadge';serverLine.after(badge);}
      const name={cloudflare:'Cloudflare',google:'Google',quad9:'Quad9'}[p.dns];
      badge.hidden=!name;
      badge.textContent=name?'DNS '+name:'';
    }
    Object.entries(p).forEach(([k,v])=>lsSet('xt_v11_'+k,v));if(pipItem){pipSize();}applyLanguage();if(inSession)updateUserDisplays();window.dispatchEvent(new Event('m25Language'));};
  function nativeSettings(){XTAndroid.settings();}
  function applyLanguage(scope=document.body){
    const lang=pref('lang','pt');
    if(document.hidden) return;
    if(scope===document.body)lastAppliedLanguage=lang;
    const dictionary={
      'Desempenho do aplicativo':['App performance','Rendimiento de la aplicación'],'Conta':['Account','Cuenta'],'Servidores':['Servers','Servidores'],'Atualizar':['Refresh','Actualizar'],'Idioma':['Language','Idioma'],'Formato de transmissão':['Stream format','Formato de transmisión'],'Multitela':['Multiscreen','Multipantalla'],'Limpar cache':['Clear cache','Limpiar caché'],'Formato de tela':['Aspect ratio','Formato de pantalla'],'Áudio / Legendas':['Audio / Subtitles','Audio / Subtítulos'],'Diagnóstico':['Diagnostics','Diagnóstico'],'Configurações':['Settings','Configuración'],'TV ao vivo':['Live TV','TV en vivo'],'TV AO VIVO':['LIVE TV','TV EN VIVO'],'Filmes':['Movies','Películas'],'FILMES':['MOVIES','PELÍCULAS'],'Séries':['Series','Series'],'SÉRIES':['SERIES','SERIES'],'Favoritos':['Favorites','Favoritos'],'Últimos assistidos':['Recently watched','Vistos recientemente'],'Todos':['All','Todos'],'Trocar lista':['Switch playlist','Cambiar lista'],'Trocar de servidor / conta':['Switch server / account','Cambiar servidor / cuenta'],'Sair':['Exit','Salir'],'Voltar':['Back','Volver'],'Voltar para Home':['Back to Home','Volver al inicio'],'Recarregar portal':['Reload portal','Recargar portal'],'Jogos':['Games','Juegos'],'Rádio':['Radio','Radio'],'Buscar':['Search','Buscar'],'Atualizar ativação':['Refresh activation','Actualizar activación'],'↻ Atualizar ativação':['↻ Refresh activation','↻ Actualizar activación'],'Servidores pagos':['Paid servers','Servidores de pago'],'Acessar':['Open','Acceder'],'Entrar':['Sign in','Entrar'],'Renovar':['Renew','Renovar'],'Teste automático':['Free trial','Prueba gratis'],'▶ Acesse grátis':['▶ Free access','▶ Acceso gratis'],'Cancelar':['Cancel','Cancelar'],'Salvar':['Save','Guardar'],'Ocultação de categorias':['Hide categories','Ocultar categorías'],'Retomar para Assistir':['Continue watching','Continuar viendo'],'Servidor Conectado:':['Connected server:','Servidor conectado:'],'Usuário:':['User:','Usuario:'],'Validade da Lista:':['Playlist expires:','Vencimiento de lista:']};
    const m=new Map();for(const [pt,arr] of Object.entries(dictionary)){m.set(pt,pt);arr.forEach(x=>m.set(x,pt));}
    const walker=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT);let n;while(n=walker.nextNode()){const v=n.nodeValue.trim(),pt=m.get(v);if(!pt||!dictionary[pt])continue;if(['SCRIPT','STYLE'].includes(n.parentElement?.tagName))continue;const next=lang==='en'?dictionary[pt][0]:lang==='es'?dictionary[pt][1]:pt;if(v!==next)n.nodeValue=n.nodeValue.replace(v,next);}
  }
  // ---- Armazenamento local (favoritos, retomar, posição) -------------------
  function userKey() { return normalize(server) + '|' + (creds ? creds.username : ''); }
  function lsGet(name, def) {
    try { const v = JSON.parse(localStorage.getItem(name) || 'null'); return v == null ? def : v; } catch (_) { return def; }
  }
  function lsSet(name, val) { try { localStorage.setItem(name, JSON.stringify(val)); } catch (_) {} }
  const favName = k => 'xt_fav|' + userKey() + '|' + k;
  const resName = k => 'xt_res|' + userKey() + '|' + k;
  const posName = () => 'xt_pos|' + userKey();

  function itemIdOf(x, k) {
    return String(k === 'series' ? (x.series_id ?? x.id ?? '') : (x.stream_id ?? x.id ?? ''));
  }
  function getFavs(k) { return new Set((lsGet(favName(k), []) || []).map(String)); }
  function toggleFav(k, id) {
    const f = getFavs(k);
    if (f.has(id)) f.delete(id); else f.add(id);
    lsSet(favName(k), [...f]);
    return f.has(id);
  }
  function getRes(k) { return lsGet(resName(k), {}) || {}; }
  function setRes(k, obj) { lsSet(resName(k), obj); }
  function getPosMap() { return lsGet(posName(), {}) || {}; }
  function getPos(key) { return Number(getPosMap()[key]) || 0; }
  function setPos(key, val) {
    const m = getPosMap();
    if (val == null) delete m[key]; else m[key] = val;
    lsSet(posName(), m);
  }

  // ---- Barra lateral de categorias ----------------------------------------
  function renderVodCats() {
    const c = $('vodCats');
    c.innerHTML = '';

    const hidden = hiddenCats(kind);
    const counts = Object.create(null);
    let total = 0;
    (items || []).forEach(it => {
      if(hiddenItem(it,kind,hidden))return;if(!isAdultItem(it))total++;
      const cid = String(it.category_id ?? '');
      if (cid) counts[cid] = (counts[cid] || 0) + 1;
      if (Array.isArray(it.category_ids)) {
        it.category_ids.forEach(subId => {
          const sKey = String(subId);
          if (sKey && sKey !== cid) counts[sKey] = (counts[sKey] || 0) + 1;
        });
      }
    });

    const add = (id, label, count) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.id = id;
      b.dataset.label = label;
      if (vodCat === id) b.classList.add('selected');
      b.innerHTML = `<span class="cat-name">${esc(lockLabel(id, label))}</span><span class="cat-count">${loadVodTitles ? '' : count}</span>`;
      b.onclick = async () => {
        if (id !== vodCat && adultCats.has(id)) {
          if (!(await askAdultPin())) return;
        }
        vodCat = id;
        c.querySelectorAll('button').forEach(x => x.classList.toggle('selected', x.dataset.id === id));
        renderVodGrid();
      };
      c.append(b);
    };

    add('__resume', 'Retomar para Assistir', 0);
    add('all', 'Todos', total);
    add('__fav', 'Favorito', 0);
    (groups || []).forEach(g => {
      const gid = String(g.category_id);
      if(hidden.has(gid))return;
      add(gid, g.category_name || g.name || 'Sem nome', counts[gid] || 0);
    });
    if (!loadVodTitles) refreshVodSpecialCounts();
  }

  function refreshVodSpecialCounts() {
    const c = $('vodCats');
    if (!c || !isVod()) return;
    const ids = new Set((items || []).map(x => itemIdOf(x, kind)));
    const favCount = [...getFavs(kind)].filter(id => ids.has(id)).length;
    const resCount = Object.keys(getRes(kind)).filter(id => ids.has(id)).length;
    const setCount = (id, n) => {
      const b = c.querySelector(`button[data-id="${id}"] .cat-count`);
      if (b) b.textContent = n;
    };
    setCount('__fav', favCount);
    setCount('__resume', resCount);
  }

  // ---- Lista: filtro + ordenação ------------------------------------------
  function applyVodFilter() {
    const hidden = hiddenCats(kind);
    let list = (items||[]).filter(x=>!hiddenItem(x,kind,hidden));
    if (vodCat === 'all' || vodCat === '__fav' || vodCat === '__resume' || vodQuery) list = list.filter(x => !isAdultItem(x));
    if (vodCat === '__fav') {
      const f = getFavs(kind);
      list = list.filter(x => f.has(itemIdOf(x, kind)));
    } else if (vodCat === '__resume') {
      const r = getRes(kind);
      list = list.filter(x => r[itemIdOf(x, kind)])
        .sort((a, b) => (r[itemIdOf(b, kind)] || 0) - (r[itemIdOf(a, kind)] || 0));
    } else if (vodCat !== 'all') {
      list = list.filter(x => {
        if (!adultCats.has(vodCat) && isAdultItem(x)) return false;
        if (String(x.category_id) === vodCat) return true;
        return Array.isArray(x.category_ids) && x.category_ids.map(String).includes(vodCat);
      });
    }

    if (vodQuery) {
      list = list.filter(x => normTxt(x.name || x.title).includes(vodQuery));
    }

    if (vodCat !== '__resume') {
      const nameOf = x => String(x.name || x.title || '');
      const rate = x => Number(x.rating_5based || x.rating || 0) || 0;
      const added = x => Number(x.added || x.last_modified || 0) || 0;
      list = list.slice();
      if (vodSort === 'az') list.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'pt', { sensitivity: 'base' }));
      else if (vodSort === 'za') list.sort((a, b) => nameOf(b).localeCompare(nameOf(a), 'pt', { sensitivity: 'base' }));
      else if (vodSort === 'rating') list.sort((a, b) => rate(b) - rate(a));
      else list.sort((a, b) => added(b) - added(a));
    }
    return list;
  }

  function vodCatLabel() {
    if (vodCat === 'all') return 'Todos';
    if (vodCat === '__fav') return 'Favorito';
    if (vodCat === '__resume') return 'Retomar para Assistir';
    const g = (groups || []).find(x => String(x.category_id) === vodCat);
    return g ? (g.category_name || g.name || '') : '';
  }

  for(const id of ['search','vodSearchBtn'])$(id)?.addEventListener('mouseenter',e=>e.currentTarget.focus());
  function renderVodGrid() {
    const grid = $('vodGrid');
    if (vodCat === null && vodQuery) vodCat = 'all';
    if (vodCat === null || loadVodTitles) {
      grid.textContent = vodCat === null ? 'Escolha uma pasta.' : 'Carregando títulos…';
      if (vodCat !== null) loadVodTitles();
      return;
    }
    vodList = applyVodFilter();
    vodRendered = 0;
    grid.innerHTML = '';
    grid.scrollTop = 0;
    $('vodTitle').textContent = `${vodCatLabel().toUpperCase()}(${vodList.length})`;

    if (!vodList.length) {
      grid.innerHTML = '<div class="vod-loading">Nenhum conteúdo encontrado.</div>';
      return;
    }
    appendVodChunk();
    // preenche a área visível caso a primeira leva não cubra a tela
    let guard = 0;
    while (grid.clientHeight > 0 && grid.scrollHeight <= grid.clientHeight + 120 && vodRendered < vodList.length && guard++ < 20) {
      appendVodChunk();
    }
  }

  function appendVodChunk() {
    const grid = $('vodGrid');
    const end = Math.min(vodList.length, vodRendered + VOD_CHUNK);
    const frag = document.createDocumentFragment();
    for (let i = vodRendered; i < end; i++) frag.append(makeVodCard(vodList[i]));
    grid.append(frag);
    vodRendered = end;
  }

  function maybeLoadMoreVod() {
    const grid = $('vodGrid');
    if (vodRendered >= vodList.length) return;
    if (grid.scrollTop + grid.clientHeight >= grid.scrollHeight - 500) appendVodChunk();
  }

  function makeVodCard(x) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'vod-card';
    const name = x.name || x.title || 'Sem título';
    const poster = x.stream_icon || x.cover || '';

    const wrap = document.createElement('div');
    wrap.className = 'vod-poster';
    wrap.dataset.ph = (name.trim()[0] || '?').toUpperCase();
    if (poster) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.alt = '';
      img.src = poster;
      img.onerror = () => { img.remove(); wrap.classList.add('noimg'); };
      wrap.append(img);
    } else {
      wrap.classList.add('noimg');
    }

    const t = document.createElement('div');
    t.className = 'vod-card-title';
    t.textContent = name;

    b.append(wrap, t);
    if(kind==='series' && vodQuery.trim()){
      const ids=new Set([x.category_id,...(Array.isArray(x.category_ids)?x.category_ids:[])].map(String));
      const folder=(groups||[]).find(g=>ids.has(String(g.category_id)));
      if(folder){const label=document.createElement('small');label.textContent=folder.category_name||folder.name||'';b.append(label);}
    }
    b.title = name;
    let hold=0,held=false;
    b.onkeydown=e=>{if(e.key!=='Enter')return;e.preventDefault();e.stopPropagation();if(e.repeat)return;held=false;
      hold=setTimeout(()=>{held=true;const id=itemIdOf(x,kind);MollyTools.ask(getFavs(kind).has(id)?'Remover dos favoritos?':'Adicionar aos favoritos?',()=>{toggleFav(kind,id);renderVodGrid();});},650);};
    b.onkeyup=e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(hold);if(!held)openVodDetail(x,b);}};
    b.onblur=()=>clearTimeout(hold);
    b.onclick=()=>openVodDetail(x,b);
    return b;
  }

  // ---- Eventos fixos da tela ----------------------------------------------
  if ($('vodGrid')) {
    $('vodGrid').addEventListener('scroll', maybeLoadMoreVod, { passive: true });
    $('vodGrid').addEventListener('focusin', maybeLoadMoreVod);
  }
  if ($('vodSort')) {
    $('vodSort').onchange = () => { vodSort = $('vodSort').value; renderVodGrid(); };
  }
  if ($('vodBackBtn')) {
    $('vodBackBtn').onclick = () => { stopVideo(); show('homeScreen'); };
  }
  if ($('vodSearchBtn')) {
    $('vodSearchBtn').onclick = () => { const s = $('search'); if (s) { s.focus(); s.select(); } };
  }

  // ---- Tela de detalhes ----------------------------------------------------
  function closeVodDetail() {
    detailToken++;
    vodDetailOpen = false;
    const d = $('vodDetail');
    if (d) { d.classList.add('hidden'); d.innerHTML = ''; }
    if (detailReturnFocus && document.body.contains(detailReturnFocus)) {
      try { detailReturnFocus.focus({ preventScroll: true }); } catch (_) {}
    }
    detailReturnFocus = null;
  }

  function line(label, value) {
    const v = String(value ?? '').trim();
    if (!v || v === '0' || v === 'null') return '';
    return `<div class="vd-line"><b>${esc(label)}:</b> ${esc(v)}</div>`;
  }

  async function openVodDetail(x, fromEl) {
    const k = kind;
    const myToken = ++detailToken;
    detailReturnFocus = fromEl || document.activeElement;
    vodDetailOpen = true;

    const id = itemIdOf(x, k);
    const name = x.name || x.title || (k === 'series' ? 'Série' : 'Filme');
    const cover = x.stream_icon || x.cover || '';
    const d = $('vodDetail');
    d.classList.remove('hidden');
    d.innerHTML = `
      <div class="vod-detail-bg">${cover ? `<img src="${esc(cover)}" alt="">` : ''}</div>
      <div class="vod-detail-scroll">
        <div class="vd-server js-server-name"></div>
        <button type="button" class="vd-back" id="vdBack"><span class="vs-ico">&#8249;</span> Voltar</button>
        <div class="vd-main">
          <div class="vd-poster">${cover ? `<img src="${esc(cover)}" alt="">` : '<div class="vd-poster-ph"></div>'}</div>
          <div class="vd-info">
            <h2>${esc(name)}</h2>
            <div class="vd-meta" id="vdMeta">Carregando detalhes...</div>
            <div class="vd-actions">
              <button type="button" class="primary" id="vdPlay">&#9654; Assistir</button>
              <button type="button" id="vdFav" class="vd-fav"></button>
            </div>
            <div class="vd-plot" id="vdPlot"></div>
            <div id="vdExtra"></div>
          </div>
        </div>
        <div id="vdSeasons"></div>
      </div>`;

    $('vdBack').onclick = closeVodDetail;
    updateServerLabels();

    const paintFav = () => {
      const on = getFavs(k).has(id);
      const b = $('vdFav');
      if (!b) return;
      b.textContent = on ? '★ Favorito' : '☆ Favoritar';
      b.classList.toggle('on', on);
    };
    paintFav();
    $('vdFav').onclick = () => {
      toggleFav(k, id);
      paintFav();
      refreshVodSpecialCounts();
      if (vodCat === '__fav') renderVodGrid();
    };

    if (k === 'movies') {
      let ext = x.container_extension || 'mp4';
      const play = () => startVod({
        kind: 'movies', item: x, streamId: x.stream_id || x.id, name, ext,
        posKey: 'movie:' + id, resId: id
      });
      $('vdPlay').onclick = play;
      $('vdPlay').focus();
      if (getPos('movie:' + id) > 10) $('vdPlay').innerHTML = '&#9654; Continuar';

      try {
        const info = await api('player_api.php', { action: 'get_vod_info', vod_id: x.stream_id });
        if (myToken !== detailToken) return;
        const i = info.info || {};
        const m = info.movie_data || {};
        ext = m.container_extension || ext;
        const bits = [
          i.releasedate || i.year || x.year,
          (i.rating || x.rating) ? '★ ' + (i.rating || x.rating) : '',
          i.duration
        ].filter(Boolean).map(esc);
        $('vdMeta').innerHTML = bits.join(' &nbsp;•&nbsp; ') || '&nbsp;';
        $('vdPlot').textContent = i.plot || i.description || 'Sinopse não disponível.';
        $('vdExtra').innerHTML = line('Gênero', i.genre) + line('Diretor', i.director) + line('Elenco', i.cast || i.actors);
      } catch (_) {
        if (myToken !== detailToken) return;
        $('vdMeta').textContent = '';
        $('vdPlot').textContent = '';
      }
      return;
    }

    // ----- Série -----
    $('vdMeta').innerHTML = [x.releaseDate || x.year, x.rating ? '★ ' + x.rating : ''].filter(Boolean).map(esc).join(' &nbsp;•&nbsp; ') || '&nbsp;';
    $('vdPlot').textContent = x.plot || '';
    $('vdPlay').disabled = true;
    $('vdSeasons').innerHTML = '<div class="vod-loading">Carregando temporadas e episódios...</div>';
    $('vdFav').focus();

    try {
      const data = await api('player_api.php', { action: 'get_series_info', series_id: x.series_id });
      if (myToken !== detailToken) return;
      const si = data.info || {};
      $('vdMeta').innerHTML = [si.releaseDate || si.releasedate || x.releaseDate || x.year, (si.rating || x.rating) ? '★ ' + (si.rating || x.rating) : '', si.episode_run_time ? si.episode_run_time + ' min' : '']
        .filter(Boolean).map(esc).join(' &nbsp;•&nbsp; ') || '&nbsp;';
      $('vdPlot').textContent = si.plot || x.plot || 'Sinopse não disponível.';
      $('vdExtra').innerHTML = line('Gênero', si.genre) + line('Diretor', si.director) + line('Elenco', si.cast);

      const episodesObj = data.episodes || {};
      const seasonKeys = Object.keys(episodesObj).sort((a, b) => Number(a) - Number(b));
      const box = $('vdSeasons');
      if (!seasonKeys.length) {
        box.innerHTML = '<div class="vod-loading">Nenhum episódio encontrado para esta série.</div>';
        return;
      }

      vodEpisodes = [];
      const bySeason = {};
      seasonKeys.forEach(sn => {
        const eps = Array.isArray(episodesObj[sn]) ? episodesObj[sn] : Object.values(episodesObj[sn] || {});
        bySeason[sn] = eps.slice().sort((a,b) => Number(a.episode_num || 0) - Number(b.episode_num || 0)).map(ep => {
          const rec = { ep, season: sn, idx: vodEpisodes.length };
          vodEpisodes.push(rec);
          return rec;
        });
      });

      const playRec = rec => startVod(seriesCtx(x, id, name, rec));

      const lastEpId = String(getPosMap()['last:' + id] || '');
      let startRec = vodEpisodes.find(r => String(r.ep.id) === lastEpId) || null;
      let activeSeason = startRec ? startRec.season : seasonKeys[0];

      $('vdPlay').disabled = false;
      $('vdPlay').innerHTML = startRec ? '&#9654; Continuar' : '&#9654; Assistir';
      $('vdPlay').onclick = () => playRec(startRec || vodEpisodes[0]);
      $('vdPlay').focus();

      const paint = () => {
        const posMap = getPosMap();
        box.innerHTML = '';
        const tabs = document.createElement('div');
        tabs.className = 'vd-tabs';
        seasonKeys.forEach(sn => {
          const t = document.createElement('button');
          t.type = 'button';
          t.className = 'vd-tab' + (sn === activeSeason ? ' on' : '');
          t.textContent = 'Temporada ' + sn;
          t.onclick = () => { activeSeason = sn; paint(); const f = box.querySelector('.vd-tab.on'); if (f) f.focus(); };
          tabs.append(t);
        });
        box.append(tabs);

        const list = document.createElement('div');
        list.className = 'vd-eps';
        (bySeason[activeSeason] || []).forEach(rec => {
          const ep = rec.ep;
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'vd-ep' + (String(ep.id) === lastEpId ? ' last' : '');
          const num = ep.episode_num ? 'E' + String(ep.episode_num).padStart(2, '0') : '';
          const dur = (ep.info && ep.info.duration) ? ep.info.duration : '';
          const key='ep:'+ep.id, seconds=Number(posMap[key])||0;
          const duration=Number(posMap['duration:'+key]||ep.info?.duration_secs)||0;
          const complete=!!posMap['done:'+key];
          const poster=ep.info?.movie_image||cover||si.cover;
          b.innerHTML=(poster?'<img class="episode-thumb" loading="lazy" alt="" src="'+esc(poster)+'">':'')+
            '<span class="vd-ep-num">'+esc(num)+'</span><span class="vd-ep-title">'+esc(ep.title||('Episódio '+(ep.episode_num||'')))+'</span><span class="vd-ep-dur">'+(complete?'✓ Concluído · ':'')+esc(dur)+'</span>';
          const thumb=b.querySelector('img');
          if(thumb)thumb.onerror=()=>{thumb.onerror=()=>thumb.remove();if(cover && poster!==cover)thumb.src=cover;else thumb.remove();};
          if(!complete && seconds>5){const bar=document.createElement('progress');bar.setAttribute('aria-label','Progresso do episódio');if(duration){bar.max=duration;bar.value=seconds;}b.querySelector('.vd-ep-title').append(bar);}
          b.onclick = () => playRec(rec);
          list.append(b);
        });
        box.append(list);
      };
      paint();
      // guarda a função para repintar ao fechar o player (marca episódios iniciados)
      d._repaint = () => { startRec = vodEpisodes.find(r => String(r.ep.id) === String(getPosMap()['last:' + id])) || startRec; paint(); };
    } catch (e) {
      if (myToken !== detailToken) return;
      $('vdSeasons').innerHTML = `<div class="vod-loading" style="color:#fca5a5">Erro ao carregar episódios: ${esc(errorText(e))}</div>`;
    }
  }

  // ---- Player em tela cheia (filmes / séries) ------------------------------
  function seriesCtx(item, id, baseName, rec) {
    const ep = rec.ep;
    return {
      kind: 'series', item, baseName, streamId: ep.id,
      name: `${baseName} - T${rec.season} E${ep.episode_num || ''}${ep.title ? ' - ' + ep.title : ''}`,
      ext: ep.container_extension || 'mp4',
      posKey: 'ep:' + ep.id, resId: id, seriesId: id, epIdx: rec.idx
    };
  }

  async function startVod(ctx) {
    if(nativeEpisodePending || !ctx || !ctx.item || hiddenItem(ctx.item,ctx.kind)) return;
    nativeEpisodePending = true;
    const original = currentVod, originalCatalog = catalogToken, originalDetail=detailToken;
    try {
    const savedPosition=getPos(ctx.posKey);let resume=savedPosition>10?savedPosition:0;
    if(resume>0){const choice=await XTAndroid.resumeChoice(resume);if(choice==='cancel')return;if(choice==='start'){setPos(ctx.posKey,null);resume=0;}}
    if(currentVod !== original || originalCatalog!==catalogToken || originalDetail!==detailToken) return;
    const v = $('video');
    const cont = $('videoContainer');
    const host = $('vodPlayerHost');
    if (!v || !cont || !host) return;

    currentVod = ctx;
    vodEnteredFs = (document.fullscreenElement || document.webkitFullscreenElement) === cont;

    // registra em "Retomar para Assistir" e lembra o último episódio
    if (!(isAdultItem(ctx.item) || isAdultName(ctx.name))) {
      const r = getRes(ctx.kind);
      r[ctx.resId] = Date.now();
      setRes(ctx.kind, r);
    }
    if (ctx.kind === 'series') setPos('last:' + ctx.seriesId, ctx.streamId);
    refreshVodSpecialCounts();

    host.classList.remove('hidden');
    if (!original) host.appendChild(cont);
    cont.classList.add('vod-full');
    v.controls = true;
    $('fsChannelTitle').textContent = ctx.name;
    $('vodPlayerMsg').textContent = '';
    updateVodNextBtn();

    pendingSeek = resume;
    lastPosSave = Date.now();

    playStream({ stream_id: ctx.streamId, name: ctx.name, container_extension: ctx.ext }, ctx.kind);

    // tenta tela cheia real do navegador (precisa vir de um clique do usuário)
    try {
      if(document.fullscreenElement===cont||document.webkitFullscreenElement===cont){showFsOverlayTemporarily();return;}
      const p = cont.requestFullscreen ? cont.requestFullscreen()
        : (cont.webkitRequestFullscreen ? cont.webkitRequestFullscreen() : null);
      if (p && p.catch) p.catch(() => {});
    } catch (_) {}

    showFsOverlayTemporarily();
    } finally { nativeEpisodePending = false; nativeSync(); }
  }

  function updateVodNextBtn() {
    const b = $('vodNextBtn');
    if (!b) return;
    const has = currentVod && currentVod.kind === 'series' && currentVod.epIdx != null &&
      currentVod.epIdx + 1 < vodEpisodes.length;
    b.classList.toggle('hidden', !has);
  }

  function playNextVodEpisode() {
    if (!currentVod || currentVod.kind !== 'series') return false;
    const next = vodEpisodes[currentVod.epIdx + 1];
    if (!next) return false;
    savePosNow();
    const prev = currentVod;
    startVod(seriesCtx(prev.item, prev.seriesId, prev.baseName, next));
    return true;
  }

  function savePosNow(finishedOk) {
    const v = $('video');
    if (!currentVod || !v) return;
    const dur = v.duration, t = v.currentTime;
    if (!isFinite(dur) || dur <= 0 || !isFinite(t)) return;
    if(currentVod.kind==='series'){
      const key=currentVod.posKey;
      const map=getPosMap();
      map['duration:'+key]=dur;
      if(finishedOk || (t>0 && dur-t<=Math.min(120,dur/2))){map['done:'+key]=true;delete map[key];}
      else if(t>5)map[key]=Math.floor(t);
      lsSet(posName(),map);return;
    }
    if (finishedOk || t > dur * 0.95) { setPos(currentVod.posKey, null); return; }
    if (t > 5) setPos(currentVod.posKey, Math.floor(t));
  }

  function askLeaveVod() {
    const watching = currentVod;
    if (!watching || MollyTools.dialog()) return;
    MollyTools.ask('Deseja sair da reprodução?', () => {
      if (currentVod === watching) closeVodPlayer();
    });
    nativeSync();
  }

  function closeVodPlayer() {
    const host = $('vodPlayerHost');
    const cont = $('videoContainer');
    if (!host || !cont || (!currentVod && host.classList.contains('hidden'))) return;

    savePosNow();
    vodEnteredFs = false;
    const ctx = currentVod;
    currentVod = null;
    pendingSeek = 0;

    const fe = document.fullscreenElement || document.webkitFullscreenElement;
    if (fe) {
      try {
        const p = document.exitFullscreen ? document.exitFullscreen() : (document.webkitExitFullscreen && document.webkitExitFullscreen());
        if (p && p.catch) p.catch(() => {});
      } catch (_) {}
    }

    stopVideo();
    const v = $('video');
    if (v) v.controls = false;
    cont.classList.remove('vod-full');
    const panel = $('videoPanel');
    if (panel) panel.insertBefore(cont, panel.firstChild);
    host.classList.add('hidden');
    if ($('vodPlayerMsg')) $('vodPlayerMsg').textContent = '';
    if ($('vodNextBtn')) $('vodNextBtn').classList.add('hidden');
    if ($('fsOverlay')) $('fsOverlay').classList.add('hidden');

    refreshVodSpecialCounts();
    if (vodCat === '__resume' && isVod() && $('vodGrid')) renderVodGrid();
    const d = $('vodDetail');
    if (ctx && vodDetailOpen && d && d._repaint) d._repaint();
    if (ctx && vodDetailOpen && $('vdPlay')) $('vdPlay').focus();
  }

  if ($('vodNextBtn')) {
    $('vodNextBtn').addEventListener('click', e => { e.stopPropagation(); playNextVodEpisode(); });
  }

  (function bindVideoEvents() {
    const v = $('video');
    if (!v) return;
    v.addEventListener('loadedmetadata', () => {
      if (pendingSeek > 0 && isFinite(v.duration) && pendingSeek < v.duration * 0.95) {
        try { v.currentTime = pendingSeek; } catch (_) {}
      }
      pendingSeek = 0;
    });
    v.addEventListener('timeupdate', () => {
      if (!currentVod) return;
      const now = Date.now();
      if (now - lastPosSave < 5000) return;
      lastPosSave = now;
      savePosNow();
    });
    v.addEventListener('ended', () => {
      if (!currentVod) return;
      savePosNow(true);
      if (currentVod.kind === 'movies') {
        const r = getRes('movies');
        delete r[currentVod.resId];
        setRes('movies', r);
        closeVodPlayer();
      } else if (!playNextVodEpisode()) {
        closeVodPlayer();
      }
    });
    v.addEventListener('error', () => {
      if (!currentVod || window.XTAndroid) return;
      const code = v.error ? v.error.code : 0;
      const txt = code === 4
        ? 'Não foi possível reproduzir: link indisponível ou formato não suportado pelo navegador.'
        : 'Não foi possível reproduzir este vídeo (erro de mídia ' + code + ').';
      playerFail(null, null, null, txt);
    });
    ['pointermove', 'touchstart'].forEach(ev => {
      const cont = $('videoContainer');
      if (cont) cont.addEventListener(ev, () => { if (isVodFull()) showFsOverlayTemporarily(); }, { passive: true });
    });
  })();

  // ==========================================================================
  // EPG DE CANAIS AO VIVO (DECODOBASE64 + HORÁRIOS)
  // ==========================================================================
  function decodeEpgText(str) {
    if (!str) return '';
    try {
      // Tenta decodificar Base64 UTF-8 (padrão Xtream Codes API para EPG)
      const bin = atob(str);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder('utf-8').decode(bytes);
    } catch (_) {
      return str;
    }
  }

  function formatEpgTime(item, isStart) {
    const tsVal = isStart ? item.start_timestamp : item.stop_timestamp;
    if (tsVal) {
      const d = new Date(Number(tsVal) * 1000);
      if (!isNaN(d.getTime())) {
        return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      }
    }
    const raw = isStart ? (item.start || '') : (item.end || item.stop || '');
    const m = raw.match(/(\d{2}:\d{2})/);
    return m ? m[1] : '';
  }

  async function loadChannelEpg(channel) {
    clearTimeout(epgTimer);const sequence=++epgSequence,scope=userKey();
    const valid=()=>sequence===epgSequence&&scope===userKey()&&kind==='live'&&$('catalogScreen').classList.contains('active');
    const titleEl = $('epgChannelName');
    const listEl = $('epgList');
    titleEl.textContent = channel.name || 'Programação';
    listEl.innerHTML = '<div style="color:#94a3b8">Carregando guia de programação...</div>';

    try {
      const key=epgKey(channel),cached=epgCached(channel);let data;
      if(cached?.until>Date.now())data=cached.data;
      else if(epgSeed?.id===String(channel.stream_id)&&epgSeed.until>Date.now()){data=epgSeed.data;if(!isAdultItem(channel)&&!hiddenItem(channel,'live'))storeEpg(channel,data);}
      else {
        let pending=epgPending.get(key);
        if(!pending){pending=api('player_api.php',{action:'get_short_epg',stream_id:channel.stream_id,limit:8},{noRefresh:true}).finally(()=>epgPending.delete(key));epgPending.set(key,pending);}
        try{data=await pending;if(scope===userKey()&&!isAdultItem(channel)&&!hiddenItem(channel,'live'))storeEpg(channel,data);}catch(e){if(cached?.data)data=cached.data;else throw e;}
      }
      if(!valid())return;
      const listings = data.epg_listings || [];
      if (!listings.length) {
        listEl.innerHTML = '<div style="color:#94a3b8">Sem informações de EPG disponíveis para este canal.</div>';
        return;
      }

      listEl.innerHTML = '';
      listings.forEach((ep, index) => {
        const startStr = formatEpgTime(ep, true);
        const endStr = formatEpgTime(ep, false);
        const progTitle = decodeEpgText(ep.title || '');
        const row = document.createElement('div');
        row.className = 'epg-row' + (index === 0 ? ' now' : '');
        const timeRange = (startStr && endStr) ? `${startStr} ~ ${endStr} ` : '';
        row.textContent = `${timeRange}${progTitle}`;
        listEl.append(row);
      });
    } catch (e) {
      if(valid())listEl.innerHTML = '<div style="color:#94a3b8">EPG indisponível no momento.</div>';
    }
  }

  // ==========================================================================
  // DETALHES E REPRODUÇÃO DE FILMES E SÉRIES (CORRIGIDO)
  // ==========================================================================
  async function openMovieDetails(movie) {
    const box = $('vodInlineDetail');
    $('nextEpisode').classList.add('hidden');
    const cover = movie.stream_icon || movie.cover || '';
    box.innerHTML = `
      <div class="vod-header-info">
        ${cover ? `<img src="${esc(cover)}" alt="">` : ''}
        <div>
          <h3>${esc(movie.name || movie.title || 'Filme')}</h3>
          <div class="vod-meta" id="vodMetaInfo">Carregando detalhes...</div>
          <button type="button" class="primary" id="playMovieNowBtn">▶ Assistir Filme</button>
        </div>
      </div>
      <div class="vod-plot" id="vodPlotText"></div>
    `;

    const playDirectMovie = (extOverride) => {
      const ext = extOverride || movie.container_extension || 'mp4';
      playStream({
        stream_id: movie.stream_id || movie.id,
        name: movie.name || movie.title,
        container_extension: ext
      }, 'movies');
    };

    $('playMovieNowBtn').onclick = () => playDirectMovie();

    // Inicia reprodução imediata na prévia ao clicar no filme
    playDirectMovie();

    try {
      const info = await api('player_api.php', { action: 'get_vod_info', vod_id: movie.stream_id });
      const d = info.info || {};
      const mData = info.movie_data || {};
      const ext = mData.container_extension || movie.container_extension || 'mp4';
      if ($('vodMetaInfo')) {
        $('vodMetaInfo').textContent = `Ano: ${d.releasedate || d.year || '—'} • Nota: ${d.rating || movie.rating || '—'} • Duração: ${d.duration || '—'}`;
      }
      if ($('vodPlotText')) {
        $('vodPlotText').textContent = d.plot || d.description || 'Sinopse não disponível.';
      }
      if ($('playMovieNowBtn')) {
        $('playMovieNowBtn').onclick = () => playDirectMovie(ext);
      }
    } catch (_) {
      if ($('vodMetaInfo')) $('vodMetaInfo').textContent = 'Pronto para reproduzir';
    }
  }

  async function openSeriesDetails(serie) {
    const box = $('vodInlineDetail');
    $('nextEpisode').classList.add('hidden');
    const cover = serie.cover || serie.stream_icon || '';
    box.innerHTML = `
      <div class="vod-header-info">
        ${cover ? `<img src="${esc(cover)}" alt="">` : ''}
        <div>
          <h3>${esc(serie.name || serie.title || 'Série')}</h3>
          <div class="vod-meta">Nota: ${esc(serie.rating || '—')} • Lançamento: ${esc(serie.releaseDate || serie.year || '—')}</div>
        </div>
      </div>
      <div class="vod-plot">${esc(serie.plot || 'Carregando temporadas e episódios...')}</div>
      <div id="seasonsContainer"></div>
    `;

    try {
      const data = await api('player_api.php', { action: 'get_series_info', series_id: serie.series_id });
      const seasonsCont = $('seasonsContainer');
      if (!seasonsCont) return;
      seasonsCont.innerHTML = '';

      const episodesObj = data.episodes || {};
      const seasonKeys = Object.keys(episodesObj);

      if (!seasonKeys.length) {
        seasonsCont.innerHTML = '<div style="color:#94a3b8;font-size:13px">Nenhum episódio encontrado para esta série.</div>';
        return;
      }

      currentEpisodesList = [];

      seasonKeys.forEach(seasonNum => {
        const h = document.createElement('div');
        h.className = 'season-title';
        h.textContent = 'Temporada ' + seasonNum;
        seasonsCont.append(h);

        const eps = Array.isArray(episodesObj[seasonNum]) ? episodesObj[seasonNum] : Object.values(episodesObj[seasonNum]);
        eps.forEach(ep => {
          const epIndex = currentEpisodesList.length;
          currentEpisodesList.push(ep);

          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'ep-btn';
          const epNum = ep.episode_num ? `E${String(ep.episode_num).padStart(2, '0')} - ` : '';
          btn.textContent = epNum + (ep.title || 'Episódio ' + (ep.episode_num || ''));

          btn.onclick = () => {
            seasonsCont.querySelectorAll('.ep-btn').forEach(b => b.classList.remove('playing'));
            btn.classList.add('playing');
            currentEpisodeIdx = epIndex;
            playEpisodeItem(ep);
          };
          seasonsCont.append(btn);
        });
      });
    } catch (e) {
      const seasonsCont = $('seasonsContainer');
      if (seasonsCont) {
        seasonsCont.innerHTML = `<div style="color:#fca5a5;font-size:13px">Erro ao carregar episódios: ${esc(errorText(e))}</div>`;
      }
    }
  }

  function playEpisodeItem(ep) {
    const ext = ep.container_extension || 'mp4';
    playStream({
      stream_id: ep.id,
      name: ep.title || ('Episódio ' + ep.episode_num),
      container_extension: ext
    }, 'series');

    const nextBtn = $('nextEpisode');
    if (nextBtn) {
      if (currentEpisodeIdx >= 0 && currentEpisodeIdx + 1 < currentEpisodesList.length) {
        nextBtn.classList.remove('hidden');
        nextBtn.onclick = () => {
          currentEpisodeIdx++;
          const nextEp = currentEpisodesList[currentEpisodeIdx];
          const allBtns = document.querySelectorAll('#seasonsContainer .ep-btn');
          allBtns.forEach(b => b.classList.remove('playing'));
          if (allBtns[currentEpisodeIdx]) allBtns[currentEpisodeIdx].classList.add('playing');
          playEpisodeItem(nextEp);
        };
      } else {
        nextBtn.classList.add('hidden');
      }
    }
  }

  // ==========================================================================
  // REPRODUTOR DE VÍDEO (HLS.JS / MPEGTS.JS / MP4 NATIVO)
  // ==========================================================================
  function playStream(x, streamKind, isRetry = false) {
    if(streamKind==='live'&&!isRetry){if(!isAdultItem(x)&&!hiddenItem(x,'live'))lsSet(lastLiveKey(),{id:itemIdOf(x,'live'),category:selectedCategory});else lsSet(lastLiveKey(),null);}
    radioStop();
    lastPlay = { x, kind: streamKind, retry: isRetry };
    if (!isRetry) adReset();
    showSwitchEffect(x, streamKind);
    if (hls) { hls.destroy(); hls = null; }
    if (ts) { ts.destroy(); ts = null; }

    const v = $('video');
    v.controls=streamKind!=='live';
    v.pause();
    v.removeAttribute('src');

    const id = x.stream_id || x.id;
    let ext = (x.container_extension || x.extension || '').toLowerCase();
    if (!ext) {
      ext = streamKind === 'live' ? 'm3u8' : 'mp4';
    }

    if(streamKind==='live'){const f=pref('format','auto');if(f==='ts'||f==='m3u8')ext=f;else if(!isRetry)ext='m3u8';if(!isRetry){rememberLive(x);const c=$('categories');const b=c&&Array.from(c.querySelectorAll('button')).find(x=>x.dataset.v11Cat==='__recent');if(b){const count=b.querySelector('.cat-count');if(count)count.textContent=recentLive().filter(id=>visibleLiveIds.has(id)).length;}}}
    const pathPrefix = streamKind === 'live' ? 'live' : (streamKind === 'movies' ? 'movie' : 'series');
    const directUrl = `${normalize(server)}/${pathPrefix}/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${encodeURIComponent(id)}.${encodeURIComponent(ext)}`;

    const mode = 'direct'; // Android: mídia sempre diretamente no aparelho.
    let src = directUrl;
    if (mode === 'host') {
      const srvKey = paidMode ? String(serverIndex) : 'free';
      src = `api.php?action=relay&server=${encodeURIComponent(srvKey)}&path=${encodeURIComponent(`${pathPrefix}/${creds.username}/${creds.password}/${id}.${ext}`)}`;
    }

    $('playerMessage').textContent = '';
    if ($('vodPlayerMsg')) $('vodPlayerMsg').textContent = '';
    $('videoPlaceholder').classList.add('hidden');
    if ($('fsChannelTitle')) $('fsChannelTitle').textContent = x.name || x.title || '';

    v.style.display = 'block';

    v.onerror = null;
    XTAndroid.playMain(src, ext, () => {
      if (streamKind === 'live' && ext === 'm3u8' && pref('format','auto')==='auto' && !isRetry) {
        playStream({ ...x, container_extension: 'ts' }, 'live', true);
      } else { playerFail('Falha de reprodução no Android.', src, mode); }
    },streamKind==='live',streamKind==='live'&&ext==='m3u8'&&pref('format','auto')==='auto'&&!isRetry);
  }

  function showPlayError(txt) {
    $('playerMessage').textContent = txt;
    if (currentVod && $('vodPlayerMsg')) $('vodPlayerMsg').textContent = txt;
  }

  // Se a reprodução falhar, tenta buscar DNS/senha novos no admin e reproduz de novo (uma vez)
  function playerFail(msg, src, mode, textOverride) {
    const txt = textOverride || ('Não foi possível iniciar a reprodução. ' + errorText(msg));
    const lp = lastPlay;
    if (inSession && lp && !lp.retry && adminScreen()) {
      tryRefreshCreds().then(changed => {
        if (changed && lastPlay === lp) {
          toast('Lista atualizada. Tentando novamente...');
          playStream(lp.x, lp.kind, true);
        } else {
          showPlayError(txt);
        }
      });
      return;
    }
    showPlayError(txt);
  }

  // Busca instantânea na coluna vertical
  if ($('search')) {
    let searchTimer = null;
    $('search').oninput = () => {
      clearTimeout(searchTimer);
      const token = catalogToken;
      searchTimer = setTimeout(() => {
        if (token !== catalogToken) return;
        if (isVod()) {
          vodQuery = normTxt($('search').value).trim();
          renderVodGrid();
        } else renderVerticalList(items);
      },180);
    };
  }

  // ==========================================================================
  // TELA CHEIA COM SETINHA DE VOLTAR AO CLICAR NA TELA
  // ==========================================================================
  function isVideoFullscreen() {
    const fe = document.fullscreenElement || document.webkitFullscreenElement;
    return !!fe && fe === $('videoContainer');
  }

  document.addEventListener('keydown',e=>{
    if(MollyTools.dialog())return;
    const target=document.activeElement,preview=$('videoContainer');
    if(kind==='live' && $('catalogScreen')?.classList.contains('active') && !$('liveLayout').classList.contains('hidden') && !isVideoFullscreen()){
      if(e.key==='ArrowRight' && $('items').contains(target)){
        e.preventDefault();e.stopImmediatePropagation();preview.focus();
      }else if(target===preview && e.key==='Enter' && activeItem){
        e.preventDefault();e.stopImmediatePropagation();enterFullScreen();
      }
    }
  },true);
  function enterFullScreen() {
    const container = $('videoContainer');
    const v = $('video');
    if (!v || !v.getAttribute('src')) return;

    if (container && container.requestFullscreen) {
      container.requestFullscreen().catch(() => {
        if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
      });
    } else if (container && container.webkitRequestFullscreen) {
      container.webkitRequestFullscreen();
    } else if (v.webkitEnterFullscreen) {
      v.webkitEnterFullscreen();
    }
  }

  function exitFullScreen() {
    if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    } else if (document.webkitExitFullscreen) {
      document.webkitExitFullscreen();
    }
    if ($('fsOverlay')) $('fsOverlay').classList.add('hidden');
  }

  function showFsOverlayTemporarily() {
    if (!isVideoFullscreen() && !isVodFull()) return;
    nativeSync();
    nativePost('playerReveal');
  }

  if ($('fullscreenBtn')) {
    const fmt=document.createElement('button');fmt.type='button';fmt.textContent='Formato de tela';fmt.onclick=()=>XTAndroid.aspect();$('fullscreenBtn').after(fmt);for(const [label,fn] of [['Áudio / Legendas',()=>XTAndroid.tracks()],['Diagnóstico',()=>XTAndroid.diagnostic()]]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;fmt.after(b);}
    $('fullscreenBtn').onclick = enterFullScreen;
  }

  if ($('videoContainer')) {
    $('videoContainer').addEventListener('click', (e) => {
      if (e.target.closest('#fsBackBtn') || e.target.closest('#vodNextBtn') || e.target.closest('#fsLiveBar, #pip, #epgFull, #pipPicker')) return;
      if (isVodFull()) {
        showFsOverlayTemporarily();
        return;
      }
      if (isVideoFullscreen()) {
        showFsOverlayTemporarily();
      } else {
        // Na prévia, clicar no vídeo também entra em tela cheia
        if ($('video') && $('video').getAttribute('src')) {
          enterFullScreen();
        }
      }
    });
  }

  if ($('fsBackBtn')) {
    $('fsBackBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (isVodFull()) askLeaveVod();
      else exitFullScreen();
    });
  }

  function onFsChange() {
    const fe = document.fullscreenElement || document.webkitFullscreenElement;
    if (currentVod) {
      // Botão voltar do sistema / Esc saem da tela cheia => fecha o player de filme/série
      if (fe === $('videoContainer')) vodEnteredFs = true;
      else if (vodEnteredFs) {
        vodEnteredFs = false;
        $('videoContainer').requestFullscreen().then(askLeaveVod);
        return;
      }
    }
    if (isVideoFullscreen()) {
      showFsOverlayTemporarily();
    } else if ($('fsOverlay') && !isVodFull()) {
      $('fsOverlay').classList.add('hidden');
    }
  }
  document.addEventListener('fullscreenchange', onFsChange);
  document.addEventListener('webkitfullscreenchange', onFsChange);

  // ==========================================================================
  // BLOQUEIO / TRAVA DE ORIENTAÇÃO HORIZONTAL NO CELULAR
  // ==========================================================================
  async function tryLockLandscape() {
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock('landscape');
      }
    } catch (_) {}
  }

  if ($('forceLandscapeBtn')) {
    $('forceLandscapeBtn').addEventListener('click', tryLockLandscape);
  }

  // Navegação por teclado / controle remoto TV Box (navegação espacial: funciona em grades)
  document.addEventListener('keydown', e => {
    const dirs = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    const dir = dirs[e.key];
    const tag = (e.target && e.target.tagName) || '';

    // Voltar (Esc / Backspace / tecla Voltar do controle)
    const isBack = e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack' || e.keyCode === 4 ||
      (e.key === 'Backspace' && !/INPUT|TEXTAREA|SELECT/.test(tag));
    if (isBack) {
      if(nativeModalRoot()){e.preventDefault();window.XTAndroidBack?.();return;}
      if (pinOpen()) { e.preventDefault(); closePin(false); return; }
      if (noticeOpen()) { e.preventDefault(); closeNotice(); return; }
      if (loginModalOpen()) { e.preventDefault(); closeLoginModal(); return; }
      if (supportOpen()) { e.preventDefault(); closeSupportModal(); return; }
      if (currentVod) { e.preventDefault(); askLeaveVod(); return; }
      if (vodDetailOpen) { e.preventDefault(); closeVodDetail(); return; }
      e.preventDefault();window.XTAndroidBack?.();return;
    }

    if (!dir) return;
    if (currentVod && tag==='INPUT' && window.m22FieldEditing?.(e.target)) return;
    if (tag === 'SELECT') return;
    if ((tag === 'INPUT' || tag === 'TEXTAREA') && window.m22FieldEditing?.(e.target) && (dir === 'left' || dir === 'right')) return;

    const modalOpen = ['pinModal', 'noticeModal', 'loginModal', 'qrModal'].map(id => $(id)).find(m => m && !m.classList.contains('hidden'));
    const root = document.querySelector('.v11-category-modal') || modalOpen || nativeModalRoot() || ((currentVod||isVideoFullscreen())?$('videoContainer'):(vodDetailOpen ? $('vodDetail') : document));
    // Fast path for adjacent entries in vertical lists; preserve spatial search at boundaries.
    const focused=document.activeElement;
    const inVerticalList=focused?.matches('#items > button,#categories > button,#vodCats > button,#rdList > button,#gamesList .gm-card,#pipPickerList > button,#pipPickerCats > button');
    if((dir==='up'||dir==='down')&&inVerticalList&&root.contains(focused)){
      let sibling=dir==='up'?focused.previousElementSibling:focused.nextElementSibling;
      while(sibling&&sibling.matches('button')&&(sibling.disabled||!sibling.getClientRects().length))sibling=dir==='up'?sibling.previousElementSibling:sibling.nextElementSibling;
      if(sibling?.matches('button:not(:disabled),.gm-card')&&sibling.getClientRects().length){e.preventDefault();sibling.focus();return;}
      if(dir==='down'){e.preventDefault();return;}
    }
    const all = [...root.querySelectorAll('button:not(:disabled), input:not(:disabled):not([type=hidden]), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')]
      .filter(el => el.getClientRects().length > 0 && !el.closest('[hidden],.hidden,.screen:not(.active)') && getComputedStyle(el).visibility!=='hidden');
    if (!all.length) return;

    const cur = document.activeElement;
    if(dir==='right'&&cur?.matches('#rdList > button')){
      const animation=$('m15Gifs'),stop=$('rdStop');
      const target=[animation,$('rdPrev'),$('rdNext'),stop].find(el=>el&&all.includes(el)&&!el.closest('.catalog-topbar'));
      if(target){e.preventDefault();target.focus();return;}
    }
    if($('radioScreen')?.classList.contains('active')&&!nativeModalRoot()){
      const sequence=['m15Gifs','rdPrev','rdNext','rdStop'].map($).filter(el=>el&&all.includes(el));const idx=sequence.indexOf(cur);
      if(idx>=0){let target=null;if(dir==='right'||dir==='down')target=sequence[idx+1];else if(dir==='left'||dir==='up')target=sequence[idx-1];
        if(!target&&dir==='left')target=$('rdList').querySelector('.rd-item.on')||$('rdList').querySelector('.rd-item');
        if(target){e.preventDefault();target.focus();return;}
      }
    }
    if (!cur || !all.includes(cur)) {
      e.preventDefault();
      const pref = root.querySelector('.vod-card, .vod-cats button.selected, .iptv-tile');
      (pref && all.includes(pref) ? pref : all[0]).focus();
      return;
    }

    e.preventDefault();
    const r = cur.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bestScore = Infinity;
    const topbar=el=>el.closest('.catalog-topbar,.home-top-bar');
    const fromTop=topbar(cur);
    const horizontal=dir==='left'||dir==='right';
    for (const el of all) {
      if (el === cur) continue;
      const toTop=topbar(el);
      // A header is only reachable upwards, never by a sideways move.
      if(toTop!==fromTop){if(toTop&&dir!=='up')continue;if(fromTop&&dir!=='down')continue;}
      if(inVerticalList&&dir==='up'&&!fromTop&&!toTop&&cur.closest('.screen')?.querySelector('.catalog-topbar'))continue;
      const q = el.getBoundingClientRect();
      if(horizontal){
        // Horizontal moves must overlap the current row (with a small tolerance).
        const gap=Math.max(0,q.top-r.bottom,r.top-q.bottom);
        if(gap>Math.min(12,Math.min(r.height,q.height)*.2))continue;
      }
      const dx = q.left + q.width / 2 - cx;
      const dy = q.top + q.height / 2 - cy;
      let prim, sec;
      if (dir === 'right') { if (dx <= 1) continue; prim = dx; sec = Math.abs(dy); }
      else if (dir === 'left') { if (dx >= -1) continue; prim = -dx; sec = Math.abs(dy); }
      else if (dir === 'down') { if (dy <= 1) continue; prim = dy; sec = Math.abs(dx); }
      else { if (dy >= -1) continue; prim = -dy; sec = Math.abs(dx); }
      const score = prim + sec * 2.5;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) best.focus();
  });

  // Remove qualquer service worker / cache antigo (versões anteriores eram PWA)
  try {
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
    if (window.caches) caches.keys().then(ks => ks.forEach(k => caches.delete(k))).catch(() => {});
  } catch (_) {}

  // ==========================================================================
  // ANIMAÇÕES: troca de canal, botões da tela inicial, tela cheia do app
  // ==========================================================================
  let chBadgeTimer = null;
  let chSafety = null;
  function showSwitchEffect(x, kindName) {
    const cont = $('videoContainer');
    if (!cont) return;
    cont.classList.add('switching');
    if ($('chSpinner')) $('chSpinner').classList.remove('hidden');
    clearTimeout(chSafety);
    chSafety = setTimeout(endSwitchEffect, 10000);
    const b = $('chBadge');
    if (b && kindName === 'live') {
      b.innerHTML = (x.num ? '<span class="ch-num">' + esc(x.num) + '</span>' : '') + '<span class="ch-name">' + esc(x.name || '') + '</span>';
      b.classList.remove('hidden');
      requestAnimationFrame(() => b.classList.add('show'));
      clearTimeout(chBadgeTimer);
      chBadgeTimer = setTimeout(() => {
        b.classList.remove('show');
        setTimeout(() => b.classList.add('hidden'), 450);
      }, 4000);
    }
  }
  function endSwitchEffect() {
    clearTimeout(chSafety);
    const cont = $('videoContainer');
    if (cont) cont.classList.remove('switching');
    if ($('chSpinner')) $('chSpinner').classList.add('hidden');
  }
  (function bindSwitchEvents() {
    const v = $('video');
    if (!v) return;
    ['playing', 'error'].forEach(ev => v.addEventListener(ev, endSwitchEffect));
  })();

  // Botões da tela inicial: afunda + onda de luz, e só depois abre
  document.querySelectorAll('.iptv-tile, .iptv-side-btn').forEach((t, i) => t.style.setProperty('--i', i));
  document.addEventListener('click', e => {
    const t = e.target.closest && e.target.closest('.iptv-tile, .iptv-side-btn');
    if (!t) return;
    if (t.dataset.go === '1') { delete t.dataset.go; return; }
    const r = t.getBoundingClientRect();
    const px = e.clientX ? e.clientX - r.left : r.width / 2;
    const py = e.clientY ? e.clientY - r.top : r.height / 2;
    const rp = document.createElement('span');
    rp.className = 'ripple';
    const size = Math.max(r.width, r.height) * 1.6;
    rp.style.cssText = `width:${size}px;height:${size}px;left:${px - size / 2}px;top:${py - size / 2}px`;
    t.append(rp);
    setTimeout(() => rp.remove(), 650);
    t.classList.add('pressed');
    setTimeout(() => t.classList.remove('pressed'), 180);
    if (t.id === 'gamesBtn') return; // abre pop-up de jogos na hora (navegador exige o toque direto)
    e.stopImmediatePropagation();
    e.preventDefault();
    setTimeout(() => { t.dataset.go = '1'; t.click(); }, 170);
  }, true);

  // Botão "Abrir em tela cheia" (aplicativo inteiro)
  (function setupAppFullscreen() {
    const btn = $('appFsBtn'), navs = Array.from(document.querySelectorAll('.nav-fs'));
    if (!btn && !navs.length) return;
    const de = document.documentElement;
    const canFs = !!(de.requestFullscreen || de.webkitRequestFullscreen);
    const standalone = true;
    const sync = () => {
      const fe = document.fullscreenElement || document.webkitFullscreenElement;
      const hide = !canFs || standalone;
      if (btn) { btn.classList.toggle('hidden', hide); btn.textContent = fe ? '⛶ Sair da tela cheia' : '⛶ Abrir em tela cheia'; }
      navs.forEach(nav => {
        nav.classList.toggle('hidden', hide);
        const sp = nav.previousElementSibling; if (sp) sp.classList.toggle('hidden', hide);
        const tx = nav.querySelector('.nfs-tx'); if (tx) tx.textContent = fe ? ' Sair da tela cheia' : ' Tela cheia';
      });
    };
    const toggle = () => {
      const fe = document.fullscreenElement || document.webkitFullscreenElement;
      if (fe) { exitFullScreen(); return; }
      const p = de.requestFullscreen ? de.requestFullscreen() : de.webkitRequestFullscreen();
      Promise.resolve(p)
        .then(() => toast('Aperte ESC para sair da tela cheia', 5000))
        .catch(() => toast('Seu navegador não permitiu a tela cheia.'));
    };
    if (btn) btn.onclick = toggle;
    navs.forEach(n => { n.onclick = toggle; });
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    sync();
  })();

  // ==========================================================================
  // Seções por servidor (liberado / bloqueado / escondido)
  // ==========================================================================
  function secState(k) {
    const sc = cfg.sections || {};
    const o = serverIndex >= 0 ? (sc.paid || [])[serverIndex] : sc.free;
    return (o && o[k]) || 'open';
  }
  function showLocked() {
    const buttons = supportVisible(false) && (cfg.contract?.whatsapp || cfg.contract?.qr) ? [{ label: '💬 Quero contratar', fn: openSupportModal }] : [];
    queueNotice({ title: '🔒 Conteúdo exclusivo', text: cfg.lockedText || 'Disponível para pagantes', buttons });
  }
  function applySections() {
    ['live', 'movies', 'series', 'games', 'radio'].forEach(k => {
      const st = secState(k);
      document.querySelectorAll('[data-screen="' + k + '"], [data-nav="' + k + '"]' + (k === 'games' ? ', #gamesBtn' : '') + (k === 'radio' ? ', #radioBtn' : '')).forEach(el => {
        el.classList.toggle('sec-hidden', st === 'hidden');
        el.classList.toggle('sec-locked', st === 'locked');
        if (el.matches('.top-nav-links button')) {
          const sep = el.previousElementSibling;
          if (sep && sep.classList.contains('sep')) sep.classList.toggle('sec-hidden', st === 'hidden');
        }
      });
    });
  }
  function applyExtras() {
    applySections();
    const key = serverIndex >= 0 ? ((cfg.serverKeys || [])[serverIndex] || '') : 'free';
    if (window.XTLayout) window.XTLayout.apply(cfg.layout || {}, { serverKey: key, homeAd: cfg.homeAd || null });
  }

  // Tela cheia automática no primeiro toque em TV ao vivo / Filmes / Séries
  let autoFsDone = false;
  function autoFullscreen(k) {
    if (autoFsDone || cfg.autofs === false || secState(k) !== 'open') return;
    autoFsDone = true;
    const de = document.documentElement;
    if (document.fullscreenElement || document.webkitFullscreenElement) return;
    try {
      const p = de.requestFullscreen ? de.requestFullscreen() : (de.webkitRequestFullscreen ? de.webkitRequestFullscreen() : null);
      if (p && p.then) p.then(() => {}).catch(() => {});
    } catch (_) {}
  }

  // ==========================================================================
  // Propaganda (PNG/GIF) no meio do vídeo, por minutos de vídeo tocando
  // ==========================================================================
  const adState = { played: 0, idx: 0, timer: null, tick: null };
  function adApplies() {
    const a = cfg.ad;
    return !!(a && a.enabled && a.image && (a.scope === 'all' || !paidMode));
  }
  function adReset() {
    adState.played = 0;
    adState.idx = 0;
    hideAd(true);
  }
  function hideAd(now) {
    clearTimeout(adState.timer);
    clearInterval(adState.tick);
    const el = $('adOverlay');
    if (el) el.remove();
  }
  function showAd() {
    const a = cfg.ad, cont = $('videoContainer');
    if (!a || !cont) return;
    hideAd();
    const el = document.createElement('div');
    el.id = 'adOverlay';
    el.className = 'ad-overlay';
    const img = document.createElement('img');
    img.src = a.image; img.alt = '';
    img.style.width = Math.max(10, Math.min(90, a.size || 45)) + '%';
    el.append(img);
    let cd = null;
    const secs = Math.max(3, a.seconds || 10);
    if (a.showTimer !== false) {
      cd = document.createElement('div');
      cd.className = 'ad-count';
      el.append(cd);
    }
    const peak = Math.max(0.1, Math.min(1, (a.opacity || 100) / 100));
    el.style.opacity = '0';
    cont.append(el);
    let left = secs;
    const upd = () => { if (cd) cd.innerHTML = '<b>' + left + '</b><span>' + esc(a.text || 'Propaganda some em') + '…</span>'; };
    upd();
    requestAnimationFrame(() => { el.style.transition = 'opacity .8s ease'; el.style.opacity = String(peak); });
    const fade = Math.min(3, Math.max(1, Math.floor(secs / 3)));
    adState.tick = setInterval(() => {
      left--;
      if (left <= 0) { hideAd(); return; }
      upd();
      if (left === fade) { el.style.transition = 'opacity ' + fade + 's linear'; el.style.opacity = '0'; }
    }, 1000);
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  (function bindAd() {
    const v = $('video');
    if (!v) return;
    setInterval(() => {
      if (!adApplies()) return;
      if (v.paused || v.ended || v.readyState < 3 || !inSession) return;
      adState.played++;
      const times = (cfg.ad.times || []).map(Number).filter(n => n > 0);
      if (adState.idx < times.length && adState.played >= times[adState.idx] * 60) {
        adState.idx++;
        showAd();
      }
    }, 1000);
  })();
  document.addEventListener('xt:notice', e => queueNotice(e.detail));
  document.addEventListener('xt:locked', () => showLocked());
  if (window.XT_PREVIEW) window.XTApp = { show, openGames: () => { show('gamesScreen'); loadGames(true); } };
  document.addEventListener('xt:support', () => openSupportModal());

  // Restaurar sessão: da aba aberta (sessionStorage) ou do "Manter conectado" (2 dias)
  async function restoreState(sv) {
    server = sv.server;
    serverName = sv.serverName || 'Servidor';
    serverIndex = sv.serverIndex ?? -1;
    creds = sv.creds;
    paidMode = !!sv.paidMode;
    expDate = sv.expDate || 'Ativa';
    expTs = Number(sv.expTs) || 0;
    isTest = !!sv.isTest;
    inSession = true;
    updateUserDisplays();
    if (!await prepareMenu()) return;
    renderWhatsappButtons();
    updateTicker();
  }

  if (!window.XT_PREVIEW) try {
    const saved = null; // V11: entrada pela central de ativação
    const k = null;
    if (saved?.server && saved?.creds) {
      restoreState(saved);
      keepMe = !!(k && paidMode);
      keepTs = keepMe ? k.ts : 0;
    } else if (k) {
      // voltou depois de fechar o navegador: entra direto (conta como nova entrada)
      restoreState(k);
      keepMe = true;
      keepTs = k.ts;
      (async () => {
        let popup = null;
        try {
          if (serverIndex >= 0) {
            const x = await (await fetch('api.php?action=paid_server&index=' + encodeURIComponent(serverIndex) + '&t=' + Date.now(), { cache: 'no-store' })).json();
            if (x.ok && x.dns) { server = normalize(x.dns); serverName = x.name || serverName; popup = x.popup || null; }
          }
        } catch (_) {}
        try {
          const ai = await api('player_api.php', {}, { noRefresh: true });
          if (looksUnauth(ai)) { toast('Sessão expirada. Entre novamente.', 5000); logout(); return; }
          if (ai.user_info && ai.user_info.exp_date !== undefined) {
            expTs = Number(ai.user_info.exp_date) > 100000 ? Number(ai.user_info.exp_date) : 0;
            expDate = formatExpiry(ai.user_info.exp_date);
          }
        } catch (_) {}
        saveSession();
        updateUserDisplays();
        sendHit();
        if (popup) queueNotice(popup);
        const n = expiryNotice();
        if (n) queueNotice(n);
      })();
    }
  } catch (_) {}
  renderWhatsappButtons();
  try { applyExtras(); } catch (_) {}

  // ==========================================================================
  // v8 — + EPG, favorito, multitela (miniatura) e transmitir
  // ==========================================================================
  function liveUrl(x, ext) {
    const id = x.stream_id || x.id;
    const rel = `live/${creds.username}/${creds.password}/${id}.${ext}`;
    if (!window.XTAndroid && (cfg.stream_mode || 'direct') === 'host') {
      const srvKey = paidMode ? String(serverIndex) : 'free';
      return `api.php?action=relay&server=${encodeURIComponent(srvKey)}&path=${encodeURIComponent(rel)}`;
    }
    return `${normalize(server)}/live/${encodeURIComponent(creds.username)}/${encodeURIComponent(creds.password)}/${encodeURIComponent(id)}.${ext}`;
  }
  const side = { epg: null, pip: null };
  function attachSide(slot, v, x) {
    if (side[slot]) { try { side[slot].destroy(); } catch (_) {} side[slot] = null; }
    v.muted = true;
    const src = liveUrl(x, pref('format','auto')==='ts'?'ts':'m3u8');
    if (!isAdultItem(x)) { v.src = src; v.play().catch(() => {}); }
  }

  function detachSide(slot, v) {
    if (side[slot]) { try { side[slot].destroy(); } catch (_) {} side[slot] = null; }
    v.pause(); v.removeAttribute('src'); v.load();
  }
  function syncFavBtns() {
    const on = activeItem && getFavs('live').has(String(activeItem.stream_id || activeItem.id));
    const favorites=getFavs('live');for(const b of $('items').querySelectorAll('button[data-native-item]')){const star=b.querySelector('.m25-favorite-star');if(star)star.hidden=!favorites.has(b.dataset.nativeItem);}
    ['favLiveBtn', 'epgFullFav', 'fsFav'].forEach(i => { if ($(i)) $(i).textContent = (on ? '★ ' : '☆ ') + (on ? 'Nos favoritos' : 'Favorito'); });
  }
  function toggleLiveFav() {
    if (!activeItem || kind !== 'live') return;
    toggleFav('live', String(activeItem.stream_id || activeItem.id));
    syncFavBtns();renderCategories();if(selectedCategory==='__fav')renderVerticalList(items);
  }
  async function openEpgFull() {
    if (!activeItem || kind !== 'live') return;
    $('epgFull').classList.remove('hidden');
    $('epgFullTitle').textContent = activeItem.name || 'EPG';
    attachSide('epg', $('epgBgVideo'), activeItem);
    syncFavBtns();
    const list = $('epgFullList');
    list.innerHTML = '<div class="muted">Carregando...</div>';
    try {
      const d = await api('player_api.php', { action: 'get_simple_data_table', stream_id: activeItem.stream_id });
      const ls = d.epg_listings || [];
      if (!ls.length) { list.innerHTML = '<div class="muted">Sem EPG para este canal.</div>'; return; }
      list.innerHTML = '';
      const nowTs = Date.now() / 1000;
      let lastDay = '';
      ls.forEach(ep => {
        const st = Number(ep.start_timestamp) || 0, en = Number(ep.stop_timestamp) || 0;
        const dt = st ? new Date(st * 1000) : null;
        const day = dt ? dt.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' }) : '';
        if (day && day !== lastDay) { const h = document.createElement('div'); h.className = 'epg-day'; h.textContent = day; list.append(h); lastDay = day; }
        const row = document.createElement('div');
        row.className = 'epg-row' + (st <= nowTs && nowTs < en ? ' now' : '');
        row.textContent = `${formatEpgTime(ep, true)} ~ ${formatEpgTime(ep, false)}  ${decodeEpgText(ep.title || '')}`;
        list.append(row);
      });
    } catch (_) { list.innerHTML = '<div class="muted">EPG indisponível.</div>'; }
  }
  function closeEpgFull() { $('epgFull').classList.add('hidden'); detachSide('epg', $('epgBgVideo')); }

  // ---- Multitela: 1 miniatura, áudio só do principal ----
  let pipItem = null;
  function pipSize() {
    const fe = document.fullscreenElement || document.webkitFullscreenElement;
    const vc = $('videoContainer');
    const base=innerWidth;const size=(typeof pref==='function'?pref('pipSize','small'):'small');const p=$('pip');p.style.width=Math.round(Math.min(base*({small:.2,medium:.3,large:.45}[size]||.2),(innerHeight-45)*16/9))+'px';const r=p.getBoundingClientRect();if(!p.classList.contains('hidden')){p.style.left=Math.max(0,Math.min(innerWidth-r.width,r.left))+'px';p.style.top=Math.max(36,Math.min(innerHeight-r.height,r.top))+'px';}
  }
  window.addEventListener('resize', () => { if (pipItem) pipSize(); });
  function pipOpen(x) {
    if(!multiAllowed)return;
    pipItem = x; pipSize();$('pip').style.left='12px';$('pip').style.top='46px';$('pip').style.right='auto';$('pip').style.bottom='auto';
    $('pip').classList.remove('hidden', 'menu');const pos=lsGet('v13_pip_pos',null);if(pos){$('pip').style.left=pos.left+'px';$('pip').style.top=pos.top+'px';}pipSize();
    attachSide('pip', $('pipVideo'), x);
  }
  const mb=document.createElement('button');mb.id='pipMove';mb.type='button';mb.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3"/></svg>';mb.setAttribute('aria-label','Mover miniatura');$('pip').append(mb);mb.onclick=()=>{mb.focus();toast('Use as setas para mover; Voltar encerra o ajuste.',2500);};mb.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();const p=$('pip'),r=p.getBoundingClientRect(),sx=e.clientX,sy=e.clientY;mb.setPointerCapture(e.pointerId);const move=ev=>{p.style.left=Math.max(0,Math.min(innerWidth-r.width,r.left+ev.clientX-sx))+'px';p.style.top=Math.max(36,Math.min(innerHeight-r.height,r.top+ev.clientY-sy))+'px';};const up=()=>{mb.removeEventListener('pointermove',move);lsSet('v13_pip_pos',{left:p.offsetLeft,top:p.offsetTop});};mb.addEventListener('pointermove',move);mb.addEventListener('pointerup',up,{once:true});mb.addEventListener('pointercancel',up,{once:true});});mb.addEventListener('keydown',e=>{const d={ArrowLeft:[-15,0],ArrowRight:[15,0],ArrowUp:[0,-15],ArrowDown:[0,15]}[e.key];if(!d)return;e.preventDefault();e.stopImmediatePropagation();const p=$('pip'),r=p.getBoundingClientRect();p.style.left=Math.max(0,Math.min(innerWidth-r.width,r.left+d[0]))+'px';p.style.top=Math.max(36,Math.min(innerHeight-r.height,r.top+d[1]))+'px';lsSet('v13_pip_pos',{left:p.offsetLeft,top:p.offsetTop});},true);
  function pipClose() { pipItem = null; $('pip').classList.add('hidden'); detachSide('pip', $('pipVideo')); }
  let pickCat = 'all';
  function openPicker() {
    if(!multiAllowed)return;
    const box = $('pipPicker'), list = $('pipPickerList'), cats = $('pipPickerCats'), q = $('pipPickerQ');
    box.classList.remove('hidden'); q.value = ''; pickCat = 'all';
    const hidden = hiddenCats('live');
    const available = items.filter(x=>!hiddenItem(x,'live',hidden));
    const counts = new Map();
    for (const channel of available) {
      const ids = new Set([String(channel.category_id), ...(channel.category_ids instanceof Array ? channel.category_ids.map(String) : [])]);
      for (const id of ids) counts.set(id,(counts.get(id)||0)+1);
    }
    const inCat = (x,id)=>(id==='all'||String(x.category_id)===id||(Array.isArray(x.category_ids)&&x.category_ids.map(String).includes(id)));
    const drawCats = () => {
      cats.innerHTML = '';
      const add = (id, name) => {
        const n = id === 'all' ? available.length : (counts.get(id)||0);
        const b = document.createElement('button'); b.type = 'button'; b.className = id === pickCat ? 'on' : '';
        b.innerHTML = '<span></span><small>' + n + '</small>'; b.firstChild.textContent = name;
        b.onclick = () => { pickCat = id; drawCats(); draw(); (cats.querySelector(".on")||cats.querySelector("button"))?.focus(); };
        cats.append(b);
      };
      add('all', 'Todos');
      (groups || []).forEach(g => { const gid = String(g.category_id); if (adultCats.has(gid)||hidden.has(gid)) return; add(gid, g.category_name || g.name || 'Sem nome'); });
    };
    const draw = () => {
      const t = normTxt(q.value).trim();
      list.innerHTML = '';
      available.filter(x => inCat(x, pickCat) && (!t || normTxt(x.name).includes(t))).slice(0, 150).forEach(x => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = x.name || '';
        b.onclick = () => { box.classList.add('hidden'); pipOpen(x); };
        list.append(b);
      });
    };
    q.oninput = draw; drawCats(); draw();
    nativeSync();
    ($('pipPickerList').querySelector('button') || $('pipPickerClose')).focus();
  }
  function pipSwap() {
    if (!pipItem) return;
    const old = activeItem, nu = pipItem;
    if(isAdultItem(nu)||hiddenItem(nu,'live')){pipClose();return;}
    activeItem = nu; previewStreamKey = String(nu.stream_id || nu.id);
    if(!nativeLiveQueue.some(x=>itemIdOf(x,'live')===previewStreamKey)){selectedCategory='all';$('search').value='';renderCategories();renderVerticalList(items);}
    $('items').querySelectorAll('button[data-native-item]').forEach(b=>b.classList.toggle('active-item',b.dataset.nativeItem===previewStreamKey));
    playStream(nu, 'live'); loadChannelEpg(nu);
    if (old) pipOpen(old); else pipClose();
  }
  function liveOnlyUI() {
    const live = kind === 'live';
    document.querySelectorAll('.live-only').forEach(b => { if (b.id !== 'castBtn') b.classList.toggle('hidden', !live); });
    if (!live) { pipClose(); closeEpgFull(); }
  }
  function fsKeep() { showFsOverlayTemporarily(); }
  if ($('fsOverlay')){const b=document.createElement('button');b.type='button';b.textContent='Formato de tela';b.onclick=e=>{e.stopPropagation();XTAndroid.aspect();fsKeep();};const host=$('fsOverlay');const actionBox=document.createElement('div');actionBox.className='v11-player-extra';host.append(actionBox);actionBox.append(b);for(const [label,fn] of [['Áudio / Legendas',()=>XTAndroid.tracks()],['Diagnóstico',()=>XTAndroid.diagnostic()]]){const a=document.createElement('button');a.type='button';a.textContent=label;a.onclick=e=>{e.stopPropagation();fn();fsKeep();};actionBox.append(a);}}
  if ($('fsEpg')) {
    $('fsEpg').onclick = e => { e.stopPropagation(); openEpgFull(); };
    $('fsFav').onclick = e => { e.stopPropagation(); toggleLiveFav(); fsKeep(); };
    $('fsMulti').onclick = e => { e.stopPropagation(); if (pipItem) pipClose(); else openPicker(); };
  }
  function relocateLayers() {
    const fe = document.fullscreenElement || document.webkitFullscreenElement;
    const host = fe || document.body;
    ['pip', 'epgFull', 'pipPicker'].forEach(id => { const n = $(id); if (n && n.parentNode !== host) host.appendChild(n); });
    if ($('fsLiveBar')) $('fsLiveBar').classList.toggle('hidden', !(fe && kind === 'live'));
    if (pipItem) pipSize();
    syncFavBtns();
  }
  document.addEventListener('fullscreenchange', relocateLayers);
  document.addEventListener('webkitfullscreenchange', relocateLayers);
  if ($('epgFullBtn')) {
    $('epgFullBtn').onclick = openEpgFull;
    $('epgFullClose').onclick = closeEpgFull;
    $('favLiveBtn').onclick = toggleLiveFav;
    $('epgFullFav').onclick = toggleLiveFav;
    $('multiBtn').onclick = () => { if (pipItem) pipClose(); else openPicker(); };
    $('pipClose').onclick = e => { e.stopPropagation(); pipClose(); };
    $('pipPickerClose').onclick = () => $('pipPicker').classList.add('hidden');
    $('pipSwap').onclick = e => { e.stopPropagation(); pipSwap(); };
    $('pipChange').onclick = e => { e.stopPropagation(); $('pip').classList.remove('menu'); openPicker(); };
    // arrastar + toque abre menu
    const pip = $('pip'); let drag = null, moved = false;
    pip.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      const r = pip.getBoundingClientRect(); drag = { dx: e.clientX - r.left, dy: e.clientY - r.top }; moved = false;
      pip.setPointerCapture(e.pointerId);
    });
    pip.addEventListener('pointermove', e => {
      if (!drag) return; moved = true;
      pip.style.left = Math.max(0, Math.min(innerWidth - pip.offsetWidth, e.clientX - drag.dx)) + 'px';
      pip.style.top = Math.max(36, Math.min(innerHeight - pip.offsetHeight, e.clientY - drag.dy)) + 'px';
      pip.style.right = 'auto';
    });
    pip.addEventListener('pointerup', () => { if(drag&&moved)lsSet('v13_pip_pos',{left:pip.offsetLeft,top:pip.offsetTop});if (drag && !moved) pip.classList.toggle('menu'); drag = null; });
    // reflete mudança de canal / categoria
    const _pl = playStream;
    document.addEventListener('click', () => setTimeout(() => { syncFavBtns(); liveOnlyUI(); }, 50), true);
  }
  // ---- Transmitir (Cast / AirPlay) ----
  (function () {
    const v = $('video'), btn = $('castBtn'); if (!v || !btn) return;
    if (window.XTAndroid) { btn.classList.add('hidden'); return; }
    const show = () => btn.classList.remove('hidden');
    try {
      if (window.WebKitPlaybackTargetAvailabilityEvent) {
        v.addEventListener('webkitplaybacktargetavailabilitychanged', e => { if (e.availability === 'available') show(); else btn.classList.add('hidden'); });
        btn.onclick = () => v.webkitShowPlaybackTargetPicker();
      } else if (v.remote && v.remote.watchAvailability) {
        v.remote.watchAvailability(a => { if (a) show(); else btn.classList.add('hidden'); }).catch(() => {});
        btn.onclick = () => v.remote.prompt().catch(() => {});
      }
    } catch (_) {}
  })();

  // ==========================================================================
  // v8 — MAC do player web (por navegador) + presença
  // ==========================================================================
  function webMac() {
    let m = lsGet('xt_webmac', '');
    if (typeof m !== 'string' || !/^02(:[0-9A-F]{2}){5}$/.test(m)) {
      const r = new Uint8Array(5);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(r); else for (let i = 0; i < 5; i++) r[i] = Math.floor(Math.random() * 256);
      m = '02:' + [...r].map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(':');
      lsSet('xt_webmac', m);
    }
    return m;
  }
  function deviceToken() {
    let t=lsGet('xt_device_token','');
    if(!/^[a-f0-9]{64}$/.test(t)) { const a=new Uint8Array(32); crypto.getRandomValues(a); t=Array.from(a,b=>b.toString(16).padStart(2,'0')).join('');lsSet('xt_device_token',t); }
    return t;
  }
  async function macCall(action, extra, signal) {
    try {
      return await portalJson('api.php?action=' + action, { method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ web: 1, mac: webMac(), device_token:deviceToken(),device_recovery:deviceRecovery }, extra || {})) },action==="mac_test"?45000:6500);
      
    } catch (_) { return null; }
  }
  function showMacTexts() {
    const m = lsGet('xt15_display_mac','') || webMac();
    document.querySelectorAll('.js-mac').forEach(e => { e.textContent = (e.id==='loginMac'?'':'MAC: ') + m; });
  }
  (function setupMac() {
    if (window.XT_PREVIEW) return;
    const lt = document.querySelector('#serverScreen .login-title');
    if (lt && !document.getElementById('loginMac')) { const d = document.createElement('div'); d.id = 'loginMac'; d.className = 'mac-line js-mac'; lt.after(d); }
    const ex = $('expiryText');
    if (ex && !document.getElementById('homeMac')) { const d = document.createElement('div'); d.id = 'homeMac'; d.className = 'expiry-text mac-line js-mac'; ex.after(d); }
    showMacTexts();
  })();
  let macLastState = '';
  function macPing(force) {
    if (window.XT_PREVIEW || !inSession) return;
    const v = $('video');
    const playing = v && v.getAttribute('src') && !v.paused && !v.ended && v.readyState>=2;
    const st = playing ? 'watching' : 'open';
    const item=currentVod?.item||activeItem;
    const wn = playing ? (currentVod ? (currentVod.kind==='series'?'Série: ':'Filme: ')+currentVod.name : (item?.name||item?.title||'')) : '';
    const sig = st + '|' + wn;
    if (!force && sig === macLastState) return;
    macLastState = sig;
    macCall('mac_ping', { state: st, watching: wn, server: serverIndex >= 0 ? ((cfg.serverKeys || [])[serverIndex] || '') : 'free' }).then(r=>{if(r?.ok&&adminScreen())applyMulti(r.multi ?? cfg.multi_default);});
  }
  // Presence is sent every 2 minutes, plus playback changes.
  setInterval(() => { if (inSession) macPing(true); }, 120000);
  document.addEventListener('playing', () => setTimeout(() => macPing(false), 300), true);
  document.addEventListener('pause', () => setTimeout(() => macPing(false), 300), true);
  window.addEventListener('pagehide', () => {
    try { if (inSession && navigator.sendBeacon) navigator.sendBeacon('api.php?action=mac_ping', new Blob([JSON.stringify({ web: 1, mac: webMac(), device_token:deviceToken(),device_recovery:deviceRecovery, state: 'off' })], { type: 'application/json' })); } catch (_) {}
  });
  // MAC cadastrado no painel: mostra no login (botão por servidor) e entra sozinho se for só 1
  async function macEnter(en, quiet=false, confirmed=()=>{}) {
    if(en.test && en.test_until && en.test_until<=Date.now()/1000){toast('Seu teste terminou.',4000);return false;}
    const key = en.server.key || '';
    const idx = key === 'free' ? -1 : (cfg.serverKeys || []).indexOf(key);
    const prevS = server, prevC = creds;
    server = normalize(en.server.dns);
    creds = { username: en.username, password: en.password };
    let info = null;
    try { const r = await api('player_api.php', {}, { noRefresh: true }); if (!r?.user_info || String(r.user_info.auth)!=='1' || /expired|disabled|banned/i.test(String(r.user_info.status)) || (Number(r.user_info.exp_date)>100000&&Number(r.user_info.exp_date)<Date.now()/1000)) throw Error('auth'); info = r.user_info; }
    catch (_) { creds = prevC; server = prevS; if(!quiet)toast(paidFailure, 5000); return false; }
    if(!vault.accounts)vault.accounts=[];
    vault.accounts=vault.accounts.filter(e=>e.server.key!==key).concat(en);persist();
    confirmed();
    macClientName = en.name || '';
    await enter(en.server.dns, en.username, en.password, key !== 'free' && en.server.type!=='free', en.server.name || 'Servidor', idx, info, { hit: true, keep: false, test: !!en.test, mac:true });
    return true;
  }
  function renderMacCard(entries) { renderActivation(entries); }
  async function macAutoLogin() {
    if (window.XT_PREVIEW || inSession) return;
    const x=await macCall('mac_lookup');
    if(!x){
      hostingDown=true;
      const entries=(vault.accounts||[]).filter(e=>!e.test || Number(e.test_until)>Date.now()/1000);
      renderMacCard(entries);
      if(!(cfg.paid_servers||[]).length || !vault.directory || !Object.keys(vault.directory).length){
        const b=document.createElement('button');b.textContent='Entrar com servidor e conta';
        b.onclick=()=>{selectedPaidIndex=(cfg.serverKeys||[]).length;selectedPaidName='Servidor';openLoginModal('Servidor');setManualDnsVisible(true);};$('paidChoices').append(b);
      }
      const last=lsGet('xt15_last',null),entry=entries.find(e=>e.server.key===last?.uid);
      if(resumePending && entry){resumePending=false;await macEnter(entry);}
      return;
    }
    if(!x.ok) { if(resumePending && lsGet('xt15_last',null)){resumePending=false;toast(paidFailure,5000);}else if(x?.error)toast(x.error,5000);return; }
    if(x.display_mac){lsSet('xt15_display_mac',x.display_mac);showMacTexts();}
    applyMulti(x.multi ?? cfg.multi_default);
    if(inSession)return;
    const entries=(x.entries||[]).filter(e=>e&&e.username);
    hostingDown=false;
    vault.accounts=entries.concat((vault.accounts||[]).filter(e=>(vault.queue||[]).some(j=>j.server===e.server.key) && !entries.some(r=>r.server.key===e.server.key)));persist();
    flushRegistrations();
    // Remove only local copies of old trials; the server is the sole authority.
    lsSet('xt_lists',listsGet().filter(e=>!e.test));
    renderMacCard(entries);
    async function status(en) {
      const url=normalize(en.server.dns)+'/player_api.php?'+new URLSearchParams({username:en.username,password:en.password});
      const lookup=async()=>{ return XTAndroid.api(url); };
      try {const r=await lookup(), u=r?.user_info;if(!u)return;
        const exp=Number(u.exp_date||0); en._expiry=formatExpiry(u.exp_date);
        en._status=(String(u.auth)==='0'||/expired|disabled|banned/i.test(String(u.status))||(exp>100000&&exp<Date.now()/1000))?'expired':String(u.auth)==='1'?'active':'unknown';
      }catch(_){};
    }
    if(resumePending && !trialBusy){
      resumePending=false;
      const last=lsGet('xt15_last',null);
      if(last){
        const entry=entries.find(e=>e.server.key===last.uid);
        const saved=!last.mac && listsGet().find(e=>e.serverUid===last.uid && e.username===last.user);
        if(entry) {await macEnter(entry);if(inSession)return;}
        else if(saved && cfg.paid_servers.some(s=>s.uid===last.uid && s.visible_android!==false && s.login_visible!==false)){await enterFromList(saved);if(inSession)return;}
        else if(last.mac){lsSet('xt15_last',null);lsSet('xt15_order',null);clearKeepStore();}
        else toast(paidFailure,5000);
      }
    }
    await Promise.all(entries.map(status));
    if(!inSession&&$('paidChoices')._entries===entries)renderMacCard(entries);
  }
  if ($('activationRefresh')) $('activationRefresh').onclick=async()=>{const b=$('activationRefresh');b.disabled=true;try{await refreshActivation();}finally{b.disabled=false;}};
  if (!window.XT_PREVIEW) setTimeout(() => { if (!inSession) {
      if(window.MollyLocal || !cfg.intro?.enabled || window.m15IntroReady)refreshActivation();
      else window.addEventListener('m15intro',()=>{if(!inSession)refreshActivation();},{once:true});
    } }, 500);

  // ==========================================================================
  // v8 — Rádio (só áudio, sem pausa: usa "Parar" para liberar memória)
  // ==========================================================================
  let radioAudio = null, radioCur = -1;
  function radioList() { return (cfg.radio || []).filter(r => r && r.url).slice().sort((x, y) => String(x.name || '').localeCompare(String(y.name || ''), 'pt')); }
  function radioStop() {
    if($('rdStop'))$('rdStop').hidden=true;window.MollyTools?.radioStopped();
    if (radioAudio) { try { radioAudio.pause(); radioAudio.removeAttribute('src'); radioAudio.load(); } catch (_) {} radioAudio = null; }
    radioCur = -1;
    if ($('rdNowName')) { $('rdNowName').textContent = '—'; $('rdMsg').textContent = ''; $('rdNowLogo').textContent = '📻'; }
    document.querySelectorAll('.rd-item.on').forEach(e => e.classList.remove('on'));
    if($('homeScreen')?.classList.contains('active'))setTimeout(()=>syncAdmin(true),0);
  }
  function radioPlay(i) {
    const L = radioList(), r = L[i]; if (!r) return;
    stopVideo();
    if (radioAudio) { try { radioAudio.pause(); } catch (_) {} }
    nativePost('radioQueue',{stations:L.map(s=>({url:s.url,title:s.name})),index:i});
    radioAudio = XTAndroid.makeRadio(r.name || 'Rádio');
    radioAudio.preload = 'none';
    radioCur = i; $('rdStop').hidden=false;
    const currentAudio=radioAudio;
    radioAudio.onended=radioAudio.onpause=()=>{if(currentAudio===radioAudio){$('rdStop').hidden=false;}};
    $('rdMsg').textContent = 'Conectando...';
    radioAudio.onplaying = () => {if(currentAudio!==radioAudio)return;$('rdStop').hidden=false; $('rdMsg').textContent = 'No ar'; };
    radioAudio.addEventListener('timeupdate',()=>{if(currentAudio!==radioAudio)return;const text=radioAudio.readyState>=2?'No ar':'Reconectando...';if($('rdMsg').textContent!==text)$('rdMsg').textContent=text;});
    radioAudio.onerror = () => {if(currentAudio!==radioAudio)return;$('rdStop').hidden=false;
      const mixed = location.protocol === 'https:' && /^http:/i.test(r.url);
      $('rdMsg').textContent = mixed ? 'Este link é http e o player está em https: o navegador bloqueia. Use link https.' : 'Não foi possível tocar esta rádio.';
    };
    radioAudio.src = r.url;
    radioAudio.play().catch(() => {});
    showRadioStation(i);
  }
  function showRadioStation(i){
    const r=radioList()[i];
    if(!r)return;
    radioCur=i;
    $('rdNowName').textContent = r.name || 'Rádio';
    const lg = $('rdNowLogo'); lg.textContent = '';
    if (r.logo) { const im = document.createElement('img'); im.src = r.logo; im.alt = ''; im.onerror = () => { lg.textContent = '📻'; }; lg.append(im); } else lg.textContent = '📻';
    document.querySelectorAll('.rd-item').forEach((e, k) => e.classList.toggle('on', k === i));
  }
  function radioStep(delta){const L=radioList();if(!L.length)return;const index=radioCur<0?(delta>0?0:L.length-1):(radioCur+delta+L.length)%L.length;radioPlay(index);}
  window.m23Radio={list:radioList,current:()=>radioCur,play:radioPlay,step:radioStep,stop:radioStop};
  window.mollyRadioStation=showRadioStation;
  function renderRadio() {
    window.MollyTools?.configure();
    if(!$('rdPrev')){const bar=document.createElement('div');bar.className='m23-radio-controls';for(const [id,label,delta] of [['rdPrev','⏮ Anterior',-1],['rdNext','Próxima ⏭',1]]){const b=document.createElement('button');b.id=id;b.type='button';b.textContent=label;b.onclick=()=>radioStep(delta);bar.append(b);}$('rdStop')?.before(bar);}
    const box = $('rdList'); if (!box) return;
    const L = radioList();
    box.innerHTML = L.length ? '' : '<div class="gm-empty">Nenhuma rádio cadastrada.</div>';
    L.forEach((r, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'rd-item' + (i === radioCur ? ' on' : '');
      const ic = document.createElement('span'); ic.className = 'rd-ic';
      if (r.logo) { const im = document.createElement('img'); im.src = r.logo; im.alt = ''; im.loading = 'lazy'; im.onerror = () => { ic.textContent = '📻'; im.remove(); }; ic.append(im); } else ic.textContent = '📻';
      const nm = document.createElement('span'); nm.textContent = r.name || 'Rádio';
      b.append(ic, nm); b.onclick = () => radioPlay(i); box.append(b);
    });
  }
  // V23: configuration revision is polled only on activation/home, never while streaming.
  let syncBusy=false, syncDue=0, syncFailures=0, syncedRevision=null, syncController=null, syncImmediatePending=false;
  function adminScreen(){return !document.hidden && ($('serverScreen')?.classList.contains('active')||$('homeScreen')?.classList.contains('active')) && !playbackFullscreen() && !radioAudio && !$('video')?.getAttribute('src');}
  function stopAdminOutside(){if(!adminScreen()){syncController?.abort();syncImmediatePending=false;}}
  const adminScreenObserver=new MutationObserver(stopAdminOutside);
  for(const id of ['homeScreen','serverScreen','videoContainer'])adminScreenObserver.observe($(id),{attributes:true,attributeFilter:['class']});
  adminScreenObserver.observe($('video'),{attributes:true,attributeFilter:['data-xt-native-active']});
  window.m23AdminScreen=adminScreen;
  async function syncAdmin(immediate=false){
    if(window.XT_PREVIEW||!adminScreen()||(!immediate&&Date.now()<syncDue))return;
    if(syncBusy){if(immediate&&syncController?.signal.aborted)syncImmediatePending=true;return;}
    syncController?.abort();syncController=new AbortController();const signal=syncController.signal;
    syncBusy=true;let revisionOk=false;
    const stillHere=()=>!signal.aborted&&adminScreen();
    try{
      const rev=await portalJson('api.php?action=revision',{cache:'no-store',signal});
      if(!rev?.ok||!rev.revision)throw Error('offline');
      revisionOk=true;
      if(!stillHere())return;
      window.m23HostingState?.(true);
      if(rev.revision!==syncedRevision?.revision){
        const old=cfg,oldKey=serverIndex>=0?(old.serverKeys||[])[serverIndex]:'free';
        const picked=selectedPaidIndex>=0?(old.serverKeys||[])[selectedPaidIndex]:null;
        const settingsChanged=!syncedRevision||rev.settings_revision!==syncedRevision.settings_revision;
        const serversChanged=!syncedRevision||rev.servers_revision!==syncedRevision.servers_revision;
        const accountsChanged=!syncedRevision||rev.accounts_revision!==syncedRevision.accounts_revision;
        if(settingsChanged){
          const fresh=await portalJson('api.php?action=config',{cache:'no-store',signal});
          if(!fresh?.ok||!stillHere())throw Error('sync');
          // The admin may save again between the two requests; retry next cycle.
          if(fresh.revision!==rev.revision)throw Error('revision');
          cfg=fresh;window.APP_CONFIG=cfg;localStorage.setItem('m16config',JSON.stringify(cfg));
          if(inSession&&oldKey&&oldKey!=='free'){
            const idx=(cfg.serverKeys||[]).indexOf(oldKey);
            if(idx>=0)serverIndex=idx;else if(macSession){/* lookup uses the old key, not another server */}
            else {logout({keepList:true});return;}
          }
          if(picked){const idx=(cfg.serverKeys||[]).indexOf(picked);if(idx>=0)selectedPaidIndex=idx;else if(loginModalOpen()){ $('loginError').textContent='Servidor alterado. Feche e selecione novamente.'; $('loginBtn').disabled=true; }}
          applyAppearanceFromConfig();window.MollyTools?.configure();
          // Refresh menu labels, including server name after logo changes.
          if(inSession)updateServerLabels();
        }
        if(!stillHere())return;
        if(serversChanged||accountsChanged){
          if(inSession){if(await tryRefreshCreds(true,true,oldKey,signal)){preparedFolders.clear();epgSeed=null;freeCounts.clear();}if(!stillHere())return;}
          else {
            const x=await macCall('mac_lookup',undefined,signal);if(!x?.ok||!stillHere())throw Error('lookup');
            const entries=x.entries||[];const previous=vault.accounts||[];
            for(const en of entries){const prior=previous.find(p=>p.server.key===en.server.key&&p.username===en.username);if(prior){en._status=prior._status;en._expiry=prior._expiry;}}
            vault.accounts=entries.concat(previous.filter(e=>(vault.queue||[]).some(j=>j.server===e.server.key)&&!entries.some(r=>r.server.key===e.server.key)));persist();
            renderMacCard(vault.accounts);applyMulti(x.multi??cfg.multi_default);
          }
        }
        if(serversChanged&&stillHere())await cacheDirectory(cfg,true,signal);
        if((settingsChanged||serversChanged)&&stillHere())await warmFree(signal);
        if(!stillHere())return;
        if(!syncedRevision||rev.games_revision!==syncedRevision.games_revision)gamesCache=null;
        syncedRevision=rev;
        window.dispatchEvent(new CustomEvent('m23Synced',{detail:{signal}}));
      }else if(immediate)window.dispatchEvent(new CustomEvent('m23Synced',{detail:{signal}}));
      hostingDown=false;syncFailures=0;syncDue=Date.now()+20000;
      if(vault.queue?.length&&stillHere())await flushRegistrations(signal);
    }catch(_){if(signal.aborted||!adminScreen())return;if(!revisionOk)window.m23HostingState?.(false);hostingDown=true;syncFailures=Math.min(4,syncFailures+1);syncDue=Date.now()+20000*Math.pow(2,syncFailures);}
    finally{syncBusy=false;if(syncImmediatePending){syncImmediatePending=false;if(adminScreen())setTimeout(()=>syncAdmin(true),0);}}
  }
  setInterval(()=>syncAdmin(),2000);
  document.addEventListener('visibilitychange',()=>{stopAdminOutside();if(!document.hidden)syncAdmin(true);});
  applyMulti(multiAllowed);
  function openRadio() {
    if (secState('radio') !== 'open') { showLocked(); return; }
    closeVodPlayer(); closeVodDetail(); stopVideo();
    renderRadio(); show('radioScreen');
  }
  if ($('radioBtn')) {
    $('radioBtn').onclick = openRadio;
    if ($('rdStop')) $('rdStop').onclick = radioStop;
    // só aparece se houver rádios cadastradas (e respeita liberado/bloqueado/escondido por servidor)
    const _as = applySections;
    applySections = function () { _as(); $('radioBtn').classList.toggle('hidden', !radioList().length); };
  }

  window.XTAndroidBack = () => {
    if(window.MollyTools?.back())return;
    const preparing = $('catalogPreparation');
    if (preparing) {
      cancelCatalogs();
      preparing.oncancel?.();
      preparing.remove();
      logout({keepList:true});
      return;
    }
    const linkModal=$('linkModal');if(linkModal&&!linkModal.classList.contains('hidden')){$('linkClose')?.click();return;}
    if(document.querySelector('.v11-category-modal')){document.querySelector('.v11-category-modal').remove();return;}
    if(document.activeElement&&document.activeElement.id==='pipMove'){document.activeElement.blur();$('pip').classList.remove('menu');nativeSync();return;}
    if (!$('pipPicker').classList.contains('hidden')) { $('pipPicker').classList.add('hidden'); nativeSync(); return; }
    if (!$('epgFull').classList.contains('hidden')) { closeEpgFull(); nativeSync(); return; }
    if ($('pip').classList.contains('menu')) { $('pip').classList.remove('menu'); nativeSync(); return; }
    if (pinOpen()) { closePin(false); return; }
    if (noticeOpen()) { closeNotice(); return; }
    if (loginModalOpen()) { closeLoginModal(); return; }
    if (supportOpen()) { closeSupportModal(); return; }
    if (currentVod) { askLeaveVod(); return; }
    if (isVideoFullscreen()) { exitFullScreen(); return; }
    if (vodDetailOpen) { closeVodDetail(); return; }
    if ($('catalogScreen').classList.contains('active') || $('gamesScreen').classList.contains('active') || $('radioScreen').classList.contains('active') || $('settingsScreen').classList.contains('active') || $('contractScreen').classList.contains('active')) {
      stopVideo(); pipClose(); closeEpgFull(); show('homeScreen'); return;
    }
    XTAndroid.exit();
  };

  // APK-only V11.1: metadata and commands for native fullscreen controls.
  // The original PHP, config, MAC, API, parental restrictions and Web UI are unchanged.
  const nativeCss = document.createElement('style');
  nativeCss.textContent = `
    #videoContainer.xt-fs #fsOverlay, #videoContainer.vod-full #fsOverlay,
    #videoContainer.xt-fs #xt-native-controls, #videoContainer.vod-full #xt-native-controls {display:none!important}
    #pipPicker .pip-picker-box{width:min(820px,94vw);max-height:88vh}
    #pipPicker button:focus,#pip button:focus,#epgFull button:focus{outline:3px solid #a78bfa;outline-offset:-3px;background:#4c1d95;color:white}
    #pipPickerList,#pipPickerCats{min-height:0;overflow:auto}
  `;
  // V13 original geometry: keep focus decoration inside the existing button bounds.
  nativeCss.textContent += `
    #homeScreen.v12-home :is(.iptv-tile,.iptv-side-btn,.radio-btn,.v12-shortcut,.v12-footer-game):focus {
      outline:2px solid #fff!important;outline-offset:-3px!important;
      box-shadow:inset 0 0 0 1px var(--v12-hi),inset 0 0 8px var(--v12-hi)!important;
    }
    #homeScreen.v12-home .iptv-side-btn .tile-label {min-width:0;max-width:100%;overflow-wrap:anywhere}
  `;
  nativeCss.textContent += `
    #serverScreen .v11-mac { border:none; box-shadow:none; }
    html body #serverScreen button:focus,html body #serverScreen a:focus,
    html body #loginModal button:focus,html body #loginModal input:focus,
    html body #loginModal a:focus {
      outline:3px solid #fff!important;outline-offset:-4px!important;
      box-shadow:inset 0 0 0 1px #101010,inset 0 0 0 6px #101010,0 0 0 1px #101010!important;
      transition:none!important;animation:none!important;
    }
    html body #serverScreen button:focus,html body #loginModal button:focus {transform:scale(1.015)!important;z-index:2;}
    html body #tickerText,html body #tickerPlayerText { -webkit-text-stroke-width:0!important; }
    html.m22-playing #tickerText {animation-play-state:paused!important;}

    #vdSeasons .vd-eps { display:flex; flex-direction:column; }
    #vdSeasons .vd-ep { width:100%; }
    /* V24: distinguish keyboard focus from a yellow selected/primary fill. */
    html body button.primary:focus,html body button.on:focus,
    html body button.active-tab:focus,html body button.active-item:focus,
    html body button[aria-pressed="true"]:focus,html body #vdPlay:focus,
    html body #vdSeasons .vd-tab:focus {
      outline:3px solid #fff!important;outline-offset:-4px!important;
      box-shadow:inset 0 0 0 1px #111,inset 0 0 0 6px #111!important;
      transition:none!important;
    }
    html body .search-pill:focus-within {
      outline:3px solid #ffda38!important;outline-offset:2px!important;
      box-shadow:none!important;
    }
    html body .search-pill #search:focus,html body .search-pill #search:hover {
      outline:none!important;box-shadow:none!important;
    }
    html body #vodSearchBtn:focus {outline:3px solid #ffda38!important;outline-offset:2px!important;}
    html body #vodSearchBtn:hover:not(:focus){outline:none!important;}
  `;
  document.head.append(nativeCss);
  const loginHeading=document.querySelector('#serverScreen .v11-right h2');
  if(loginHeading)loginHeading.textContent='Listas/Servidores';
  function nativePost(op,data={}) { try { XtNative.postMessage(JSON.stringify({op,...data})); } catch (_) {} }
  function nativeModalRoot(){
    if(window.MollyTools?.dialog())return MollyTools.dialog();
    for(const id of ['pipPicker','epgFull','v13MessageModal']){const el=$(id);if(el&&!el.classList.contains('hidden'))return el;}
    const p=$('pip');return p&&!p.classList.contains('hidden')&&p.classList.contains('menu')?p:null;
  }
  let indexedQueue, indexedChannel, indexedPosition;
  function nativeChannels(){
    const pool=nativeLiveQueue; // already filtered when the displayed list was rendered
    const id=activeItem?itemIdOf(activeItem,'live'):'';
    if (indexedQueue !== pool || indexedChannel !== id) {
      indexedQueue = pool; indexedChannel = id;
      indexedPosition = pool.findIndex(x=>itemIdOf(x,'live')===id);
    }
    return {pool,index:indexedPosition};
  }
  function nativeSync(){
    if(document.hidden) return;
    const full=isVideoFullscreen()||isVodFull();
    if(!full){if(nativeUiSignature!=='{"full":false}'){nativeUiSignature='{"full":false}';nativePost('playerUi',{full:false});}return;}
    const mode=currentVod?currentVod.kind:'live';
    const ch=full&&mode==='live'?nativeChannels():{pool:[],index:-1};
    const ctx=currentVod;
    const prev=mode==='live'?ch.index>0:mode==='series'?!!vodEpisodes[ctx.epIdx-1]:true;
    const next=mode==='live'?ch.index>=0&&ch.index+1<ch.pool.length:mode==='series'?!!vodEpisodes[ctx.epIdx+1]:true;
    const fav=ctx?getFavs(ctx.kind).has(String(ctx.resId)):!!activeItem&&getFavs('live').has(itemIdOf(activeItem,'live'));
    const data=full?{full:true,multiAllowed,timerClock:window.MollyTools?.clock()||'',mode,title:ctx?ctx.name:(activeItem?.name||$('fsChannelTitle')?.textContent||''),server:serverName||'',pos:mode==='live'?ch.index+1:0,total:mode==='live'?ch.pool.length:0,prev,next,fav,pip:!!pipItem,modal:!!nativeModalRoot(),busy:nativeEpisodePending}:{full:false};
    const sig=JSON.stringify(data);
    if(sig!==nativeUiSignature){nativeUiSignature=sig;nativePost('playerUi',data);}
  }
  function decodeNativeEpgTitle(value){
    const raw=String(value||'');
    try{const bytes=Uint8Array.from(atob(raw),c=>c.charCodeAt(0));const txt=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(txt)?raw:txt;}catch(_){return raw;}
  }
  async function nativeEpg(requestId){
    const item=activeItem;
    if(!isVideoFullscreen()||kind!=='live'||!item||isAdultItem(item)||hiddenItem(item,'live')){nativePost('playerEpg',{requestId,rows:[],message:'Nenhuma programação disponível.'});return;}
    const session=server+'|'+(creds?.username||'');
    try{
      let d;
      try{d=await api('player_api.php',{action:'get_simple_data_table',stream_id:item.stream_id||item.id});}catch(_){d=null;}
      if(!Array.isArray(d?.epg_listings)||!d.epg_listings.length)d=await api('player_api.php',{action:'get_short_epg',stream_id:item.stream_id||item.id,limit:20});
      if(activeItem!==item||session!==server+'|'+(creds?.username||'')||!isVideoFullscreen())return;
      const now=Date.now()/1000;
      const rows=(Array.isArray(d?.epg_listings)?d.epg_listings:[]).slice(0,250).map(ep=>{
        const st=Number(ep.start_timestamp)||0,en=Number(ep.stop_timestamp)||0;
        return {time:[formatEpgTime(ep,true),formatEpgTime(ep,false)].filter(Boolean).join(' – '),title:decodeNativeEpgTitle(ep.title||'').slice(0,500),day:st?new Date(st*1000).toLocaleDateString('pt-BR',{weekday:'short',day:'2-digit',month:'2-digit'}):'',now:st>0&&st<=now&&now<en};
      });
      nativePost('playerEpg',{requestId,rows,message:rows.length?'':'Sem EPG para este canal.'});
    }catch(_){nativePost('playerEpg',{requestId,rows:[],message:'EPG indisponível no momento.'});}
  }
  function nativeStep(delta){
    if(!isVideoFullscreen()&&!isVodFull())return;
    if(currentVod){
      if(currentVod.kind!=='series'||nativeEpisodePending)return;
      const prev=currentVod,rec=vodEpisodes[prev.epIdx+delta];
      if(!rec)return;
      savePosNow();startVod(seriesCtx(prev.item,prev.seriesId,prev.baseName,rec));
    }else if(kind==='live'){
      const {pool,index}=nativeChannels(),item=index<0?null:pool[index+delta];
      if(!item||hiddenItem(item,'live'))return;
      activeItem=item;previewStreamKey=itemIdOf(item,'live');
      $('items').querySelectorAll('button[data-native-item]').forEach(b=>b.classList.toggle('active-item',b.dataset.nativeItem===previewStreamKey));
      playStream(item,'live');loadChannelEpg(item);syncFavBtns();
    }
  }
  window.XTNativePlayerCommand=(cmd,arg)=>{
    if(cmd==='sync'){nativeUiSignature='';nativeSync();return;}
    if(cmd==='back'){window.XTAndroidBack?.();nativeSync();return;}
    if(!isVideoFullscreen()&&!isVodFull())return;
    switch(cmd){
      case 'timer': window.MollyTools?.timer();break;
      case 'previous': nativeStep(-1);break;
      case 'next': nativeStep(1);break;
      case 'favorite':
        if(currentVod){const k=currentVod.kind,id=String(currentVod.resId);toggleFav(k,id);const b=$('vdFav');if(b){const on=getFavs(k).has(id);b.textContent=on?'★ Favorito':'☆ Favoritar';b.classList.toggle('on',on);}refreshVodSpecialCounts();if(vodCat==='__fav')renderVodGrid();}
        else toggleLiveFav();break;
      case 'epg': nativeEpg(arg);break;
      case 'pipOpen': if(kind==='live')openPicker();break;
      case 'pipSwap': if(kind==='live')pipSwap();break;
      case 'pipClose': pipClose();break;
      case 'pipPosition': {
        const p=$('pip');if(!pipItem||!p)return;
        const pad=42;const r=p.getBoundingClientRect();
        p.style.left=Math.max(0,arg==='tr'||arg==='br'?innerWidth-r.width-pad:pad)+'px';
        p.style.top=Math.max(36,arg==='bl'||arg==='br'?innerHeight-r.height-pad:pad)+'px';
        p.style.right='auto';p.style.bottom='auto';lsSet('v13_pip_pos',{left:p.offsetLeft,top:p.offsetTop});break;
      }
    }
    nativeSync();
  };
  function playbackUiChanged(){
    const full=playbackFullscreen();
    document.documentElement.classList.toggle('m22-playing',full);
    if(!full)languageDirty=true;
    nativeSync();
  }
  new MutationObserver(playbackUiChanged).observe($('videoContainer'),{attributes:true,attributeFilter:['class']});
  document.addEventListener('fullscreenchange',playbackUiChanged);
  for(const id of ['pip','pipPicker','epgFull'])new MutationObserver(nativeSync).observe($(id),{attributes:true,attributeFilter:['class']});
  function nativeSyncTick(){if(playbackFullscreen()||nativeUiSignature!=='{"full":false}')nativeSync();setTimeout(nativeSyncTick,window.XTAndroidPrefs?.performanceLight?550:300);}
  setTimeout(nativeSyncTick,300);
  nativeSync();


  // V13: notifications for registered device, individually acknowledged.
  if(!window.XT_PREVIEW){let messages=[],opened=null,busy=false,modal=$('v13MessageModal');const available=screen=>messages.filter(m=>m.until*1000>Date.now()&&(m.screen==='both'||m.screen===screen));
  function msgRender(){if(!adminScreen()&&!opened)return;for(const [id,screen] of [['msgHome','home'],['msgLogin','login']]){const b=$(id),n=available(screen).length;if(!b)continue;b.classList.toggle('hidden',!n);b.textContent='Mensagem'+(n>1?' ('+n+')':'');b.onclick=()=>{opened=available(screen)[0];if(!opened)return;$('v13MessageTitle').textContent=opened.title;$('v13MessageText').textContent=opened.text;$('v13MessageError').textContent='';modal.classList.remove('hidden');$('v13MsgRead').focus();};}if(opened&&!messages.some(m=>m.id===opened.id&&m.until*1000>Date.now())){opened=null;modal.classList.add('hidden');}}
  async function msgPoll(e){const signal=e?.detail?.signal;if(busy||!adminScreen()||signal?.aborted)return;busy=true;try{const r=await macCall('msg_list',undefined,signal);if(r?.ok&&!signal?.aborted&&adminScreen()){messages=r.messages||[];msgRender();}}finally{busy=false;}}
  $('v13MsgLater').onclick=()=>{modal.classList.add('hidden');opened=null;};$('v13MsgRead').onclick=async()=>{if(!opened||busy)return;busy=true;const m=opened,b=$('v13MsgRead');b.disabled=true;try{const r=await macCall('msg_ack',{scope:m.scope,id:m.id});if(!r?.ok)throw Error('Não foi possível confirmar. Tente novamente.');messages=r.messages||[];opened=null;modal.classList.add('hidden');msgRender();}catch(e){$('v13MessageError').textContent=e.message;}finally{busy=false;b.disabled=false;}};
  window.addEventListener('m23Synced',msgPoll);setInterval(msgRender,1000);}
})();
