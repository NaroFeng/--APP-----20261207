/**
 * 自動截取官網用的 5 張手機高解析畫面。
 *
 * 使用方式：
 *   1. 先啟動 APP 靜態伺服器：npx serve app -l 4173
 *   2. 再執行：node tools/capture-screenshots.js
 *
 * 輸出：assets/screenshots/{home,medbag-sos,water,snake,admin-sos}.png
 * 規格：390 × 844 @ deviceScaleFactor 2（780 × 1688 PNG）
 * 注意：此腳本使用 Windows 預設 Chrome 路徑，其他系統請調整 `chrome` 變數。
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'lohas-landing-'));
const port = 9444;
const appUrl = 'http://127.0.0.1:4173/';
const outDir = path.join(process.cwd(), 'assets', 'screenshots');
fs.mkdirSync(outDir, { recursive: true });

const child = spawn(chrome, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--no-first-run',
  '--no-default-browser-check',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${userData}`,
  'about:blank'
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function findTarget() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json());
      const page = list.find((item) => item.type === 'page');
      if (page) return page;
    } catch (error) {}
    await sleep(250);
  }
  throw new Error('找不到 Chrome 頁面');
}

(async () => {
  const target = await findTarget();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(JSON.stringify(message.error)));
    else resolve(message.result);
  };

  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

  const evaluate = async (expression) => {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    }
    return result.result.value;
  };

  const waitForApp = async () => {
    for (let i = 0; i < 60; i += 1) {
      const ready = await evaluate(`document.readyState === 'complete' && typeof state !== 'undefined' && Boolean(document.querySelector('#homeContent .hero-panel'))`);
      if (ready) break;
      await sleep(200);
    }
    await evaluate(`document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true`);
    await sleep(450);
  };

  const openApp = async () => {
    await send('Page.navigate', { url: appUrl });
    await sleep(900);
    await waitForApp();
  };

  const shot = async (name) => {
    const captured = await send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
      captureBeyondViewport: false
    });
    const filePath = path.join(outDir, name);
    fs.writeFileSync(filePath, Buffer.from(captured.data, 'base64'));
    console.log('saved', filePath);
  };

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
    screenWidth: 390,
    screenHeight: 844
  });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

  // 1. 長輩端首頁
  await openApp();
  await evaluate(`window.scrollTo(0, 0)`);
  await sleep(500);
  await shot('home.png');

  // 2. AI 藥袋大字卡
  await evaluate(`document.querySelector('[data-nav-view="reminders"]').click()`);
  await sleep(450);
  await evaluate(`document.querySelector('[data-open-medbag]').click()`);
  await sleep(650);
  await shot('medbag-sos.png');
  await evaluate(`closeModal(); stopSpeech();`);

  // 3. 喝水管家：先喝一瓶，讓水波出現
  await evaluate(`document.querySelector('[data-nav-view="health"]').click(); switchHealthTab('water');`);
  await sleep(500);
  await evaluate(`document.querySelector('[data-water-add="full"]').click()`);
  await sleep(1050);
  await evaluate(`stopSpeech(); const card = document.querySelector('.water-bottle-card'); window.scrollTo(0, card.getBoundingClientRect().top + window.scrollY - 18);`);
  await sleep(500);
  await shot('water.png');

  // 4. 防詐貪吃蛇：進入遊戲並顯示問答
  await evaluate(`switchHealthTab('snake'); snakeStart(); snakeQuiz();`);
  await sleep(550);
  await evaluate(`stopSpeech(); const board = document.querySelector('.snake-board'); window.scrollTo(0, board.getBoundingClientRect().top + window.scrollY - 96);`);
  await sleep(450);
  await shot('snake.png');

  // 5. 佳儒管理模式：長輩觸發 SOS 後的紅色警報
  await openApp();
  await evaluate(`document.querySelector('[data-sos]').click(); closeModal(); stopSpeech(); document.querySelector('.mode-btn[data-mode="admin"]').click();`);
  await sleep(650);
  await evaluate(`const alert = document.querySelector('#adminSosAlert'); window.scrollTo(0, alert.getBoundingClientRect().top + window.scrollY - 120);`);
  await sleep(500);
  await shot('admin-sos.png');

  ws.close();
  child.kill();
  console.log('完成 5 張手機高解析截圖');
})().catch((error) => {
  console.error(error.stack || error);
  try { child.kill(); } catch (error) {}
  process.exit(1);
});
