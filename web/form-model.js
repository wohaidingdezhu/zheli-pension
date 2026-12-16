// 表单只保存字符串；这里检查必填项，数值范围仍由 engine.js 校验。
export const FIELD_IDS = Object.freeze([
  'dataBasis',
  'birth',
  'category',
  'years',
  'extraMonths',
  'balance',
  'asOf',
  'plannedRetirement',
  'region',
  'mode',
  'base',
  'index',
  'reference',
  'contribution',
  'months',
  'growth',
  'interest',
  'ageBirth',
  'ageCategory',
  'ageYears',
  'ageExtraMonths',
  'payType',
  'payBase',
  'payIndividual',
  'payEmployer',
  'strategy',
]);
export const FIELD_OPTIONS = {
  dataBasis: ['records', 'example'],
  strategy: ['', 'continuous', 'minimum', 'none'],
  category: ['', 'male', 'female55', 'female50'],
  ageCategory: ['', 'male', 'female55', 'female50'],
  region: ['zhejiang', 'national'],
  mode: ['projection', 'snapshot'],
  payType: ['employee', 'flexible'],
};

export function missingPensionFields(fields) {
  const labels = {
    birth: '出生年月',
    category: '人员类别',
    years: '累计缴费年数',
    extraMonths: '零头月数',
    balance: '个人账户储存额',
    index: '平均缴费指数',
    base: '养老金计发基数',
    months: '计发月数',
  };
  if (fields.mode !== 'snapshot') {
    labels.asOf = '记录实际统计截至月份';
    labels.strategy = '未来缴费安排';
    if (fields.strategy !== 'none') {
      labels.contribution = '下一缴费月基数';
      labels.reference = '缴费指数参考工资';
    }
  }
  return Object.entries(labels)
    .filter(([id]) => fields[id] === undefined || String(fields[id]).trim() === '')
    .map(([, label]) => label);
}

// 预测和直接试算的余额所属时点不同，首次切换不能复制另一模式的金额。
const MODE_FIELDS = ['years', 'extraMonths', 'balance'];
function modeValues(value) {
  if (!value || typeof value !== 'object') return null;
  const result = {};
  for (const key of MODE_FIELDS) {
    if (typeof value[key] !== 'string' || value[key].length > 80) return null;
    result[key] = value[key];
  }
  return result;
}
export function sanitizeModeInputs(value) {
  const result = {};
  for (const mode of ['projection', 'snapshot']) {
    const clean = modeValues(value?.[mode]);
    if (clean) result[mode] = clean;
  }
  return result;
}
export function switchModeInputs(cache, from, to, current) {
  if (!['projection', 'snapshot'].includes(from) || !['projection', 'snapshot'].includes(to))
    throw Error('测算方式无效');
  const clean = modeValues(current);
  if (!clean) throw Error('测算输入无效');
  const next = { ...sanitizeModeInputs(cache), [from]: clean };
  return { cache: next, values: next[to] ?? { years: '', extraMonths: '0', balance: '' } };
}
