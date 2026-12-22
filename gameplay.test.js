/* ============================================================
 *  玩法自检：复活系统 + 奶粉清场
 *  运行：node gameplay.test.js
 *
 *  覆盖：
 *    · 每累计 2000 分发一枚复活币（跨阈值、不重复发、可累计）
 *    · 复活币只在本局有效，reset() 清零
 *    · 越线时有次数才弹询问屏，没次数直接结算
 *    · revive()：消耗一次、清掉警戒线以上的水果、解除判负、没次数返回 false
 *    · 两只奶粉相撞：一起消失、+500、大字飘分、定格、额外送一枚复活币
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
['game', 'stage', 'overlay', 'scoreBtn', 'scoreLabel', 'score',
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
load('v1/game.js');

let gameOverCalls = 0;
sandbox.window.DanaiwaBoard = { onGameOver() { gameOverCalls++; return 'orig'; } };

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

/* ---------- E. 神奶蛙 → 奶粉 → 清场 ---------- */
console.log('\n[E] 奶粉合成和清场');
function collidePair(tier) {
  G.reset();
  const r = G.FRUITS[tier].r;
  G.state.balls = [G.makeBall(210, 500, tier), G.makeBall(210, 500 - (2 * r + 1), tier)];
  for (let i = 0; i < 180 && G.state.balls.length === 2; i++) G.stepPhysics(1 / 180);
}
eq(G.FRUITS[11].name, '奶粉', '最高级是奶粉');
ok(G.shapeOf(11).parts.length > 1, '奶粉使用轮廓碰撞箱');
collidePair(10);
eq(G.state.balls.length, 1, '两只神奶蛙合成一只');
eq(G.state.balls[0].tier, 11, '合成奶粉');
eq(G.state.score, 66, '合成奶粉获得 66 分');
eq(G.state.revives, 0, '合成奶粉时还不发复活币');
collidePair(11);
eq(G.state.balls.length, 0, '两只奶粉相撞后一起消失');
eq(G.state.score, G.MAX_BONUS, '得分正好是 MAX_BONUS');
eq(G.MAX_BONUS, 500, 'MAX_BONUS 是 500（原来是 100）');
ok(G.state.freeze > 0, '触发了定格（freeze > 0）');
ok(G.state.freeze <= 0.2, '定格时长合理（≤200ms）');
const bigFloat = G.state.floats.filter((f) => f.big);
eq(bigFloat.length, 1, '有且只有一个大字飘分（不会和普通飘字重复）');
eq(bigFloat[0].text, '+500', '大字写的是 +500');
eq(G.state.floats.length, 2, '一共就两行飘字：大字 +500、小字说明');
ok(G.state.floats.some((f) => f.text.indexOf('两个奶粉') >= 0), '还有一行「两个奶粉」说明文字');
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

/* ---------- G. 隐藏摇一摇 ---------- */
console.log('\n[G] 摇一摇解锁、连击和成绩隔离');
G.reset();
let now = 0;
sandbox.performance.now = () => now;
const scoreBtn = els.scoreBtn;
const pressS = () => winListeners.keydown({ code: 'KeyS' });
const advance = frames => { for (let i = 0; i < frames; i++) G.update(1 / 60); };
const best = G.state.best, calls = gameOverCalls;
const piece = G.makeBall(210, 630, 0);
G.state.balls.push(piece);
pressS();
eq(piece.vy, 0, '未解锁时 S 无效');
for (let i = 0; i < 4; i++) scoreBtn.click();
now += 2100;
scoreBtn.click();
eq(piece.vy, 0, '超时重新计数');
for (let i = 0; i < 4; i++) scoreBtn.click();
ok(piece.vy < 0 && scoreBtn.classList.contains('charging'), '第五下弹起水果并开始蓄力');
piece.vy = 0;
pressS();
scoreBtn.click();
eq(piece.vy, 0, '蓄力期间不能重复触发');
G.state.balls = [G.makeBall(80, 500, 0), G.makeBall(85, 500, 0),
                 G.makeBall(300, 500, 1), G.makeBall(305, 500, 1)];
advance(1);
ok(G.state.floats.some(f => f.text === '2 连击！'), '两次碰撞合成触发连击');
advance(150);
ok(!scoreBtn.classList.contains('charging'), '蓄力结束');
pressS();
ok(G.state.balls.every(b => b.vy < 0), '解锁后 S 再次弹起水果');
G.addScore(best + 1);
eq(G.state.best, best, '辅助成绩不更新最高分');
eq(sandbox.localStorage.getItem('danaiwa.best.v1'), String(best), '不覆盖存档');
G.gameOver();
G.settle();
eq(gameOverCalls, calls, '辅助成绩不上榜');
G.reset();
ok(!scoreBtn.classList.contains('unlocked') && !els.game.classList.contains('shaking'), '重开清除摇一摇');
G.addScore(1);
G.gameOver();
eq(gameOverCalls, calls + 1, '重开后恢复普通上榜');

console.log('\n[H] 自由选果');
G.reset();
const pressN = () => winListeners.keydown({ code: 'KeyN' });
pressN();
ok(!els.picker.open && els.pickNext.hidden && els.nextBtn.disabled, '普通局不能选果');
for (let i = 0; i < 5; i++) scoreBtn.click();
const initial = G.state.pending;
pressN();
ok(els.picker.open && !els.pickNext.hidden && !els.nextBtn.disabled, '自由模式按 N 打开选果');
eq(els.pieces.children.length, 12, '12 种角色');
G.tryDrop();
advance(180);
ok(!G.state.balls.length && scoreBtn.classList.contains('charging'), '选果暂停物理、蓄力和投放');
els.pieces.children[10].click();
eq(G.state.pending, initial, '选择下一颗不影响手上这颗');
eq(G.state.next, 10, '可选神奶蛙');
eq(els.pickIcon.src, G.FRUITS[10].file, '右上角预览更新');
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
els.pieces.children[11].click();
eq(G.state.next, 11, '可选奶粉');
els.nextBtn.click();
els.pickRandom.click();
ok(G.state.next <= 4 && G.state.next !== G.state.pending, '随机选择遵循普通规则');
els.nextBtn.click();
G.reset();
ok(!els.picker.open && els.pickNext.hidden && els.nextBtn.disabled, '重开关掉选果并隐藏入口');

console.log('\n[I] 超级磁铁与幸运雨');
const hotkey = code => winListeners.keydown({ code });
const unlock = () => {
  G.reset();
  for (let i = 0; i < 5; i++) scoreBtn.click();
  advance(150);
};
hotkey('KeyM');
hotkey('KeyJ');
advance(2);
ok(els.powers.hidden && !els.magnetBtn.disabled && !G.state.balls.length, '普通局不响应技能快捷键');
unlock();
const left = G.makeBall(50, 480, 1), right = G.makeBall(370, 480, 1);
const odd = G.makeBall(210, 100, 3);
G.state.balls = [left, right, odd];
hotkey('KeyM');
advance(1);
ok(!els.powers.hidden && els.magnetBtn.disabled && !els.rainBtn.disabled, '磁铁与幸运雨独立蓄力');
ok(left.vx > 0 && right.vx < 0 && odd.vx === 0, '磁铁跨场吸引同级角色，不吸引不同等级');
advance(24);
eq(G.state.score, 3, '远距离配对通过真实碰撞合成');
unlock();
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
ok(els.powers.hidden && !G.state.balls.length && !els.magnetBtn.disabled && !els.rainBtn.disabled,
   '重开清除未落下的雨和磁铁效果');
unlock();
G.state.balls = [G.makeBall(100, 82, 7), G.makeBall(315, 82, 8)];
hotkey('KeyJ');
advance(1);
eq(G.state.balls.length, 2, '顶部堵塞则跳过该波');
const savedCalls = gameOverCalls;
G.gameOver();
advance(60);
ok(els.powers.hidden && gameOverCalls === savedCalls, '结算收起技能，不上榜');

console.log('\n[J] 连续雨与无敌模式');
G.reset();
const s = G.state;
const rainMass = () => s.balls.reduce((mass, b) => mass + 2 ** b.tier, 0);
hotkey('KeyG');
hotkey('KeyC');
ok(els.modes.hidden && !s.godMode && !s.autoRain, '普通模式屏蔽两种开关');
unlock();
s.pending = 2;
const queue = s.next;
els.autoRainBtn.click();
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
ok(!s.autoRain && els.modes.hidden, '结束时停雨');

unlock();
els.powers.parentElement = els.stage;
els.godBtn.click();
ok(s.godMode && !s.autoRain, '无敌模式独立开启');
for (let i = 0; i < 12; i++) {
  s.pending = [11, 9, 8, 10][i % 4];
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
ok(!s.over && s.cameraTop < 0 && !s.godMode, '关闭无敌不会立即压缩堆叠');
advance(250);
ok(s.over, '关闭无敌后恢复越线判负');
unlock();
hotkey('KeyG');
s.cameraTop = -800;
advance(280);
eq(s.cameraTop, 0, '清空后镜头回到原比例');
hotkey('KeyC');
G.reset();
advance(90);
ok(!s.godMode && !s.autoRain && !s.balls.length && !s.cameraTop && els.modes.hidden,
   '重开清除无敌、连续雨和缩放');

console.log('\n' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
