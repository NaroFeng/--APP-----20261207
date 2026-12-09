/* town-host.js（Session H2.5b）：主 App ↔ 小鎮（#townFrame）橋接層
   1) 喝水數量詢問彈窗（高對比大字；禁用 window.prompt）
   2) 刪除小鎮常態藥品確認彈窗（禁用 window.confirm）
   3) 跨視窗 postMessage 路由（嚴格 event.origin === window.location.origin）
   對外 API：window.__lohasHost = {askWaterAmount, askDeleteTownMed, pingTown} */
(function () {
'use strict';
var waterMask=null,delMask=null,wCb=null,wCancel=null,dCb=null,dItem=null;
function E(t,c,x){var n=document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n;}
function $(s){return document.querySelector(s);}
function num(v){var n=parseInt(v,10);return (isFinite(n)&&n>0)?n:0;}
function townFrame(){return document.getElementById('townFrame')||document.querySelector('#townFrame');}
function sendTown(data){try{var f=townFrame();if(!f||!f.contentWindow)return false;
  f.contentWindow.postMessage(data,window.location.origin);return true;}catch(e){return false;}}
function pingTown(){return sendTown({type:'lohas-sync-ping'});}
function syncFont(font){var v=font||document.documentElement.dataset.font||'large';return sendTown({type:'town-font-sync',xlarge:v==='xlarge'});}
function emitWater(detail){try{window.dispatchEvent(new CustomEvent('lohas:water-op',{detail:detail}));}catch(e){}}
/* ---- 喝水數量詢問彈窗 ---- */
function buildWater(){if(waterMask)return;
  waterMask=E('div','rm-mask');waterMask.id='lhWaterMask';waterMask.hidden=true;
  waterMask.innerHTML=['<div class="rm-modal" role="dialog" aria-modal="true" aria-labelledby="lhWaterTitle">',
  '<h2 class="rm-modal-title" id="lhWaterTitle">剛剛喝了多少水？</h2>',
  '<p class="rm-sub" id="lhWaterSub">請記錄剛剛喝的水量。</p>',
  '<div class="rm-quick" id="lhWaterQuick">',
  '<button type="button" class="rm-quick-btn" data-cc="100">100 cc（幾口）</button>',
  '<button type="button" class="rm-quick-btn" data-cc="250">250 cc（半瓶）</button>',
  '<button type="button" class="rm-quick-btn" data-cc="500">500 cc（一瓶）</button></div>',
  '<div class="rm-field"><label class="rm-label" for="lhWaterInput">這次喝了多少 cc？</label>',
  '<input class="rm-input" id="lhWaterInput" type="number" inputmode="numeric" min="1" step="10" placeholder="例：200"></div>',
  '<div class="rm-modal-acts">',
  '<button type="button" class="rm-btn rm-btn-primary rm-btn-lg" id="lhWaterOk">紀錄</button>',
  '<button type="button" class="rm-btn rm-btn-ghost rm-btn-lg" id="lhWaterCancel">取消</button>',
  '</div></div>'].join('');
  document.body.appendChild(waterMask);
  var q=$('#lhWaterQuick');
  Array.prototype.slice.call(q.children).forEach(function(b){b.addEventListener('click',function(){
    var v=num(b.getAttribute('data-cc'));if(v)confirmWater(v);});});
  $('#lhWaterOk').addEventListener('click',function(){confirmWater(num(($('#lhWaterInput')||{}).value));});
  $('#lhWaterCancel').addEventListener('click',cancelWater);
  waterMask.addEventListener('click',function(ev){if(ev.target===waterMask)cancelWater();});}
function confirmWater(v){if(!v){var s=$('#lhWaterSub');if(s)s.textContent='請先輸入喝水的 cc 數量，再按「紀錄」。';return;}
  var cb=wCb;wCb=null;wCancel=null;if(waterMask)waterMask.hidden=true;
  try{if(cb)cb(v);}catch(e){}
  emitWater({op:'add',amount:v});}
function cancelWater(){var cz=wCancel;wCb=null;wCancel=null;if(waterMask)waterMask.hidden=true;
  if(cz)try{cz();}catch(e){}}
function askWaterAmount(title,onConfirm,onCancel){buildWater();
  wCb=(typeof onConfirm==='function')?onConfirm:null;wCancel=(typeof onCancel==='function')?onCancel:null;
  var s=$('#lhWaterSub');if(s)s.textContent=title?('「'+title+'」完成了，請記錄喝水量。'):'請記錄剛剛喝的水量。';
  var i=$('#lhWaterInput');if(i)i.value='';waterMask.hidden=false;return true;}
/* ---- 刪除小鎮常態藥品確認彈窗 ---- */
function buildDel(){if(delMask)return;
  delMask=E('div','rm-mask');delMask.id='lhDelMask';delMask.hidden=true;
  delMask.innerHTML=['<div class="rm-modal rm-confirm" role="dialog" aria-modal="true" aria-labelledby="lhDelTitle">',
  '<h2 class="rm-modal-title" id="lhDelTitle">🗑 刪除藥品提醒</h2>',
  '<p class="rm-cfm-text" id="lhDelText"></p>',
  '<div class="rm-modal-acts">',
  '<button type="button" class="rm-btn rm-btn-danger rm-btn-lg" id="lhDelBoth">一併刪除小鎮藥品提醒</button>',
  '<button type="button" class="rm-btn rm-btn-secondary rm-btn-lg" id="lhDelLocal">僅從首頁移除</button>',
  '<button type="button" class="rm-btn rm-btn-ghost rm-btn-lg" id="lhDelCancel">取消</button>',
  '</div></div>'].join('');
  document.body.appendChild(delMask);
  $('#lhDelBoth').addEventListener('click',function(){finishDel('both');});
  $('#lhDelLocal').addEventListener('click',function(){finishDel('local');});
  $('#lhDelCancel').addEventListener('click',function(){finishDel('');});
  delMask.addEventListener('click',function(ev){if(ev.target===delMask)finishDel('');});}
function finishDel(r){var cb=dCb,it=dItem||{};dCb=null;dItem=null;if(delMask)delMask.hidden=true;
  if(r==='both')sendTown({type:'town-delete-med',presetId:it.townPresetId||'',name:it.townMedName||''});
  if(cb&&(r==='both'||r==='local'))try{cb(r);}catch(e){}}
function askDeleteTownMed(item,onResult){buildDel();
  dCb=(typeof onResult==='function')?onResult:null;dItem=item||{};
  var nm=(item&&item.title)||(item&&item.townMedName)||'此藥品',t=$('#lhDelText');
  if(t)t.textContent='『'+nm+'』來自小鎮的常態藥品設定，是否一併從小鎮移除此藥品提醒？';
  delMask.hidden=false;return true;}
/* ---- 跨視窗訊息路由（嚴格同源檢查）---- */
function rem(){return window.__lohasReminders||null;}
window.addEventListener('message',function(ev){
  if(!ev||ev.origin!==window.location.origin)return;
  var m=ev.data;if(!m||typeof m!=='object')return;
  var t=String(m.type||'');
  if(t==='town-sync-delta'){
    var cat=String(m.category||'');
    if(cat==='water'){var d=Number(m.delta||0);emitWater({op:d>0?'add':'undo',amount:Number(m.amount||250)});}
    else if(cat==='medicine'||cat==='garden'){var r=rem();if(r&&r.syncFromTown)try{r.syncFromTown(m);}catch(e){}}
  } else if(t==='town-backup-restored'){
    emitWater({op:'align',waterCount:Number(m.waterCount||0)});
    var r2=rem();if(r2&&r2.refresh)try{r2.refresh();}catch(e){}
  } else if(t==='town-request-font'){syncFont();
  } else if(t==='town-meds-sync'){
    var r3=rem();if(r3&&r3.syncTownMeds)try{r3.syncTownMeds(m.meds||[]);}catch(e){}
  }});
/* ---- 對外 API ---- */
function bindFrameFont(){var f=townFrame();if(f&&!f._lhFontBound){f._lhFontBound=true;f.addEventListener('load',function(){syncFont();});}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindFrameFont);else bindFrameFont();
window.__lohasHost={askWaterAmount:askWaterAmount,askDeleteTownMed:askDeleteTownMed,pingTown:pingTown,syncFont:syncFont};
})();
