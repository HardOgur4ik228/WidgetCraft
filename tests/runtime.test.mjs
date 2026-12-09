import assert from 'node:assert/strict';
import test from 'node:test';
import { runScript } from '../server/run.mjs';

const run = (source, options = {}) => runScript({ source, ...options });

test('builds a nested widget with dimensions, alignment and styled text', async () => {
  const result = await run(`
    const w = new ListWidget(); w.setPadding(1,2,3,4);
    const s = w.addStack(); s.layoutVertically(); s.centerAlignContent();
    s.size = new Size(100,50);
    const t = s.addText('Hello'); t.font = Font.boldSystemFont(19);
    t.textColor = new Color('#abc', 0.5); t.rightAlignText();
    Script.setWidget(w);
  `);
  assert.equal(result.error, null);
  assert.deepEqual(result.widget.padding, [1,4,3,2]);
  const [stack] = result.widget.children;
  assert.equal(stack.direction, 'column');
  assert.equal(stack.alignment, 'center');
  assert.deepEqual(stack.size, {width:100, height:50});
  assert.equal(stack.children[0].alignment, 'end');
  assert.equal(stack.children[0].font.weight, 700);
  assert.equal(stack.children[0].textColor.alpha, 0.5);
});

test('serializes gradient, drawing commands and a symbol', async () => {
  const result = await run(`
    const w = new ListWidget(); const g = new LinearGradient();
    g.colors = [Color.red(), Color.blue()]; g.locations = [0,1];
    g.endPoint = new Point(1,0); w.backgroundGradient = g;
    const d = new DrawContext(); d.size = new Size(50,20);
    const p = new Path(); p.move(new Point(0,0)); p.addLine(new Point(10,8));
    d.addPath(p); d.strokePath(); w.addImage(d.getImage());
    w.addImage(SFSymbol.named('bolt.fill').image); await w.presentMedium();
  `);
  assert.equal(result.error, null);
  assert.deepEqual(result.widget.backgroundGradient.locations,[0,1]);
  assert.equal(result.widget.children[0].image.commands[0].kind,'path');
  assert.equal(result.widget.children[1].image.name,'bolt.fill');
  assert.ok(result.warnings.some(warning => warning.includes('SFSymbol')));
});

test('awaits Request and masks its authentication in logs', async () => {
  const result = await run(`
    const request = new Request('https://example.com/data?key=private-value');
    request.headers.Authorization = 'Bearer private-value';
    const data = await request.loadJSON(); console.log('private-value', data);
    const w = new ListWidget(); w.addText(data.name); Script.setWidget(w);
  `, { request: async () => ({ statusCode:200, headers:{}, url:'https://example.com/data', text:'{"name":"Real"}' }) });
  assert.equal(result.error,null);
  assert.equal(result.widget.children[0].text,'Real');
  assert.equal(result.network[0].status,200);
  assert.ok(!JSON.stringify([result.network,result.logs]).includes('private-value'));
});

test('keeps files and keys in virtual project storage across runs', async () => {
  const first = await run(`const fm = FileManager.local(); fm.writeString('/documents/hello','file'); Keychain.set('secret','value');`);
  const second = await run(`
    const f = FileManager.local(); const w = new ListWidget();
    w.addText(f.readString('/documents/hello')); w.addText(String(Keychain.contains('secret')));
    Script.setWidget(w);
  `, { state:first.state });
  assert.equal(second.error,null);
  assert.deepEqual(second.widget.children.map(n=>n.text),['file','true']);
});

test('provides config, args, device mode and date formatting without host globals', async () => {
  const result = await run(`
    const f = new DateFormatter(); f.dateFormat = 'yyyy-MM-dd';
    const w = new ListWidget(); w.addText([config.widgetFamily, args.widgetParameter,
      Device.isUsingDarkAppearance(), f.string(new Date(2025,0,2)),
      typeof process, typeof require, typeof fetch].join('|')); Script.setWidget(w);
  `, { family:'accessoryInline', parameter:'parameter', dark:true });
  assert.equal(result.widget.children[0].text,'accessoryInline|parameter|true|2025-01-02|undefined|undefined|undefined');
});

test('reports accurate script lines and unsupported members', async () => {
  const syntax = await run('const x = 1;\nconst y = ;');
  assert.equal(syntax.error.line,2);
  const runtime = await run('const w = new ListWidget();\nw.addGauge()');
  assert.equal(runtime.error.line,2);
  assert.ok(runtime.warnings.some(warning => warning.includes('addGauge')));
});

test('interrupts a busy loop', async () => {
  const result = await run('while (true) {}', { timeout:800 });
  assert.equal(result.error.kind,'timeout');
});