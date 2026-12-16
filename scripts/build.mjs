import { readFile, mkdir, writeFile, cp, rm } from 'node:fs/promises';

// 清单同时驱动构建和 Worker 路由，新增模块时无需在两处手工补路径。
const names = JSON.parse(await readFile('web/modules.json', 'utf8'));
if (!Array.isArray(names) || names.some((name) => !/^[a-z][a-z-]*\.js$/.test(name))) {
  throw Error('浏览器模块清单只能包含 web/ 下的 JavaScript 文件名');
}
const modules = Object.fromEntries(
  await Promise.all(names.map(async (name) => ['/' + name, await readFile('web/' + name, 'utf8')]))
);
const [html, css, app, server] = await Promise.all([
  readFile('web/index.html', 'utf8'),
  readFile('web/style.css', 'utf8'),
  readFile('web/app.js', 'utf8'),
  readFile('worker/index.js', 'utf8'),
]);
const page = html.replace('__STYLE__', () => css).replace('__APP__', () => app);
// 先序列化为 JavaScript 字面量，避免源码中的引号或换行破坏 Worker。
const output = server
  .replace(/(['"])__PAGE_HTML__\1/, () => JSON.stringify(page))
  .replace(/(['"])__BROWSER_MODULES__\1/, () => JSON.stringify(modules));
await rm('dist', { recursive: true, force: true });
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
await writeFile('dist/server/index.js', output);
await cp('.openai/hosting.json', 'dist/.openai/hosting.json');
console.log('Built Worker with embedded page and browser modules.');
