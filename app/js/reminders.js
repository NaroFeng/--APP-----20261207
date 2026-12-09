/* 提醒中心（Session D1＋H2.5b）：長者互動首頁（超大時鐘＋農曆卡、雙格摘要、快速新增條、時段分組＋防二次用藥確認）
   樣式 app/css/reminders.css（字級全 rem，跟隨 app.js 頂部字體按鈕全域縮放）；作用域 rm- 前綴＋#tab-chat
   相容 lohas-reminders-v1 / lohas-emergency-contacts-v1 / lohas-sync-state-v1；禁止修改 app.js / app.css*/
(function () {
'use strict';
var K='lohas-reminders-v1',CK='lohas-emergency-contacts-v1',WK='lohas-sync-state-v1';
var CATS=['吃藥','喝水','行程'];
var ICON={'吃藥':'💊','喝水':'💧','行程':'🗓️'};
var CLS={'吃藥':'rm-c-med','喝水':'rm-c-water','行程':'rm-c-plan'};
var QUICK=[{i:'💊',l:'吃藥',c:'吃藥',t:'吃藥'},{i:'💧',l:'喝水',c:'喝水',t:'喝水'},{i:'🏥',l:'回診',c:'行程',t:'回診'},{i:'🚶',l:'散步',c:'行程',t:'散步'}];
var PERIODS=[{t:'🌅 上午',s:'12:00 前',f:function(m){return m<720;}},{t:'☀️ 下午',s:'12:00 – 17:59',f:function(m){return m>=720&&m<1080;}},{t:'🌙 晚上',s:'18:00 後',f:function(m){return m>=1080;}}];
var state=null,contacts=[],overlay=null,dial=null,fab=null,toast=null,addMask=null,setMask=null,cfm=null;
var queue=[],overlayOpen=false,testTimer=null,audioCtx=null,selCat='行程',selTitle='',rmHidden=false,lastView='',needSave=false;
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
function host(){return window.__lohasHost||null;}
function pingTown(){try{var h=host();if(h&&h.pingTown)h.pingTown();}catch(e){}}
/* ---- 資料儲存（lohas-reminders-v1 向下相容：doneAt／onceDate／town 欄位）---- */
function defaults(){return[{id:'rm-d1',cat:'吃藥',title:'早飯後吃藥',time:'08:00',enabled:true,doneDate:'',doneAt:'',onceDate:'',townPresetId:'',townMedName:''},{id:'rm-d2',cat:'喝水',title:'上午多喝水',time:'10:00',enabled:true,doneDate:'',doneAt:'',onceDate:'',townPresetId:'',townMedName:''},{id:'rm-d3',cat:'行程',title:'下午散步',time:'17:00',enabled:true,doneDate:'',doneAt:'',onceDate:'',townPresetId:'',townMedName:''}];}
function norm(it){return{id:it.id||('rm-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)),cat:CATS.indexOf(it.cat)>=0?it.cat:'行程',title:String(it.title||'未命名'),time:/^\d{1,2}:\d{2}$/.test(String(it.time||''))?String(it.time).slice(0,5):'09:00',enabled:it.enabled!==false,doneDate:it.doneDate||'',doneAt:it.doneAt||'',onceDate:it.onceDate?String(it.onceDate):'',townPresetId:it.townPresetId?String(it.townPresetId):'',townMedName:it.townMedName?String(it.townMedName):''};}
function load(){var raw=null,data=null;
  try{raw=localStorage.getItem(K);data=raw?JSON.parse(raw):null;}catch(e){raw=null;data=null;}
  var fresh=!data||typeof data!=='object';if(fresh)data={};
  if(fresh||!Array.isArray(data.items))data.items=defaults();
  var day=today(),before=data.items.length;
  data.items=data.items.map(norm).filter(function(it){return !(it.onceDate&&it.onceDate!==day);});
  if(data.items.length!==before)needSave=true;
  var st=data.settings||{};data.settings={sound:st.sound===true,speech:st.speech===true};
  var f={};Object.keys(data.fired||{}).forEach(function(k){if(k.slice(-10)===day)f[k]=1;});data.fired=f;return data;}
function save(){try{localStorage.setItem(K,JSON.stringify({v:1,items:state.items,settings:state.settings,fired:state.fired}));}catch(e){}}
function isDone(it){return it.doneDate===today();}
function loadContacts(){try{contacts=JSON.parse(localStorage.getItem(CK)||'[]');}catch(e){contacts=[];}if(!Array.isArray(contacts))contacts=[];}
function saveContacts(){try{localStorage.setItem(CK,JSON.stringify(contacts));}catch(e){}}
/* ---- 底部小提示 ---- */
function showToast(m,hold){if(!toast||!m)return;toast.textContent=m;toast.hidden=false;if(toast._t)clearTimeout(toast._t);if(!hold)toast._t=setTimeout(function(){toast.hidden=true;},3600);}
function stat(m){var s=$('#rmStatus');if(s)s.textContent=m||'';showToast(m);}
function hideToast(){if(!toast)return;toast.textContent='';toast.hidden=true;}
/* ---- 超大即時時鐘＋國曆／農曆英雄卡 ---- */
function lunarText(d){try{return String(new Intl.DateTimeFormat('zh-TW-u-ca-chinese',{month:'long',day:'numeric'}).format(d)||'');}catch(e){return '';}}
function renderHero(){var d=new Date(),h=d.getHours(),c=$('#rmClock'),g=$('#rmGreet'),dt=$('#rmHeroDate'),lu=$('#rmLunar');
  if(c)c.textContent=pad2(h)+':'+pad2(d.getMinutes());
  if(g)g.textContent=h<12?'早上好':(h<18?'午安':'晚上好');
  if(dt)dt.textContent=d.getFullYear()+' 年 '+(d.getMonth()+1)+' 月 '+d.getDate()+' 日 '+weekDay();
  if(lu){var t=lunarText(d);lu.textContent=t?('農曆 '+t):'';}}
/* ---- 今日提醒進度 ---- */
function renderProgress(){var total=state.items.length,done=0,dc=$('#rmDoneCount'),tc=$('#rmTotalCount'),pc=$('#rmPct'),bf=$('#rmBarFill'),nx=$('#rmNextTxt');
  state.items.forEach(function(i){if(isDone(i))done++;});
  if(dc)dc.textContent=done;if(tc)tc.textContent=total;
  var pct=total?Math.round(done*100/total):0;if(pc)pc.textContent=pct+'%';if(bf)bf.style.width=pct+'%';
  if(!nx)return;
  var pend=state.items.filter(function(i){return !isDone(i)&&i.enabled;}).sort(byTime),unfin=state.items.filter(function(i){return !isDone(i);});
  if(!state.items.length)nx.textContent='還沒有提醒，點右下角 ＋ 新增';
  else if(!unfin.length)nx.textContent='今日提醒已全部完成';
  else nx.textContent=pend.length?(pend[0].time+' '+pend[0].title):'今日提醒都已完成';}
/* ---- 喝水連動（精準解析 lohas-sync-state-v1 的 water.cc／water.target）---- */
function numIn(o,keys){if(!o||typeof o!=='object')return null;
  for(var i=0;i<keys.length;i++){var v=o[keys[i]];if(typeof v==='number'&&isFinite(v))return v;if(typeof v==='string'&&/^\d+(\.\d+)?$/.test(v))return parseFloat(v);}return null;}
function readWater(){var res={cc:0,target:0},raw=null,data=null,w=null,c=null,t=null,s=null;
  try{raw=localStorage.getItem(WK);data=raw?JSON.parse(raw):null;}catch(e){return res;}
  if(!data||typeof data!=='object')return res;
  w=data.water||(data.state&&data.state.water)||null;
  if(!w||typeof w!=='object')return res;
  var CK=['cc','waterCc','count','cups','current','drinks'],TK=['target','goal','dailyTarget','targetCc','quota'];
  c=numIn(w,CK);t=numIn(w,TK);
  if(c===null||t===null){s=w.water||w.today||w.state||null;if(s&&typeof s==='object'){if(c===null)c=numIn(s,CK);if(t===null)t=numIn(s,TK);}}
  res.cc=c===null?0:Math.max(0,Math.round(c));res.target=t===null?0:Math.max(0,Math.round(t));return res;}
function renderWater(){var w=readWater(),cc=$('#rmWaterCc'),tg=$('#rmWaterTarget'),bar=$('#rmWaterBar'),tip=$('#rmWaterTip'),pc=$('#rmWaterPct');
  var pct=w.target?Math.min(100,Math.round(w.cc*100/w.target)):0;
  if(cc)cc.textContent=w.cc;if(tg)tg.textContent=w.target||'—';
  if(pc)pc.textContent=pct+'%';if(bar)bar.style.width=pct+'%';if(tip)tip.textContent='點這張卡，前往喝水頁';}
function gotoWater(){var b=document.querySelector('button[data-tab="water"]');if(b){b.click();stat('已前往喝水頁');}else stat('目前找不到喝水分頁，請點下方選單');}
/* ---- 首頁骨架：英雄卡＋雙格摘要＋快速新增條＋清單 ---- */
function buildRoot(){var r=E('div','rm-root');r.id='rmRoot';
  r.innerHTML=['<section class="rm-hero"><div class="rm-hero-main"><p class="rm-greet" id="rmGreet">早上好</p>','<div class="rm-clock" id="rmClock">--:--</div>','<p class="rm-hero-date" id="rmHeroDate"></p><p class="rm-lunar" id="rmLunar"></p></div>',
  '<button type="button" class="rm-btn rm-btn-ghost rm-btn-settings" id="rmSettingsBtn">⚙️ 設定</button></section>','<section class="rm-sum">','<article class="rm-card rm-sum-card rm-sum-remind"><div class="rm-prog-top"><span class="rm-prog-label">今日提醒</span><span class="rm-prog-pct" id="rmPct">0%</span></div>','<p class="rm-sum-val"><b id="rmDoneCount">0</b> / <b id="rmTotalCount">0</b> 已完成</p>',
  '<div class="rm-bar"><div class="rm-bar-fill" id="rmBarFill"></div></div>','<p class="rm-next"><span class="rm-next-tag">下一筆</span><span class="rm-next-txt" id="rmNextTxt"></span></p></article>','<article class="rm-card rm-sum-card rm-sum-water" id="rmWaterCard" role="button" tabindex="0" aria-label="今日喝水，點擊前往喝水頁">',
  '<div class="rm-prog-top"><span class="rm-prog-label">今日喝水</span><span class="rm-prog-pct" id="rmWaterPct">0%</span></div>','<p class="rm-sum-val"><b id="rmWaterCc">0</b> / <span id="rmWaterTarget">—</span> cc</p>','<div class="rm-bar"><div class="rm-bar-fill" id="rmWaterBar"></div></div>',
  '<p class="rm-sum-tip" id="rmWaterTip">點這張卡，前往喝水頁</p></article></section>','<div class="rm-quickbar" id="rmQuickBar" aria-label="快速新增提醒"></div>','<div id="rmList"></div>','<p class="rm-status" id="rmStatus" role="status" aria-live="polite"></p>'].join('');return r;}
function buildQuickBar(){var q=$('#rmQuickBar');if(!q)return;q.innerHTML='';
  QUICK.forEach(function(k){var b=E('button','rm-quickbar-btn','＋ '+k.l);b.type='button';b.setAttribute('data-rm-quick',k.c);
    b.addEventListener('click',function(){openAdd(k.c,k.t);});q.appendChild(b);});}
/* ---- 提醒清單（時段分組＋完成時間戳＋一次性標籤）---- */
function itemCard(it){var done=isDone(it),card=E('article','rm-card rm-item'+(done?' is-done':''));
  var top=E('div','rm-item-top'),badge=E('span','rm-badge '+(CLS[it.cat]||''));
  badge.appendChild(E('span','rm-badge-ico',ICON[it.cat]||'⭐'));badge.appendChild(E('span','',it.cat));
  top.appendChild(badge);if(it.onceDate)top.appendChild(E('span','rm-badge rm-c-plan','一次性'));
  top.appendChild(E('span','rm-time',it.time));card.appendChild(top);card.appendChild(E('h3','rm-item-title',it.title));
  if(done)card.appendChild(E('p','rm-done-at','✓ '+(it.doneAt||'已完成')+' 已完成'));
  var acts=E('div','rm-item-acts');
  acts.appendChild(btn('rm-btn-mini',it.enabled?'🔔 已開啟':'🔕 已關閉',function(){
    it.enabled=!it.enabled;save();renderList();stat(it.enabled?'已開啟「'+it.title+'」':'已關閉「'+it.title+'」');}));
  acts.appendChild(btn('rm-btn-mini rm-btn-danger','🗑 刪除',function(){askDelete(it);}));card.appendChild(acts);
  var bd=btn('rm-btn-done',done?'✓ 已完成':'完成',function(){askComplete(it);});
  bd.setAttribute('aria-pressed',done?'true':'false');card.appendChild(bd);return card;}
/* ---- 完成（喝水需先詢問 cc 數）---- */
function askComplete(it){if(isDone(it)){undoDone(it);return;}
  var h=host();
  if(it.cat==='喝水'&&h&&h.askWaterAmount){
    h.askWaterAmount(it.title,function(cc){
      it.doneDate=today();it.doneAt=nowHM();save();renderList();stat('已紀錄喝水 '+cc+' cc');pingTown();},
      function(){pingTown();});
    return;}
  it.doneDate=today();it.doneAt=nowHM();save();renderList();stat('已完成「'+it.title+'」（'+it.doneAt+'）');pingTown();}
/* ---- 刪除（小鎮常態藥品需二次確認）---- */
function askDelete(it){var h=host();
  if(it.townPresetId&&h&&h.askDeleteTownMed){
    h.askDeleteTownMed(it,function(r){
      if(r==='both'){
        state.items=state.items.filter(function(x){return String(x.townPresetId||'')!==String(it.townPresetId||'');});
        save();renderList();stat('已刪除「'+it.title+'」與小鎮藥品提醒。');pingTown();return;}
      if(r==='local'){
        state.items=state.items.filter(function(x){return x.id!==it.id;});
        save();renderList();stat('已刪除「'+it.title+'」。');pingTown();return;}
      stat('已取消刪除。');pingTown();});
    return;}
  state.items=state.items.filter(function(x){return x.id!==it.id;});save();renderList();stat('已刪除「'+it.title+'」');}
function renderList(){var box=$('#rmList');if(!box)return;box.innerHTML='';
  if(!state.items.length){box.appendChild(E('p','rm-empty','還沒有任何提醒，點右下角 ＋ 新增。'));renderProgress();return;}
  var items=state.items.slice().sort(byTime);
  PERIODS.forEach(function(p){var grp=items.filter(function(it){return p.f(hmMin(it.time));});if(!grp.length)return;
    var head=E('div','rm-period');head.appendChild(E('span','rm-period-t',p.t));head.appendChild(E('span','rm-period-s',p.s));
    box.appendChild(head);grp.forEach(function(it){box.appendChild(itemCard(it));});});
  renderProgress();}
function renderAll(){renderHero();renderList();renderToggles();renderWater();}
/* ---- 新增提醒彈窗 ---- */
function syncMedHint(){var h=$('#rmMedHint');if(h)h.hidden=(selCat!=='吃藥');}
function openAdd(cat,title){selCat=cat||selCat||'行程';selTitle=title||'';var q=$('#rmQuick');
  if(q){Array.prototype.slice.call(q.children).forEach(function(c){c.classList.remove('is-on');});
    var hit=q.querySelector('[data-rm-cat="'+selCat+'"]');if(hit)hit.classList.add('is-on');}
  var ti=$('#rmTitle');if(ti)ti.value=selTitle;syncMedHint();if(addMask)addMask.hidden=false;}
function closeMask(m){if(m)m.hidden=true;}
function buildAdd(){addMask=E('div','rm-mask');addMask.id='rmAddMask';addMask.hidden=true;
  addMask.innerHTML=['<div class="rm-modal" role="dialog" aria-modal="true" aria-labelledby="rmAddTitle"><h2 class="rm-modal-title" id="rmAddTitle">新增提醒</h2>','<p class="rm-sub">點選下方常用標籤，選好時間與標題，按「加入每日提醒」。</p><div class="rm-quick" id="rmQuick"></div>',
  '<p class="rm-sub" id="rmMedHint" hidden>首頁新增的吃藥提醒為今日一次性，常態多時段用藥請於小鎮設定。</p>','<div class="rm-field"><label class="rm-label" for="rmTime">時間</label><input class="rm-input rm-input-time" id="rmTime" type="time" value="09:00"></div>',
  '<div class="rm-field"><label class="rm-label" for="rmTitle">標題</label><input class="rm-input" id="rmTitle" type="text" placeholder="例：早飯後吃藥"></div>','<div class="rm-modal-acts"><button type="button" class="rm-btn rm-btn-primary rm-btn-lg" id="rmAddBtn">加入每日提醒</button>',
  '<button type="button" class="rm-btn rm-btn-ghost rm-btn-lg" id="rmAddClose">取消</button></div></div>'].join('');
  document.body.appendChild(addMask);var q=$('#rmQuick');
  QUICK.forEach(function(k){var b=E('button','rm-quick-btn',k.i+' '+k.l);b.type='button';b.setAttribute('data-rm-cat',k.c);
    b.addEventListener('click',function(){selCat=k.c;selTitle=k.t;
      var ti=$('#rmTitle');if(ti)ti.value=k.t;
      Array.prototype.slice.call(q.children).forEach(function(c){c.classList.remove('is-on');});
      b.classList.add('is-on');syncMedHint();stat('已選「'+k.l+'」，確認時間後按「加入每日提醒」。');});
    q.appendChild(b);});
  $('#rmAddBtn').addEventListener('click',addReminder);
  $('#rmAddClose').addEventListener('click',function(){closeMask(addMask);});
  addMask.addEventListener('click',function(ev){if(ev.target===addMask)closeMask(addMask);});}
function addReminder(){var title=(($('#rmTitle')||{}).value||'').trim(),time=(($('#rmTime')||{}).value||'').trim();
  if(!title){stat('請先輸入提醒標題。');return;}if(!/^\d{1,2}:\d{2}$/.test(time)){stat('請選擇正確的提醒時間。');return;}
  var cat=CATS.indexOf(selCat)>=0?selCat:'行程',it={cat:cat,title:title,time:time,enabled:true};
  if(cat==='吃藥')it.onceDate=today();
  state.items.push(norm(it));save();renderList();closeMask(addMask);
  var ti=$('#rmTitle');if(ti)ti.value='';
  stat(cat==='吃藥'?('已新增今日一次性吃藥提醒「'+title+'」（'+time+'）。'):('已新增每日提醒「'+title+'」（'+time+'）。'));}
/* ---- 設定彈窗（響鈴／語音／測試／匯出）---- */
function buildSettings(){setMask=E('div','rm-mask');setMask.id='rmSetMask';setMask.hidden=true;
  setMask.innerHTML=['<div class="rm-modal" role="dialog" aria-modal="true" aria-labelledby="rmSetTitle"><h2 class="rm-modal-title" id="rmSetTitle">⚙️ 設定</h2>','<p class="rm-sub">鬧鈴響鈴與語音報聲都在這裡調整，到點會提醒您。</p>',
  '<div class="rm-opt"><span class="rm-opt-name">🔔 鬧鈴響鈴</span><button type="button" class="rm-switch" id="rmSoundBtn" role="switch" aria-checked="false"><span>關</span></button></div>','<div class="rm-opt"><span class="rm-opt-name">🗣 語音報聲</span><button type="button" class="rm-switch" id="rmSpeechBtn" role="switch" aria-checked="false"><span>關</span></button></div>',
  '<div class="rm-modal-acts"><button type="button" class="rm-btn rm-btn-primary rm-btn-lg" id="rmTestBtn">🔔 5 秒測試提醒</button>','<button type="button" class="rm-btn rm-btn-secondary rm-btn-lg" id="rmIcsBtn">📅 匯出 .ics 行程表</button>','<button type="button" class="rm-btn rm-btn-ghost rm-btn-lg" id="rmSetClose">關閉</button></div></div>'].join('');
  document.body.appendChild(setMask);
  $('#rmSoundBtn').addEventListener('click',function(){state.settings.sound=!state.settings.sound;save();renderToggles();stat('鬧鈴響鈴已'+(state.settings.sound?'開啟':'關閉')+'。');});
  $('#rmSpeechBtn').addEventListener('click',function(){state.settings.speech=!state.settings.speech;save();renderToggles();
    stat('語音報聲已'+(state.settings.speech?'開啟':'關閉')+'。');if(state.settings.speech)speak('語音報聲已開啟');});
  $('#rmTestBtn').addEventListener('click',startTest);
  $('#rmIcsBtn').addEventListener('click',exportICS);
  $('#rmSetClose').addEventListener('click',function(){closeMask(setMask);});
  setMask.addEventListener('click',function(ev){if(ev.target===setMask)closeMask(setMask);});}
function renderToggles(){[['#rmSoundBtn',state.settings.sound],['#rmSpeechBtn',state.settings.speech]].forEach(function(p){
  var n=$(p[0]);if(!n)return;n.setAttribute('aria-checked',p[1]?'true':'false');
  var s=n.querySelector('span');if(s)s.textContent=p[1]?'開':'關';});}
/* ---- 防二次用藥：取消完成的高對比確認視窗（非 window.confirm）---- */
function buildConfirm(){if(cfm)return;
  cfm=E('div','rm-mask');cfm.id='rmCfmMask';cfm.hidden=true;
  cfm.innerHTML=['<div class="rm-modal rm-confirm" role="dialog" aria-modal="true" aria-labelledby="rmCfmTitle">','<h2 class="rm-modal-title" id="rmCfmTitle">⚠️ 取消已完成提醒</h2>','<p class="rm-cfm-text" id="rmCfmText"></p>','<div class="rm-modal-acts">',
  '<button type="button" class="rm-btn rm-btn-primary rm-btn-lg" id="rmCfmKeep">✅ 保持已完成（安全）</button>','<button type="button" class="rm-btn rm-btn-danger rm-btn-lg" id="rmCfmCancel">⚠️ 確定取消</button>','<button type="button" class="rm-btn rm-btn-ghost rm-btn-lg" id="rmCfmBack">返回</button>','</div></div>'].join('');
  document.body.appendChild(cfm);
  $('#rmCfmKeep').addEventListener('click',function(){closeMask(cfm);});
  $('#rmCfmBack').addEventListener('click',function(){closeMask(cfm);});
  $('#rmCfmCancel').addEventListener('click',function(){var f=cfm._do;closeMask(cfm);if(f)f();});
  cfm.addEventListener('click',function(ev){if(ev.target===cfm)closeMask(cfm);});}
function openConfirm(text,onYes){buildConfirm();if(!cfm)return;
  var t=$('#rmCfmText');if(t)t.textContent=text;cfm._do=onYes;cfm.hidden=false;}
function undoDone(it){var at=it.doneAt||'剛才';
  openConfirm('您已於 '+at+' 完成「'+it.title+'」，確定要取消嗎？請注意避免重複用藥。',function(){
    it.doneDate='';it.doneAt='';save();renderList();stat('已取消「'+it.title+'」的完成標記，請再次確認是否已服藥。');});}
/* ---- 鈴聲／語音 ---- */
function playChime(){try{var C=window.AudioContext||window.webkitAudioContext;if(!C)return;
  if(!audioCtx)audioCtx=new C();if(audioCtx.state==='suspended'&&audioCtx.resume)audioCtx.resume();
  var now=audioCtx.currentTime,g=audioCtx.createGain();
  g.gain.setValueAtTime(0.0001,now);g.gain.exponentialRampToValueAtTime(0.22,now+0.08);
  g.gain.exponentialRampToValueAtTime(0.0001,now+1.4);g.connect(audioCtx.destination);
  [523.25,659.25,783.99].forEach(function(f,i){var o=audioCtx.createOscillator();o.type='sine';o.frequency.value=f;
    o.start(now+i*0.18);o.stop(now+i*0.18+1.0);o.connect(g);});}catch(e){}}
function speak(t){try{if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
  var u=new SpeechSynthesisUtterance(String(t));u.lang='zh-TW';u.rate=0.9;window.speechSynthesis.speak(u);}catch(e){}}
/* ---- 到點觸發（15 秒輪詢／5 秒測試）---- */
function checkDue(){ensureHidden();var day=today(),now=hmMin(nowHM());
  state.items.forEach(function(it){if(!it.enabled||isDone(it))return;
    var key=it.id+'|'+day;if(state.fired[key])return;
    if(now>=hmMin(it.time)){state.fired[key]=1;queue.push({item:it,test:false});}});
  if(queue.length)save();if(queue.length&&!overlayOpen)showNext();}
function showNext(){if(!queue.length){hideOverlay();return;}
  var job=queue.shift(),it=job.item;hideToast();
  $('#rmAlertTitle').textContent=it.title;
  $('#rmAlertTime').textContent='提醒時間：'+it.time+'　·　'+it.cat;overlay.hidden=false;overlayOpen=true;
  if(state.settings.sound)playChime();
  if(state.settings.speech)speak(it.title);
  var ok=$('#rmAlertOk');ok.dataset.rmTest=job.test?'1':'';ok.dataset.rmId=it.id;}
function hideOverlay(){if(overlay)overlay.hidden=true;overlayOpen=false;if(queue.length)showNext();}
function markDone(){var ok=$('#rmAlertOk');if(ok.dataset.rmTest==='1')return;
  var it=state.items.filter(function(x){return x.id===ok.dataset.rmId;})[0];if(it){it.doneDate=today();it.doneAt=nowHM();save();renderList();}}
function startTest(){closeMask(setMask);if(testTimer){clearInterval(testTimer);testTimer=null;}
  var n=5;showToast('測試提醒將在 5 秒後出現…',true);
  testTimer=setInterval(function(){n-=1;
    if(n>0)showToast('測試提醒將在 '+n+' 秒後出現…',true);
    else{clearInterval(testTimer);testTimer=null;queue.push({item:{id:'rm-test',cat:'行程',title:'測試提醒',time:nowHM()},test:true});showNext();}},1000);}
/* ---- 匯出 .ics（含 VALARM，離線可用）---- */
function escICS(s){return String(s).replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');}
function exportICS(){var day=today().replace(/-/g,'');
  var L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//LoHas//ReminderCenter//ZH','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:提醒中心'];
  state.items.filter(function(i){return i.enabled;}).forEach(function(it){
    var t=it.time.replace(':','')+'00',em=hmMin(it.time)+5,en=day+'T'+pad2(Math.floor(em/60))+pad2(em%60)+'00';
    L.push('BEGIN:VEVENT','UID:'+it.id+'@lohas.local','DTSTAMP:'+day+'T'+t+'Z','DTSTART:'+day+'T'+t,'DTEND:'+en,'SUMMARY:'+escICS(it.title),'DESCRIPTION:'+escICS('提醒時間 '+it.time+'｜'+it.cat),
    'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT5M','DESCRIPTION:'+escICS(it.title),'END:VALARM','END:VEVENT');});
  L.push('END:VCALENDAR');
  var blob=new Blob([L.join('\r\n')+'\r\n'],{type:'text/calendar;charset=utf-8'}),url=URL.createObjectURL(blob);
  var a=E('a');a.href=url;a.download='lohas-reminders-'+today()+'.ics';document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(function(){URL.revokeObjectURL(url);},2000);stat('已匯出 .ics 行程表，可匯入手機行事曆。');}
/* ---- 緊急撥號（純離線）---- */
function buildDial(){if(dial)return dial;
  dial=E('div','rm-dial');dial.id='rmDial';dial.setAttribute('role','dialog');dial.setAttribute('aria-modal','true');dial.hidden=true;
  dial.innerHTML=['<div class="rm-dial-card"><h2>緊急撥號（離線可用）</h2><p class="rm-sub">下方按鈕可直接撥打電話，不需要網路。</p>','<a class="rm-call rm-call-119" href="tel:119">119 救護車</a>','<a class="rm-call rm-call-110" href="tel:110">110 警察</a>','<h3 class="rm-dial-h3">緊急聯絡人</h3><div id="rmContactList"></div>',
  '<div class="rm-row" style="margin-top:8px"><input class="rm-input" id="rmNewName" type="text" placeholder="姓名" style="flex:1 1 120px">','<input class="rm-input" id="rmNewTel" type="tel" placeholder="電話" style="flex:1 1 140px">','<button type="button" class="rm-btn rm-btn-primary" id="rmAddContact">新增並儲存</button></div>',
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
  if(!contacts.length){box.appendChild(E('p','rm-sub','尚未設定緊急聯絡人，可在此新增。'));return;}
  contacts.forEach(function(c,i){var row=E('div','rm-contact');
    var name=E('input','rm-input');name.type='text';name.value=c.name||'';name.setAttribute('aria-label','聯絡人姓名');
    var tel=E('input','rm-input');tel.type='tel';tel.value=c.tel||'';tel.setAttribute('aria-label','聯絡人電話');
    var call=E('a','rm-btn rm-btn-primary','📞 撥打');call.href='tel:'+telOnly(c.tel);call.setAttribute('role','button');
    row.appendChild(name);row.appendChild(tel);row.appendChild(call);
    row.appendChild(btn('','儲存',function(){contacts[i].name=name.value.trim();contacts[i].tel=telOnly(tel.value);saveContacts();renderContacts();stat('已儲存該聯絡人設定。');}));
    row.appendChild(btn('rm-btn-danger','刪除',function(){contacts.splice(i,1);saveContacts();renderContacts();stat('已刪除該聯絡人。');}));
    box.appendChild(row);});}
function openDial(){buildDial();renderContacts();dial.hidden=false;}
/* ---- 小鎮同步（由 town-host.js 呼叫；一次性吃藥與一般提醒不受影響）---- */
function syncTownMeds(meds){if(!state||!Array.isArray(meds))return;
  var ps={};meds.forEach(function(m){var p=String((m&&m.presetId)||'');if(p)ps[p]=1;});
  state.items=state.items.filter(function(it){var p=String(it.townPresetId||'');return !p||ps[p];});
  meds.forEach(function(m){var p=String((m&&m.presetId)||'');if(!p)return;
    var nm=String((m&&m.name)||'吃藥'),ts=Array.isArray(m.times)?m.times:[];
    ts.forEach(function(t){t=String(t||'').slice(0,5);if(!/^\d{1,2}:\d{2}$/.test(t))return;
      var hit=null;state.items.forEach(function(it){if(String(it.townPresetId||'')===p&&it.time===t)hit=it;});
      if(hit){hit.townMedName=nm;hit.cat=hit.cat||'吃藥';}
      else state.items.push(norm({cat:'吃藥',title:nm,time:t,enabled:true,townPresetId:p,townMedName:nm}));});});
  save();renderAll();}
function syncFromTown(msg){if(!state||!msg)return;
  var cat=String(msg.category||''),d=Number(msg.delta||0);
  if(cat==='medicine'||cat==='吃藥')cat='吃藥';else if(cat==='wellness'||cat==='運動'||cat==='行程')cat='行程';else return;
  if(d>0){var c=state.items.filter(function(i){return i.cat===cat&&!isDone(i)&&i.enabled;}).sort(byTime);
    if(c[0]){c[0].doneDate=today();c[0].doneAt=nowHM();}}
  else if(d<0){state.items.forEach(function(i){if(i.cat===cat&&isDone(i)){i.doneDate='';i.doneAt='';}});}
  save();renderAll();}
function refresh(){if(!state)return;renderAll();}
/* ---- 掛載提醒中心（#tab-chat）---- */
function chatPanel(){return document.getElementById('tab-chat')||document.querySelector('[data-panel="chat"]');}
function ensureHidden(){var tab=chatPanel();if(!tab)return;
  var root=document.getElementById('rmRoot');
  if(!root){root=buildRoot();renderAll();buildQuickBar();}
  if(root.parentElement!==tab)tab.appendChild(root);
  root.removeAttribute('hidden');root.style.display='';
  Array.prototype.slice.call(tab.children).forEach(function(k){
    if(k===root||k.getAttribute('data-rm-hidden')==='1')return;
    k.setAttribute('data-rm-hidden','1');k.style.display='none';k.setAttribute('hidden','');});}
function hideResidual(){['.rail-groups','#roleDropdown','#sosFloat'].forEach(function(sel){var n=document.querySelector(sel);if(!n)return;n.style.display='none';n.setAttribute('hidden','');});}
function interceptRole(){var rt=document.getElementById('roleTrigger');if(!rt)return;
  rt.addEventListener('click',function(ev){ev.preventDefault();ev.stopImmediatePropagation();stat('提醒中心模式下請直接使用下方的功能。');},true);}
function interceptSos(){var sos=document.getElementById('sosBtn');if(!sos)return;
  sos.addEventListener('click',function(ev){ev.preventDefault();ev.stopImmediatePropagation();openDial();},true);keepSosVisible(sos);}
function keepSosVisible(sos){var rail=sos.closest?sos.closest('.rail'):null;if(!rail)return;if(sos.parentNode!==document.body)document.body.appendChild(sos);sos.classList.add('rm-sos');}
function swapWaterCard(){var mins=document.getElementById('reminderMinutes');if(!mins)return;
  var card=mins.closest?mins.closest('.glass-card, .reminder-card'):null;if(!card||!card.parentNode)return;
  card.style.display='none';card.setAttribute('hidden','');
  var b=E('button','rm-goto-btn','💧 前往提醒中心設定「喝水」提醒');b.type='button';
  b.addEventListener('click',function(){var t=document.querySelector('button[data-tab="chat"]');if(t)t.click();openAdd('喝水','喝水');});
  card.parentNode.insertBefore(b,card);}
/* ---- 右下角浮動 ＋ ---- */
function buildFab(){if(fab)return fab;fab=E('button','rm-fab','＋');fab.type='button';fab.id='rmFab';
  fab.setAttribute('aria-label','新增提醒');fab.title='新增提醒';
  fab.addEventListener('click',function(){openAdd();});document.body.appendChild(fab);return fab;}
function panelVisible(n){if(!n)return false;if(n.hasAttribute('hidden'))return false;
  var st=null;try{st=window.getComputedStyle(n);}catch(e){}
  if(st&&(st.display==='none'||st.visibility==='hidden'))return false;
  var r=n.getBoundingClientRect();return r.width>1&&r.height>1;}
function activeTabName(){var bs=document.querySelectorAll('button[data-tab],[role="tab"]');
  for(var i=0;i<bs.length;i++){var b=bs[i],c=b.className||'';
    if(b.getAttribute('aria-selected')==='true'||b.getAttribute('aria-pressed')==='true'||/\b(active|selected|is-active|is-on)\b/.test(c))return b.getAttribute('data-tab')||b.getAttribute('data-controls');}
  return null;}
function chatActive(){var tab=chatPanel();if(!tab)return false;
  var n=activeTabName();if(n)return n==='chat'||n==='tab-chat';return panelVisible(tab);}
function syncPanel(){var tab=chatPanel();if(!tab)return;var n=activeTabName();
  if(n){var on=(n==='chat'||n==='tab-chat');
    if(on&&rmHidden){rmHidden=false;tab.removeAttribute('hidden');}
    if(!on&&!rmHidden){rmHidden=true;tab.setAttribute('hidden','');}}
  if(fab)fab.hidden=!chatActive();
  var view=chatActive()?'chat':'other';
  if(view!==lastView){lastView=view;if(view==='chat')renderWater();}}
/* ---- 到期提醒大卡 ---- */
function buildOverlay(){if(overlay)return;
  overlay=E('div','rm-overlay');overlay.id='rmOverlay';overlay.setAttribute('role','dialog');
  overlay.setAttribute('aria-modal','true');overlay.hidden=true;
  overlay.innerHTML=['<div class="rm-alert"><h2 id="rmAlertTitle">提醒</h2><p class="rm-alert-time" id="rmAlertTime"></p>','<div class="rm-alert-btns"><button type="button" class="rm-btn rm-btn-primary" id="rmAlertOk">已完成</button>','<button type="button" class="rm-btn rm-btn-ghost" id="rmAlertClose">關閉</button></div></div>'].join('');
  document.body.appendChild(overlay);
  $('#rmAlertOk').addEventListener('click',function(){markDone();hideOverlay();});
  $('#rmAlertClose').addEventListener('click',function(){markDone();hideOverlay();});}
/* ---- 綁定／啟動 ---- */
function wireUI(){var sb=$('#rmSettingsBtn');
  if(sb)sb.addEventListener('click',function(){renderToggles();if(setMask)setMask.hidden=false;});
  var wc=$('#rmWaterCard');
  if(wc){wc.addEventListener('click',gotoWater);wc.addEventListener('keydown',function(ev){if(ev.key==='Enter'||ev.key===' '){ev.preventDefault();gotoWater();}});}}
function init(){state=load();loadContacts();
  if(needSave)save();
  window.__lohasReminders={syncTownMeds:syncTownMeds,syncFromTown:syncFromTown,refresh:refresh};
  toast=E('div','rm-toast');toast.id='rmToast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');
  toast.hidden=true;document.body.appendChild(toast);
  buildOverlay();buildDial();buildAdd();buildSettings();buildConfirm();buildFab();
  ensureHidden();hideResidual();interceptRole();interceptSos();swapWaterCard();
  wireUI();renderAll();renderToggles();syncPanel();buildQuickBar();
  if(window.MutationObserver&&chatPanel()){var mo=new MutationObserver(function(){ensureHidden();});
    mo.observe(chatPanel(),{childList:true});}
  setInterval(checkDue,15000);setTimeout(checkDue,1500);
  setInterval(syncPanel,1000);setInterval(renderHero,20000);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
