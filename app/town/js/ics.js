/**
 * ics.js — RFC 5545 行事曆提醒產生器（純原生 JS，零相依）
 * ---------------------------------------------------------------------------
 * ★ 為什麼不用 setTimeout + Notification？
 *   分頁一關、螢幕一鎖就失效，長者根本收不到提醒。
 *   正確做法是產生標準 `.ics` 檔，交給 iOS／Android **原生行事曆**接管離線響鈴。
 *
 * 產出內容包含：
 *   · `VALARM`（TRIGGER:-PT0M）→ 準點響鈴
 *   · 短期藥：`RRULE:FREQ=DAILY;COUNT={courseDays}`
 *   · 長期藥：`RRULE:FREQ=DAILY`
 * ========================================================================= */

import { addDays } from './date.js';

/** RFC 5545 要求 CRLF 行尾 */
const CRLF = '\r\n';

/** 把 Date 轉成 ICS 的 UTC 基本格式（20261128T003000Z） */
function icsUtc(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** 'YYYY-MM-DD' + 'HH:MM' → 本地 Date */
function localDate(dateKey, hhmm) {
  const [y, m, d] = String(dateKey).split('-').map(Number);
  const [hh, mm] = String(hhmm).split(':').map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
}

/** 產生穩定的 UID（同一份備份重複匯入不會產生重複事件） */
function makeUid(seed) {
  const raw = String(seed);
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16).padStart(8, '0')}-${raw.length.toString(16)}@silver-city`;
}

/** 文字轉義（RFC 5545 §3.3.11） */
function esc(text) {
  return String(text ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * 組出 VEVENT 區塊。
 */
function buildEvent({ uid, summary, description, startUtc, endUtc, rrule }) {
  const lines = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${icsUtc(new Date())}`,
    `DTSTART:${startUtc}`,
    `DTEND:${endUtc}`,
  ];
  if (rrule) lines.push(`RRULE:${rrule}`);
  lines.push(
    `SUMMARY:${esc(summary)}`,
    `DESCRIPTION:${esc(description)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${esc(summary)}`,
    'END:VALARM',
    'END:VEVENT',
  );
  return lines.join(CRLF);
}

/** 包成完整 VCALENDAR */
function wrapCal(events) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Silver Hair Life City//ZH-HANT//PWA',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:銀髮生活城市 服藥提醒',
    ...events,
    'END:VCALENDAR',
    '',
  ].join(CRLF);
}

/**
 * ★ 產生「常規療程」的 `.ics`。
 *
 * @param {object} params
 * @param {string} params.name 藥品名稱
 * @param {string[]} params.reminderTimes 服藥時間（'HH:MM'）
 * @param {number|null} params.courseDays 療程天數（null = 長期藥，無期限）
 * @param {string} params.startDate 起始日（Local 'YYYY-MM-DD'）
 * @returns {string} RFC 5545 內容
 */
export function buildMedicationIcs({ name, reminderTimes, courseDays, startDate }) {
  const times = Array.isArray(reminderTimes) && reminderTimes.length ? reminderTimes : ['08:30'];
  const events = [];

  times.forEach((hhmm, i) => {
    const start = localDate(startDate, hhmm);
    const end = new Date(start.getTime() + 30 * 60000);   // 30 分鐘後結束
    const rrule = courseDays ? `FREQ=DAILY;COUNT=${courseDays}` : 'FREQ=DAILY';
    events.push(buildEvent({
      uid: makeUid(`${name}|${hhmm}|${startDate}`),
      summary: `💊 ${name}`,
      description: `銀髮生活城市 · 服藥提醒（${name}）`,
      startUtc: icsUtc(start),
      endUtc: icsUtc(end),
      rrule,
    }));
  });

  return wrapCal(events);
}

/**
 * ★ 產生「延後 30 分鐘」的單次補提醒 `.ics`（不重複、不帶 RRULE）。
 *
 * @param {object} params
 * @param {string} params.name 藥品名稱（或提示字）
 * @param {number} params.at epoch ms
 * @returns {string} RFC 5545 內容
 */
export function buildSnoozeIcs({ name, at }) {
  const start = new Date(at);
  const end = new Date(at + 30 * 60000);
  return wrapCal([buildEvent({
    uid: makeUid(`snooze|${at}`),
    summary: `💊 ${name}`,
    description: `銀髮生活城市 · 延後服藥提醒`,
    startUtc: icsUtc(start),
    endUtc: icsUtc(end),
    rrule: null,
  })]);
}

/**
 * ★ 觸發瀏覽器下載（純前端，不需後端）。
 *
 * @param {string} filename 檔名（例如 'medicine-snooze.ics'）
 * @param {string} content 文字內容
 */
export function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // 稍後再釋放，避免部分瀏覽器下載被取消
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * 產生療程 `.ics` 的檔名。
 * @param {string} name 藥品名稱
 * @param {string} startDate
 */
export function medicationIcsFilename(name, startDate) {
  const safe = String(name).replace(/[^\p{L}\p{N}]/gu, '').slice(0, 12) || 'medicine';
  return `medicine-${safe}-${startDate}.ics`;
}

export { addDays };
