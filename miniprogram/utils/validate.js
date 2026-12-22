/**
 * 表单校验纯函数（任务名/待办集名/登录注册共用，可 node 单测）
 * 规则：任务名与分组名 ≤ 40 字符，过滤特殊字符；用户名 3-20 位；密码 6-32 位。
 */
const MAX_NAME_LEN = 40;

// 允许中文、字母、数字、空格及少量常用符号，其余特殊字符一律拦截
const NAME_RE = /^[\u4e00-\u9fa5A-Za-z0-9\s\-_（）()·、.]+$/;
// 用户名：3-20 位中文/字母/数字/下划线
const USERNAME_RE = /^[\u4e00-\u9fa5A-Za-z0-9_]{3,20}$/;

/** 校验名称，返回错误提示；通过返回空串 */
function validateName(value, label) {
  const name = (value || '').trim();
  if (!name) return '请输入' + (label || '名称');
  if (name.length > MAX_NAME_LEN) return (label || '名称') + '不能超过 ' + MAX_NAME_LEN + ' 个字符';
  if (!NAME_RE.test(name)) return (label || '名称') + '含有不支持的特殊字符';
  return '';
}

function validateUsername(value) {
  const v = (value || '').trim();
  if (!v) return '请输入用户名';
  if (!USERNAME_RE.test(v)) return '用户名需为 3-20 位中文、字母、数字或下划线';
  return '';
}

function validatePassword(value) {
  const v = value || '';
  if (!v) return '请输入密码';
  if (v.length < 6 || v.length > 32) return '密码需为 6-32 位';
  return '';
}

module.exports = {
  MAX_NAME_LEN, NAME_RE, USERNAME_RE,
  validateName, validateUsername, validatePassword
};
