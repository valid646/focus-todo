/**
 * 纯函数逻辑自测（node scripts/logic-test.js）
 * 覆盖：计时引擎 timer、数据聚合 stats、徽章判定 badges。
 * 说明：utils/storage.js 在无 wx 环境自动用内存 Map，故本脚本可直接 require utils。
 */
const assert = require('assert');
const timer = require('../utils/timer');
const stats = require('../utils/stats');
const badges = require('../utils/badges');

let pass = 0;
function ok(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; }
}

const T = (y, m, d, h, mi) => new Date(y, m - 1, d, h || 0, mi || 0, 0).getTime();

// ===================== 计时引擎 =====================
console.log('\n[计时引擎 timer]');
ok('elapsedMs 基础差值', () => {
  const snap = { startAt: 1000, pausedMs: 0, pauseStart: 0, state: 'running' };
  assert.strictEqual(timer.elapsedMs(snap, 61000), 60000);
});
ok('elapsedMs 暂停态扣除暂停区间', () => {
  const snap = { startAt: 0, pausedMs: 0, pauseStart: 20000, state: 'paused' };
  // 20000ms 时刻暂停，暂停态 elapsed 固定为 20000；now=50000 时扣除 (50000-20000)
  assert.strictEqual(timer.elapsedMs(snap, 50000), 20000);
});
ok('pause -> resume 累计 pausedMs 正确', () => {
  let snap = { startAt: 0, pausedMs: 0, pauseStart: 0, state: 'running', mode: 'countdown', plannedSec: 1500 };
  snap = timer.pause(snap, 20000);
  assert.strictEqual(snap.state, 'paused');
  snap = timer.resume(snap, 30000);
  assert.strictEqual(snap.pausedMs, 10000);
  assert.strictEqual(snap.state, 'running');
  assert.strictEqual(timer.elapsedMs(snap, 60000), 50000);
});
ok('倒计时到点判定 isTimeUp', () => {
  const snap = { startAt: 0, pausedMs: 0, pauseStart: 0, state: 'running', mode: 'countdown', plannedSec: 1500 };
  assert.strictEqual(timer.isTimeUp(snap, 1500000 - 1), false);
  assert.strictEqual(timer.isTimeUp(snap, 1500000), true);
});
ok('正计时 remainingMs 为 Infinity 且不判到点', () => {
  const snap = { startAt: 0, pausedMs: 0, state: 'running', mode: 'countup', plannedSec: 0 };
  assert.strictEqual(timer.remainingMs(snap, 999999), Infinity);
  assert.strictEqual(timer.isTimeUp(snap, 999999), false);
});
ok('formatClock 格式', () => {
  assert.strictEqual(timer.formatClock(1500000), '25:00');
  assert.strictEqual(timer.formatClock(3661000), '01:01:01');
});
ok('buildSession 记录时长/日期正确', () => {
  const snap = { startAt: T(2026, 12, 21, 10, 0), pausedMs: 0, state: 'running', mode: 'countdown', plannedSec: 1500, taskId: 't1', taskName: '高数' };
  const s = timer.buildSession(snap, snap.startAt + 1500000, 'completed');
  assert.strictEqual(s.durationSec, 1500);
  assert.strictEqual(s.date, '2026-12-21');
  assert.strictEqual(s.status, 'completed');
});

// ===================== 数据聚合 =====================
console.log('\n[数据聚合 stats]');
const sessions = [
  { id: 's1', taskId: 't1', taskName: 'A', mode: 'countdown', startAt: T(2026,12,21,10,0), endAt: T(2026,12,21,10,25), durationSec: 1500, plannedSec: 1500, status: 'completed', date: '2026-12-21' },
  { id: 's2', taskId: 't1', taskName: 'A', mode: 'countdown', startAt: T(2026,12,21,15,0), endAt: T(2026,12,21,15,25), durationSec: 1500, plannedSec: 1500, status: 'completed', date: '2026-12-21' },
  { id: 's3', taskId: 't2', taskName: 'B', mode: 'countup', startAt: T(2026,12,22,20,0), endAt: T(2026,12,22,20,10), durationSec: 600, plannedSec: 0, status: 'abandoned', date: '2026-12-22' },
  { id: 's4', taskId: 't3', taskName: 'C', mode: 'countdown', startAt: T(2026,12,20,9,0), endAt: T(2026,12,20,9,30), durationSec: 1800, plannedSec: 1800, status: 'completed', date: '2026-12-20' },
  { id: 's5', taskId: 't4', taskName: 'D', mode: 'countdown', startAt: T(2026,12,23,7,0), endAt: T(2026,12,23,7,25), durationSec: 1500, plannedSec: 1500, status: 'completed', date: '2026-12-23' }
];

ok('单日统计 dayStat（含放弃次数）', () => {
  const d = stats.dayStat(sessions, '2026-12-21');
  assert.strictEqual(d.count, 2);
  assert.strictEqual(d.durationMin, 50);
  assert.strictEqual(d.abandonCount, 0);
  const d2 = stats.dayStat(sessions, '2026-12-22');
  assert.strictEqual(d2.count, 0);
  assert.strictEqual(d2.abandonCount, 1);
});
ok('汇总 summary（次数/总时长/去重天数/日均）', () => {
  const s = stats.summary(sessions);
  assert.strictEqual(s.count, 4);
  assert.strictEqual(s.totalSec, 6300);
  assert.strictEqual(s.totalMin, 105);
  assert.strictEqual(s.uniqueDays, 3);
  assert.strictEqual(s.avgDailyMin, 35);
});
ok('周一为首 mondayOf', () => {
  assert.strictEqual(stats.mondayOf('2026-12-20'), '2026-12-14'); // 周日归属上周一
  assert.strictEqual(stats.mondayOf('2026-12-21'), '2026-12-21'); // 周一
});
ok('按周聚合 byWeek（周一为首，仅计 completed）', () => {
  const w = stats.byWeek(sessions, '2026-12-21');
  const total = w.reduce((a, x) => a + x.value, 0);
  assert.strictEqual(total, 75); // s1+s2+s5 = 25+25+25，s4属上周、s3放弃不计
});
ok('按月聚合 byMonth', () => {
  const m = stats.byMonth(sessions, 2026, 12);
  const total = m.reduce((a, x) => a + x.value, 0);
  assert.strictEqual(total, 105);
});
ok('按年聚合 byYear', () => {
  const y = stats.byYear(sessions, 2026);
  assert.strictEqual(y.reduce((a, x) => a + x.value, 0), 105);
});
ok('自选跨度≤31按天 byCustom', () => {
  const c = stats.byCustom(sessions, '2026-12-20', '2026-12-23');
  assert.strictEqual(c.length, 4);
  assert.strictEqual(c.reduce((a, x) => a + x.value, 0), 105);
});
ok('自选跨度>31按周 byCustom', () => {
  const c = stats.byCustom(sessions, '2026-11-01', '2026-12-31');
  assert.ok(c.length > 4 && c.length < 20);
  assert.strictEqual(c.reduce((a, x) => a + x.value, 0), 105);
});
ok('本月时段分布 hourDistribution', () => {
  const h = stats.hourDistribution(sessions, 2026, 12);
  const get = label => h.find(x => x.label === label).value;
  assert.strictEqual(get('9-11点'), 55); // s1(25)+s4(30)
  assert.strictEqual(get('15-17点'), 25);
  assert.strictEqual(get('6-8点'), 25); // s5
});
ok('记录倒序 records', () => {
  const r = stats.records(sessions);
  assert.strictEqual(r[0].id, 's5');
  assert.strictEqual(r[r.length - 1].id, 's4');
});

// ===================== 徽章判定 =====================
console.log('\n[徽章判定 badges]');
const tasks = [
  { id: 't1', group: 'g1' }, { id: 't2', group: 'g2' },
  { id: 't3', group: 'g3' }, { id: 't4', group: 'g4' }
];
const groups = [{ id: 'g1' }, { id: 'g2' }, { id: 'g3' }, { id: 'g4' }];
ok('徽章上下文聚合正确', () => {
  const ctx = badges.buildContext(sessions, tasks, groups);
  assert.strictEqual(ctx.completedCount, 4);
  assert.strictEqual(ctx.uniqueDays, 3);
  assert.strictEqual(ctx.totalSec, 6300);
  assert.strictEqual(ctx.earlyBirdCount, 1); // s5 07点完成
  assert.strictEqual(ctx.groupUsedCount, 3); // t1(g1) t3(g3) t4(g4)
});
ok('evaluate 解锁 first_focus / early_bird，不解锁 focus_10', () => {
  const slot = badges.evaluate(sessions, [], tasks, groups, 1700000000000);
  const ids = slot.unlocked.map(b => b.id);
  assert.ok(ids.indexOf('first_focus') >= 0);
  assert.ok(ids.indexOf('early_bird') >= 0);
  assert.ok(ids.indexOf('group_master') >= 0);
  assert.strictEqual(ids.indexOf('focus_10'), -1);
  assert.strictEqual(slot.badges.length, 10);
});
ok('perfect25 因存在放弃记录不解锁', () => {
  const slot = badges.evaluate(sessions, [], tasks, groups, 1700000000000);
  assert.strictEqual(slot.context.perfect25, false);
  assert.strictEqual(slot.unlocked.map(b => b.id).indexOf('perfect_25'), -1);
});
ok('已解锁徽章不重复解锁', () => {
  const first = badges.evaluate(sessions, [], tasks, groups, 1700000000000);
  const second = badges.evaluate(sessions, first.badges, tasks, groups, 1700000000001);
  assert.strictEqual(second.unlocked.length, 0);
});

// ===================== 新增：任务/占比/热力图/总结 =====================
console.log('\n[新增聚合：任务/占比/热力图/周总结]');
ok('taskSummary 单任务汇总（仅 completed 计次与时长）', () => {
  const r = stats.taskSummary(sessions, 't1');
  assert.strictEqual(r.count, 2);
  assert.strictEqual(r.totalSec, 3000);
  assert.strictEqual(r.totalMin, 50);
  assert.strictEqual(r.abandonCount, 0);
});
ok('taskSummary 仅 abandoned 记录：不计次数与时长', () => {
  const r = stats.taskSummary(sessions, 't2');
  assert.strictEqual(r.count, 0);
  assert.strictEqual(r.totalSec, 0);
  assert.strictEqual(r.abandonCount, 1);
});
ok('taskDaily 最近 7 天升序且截至 endDate', () => {
  const arr = stats.taskDaily(sessions, 't1', '2026-12-23', 7);
  assert.strictEqual(arr.length, 7);
  assert.strictEqual(arr[0].date, '2026-12-17');
  assert.strictEqual(arr[6].date, '2026-12-23');
  assert.strictEqual(arr[6].label, '12-23');
  assert.strictEqual(arr[4].date, '2026-12-21');
  assert.strictEqual(arr[4].value, 50);
  assert.strictEqual(arr[6].value, 0);
});
ok('taskDaily 跨年日期连续', () => {
  const arr = stats.taskDaily([], 't1', '2026-01-02', 5);
  assert.strictEqual(arr.length, 5);
  assert.strictEqual(arr[0].date, '2025-12-29');
  assert.strictEqual(arr[4].date, '2026-01-02');
  assert.strictEqual(arr[4].value, 0);
});
ok('rangeOfPeriod day/week', () => {
  const day = stats.rangeOfPeriod('day', '2026-12-21');
  assert.strictEqual(day.start, '2026-12-21');
  assert.strictEqual(day.end, '2026-12-21');
  const week = stats.rangeOfPeriod('week', '2026-12-20');
  assert.strictEqual(week.start, '2026-12-14');
  assert.strictEqual(week.end, '2026-12-20');
});
ok('rangeOfPeriod month/year/custom', () => {
  const month = stats.rangeOfPeriod('month', '2026-02-15');
  assert.strictEqual(month.start, '2026-02-01');
  assert.strictEqual(month.end, '2026-02-28');
  const year = stats.rangeOfPeriod('year', '2026-06-01');
  assert.strictEqual(year.start, '2026-01-01');
  assert.strictEqual(year.end, '2026-12-31');
  const custom = stats.rangeOfPeriod('custom', '2026-12-21', '2026-12-01', '2026-12-10');
  assert.strictEqual(custom.start, '2026-12-01');
  assert.strictEqual(custom.end, '2026-12-10');
});
ok('taskShare 区间占比降序且 percent 之和约等于 100', () => {
  const share = stats.taskShare(sessions, { start: '2026-12-20', end: '2026-12-23' });
  assert.strictEqual(share.totalSec, 6300);
  assert.strictEqual(share.totalMin, 105);
  assert.strictEqual(share.list.length, 3);
  assert.strictEqual(share.list[0].key, 't1');
  assert.strictEqual(share.list[0].sec, 3000);
  assert.strictEqual(share.list[0].percent, 47.6);
  assert.strictEqual(share.list[1].percent, 28.6);
  assert.strictEqual(share.list[2].percent, 23.8);
  const sum = share.list.reduce((a, x) => a + x.percent, 0);
  assert.ok(Math.abs(sum - 100) < 0.11);
});
ok('taskShare 无记录 / 仅 abandoned 时 list 为空', () => {
  const empty = stats.taskShare(sessions, { start: '2026-12-22', end: '2026-12-22' });
  assert.strictEqual(empty.totalSec, 0);
  assert.strictEqual(empty.totalMin, 0);
  assert.strictEqual(empty.list.length, 0);
  const none = stats.taskShare(sessions, { start: '2020-01-01', end: '2020-01-02' });
  assert.strictEqual(none.list.length, 0);
});
ok('taskShare 缺省 taskId 时按 taskName 聚合且取最近一条名称', () => {
  const arr = [
    { taskName: '无名A', status: 'completed', durationSec: 600, date: '2026-12-01', startAt: 100 },
    { taskName: '无名B', status: 'completed', durationSec: 1200, date: '2026-12-01', startAt: 200 }
  ];
  const share = stats.taskShare(arr, { start: '2026-12-01', end: '2026-12-01' });
  assert.strictEqual(share.list.length, 2);
  assert.strictEqual(share.list[0].name, '无名B');
  assert.strictEqual(share.list[0].percent, 66.7);
});
ok('heatmapMonth 月度格子 / max / 活跃天数 / 百分比', () => {
  const hm = stats.heatmapMonth(sessions, 2026, 12);
  assert.strictEqual(hm.days.length, 31);
  assert.strictEqual(hm.totalDays, 31);
  assert.strictEqual(hm.max, 50);
  assert.strictEqual(hm.activeDays, 3);
  assert.strictEqual(hm.totalMin, 105);
  assert.strictEqual(hm.percent, 10);
  const d21 = hm.days.find(d => d.date === '2026-12-21');
  assert.strictEqual(d21.min, 50);
  assert.strictEqual(hm.days.find(d => d.date === '2026-12-01').min, 0);
});
ok('heatmapMonth 空数据不报错', () => {
  const hm = stats.heatmapMonth([], 2026, 11);
  assert.strictEqual(hm.days.length, 30);
  assert.strictEqual(hm.max, 0);
  assert.strictEqual(hm.activeDays, 0);
  assert.strictEqual(hm.percent, 0);
});
ok('heatmapYear 12 个月份与月度汇总一致', () => {
  const hy = stats.heatmapYear(sessions, 2026);
  assert.strictEqual(hy.length, 12);
  assert.strictEqual(hy[0].label, '1月');
  assert.strictEqual(hy[11].label, '12月');
  assert.strictEqual(hy[11].month, 12);
  assert.strictEqual(hy[11].min, 105);
  assert.strictEqual(hy[11].activeDays, 3);
  assert.strictEqual(hy[10].min, 0);
});
ok('intensity 分级 0..4 与边界', () => {
  assert.strictEqual(stats.intensity(0, 50), 0);
  assert.strictEqual(stats.intensity(10, 0), 0);
  assert.strictEqual(stats.intensity(10, 50), 1);
  assert.strictEqual(stats.intensity(25, 50), 2);
  assert.strictEqual(stats.intensity(30, 50), 3);
  assert.strictEqual(stats.intensity(50, 50), 4);
});
ok('weekSummary 最近 7 天聚合与最佳一天', () => {
  const ws = stats.weekSummary(sessions, '2026-12-23');
  assert.strictEqual(ws.start, '2026-12-17');
  assert.strictEqual(ws.end, '2026-12-23');
  assert.strictEqual(ws.totalMin, 105);
  assert.strictEqual(ws.count, 4);
  assert.strictEqual(ws.activeDays, 3);
  assert.strictEqual(ws.avgDailyMin, 35);
  assert.strictEqual(ws.best.date, '2026-12-21');
  assert.strictEqual(ws.best.min, 50);
});
ok('weekSummary 空数据 best 为空且日均 0', () => {
  const ws = stats.weekSummary([], '2026-12-23');
  assert.strictEqual(ws.totalMin, 0);
  assert.strictEqual(ws.count, 0);
  assert.strictEqual(ws.activeDays, 0);
  assert.strictEqual(ws.avgDailyMin, 0);
  assert.strictEqual(ws.best.date, '');
  assert.strictEqual(ws.best.min, 0);
});

// ===================== 网络失败文案分类 =====================
console.log('\n[网络失败文案 classifyNetErr]');
const api = require('../utils/api');
ok('classifyNetErr timeout → 连接超时提示', () => {
  assert.strictEqual(api.classifyNetErr('request:fail timeout'), '连接超时，请确认后端服务已启动且网络可达');
});
ok('classifyNetErr url not in domain list → 合法域名提示', () => {
  assert.strictEqual(
    api.classifyNetErr('request:fail url not in domain list'),
    '域名未在合法域名列表，请在开发者工具勾选『不校验合法域名』（真机需 https 域名）'
  );
});
ok('classifyNetErr 未知/空 errMsg → 回落默认文案不回归', () => {
  assert.strictEqual(api.classifyNetErr('request:fail ssl hand shake error'), api.NETWORK_FAIL_MESSAGE);
  assert.strictEqual(api.classifyNetErr(''), api.NETWORK_FAIL_MESSAGE);
  assert.strictEqual(api.classifyNetErr(undefined), api.NETWORK_FAIL_MESSAGE);
});

console.log('\n========================================');
console.log('逻辑自测通过：' + pass + ' 项断言组');
console.log('========================================');
