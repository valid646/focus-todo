/**
 * 本地存储统一封装
 * 规则：所有键统一前缀 focus_，全部走本文件，禁止业务代码直接 wx.getStorageSync。
 * 纯本地存储，无网络、无后端。
 * 为便于 node 单测，检测不到 wx 时自动使用内存 Map 兜底。
 */
const CONFIG = require('../config/index');

const PREFIX = 'focus_';
const HAS_WX = typeof wx !== 'undefined' && wx && typeof wx.getStorageSync === 'function';
const memory = new Map();

function rawGet(key) {
  if (HAS_WX) {
    try { return wx.getStorageSync(key); } catch (e) { return ''; }
  }
  return memory.has(key) ? memory.get(key) : '';
}

function rawSet(key, value) {
  if (HAS_WX) {
    try { wx.setStorageSync(key, value); } catch (e) { /* 存储失败静默降级 */ }
  } else {
    memory.set(key, value);
  }
}

function rawRemove(key) {
  if (HAS_WX) {
    try { wx.removeStorageSync(key); } catch (e) { /* noop */ }
  } else {
    memory.delete(key);
  }
}

function k(name) { return PREFIX + name; }

// ---------- 通用读写（带默认值）----------
function get(name, defaultValue) {
  const v = rawGet(k(name));
  return (v === '' || v === null || v === undefined) ? defaultValue : v;
}
function set(name, value) { rawSet(k(name), value); }
function remove(name) { rawRemove(k(name)); }

// ---------- 业务数据访问 ----------
function getTasks() { return get('tasks', []); }
function setTasks(list) { set('tasks', list); }

function getGroups() { return get('groups', []); }
function setGroups(list) { set('groups', list); }

function getSessions() { return get('sessions', []); }
function setSessions(list) { set('sessions', list); }

function getBadges() { return get('badges', []); }
function setBadges(list) { set('badges', list); }

function getSettings() {
  return Object.assign({}, CONFIG.DEFAULT_SETTINGS, get('settings', {}));
}
function setSettings(obj) { set('settings', obj); }

function getRunning() { return get('running', null); }
function setRunning(obj) { set('running', obj); }
function clearRunning() { rawRemove(k('running')); }

function getSchemaVersion() { return get('schema_version', 0); }
function setSchemaVersion(v) { set('schema_version', v); }

// ---------- 追加记录 ----------
function addSession(session) {
  const list = getSessions().slice();
  list.push(session);
  setSessions(list);
  return session;
}

function uid(prefix) {
  return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

/**
 * 首次启动初始化：建 schema + 初始化徽章槽位 + 预置示例任务。
 * 示例任务仅为演示（【本团推导】），专注记录一律由用户操作产生，不预置假数据。
 */
function initIfNeeded() {
  const ver = getSchemaVersion();
  if (ver >= CONFIG.SCHEMA_VERSION) return;

  // 徽章槽位（未解锁）
  if (!get('badges', null)) {
    setBadges(CONFIG.BADGE_RULES.map(r => ({
      id: r.id, name: r.name, desc: r.desc, icon: r.icon, unlockedAt: null
    })));
  }
  // 分组
  if (!get('groups', null)) setGroups([]);
  // 任务
  if (!get('tasks', null)) {
    const now = Date.now();
    setTasks([
      { id: uid('t'), name: '高数复习', mode: 'countdown', duration: 25, group: '', gradient: 'ink', archived: false, sortOrder: 0, createdAt: now },
      { id: uid('t'), name: '英语背单词', mode: 'countdown', duration: 25, group: '', gradient: 'grain', archived: false, sortOrder: 1, createdAt: now }
    ]);
  }
  if (!get('sessions', null)) setSessions([]);
  if (!get('settings', null)) setSettings(CONFIG.DEFAULT_SETTINGS);
  setSchemaVersion(CONFIG.SCHEMA_VERSION);
}

// 清空全部业务数据（我的页「重置数据」用）
function clearAll() {
  ['tasks', 'groups', 'sessions', 'badges', 'settings', 'running'].forEach(name => rawRemove(k(name)));
  rawRemove(k('schema_version'));
  initIfNeeded();
}

module.exports = {
  PREFIX, get, set, remove,
  getTasks, setTasks,
  getGroups, setGroups,
  getSessions, setSessions,
  getBadges, setBadges,
  getSettings, setSettings,
  getRunning, setRunning, clearRunning,
  getSchemaVersion, setSchemaVersion,
  addSession, uid, initIfNeeded, clearAll
};
