/**
 * 账号注册 / 登录页
 * - 登录/注册切换；空输入与格式校验；提交中 loading 与防重复点击
 * - 网络失败/业务失败给出明确提示并提供「重试」按钮
 * - 成功后写入 focus_auth_token / focus_auth_user，返回上一页或跳待办页
 * - 本页不阻断未登录用户使用原有 5 个页面
 */
const api = require('../../utils/api');
const auth = require('../../utils/auth');
const validate = require('../../utils/validate');

Page({
  data: {
    mode: 'login',        // login | register
    username: '',
    password: '',
    submitting: false,
    errorMsg: '',
    canRetry: false
  },

  onLoad() {
    this._submitting = false;
  },

  noop() {},

  onSwitchMode(e) {
    const mode = (e.currentTarget.dataset.mode === 'register') ? 'register' : 'login';
    if (mode === this.data.mode) return;
    this.setData({ mode: mode, errorMsg: '', canRetry: false });
  },

  onUsernameInput(e) { this.setData({ username: e.detail.value, errorMsg: '', canRetry: false }); },
  onPasswordInput(e) { this.setData({ password: e.detail.value, errorMsg: '', canRetry: false }); },

  /** 提交前本地校验，返回错误提示或空串 */
  _validateForm() {
    const usernameErr = validate.validateUsername(this.data.username);
    if (usernameErr) return usernameErr;
    const passwordErr = validate.validatePassword(this.data.password);
    if (passwordErr) return passwordErr;
    return '';
  },

  submit() {
    // 防重复点击：标志位 + 按钮 disabled/loading 双保险
    if (this._submitting || this.data.submitting) return;
    const err = this._validateForm();
    if (err) {
      wx.showToast({ title: err, icon: 'none' });
      this.setData({ errorMsg: err, canRetry: false });
      return;
    }

    this._submitting = true;
    this.setData({ submitting: true, errorMsg: '', canRetry: false });

    const username = (this.data.username || '').trim();
    const password = this.data.password;
    const isRegister = this.data.mode === 'register';
    const call = isRegister ? api.register(username, password) : api.login(username, password);

    call.then((res) => {
      if (res && res.ok && res.data && res.data.token) {
        auth.saveAuth(res.data.token, res.data.user || { username: username });
        wx.showToast({ title: isRegister ? '注册成功' : '登录成功', icon: 'success' });
        setTimeout(() => this._finish(), 500);
        return;
      }
      const message = (res && res.message) || '操作失败，请重试';
      this._submitting = false;
      this.setData({ submitting: false, errorMsg: message, canRetry: true });
      wx.showToast({ title: message, icon: 'none' });
    }).catch(() => {
      // api 层保证 resolve，这里仅兜底
      this._submitting = false;
      this.setData({ submitting: false, errorMsg: '网络连接失败，请检查后端服务后重试', canRetry: true });
    });
    // 成功分支保持 submitting=true 直到 _finish 跳转，杜绝成功后的空窗期重复提交
  },

  onRetry() {
    if (this._submitting) return;
    this.setData({ errorMsg: '', canRetry: false });
    this.submit();
  },

  /** 从「我的」页进入则原路返回（onShow 会刷新登录态），否则回待办页 */
  _finish() {
    const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
    if (pages.length > 1) {
      wx.navigateBack({
        delta: 1,
        fail: () => wx.switchTab({ url: '/pages/todo/todo' })
      });
    } else {
      wx.switchTab({ url: '/pages/todo/todo' });
    }
  }
});
