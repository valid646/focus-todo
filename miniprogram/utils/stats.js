/**
 * 数据聚合（纯函数，可 node 单测）
 * 所有统计只针对 status==='completed' 的记录计专注时长；放弃记录单独计数。
 * 时间桶单位统一为「分钟」。
 */

/** 毫秒转成分钟（四舍五入，保留 1 位小数以便展示） */
function toMin(sec) { return Math.round((sec || 0) / 60 * 10) / 10; }

/** 已完成记录 */
function completed(sessions) {
  return (sessions || []).filter(s => s && s.status === 'completed');
}

/** 单日统计：{durationMin, count, abandonCount} */
function dayStat(sessions, date) {
  const day = (sessions || []).filter(s => s && s.date === date);
  const done = day.filter(s => s.status === 'completed');
  return {
    durationMin: toMin(done.reduce((a, s) => a + (s.durationSec || 0), 0)),
    count: done.length,
    abandonCount: day.filter(s => s.status === 'abandoned').length
  };
}

/** 汇总卡：累计专注次数 / 总时长 / 日均（总分钟÷去重天数） */
function summary(sessions) {
  const done = completed(sessions);
  const days = {};
  done.forEach(s => { if (s.date) days[s.date] = 1; });
  const uniqueDays = Object.keys(days).length;
  const totalSec = done.reduce((a, s) => a + (s.durationSec || 0), 0);
  const totalMin = toMin(totalSec);
  return {
    count: done.length,
    totalSec: totalSec,
    totalMin: totalMin,
    uniqueDays: uniqueDays,
    avgDailyMin: uniqueDays ? Math.round(totalMin / uniqueDays) : 0
  };
}

function pad(n) { return (n < 10 ? '0' : '') + n; }
function dateKey(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function parseDate(str) {
  const p = String(str).split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]);
}
function diffDays(a, b) {
  return Math.round((parseDate(b) - parseDate(a)) / 86400000);
}
function addDays(str, n) {
  const d = parseDate(str);
  d.setDate(d.getDate() + n);
  return dateKey(d.getTime());
}
/** 周一为首：返回某日期所在周的周一日期字符串 */
function mondayOf(date) {
  const d = parseDate(date);
  const wd = (d.getDay() + 6) % 7; // 周一=0 ... 周日=6
  d.setDate(d.getDate() - wd);
  return dateKey(d.getTime());
}

/** 生成 key 列表的辅助：给每个 label 初始化 value=0，再累加 */
function bucketize(labels, sessions, keyFn) {
  const map = {};
  labels.forEach(l => { map[l] = 0; });
  sessions.forEach(s => {
    const key = keyFn(s);
    if (key !== null && key !== undefined && Object.prototype.hasOwnProperty.call(map, key)) {
      map[key] += (s.durationSec || 0);
    }
  });
  return labels.map(label => ({ label: label, value: toMin(map[label]) }));
}

/** 日：某天按 24 小时桶 */
function byDay(sessions, date) {
  const labels = [];
  for (let h = 0; h < 24; h++) labels.push(pad(h) + ':00');
  return bucketize(labels, completed(sessions).filter(s => s.date === date), s => pad(new Date(s.startAt).getHours()) + ':00');
}

/** 周：周一为首 7 桶 */
function byWeek(sessions, date) {
  const labels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const mon = mondayOf(date);
  const done = completed(sessions).filter(s => {
    const day = s.date;
    return day >= mon && day <= addDays(mon, 6);
  });
  return bucketize(labels, done, s => {
    const wd = (new Date(s.startAt).getDay() + 6) % 7;
    return labels[wd];
  });
}

/** 月：当月每天一点 */
function byMonth(sessions, year, month) {
  const labels = [];
  const days = new Date(year, month, 0).getDate();
  for (let d = 1; d <= days; d++) labels.push(String(d));
  const prefix = year + '-' + pad(month) + '-';
  return bucketize(labels, completed(sessions).filter(s => s.date && s.date.indexOf(prefix) === 0), s => String(+s.date.slice(8)));
}

/** 年：12 月各求和 */
function byYear(sessions, year) {
  const labels = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];
  const prefix = year + '-';
  return bucketize(labels, completed(sessions).filter(s => s.date && s.date.indexOf(prefix) === 0), s => (+s.date.slice(5, 7)) + '月');
}

/** 自选：跨度≤31 按天，>31 按周（周一为首） */
function byCustom(sessions, start, end) {
  const span = diffDays(start, end) + 1;
  const done = completed(sessions).filter(s => s.date >= start && s.date <= end);
  if (span <= 31) {
    const labels = [];
    for (let i = 0; i < span; i++) labels.push(addDays(start, i));
    return bucketize(labels, done, s => s.date);
  }
  // 按周：以周一为桶 key
  const monStart = mondayOf(start);
  const monEnd = mondayOf(end);
  const labels = [];
  let cur = monStart;
  let guard = 0;
  while (cur <= monEnd && guard < 400) { labels.push(cur); cur = addDays(cur, 7); guard++; }
  return bucketize(labels, done, s => mondayOf(s.date));
}

/** 本月专注时段分布（柱状图）：0-5/6-8/9-11/12-14/15-17/18-20/21-23 */
const HOUR_SEGMENTS = [
  { label: '0-5点', min: 0, max: 5 },
  { label: '6-8点', min: 6, max: 8 },
  { label: '9-11点', min: 9, max: 11 },
  { label: '12-14点', min: 12, max: 14 },
  { label: '15-17点', min: 15, max: 17 },
  { label: '18-20点', min: 18, max: 20 },
  { label: '21-23点', min: 21, max: 23 }
];
function hourDistribution(sessions, year, month) {
  const prefix = year + '-' + pad(month) + '-';
  const done = completed(sessions).filter(s => s.date && s.date.indexOf(prefix) === 0);
  const map = {};
  HOUR_SEGMENTS.forEach(seg => { map[seg.label] = 0; });
  done.forEach(s => {
    const h = new Date(s.startAt).getHours();
    const seg = HOUR_SEGMENTS.find(x => h >= x.min && h <= x.max);
    if (seg) map[seg.label] += (s.durationSec || 0);
  });
  return HOUR_SEGMENTS.map(seg => ({ label: seg.label, value: toMin(map[seg.label]) }));
}

/** 月度数据（曲线图）：当月每日专注分钟 */
function monthlyLine(sessions, year, month) {
  return byMonth(sessions, year, month);
}

/**
 * 本月 24 小时分布（页面柱状图用，label = '00'~'23'，value = 分钟）
 * 新增纯函数，不改动 hourDistribution 等既有聚合逻辑与返回结构。
 */
function hourDistribution24(sessions, year, month) {
  const prefix = year + '-' + pad(month) + '-';
  const done = completed(sessions).filter(s => s.date && s.date.indexOf(prefix) === 0);
  const map = {};
  for (let h = 0; h < 24; h++) map[pad(h)] = 0;
  done.forEach(s => {
    const h = new Date(s.startAt).getHours();
    const key = pad(h);
    if (Object.prototype.hasOwnProperty.call(map, key)) map[key] += (s.durationSec || 0);
  });
  const out = [];
  for (let h = 0; h < 24; h++) {
    const key = pad(h);
    out.push({ label: key, value: toMin(map[key]) });
  }
  return out;
}

/** 专注记录：按 startAt 倒序 */
function records(sessions, limit) {
  const list = (sessions || []).slice().sort((a, b) => (b.startAt || 0) - (a.startAt || 0));
  return limit ? list.slice(0, limit) : list;
}

/**
 * ===== 以下为按任务 / 热力图 / 区间占比等新增纯函数 =====
 * 只新增，不改动上方任何既有函数的签名与返回值。
 * 日期比较统一使用 'YYYY-MM-DD' 字符串比较（与 byCustom 一致）。
 */

/** 单任务汇总：{ count, totalSec, totalMin, abandonCount } */
function taskSummary(sessions, taskId) {
  const list = (sessions || []).filter(s => s && s.taskId === taskId);
  const done = list.filter(s => s.status === 'completed');
  const totalSec = done.reduce((a, s) => a + (s.durationSec || 0), 0);
  return {
    count: done.length,
    totalSec: totalSec,
    totalMin: toMin(totalSec),
    abandonCount: list.filter(s => s.status === 'abandoned').length
  };
}

/** 单任务最近 days 天（截至 endDate 含）每日 completed 时长，按日期升序 */
function taskDaily(sessions, taskId, endDate, days) {
  const n = days > 0 ? days : 0;
  const map = {};
  completed(sessions).forEach(s => {
    if (s.taskId === taskId && s.date) {
      map[s.date] = (map[s.date] || 0) + (s.durationSec || 0);
    }
  });
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(endDate, -i);
    out.push({ date: d, label: d.slice(5), value: toMin(map[d] || 0) });
  }
  return out;
}

/** 周期 -> { start, end }（YYYY-MM-DD） */
function rangeOfPeriod(period, anchor, customStart, customEnd) {
  const p = period || 'day';
  const a = anchor || dateKey(Date.now());
  if (p === 'week') {
    const mon = mondayOf(a);
    return { start: mon, end: addDays(mon, 6) };
  }
  if (p === 'month') {
    const d = parseDate(a);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const last = new Date(y, m, 0).getDate();
    return { start: y + '-' + pad(m) + '-01', end: y + '-' + pad(m) + '-' + pad(last) };
  }
  if (p === 'year') {
    const y = parseDate(a).getFullYear();
    return { start: y + '-01-01', end: y + '-12-31' };
  }
  if (p === 'custom') {
    return { start: customStart || a, end: customEnd || a };
  }
  return { start: a, end: a };
}

/** 区间内各待办占比：{ totalSec, totalMin, list:[{key,name,sec,percent}] }，按 sec 降序 */
function taskShare(sessions, range) {
  const r = range || {};
  const start = r.start || '';
  const end = r.end || '';
  const done = completed(sessions).filter(s => s.date && s.date >= start && s.date <= end);
  const map = {};
  let totalSec = 0;
  done.forEach(s => {
    const key = s.taskId || s.taskName || 'unknown';
    if (!map[key]) map[key] = { key: key, name: s.taskName || key, sec: 0, latest: -1 };
    map[key].sec += (s.durationSec || 0);
    const t = s.startAt || 0;
    if (t >= map[key].latest) {
      map[key].latest = t;
      map[key].name = s.taskName || map[key].name;
    }
    totalSec += (s.durationSec || 0);
  });
  if (!(totalSec > 0)) return { totalSec: 0, totalMin: 0, list: [] };
  const list = Object.keys(map).map(k => {
    const g = map[k];
    return {
      key: g.key,
      name: g.name,
      sec: g.sec,
      percent: Math.round(g.sec / totalSec * 1000) / 10
    };
  }).sort((a, b) => b.sec - a.sec);
  return { totalSec: totalSec, totalMin: toMin(totalSec), list: list };
}

/** 某月热力图：{ days:[{date,day,min}], max, activeDays, totalDays, totalMin, percent } */
function heatmapMonth(sessions, year, month) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const prefix = year + '-' + pad(month) + '-';
  const secMap = {};
  completed(sessions).forEach(s => {
    if (s.date && s.date.indexOf(prefix) === 0) {
      secMap[s.date] = (secMap[s.date] || 0) + (s.durationSec || 0);
    }
  });
  const days = [];
  let max = 0;
  let activeDays = 0;
  let totalSec = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const date = prefix + pad(d);
    const sec = secMap[date] || 0;
    const min = toMin(sec);
    if (min > max) max = min;
    if (min > 0) activeDays++;
    totalSec += sec;
    days.push({ date: date, day: d, min: min });
  }
  const totalDays = days.length;
  return {
    days: days,
    max: max,
    activeDays: activeDays,
    totalDays: totalDays,
    totalMin: toMin(totalSec),
    percent: totalDays ? Math.round(activeDays / totalDays * 100) : 0
  };
}

/** 某年 12 个月汇总：[{ month, label, min, activeDays }] */
function heatmapYear(sessions, year) {
  const out = [];
  for (let m = 1; m <= 12; m++) {
    const hm = heatmapMonth(sessions, year, m);
    out.push({ month: m, label: m + '月', min: hm.totalMin, activeDays: hm.activeDays });
  }
  return out;
}

/** 强度分级 0..4（min<=0 或 max<=0 返回 0） */
function intensity(min, max) {
  if (!(max > 0)) return 0;
  if (!(min > 0)) return 0;
  return Math.min(4, Math.max(1, Math.ceil(min / max * 4)));
}

/** 最近 7 天（截至 endDate 含）总结 */
function weekSummary(sessions, endDate) {
  const end = endDate || dateKey(Date.now());
  const start = addDays(end, -6);
  const done = completed(sessions).filter(s => s.date && s.date >= start && s.date <= end);
  const map = {};
  let totalSec = 0;
  done.forEach(s => {
    map[s.date] = (map[s.date] || 0) + (s.durationSec || 0);
    totalSec += (s.durationSec || 0);
  });
  let activeDays = 0;
  Object.keys(map).forEach(d => { if (toMin(map[d]) > 0) activeDays++; });
  const totalMin = toMin(totalSec);
  let best = { date: '', min: 0 };
  for (let i = 0; i <= 6; i++) {
    const d = addDays(start, i);
    const m = toMin(map[d] || 0);
    if (m > best.min) best = { date: d, min: m };
  }
  return {
    start: start,
    end: end,
    totalMin: totalMin,
    count: done.length,
    activeDays: activeDays,
    avgDailyMin: activeDays ? Math.round(totalMin / activeDays) : 0,
    best: best
  };
}

module.exports = {
  toMin, completed, dayStat, summary, pad,
  dateKey, parseDate, diffDays, addDays, mondayOf,
  byDay, byWeek, byMonth, byYear, byCustom,
  hourDistribution, hourDistribution24, monthlyLine, records, HOUR_SEGMENTS,
  taskSummary, taskDaily, rangeOfPeriod, taskShare,
  heatmapMonth, heatmapYear, intensity, weekSummary
};
