/* 自社ハード：企画 → 開発 mode 7/8 → 0→1 初始化 → 発売（spec §14.1 / §15） */
(function () {
  const T = window.TABLES;

  // HardPointIndex 不是字面量：GameForm..cctor 建 int[30] 空数组，AddHard（0x138A30）
  // 每次扫描 HardEnabled 的首个 0 槽 slot，写 HardPointIndex[TPoint]=slot 与
  // HardPoint[slot]=TPoint。発売時に HardIndex=HardPointIndex[MyHardPoint]。
  // MyHardPoint 由 cctor 初始化为 0x19（0x1CAFEA），本表按 AddHard 行顺序装载，
  // 各行 TEnabled 均非 0，故映射为恒等（TPoint 25 → 槽位 25）。
  const MY_HARD_POINT = 25;

  function pointIndexOf(point) {
    const list = T.hard || [];
    const enabled = new Array(30).fill(0);
    const map = {};
    for (let n = 0; n < list.length; n++) {
      const r = list[n];
      let slot = -1;
      for (let i = 0; i < enabled.length; i++) {
        if (!enabled[i]) { slot = i; break; }
      }
      if (slot < 0) return -1;
      map[r.TPoint | 0] = slot;
      enabled[slot] = r.TEnabled | 0;
    }
    const at = map[point | 0];
    return at == null ? -1 : at;
  }

  const CPU_MAX = [0, 1500000, 4000000, 5000000];
  const MEDIA_MAX = [0, 1000000, 2000000, 4000000, 5000000];

  function row(list, idx) {
    return list.find((r) => r.idx === idx) || list[0];
  }

  function init() {
    const S = window.S;
    const hd = T.hard || [];
    S.hardEnabled = hd.map((r) => ((r.TEnabled | 0) === 2 ? 2 : 0));
    S.hardGraph = hd.map(() => 0);
    S.hardLicenseHave = hd.map(() => 0);
    S.hardDay = hd.map(() => 0);
    S.myHardPoint = MY_HARD_POINT;
    S.hardPointIndex = pointIndexOf(S.myHardPoint);
  }

  function seasonMonth(day) {
    return Math.trunc(day / 4) - 12 * Math.trunc(day / 48) + 1;
  }

  // §14 MyHardMaxSyukka（KaishaHardMax 用自增前的值）
  function maxSyukka(cpu, media, keitai) {
    const S = window.S;
    let max = 2000000;

    max += CPU_MAX[cpu | 0] | 0;
    max += MEDIA_MAX[media | 0] | 0;
    max += (S.kaishaFanMax | 0) * 700;

    // 0x20258F/0x2029A0：仅计入 Enabled>=2 的类型/内容，分母仍为全表行数
    const zr = T.zyanru || [];
    const ny = T.naiyo || [];
    const ze = S.zyanruEnabled || [];
    const ne = S.naiyoEnabled || [];
    let sumZ = 0;
    for (let i = 0; i < zr.length; i++) {
      if ((ze[i] | 0) >= 2) sumZ += S.zyanruLevel[i] | 0;
    }
    if (zr.length) {
      max += Math.trunc(Math.trunc(sumZ * 30000 / (zr.length * 50)) * 100);
    }
    let sumN = 0;
    for (let i = 0; i < ny.length; i++) {
      if ((ne[i] | 0) >= 2) sumN += S.naiyoLevel[i] | 0;
    }
    if (ny.length) {
      max += Math.trunc(Math.trunc(sumN * 30000 / (ny.length * 50)) * 100);
    }

    // 社员职业等级（SyainJobLevel[9][8]，staff.js 在採用/昇進/離席时同步）
    let sumJob = 0;
    const sj = S.syainJobLevel;
    if (Array.isArray(sj)) {
      for (let i = 1; i <= 8; i++) {
        const r = sj[i];
        if (!Array.isArray(r)) continue;
        for (let j = 0; j < 8; j++) sumJob += r[j] | 0;
      }
    }
    max += Math.trunc(Math.trunc(sumJob * 30000 / 320) * 100);

    if ((keitai | 0) === 1) {
      const khm = S.kaishaHardMax | 0;
      if (khm <= 2) {
        max = Math.trunc(max * 60 / 100);
      } else if (khm > 6) {
        const mm = seasonMonth(S.clock.day);
        max = Math.trunc(max * (mm === 12 ? 80 + 4 * khm : 80 + 2 * khm) / 100);
      }
    }
    return max;
  }

  // ⚠ 原版硬件路径无 KikakuHiyou 写入点，按部件开发费合计一次性扣除（spec §18）
  function hiyou(cpu, media, keitai) {
    const c = row(T.cpu, cpu | 0);
    const m = row(T.media, media | 0);
    const k = row(T.keitai, keitai | 0);
    return (c.THiyou | 0) + (m.THiyou | 0) + (k.THiyou | 0);
  }

  function devPoint(cpu, media, keitai) {
    const c = row(T.cpu, cpu | 0);
    const m = row(T.media, media | 0);
    const k = row(T.keitai, keitai | 0);
    return (c.TDevPoint | 0) + (m.TDevPoint | 0) + (k.TDevPoint | 0);
  }

  function graphFor(cpu, media, keitai) {
    let g = (keitai | 0) + 0x19;
    if ((cpu | 0) === 3 && (media | 0) === 4) g = (keitai | 0) === 1 ? 0x1B : 0x1C;
    return g;
  }

  function start(opts) {
    const S = window.S;
    if (S.kikaku) return false;
    if ((S.myHardEnabled | 0) >= 1) {
      window.logMsg('自社ハードは既に発売済みです');
      return false;
    }

    const cpu = opts.cpu | 0;
    const media = opts.media | 0;
    const keitai = opts.keitai | 0;
    const cost = hiyou(cpu, media, keitai);

    if ((S.money | 0) < cost) {
      window.logMsg('開発費が足りません（必要 ' + window.fmtNum(cost) + '）');
      return false;
    }

    S.money -= cost;
    const target = devPoint(cpu, media, keitai);
    S.kikaku = {
      mode: 7,
      hardware: true,
      cpu, media, keitai,
      title: '自社ハード',
      hiyou: cost,
      sigotoNow: 1,           // 硬件不走 mode 0 的进度 tick，恒为 1
      sigotoMax: 100,
      develop: 0,
      stopTime: 0,
      para: [0, 0, 0, 0, 0, 0, 0],
      // case 0xD：前半只考核 [0]/[2]
      newHardPara: [target, 0, target, 0, 0, 0, 0]
    };

    window.logMsg('自社ハード開発開始（開発費 ' + window.fmtNum(cost) +
      ' / 目標 ' + window.fmtNum(target) + '）');
    return true;
  }

  function resetStage(k) {
    const target = devPoint(k.cpu, k.media, k.keitai);
    k.mode = 8;
    k.para = [0, 0, 0, 0, 0, 0, 0];
    // case 0xE：後半只考核 [1]/[3]
    k.newHardPara = [0, target, 0, target, 0, 0, 0];
    window.logMsg('自社ハード 前半完了（後半開始）');
  }

  // mode 7/8：社員ごとの HumanBall で未達目標方向を伸ばし、全項目達成で
  // 前半→8 / 後半→0→1 初始化。KikakuSigotoNow は mode 0 専用なので進めない。
  function devTick(k) {
    if (window.STAFF && window.STAFF.devBallsHardware) window.STAFF.devBallsHardware(k);

    const target = k.newHardPara;
    for (let i = 0; i < 4; i++) {
      if ((k.para[i] | 0) < (target[i] | 0)) return;
    }

    if (k.mode === 7) resetStage(k);
    else complete(k);
  }

  function complete(k) {
    const S = window.S;
    const cpu = k.cpu | 0;
    const media = k.media | 0;
    const keitai = k.keitai | 0;

    // 0x2014CB 槽位预留：999→-1，取首个空位后用 999 占住
    const sg = S.hanbai.slotGame;
    for (let i = 0; i < sg.length; i++) {
      if (sg[i] === 999 && i !== (S.myHardHanbai | 0)) sg[i] = -1;
    }
    let slot = -1;
    for (let i = 0; i < sg.length; i++) {
      if (sg[i] === -1) { slot = i; break; }
    }
    if (slot >= 0) {
      S.myHardHanbai = slot;
      sg[slot] = 999;
      S.hanbai.time[slot] = 0;
      const wk = S.hanbai.weekly[slot];
      for (let j = 0; j < wk.length; j++) wk[j] = 0;
    } else {
      S.myHardHanbai = -1;
    }

    const max = maxSyukka(cpu, media, keitai);
    const b = Math.trunc(max / 15000);

    // 0x20366D 0→1 初始化
    S.myHardEnabled = 1;
    S.myHardNinkiLong = 100;
    S.myHardBonus = b;
    S.myHardNinki = b + 200;
    S.myHardLong = b + 200;
    S.myHardKingaku = 0;
    S.myHardMaxSyukka = max;
    S.kaishaHardMax = (S.kaishaHardMax | 0) + 1;

    const hi = S.hardPointIndex | 0;
    S.hardEnabled[hi] = 2;
    S.myHardName = '自社ハード' + S.kaishaHardMax;
    S.hardGraph[hi] = graphFor(cpu, media, keitai);
    S.hardLicenseHave[hi] = 1;
    S.hardDay[hi] = S.clock.day | 0;
    S.hardSyukka[hi] = 0;

    S.kikaku = null;
    S.kikakuDevelop = 0;
    window.logMsg('自社ハード完成: ' + S.myHardName + '（販売上限 ' + window.fmtNum(max) + ' 台）');
  }

  // 0x1724BF 排序段：对 HardEnabled==2 的平台按 HardNinki+HardUpNinki 降序
  function rank() {
    const S = window.S;
    const out = [];
    for (let i = 0; i < T.hard.length; i++) {
      if ((S.hardEnabled[i] | 0) !== 2) continue;
      const self = (i === (S.hardPointIndex | 0)) && S.myHardName;
      out.push({
        idx: i,
        name: self || T.hard[i].TName || '?',
        ninki: (T.hard[i].TNinki | 0) + (S.hardUpNinki[i] | 0)
      });
    }
    out.sort((a, b) => (b.ninki - a.ninki) || (a.idx - b.idx));
    return out;
  }

  // 状态页数据：自社ハード当前周/前日/累计/人气/寿命/上限
  function status() {
    const S = window.S;
    if ((S.myHardEnabled | 0) < 1) return null;
    const slot = S.myHardHanbai | 0;
    const today = (slot >= 0 && slot < S.hanbai.weekly.length) ? (S.hanbai.weekly[slot][0] | 0) : 0;
    const yesterday = (slot >= 0 && slot < S.hanbai.lastDay.length) ? (S.hanbai.lastDay[slot] | 0) : 0;
    return {
      enabled: S.myHardEnabled | 0,
      name: S.myHardName || '',
      syukka: S.hardSyukka[S.hardPointIndex | 0] | 0,
      today,
      yesterday,
      ninki: S.myHardNinki | 0,
      ninkiLong: S.myHardNinkiLong | 0,
      long: S.myHardLong | 0,
      maxSyukka: S.myHardMaxSyukka | 0,
      uriage: S.myHardKingaku | 0,
      slot
    };
  }

  // 1→2（MainProcess 0x171D5F）：无门槛，下一 tick 直接进入贩卖
  function tick() {
    const S = window.S;
    if ((S.myHardEnabled | 0) === 1) {
      S.myHardEnabled = 2;
      window.logMsg('自社ハード発売: ' + (S.myHardName || ''));
    }
  }

  init();

  window.HARDWARE = {
    init, start, devTick, complete, tick, rank, status,
    maxSyukka, hiyou, graphFor, seasonMonth, pointIndexOf
  };
})();
