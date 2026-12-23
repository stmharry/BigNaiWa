(() => {
  'use strict';
  const shop = window.Workshop;
  const $ = id => document.getElementById(id);
  const dialog = $('shopDialog');
  const skillDialog = $('skillDialog');
  const powers = $('powers');
  const skillHome = powers.parentElement;
  const slot = document.querySelector('.shop-slot');
  const mobile = window.matchMedia('(max-width: 950px), (orientation: portrait)');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const number = n => n.toLocaleString('zh-CN');
  const short = n => n >= 1e8 ? Math.floor(n / 1e7) / 10 + '亿'
    : n >= 1e5 ? Math.floor(n / 1000) / 10 + '万' : number(n);
  const icon = key => '<svg aria-hidden="true" class="symbol"><use href="#i-' + key + '"/></svg>';
  const skills = [...document.querySelectorAll('[data-skill]')];
  const filters = [...document.querySelectorAll('[data-filter]')];
  const groups = { income: ['tap', 'idle', 'merge', 'combo'], skills: ['shake', 'swap', 'magnet', 'pick', 'rain'], modes: ['net', 'autoRain', 'godMode'] };
  const rows = {};
  let toastTimer;

  function message(text) {
    const toast = $('toast');
    (dialog.open ? dialog : document.body).append(toast);
    toast.textContent = text;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2100);
  }

  function filter(group) {
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === group));
    for (const [key, row] of Object.entries(rows)) row.hidden = group !== 'all' && !groups[group].includes(key);
    $('goods').scrollTop = 0;
  }

  function createRow(key) {
    const item = shop.catalog[key];
    const row = document.createElement('button');
    row.className = 'good';
    row.dataset.key = key;
    row.innerHTML = '<span class="stamp">' + icon(key) + '</span><span class="description"><strong>' + item.name +
      '</strong><small></small><span></span></span><span class="price">' + icon('coin') + '<b></b></span>';
    row.addEventListener('click', () => {
      const cost = shop.price(key);
      if (!cost) return;
      if (!shop.buy(key)) {
        message(cost !== shop.price(key) ? '升级已更新，请确认新价格' : '还差 ' + number(cost - shop.coins) + ' 蛙幣');
        return;
      }
      const level = shop.level(key);
      const action = groups.income.includes(key) ? item.effect(shop.value(key)) : '在「技能」中使用';
      message(item.name + ' Lv.' + level + ' · ' + action);
      if (!reducedMotion.matches) row.animate?.([{ transform: 'scale(.97)' }, { transform: 'scale(1)' }], { duration: 180 });
    });
    rows[key] = row;
    $('goods').append(row);
  }

  let warned = false;
  function render() {
    if (!shop.writable && !warned) {
      warned = true;
      message('浏览器存储不可用，进度仅本次有效');
    }
    const balance = shop.coins;
    $('coins').textContent = $('shopCoins').textContent = short(balance);
    $('coins').title = number(balance);
    $('tapRate').textContent = '+' + shop.value('tap');
    $('idleRate').textContent = shop.value('idle') + ' / 秒';
    $('mascot').setAttribute('aria-label', '点击奶娃赚 ' + shop.value('tap') + ' 蛙幣');
    let count = 0, target, cheapest = Infinity;
    for (const [key, row] of Object.entries(rows)) {
      const cost = shop.price(key), level = shop.level(key), item = shop.catalog[key];
      if (cost <= balance) count++;
      if (cost < cheapest) { cheapest = cost; target = item.name; }
      row.classList.toggle('affordable', cost <= balance);
      if (row.dataset.level === String(level)) continue;
      row.dataset.level = String(level);
      row.disabled = cost === undefined;
      row.querySelector('small').textContent = level ? 'Lv.' + level : '';
      row.querySelector('.description span').textContent = item.effect(item.values[level + (cost ? 1 : 0)]);
      row.querySelector('.price b').textContent = cost ? number(cost) : '已满级';
      row.title = (cost ? '升级后' : '当前') + ' · ' + row.querySelector('.description span').textContent;
    }
    $('available').hidden = !count;
    $('available').textContent = count;
    $('goal').textContent = !target ? '全部升级已完成' : count ? '可购买 ' + count + ' 项升级' : '下个目标 · ' + target;
    $('remaining').textContent = count || !target ? '' : '还差 ' + number(cheapest - balance) + ' 蛙幣';
    $('goalBar').value = target ? Math.min(100, balance * 100 / cheapest) : 100;
    for (const button of skills) {
      const key = button.dataset.skill, item = shop.catalog[key];
      const locked = !shop.level(key);
      button.classList.toggle('locked', locked);
      button.title = item.name + ' (' + button.getAttribute('aria-keyshortcuts') + ') · ' +
        (locked ? number(shop.price(key)) + ' 蛙幣解锁' : item.effect(shop.value(key)));
      button.setAttribute('aria-label', button.title);
    }
    $('nextBtn').title = shop.level('pick') ? '自选角色 (N)' : '查看自选角色升级';
    $('netBtn').setAttribute('data-left', String(shop.value('net') - window.__DNW__.state.savesUsed));
  }

  function open(key) {
    if (mobile.matches && !dialog.open) {
      dialog.append($('shop'));
      dialog.showModal();
    }
    if (!key) return;
    filter('all');
    const row = rows[key];
    row.scrollIntoView({ block: 'nearest' });
    $('goods').focus({ preventScroll: true });
    if (!reducedMotion.matches) row.animate?.([{ background: '#ffe393' }, { background: 'transparent' }], { duration: 1200 });
  }

  $('mascot').addEventListener('click', () => {
    const n = shop.earn('tap');
    const pop = document.createElement('span');
    pop.className = 'coin-pop';
    pop.textContent = '+' + n;
    pop.style.left = (38 + Math.random() * 30) + '%';
    $('mascot').append(pop);
    setTimeout(() => pop.remove(), 720);
  });
  Object.keys(shop.catalog).sort((a, b) => shop.catalog[a].costs[0] - shop.catalog[b].costs[0]).forEach(createRow);
  for (const button of filters) button.addEventListener('click', () => filter(button.dataset.filter));
  $('helpBtn').addEventListener('click', () => $('helpDialog').showModal());
  $('helpClose').addEventListener('click', () => $('helpDialog').close());
  // The same controls live in the sidebar or in the phone's pause menu.
  $('openSkills').addEventListener('click', () => {
    skillDialog.append(powers);
    skillDialog.showModal();
  });
  $('closeSkills').addEventListener('click', () => skillDialog.close());
  skillDialog.addEventListener('close', () => {
    if (!skillDialog.open) skillHome.insertBefore(powers, skillHome.querySelector('.evolution'));
  });
  // Resume before the button's handler runs, including switches to the shop or picker.
  powers.addEventListener('click', event => {
    if (skillDialog.open && event.target.closest('button')) skillDialog.close();
  }, true);
  window.addEventListener('resize', () => {
    if (skillDialog.open && !$('openSkills').offsetWidth) skillDialog.close();
  });
  $('openShop').addEventListener('click', () => open());
  $('closeShop').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    slot.append($('shop'));
    $('toast').hidden = true;
    document.body.append($('toast'));
  });
  mobile.addEventListener('change', () => { if (dialog.open) dialog.close(); });
  for (const modal of [dialog, skillDialog, $('finishDialog'), $('helpDialog'), $('picker')]) {
    modal.addEventListener('click', e => {
      if (e.target !== modal) return;
      const r = modal.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) modal.close();
    });
  }
  shop.changed = render;
  shop.show = open;
  render();
  if (shop.offline) message('欢迎回来 · 工坊赚了 ' + number(shop.offline) + ' 蛙幣');
  setInterval(shop.tick, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) shop.tick(); });
})();
