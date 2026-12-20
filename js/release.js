/* 発売：レビュー（§11）→ 初始人气（§12）→ 槽位注册 + 寿命阶梯（§12.6 / §13.1） */
(function () {
  const T = window.TABLES;

  function rndm(a, b) {
    return window.RNG.rndm(a, b);
  }

  // 32×128 组合表。原版在 BootForm::GraphicLoad（0x133E7C）解析字面量 0x109BE3C：
  // "20_81_" + 1620 位数字，内容优先，digits[i] -> [i % 20][i / 20]（0x134070 setbyte）。
  // 実表只覆盖 20×81，其余行列保持 0；GAME_DATA.kumiZyanruNaiyo 可整体覆盖。
  function buildKumi() {
    const gd = window.GAME_DATA || {};
    const rows = 32;
    const cols = 128;
    const out = Array.from({ length: rows }, () => new Array(cols).fill(0));
    const src = gd.kumiZyanruNaiyo || gd.kumi;
    if (Array.isArray(src) && src.length) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = src[r] && src[r][c];
          out[r][c] = (v | 0) || 0;
        }
      }
      return out;
    }
    const ct = gd.combo_table;
    if (ct && typeof ct.digits === 'string') {
      const g = ct.genres | 0;
      const digits = ct.digits;
      for (let i = 0; i < digits.length; i++) {
        const r = i % g;
        const c = Math.trunc(i / g);
        if (r < rows && c < cols) out[r][c] = digits.charCodeAt(i) - 48;
      }
    }
    return out;
  }

  // 读档用：组合表属静态数据，不信任存档内的副本（旧档为全 0），按 GAME_DATA 重建
  function ensureKumi() {
    if (window.S) window.S.kumiZyanruNaiyo = buildKumi();
  }

  function init() {
    const S = window.S;
    if (!S || !T) return;
    const zr = T.zyanru || [];
    const ny = T.naiyo || [];
    const hd = T.hard || [];

    S.zyanruNinkiNow = zr.map((r) => r.TNinki | 0);
    S.naiyoNinkiNow = ny.map((r) => r.TNinki | 0);
    S.zyanruPoint = zr.map((r) => r.TPoint | 0);
    S.naiyoPoint = ny.map((r) => r.TPoint | 0);
    S.zyanruLevel = zr.map(() => 0);
    S.naiyoLevel = ny.map(() => 0);
    S.hardUpNinki = hd.map(() => 0);
    S.kumiZyanruNaiyo = buildKumi();
  }

  // ---- §11 レビュー ----

  function reviewScore(k, reviewer, gameMax) {
    const p = k.para || [];
    const p0 = p[0] | 0;
    const p1 = p[1] | 0;
    const p2 = p[2] | 0;
    const p3 = p[3] | 0;
    let score;

    if (reviewer === 0) {
      score = Math.trunc((300 * p0 + 200 * p1 + 100 * p2 + 100 * p3) / 100);
      score = Math.trunc(score * (90 + rndm(0, 21)) / 100);
    } else if (reviewer === 1) {
      score = Math.trunc((200 * p0 + 300 * p1 + 100 * p2 + 100 * p3) / 100);
      if (rndm(0, 10) <= 6) score = Math.trunc(score * 112 / 100);
    } else if (reviewer === 2) {
      score = Math.trunc((100 * p0 + 100 * p1 + 250 * p2 + 250 * p3) / 100);
    } else {
      // 评审 3：两次独立 Rndm(0,10)，先选 para3 系数，再选乘数
      const d = rndm(0, 10) > 1 ? 250 : 170;
      score = Math.trunc((200 * p0 + 170 * p1 + 160 * p2 + d * p3) / 100);
      score = Math.trunc(score * (rndm(0, 10) > 1 ? 90 : 130) / 100);
    }

    if (gameMax === 2) score = Math.trunc(score * 110 / 100);
    return score;
  }

  function scoreToPoint(score) {
    if (score <= 40) return 1;
    if (score <= 100) return rndm(0, 2) + 2;
    if (score <= 250) return rndm(0, 3) + 3;
    if (score <= 300) return rndm(0, 3) + 4;
    if (score <= 400) return rndm(0, 2) + 5;
    if (score <= 500) return rndm(0, 2) + 6;
    if (score <= 650) return rndm(0, 2) + 7;
    if (score <= 1100) return rndm(0, 2) + 8;
    if (score <= 1300) return 9 + Math.trunc(rndm(0, 4) / 3);
    return rndm(0, 2) + 9;
  }

  function review(k, gameMax) {
    const scores = [];
    const points = [];
    for (let i = 0; i < 4; i++) {
      const sc = reviewScore(k, i, gameMax);
      scores.push(sc);
      points.push(scoreToPoint(sc));
    }
    return { scores, points, crossTen: points[0] + points[1] + points[2] + points[3] };
  }

  // ---- §12 初期人气 ----

  function statBonus(p, kind) {
    if (kind === 1) {
      if (p < 100) return Math.trunc(p * 45 / 100);
      if (p < 200) return 45 + Math.trunc((p - 100) / 4);
      if (p < 500) return 70 + Math.trunc((p - 200) / 15);
      return 90 + Math.trunc((p - 500) / 50);
    }
    if (p < 100) return Math.trunc(p * 25 / 100);
    if (p < 200) return 25 + Math.trunc((p - 100) / 10);
    if (p < 500) return 35 + Math.trunc((p - 200) / 30);
    return 45 + Math.trunc((p - 500) / 100);
  }

  function comboOf(k) {
    const S = window.S;
    const row = S.zyanruPoint[k.zyanru] | 0;
    const col = S.naiyoPoint[k.naiyo] | 0;
    const r = S.kumiZyanruNaiyo[row];
    return (r && r[col]) | 0;
  }

  // 返回到レビュー前的 GameNinki（基础 + 阈值 + 组合 + 発売修正）
  function ninkiBeforeReview(k) {
    const S = window.S;
    const p = k.para || [];
    const p0 = p[0] | 0;
    const p1 = p[1] | 0;
    const p2 = p[2] | 0;
    const p3 = p[3] | 0;

    let ninki = (S.zyanruNinkiNow[k.zyanru] | 0)
      + (S.naiyoNinkiNow[k.naiyo] | 0)
      + Math.trunc((S.zyanruLevel[k.zyanru] | 0) * 30 / 50)
      + Math.trunc((S.naiyoLevel[k.naiyo] | 0) * 30 / 50)
      + (S.kaishaNinki | 0)
      + statBonus(p0, 1) + statBonus(p1, 1) + statBonus(p2, 2) + statBonus(p3, 2);

    if (p0 > 50) ninki = Math.trunc(ninki * 120 / 100);
    if (p0 > 100) ninki = Math.trunc(ninki * 108 / 100);
    if (p1 > 60 && p0 < Math.trunc(p1 * 75 / 100)) ninki = Math.trunc(ninki * 65 / 100);

    let ebx = 0;
    let esi = 0;
    const combo = comboOf(k);
    if (combo === 1) {
      ebx = 15; esi = 25;
    } else if (combo === 2) {
      ebx = 20; esi = 50;
    } else if (combo === 3) {
      esi = rndm(0, 4) <= 2 ? -20 : 0;
    } else if (combo === 4) {
      esi = rndm(0, 4) === 0 ? -60 : -40;
    } else if (combo === 5) {
      if (p1 < 30) {
        ebx = 10;
        esi = rndm(0, 3) === 0 ? 25 : -10;
      } else if (p1 < 80) {
        esi = rndm(0, 3) === 0 ? 30 : -15;
      } else {
        const r = rndm(0, 3);
        esi = r === 0 ? 35 : (r === 1 ? 10 : -15);
      }
    }
    ninki += ebx;
    ninki += esi;

    if (k.eventTime[7] === 1) ninki = Math.trunc(ninki * 50 / 100);
    if (k.eventTime[8] === 1) ninki = Math.trunc(ninki * 130 / 100);
    if (k.eventTime[8] === 2) ninki = Math.trunc(ninki * 118 / 100);
    if (k.housin === 1) {
      ninki = Math.trunc(ninki * (rndm(0, 3) === 0 ? 50 : 70) / 100);
    }
    return ninki;
  }

  // §12.5 レビュー后类型/内容/硬件人气（含封顶），返回追加系数 k
  function applyAftermath(k, crossTen) {
    const S = window.S;
    const h = k.hard;
    const z = k.zyanru;
    const n = k.naiyo;
    S.hardUpNinki[h] = Math.min(50, (S.hardUpNinki[h] | 0) + Math.trunc(crossTen / 6));
    S.zyanruNinkiNow[z] = Math.min(80, (S.zyanruNinkiNow[z] | 0) + Math.trunc(crossTen / 15));
    S.naiyoNinkiNow[n] = Math.min(80, (S.naiyoNinkiNow[n] | 0) + Math.trunc(crossTen / 15));
    return crossTen >= 36 ? 4 : crossTen >= 32 ? 3 : 2;
  }

  function applyGameMax(ninki, gameMax) {
    if (gameMax === 0) ninki = Math.trunc(ninki * 70 / 100);
    else if (gameMax === 1) ninki = Math.trunc(ninki * 90 / 100);
    else if (gameMax === 2) ninki = Math.trunc(ninki * 110 / 100);
    if (gameMax < 5) ninki += gameMax * 5;
    if (ninki < 300 && rndm(0, 4) === 0) ninki = Math.trunc(ninki * 133 / 100);
    return ninki;
  }

  // ---- §12.6 / §13.1 槽位与寿命 ----

  // 999→−1，但为自社硬件保留的槽位保持 999（原版 MyHardHanbai 判断）
  function slotOf() {
    const S = window.S;
    for (let i = 0; i < S.hanbai.slotGame.length; i++) {
      if (S.hanbai.slotGame[i] === 999 && S.myHardHanbai !== i) {
        S.hanbai.slotGame[i] = -1;
      }
    }
    for (let i = 0; i < S.hanbai.slotGame.length; i++) {
      if (S.hanbai.slotGame[i] === -1) return i;
    }
    return -1;
  }

  // crossTen → K（半级用 ×10 表示：6.5 → 65）
  function longFor(crossTen) {
    let k10;
    if (crossTen <= 8) k10 = 60;
    else if (crossTen <= 12) k10 = 65;
    else if (crossTen <= 16) k10 = 70;
    else if (crossTen <= 20) k10 = 75;
    else if (crossTen <= 24) k10 = 80;
    else if (crossTen <= 28) k10 = 85;
    else if (crossTen <= 30) k10 = 90;
    else if (crossTen <= 32) k10 = 100;
    else if (crossTen <= 34) k10 = 105;
    else if (crossTen <= 36) k10 = 110;
    else if (crossTen <= 37) k10 = 115;
    else k10 = 120;                     // ≤40；>40 不可达
    return Math.trunc(window.S.clock.weekHanbai * k10 / 10);
  }

  // ---- 主流程 ----

  function release() {
    const S = window.S;
    const k = S.kikaku;
    if (!k || k.mode !== 2) return null;

    const slot = slotOf();
    if (slot < 0) {
      window.logMsg('販売スロットに空きがありません');
      return null;
    }

    const gameIndex = S.games.length;
    const gameMax = S.gameMax | 0;
    const game = {
      enabled: 2,
      hanbai: slot,
      hard: k.hard,
      zyanru: k.zyanru,
      naiyo: k.naiyo,
      housin: k.housin,
      title: k.title,
      para: (k.para || []).slice(0, 5),
      ninki: 0,
      crossTen: 0,
      syukka: 0,
      uriage: 0
    };

    let ninki = ninkiBeforeReview(k);
    const rev = review(k, gameMax);
    const kAdd = applyAftermath(k, rev.crossTen);
    ninki += rev.crossTen * kAdd;
    ninki = applyGameMax(ninki, gameMax);
    game.ninki = ninki;
    game.crossTen = rev.crossTen;

    // §12.6 槽位注册
    S.hanbai.slotGame[slot] = gameIndex;
    S.hanbai.time[slot] = 0;
    const wk = S.hanbai.weekly[slot];
    for (let i = 0; i < wk.length; i++) wk[i] = 0;
    S.events.call[0] = 0;

    // §13.1 寿命阶梯
    const long = longFor(rev.crossTen);
    S.hanbai.long[slot] = long;
    S.hanbai.maxLong[slot] = long;
    S.hanbai.bonus[slot] = Math.trunc(long * 7 / 10);
    S.hanbai.ninkiLong[slot] = Math.max(0, long - 30);

    S.games.push(game);
    S.gameMax = gameMax + 1;
    S.kikaku = null;

    window.logMsg('発売: ' + game.title + '（レビュー ' + rev.points.join('/') +
      ' = ' + rev.crossTen + ' / 初期人气 ' + ninki + '）');
    return game;
  }

  init();
  window.ensureKumi = ensureKumi;

  window.RELEASE = {
    init,
    ensureKumi,
    release,
    review,
    reviewScore,
    scoreToPoint,
    statBonus,
    ninkiBeforeReview,
    applyAftermath,
    applyGameMax,
    slotOf,
    longFor
  };
})();
