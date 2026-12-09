import assert from 'node:assert/strict';
import test from 'node:test';
import {runScript} from '../server/run.mjs';

const run = (source, options) => runScript({source, ...options});
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jf2sAAAAASUVORK5CYII=';

test('WidgetDate keeps styling and the data needed by a live preview', async () => {
  const result = await run(`
    const widget = new ListWidget();
    const date = widget.addStack().addDate(new Date('2029-01-02T03:04:05.000Z'));
    date.applyTimerStyle();
    date.font = Font.boldSystemFont(19);
    date.centerAlignText();
    Script.setWidget(widget);
  `);
  assert.equal(result.error, null);
  const date = result.widget.children[0].children[0];
  assert.equal(date.type, 'text');
  assert.equal(date.date, '2029-01-02T03:04:05.000Z');
  assert.equal(date.dateStyle, 'timer');
  assert.equal(date.font.weight, 700);
  assert.equal(date.alignment, 'center');
  assert.match(date.text, /\d+:\d\d/);
});

test('relative dates support named, numeric and localized output', async () => {
  const result = await run(`
    const formatter = new RelativeDateTimeFormatter();
    const today = new Date('2026-04-04T00:00:00Z');
    const yesterday = new Date('2026-04-03T00:00:00Z');
    formatter.locale = 'en';
    formatter.useNamedDateTimeStyle();
    console.log(formatter.string(yesterday, today));
    formatter.useNumericDateTimeStyle();
    console.log(formatter.string(yesterday, today));
    formatter.locale = 'fr';
    formatter.useNamedDateTimeStyle();
    console.log(formatter.string(yesterday, today));
  `);
  assert.equal(result.error, null);
  assert.deepEqual(result.logs.map(log => log.text), ['yesterday', '1 day ago', 'hier']);
});

test('binary data survives a virtual file round trip alongside existing text state', async () => {
  const first = await run(`
    const files = FileManager.local();
    const data = Data.fromString('õ 🦊');
    console.log(data.toBase64String(), data.getBytes(), Data.fromBase64String('***'));
    files.write('/documents/data.txt', data);
  `, {state:{files:{'/documents/old.txt':'legacy'},keys:{}}});
  assert.equal(first.error, null);
  assert.equal(first.logs[0].text, 'w7Ug8J+mig== [195,181,32,240,159,166,138] null');
  const second = await run(`
    const files = FileManager.local();
    console.log(Data.fromFile('/documents/data.txt').toRawString());
    console.log(files.read('/documents/old.txt').toRawString());
    console.log(Data.fromBytes([255]).toRawString('ISO-8859-1'));
  `, {state:first.state});
  assert.equal(second.error, null);
  assert.deepEqual(second.logs.map(log => log.text), ['õ 🦊', 'legacy', 'ÿ']);
});

test('PNG Data becomes an Image with dimensions and survives virtual image storage', async () => {
  const first = await run(`
    const image = Image.fromData(Data.fromBase64String('${png}'));
    if (!(image instanceof Image)) throw Error('Expected Image');
    FileManager.local().writeImage('/documents/photo.png', image);
  `);
  assert.equal(first.error, null);
  const second = await run(`
    const image = Image.fromFile('/documents/photo.png');
    console.log(Data.fromPNG(image).toBase64String());
    console.log(Image.fromData(Data.fromString('image')));
    const widget = new ListWidget();
    widget.addImage(image);
    Script.setWidget(widget);
  `, {state:first.state});
  assert.equal(second.error, null);
  assert.deepEqual(second.logs.map(log => log.text), [png, 'null']);
  const image = second.widget.children[0].image;
  assert.deepEqual(image.size,{width:1,height:1});
  assert.equal(image.src,'data:image/png;base64,'+png);
});

test('Request.load returns Data for binary responses', async () => {
  const result = await run(`
    const data = await new Request('https://example.com').load();
    console.log(data instanceof Data, data.getBytes());
  `, {request:async () => ({statusCode:200,headers:{},url:'https://example.com/',base64:'AP8K'})});
  assert.equal(result.error, null);
  assert.equal(result.logs[0].text, 'true [0,255,10]');
});

test('project modules can import siblings and share a single instance during each run', async () => {
  const modules = [
    {name:'counter.js',source:`const helper = importModule('./step.js'); let count = 0;
      module.exports = () => helper(count += 1);`},
    {name:'step.js',source:`module.exports = value => value * 10;`}
  ];
  const source = `
    const next = importModule('counter');
    console.log(next(), importModule('./counter.js')(), typeof require);
  `;
  for (let i=0;i<2;i++) {
    const result = await run(source, {modules});
    assert.equal(result.error, null);
    assert.equal(result.logs[0].text, '10 20 undefined');
  }
});

test('imports are restricted to uniquely named project scripts', async () => {
  const result = await run(`
    for (const name of ['../other', 'missing', './duplicate.js']) {
      try { importModule(name); } catch (error) { console.log(error.message); }
    }
  `, {modules:[
    {name:'duplicate.js',source:'module.exports = "first";'},
    {name:'duplicate.js',source:'module.exports = "second";'}
  ]});
  assert.equal(result.error, null);
  assert.match(result.logs[0].text, /sibling/i);
  assert.match(result.logs[1].text, /missing.*not found/i);
  assert.match(result.logs[2].text, /duplicate.*ambiguous/i);
});

test('imported runtime errors identify the module while preserving the entry call site', async () => {
  const result = await run('const helper = importModule("helper");\nhelper();', {
    modules:[{name:'helper.js',source:'module.exports = () => {\n  throw Error("failed");\n};'}]
  });
  assert.equal(result.error?.line,2);
  assert.match(result.error?.message,/helper\.js:2.*failed/);
});

test('Device describes the active preview model using its logical and physical dimensions', async () => {
  const result = await run(`
    log(Device.isPhone(), Device.isPad(), Device.screenScale());
    log(Device.screenSize(), Device.screenResolution());
  `, {device:'ipad-pro-11'});
  assert.equal(result.error,null);
  assert.deepEqual(result.logs.map(log=>log.text),[
    'false true 2',
    '{"width":834,"height":1194} {"width":1668,"height":2388}'
  ]);
});

test('Timer handles awaited work, invalidation and callbacks after top-level return', async () => {
  const result = await run(`
    const discarded = Timer.schedule(0, false, () => console.log('discarded'));
    discarded.invalidate();
    await new Promise(resolve => Timer.schedule(10, false, resolve));
    const timer = new Timer();
    timer.timeInterval = 10;
    timer.repeats = true;
    let ticks = 0;
    timer.schedule(async () => {
      if (++ticks === 2) {
        timer.invalidate();
        await new Promise(resolve => Timer.schedule(10, false, resolve));
        console.log('ticks', ticks);
        Script.complete();
      }
    });
  `);
  assert.equal(result.error, null);
  assert.deepEqual(result.logs.map(log => log.text), ['ticks 2']);
});

test('Script.complete clears remaining timers', async () => {
  const result = await run(`
    Timer.schedule(10000, true, () => console.log('unexpected'));
    console.log('complete');
    Script.complete();
  `, {timeout:1000});
  assert.equal(result.error, null);
  assert.deepEqual(result.logs.map(log => log.text), ['complete']);
});

test('callback failures use runtime diagnostics and retain earlier logs', async () => {
  const result = await run(`
    console.log('before timer');
    Timer.schedule(10, false, async () => {
      await Promise.resolve();
      throw new Error('timer failed');
    });
  `);
  assert.equal(result.error?.kind, 'runtime');
  assert.equal(result.error?.message, 'timer failed');
  assert.equal(result.logs[0].text, 'before timer');
});

test('iOS-only services report specific failures in Problems', async () => {
  const result = await run(`
    for (const call of [
      () => new WebView().evaluateJavaScript('true'),
      () => new Notification().schedule(),
      () => new Alert().presentAlert(),
      () => Location.current(),
      () => Calendar.forEvents()
    ]) {
      try { await call(); } catch (error) { console.log(error.message); }
    }
  `);
  assert.equal(result.error, null);
  assert.equal(result.logs.length,5);
  for (const feature of ['WebView.evaluateJavaScript','Notification.schedule','Alert.presentAlert','Location.current','Calendar.forEvents']) {
    assert.ok(result.warnings.some(warning => warning.includes(feature)));
  }
});
