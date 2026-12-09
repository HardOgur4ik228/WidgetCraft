import assert from 'node:assert/strict';
import test from 'node:test';
import { deviceProfile, devices, iphone15, openPlacements, placementsFor, widgetSizeFor } from '../shared/placement.mjs';

test('iPhone 15 Home Screen uses two columns of small widgets and a full-width medium slot', () => {
  assert.deepEqual(iphone15,{width:393,height:852});
  const firstRow=placementsFor('small').slice(0,2);
  assert.deepEqual(firstRow.map(({x,y})=>[x,y]),[[27.5,80],[207.5,80]]);
  assert.deepEqual(placementsFor('medium').map(({x,y})=>[x,y]),[[27.5,80],[27.5,276],[27.5,472]]);
});

test('a large widget spans two Home Screen rows and Extra Large stays on iPad', () => {
  assert.deepEqual(placementsFor('large').map(slot=>slot.y),[80,276]);
  assert.deepEqual(placementsFor('extraLarge'),[]);
});

test('inline widget slots are above the Lock Screen clock and other slots are below it', () => {
  const [inline]=placementsFor('accessoryInline');
  const [rectangular]=placementsFor('accessoryRectangular');
  const circular=placementsFor('accessoryCircular');
  assert.ok(inline.y+26 < 180);
  assert.ok(rectangular.y > 260);
  assert.deepEqual(circular.map(slot=>slot.x),[28.5,116.5,204.5,292.5]);
  assert.equal(circular[0].y,rectangular.y);
});

test('device profiles expose their own widget point sizes and preserve the iPhone 15 fallback', () => {
  assert.equal(deviceProfile('unknown').id,'iphone-15');
  assert.deepEqual(widgetSizeFor('small','iphone-se'),{width:148,height:148});
  assert.deepEqual(widgetSizeFor('small','iphone-15-pro-max'),{width:170,height:170});
  assert.deepEqual(widgetSizeFor('extraLarge','ipad-pro-11'),{width:628,height:300});
  assert.equal(widgetSizeFor('extraLarge','iphone-15'),undefined);
});

test('every home and lock slot fits its device and each grid has unique slot IDs', () => {
  const families=['small','medium','large','extraLarge','accessoryCircular','accessoryRectangular','accessoryInline'];
  for(const device of devices) for(const family of families) {
    const slots=placementsFor(family,device.id);
    const size=widgetSizeFor(family,device.id);
    assert.equal(new Set(slots.map(slot=>slot.id)).size,slots.length);
    for(const slot of slots) {
      assert.ok(slot.x>=0 && slot.y>=0 && slot.x+size.width<=device.width && slot.y+size.height<=device.height,
        `${device.id} ${family} ${slot.id} fits`);
    }
  }
});

test('Home Screen placement rejects overlap across sizes and frees the selected widget’s own slot', () => {
  const pins=[{id:'large',family:'large',slot:'row-1-col-1'},{id:'small',family:'small',slot:'row-3-col-2'}];
  assert.deepEqual(openPlacements('small','iphone-15',pins).map(slot=>slot.id),['row-3-col-1']);
  assert.deepEqual(openPlacements('medium','iphone-15',pins),[]);
  assert.deepEqual(openPlacements('small','iphone-15',pins,'small').map(slot=>slot.id),['row-3-col-1','row-3-col-2']);
  assert.ok(openPlacements('extraLarge','ipad-pro-11',[]).length>0);
});

