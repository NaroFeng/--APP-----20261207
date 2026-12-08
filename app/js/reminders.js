/* 提醒中心（Session B2）— 互動首頁：FAB 新增提醒 ＋ ⚙️ 設定彈窗；樣式改由 app/css/reminders.css
   負責（.rm- 前綴 ＋ #tab-chat 限定作用域）。純離線：lohas-reminders-v1 / lohas-emergency-contacts-v1、
   15 秒到期輪詢、響鈴/語音雙開關（預設關）、.ics 匯出（VALARM）、緊急撥號。不修改 app.js 與 app.css。 */
(function () {
'use strict';
var K='lohas-reminders-v1', CK='lohas-emergency-contacts-v1';
var CATS=['用藥','喝水','行程'];
var ICON={'用藥':'💊','喝水':'💧','行程':'🚶'};
var CLS={'用藥':'rm-c-med','喝水':'rm-c-water','行程':'rm-c-plan'};
var QUICK=[{i:'💊',l:'吃藥',c:'用藥',t:'吃藥'},{i:'💧',l:'喝水',c:'喝水',t:'喝水'},{i:'🏥',l:'回診',c:'行程',t:'回診'},{i:'🚶',l:'散步',c:'行程',t:'散步'}];
var state=null,contacts=[],overlay=null,dial=null,fab=null,toast=null,addMask=null,setMask=null;
var queue=[],overlayOpen=false,testTimer=null,audioCtx=null,selCat='行程',selTitle='',rmHidden=false;

function $(s,r){return (r||document).querySelector(s);}
function pad2(n){return (n<10?'0':'')+n;}
function today(){var d=new Date();return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());}
function nowHM(){var d=new Date();return pad2(d.getHours())+':'+pad2(d.getMinutes());}
function hmMin(s){var p=String(s).split(':');return (parseInt(p[0],10)||0)*60+(parseInt(p[1],10)||0);}
function E(t,c,x){var n=document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n;}
function btn(c,t,fn){var b=E('button','rm-btn '+(c||''),t);b.type='button';b.addEventListener('click',fn);return b;}
function telOnly(s){return String(s||'').replace(/[^\d+]/g,'');}
function byTime(a,b){return hmMin(a.time)-hmMin(b.time);}
function weekDay(){return '星期'+'日一二三四五六'.charAt(new Date().getDay());}

/* ---- 資料儲存（鍵名相容）---- */
function defaults(){return[{id:'rm-d1',cat:'用藥',title:'早飯後服藥',time:'08:00',enabled:true,doneDate:''},
  {id:'rm-d2',cat:'喝水',title:'上午喝水',time:'10:00',enabled:true,doneDate:''},
  {id:'rm-d3',cat:'行程',title:'傍晚散步',time:'17:00',enabled:true,doneDate:''}];}
function norm(it){return{id:it.id||('rm-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)),
  cat:CATS.indexOf(it.cat)>=0?it.cat:'行程',title:String(it.title||'提醒'),
  time:/^\d{1,2}:\d{2}$/.test(String(it.time||''))?String(it.time).slice(0,5):'09:00',enabled:it.enabled!==false,doneDate:it.doneDate||''};}
function load(){var raw=null,data=null;
  try{raw=localStorage.getItem(K);data=raw?JSON.parse(raw):null;}catch(e){raw=null;data=null;}
  var fresh=!data||typeof data!=='object';if(fresh)data={};
  if(fresh||!Array.isArray(data.items))data.items=defaults();
  data.items=data.items.map(norm);
  var st=data.settings||{};data.settings={sound:st.sound===true,speech:st.speech===true};
  var day=today(),f={};Object.keys(data.fired||{}).forEach(function(k){if(k.slice(-10)===day)f[k]=1;});data.fired=f;
  return data;}
function save(){try{localStorage.setItem(K,JSON.stringify({v:1,items:state.items,settings:state.settings,fired:state.fired}));}catch(e){}}
function isDone(it){return it.doneDate===today();}
function loadContacts(){try{contacts=JSON.parse(localStorage.getItem(CK)||'[]');}catch(e){contacts=[];}if(!Array.isArray(contacts))contacts=[];}
function saveContacts(){try{localStorage.setItem(CK,JSON.stringify(contacts));}catch(e){}}

/* ---- 狀態提示（底部小提示）---- */
function showToast(m,hold){if(!toast||!m)return;toast.textContent=m;toast.hidden=false;
  if(toast._t)clearTimeout(toast._t);
  if(!hold)toast._t=setTimeout(function(){toast.hidden=true;},3600);}
function stat(m){var s=$('#rmStatus');if(s)s.textContent=m||'';showToast(m);}
function hideToast(){if(!toast)return;if(toast._t)clearTimeout(toast._t);toast.hidden=true;}

/* ---- 首頁骨架：頂部列 ＋ 今日進度卡片 ＋ 提醒清單 ---- */
function buildRoot(){var r=E('div','rm-root');r.id='rmRoot';
  r.innerHTML=[
  '<header class="rm-head"><div class="rm-head-txt"><h1 class="rm-title" id="rmToday"></h1><p class="rm-sub" id="rmTodaySub"></p></div>',
  '<button type="button" class="rm-btn rm-btn-ghost rm-btn-settings" id="rmSettingsBtn">⚙️ 設定</button></header>',
  '<section class="rm-card rm-card-progress"><div class="rm-prog-top"><span class="rm-prog-label">今日已完成 <b id="rmDoneCount">0</b> / <b id="rmTotalCount">0</b></span>',
  '<span class="rm-prog-pct" id="rmPct">0%</span></div><div class="rm-bar"><div class="rm-bar-fill" id="rmBarFill"></div></div>',
  '<div class="rm-next"><span class="rm-next-tag">下一筆</span><span class="rm-next-txt" id="rmNextTxt"></span></div></section>',
  '<h2 class="rm-sec-title">今日提醒清單</h2><div id="rmList"></div>',
  '<p class="rm-status" id="rmStatus" role="status" aria-live="polite"></p>'].join('');
  return r;}
function renderToday(){var d=new Date(),t=$('#rmToday'),s=$('#rmTodaySub');
  if(t)t.textContent=(d.getMonth()+1)+' 月 '+d.getDate()+' 日 '+weekDay();if(s)s.textContent='用藥、喝水、行程提醒都在這裡，全部離線運作。';}
function renderProgress(){var total=state.items.length,done=0;
  state.items.forEach(function(i){if(isDone(i))done++;});
  var dc=$('#rmDoneCount'),tc=$('#rmTotalCount'),pc=$('#rmPct'),bf=$('#rmBarFill');
  if(dc)dc.textContent=done;if(tc)tc.textContent=total;
  var pct=total?Math.round(done*100/total):0;if(pc)pc.textContent=pct+'%';if(bf)bf.style.width=pct+'%';
  var nx=$('#rmNextTxt');if(!nx)return;
  var pend=state.items.filter(function(i){return !isDone(i)&&i.enabled;}).sort(byTime);
  var unfin=state.items.filter(function(i){return !isDone(i);});
  if(!state.items.length)nx.textContent='還沒有提醒，點右下角的 ＋ 新增。';
  else if(!unfin.length)nx.textContent='今日提醒已全部完成 🎉';
  else if(pend.length)nx.textContent=pend[0].time+'　'+pend[0].title;
  else nx.textContent='今日剩下的提醒都已停用。';}
function renderList(){var box=$('#rmList');if(!box)return;box.innerHTML='';
  if(!state.items.length){box.appendChild(E('p','rm-empty','還沒有任何提醒，點右下角的 ＋ 按鈕新增。'));renderProgress();return;}
  state.items.slice().sort(byTime).forEach(function(it){
    var done=isDone(it),card=E('article','rm-card rm-item'+(done?' is-done':''));
    var top=E('div','rm-item-top'),badge=E('span','rm-badge '+(CLS[it.cat]||''));
    badge.appendChild(E('span','rm-badge-ico',ICON[it.cat]||'⏰'));
    badge.appendChild(E('span','',it.cat));
    top.appendChild(badge);top.appendChild(E('span','rm-time',it.time));
    card.appendChild(top);card.appendChild(E('h3','rm-item-title',it.title));
    var acts=E('div','rm-item-acts');
    acts.appendChild(btn('rm-btn-mini',it.enabled?'🔔 已開啟':'🔕 已停用',function(){
      it.enabled=!it.enabled;save();renderList();stat(it.enabled?'已啟用「'+it.title+'」。':'已停用「'+it.title+'」。');}));
    acts.appendChild(btn('rm-btn-mini rm-btn-danger','🗑 刪除',function(){
      state.items=state.items.filter(function(x){return x.id!==it.id;});save();renderList();stat('已刪除「'+it.title+'」。');}));
    card.appendChild(acts);
    var bd=btn('rm-btn-done',done?'✓ 已完成':'完成',function(){
      it.doneDate=isDone(it)?'':today();save();renderList();
      stat(isDone(it)?'已記錄「'+it.title+'」今日完成。':'已取消「'+it.title+'」完成狀態。');});
    bd.setAttribute('aria-pressed',done?'true':'false');
    card.appendChild(bd);box.appendChild(card);});
  renderProgress();}
function renderAll(){renderToday();renderList();renderToggles();}

/* ---- 新增提醒彈窗 ---- */
function openAdd(cat,title){selCat=cat||selCat||'行程';selTitle=title||'';var q=$('#rmQuick');
  if(q){Array.prototype.slice.call(q.children).forEach(function(c){c.classList.remove('is-on');});
    var hit=q.querySelector('[data-rm-cat="'+selCat+'"]');if(hit)hit.classList.add('is-on');}
  var ti=$('#rmTitle');if(ti)ti.value=selTitle;
  if(addMask)addMask.hidden=false;}function closeMask(m){if(m)m.hidden=true;}
function buildAdd(){addMask=E('div','rm-mask');addMask.id='rmAddMask';addMask.hidden=true;
  addMask.innerHTML=['<div class="rm-modal" role="dialog" aria-modal="true" aria-labelledby="rmAddTitle"><h2 class="rm-modal-title" id="rmAddTitle">新增提醒</h2>',
  '<p class="rm-sub">點一個常用標籤，時間與標題會自動填好。</p><div class="rm-quick" id="rmQuick"></div>',
  '<div class="rm-field"><label class="rm-label" for="rmTime">時間</label><input class="rm-input rm-input-time" id="rmTime" type="time" value="09:00"></div>',
  '<div class="rm-field"><label class="rm-label" for="rmTitle">標題</label><input class="rm-input" id="rmTitle" type="text" placeholder="例如：午飯後吃藥"></div>',
  '<div class="rm-modal-acts"><button type="button" class="rm-btn rm-btn-primary rm-btn-lg" id="rmAddBtn">加入今日提醒</button>',
  '<button type="button" class="rm-btn rm-btn-ghost rm-btn-lg" id="rmAddClose">取消</button></div></div>'].join('');
  document.body.appendChild(addMask);var q=$('#rmQuick');
  QUICK.forEach(function(k){var b=E('button','rm-quick-btn',k.i+' '+k.l);b.type='button';b.setAttribute('data-rm-cat',k.c);
    b.addEventListener('click',function(){selCat=k.c;selTitle=k.t;
      var ti=$('#rmTitle');if(ti)ti.value=k.t;
      Array.prototype.slice.call(q.children).forEach(function(c){c.classList.remove('is-on');});
      b.classList.add('is-on');stat('已選「'+k.l+'」，確認時間後按「加入今日提醒」。');});
    q.appendChild(b);});
  $('#rmAddBtn').addEventListener('click',addReminder);
  $('#rmAddClose').addEventListener('click',function(){closeMask(addMask);});
  addMask.addEventListener('click',function(ev){if(ev.target===addMask)closeMask(addMask);});}
function addReminder(){var title=(($('#rmTitle')||{}).value||'').trim(),time=(($('#rmTime')||{}).value||'').trim();
  if(!title){stat('請先輸入提醒標題。');return;}if(!/^\d{1,2}:\d{2}$/.test(time)){stat('請選擇正確的提醒時間。');return;}
  state.items.push(norm({cat:CATS.indexOf(selCat)>=0?selCat:'行程',title:title,time:time,enabled:true}));
  save();renderList();closeMask(addMask);
  var ti=$('#rmTitle');if(ti)ti.value='';
  stat('已新增提醒：'+title+'（'+time+'）。');}
/* ---- 設定彈窗 ---- */
function buildSettings(){setMask=E('div','rm-mask');setMask.id='rmSetMask';setMask.hidden=true;
  setMask.innerHTML=['<div class="rm-modal" role="dialog" aria-modal="true" aria-labelledby="rmSetTitle"><h2 class="rm-modal-title" id="rmSetTitle">⚙️ 設定</h2>',
  '<p class="rm-sub">響鈴與語音預設都是關的，開啟後到點才會提醒您。</p>',
  '<div class="rm-opt"><span class="rm-opt-name">🔔 響鈴音效</span><button type="button" class="rm-switch" id="rmSoundBtn" role="switch" aria-checked="false"><span>關</span></button></div>',
  '<div class="rm-opt"><span class="rm-opt-name">🗣 語音播報</span><button type="button" class="rm-switch" id="rmSpeechBtn" role="switch" aria-checked="false"><span>關</span></button></div>',
  '<div class="rm-modal-acts"><button type="button" class="rm-btn rm-btn-primary rm-btn-lg" id="rmTestBtn">🔔 5 秒測試提醒</button>',
  '<button type="button" class="rm-btn rm-btn-secondary rm-btn-lg" id="rmIcsBtn">📅 匯出 .ics 行事曆</button>',
  '<button type="button" class="rm-btn rm-btn-ghost rm-btn-lg" id="rmSetClose">關閉</button></div></div>'].join('');
  document.body.appendChild(setMask);
  $('#rmSoundBtn').addEventListener('click',function(){state.settings.sound=!state.settings.sound;save();renderToggles();    stat('響鈴音效已'+(state.settings.sound?'開啟':'關閉')+'。');});
  $('#rmSpeechBtn').addEventListener('click',function(){state.settings.speech=!state.settings.speech;save();renderToggles();
    stat('語音播報已'+(state.settings.speech?'開啟':'關閉')+'。');if(state.settings.speech)speak('語音播報已開啟');});
  $('#rmTestBtn').addEventListener('click',startTest);
  $('#rmIcsBtn').addEventListener('click',exportICS);
  $('#rmSetClose').addEventListener('click',function(){closeMask(setMask);});
  setMask.addEventListener('click',function(ev){if(ev.target===setMask)closeMask(setMask);});}
function renderToggles(){[['#rmSoundBtn',state.settings.sound],['#rmSpeechBtn',state.settings.speech]].forEach(function(p){
  var n=$(p[0]);if(!n)return;n.setAttribute('aria-checked',p[1]?'true':'false');
  var s=n.querySelector('span');if(s)s.textContent=p[1]?'開':'關';});}
/* ---- 音效 / 語音（僅在對應開關開啟時播放）---- */
function playChime(){try{var C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  if(!audioCtx)audioCtx=new C();if(audioCtx.state==='suspended'&&audioCtx.resume)audioCtx.resume();
  var now=audioCtx.currentTime,g=audioCtx.createGain();
  g.gain.setValueAtTime(0.0001,now);g.gain.exponentialRampToValueAtTime(0.22,now+0.08);
  g.gain.exponentialRampToValueAtTime(0.0001,now+1.4);g.connect(audioCtx.destination);
  [523.25,659.25,783.99].forEach(function(f,i){var o=audioCtx.createOscillator();o.type='sine';o.frequency.value=f;
    o.start(now+i*0.18);o.stop(now+i*0.18+1.0);o.connect(g);});}catch(e){}}
function speak(t){try{if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
  var u=new SpeechSynthesisUtterance(String(t));u.lang='zh-TW';u.rate=0.9;window.speechSynthesis.speak(u);}catch(e){}}

/* ---- 到期觸發（15 秒前景輪詢）---- */
function checkDue(){ensureHidden();var day=today(),now=hmMin(nowHM());
  state.items.forEach(function(it){if(!it.enabled||isDone(it))return;
    var key=it.id+'|'+day;if(state.fired[key])return;
    if(now>=hmMin(it.time)){state.fired[key]=1;queue.push({item:it,test:false});}});
  if(queue.length)save();if(queue.length&&!overlayOpen)showNext();}function showNext(){if(!queue.length){hideOverlay();return;}
  var job=queue.shift(),it=job.item;hideToast();
  $('#rmAlertTitle').textContent=it.title;
  $('#rmAlertTime').textContent='提醒時間 '+it.time+'　·　'+it.cat;overlay.hidden=false;overlayOpen=true;
  if(state.settings.sound)playChime();
  if(state.settings.speech)speak(it.title);
  var ok=$('#rmAlertOk');ok.dataset.rmTest=job.test?'1':'';ok.dataset.rmId=it.id;}
function hideOverlay(){if(overlay)overlay.hidden=true;overlayOpen=false;if(queue.length)showNext();}
function markDone(){var ok=$('#rmAlertOk');if(ok.dataset.rmTest==='1')return;
  var it=state.items.filter(function(x){return x.id===ok.dataset.rmId;})[0];
  if(it){it.doneDate=today();save();renderList();}}function startTest(){closeMask(setMask);if(testTimer){clearInterval(testTimer);testTimer=null;}
  var n=5;showToast('測試提醒將在 5 秒後出現…',true);
  testTimer=setInterval(function(){n-=1;
    if(n>0)showToast('測試提醒將在 '+n+' 秒後出現…',true);
    else{clearInterval(testTimer);testTimer=null;
      queue.push({item:{id:'rm-test',cat:'行程',title:'測試提醒',time:nowHM()},test:true});showNext();}},1000);}

/* ---- 匯出 .ics（含 VALARM，純前端下載）---- */
function escICS(s){return String(s).replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');}
function exportICS(){var day=today().replace(/-/g,'');
  var L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//LoHas//ReminderCenter//ZH','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:提醒中心'];
  state.items.filter(function(i){return i.enabled;}).forEach(function(it){
    var t=it.time.replace(':','')+'00',em=hmMin(it.time)+5,en=day+'T'+pad2(Math.floor(em/60))+pad2(em%60)+'00';
    L.push('BEGIN:VEVENT','UID:'+it.id+'@lohas.local','DTSTAMP:'+day+'T'+t+'Z','DTSTART:'+day+'T'+t,'DTEND:'+en,
    'SUMMARY:'+escICS(it.title),'DESCRIPTION:'+escICS('提醒時間 '+it.time+'　分類：'+it.cat),
    'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT5M','DESCRIPTION:'+escICS(it.title),'END:VALARM','END:VEVENT');});
  L.push('END:VCALENDAR');
  var blob=new Blob([L.join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}),url=URL.createObjectURL(blob);
  var a=E('a');a.href=url;a.download='lohas-reminders-'+today()+'.ics';document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(function(){URL.revokeObjectURL(url);},2000);  stat('已匯出 .ics 行事曆（可匯入手機／電腦行事曆）。');}

/* ---- 緊急撥號（純離線）---- */
function buildDial(){if(dial)return dial;
  dial=E('div','rm-dial');dial.id='rmDial';dial.setAttribute('role','dialog');dial.setAttribute('aria-modal','true');dial.hidden=true;
  dial.innerHTML=['<div class="rm-dial-card"><h2>緊急撥號（離線）</h2><p class="rm-sub">下列按鈕直接撥打電話，不需網路。</p>',
  '<a class="rm-call rm-call-119" href="tel:119">119 救護車</a>',
  '<a class="rm-call rm-call-110" href="tel:110">110 報案</a>',
  '<h3 style="font-size:20px;margin:16px 0 8px">緊急聯絡人</h3><div id="rmContactList"></div>',
  '<div class="rm-row" style="margin-top:8px"><input class="rm-input" id="rmNewName" type="text" placeholder="姓名" style="flex:1 1 120px">',
  '<input class="rm-input" id="rmNewTel" type="tel" placeholder="電話" style="flex:1 1 140px">',
  '<button type="button" class="rm-btn rm-btn-primary" id="rmAddContact">新增並儲存</button></div>',
  '<div class="rm-dial-foot"><button type="button" class="rm-btn rm-btn-ghost" id="rmDialClose">關閉</button></div></div>'].join('');
  document.body.appendChild(dial);
  $('#rmDialClose').addEventListener('click',function(){if(dial)dial.hidden=true;});
  $('#rmAddContact').addEventListener('click',function(){
    var n=(($('#rmNewName')||{}).value||''),t=telOnly(($('#rmNewTel')||{}).value||'');
    if(!n.trim()||!t){stat('請填寫姓名與電話。');return;}
    contacts.push({name:n.trim(),tel:t});saveContacts();renderContacts();
    var ni=$('#rmNewName'),ti=$('#rmNewTel');if(ni)ni.value='';if(ti)ti.value='';stat('已新增緊急聯絡人。');});
  return dial;}
function renderContacts(){var box=$('#rmContactList');if(!box)return;box.innerHTML='';
  if(!contacts.length){box.appendChild(E('p','rm-sub','尚未設定緊急聯絡人，請於下方新增。'));return;}
  contacts.forEach(function(c,i){var row=E('div','rm-contact');    var name=E('input','rm-input');name.type='text';name.value=c.name||'';name.setAttribute('aria-label','聯絡人姓名');
    var tel=E('input','rm-input');tel.type='tel';tel.value=c.tel||'';tel.setAttribute('aria-label','聯絡人電話');
    var call=E('a','rm-btn rm-btn-primary','撥號');call.href='tel:'+telOnly(c.tel);call.setAttribute('role','button');
    row.appendChild(name);row.appendChild(tel);row.appendChild(call);
    row.appendChild(btn('','儲存',function(){contacts[i].name=name.value.trim();contacts[i].tel=telOnly(tel.value);saveContacts();renderContacts();stat('已儲存緊急聯絡人設定。');}));
    row.appendChild(btn('rm-btn-danger','刪除',function(){contacts.splice(i,1);saveContacts();renderContacts();stat('已刪除該聯絡人。');}));
    box.appendChild(row);});}
function openDial(){buildDial();renderContacts();dial.hidden=false;}

/* ---- 接管第一頁籤與殘留 UI ---- */
function chatPanel(){return document.getElementById('tab-chat')||document.querySelector('[data-panel="chat"]');}
function ensureHidden(){var tab=chatPanel();if(!tab)return;
  var root=document.getElementById('rmRoot');
  if(!root){root=buildRoot();renderAll();}
  if(root.parentElement!==tab)tab.appendChild(root);
  root.removeAttribute('hidden');root.style.display='';
  Array.prototype.slice.call(tab.children).forEach(function(k){
    if(k===root||k.getAttribute('data-rm-hidden')==='1')return;
    k.setAttribute('data-rm-hidden','1');k.style.display='none';k.setAttribute('hidden','');});}
function hideResidual(){['.rail-groups','#roleDropdown','#sosFloat'].forEach(function(sel){
  var n=document.querySelector(sel);if(!n)return;n.style.display='none';n.setAttribute('hidden','');});}function interceptRole(){var rt=document.getElementById('roleTrigger');if(!rt)return;
  rt.addEventListener('click',function(ev){ev.preventDefault();ev.stopImmediatePropagation();
    stat('提醒中心模式下不提供身分切換或登出。');},true);}
function interceptSos(){var sos=document.getElementById('sosBtn');if(!sos)return;
  sos.addEventListener('click',function(ev){ev.preventDefault();ev.stopImmediatePropagation();openDial();},true);}
function swapWaterCard(){var mins=document.getElementById('reminderMinutes');if(!mins)return;
  var card=mins.closest?mins.closest('.glass-card, .reminder-card'):null;if(!card||!card.parentNode)return;
  card.style.display='none';card.setAttribute('hidden','');
  var b=E('button','rm-goto-btn','前往提醒中心設定喝水提醒');b.type='button';
  b.addEventListener('click',function(){var t=document.querySelector('button[data-tab="chat"]');if(t)t.click();
    openAdd('喝水','喝水');});
  card.parentNode.insertBefore(b,card);}

/* ---- 右下角 ＋ 浮動按鈕 ＋ 頁籤可見性 ---- */
function buildFab(){if(fab)return fab;
  fab=E('button','rm-fab','＋');fab.type='button';fab.id='rmFab';
  fab.setAttribute('aria-label','新增提醒');fab.title='新增提醒';
  fab.addEventListener('click',function(){openAdd();});
  document.body.appendChild(fab);return fab;}
function panelVisible(n){if(!n)return false;if(n.hasAttribute('hidden'))return false;
  var st=null;try{st=window.getComputedStyle(n);}catch(e){}
  if(st&&(st.display==='none'||st.visibility==='hidden'))return false;
  var r=n.getBoundingClientRect();return r.width>1&&r.height>1;}
function activeTabName(){var bs=document.querySelectorAll('button[data-tab],[role="tab"]');
  for(var i=0;i<bs.length;i++){var b=bs[i],c=b.className||'';
    if(b.getAttribute('aria-selected')==='true'||b.getAttribute('aria-pressed')==='true'||/\b(active|selected|is-active|is-on)\b/.test(c))
      return b.getAttribute('data-tab')||b.getAttribute('aria-controls');}
  return null;}
function chatActive(){var tab=chatPanel();if(!tab)return false;
  var n=activeTabName();
  if(n)return n==='chat'||n==='tab-chat';
  return panelVisible(tab);}
function syncPanel(){var tab=chatPanel();if(!tab)return;
  var n=activeTabName();
  if(n){var on=(n==='chat'||n==='tab-chat');
    if(on&&rmHidden){rmHidden=false;tab.removeAttribute('hidden');}
    if(!on&&!rmHidden){rmHidden=true;tab.setAttribute('hidden','');}}
  if(fab)fab.hidden=!chatActive();}

/* ---- 到期大卡片 ---- */
function buildOverlay(){if(overlay)return;
  overlay=E('div','rm-overlay');overlay.id='rmOverlay';overlay.setAttribute('role','dialog');
  overlay.setAttribute('aria-modal','true');overlay.hidden=true;
  overlay.innerHTML=['<div class="rm-alert"><h2 id="rmAlertTitle">提醒</h2><p class="rm-alert-time" id="rmAlertTime"></p>',
  '<div class="rm-alert-btns"><button type="button" class="rm-btn rm-btn-primary" id="rmAlertOk">已完成</button>',
  '<button type="button" class="rm-btn rm-btn-ghost" id="rmAlertClose">關閉</button></div></div>'].join('');
  document.body.appendChild(overlay);
  $('#rmAlertOk').addEventListener('click',function(){markDone();hideOverlay();});
  $('#rmAlertClose').addEventListener('click',function(){markDone();hideOverlay();});}

/* ---- 啟動 ---- */
function wireUI(){var sb=$('#rmSettingsBtn');
  if(sb)sb.addEventListener('click',function(){renderToggles();if(setMask)setMask.hidden=false;});}
function init(){state=load();loadContacts();
  toast=E('div','rm-toast');toast.id='rmToast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');
  toast.hidden=true;document.body.appendChild(toast);
  buildOverlay();buildDial();buildAdd();buildSettings();buildFab();
  ensureHidden();hideResidual();interceptRole();interceptSos();swapWaterCard();
  wireUI();renderAll();renderToggles();syncPanel();
  if(window.MutationObserver&&chatPanel()){var mo=new MutationObserver(function(){ensureHidden();});
    mo.observe(chatPanel(),{childList:true});}
  setInterval(checkDue,15000);setTimeout(checkDue,1500);
  setInterval(syncPanel,1000);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
