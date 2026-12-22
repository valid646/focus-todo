/**
 * 平滑曲线图（canvas 2d）
 * - 单调三次样条（Fritsch-Carlson）转三次贝塞尔：平滑且不过冲
 * - 面积渐变填充 / 峰值点标注 / y 轴分钟刻度 / x 轴抽稀日期刻度
 * - CSS 尺寸与绘图缓冲区按 pixelRatio 对齐；仅 scale 一次，坐标全部用 CSS px
 * - 空数据由页面显示空态，组件内 clearRect 后直接返回，不残留上一帧
 */
function toRGBA(hex, alpha) {
  const h = String(hex || '#2B3050').replace('#', '');
  const full = h.length === 3 ? h.split('').map(function (c) { return c + c; }).join('') : h;
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
}

/** 单调三次样条 -> 每段三次贝塞尔控制点（y 轴向下，算法对坐标符号不敏感） */
function monotoneControls(pts) {
  const n = pts.length;
  const cps = [];
  if (n < 2) return cps;
  const dx = [], dy = [], sec = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1].x - pts[i].x;
    dy[i] = pts[i + 1].y - pts[i].y;
    sec[i] = dx[i] === 0 ? 0 : dy[i] / dx[i];
  }
  const m = new Array(n);
  m[0] = sec[0];
  m[n - 1] = sec[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (sec[i - 1] * sec[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      m[i] = (w1 + w2) / (w1 / sec[i - 1] + w2 / sec[i]);
    }
  }
  // Fritsch-Carlson 限幅，杜绝过冲尖角
  for (let i = 0; i < n - 1; i++) {
    if (sec[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / sec[i];
    const b = m[i + 1] / sec[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * sec[i];
      m[i + 1] = t * b * sec[i];
    }
  }
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    cps.push({
      x1: pts[i].x + h, y1: pts[i].y + h * m[i],
      x2: pts[i + 1].x - h, y2: pts[i + 1].y - h * m[i + 1]
    });
  }
  return cps;
}

/** 峰值文案：分钟 >= 60 显示「X小时Y分」 */
function fmtPeak(v) {
  v = Math.round(v);
  if (v >= 60) return Math.floor(v / 60) + '小时' + (v % 60) + '分';
  return v + '分钟';
}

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

Component({
  properties: {
    type: { type: String, value: 'line' },      // 仅支持 line；柱状图已改纯 WXML
    dataSource: { type: Array, value: [] },      // [{ label, value }]
    width: { type: Number, value: 300 },         // CSS px
    height: { type: Number, value: 200 },        // CSS px
    color: { type: String, value: '#2B3050' }
  },
  data: {},
  lifetimes: {
    // 仅在 ready（布局完成）绘制一次；wx:if false->true 首次挂载同样会走 ready。
    // 不放 attached：节点尚未布局时查询可能取不到，且与 ready 造成首帧双 draw。
    ready() { this.draw(); }
  },
  observers: {
    'dataSource, width, height': function () { this.draw(); }
  },
  methods: {
    draw() {
      try {
        this.createSelectorQuery().select('.chart-canvas').fields({ node: true, size: true }).exec((res) => {
          if (!res || !res[0] || !res[0].node) return;
          const canvas = res[0].node;
          this._render(canvas.getContext('2d'), canvas);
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
      // 先清屏，保证有值 -> 空值切换不残留上一帧
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const src = (this.data.dataSource || []).filter(function (x) {
        return x && typeof x.value === 'number' && isFinite(x.value);
      });
      if (!src.length) return;
      const peak = Math.max.apply(null, src.map(function (x) { return x.value; }));
      if (!(peak > 0)) return; // 空数据：页面显示空态，组件不画

      // 只 scale 一次，以下坐标全部为 CSS px
      ctx.scale(pr, pr);
      const w = this.data.width;
      const h = this.data.height;
      const padL = 40, padR = 12, padT = 32, padB = 24;
      const px = padL;
      const py = padT;
      const pw = Math.max(1, w - padL - padR);
      const ph = Math.max(1, h - padT - padB);
      const baseY = py + ph;
      const color = this.data.color;

      // y 轴刻度：约 5 档，取 5/10/20/50/100/200/500/1000 阶梯
      const steps = [5, 10, 20, 50, 100, 200, 500, 1000];
      let step = 20;
      for (let i = 0; i < steps.length; i++) {
        if (steps[i] * 5 >= peak) { step = steps[i]; break; }
      }
      const yMax = step * 5;

      ctx.font = '10px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      for (let i = 0; i <= 5; i++) {
        const y = baseY - (i / 5) * ph;
        ctx.beginPath();
        ctx.strokeStyle = '#EDEFF4';
        ctx.lineWidth = 1;
        ctx.moveTo(px, y);
        ctx.lineTo(px + pw, y);
        ctx.stroke();
        ctx.fillStyle = '#9AA0A6';
        ctx.fillText(String(i * step), px - 6, y);
      }
      // y 轴单位，与柱状图「分钟」标注保持一致
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#9AA0A6';
      ctx.fillText('分钟', px - 6, Math.max(8, py - 18));

      // x 轴刻度：最多 6 个，抽稀
      const xIdx = thinIndices(src.length, 6);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      xIdx.forEach(function (i) {
        const x = px + pw * (i / (src.length - 1 || 1));
        let label = String(src[i].label == null ? '' : src[i].label);
        if (label.length > 5) label = label.slice(-5);
        ctx.fillStyle = '#9AA0A6';
        ctx.fillText(label, x, baseY + 6);
      });

      const pts = src.map(function (it, i) {
        return {
          x: px + pw * (i / (src.length - 1 || 1)),
          y: baseY - (it.value / yMax) * ph,
          v: it.value
        };
      });
      const cps = monotoneControls(pts);

      // 面积渐变
      ctx.beginPath();
      ctx.moveTo(pts[0].x, baseY);
      ctx.lineTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const c = cps[i];
        ctx.bezierCurveTo(c.x1, c.y1, c.x2, c.y2, pts[i + 1].x, pts[i + 1].y);
      }
      ctx.lineTo(pts[pts.length - 1].x, baseY);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, py, 0, baseY);
      grad.addColorStop(0, toRGBA(color, 0.30));
      grad.addColorStop(1, toRGBA(color, 0.02));
      ctx.fillStyle = grad;
      ctx.fill();

      // 平滑主曲线
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const c = cps[i];
        ctx.bezierCurveTo(c.x1, c.y1, c.x2, c.y2, pts[i + 1].x, pts[i + 1].y);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();

      // 单点兜底
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, 3, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
      }

      // 非零数据点小圆点
      pts.forEach(function (p) {
        if (p.v > 0) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2, 0, Math.PI * 2);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = color;
          ctx.stroke();
        }
      });

      // 峰值标注
      let peakIdx = 0;
      for (let i = 1; i < pts.length; i++) if (pts[i].v > pts[peakIdx].v) peakIdx = i;
      const pp = pts[peakIdx];
      ctx.beginPath();
      ctx.arc(pp.x, pp.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.stroke();
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#1F2430';
      const labelY = Math.max(py + 2, pp.y - 9);
      ctx.fillText(fmtPeak(pp.v), pp.x, labelY);
    }
  }
});
