/**
 * Tab4 我的：徽章墙 / 设置 / 关于
 */
const storage = require('../../utils/storage');
const api = require('../../utils/api');
const auth = require('../../utils/auth');
const CONFIG = require('../../config/index');

Page({
  data: {
    badges: [],
    unlockedCount: 0,
    settings: CONFIG.DEFAULT_SETTINGS,
    durationOptions: CONFIG.DURATION_OPTIONS,
    // 设置弹层
    showSettings: false,
    formMode: 'countdown',
    formDuration: 25,
    formSound: true,
    formVibrate: true,
    showAbout: false,
    // 账号与后端连接状态
    loggedIn: false,
    username: '',
    backendStatus: 'checking' // checking | ok | fail
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 3 });
    }
    this.refresh();
    this.checkBackend();
  },

  refresh() {
    const badges = storage.getBadges();
    const unlockedCount = badges.filter(b => b.unlockedAt).length;
    const settings = storage.getSettings();
    const user = auth.getUser();
    this.setData({
      badges: badges,
      unlockedCount: unlockedCount,
      settings: settings,
      loggedIn: auth.isLoggedIn(),
      username: (user && user.username) ? user.username : ''
    });
  },

  // ---------- 账号 ----------
  onGoLogin() { wx.navigateTo({ url: '/pages/login/login' }); },

  onLogout() {
    wx.showModal({
      title: '退出登录',
      content: '仅清除本地登录态，任务、待办集与专注记录不会丢失。确定退出？',
      confirmText: '退出登录',
      confirmColor: '#E5484D',
      success: (res) => {
        if (!res.confirm) return;
        auth.clearAuth();
        this.refresh();
        wx.showToast({ title: '已退出登录', icon: 'success' });
      }
    });
  },

  /** 点击状态行可重新检测；现场演示 R2 时点开「我的」即可看到 wx.request 结果 */
  checkBackend() {
    if (this._checking) return;
    this._checking = true;
    this.setData({ backendStatus: 'checking' });
    api.health().then((res) => {
      this.setData({ backendStatus: (res && res.ok) ? 'ok' : 'fail' });
    }).catch(() => {
      this.setData({ backendStatus: 'fail' });
    }).then(() => {
      this._checking = false;
    });
  },

  onOpenSettings() {
    const s = this.data.settings;
    this.setData({
      showSettings: true,
      formMode: s.defaultMode,
      formDuration: s.defaultDuration,
      formSound: !!s.soundEnabled,
      formVibrate: !!s.vibrateEnabled
    });
  },
  closeSettings() { this.setData({ showSettings: false }); },
  noop() {},
  onPickMode(e) { this.setData({ formMode: e.currentTarget.dataset.mode }); },
  onPickDuration(e) { this.setData({ formDuration: Number(e.currentTarget.dataset.value) }); },
  onToggleSound(e) { this.setData({ formSound: e.detail.value }); },
  onToggleVibrate(e) { this.setData({ formVibrate: e.detail.value }); },
  saveSettings() {
    const s = {
      defaultMode: this.data.formMode,
      defaultDuration: this.data.formDuration,
      soundEnabled: this.data.formSound,
      vibrateEnabled: this.data.formVibrate
    };
    storage.setSettings(s);
    this.setData({ showSettings: false });
    wx.showToast({ title: '已保存', icon: 'success' });
    this.refresh();
  },

  onOpenAbout() { this.setData({ showAbout: true }); },
  closeAbout() { this.setData({ showAbout: false }); },

  onResetData() {
    wx.showModal({
      title: '重置数据',
      content: '将清空所有任务、待办集、专注记录与徽章，恢复初始状态。此操作不可撤销。',
      confirmText: '确认重置',
      confirmColor: '#E5484D',
      success: (res) => {
        if (!res.confirm) return;
        storage.clearAll();
        wx.showToast({ title: '已重置', icon: 'success' });
        this.refresh();
      }
    });
  },

  onShareAppMessage() { return { title: '专注 · 每一次专注都算数', path: '/pages/todo/todo' }; }
});
