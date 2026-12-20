/* §15 受注：Offer 生成（CallZyuchuList 0x142E90）、接单、mode 5 开发、纳品结算、期限失败
 * 原版容量 32；每日刷新：旧 Offer 一律清理后按在办数追加，报酬含 3 段抽选。
 * mode 5 的 para 成長由職員 HumanBall 驱动（同 mode 7/8）：在 ZyuchuPara 未達方向中
 * 均匀选球，tier/着地補正/研究球共用，CallBallEnd 不按目标封顶（仅 999 钳）。
 */
(function () {
  const T = window.TABLES;

  function z() {
    return window.S.zyuchu;
  }

  function ankenRow(idx) {
    return T.anken.find((r) => r.idx === (idx | 0)) || null;
  }

  function cap() {
    return z().enabled.length;
  }

  // ---- §15 CallZyuchuList ----

  // 旧 Offer（Enabled==1 且 NokoriDay>0）先减天再清空；随后补新单
  function callList() {
    const S = window.S;
    const Z = z();
    const n = cap();
    const R = window.RNG;

    for (let i = 0; i < n; i++) {
      if ((Z.enabled[i] | 0) !== 1) continue;
      if ((Z.nokoriDay[i] | 0) <= 0) continue;
      Z.nokoriDay[i] = (Z.nokoriDay[i] | 0) - 1;
      Z.enabled[i] = 0;
    }

    let active = 0;
    for (let i = 0; i < n; i++) if ((Z.enabled[i] | 0) !== 0) active++;

    let add;
    if (active < 2) add = 3;
    else if (active < 4) add = R.rndm(0, 2) + 1;
    else if (active < 6) add = R.rndm(0, 2);
    else add = 0;
    if (add <= 0) return [];

    const counts = new Array(T.anken.length).fill(0);
    for (let i = 0; i < n; i++) {
      if ((Z.enabled[i] | 0) === 0) continue;
      const a = Z.anken[i] | 0;
      if (a >= 0 && a < counts.length) counts[a]++;
    }
    // 事务所等级不足的案件视为已占位，不再出现
    for (let j = 0; j < counts.length; j++) {
      const r = ankenRow(j);
      if (r && (r.TOffice | 0) > (S.staff.office | 0)) counts[j]++;
    }

    const created = [];
    for (let k = 0; k < add; k++) {
      let slot = -1;
      for (let i = 0; i < n; i++) if ((Z.enabled[i] | 0) === 0) { slot = i; break; }
      if (slot < 0) break;

      const eligible = [];
      for (let j = 0; j < counts.length; j++) if (counts[j] === 0) eligible.push(j);
      if (!eligible.length) break;

      const pick = eligible[R.rndm(0, eligible.length)];
      counts[pick]++;
      const r = ankenRow(pick);
      if (!r) break;

      Z.enabled[slot] = 1;
      Z.anken[slot] = pick;

      let housyu = (r.THousyu | 0) + R.rndm(0, 3) * 100;
      if (R.rndm(0, 10) === 0) housyu *= 2;
      else if (R.rndm(0, 5) === 0) housyu = Math.trunc(housyu * 160 / 100);
      else if (R.rndm(0, 5) === 0) housyu = Math.trunc(housyu * 130 / 100);
      Z.housyu[slot] = housyu;

      Z.simekiri[slot] = r.TSimekiri | 0;
      Z.nokoriDay[slot] = r.TNokoriDay | 0;
      for (let p = 0; p < 4; p++) Z.para[slot][p] = r['TPara' + p] | 0;

      created.push(slot);
    }
    return created;
  }

  // ---- 接单 ----

  function accept(slot) {
    const S = window.S;
    const Z = z();
    slot = slot | 0;
    if (S.kikaku) { window.logMsg('他の企画が進行中です'); return false; }
    if (window.UPGRADE && window.UPGRADE.isActive()) return false;
    if ((Z.enabled[slot] | 0) !== 1) return false;

    const r = ankenRow(Z.anken[slot]);
    if (!r) return false;

    Z.enabled[slot] = 2;
    S.kikaku = {
      mode: 5,
      hard: -1,
      zyanru: -1,
      naiyo: -1,
      housin: 0,
      title: r.TName || '受注',
      hiyou: 0,
      sigotoNow: 1,
      sigotoMax: 5000,
      develop: window.STAFF ? window.STAFF.devCount() : 0,
      stopTime: 0,
      pending: null,
      eventTime: [0, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      para: [0, 0, 0, 0, 0, 0, 0],
      itemTimeP: new Array(16).fill(0),
      series: -1,
      zyuchu: slot,
      done: false,
      formTime: 0,
      startedDay: S.clock.day
    };
    S.kikakuDevelop = 0;

    window.logMsg('受注: ' + r.TName + '（報酬 ' + window.fmtNum(Z.housyu[slot] | 0) +
      ' / 期限 ' + (Z.simekiri[slot] | 0) + ' 日）');
    return true;
  }

  // ---- 开发（mode 5） ----

  function requisitesMet(k) {
    if (!k || k.mode !== 5) return false;
    const req = z().para[k.zyuchu] || [];
    for (let i = 0; i < 4; i++) {
      if ((req[i] | 0) > (k.para[i] | 0)) return false;
    }
    return true;
  }

  function complete(k) {
    if (!k || k.done) return false;
    const r = ankenRow(z().anken[k.zyuchu]);
    k.done = true;
    k.sigotoNow = k.sigotoMax;
    k.formTime = (r ? (r.TData | 0) : 0) + window.RNG.rndm(0, 5);
    window.logMsg('受注完工: ' + k.title + '（納品できます / 研究データ +' + k.formTime + '）');
    return true;
  }

  // 納品：報酬入金 + 研究データ加算（上限 999）+ 类型/内容检查标记
  function deliver(k) {
    const S = window.S;
    const kk = k || S.kikaku;
    if (!kk || kk.mode !== 5 || !kk.done) return false;

    const slot = kk.zyuchu | 0;
    const Z = z();
    const housyu = Z.housyu[slot] | 0;

    S.money += housyu;
    S.kaishaData = Math.min(999, (S.kaishaData | 0) + (kk.formTime | 0));
    S.zyanruNaiyoNextCheck = 1;
    Z.enabled[slot] = 0;
    Z.simekiri[slot] = 0;
    S.kikaku = null;
    S.kikakuDevelop = 0;

    window.logMsg('納品: ' + kk.title + '（報酬 ' + window.fmtNum(housyu) +
      ' / 研究データ +' + (kk.formTime | 0) + '）');
    return true;
  }

  // ---- 期限与失败 ----

  function fail(slot) {
    const S = window.S;
    const Z = z();
    Z.enabled[slot] = 0;
    Z.simekiri[slot] = 0;
    S.kaishaNinki = Math.max(0, (S.kaishaNinki | 0) - 12);

    if (S.kikaku && S.kikaku.mode === 5 && (S.kikaku.zyuchu | 0) === (slot | 0)) {
      const title = S.kikaku.title;
      S.kikaku = null;
      S.kikakuDevelop = 0;
      window.logMsg('受注失敗: ' + title + ' 期限制（会社人気 -12）');
    } else {
      window.logMsg('受注案件 期限切れ（会社人気 -12）');
    }
    return true;
  }

  // 日切：受注中案件 Simekiri--，归零则失败；随后刷新 Offer
  function tickDay() {
    const Z = z();
    for (let i = 0; i < cap(); i++) {
      if ((Z.enabled[i] | 0) !== 2) continue;
      Z.simekiri[i] = (Z.simekiri[i] | 0) - 1;
      if ((Z.simekiri[i] | 0) <= 0) fail(i);
    }
    return callList();
  }

  function offers() {
    const Z = z();
    const out = [];
    for (let i = 0; i < cap(); i++) {
      if ((Z.enabled[i] | 0) !== 1) continue;
      const r = ankenRow(Z.anken[i]);
      out.push({
        slot: i,
        anken: Z.anken[i] | 0,
        name: r ? r.TName : '?',
        office: r ? (r.TOffice | 0) : 0,
        housyu: Z.housyu[i] | 0,
        simekiri: Z.simekiri[i] | 0,
        nokoriDay: Z.nokoriDay[i] | 0,
        para: (Z.para[i] || []).slice(0, 4)
      });
    }
    return out;
  }

  function activeInfo() {
    const Z = z();
    for (let i = 0; i < cap(); i++) {
      if ((Z.enabled[i] | 0) !== 2) continue;
      const r = ankenRow(Z.anken[i]);
      return {
        slot: i,
        name: r ? r.TName : '?',
        housyu: Z.housyu[i] | 0,
        simekiri: Z.simekiri[i] | 0,
        para: (Z.para[i] || []).slice(0, 4)
      };
    }
    return null;
  }

  function init() {
    callList();
  }

  window.CONTRACT = {
    callList,
    accept,
    requisitesMet,
    complete,
    deliver,
    fail,
    tickDay,
    offers,
    activeInfo,
    init
  };
})();
