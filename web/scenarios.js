import { monthIndex, retirementPlan, pension, project } from './engine.js';
import { FIELD_OPTIONS } from './form-model.js';

// 本模块是纯函数：不读 DOM、不访问 localStorage，载入前先验证原始输入。
// 恢复原始输入而非展示结果；先用现有计算引擎验证，失败时不改当前表单。
export function scenarioToFields(scenario, ruleVersion, currentMonth) {
  if (
    scenario?.ruleVersion !== ruleVersion ||
    typeof scenario.direct !== 'boolean' ||
    !scenario.input ||
    typeof scenario.input !== 'object'
  )
    throw Error('该方案版本或输入记录不完整，无法载入');
  const p = scenario.input,
    asOf = monthIndex(p.current),
    now = monthIndex(currentMonth),
    r = retirementPlan(p.birth, p.category, p.retireMonth);
  if (r.birth > now || asOf > now) throw Error('方案的出生或记录月份晚于当前月份');
  if (
    !Number.isInteger(p.paidMonths) ||
    p.paidMonths < 0 ||
    p.paidMonths > (scenario.direct ? r.date : asOf) - r.birth
  )
    throw Error('方案累计缴费月份无效');
  if (scenario.direct) pension(p);
  else project(p);
  const region = FIELD_OPTIONS.region.includes(scenario.regionCode)
    ? scenario.regionCode
    : scenario.region === '浙江省'
      ? 'zhejiang'
      : 'national';
  const fields = {
    dataBasis: scenario.dataBasis === 'records' ? 'records' : 'example',
    birth: p.birth,
    category: p.category,
    asOf: p.current,
    plannedRetirement: p.retireMonth ?? '',
    mode: scenario.direct ? 'snapshot' : 'projection',
    region,
    years: String(Math.floor(p.paidMonths / 12)),
    extraMonths: String(p.paidMonths % 12),
    balance: String(p.balance),
    base: String(p.base),
    index: String(p.index),
    months: String(p.months),
    strategy: p.strategy ?? 'continuous',
  };
  if (!FIELD_OPTIONS.strategy.includes(fields.strategy)) throw Error('方案缴费情景无效');
  for (const id of ['reference', 'contribution', 'growth', 'interest'])
    fields[id] = String(
      Number.isFinite(p[id]) ? p[id] : ['growth', 'interest'].includes(id) ? 0 : p.base
    );
  return fields;
}

// 本机快照中的金额、退休月和资格提示都是派生值，不作为可信输入。
// 保留原始记录时点复算，不能刷新页面就改成从今天开始预测。
export function rebuildScenarios(saved, ruleVersion, currentMonth) {
  const scenarios = [];
  let rejected = 0;
  for (const s of saved) {
    try {
      const fields = scenarioToFields(s, ruleVersion, currentMonth);
      const p = s.input;
      const r = retirementPlan(p.birth, p.category, p.retireMonth);
      const result = s.direct
        ? {
            ...pension(p),
            retirement: r,
            years: p.paidMonths / 12,
            balance: p.balance,
            remaining: 0,
            base: p.base,
            index: p.index,
            eligible: p.paidMonths >= r.minimum * 12,
            gapMonths: Math.max(0, r.minimum * 12 - p.paidMonths),
          }
        : project(p);
      scenarios.push({
        ...result,
        input: { ...p },
        direct: s.direct,
        dataBasis: fields.dataBasis,
        ruleVersion,
        calculated: s.calculated,
        regionCode: fields.region,
        region: fields.region === 'zhejiang' ? '浙江省' : '全国通用模型',
      });
    } catch {
      // 单个方案损坏不影响其他方案，也不能阻止空白表单初始化。
      rejected++;
    }
  }
  return { scenarios, rejected };
}

// 只比较实际参与该方式计算的输入，避免隐藏参数造成虚假的差异。
export function comparisonDifferences(scenarios) {
  if (scenarios.length < 2) return [];
  const fields = [
    ['测算方式', (s) => s.direct],
    ['出生年月', (s) => s.input.birth],
    ['人员类别', (s) => s.input.category],
    ['参保地区', (s) => s.regionCode ?? (s.region === '浙江省' ? 'zhejiang' : 'national')],
    [
      '退休月份',
      (s) => {
        try {
          return retirementPlan(s.input.birth, s.input.category, s.input.retireMonth).date;
        } catch {
          return null;
        }
      },
    ],
    ['计发月数', (s) => s.input.months],
    ['输入计发基数', (s) => s.input.base],
    ['输入平均指数', (s) => s.input.index],
  ];
  if (scenarios.every((s) => !s.direct))
    fields.push(
      ['记录月份', (s) => s.input.current],
      ['已缴年限', (s) => s.input.paidMonths],
      ['当前余额', (s) => s.input.balance],
      ['未来缴费情景', (s) => s.input.strategy ?? 'continuous'],
      ['未来缴费基数', (s) => s.input.contribution],
      ['指数参考工资', (s) => s.input.reference ?? s.input.base],
      ['基数增长率', (s) => s.input.growth],
      ['账户利率', (s) => s.input.interest]
    );
  else if (scenarios.every((s) => s.direct))
    fields.push(
      ['退休累计年限', (s) => s.input.paidMonths],
      ['退休账户储存额', (s) => s.input.balance]
    );
  return fields.filter(([, read]) => new Set(scenarios.map(read)).size > 1).map(([label]) => label);
}

export function scenarioContext(s) {
  if (s.direct) return ['给定退休参数，不推算未来缴费'];
  return [
    '记录截至：' + (s.input.current || '未记录') + ' 月末',
    '增长假设 ' +
      (s.input.growth ?? '未记录') +
      '% · 账户利率 ' +
      (s.input.interest ?? '未记录') +
      '%',
  ];
}
