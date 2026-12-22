/**
 * 小程序入口：本地存储初始化 + 冷启动专注补偿
 * 无网络请求、无登录、无 SDK 上报（纯本地课程作业）。
 */
const storage = require('./utils/storage');
const record = require('./utils/record');

App({
  globalData: {
    schemaVersion: 1,
    // 冷启动补偿结果，供 tab 首页 onShow 提示用户
    recoveryNotice: null
  },

  onLaunch() {
    storage.initIfNeeded();

    const snap = storage.getRunning();
    if (!snap) return;

    const now = Date.now();
    if (snap.state === 'running' && snap.mode === 'countdown') {
      // running 且倒计时已超时 -> 补记 completed
      const done = record.recoverIfTimeUp(snap, now);
      if (done) {
        this.globalData.recoveryNotice = {
          type: 'auto-completed',
          taskName: done.session.taskName,
          durationMin: Math.round(done.session.durationSec / 60)
        };
        return;
      }
    }

    // paused 或未到点的 running：保留快照，提示用户继续/放弃
    this.globalData.recoveryNotice = {
      type: 'paused',
      taskName: snap.taskName,
      state: snap.state
    };
  }
});
