/* ============================================================
 *  玩法自检：复活系统 + 神奶蛙清场
 *  运行：node gameplay.test.js
 *
 *  覆盖：
 *    · 每累计 2000 分发一枚复活币（跨阈值、不重复发、可累计）
 *    · 复活币只在本局有效，reset() 清零
 *    · 越线时有次数才弹询问屏，没次数直接结算
 *    · revive()：消耗一次、清掉警戒线以上的水果、解除判负、没次数返回 false
 *    · 两只神奶蛙相撞：一起消失、+500、大字飘分、定格、额外送一枚复活币
 * ============================================================ */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = __dirname;

function makeCtx() {
  const g = { addColorStop() {} };
  return {
    setTransform() {}, save() {}, restore() {}, scale() {}, rotate() {}, translate() {},
    clearRect() {}, fillRect() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {},
    arc() {}, ellipse() {}, clip() {}, stroke() {}, fill() {}, setLineDash() {},
    drawImage() {}, createLinearGradient: () => g, createRadialGradient: () => g,
    measureText: () => ({ width: 10 }), fillText() {}, strokeText() {},
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1,
    font: '', textAlign: '', textBaseline: '', lineCap: ''
  };
}

function makeEl(id) {
  const el = {
    id, style: {}, textContent: '', width: 680, height: 112,
    hidden: false, disabled: false, offsetWidth: 100, _c: new Set(), _h: {},
    classList: {
      add: (c) => el._c.add(c), remove: (c) => el._c.delete(c), contains: (c) => el._c.has(c)
    },
    getContext: () => el._ctx || (el._ctx = makeCtx()),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 420, height: 700 }),
    addEventListener(t, fn) { el._h[t] = fn; },
    click() { if (el._h.click) el._h.click({ preventDefault() {} }); },
    querySelector: () => ({ textContent: '', style: {}, classList: { add() {}, remove() {} } }),
    children: [], append(...nodes) { this.children.push(...nodes); },
    showModal() { this.open = true; }, close() { this.open = false; },
    setAttribute() {}, focus() {}, select() {}, blur() {}
  };
  return el;
}

const els = {};
['game', 'stage', 'overlay', 'finishDialog', 'finishScore', 'finishCancel', 'finishConfirm', 'shopDialog', 'skillDialog', 'activeCount', 'helpDialog', 'roundStatus', 'roundCoins', 'hint',
 'shakeBtn', 'netBtn', 'swapBtn', 'score',
 'powers', 'magnetBtn', 'rainBtn', 'modes', 'godBtn', 'autoRainBtn',
 'picker', 'pickRandom', 'pickerClose', 'pickCurrent', 'pickQueued', 'pieces', 'nextBtn', 'pickNext', 'pickIcon', 'best', 'finalScore', 'finalBest', 'next', 'chain',
 'soundBtn', 'resetBtn', 'restartBtn', 'revivePrompt', 'overPanel', 'reviveScore',
 'reviveLeft', 'reviveBtn', 'giveUpBtn', 'reviveBadge', 'reviveCount',
 'boardBtn', 'boardBtn2', 'boardModal', 'boardList', 'boardClose', 'boardRefresh',
 'nickInput', 'myNameLabel', 'submitBtn', 'submitBox', 'submitMsg', 'editNameBtn',
 'sponsorModal', 'sponsorBtn', 'sponsorClose', 'sponsorOk'
].forEach((id) => { els[id] = makeEl(id); });
els.revivePrompt.hidden = true;
els.overPanel.hidden = false;
els.reviveBadge.hidden = true;

const winListeners = {};
const sandbox = {
  console, Math, Date, JSON, Object, Array, Number, String, Boolean, Error, isNaN, parseFloat, parseInt,
  performance: { now: () => Date.now() },
  requestAnimationFrame() { return 1; },
  setTimeout, clearTimeout, setInterval, clearInterval,
  document: {
    readyState: 'complete',
    getElementById: (id) => els[id] || null,
    addEventListener() {}, createElement: () => makeEl('tmp'),
    querySelector: () => null, querySelectorAll: () => []
  },
  localStorage: {
    _d: {}, getItem(k) { return this._d[k] ?? null; }, setItem(k, v) { this._d[k] = String(v); }
  },
  addEventListener(t, fn) { winListeners[t] = fn; },
  navigator: {},
  Image: class {
    constructor() { this.width = 512; this.height = 512; this.naturalWidth = 512; }
    set src(v) { this._src = v; if (this.onload) this.onload(); }
    get src() { return this._src; }
  }
};
sandbox.window = sandbox;
sandbox.window.addEventListener = (t, fn) => { winListeners[t] = fn; };
vm.createContext(sandbox);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
load('v1/assets/fruits/parts.js');
load('v1/progress.js');
load('v1/game.js');

let gameOverCalls = 0, submittedScore;
sandbox.window.DanaiwaBoard = { onGameOver(score) { gameOverCalls++; submittedScore = score; return 'orig'; } };

const G = sandbox.window.__DNW__;

let pass = 0, fail = 0;
function ok(cond, label, extra) {
  if (cond) { pass++; console.log('  ✓ ' + label); }
  else { fail++; console.log('  ✗ ' + label + (extra ? '  → ' + extra : '')); }
}
function eq(a, b, label) { ok(a === b, label, 'got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)); }

const ball = (y, r) => ({ x: 200, y, r: r || 30, dead: false, landed: true, overTime: 0, vx: 0, vy: 0, tier: 0 });

console.log('玩法自检：复活 + 清场\n');

/* ---------- A. 复活发放 ---------- */
console.log('[A] 每 2000 分发一枚复活币');
G.reset();
eq(G.state.revives, 0, '开局 0 次');
G.addScore(1999);
eq(G.state.revives, 0, '1999 分还是 0 次');
G.addScore(1);
eq(G.state.revives, 1, '到 2000 分 → 1 次');
G.addScore(1);
eq(G.state.revives, 1, '2001 分不会重复发');
G.addScore(1999);
eq(G.state.revives, 2, '到 4000 分 → 2 次');
G.addScore(2500);
eq(G.state.revives, 3, '一次跨两个阈值（6500 分）→ 3 次');
eq(G.state.reviveGiven, 3, '已发放次数对得上');
eq(els.reviveBadge.hidden, false, '徽章显示出来了');
eq(els.reviveCount.textContent, '×3', '胶囊文案正确');

/* ---------- B. 只在本局有效 ---------- */
console.log('\n[B] 复活币只在本局有效');
G.reset();
eq(G.state.revives, 0, '重开后清零');
eq(G.state.reviveGiven, 0, '发放记录也清零');
eq(els.reviveBadge.hidden, true, '徽章跟着隐藏');

/* ---------- C. 越线时的两屏 ---------- */
console.log('\n[C] 越线时：有次数先问，没次数直接结算');
G.reset();
gameOverCalls = 0;
G.state.balls = [ball(600), ball(300)];
G.gameOver();
eq(els.overlay.classList.contains('show'), true, '遮罩弹出');
eq(els.revivePrompt.hidden, true, '没次数 → 不弹询问屏');
eq(els.overPanel.hidden, false, '直接是结算屏');
eq(gameOverCalls, 1, '成绩已提交');

G.reset();
gameOverCalls = 0;
G.addScore(2000);
G.state.balls = [ball(600), ball(300), ball(120)];
G.gameOver();
eq(els.revivePrompt.hidden, false, '有次数 → 弹询问屏');
eq(els.overPanel.hidden, true, '结算屏让位');
eq(els.reviveScore.textContent, 2000, '询问屏显示本局得分');
eq(els.reviveLeft.textContent, '还剩 1 枚', '显示剩余枚数');
eq(gameOverCalls, 0, '还没提交成绩');

/* ---------- D. revive() 本身 ---------- */
console.log('\n[D] revive()：消耗一次、清掉线上的水果');
G.state.balls = [ball(660, 40), ball(600, 40), ball(120, 40), ball(200, 40), ball(100, 40)];
G.state.balls.forEach((b) => { b.overTime = 1.4; });
G.state.over = true;
eq(G.revive(), true, 'revive() 返回 true');
eq(G.state.revives, 0, '次数扣掉一次');
eq(G.state.over, false, '解除判负');
ok(G.state.balls.every((b) => b.y - b.r >= 148), '留下的全在警戒线以下');
eq(G.state.balls.length, 3, '线上的两颗被清掉');
ok(G.state.balls.every((b) => b.overTime === 0), '越线计时清零');
eq(els.revivePrompt.hidden, true, '询问屏收起');
eq(els.overlay.classList.contains('show'), false, '遮罩收起');
eq(els.reviveBadge.hidden, true, '次数归零 → 徽章隐藏');

eq(G.revive(), false, '没次数时再调返回 false');
eq(G.revive(), false, '没判负时也返回 false');

/* ---------- E. 神奶蛙清场 ---------- */
console.log('\n[E] 两只神奶蛙一起炸掉');
G.reset();
const r10 = G.FRUITS[10].r;
G.state.balls.length = 0;
const wa = G.makeBall(210, 500, 10, 0, 0); wa.landed = true; wa.py = wa.y;
const wb = G.makeBall(210, 500 - (2 * r10 + 0.6), 10, 0, 0); wb.landed = true; wb.py = wb.y;
G.state.balls.push(wa, wb);
eq(G.state.balls.length, 2, '先摆好两只神奶蛙');

let merged = false;
for (let i = 0; i < 60 && !merged; i++) {
  G.stepPhysics(1 / 60);
  if (G.state.balls.length === 0) merged = true;
}
ok(merged, '两只神奶蛙相撞后一起消失');
eq(G.state.score, G.MAX_BONUS, '得分正好是 MAX_BONUS');
eq(G.MAX_BONUS, 500, 'MAX_BONUS 是 500（原来是 100）');
ok(G.state.freeze > 0, '触发了定格（freeze > 0）');
ok(G.state.freeze <= 0.2, '定格时长合理（≤200ms）');
const bigFloat = G.state.floats.filter((f) => f.big);
eq(bigFloat.length, 1, '有且只有一个大字飘分（不会和普通飘字重复）');
eq(bigFloat[0].text, '+500', '大字写的是 +500');
eq(G.state.floats.length, 2, '一共就两行飘字：大字 +500、小字说明');
ok(G.state.floats.some((f) => f.text.indexOf('两个神奶蛙') >= 0), '还有一行「两个神奶蛙」说明文字');
eq(G.state.revives, 1, '额外送了一枚复活币');
eq(els.reviveBadge.hidden, false, '徽章就此出现');

/* ---------- F. 定格会自己结束，不会卡死 ---------- */
console.log('\n[F] 定格会自己结束');
G.reset();
G.state.freeze = 0.13;
G.update(0.05);
ok(G.state.freeze > 0.07 && G.state.freeze < 0.09, '定格在倒计时（0.13 → 约 0.08）');
G.update(0.05);
G.update(0.05);
eq(G.state.freeze, 0, '倒计时结束后归零');
G.update(1 / 60);
eq(G.state.freeze, 0, '之后正常走更新，不报错');

/* ---------- G. 购买摇一摇 ---------- */
console.log('\n[G] 摇一摇解锁、连击和共享排名');
G.reset();
const shop = sandbox.Workshop;
const hotkey = code => winListeners.keydown({ code });
const fund = key => {
  shop.earn('tap', Math.ceil(shop.price(key) / shop.value('tap')));
  ok(shop.buy(key), '购买 ' + key);
};
const max = key => { while (shop.price(key)) fund(key); };
const pressS = () => winListeners.keydown({ code: 'KeyS' });
const advance = frames => { for (let i = 0; i < frames; i++) G.update(1 / 60); };
const best = G.state.best, calls = gameOverCalls;
const piece = G.makeBall(210, 630, 0);
G.state.balls.push(piece);
pressS();
eq(piece.vy, 0, '未解锁时 S 无效');
for (let i = 0; i < 5; i++) els.score.click();
for (const key of 'SJMNGCXB') hotkey('Key' + key);
ok(!G.state.assisted && !G.state.net && !G.state.autoRain && !G.state.godMode && !els.picker.open, '分数和快捷键不能绕过购买');
max('shake');
ok(!G.state.assisted, '购买后仍显示普通局');
els.shakeBtn.click();
ok(piece.vy < 0 && els.shakeBtn.disabled, '购买后弹起角色并开始冷却');
piece.vy = 0;
pressS();
els.shakeBtn.click();
eq(piece.vy, 0, '蓄力期间不能重复触发');
G.state.balls = [G.makeBall(80, 500, 0), G.makeBall(85, 500, 0),
                 G.makeBall(300, 500, 1), G.makeBall(305, 500, 1)];
advance(1);
ok(G.state.floats.some(f => f.text === '2 连击！'), '两次碰撞合成触发连击');
advance(150);
ok(!els.shakeBtn.disabled, '蓄力结束');
pressS();
ok(G.state.balls.every(b => b.vy < 0), '解锁后 S 再次弹起水果');
G.addScore(best + 1);
eq(G.state.best, G.state.score, '技能局更新最高分');
eq(sandbox.localStorage.getItem('danaiwa.best.v1'), String(G.state.score), '技能局最高分写入存档');
G.gameOver();
G.settle();
eq(gameOverCalls, calls + 1, '技能局正常上榜');
eq(submittedScore, G.state.score, '提交完整的技能局分数');
G.reset();
ok(shop.level('shake') === 3 && !G.state.assisted && !els.game.classList.contains('shaking'), '重开清除摇一摇');
G.addScore(1);
G.gameOver();
eq(gameOverCalls, calls + 2, '普通局同样上榜');

console.log('\n[H] 自由选果');
G.reset();
const pressN = () => winListeners.keydown({ code: 'KeyN' });
pressN();
ok(!els.picker.open, '未购买时不能选果');
fund('pick');
const initial = G.state.pending;
pressN();
ok(els.picker.open && !G.state.assisted, '查看选项仍显示普通局');
eq(els.pieces.children.length, 11, '11 种角色');
eq(els.pieces.children.filter(btn => !btn.disabled).length, 5, '初级只能选择前五级');
G.tryDrop();
advance(180);
ok(!G.state.balls.length, '选果暂停投放');
els.pieces.children[10].click();
ok(els.picker.open && G.state.next < 5, '不能越级选果');
els.pickerClose.click();
max('pick');
pressN();
els.pieces.children[10].click();
ok(G.state.assisted, '确认选择后进入技能局');
eq(G.state.pending, initial, '选择下一颗不影响手上这颗');
eq(G.state.next, 10, '可选神奶蛙');
G.tryDrop();
eq(G.state.balls[0].tier, initial, '先投出手上这颗');
eq(G.state.pending, 10, '所选水果接着出现在手上');
ok(G.state.next <= 4, '后续恢复普通掉落池');
advance(30);
els.pickNext.click();
els.pickCurrent.click();
const queued = G.state.next;
els.pieces.children[9].click();
eq(G.state.pending, 9, '也能直接替换手上这颗');
eq(G.state.next, queued, '替换手上这颗保留队列');
G.tryDrop();
const large = G.state.balls[G.state.balls.length - 1];
ok(large.tier === 9 && large.y >= large.rb, '大号水果从场内投放');
els.nextBtn.click();
els.pieces.children[10].click();
els.nextBtn.click();
els.pickRandom.click();
ok(G.state.next <= 4 && G.state.next !== G.state.pending, '随机选择遵循普通规则');
els.nextBtn.click();
G.reset();
ok(!els.picker.open && !G.state.assisted, '重开关掉选果');

console.log('\n[I] 超级磁铁与幸运雨');
const fresh = () => {
  G.reset();
  advance(150);
};
hotkey('KeyM');
hotkey('KeyJ');
advance(2);
ok(!els.magnetBtn.disabled && !G.state.balls.length, '未购买时不响应技能快捷键');
max('magnet');
max('rain');
fresh();
const left = G.makeBall(50, 480, 1), right = G.makeBall(370, 480, 1);
const odd = G.makeBall(210, 100, 3);
G.state.balls = [left, right, odd];
hotkey('KeyM');
advance(1);
ok(els.magnetBtn.disabled && !els.rainBtn.disabled, '磁铁与幸运雨独立蓄力');
ok(left.vx > 0 && right.vx < 0 && odd.vx === 0, '磁铁跨场吸引同级角色，不吸引不同等级');
advance(24);
eq(G.state.score, 3, '远距离配对通过真实碰撞合成');
fresh();
const initialNext = G.state.next;
G.state.pending = 10;
els.rainBtn.click();
advance(1);
eq(G.state.balls.length, 2, '第一波成对落下');
ok(G.state.balls.every(b => b.tier === 2), '大号角色触发时最多下三级角色');
hotkey('KeyJ');
advance(1);
eq(G.state.balls.length, 2, '连按不叠加同一轮雨');
pressN();
const fill = els.rainBtn.style.backgroundSize;
advance(320);
eq(els.rainBtn.style.backgroundSize, fill, '选角暂停幸运雨和冷却');
eq(G.state.balls.length, 2, '选角期间没有新角色落下');
els.pickerClose.click();
hotkey('KeyM');
advance(180);
eq(G.state.balls.reduce((mass, b) => mass + 2 ** b.tier, 0), 32, '四波共八颗，合成前后等级总量守恒');
ok(G.state.score > 0 && G.state.floats.some(f => f.combo), '两种技能组合可触发连击');
ok(G.state.pending === 10 && G.state.next === initialNext, '不消耗手上和下一颗');
advance(130);
ok(!els.rainBtn.disabled && !els.magnetBtn.disabled, '技能冷却结束');
els.magnetBtn.click();
hotkey('KeyJ');
advance(1);
ok(els.rainBtn.disabled && els.magnetBtn.disabled, '冷却后能再次同时触发');
G.reset();
advance(300);
ok(!G.state.balls.length && !els.magnetBtn.disabled && !els.rainBtn.disabled,
   '重开清除未落下的雨和磁铁效果');
fresh();
G.state.balls = [G.makeBall(100, 82, 7), G.makeBall(315, 82, 8)];
hotkey('KeyJ');
advance(1);
eq(G.state.balls.length, 2, '顶部堵塞则跳过该波');
const savedCalls = gameOverCalls;
G.addScore(10);
G.gameOver();
advance(60);
ok(gameOverCalls === savedCalls + 1 && submittedScore === 10, '幸运雨结算正常上榜');

console.log('\n[J] 连续雨与无敌模式');
G.reset();
const s = G.state;
const rainMass = () => s.balls.reduce((mass, b) => mass + 2 ** b.tier, 0);
hotkey('KeyG');
hotkey('KeyC');
ok(!s.godMode && !s.autoRain, '未购买时屏蔽两种开关');
fund('autoRain');
fund('godMode');
fresh();
s.pending = 2;
const queue = s.next;
els.boardModal.classList.add('show');
hotkey('KeyC');
G.tryDrop();
advance(120);
ok(!s.autoRain && !s.balls.length, '查看排行榜时拦截技能和投放');
els.boardModal.classList.remove('show');
els.autoRainBtn.click();
els.boardModal.classList.add('show');
advance(120);
eq(s.balls.length, 0, '查看排行榜时暂停连续雨');
els.boardModal.classList.remove('show');
advance(136);
eq(rainMass(), 48, '连续雨超过四波，按间隔落下六对三级角色');
ok(s.pending === 2 && s.next === queue && !s.godMode, '连续雨独立运行，不消耗队列');
pressN();
hotkey('KeyG');
advance(100);
ok(!s.godMode && rainMass() === 48, '选角期间暂停雨和快捷键');
els.pickerClose.click();
hotkey('KeyC');
advance(90);
eq(rainMass(), 48, '关闭连续雨后不再生成');
hotkey('KeyC');
advance(1);
eq(rainMass(), 56, '重新开启立即下雨');
G.gameOver();
ok(!s.autoRain, '结束时停雨');

fresh();

els.godBtn.click();
ok(s.godMode && !s.autoRain, '无敌模式独立开启');
for (let i = 0; i < 12; i++) {
  s.pending = [10, 9, 8, 7][i % 4];
  s.aimX = i % 2 ? 170 : 250;
  G.tryDrop();
  advance(52);
}
advance(120);
ok(!s.over && !s.danger && s.cameraTop < -200, '堆高后向上扩展，越线仍能继续');
ok(s.balls.every(b => b.y - b.rb >= s.cameraTop - 1), '缩放后整个塔都在画面内');
const scale = 700 / (700 - s.cameraTop);
s.pending = 0;
els.stage._h.pointermove({ pointerType: 'mouse', clientX: 210 + scale * 80 });
ok(Math.abs(s.aimX - 290) < 0.01, '缩放后指针和落点一致');
hotkey('KeyC');
advance(1);
ok(s.balls.filter(b => b.y < 0 && b.tier === 0).length === 2, '雨从新高度投放');
hotkey('KeyC');
hotkey('KeyG');
const beforeEnd = gameOverCalls;
G.addScore(20);
ok(!s.over && s.cameraTop < 0 && !s.godMode, '关闭无敌不会立即压缩堆叠');
advance(250);
ok(s.over, '关闭无敌后恢复越线判负');
ok(gameOverCalls === beforeEnd + 1 && submittedScore === s.score, '使用无敌和连续雨后正常上榜');
fresh();
hotkey('KeyG');
s.cameraTop = -800;
advance(280);
eq(s.cameraTop, 0, '清空后镜头回到原比例');
hotkey('KeyC');
G.reset();
advance(90);
ok(!s.godMode && !s.autoRain && !s.balls.length && !s.cameraTop,
   '重开清除无敌、连续雨和缩放');

console.log('\n[K] 交换、救援和连击');
fund('swap');
const before = [s.pending, s.next];
hotkey('KeyX');
ok(s.assisted && s.pending === before[1] && s.next === before[0], '交换手上与队列');
els.swapBtn.click();
eq(s.pending, before[1], '冷却期间不能换回');
G.reset();
fund('net');
els.netBtn.click();
ok(s.net && !s.assisted, '未触发救援仍显示普通局');
s.balls = [ball(600), ball(110)];
G.gameOver();
ok(s.assisted && !s.over && !s.net && s.balls.length === 1 && s.savesUsed === 1, '自动救援清顶部并消耗一次机会');
hotkey('KeyB');
G.addScore(11);
G.gameOver();
ok(s.over, '机会用尽后正常判负');
eq(submittedScore, s.score, '救援后继续计算最终得分');
G.reset();
fund('combo');
fund('merge');
const balance = shop.coins;
G.addScore(3);
G.addScore(3);
eq(shop.coins - balance, 14, '合成加倍、第二次连击奖励两蛙幣');
advance(160);
G.addScore(3);
eq(shop.coins - balance, 20, '超时后连击重置');
eq(s.roundCoins, 20, '本局奖励仅包括投放与合成');
ok(!s.assisted && s.score === 9 && s.savesUsed === 0, '收益强化不改变得分和排名资格，救援次数重置');

sandbox.localStorage.setItem('danaiwa.best.v1', '90000');
G.addScore(15000);
eq(G.state.best, 90000, '旧标签页不会覆盖别处刷新的最高分');
eq(sandbox.localStorage.getItem('danaiwa.best.v1'), '90000', '保留较高的存档');

const random = Math.random;
try {
  Math.random = () => 0;
  G.reset();
  eq(s.pending, 0, '固定随机数先抽中第一级');
  eq(s.next, 1, '连续相同随机数也能避开手上的等级');
  G.tryDrop();
  eq(s.next, 0, '后续正常补位');
} finally {
  Math.random = random;
}

console.log('\n[L] 输入、手动结算与安全投放');
const keydown = code => winListeners.keydown({ code, preventDefault() {} });
G.reset();
const beforeFinish = gameOverCalls;
hotkey('KeyG');
G.addScore(9000);
keydown('KeyR');
ok(els.finishDialog.open && s.score === 9000 && !s.over, 'R 暂停并确认结算');
els.finishCancel.click();
ok(!els.finishDialog.open && s.godMode && s.score === 9000, '取消后保留无敌模式和分数');
els.resetBtn.click();
els.finishConfirm.click();
G.settle();
ok(s.over && !s.godMode && gameOverCalls === beforeFinish + 1 && submittedScore === 9000, '无敌局只提交一次');
eq(G.revive(), false, '结算后不可使用复活币再次提交');
keydown('KeyR');
ok(s.score === 0 && gameOverCalls === beforeFinish + 1, '已结算后 R 重开不重复提交');
G.reset();
G.addScore(2500);
G.gameOver();
keydown('KeyR');
els.finishConfirm.click();
ok(s.over && submittedScore === 2500 && gameOverCalls === beforeFinish + 2, '复活提示期间也可确认结算');

G.reset();
for (const button of [1,2]) els.stage._h.pointerdown({ pointerType:'mouse', button, clientX:210 });
eq(s.balls.length, 0, '鼠标中键和右键不能投放');
G.reset();
s.pending = 10;
for (let i = 0; i < 30; i++) keydown('ArrowRight');
const edge = s.aimX;
keydown('ArrowLeft');
ok(Math.abs(edge - (409.5 - G.FRUITS[10].r * G.shapeOf(10).rb)) < 0.01 && s.aimX === edge - 14, '大角色到达墙边后立即能反向移动');

G.reset();
s.pending = 10;
const obstruction = G.makeBall(210, 156 + G.FRUITS[7].r, 7);
obstruction.landed = true;
s.balls = [obstruction];
const wallet = shop.coins;
G.tryDrop();
ok(s.balls.length === 1 && s.ready && s.pending === 10 && wallet === shop.coins, '顶部被挡住时不重叠投放、不扣队列、不发奖励');
s.balls = [];
G.tryDrop();
eq(s.balls.length, 1, '空位恢复后可以正常投放');

for (const net of [true,false]) {
  G.reset();
  if (net) els.netBtn.click();
  else G.addScore(2000);
  const falling = G.makeBall(80, 62, 0, 0, 130);
  s.balls = [falling, ball(110), ball(600)];
  G.gameOver();
  if (!net) G.revive();
  ok(!s.over && s.balls.includes(falling) && s.balls.length === 2, (net ? '救援网' : '复活') + '保留刚投下的角色');
}

// Isolate the contact tolerance with one circular part per test piece.
for (const gap of [0.1, 0.79, 0.9]) {
  G.reset();
  const pair = [100, 134 + gap].map(x => G.makeBall(x, 400, 0));
  for (const b of pair) { b.parts = [[0, 0, 1]]; b.rb = b.r; }
  s.balls = pair;
  G.stepPhysics(1 / 180);
  eq(s.balls.length, gap < 0.8 ? 1 : 2, '同级合成间隙 ' + gap);
}

for (const button of ['shakeBtn', 'magnetBtn', 'rainBtn']) {
  G.reset();
  const stuck = G.makeBall(210, 90, 0);
  stuck.landed = true;
  stuck.overTime = 1.2;
  s.balls = [stuck];
  els[button].click();
  advance(1);
  eq(stuck.overTime, 1.2, button + ' 暂停越线计时，不清空');
  stuck.y = 400;
  advance(1);
  ok(stuck.overTime < 1.2, '返回安全区后计时恢复');
}

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
