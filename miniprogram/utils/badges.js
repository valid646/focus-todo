/**
 * 成就徽章判定（纯函数，可 node 单测）
 * 每次专注落库后调用 evaluate()，对未解锁徽章按规则判定，命中则写入 unlockedAt。
 * 规则声明在 config/index.js 的 BADGE_RULES。
 */
const CONFIG = require('../config/index');
const stats = require('./stats');

/** 由 sessions 聚合出徽章判定上下文 */
function buildContext(sessions, tasks, groups) {
  const done = stats.completed(sessions);
  const uniqueDays = {};
  done.forEach(s => { if (s.date) uniqueDays[s.date] = 1; });
  const dayList = Object.keys(uniqueDays).sort();
  const totalSec = done.reduce((a, s) => a + (s.durationSec || 0), 0);

  // 连续天数：以去重日期序列按天递进计算最长连续段
  let maxStreak = 0;
  if (dayList.length) {
    let cur = 1;
    maxStreak = 1;
    for (let i = 1; i < dayList.length; i++) {
      if (stats.diffDays(dayList[i - 1], dayList[i]) === 1) cur += 1;
      else cur = 1;
      if (cur > maxStreak) maxStreak = cur;
    }
  }

  // 早起鸟 / 夜猫子：按完成记录 startAt 小时判定
  let earlyBirdCount = 0;
  let nightOwlCount = 0;
  done.forEach(s => {
    const h = new Date(s.startAt).getHours();
    if (h >= 6 && h < 8) earlyBirdCount += 1;
    if (h >= 22 || h < 5) nightOwlCount += 1;
  });

  // 专注模范：完成一次计划时长恰好 25 分钟且无放弃记录
  const hasPerfect25 = done.some(s => s.plannedSec === 25 * 60) &&
    !(sessions || []).some(s => s.status === 'abandoned');

  // 分类达人：完成记录涉及的 taskId 归属到 >=3 个不同待办集
  const groupIds = {};
  const groupMap = {};
  (groups || []).forEach(g => { groupMap[g.id] = g.id; });
  const taskToGroup = {};
  (tasks || []).forEach(t => { taskToGroup[t.id] = t.group; });
  done.forEach(s => {
    const gid = taskToGroup[s.taskId];
    if (gid && groupMap[gid]) groupIds[gid] = 1;
  });

  return {
    completedCount: done.length,
    uniqueDays: dayList.length,
    totalSec: totalSec,
    maxStreak: maxStreak,
    earlyBirdCount: earlyBirdCount,
    nightOwlCount: nightOwlCount,
    perfect25: hasPerfect25,
    groupUsedCount: Object.keys(groupIds).length
  };
}

/**
 * 判定徽章
 * @param {Array} sessions 全部专注记录
 * @param {Array} badges 现有徽章槽位 [{id,name,desc,icon,unlockedAt}]
 * @param {Array} tasks 任务列表（分类达人判定用）
 * @param {Array} groups 待办集列表
 * @param {number} now 当前时间戳，默认 Date.now()
 * @returns {{badges:Array, unlocked:Array, context:object}}
 */
function evaluate(sessions, badges, tasks, groups, now) {
  const ts = now || Date.now();
  const ctx = buildContext(sessions, tasks || [], groups);
  const slotMap = {};
  (badges || []).forEach(b => { slotMap[b.id] = b; });
  const unlocked = [];

  const result = CONFIG.BADGE_RULES.map(rule => {
    const existing = slotMap[rule.id];
    const slot = existing ? Object.assign({}, existing) : {
      id: rule.id, name: rule.name, desc: rule.desc, icon: rule.icon, unlockedAt: null
    };
    if (!slot.unlockedAt && rule.check(ctx)) {
      slot.unlockedAt = ts;
      unlocked.push(Object.assign({}, slot));
    }
    // 名称/图标/描述以规则表为准，避免旧数据陈旧
    slot.name = rule.name; slot.icon = rule.icon; slot.desc = rule.desc;
    return slot;
  });

  return { badges: result, unlocked: unlocked, context: ctx };
}

module.exports = { evaluate, buildContext };
