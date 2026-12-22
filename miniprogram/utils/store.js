/**
 * 轻量响应式状态仓库（发布订阅式自定义 store）
 * 适用：中大型跨页共享态；比 app.globalData 更可控，比 MobX 更轻量零依赖。
 * 用法：
 *   const { createStore, connectPage, connectComponent } = require('../../modules/store')
 *   const store = createStore({ count: 0, user: null })
 *   store.setState({ count: 1 })
 *   store.select(s => s.count, (count) => console.log('count 变化', count))
 *
 * 页面接入：
 *   Page(Object.assign({ onLoad(){...} }, connectPage(s => ({ count: s.count }))))
 * 组件接入：
 *   Component(Object.assign({ methods:{} }, connectComponent(s => ({ count: s.count }))))
 */
function createStore(initialState, options) {
  let state = initialState || {};
  const listeners = new Set();
  const equality = (options && options.equality) || shallowEqual;

  function getState() {
    return state;
  }

  function setState(partial) {
    const next = typeof partial === 'function' ? partial(state) : partial;
    if (!next) return state;
    const merged = Object.assign({}, state, next);
    const prev = state;
    state = merged;
    listeners.forEach((l) => l(state, prev));
    return state;
  }

  // 订阅全量变化，返回取消函数
  function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  // 订阅某个派生切片，仅当切片值变化时触发
  function select(selector, listener, eq) {
    let current = selector(state);
    return subscribe((s) => {
      const next = selector(s);
      if (!(eq || equality)(current, next)) {
        const prev = current;
        current = next;
        listener(next, prev);
      }
    });
  }

  return { getState, setState, subscribe, select };
}

function shallowEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => a[k] === b[k]);
}

// 页面连接器：合并进 Page 配置，自动同步 store 切片到 data，卸载自清
function connectPage(mapState, store) {
  return {
    onLoad() {
      if (!store) return;
      const sync = () => {
        if (this && typeof this.setData === 'function') this.setData(mapState(store.getState()));
      };
      sync();
      this.__storeUnsub = store.subscribe(sync);
    },
    onUnload() {
      if (this.__storeUnsub) this.__storeUnsub();
    }
  };
}

// 组件连接器：合并进 Component 配置，自动同步 store 切片到 data
function connectComponent(mapState, store) {
  return {
    pageLifetimes: {
      show() {
        if (!store) return;
        const sync = () => {
          if (this && typeof this.setData === 'function') this.setData(mapState(store.getState()));
        };
        sync();
        this.__storeUnsub = store.subscribe(sync);
      },
      hide() {
        if (this.__storeUnsub) this.__storeUnsub();
      }
    },
    detached() {
      if (this.__storeUnsub) this.__storeUnsub();
    }
  };
}

module.exports = { createStore, connectPage, connectComponent, shallowEqual };
