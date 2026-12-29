import {chromium} from 'playwright';import {readFileSync} from 'fs';
const S=process.argv[2],tag=process.argv[3];
const b=await chromium.launch({args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:1000,height:620}});p.setDefaultTimeout(60000);
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&errs.push(m.text()));
if(tag==='before'){const r=(u,f)=>p.route(u,x=>x.fulfill({contentType:'text/javascript',body:readFileSync(S+'/'+f)}));await r('**/js/lightning.js','before_lightning.js');await r('**/js/models/lightning.js','before_model.js');}
await p.goto('http://127.0.0.1:8177/?nopause',{waitUntil:'load'});
await p.waitForFunction(()=>window.__bs&&window.__bs.loadTimes,null,{timeout:60000});
console.log(tag,await p.evaluate(()=>window.__bs.gpu));
const adv=s=>p.evaluate(x=>window.__bs.advance(x),s);
await p.click('[data-aircraft="lightning"]');await adv(.2);await p.click('#btnAir');await adv(.5);
for(let i=0;i<4;i++)await p.keyboard.press('KeyZ');
const shot=async n=>{await p.waitForTimeout(150);await p.screenshot({path:`${S}/shots/${tag}-${n}.png`})};
await p.evaluate(()=>{window.__bs.model.input.throttle=.3});
await adv(1);await shot('level');
await p.keyboard.down('ArrowDown');await adv(.4);await shot('pull');await p.keyboard.up('ArrowDown');await adv(1);
await p.keyboard.down('ArrowRight');await adv(.35);await shot('roll');await p.keyboard.up('ArrowRight');await adv(1);
await p.keyboard.press('KeyG');await adv(3);await shot('gear');
console.log(tag,'errors',errs.length,errs.slice(0,3));await b.close();
