/* 提醒中心外掛模組（純離線）— Session B：接管 #tab-chat、統一提醒管理
   (localStorage: lohas-reminders-v1)、15 秒到期觸發、響鈴/語音獨立雙開關、
   .ics 匯出、純離線緊急撥號。不修改 app/js/app.js 與既有 CSS，樣式自帶 .rm- 前綴。 */
(function () {
'use strict';
var K='lohas-reminders-v1', CK='lohas-emergency-contacts-v1', CATS=['用藥','喝水','行程'];
var CLS={'用藥':'rm-c-med','喝水':'rm-c-water','行程':'rm-c-plan'};
function $(s,r){return (r||document).querySelector(s);}
function pad2(n){return (n<10?'0':'')+n;}
function today(){var d=new Date();return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate());}
function nowHM(){var d=new Date();return pad2(d.getHours())+':'+pad2(d.getMinutes());}
function hmMin(s){var p=String(s).split(':');return (parseInt(p[0],10)||0)*60+(parseInt(p[1],10)||0);}
function E(t,c,x){var n=document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n;}
function stat(m){var s=$('#rmStatus');if(s)s.textContent=m||'';}
function btn(c,t,fn){var b=E('button','rm-btn '+c,t);b.type='button';b.addEventListener('click',fn);return b;}
function telOnly(s){return String(s||'').replace(/[^\d+]/g,'');}

/* ---- 樣式：全部 .rm- 前綴，僅注入本模組 ---- */
var CSS=[
'.rm-root{font-size:18px;color:#12232e;max-width:780px;margin:0 auto;padding:12px 14px 48px}.rm-root *{box-sizing:border-box}',
'.rm-head h2{font-size:30px;margin:2px 0 4px}.rm-sub{color:#48596a;margin:0 0 12px;font-size:17px;line-height:1.6}',
'.rm-panel{background:#f3f8fb;border:2px solid #bfd3de;border-radius:16px;padding:14px;margin-bottom:14px}.rm-panel h3{font-size:21px;margin:0 0 10px}',
'.rm-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.rm-label{font-size:17px;font-weight:700}',
'.rm-btn{min-height:54px;padding:10px 16px;font-size:18px;border-radius:12px;border:2px solid #1c4e60;background:#fff;color:#12232e;cursor:pointer;font-weight:700;font-family:inherit}',
'.rm-btn:focus-visible{outline:4px solid #ffb703;outline-offset:2px}.rm-btn[disabled]{opacity:.55;cursor:default}',
'.rm-btn-primary{background:#1c4e60;color:#fff}.rm-btn-green{background:#1c7a4a;color:#fff;border-color:#12572f}.rm-btn-warn{background:#b23a2f;color:#fff;border-color:#7d1f16}.rm-btn-ghost{background:#e6eff4}',
'.rm-btn[aria-pressed="true"]{background:#1c4e60;color:#fff}.rm-btn[aria-pressed="false"]{background:#fff;color:#12232e}',
'.rm-input{font-size:18px;min-height:52px;padding:8px 12px;border:2px solid #7b93a1;border-radius:10px;background:#fff;color:#12232e;font-family:inherit}',
'.rm-item{border:2px solid #b9cdd8;border-radius:14px;background:#fff;padding:12px;margin-bottom:12px}.rm-item.is-done{background:#eaf6ee;border-color:#8fc7a4}',
'.rm-item-top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.rm-badge{font-size:15px;font-weight:700;padding:4px 12px;border-radius:999px;background:#e3edf3;border:1px solid #a9c2d0;white-space:nowrap}',
'.rm-c-med{background:#fbe6e4;border-color:#d98b80}.rm-c-water{background:#dff0fb;border-color:#7db6dc}.rm-c-plan{background:#e6f4e8;border-color:#8ec39a}',
'.rm-item-title{font-size:22px;font-weight:700;flex:1 1 180px}.rm-time{font-size:21px;font-weight:700;color:#1c4e60;font-variant-numeric:tabular-nums}',
'.rm-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.rm-done{flex:1 1 200px}.rm-status{font-size:17px;min-height:26px;margin:10px 0 0;color:#1c4e60;font-weight:700}',
'.rm-overlay{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(5,16,22,.86);display:flex;align-items:center;justify-content:center;padding:16px;z-index:9999}',
'.rm-overlay[hidden]{display:none}.rm-alert{background:#fff;border:7px solid #ffb703;border-radius:22px;padding:22px;max-width:640px;width:100%;text-align:center}',
'.rm-alert h2{font-size:36px;margin:0 0 8px;color:#8c2118;line-height:1.25;word-break:break-word}.rm-alert-time{font-size:26px;font-weight:700;color:#12232e;margin:0}',
'.rm-alert-btns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:20px}.rm-alert-btns .rm-btn{min-height:70px;font-size:23px;min-width:160px}',
'.rm-dial{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(5,16,22,.88);display:flex;align-items:center;justify-content:center;padding:16px;z-index:10000}',
'.rm-dial[hidden]{display:none}.rm-dial-card{background:#fff;border-radius:20px;padding:20px;max-width:640px;width:100%;max-height:92vh;overflow:auto}',
'.rm-dial-card h2{font-size:28px;margin:0 0 12px}.rm-call{display:block;text-align:center;text-decoration:none;color:#fff;font-size:25px;font-weight:700;padding:18px;border-radius:14px;margin-bottom:10px}',
'.rm-call-119{background:#b23a2f}.rm-call-110{background:#1c4e60}',
'.rm-contact{border:2px solid #b9cdd8;border-radius:12px;padding:10px;margin-bottom:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center}.rm-contact .rm-input{flex:1 1 130px}',
'.rm-dial-foot{margin-top:14px;display:flex;justify-content:flex-end}.rm-goto-btn{display:block;width:100%;max-width:460px;margin:12px auto;font-size:19px;font-weight:700;min-height:58px;border-radius:12px;border:2px solid #1c4e60;background:#fff;color:#12232e;cursor:pointer;font-family:inherit}'
].join('\n');
function injectStyle(){if(document.getElementById('rm-style'))return;var s=document.createElement('style');s.id='rm-style';s.textContent=CSS;document.head.appendChild(s);}

/* ---- 資料儲存 ---- */
var state=null, contacts=[], overlay=null, dial=null, queue=[], overlayOpen=false, testTimer=null, audioCtx=null;
function defaults(){return[
{id:'rm-d1',cat:'用藥',title:'早飯後服藥',time:'08:00',enabled:true,doneDate:''},
{id:'rm-d2',cat:'喝水',title:'上午喝水',time:'10:00',enabled:true,doneDate:''},
{id:'rm-d3',cat:'行程',title:'傍晚散步',time:'17:00',enabled:true,doneDate:''}];}
function norm(it){return{id:it.id||('rm-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)),
cat:CATS.indexOf(it.cat)>=0?it.cat:'行程',title:String(it.title||'提醒'),
time:/^\d{1,2}:\d{2}$/.test(String(it.time||''))?String(it.time).slice(0,5):'09:00',
enabled:it.enabled!==false,doneDate:it.doneDate||''};}
function load(){var raw=null,data=null;
try{raw=localStorage.getItem(K);}catch(e){raw=null;}
try{data=raw?JSON.parse(raw):null;}catch(e){data=null;}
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

/* ---- 提醒中心 UI ---- */
function buildRoot(){var r=E('div','rm-root');r.id='rmRoot';
r.innerHTML=[
'<div class="rm-head"><h2>提醒中心</h2><p class="rm-sub">用藥、喝水、行程提醒全部保存在這台裝置，完全離線運作，沒有網路也能用。</p></div>',
'<div class="rm-panel"><h3>提醒設定</h3><div class="rm-row">',
'<button type="button" class="rm-btn" id="rmSoundBtn" aria-pressed="false">響鈴音效：關</button>',
'<button type="button" class="rm-btn" id="rmSpeechBtn" aria-pressed="false">語音播報：關</button></div>',
'<div class="rm-row" style="margin-top:10px"><button type="button" class="rm-btn rm-btn-primary" id="rmTestBtn">5 秒測試提醒</button>',
'<button type="button" class="rm-btn" id="rmIcsBtn">匯出 .ics 行事曆</button></div>',
'<p class="rm-status" id="rmStatus" role="status" aria-live="polite"></p></div>',
'<div class="rm-panel"><h3>新增提醒</h3><div class="rm-row">',
'<label class="rm-label" for="rmCat">分類</label><select class="rm-input" id="rmCat"><option value="用藥">用藥</option><option value="喝水">喝水</option><option value="行程">行程</option></select>',
'<label class="rm-label" for="rmTime">時間</label><input class="rm-input" id="rmTime" type="time" value="09:00"></div>',
'<div class="rm-row" style="margin-top:10px"><label class="rm-label" for="rmTitle">標題</label>',
'<input class="rm-input" id="rmTitle" type="text" placeholder="例如：午飯後吃藥" style="flex:1 1 220px">',
'<button type="button" class="rm-btn rm-btn-primary" id="rmAddBtn">新增提醒</button></div></div>',
'<div class="rm-panel"><h3>我的提醒</h3><div id="rmList"></div></div>'].join('');
return r;}
function renderList(){var box=$('#rmList');if(!box)return;box.innerHTML='';
if(!state.items.length){box.appendChild(E('p','rm-sub','目前沒有提醒，請用上面的表單新增。'));return;}
state.items.forEach(function(it){var done=isDone(it);
var card=E('div','rm-item'+(done?' is-done':''));card.setAttribute('data-rm-id',it.id);
var top=E('div','rm-item-top');
top.appendChild(E('span','rm-badge '+(CLS[it.cat]||''),it.cat));
top.appendChild(E('span','rm-item-title',it.title));
top.appendChild(E('span','rm-time',it.time));
var bDone=btn('rm-done rm-btn-green',done?'今日已完成 ✓':'今日已完成',function(){it.doneDate=isDone(it)?'':today();save();renderList();
stat(isDone(it)?'已記錄「'+it.title+'」今日完成。':'已取消「'+it.title+'」完成狀態。');});
bDone.setAttribute('aria-pressed',done?'true':'false');
var bTog=btn('rm-toggle',it.enabled?'已啟用':'已停用',function(){it.enabled=!it.enabled;save();renderList();
stat(it.enabled?'已啟用「'+it.title+'」。':'已停用「'+it.title+'」。');});
bTog.setAttribute('aria-pressed',it.enabled?'true':'false');
var bDel=btn('rm-btn-warn','刪除',function(){state.items=state.items.filter(function(x){return x.id!==it.id;});save();renderList();stat('已刪除「'+it.title+'」。');});
var acts=E('div','rm-actions');acts.appendChild(bDone);acts.appendChild(bTog);acts.appendChild(bDel);
card.appendChild(top);card.appendChild(acts);box.appendChild(card);});}
function renderToggles(){var sb=$('#rmSoundBtn'),pb=$('#rmSpeechBtn');
if(sb){sb.setAttribute('aria-pressed',state.settings.sound?'true':'false');sb.textContent='響鈴音效：'+(state.settings.sound?'開':'關');}
if(pb){pb.setAttribute('aria-pressed',state.settings.speech?'true':'false');pb.textContent='語音播報：'+(state.settings.speech?'開':'關');}}
function addReminder(){var cat=($('#rmCat')||{}).value||'行程',title=(($('#rmTitle')||{}).value||'').trim(),time=(($('#rmTime')||{}).value||'').trim();
if(!title){stat('請先輸入提醒標題。');return;}
if(!/^\d{1,2}:\d{2}$/.test(time)){stat('請選擇正確的提醒時間。');return;}
state.items.push(norm({cat:CATS.indexOf(cat)>=0?cat:'行程',title:title,time:time,enabled:true}));
save();renderList();var t=$('#rmTitle');if(t)t.value='';stat('已新增提醒：'+title+'（'+time+'）。');}

/* ---- 音效 / 語音（僅在對應開關開啟時播放）---- */
function playChime(){try{var C=window.AudioContext||window.webkitAudioContext;if(!C)return;
if(!audioCtx)audioCtx=new C();
if(audioCtx.state==='suspended'&&audioCtx.resume)audioCtx.resume();
var now=audioCtx.currentTime,g=audioCtx.createGain();
g.gain.setValueAtTime(0.0001,now);g.gain.exponentialRampToValueAtTime(0.22,now+0.08);
g.gain.exponentialRampToValueAtTime(0.0001,now+1.4);g.connect(audioCtx.destination);
[523.25,659.25,783.99].forEach(function(f,i){var o=audioCtx.createOscillator();o.type='sine';o.frequency.value=f;
o.start(now+i*0.18);o.stop(now+i*0.18+1.0);o.connect(g);});}catch(e){}}
function speak(t){try{if(!window.speechSynthesis||!window.SpeechSynthesisUtterance)return;
var u=new SpeechSynthesisUtterance(String(t));u.lang='zh-TW';u.rate=0.9;window.speechSynthesis.speak(u);}catch(e){}}

/* ---- 到期觸發（15 秒輪詢）---- */
function checkDue(){ensureHidden();var day=today(),now=hmMin(nowHM());
state.items.forEach(function(it){if(!it.enabled||isDone(it))return;
var key=it.id+'|'+day;if(state.fired[key])return;
if(now>=hmMin(it.time)){state.fired[key]=1;queue.push({item:it,test:false});}});
if(queue.length)save();
if(queue.length&&!overlayOpen)showNext();}
function showNext(){if(!queue.length){hideOverlay();return;}
var job=queue.shift(),it=job.item;
$('#rmAlertTitle').textContent=it.title;
$('#rmAlertTime').textContent='提醒時間 '+it.time+'　·　'+it.cat;
overlay.hidden=false;overlayOpen=true;
if(state.settings.sound)playChime();
if(state.settings.speech)speak(it.title);
var ok=$('#rmAlertOk');ok.dataset.rmTest=job.test?'1':'';ok.dataset.rmId=it.id;}
function hideOverlay(){if(overlay)overlay.hidden=true;overlayOpen=false;if(queue.length)showNext();}
function markDone(){var ok=$('#rmAlertOk');if(ok.dataset.rmTest==='1')return;
var it=state.items.filter(function(x){return x.id===ok.dataset.rmId;})[0];
if(it){it.doneDate=today();save();renderList();}}
function startTest(){var b=$('#rmTestBtn');
if(testTimer){clearInterval(testTimer);testTimer=null;}
var n=5;if(b)b.disabled=true;stat('測試提醒將在 5 秒後觸發…');
testTimer=setInterval(function(){n-=1;stat('測試提醒將在 '+Math.max(n,0)+' 秒後觸發…');
if(n<=0){clearInterval(testTimer);testTimer=null;if(b)b.disabled=false;
queue.push({item:{id:'rm-test',cat:'行程',title:'測試提醒',time:nowHM()},test:true});showNext();}},1000);}

/* ---- 匯出 .ics（含 VALARM，前端產生不下載任何網路資源）---- */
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
var a=E('a');a.href=url;a.download='lohas-reminders-'+today()+'.ics';
document.body.appendChild(a);a.click();document.body.removeChild(a);
setTimeout(function(){URL.revokeObjectURL(url);},2000);
stat('已匯出 .ics 行事曆（可匯入手機／電腦行事曆）。');}

/* ---- 緊急撥號（純離線）---- */
function buildDial(){if(dial)return dial;
dial=E('div','rm-dial');dial.id='rmDial';dial.setAttribute('role','dialog');dial.setAttribute('aria-modal','true');dial.hidden=true;
dial.innerHTML=['<div class="rm-dial-card"><h2>緊急撥號（離線）</h2>',
'<p class="rm-sub">下列按鈕直接撥打電話，不需網路。</p>',
'<a class="rm-call rm-call-119" href="tel:119">119 救護車</a>',
'<a class="rm-call rm-call-110" href="tel:110">110 報案</a>',
'<h3 style="font-size:20px;margin:16px 0 8px">緊急聯絡人</h3><div id="rmContactList"></div>',
'<div class="rm-row" style="margin-top:8px"><input class="rm-input" id="rmNewName" type="text" placeholder="姓名" style="flex:1 1 120px">',
'<input class="rm-input" id="rmNewTel" type="tel" placeholder="電話" style="flex:1 1 140px">',
'<button type="button" class="rm-btn rm-btn-primary" id="rmAddContact">新增並儲存</button></div>',
'<div class="rm-dial-foot"><button type="button" class="rm-btn rm-btn-ghost" id="rmDialClose">關閉</button></div></div>'].join('');
document.body.appendChild(dial);return dial;}
function renderContacts(){var box=$('#rmContactList');if(!box)return;box.innerHTML='';
if(!contacts.length){box.appendChild(E('p','rm-sub','尚未設定緊急聯絡人，請於下方新增。'));return;}
contacts.forEach(function(c,i){var row=E('div','rm-contact');
var name=E('input','rm-input');name.type='text';name.value=c.name||'';name.setAttribute('aria-label','聯絡人姓名');
var tel=E('input','rm-input');tel.type='tel';tel.value=c.tel||'';tel.setAttribute('aria-label','聯絡人電話');
var call=E('a','rm-btn rm-btn-primary','撥號');call.href='tel:'+telOnly(c.tel);call.setAttribute('role','button');
row.appendChild(name);row.appendChild(tel);row.appendChild(call);
row.appendChild(btn('','儲存',function(){contacts[i].name=name.value.trim();contacts[i].tel=telOnly(tel.value);saveContacts();renderContacts();stat('已儲存緊急聯絡人設定。');}));
row.appendChild(btn('rm-btn-warn','刪除',function(){contacts.splice(i,1);saveContacts();renderContacts();stat('已刪除該聯絡人。');}));
box.appendChild(row);});}
function openDial(){buildDial();renderContacts();dial.hidden=false;}

/* ---- 接管第一頁籤與殘留 UI ---- */
function chatPanel(){return document.getElementById('tab-chat')||document.querySelector('[data-panel="chat"]');}
function ensureHidden(){var tab=chatPanel();if(!tab)return;
var root=document.getElementById('rmRoot');
if(!root){root=buildRoot();wireUI();renderList();renderToggles();}
if(root.parentElement!==tab)tab.appendChild(root);
root.removeAttribute('hidden');root.style.display='';
Array.prototype.slice.call(tab.children).forEach(function(k){
if(k===root||k.getAttribute('data-rm-hidden')==='1')return;
k.setAttribute('data-rm-hidden','1');k.style.display='none';k.setAttribute('hidden','');});}
function hideResidual(){['.rail-groups','#roleDropdown','#sosFloat'].forEach(function(sel){
var n=document.querySelector(sel);if(!n)return;n.style.display='none';n.setAttribute('hidden','');});}
function interceptRole(){var rt=document.getElementById('roleTrigger');if(!rt)return;
rt.addEventListener('click',function(ev){ev.preventDefault();ev.stopImmediatePropagation();
stat('提醒中心模式下不提供身分切換或登出。');},true);}
function interceptSos(){var sos=document.getElementById('sosBtn');if(!sos)return;
sos.addEventListener('click',function(ev){ev.preventDefault();ev.stopImmediatePropagation();openDial();},true);}
function swapWaterCard(){var mins=document.getElementById('reminderMinutes');if(!mins)return;
var card=mins.closest?mins.closest('.glass-card, .reminder-card'):null;if(!card||!card.parentNode)return;
card.style.display='none';card.setAttribute('hidden','');
var b=E('button','rm-goto-btn','前往提醒中心設定喝水提醒');b.type='button';
b.addEventListener('click',function(){var t=document.querySelector('button[data-tab="chat"]');if(t)t.click();});
card.parentNode.insertBefore(b,card);}

/* ---- 事件接線 ---- */
function wireUI(){var sb=$('#rmSoundBtn');
if(sb)sb.addEventListener('click',function(){state.settings.sound=!state.settings.sound;save();renderToggles();
stat('響鈴音效已'+(state.settings.sound?'開啟':'關閉')+'。');});
var pb=$('#rmSpeechBtn');
if(pb)pb.addEventListener('click',function(){state.settings.speech=!state.settings.speech;save();renderToggles();
stat('語音播報已'+(state.settings.speech?'開啟':'關閉')+'。');if(state.settings.speech)speak('語音播報已開啟');});
var tb=$('#rmTestBtn');if(tb)tb.addEventListener('click',startTest);
var ib=$('#rmIcsBtn');if(ib)ib.addEventListener('click',exportICS);
var ab=$('#rmAddBtn');if(ab)ab.addEventListener('click',addReminder);
var dc=$('#rmDialClose');if(dc)dc.addEventListener('click',function(){if(dial)dial.hidden=true;});
var ac=$('#rmAddContact');
if(ac)ac.addEventListener('click',function(){var n=(($('#rmNewName')||{}).value||''),t=telOnly(($('#rmNewTel')||{}).value||'');
if(!n.trim()||!t){stat('請填寫姓名與電話。');return;}
contacts.push({name:n.trim(),tel:t});saveContacts();renderContacts();
var ni=$('#rmNewName'),ti=$('#rmNewTel');if(ni)ni.value='';if(ti)ti.value='';stat('已新增緊急聯絡人。');});}
function buildOverlay(){if(overlay)return;
overlay=E('div','rm-overlay');overlay.id='rmOverlay';overlay.setAttribute('role','dialog');
overlay.setAttribute('aria-modal','true');overlay.hidden=true;
overlay.innerHTML=['<div class="rm-alert"><h2 id="rmAlertTitle">提醒</h2>','<p class="rm-alert-time" id="rmAlertTime"></p>',
'<div class="rm-alert-btns"><button type="button" class="rm-btn rm-btn-green" id="rmAlertOk">已完成</button>',
'<button type="button" class="rm-btn rm-btn-warn" id="rmAlertClose">關閉</button></div></div>'].join('');
document.body.appendChild(overlay);
$('#rmAlertOk').addEventListener('click',function(){markDone();hideOverlay();});
$('#rmAlertClose').addEventListener('click',function(){markDone();hideOverlay();});}

/* ---- 啟動 ---- */
function init(){injectStyle();state=load();loadContacts();buildOverlay();buildDial();
ensureHidden();hideResidual();interceptRole();interceptSos();swapWaterCard();
wireUI();renderList();renderToggles();
if(window.MutationObserver&&chatPanel()){var mo=new MutationObserver(function(){ensureHidden();});
mo.observe(chatPanel(),{childList:true});}
setInterval(checkDue,15000);setTimeout(checkDue,1500);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
