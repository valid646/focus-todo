/**
 * 自研胶囊底部导航（custom-tab-bar）
 * 每页 onShow: this.getTabBar().setData({ selected: N })
 */
Component({
  data: {
    selected: 0,
    list: [
      { pagePath: '/pages/todo/todo', text: '待办', icon: '☰' },
      { pagePath: '/pages/todo-group/todo-group', text: '待办集', icon: '▤' },
      { pagePath: '/pages/stats/stats', text: '数据统计', icon: '◔' },
      { pagePath: '/pages/mine/mine', text: '我的', icon: '☻' }
    ]
  },
  methods: {
    onTap(e) {
      const { path, index } = e.currentTarget.dataset;
      if (index === this.data.selected) return;
      wx.switchTab({ url: path });
    }
  }
});
