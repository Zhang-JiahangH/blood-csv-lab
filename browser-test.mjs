import {chromium,firefox,webkit} from 'playwright-core';
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';

const engine = process.env.BLOOD_BROWSER || 'chrome';

async function launch() {
  if (engine === 'chrome') {
    return chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
  }
  if (engine === 'firefox') return firefox.launch();
  if (engine === 'webkit') return webkit.launch();
  throw new Error('BLOOD_BROWSER must be chrome, firefox or webkit');
}

async function disconnect(page) {
  // WebKit's offline mode prevents even file: navigation. Block HTTP(S) explicitly.
  if (engine === 'webkit') await page.context().route(/^https?:/,route => route.abort('internetdisconnected'));
  else await page.context().setOffline(true);
}

const browser = await launch();
console.log(engine, browser.version());
try {
  await mkdir('test-results',{recursive:true});
  const page = await browser.newPage({viewport:{width:1344,height:925},locale:'en-US'});
  const errors = [], requests = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror',e => errors.push(e.message));
  page.on('console',msg => {if (msg.type() === 'error') errors.push(msg.text().slice(0,300));});
  page.on('request',r => {if (/^https?:/.test(r.url())) requests.push(r.url());});
  // A test double exercises the output path without touching the system clipboard.
  await page.addInitScript(() => Object.defineProperty(navigator,'clipboard',{value:{
    async writeText(value) { window.testClipboard = value; },
  }}));
  await disconnect(page);
  await page.goto(new URL('blood-csv.html',import.meta.url).href);
  const $ = s => page.locator(s);
  const wait = (state = 'ready') => $('body[data-state="' + state + '"]').waitFor();
  const output = () => $('#output').textContent();
  const value = async () => JSON.parse(await output());
  const text = async (source,state = 'ready') => {
    await $('#input').fill(source);
    await wait(state);
  };
  const file = async (name,bytes,state = 'ready') => {
    await $('#file').setInputFiles({name,mimeType:'text/csv',buffer:Buffer.from(bytes)});
    await wait(state);
  };
  const download = async () => {
    const task = page.waitForEvent('download');
    await $('#save').click();
    const data = await task;
    return [data.suggestedFilename(),await readFile(await data.path(),'utf8')];
  };
  const click = async (selector,state = 'ready') => {
    await $(selector).click();
    await wait(state);
  };
  const fits = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  await wait();
  assert.equal((await value())[0].order_id,'00041');
  await page.screenshot({path:'test-results/preview.png',fullPage:true});
  await $('#columns input[type=checkbox]').nth(1).uncheck();
  await wait();
  await $('#columns input[type=text]').first().fill('id');
  await wait();
  assert.deepEqual((await value())[0],{id:'00041',item:'Notebook',note:'Linen, blue'});
  await click('#ts');
  assert.match(await output(),/"id": string/);
  assert.doesNotMatch(await output(),/city|order_id|00041/);
  const [typeFile,ts] = await download();
  assert.equal(typeFile,'orders.d.ts');
  assert.equal(ts,await output());
  await click('#jsonl');
  assert.equal((await output()).split('\n').length,3);
  assert.doesNotMatch(await output(),/city|Oslo|order_id/);
  await click('#none','error');
  assert.ok(await $('#save').isDisabled());
  await click('#all');
  await click('#reset');
  assert.match(await output(),/order_id/);
  await click('#json');
  await file('表格.tsv','编号\t说明\r\n008\t"甲\r\n乙"\n001\t好');
  const expected = [{'编号':'008','说明':'甲\r\n乙'},{'编号':'001','说明':'好'}];
  assert.deepEqual(await value(),expected);
  await click('#jsonl');
  const [filename,ndjson] = await download();
  assert.equal(filename,'表格.jsonl');
  assert.deepEqual(ndjson.split('\n').map(l=>JSON.parse(l)),expected);
  await click('#json');
  await text('a,b\n"x\ny",1\nz','error');
  assert.match(await $('#error').innerText(),/Line 4, column 1/);
  assert.equal(await output(),'');
  assert.ok(await $('#save').isDisabled());
  await $('#jump').click();
  const selection = () => $('#input').evaluate(e => [e.selectionStart,e.value.slice(e.selectionStart,e.selectionEnd)]);
  assert.deepEqual(await selection(),[12,'z']);
  await file('unicode.csv','\uFEFFa,b\r\n😎北"x,x','error');
  await $('#jump').click();
  assert.deepEqual(await selection(),[8,'"']);
  await text('id,id\n01,02','error');
  assert.match(await $('#error').innerText(),/repeats/);
  await $('#jump').click();
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')),'Output name 2');
  await $('#columns input[type=text]').nth(1).fill('second');
  await wait();
  assert.deepEqual(await value(),[{id:'01',second:'02'}]);
  await text('id,id\n03,04');
  assert.deepEqual(await value(),[{id:'03',second:'04'}]);
  await text('a,b\n1,2');
  await $('#header').uncheck();
  await wait();
  assert.deepEqual((await value())[0],{col_1:'a',col_2:'b'});
  await $('#header').check();
  await wait();
  await file('bad.csv',[0xff,0xff],'error');
  assert.match(await $('#error').innerText(),/UTF-8/);
  await file('big.csv',Buffer.alloc(5242881),'error');
  assert.match(await $('#error').innerText(),/5 MiB/);
  await page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['id|note\n001|<img src=x>'],'table.psv'));
    window.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}));
  });
  await wait();
  assert.deepEqual((await value())[0],{id:'001',note:'<img src=x>'});
  assert.equal(await $('#output img').count(),0);
  await text('a,b,c,d,e,f,g,h,i,j\n1,2,3,4,5,6,7,8,9,10');
  await $('#filter').fill('c');
  assert.equal(await $('#columns .field:visible').count(),1);
  await click('#reset');
  assert.equal(await $('#columns .field:visible').count(),10);
  await file('large.csv','id,val\n' + '0007,blue\n'.repeat(12000));
  assert.match(await $('#summary').innerText(),/Preview only/);
  assert.ok((await output()).length < 64100);
  const [largeName,full] = await download();
  assert.equal(largeName,'large.json');
  assert.equal(JSON.parse(full).length,12000);
  await $('#copy').click();
  await page.waitForFunction(() => window.testClipboard);
  assert.equal(await page.evaluate(() => window.testClipboard),full);
  // Interrupt queued work. The previous table must never reappear.
  await $('#input').fill('a,b\n1,2');
  await $('#input').fill('c,d\n3,4');
  await wait();
  assert.deepEqual(await value(),[{c:'3',d:'4'}]);
  await click('#clear','empty');
  assert.equal(await output(),'');
  await click('#example');
  await click('#lang');
  assert.equal((await value())[0]['订单号'],'00041');
  await page.setViewportSize({width:375,height:900});
  await fits();
  await page.screenshot({path:'test-results/mobile.png',fullPage:true});
  await page.setViewportSize({width:320,height:700});
  await click('#ts');
  await fits();
  await text('a,b\n1,2,3','error');
  assert.match(await $('#error').innerText(),/第 2 行/);
  await page.goto(new URL('blood-csv.html?example=repair&lang=en',import.meta.url).href);
  await wait('error');
  assert.match(await $('#error').innerText(),/Line 4, column 10/);
  await $('#jump').click();
  assert.equal((await selection())[1],'"');
  await page.keyboard.press('Space');
  await wait();
  assert.equal((await value())[1].note,'ship today');
  assert.deepEqual(errors,[]);
  assert.deepEqual(requests,[]);
  console.log(engine, 'offline checks passed · 0 HTTP requests · file/drop, repair, projection, types, 12k-row download, copy, EN/中文, mobile');
} finally {
  await browser.close();
}
