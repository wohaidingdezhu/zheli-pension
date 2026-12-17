import test from 'node:test';
import assert from 'node:assert/strict';
import { retirement, monthText, minimumYears, pension, project, payment } from '../web/engine.js';
import { parsePolicies } from '../worker/index.js';
test('男职工改革首月、四个月分组及封顶', () => {
  assert.equal(retirement('1964-12', 'male').delay, 0);
  for (const m of ['01', '02', '03', '04']) assert.equal(retirement('1965-' + m, 'male').delay, 1);
  assert.equal(monthText(retirement('1965-03', 'male').date), '2025年4月');
  assert.equal(retirement('1965-05', 'male').delay, 2);
  assert.equal(retirement('1976-12', 'male').delay, 36);
  assert.equal(retirement('1990-01', 'male').age, 63 * 12);
});
test('两类女职工独立分组', () => {
  assert.equal(retirement('1970-01', 'female55').delay, 1);
  assert.equal(retirement('1969-12', 'female55').delay, 0);
  assert.equal(retirement('1975-02', 'female50').delay, 1);
  assert.equal(retirement('1975-03', 'female50').delay, 2);
  assert.equal(retirement('1984-12', 'female50').age, 55 * 12);
});
test('最低年限2030起每年增加半年', () => {
  assert.equal(minimumYears(2029), 15);
  assert.equal(minimumYears(2030), 15.5);
  assert.equal(minimumYears(2038), 19.5);
  assert.equal(minimumYears(2039), 20);
  assert.equal(minimumYears(2055), 20);
});
test('两项养老金独立公式核算', () => {
  const r = pension({ base: 8000, index: 1, years: 30, balance: 139000, months: 139 });
  assert.equal(r.basic, 2400);
  assert.equal(r.personal, 1000);
  assert.equal(r.total, 3400);
  assert.throws(() => pension({ base: NaN, index: 1, years: 30, balance: 0, months: 139 }));
  assert.throws(() => pension({ base: 8000, index: 1, years: 30, balance: 0, months: 0 }));
});
test('逐月推算记账及年限，不重复计算历史', () => {
  const r = project({
    birth: '1965-01',
    category: 'male',
    current: '2025-01',
    years: 20,
    balance: 100000,
    base: 8000,
    index: 1,
    months: 139,
    contribution: 8000,
    interest: 0,
    growth: 0,
  });
  assert.equal(r.remaining, 1);
  assert.equal(r.balance, 100640);
  assert.equal(r.years, 20 + 1 / 12);
  assert.equal(r.eligible, true);
});
test('缴费不足不能显示符合领取条件', () => {
  const r = project({
    birth: '1965-01',
    category: 'male',
    current: '2025-01',
    years: 1,
    balance: 0,
    base: 8000,
    index: 1,
    months: 139,
    contribution: 8000,
    interest: 0,
    growth: 0,
  });
  assert.equal(r.eligible, false);
  assert.ok(r.gap > 13);
});
test('养老缴费及无效输入', () => {
  assert.deepEqual(payment(8000, 8, 16), { individual: 640, employer: 1280, total: 1920 });
  assert.throws(() => payment(8000, -1, 16));
  assert.throws(() => retirement('2020-15', 'male'));
});
test('政策解析仅接受来源站点文章链接并去重', () => {
  const html =
    '<span>2026-09-07</span><a href="/art/2026/9/7/a.html" title="用人单位社保费缴费基数如何确定">内容</a><a href="https://evil.com/art/a" title="养老保险退休办法">X</a><a href="javascript:alert(1)">社会保险缴费规定</a>';
  const r = parsePolicies(html, {
    region: 'zhejiang',
    name: '税务',
    url: 'https://zhejiang.chinatax.gov.cn/col/col13314/index.html',
  });
  assert.equal(r.length, 1);
  assert.equal(r[0].date, '2026-09-07');
  assert.equal(r[0].live, true);
});
test('政策抓取失败时返回真实失败状态与已核验资料', async () => {
  const { policies } = await import('../worker/index.js');
  const result = await policies(async () => {
    throw Error('upstream unavailable');
  });
  assert.ok(result.sources.every((s) => !s.ok));
  assert.ok(result.items.length >= 4);
  assert.ok(result.items.every((p) => !p.live));
});
test('部署入口返回网页、引擎与404', async () => {
  const worker = (await import('../dist/server/index.js')).default;
  const page = await worker.fetch(new Request('https://example.test/'));
  assert.equal(page.status, 200);
  assert.match(await page.text(), /补缴后累计缴费年限/);
  const engine = await worker.fetch(new Request('https://example.test/engine.js'));
  assert.equal(engine.status, 200);
  assert.match(await engine.text(), /export function retirement/);
  assert.equal((await worker.fetch(new Request('https://example.test/missing'))).status, 404);
});

test('年与月精确转换，拒绝把10.01年当作有效月份', async () => {
  const { contributionMonths } = await import('../web/engine.js');
  assert.equal(contributionMonths(10, 11), 131);
  assert.equal(contributionMonths(0, 0), 0);
  assert.throws(() => contributionMonths(10, 12));
  assert.throws(() => contributionMonths(10.5, 0));
  assert.throws(() => pension({ base: 8000, index: 1, years: 10.01, balance: 0, months: 139 }));
});
test('分项舍入到分后相加，结果与界面明细一致', () => {
  const r = pension({ base: 8000, index: 1, years: 36 + 1 / 12, balance: 280320, months: 117 });
  assert.equal(r.basic, 2886.67);
  assert.equal(r.personal, 2395.9);
  assert.equal(r.total, 5282.57);
  assert.equal(Math.round(r.total * 100), Math.round(r.basic * 100) + Math.round(r.personal * 100));
});
test('未来低档缴费会降低历史与未来加权指数', () => {
  const r = project({
    birth: '1965-01',
    category: 'male',
    current: '2024-02',
    paidMonths: 12,
    balance: 0,
    base: 8000,
    index: 1,
    months: 139,
    reference: 8000,
    contribution: 4000,
    interest: 0,
    growth: 0,
  });
  assert.equal(r.remaining, 12);
  assert.equal(r.paidMonths, 24);
  assert.equal(r.index, 0.75);
  assert.equal(r.balance, 3840);
  assert.equal(r.basic, 140);
  assert.equal(r.personal, 27.63);
  assert.equal(r.total, 167.63);
});
test('记录月末已入账，不重复追加当月及历史补缴', () => {
  const p = {
    birth: '1965-01',
    category: 'male',
    current: '2025-02',
    paidMonths: 180,
    balance: 100000,
    base: 8000,
    index: 1,
    months: 139,
    reference: 8000,
    contribution: 8000,
    interest: 4,
    growth: 3,
  };
  const r = project(p);
  assert.equal(r.remaining, 0);
  assert.equal(r.balance, 100000);
  assert.equal(r.paidMonths, 180);
  assert.throws(() => project({ ...p, current: '2025-03' }), /直接试算/);
});
test('年有效利率按月等效复利，供款月末追加', () => {
  const r = project({
    birth: '1965-01',
    category: 'male',
    current: '2024-02',
    paidMonths: 180,
    balance: 100000,
    base: 8000,
    index: 1,
    months: 139,
    reference: 8000,
    contribution: 8000,
    interest: 4,
    growth: 0,
  });
  const j = Math.pow(1.04, 1 / 12);
  const expected = 100000 * 1.04 + (640 * (1.04 - 1)) / (j - 1);
  assert.ok(Math.abs(r.balance - expected) < 0.0001);
});
test('弹性退休提前与延迟跨年时用正确最低年限', async () => {
  const { retirementPlan } = await import('../web/engine.js');
  const r = retirement('1970-01', 'male');
  assert.equal(monthText(r.date), '2031年5月');
  const early = retirementPlan('1970-01', 'male', '2030-01');
  assert.equal(early.minimum, 15.5);
  assert.equal(early.kind, '弹性提前');
  const late = retirementPlan('1970-01', 'male', '2034-05');
  assert.equal(late.minimum, 16);
  assert.throws(() => retirementPlan('1970-01', 'male', '2029-12'));
  assert.throws(() => retirementPlan('1970-01', 'male', '2034-06'));
});
test('旧制已达到退休年龄者不生成改革弹性范围', () => {
  const r = retirement('1964-12', 'male');
  assert.equal(r.reform, false);
  assert.equal(r.early, r.date);
  assert.equal(r.late, r.date);
});
test('不足整岁的计发月数不偷偷取整或插值', async () => {
  const { suggestedMonths } = await import('../web/engine.js');
  assert.equal(suggestedMonths(60 * 12), 139);
  assert.equal(suggestedMonths(63 * 12), 117);
  assert.equal(suggestedMonths(60 * 12 + 1), null);
  assert.equal(suggestedMonths(50 * 12 + 7), null);
});
test('推算拒绝NaN、负利率、过大年限与无效参考工资', () => {
  const p = {
    birth: '1990-01',
    category: 'male',
    current: '2026-12',
    paidMonths: 120,
    balance: 80000,
    base: 8000,
    index: 1,
    months: 117,
    reference: 8000,
    contribution: 8000,
    interest: 0,
    growth: 0,
  };
  for (const patch of [
    { balance: NaN },
    { growth: NaN },
    { interest: -1 },
    { contribution: 0 },
    { reference: 0 },
    { paidMonths: 999 },
    { paidMonths: 12.1 },
  ])
    assert.throws(() => project({ ...p, ...patch }));
});
test('三类退休年龄按出生月份均单调递增，改革终点正确', () => {
  for (const category of ['male', 'female55', 'female50']) {
    let prev = 0;
    for (let year = 1960; year <= 1995; year++)
      for (let month = 1; month <= 12; month++) {
        const r = retirement(year + '-' + String(month).padStart(2, '0'), category);
        assert.ok(r.date > prev);
        prev = r.date;
        assert.ok(r.early <= r.date && r.late >= r.date);
      }
  }
  assert.equal(retirement('1976-08', 'male').age, 63 * 12 - 1);
  assert.equal(retirement('1976-09', 'male').age, 63 * 12);
  assert.equal(retirement('1981-08', 'female55').age, 58 * 12 - 1);
  assert.equal(retirement('1981-09', 'female55').age, 58 * 12);
  assert.equal(retirement('1984-10', 'female50').age, 55 * 12 - 1);
  assert.equal(retirement('1984-11', 'female50').age, 55 * 12);
});
test('养老缴费金额同样先按分项舍入', () => {
  const r = payment(5122, 8, 16);
  assert.deepEqual(r, { individual: 409.76, employer: 819.52, total: 1229.28 });
});

test('本机草稿损坏仍恢复有效方案', async () => {
  const { readLocalState, STORAGE_KEYS } = await import('../web/local-state.js');
  const { RULE_VERSION } = await import('../web/engine.js');
  const scenario = {
    ruleVersion: RULE_VERSION,
    total: 1000,
    base: 8000,
    index: 1,
    paidMonths: 240,
    input: {},
  };
  const map = new Map([
    [STORAGE_KEYS.draft, '{bad json'],
    [STORAGE_KEYS.saved, JSON.stringify([scenario])],
  ]);
  const state = readLocalState({ getItem: (key) => map.get(key) ?? null }, RULE_VERSION);
  assert.deepEqual(state.fields, {});
  assert.equal(state.scenarios.length, 1);
  assert.ok(state.warnings.includes('draft'));
});
test('方案损坏不影响本机填写恢复', async () => {
  const { readLocalState, STORAGE_KEYS } = await import('../web/local-state.js');
  const map = new Map([
    [
      STORAGE_KEYS.draft,
      JSON.stringify({ version: 2, fields: { years: '12', extraMonths: '7', birth: '1990-01' } }),
    ],
    [STORAGE_KEYS.saved, 'broken'],
  ]);
  const state = readLocalState({ getItem: (key) => map.get(key) ?? null }, 'v');
  assert.equal(state.fields.extraMonths, '7');
  assert.equal(state.draftPresent, true);
  assert.deepEqual(state.scenarios, []);
  assert.ok(state.warnings.includes('scenarios'));
});
test('本机记住关闭时忽略遗留草稿，保留独立方案', async () => {
  const { readLocalState, STORAGE_KEYS } = await import('../web/local-state.js');
  const map = new Map([
    [STORAGE_KEYS.preference, 'off'],
    [STORAGE_KEYS.draft, JSON.stringify({ version: 2, fields: { years: '22' } })],
  ]);
  const state = readLocalState({ getItem: (key) => map.get(key) ?? null }, 'v');
  assert.equal(state.remember, false);
  assert.deepEqual(state.fields, {});
});
test('本机存储被禁用时仍可使用示例与测算', async () => {
  const { readLocalState } = await import('../web/local-state.js');
  const state = readLocalState(
    {
      getItem() {
        throw Error('denied');
      },
    },
    'v'
  );
  assert.equal(state.remember, false);
  assert.ok(state.warnings.includes('storage'));
});
test('本机恢复限制字段与选项，未知字段不进入页面', async () => {
  const { readLocalState, STORAGE_KEYS } = await import('../web/local-state.js');
  const data = {
    version: 2,
    fields: {
      years: '',
      category: 'unknown',
      region: 'zhejiang',
      balance: 123,
      extraMonths: '5',
      unknown: 'secret',
    },
  };
  const state = readLocalState(
    { getItem: (key) => (key === STORAGE_KEYS.draft ? JSON.stringify(data) : null) },
    'v'
  );
  assert.deepEqual(state.fields, { years: '', region: 'zhejiang', extraMonths: '5' });
  assert.ok(state.warnings.includes('draft-field'));
});
test('政策日期优先使用文章路径，不能串到前后文章', () => {
  const source = { region: 'zhejiang', name: '税务', url: 'https://zhejiang.chinatax.gov.cn/' };
  const html =
    '<li>2026-01-01<a href="/art/2026/9/7/one.html">养老保险缴费基数通知</a></li><li>2026-12-03<a href="/art/2026/2/10/two.html">个人养老金有关政策通知</a></li>';
  assert.deepEqual(
    parsePolicies(html, source).map((p) => p.date),
    ['2026-09-07', '2026-02-10']
  );
});
test('全国政策只使用当前列表项日期，缺日期则留空', () => {
  const source = { region: 'national', name: '全国', url: 'https://www.gov.cn/' };
  const html =
    '<li><span>2026-11-12</span><a href="/zhengce/content_123.htm">养老保险有关实施办法</a></li><li><a href="/zhengce/content_124.htm">社保缴费标准有关办法</a></li>';
  assert.deepEqual(
    parsePolicies(html, source).map((p) => p.date),
    ['2026-11-12', '']
  );
});
test('无效政策日期不能冒充发布日期', () => {
  const source = { region: 'zhejiang', name: '税务', url: 'https://zhejiang.chinatax.gov.cn/' };
  const html = '<a href="/art/2026/2/30/one.html">养老保险缴费相关办法</a>';
  assert.equal(parsePolicies(html, source)[0].date, '');
});
test('计算模块与本机状态模块上线时重新验证缓存', async () => {
  const worker = (await import('../dist/server/index.js')).default;
  for (const path of ['/engine.js', '/local-state.js']) {
    const response = await worker.fetch(new Request('https://example.test' + path));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-cache');
    assert.ok((await response.text()).includes('export'));
  }
});

test('退休时参数与当前记录切换时分开保存，首次切换不编造数值', async () => {
  const { switchModeInputs } = await import('../web/form-model.js');
  const current = { years: '12', extraMonths: '7', balance: '80000' };
  const first = switchModeInputs({}, 'projection', 'snapshot', current);
  assert.deepEqual(first.values, { years: '', extraMonths: '0', balance: '' });
  const second = switchModeInputs(first.cache, 'snapshot', 'projection', {
    years: '35',
    extraMonths: '0',
    balance: '300000',
  });
  assert.deepEqual(second.values, current);
  const third = switchModeInputs(second.cache, 'projection', 'snapshot', current);
  assert.equal(third.values.years, '35');
  assert.equal(third.values.balance, '300000');
});
test('模式分组恢复时过滤无效字段与未知方式', async () => {
  const { sanitizeModeInputs } = await import('../web/form-model.js');
  assert.deepEqual(
    sanitizeModeInputs({
      projection: { years: '12', extraMonths: '0', balance: '1' },
      snapshot: { years: 35 },
      unknown: { years: '9' },
    }),
    { projection: { years: '12', extraMonths: '0', balance: '1' } }
  );
});
test('本机草稿包含两种方式各自输入，刷新后可以继续切换', async () => {
  const { readLocalState, STORAGE_KEYS } = await import('../web/local-state.js');
  const { switchModeInputs } = await import('../web/form-model.js');
  const draft = {
    version: 2,
    fields: { mode: 'snapshot', years: '35', extraMonths: '0', balance: '300000' },
    modeInputs: { projection: { years: '12', extraMonths: '7', balance: '80000' } },
  };
  const state = readLocalState(
    { getItem: (key) => (key === STORAGE_KEYS.draft ? JSON.stringify(draft) : null) },
    'v'
  );
  assert.equal(
    switchModeInputs(state.modeInputs, 'snapshot', 'projection', state.fields).values.years,
    '12'
  );
});

test('补足最低年限情景只补差额，不默认一直缴到退休', () => {
  const p = {
    birth: '1990-01',
    category: 'male',
    current: '2026-12',
    paidMonths: 120,
    balance: 80000,
    base: 8000,
    index: 1,
    months: 117,
    reference: 8000,
    contribution: 8000,
    interest: 0,
    growth: 0,
  };
  const minimum = project({ ...p, strategy: 'minimum' }),
    continuous = project(p);
  assert.equal(minimum.futureMonths, 120);
  assert.equal(minimum.paidMonths, 240);
  assert.equal(minimum.balance, 156800);
  assert.equal(minimum.remaining, 313);
  assert.equal(minimum.eligible, true);
  assert.ok(continuous.total > minimum.total);
  assert.equal(minimum.rows.at(-1).paidMonths, 240);
});
test('已达最低年限的停缴情景不再新增账户供款', () => {
  const r = project({
    birth: '1990-01',
    category: 'male',
    current: '2026-12',
    paidMonths: 240,
    balance: 80000,
    base: 8000,
    index: 1,
    months: 117,
    reference: 8000,
    contribution: 8000,
    interest: 0,
    growth: 0,
    strategy: 'minimum',
  });
  assert.equal(r.futureMonths, 0);
  assert.equal(r.balance, 80000);
  assert.equal(r.paidMonths, 240);
});
test('停缴后的账户按假设利率继续模拟至退休', () => {
  const r = project({
    birth: '1965-01',
    category: 'male',
    current: '2024-02',
    paidMonths: 180,
    balance: 100000,
    base: 8000,
    index: 1,
    months: 139,
    reference: 8000,
    contribution: 8000,
    interest: 4,
    growth: 0,
    strategy: 'minimum',
  });
  assert.equal(r.futureMonths, 0);
  assert.ok(Math.abs(r.balance - 104000) < 0.0001);
});
test('退休前来不及补足的情景仍标记年限不足，不承诺可领取', () => {
  const p = {
    birth: '1965-01',
    category: 'male',
    current: '2025-01',
    paidMonths: 12,
    balance: 0,
    base: 8000,
    index: 1,
    months: 139,
    reference: 8000,
    contribution: 8000,
    interest: 0,
    growth: 0,
  };
  const r = project({ ...p, strategy: 'minimum' });
  assert.equal(r.futureMonths, 1);
  assert.equal(r.eligible, false);
  assert.equal(r.gapMonths, 167);
  assert.throws(() => project({ ...p, strategy: 'bad' }), /情景/);
});

test('载入方案恢复历史输入和缴费年月，不使用显示结果代替', async () => {
  const { scenarioToFields } = await import('../web/scenarios.js');
  const { RULE_VERSION } = await import('../web/engine.js');
  const input = {
    birth: '1990-01',
    category: 'male',
    current: '2026-11',
    retireMonth: '',
    paidMonths: 151,
    balance: 90000,
    base: 8000,
    index: 0.9,
    months: 117,
    reference: 8000,
    contribution: 4800,
    growth: 0,
    interest: 0,
    strategy: 'minimum',
  };
  const fields = scenarioToFields(
    {
      ruleVersion: RULE_VERSION,
      direct: false,
      input,
      total: 999999,
      paidMonths: 240,
      index: 1.2,
      regionCode: 'zhejiang',
    },
    RULE_VERSION,
    '2026-12'
  );
  assert.equal(fields.years, '12');
  assert.equal(fields.extraMonths, '7');
  assert.equal(fields.asOf, '2026-11');
  assert.equal(fields.index, '0.9');
  assert.equal(fields.strategy, 'minimum');
  assert.equal(fields.balance, '90000');
});
test('直接试算恢复退休时输入，兼容旧方案地区文字', async () => {
  const { scenarioToFields } = await import('../web/scenarios.js');
  const { RULE_VERSION } = await import('../web/engine.js');
  const s = {
    ruleVersion: RULE_VERSION,
    direct: true,
    region: '浙江省',
    input: {
      birth: '1990-01',
      category: 'male',
      current: '2026-11',
      paidMonths: 420,
      balance: 300000,
      base: 8000,
      index: 1,
      months: 117,
    },
  };
  const fields = scenarioToFields(s, RULE_VERSION, '2026-12');
  assert.equal(fields.mode, 'snapshot');
  assert.equal(fields.years, '35');
  assert.equal(fields.balance, '300000');
  assert.equal(fields.region, 'zhejiang');
  assert.equal(fields.growth, '0');
});
test('无效方案在载入前被拒绝，不更新当前填写', async () => {
  const { scenarioToFields } = await import('../web/scenarios.js');
  const { RULE_VERSION } = await import('../web/engine.js');
  const s = {
    ruleVersion: RULE_VERSION,
    direct: false,
    input: {
      birth: '1990-01',
      category: 'male',
      current: '2026-11',
      paidMonths: 120,
      balance: 80000,
      base: 8000,
      index: 1,
      months: 117,
      reference: 8000,
      contribution: 8000,
      growth: 0,
      interest: 0,
    },
  };
  for (const change of [
    { ruleVersion: 'old' },
    { input: { ...s.input, months: 0 } },
    { input: { ...s.input, current: '2027-01' } },
    { input: { ...s.input, paidMonths: 12.5 } },
    { input: { ...s.input, category: 'bad' } },
  ])
    assert.throws(() => scenarioToFields({ ...s, ...change }, RULE_VERSION, '2026-12'));
});

// 报告必须忠实展示所选模式实际使用的参数与结果。
import { buildReport } from '../web/report.js';
const reportInput = {
  birth: '1990-01',
  category: 'male',
  current: '2026-11',
  paidMonths: 151,
  balance: 90000,
  base: 8000,
  index: 0.9,
  months: 117,
  reference: 8000,
  contribution: 4800,
  growth: 2,
  interest: 3,
  strategy: 'minimum',
};
test('预测报告区分当前与退休余额，保留原始数据月和假设', () => {
  const r = { ...project(reportInput), input: reportInput, direct: false, region: '浙江省' };
  const text = buildReport(r, new Date('2026-12-05T00:00:00Z'));
  assert.ok(text.startsWith('\ufeff'));
  assert.ok(text.split('\n').length > 20);
  assert.match(text, /记录截至：2026-11 月末/);
  assert.match(text, /当前账户余额：90,000.00 元/);
  assert.match(text, /退休时账户假设：/);
  assert.match(text, /基数增长假设：2%/);
  assert.match(text, /补足退休年最低年限后停缴情景/);
  assert.match(text, /男职工（原60岁）/);
  assert.ok(
    text.includes(
      '两项合计：' +
        r.total.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) +
        ' 元/月'
    )
  );
});
test('直接试算报告不混入隐藏的未来缴费和增长假设', () => {
  const input = { ...reportInput, paidMonths: 420, balance: 300000 };
  const r = {
    ...pension(input),
    input,
    direct: true,
    region: '全国通用',
    retirement: { statutoryDate: 24636, date: 24636, minimum: 20 },
    index: 1,
    base: 8000,
    balance: 300000,
    eligible: true,
  };
  const text = buildReport(r);
  assert.match(text, /退休参数累计缴费：35年/);
  assert.match(text, /退休时账户储存额：300,000.00 元/);
  for (const value of [
    '记录截至：',
    '当前账户余额：',
    '未来月缴费基数：',
    '年基数增长假设：',
    '未来模拟缴费：',
    '停缴情景只作',
    'undefined',
    'NaN',
  ])
    assert.ok(!text.includes(value), value);
});
test('发布产物提供报告模块并要求缓存重新验证', async () => {
  const worker = await import('../dist/server/index.js');
  const res = await worker.default.fetch(new Request('https://test/report.js'));
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /javascript/);
  assert.equal(res.headers.get('cache-control'), 'no-cache');
  assert.match(await res.text(), /export function buildReport/);
});

import { comparisonDifferences, scenarioContext } from '../web/scenarios.js';
const comparePlan = {
  direct: false,
  regionCode: 'zhejiang',
  region: '浙江省',
  input: { ...reportInput },
};
test('方案对比准确标出情景和基数差异，不混入推算后的余额', () => {
  const second = {
    ...comparePlan,
    balance: 999999,
    input: { ...comparePlan.input, strategy: 'continuous', contribution: 8000 },
  };
  assert.deepEqual(comparisonDifferences([comparePlan, second]), ['未来缴费情景', '未来缴费基数']);
  assert.deepEqual(comparisonDifferences([comparePlan]), []);
  assert.deepEqual(comparisonDifferences([]), []);
});
test('直接试算忽略隐藏的记录月和增长参数，明确展示退休参数口径', () => {
  const first = { ...comparePlan, direct: true },
    second = {
      ...first,
      input: { ...first.input, current: '2026-12', growth: 10, interest: 8, contribution: 10000 },
    };
  assert.deepEqual(comparisonDifferences([first, second]), []);
  assert.deepEqual(scenarioContext(first), ['给定退休参数，不推算未来缴费']);
  assert.deepEqual(
    comparisonDifferences([first, { ...second, input: { ...second.input, balance: 100000 } }]),
    ['退休账户储存额']
  );
});
test('混合测算方式明确提示，退休月份按实际选项计算并兼容旧地区文字', () => {
  const second = {
    ...comparePlan,
    direct: true,
    regionCode: undefined,
    input: { ...comparePlan.input, retireMonth: '2054-01' },
  };
  assert.deepEqual(comparisonDifferences([comparePlan, second]), ['测算方式', '退休月份']);
  assert.match(scenarioContext(comparePlan).join(' '), /2026-11 月末/);
  assert.match(scenarioContext(comparePlan).join(' '), /增长假设 2%/);
});

import { splitPaidMonths } from '../web/engine.js';
import { missingPensionFields } from '../web/form-model.js';
import { scenarioToFields } from '../web/scenarios.js';
test('总月数转换无重复追加，并拒绝空值转换后的NaN及小数', () => {
  assert.deepEqual(splitPaidMonths(86), { years: 7, extraMonths: 2 });
  assert.deepEqual(splitPaidMonths(0), { years: 0, extraMonths: 0 });
  for (const n of [NaN, -1, 12.5, 841]) assert.throws(() => splitPaidMonths(n));
});
test('关键记录缺失不能默认按零或指数1处理', () => {
  const fields = {
    birth: '1990-01',
    category: 'male',
    years: '7',
    extraMonths: '2',
    balance: '50000',
    index: '',
    base: '8000',
    months: '117',
    mode: 'projection',
    asOf: '',
    strategy: 'none',
  };
  assert.deepEqual(missingPensionFields(fields), ['平均缴费指数', '记录实际统计截至月份']);
  assert.deepEqual(missingPensionFields({ ...fields, index: '0', asOf: '2026-10' }), []);
  assert.ok(missingPensionFields({ ...fields, strategy: '' }).includes('未来缴费安排'));
});
test('不再缴费不新增年限和供款，仍按退休月检查最低年限', () => {
  const input = {
    ...reportInput,
    paidMonths: 86,
    balance: 50000,
    index: 0.9,
    strategy: 'none',
    growth: 0,
    interest: 0,
    contribution: NaN,
    reference: NaN,
  };
  const result = project(input);
  assert.equal(result.futureMonths, 0);
  assert.equal(result.paidMonths, 86);
  assert.equal(result.balance, 50000);
  assert.equal(result.index, 0.9);
  assert.equal(result.eligible, false);
  assert.equal(result.gapMonths, 154);
});
test('停止供款后余额仍按假设年有效利率计息', () => {
  const result = project({
    birth: '1965-01',
    category: 'male',
    current: '2024-02',
    paidMonths: 180,
    balance: 100000,
    base: 8000,
    index: 1,
    months: 139,
    interest: 4,
    growth: 0,
    strategy: 'none',
  });
  assert.ok(Math.abs(result.balance - 104000) < 0.0001);
  assert.equal(result.futureMonths, 0);
});
test('旧方案标为未核对示例，新记录方案保留数据口径', () => {
  const s = {
    ruleVersion: '2026-12-03.2',
    direct: false,
    input: { ...reportInput, strategy: 'none' },
  };
  assert.equal(scenarioToFields(s, s.ruleVersion, '2026-12').dataBasis, 'example');
  assert.equal(
    scenarioToFields({ ...s, dataBasis: 'records' }, s.ruleVersion, '2026-12').dataBasis,
    'records'
  );
});
test('停缴报告不列出未参与计算的未来供款，保留数据口径和年限不足说明', () => {
  const input = { ...reportInput, strategy: 'none' },
    r = { ...project(input), input, direct: false, dataBasis: 'records', region: '浙江省' };
  const text = buildReport(r);
  assert.match(text, /不再缴费/);
  assert.match(text, /按填写数据试算/);
  assert.match(text, /未满足最低缴费年限/);
  assert.ok(!text.includes('未来月缴费基数：'));
  assert.match(buildReport({ ...r, dataBasis: 'example' }), /非本人退休金/);
});
test('新访客首页不预填个人数据与指数，关键记录字段在折叠设置之前', async () => {
  const { readFile } = await import('node:fs/promises');
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  for (const id of ['birth', 'years', 'balance', 'index', 'base'])
    assert.ok(!new RegExp('<input[^>]*id="' + id + '"[^>]*value=').test(html), id);
  for (const id of ['asOf', 'index', 'base', 'strategy'])
    assert.ok(
      html.indexOf('id="' + id + '"') < html.indexOf('<details class="calculation-settings">'),
      id
    );
  assert.match(html, /id="totalMonths"/);
});

test('人员类别只接受明确定义的选项，不将对象原型属性当成年龄', () => {
  for (const category of ['constructor', 'toString', '__proto__', '', null]) {
    assert.throws(() => retirement('1990-01', category), /人员类别/);
  }
});

test('部署产物中浏览器模块的完整依赖链均可请求并重新验证缓存', async () => {
  const { readFile } = await import('node:fs/promises');
  const names = JSON.parse(await readFile(new URL('../web/modules.json', import.meta.url), 'utf8'));
  const worker = (await import('../dist/server/index.js')).default;
  const queue = ['/', ...names.map((name) => '/' + name)],
    visited = new Set();
  while (queue.length) {
    const path = queue.shift();
    if (visited.has(path)) continue;
    visited.add(path);
    const response = await worker.fetch(new Request('https://example.test' + path));
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('cache-control'), 'no-cache', path);
    const source = await response.text();
    assert.ok(!/__PAGE_HTML__|__BROWSER_MODULES__/.test(source), path);
    if (path !== '/') assert.match(response.headers.get('content-type'), /javascript/);
    for (const match of source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
      const dependency = new URL(match[1], 'https://example.test' + path);
      assert.equal(dependency.origin, 'https://example.test');
      queue.push(dependency.pathname);
    }
  }
  assert.ok(visited.has('/form-model.js'));
  assert.ok(visited.has('/scenarios.js'));
});

import { rebuildScenarios } from '../web/scenarios.js';
import { RULE_VERSION } from '../web/engine.js';
const savedInput = {
  birth: '1990-01',
  category: 'male',
  current: '2026-11',
  retireMonth: '',
  paidMonths: 151,
  balance: 90000,
  base: 8000,
  index: 0.9,
  months: 117,
  reference: 8000,
  contribution: 4800,
  growth: 2,
  interest: 3,
};
const savedPlan = (strategy = 'continuous') => ({
  ruleVersion: RULE_VERSION,
  direct: false,
  dataBasis: 'records',
  regionCode: 'zhejiang',
  input: { ...savedInput, strategy },
  total: 999999,
  basic: -1,
  personal: -1,
  base: 1,
  index: 9,
  paidMonths: 1,
  eligible: true,
  gapMonths: 0,
  retirement: { date: 0 },
});
test('刷新复算三种预测方案，不信任缓存金额、退休月和年限提示', () => {
  for (const strategy of ['continuous', 'minimum', 'none']) {
    const original = savedPlan(strategy);
    const before = structuredClone(original);
    const rebuilt = rebuildScenarios([original], RULE_VERSION, '2026-12');
    assert.equal(rebuilt.rejected, 0);
    const r = rebuilt.scenarios[0];
    const expected = project(original.input);
    for (const key of [
      'total',
      'basic',
      'personal',
      'base',
      'index',
      'paidMonths',
      'eligible',
      'gapMonths',
    ])
      assert.equal(r[key], expected[key], strategy + ': ' + key);
    assert.deepEqual(r.retirement, expected.retirement);
    assert.deepEqual(original, before, '不能覆盖本机的原始记录');
    assert.equal(r.dataBasis, 'records');
  }
});
test('刷新直接试算方案重建金额与领取年限提示，隐藏预测参数不参与', () => {
  const plan = {
    ...savedPlan(),
    direct: true,
    input: { ...savedInput, paidMonths: 120, growth: null, interest: null },
  };
  const { scenarios, rejected } = rebuildScenarios([plan], RULE_VERSION, '2026-12');
  assert.equal(rejected, 0);
  assert.equal(scenarios[0].total, pension(plan.input).total);
  assert.equal(scenarios[0].eligible, false);
  assert.equal(scenarios[0].gapMonths, 120);
  assert.equal(scenarios[0].remaining, 0);
  assert.equal(scenarios[0].balance, plan.input.balance);
});
test('一个方案输入损坏或规则过期不影响其余方案恢复', () => {
  const valid = savedPlan();
  const broken = [
    { ...valid, input: {} },
    { ...valid, direct: 'false' },
    { ...valid, ruleVersion: 'expired' },
    { ...valid, input: { ...valid.input, balance: -1 } },
    { ...valid, input: { ...valid.input, current: '2027-01' } },
  ];
  const { scenarios, rejected } = rebuildScenarios([...broken, valid], RULE_VERSION, '2026-12');
  assert.equal(rejected, broken.length);
  assert.equal(scenarios.length, 1);
  assert.equal(scenarios[0].total, project(valid.input).total);
});
test('跨月刷新仍保留原始记录时点，不把历史方案当成新的缴费记录', async () => {
  const { readLocalState, STORAGE_KEYS } = await import('../web/local-state.js');
  const raw = JSON.stringify([savedPlan('none')]);
  const data = readLocalState(
    { getItem: (key) => (key === STORAGE_KEYS.saved ? raw : null) },
    RULE_VERSION
  );
  const a = rebuildScenarios(data.scenarios, RULE_VERSION, '2026-12').scenarios[0];
  const b = rebuildScenarios(data.scenarios, RULE_VERSION, '2027-01').scenarios[0];
  assert.deepEqual(a, b);
  assert.equal(b.input.current, '2026-11');
  assert.equal(b.dataBasis, 'records');
  const legacy = rebuildScenarios(
    [{ ...savedPlan(), dataBasis: undefined }],
    RULE_VERSION,
    '2026-12'
  );
  assert.equal(legacy.scenarios[0].dataBasis, 'example');
});
