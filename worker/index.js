// 构建时嵌入页面和明确列出的浏览器模块；请求不能指定磁盘路径。
const HTML = '__PAGE_HTML__';
const BROWSER_MODULES = '__BROWSER_MODULES__';
export const SOURCES = [
  {
    name: '浙江税务',
    region: 'zhejiang',
    url: 'https://zhejiang.chinatax.gov.cn/col/col13314/index.html',
  },
  { name: '中国政府网', region: 'national', url: 'https://www.gov.cn/zhengce/zuixin/' },
];
const verified = [
  {
    region: 'national',
    source: '全国人大常委会 · 政府转载',
    date: '2024-09-13',
    title: '渐进式延迟法定退休年龄的决定',
    summary: '2025年起调整法定退休年龄；2030年起逐步提高职工最低缴费年限。',
    url: 'https://www.beijing.gov.cn/zhengce/zhengcefagui/qtwj/202501/t20250102_3979012.html',
  },
  {
    region: 'zhejiang',
    source: '国家税务总局浙江省税务局',
    date: '2025-12-11',
    title: '浙江省2025年社会保险费缴费基数上下限标准',
    summary: '历史标准：下限4,986元/月，上限25,299元/月。仅适用于2025年度，不作为2026年现行参数。',
    url: 'https://zhejiang.chinatax.gov.cn/art/2025/12/11/art_13314_645797.html',
  },
  {
    region: 'national',
    source: '济南市人力资源和社会保障局',
    date: '2026-08-25',
    title: '退休待遇如何计算？',
    summary: '基础养老金与个人账户养老金的计算方式；涉及过渡性养老金的情形需按当地规定核定。',
    url: 'https://jnhrss.jinan.gov.cn/col126021/art/2025/art_126021_4812880.html',
  },
  {
    region: 'national',
    source: '上海市人力资源和社会保障局',
    date: '2021-10-15',
    title: '计发月数是139，只能领139个月养老金吗？',
    summary: '计发月数是计算个人账户养老金的参数，并非基本养老金领取期限。',
    url: 'https://rsj.sh.gov.cn/trdhy_17355/20211015/t0035_1403121.html',
  },
];
function clean(s) {
  return s
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}
function isoDate(parts) {
  if (!parts) return '';
  const [year, month, day] = parts.map(Number),
    date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 2000 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return '';
  return [year, String(month).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
}
function articleDate(html, match, url) {
  const path = url.pathname.match(/\/art\/(20\d{2})\/(\d{1,2})\/(\d{1,2})\//);
  if (path) return isoDate(path.slice(1));
  // 只读当前列表项，不能借用前后文章的日期。
  const before = html.slice(0, match.index).toLowerCase(),
    start = before.lastIndexOf('<li'),
    closed = before.lastIndexOf('</li');
  if (start < 0 || start < closed) return '';
  const end = html.toLowerCase().indexOf('</li', match.index);
  if (end < 0 || end - start > 12000) return '';
  const row = html.slice(start, end).replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, '');
  const date = row.match(/(20\d{2})[-/年](\d{1,2})[-/月](\d{1,2})/);
  return date ? isoDate(date.slice(1)) : '';
}
export function parsePolicies(html, source) {
  const found = [];
  for (const match of html.matchAll(/<a\b([^>]*?)>([\s\S]*?)<\/a>/gi)) {
    const attrs = match[1],
      href = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
    const title = clean(attrs.match(/\btitle\s*=\s*["']([^"']+)["']/i)?.[1] || match[2]);
    if (
      !href ||
      !/(养老金|养老保险|社保|社会保险|退休)/.test(title) ||
      title.length < 9 ||
      title.length > 180
    )
      continue;
    try {
      const u = new URL(href, source.url);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') continue;
      if (
        u.hostname !== new URL(source.url).hostname ||
        !/(art\/|content_|\/content\/)/.test(u.pathname)
      )
        continue;
      const date = articleDate(html, match, u);
      found.push({
        title,
        url: u.href,
        region: source.region,
        source: source.name,
        date,
        summary: '从官方栏目获取的相关链接，具体条件、施行日期及效力状态请阅读原文。',
        live: true,
      });
    } catch {}
  }
  return [...new Map(found.map((p) => [p.url, p])).values()].slice(0, 25);
}
// 仅缓存官方政策；请求和响应都不包含个人测算数据。
let cached = null,
  expires = 0;
export async function policies(fetcher = fetch) {
  if (cached && Date.now() < expires) return cached;
  const statuses = await Promise.all(
    SOURCES.map(async (source) => {
      try {
        const res = await fetcher(source.url, {
          signal: AbortSignal.timeout(10000),
          headers: { Accept: 'text/html', 'User-Agent': 'ZheliPension/1.0 policy-link-reader' },
        });
        if (!res.ok) throw Error('HTTP ' + res.status);
        const html = await res.text();
        if (!/<a\b/i.test(html) || /人机验证|captcha|Access Denied|403 Forbidden/i.test(html))
          throw Error('来源拒绝访问或结构变化');
        const items = parsePolicies(html, source);
        return { name: source.name, ok: true, count: items.length, items };
      } catch {
        return { name: source.name, ok: false, count: 0, items: [] };
      }
    })
  );
  const items = [
    ...new Map([...statuses.flatMap((s) => s.items), ...verified].map((p) => [p.url, p])).values(),
  ].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const body = {
    checkedAt: new Date().toISOString(),
    items,
    sources: statuses.map(({ items, ...s }) => s),
  };
  cached = body;
  expires = Date.now() + 60000;
  return body;
}
export default {
  async fetch(request) {
    const path = new URL(request.url).pathname;
    const headers = {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self' https://*.chatgpt.com https://chatgpt.com; base-uri 'none'; form-action 'self'",
    };
    if (request.method !== 'GET')
      return new Response('Method not allowed', { status: 405, headers });
    if (path === '/api/policies')
      return Response.json(await policies(), {
        headers: { ...headers, 'Cache-Control': 'no-store' },
      });
    if (Object.hasOwn(BROWSER_MODULES, path))
      return new Response(BROWSER_MODULES[path], {
        headers: {
          ...headers,
          'Content-Type': 'text/javascript;charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    if (path === '/favicon.ico') return new Response(null, { status: 204 });
    if (path !== '/') return new Response('Not found', { status: 404, headers });
    return new Response(HTML, {
      headers: {
        ...headers,
        'Content-Type': 'text/html;charset=utf-8',
        'Cache-Control': 'no-cache',
      },
    });
  },
};
