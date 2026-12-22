// 日历选择器（按月浏览 + 单选 + 日期标记），value 形如 'YYYY-MM-DD'
// 用法：<calendar value="{{date}}" min-date="{{min}}" max-date="{{max}}" marks="{{marks}}" bind:change="onDate" />
// marks: [{ date:'2026-10-01', text:'国庆', color:'#e64340', disabled:false }]
Component({
  properties: {
    value: { type: String, value: '' },
    minDate: { type: String, value: '' },
    maxDate: { type: String, value: '' },
    marks: { type: Array, value: [] }
  },
  data: { year: 0, month: 0, weeks: [], selected: '', monthTitle: '' },
  lifetimes: { attached() { this._open(this.properties.value); } },
  methods: {
    _pad(n) { return n < 10 ? '0' + n : '' + n; },
    _dateStr(y, m, d) { return y + '-' + this._pad(m) + '-' + this._pad(d); },
    _open(val) {
      let y, m;
      if (val && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
        const p = val.split('-'); y = +p[0]; m = +p[1];
      } else {
        const now = new Date(); y = now.getFullYear(); m = now.getMonth() + 1;
      }
      this._render(y, m, val || '');
    },
    _render(y, m, selected) {
      const first = new Date(y, m - 1, 1).getDay();
      const days = new Date(y, m, 0).getDate();
      const markMap = {};
      (this.properties.marks || []).forEach((mk) => { markMap[mk.date] = mk; });
      const cells = [];
      for (let i = 0; i < first; i++) cells.push({ key: 'e' + i, day: '' });
      const min = this.properties.minDate, max = this.properties.maxDate;
      for (let d = 1; d <= days; d++) {
        const date = this._dateStr(y, m, d);
        const mk = markMap[date] || {};
        let disabled = !!mk.disabled;
        if (min && date < min) disabled = true;
        if (max && date > max) disabled = true;
        cells.push({ key: date, day: '' + d, date, selected: date === selected, disabled, text: mk.text || '', color: mk.color || '' });
      }
      while (cells.length % 7 !== 0) cells.push({ key: 't' + cells.length, day: '' });
      const weeks = [];
      for (let i = 0; i < cells.length; i += 7) weeks.push({ key: 'w' + i, days: cells.slice(i, i + 7) });
      this.setData({ year: y, month: m, weeks, selected, monthTitle: y + '年' + m + '月' });
    },
    prev() {
      let y = this.data.year, m = this.data.month - 1;
      if (m < 1) { m = 12; y -= 1; }
      this._render(y, m, this.data.selected);
    },
    next() {
      let y = this.data.year, m = this.data.month + 1;
      if (m > 12) { m = 1; y += 1; }
      this._render(y, m, this.data.selected);
    },
    onDay(e) {
      const ds = e.currentTarget.dataset;
      if (ds.disabled || !ds.date) return;
      this.setData({ selected: ds.date });
      this.triggerEvent('change', { value: ds.date });
    }
  }
});
