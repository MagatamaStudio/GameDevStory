/* 销售结算与衰减（规则级复刻 remake_spec §13、§14） */
(function () {
  const LA = (window.GAME_DATA && window.GAME_DATA.literal_arrays) || {};

  function literal(field) {
    for (const k in LA) if (LA[k].field === field) return LA[k].data;
    return null;
  }

  // 12 个月度购买系数（GameForm..cctor）
  const KOUBAI = literal('KoubaiMonth') || [120, 110, 100, 90, 90, 80, 130, 110, 90, 80, 70, 120];

  const MILESTONES = [
    [4, 100000], [5, 250000], [6, 500000], [7, 1000000],
    [8, 2000000], [9, 5000000], [10, 10000000], [11, 20000000]
  ];

  function priceFor(platformSyukka) {
    if (platformSyukka <= 5000000) return 700;
    if (platformSyukka <= 8500000) return 500;
    return 300;
  }

  function fanGain(f) {
    if (f <= 10000) return Math.trunc(f * 100 / 10000);
    if (f <= 50000) return Math.trunc((f - 10000) * 50 / 40000) + 100;
    return Math.trunc((f - 50000) * 50 / 50000) + 150;
  }

  function fanRate(f) {
    if (f < 300) return 100 + Math.trunc(f * 20 / 300);
    if (f < 1000) return 120 + Math.trunc((f - 300) * 40 / 700);
    if (f < 2000) return 140 + Math.trunc((f - 1000) * 40 / 1000);
    if (f < 3000) return 180 + Math.trunc((f - 2000) * 50 / 1000);
    if (f < 5000) return 230 + Math.trunc((f - 3000) * 40 / 2000);
    return 270 + Math.trunc((f - 5000) * 40 / 5000);
  }

  function seasonIndex(day) {
    return Math.trunc(day / 4) - 12 * Math.trunc(day / 48);
  }

  function weekIndex(day) {
    return 1 + seasonIndex(day);
  }

  function checkMilestones(gameIndex, g) {
    for (let m = 0; m < MILESTONES.length; m++) {
      const k = MILESTONES[m][0];
      const th = MILESTONES[m][1];
      if (g.syukka >= th && !window.S.events.call[k]) {
        window.S.events.call[k] = 1;
        window.S.events.queue.push({ mode: 0x11, game: gameIndex, k });
        window.logMsg('販売本数 ' + window.fmtNum(th) + ' 本突破: ' + g.title);
      }
    }
  }

  function settleGame(g, i, slot) {
    const S = window.S;
    const NL = Math.max(1, S.hanbai.ninkiLong[slot] | 0);
    const B = S.hanbai.bonus[slot] | 0;

    let u0 = Math.trunc(NL * NL / 10) * (2 * B + NL) + 10;
    u0 += Math.trunc((g.ninki | 0) / 10);
    u0 = Math.trunc(u0 * (g.ninki | 0) / 200);

    const platform = S.hardSyukka[g.hard] | 0;
    u0 = Math.trunc(u0 * (150 + Math.trunc(platform / 10000)) / 100);

    // 粉丝增长：每个在售游戏各触发一次
    if (weekIndex(S.clock.day) >= 7 && weekIndex(S.clock.day) <= 12) {
      S.kaishaFanMax += fanGain(S.gameDexHuman | 0);
    }

    let u1 = Math.trunc(u0 * fanRate(S.kaishaFanMax | 0) / 100);
    const longLeft = S.hanbai.long[slot] | 0;
    if (longLeft < 25) u1 = Math.trunc(u1 / (25 - longLeft));

    const season = seasonIndex(S.clock.day);
    let u2 = Math.trunc(u1 * KOUBAI[season] / 100);
    if (u2 < 1) u2 = 1;

    g.syukka = (g.syukka | 0) + u2;
    S.syukkaList[0] += u2;
    S.syukkaList[1] += u2;
    S.syukkaList[2] += u2;
    S.hanbai.weekly[slot][0] += u2;

    checkMilestones(i, g);

    const money = Math.trunc(g.syukka * priceFor(platform) / 10000);
    const delta = money - (g.uriage | 0);
    g.uriage = money;
    S.money += delta;
  }

  function endGame(g, slot) {
    const S = window.S;
    window.logMsg(g.title + ' の販売終了（' + window.fmtNum(g.syukka) + '本）');
    if (g.syukka >= 1000000) window.logMsg('ミリオン達成: ' + g.title);
    S.hanbai.time[slot] = 0;
    g.enabled = 3;
  }

  function decaySlot(slot) {
    const S = window.S;
    if (S.hanbai.bonus[slot] > 0) S.hanbai.bonus[slot]--;

    if (S.hanbai.ninkiLong[slot] > 0) {
      if (window.RNG.rndm(0, 42) !== 0) S.hanbai.ninkiLong[slot]--;
      if (S.hanbai.ninkiLong[slot] < 10) S.hanbai.ninkiLong[slot] = 10;
    }

    if (S.hanbai.long[slot] > 0) S.hanbai.long[slot]--;
  }

  function cooldown(g, slot) {
    const S = window.S;
    S.hanbai.time[slot]++;
    if (S.hanbai.time[slot] > 10) {
      S.hanbai.time[slot] = 0;
      S.hanbai.slotGame[slot] = -1;
      g.hanbai = -1;
      g.enabled = 4;
    }
  }

  // §14 自社硬件粉丝倍率（与软件表不同）
  function hardFanRate(f) {
    if (f < 300) return 100 + Math.trunc(f * 20 / 300);
    if (f < 1000) return 120 + Math.trunc((f - 300) * 40 / 700);
    if (f < 2000) return 140 + Math.trunc((f - 1000) * 100 / 1000);
    if (f < 3000) return 200 + Math.trunc((f - 2000) * 150 / 1000);
    if (f < 5000) return 250 + Math.trunc((f - 3000) * 200 / 2000);
    return 300 + Math.trunc((f - 5000) * 250 / 5000);
  }

  function settleHardware() {
    const S = window.S;
    if (S.myHardEnabled !== 2) return;

    const N = S.myHardNinki | 0;
    const NL = Math.max(1, S.myHardNinkiLong | 0);
    const B = S.myHardBonus | 0;
    const L = S.myHardLong | 0;
    const idx = S.hardPointIndex | 0;

    let u = Math.trunc(N * NL / 10) * (2 * B + NL) + 10;
    u += N;
    u = Math.trunc(u * N / 200);
    u += 100;
    if (L < 25) u = Math.trunc(u / (25 - L));
    u = Math.trunc(u * hardFanRate(S.kaishaFanMax | 0) / 100);

    // 上限帽：超过 110% 时 U=0（后续 max(1,U) 仍会卖 1 台/周）
    const cur = S.hardSyukka[idx] | 0;
    const maxSyukka = S.myHardMaxSyukka | 0;
    const cap110 = Math.trunc(maxSyukka * 110 / 100);
    const cap80 = Math.trunc(maxSyukka * 80 / 100);
    if (cap110 < cur) u = 0;
    else if (maxSyukka < cur) u = window.RNG.rndm(0, 30) + 2 * (B + NL);
    else if (cap80 < cur) u = Math.trunc(u * 50 / 100);

    const season = seasonIndex(S.clock.day);
    u = Math.trunc(u * KOUBAI[season] / 100);
    if (u < 1) u = 1;

    S.hardSyukka[idx] = cur + u;
    const slot = S.myHardHanbai | 0;
    if (slot >= 0 && slot < S.hanbai.weekly.length) S.hanbai.weekly[slot][0] += u;

    const money = Math.trunc(S.hardSyukka[idx] * 120 / 10000);
    S.money += money - (S.myHardKingaku | 0);
    S.myHardKingaku = money;

    decayHardware();
  }

  function decayHardware() {
    const S = window.S;
    if (S.myHardBonus > 0) S.myHardBonus--;

    if (S.myHardNinkiLong > 20) {
      if (window.RNG.rndm(0, 42) !== 0) S.myHardNinkiLong--;
    }
    if (S.myHardNinkiLong < 20) S.myHardNinkiLong = 20;

    // 原版 Long≤10 时只停止倒计时并置 KikakuDevelop=0，
    // MyHardEnabled 恒为 2（全二进制无 3），销售按 /(25-L) 持续进行
    if (S.myHardLong > 10) S.myHardLong--;
    else S.kikakuDevelop = 0;
  }

  // 日切归档（0x16FF8C：移位后 HanbaiWeekly[slot][0]=0、HanbaiChart[slot][0]=0）
  // 图表移位属渲染数据，复刻只保留“前日值 + 新→旧历史”等价信息
  function rollDay() {
    const S = window.S;
    for (let slot = 0; slot < S.hanbai.weekly.length; slot++) {
      const wk = S.hanbai.weekly[slot];
      const val = wk[0] | 0;
      S.hanbai.lastDay[slot] = val;
      S.hanbai.hist[slot].unshift(val);
      if (S.hanbai.hist[slot].length > 12) S.hanbai.hist[slot].length = 12;
      wk[0] = 0;
    }
  }

  function settleAll() {
    const S = window.S;

    for (let i = 0; i < S.games.length; i++) {
      const g = S.games[i];
      if (!g || g.enabled !== 2) continue;
      const slot = g.hanbai | 0;
      if (slot < 0 || slot >= 8) continue;
      settleGame(g, i, slot);
    }

    // 衰减（§13.3）
    for (let slot = 0; slot < 8; slot++) {
      const gi = S.hanbai.slotGame[slot];
      const g = S.games[gi];
      if (!g || g.enabled !== 2) continue;
      decaySlot(slot);
      if (S.hanbai.long[slot] === 0) endGame(g, slot);
    }

    // 冷却清理（§13.3）
    for (let i = 0; i < S.games.length; i++) {
      const g = S.games[i];
      if (!g || g.enabled !== 3) continue;
      cooldown(g, g.hanbai | 0);
    }

    // 自社硬件（§14，原版在软件销售之后）
    settleHardware();
  }

  window.Sales = {
    settleAll, rollDay, priceFor, fanGain, fanRate, hardFanRate, seasonIndex, weekIndex, KOUBAI
  };
})();
