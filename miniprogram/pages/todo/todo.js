/**
 * Tab1 待办任务列表（首页）
 */
const storage = require('../../utils/storage');
const stats = require('../../utils/stats');
const validate = require('../../utils/validate');
const CONFIG = require('../../config/index');
const app = getApp();

/** 分钟 -> 中文时长文案：不足 1 小时只显示分钟 */
function fmtDuration(min) {
  const m = Math.round(min || 0);
  if (m < 60) return m + '分钟';
  return Math.floor(m / 60) + '小时' + (m % 60) + '分钟';
}

/** 均匀抽稀，首末必显示，最多 max 个 */
function thinIdx(n, max) {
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

Page({
  data: {
    tasks: [],
    groups: [],
    groupNameMap: {},
    groupNames: ['未分组（默认）'],
    // 新建/编辑任务弹层（共用表单）
    showAdd: false,
    editingId: '',
    formName: '',
    formMode: 'countdown',
    formDuration: 25,
    formGroup: '',
    formGradient: 'ocean',
    durationOptions: CONFIG.DURATION_OPTIONS,
    gradientList: [],
    // 历史弹层
    showHistory: false,
    historyList: [],
    // 待办操作面板
    showPanel: false,
    panelTask: {},
    panelBg: '',
    panelSubtitle: '',
    panelHeat: [],
    panelStats: { count: 0, totalMin: 0, durationText: '0分钟', abandonCount: 0 },
    panelCanUp: false,
    panelCanDown: false,
    // 任务专注历史
    showTaskHistory: false,
    taskHistoryList: [],
    // 任务数据统计（最近 14 天）
    showTaskChart: false,
    taskChartBars: [],
    taskChartHasData: false,
    taskChartSummary: { count: 0, durationText: '0分钟', avgDaily: 0 },
    // 长按管理
    manageId: '',
    // 冷启动恢复提示
    notice: null
  },

  onLoad() {
    const gradientList = Object.keys(CONFIG.GRADIENTS).map(key => ({
      key: key,
      name: CONFIG.GRADIENTS[key].name,
      bg: 'linear-gradient(135deg, ' + CONFIG.GRADIENTS[key].colors[0] + ', ' + CONFIG.GRADIENTS[key].colors[1] + ')'
    }));
    this.setData({ gradientList: gradientList, formDuration: CONFIG.DEFAULT_SETTINGS.defaultDuration, formMode: CONFIG.DEFAULT_SETTINGS.defaultMode });
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 });
    }
    this.refreshTasks();
    // 冷启动恢复提示
    if (app.globalData && app.globalData.recoveryNotice) {
      this.setData({ notice: app.globalData.recoveryNotice });
      app.globalData.recoveryNotice = null;
    }
  },

  refreshTasks() {
    const tasks = storage.getTasks().filter(t => !t.archived)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const groups = storage.getGroups();
    const groupNameMap = {};
    groups.forEach(g => { groupNameMap[g.id] = g.name; });
    tasks.forEach(t => { t.groupName = t.group ? (groupNameMap[t.group] || '未分组') : ''; });
    const groupNames = ['未分组（默认）'].concat(groups.map(g => g.name));
    this.setData({ tasks: tasks, groups: groups, groupNameMap: groupNameMap, groupNames: groupNames });
  },

  noop() {},

  /** 同一时刻只允许一个弹层：先关掉其它弹层，再合并打开目标弹层（单次 setData 合批） */
  _noOther(extra) {
    const base = {
      showPanel: false,
      showAdd: false,
      showHistory: false,
      showTaskHistory: false,
      showTaskChart: false
    };
    return Object.assign(base, extra || {});
  },

  // ---------- 顶部按钮 ----------
  onHistory() {
    const recent = stats.records(storage.getSessions(), 30);
    this.setData(this._noOther({ historyList: recent, showHistory: true }));
  },
  closeHistory() { this.setData({ showHistory: false }); },

  onAdd() {
    this.setData(this._noOther({
      showAdd: true,
      editingId: '',
      formName: '',
      formMode: CONFIG.DEFAULT_SETTINGS.defaultMode,
      formDuration: CONFIG.DEFAULT_SETTINGS.defaultDuration,
      formGroup: '',
      formGradient: 'ocean'
    }));
  },
  closeAdd() { this.setData({ showAdd: false, editingId: '' }); },

  onMore() {
    wx.showActionSheet({
      itemList: ['管理待办集', '查看数据统计', '关于与设置'],
      success: (res) => {
        if (res.tapIndex === 0) wx.switchTab({ url: '/pages/todo-group/todo-group' });
        else if (res.tapIndex === 1) wx.switchTab({ url: '/pages/stats/stats' });
        else if (res.tapIndex === 2) wx.switchTab({ url: '/pages/mine/mine' });
      },
      fail: () => {}
    });
  },

  // ---------- 新建 / 编辑任务表单 ----------
  onNameInput(e) { this.setData({ formName: e.detail.value }); },
  onPickMode(e) { this.setData({ formMode: e.currentTarget.dataset.mode }); },
  onPickDuration(e) { this.setData({ formDuration: Number(e.currentTarget.dataset.value) }); },
  onPickGradient(e) { this.setData({ formGradient: e.currentTarget.dataset.key }); },
  onPickGroup(e) {
    const groups = this.data.groups;
    const idx = Number(e.detail.value);
    this.setData({ formGroup: idx === 0 ? '' : groups[idx - 1].id });
  },

  saveTask() {
    // 防重复提交：提交中标志 + 800ms 时间窗，连点不会生成重复任务
    const now = Date.now();
    if (this._saving || (this._lastSaveAt && now - this._lastSaveAt < 800)) return;
    const err = validate.validateName(this.data.formName, '任务名');
    if (err) { wx.showToast({ title: err, icon: 'none' }); return; }
    const name = (this.data.formName || '').trim();
    const wasEdit = !!this.data.editingId;

    this._saving = true;
    this._lastSaveAt = now;
    const tasks = storage.getTasks();
    if (wasEdit) {
      // 编辑：按 id 原地更新，保持 id / createdAt / sortOrder / archived 不变
      const t = tasks.find(x => x.id === this.data.editingId);
      if (t) {
        t.name = name;
        t.mode = this.data.formMode;
        t.duration = this.data.formDuration;
        t.group = this.data.formGroup;
        t.gradient = this.data.formGradient;
      }
      // 编辑只影响之后新开始的专注，进行中的快照 focus_running 不改
    } else {
      const task = {
        id: storage.uid('t'),
        name: name,
        mode: this.data.formMode,
        duration: this.data.formDuration,
        group: this.data.formGroup,
        gradient: this.data.formGradient,
        archived: false,
        sortOrder: tasks.length,
        createdAt: Date.now()
      };
      tasks.push(task);
    }
    storage.setTasks(tasks);
    this._saving = false;
    this.setData({ showAdd: false, showPanel: false, editingId: '' });
    wx.showToast({ title: wasEdit ? '已保存' : '已创建', icon: 'success' });
    this.refreshTasks();
  },

  // ---------- 任务卡片事件 ----------
  onStart(e) {
    const id = e.detail.id;
    wx.navigateTo({ url: '/pages/focus/focus?taskId=' + id });
  },
  onOpenTask(e) {
    this._openPanel(e.detail.id);
  },
  onManage(e) {
    // 原 showActionSheet 替换为同一操作面板
    this._openPanel(e.detail.id);
  },

  /** 打开任务操作面板：头部渐变 + 操作行 + 周热力图 + 累计数据 */
  _openPanel(id) {
    const tasks = this.data.tasks;
    const idx = tasks.findIndex(t => t.id === id);
    if (idx < 0) return;
    const task = tasks[idx];
    const sessions = storage.getSessions();
    const today = stats.dateKey(Date.now());
    const daily = stats.taskDaily(sessions, id, today, 7);
    const maxVal = Math.max.apply(null, daily.map(d => d.value).concat([0]));
    const wdNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const heat = daily.map(d => ({
      date: d.date,
      label: wdNames[stats.parseDate(d.date).getDay()],
      min: d.value,
      level: stats.intensity(d.value, maxVal)
    }));
    const sum = stats.taskSummary(sessions, id);
    const g = CONFIG.GRADIENTS[task.gradient] || CONFIG.GRADIENTS.ocean;
    const bg = 'linear-gradient(135deg, ' + g.colors[0] + ', ' + g.colors[1] + ')';
    const subtitle = task.mode === 'countup' ? '正计时' : ('倒计时 · ' + task.duration + ' 分钟');

    this.setData(this._noOther({
      showPanel: true,
      panelTask: task,
      panelBg: bg,
      panelSubtitle: subtitle,
      panelHeat: heat,
      panelStats: {
        count: sum.count,
        totalMin: sum.totalMin,
        durationText: fmtDuration(sum.totalMin),
        abandonCount: sum.abandonCount
      },
      panelCanUp: idx > 0,
      panelCanDown: idx < tasks.length - 1
    }));
  },
  closePanel() { this.setData({ showPanel: false }); },

  /** 面板：上移 / 下移（交换 sortOrder 后按可见顺序重排重归一） */
  _movePanel(dir) {
    const id = this.data.panelTask && this.data.panelTask.id;
    if (!id) return;
    const tasks = storage.getTasks();
    const visible = tasks.filter(t => !t.archived)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const idx = visible.findIndex(t => t.id === id);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0) { wx.showToast({ title: '已经是第一个', icon: 'none' }); return; }
    if (target >= visible.length) { wx.showToast({ title: '已经是最后一个', icon: 'none' }); return; }

    const a = visible[idx];
    const b = visible[target];
    const tmp = a.sortOrder;
    a.sortOrder = b.sortOrder;
    b.sortOrder = tmp;
    visible.sort((x, y) => (x.sortOrder || 0) - (y.sortOrder || 0));
    visible.forEach((t, i) => { t.sortOrder = i; });
    // 归档任务排到可见任务之后，避免 sortOrder 冲突
    const archived = tasks.filter(t => t.archived);
    archived.forEach((t, i) => { t.sortOrder = visible.length + i; });
    storage.setTasks(tasks);
    this.refreshTasks();
    this._openPanel(id);
  },
  onPanelUp() { this._movePanel(-1); },
  onPanelDown() { this._movePanel(1); },

  /** 面板：编辑（关面板后打开共用表单弹层并预填） */
  onPanelEdit() {
    const t = this.data.panelTask;
    if (!t || !t.id) return;
    this.setData(this._noOther({
      showAdd: true,
      editingId: t.id,
      formName: t.name,
      formMode: t.mode || 'countdown',
      formDuration: t.duration || 25,
      formGroup: t.group || '',
      formGradient: t.gradient || 'ocean'
    }));
  },

  /** 面板：删除（二次确认，说明专注记录仍保留在统计里） */
  onPanelDelete() {
    const id = this.data.panelTask && this.data.panelTask.id;
    if (!id) return;
    wx.showModal({
      title: '删除任务',
      content: '删除后该任务的专注记录仍会保留在统计里，确定删除？',
      success: (res) => {
        if (!res.confirm) return;
        // 正在专注中的任务禁止删除，避免 focus_running 留下悬空快照
        const snap = storage.getRunning();
        if (snap && snap.taskId === id) {
          wx.showToast({ title: '该任务正在专注中，请先结束或放弃本次专注', icon: 'none' });
          return;
        }
        storage.setTasks(storage.getTasks().filter(x => x.id !== id));
        this.setData({ showPanel: false });
        wx.showToast({ title: '已删除', icon: 'success' });
        this.refreshTasks();
      }
    });
  },

  /** 面板：专注历史记录（该任务全部记录倒序，最多 50 条） */
  onPanelHistory() {
    const id = this.data.panelTask && this.data.panelTask.id;
    if (!id) return;
    const list = storage.getSessions()
      .filter(s => s && s.taskId === id)
      .sort((a, b) => (b.startAt || 0) - (a.startAt || 0))
      .slice(0, 50);
    this.setData(this._noOther({ showTaskHistory: true, taskHistoryList: list }));
  },
  closeTaskHistory() { this.setData({ showTaskHistory: false }); },

  /** 面板：数据统计（该任务最近 14 天每日时长纯 WXML 柱状 + 汇总） */
  onPanelChart() {
    const id = this.data.panelTask && this.data.panelTask.id;
    if (!id) return;
    const sessions = storage.getSessions();
    const today = stats.dateKey(Date.now());
    const daily = stats.taskDaily(sessions, id, today, 14);
    const maxVal = Math.max.apply(null, daily.map(d => d.value).concat([0]));
    const labelIdx = thinIdx(daily.length, 5);
    const bars = daily.map((d, i) => {
      const h = d.value > 0 ? Math.max(8, Math.round(d.value / (maxVal || 1) * 140)) : 6;
      return {
        date: d.date,
        label: d.label,
        value: d.value,
        h: h,
        style: 'height:' + h + 'rpx;',
        zero: d.value === 0,
        showLabel: labelIdx.indexOf(i) >= 0
      };
    });
    const start = daily.length ? daily[0].date : today;
    const done = stats.completed(sessions)
      .filter(s => s.taskId === id && s.date >= start && s.date <= today);
    const totalSec = done.reduce((a, s) => a + (s.durationSec || 0), 0);
    const totalMin = stats.toMin(totalSec);
    const dayMap = {};
    done.forEach(s => { if ((s.durationSec || 0) > 0) dayMap[s.date] = 1; });
    const activeDays = Object.keys(dayMap).length;
    this.setData(this._noOther({
      showTaskChart: true,
      taskChartBars: bars,
      taskChartHasData: totalSec > 0,
      taskChartSummary: {
        count: done.length,
        durationText: fmtDuration(totalMin),
        avgDaily: activeDays ? Math.round(totalMin / activeDays) : 0
      }
    }));
  },
  closeTaskChart() { this.setData({ showTaskChart: false }); },

  archiveTask(id) {
    const tasks = storage.getTasks();
    const t = tasks.find(x => x.id === id);
    if (t) t.archived = true;
    storage.setTasks(tasks);
    wx.showToast({ title: '已归档', icon: 'success' });
    this.refreshTasks();
  },
  deleteTask(id) {
    wx.showModal({
      title: '删除任务',
      content: '删除后该任务的专注记录仍会保留在统计里，确定删除？',
      success: (res) => {
        if (!res.confirm) return;
        // 正在专注中的任务禁止删除，避免 focus_running 留下悬空快照
        const snap = storage.getRunning();
        if (snap && snap.taskId === id) {
          wx.showToast({ title: '该任务正在专注中，请先结束或放弃本次专注', icon: 'none' });
          return;
        }
        storage.setTasks(storage.getTasks().filter(x => x.id !== id));
        wx.showToast({ title: '已删除', icon: 'success' });
        this.refreshTasks();
      }
    });
  },

  // ---------- 冷启动提示 ----------
  closeNotice() { this.setData({ notice: null }); },
  goNoticeFocus() {
    const snap = storage.getRunning();
    this.setData({ notice: null });
    if (snap && snap.taskId) wx.navigateTo({ url: '/pages/focus/focus?taskId=' + snap.taskId });
  },
  abandonNotice() {
    const snap = storage.getRunning();
    if (snap) {
      const record = require('../../utils/record');
      record.commit(snap, 'abandoned', Date.now());
    }
    this.setData({ notice: null });
    wx.showToast({ title: '已放弃上次专注', icon: 'none' });
  },

  onShareAppMessage() { return { title: '专注 · 每一次专注都算数', path: '/pages/todo/todo' }; }
});
