/**
 * 饼图（canvas 2d）
 * - 参考 assets/components/chart 的成熟写法：仅 ready 画一次 + observers 触发重绘，避免双绘制
 * - 物理尺寸 = CSS 尺寸 × pixelRatio；canvas.width/height 赋值后仅 scale 一次，坐标全用 CSS px
 * - clearRect 使用物理尺寸且在判空之前，空数据保持空白不残留上一帧
 * - 颜色取 dataSource[i].color，缺省回退 config.CHART_COLORS
 */
const CONFIG = require('../../../config/index');

Component({
  properties: {
    dataSource: { type: Array, value: [] },   // [{ name, value, percent, color }]
    width: { type: Number, value: 300 },     // CSS px
    height: { type: Number, value: 200 }     // CSS px
  },
  data: {},
  lifetimes: {
    // 仅 ready 绘制一次；wx:if false->true 首次挂载同样会走 ready
    ready() { this.draw(); }
  },
  observers: {
    'dataSource, width, height': function () { this.draw(); }
  },
  methods: {
    draw() {
      try {
        this.createSelectorQuery().select('.pie-canvas').fields({ node: true, size: true }).exec((res) => {
          if (!res || !res[0] || !res[0].node) return;
          const canvas = res[0].node;
          if (!this._ctx || this._canvas !== canvas) {
            this._canvas = canvas;
            this._ctx = canvas.getContext('2d');
          }
          this._render(this._ctx, canvas);
        });
      } catch (e) { /* 环境不支持 canvas 2d，安全跳过，页面已有空态兜底 */ }
    },
    _render(ctx, canvas) {
      const pr = ((wx.getWindowInfo && wx.getWindowInfo().pixelRatio) ||
        (wx.getSystemInfoSync && wx.getSystemInfoSync().pixelRatio) || 2);
      const W = Math.max(1, Math.round(this.data.width * pr));
      const H = Math.max(1, Math.round(this.data.height * pr));
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      // 先清屏：有值 -> 空值切换不残留上一帧
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const src = (this.data.dataSource || []).filter(function (x) {
        return x && typeof x.value === 'number' && isFinite(x.value) && x.value > 0;
      });
      const total = src.reduce(function (a, x) { return a + x.value; }, 0);
      if (!src.length || !(total > 0)) return; // 空数据 / total<=0：保持空白

      // 只 scale 一次，以下坐标全部为 CSS px
      ctx.scale(pr, pr);
      const w = this.data.width;
      const h = this.data.height;
      const cx = w / 2;
      const cy = h / 2;
      const r = Math.max(2, Math.min(w, h) / 2 - 4);
      const palette = CONFIG.CHART_COLORS || [];

      // 单切片画满圆
      if (src.length === 1) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = src[0].color || palette[0] || '#F28B9B';
        ctx.fill();
        return;
      }

      let start = -Math.PI / 2;
      src.forEach(function (it, i) {
        const angle = it.value / total * Math.PI * 2;
        const end = start + angle;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, r, start, end);
        ctx.closePath();
        ctx.fillStyle = it.color || palette[i % palette.length] || '#F28B9B';
        ctx.fill();
        // 切片间 2px 白色描边分隔
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#FFFFFF';
        ctx.stroke();
        start = end;
      });
    }
  }
});
