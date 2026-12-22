/**
 * 登录态管理
 * token / user 统一走 utils/storage，键名为 focus_auth_token / focus_auth_user。
 * 纯本地存储；未登录不影响原有 5 个页面的本地使用。
 * 无 wx 环境自动降级到 storage 的内存 Map，便于 node 单测。
 */
const storage = require('./storage');

const TOKEN_KEY = 'auth_token'; // 实际键 focus_auth_token
const USER_KEY = 'auth_user';   // 实际键 focus_auth_user

function getToken() {
  const t = storage.get(TOKEN_KEY, '');
  return typeof t === 'string' ? t : '';
}

function getUser() {
  const u = storage.get(USER_KEY, null);
  return u && typeof u === 'object' ? u : null;
}

function saveAuth(token, user) {
  storage.set(TOKEN_KEY, token || '');
  storage.set(USER_KEY, user || null);
}

function clearAuth() {
  storage.remove(TOKEN_KEY);
  storage.remove(USER_KEY);
}

function isLoggedIn() { return !!getToken(); }

/**
 * 云同步等需要登录的场景调用：未登录给出提示并跳转登录页。
 * @returns {boolean} 是否已登录
 */
function ensureLogin() {
  if (isLoggedIn()) return true;
  if (typeof wx !== 'undefined' && wx && typeof wx.showToast === 'function') {
    wx.showToast({ title: '请先登录后再同步', icon: 'none' });
    setTimeout(function () {
      try { wx.navigateTo({ url: '/pages/login/login' }); } catch (e) { /* noop */ }
    }, 500);
  }
  return false;
}

module.exports = {
  getToken, getUser, saveAuth, clearAuth, isLoggedIn, ensureLogin,
  TOKEN_KEY, USER_KEY
};
