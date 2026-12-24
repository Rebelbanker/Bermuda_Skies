import { chromium } from 'playwright';
import fs from 'node:fs';
const svg = fs.readFileSync(new URL('./icon.svg', import.meta.url), 'utf8');
const b = await chromium.launch({ executablePath: process.env.CHROME });
const p = await b.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
await p.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
await p.screenshot({ path: new URL('./icon-1024.png', import.meta.url).pathname, omitBackground: true, clip: { x: 0, y: 0, width: 1024, height: 1024 } });
await b.close();
