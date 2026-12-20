/* 方向性アップ（KikakuUpPara）规则级实现（remake_spec §10）
 * - KikakuUpPara 即 Para 下标：0..3 对应 4 项能力，4 = 判定失败（バグ）
 * - 条：每 Rizumu tick 生成 1 根，UpTime=15、UpMode=2，Y=-3*t，Y>0 落地
 * - ParaTime：仅当 >0 时自增，到 4 时 ParaPlus++，>8 归零
 * - 落地：ParaTime ∈ [1,3] 时 ParaPlus++，随后 ParaTime=1
 * - 结算：para[i] += ParaPlus[i]（i=0..4）
 * 原版按渲染帧推进；此处按逻辑 tick 推进（帧时不在规则级验收范围内）。
 * Para[5]/[6]：提交时对 SyainSyurui!=0 的来访者追加 GaichuKitai/GaichuTimeido
 * （SubKeyEvent 0x232981–0x232D58；索引取该行 SyainKyuryo，即 AddGaichu.TPoint）。
 */
(function () {
  const T = window.TABLES;
  const RIZUMU = 4;
  const BAR_UP_TIME = 15;
  const WRAP = 8;

  function st() {
    return window.S.up;
  }

  function resetCounters(u) {
    for (let i = 0; i <= 4; i++) {
      u.paraTime[i] = 0;
      u.paraPlus[i] = 0;
    }
  }

  // upPara = 玩家所选方向 0..3；success=false 时强制 4（バグ）
  function start(opts) {
    const s = window.S;
    if (s.up && s.up.active) return false;
    const o = opts || {};
    let para = o.success === false ? 4 : (o.para | 0);
    if (para < 0 || para > 4) para = 4;
    const point = Math.max(0, o.point | 0);

    s.up = {
      active: true,
      done: point === 0,
      para,
      syain: o.syain == null ? null : (o.syain | 0),
      upTime: point,
      wait: 0,
      rizumu: RIZUMU,
      tick: 0,
      bars: [],
      paraTime: new Array(WRAP + 1).fill(0),
      paraPlus: new Array(WRAP + 1).fill(0),
      startTick: s.clock.day * s.clock.dayWidth + s.clock.hour
    };
    resetCounters(s.up);
    window.logMsg('方向性アップ開始: ' + paraName(para) + ' / 本数 ' + point +
      (o.success === false ? '（判定失敗）' : ''));
    return true;
  }

  const PARA_NAMES = ['おもしろさ', '独創性', 'グラフィック', 'サウンド', 'バグ'];
  function paraName(i) {
    return PARA_NAMES[i] || ('Para' + i);
  }

  function land(u, para) {
    if (para < 0 || para > 4) return;
    const t = u.paraTime[para];
    if (t >= 1 && t <= 3) u.paraPlus[para]++;
    u.paraTime[para] = 1;
  }

  // 1 tick = 原版 1 逻辑帧
  function frame() {
    const u = st();
    if (!u || !u.active || u.done) return;
    u.tick++;

    // _draw5：仅当计数 >0 时推进，4 加计，超过 8 归零
    let t = u.paraTime[u.para];
    if (t > 0) {
      t++;
      if (t === 4) u.paraPlus[u.para]++;
      if (t > WRAP) t = 0;
      u.paraTime[u.para] = t;
    }

    // 条生成：每 Rizumu tick 一根；KikakuUpTime 递减到 0 后不再生成
    if (u.upTime > 0) {
      if (u.wait > 0) {
        u.wait--;
      } else {
        u.upTime--;
        if (u.upTime > 0) u.wait = u.rizumu;
        u.bars.push({ para: u.para, t: BAR_UP_TIME });
      }
    }

    // 条下落：Y = -3*t，Y>0（即 t<0）时落地
    for (const b of u.bars) b.t--;
    const landed = u.bars.filter((b) => b.t < 0);
    if (landed.length) {
      u.bars = u.bars.filter((b) => b.t >= 0);
      for (const b of landed) land(u, b.para);
    }

    if (u.upTime === 0 && u.bars.length === 0) u.done = true;
  }

  // 来访者追加：SyainSyurui!=0 时取 SyainKyuryo（= AddGaichu.TPoint）查表
  function visitorBonus(u) {
    if (!u || u.syain == null) return null;
    const r = (T.syain || []).find((x) => x.idx === (u.syain | 0));
    if (!r || (r.TSyurui | 0) === 0) return null;
    const g = (T.gaichu || []).find((x) => (x.TPoint | 0) === (r.TKyuryo | 0));
    if (!g) return null;
    return { kitai: g.TKitai | 0, timeido: g.TTimeido | 0 };
  }

  // 结算：para[0..4] += ParaPlus[0..4]；来访者另加 para[5]/[6]（各钳 100）
  function commit(kikaku) {
    const u = st();
    if (!u || !u.active) return null;
    const k = kikaku || window.S.kikaku;
    if (!k || !k.para) return null;
    const plus = u.paraPlus.slice(0, 5);
    for (let i = 0; i <= 4; i++) k.para[i] += plus[i];
    const vb = visitorBonus(u);
    if (vb) {
      k.para[5] = Math.min(100, (k.para[5] | 0) + vb.kitai);
      k.para[6] = Math.min(100, (k.para[6] | 0) + vb.timeido);
    }
    u.active = false;
    const parts = plus.map((v, i) => (v ? paraName(i) + ' +' + v : '')).filter(Boolean);
    if (vb && vb.kitai) parts.push('期待度 +' + vb.kitai);
    if (vb && vb.timeido) parts.push('知名度 +' + vb.timeido);
    window.logMsg(parts.length ? '方向性アップ確定: ' + parts.join(' / ') : '方向性アップ確定: 上昇なし');
    return { plus, para: u.para, visitor: vb };
  }

  // 道具页入口（ModeForm 0x2B）：ItemPoint[item] <= 3 的四项方向技术
  // 研究データ >= AddItem.TData 才可用；消耗后按第 n 次使用决定本数
  function useItem(dir, kikaku) {
    const s = window.S;
    const k = kikaku || s.kikaku;
    dir = dir | 0;
    if (!k) return { ok: false, reason: '企画がありません' };
    if (k.mode !== 0 && k.mode !== 1 && k.mode !== 5) return { ok: false, reason: '今は使えません' };
    if (k.mode === 5 && k.done) return { ok: false, reason: '納品待ちです' };
    if (isActive()) return { ok: false, reason: '方向性アップ中です' };

    const row = (window.TABLES.item || []).find((r) => r.idx === dir);
    if (!row) return { ok: false, reason: '道具がありません' };
    if ((row.TDevMode | 0) !== 1) return { ok: false, reason: '方向技術ではありません' };
    if ((window.ITEM ? window.ITEM.have(dir) : 0) <= 0) return { ok: false, reason: '持っていません' };

    if (k.mode === 5) {
      const req = (s.zyuchu.para[k.zyuchu] || [])[dir] | 0;
      if ((k.para[dir] | 0) >= req) return { ok: false, reason: '要求を達成済みです' };
    }

    const cost = row.TData | 0;
    if ((s.kaishaData | 0) < cost) return { ok: false, reason: '研究データが足りません' };

    if (!k.itemTimeP) k.itemTimeP = new Array(16).fill(0);
    const n = k.itemTimeP[dir] | 0;
    let point;
    if (n === 0) point = 12 + window.RNG.rndm(0, 4);
    else if (n === 1) point = 6 + window.RNG.rndm(0, 3);
    else if (n === 2) point = 3 + window.RNG.rndm(0, 3);
    else point = window.RNG.rndm(0, 3);

    s.kaishaData = (s.kaishaData | 0) - cost;
    k.itemTimeP[dir] = n + 1;
    s.chosenMode = dir;
    s.chosenPoint = point;

    if (!start({ para: dir, point, success: true })) {
      s.kaishaData += cost;
      k.itemTimeP[dir] = n;
      return { ok: false, reason: '開始できません' };
    }
    return { ok: true, point, cost };
  }

  function isActive() {
    const u = st();
    return !!(u && u.active);
  }

  function state() {
    return st();
  }

  window.UPGRADE = { start, frame, commit, useItem, isActive, state, paraName, RIZUMU };
})();
