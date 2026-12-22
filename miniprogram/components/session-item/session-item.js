/**
 * 单条专注记录行
 */
Component({
  properties: {
    session: { type: Object, value: {} }
  },
  data: {
    timeText: '',
    durationText: '',
    statusText: ''
  },
  observers: {
    'session': function (s) {
      if (!s || !s.startAt) return;
      const d = new Date(s.startAt);
      const pad = n => (n < 10 ? '0' : '') + n;
      const timeText = (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
      const min = Math.round((s.durationSec || 0) / 60);
      const durationText = min >= 60
        ? Math.floor(min / 60) + '小时' + (min % 60) + '分'
        : min + '分钟';
      this.setData({
        timeText: timeText,
        durationText: durationText,
        statusText: s.status === 'abandoned' ? '已放弃' : '已完成'
      });
    }
  }
});
