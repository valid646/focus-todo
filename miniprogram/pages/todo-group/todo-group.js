/**
 * Tab2 待办集（任务分组管理 + 按分组筛选任务）
 */
const storage = require('../../utils/storage');
const validate = require('../../utils/validate');

Page({
  data: {
    groups: [],
    tasks: [],
    activeGroup: '__all__',
    filterTasks: [],
    groupNameMap: {},
    // 编辑分组弹层
    showEdit: false,
    editId: '',
    editName: ''
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 1 });
    }
    this.refresh();
  },

  refresh() {
    const groups = storage.getGroups();
    const tasks = storage.getTasks().filter(t => !t.archived)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const groupNameMap = {};
    groups.forEach(g => { groupNameMap[g.id] = g.name; });
    this.setData({ groups: groups, tasks: tasks, groupNameMap: groupNameMap });
    this._applyFilter();
  },

  _applyFilter() {
    const active = this.data.activeGroup;
    const tasks = this.data.tasks;
    const list = active === '__all__' ? tasks : tasks.filter(t => t.group === active);
    list.forEach(t => { t.groupName = t.group ? (this.data.groupNameMap[t.group] || '未分组') : '未分组'; });
    this.setData({ filterTasks: list.slice() });
  },

  onPickGroup(e) {
    this.setData({ activeGroup: e.currentTarget.dataset.id }, () => this._applyFilter());
  },

  onAddGroup() {
    this.setData({ showEdit: true, editId: '', editName: '' });
  },
  onRenameGroup(e) {
    const id = e.currentTarget.dataset.id;
    const g = this.data.groups.find(x => x.id === id);
    this.setData({ showEdit: true, editId: id, editName: g ? g.name : '' });
  },
  onNameInput(e) { this.setData({ editName: e.detail.value }); },
  closeEdit() { this.setData({ showEdit: false }); },
  noop() {},

  saveGroup() {
    // 防重复提交：提交中标志 + 800ms 时间窗
    const now = Date.now();
    if (this._saving || (this._lastSaveAt && now - this._lastSaveAt < 800)) return;
    const err = validate.validateName(this.data.editName, '待办集名称');
    if (err) { wx.showToast({ title: err, icon: 'none' }); return; }
    const name = (this.data.editName || '').trim();
    // 同名检查：新建与编辑均不允许与现有待办集重名
    const groups = storage.getGroups();
    const dup = groups.some(g => g.id !== this.data.editId && g.name === name);
    if (dup) { wx.showToast({ title: '待办集名称已存在', icon: 'none' }); return; }

    this._saving = true;
    this._lastSaveAt = now;
    if (this.data.editId) {
      const g = groups.find(x => x.id === this.data.editId);
      if (g) g.name = name;
    } else {
      groups.push({ id: storage.uid('g'), name: name, createdAt: Date.now() });
    }
    storage.setGroups(groups);
    this._saving = false;
    this.setData({ showEdit: false });
    wx.showToast({ title: '已保存', icon: 'success' });
    this.refresh();
  },

  onDeleteGroup(e) {
    const id = e.currentTarget.dataset.id;
    wx.showModal({
      title: '删除待办集',
      content: '删除后，该集内任务将变为「未分组」，任务与记录不会丢失。',
      success: (res) => {
        if (!res.confirm) return;
        storage.setGroups(storage.getGroups().filter(x => x.id !== id));
        const tasks = storage.getTasks();
        tasks.forEach(t => { if (t.group === id) t.group = ''; });
        storage.setTasks(tasks);
        if (this.data.activeGroup === id) this.setData({ activeGroup: '__all__' });
        wx.showToast({ title: '已删除', icon: 'success' });
        this.refresh();
      }
    });
  },

  onStartTask(e) {
    wx.navigateTo({ url: '/pages/focus/focus?taskId=' + e.currentTarget.dataset.id });
  },

  onShareAppMessage() { return { title: '专注 · 待办集', path: '/pages/todo/todo' }; }
});
