import {readFile,mkdir,writeFile,cp,rm} from 'node:fs/promises';
const html=await readFile('web/index.html','utf8'),css=await readFile('web/style.css','utf8'),app=await readFile('web/app.js','utf8'),engine=await readFile('web/engine.js','utf8'),server=await readFile('worker/index.js','utf8'),localState=await readFile('web/local-state.js','utf8');
const report=await readFile('web/report.js','utf8');
const page=html.replace('__STYLE__',()=>css).replace('__APP__',()=>app);
const output=server.replace('"__PAGE_HTML__"',()=>JSON.stringify(page)).replace('"__ENGINE_JS__"',()=>JSON.stringify(engine)).replace('"__LOCAL_STATE_JS__"',()=>JSON.stringify(localState)).replace('"__REPORT_JS__"',()=>JSON.stringify(report));
await rm('dist',{recursive:true,force:true});await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});await writeFile('dist/server/index.js',output);await cp('.openai/hosting.json','dist/.openai/hosting.json');console.log('Built Worker with embedded page and calculator engine.');
