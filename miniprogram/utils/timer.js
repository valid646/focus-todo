/**
 * 计时引擎 —— 时间戳差值法（核心算法，纯函数，可 node 单测）
 *
 * elapsedMs = now - startAt - pausedMs - (state==='paused' ? (now - pauseStart) : 0)
 * 禁止 setInterval 累加：setInterval(1s) 只刷新 UI 秒数，不做任何累加。
 * 切后台回来按 wall-clock 时间戳重算，天然校正。
 */

/**
 * 计算已专注毫秒数
 * @param {object} snap focus_running 快照
 * @param {number} now 当前时间戳(ms)
 */
function elapsedMs(snap, now) {
  if (!snap || snap.startAt == null) return 0;
  const pausedPart = (snap.state === 'paused' && snap.pauseStart)
    ? Math.max(0, now - snap.pauseStart)
    : 0;
  return Math.max(0, now - snap.startAt - (snap.pausedMs || 0) - pausedPart);
}

/**
 * 倒计时剩余毫秒（正计时返回 Infinity 表示无上限）
 */
function remainingMs(snap, now) {
  if (!snap) return 0;
  if (snap.mode === 'countup') return Infinity;
  return Math.max(0, snap.plannedSec * 1000 - elapsedMs(snap, now));
}

/**
 * 倒计时是否到点
 */
function isTimeUp(snap, now) {
  if (!snap || snap.mode !== 'countdown') return false;
  return remainingMs(snap, now) <= 0;
}

/**
 * 暂停：记录 pauseStart
 */
function pause(snap, now) {
  if (!snap || snap.state === 'paused') return snap;
  return Object.assign({}, snap, { state: 'paused', pauseStart: now });
}

/**
 * 恢复：pausedMs += now - pauseStart，pauseStart 归零
 */
function resume(snap, now) {
  if (!snap || snap.state !== 'paused') return snap;
  const delta = Math.max(0, now - (snap.pauseStart || now));
  return Object.assign({}, snap, {
    pausedMs: (snap.pausedMs || 0) + delta,
    pauseStart: 0,
    state: 'running'
  });
}

/**
 * 从任务创建专注快照
 */
function createSnapshot(task, mode, duration, now) {
  const m = mode || task.mode || 'countdown';
  const minutes = duration || task.duration || 25;
  return {
    taskId: task.id,
    taskName: task.name,
    mode: m,
    plannedSec: m === 'countdown' ? Math.round(minutes * 60) : 0,
    startAt: now,
    pausedMs: 0,
    pauseStart: 0,
    state: 'running'
  };
}

/**
 * 把毫秒格式化为 HH:MM:SS 或 MM:SS
 */
function formatClock(ms, showHour) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = n => (n < 10 ? '0' : '') + n;
  return (showHour || h > 0 ? pad(h) + ':' : '') + pad(m) + ':' + pad(s);
}

/** 毫秒 -> 秒（向下取整） */
function toSec(ms) { return Math.max(0, Math.floor(ms / 1000)); }

/** YYYY-MM-DD（本地时区） */
function dateKey(ts) {
  const d = new Date(ts);
  const pad = n => (n < 10 ? '0' : '') + n;
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

/**
 * 由快照生成一条专注记录（落库用）
 * @param {object} snap 快照
 * @param {number} endAt 结束时间戳
 * @param {'completed'|'abandoned'} status 状态
 */
function buildSession(snap, endAt, status) {
  const durationSec = toSec(elapsedMs(snap, endAt));
  return {
    id: 's_' + (snap.startAt || endAt) + '_' + Math.random().toString(36).slice(2, 8),
    taskId: snap.taskId,
    taskName: snap.taskName,
    mode: snap.mode,
    startAt: snap.startAt,
    endAt: endAt,
    durationSec: durationSec,
    plannedSec: snap.plannedSec || 0,
    status: status,
    date: dateKey(snap.startAt)
  };
}

module.exports = {
  elapsedMs, remainingMs, isTimeUp, pause, resume,
  createSnapshot, formatClock, toSec, dateKey, buildSession
};
