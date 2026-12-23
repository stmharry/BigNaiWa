/* Run with node progress.test.js. Virtual time keeps idle rewards deterministic. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = new vm.Script(fs.readFileSync(__dirname + '/v1/progress.js', 'utf8'));
let now = 0, saved;

function start(localStorage = {
  getItem() { return saved; },
  setItem(key, data) { saved = data; }
}) {
  const window = { addEventListener() {} };
  script.runInNewContext({ window, localStorage, Date: { now: () => now } });
  return window.Workshop;
}

let shop = start();
assert.equal(shop.coins, 0);
assert.equal(shop.buy('tap'), false);
assert.equal(shop.buy('invalid'), false);
shop.earn('tap', 12);
assert.equal(shop.buy('tap'), true);
assert.equal(shop.coins, 0);
shop = start();
assert.equal(shop.value('tap'), 2);
assert.equal(shop.earn('tap', 20), 40);
now += 120000;
assert.equal(shop.buy('idle'), true);
assert.equal(shop.coins, 0);
now += 180000;
assert.equal(shop.buy('idle'), true);
assert.equal(shop.coins, 0);
now += 1250;
assert.equal(shop.tick(), 3);
now += 750;
assert.equal(shop.tick(), 3);
assert.equal(shop.tick(), 0);
now += 7 * 3600000;
shop = start();
assert.equal(shop.offline, 4 * 3600 * 3);
assert.equal(shop.coins, 43206);
assert.equal(start().offline, 0);
for (const [key, item] of Object.entries(shop.catalog)) {
  assert.equal(item.costs.length + 1, item.values.length);
  while (shop.price(key)) {
    shop.earn('tap', shop.price(key));
    const after = shop.coins - shop.price(key);
    assert.equal(shop.buy(key), true);
    assert.equal(shop.coins, after);
  }
  const balance = shop.coins;
  assert.equal(shop.buy(key), false);
  assert.equal(shop.coins, balance);
  assert.equal(start().value(key), item.values.at(-1));
}
// Storage events can still be queued when a suspended tab resumes.
saved = undefined;
const firstTab = start();
firstTab.earn('tap', 100);
const secondTab = start();
firstTab.buy('tap');
assert.equal(secondTab.earn('tap'), 2);
assert.equal(start().coins, 90);
firstTab.buy('tap');
assert.equal(start().coins, 30);
assert.equal(start().level('tap'), 2);

saved = undefined;
const buyer = start();
buyer.earn('tap', 500);
const staleBuyer = start();
buyer.buy('idle');
assert.equal(staleBuyer.buy('idle'), false, 'Never charge a higher price than the one displayed');
now += 5000;
assert.equal(staleBuyer.tick(), 5);
assert.equal(buyer.tick(), 0);
assert.equal(buyer.coins, 465);
now -= 10000;
buyer.tick();
now += 1000;
assert.equal(buyer.tick(), 1, 'Income resumes after a clock correction');

saved = '{"coins":12,"levels":{"godMode":-1,"idle":9,"tap":0.1}}';
shop = start();
assert.equal(shop.value('godMode'), 0);
assert.equal(shop.value('idle'), 0);
assert.equal(shop.value('tap'), 1);
saved = 'broken';
assert.equal(start().coins, 0);
const denied = () => { throw new Error('Storage denied'); };
shop = start({ getItem: denied, setItem: denied });
shop.earn('tap', 12);
assert.equal(shop.writable, false);
assert.equal(shop.buy('tap'), true);
console.log('Workshop purchases, saves, offline rewards and recovery passed.');
