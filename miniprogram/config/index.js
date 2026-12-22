/**
 * 全局配置：默认时长 / 模式 / 徽章规则 / 渐变主题表 / 后端 API 地址
 * 渐变主题表 key 对应任务对象的 gradient 字段。
 */

// 后端 API 根地址。真机/局域网演示时把 127.0.0.1 改成电脑的局域网 IP 即可，其余代码无需改动。
// 注意：小程序真机访问需在微信公众平台配置 request 合法域名；模拟器请勾选「不校验合法域名」。
const API_BASE = 'http://127.0.0.1:8000/api';

const DEFAULT_SETTINGS = {
  defaultMode: 'countdown',  // countdown 倒计时 | countup 正计时
  defaultDuration: 25,       // 分钟
  soundEnabled: true,
  vibrateEnabled: true
};

// 新建任务可选的时长（分钟）【本团推导】
const DURATION_OPTIONS = [15, 25, 30, 45, 60, 90];

// 渐变主题表：CSS linear-gradient 值（不依赖图片资源，规避图标资源来源待确认）
const GRADIENTS = {
  sunset: { name: '落日橙', colors: ['#FF9A9E', '#FECFEF'] },
  ocean:  { name: '海蓝',   colors: ['#4A90D9', '#5B6BF5'] },
  grain:  { name: '麦穗紫', colors: ['#A18CD1', '#FBC2EB'] },
  ink:    { name: '墨蓝',   colors: ['#2C3E50', '#4CA1AF'] },
  mint:   { name: '薄荷绿', colors: ['#43E97B', '#38F9D7'] },
  peach:  { name: '蜜桃粉', colors: ['#FFB199', '#FF0844'] },
  dusk:   { name: '暮色灰', colors: ['#B6C0C9', '#8E9AA5'] },
  forest: { name: '松林绿', colors: ['#0BA360', '#3CBA92'] }
};

// 徽章规则（用户4 + 本团补充6 = 10）
// check(ctx) 为纯函数，ctx 由 utils/badges.js 聚合而成。
const BADGE_RULES = [
  // 【用户提供】
  { id: 'first_focus',   name: '初次专注',   icon: '🌱', desc: '完成第 1 次专注',        check: c => c.completedCount >= 1 },
  { id: 'focus_7days',   name: '七日之约',   icon: '📅', desc: '累计专注 7 天',          check: c => c.uniqueDays >= 7 },
  { id: 'focus_100days', name: '百日筑基',   icon: '🏆', desc: '累计专注 100 天',         check: c => c.uniqueDays >= 100 },
  { id: 'focus_100h',    name: '百小时达人', icon: '⏳', desc: '累计专注满 100 小时',      check: c => c.totalSec >= 360000 },
  // 【本团补充】
  { id: 'focus_10',      name: '小试牛刀',   icon: '🎯', desc: '完成 10 次专注',          check: c => c.completedCount >= 10 },
  { id: 'focus_streak7', name: '连续七日',   icon: '🔥', desc: '连续 7 天有专注记录',      check: c => c.maxStreak >= 7 },
  { id: 'early_bird',    name: '早起鸟',     icon: '🌅', desc: '06:00–08:00 完成专注',   check: c => c.earlyBirdCount >= 1 },
  { id: 'night_owl',     name: '夜猫子',     icon: '🦉', desc: '22:00–次日05:00 完成专注', check: c => c.nightOwlCount >= 1 },
  { id: 'perfect_25',    name: '专注模范',   icon: '💯', desc: '完成一次 25 分钟零放弃',   check: c => c.perfect25 },
  { id: 'group_master',  name: '分类达人',   icon: '🗂️', desc: '用 3 个及以上待办集完成专注', check: c => c.groupUsedCount >= 3 }
];

// 图表配色（饼图与图例共用，粉红/青绿系，纯色值不依赖图片）
const CHART_COLORS = ['#F28B9B', '#7FC8CE', '#F2C14E', '#8E9BEF', '#7FD1AE', '#E0A0E3'];

const SCHEMA_VERSION = 1;

module.exports = {
  API_BASE,
  DEFAULT_SETTINGS,
  DURATION_OPTIONS,
  GRADIENTS,
  BADGE_RULES,
  CHART_COLORS,
  SCHEMA_VERSION
};
