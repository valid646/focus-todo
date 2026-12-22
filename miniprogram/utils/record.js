/**
 * 落库服务：专注记录入库 + 清空运行快照 + 徽章判定（唯一入口）
 * 供专注页手动完成/放弃、app.js 冷启动补偿共用，保证判定逻辑一致。
 */
const storage = require('./storage');
const timer = require('./timer');
const badges = require('./badges');
const auth = require('./auth');
const api = require('./api');

/**
 * 提交一条专注记录
 * @param {object} snap focus_running 快照
 * @param {'completed'|'abandoned'} status 状态
 * @param {number} now 结束时间戳
 * @param {number} endAtOverride 可选：指定记录结束时间（冷启动补偿用计划完成时刻）
 * @returns {object} {session, unlocked, context}
 */
function commit(snap, status, now, endAtOverride) {
  const ts = now || Date.now();
  const endAt = endAtOverride || ts;
  const session = timer.buildSession(snap, endAt, status);
  storage.addSession(session);
  storage.clearRunning();

  const result = badges.evaluate(
    storage.getSessions(),
    storage.getBadges(),
    storage.getTasks(),
    storage.getGroups(),
    ts
  );
  storage.setBadges(result.badges);

  // 云同步：已登录则异步上传本次专注记录。失败仅静默忽略，绝不影响本地落库与用户主流程。
  try {
    if (auth.isLoggedIn()) {
      const tasks = storage.getTasks();
      const groups = storage.getGroups();
      const task = tasks.find(function (t) { return t.id === session.taskId; });
      const group = task && task.group ? groups.find(function (g) { return g.id === task.group; }) : null;
      const minutes = Math.min(1440, Math.max(1, Math.round((session.durationSec || 0) / 60)));
      const payload = {
        taskName: session.taskName || '未命名任务',
        durationMin: minutes,
        mode: session.mode || 'countdown',
        groupName: group ? group.name : '',
        // 后端契约：ISO8601 字符串（毫秒 + Z）
        finishedAt: new Date(session.endAt || ts).toISOString()
      };
      const p = api.addSession(payload);
      if (p && typeof p.then === 'function') p.then(function () {}, function () {});
    }
  } catch (e) { /* 云同步异常静默降级，本地数据已落库 */ }

  return { session: session, unlocked: result.unlocked, context: result.context };
}

/** 冷启动补偿：running 且倒计时已到点 -> 补记 completed（结束时刻用计划完成点） */
function recoverIfTimeUp(snap, now) {
  const ts = now || Date.now();
  if (!snap || snap.mode !== 'countdown' || !timer.isTimeUp(snap, ts)) return null;
  const plannedEnd = snap.startAt + (snap.pausedMs || 0) + snap.plannedSec * 1000;
  return commit(snap, 'completed', ts, plannedEnd);
}

module.exports = { commit, recoverIfTimeUp };
