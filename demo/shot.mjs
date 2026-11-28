import {chromium} from '/opt/npm-tools/node_modules/playwright/index.mjs';
const b = await chromium.launch({executablePath:'/usr/bin/google-chrome', args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p = await b.newPage({viewport:{width:430,height:760}});
p.on('console', m => { const t=m.text(); if(!/GL Driver|ReadPixels/.test(t)) console.log('console:', t); }); p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://localhost:8123/test.html'); await p.waitForFunction(()=>window.__demo, null, {timeout:60000}); await p.waitForTimeout(3000);
for (const m of ['corridor','chase','variants']) { await p.evaluate(m => window.__demo.setMode(m), m); await p.waitForTimeout(3000); await p.screenshot({path:`shot_${m}.png`}); }
await b.close();
