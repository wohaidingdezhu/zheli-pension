import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

// 不执行模块，仅让 Node 解析源码；不依赖浏览器或第三方语法检查包。
for (const directory of ['web', 'worker', 'scripts', 'tests']) {
  for (const name of await readdir(directory)) {
    if (!/\.(?:js|mjs)$/.test(name)) continue;
    const result = spawnSync(process.execPath, ['--check', directory + '/' + name], {
      stdio: 'inherit',
    });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
console.log('All JavaScript source files passed syntax checks.');
