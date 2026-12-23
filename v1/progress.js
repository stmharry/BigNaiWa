/* 蛙幣和升级独立于单局分数。数组第 0 项为初始效果，后面依次是每级效果。 */
(() => {
  'use strict';

  const catalog = {
    tap:      { name: '点金手', costs: [12, 60, 300, 1500, 7500, 37500], values: [1, 2, 4, 8, 16, 32, 64], effect: n => '点击或投放 +' + n + ' 蛙幣' },
    shake:    { name: '摇一摇', costs: [25, 200, 1800], values: [0, 12, 7, 2.4], effect: n => '震动棋盘 · 冷却 ' + n + ' 秒' },
    idle:     { name: '蛙幣工坊', costs: [40, 180, 700, 3000, 12000, 48000], values: [0, 1, 3, 8, 20, 50, 120], effect: n => '每秒自动赚 ' + n + ' 蛙幣' },
    merge:    { name: '合成加成', costs: [90, 450, 2200, 12000], values: [1, 2, 3, 5, 8], effect: n => '合成蛙幣 ×' + n },
    combo:    { name: '连击火花', costs: [160, 850, 4500], values: [0, 2, 5, 10], effect: n => '2.5 秒内连击，每层 +' + n },
    swap:     { name: '交换手套', costs: [65, 360, 2000], values: [0, 20, 8, 3], effect: n => '交换前后两颗 · ' + n + ' 秒' },
    net:      { name: '救援网', costs: [600, 2400, 9500], values: [0, 1, 2, 3], effect: n => '越线自动清除 · 每局 ' + n + ' 次' },
    magnet:   { name: '超级磁铁', costs: [140, 700, 3600], values: [0, 14, 9, 5], effect: n => '吸引同级 · 冷却 ' + n + ' 秒' },
    pick:     { name: '自选角色', costs: [380, 1800, 15000], values: [0, 5, 8, 11], effect: n => '自选手上或下个 · 前 ' + n + ' 级' },
    rain:     { name: '幸运雨', costs: [800, 3200, 14000], values: [0, 20, 10, 5], effect: n => '掉落四对 · 冷却 ' + n + ' 秒' },
    autoRain: { name: '连续雨', costs: [5500], values: [0, 1], effect: () => '持续掉落配对角色' },
    godMode:  { name: '无敌模式', costs: [25000], values: [0, 1], effect: () => '越线不结束 · 自动缩放' }
  };
  const KEY = 'danaiwa.workshop.v1';
  const MAX_IDLE = 4 * 60 * 60;
  let coins = 0, last = Date.now(), writable = true;
  const levels = Object.fromEntries(Object.keys(catalog).map(key => [key, 0]));

  // A foreground tap can arrive before a queued storage event. Reconcile
  // against the latest snapshot before earning, settling idle time or buying.
  let snapshot;
  function read() {
    if (!writable) return;
    let saved, raw;
    try { raw = localStorage.getItem(KEY); }
    catch { writable = false; return; }
    if (raw === snapshot) return;
    snapshot = raw;
    try { saved = JSON.parse(raw); }
    catch { return; }
    if (!saved || !Number.isSafeInteger(saved.coins) || saved.coins < 0) return;
    coins = saved.coins;
    for (const key of Object.keys(catalog)) {
      const n = saved.levels?.[key];
      levels[key] = Number.isInteger(n) && n >= 0 && n <= catalog[key].costs.length ? n : 0;
    }
    last = Number.isSafeInteger(saved.last) ? Math.min(saved.last, Date.now()) : Date.now();
    return true;
  }

  function save() {
    if (writable) {
      snapshot = JSON.stringify({ coins, levels, last });
      try { localStorage.setItem(KEY, snapshot); }
      catch { writable = false; }
    }
    workshop.changed();
  }

  function value(key) { return catalog[key].values[levels[key]]; }
  function price(key) { return catalog[key].costs[levels[key]]; }

  // 用时间戳结算，页面挂起后只补发一次。购买工坊前先按旧速度结算。
  function accrue() {
    const now = Date.now();
    if (now < last) last = now;
    const elapsed = Math.floor((now - last) / 1000);
    if (elapsed < 1) return 0;
    last += elapsed * 1000;
    const amount = Math.min(MAX_IDLE, elapsed) * value('idle');
    coins = Math.min(Number.MAX_SAFE_INTEGER, coins + amount);
    return amount;
  }

  function tick() {
    const updated = read();
    const amount = accrue();
    if (amount) save();
    else if (updated) workshop.changed();
    return amount;
  }

  function earn(key, units = 1, layers = 0) {
    read();
    accrue();
    const amount = value(key) * units + value('combo') * layers;
    coins = Math.min(Number.MAX_SAFE_INTEGER, coins + amount);
    save();
    return amount;
  }

  function buy(key) {
    if (!Object.hasOwn(catalog, key)) return false;
    const cost = price(key);
    tick();
    if (cost !== price(key) || cost === undefined || coins < cost) return false;
    coins -= cost;
    levels[key]++;
    if (key === 'idle') last = Date.now();
    save();
    return true;
  }

  const workshop = window.Workshop = {
    catalog, value, price, earn, buy, tick,
    level: key => levels[key],
    get coins() { return coins; },
    get writable() { return writable; },
    changed() {}, show() {}
  };
  workshop.offline = tick();
  window.addEventListener('storage', event => {
    if (event.key === KEY && read()) workshop.changed();
  });
})();
