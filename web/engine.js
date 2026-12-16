// 普通企业职工两项养老金规划模型；地方增发、过渡待遇和最终核定不在此模型内。
export const RULE_VERSION = '2026-12-03.2';
// 年月转为连续月份编号：相减直接得到月差，避免日期天数和时区影响。
export function monthIndex(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) throw Error('请选择有效的年月');
  const [year, month] = value.split('-').map(Number);
  if (year < 1900 || year > 2200 || month < 1 || month > 12)
    throw Error('年月超出支持范围（1900—2200年）');
  return year * 12 + month - 1;
}
export function monthText(n) {
  return Math.floor(n / 12) + '年' + ((n % 12) + 1) + '月';
}
export function ageText(n) {
  return Math.floor(n / 12) + '岁' + (n % 12 ? ' ' + (n % 12) + '个月' : '');
}
export function durationText(n) {
  return Math.floor(n / 12) + '年' + (n % 12 ? ' ' + (n % 12) + '个月' : '');
}
function validNumber(value, min, max, label) {
  if (!Number.isFinite(value) || value < min || value > max) throw Error(label + '取值无效');
  return value;
}
export function contributionMonths(years, months = 0) {
  if (
    !Number.isInteger(years) ||
    !Number.isInteger(months) ||
    years < 0 ||
    years > 70 ||
    months < 0 ||
    months > 11
  )
    throw Error('缴费年限请填写整数年和0—11个月');
  return years * 12 + months;
}
function paidMonths(p) {
  if (p.paidMonths !== undefined) {
    if (!Number.isInteger(p.paidMonths)) throw Error('累计缴费月数必须为整数');
    return validNumber(p.paidMonths, 0, 840, '累计缴费月数');
  }
  const value = validNumber(p.years, 0, 70, '缴费年限') * 12;
  if (Math.abs(value - Math.round(value)) > 1e-7)
    throw Error('缴费年限必须对应完整月数，请用年和月填写');
  return Math.round(value);
}
export function splitPaidMonths(value) {
  if (!Number.isInteger(value) || value < 0 || value > 840)
    throw Error('累计缴费月数须为0—840的整数');
  return { years: Math.floor(value / 12), extraMonths: value % 12 };
}
export function minimumYears(year) {
  if (!Number.isInteger(year) || year < 1900 || year > 2300) throw Error('退休年份无效');
  return 15 + Math.max(0, Math.min(10, year - 2029)) * 0.5;
}
export function retirement(birth, category) {
  const ages = { male: 60, female55: 55, female50: 50 };
  if (!Object.hasOwn(ages, category)) throw Error('请选择人员类别');
  const b = monthIndex(birth),
    base = ages[category];
  const offset = b + base * 12 - 2025 * 12;
  const delay = Math.max(
    0,
    Math.min(base === 50 ? 60 : 36, Math.floor(offset / (base === 50 ? 2 : 4)) + 1)
  );
  const age = base * 12 + delay,
    date = b + age,
    reform = date >= 2025 * 12;
  return {
    birth: b,
    age,
    date,
    delay,
    base,
    minimum: minimumYears(Math.floor(date / 12)),
    early: reform ? Math.max(b + base * 12, date - 36) : date,
    late: reform ? date + 36 : date,
    reform,
  };
}
export function retirementPlan(birth, category, selected) {
  const statutory = retirement(birth, category),
    date = selected ? monthIndex(selected) : statutory.date;
  if (date < statutory.early || date > statutory.late)
    throw Error('所选退休月份超出普通职工弹性年龄范围；特殊退休或延长缴费另行核定');
  const minimum = minimumYears(Math.floor((date < statutory.date ? date : statutory.date) / 12));
  return {
    ...statutory,
    statutoryDate: statutory.date,
    statutoryAge: statutory.age,
    date,
    age: date - statutory.birth,
    minimum,
    kind: date < statutory.date ? '弹性提前' : date > statutory.date ? '弹性延迟' : '法定退休',
  };
}
// 国发〔2005〕38号整岁表。非整岁不得未经当地口径确认就取整或插值。
export const MONTHS = Object.freeze({
  40: 233,
  41: 230,
  42: 226,
  43: 223,
  44: 220,
  45: 216,
  46: 212,
  47: 208,
  48: 204,
  49: 199,
  50: 195,
  51: 190,
  52: 185,
  53: 180,
  54: 175,
  55: 170,
  56: 164,
  57: 158,
  58: 152,
  59: 145,
  60: 139,
  61: 132,
  62: 125,
  63: 117,
  64: 109,
  65: 101,
  66: 93,
  67: 84,
  68: 75,
  69: 65,
  70: 56,
});
export function suggestedMonths(ageMonths) {
  return Number.isInteger(ageMonths) && ageMonths % 12 === 0
    ? (MONTHS[ageMonths / 12] ?? null)
    : null;
}
// 每个养老金分项先按分舍入，再相加；展示金额必须和明细一致。
const cents = (value) => Math.round((value + Number.EPSILON) * 100);
export function pension(p) {
  const monthsPaid = paidMonths(p),
    base = validNumber(p.base, 1, 1000000, '计发基数'),
    index = validNumber(p.index, 0, 10, '平均缴费指数'),
    balance = validNumber(p.balance, 0, 100000000, '个人账户余额'),
    months = validNumber(p.months, 1, 300, '个人账户计发月数');
  const basicCents = cents(((((base * (1 + index)) / 2) * monthsPaid) / 12) * 0.01),
    personalCents = cents(balance / months);
  return {
    basic: basicCents / 100,
    personal: personalCents / 100,
    total: (basicCents + personalCents) / 100,
    paidMonths: monthsPaid,
  };
}
/** 从记录月末推算到退休月。paidMonths 的单位为月，利率输入为年百分比。
 * base 是计发基数，reference 是缴费指数分母，两者不能因名称相似而混用。
 * 连续/最低年限/不再缴费只决定供款月份；账户均模拟到退休时点。
 */
export function project(p) {
  const r = retirementPlan(p.birth, p.category, p.retireMonth),
    now = monthIndex(p.current),
    paid = paidMonths(p);
  if (r.birth > now) throw Error('出生年月不能晚于记录截至月份');
  if (r.date < now) throw Error('所选退休月份早于记录截至月份，请改用已知退休参数直接试算');
  if (paid > now - r.birth) throw Error('累计缴费月数超过出生至记录月份的总月数，请核对');
  validNumber(p.balance, 0, 100000000, '个人账户余额');
  validNumber(p.index, 0, 10, '历史平均缴费指数');
  validNumber(p.base, 1, 1000000, '计发基数');
  validNumber(p.growth, -5, 15, '基数增长率');
  validNumber(p.interest, 0, 10, '账户年利率');
  const strategy = p.strategy ?? 'continuous';
  const contributionValue =
    strategy === 'none' ? 0 : validNumber(p.contribution, 1, 1000000, '当前月缴费基数');
  const reference =
    strategy === 'none' ? 1 : validNumber(p.reference ?? p.base, 1, 1000000, '缴费指数参考工资');
  if (!['continuous', 'minimum', 'none'].includes(strategy)) throw Error('未来缴费情景无效');
  const remaining = r.date - now,
    futureMonths =
      strategy === 'none'
        ? 0
        : strategy === 'minimum'
          ? Math.min(remaining, Math.max(0, r.minimum * 12 - paid))
          : remaining,
    totalPaid = paid + futureMonths;
  if (totalPaid > 840) throw Error('推算缴费年限超过70年，请核对出生年月和已有年限');
  let balance = p.balance,
    contribution = contributionValue,
    base = p.base,
    denominator = reference,
    indexSum = p.index * paid;
  // 年有效利率折为等效月利率，不使用简单除以12；供款在每月计息后追加。
  const rows = [],
    monthlyGrowth = Math.pow(1 + p.growth / 100, 1 / 12),
    monthlyInterest = Math.pow(1 + p.interest / 100, 1 / 12);
  // 输入余额视为截至该月月末；下一月起缴费，计至所选退休当月，历史补缴不再追加。
  for (let m = 1; m <= remaining; m++) {
    balance *= monthlyInterest;
    if (m <= futureMonths) {
      indexSum += contribution / denominator;
      balance += contribution * 0.08;
    }
    contribution *= monthlyGrowth;
    denominator *= monthlyGrowth;
    base *= monthlyGrowth;
    if (m % 12 === 0 || m === remaining)
      rows.push({
        date: monthText(now + m),
        balance,
        paidMonths: paid + Math.min(m, futureMonths),
      });
  }
  const finalIndex = totalPaid ? indexSum / totalPaid : p.index;
  const result = pension({
    base,
    index: finalIndex,
    paidMonths: totalPaid,
    balance,
    months: p.months,
  });
  return {
    ...result,
    retirement: r,
    years: totalPaid / 12,
    balance,
    base,
    index: finalIndex,
    remaining,
    futureMonths,
    strategy,
    rows,
    eligible: totalPaid >= r.minimum * 12,
    gapMonths: Math.max(0, r.minimum * 12 - totalPaid),
    gap: Math.max(0, r.minimum - totalPaid / 12),
  };
}
export function payment(base, individual, employer) {
  validNumber(base, 1, 1000000, '缴费基数');
  validNumber(individual, 0, 100, '本人承担比例');
  validNumber(employer, 0, 100, '单位承担比例');
  const personal = cents((base * individual) / 100),
    company = cents((base * employer) / 100);
  return { individual: personal / 100, employer: company / 100, total: (personal + company) / 100 };
}
