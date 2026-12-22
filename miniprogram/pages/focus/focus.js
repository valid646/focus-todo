/**
 * 专注计时页（非 tab，从任务卡片 navigateTo 进入）
 * 核心：时间戳差值法；setInterval(1s) 只刷新 UI 秒数字符串，不做累加。
 * onHide 清 UI 定时器但不清计时状态；onShow 用时间戳重算，倒计时到点直接完成落库。
 */
const storage = require('../../utils/storage');
const timer = require('../../utils/timer');
const record = require('../../utils/record');

Page({
  data: {
    taskId: '',
    taskName: '',
    mode: 'countdown',
    display: '00:00',        // UI 唯一频繁更新字段（字符串）
    plannedMin: 0,
    state: 'running',        // running | paused
    isUp: false,
    gradient: 'ocean',
    bg: '',
    progress: 0              // 环形进度 0-100（倒计时用）
  },

  _uiTimer: null,
  _backTimer: null,
  _snap: null,

  onLoad(options) {
    const taskId = options.taskId || '';
    const now = Date.now();
    const task = storage.getTasks().find(t => t.id === taskId);
    if (!task) {
      wx.showToast({ title: '任务不存在', icon: 'none' });
      this._backTimer = setTimeout(() => wx.navigateBack(), 800);
      return;
    }
    let snap = storage.getRunning();

    // 仅当快照属于本任务时复用，否则用任务新建快照
    if (!snap || snap.taskId !== taskId) {
      snap = timer.createSnapshot(task, task.mode, task.duration, now);
      storage.setRunning(snap);
    }
    this._snap = snap;

    const g = require('../../config/index').GRADIENTS;
    const theme = g[task.gradient] || g.ocean;
    const bg = 'linear-gradient(160deg, ' + theme.colors[0] + ', ' + theme.colors[1] + ')';

    this.setData({
      taskId: taskId,
      taskName: snap.taskName,
      mode: snap.mode,
      plannedMin: snap.mode === 'countdown' ? Math.round(snap.plannedSec / 60) : 0,
      state: snap.state,
      bg: bg
    });
    this._tick();
  },

  onShow() {
    // 从后台回来：按时间戳重算（校正），到点则直接完成
    if (this._snap) this._tick();
    this._startUiTimer();
  },

  onHide() {
    // 只清 UI 定时器，计时状态保存在 _snap / focus_running
    this._clearUiTimer();
    this._clearBackTimer();
  },

  onUnload() { this._clearUiTimer(); this._clearBackTimer(); },

  _clearBackTimer() {
    if (this._backTimer) { clearTimeout(this._backTimer); this._backTimer = null; }
  },

  onBackPress() {
    // 让用户显式选择完成/放弃，避免误触丢失
    return false;
  },

  _startUiTimer() {
    this._clearUiTimer();
    this._uiTimer = setInterval(() => this._tick(), 1000);
  },
  _clearUiTimer() {
    if (this._uiTimer) { clearInterval(this._uiTimer); this._uiTimer = null; }
  },

  /** 核心：按时间戳重算 UI，一次 setData 只传变化字段 */
  _tick() {
    const snap = this._snap;
    if (!snap) return;
    const now = Date.now();

    // 倒计时到点：直接完成落库（后台回来也走这里）
    if (timer.isTimeUp(snap, now)) {
      this._finish('completed', true);
      return;
    }

    if (snap.mode === 'countdown') {
      const remain = timer.remainingMs(snap, now);
      const display = timer.formatClock(remain);
      const progress = Math.min(100, Math.round(timer.elapsedMs(snap, now) / (snap.plannedSec * 1000) * 100));
      this.setData({ display: display, progress: progress });
    } else {
      const display = timer.formatClock(timer.elapsedMs(snap, now));
      this.setData({ display: display });
    }
  },

  onPauseResume() {
    const now = Date.now();
    if (this.data.state === 'running') {
      this._snap = timer.pause(this._snap, now);
      this.setData({ state: 'paused' });
    } else {
      this._snap = timer.resume(this._snap, now);
      this.setData({ state: 'running' });
    }
    storage.setRunning(this._snap);
    this._tick();
  },

  onComplete() {
    this._finish('completed', false);
  },

  onAbandon() {
    const usedMs = timer.elapsedMs(this._snap, Date.now());
    if (timer.toSec(usedMs) < 1) {
      wx.showToast({ title: '专注不足 1 秒，未记录', icon: 'none' });
      this._clearUiTimer();
      storage.clearRunning();
      wx.navigateBack();
      return;
    }
    wx.showModal({
      title: '放弃本次专注',
      content: '放弃记录会保存实际专注时长，确定放弃？',
      success: (res) => { if (res.confirm) this._finish('abandoned', false); }
    });
  },

  /** 落库 + 徽章判定 + 反馈 */
  _finish(status, auto) {
    this._clearUiTimer();
    const snap = this._snap;
    if (!snap) { wx.navigateBack(); return; }
    const now = Date.now();
    let endAtOverride = null;
    if (status === 'completed' && auto) {
      // 后台到点：用计划完成时刻作为结束时间，避免多算
      endAtOverride = snap.startAt + (snap.pausedMs || 0) + snap.plannedSec * 1000;
    }
    const result = record.commit(snap, status, now, endAtOverride);
    this._snap = null;

    // 震动反馈（不启用音频保活）
    if (storage.getSettings().vibrateEnabled && wx.vibrateShort) {
      try { wx.vibrateShort({ type: 'heavy' }); } catch (e) { try { wx.vibrateShort(); } catch (e2) {} }
    }

    const unlocked = result.unlocked;
    const min = Math.round(result.session.durationSec / 60);
    let content = status === 'completed'
      ? (auto ? '时间到！本次专注 ' + min + ' 分钟' : '已完成，本次专注 ' + min + ' 分钟')
      : '已放弃，记录实际专注 ' + min + ' 分钟';
    if (unlocked.length) content += '\n🎉 解锁徽章：' + unlocked.map(b => b.name).join('、');

    wx.showModal({
      title: status === 'completed' ? '专注完成' : '已放弃',
      content: content,
      showCancel: false,
      success: () => wx.navigateBack()
    });
  }
});
