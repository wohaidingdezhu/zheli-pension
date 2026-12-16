import { RULE_VERSION, monthText, durationText } from './engine.js';
const money = (v) =>
  Number(v).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// 只使用本次有效测算快照；报告不重新读取表单，不上传数据。
export function buildReport(r, exportedAt = new Date()) {
  const p = r.input;
  return (
    '\ufeff' +
    [
      '浙里养老 · 两项养老金试算报告',
      '导出时间：' + exportedAt.toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }),
      '数据口径：' +
        (r.dataBasis === 'records'
          ? '按填写数据试算，未由本站核验'
          : '示例或未核对数据，非本人退休金'),
      '规则版本：' + RULE_VERSION,
      '参保地区：' + r.region,
      '方式：' +
        (r.direct
          ? '给定退休参数直接试算'
          : r.strategy === 'none'
            ? '从记录次月起不再缴费的情景'
            : r.strategy === 'minimum'
              ? '补足退休年最低年限后停缴情景'
              : '从记录月末连续缴至所选退休月'),
      '出生年月：' +
        p.birth +
        '；类别：' +
        { male: '男职工（原60岁）', female55: '女职工（原55岁）', female50: '女职工（原50岁）' }[
          p.category
        ],
      ...(r.direct
        ? [
            '退休参数累计缴费：' +
              durationText(p.paidMonths) +
              '；退休时账户储存额：' +
              money(p.balance) +
              ' 元',
          ]
        : [
            '记录截至：' +
              p.current +
              ' 月末；已缴：' +
              durationText(p.paidMonths) +
              '；当前账户余额：' +
              money(p.balance) +
              ' 元',
          ]),
      '输入计发基数：' +
        p.base +
        ' 元；' +
        (r.direct ? '平均缴费指数：' : '历史平均缴费指数：') +
        p.index +
        '；核定/整岁计发月数：' +
        p.months,
      ...(!r.direct && r.strategy !== 'none'
        ? ['未来月缴费基数：' + p.contribution + '；指数参考工资：' + p.reference]
        : []),
      ...(!r.direct
        ? ['年基数增长假设：' + p.growth + '%；账户年有效利率假设：' + p.interest + '%']
        : []),
      '法定退休：' +
        monthText(r.retirement.statutoryDate) +
        '；所选退休：' +
        monthText(r.retirement.date),
      ...(!r.direct ? ['未来模拟缴费：' + durationText(r.futureMonths ?? 0)] : []),
      '测算累计缴费：' +
        durationText(r.paidMonths) +
        '；最低要求：' +
        durationText(r.retirement.minimum * 12),
      (r.direct ? '平均缴费指数：' : '加权平均指数：') +
        r.index.toFixed(6) +
        '；退休时计发基数：' +
        money(r.base) +
        ' 元',
      (r.direct ? '退休时账户储存额：' : '退休时账户假设：') + money(r.balance) + ' 元',
      '基础养老金：' + money(r.basic) + ' 元/月',
      '个人账户养老金：' + money(r.personal) + ' 元/月',
      '两项合计：' + money(r.total) + ' 元/月',
      r.eligible
        ? '按输入满足年限门槛，不等于经办核定领取资格'
        : '未满足最低缴费年限，仅公式演示，不代表可领取',
      '各分项先四舍五入至分后相加；地方核定舍入规则可能不同。',
      ...(!r.direct && ['minimum', 'none'].includes(r.strategy)
        ? ['停缴情景只作金额对比，不判断实际停缴资格；在职须按规定参保。']
        : []),
      '不含地方增发、过渡性养老金、年金、退休后待遇调整。' + (r.direct ? '' : '未来金额未扣通胀。'),
      '不足整岁需填写参保地核定计发月数，不用整岁代替。',
      '补缴以入账后年限、账户和指数为准，未再次追加补缴。',
      '全国规则：https://www.beijing.gov.cn/zhengce/zhengcefagui/qtwj/202501/t20250102_3979012.html',
      '弹性退休：https://www.bypc.gov.cn/zfxxgk/bmdwxzjd/bmdw/qrsj/fdzdgknr/lzyj/zcfg/art/2025/art_ed6a0dbb133c4d2ca20b8fc63793aa6f.html',
      '本工具为通用两项规划模型，不是待遇核定结果。',
    ].join('\n') +
    '\n'
  );
}
