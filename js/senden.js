/* 宣伝（AddSenden / AddSdKouka）规则复刻
 * 根拠：SubKeyEvent 页 7 处理器 0x2079D0–0x20A0xx、AddHanbaiSendenNinki 0x138210、
 * Zinko 循环 0x208914–0x209F3A；下游 KaiwaNextAction==19（0x20031B）与
 * ModeForm 0x31 确认折叠（0x2382A6–0x2387FF）。
 * SendenOffice 取自表 TEnabled（cctor 第 3 引数）。
 */
(function () {
  const T = window.TABLES;

  function rows() {
    return (T && T.senden) || [];
  }

  function find(idx) {
    return rows().find((r) => (r.idx | 0) === (idx | 0)) || null;
  }

  function koukaRow(idx) {
    return ((T && T.sdKouka) || []).find((r) => (r.TIndex | 0) === (idx | 0)) || null;
  }

  function rndm(a, b) {
    return window.RNG.rndm(a, b);
  }

  function officeLevel() {
    return (window.S.staff && window.S.staff.office) | 0;
  }

  // 原版列表：i < SendenMax（=12 行）且 SendenOffice[i] <= KaishaOffice
  function available() {
    const off = officeLevel();
    return rows().filter((r) => (r.TEnabled | 0) <= off);
  }

  // AddHanbaiSendenNinki（0x138210）
  function addHanbaiSendenNinki(slot, plus) {
    const S = window.S;
    const ev = S.hanbai.event[slot];
    if (!ev) return;
    const old = ev[2] | 0;
    ev[2] = old + (plus | 0);
    if (ev[2] >= 20) ev[2] = 20;
    S.hanbai.bonus[slot] = Math.trunc(
      (S.hanbai.bonus[slot] | 0) * (ev[2] - old + 100) / 100
    );
  }

  // SendenZinko → ZinkoHenka 的 5×2 循环（0x208914–0x209F3A）
  function sdKouka(idx) {
    const S = window.S;
    const row = koukaRow(idx);
    if (!row) return null;
    if (!S.gameZinko) S.gameZinko = Array.from({ length: 5 }, () => [0, 0]);
    if (!S.zinkoHenka) S.zinkoHenka = Array.from({ length: 5 }, () => [0, 0]);

    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 2; b++) {
        const plus = (row['TPlus' + a + b] | 0);
        if (plus <= 0) {
          S.zinkoHenka[a][b] = plus;
          continue;
        }
        const max = (row['TMax' + a + b] | 0);
        const pct = Math.trunc((S.gameZinko[a][b] | 0) * 100 / max);
        if (pct < 70) {
          if (plus < 5) S.zinkoHenka[a][b] = plus + rndm(0, 2);
          else S.zinkoHenka[a][b] = (plus - 1) + rndm(0, Math.trunc(plus / 5));
        } else if (pct < 95) {
          if (plus < 5) S.zinkoHenka[a][b] = Math.trunc(plus / 2) + rndm(0, 2);
          else S.zinkoHenka[a][b] = (Math.trunc(plus / 2) - 1) + rndm(0, 3);
        } else if (pct < 105) {
          if (rndm(0, 2) === 0) S.zinkoHenka[a][b] = rndm(0, plus);
        }
        // pct >= 105：整段无写入，保留上次 ZinkoHenka
      }
    }
    return S.zinkoHenka;
  }

  // ZinkoHenka 下游：KaiwaNextAction==19（0x20031B）只钳上界并决定是否打开
  // ModeForm 0x31；折叠发生在报告页的決定キー（0x2382F9），不在购买时。
  function ensureZinko() {
    const S = window.S;
    if (!S.gameZinko) S.gameZinko = Array.from({ length: 5 }, () => [0, 0]);
    if (!S.zinkoHenka) S.zinkoHenka = Array.from({ length: 5 }, () => [0, 0]);
    return [S.gameZinko, S.zinkoHenka];
  }

  // 0x20031B：GameZinko+ZinkoHenka > 999 时把增量压到 999-GameZinko
  function clampMax() {
    const [g, h] = ensureZinko();
    let sum = 0;
    const changes = [];
    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 2; b++) {
        const gz = g[a][b] | 0;
        let d = h[a][b] | 0;
        if (gz + d > 999) {
          d = 999 - gz;
          h[a][b] = d;
        }
        sum += d;
        if (d !== 0) changes.push([a, b, d]);
      }
    }
    return { sum, changes };
  }

  // 报告页首帧（0x27A92C）：补下钳，增量不得把累计值压到 0 以下
  function clampHenka() {
    const [g, h] = ensureZinko();
    let sum = 0;
    const changes = [];
    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 2; b++) {
        const gz = g[a][b] | 0;
        let d = h[a][b] | 0;
        if (gz + d > 999) d = 999 - gz;
        else if (gz + d < 0) d = -gz;
        h[a][b] = d;
        sum += d;
        if (d !== 0) changes.push([a, b, d]);
      }
    }
    return { sum, changes };
  }

  // 购买返回：合计≠0 → 打开报告页；合计=0 → 不折叠，HelpTalk[14] 未用时
  // 给一次性提示（0x2008C3，文本 0x1109816c「しかしファンの数は変化ありませんでした…」）
  function prepareReport() {
    const r = clampMax();
    if (r.sum !== 0) return { report: true, sum: r.sum, changes: r.changes };
    let tip = false;
    if (window.S.helpTalk && !(window.S.helpTalk[14] | 0)) {
      window.S.helpTalk[14] = 1;
      tip = true;
    }
    return { report: false, sum: 0, changes: [], tip };
  }

  // 报告页数据：合计与 10 格 = GameZinko + ZinkoHenka（首帧钳制后）
  function reportData() {
    clampHenka();
    const S = window.S;
    const cells = [];
    let total = 0;
    let baseTotal = 0;
    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 2; b++) {
        const base = S.gameZinko[a][b] | 0;
        const henka = S.zinkoHenka[a][b] | 0;
        baseTotal += base;
        total += base + henka;
        cells.push({ age: a, gender: b, base, value: base + henka, henka });
      }
    }
    return { baseTotal, total, cells };
  }

  // 0x27B5BC–0x27C0DF：FormTime 帧驱动（60fps 计帧）
  // >61 置 FormUnload=1（可決定/合计含增量）；>66 后每 8 帧闪按键图标
  function frameFlags(frame) {
    frame = frame | 0;
    return {
      includeHenka: frame > 61,
      canConfirm: frame > 61,
      pressVisible: frame > 66 && Math.trunc(frame / 8) % 2 === 0
    };
  }

  // 0x27B8F9（<=43 显示窗）/ 0x27B726（>=44 滑入）
  function cellTextState(frame, henka) {
    frame = frame | 0;
    henka = henka | 0;
    if (frame >= 44) {
      let offset = 0;
      if (henka > 0) offset = Math.max(0, 61 - frame);
      else if (henka < 0) offset = Math.min(0, frame - 61);
      return { visible: true, offset };
    }
    if (frame >= 23) return { visible: frame <= 43 && henka !== 0, offset: 0 };
    if (frame >= 16) return { visible: false, offset: 0 };
    if (frame >= 6) return { visible: henka !== 0, offset: 0 };
    return { visible: false, offset: 0 };
  }

  // 年度始快照（MainProcess 0x1707F1–0x170C2A）：年计数器 %48==0 时
  // GameKakoZinko = Σ GameZinko[a][b]（不含未结算 ZinkoHenka），作昨年比基数
  function annualSnapshot() {
    const [g] = ensureZinko();
    let total = 0;
    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 2; b++) total += g[a][b] | 0;
    }
    window.S.gameKakoZinko = total;
    return total;
  }

  // ModeForm 0x31 标题（0x27A7E6/0x27A810）：FormX==0/1 各一条，其他值不描标题
  function reportTitle(formX) {
    formX = formX | 0;
    if (formX === 0) return '自社ファンの変化';
    if (formX === 1) return 'ファン層の世代交代';
    return '';
  }

  // 昨年からの全体の伸び率（0x27AFE3）：GameKakoZinko<=0 时不显示
  function growth(total) {
    const base = window.S.gameKakoZinko | 0;
    if (base <= 0) return null;
    const ratio = Math.trunc((total | 0) * 100 / base);
    return { ratio, diff: ratio - 100 };
  }

  // 0x2382F9：決定キー且 FormUnload==1 时无条件折叠
  function confirmHenka() {
    const [g, h] = ensureZinko();
    const changes = [];
    for (let a = 0; a < 5; a++) {
      for (let b = 0; b < 2; b++) {
        const d = h[a][b] | 0;
        if (d !== 0) {
          changes.push([a, b, d]);
          g[a][b] = (g[a][b] | 0) + d;
        }
        h[a][b] = 0;
      }
    }
    return { changes };
  }

  function buy(idx) {
    const S = window.S;
    const r = find(idx);
    if (!r) return { ok: false, reason: '宣伝項目がありません' };
    if ((S.gameMax | 0) <= 0) {
      return { ok: false, reason: 'まだゲームを発売していません' };
    }
    if ((r.TEnabled | 0) > officeLevel()) {
      return { ok: false, reason: '事務所レベルが足りません' };
    }
    const cost = r.THiyou | 0;
    if ((S.money | 0) < cost) {
      return { ok: false, reason: '資金が足りません（必要 ' + window.fmtNum(cost) + '）' };
    }

    // Calcu(-SendenHiyou, TMode=4)
    S.money -= cost;

    // SendenPoint[idx]==2（=ラジオ広告）时 0→1 点亮 EventCall[1]
    if ((r.TPoint | 0) === 2 && (S.events.call[1] | 0) === 0) {
      S.events.call[1] = 1;
    }

    const k = S.kikaku;
    const timeiMax = r.TKikakuTimeiMax | 0;
    let para5 = 0;
    if (k) {
      // 知名度 Para[6]：未达该宣传上限时加 TKikakuTimeiUp，钳 100
      if ((k.para[6] | 0) < timeiMax) {
        k.para[6] = (k.para[6] | 0) + (r.TKikakuTimeiUp | 0);
      }
      if ((k.para[6] | 0) > 100) k.para[6] = 100;

      // 期待度 Para[5]：仅 KikakuMode<=1，且增量后仍低于上限的一半才加
      if ((k.mode | 0) <= 1) {
        const delta = Math.trunc(
          ((S.zyanruNinkiNow[k.zyanru] | 0) + (S.naiyoNinkiNow[k.naiyo] | 0)) / 10
        );
        if ((k.para[5] | 0) + delta < Math.trunc(timeiMax / 2)) {
          k.para[5] = (k.para[5] | 0) + delta;
          para5 = delta;
        }
        if ((k.para[5] | 0) > 100) k.para[5] = 100;
      }
    }

    // 既発売作品（HanbaiGame[slot] >= 0）全部提升人气/售价基数
    const bonusUp = r.TBonusUpPer | 0;
    const slots = [];
    if (S.hanbai && Array.isArray(S.hanbai.slotGame)) {
      for (let slot = 0; slot < S.hanbai.slotGame.length; slot++) {
        if ((S.hanbai.slotGame[slot] | 0) >= 0) {
          addHanbaiSendenNinki(slot, bonusUp);
          slots.push(slot);
        }
      }
    }

    sdKouka(idx);
    const zinko = prepareReport();

    window.logMsg('宣伝: ' + (r.TName || '?') + '（¥' + window.fmtNum(cost) + '）');
    return {
      ok: true, cost, para5, slots,
      zinkoReport: zinko.report, zinkoSum: zinko.sum,
      zinkoChanges: zinko.changes, zinkoTip: zinko.tip === true
    };
  }

  window.SENDEN = {
    MAX: rows().length,
    available,
    buy,
    addHanbaiSendenNinki,
    sdKouka,
    clampMax,
    clampHenka,
    prepareReport,
    reportData,
    growth,
    confirmHenka,
    frameFlags,
    cellTextState,
    reportTitle,
    annualSnapshot
  };
})();
