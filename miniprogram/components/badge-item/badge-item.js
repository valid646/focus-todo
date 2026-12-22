/**
 * 徽章卡片：锁定 / 解锁态
 */
Component({
  properties: {
    badge: { type: Object, value: {} }
  },
  data: {
    unlocked: false,
    unlockedText: ''
  },
  observers: {
    'badge': function (badge) {
      if (!badge) return;
      const unlocked = !!badge.unlockedAt;
      let unlockedText = '';
      if (unlocked) {
        const d = new Date(badge.unlockedAt);
        const pad = n => (n < 10 ? '0' : '') + n;
        unlockedText = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' 解锁';
      }
      this.setData({ unlocked: unlocked, unlockedText: unlockedText });
    }
  }
});
