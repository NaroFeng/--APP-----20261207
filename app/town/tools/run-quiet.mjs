/**
 * tools/run-quiet.mjs — 低 Token 靜音測試包裝器（零 npm 相依）
 * ---------------------------------------------------------------------------
 * 用法：
 *   node silver-city/tools/run-quiet.mjs                       # 預設跑 verify.mjs
 *   node silver-city/tools/run-quiet.mjs <腳本> [--log <輸出檔>] [--timeout <秒>]
 *
 * 完整 stdout/stderr → `.tmp/test.log`（**即時寫入**，可隨時 tail）；
 * 終端機只印 EXIT_CODE / 通過失敗數 / 失敗時前 10 行錯誤摘要。
 * ★ 目的：避免把整份測試輸出灌進模型 context。
 * ========================================================================= */

import { spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const SILVER = resolve(HERE, '..');
/** 往上找含 .git 的目錄 = 專案根目錄 */
let ROOT = SILVER;
while (ROOT !== dirname(ROOT) && !existsSync(join(ROOT, '.git'))) ROOT = dirname(ROOT);

const argv = process.argv.slice(2);
const opt = (name, def) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : def;
};
const LOG = resolve(opt('--log', join(ROOT, '.tmp', 'test.log')));
const TIMEOUT = Number(opt('--timeout', '240')) * 1000;
const rest = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i].startsWith('--')) { i++; continue; }   // 跳過旗標與其值
  rest.push(argv[i]);
}
const TARGET = rest[0] ? resolve(process.cwd(), rest[0]) : join(SILVER, 'tools', 'verify.mjs');

mkdirSync(dirname(LOG), { recursive: true });
const fd = openSync(LOG, 'w');
const child = spawn(process.execPath, [TARGET], { stdio: ['ignore', 'pipe', 'pipe'] });
let buf = '';
const grab = (d) => { buf += d; writeSync(fd, d); };
child.stdout.on('data', grab);
child.stderr.on('data', grab);

const killer = setTimeout(() => {
  console.log(`TIMEOUT>${TIMEOUT / 1000}s`);
  child.kill('SIGKILL');
}, TIMEOUT);

child.on('close', (code) => {
  clearTimeout(killer);
  closeSync(fd);
  const plain = buf.replace(/\x1b\[[0-9;]*m/g, '');
  const lines = plain.split('\n');
  const fail = Number(plain.match(/(\d+)\s*項未通過/)?.[1]
    ?? lines.filter((l) => l.startsWith('[FAIL]')).length);
  const pass = Number(plain.match(/(\d+)\s*項通過/)?.[1]
    ?? (plain.match(/(\d+)\s*項檢查/)?.[1]
      ?? lines.filter((l) => l.startsWith('[PASS]')).length));
  const errs = lines.filter((l) => /^\s*(✗|\[FAIL\])/.test(l));
  console.log(`EXIT_CODE=${code}`);
  console.log(`PASS=${pass} FAIL=${fail}`);
  if (fail > 0 || code !== 0) {
    console.log('--- 前 10 行錯誤 ---');
    errs.slice(0, 10).forEach((l) => console.log(l));
  }
  console.log(`LOG=${LOG}`);
});
