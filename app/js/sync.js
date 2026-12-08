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
    this.mode = 'detecting';
    this.state = null;
    this.seed = null;
    this.listeners = [];
    this.es = null;
    this.bc = null;
    this.sseErrorTimer = null;
    this.lastAward = null;
    this.token = null;
    this.apiBase = new URL('../api/', window.location.href);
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
    const remote = await this.tryBackend();
    if (remote) {
      this.mode = 'server';
      this.state = root.LohasCore.normalize(remote);
      this.connectSSE();
    } else {
      this.mode = 'local';
      await this.initLocal();
    }
    this.emit();
    return this.state;
  };

  LohasSync.prototype.tryBackend = async function () {
    if (window.location.protocol === 'file:') return null;
    const controller = new AbortController();
    const timer = window.setTimeout(function () {
      controller.abort();
    }, 1800);
    try {
      const response = await fetch(new URL('state', this.apiBase), {
        cache: 'no-store',
        signal: controller.signal,
        headers: this.authHeaders()
      });
      if (response.status === 401) {
        this.unauthorized = true;
        return null;
      }
      const type = response.headers.get('content-type') || '';
      if (!response.ok || type.indexOf('json') < 0) return null;
      const data = await response.json();
      if (!data || !data.state || !Array.isArray(data.state.groups)) return null;
      return data.state;
    } catch (error) {
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  };

  LohasSync.prototype.connectSSE = function () {
    const self = this;
    let eventUrl;
    try {
      eventUrl = new URL('events', this.apiBase);
      if (this.token) eventUrl.searchParams.set('token', this.token);
      this.es = new EventSource(eventUrl);
    } catch (error) {
      this.fallbackToLocal();
      return;
    }
    this.es.addEventListener('open', function () {
      if (self.sseErrorTimer) {
        window.clearTimeout(self.sseErrorTimer);
        self.sseErrorTimer = null;
      }
    });
    this.es.addEventListener('state', function (event) {
      const data = safeParse(event.data);
      if (!data || !data.state) return;
      const incoming = root.LohasCore.normalize(data.state);
      if (!self.state || incoming.revision >= self.state.revision) {
        self.state = incoming;
        self.emit();
      }
    });
    this.es.addEventListener('error', function () {
      if (self.sseErrorTimer) return;
      self.sseErrorTimer = window.setTimeout(function () {
        if (self.mode === 'server' && self.es && self.es.readyState === EventSource.CLOSED) {
          self.fallbackToLocal();
        }
      }, 8000);
    });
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
    this.seed = await this.loadSeed();
    let saved = null;
    try {
      saved = safeParse(window.localStorage.getItem(STORAGE_KEY));
    } catch (error) {
      saved = null;
    }
    if (saved && Array.isArray(saved.groups)) {
      this.state = root.LohasCore.normalize(saved);
    } else {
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
    const response = await fetch(new URL(path, this.apiBase), {
      method: 'POST',
      headers: this.authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(body || {})
    });
    let data = null;
    try {
      data = await response.json();
    } catch (error) {
      data = null;
    }
    if (!response.ok) {
      if (response.status === 404 || response.status >= 500) {
        const networkError = new Error((data && data.error) || '伺服器暫時無法使用');
        networkError.network = response.status >= 500;
        throw networkError;
      }
      throw new Error((data && data.error) || '操作失敗');
    }
    if (!data || !data.state) throw new Error('伺服器回應格式不正確');
    return data.state;
  };

  LohasSync.prototype.dispatch = async function (action) {
    if (this.mode === 'server') {
      try {
        let state;
        if (action.type === 'message') {
          state = await this.request('messages', {
            groupId: action.groupId,
            message: action.message,
            actor: action.actor
          });
        } else if (action.type === 'group') {
          state = await this.request('groups', {
            name: action.name,
            icon: action.icon,
            members: action.members,
            actor: action.actor
          });
        } else if (action.type === 'cardAction') {
          state = await this.request('cards/' + encodeURIComponent(action.messageId) + '/action', {
            action: action.action,
            kind: action.kind,
            actor: action.actor
          });
        } else if (action.type === 'sos') {
          state = await this.request('sos', {
            location: action.location,
            actor: action.actor
          });
        } else if (action.type === 'sosResolve') {
          state = await this.request('sos/resolve', { actor: action.actor });
        } else if (action.type === 'water') {
          if (action.op === 'settings') {
            state = await this.request('water/settings', {
              cup: action.cup,
              cupName: action.cupName,
              target: action.target
            });
          } else {
            state = await this.request('water', { op: action.op, amount: action.amount });
          }
        } else if (action.type === 'coins') {
          state = await this.request('coins', { amount: action.amount, reason: action.reason });
        } else if (action.type === 'reset') {
          state = await this.request('reset', {});
        } else {
          throw new Error('不支援的操作');
        }
        this.state = root.LohasCore.normalize(state);
        this.emit();
        return this.state;
      } catch (error) {
        if (error && error.network) {
          this.fallbackToLocal();
        } else {
          throw error;
        }
      }
    }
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
    if (this.mode === 'server') {
      return this.dispatch({ type: 'reset' });
    }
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
