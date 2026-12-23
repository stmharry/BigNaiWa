/* ============================================================
 *  合成大奶娃 · Suika Game
 *  纯原生 HTML + CSS + JavaScript，无任何依赖。
 *
 *  物理：PBD（位置约束求解）—— 3 个子步 × 6 次迭代，
 *        静止堆叠稳定，不抖动。
 *  玩法：相同水果接触即合成高一级水果；顶到警戒线超时判负。
 * ============================================================ */
(function () {
  'use strict';

  /* ---------------------------------------------------------
   *  常量
   * ------------------------------------------------------- */

  const W = 420;             // 逻辑宽度
  const H = 700;             // 逻辑高度
  const WALL = 10;           // 左右墙厚
  const DROP_Y = 74;         // 待投放水果的高度
  const DANGER_Y = 142;      // 警戒线

  const GRAVITY   = 2600;    // px/s²
  const SUBSTEPS  = 3;       // 每帧物理子步
  const ITER      = 6;       // 每个子步的约束迭代次数
  const DROP_MS   = 360;     // 两次投放的最小间隔
  const OVER_LIMIT = 1.5;    // 越线持续多少秒判负
  const REST_SPEED = 140;    // 线上方且速度低于它才算“卡住”（被弹飞路过的不算）
  const REST_SPEED2 = REST_SPEED * REST_SPEED;

  const MAX_BONUS = 500;     // 两只神奶蛙相撞的奖励分
                             // （原来是 100 —— 合出全游戏最难的东西只给 100 分，太寒酸；
                             //  而且它同时清掉两块最大的水果、相当于救一条命，值这个价）
  const MAX_MERGE_GIVES_REVIVE = true;  // 两只神奶蛙一起炸掉时，额外送一枚复活币
  const FREEZE_MS = 130;     // 清场时的定格，让这一下有重量
  const REVIVE_STEP = 2000;  // 每累计多少分，发一枚复活币
  const MERGE_PAD = 0.8;     // 合成判定的接触容差（px）

  /* —— Q 弹手感 —— */
  const RESTITUTION      = 0.38;  // 球与球之间的弹性
  const WALL_RESTITUTION = 0.45;  // 撞墙 / 撞地面的弹性
  const REST_THRESHOLD   = 55;    // 撞击速度低于此值不反弹（保证堆叠稳、不抖）
  const FRICTION         = 0.955; // 接触时的切向摩擦（每个子步）
  const SQUASH_DECAY     = 9;     // 挤压回弹速度
  const SQUASH_MAX       = 0.30;  // 最大挤压变形

  /* 水果链：索引越大越大
     file : assets/fruits/ 下的贴图（由 tools/normalize_assets.py 统一生成）
     c1/c2: 贴图缺失时的程序化水果配色
     pc1/pc2: 粒子/汁水的颜色（取自贴图主体平均色） */
  const ASSET_FILL = 0.92;   // 贴图里主体占画布长边的比例，与生成脚本保持一致

  const FRUITS = [
    { name: '葡萄',   r: 17,  c1: '#c084f5', c2: '#7a3fb0', line: 'rgba(74,26,120,.35)',
      file: 'assets/fruits/01-grape.webp',     pc1: '#e9c466', pc2: '#b8903a' },
    { name: '樱桃',   r: 23,  c1: '#ff8a99', c2: '#c62346', line: 'rgba(120,10,40,.35)',
      file: 'assets/fruits/02-cherry.webp',    pc1: '#ffe684', pc2: '#d8b44f' },
    { name: '橘子',   r: 31,  c1: '#ffc06a', c2: '#e0741a', line: 'rgba(140,62,0,.32)',
      file: 'assets/fruits/03-orange.webp',    pc1: '#fdd865', pc2: '#cfa63f' },
    { name: '柠檬',   r: 39,  c1: '#fff285', c2: '#e0b000', line: 'rgba(140,110,0,.32)',
      file: 'assets/fruits/04-lemon.webp',     pc1: '#f6cd63', pc2: '#c9a040' },
    { name: '猕猴桃', r: 48,  c1: '#b9e05a', c2: '#5d8c1c', line: 'rgba(60,90,10,.32)',
      file: 'assets/fruits/05-kiwi.webp',      pc1: '#c4a559', pc2: '#94793c' },
    { name: '番茄',   r: 58,  c1: '#ff8a66', c2: '#c62f28', line: 'rgba(120,20,10,.32)',
      file: 'assets/fruits/06-tomato.webp',    pc1: '#fbd75a', pc2: '#cba63c' },
    { name: '桃子',   r: 69,  c1: '#ffd0d0', c2: '#ea7f93', line: 'rgba(160,60,80,.3)',
      file: 'assets/fruits/07-peach.webp',     pc1: '#f7c45a', pc2: '#c99a3e' },
    { name: '菠萝',   r: 81,  c1: '#ffe07a', c2: '#c88a12', line: 'rgba(130,80,0,.32)',
      file: 'assets/fruits/08-pineapple.webp', pc1: '#ffd37b', pc2: '#d1a252' },
    { name: '椰子',   r: 94,  c1: '#f0e2c6', c2: '#9b7b4f', line: 'rgba(90,64,32,.35)',
      file: 'assets/fruits/09-coconut.webp',   pc1: '#ffd771', pc2: '#d3a94e' },
    { name: '半奶蛙', r: 108, c1: '#ff9d78', c2: '#c23a2c', line: 'rgba(120,24,16,.32)',
      file: 'assets/fruits/10-halfmelon.webp', pc1: '#ccab68', pc2: '#9c8047' },
    { name: '神奶蛙', r: 124, c1: '#7ce878', c2: '#1c8a33', line: 'rgba(12,70,24,.4)',
      file: 'assets/fruits/11-watermelon.webp', pc1: '#eece9b', pc2: '#c0a271' }
  ];
  const MAX_TIER = FRUITS.length - 1;

  /* 合成出 tier 的得分（三角数） */
  const MERGE_SCORE = [0, 1, 3, 6, 10, 15, 21, 28, 36, 45, 55];

  /* 新水果的掉落权重（越小越常见） */
  const SPAWN_TIERS = [0, 1, 2, 3, 4];
  const SPAWN_WEIGHTS = [0.28, 0.24, 0.20, 0.16, 0.12];

  const BEST_KEY = 'danaiwa.best.v1';
  const MUTE_KEY = 'danaiwa.mute.v1';
  function readSetting(key) {
    try { return localStorage.getItem(key); }
    catch { return null; }
  }
  function readBest() {
    const score = Number(readSetting(BEST_KEY));
    return Number.isSafeInteger(score) && score > 0 ? score : 0;
  }
  function saveSetting(key, value) {
    try { localStorage.setItem(key, value); }
    catch { /* 浏览器禁止存储时，仍可在本次会话中游玩。 */ }
  }

  /* ---------------------------------------------------------
   *  DOM
   * ------------------------------------------------------- */

  const canvas    = document.getElementById('game');
  const ctx       = canvas.getContext('2d');
  const stage     = document.getElementById('stage');
  const shop = window.Workshop;
  const swapBtn = document.getElementById('swapBtn');
  const netBtn = document.getElementById('netBtn');
  const shakeBtn = document.getElementById('shakeBtn');
  const skillDialog = document.getElementById('skillDialog');
  const activeCount = document.getElementById('activeCount');
  const finishDialog = document.getElementById('finishDialog');
  const boardModal = document.getElementById('boardModal');
  const helpDialog = document.getElementById('helpDialog');
  const shopDialog = document.getElementById('shopDialog');
  const roundStatus = document.getElementById('roundStatus');
  const hint = document.getElementById('hint');
  const scoreEl   = document.getElementById('score');
  const bestEl    = document.getElementById('best');
  const finalScoreEl = document.getElementById('finalScore');
  const finalBestEl  = document.getElementById('finalBest');
  const nextCanvas = document.getElementById('next');
  const godBtn = document.getElementById('godBtn');
  const autoRainBtn = document.getElementById('autoRainBtn');
  const magnetBtn = document.getElementById('magnetBtn');
  const rainBtn = document.getElementById('rainBtn');
  const nextBtn = document.getElementById('nextBtn');
  const pickNext = document.getElementById('pickNext');
  const picker = document.getElementById('picker');
  const pickCurrent = document.getElementById('pickCurrent');
  const pickQueued = document.getElementById('pickQueued');
  const pieces = document.getElementById('pieces');
  const nextCtx    = nextCanvas.getContext('2d');
  const chainCanvas = document.getElementById('chain');
  const chainCtx    = chainCanvas.getContext('2d');
  const soundBtn   = document.getElementById('soundBtn');
  const resetBtn   = document.getElementById('resetBtn');
  const restartBtn = document.getElementById('restartBtn');
  const overlayEl     = document.getElementById('overlay');
  const revivePromptEl = document.getElementById('revivePrompt');
  const overPanelEl    = document.getElementById('overPanel');
  const reviveScoreEl  = document.getElementById('reviveScore');
  const reviveLeftEl   = document.getElementById('reviveLeft');
  const reviveBtn      = document.getElementById('reviveBtn');
  const giveUpBtn      = document.getElementById('giveUpBtn');
  const reviveBadge    = document.getElementById('reviveBadge');
  const reviveCountEl  = document.getElementById('reviveCount');

  /* ---------------------------------------------------------
   *  工具
   * ------------------------------------------------------- */

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const rand  = (a, b) => a + Math.random() * (b - a);

  /* 「下一个」是否允许和当前这颗相同。
     允许的话有约 22% 概率两边显示同一张图，看起来像“下一个显示的是当前这个”，
     所以默认避开；想恢复成完全随机就把它改成 false */
  const AVOID_REPEAT = true;

  // Draw directly from the eligible weights, including when a picked
  // character is outside the ordinary drop pool.
  function pickSpawnTier(avoid) {
    const skip = AVOID_REPEAT ? SPAWN_TIERS.indexOf(avoid) : -1;
    const total = SPAWN_WEIGHTS.reduce((sum, weight, i) => i === skip ? sum : sum + weight, 0);
    let roll = Math.random() * total;
    let tier;
    for (let i = 0; i < SPAWN_TIERS.length; i++) {
      if (i === skip) continue;
      tier = SPAWN_TIERS[i];
      roll -= SPAWN_WEIGHTS[i];
      if (roll < 0) break;
    }
    return tier;
  }

  /* ---------------------------------------------------------
   *  音效（WebAudio，无外部资源）
   * ------------------------------------------------------- */

  const Sound = {
    ctx: null,
    muted: readSetting(MUTE_KEY) === '1',

    ensure() {
      if (this.ctx) return this.ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { this.ctx = new AC(); } catch (e) { this.ctx = null; }
      return this.ctx;
    },

    tone(freq, freq2, dur, vol, type) {
      if (this.muted) return;
      const c = this.ensure();
      if (!c) return;
      if (c.state === 'suspended' || c.state === 'interrupted') c.resume().catch(() => {});
      const t = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (freq2 && freq2 !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t + dur);
      }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(vol, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    },

    merge(tier) {
      const base = 240 * Math.pow(1.1225, tier * 2);
      this.tone(base, base * 1.7, 0.2, 0.16, 'sine');
      this.tone(base * 2, base * 3, 0.12, 0.06, 'triangle');
    },

    drop()   { this.tone(180, 120, 0.08, 0.05, 'sine'); },
    over()   { this.tone(420, 90, 0.7, 0.16, 'sawtooth'); },
    bonus()  { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, f, 0.22, 0.12, 'triangle'), i * 90)); }
  };

  /* 手机上的轻微震动反馈（跟着静音开关走；不支持的浏览器自动忽略） */
  function haptic(ms) {
    if (Sound.muted) return;
    if (navigator.vibrate) {
      try { navigator.vibrate(ms); } catch (e) { /* 忽略 */ }
    }
  }

  /* ---------------------------------------------------------
   *  画布尺寸
   * ------------------------------------------------------- */

  const view = { scale: 1, dpr: 1 };

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width  = Math.max(1, Math.round(rect.width  * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    view.dpr = dpr;
    view.scale = (rect.width * dpr) / W;
  }

  /* ---------------------------------------------------------
   *  游戏状态
   * ------------------------------------------------------- */

  const state = {
    balls: [],
    particles: [],
    floats: [],
    score: 0,
    best: readBest(),
    pending: 0,
    next: 0,
    ready: true,
    cooldown: 0,
    aimX: W / 2,
    assisted: false,
    net: false,
    savesUsed: 0,
    roundCoins: 0,
    chainTime: 0,
    chain: 0,
    godMode: false,
    autoRain: false,
    cameraTop: 0,
    over: false,
    settled: false,
    flash: 0,
    revives: 0,        // 本局还剩几枚复活币（重开清零）
    reviveGiven: 0,    // 本局已经发放过几次（用来判断跨过新的 2000 分）
    freeze: 0          // 命中定格剩余秒数
  };

  /* ---------------------------------------------------------
   *  碰撞形状（按图片轮廓生成，不是圆形）
   *  assets/fruits/parts.js 由 tools/build_parts.py 从贴图的 alpha 轮廓算出：
   *  parts = [[ox, oy, s], ...] 单位是「以 r 为 1」，rb = 碰撞包围圆半径。
   *  没有数据时退化成单个半径 r 的圆，和老版本行为一致。
   * ------------------------------------------------------- */

  const SHAPES = (typeof window !== 'undefined' && window.SUIKA_PARTS) || [];
  const UNIT_SHAPE = { rb: 1, parts: [[0, 0, 1]] };

  function shapeOf(tier) {
    const s = SHAPES[tier];
    if (s && s.parts && s.parts.length) return s;
    return UNIT_SHAPE;
  }

  /* 把局部小圆换算到世界坐标（跟着刚体一起旋转平移） */
  function syncParts(b) {
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    const parts = b.parts, r = b.r;
    const wx = b.wx, wy = b.wy, ws = b.ws;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const ox = p[0] * r, oy = p[1] * r;
      wx[i] = b.x + ox * c - oy * s;
      wy[i] = b.y + ox * s + oy * c;
      ws[i] = p[2] * r;
    }
  }

  function makeBall(x, y, tier, vx, vy) {
    const r = FRUITS[tier].r;
    const m = r * r;
    const sh = shapeOf(tier);
    const n = sh.parts.length;
    const ball = {
      x, y, vx: vx || 0, vy: vy || 0,
      px: x, py: y,
      r, tier, angle: 0,
      mass: m, invMass: 1 / m,
      bornAt: performance.now(),
      overTime: 0,
      landed: false,
      dead: false,
      contacts: 0,
      pvx: 0, pvy: 0,          // 本子步求解前的速度（用于弹性冲量）
      sq: 0, sqA: 0,           // 挤压变形量 / 变形轴角度
      parts: sh.parts,
      rb: sh.rb * r,           // 包围圆半径（粗筛用）
      wx: new Float32Array(n), // 世界坐标下的子圆
      wy: new Float32Array(n),
      ws: new Float32Array(n)
    };
    syncParts(ball);
    return ball;
  }

  /* ---------------------------------------------------------
   *  物理
   * ------------------------------------------------------- */

  // 棋盘横向尺寸和地面坐标不变。镜头绕地面中心缩放，向上延伸。
  function zoom() {
    return H / (H - state.cameraTop);
  }

  function fitPile(dt) {
    let highest = H, limit = 0;
    for (const b of state.balls) {
      const edge = b.y - Math.max(b.rb, b.r);
      limit = Math.min(limit, edge);
      // 在空中刚合成的角色不应让镜头追着每一波雨移动。
      if (b.landed && Math.abs(b.vy) < REST_SPEED && b.contacts) highest = Math.min(highest, edge);
    }
    const room = Math.max(DANGER_Y + 30, dropOffset(state.pending) + FRUITS[state.pending].r + 20);
    const target = Math.min(0, highest - room);
    const delta = target - state.cameraTop;
    // 向上扩展快，消除后的回收慢。任何时候都不能裁掉堆顶。
    const speed = delta < 0 ? 10 : 1.8;
    state.cameraTop = Math.min(limit, state.cameraTop + delta * (1 - Math.exp(-speed * dt)));
    if (target === 0 && limit === 0 && state.cameraTop > -0.5) state.cameraTop = 0;
  }

  function clampToBoard(b, ceiling) {
    let pushL = 0, pushR = 0, pushFloor = 0, pushCeil = 0;
    for (let k = 0; k < b.parts.length; k++) {
      const x = b.wx[k], y = b.wy[k], rr = b.ws[k];
      const l = WALL - (x - rr);         if (l > pushL) pushL = l;
      const rgt = (x + rr) - (W - WALL); if (rgt > pushR) pushR = rgt;
      const dn = (y + rr) - (H - WALL);  if (dn > pushFloor) pushFloor = dn;
      const up = ceiling - (y - rr);      if (up > pushCeil) pushCeil = up;
    }
    if (pushL || pushR || pushFloor || pushCeil) {
      b.x += pushL - pushR;
      b.y += pushCeil - pushFloor;
      b.contacts++;
      syncParts(b);
    }
  }

  function stepPhysics(dt) {
    // 退出无敌模式时先保留高塔，交回原来的越线计时，避免把角色硬挤回棋盘。
    const ceiling = state.cameraTop;
    const balls = state.balls;
    const merges = [];
    const contacts = [];      // 本子步的接触列表，用于弹性冲量

    /* --- 积分 --- */
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      b.px = b.x;
      b.py = b.y;
      b.vy += GRAVITY * dt;
      b.pvx = b.vx;           // 求解前速度：弹性冲量用它来算，避免被约束“吃掉”
      b.pvy = b.vy;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.contacts = 0;
      syncParts(b);
    }

    /* --- 约束求解 --- */
    for (let it = 0; it < ITER; it++) {

      /* 墙 & 地面：每个子圆各自贴墙，推力累加到刚体中心上（一次到位） */
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (b.dead) continue;
        let pushL = 0, pushR = 0, pushFloor = 0, pushCeil = 0;
        const n = b.parts.length;
        for (let k = 0; k < n; k++) {
          const x = b.wx[k], y = b.wy[k], rr = b.ws[k];
          const l = WALL - (x - rr);
          if (l > pushL) pushL = l;
          const rgt = (x + rr) - (W - WALL);
          if (rgt > pushR) pushR = rgt;
          const dn = (y + rr) - (H - WALL);
          if (dn > pushFloor) pushFloor = dn;
          const up = ceiling - (y - rr);
          if (up > pushCeil) pushCeil = up;
        }
        if (pushL || pushR || pushFloor || pushCeil) {
          b.x += pushL - pushR;
          b.y += pushCeil - pushFloor;
          b.contacts++;
          if (it === 0) {
            if (pushL)     contacts.push({ ball: b, nx: 1,  ny: 0 });
            if (pushR)     contacts.push({ ball: b, nx: -1, ny: 0 });
            if (pushFloor) contacts.push({ ball: b, nx: 0,  ny: -1 });
            if (pushCeil)  contacts.push({ ball: b, nx: 0,  ny: 1 });
          }
          syncParts(b);
        }
      }

      /* 球球：子圆两两求交，取“最接近/最深”的那一对做修正 */
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        if (a.dead) continue;
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j];
          if (b.dead || a.dead) continue;

          /* 包围圆粗筛 */
          const cdx = b.x - a.x, cdy = b.y - a.y;
          const pad = it === 0 && a.tier === b.tier ? MERGE_PAD : 0;
          const rbSum = a.rb + b.rb + pad;
          if (cdx * cdx + cdy * cdy > rbSum * rbSum) continue;

          const pa = a.parts.length, pb = b.parts.length;
          const brb = b.rb, arb = a.rb;
          let minGap = 1e9, bnx = 0, bny = 0;

          for (let m = 0; m < pa; m++) {
            const ax = a.wx[m], ay = a.wy[m], ar = a.ws[m];
            /* 小圆离对方中心太远就整组跳过 */
            const ddx = b.x - ax, ddy = b.y - ay;
            const far = brb + ar + pad;
            if (ddx * ddx + ddy * ddy > far * far) continue;

            for (let k = 0; k < pb; k++) {
              const bx = b.wx[k], by = b.wy[k], br = b.ws[k];
              const dx = bx - ax, dy = by - ay;
              const sum = ar + br;
              const d2 = dx * dx + dy * dy;
              if (d2 > (sum + pad) * (sum + pad)) continue;
              const d = Math.sqrt(d2);
              const gap = d - sum;
              if (gap < minGap) {
                minGap = gap;
                if (d < 1e-4) { bnx = 1; bny = 0; }
                else { bnx = dx / d; bny = dy / d; }
              }
            }
          }

          if (minGap > pad) continue;

          if (a.tier === b.tier && it === 0) {
            a.dead = true;
            b.dead = true;
            merges.push([a, b]);
            continue;
          }

          if (minGap >= 0) continue;            // 只是挨着，不用推开
          if (it === 0) contacts.push({ a: a, b: b, nx: bnx, ny: bny });
          const corr = Math.min(-minGap - 0.05, 4) * 0.9;
          if (corr <= 0) continue;
          const invSum = a.invMass + b.invMass;
          const wa = a.invMass / invSum;
          const wb = b.invMass / invSum;

          a.x -= bnx * corr * wa;  a.y -= bny * corr * wa;
          b.x += bnx * corr * wb;  b.y += bny * corr * wb;

          a.contacts++;
          b.contacts++;
          syncParts(a);
          syncParts(b);
        }
      }
    }

    /* --- 收尾墙约束：球球分离可能把水果顶出墙外，最后再夹一次 --- */
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.dead) continue;
      clampToBoard(b, ceiling);
    }

    /* --- 由位置差反推速度（PBD）+ 摩擦 + 滚动 --- */
    const invDt = 1 / dt;
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (b.dead) continue;

      const dx = b.x - b.px;
      const dy = b.y - b.py;

      let vx = dx * invDt;
      let vy = dy * invDt;

      if (b.contacts > 0) vx *= FRICTION;   // 接触时的切向摩擦
      if (b.sq > 0) b.sq = Math.max(0, b.sq - b.sq * SQUASH_DECAY * dt);

      b.vx = vx;
      b.vy = vy;
      b.angle += dx / b.r * 0.85;           // 视觉滚动

      if (!b.landed) {
        if (b.contacts > 0 || performance.now() - b.bornAt > 900) b.landed = true;
      }
    }

    /* --- 弹性冲量 ---
       位置约束已经把法向速度吃掉了一部分，这里直接把法向相对速度“改写”成
       e × 碰撞前速度，这样回弹量只由 e 决定，不受子步/迭代次数影响。
       撞击速度低于阈值时完全不弹，保证堆叠静止时不抖。 */
    for (let k = 0; k < contacts.length; k++) {
      const ct = contacts[k];

      if (ct.ball) {
        /* 撞墙 / 撞地面 */
        const b = ct.ball;
        if (b.dead) continue;
        const vnPre = b.pvx * ct.nx + b.pvy * ct.ny;      // <0 表示还在往墙里钻
        if (vnPre < -REST_THRESHOLD) {
          const vnPost = b.vx * ct.nx + b.vy * ct.ny;
          const target = -WALL_RESTITUTION * vnPre;       // 期望的分离速度
          const j = target - vnPost;
          if (j > 0) {
            b.vx += j * ct.nx;
            b.vy += j * ct.ny;
            squash(b, ct.nx, ct.ny, -vnPre);
          }
        }
      } else {
        /* 球与球 */
        const a = ct.a, b = ct.b;
        if (a.dead || b.dead) continue;
        const nx = ct.nx, ny = ct.ny;                     // a → b
        const vnPre = (a.pvx - b.pvx) * nx + (a.pvy - b.pvy) * ny;   // >0 表示相互靠近
        if (vnPre > REST_THRESHOLD) {
          const vnPost = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          const target = -RESTITUTION * vnPre;
          const j = (vnPost - target) / (a.invMass + b.invMass);
          if (j > 0) {
            a.vx -= j * a.invMass * nx;  a.vy -= j * a.invMass * ny;
            b.vx += j * b.invMass * nx;  b.vy += j * b.invMass * ny;
            squash(a, -nx, -ny, vnPre);
            squash(b, nx, ny, vnPre);
          }
        }
      }
    }

    /* --- 处理合成 --- */
    if (merges.length) processMerges(merges);
  }

  /* 撞击挤压：沿撞击法线压扁、垂直方向拉伸，做出果冻感 */
  function squash(b, nx, ny, speed) {
    const k = Math.min(SQUASH_MAX, speed / 1500);
    if (k <= b.sq) return;
    b.sq = k;
    b.sqA = Math.atan2(ny, nx);
  }

  /* 升级永久保留。技能局和普通局共用最高分和排行榜。 */
  const SHAKE_TIME = 0.65;
  const SETTLE_TIME = 1;
  const shake = { key: 'shake', button: shakeBtn, duration: SHAKE_TIME + SETTLE_TIME, cooldown: 0, remaining: 0, combo: 0 };
  const magnet = { key: 'magnet', button: magnetBtn, duration: 3, cooldown: 0, remaining: 0 };
  const rain = { key: 'rain', button: rainBtn, duration: 2.4, cooldown: 0, remaining: 0, wave: 0, tier: 0 };
  const swap = { key: 'swap', button: swapBtn, duration: 0, cooldown: 0, remaining: 0 };
  const lanes = [110, 310, 160, 260];
  const RAIN_INTERVAL = 0.42;
  let rainDelay = 0;
  let rainLane = 0;

  function pauseOpen() {
    return finishDialog.open || picker.open || shopDialog.open || skillDialog.open || helpDialog.open || boardModal?.classList.contains('show');
  }

  function canUse(key) {
    if (state.over || pauseOpen()) return false;
    if (shop.level(key)) return true;
    shop.show(key);
    return false;
  }

  function assist() {
    state.assisted = true;
    roundStatus.textContent = '技能局';
  }

  function paintModes() {
    netBtn.setAttribute('aria-pressed', String(state.net));
    netBtn.setAttribute('data-left', String(shop.value('net') - state.savesUsed));
    godBtn.setAttribute('aria-pressed', String(state.godMode));
    autoRainBtn.setAttribute('aria-pressed', String(state.autoRain));
    const count = Number(state.autoRain) + Number(state.godMode) + Number(state.net);
    activeCount.hidden = count === 0;
    activeCount.textContent = String(count);
    hint.hidden = state.over || state.balls.length > 0 || state.score > 0 || state.autoRain;
  }

  function announcePower(text) {
    state.floats = state.floats.filter(f => !f.announcement);
    state.floats.push({ x: W / 2, y: 156, hud: true, announcement: true, text, life: 0.85 });
  }

  function toggleMode(mode) {
    if (!canUse(mode)) return;
    if (mode !== 'net') assist();
    if (mode === 'net') {
      if (state.savesUsed >= shop.value('net')) {
        announcePower('本局救援次数已用完');
        return;
      }
      state.net = !state.net;
    } else if (mode === 'godMode') {
      state.godMode = !state.godMode;
      state.danger = false;
      for (const b of state.balls) b.overTime = 0;
    } else {
      if (!comboActive()) shake.combo = 0;
      state.autoRain = !state.autoRain;
      rainDelay = rainLane = 0;
    }
    paintModes();
    const enabled = state[mode];
    const label = shop.catalog[mode].name;
    announcePower(label + (enabled ? '已开启' : '已关闭'));
    Sound.tone(enabled ? 440 : 660, enabled ? 880 : 330, 0.18, 0.08, 'triangle');
    haptic(18);
  }

  const fieldLines = [];

  function active(power) {
    return power.remaining > 0 && power.remaining > power.cooldown - power.duration;
  }

  function comboActive() {
    return state.autoRain || active(shake) || active(magnet) || active(rain);
  }

  function paintPower(power) {
    power.button.disabled = power.remaining > 0;
    power.button.setAttribute('data-active', String(active(power)));
    const time = Math.ceil(power.remaining);
    power.button.setAttribute('data-time', time ? time + 's' : '');
    power.button.style.backgroundSize = (time ? 100 * (1 - power.remaining / power.cooldown) : 100) + '% 100%';
  }

  function swapPieces() {
    if (swap.remaining > 0 || !canUse('swap')) return;
    assist();
    swap.remaining = swap.cooldown = shop.value('swap');
    [state.pending, state.next] = [state.next, state.pending];
    drawNext();
    paintPower(swap);
    Sound.merge(1);
    haptic(10);
  }

  function startPower(power) {
    if (power.remaining > 0 || !canUse(power.key)) return;
    assist();
    power.cooldown = shop.value(power.key);
    if (!comboActive()) shake.combo = 0;
    power.remaining = power.cooldown;
    paintPower(power);
    if (power === rain) {
      hint.hidden = true;
      rain.wave = 0;
      // 一轮四对使用同一等级，限制体积，避免高等级角色瞬间填满棋盘。
      rain.tier = Math.min(state.pending, 2);
    }
    const pulling = power === magnet;
    announcePower(pulling ? '超级磁铁！' : '幸运雨！');
    Sound.tone(pulling ? 165 : 523, pulling ? 660 : 1047, 0.32, 0.09, 'triangle');
    haptic(pulling ? [20, 40, 20] : 30);
  }

  function rainPair(wave, tier) {
    const r = FRUITS[tier].r * shapeOf(tier).rb;
    const offset = r + 17;
    const y = state.cameraTop + r + 6;
    // 顶部被占时改道；整排都堵住时跳过这一波，不在其他角色体内生成。
    for (let i = 0; i < lanes.length; i++) {
      const x = lanes[(wave + i) % lanes.length];
      if (state.balls.some(b => Math.hypot(Math.abs(b.x - x) - offset, b.y - y) < b.rb + r)) continue;
      for (const side of [-1, 1]) {
        const px = x + side * offset;
        state.balls.push(makeBall(px, y, tier, -side * 92, 150));
        hint.hidden = true;
        burst(px, y, tier, 8, 105);
      }
      const note = [523, 659, 784, 1047][wave];
      Sound.tone(note, note, 0.21, 0.09, 'triangle');
      return;
    }
  }

  function attractMatches(dt, strong) {
    for (const b of state.balls) {
      let target = null, range = strong ? Infinity : 2 * b.r + 160;
      for (const a of state.balls) {
        if (a === b || a.tier !== b.tier) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < range) { range = d; target = a; }
      }
      if (!target || !range) continue;
      const dx = (target.x - b.x) / range, dy = (target.y - b.y) / range;
      let impulse = 2100 * dt;
      if (strong) {
        // 限制沿吸引方向的速度，避免远距离加速后穿透小角色。
        const approach = b.vx * dx + b.vy * dy;
        impulse = clamp(850 - approach, 0, 5600 * dt);
        fieldLines.push([b, target]);
      }
      b.vx += dx * impulse;
      b.vy += dy * impulse;
    }
  }

  function updatePowers(dt) {
    for (const power of [magnet, rain, swap]) {
      if (power.remaining <= 0) continue;
      power.remaining = Math.max(0, power.remaining - dt);
      paintPower(power);
    }
    if (active(rain) && rain.wave < lanes.length && rain.cooldown - rain.remaining >= rain.wave * RAIN_INTERVAL) {
      rainPair(rain.wave++, rain.tier);
    }
    // 连续雨独立运行，不延长幸运雨的越线保护，也不消耗投放队列。
    if (state.autoRain) {
      rainDelay -= dt;
      if (rainDelay <= 0) {
        rainPair(rainLane, Math.min(state.pending, 2));
        rainLane = (rainLane + 1) % lanes.length;
        rainDelay += RAIN_INTERVAL;
      }
    }
    fieldLines.length = 0;
    if (active(magnet)) attractMatches(dt, true);
  }

  function drawField() {
    if (!fieldLines.length) return;
    ctx.save();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(134, 70, 226, .7)';
    ctx.setLineDash([5, 7]);
    ctx.lineDashOffset = magnet.remaining * 42;
    ctx.beginPath();
    for (const [a, b] of fieldLines) {
      if (a.dead || b.dead) continue;
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function startShake() {
    if (shake.remaining > 0 || state.freeze > 0 || !canUse('shake')) return;
    assist();
    if (!comboActive()) shake.combo = 0;
    shake.remaining = shake.cooldown = shop.value('shake');
    paintPower(shake);
    canvas.classList.add('shaking');
    for (const b of state.balls) {
      const lift = Math.sqrt(24 / b.r);
      b.vy = -rand(510, 720) * lift;
      b.vx = rand(-300, 300) * lift;
    }
    Sound.tone(125, 45, 0.32, 0.14, 'triangle');
    haptic([26, 60, 18]);
  }

  function updateShake(dt) {
    shake.remaining = Math.max(0, shake.remaining - dt);
    const t = shake.cooldown - shake.remaining;
    if (t < SHAKE_TIME) {
      const push = 11500 * Math.cos(t * Math.PI * 10) * (1 - t / SHAKE_TIME);
      for (const b of state.balls) b.vx += push * dt * Math.sqrt(24 / b.r);
    } else {
      canvas.classList.remove('shaking');
      if (t < SHAKE_TIME + SETTLE_TIME && !active(magnet)) attractMatches(dt, false);
    }
    paintPower(shake);
  }

  function processMerges(merges) {
    for (let k = 0; k < merges.length; k++) {
      const a = merges[k][0];
      const b = merges[k][1];
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const tier = a.tier;
      if (comboActive() && ++shake.combo >= 2) {
        const pitch = 440 * Math.pow(2, Math.min(shake.combo, 9) / 6);
        Sound.tone(pitch, pitch * 1.25, 0.28, 0.1, 'triangle');
        burst(mx, my, tier, 24, 360);
        state.floats = state.floats.filter(f => !f.combo);
        state.floats.push({ x: W / 2, y: 215, hud: true, text: shake.combo + ' 连击！', life: 0.65, big: !state.autoRain, combo: true });
      }

      if (tier >= MAX_TIER) {
        /* 两只神奶蛙 → 一起炸掉，拿一大笔奖励分（外加一枚复活币）。
           注意：它同时清掉了两块最大的水果，是后期唯一的泄压阀，不能取消。
           分数的飘字不用 addScore 那个普通的，下面单独给了「大字 +500」。 */
        addScore(MAX_BONUS);
        burst(mx, my, MAX_TIER, 90, 560);
        burst(mx, my, MAX_TIER - 2, 42, 340);
        Sound.bonus();
        haptic(70);
        state.flash = 1.4;                    // 比普通合成更亮的全屏闪
        state.freeze = FREEZE_MS / 1000;      // 定格一下，让这一下有重量
        state.floats.push({ x: mx, y: my - 74, text: '两个神奶蛙 💥', life: 1.6 });
        state.floats.push({ x: mx, y: my - 16, text: '+' + MAX_BONUS, life: 2.2, big: true });
        if (MAX_MERGE_GIVES_REVIVE) {
          state.revives++;
          paintRevives(true);
        }
      } else {
        const nt = tier + 1;
        const nb = makeBall(mx, my, nt, (a.vx + b.vx) * 0.5, (a.vy + b.vy) * 0.5 - 60);
        /* 贴着墙合成时，新水果更大，先夹回场地内，避免瞬间穿墙 */
        clampToBoard(nb, state.cameraTop);
        nb.px = nb.x;
        nb.py = nb.y;
        nb.landed = true;
        nb.popAt = performance.now();
        state.balls.push(nb);

        addScore(MERGE_SCORE[nt], mx, my, '+' + MERGE_SCORE[nt]);
        burst(mx, my, nt, 8 + nt * 2, 140 + nt * 22);
        Sound.merge(nt);
        haptic(6 + nt);
        if (nt === MAX_TIER) state.flash = 1;
      }
    }

    /* 移除被合成的球 */
    const alive = [];
    for (let i = 0; i < state.balls.length; i++) {
      if (!state.balls[i].dead) alive.push(state.balls[i]);
    }
    state.balls = alive;
  }

  /* ---------------------------------------------------------
   *  特效 & 计分
   * ------------------------------------------------------- */

  function burst(x, y, tier, n, speed) {
    const f = FRUITS[Math.min(tier, MAX_TIER)];
    const c1 = f.pc1 || f.c1;
    const c2 = f.pc2 || f.c2;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = rand(speed * 0.25, speed);
      state.particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 70,
        r: rand(2, 5.5),
        life: 1,
        decay: rand(1.3, 2.4),
        color: Math.random() < 0.5 ? c1 : c2
      });
    }
    if (state.particles.length > 420) state.particles.splice(0, state.particles.length - 420);
  }

  /* 复活币胶囊：有币才显示，跨过 2000 分时弹一下。
     注意 0 枚时也要把文字刷成 ×0 —— 否则下次显示出来的是上一次的旧数字。 */
  function paintRevives(pop) {
    if (!reviveBadge) return;
    if (reviveCountEl) reviveCountEl.textContent = '×' + state.revives;
    if (state.revives > 0) {
      reviveBadge.hidden = false;
      if (pop) {
        reviveBadge.classList.remove('pop');
        void reviveBadge.offsetWidth;
        reviveBadge.classList.add('pop');
      }
    } else {
      reviveBadge.hidden = true;
      reviveBadge.classList.remove('pop');
    }
  }

  /* 每累计 REVIVE_STEP 分，发一枚复活币 */
  function grantRevives() {
    let got = 0;
    while (state.reviveGiven < Math.floor(state.score / REVIVE_STEP)) {
      state.reviveGiven++;
      state.revives++;
      got++;
    }
    if (!got) return;
    paintRevives(true);
    state.floats.push({ x: W / 2, y: 210, hud: true, text: '+1 复活币', life: 1.4, big: true });
    Sound.merge(6);
  }

  function paintBest() {
    bestEl.textContent = state.best;
    bestEl.setAttribute('data-long', String(state.best >= 100000));
  }

  function addScore(n, x, y, text) {
    state.score += n;
    state.chain = state.chainTime > 0 ? Math.min(5, state.chain + 1) : 0;
    state.chainTime = 2.5;
    state.roundCoins += shop.earn('merge', n, state.chain);
    if (state.chain && shop.level('combo')) {
      state.floats = state.floats.filter(f => !f.chain);
      state.floats.push({ x: W / 2, y: 264, hud: true, chain: true, life: 1,
        text: '连击奖励 +' + state.chain * shop.value('combo') + ' 蛙幣' });
    }
    if (state.score > state.best) {
      const saved = readBest();
      state.best = Math.max(saved, state.score);
      if (state.score > saved) saveSetting(BEST_KEY, String(state.best));
      paintBest();
    }
    scoreEl.textContent = state.score;
    bump(scoreEl);
    if (x !== undefined) {
      state.floats.push({ x, y, text: text || ('+' + n), life: 1 });
    }
    grantRevives();
  }

  window.addEventListener('storage', event => {
    if (event.key !== BEST_KEY) return;
    state.best = Math.max(state.best, readBest());
    paintBest();
    if (state.over) finalBestEl.textContent = state.best;
  });

  function bump(el) {
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }

  /* ---------------------------------------------------------
   *  投放 & 控制
   * ------------------------------------------------------- */

  function aimLimit(tier) {
    const r = FRUITS[tier].r * shapeOf(tier).rb;   // 用碰撞外形而不是圆形
    return [WALL + r + 0.5, W - WALL - r - 0.5];
  }

  function moveAim(x) {
    const [lo, hi] = aimLimit(state.pending);
    state.aimX = clamp(x, lo, hi);
  }

  // 自选的大号水果也要完整出现在场内。预览和投放使用同一高度。
  function dropOffset(tier) {
    return Math.max(DROP_Y, FRUITS[tier].r * Math.max(1, shapeOf(tier).rb) + 4);
  }

  function dropY(tier) {
    return state.cameraTop + dropOffset(tier);
  }

  // Only reject actual silhouette intersections. The bounding circles of
  // irregular characters can overlap even when there is room to drop.
  function blocksDrop(ball, other) {
    if (other.dead || Math.hypot(ball.x - other.x, ball.y - other.y) >= ball.rb + other.rb) return false;
    syncParts(other);
    for (let i = 0; i < ball.parts.length; i++) {
      for (let j = 0; j < other.parts.length; j++) {
        const dx = ball.wx[i] - other.wx[j], dy = ball.wy[i] - other.wy[j];
        const distance = ball.ws[i] + other.ws[j];
        if (dx * dx + dy * dy < distance * distance) return true;
      }
    }
    return false;
  }

  function tryDrop() {
    if (state.over || pauseOpen() || !state.ready) return;
    const tier = state.pending;
    const [lo, hi] = aimLimit(tier);
    const x = clamp(state.aimX, lo, hi);

    const ball = makeBall(x, dropY(tier), tier, 0, 130);
    if (state.balls.some(other => blocksDrop(ball, other))) {
      announcePower('这里放不下，换个位置试试');
      return;
    }
    state.balls.push(ball);
    hint.hidden = true;
    state.roundCoins += shop.earn('tap');

    state.ready = false;
    state.cooldown = DROP_MS / 1000;
    state.pending = state.next;
    state.next = pickSpawnTier(state.pending);   // 和当前这颗不一样
    Sound.drop();
    drawNext();
    if (state.balls.length > 90) state.balls = state.balls.filter(b => !b.dead);
  }

  /* ---------------------------------------------------------
   *  判负
   * ------------------------------------------------------- */

  function checkGameOver(dt) {
    // Skills pause the danger clock. A piece that actually falls back
    // below the line still recovers while the skill is running.
    const protectedNow = active(magnet) || active(rain) || active(shake);
    let danger = false;
    for (let i = 0; i < state.balls.length; i++) {
      const b = state.balls[i];
      if (b.dead || !b.landed) continue;
      const top = b.y - b.r;

      if (top < DANGER_Y) {
        danger = true;                     // 只要线上方有东西，虚线就闪红
        if (protectedNow) continue;
        /* 只有「卡在线上方且基本停住」才计时：
           被弹起来、正在飞过线的不算，免得误判 */
        if (b.vx * b.vx + b.vy * b.vy < REST_SPEED2) {
          b.overTime += dt;
          if (b.overTime > OVER_LIMIT) { gameOver(); return; }
        } else {
          b.overTime = Math.max(0, b.overTime - dt * 2);
        }
      } else {
        /* 回到线下方 → 按 2 倍速倒扣，所以长时间待在线上方才会攒起来 */
        b.overTime = Math.max(0, b.overTime - dt * 2);
        if (b.overTime > 0) danger = true;
      }
    }
    state.danger = danger;
  }

  /* 正式结算：弹结算窗 + 把成绩交给排行榜 */
  function settle() {
    if (!state.over || state.settled) return;
    state.settled = true;
    if (revivePromptEl) revivePromptEl.hidden = true;
    if (overPanelEl) overPanelEl.hidden = false;
    if (overlayEl) overlayEl.classList.add('show');
    /* 交给排行榜模块（没加载也不影响） */
    if (window.DanaiwaBoard && window.DanaiwaBoard.onGameOver) {
      window.DanaiwaBoard.onGameOver(state.score);
    }
  }

  /* 越线那一屏：有复活币就先问一句 */
  function askRevive() {
    if (reviveScoreEl) reviveScoreEl.textContent = state.score;
    if (reviveLeftEl) reviveLeftEl.textContent = '还剩 ' + state.revives + ' 枚';
    if (revivePromptEl) revivePromptEl.hidden = false;
    if (overPanelEl) overPanelEl.hidden = true;
    if (overlayEl) overlayEl.classList.add('show');
  }

  function clearDanger() {
    state.balls = state.balls.filter(b => !b.dead && (!b.landed || b.y - b.r >= DANGER_Y + 6));
    for (const b of state.balls) b.overTime = 0;
    state.danger = false;
  }

  function gameOver() {
    if (state.over || state.godMode) return;
    if (state.net && state.savesUsed < shop.value('net')) {
      assist();
      state.savesUsed++;
      state.net = state.savesUsed < shop.value('net');
      clearDanger();
      state.flash = 0.6;
      state.floats.push({ x: W / 2, y: 240, hud: true, life: 1, big: true, text: '救援成功！' });
      paintModes();
      Sound.bonus();
      return;
    }
    endRound(true);
  }

  function endRound(allowRevive) {
    state.godMode = state.autoRain = false;
    state.over = true;
    paintModes();
    finalScoreEl.textContent = state.score;
    document.getElementById('roundCoins').textContent = state.roundCoins.toLocaleString('zh-CN');
    finalBestEl.textContent = state.best;
    Sound.over();
    if (allowRevive && state.revives > 0) { askRevive(); return; }
    settle();
  }

  function revive() {
    if (!state.over || state.settled || state.revives <= 0) return false;
    clearDanger();
    state.revives--;
    state.over = false;
    state.ready = true;
    state.cooldown = 0;
    paintModes();
    state.flash = 0.6;               // 闪一下，让玩家知道救回来了
    if (revivePromptEl) revivePromptEl.hidden = true;
    if (overlayEl) overlayEl.classList.remove('show');
    paintRevives(false);
    Sound.ensure();
    return true;
  }

  function requestRestart() {
    if (pauseOpen()) return;
    if (!state.score || state.settled) { reset(); return; }
    touchAiming = false;
    document.getElementById('finishScore').textContent = state.score;
    finishDialog.showModal();
  }

  function reset() {
    if (finishDialog.open) finishDialog.close();
    state.settled = false;
    touchAiming = false;
    state.balls.length = 0;
    state.particles.length = 0;
    state.floats.length = 0;
    state.score = 0;
    state.over = false;
    state.ready = true;
    state.cooldown = 0;
    state.flash = 0;
    state.danger = false;
    state.aimX = W / 2;
    state.godMode = state.autoRain = false;
    state.cameraTop = 0;
    state.revives = 0;        // 复活币只在本局有效，重开清零
    state.reviveGiven = 0;
    state.freeze = 0;
    if (picker.open) picker.close();
    state.net = state.assisted = false;
    state.roundCoins = 0;
    state.savesUsed = state.chainTime = state.chain = 0;
    swap.remaining = 0;
    paintPower(swap);
    roundStatus.textContent = '普通局';
    shake.remaining = 0;
    magnet.remaining = rain.remaining = 0;
    fieldLines.length = 0;
    paintPower(shake);
    paintPower(magnet);
    paintPower(rain);
    canvas.classList.remove('shaking');
    paintModes();
    state.pending = pickSpawnTier();
    state.next = pickSpawnTier(state.pending);
    if (overlayEl) overlayEl.classList.remove('show');
    if (revivePromptEl) revivePromptEl.hidden = true;
    if (overPanelEl) overPanelEl.hidden = false;
    paintRevives(false);
    scoreEl.textContent = '0';
    paintBest();
    drawNext();
    Sound.ensure();
  }

  /* ---------------------------------------------------------
   *  绘制
   * ------------------------------------------------------- */

  function drawFruit(c, x, y, r, tier, angle, scale, squashShape) {
    const f = FRUITS[tier];
    const s = scale === undefined ? 1 : scale;

    c.save();
    c.translate(x, y);
    /* 撞击挤压：沿法线压扁、垂直拉伸（世界坐标，先于水果自身旋转） */
    if (squashShape && squashShape.k > 0.004) {
      c.rotate(squashShape.a);
      c.scale(1 - squashShape.k, 1 + squashShape.k * 0.85);
      c.rotate(-squashShape.a);
    }
    if (s !== 1) c.scale(s, s);
    c.rotate(angle || 0);

    /* —— 贴图模式：主体直接画 PNG，画布边长按 ASSET_FILL 换算，保证视觉大小 = 物理直径 —— */
    if (f.img) {
      const box = (r * 2) / ASSET_FILL;
      c.drawImage(f.img, -box / 2, -box / 2, box, box);
      c.restore();
      return;
    }

    /* —— 兜底一：贴图还没到位时，先画一张极模糊的同形状缩略图 ——
       观感是「图正在慢慢变清晰」，而不是「图挂了」看到一堆卡通脸。
       这张缩略图是内联的 data URL（assets/fruits/blur.js，约 8KB），不走网络。 */
    if (blurImg && blurCfg && blurCfg.cols > 0) {
      const idx = tier < blurCfg.cols ? tier : blurCfg.cols - 1;
      const box = (r * 2) / ASSET_FILL;
      const cell = blurCfg.cell;
      c.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in c) c.imageSmoothingQuality = 'high';
      c.drawImage(blurImg, idx * cell, 0, cell, cell, -box / 2, -box / 2, box, box);
      c.restore();
      return;
    }

    /* —— 兜底二：连缩略图都没有（blur.js 被拦了）才画程序化的圆形水果 —— */
    /* 主体 */
    const g = c.createRadialGradient(-r * 0.34, -r * 0.40, r * 0.12, 0, 0, r * 1.12);
    g.addColorStop(0, f.c1);
    g.addColorStop(1, f.c2);
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();

    /* 半奶蛙 / 神奶蛙 的纹理 */
    if (f.name === '神奶蛙') {
      c.save();
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.clip();
      c.strokeStyle = 'rgba(10,60,20,.30)';
      c.lineWidth = r * 0.13;
      for (let k = -2; k <= 2; k++) {
        c.beginPath();
        c.ellipse(k * r * 0.42, 0, r * 0.16, r * 1.05, 0, 0, Math.PI * 2);
        c.stroke();
      }
      c.restore();
    } else if (f.name === '半奶蛙') {
      c.save();
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.clip();
      c.strokeStyle = 'rgba(20,110,45,.85)';
      c.lineWidth = r * 0.16;
      c.beginPath();
      c.arc(0, 0, r * 0.93, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }

    /* 描边 */
    c.lineWidth = Math.max(1.4, r * 0.055);
    c.strokeStyle = f.line;
    c.beginPath();
    c.arc(0, 0, r - c.lineWidth * 0.5, 0, Math.PI * 2);
    c.stroke();

    /* 高光 */
    c.beginPath();
    c.ellipse(-r * 0.34, -r * 0.40, r * 0.30, r * 0.19, -0.7, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,.55)';
    c.fill();

    /* 表情 */
    if (r >= 20) {
      const eyeR = r * 0.135;
      const eyeX = r * 0.33;
      const eyeY = -r * 0.06;

      c.fillStyle = 'rgba(46,32,24,.88)';
      c.beginPath(); c.arc(-eyeX, eyeY, eyeR, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc( eyeX, eyeY, eyeR, 0, Math.PI * 2); c.fill();

      c.fillStyle = 'rgba(255,255,255,.9)';
      c.beginPath(); c.arc(-eyeX - eyeR * 0.3, eyeY - eyeR * 0.35, eyeR * 0.34, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc( eyeX - eyeR * 0.3, eyeY - eyeR * 0.35, eyeR * 0.34, 0, Math.PI * 2); c.fill();

      c.beginPath();
      c.arc(0, r * 0.08, r * 0.20, 0.18 * Math.PI, 0.82 * Math.PI);
      c.lineWidth = Math.max(1.2, r * 0.055);
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(46,32,24,.72)';
      c.stroke();

      c.fillStyle = 'rgba(255,120,120,.30)';
      c.beginPath(); c.ellipse(-r * 0.56, r * 0.16, r * 0.16, r * 0.11, 0, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.ellipse( r * 0.56, r * 0.16, r * 0.16, r * 0.11, 0, 0, Math.PI * 2); c.fill();
    } else {
      c.fillStyle = 'rgba(46,32,24,.85)';
      c.beginPath(); c.arc(-r * 0.3, -r * 0.06, r * 0.13, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc( r * 0.3, -r * 0.06, r * 0.13, 0, Math.PI * 2); c.fill();
    }

    c.restore();
  }

  function drawBoard() {
    /* 背景 */
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fffaf0');
    bg.addColorStop(0.55, '#fff2dc');
    bg.addColorStop(1, '#ffe7c6');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    /* 顶部投放区高光 */
    const top = ctx.createLinearGradient(0, 0, 0, 190);
    top.addColorStop(0, 'rgba(255,255,255,.85)');
    top.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = top;
    ctx.fillRect(0, 0, W, 190);

    // 背景固定在屏幕上，内壁、角色和瞄准线跟随镜头。
    const z = zoom();
    if (z < 1) {
      ctx.fillStyle = 'rgba(133, 86, 48, .08)';
      const gutter = (W - W * z) / 2;
      ctx.fillRect(0, 0, gutter, H);
      ctx.fillRect(W - gutter, 0, gutter, H);
      ctx.translate(gutter, H * (1 - z));
      ctx.scale(z, z);
    }

    /* 内壁阴影 */
    ctx.save();
    ctx.strokeStyle = 'rgba(196,150,100,.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(WALL, state.cameraTop);
    ctx.lineTo(WALL, H - WALL);
    ctx.lineTo(W - WALL, H - WALL);
    ctx.lineTo(W - WALL, state.cameraTop);
    ctx.stroke();
    ctx.restore();

    /* 警戒线 */
    if (state.godMode) return;
    const danger = state.danger;
    ctx.save();
    ctx.setLineDash([9, 9]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = danger
      ? 'rgba(255,72,72,' + (0.55 + 0.45 * Math.abs(Math.sin(performance.now() / 140))) + ')'
      : 'rgba(226,152,120,.42)';
    ctx.beginPath();
    ctx.moveTo(WALL, DANGER_Y);
    ctx.lineTo(W - WALL, DANGER_Y);
    ctx.stroke();
    ctx.restore();
  }

  function drawBalls() {
    const now = performance.now();
    const balls = state.balls;
    const sorted = balls.slice().sort((a, b) => a.r - b.r);

    for (let i = 0; i < sorted.length; i++) {
      const b = sorted[i];
      if (b.dead) continue;

      /* 地面投影 */
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = '#7a4a1e';
      ctx.beginPath();
      ctx.ellipse(b.x, H - WALL - 1, b.r * 0.86, Math.max(3, b.r * 0.17), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      let scale = 1;
      if (b.popAt) {
        const t = (now - b.popAt) / 220;
        if (t < 1) scale = 1 + 0.28 * (1 - t);
        else b.popAt = 0;
      }
      const shape = b.sq > 0.004 ? { a: b.sqA, k: b.sq } : null;
      drawFruit(ctx, b.x, b.y, b.r, b.tier, b.angle, scale, shape);
    }
  }

  function drawAim() {
    if (state.over) return;
    const tier = state.pending;
    const r = FRUITS[tier].r;
    const [lo, hi] = aimLimit(tier);
    const x = clamp(state.aimX, lo, hi);
    const y = dropY(tier);
    const bob = Math.sin(performance.now() / 320) * 2.5;
    const ready = state.ready;

    /* 只有能投的时候才画落点辅助线 */
    if (ready) {
      ctx.save();
      ctx.setLineDash([5, 8]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = 'rgba(200,140,90,.45)';
      ctx.beginPath();
      ctx.moveTo(x, y + r + 4);
      ctx.lineTo(x, H - WALL);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = FRUITS[tier].c1;
      ctx.beginPath();
      ctx.arc(x, y + bob, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    /* 冷却中也要画：淡一点表示“下一颗就是它、但还不能投”。
       不然这段时间棋盘上只剩右上角的“下一个”，很容易被当成当前这颗 */
    ctx.save();
    if (!ready) ctx.globalAlpha = 0.4;
    drawFruit(ctx, x, y + bob, r, tier, 0, 1);
    ctx.restore();
  }

  function drawEffects(dt) {
    /* 粒子 */
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.vy += 1400 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.99;
      p.life -= p.decay * dt;
      if (p.life <= 0) { state.particles.splice(i, 1); continue; }
      ctx.globalAlpha = Math.max(0, p.life) * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    /* 飘分 */
    ctx.textAlign = 'center';
    for (let i = state.floats.length - 1; i >= 0; i--) {
      const f = state.floats[i];
      const big = !!f.big;
      f.y -= (big ? 24 : 46) * dt;
      f.life -= dt * (big ? 0.55 : 1.05);
      if (f.life <= 0) { state.floats.splice(i, 1); continue; }
      if (f.hud) {
        ctx.save();
        ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
      }
      ctx.globalAlpha = Math.min(1, f.life * 1.4);
      ctx.font = big
        ? '900 40px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
        : '700 20px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.lineWidth = big ? 9 : 4;
      ctx.strokeStyle = 'rgba(255,255,255,.95)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = big ? '#e8342f' : '#f4623a';
      ctx.fillText(f.text, f.x, f.y);
      if (f.hud) ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawTopPreview() {
    /* 棋盘右上角永远显示「下一个」——当前那颗在准星位置上画着，别搞混 */
    const tier = state.next;
    const r = 15;
    const x = W - WALL - 30;
    const y = 32;

    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.font = '600 11px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(150,110,80,.85)';
    ctx.fillText('下一个', x - r - 10, y);
    ctx.restore();

    drawFruit(ctx, x, y, r, tier, 0, 1);
  }

  /* 面板中的“下一个” */
  function drawNext() {
    moveAim(state.aimX);
    const w = nextCanvas.width;
    const h = nextCanvas.height;
    nextCtx.setTransform(1, 0, 0, 1, 0, 0);
    nextCtx.clearRect(0, 0, w, h);
    const tier = state.next;
    const r = FRUITS[tier].r;
    const k = (Math.min(w, h) * 0.42) / r;
    drawFruit(nextCtx, w / 2, h / 2, r * k, tier, 0, 1);
  }

  /* 面板中的“合成表” */
  function drawChain() {
    const cw = chainCanvas.width;
    const ch = chainCanvas.height;
    chainCtx.setTransform(1, 0, 0, 1, 0, 0);
    chainCtx.clearRect(0, 0, cw, ch);

    const columns = Math.ceil(FRUITS.length / 2);
    const slot = cw / columns;
    chainCtx.fillStyle = '#bc905e';
    chainCtx.font = '600 35px system-ui, sans-serif';
    chainCtx.textAlign = 'center';
    chainCtx.textBaseline = 'middle';
    FRUITS.forEach((fruit, i) => {
      const row = Math.floor(i / columns);
      const count = Math.min(columns, FRUITS.length - row * columns);
      const x = (i % columns + .5 + (columns - count) / 2) * slot;
      const y = ch * (.25 + row * .5);
      drawFruit(chainCtx, x, y, slot * .37, i, 0, 1);
      if (i % columns < count - 1) chainCtx.fillText('›', x + slot * .5, y);
    });
  }

  /* ---------------------------------------------------------
   *  主循环
   * ------------------------------------------------------- */

  let last = performance.now();
  let acc = 0;
  const FIXED = 1 / 60;

  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;      // 切后台回来不要瞬移
    acc += dt;

    let guard = 0;
    while (acc >= FIXED && guard < 5) {
      update(FIXED);
      acc -= FIXED;
      guard++;
    }
    if (guard >= 5) acc = 0;

    render(pauseOpen() ? 0 : dt);
    requestAnimationFrame(frame);
  }

  function update(dt) {
    if (pauseOpen()) return;
    /* 清场命中定格：世界停一下，但画面照常重绘 */
    if (state.freeze > 0) { state.freeze = Math.max(0, state.freeze - dt); return; }

    if (state.over) return;          // 结束后冻结棋盘（粒子特效仍在 render 里继续）

    if (!state.ready) {
      state.cooldown -= dt;
      if (state.cooldown <= 0) state.ready = true;
    }

    if (shake.remaining > 0) updateShake(dt);
    state.chainTime = Math.max(0, state.chainTime - dt);
    if (state.autoRain || magnet.remaining > 0 || rain.remaining > 0 || swap.remaining > 0) updatePowers(dt);

    /* 物理：子步细分，保证小水果不被穿透 */
    const sub = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) stepPhysics(sub);

    if (state.godMode || state.cameraTop < 0) fitPile(dt);
    if (!state.godMode) checkGameOver(dt);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 2.2);
  }

  function render(dt) {
    ctx.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    ctx.clearRect(0, 0, W, H);

    ctx.save();
    drawBoard();
    drawField();
    drawBalls();
    drawAim();
    /* 定格期间把特效的 dt 也压成 0，让它跟世界一起停住 */
    drawEffects(state.freeze > 0 ? 0 : dt);
    ctx.restore();
    drawTopPreview();

    if (state.flash > 0) {
      ctx.save();
      ctx.globalAlpha = state.flash * 0.35;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------
   *  输入
   * ------------------------------------------------------- */

  function pointerToX(clientX) {
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left) * (W / rect.width);
    return W / 2 + (x - W / 2) / zoom();
  }

  /* 触屏是「拖动瞄准、松手投放」——手指不会挡住落点，也方便微调；
     鼠标保持「移动瞄准、按下即投」的桌面手感。 */
  let touchAiming = false;

  stage.addEventListener('pointermove', (e) => {
    if (state.over || pauseOpen() || e.isPrimary === false) return;
    if (e.pointerType === 'touch' && !touchAiming) return;
    moveAim(pointerToX(e.clientX));
  });

  stage.addEventListener('pointerdown', (e) => {
    if (state.over || pauseOpen() || e.isPrimary === false) return;
    if (e.pointerType === 'mouse' && e.button != null && e.button !== 0) return;
    Sound.ensure();
    moveAim(pointerToX(e.clientX));
    if (e.pointerType === 'touch') {
      touchAiming = true;
      /* 手指滑出棋盘也能收到 pointerup */
      if (stage.setPointerCapture) {
        try { stage.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      }
    } else {
      tryDrop();
    }
  });

  stage.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch' || e.isPrimary === false) return;
    if (!touchAiming) return;
    touchAiming = false;
    if (state.over || pauseOpen()) return;
    moveAim(pointerToX(e.clientX));
    tryDrop();
  });

  stage.addEventListener('pointercancel', () => { touchAiming = false; });

  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  /* 在输入框里打字时不要抢按键 */
  function isTyping(e) {
    const t = e.target;
    if (!t) return false;
    const tag = (t.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || t.isContentEditable === true;
  }

  let pickSlot = 'next';
  const choices = [];

  function selectSlot(slot) {
    pickSlot = slot;
    pickCurrent.setAttribute('aria-pressed', String(slot === 'pending'));
    pickQueued.setAttribute('aria-pressed', String(slot === 'next'));
    choices.forEach((btn, i) => btn.setAttribute('aria-current', String(i === state[slot])));
  }

  function choosePiece(tier) {
    if (!picker.open || !shop.level('pick') || state.over || tier >= shop.value('pick')) return;
    assist();
    const other = pickSlot === 'next' ? state.pending : state.next;
    state[pickSlot] = tier === null ? pickSpawnTier(other) : tier;
    drawNext();
    picker.close();
    Sound.merge(2);
    haptic(12);
  }

  function openPicker(event) {
    if (touchAiming || !canUse('pick')) return;
    if (event && event.detail) event.currentTarget.blur();
    if (!choices.length) {
      for (const [tier, fruit] of FRUITS.entries()) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const icon = document.createElement('img');
        icon.src = fruit.file;
        icon.alt = '';
        btn.append(icon, 'Lv. ' + (tier + 1));
        btn.addEventListener('click', () => choosePiece(tier));
        choices.push(btn);
        pieces.append(btn);
      }
    }
    choices.forEach((btn, tier) => { btn.disabled = tier >= shop.value('pick'); });
    selectSlot('next');
    picker.showModal();
    pickQueued.focus();
  }

  for (const power of [magnet, rain]) {
    power.button.addEventListener('click', () => startPower(power));
  }
  for (const [button, mode] of [[godBtn, 'godMode'], [autoRainBtn, 'autoRain'], [netBtn, 'net']]) {
    button.addEventListener('click', e => {
      if (e.detail) button.blur();
      toggleMode(mode);
    });
  }
  nextBtn.addEventListener('click', openPicker);
  pickNext.addEventListener('click', openPicker);
  document.getElementById('pickRandom').addEventListener('click', () => choosePiece(null));
  pickCurrent.addEventListener('click', () => selectSlot('pending'));
  pickQueued.addEventListener('click', () => selectSlot('next'));
  document.getElementById('pickerClose').addEventListener('click', () => picker.close());

  swapBtn.addEventListener('click', swapPieces);
  shakeBtn.addEventListener('click', startShake);
  window.addEventListener('keydown', (e) => {
    if (pauseOpen() || isTyping(e) || document.querySelector?.('.modal.show')) return;
    if (e.target?.tagName === 'BUTTON' && (e.code === 'Enter' || e.code === 'Space')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.repeat) {
      if (e.code === 'KeyX') swapPieces();
      if (e.code === 'KeyB') toggleMode('net');
      if (e.code === 'KeyN') openPicker();
      if (e.code === 'KeyS') startShake();
      if (e.code === 'KeyM') startPower(magnet);
      if (e.code === 'KeyJ') startPower(rain);
      if (e.code === 'KeyG') toggleMode('godMode');
      if (e.code === 'KeyC') toggleMode('autoRain');
    }

    if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      moveAim(state.aimX - 14);
      e.preventDefault();
    } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      moveAim(state.aimX + 14);
      e.preventDefault();
    } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowDown') {
      /* 空格/回车只在局内投放；结束后不再用它们重开（免得手快连着开新局） */
      if (!state.over) { tryDrop(); e.preventDefault(); }
    } else if (e.code === 'KeyR') {
      if (!e.repeat) requestRestart();
      e.preventDefault();
    }
  });

  function paintSoundBtn() {
    const lbl = soundBtn.querySelector('.lbl');
    if (lbl) lbl.textContent = Sound.muted ? '静音' : '音效';
    soundBtn.setAttribute('aria-pressed', String(!Sound.muted));
  }

  soundBtn.addEventListener('click', () => {
    Sound.muted = !Sound.muted;
    saveSetting(MUTE_KEY, Sound.muted ? '1' : '0');
    paintSoundBtn();
    if (!Sound.muted) Sound.merge(1);
  });

  // Pointer clicks should hand Space back to the board. Keyboard users
  // retain focus and can still activate controls with Space and Enter.
  document.addEventListener('click', event => {
    if (event.detail > 0) event.target.closest?.('button')?.blur();
  }, true);
  document.getElementById('finishCancel').addEventListener('click', () => finishDialog.close());
  document.getElementById('finishConfirm').addEventListener('click', () => {
    if (!finishDialog.open) return;
    finishDialog.close();
    if (state.over) settle();
    else endRound(false);
  });
  resetBtn.addEventListener('click', requestRestart);
  restartBtn.addEventListener('click', reset);

  /* ---------------------------------------------------------
   *  素材加载
   * ------------------------------------------------------- */

  /* 贴图加载。三点很重要：
       1) 弱网下「一次没拉到」很常见，**不重试**的话玩家会一直看到兜底的程序化水果
          （一堆卡通脸），观感就是"图挂了"，所以失败要退避重试；
       2) 必须等 decode() 完成再拿去 drawImage，否则浏览器会画出还没解码完的半成品；
       3) 全部失败也不影响玩，只是回退成程序化水果。 */
  const SPRITE_RETRY = 3;      // 每个素材最多试几次

  let blurImg = null;          // 极模糊占位图（内联 data URL，秒到）
  const blurCfg = window.FRUIT_BLUR || null;

  function loadBlur() {
    if (!blurCfg || !blurCfg.src) return;
    const im = new Image();
    im.onload = () => { blurImg = im; };
    im.src = blurCfg.src;
  }

  function loadSprites() {
    let left = 0;

    function fetchOne(f, attempt) {
      const img = new Image();
      img.onload = () => {
        const ready = () => {
          f.img = img;
          if (--left === 0) refreshPreviews();
        };
        if (img.decode) img.decode().then(ready, ready);
        else ready();
      };
      img.onerror = () => {
        if (attempt < SPRITE_RETRY) {
          /* 退避 + 抖动，避免一批图同时重试又同时失败 */
          const wait = 600 * Math.pow(2.4, attempt - 1) + Math.random() * 300;
          setTimeout(() => fetchOne(f, attempt + 1), wait);
          return;
        }
        left--;
        if (window.console) console.warn('[danaiwa] 素材载入失败，已回退为程序化水果：' + f.file);
        if (left === 0) refreshPreviews();
      };
      /* 重试时换一个带参地址，绕开浏览器对上次失败结果的缓存 */
      img.src = attempt > 1 ? (f.file + '?retry=' + attempt) : f.file;
    }

    for (let i = 0; i < FRUITS.length; i++) {
      const f = FRUITS[i];
      if (!f.file) continue;
      left++;
      fetchOne(f, 1);
    }
    return left;
  }

  function refreshPreviews() {
    drawNext();
    drawChain();
  }

  /* ---------------------------------------------------------
   *  启动
   * ------------------------------------------------------- */

  function boot() {
    resizeCanvas();
    if (window.ResizeObserver) {
      new ResizeObserver(resizeCanvas).observe(stage);
    }
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 120));

    paintSoundBtn();

    /* 越线那一屏的两个按钮 */
    if (reviveBtn) reviveBtn.addEventListener('click', revive);
    if (giveUpBtn) giveUpBtn.addEventListener('click', settle);

    drawChain();
    reset();
    loadBlur();             // 占位图是内联的，几乎立刻可用
    loadSprites();          // 贴图异步到位，到了会自动重画预览
    requestAnimationFrame((t) => { last = t; requestAnimationFrame(frame); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* 调试句柄（控制台可用）：__DNW__.state / .reset() / .drop() / .FRUITS / .render() */
  window.__DNW__ = { state, reset, revive, settle, gameOver, tryDrop, stepPhysics, update, FRUITS,
                     render, resizeCanvas, shapeOf, makeBall, paintRevives, addScore,
                     MAX_BONUS, REVIVE_STEP,
                     blurReady: () => !!blurImg };
})();
