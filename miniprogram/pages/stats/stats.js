/**
 * Tab3 数据统计
 * 累计专注 / 今日专注 / 各待办占比 / 专注时长分布（日周月年自选）/ 本月时段柱状 / 月度曲线 / 专注记录
 * 说明：所有 label 抽稀、柱高换算均在页面层完成，utils/stats.js 聚合纯函数保持原返回结构。
 */
const storage = require('../../utils/storage');
const stats = require('../../utils/stats');
const CONFIG = require('../../config/index');

/** 均匀抽稀，首末必显示，最多 max 个 */
function thinIndices(n, max) {
  const out = [];
  if (n <= 0) return out;
  if (n <= max) { for (let i = 0; i < n; i++) out.push(i); return out; }
  const step = (n - 1) / (max - 1);
  for (let i = 0; i < max; i++) {
    const idx = Math.round(i * step);
    if (out.indexOf(idx) < 0) out.push(idx);
  }
  return out;
}

/** 秒 -> 「X小时Y分钟」/「Y分钟」 */
function hourMinText(sec) {
  const min = Math.round((sec || 0) / 60);
  if (min < 60) return min + '分钟';
  return Math.floor(min / 60) + '小时' + (min % 60) + '分钟';
}

/** 秒 -> 图例文案「39小时57分」/「25分钟」 */
function durTextBySec(sec) {
  const min = Math.round((sec || 0) / 60);
  if (min < 60) return min + '分钟';
  return Math.floor(min / 60) + '小时' + (min % 60) + '分';
}

Page({
  data: {
    summary: { count: 0, totalSec: 0, totalMin: 0, uniqueDays: 0, avgDailyMin: 0 },
    today: { durationMin: 0, count: 0, abandonCount: 0 },
    totalHoursText: '0',
    totalMinText: '0',

    // 各待办占比饼图
    pieList: [],
    pieLegend: [],
    pieHasData: false,
    pieRangeText: '',
    pieTotalText: '',
    pieHeight: 200,

    // 分布切换
    period: 'day',              // day | week | month | year | custom
    periods: [
      { key: 'day', label: '日' },
      { key: 'week', label: '周' },
      { key: 'month', label: '月' },
      { key: 'year', label: '年' },
      { key: 'custom', label: '自选' }
    ],
    anchor: '',                 // 当前查看日期 YYYY-MM-DD
    periodTitle: '',
    distData: [],               // [{ label, value, disp, showLabel, h, style, zero }]
    distMax: 1,
    distHasData: false,

    // 自选日历
    showCalendar: false,
    customStart: '',
    customEnd: '',
    calMarks: [],

    // 本月柱状 + 月度曲线
    barBars: [],                // [{ label, value, h, style, zero, showVal }]
    barYTicks: [],
    barXTicks: [],
    barHasData: false,
    lineData: [],
    lineHasData: false,
    chartWidth: 260,
    chartHeight: 200,
    monthTitle: '',
    calYear: 0,
    calMonth: 0,

    // 记录
    records: [],
    showRecords: false,

    // 查看数据菜单 / 热力图 / 一周总结
    showDataMenu: false,
    showHeatmap: false,
    heatYear: 0,
    heatMonth: 0,
    heatMode: 'month',          // month | year
    heatHideMin: false,
    heatSubtitle: '',
    heatCells: [],
    heatMonths: [],
    heatPercentText: '0%',
    showWeekSummary: false,
    wsStart: '',
    wsEnd: '',
    wsTotalText: '0分钟',
    wsCount: 0,
    wsActiveDays: 0,
    wsAvg: 0,
    wsBestDate: '',
    wsBestText: '暂无'
  },

  _sessions: [],

  onLoad() {
    // 按真实 rpx 换算因子计算画布宽度：原魔法下限 220px 在 320/375 屏均偏小，此处消除画布偏小、提升图表可用宽度
    let winWidth = 375;
    try {
      const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      winWidth = info.windowWidth || 375;
    } catch (e) {}
    const ratio = winWidth / 750;
    // 页面左右 24rpx*2 + 卡片左右 32rpx*2 + 8rpx 安全余量
    const chartWidth = Math.max(140, Math.round(winWidth - 120 * ratio));
    this.setData({ chartWidth: chartWidth });
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 2 });
    }
    const today = stats.dateKey(Date.now());
    if (!this.data.anchor) this.setData({ anchor: today });
    this.refresh();
  },

  /** 同一时刻只允许一个弹层（除日历外均为单开） */
  _only(extra) {
    const base = {
      showCalendar: false,
      showDataMenu: false,
      showHeatmap: false,
      showWeekSummary: false
    };
    return Object.assign(base, extra || {});
  },

  refresh() {
    const sessions = storage.getSessions();
    this._sessions = sessions;
    const sum = stats.summary(sessions);
    const today = stats.dayStat(sessions, stats.dateKey(Date.now()));
    const totalHours = Math.floor(sum.totalSec / 3600);
    const totalMin = Math.round((sum.totalSec % 3600) / 60);

    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const bars = this._buildBars(sessions, y, m);
    const lineData = stats.monthlyLine(sessions, y, m);
    const lineHasData = lineData.some(d => d.value > 0);

    this.setData({
      summary: sum,
      today: today,
      totalHoursText: String(totalHours),
      totalMinText: String(totalMin),
      barBars: bars.bars,
      barYTicks: bars.yTicks,
      barXTicks: bars.xTicks,
      barHasData: bars.hasData,
      lineData: lineData,
      lineHasData: lineHasData,
      monthTitle: y + '-' + stats.pad(m),
      records: stats.records(sessions, 50)
    }, () => {
      this._renderPeriod();
    });
  },

  /** 24 小时柱状图：y 轴 30 分钟一档（至少 180），圆角胶囊柱，x 轴稀疏刻度 */
  _buildBars(sessions, y, m) {
    const raw = stats.hourDistribution24(sessions, y, m);
    const maxVal = Math.max.apply(null, raw.map(d => d.value).concat([0]));
    const yStep = 30;
    const yMax = Math.max(180, Math.ceil(maxVal / yStep) * yStep);
    const plotH = 300; // rpx，与 stats.wxss .bar-plot 高度一致

    const nonzero = [];
    raw.forEach((it, i) => { if (it.value > 0) nonzero.push(i); });
    const showAllVal = nonzero.length <= 12;

    const bars = raw.map((it, i) => {
      const h = it.value > 0 ? Math.max(8, Math.round(it.value / yMax * plotH)) : 8;
      const showVal = it.value > 0 && (showAllVal || nonzero.indexOf(i) % 2 === 0 || it.value === maxVal);
      return {
        label: it.label,
        value: it.value,
        h: h,
        style: 'height:' + h + 'rpx;',
        zero: it.value === 0,
        showVal: showVal
      };
    });

    const yTicks = [];
    for (let v = yMax; v >= 0; v -= yStep) yTicks.push(String(v));
    const xTicks = [0, 4, 8, 12, 16, 20].map(hour => ({
      label: hour + '点',
      left: ((hour + 0.5) / 24 * 100).toFixed(2) + '%'
    }));

    return { bars: bars, yTicks: yTicks, xTicks: xTicks, hasData: maxVal > 0 };
  },

  // ---------- 分布切换 ----------
  onPickPeriod(e) {
    const period = e.currentTarget.dataset.key;
    const patch = { period: period };
    if (period === 'custom') {
      const end = this.data.anchor || stats.dateKey(Date.now());
      const start = stats.addDays(end, -6);
      patch.customStart = start;
      patch.customEnd = end;
      patch.calMarks = this._buildMarks();
    }
    this.setData(patch, () => this._renderPeriod());
  },

  onPrev() { this._shiftAnchor(-1); },
  onNext() { this._shiftAnchor(1); },

  _shiftAnchor(dir) {
    const p = this.data.period;
    let anchor = this.data.anchor;
    if (p === 'day') anchor = stats.addDays(anchor, dir);
    else if (p === 'week') anchor = stats.addDays(anchor, dir * 7);
    else if (p === 'month') {
      // 按（年, 月）数值运算并归一到当月 1 日，避免 1-31 加一个月溢出成 3-03 跳过 2 月
      const d = stats.parseDate(anchor);
      const total = d.getFullYear() * 12 + d.getMonth() + dir;
      const ny = Math.floor(total / 12);
      const nm = total - ny * 12 + 1;
      anchor = ny + '-' + stats.pad(nm) + '-01';
    } else if (p === 'year') {
      // 年份翻页同样归一到当年 1 月 1 日，避免 2-29 闰年日期溢出
      const ny = stats.parseDate(anchor).getFullYear() + dir;
      anchor = ny + '-01-01';
    } else if (p === 'custom') {
      const s = stats.addDays(this.data.customStart, dir);
      const e = stats.addDays(this.data.customEnd, dir);
      this.setData({ customStart: s, customEnd: e }, () => this._renderPeriod());
      return;
    }
    this.setData({ anchor: anchor }, () => this._renderPeriod());
  },

  /** 各待办占比：前 5 名 + 「其他」合并，重算 percent，颜色取 CHART_COLORS */
  _buildPie(range) {
    const sessions = this._sessions;
    const share = stats.taskShare(sessions, range);
    const rangeText = range.start + ' ~ ' + range.end;
    if (!share.totalSec || !share.list.length) {
      return {
        pieList: [],
        pieLegend: [],
        pieHasData: false,
        pieRangeText: rangeText,
        pieTotalText: ''
      };
    }
    const top = share.list.slice(0, 5);
    const rest = share.list.slice(5);
    let items = top;
    if (rest.length) {
      const restSec = rest.reduce((a, x) => a + x.sec, 0);
      items = top.concat([{
        key: '__other__',
        name: '其他',
        sec: restSec,
        percent: Math.round(restSec / share.totalSec * 1000) / 10
      }]);
    }
    const colors = CONFIG.CHART_COLORS || [];
    // 任务改名后旧记录 taskName 不会变，扇区/图例名称优先取当前任务名（含已归档），任务已删除再回退记录名
    const nameMap = {};
    storage.getTasks().forEach(t => { if (t && t.id) nameMap[t.id] = t.name; });
    const pieList = items.map((it, i) => ({
      name: (it.key !== '__other__' && nameMap[it.key]) || it.name,
      value: it.sec,
      percent: it.percent,
      color: colors[i % colors.length]
    }));
    const pieLegend = items.map((it, i) => ({
      key: it.key,
      name: (it.key !== '__other__' && nameMap[it.key]) || it.name,
      percentText: it.percent + '%',
      durationText: durTextBySec(it.sec),
      color: colors[i % colors.length]
    }));
    // 日均 = 总分钟 ÷ 区间内有记录（completed 且时长>0）的天数
    const done = stats.completed(sessions).filter(s => s.date && s.date >= range.start && s.date <= range.end);
    const daySet = {};
    done.forEach(s => { if ((s.durationSec || 0) > 0) daySet[s.date] = 1; });
    const days = Object.keys(daySet).length;
    const avg = days ? Math.round(share.totalMin / days) : 0;
    return {
      pieList: pieList,
      pieLegend: pieLegend,
      pieHasData: true,
      pieRangeText: rangeText,
      pieTotalText: '总计：' + hourMinText(share.totalSec) + '　日均：' + avg + '分钟'
    };
  },

  _renderPeriod() {
    const p = this.data.period;
    const sessions = this._sessions;
    const anchor = this.data.anchor;
    let data = [];
    let title = '';
    if (p === 'day') {
      data = stats.byDay(sessions, anchor);
      title = '专注时长分布 ' + anchor;
    } else if (p === 'week') {
      data = stats.byWeek(sessions, anchor);
      title = '专注时长分布 ' + stats.mondayOf(anchor) + ' 起';
    } else if (p === 'month') {
      const d = stats.parseDate(anchor);
      data = stats.byMonth(sessions, d.getFullYear(), d.getMonth() + 1);
      title = '专注时长分布 ' + d.getFullYear() + '-' + stats.pad(d.getMonth() + 1);
    } else if (p === 'year') {
      const y = stats.parseDate(anchor).getFullYear();
      data = stats.byYear(sessions, y);
      title = '专注时长分布 ' + y + ' 年';
    } else if (p === 'custom') {
      data = stats.byCustom(sessions, this.data.customStart, this.data.customEnd);
      title = '专注时长分布 ' + this.data.customStart + ' 至 ' + this.data.customEnd;
    }

    const maxVal = Math.max.apply(null, data.map(d => d.value).concat([1]));
    const hasData = data.some(d => d.value > 0);

    // 标签抽稀：日维度固定 0/4/8/12/16/20 点；其余按桶数均匀抽稀至最多 7 个
    let tickIdx;
    if (p === 'day') {
      tickIdx = [0, 4, 8, 12, 16, 20].filter(i => i < data.length);
    } else {
      tickIdx = thinIndices(data.length, 7);
    }
    if (!tickIdx.length && data.length) tickIdx = [0];
    // 非日维度保证末桶有刻度；日维度严格按 0/4/8/12/16/20 点展示
    if (p !== 'day' && data.length && tickIdx.indexOf(data.length - 1) < 0) {
      tickIdx[tickIdx.length - 1] = data.length - 1;
    }

    const list = data.map((d, i) => {
      let disp = d.label;
      if (p === 'day') {
        disp = parseInt(d.label, 10) + '点';
      } else if (p === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(d.label)) {
        disp = d.label.slice(5); // YYYY-MM-DD -> MM-DD，避免 7 个标签贴边重叠
      }
      const h = d.value > 0 ? Math.max(6, Math.round(d.value / maxVal * 200)) : 4;
      return {
        label: d.label,
        value: d.value,
        disp: disp,
        showLabel: tickIdx.indexOf(i) >= 0,
        h: h,
        style: 'height:' + h + 'rpx;',
        zero: d.value === 0
      };
    });

    // 各待办占比随 period / anchor 同步刷新（同一 setData 合批）
    const range = stats.rangeOfPeriod(p, anchor, this.data.customStart, this.data.customEnd);
    const pie = this._buildPie(range);

    this.setData(Object.assign({
      distData: list,
      distMax: maxVal,
      distHasData: hasData,
      periodTitle: title
    }, pie));
  },

  // ---------- 自选日历 ----------
  onOpenCalendar() {
    this.setData(this._only({ showCalendar: true, calMarks: this._buildMarks() }));
  },
  closeCalendar() { this.setData({ showCalendar: false }); },
  noop() {},
  _buildMarks() {
    const s = {};
    stats.completed(this._sessions).forEach(x => { s[x.date] = 1; });
    return Object.keys(s).map(date => ({ date: date, text: '·', color: '#5B6BF5' }));
  },
  onCalendarChange(e) {
    // 单选：第一次点设为起点，第二次点设为终点（保持 start<=end）
    const date = e.detail.value;
    if (!this.data.customStart || (this.data.customStart && this.data.customEnd && this.data.customStart !== this.data.customEnd)) {
      this.setData({ customStart: date, customEnd: date });
    } else {
      const start = this.data.customStart;
      const s = start <= date ? start : date;
      const en = start <= date ? date : start;
      this.setData({ customStart: s, customEnd: en, showCalendar: false }, () => this._renderPeriod());
    }
  },

  // ---------- 记录列表 ----------
  onToggleRecords() { this.setData({ showRecords: !this.data.showRecords }); },

  // ---------- 查看数据菜单 ----------
  onOpenDataMenu() { this.setData(this._only({ showDataMenu: true })); },
  closeDataMenu() { this.setData({ showDataMenu: false }); },
  onMenuHistory() {
    this.setData({ showDataMenu: false, showRecords: true });
  },
  onMenuHeatmap() {
    const d = stats.parseDate(this.data.anchor || stats.dateKey(Date.now()));
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const base = this._only({
      showDataMenu: false,
      showHeatmap: true,
      heatYear: year,
      heatMonth: month,
      heatMode: 'month',
      heatHideMin: false
    });
    this.setData(Object.assign(base, this._buildHeat(year, month, 'month', false)));
  },
  onMenuWeek() {
    const today = stats.dateKey(Date.now());
    const ws = stats.weekSummary(this._sessions, today);
    const bestText = ws.best.date ? (ws.best.date + ' · ' + hourMinText(ws.best.min * 60)) : '暂无';
    this.setData(this._only({
      showDataMenu: false,
      showWeekSummary: true,
      wsStart: ws.start,
      wsEnd: ws.end,
      wsTotalText: hourMinText(ws.totalMin * 60),
      wsCount: ws.count,
      wsActiveDays: ws.activeDays,
      wsAvg: ws.avgDailyMin,
      wsBestDate: ws.best.date,
      wsBestText: bestText
    }));
  },

  // ---------- 热力图弹层 ----------
  closeHeatmap() { this.setData({ showHeatmap: false }); },
  _heatText(min) {
    if (min >= 60) return (min / 60).toFixed(1) + 'h';
    return Math.round(min) + 'm';
  },
  _buildHeat(year, month, mode, hide) {
    const sessions = this._sessions;
    const isYear = mode === 'year';
    let cells = [];
    let months = [];
    let percent = 0;

    if (isYear) {
      // 年视图只算 12 个月汇总，不构建月格子；年度百分比 = 全年活跃天数 ÷ 全年总天数（闰年 366 / 平年 365）
      const hy = stats.heatmapYear(sessions, year);
      const yMax = Math.max.apply(null, hy.map(x => x.min).concat([0]));
      months = hy.map(x => ({
        key: x.month,
        label: x.label,
        level: stats.intensity(x.min, yMax),
        showText: !hide && x.min > 0,
        text: this._heatText(x.min)
      }));
      let active = 0;
      let total = 0;
      for (let m = 1; m <= 12; m++) {
        total += new Date(year, m, 0).getDate();
        active += hy[m - 1].activeDays;
      }
      percent = total ? Math.round(active / total * 100) : 0;
    } else {
      // 月视图只算当月，不扫全年
      const hm = stats.heatmapMonth(sessions, year, month);
      const firstDay = new Date(year, month - 1, 1).getDay(); // 0=周日，首列为周日
      for (let i = 0; i < firstDay; i++) cells.push({ key: 'b' + i, blank: true });
      hm.days.forEach(d => {
        cells.push({
          key: d.date,
          blank: false,
          day: d.day,
          level: stats.intensity(d.min, hm.max),
          showText: !hide && d.min > 0,
          text: this._heatText(d.min)
        });
      });
      percent = hm.percent;
    }

    return {
      heatCells: cells,
      heatMonths: months,
      heatPercentText: percent + '%',
      heatSubtitle: isYear ? (year + ' 年') : (year + '-' + stats.pad(month))
    };
  },
  onHeatToggleMode() {
    const mode = this.data.heatMode === 'year' ? 'month' : 'year';
    const patch = this._buildHeat(this.data.heatYear, this.data.heatMonth, mode, this.data.heatHideMin);
    this.setData(Object.assign({ heatMode: mode }, patch));
  },
  onHeatToggleHide() {
    const hide = !this.data.heatHideMin;
    const patch = this._buildHeat(this.data.heatYear, this.data.heatMonth, this.data.heatMode, hide);
    this.setData(Object.assign({ heatHideMin: hide }, patch));
  },
  onHeatPrev() { this._shiftHeat(-1); },
  onHeatNext() { this._shiftHeat(1); },
  _shiftHeat(dir) {
    let y = this.data.heatYear;
    let m = this.data.heatMonth;
    if (this.data.heatMode === 'year') {
      y = y + dir;
    } else {
      m = m + dir;
      if (m < 1) { m = 12; y = y - 1; }
      if (m > 12) { m = 1; y = y + 1; }
    }
    const patch = this._buildHeat(y, m, this.data.heatMode, this.data.heatHideMin);
    this.setData(Object.assign({ heatYear: y, heatMonth: m }, patch));
  },

  // ---------- 一周总结弹层 ----------
  closeWeekSummary() { this.setData({ showWeekSummary: false }); }
});
