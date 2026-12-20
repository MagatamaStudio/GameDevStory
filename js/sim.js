/* 模拟核心：新规企画 -> 開発 tick -> 完成（発売/销售待后续段实现） */
(function () {
  const T = window.TABLES;

  function row(list, idx) {
    return list.find((r) => r.idx === idx) || list[0];
  }

  // §5 制作費
  function computeCost(hardIdx, zyanruIdx, naiyoIdx, housinIdx, naiyoNinkiNow) {
    const h = row(T.hard, hardIdx);
    const z = row(T.zyanru, zyanruIdx);
    const n = row(T.naiyo, naiyoIdx);
    const hs = row(T.housin, housinIdx);

    const keisu = Math.trunc((h.THiyouKeisu | 0) / 100);
    let cost = h.TKaihatuhi | 0;
    cost += Math.trunc((z.THiyou | 0) * keisu);
    cost += Math.trunc(((n.THiyou | 0) + 5 * naiyoNinkiNow) * keisu);
    cost = Math.trunc(cost * (100 + (hs.THiyou | 0)) / 100);
    return cost;
  }

  // §6 開発量上限
  function computeSigotoMax(hardIdx, zyanruIdx, naiyoIdx, housinIdx) {
    const h = row(T.hard, hardIdx);
    const z = row(T.zyanru, zyanruIdx);
    const n = row(T.naiyo, naiyoIdx);

    let max = ((h.TSigoto | 0) + (z.TSigoto | 0) + (n.TSigoto | 0)) * 100;
    if (housinIdx === 1) max = Math.trunc(max * 75 / 100);
    if (housinIdx === 2) max = Math.trunc(max * 115 / 100);
    return max;
  }

  function startProject(opts) {
    const s = window.S;
    const cost = computeCost(opts.hard, opts.zyanru, opts.naiyo, opts.housin, opts.naiyoNinkiNow);

    if (s.money < cost) {
      window.logMsg('制作費が足りません（必要 ' + window.fmtNum(cost) + '）');
      return false;
    }
    if (s.kikaku) return false;

    s.money -= cost;
    const sigotoMax = computeSigotoMax(opts.hard, opts.zyanru, opts.naiyo, opts.housin);
    const h = row(T.hard, opts.hard);
    const z = row(T.zyanru, opts.zyanru);
    const n = row(T.naiyo, opts.naiyo);

    // 企画開始時に HardDevelop[KikakuHard]++（SubKeyEvent 0x23AB76，KikakuStartDay 直後）
    if (!Array.isArray(s.hardDevelop) || s.hardDevelop.length !== 30) {
      s.hardDevelop = new Array(30).fill(0);
    }
    s.hardDevelop[opts.hard | 0] = (s.hardDevelop[opts.hard | 0] | 0) + 1;

    s.kikaku = {
      mode: 0,
      hard: opts.hard,
      zyanru: opts.zyanru,
      naiyo: opts.naiyo,
      housin: opts.housin,
      title: (z.TName || '?') + '・' + (n.TName || '?'),
      hiyou: cost,
      sigotoNow: 1,           // 原版付款确认后置 1
      sigotoMax,
      develop: window.STAFF ? window.STAFF.devCount() : 0,
      stopTime: 0,
      pending: null,
      // KikakuEventTime[20]：全 0，[9] = -1 が初期値（-1 で強制球なし）
      eventTime: [0, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      para: [0, 0, 0, 0, 0, 0, 0],
      itemTimeP: new Array(16).fill(0),
      // KikakuZenkaiTime[4]：新規時 [0]=dayWidth*2，其余 0（NewGamePara 0x1B50F3）
      zenkaiTime: [s.clock.dayWidth * 2, 0, 0, 0],
      startedDay: s.clock.day
    };

    window.logMsg('開発開始: ' + s.kikaku.title + ' / ' + (h.TName || '') +
      ' 制作費 ' + window.fmtNum(cost) + ' / 開発量 ' + window.fmtNum(sigotoMax));
    return true;
  }

  function advanceClock() {
    const c = window.S.clock;
    c.hour++;
    if (c.hour >= c.dayWidth) {
      c.hour = 0;
      c.day++;
      if (window.Sales && window.Sales.rollDay) window.Sales.rollDay();
      if (window.STAFF && window.STAFF.tickDay) window.STAFF.tickDay();
      if (window.CONTRACT && window.CONTRACT.tickDay) window.CONTRACT.tickDay();
      // 年度始（day%48==0）：昨年ファン总数快照，供 0x31 增长率
      if (c.day % 48 === 0 && window.SENDEN && window.SENDEN.annualSnapshot) {
        window.SENDEN.annualSnapshot();
      }
      gameDexTick();
    }
  }

  // 7 月第 1 週：MainProcess 0x170C44–0x170DE4 的 AddEvent(8,0,0)。
  // 门禁：KaishaOffice>=1 且 month1==7、day%4==0（每年第 168 日一次）。
  // DoEvent mode 8（0x150B8F）先清 GameDexHuman、置 StatusY=0，EventGChange(4,4) 仅备图形状态；
  // 再按 HelpTalk[2] 选文本：0 → 置 1 并显示初回出展依頼（0x10997B8）；非 0 → 再出展询问
  //（0x10997AC）。末尾 AddKaiwa(text, TModori=0x2C) 打开出展ブース菜单（gamedex.js）。
  function gameDexTick() {
    const s = window.S;
    const c = s.clock;
    const office = (s.staff && s.staff.office) | 0;
    if (office < 1) return;
    const month1 = 1 + Math.trunc(c.day / 4) - 12 * Math.trunc(c.day / 48);
    if (month1 !== 7 || c.day % 4 !== 0) return;
    const ht = s.helpTalk;
    if (!Array.isArray(ht) || ht.length <= 2) return;
    const first = (ht[2] | 0) === 0;
    if (first) ht[2] = 1;
    s.gameDexHuman = 0;
    if (!s.gameDex || typeof s.gameDex !== 'object') {
      s.gameDex = { pending: false, index: 0, guest: 0, statusY: 0 };
    }
    s.gameDex.statusY = 0;
    s.gameDex.pending = true;
    window.logMsg(first
      ? 'ゲームデックス事務局からブース出展の要請がきました!!／' +
        '毎年ゲームデックスには日本中の会社が出展して、自社製品をアピールしています。／' +
        'わが社もいよいよ初出展をして、売上を倍増させるチャンスですね!!'
      : '今年もゲームデックスの開催時期がやってまいりました。／' +
        '会社を世の中にアピールする良い機会です。／出展いたしますか？');
  }

  // 年明け（month1==1, day%4==1）：初年度末を控えた一度だけ資金繰り注意を出す
  // 原版：HelpTalk[7]==1 で AddEvent(0x14,1,0)。ハンドラで本文表示後 3 へ進める。
  function newYearTick() {
    const c = window.S.clock;
    const ht = window.S.helpTalk;
    if (!Array.isArray(ht) || (ht[7] | 0) !== 1) return;
    const month1 = 1 + Math.trunc(c.day / 4) - 12 * Math.trunc(c.day / 48);
    if (month1 !== 1 || c.day % 4 !== 1) return;
    ht[7] = 2;
    ht[7] = 3;
    window.logMsg('そろそろ年度末が近づいてきました。3月末には社員の年俸が引かれるので、' +
      '今のうちに資金繰りを考えておくと良いと思われます。');
  }

  // 3 月末（month1==3, day%4==3）最終 tick：年度末年俸イベント（HelpTalk[7]）
  // 0=初年度は国が負担して控除なし、1/3=全社員の年俸を一括控除、2=本文表示のみ
  function salaryTick() {
    const c = window.S.clock;
    if (!window.STAFF || c.hour !== c.dayWidth - 1 || c.day % 4 !== 3) return;
    const month1 = 1 + Math.trunc(c.day / 4) - 12 * Math.trunc(c.day / 48);
    if (month1 !== 3) return;
    const ht = window.S.helpTalk;
    if (!Array.isArray(ht)) return;
    const st = ht[7] | 0;
    if (st === 0) {
      ht[7] = 1;
      window.logMsg('年度末になりました。来期分の社員の合計年俸が引かれます。' +
        'しかし今期はゲーム振興特例法により国が年俸を負担してくれました!!' +
        '来期からは年度末に社員全員分の年俸が引かれるので、資金難にご注意ください。');
      return;
    }
    if (st === 2) {
      ht[7] = 3;
      window.logMsg('そろそろ年度末が近づいてきました。3月末には社員の年俸が引かれるので、' +
        '今のうちに資金繰りを考えておくと良いと思われます。');
      return;
    }
    ht[7] = 3;
    const total = window.STAFF.salaryTotal();
    window.logMsg('年度末になりました。来期分の社員の合計年俸 ' + window.fmtNum(total) + '万円 が引かれます。');
    window.STAFF.paySalary(true);
  }

  function per(develop) {
    if (develop <= 2) return 10;
    if (develop <= 4) return 15;
    if (develop <= 6) return 20;
    return 25;
  }

  // §5 開発ランダムイベント（MainProcess 0x185D8C–0x1877CD）
  // EventTime[7]＝悪イベント / [8]＝良イベントの種類、発売時 ninki 補正に使う（release.js）
  function sectionA(k, r) {
    const s = window.S;
    const et = k.eventTime;
    if ((et[7] | 0) !== 0) return;
    if (r <= 15) {
      // A1：期待度 -10（下限 0）
      if ((k.mode | 0) <= 2 && (s.gameMax | 0) >= 5) {
        et[7] = 1;
        k.para[5] = Math.max(0, (k.para[5] | 0) - 10);
        window.logMsg('開発イベント: 期待度が下がりました（-10）');
      }
    } else if (r <= 25) {
      // A2：4 方向パラメータ ×(70-Rndm(0,10))%
      if ((s.gameMax | 0) >= 10) {
        et[7] = 2;
        for (let i = 0; i <= 3; i++) {
          k.para[i] = Math.trunc((k.para[i] | 0) * (70 - window.RNG.rndm(0, 10)) / 100);
        }
        window.logMsg('開発イベント: 開発方針に迷いが出ました（4 方向パラメータ低下）');
      }
    }
  }

  function sectionB(k, r) {
    const s = window.S;
    const et = k.eventTime;
    if ((et[8] | 0) !== 0) return;
    if (r <= 15) {
      // B1：HardDevelop >= 3 なら 90% で「良い開発」（para 変化なし）
      const hd = (s.hardDevelop ? s.hardDevelop[k.hard | 0] : 0) | 0;
      if ((k.para[0] | 0) > 80 && (s.gameMax | 0) >= 5 && hd >= 3 &&
          window.RNG.rndm(0, 100) <= 90) {
        et[8] = 1;
        window.logMsg('開発イベント: 開発が順調に進みました');
      }
    } else if (r <= 25) {
      // B2：期待度 +20 / 知名度 +10（各上限 100）
      if ((s.gameMax | 0) >= 8 && (k.para[0] | 0) > 50) {
        et[8] = 2;
        k.para[5] = Math.min(100, (k.para[5] | 0) + 20);
        k.para[6] = Math.min(100, (k.para[6] | 0) + 10);
        window.logMsg('開発イベント: 期待度 +20 / 知名度 +10');
      }
    } else if (r <= 33) {
      // B3：4 方向パラメータ <30 は +10+Rndm(0,5)，それ以外 ×(115+Rndm(0,30))%
      if ((k.para[0] | 0) > 30 && (k.mode | 0) <= 0 && (s.gameMax | 0) >= 5) {
        et[8] = 3;
        for (let i = 0; i <= 3; i++) {
          const p = k.para[i] | 0;
          if (p < 30) k.para[i] = p + (10 + window.RNG.rndm(0, 5));
          else k.para[i] = Math.trunc(p * (115 + window.RNG.rndm(0, 30)) / 100);
        }
        window.logMsg('開発イベント: スタッフの士気が上がりました（4 方向パラメータ上昇）');
      }
    }
  }

  // 毎 tick：zenkai[0..3] を進め、[3] が dayWidth*7 に達したら一度抽签。
  // 抽签前進度 <20% なら抽签しないが、[3] のリセットは先に行う（原版順序）。
  function devEventTick(k) {
    const dw = window.S.clock.dayWidth;
    if (!Array.isArray(k.zenkaiTime)) k.zenkaiTime = [dw * 2, 0, 0, 0];
    const z = k.zenkaiTime;
    z[0]++;
    if (z[0] > dw * 0x30) z[0] = dw * 0x30;
    z[1]++;
    z[2]++;
    z[3]++;
    if (z[3] < dw * 7) return;
    z[3] = -window.RNG.rndm(0, 5);
    if (Math.trunc(k.sigotoNow * 100 / k.sigotoMax) < 20) return;
    const r = window.RNG.rndm(0, 100);
    if (window.RNG.rndm(0, 2) === 0) sectionA(k, r);
    else sectionB(k, r);
  }

  function fireMilestone(k) {
    if (k.pending === '40') {
      k.eventTime[2] = 1;
      window.logMsg('開発 40% 到達（会議イベント）');
    } else if (k.pending === '80') {
      k.eventTime[3] = 1;
      window.logMsg('開発 80% 到達（会議イベント）');
    } else if (k.pending === 'done') {
      k.mode = 2;
      window.logMsg('開発完了: ' + k.title + '（発売待ち）');
    }
    k.pending = null;
  }

  function devTick(k) {
    if (k.sigotoNow <= 0) return;
    if (window.STAFF) k.develop = window.STAFF.devCount();

    // MainProcess 先跑 zenkai 抽签，再推进 sigoto（抽签用的是本 tick 增长前的进度）
    devEventTick(k);

    // 里程碑演出的 30 tick 停顿
    if (k.stopTime > 0) {
      k.stopTime++;
      if (k.stopTime >= 30) {
        k.stopTime = 0;
        fireMilestone(k);
      }
      return;
    }

    k.sigotoNow += per(k.develop);
    if (window.STAFF && window.STAFF.devBalls) window.STAFF.devBalls(k);
    const pct = Math.trunc(k.sigotoNow * 100 / k.sigotoMax);

    if (!k.eventTime[2] && pct >= 40) {
      k.stopTime = 1;
      k.pending = '40';
    } else if (!k.eventTime[3] && pct >= 80) {
      k.stopTime = 1;
      k.pending = '80';
    } else if (k.sigotoNow >= k.sigotoMax) {
      k.sigotoNow = k.sigotoMax;
      k.stopTime = 1;
      k.pending = 'done';
    }
  }

  // §9.2 受注：職員 HumanBall 在 ZyuchuPara 未達方向成长，四项达标即交付。
  // SigotoNow 与 mode 7/8 一样不推进（进度 tick 有 KikakuMode==0 闸门）。
  function devTickContract(k) {
    if (window.STAFF) k.develop = window.STAFF.devCount();
    if (k.done) return;
    if (window.STAFF && window.STAFF.devBallsContract) window.STAFF.devBallsContract(k);
    if (window.CONTRACT && window.CONTRACT.requisitesMet(k)) {
      window.CONTRACT.complete(k);
    }
  }

  function tick() {
    const s = window.S;

    // MainProcess 0x17E7E4：受注納品で立ったフラグを消費して类型/内容解禁を判定
    if ((s.zyanruNaiyoNextCheck | 0) === 1) {
      s.zyanruNaiyoNextCheck = 0;
      if (window.STAFF) {
        window.STAFF.zyanruOK();
        window.STAFF.naiyoOK();
      }
    }

    advanceClock();
    newYearTick();
    salaryTick();

    // 销售结算闸门（§13）：TimeHour % (TimeDayWidth/TimeWeekHanbai) == 0
    if (s.clock.hour % (s.clock.dayWidth / s.clock.weekHanbai) === 0) {
      if (window.Sales) window.Sales.settleAll();
    }

    // 自社ハード 1→2（発売直後 → 販売中）
    if (window.HARDWARE) window.HARDWARE.tick();

    // 方向性アップ中は開発を止めて条の処理だけ進める
    if (window.UPGRADE && window.UPGRADE.isActive()) {
      window.UPGRADE.frame();
      return;
    }

    const k = s.kikaku;
    if (k && (k.mode === 7 || k.mode === 8)) {
      if (window.HARDWARE) window.HARDWARE.devTick(k);
    } else if (k && (k.mode === 0 || k.mode === 1)) {
      devTick(k);
    } else if (k && k.mode === 5) {
      devTickContract(k);
    }
  }

  window.SIM = {
    tick,
    startProject,
    computeCost,
    computeSigotoMax,
    per,
    devEventTick
  };
})();
