import { chromium } from 'playwright';
const [,, url, out, w, h] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
await p.goto(url); await p.waitForFunction(() => document.title === 'done', null, { timeout: 20000 }).catch(()=>{});
await p.screenshot({ path: out, fullPage: true }); console.log('errors', errs); await b.close();
