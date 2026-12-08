/**
 * audio.js — WebAudio 合成音效（不依賴任何外部音檔）
 * ---------------------------------------------------------------------------
 * 全部用 OscillatorNode 即時合成，零資產、零網路請求。
 * 使用者可在頂列用 🔊 按鈕一鍵關閉。
 * ========================================================================= */

let ctx = null;
let soundOn = true;

/** 設定音效開關 */
export function setSoundOn(on) {
  soundOn = Boolean(on);
}

/** 取得音效開關 */
export function isSoundOn() {
  return soundOn;
}

/** 取得（或建立）AudioContext；瀏覽器要求使用者操作後才能啟用 */
function getCtx() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

/**
 * 播一個音符。
 * @param {number} freq 頻率（Hz）
 * @param {number} duration 長度（秒）
 * @param {string} type 波形
 * @param {number} [gain=0.22] 音量
 */
function beep(freq = 660, duration = 0.14, type = 'sine', gain = 0.22) {
  if (!soundOn) return;
  const ac = getCtx();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const amp = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0.0001, ac.currentTime);
    amp.gain.exponentialRampToValueAtTime(gain, ac.currentTime + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
    osc.connect(amp).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + duration + 0.02);
  } catch { /* 音效失敗不影響流程 */ }
}

/** 輕點 */
export const sfxTap = () => beep(520, 0.09, 'sine', 0.18);

/** 記錄成功 */
export const sfxRecord = () => {
  beep(660, 0.12, 'sine', 0.2);
  setTimeout(() => beep(880, 0.16, 'sine', 0.2), 110);
};

/** 獲得建築（慶祝） */
export const sfxReward = () => {
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.2, 'sine', 0.22), i * 130));
};

/** 合併升級 */
export const sfxMerge = () => {
  beep(440, 0.12, 'triangle', 0.2);
  setTimeout(() => beep(660, 0.14, 'triangle', 0.22), 110);
  setTimeout(() => beep(880, 0.2, 'triangle', 0.22), 230);
};

/** 錯誤 / 拒絕 */
export const sfxError = () => beep(180, 0.22, 'square', 0.14);

/** 里程碑解鎖 */
export const sfxMilestone = () => {
  [392, 523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.26, 'sine', 0.22), i * 150));
};

/**
 * 震動回饋（不支援就略過）。
 * @param {number|number[]} pattern
 */
export function vibrate(pattern = 60) {
  try {
    navigator.vibrate?.(pattern);
  } catch { /* 忽略 */ }
}
