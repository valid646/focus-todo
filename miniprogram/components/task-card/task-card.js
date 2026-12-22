/**
 * 渐变任务卡片：任务名 / 计时方式 / 开始按钮
 * 开始 -> triggerEvent('start', {id}); 点卡片主体 -> triggerEvent('open', {id}); 长按 -> triggerEvent('manage', {id})
 */
const CONFIG = require('../../config/index');

Component({
  properties: {
    task: { type: Object, value: {} }
  },
  data: {
    bg: '',
    modeText: '',
    durationText: ''
  },
  observers: {
    'task': function (task) {
      if (!task || !task.id) return;
      const g = CONFIG.GRADIENTS[task.gradient] || CONFIG.GRADIENTS.ocean;
      const bg = 'linear-gradient(135deg, ' + g.colors[0] + ', ' + g.colors[1] + ')';
      const modeText = task.mode === 'countup' ? '正计时' : '倒计时';
      const durationText = task.mode === 'countup' ? '正计时' : (task.duration + ' 分钟');
      this.setData({ bg: bg, modeText: modeText, durationText: durationText });
    }
  },
  methods: {
    onStart() { this.triggerEvent('start', { id: this.properties.task.id }); },
    onOpen() { this.triggerEvent('open', { id: this.properties.task.id }); },
    onLongPress() { this.triggerEvent('manage', { id: this.properties.task.id }); }
  }
});
