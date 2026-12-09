import assert from 'node:assert/strict';
import test from 'node:test';
import { iphone15, placementsFor } from '../shared/placement.mjs';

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

