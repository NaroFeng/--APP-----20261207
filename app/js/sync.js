(function (root) {
  'use strict';

  const STORAGE_KEY = 'lohas-sync-state-v1';
  const FONT_KEY = 'lohas-font';
  const READ_KEY = 'lohas-read-v1';
  const CHANNEL_NAME = 'lohas-sync';

  function safeParse(text) {
    try {
      return JSON.parse(text);
    } catch (error) {
      return null;
    }
  }

  function stripPhotos(state) {
    const copy = root.LohasCore.clone(state);
    copy.groups.forEach(function (group) {
      group.messages.forEach(function (message) {
        if (message.photo && String(message.photo).length > 60000) {
          message.photo = '';
          message.text = message.text || '（照片已省略）';
        }
      });
    });
    return copy;
  }

  function LohasSync() {
    /* 純離線模式：狀態一律留在本機，不連線後端 */
    this.mode = 'local';
    this.state = null;
    this.seed = null;
    this.listeners = [];
    this.es = null;
    this.bc = null;
    this.sseErrorTimer = null;
    this.lastAward = null;
    this.token = null;
    this.apiBase = null;
    this.offline = true;
  }

  LohasSync.prototype.setToken = function (token) {
    this.token = token || null;
  };

  LohasSync.prototype.authHeaders = function (extra) {
    const headers = Object.assign({ Accept: 'application/json' }, extra || {});
    if (this.token) headers.Authorization = 'Bearer ' + this.token;
    return headers;
  };

  LohasSync.prototype.init = async function () {
    /* 純離線模式：只載入本機資料 */
    this.mode = 'local';
    await this.initLocal();
    this.emit();
    return this.state;
  };

  LohasSync.prototype.tryBackend = async function () {
    /* 純離線模式：永遠不會連線後端 */
    return null;
  };

  LohasSync.prototype.connectSSE = function () {
    /* 純離線模式：不建立任何 EventSource */
    this.es = null;
  };

  LohasSync.prototype.fallbackToLocal = function () {
    if (this.mode === 'local') return;
    this.mode = 'local';
    if (this.es) {
      this.es.close();
      this.es = null;
    }
    this.persistLocal();
    this.startLocalChannel();
    this.emit();
  };

  LohasSync.prototype.initLocal = async function () {
    /* 先讀本機 localStorage；沒有資料才回退 seed.json，最後用內建預設資料 */
    let saved = null;
    try {
      saved = safeParse(window.localStorage.getItem(STORAGE_KEY));
    } catch (error) {
      saved = null;
    }
    if (saved && Array.isArray(saved.groups)) {
      this.state = root.LohasCore.normalize(saved);
    } else {
      this.seed = await this.loadSeed();
      this.state = root.LohasCore.normalize(root.LohasCore.clone(this.seed || root.LohasCore.defaultState()));
      this.persistLocal();
    }
    this.startLocalChannel();
  };

  LohasSync.prototype.loadSeed = async function () {
    if (window.location.protocol === 'file:') {
      return root.LohasCore.defaultState();
    }
    try {
      const response = await fetch(new URL('../data/seed.json', window.location.href), {
        cache: 'no-store'
      });
      if (!response.ok) throw new Error('seed missing');
      const data = await response.json();
      if (data && Array.isArray(data.groups)) return data;
    } catch (error) {
      /* 靜態環境若沒有 seed.json，使用內建預設資料 */
    }
    return root.LohasCore.defaultState();
  };

  LohasSync.prototype.startLocalChannel = function () {
    const self = this;
    if (this.bc || !('BroadcastChannel' in window)) return;
    this.bc = new BroadcastChannel(CHANNEL_NAME);
    this.bc.onmessage = function (event) {
      const data = event.data;
      if (!data || data.type !== 'state' || !data.state) return;
      const incoming = root.LohasCore.normalize(data.state);
      if (!self.state || incoming.revision > self.state.revision) {
        self.state = incoming;
        self.emit();
      }
    };
    if (!this._storageBound) {
      this._storageBound = true;
      window.addEventListener('storage', function (event) {
        if (event.key !== STORAGE_KEY || !event.newValue) return;
        const data = safeParse(event.newValue);
        if (!data || !Array.isArray(data.groups)) return;
        const incoming = root.LohasCore.normalize(data);
        if (!self.state || incoming.revision > self.state.revision) {
          self.state = incoming;
          self.emit();
        }
      });
    }
  };

  LohasSync.prototype.persistLocal = function () {
    if (!this.state) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (error) {
      try {
        this.state = stripPhotos(this.state);
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
      } catch (secondError) {
        /* 儲存空間不足時仍保留記憶體中的狀態 */
      }
    }
  };

  LohasSync.prototype.broadcastLocal = function () {
    if (this.bc) {
      try {
        this.bc.postMessage({ type: 'state', state: this.state });
      } catch (error) {
        /* ignore */
      }
    }
  };

  LohasSync.prototype.onState = function (listener) {
    this.listeners.push(listener);
    return function () {
      const index = this.listeners.indexOf(listener);
      if (index >= 0) this.listeners.splice(index, 1);
    }.bind(this);
  };

  LohasSync.prototype.emit = function () {
    const self = this;
    this.listeners.slice().forEach(function (listener) {
      try {
        listener(self.state, self.mode);
      } catch (error) {
        console.error(error);
      }
    });
  };

  LohasSync.prototype.request = async function (path, body) {
    /* 純離線模式：不支援伺服器請求 */
    throw new Error('離線模式：不支援伺服器請求');
  };

  LohasSync.prototype.dispatch = async function (action) {
    /* 純離線模式：所有動作直接在本機處理 */
    return this.dispatchLocal(action);
  };

  LohasSync.prototype.dispatchLocal = function (action) {
    if (!this.state) this.state = root.LohasCore.defaultState();
    let next;
    if (action.type === 'reset') {
      next = root.LohasCore.apply(root.LohasCore.clone(this.state), {
        type: 'reset',
        seed: this.seed || root.LohasCore.defaultState()
      });
    } else {
      next = root.LohasCore.apply(root.LohasCore.clone(this.state), action);
    }
    this.state = root.LohasCore.normalize(next);
    this.persistLocal();
    this.broadcastLocal();
    this.emit();
    return this.state;
  };

  LohasSync.prototype.reset = async function () {
    /* 純離線模式：重設時回到本機 seed.json 或內建預設資料 */
    this.seed = await this.loadSeed();
    return this.dispatchLocal({ type: 'reset' });
  };

  root.LohasSync = LohasSync;
  root.LohasStorageKeys = {
    state: STORAGE_KEY,
    font: FONT_KEY,
    read: READ_KEY,
    channel: CHANNEL_NAME
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
