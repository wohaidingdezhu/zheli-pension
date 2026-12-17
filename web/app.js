// 页面控制器：读取表单 → 纯函数计算 → 渲染与保存；金额公式仅位于 engine.js。
import { buildReport } from '/report.js';
import { STORAGE_KEYS, readLocalState } from '/local-state.js';
import { FIELD_IDS, missingPensionFields, switchModeInputs } from '/form-model.js';
import {
  scenarioToFields,
  rebuildScenarios,
  comparisonDifferences,
  scenarioContext,
} from '/scenarios.js';
import {
  RULE_VERSION,
  retirement,
  retirementPlan,
  minimumYears,
  monthIndex,
  monthText,
  ageText,
  durationText,
  contributionMonths,
  splitPaidMonths,
  suggestedMonths as lookupMonths,
  pension,
  project,
  payment,
} from '/engine.js';
const $ = (id) => document.getElementById(id),
  money = (v) =>
    Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  number = (id) => ($(id).value.trim() === '' ? NaN : Number($(id).value));
const current = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
})
  .format(new Date())
  .slice(0, 7);
const { draft: DRAFT, saved: SAVED, preference: PREF } = STORAGE_KEYS,
  fieldIds = FIELD_IDS;
let latest = null,
  filter = 'all',
  policyItems = [],
  scenarios = [],
  initializing = true,
  modeInputs = {},
  activeMode = 'projection';
const titles = {
  pension: '养老金测算',
  retirement: '退休年龄计算',
  payment: '养老缴费计算',
  policies: '政策观察',
  guide: '养老知识库',
};
const escape = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
function toast(s) {
  $('toast').textContent = s;
  $('toast').classList.add('visible');
  setTimeout(() => $('toast').classList.remove('visible'), 2600);
}
function storageStatus(text) {
  $('localStatus').textContent = text;
}
function loadLocal() {
  $('asOf').max = current;
  let data;
  try {
    data = readLocalState(localStorage, RULE_VERSION);
  } catch {
    data = { remember: false, fields: {}, scenarios: [], warnings: ['storage'] };
  }
  $('rememberLocal').checked = data.remember;
  for (const [id, value] of Object.entries(data.fields)) $(id).value = value;
  if (data.draftPresent && !data.fields.dataBasis) $('dataBasis').value = 'example';
  const rebuilt = rebuildScenarios(data.scenarios, RULE_VERSION, current);
  scenarios = rebuilt.scenarios;
  if (rebuilt.rejected) data.warnings.push('scenarios');
  modeInputs = data.modeInputs ?? {};
  activeMode = $('mode').value;
  storageStatus(
    data.warnings.length
      ? '部分本机记录不可用，已保留能够读取的内容；请核对。'
      : data.draftPresent
        ? '已恢复本机填写内容。'
        : data.remember
          ? '本机记住已开启，填写后自动保存。'
          : '本机记住已关闭。'
  );
}
function syncPerson(fromAge = false) {
  const pairs = [
    ['birth', 'ageBirth'],
    ['category', 'ageCategory'],
    ['years', 'ageYears'],
    ['extraMonths', 'ageExtraMonths'],
  ];
  for (const [pensionId, ageId] of pairs) {
    if ($('mode').value === 'snapshot' && ['years', 'extraMonths'].includes(pensionId)) continue;
    const source = fromAge ? ageId : pensionId,
      target = fromAge ? pensionId : ageId;
    $(target).value = $(source).value;
  }
}
function saveDraft() {
  if (initializing || !$('rememberLocal').checked) return;
  try {
    const fields = Object.fromEntries(fieldIds.map((id) => [id, $(id).value]));
    localStorage.setItem(DRAFT, JSON.stringify({ version: 2, fields, modeInputs }));
    storageStatus('已保存到此浏览器。');
  } catch {
    storageStatus('本机保存失败，当前填写尚未保存。');
    toast('浏览器存储不可用，填写内容未保存');
  }
}
function route() {
  window.scrollTo({ top: 0 });
  const hash = location.hash.slice(1),
    key = Object.hasOwn(titles, hash) ? hash : 'pension';
  document.querySelectorAll('.view').forEach((v) => (v.hidden = v.id !== 'view-' + key));
  document
    .querySelectorAll('[data-nav]')
    .forEach((a) => a.classList.toggle('active', a.dataset.nav === key));
  $('crumb').textContent = titles[key];
  if (key === 'policies' && !policyItems.length) loadPolicies();
}
function suggestMonths() {
  try {
    const r = retirementPlan($('birth').value, $('category').value, $('plannedRetirement').value),
      value = lookupMonths(r.age);
    $('months').value = value ?? '';
    if (value === null) document.querySelector('.calculation-settings').open = true;
    $('monthsHint').textContent =
      value === null
        ? ageText(r.age) + '：非整岁，请填参保地核定计发月数'
        : ageText(r.age) + '：整岁表 ' + value + ' 个月';
  } catch {
    $('months').value = '';
    $('monthsHint').textContent = '请检查出生年月、人员类别和计划退休月份';
  }
}
function syncTotalMonths() {
  try {
    $('totalMonths').value = contributionMonths(number('years'), number('extraMonths'));
  } catch {
    $('totalMonths').value = '';
  }
}
function basisNote() {
  $('basisNote').textContent =
    $('dataBasis').value === 'example'
      ? '当前为示例数据或未核对的旧记录，不是你的个人退休金。选择“按我的社保记录填写”可重新填写。'
      : '请核对累计月数、余额和实际统计月份；缺少平均指数或当地基数时不计算金额。未来缴费、增长率与利率均为假设。';
}
function modeChanged() {
  const direct = $('mode').value === 'snapshot';
  document.querySelectorAll('.projection-field').forEach((e) => (e.hidden = direct));
  $('yearsLabel').textContent = direct ? '退休时累计缴费年限' : '补缴后累计缴费年限';
  $('balanceLabel').textContent = direct ? '退休时个人账户储存额' : '记录中的账户累计储存额';
  document
    .querySelectorAll('.future-contribution')
    .forEach((e) => (e.hidden = direct || $('strategy').value === 'none'));
  syncTotalMonths();
  basisNote();
}
// 任一输入变化都让旧快照失效，防止导出或保存与当前填写不符的金额。
function invalidate() {
  latest = null;
  $('resultMode').textContent = '等待重新计算';
  for (const id of ['total', 'basic', 'personal', 'retireDate', 'totalYears'])
    $(id).textContent = '—';
  $('resultCaption').textContent = '参数已修改，请重新计算';
  $('yearsGap').textContent = '重新计算后显示';
  $('eligibility').textContent = '';
  $('assumption').textContent = '';
  $('basicBar').style.width = '0%';
}
// 校验缺失项 → 转换数字 → 调用引擎 → 成功后生成 latest 快照。
function calculate(e) {
  e?.preventDefault();
  $('pensionError').textContent = '';
  try {
    const direct = $('mode').value === 'snapshot';
    const missing = missingPensionFields(
      Object.fromEntries(fieldIds.map((id) => [id, $(id).value]))
    );
    if (missing.length)
      throw Error('请补充：' + missing.join('、') + '。查不到时可体验示例，不能默认当作真实数据。');
    const paid = contributionMonths(number('years'), number('extraMonths'));
    if (!Number.isFinite(number('months')))
      throw Error('非整岁退休需填写参保地核定的个人账户计发月数');
    const p = {
      birth: $('birth').value,
      category: $('category').value,
      strategy: direct ? 'continuous' : $('strategy').value,
      current: direct ? current : $('asOf').value,
      retireMonth: $('plannedRetirement').value,
      paidMonths: paid,
      years: paid / 12,
      balance: number('balance'),
      base: number('base'),
      index: number('index'),
      months: number('months'),
      reference: number('reference'),
      contribution: number('contribution'),
      growth: number('growth'),
      interest: number('interest'),
    };
    const now = monthIndex(current),
      asOf = monthIndex(p.current),
      r = retirementPlan(p.birth, p.category, p.retireMonth);
    if (r.birth > now) throw Error('出生年月不能晚于当前月份');
    if (asOf > now) throw Error('记录截至月份不能晚于当前月份');
    if (paid > (direct ? r.date : asOf) - r.birth)
      throw Error('累计缴费月数与出生或退休月份不符，请核对');
    const result = direct
      ? {
          ...pension(p),
          retirement: r,
          years: paid / 12,
          balance: p.balance,
          remaining: 0,
          base: p.base,
          index: p.index,
          eligible: paid >= r.minimum * 12,
          gapMonths: Math.max(0, r.minimum * 12 - paid),
        }
      : project(p);
    latest = {
      ...result,
      input: p,
      direct,
      dataBasis: $('dataBasis').value,
      ruleVersion: RULE_VERSION,
      calculated: new Date().toISOString(),
      regionCode: $('region').value,
      region: $('region').options[$('region').selectedIndex].text,
    };
    $('total').textContent = money(result.total);
    $('basic').textContent = '¥ ' + money(result.basic);
    $('personal').textContent = '¥ ' + money(result.personal);
    $('retireDate').textContent = monthText(r.date);
    $('totalYears').textContent = durationText(result.paidMonths);
    $('resultMode').textContent =
      ($('dataBasis').value === 'example' ? '示例 · ' : '按填写数据 · ') +
      (direct ? '退休参数' : '未来名义金额');
    $('resultCaption').textContent =
      ($('dataBasis').value === 'example' ? '示例，非本人数据 · ' : '按填写数据试算 · ') +
      (result.eligible
        ? '仅两项合计，未含地方增发、过渡待遇及年金'
        : '年限尚不足：仅作公式演示，不代表可领取') +
      ' · 计发月数 ' +
      p.months;
    const gap = Math.max(0, r.minimum * 12 - paid);
    $('yearsGap').innerHTML =
      '<strong>' +
      durationText(gap) +
      '</strong><p>距' +
      r.kind +
      '适用最低 ' +
      durationText(r.minimum * 12) +
      '；当前 / 给定累计 ' +
      durationText(paid) +
      '，含已入账补缴。缴够年限后仍需满足退休条件。</p>';
    $('basicBar').style.width = (result.total ? (result.basic / result.total) * 100 : 0) + '%';
    $('eligibility').innerHTML = result.eligible
      ? '<div class="eligible">✓ ' +
        (direct
          ? '按给定年限'
          : result.strategy === 'none'
            ? '按不再缴费情景'
            : result.strategy === 'minimum'
              ? '按补足最低年限情景'
              : '假设连续缴至所选退休月') +
        '，达到最低年限要求</div>'
      : '<div class="eligible ineligible">到所选退休月份仍差 ' +
        durationText(result.gapMonths) +
        '；实际领取时间需另行核定</div>';
    $('assumption').textContent = direct
      ? '使用给定退休参数，不推算未来缴费。所选退休 ' +
        monthText(r.date) +
        '，按' +
        r.minimum +
        '年门槛比较。'
      : '记录截至 ' +
        p.current +
        ' 月末，下月起模拟缴费 ' +
        durationText(result.futureMonths) +
        '，按' +
        (result.strategy === 'none'
          ? '不再缴费'
          : result.strategy === 'minimum'
            ? '补足最低年限'
            : '连续缴费') +
        '情景；推算至 ' +
        monthText(r.date) +
        '（' +
        ageText(r.age) +
        '）。账户约 ' +
        money(result.balance) +
        ' 元，加权平均指数 ' +
        result.index.toFixed(4) +
        '。基数增长 ' +
        p.growth +
        '%，账户利率 ' +
        p.interest +
        '%，均属假设。';
    saveDraft();
  } catch (err) {
    invalidate();
    $('pensionError').textContent = err.message;
    document.querySelector('.calculation-settings').open = true;
    $('resultCaption').textContent = '请修正参数后重新计算';
  }
}
function calculateAge(e) {
  e?.preventDefault();
  $('ageError').textContent = '';
  try {
    const r = retirement($('ageBirth').value, $('ageCategory').value),
      now = monthIndex(current),
      paid = contributionMonths(number('ageYears'), number('ageExtraMonths'));
    if (r.birth > now) throw Error('出生年月不能晚于当前月份');
    if (paid > now - r.birth) throw Error('累计缴费月数超过出生至今月数，请核对');
    const left = Math.max(0, r.date - now),
      gap = Math.max(0, r.minimum * 12 - paid);
    $('ageResult').innerHTML =
      '<div class="result-top">你的法定退休时间</div><div class="age-date">' +
      monthText(r.date) +
      '</div><div class="result-sub">' +
      (left ? '还有 ' + durationText(left) : '已达到法定退休月份') +
      '</div><div class="age-stats"><div>法定退休年龄<b>' +
      ageText(r.age) +
      '</b></div><div>延迟月数<b>' +
      r.delay +
      ' 个月</b></div><div>退休当年最低缴费<b>' +
      durationText(r.minimum * 12) +
      '</b></div><div>按当前已缴还差<b>' +
      durationText(gap) +
      '</b></div></div><div class="age-range">' +
      (r.reform
        ? '弹性年龄边界：' +
          monthText(r.early) +
          ' 至 ' +
          monthText(r.late) +
          '<br>提前按所选年份门槛，延迟按法定退休年份门槛。年龄范围不等于符合办理条件。'
        : '2025年前已达到原法定退休年龄，不适用本次弹性退休办法。') +
      '</div>';
    saveDraft();
  } catch (err) {
    $('ageError').textContent = err.message;
    $('ageResult').textContent = '请修正信息后重新计算';
  }
}
function calculatePay(e) {
  e?.preventDefault();
  $('paymentError').textContent = '';
  try {
    const r = payment(number('payBase'), number('payIndividual'), number('payEmployer'));
    $('payResult').innerHTML =
      '<div class="result-top">每月养老保险缴费合计</div><div class="big-number"><small>¥</small>' +
      money(r.total) +
      '</div><div class="pay-lines"><div><span>个人 / 本人承担</span><strong>¥ ' +
      money(r.individual) +
      '</strong></div><div><span>单位承担</span><strong>¥ ' +
      money(r.employer) +
      '</strong></div><div><span>全年合计（12个月不变）</span><strong>¥ ' +
      money(r.total * 12) +
      '</strong></div></div><p class="age-range">仅计算养老保险。比例由你填写；未自动执行年度缴费上下限。</p>';
    saveDraft();
  } catch (err) {
    $('paymentError').textContent = err.message;
    $('payResult').textContent = '请修正信息后重新计算';
  }
}
function updateRegionNote() {
  $('parameterNote').textContent =
    $('region').value === 'national'
      ? '全国无统一计发基数。此处仅为两项通用模型，须填写当地参数，未包括地方差异和增发。'
      : '浙江年度计发基数与缴费基数须分别核对，示例方式的8,000元仅供体验。2026原文访问受限，不自动代入未经核实金额。';
}
function restoreScenario(index) {
  try {
    const fields = scenarioToFields(scenarios[index], RULE_VERSION, current);
    modeInputs[activeMode] = {
      years: $('years').value,
      extraMonths: $('extraMonths').value,
      balance: $('balance').value,
    };
    for (const [id, value] of Object.entries(fields)) $(id).value = value;
    activeMode = fields.mode;
    modeChanged();
    updateRegionNote();
    syncPerson();
    $('monthsHint').textContent = '已载入方案的计发月数；修改退休年月后需重新核对。';
    calculate();
    calculateAge();
    saveDraft();
    if (latest) {
      window.scrollTo({ top: 0 });
      toast('已按方案原始时点载入并重新计算');
    }
  } catch (error) {
    toast(error.message);
  }
}
function renderScenarios() {
  const differences = comparisonDifferences(scenarios);
  $('comparisonNote').hidden = scenarios.length < 2;
  $('comparisonNote').textContent = differences.length
    ? '方案间不同：' + differences.join('、') + '。金额差异受这些条件共同影响。'
    : '方案的共同条件一致；请结合缴费投入及实际退休条件判断。';
  $('scenarios').innerHTML = scenarios.length
    ? scenarios
        .map(
          (s, i) =>
            '<div class="scenario"><div class="small-title"><small>方案 ' +
            (i + 1) +
            ' · ' +
            escape(s.region || '自定义') +
            '</small><button class="text-btn" data-remove-scenario="' +
            i +
            '" aria-label="删除方案' +
            (i + 1) +
            '">删除</button></div><strong>¥ ' +
            money(s.total) +
            '</strong><p>' +
            (s.dataBasis === 'records' ? '按填写数据试算' : '示例或未核对数据') +
            '</p><p>两项合计 / ' +
            (s.direct
              ? '给定退休参数'
              : s.input.strategy === 'none'
                ? '不再缴费 · 未来名义金额'
                : s.input.strategy === 'minimum'
                  ? '最低年限停缴情景 · 未来名义金额'
                  : '连续缴费 · 未来名义金额') +
            '</p><p>退休月份：' +
            (Number.isInteger(s.retirement?.date) ? monthText(s.retirement.date) : '旧方案未记录') +
            '</p>' +
            scenarioContext(s)
              .map((line) => '<p>' + escape(line) + '</p>')
              .join('') +
            '<p>缴费 ' +
            durationText(s.paidMonths) +
            ' · 指数 ' +
            Number(s.index).toFixed(4) +
            '</p><p>计发基数 ' +
            money(s.base) +
            ' 元</p><p>计发月数 ' +
            escape(s.input.months ?? '未记录') +
            ' 个月</p><small>' +
            (s.eligible ? '按输入满足年限门槛' : '年限不足，仅公式演示') +
            '</small><button class="secondary restore-scenario" data-restore-scenario="' +
            i +
            '" aria-label="载入方案' +
            (i + 1) +
            '">载入并重新计算</button></div>'
        )
        .join('')
    : '<p class="empty">完成测算后，点击「保存对比方案」。旧版本方案不参与当前规则对比。</p>';
  document
    .querySelectorAll('[data-restore-scenario]')
    .forEach(
      (button) => (button.onclick = () => restoreScenario(Number(button.dataset.restoreScenario)))
    );
  document.querySelectorAll('[data-remove-scenario]').forEach(
    (button) =>
      (button.onclick = () => {
        try {
          const next = scenarios.filter((_, i) => i !== Number(button.dataset.removeScenario));
          localStorage.setItem(SAVED, JSON.stringify(next));
          scenarios = next;
          renderScenarios();
          toast('已删除该方案');
        } catch {
          toast('删除失败，本机方案未变更');
        }
      })
  );
}
function exportReport() {
  if (!latest) return toast('请先重新计算有效结果');
  const url = URL.createObjectURL(
      new Blob([buildReport(latest)], { type: 'text/plain;charset=utf-8' })
    ),
    a = document.createElement('a');
  a.href = url;
  a.download = '养老金试算报告.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已导出报告');
}
function renderPolicies() {
  const q = $('policySearch').value.trim(),
    list = policyItems.filter(
      (p) => (filter === 'all' || p.region === filter) && (!q || (p.title + p.summary).includes(q))
    );
  $('policies').innerHTML = list.length
    ? list
        .map(
          (p) =>
            '<article class="panel policy-item"><div class="meta"><span>' +
            (p.region === 'zhejiang' ? '浙江' : '全国') +
            ' · ' +
            escape(p.source) +
            '</span><time>' +
            escape(p.date || '日期见原文') +
            '</time></div><h3>' +
            escape(p.title) +
            '</h3><p>' +
            escape(p.summary || '请阅读原文确认适用范围。') +
            '</p><a href="' +
            escape(p.url) +
            '" target="_blank" rel="noopener">阅读官方原文</a> <span class="tag">' +
            (p.live ? '栏目获取' : '已核验资料') +
            '</span></article>'
        )
        .join('')
    : '<div class="panel empty">没有找到符合条件的政策，请尝试其他关键词。</div>';
}
async function loadPolicies() {
  const button = $('refreshPolicies');
  button.disabled = true;
  $('feedStatus').textContent = '正在检查浙江与全国官方栏目…';
  try {
    const res = await fetch('/api/policies', {
      cache: 'no-store',
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw Error('服务暂不可用');
    const data = await res.json();
    policyItems = data.items;
    $('feedStatus').textContent =
      '检查时间：' +
      new Date(data.checkedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) +
      ' · ' +
      data.sources
        .map(
          (s) =>
            s.name +
            '：' +
            (s.ok ? '获取成功（' + s.count + '条相关链接）' : '获取失败，保留已核验资料')
        )
        .join(' / ');
    renderPolicies();
  } catch {
    $('feedStatus').textContent = '本次动态获取失败，请稍后刷新，或使用下方官方查询入口。';
    if (!policyItems.length)
      $('policies').innerHTML =
        '<div class="panel empty">动态暂不可用。下方可直接打开官方栏目。</div>';
  } finally {
    button.disabled = false;
  }
}
// 初始化期间 saveDraft 不写入存储：先恢复已有草稿，再开始监听用户修改。
loadLocal();
syncPerson();
modeChanged();
updateRegionNote();
renderScenarios();
if (!missingPensionFields(Object.fromEntries(fieldIds.map((id) => [id, $(id).value]))).length)
  calculate();
else {
  $('resultCaption').textContent = '等待真实记录；或点击“体验示例”';
  $('yearsGap').textContent = '填写后显示';
}
if ($('birth').value) calculateAge();
calculatePay();
initializing = false;
window.addEventListener('hashchange', route);
route();
$('pensionForm').addEventListener('submit', calculate);
$('pensionForm').addEventListener('input', (e) => {
  if (['rememberLocal', 'clearLocal'].includes(e.target.id)) return;
  if (e.target.id === 'totalMonths') {
    try {
      const v = $('totalMonths').value.trim() === '' ? NaN : Number($('totalMonths').value),
        parts = splitPaidMonths(v);
      $('years').value = parts.years;
      $('extraMonths').value = parts.extraMonths;
    } catch {
      $('years').value = '';
      $('extraMonths').value = '0';
    }
    syncPerson();
  } else if (['years', 'extraMonths'].includes(e.target.id)) syncTotalMonths();
  invalidate();
  if (['birth', 'category', 'years', 'extraMonths', 'totalMonths'].includes(e.target.id)) {
    syncPerson();
    $('ageResult').textContent = '信息已同步，请重新计算退休时间';
  }
  saveDraft();
});
['birth', 'category', 'plannedRetirement'].forEach((id) =>
  $(id).addEventListener('change', () => {
    suggestMonths();
    invalidate();
    saveDraft();
  })
);
$('strategy').addEventListener('change', () => {
  modeChanged();
  invalidate();
  saveDraft();
});
$('mode').addEventListener('change', () => {
  const next = switchModeInputs(modeInputs, activeMode, $('mode').value, {
    years: $('years').value,
    extraMonths: $('extraMonths').value,
    balance: $('balance').value,
  });
  modeInputs = next.cache;
  activeMode = $('mode').value;
  for (const [id, value] of Object.entries(next.values)) $(id).value = value;
  modeChanged();
  syncPerson();
  invalidate();
  saveDraft();
  toast('已切换方式，请核对对应时点的年限和余额');
});
$('region').addEventListener('change', () => {
  updateRegionNote();
  invalidate();
  saveDraft();
});
function fillBasis(example) {
  const remember = $('rememberLocal').checked;
  $('pensionForm').reset();
  $('rememberLocal').checked = remember;
  $('dataBasis').value = example ? 'example' : 'records';
  if (example)
    for (const [id, value] of Object.entries({
      birth: '1990-01',
      category: 'male',
      years: '10',
      extraMonths: '0',
      balance: '80000',
      base: '8000',
      index: '1',
      reference: '8000',
      contribution: '8000',
      asOf: current,
      strategy: 'continuous',
    }))
      $(id).value = value;
  modeInputs = {};
  activeMode = 'projection';
  modeChanged();
  updateRegionNote();
  suggestMonths();
  syncPerson();
  invalidate();
  if (example) {
    calculate();
    calculateAge();
  } else {
    $('pensionError').textContent = '';
    $('resultCaption').textContent = '等待填写真实记录';
    $('ageResult').textContent = '填写出生年月和人员类别后计算';
    saveDraft();
  }
  toast(example ? '已载入示例，非本人数据' : '已清空示例，请填写本人记录');
}
$('reset').onclick = () => fillBasis(true);
$('dataBasis').onchange = () => fillBasis($('dataBasis').value === 'example');
$('retirementForm').addEventListener('submit', calculateAge);
$('retirementForm').addEventListener('input', (e) => {
  syncPerson(true);
  syncTotalMonths();
  if (['ageBirth', 'ageCategory'].includes(e.target.id)) suggestMonths();
  invalidate();
  $('ageResult').textContent = '信息已修改，请重新计算退休时间';
  saveDraft();
});
$('yearTimeline').innerHTML = [2029, ...Array.from({ length: 10 }, (_, i) => 2030 + i)]
  .map(
    (y) =>
      '<div class="year-step">' +
      (y === 2029 ? '2029及以前' : y) +
      '<b>' +
      durationText(minimumYears(y) * 12) +
      '</b></div>'
  )
  .join('');
$('paymentForm').addEventListener('submit', calculatePay);
$('paymentForm').addEventListener('input', () => {
  $('payResult').textContent = '参数已修改，请重新计算养老缴费';
  saveDraft();
});
$('payType').onchange = () => {
  $('payIndividual').value = $('payType').value === 'employee' ? 8 : 20;
  $('payEmployer').value = $('payType').value === 'employee' ? 16 : 0;
  calculatePay();
};
$('rememberLocal').onchange = () => {
  try {
    localStorage.setItem(PREF, $('rememberLocal').checked ? 'on' : 'off');
    if ($('rememberLocal').checked) saveDraft();
    else {
      localStorage.removeItem(DRAFT);
      storageStatus('本机记住已关闭，草稿已删除。');
    }
    toast($('rememberLocal').checked ? '填写内容将保存在此浏览器' : '已关闭记住填写并删除草稿');
  } catch {
    toast('浏览器本地存储不可用');
  }
};
$('clearLocal').onclick = () => {
  try {
    for (const key of [DRAFT, SAVED, 'zheli-scenarios-v1']) localStorage.removeItem(key);
    localStorage.setItem(PREF, 'off');
    $('rememberLocal').checked = false;
    scenarios = [];
    modeInputs = {};
    renderScenarios();
    storageStatus('已清除本机草稿和方案，记住已关闭。');
    toast('本机草稿和方案已删除；当前表单仍可使用');
  } catch {
    toast('本机存储无法清除');
  }
};
$('saveScenario').onclick = () => {
  if (!latest) return toast('参数修改后，请先重新计算');
  if (scenarios.length >= 3) return toast('最多保存3个方案，请先删除其中一个');
  try {
    const next = [...scenarios, latest];
    localStorage.setItem(SAVED, JSON.stringify(next));
    scenarios = next;
    renderScenarios();
    document.querySelector('.compare-panel').open = true;
    toast('方案已保存至本机，可展开对比');
  } catch {
    toast('本地存储不可用，方案未保存');
  }
};
$('clearScenarios').onclick = () => {
  try {
    localStorage.removeItem(SAVED);
    scenarios = [];
    renderScenarios();
    toast('已清空本机方案');
  } catch {
    toast('无法清空本机方案');
  }
};
$('export').onclick = exportReport;
const dialog = $('sourceDialog');
$('sourcesButton').onclick = $('paramHelp').onclick = () => dialog.showModal();
$('closeDialog').onclick = () => dialog.close();
$('refreshPolicies').onclick = loadPolicies;
$('policySearch').oninput = renderPolicies;
document.querySelectorAll('[data-filter]').forEach(
  (b) =>
    (b.onclick = () => {
      filter = b.dataset.filter;
      document
        .querySelectorAll('[data-filter]')
        .forEach((c) => c.classList.toggle('active', c === b));
      renderPolicies();
    })
);
setInterval(
  () => {
    if (!document.hidden && location.hash === '#policies') loadPolicies();
  },
  30 * 60 * 1000
);
