/**
 * 网络请求统一封装
 * - Base URL 来自 config/index.js 的 API_BASE（改局域网 IP 只需改那一处）
 * - 8 秒超时；失败统一返回 {ok:false, message:...}，文案由 classifyNetErr(errMsg) 细分
 *   （超时 / 域名未在合法域名列表 / 其余回落默认文案）
 * - needAuth=true 自动附 Authorization: Bearer <token>
 * - 响应统一按 {code, message, data} 解析；401 清除登录态并提示重新登录
 * - 无 wx 环境（node 单测）时安全降级，不发请求、不抛异常
 */
const CONFIG = require('../config/index');
const auth = require('./auth');

const TIMEOUT_MS = 8000;
const NETWORK_FAIL_MESSAGE = '网络连接失败，请检查后端服务后重试';
const TIMEOUT_MESSAGE = '连接超时，请确认后端服务已启动且网络可达';
const DOMAIN_MESSAGE = '域名未在合法域名列表，请在开发者工具勾选『不校验合法域名』（真机需 https 域名）';
const HAS_WX = typeof wx !== 'undefined' && wx && typeof wx.request === 'function';

function fail(message, extra) {
  return Object.assign({ ok: false, message: message || NETWORK_FAIL_MESSAGE }, extra || {});
}

/**
 * 按 wx.request fail 回调的 errMsg 细分失败提示（纯函数，便于单测）
 * @param {string} errMsg 如 'request:fail timeout'、'request:fail url not in domain list'
 * @returns {string} 可直接展示的失败文案；无法识别时回落 NETWORK_FAIL_MESSAGE
 */
function classifyNetErr(errMsg) {
  const msg = String(errMsg || '').toLowerCase();
  if (msg.indexOf('timeout') >= 0) return TIMEOUT_MESSAGE;
  if (msg.indexOf('url not in domain list') >= 0) return DOMAIN_MESSAGE;
  return NETWORK_FAIL_MESSAGE;
}

/**
 * 统一请求函数
 * @param {string} path 以 / 开头的相对路径，如 '/auth/login'
 * @param {string} method GET / POST
 * @param {object} data 请求体或查询参数
 * @param {boolean} needAuth 是否携带鉴权头
 * @returns {Promise<{ok:boolean, data?:any, message:string, code?:number}>} 永远 resolve，不 reject
 */
function request(path, method, data, needAuth) {
  return new Promise(function (resolve) {
    if (!HAS_WX) {
      // node 环境单测：不产生真实网络请求
      resolve(fail(NETWORK_FAIL_MESSAGE, { code: -1, offline: true }));
      return;
    }

    const header = { 'content-type': 'application/json' };
    if (needAuth) {
      const token = auth.getToken();
      if (token) header.Authorization = 'Bearer ' + token;
    }

    try {
      wx.request({
        url: CONFIG.API_BASE + (path || ''),
        method: method || 'GET',
        data: data || {},
        header: header,
        timeout: TIMEOUT_MS,
        success: function (res) {
          const status = res && res.statusCode;
          const body = res && res.data;

          // 401：登录态失效，清本地并提示
          if (status === 401 || (body && body.code === 401)) {
            auth.clearAuth();
            try { wx.showToast({ title: '登录已过期，请重新登录', icon: 'none' }); } catch (e) { /* noop */ }
            resolve(fail('登录已过期，请重新登录', { code: 401, statusCode: status }));
            return;
          }

          if (!body || typeof body !== 'object') {
            resolve(fail('服务器返回数据格式异常', { statusCode: status }));
            return;
          }

          if (status >= 200 && status < 300 && body.code === 0) {
            resolve({ ok: true, data: body.data, message: body.message || 'ok', code: 0, statusCode: status });
            return;
          }

          // 409 用户名已存在 / 401 密码错误 / 400 参数不合法 等
          resolve(fail(body.message || ('请求失败（' + status + '）'), {
            code: body.code,
            statusCode: status
          }));
        },
        fail: function (err) {
          const errMsg = err && err.errMsg;
          resolve(fail(classifyNetErr(errMsg), { code: -1, errMsg: errMsg || '' }));
        }
      });
    } catch (e) {
      resolve(fail(NETWORK_FAIL_MESSAGE, { code: -1 }));
    }
  });
}

// ---------- 业务接口 ----------
function health() { return request('/health', 'GET'); }
function register(username, password) {
  return request('/auth/register', 'POST', { username: username, password: password });
}
function login(username, password) {
  return request('/auth/login', 'POST', { username: username, password: password });
}
function profile() { return request('/auth/profile', 'GET', {}, true); }
function listSessions() { return request('/sessions', 'GET', {}, true); }
function addSession(payload) { return request('/sessions', 'POST', payload || {}, true); }
function statsSummary() { return request('/stats/summary', 'GET', {}, true); }

module.exports = {
  request,
  health, register, login, profile,
  listSessions, addSession, statsSummary,
  classifyNetErr,
  NETWORK_FAIL_MESSAGE
};
