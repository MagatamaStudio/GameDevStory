/* §20 社員：採用（AddBosyu 費用/日数、候補生成）、席分配、契約金、月給（3 月末） */
(function () {
  const T = window.TABLES;

  const OFFICE_ZISYA_MAX = [5, 7, 9];        // 0x258 OfficeZisyaMax
  const OFFICE_HIKKOSI_HIYOU = [6000, 25000, 0]; // 0x25C OfficeHikkosiHiyou
  const PRESIDENT = 0;                       // AddSyain 行 0 社長太郎

  // 事務所等级对候補 BosyuPoint 的上限（0→≤1 / 1→≤3 / 2→≤5）
  const OFFICE_POINT_CAP = [1, 3, 5];

  // CallHikkosi(TOffice) が設定する BosyuEnabled[0..5]（事務所 Lv.1/2/3）
  const BOSYU_ENABLED = [
    [1, 1, 1, 0, 0, 0],
    [1, 1, 1, 1, 1, 0],
    [1, 1, 1, 1, 1, 1]
  ];

  function bosyuEnabled(office) {
    return (BOSYU_ENABLED[office | 0] || BOSYU_ENABLED[0]).slice();
  }

  function isBosyuEnabled(office, idx) {
    return !!bosyuEnabled(office)[idx | 0];
  }

  function staff() {
    return window.S.staff;
  }

  function capacity() {
    return OFFICE_ZISYA_MAX[staff().office | 0] || OFFICE_ZISYA_MAX[0];
  }

  function officeCost() {
    const o = staff().office | 0;
    return o >= 2 ? 0 : OFFICE_HIKKOSI_HIYOU[o];
  }

  function syainRow(idx) {
    return T.syain.find((r) => r.idx === idx) || null;
  }

  function kyuryoOf(idx) {
    const r = syainRow(idx);
    return r ? (r.TKyuryo | 0) : 0;
  }

  // 在籍職員数（席 1..capacity-1，社長不算）
  function devCount() {
    const x = staff();
    const cap = capacity();
    let n = 0;
    for (let i = 1; i < cap; i++) if ((x.desks[i] | 0) >= 0) n++;
    return n;
  }

  function salaryTotal() {
    const x = staff();
    const cap = capacity();
    let total = 0;
    for (let i = 1; i < cap; i++) {
      if ((x.desks[i] | 0) >= 0) {
        const h = humanAt(i);
        total += h ? (h.kyuryo | 0) : kyuryoOf(x.desks[i] | 0);
      }
    }
    return total;
  }

  // 採用活動開始：扣 AddBosyu.THiyou，TDay 日後生成候補
  function startRecruit(methodIdx) {
    const x = staff();
    if (x.recruit) {
      window.logMsg('採用活動中です（残り ' + x.recruit.remain + ' 日）');
      return false;
    }
    const row = T.bosyu.find((r) => r.idx === (methodIdx | 0));
    if (!row || !isBosyuEnabled(x.office, methodIdx)) return false;

    const cost = row.THiyou | 0;
    if (window.S.money < cost) {
      window.logMsg('採用費が足りません（必要 ' + window.fmtNum(cost) + '）');
      return false;
    }
    window.S.money -= cost;
    x.recruit = { method: methodIdx | 0, remain: row.TDay | 0 };
    window.logMsg('採用開始: ' + row.TName + '（' + (row.TDay | 0) + ' 日後 / ' +
      window.fmtNum(cost) + '）');
    return true;
  }

  // 日切：採用カウントダウン → 0 で候補生成
  function tickDay() {
    const x = staff();
    if (!x.recruit) return;
    x.recruit.remain = (x.recruit.remain | 0) - 1;
    if (x.recruit.remain > 0) return;
    const method = x.recruit.method;
    x.recruit = null;
    generate(method);
  }

  // EventMode 3 特殊候補：EventCall[70..74]==2 且 BosyuKetteiIndex>=3/4/5/5/5 时，
  // 把 TPoint 90..94（ミスターＸ/国王/森野ｸﾏｯｸｽ/ﾁﾝﾊﾟﾝGﾌｫｰｽ/カイロくん）追加到候補末尾。
  // 原版经 SyainPointIndex[90..94] 取 AddSyain 插入序号；表中 TPoint 与行号一一对应，直接反查。
  const SPECIAL_CANDIDATES = [
    { point: 90, call: 70, min: 3 },
    { point: 91, call: 71, min: 4 },
    { point: 92, call: 72, min: 5 },
    { point: 93, call: 73, min: 5 },
    { point: 94, call: 74, min: 5 }
  ];

  // EventMode 3：BosyuKetteiIndex → 候補人数和 BosyuPoint 阈值
  function plan(method) {
    const R = window.RNG;
    if (method === 0) return { target: R.rndm(0, 2) + 2, point: 0 };
    if (method === 1) return { target: R.rndm(0, 2) + 4, point: 0 };
    if (method === 2) return { target: R.rndm(0, 2) + 4, point: 1 };
    if (method === 3) return { target: R.rndm(0, 2) + 5, point: R.rndm(0, 2) + 2 };
    if (method === 4) return { target: R.rndm(0, 3) + 6, point: R.rndm(0, 2) + 3 };
    if (method === 5) return { target: R.rndm(0, 3) + 7, point: R.rndm(0, 2) + 4 };
    return null;
  }

  function generate(method) {
    const x = staff();
    const p = plan(method);
    if (!p) return [];

    const cap = OFFICE_POINT_CAP[x.office | 0];
    const hired = {};
    x.desks.forEach((i) => { if ((i | 0) >= 0) hired[i | 0] = 1; });

    // 0x14F400–0x14F7DB：目标人数逐轮重扫，命中集合中随机取一人（不重复）。
    // 阈值每轮重掷（阈值+1 的 10% 判定在扫描时消耗随机数）；无命中的轮次也照常消耗。
    const chosen = [];
    const picked = new Array(T.syain.length).fill(0);
    for (let round = 0; round < p.target; round++) {
      const hits = [];
      for (let n = 0; n < T.syain.length; n++) {
        const r = T.syain[n];
        if (picked[n]) continue;
        if (r.idx === PRESIDENT) continue;
        if (hired[r.idx]) continue;
        if ((r.TSyurui | 0) !== 0) continue;

        const pt = r.TBosyuP | 0;
        if (pt > 5) continue;

        // 原版：BosyuPoint <= 阈值直接入选（无下界）；阈值+1 有 10% 概率
        let ok = pt <= p.point;
        if (!ok && pt === p.point + 1) ok = window.RNG.rndm(0, 10) === 0;
        if (!ok) continue;
        if (pt > cap) continue;
        hits.push(n);
      }
      if (!hits.length) continue;
      const pick = hits[window.RNG.rndm(0, hits.length)];
      picked[pick] = 1;
      chosen.push(T.syain[pick].idx);
    }

    // 特殊候補（0x14F7F2–0x14FDE4）：在普通候補之后按 90..94 顺序追加
    const call = (window.S.events && window.S.events.call) || [];
    for (let i = 0; i < SPECIAL_CANDIDATES.length; i++) {
      const sc = SPECIAL_CANDIDATES[i];
      if ((method | 0) < sc.min) continue;
      if ((call[sc.call] | 0) !== 2) continue;
      const r = T.syain.find((row) => (row.TPoint | 0) === sc.point);
      if (!r || r.idx === PRESIDENT) continue;
      if (hired[r.idx]) continue;
      if (chosen.indexOf(r.idx) >= 0) continue;
      chosen.push(r.idx);
    }

    x.candidates = chosen;
    window.logMsg('採用結果: 候補 ' + chosen.length + ' 名');
    return chosen;
  }

  // 契約金 SyainKeiyaku，占用 1..capacity-1 中第一個空席
  function hire(idx) {
    const x = staff();
    idx = idx | 0;
    const at = x.candidates.indexOf(idx);
    if (at < 0) return false;

    const cap = capacity();
    let desk = -1;
    for (let i = 1; i < cap; i++) {
      if ((x.desks[i] | 0) < 0) { desk = i; break; }
    }
    if (desk < 0) {
      window.logMsg('事務所の席がいっぱいです');
      return false;
    }

    const r = syainRow(idx);
    if (!r) return false;
    const cost = r.TKeiyaku | 0;
    if (window.S.money < cost) {
      window.logMsg('契約金が足りません（必要 ' + window.fmtNum(cost) + '）');
      return false;
    }

    window.S.money -= cost;
    x.desks[desk] = idx;
    humanAt(desk);
    x.candidates.splice(at, 1);
    window.logMsg('採用: ' + r.TName + '（契約金 ' + window.fmtNum(cost) +
      ' / 月給 ' + window.fmtNum(r.TKyuryo | 0) + '）');
    return true;
  }

  function upgradeOffice() {
    const x = staff();
    if ((x.office | 0) >= 2) return false;
    const cost = officeCost();
    if (window.S.money < cost) {
      window.logMsg('事務所拡張費が足りません（必要 ' + window.fmtNum(cost) + '）');
      return false;
    }
    window.S.money -= cost;
    x.office = (x.office | 0) + 1;
    window.logMsg('事務所を拡張: 席 ' + capacity() + '（' + window.fmtNum(cost) + '）');
    return true;
  }

  // 給与：年度末年俸イベント（HelpTalk[7] 1/3）から呼ばれる一括控除
  function paySalary(silent) {
    const x = staff();
    const day = window.S.clock.day | 0;
    if (x.lastPaidDay === day) return false;
    x.lastPaidDay = day;

    const total = salaryTotal();
    window.S.money -= total;
    if (!silent) {
      window.logMsg('給与支払い: ' + window.fmtNum(total) + '（社員 ' + devCount() + ' 名）');
    }
    return true;
  }

  // ---- 社員個人属性 / HumanBall Para 成長 ----
  // 生成は CallNouryoku/GetParaPower、着地は CallBallEnd（KikakuPara += number）。
  // 乱数は本体とは別ストリーム（S.staff.rngS）を用い、他システムの系列を乱さない。

  function jobTypeRow(jobType) {
    return T.jobType.find((r) => r.idx === (jobType | 0)) || T.jobType[0] || null;
  }

  // AddSyain 1 行から個人レコードを生成（SyainSpeed/SyainTaikyu/SyainPara/JobType/JobLevel）
  function makeHuman(syainIdx) {
    const r = syainRow(syainIdx);
    if (!r) return null;
    const jl = [];
    for (let i = 0; i < 8; i++) jl.push(r['TJobLebel' + i] | 0);
    return {
      syain: syainIdx | 0,
      speed: r.TSpeed | 0,          // SyainSpeed
      taikyuMax: r.TTaikyu | 0,     // SyainTaikyu
      tairyoku: r.TTaikyu | 0,      // HumanTairyoku（現体力）
      para: [r.TPara0 | 0, r.TPara1 | 0, r.TPara2 | 0, r.TPara3 | 0], // SyainPara
      eduPara: [0, 0, 0, 0],        // SyainEduPara
      superMax: r.TSuperMax | 0,    // SyainSuperMax（研修の超成長ストック）
      jobType: r.TJobType | 0,
      jobMuchP: r.TJobMuchP | 0,    // やる気（GetParaPower の一時補正キー）
      jobLevel: jl,                 // SyainJobLevel[8]
      kyuryo: r.TKyuryo | 0,        // SyainKyuryo（昇進で ×1.2）
      devProcess: 0,                // HumanDevProcess
      yoyakuHonou: 0                // ZisyaYoyakuHonou
    };
  }

  function humans() {
    const x = staff();
    if (!x.humans) x.humans = [];
    return x.humans;
  }

  // SyainJobLevel[9][8]（席 × 職種）。MyHardMaxSyukka 按席 1..8 求和。
  function jobLevels() {
    const S = window.S;
    let m = S.syainJobLevel;
    if (!Array.isArray(m) || m.length < 9) {
      m = Array.from({ length: 9 }, () => [0, 0, 0, 0, 0, 0, 0, 0]);
      S.syainJobLevel = m;
    }
    for (let d = 0; d < 9; d++) {
      if (!Array.isArray(m[d]) || m[d].length < 8) m[d] = [0, 0, 0, 0, 0, 0, 0, 0];
    }
    return m;
  }

  function syncJobLevel(desk) {
    if (desk < 0 || desk > 8) return;
    const row = jobLevels()[desk];
    const h = humans()[desk];
    for (let i = 0; i < 8; i++) row[i] = h && h.jobLevel ? (h.jobLevel[i] | 0) : 0;
  }

  // 席 desk の個人レコード。空席は null、社員が変われば作り直す。
  function humanAt(desk) {
    const x = staff();
    const idx = x.desks[desk] | 0;
    const hs = humans();
    if (idx < 0) {
      hs[desk] = null;
      syncJobLevel(desk);
      return null;
    }
    let h = hs[desk];
    if (!h || h.syain !== idx) { h = makeHuman(idx); hs[desk] = h; }
    else if (h.kyuryo == null) {
      const r = syainRow(idx);
      h.kyuryo = r ? (r.TKyuryo | 0) : 0;   // 旧セーブ補正
    }
    syncJobLevel(desk);
    return h;
  }

  // やる気補正：SyainJobMuchP[syain] == JobTypePoint[jobType] のときだけ有効。
  // MuchP 別に一時配列（new int[4]，初期 0）へ SyainPara の割合を書き込む。
  function muchTemp(h, jt) {
    const t = [0, 0, 0, 0];
    if (!jt || (h.jobMuchP | 0) !== (jt.TPoint | 0)) return t;
    const p = h.para;
    switch (h.jobMuchP | 0) {
      case 1: t[0] = Math.trunc(p[0] * 20 / 100); break;
      case 2: t[1] = Math.trunc(p[1] * 20 / 100); break;
      case 3: t[2] = Math.trunc(p[2] * 20 / 100); break;
      case 4: t[3] = Math.trunc(p[3] * 20 / 100); break;
      case 5: t[2] = Math.trunc(p[3] * 30 / 100); break;
      case 6:
        t[0] = Math.trunc(p[0] * 20 / 100);
        t[1] = Math.trunc(p[1] * 20 / 100);
        break;
      case 7:
        for (let i = 0; i < 4; i++) t[i] = Math.trunc(p[i] * 10 / 100);
        break;
      case 8: t[0] = Math.trunc(p[0] * 30 / 100); break;
      case 9: t[0] = Math.trunc(p[0] * 50 / 100); break;
    }
    return t;
  }

  // ParaData：EduPara + trunc((Para+plusLV+extra)*JobTypeParaPer/100) + やる気補正，钳 1..999
  // plusLV は研修の成長量（ParaData の TPlusLV 引数、研修結果の差分計算に使う）
  function paraValue(h, para, plusLV) {
    if (!h) return 1;
    const jt = jobTypeRow(h.jobType);
    const per = jt ? (jt['TPer' + (para | 0)] | 0) : 0;
    const extra = h.paraExtra ? (h.paraExtra[para] | 0) : 0;
    const tmp = muchTemp(h, jt)[para | 0] | 0;
    let v = (h.eduPara[para] | 0) +
      Math.trunc(((h.para[para] | 0) + (plusLV | 0) + extra) * per / 100) + tmp;
    if (v < 1) v = 1;
    if (v > 999) v = 999;
    return v;
  }

  function paraPower(h, para) {
    return paraValue(h, para, 0);
  }

  // CallNouryoku(syain, mode)：P0..P3 を 80/20 で合成（mode=0..3）
  function nouryoku(h, mode) {
    if (!h) return 0;
    const p0 = paraPower(h, 0), p1 = paraPower(h, 1), p2 = paraPower(h, 2), p3 = paraPower(h, 3);
    if (mode === 0) return Math.trunc(p0 * 80 / 200) + Math.trunc(p1 * 20 / 200);
    if (mode === 1) return Math.trunc(p0 * 20 / 200) + Math.trunc(p1 * 80 / 200);
    if (mode === 2) return Math.trunc(p0 * 20 / 200) + Math.trunc(p2 * 80 / 200);
    if (mode === 3) return Math.trunc(p0 * 20 / 200) + Math.trunc(p3 * 80 / 200);
    return 0;
  }

  // 着地増分の素値（cc=CallNouryoku, roll=Rndm(0,100)）。mode:0 通常 / 1 強化 / 2 空振り
  function ballTier(cc, roll, rr) {
    if (cc <= 15) return { n: roll <= 20 ? 2 : 1, mode: 0 };
    if (cc <= 25) {
      if (roll <= 50) return { n: 1, mode: 0 };
      if (roll <= 93) return { n: 2, mode: 1 };
      return { n: 0, mode: 2 };
    }
    if (cc <= 70) {
      if (roll <= 20) return { n: 1 + rr(0, 2), mode: 0 };
      if (roll <= 85) return { n: 2 + rr(0, Math.trunc((cc - 25) / 8) + 1), mode: 1 };
      return { n: 0, mode: 2 };
    }
    if (roll <= 20) return { n: 1 + rr(0, 3), mode: 0 };
    if (roll <= 80) return { n: 5 + rr(0, Math.trunc((cc - 70) / 10) + 1), mode: 1 };
    return { n: 0, mode: 2 };
  }

  // 着地補正：cc2 を再計算し roll で +1 を積み上げ、上限 50
  function refineNumber(h, index, n, rr) {
    let cc2 = nouryoku(h, index);
    if ((n | 0) <= 2) cc2 += 30;
    else if ((n | 0) <= 5) cc2 += 15;
    const r = rr(0, 100);
    let add = 0;
    if (r < Math.trunc(cc2 / 5) + 5) add++;
    if (r < Math.trunc((cc2 - 20) * 6 / 25) + 10) add++;
    if (r < Math.trunc((cc2 - 45) * 7 / 55) + 16) add++;
    if (r < Math.trunc((cc2 - 100) * 6 / 50) + 23) add++;
    if (r < Math.trunc((cc2 - 150) * 10 / 80) + 29) add++;
    if (r < 40) add++;
    let v = (n | 0) + add;
    if (v > 50) v = 50;
    return v;
  }

  // CallBallEnd：index 0..4 → KikakuPara += n（999 钳）；5 → Para[4] -= n；6 → 研究データ
  function applyBall(k, index, n) {
    if (!k || (n | 0) <= 0) return;
    if (index === 6) {
      const S = window.S;
      let v = (S.kaishaData | 0) + n;
      if (v > 999) v = 999;
      S.kaishaData = v;
      return;
    }
    if (!k.para) return;
    if (index === 5) {
      k.para[4] = Math.max(0, (k.para[4] | 0) - n);
      return;
    }
    let v = (k.para[index] | 0) + n;
    if (v > 999) v = 999;
    k.para[index] = v;
  }

  // 独立乱数ストリーム（保存可：S.staff.rngS）
  function srnd() {
    const x = staff();
    if (!(x.rngS >>> 0)) x.rngS = 0x9e3779b9;
    return function (a, b) {
      x.rngS = (x.rngS + 0x6d2b79f5) >>> 0;
      let t = x.rngS;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
      const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      return (a | 0) + Math.floor(u * ((b | 0) - (a | 0)));
    };
  }

  // 研究データ球：index 0..3 の球を独立 10% で研究データへ差し替える（全 mode 共通）。
  // 企画力が研究データを上回る／×120% で 1/2／空振り時は無条件。成立時 index=6。
  function researchBall(k, h, index, mode, n, rr) {
    if (index > 3 || rr(0, 100) >= 10) return { index, n };
    const pd0 = paraPower(h, 0);
    const kd = window.S.kaishaData | 0;
    let flag = pd0 > kd;
    if (!flag && Math.trunc(pd0 * 120 / 100) > kd && rr(0, 2) === 1) flag = true;
    if (!flag) return { index, n };

    let rn = 1 + rr(0, 3);
    const q = paraPower(h, 1);
    if (q >= 120) rn += 5 + rr(0, 6);
    else if (q >= 60) rn += 3 + rr(0, 4);
    else if (q >= 30) rn += 2 + rr(0, 4);
    if ((k.housin | 0) === 3) rn += 2 + rr(0, 3);
    const jt = jobTypeRow(h.jobType);
    const tp = jt ? (jt.TPoint | 0) : -1;
    if ((tp === 0 || tp === 5) && rr(0, 4) <= 1) rn = Math.trunc(rn * 150 / 100);
    return { index: 6, n: rn };
  }

  // 各在籍職員の疲労・開発プロセス・ボール生成/着地（通常開発 mode 0/1）
  function devBalls(k) {
    if (!k || !k.para) return;
    const cap = capacity();
    const rr = srnd();
    for (let desk = 1; desk < cap; desk++) {
      const h = humanAt(desk);
      if (!h) continue;

      if (rr(0, 6) === 0 && h.tairyoku > 0) h.tairyoku--;   // 1/6 で体力 -1

      h.devProcess += h.speed;                              // HumanDevProcess += SyainSpeed
      if (h.devProcess < 1000) continue;
      h.devProcess = 0;

      let index = rr(0, 4);                                 // 0..3
      // KikakuEventTime[9] >= 0 のとき 1/8 で強制球種（通常開発 mode 0 のみ）
      if ((k.mode | 0) === 0 && k.eventTime && (k.eventTime[9] | 0) >= 0 && rr(0, 8) === 0) {
        index = k.eventTime[9] | 0;
      }

      // 炎ボール（0x193D07 の生成分岐）：炎テクノロジーで ZisyaYoyakuHonou=1 に
      // なった社員は次の球が Mode=2/Number=0 で生成され、Index は通常抽選のまま。
      if ((h.yoyakuHonou | 0) === 1) {
        h.yoyakuHonou = 0;
        const fn = fireGrowth(h, index, rr);
        applyBall(k, index, fn);
        const r = syainRow(h.syain);
        window.logMsg('炎ボール: ' + (r ? r.TName : '?') + ' / 上昇 ' + fn);
        continue;
      }

      const cc = nouryoku(h, index);
      const roll = rr(0, 100);
      const tier = ballTier(cc, roll, rr);
      let n = tier.n, mode = tier.mode;
      if (mode === 2) n = 0;

      // 力量奖励：roll < bonus 时转为 para[4] 球，n 封顶 6
      const r2 = rr(0, 100);
      const p0 = h.para[0] | 0;
      let bonus = p0 <= 25 ? 15 : p0 <= 50 ? 13 : p0 <= 100 ? 10 : p0 <= 250 ? 8 : 7;
      if (h.tairyoku < 60) bonus += Math.trunc((60 - h.tairyoku) / 4);
      if (r2 < bonus && (k.mode | 0) === 0) {
        if (n > 6) n = 6;
        index = 4;
      }

      // 研究データ球（独立 10%）：職員の企画力が社の研究データを上回る等で発生し index=6 へ
      ({ index, n } = researchBall(k, h, index, mode, n, rr));

      if (mode !== 2 && index !== 6) n = refineNumber(h, index, n, rr);
      applyBall(k, index, n);
    }
  }

  // 受注（mode 5）/自社ハード（mode 7/8）共用：未達の目標方向から一様に選び、
  // 共通 tier/着地補正で伸ばす。力量奖励は mode 0 専用（0x19471C）；研究球は全 mode 共通。
  // clampToTarget：CallBallEnd 仅 Mode 7/8 按 NewHardPara 封顶，受注不封顶。
  function devBallsTargeted(k, target, clampToTarget) {
    if (!k || !k.para) return;
    const cap = capacity();
    const rr = srnd();
    const tgt = target || [];

    for (let desk = 1; desk < cap; desk++) {
      const h = humanAt(desk);
      if (!h) continue;

      if (rr(0, 6) === 0 && h.tairyoku > 0) h.tairyoku--;

      h.devProcess += h.speed;
      if (h.devProcess < 1000) continue;
      h.devProcess = 0;

      const cand = [];
      for (let i = 0; i < 4; i++) {
        if ((k.para[i] | 0) < (tgt[i] | 0)) cand.push(i);
      }
      if (!cand.length) continue;
      let index = cand[rr(0, cand.length)];

      const cc = nouryoku(h, index);
      const roll = rr(0, 100);
      const tier = ballTier(cc, roll, rr);
      let n = tier.n;
      const mode = tier.mode;
      if (mode === 2) n = 0;

      ({ index, n } = researchBall(k, h, index, mode, n, rr));
      if (mode !== 2 && index !== 6) n = refineNumber(h, index, n, rr);
      if (n <= 0) continue;

      if (index === 6) {
        let v = (window.S.kaishaData | 0) + n;
        if (v > 999) v = 999;
        window.S.kaishaData = v;
        continue;
      }
      let v = (k.para[index] | 0) + n;
      if (v > 999) v = 999;
      if (clampToTarget) {
        const t = tgt[index] | 0;
        if (v > t) v = t;
      }
      k.para[index] = v;
    }
  }

  function devBallsHardware(k) {
    devBallsTargeted(k, k.newHardPara || [], true);
  }

  function devBallsContract(k) {
    const Z = window.S.zyuchu;
    const req = (Z && Z.para && Z.para[k.zyuchu]) || [];
    devBallsTargeted(k, req, false);
  }

  // ---- §15 类型/内容解锁 ----
  // 原版 ZyanruEnabled/NaiyoEnabled：0=未解禁，1=待確認，2=可开发。
  // 类型：ZyanruOK（0x1C5F20），由受注納品置位的 ZyanruNaiyoNextCheck 在 MainProcess 消费。
  // 内容：研修结束时 0→1（0x2361C9），随后 NaiyoOK（0x1AC700）统一 1→2。

  function enabledRows(kind) {
    const S = window.S;
    const list = kind === 'zyanru' ? T.zyanru : T.naiyo;
    const arr = kind === 'zyanru' ? S.zyanruEnabled : S.naiyoEnabled;
    return list.filter((r) => ((arr || [])[r.idx] | 0) >= 2);
  }

  function isEnabled(kind, idx) {
    const S = window.S;
    const arr = kind === 'zyanru' ? S.zyanruEnabled : S.naiyoEnabled;
    return ((arr || [])[idx | 0] | 0) >= 2;
  }

  // 席 1..capacity-1（社長席を除く）の全職種 JobLevel 最大値。
  // 原版は ZisyaSyain[desk] → SyainJobLevel[syain][job] を走査する。
  function maxJobLevels() {
    const x = staff();
    const cap = capacity();
    const mx = [0, 0, 0, 0, 0, 0, 0, 0];
    for (let d = 1; d < cap; d++) {
      if ((x.desks[d] | 0) < 0) continue;
      const h = humanAt(d);
      if (!h || !Array.isArray(h.jobLevel)) continue;
      for (let j = 0; j < 8; j++) {
        const v = h.jobLevel[j] | 0;
        if (v > mx[j]) mx[j] = v;
      }
    }
    return mx;
  }

  // JobPoint==0 && JobLevel==0 は無条件、それ以外は maxLv[JobPoint] >= JobLevel
  function zyanruOK() {
    const S = window.S;
    const en = S.zyanruEnabled;
    if (!Array.isArray(en)) return [];
    const mx = maxJobLevels();
    const opened = [];
    for (let i = 0; i < T.zyanru.length; i++) {
      if ((en[i] | 0) > 1) continue;
      const r = T.zyanru[i];
      const jp = r.TJobIndex | 0;
      const jl = r.TJobLevel | 0;
      const ok = (jp === 0 && jl === 0) || ((mx[jp] | 0) >= jl);
      if (!ok) continue;
      en[i] = 2;
      opened.push(r.TName);
    }
    if (opened.length) window.logMsg('新ジャンル解禁: ' + opened.join(' / '));
    return opened;
  }

  function naiyoOK() {
    const S = window.S;
    const en = S.naiyoEnabled;
    if (!Array.isArray(en)) return [];
    const opened = [];
    for (let i = 0; i < T.naiyo.length; i++) {
      if ((en[i] | 0) !== 1) continue;
      en[i] = 2;
      opened.push(T.naiyo[i].TName);
    }
    if (opened.length) window.logMsg('新内容解禁: ' + opened.join(' / '));
    return opened;
  }

  // 研修直後：NaiyoPara[0]==EduPoint[EduIndex]、[1]==職種、[2]<=JobLevel を 0→1
  function unlockNaiyo(eduRow, h) {
    const S = window.S;
    const en = S.naiyoEnabled;
    if (!Array.isArray(en) || !eduRow || !h) return [];
    const point = eduRow.TPoint | 0;
    const jt = h.jobType | 0;
    const jl = jobLevelOf(h);
    const hit = [];
    for (let i = 0; i < T.naiyo.length; i++) {
      if ((en[i] | 0) !== 0) continue;
      const r = T.naiyo[i];
      if ((r.TPara0 | 0) < 0) continue;
      if ((r.TPara0 | 0) !== point) continue;
      if ((r.TPara1 | 0) !== jt) continue;
      if ((r.TPara2 | 0) > jl) continue;
      en[i] = 1;
      hit.push(r.TName);
    }
    naiyoOK();
    return hit;
  }

  // ---- 研修（ModeForm 0x13）----
  // 支払い 1 回 + 単一 Rndm(0,100) を 4 項目で共用。
  // 一覧は EduOffice <= KaishaOffice の行のみ（読み込み側と同じ門禁）。
  function eduRows() {
    const office = staff().office | 0;
    return T.edu.filter((r) => (r.TEnabled | 0) <= office);
  }

  function educate(desk, eduIdx) {
    const x = staff();
    const h = humanAt(desk);
    if (!h) return false;

    const row = T.edu.find((r) => r.idx === (eduIdx | 0));
    if (!row || (row.TEnabled | 0) > (x.office | 0)) {
      window.logMsg('この研修はまだ受けられません');
      return false;
    }

    const cost = row.THiyou | 0;
    if (window.S.money < cost) {
      window.logMsg('研修費が足りません（必要 ' + window.fmtNum(cost) + '）');
      return false;
    }
    if ((h.tairyoku | 0) <= 20) {
      window.logMsg('体力が足りません（研修には体力 21 以上）');
      return false;
    }

    window.S.money -= cost;

    const R = window.RNG;
    const roll = R.rndm(0, 100);

    // LevelSuperUp 判定：EventCall[0x12] は研修ごとに +1、3 回目は超成長
    const call = window.S.events.call;
    call[18] = (call[18] | 0) + 1;

    const superRoll = R.rndm(0, row.TSuperRnd | 0);
    let superUp = superRoll === 0 || (call[18] | 0) === 3;
    if (superUp && (h.superMax | 0) > 0) {
      h.superMax = (h.superMax | 0) - 1;   // SyainSuperMax -= 1
    } else {
      superUp = false;
    }

    const point = row.TPoint | 0;
    const levelUp = [0, 0, 0, 0];
    for (let i = 0; i < 4; i++) {
      const plus = row['TPlus' + i] | 0;
      let gain = 0;
      if (point === 8) {
        if (roll <= 30) gain = -3 * plus;          // パチンコ：30% で低下
      } else if (superUp) {
        gain = 3 * plus;                           // 超成長：PMax 無視
      } else if ((h.eduPara[i] | 0) < (row['TPMax' + i] | 0)) {
        gain = plus;
      }
      if ((h.eduPara[i] | 0) + gain > 999) gain = 999 - (h.eduPara[i] | 0);
      levelUp[i] = paraValue(h, i, gain) - paraValue(h, i, 0);
    }

    for (let i = 0; i < 4; i++) h.eduPara[i] = (h.eduPara[i] | 0) + levelUp[i];
    h.tairyoku = (h.tairyoku | 0) - (row.TPlus4 | 0);
    if (h.tairyoku <= 0) h.tairyoku = 0;

    window.logMsg((superUp ? '超成長! ' : '') + (row.TName || '研修') + ': ' +
      levelUp.join('/') + '（体力 ' + h.tairyoku + '）');

    unlockNaiyo(row, h);
    return true;
  }

  // ---- 昇進（ModeForm 0x1B）----
  // 研究データ（KaishaData）を JobTypeLevel[level] 支払い、
  // SyainPara += JobLevelPoint[TPoint][level-1]、JobLevel+1、月給 ×120/100。
  // AddJobLevel は site 昇順の呼び出し順（JSON の行順ではない）。
  let JLP = null;
  function jobLevelPoint() {
    if (JLP) return JLP;
    const rows = T.jobLevel.slice().sort((a, b) => (Number(a.site) | 0) - (Number(b.site) | 0));
    JLP = [];
    for (let g = 0; g < 8; g++) {
      const lv = [];
      for (let r = 0; r < 4; r++) {
        const row = rows[g * 4 + r];
        lv.push(row ? [row.T0 | 0, row.T1 | 0, row.T2 | 0, row.T3 | 0] : [0, 0, 0, 0]);
      }
      JLP.push(lv);
    }
    return JLP;
  }

  function jobLevelOf(h) {
    if (!h || !h.jobLevel) return 0;
    return h.jobLevel[h.jobType | 0] | 0;
  }

  // 原版はレベル 5 を上限、レベル 0 は -1 索引になるため対象外（逸脱として明記）
  function promoCost(h) {
    const jt = h ? jobTypeRow(h.jobType) : null;
    const lv = jobLevelOf(h);
    if (!jt || lv < 1 || lv > 4) return null;
    return jt['TLevel' + lv] | 0;
  }

  function promoGain(h) {
    const jt = h ? jobTypeRow(h.jobType) : null;
    const lv = jobLevelOf(h);
    if (!jt || lv < 1 || lv > 4) return null;
    return jobLevelPoint()[jt.TPoint | 0][lv - 1].slice();
  }

  function promote(desk) {
    desk = desk | 0;
    const h = humanAt(desk);
    if (!h) return false;
    const lv = jobLevelOf(h);
    if (lv >= 5) {
      window.logMsg('これ以上昇進できません');
      return false;
    }
    if (lv < 1) {
      window.logMsg('この社員は昇進できません（役職レベル 0）');
      return false;
    }

    const cost = promoCost(h);
    if (cost == null) return false;
    if ((window.S.kaishaData | 0) < cost) {
      window.logMsg('研究データが足りません（必要 ' + window.fmtNum(cost) + '）');
      return false;
    }

    window.S.kaishaData = (window.S.kaishaData | 0) - cost;
    const gain = promoGain(h);
    for (let i = 0; i < 4; i++) h.para[i] = (h.para[i] | 0) + gain[i];
    h.jobLevel[h.jobType | 0] = lv + 1;
    h.kyuryo = Math.trunc((h.kyuryo | 0) * 120 / 100);
    syncJobLevel(desk);

    const r = syainRow(h.syain);
    window.logMsg('昇進: ' + (r ? r.TName : '?') + ' Lv.' + (lv + 1) +
      '（研究データ ' + window.fmtNum(cost) + ' / 月給 ' + window.fmtNum(h.kyuryo) + '）');
    return true;
  }

  // ---- 炎ボール（Mode 2）----
  // 0x19702E-0x1979xx：BallTime 25..75 の各フレームで CallNouryoku を再計算し、
  // cc 帯ごとの単一しきい値で Number+1（1 フレーム 1 回）。上限 50。
  // KaishaZisyaMax==4 の +10 分岐は現行席数表（5/7/9）では到達しないが原典通り残す。
  function fireGrowth(h, index, rr) {
    let num = 0;
    for (let t = 25; t <= 75; t++) {
      let cc = nouryoku(h, index);
      if (capacity() === 4) cc += 10;
      if (num <= 2) cc += 30;
      else if (num <= 5) cc += 15;
      const roll = rr(0, 100);
      let hit;
      if (cc <= 20) hit = roll < Math.trunc(cc / 5) + 5;
      else if (cc <= 45) hit = roll < Math.trunc((cc - 20) * 6 / 25) + 10;
      else if (cc <= 100) hit = roll < Math.trunc((cc - 45) * 7 / 55) + 16;
      else if (cc <= 150) hit = roll < Math.trunc((cc - 100) * 6 / 50) + 23;
      else if (cc <= 230) hit = roll < Math.trunc((cc - 150) * 10 / 80) + 29;
      else hit = roll < 40;
      if (hit) num++;
      if (num > 50) num = 50;
    }
    return num;
  }

  // ---- 転職の教科書（ModeForm 0x1A）----
  // 現職を除く全職種。TPoint<=3 は無条件、4/5/6/7 は前提職種の JobLevel 5 が必要。
  const JOB_REQ = { 4: [0, 1], 5: [2, 3], 6: [4, 5], 7: [4, 5, 6] };

  function jobCandidates(h) {
    if (!h) return [];
    const cur = h.jobType | 0;
    const out = [];
    for (const jt of T.jobType) {
      const tp = jt.TPoint | 0;
      if (tp === cur) continue;
      const req = JOB_REQ[tp];
      let ok = true;
      if (req) {
        for (const r of req) {
          if (((h.jobLevel || [])[r] | 0) < 5) { ok = false; break; }
        }
      }
      if (ok) out.push(tp);
    }
    return out;
  }

  // 適用：JobType 差し替え、新職種の JobLevel が 0 なら 1 に。月給は変えない。
  // ItemHave 消費は呼び出し側（ITEM.use）が THeruka==1 のときだけ行う。
  function changeJob(desk, newType) {
    desk = desk | 0;
    newType = newType | 0;
    const h = humanAt(desk);
    if (!h) return false;
    if (jobCandidates(h).indexOf(newType) < 0) return false;

    h.jobType = newType;
    if (!Array.isArray(h.jobLevel)) h.jobLevel = [0, 0, 0, 0, 0, 0, 0, 0];
    if ((h.jobLevel[newType] | 0) === 0) h.jobLevel[newType] = 1;
    syncJobLevel(desk);

    const r = syainRow(h.syain);
    const jt = jobTypeRow(newType);
    window.logMsg('転職: ' + (r ? r.TName : '?') + ' → ' + (jt ? jt.TName : '?'));
    return true;
  }

  function status() {
    const x = staff();
    const cap = capacity();
    const roster = [];
    const pres = syainRow(PRESIDENT);
    if (pres) roster.push({ idx: PRESIDENT, name: pres.TName, kyuryo: pres.TKyuryo | 0, president: true });
    for (let i = 1; i < cap; i++) {
      const idx = x.desks[i] | 0;
      const h = humanAt(i);           // 空席も含めて SyainJobLevel を同期
      if (idx >= 0) {
        const r = syainRow(idx);
        if (r) {
          const jt = h ? jobTypeRow(h.jobType) : null;
          roster.push({
            idx, desk: i, name: r.TName, kyuryo: h ? (h.kyuryo | 0) : (r.TKyuryo | 0),
            speed: h ? h.speed : 0,
            taikyu: h ? h.taikyuMax : 0,
            tairyoku: h ? h.tairyoku : 0,
            para: h ? h.para.slice() : [0, 0, 0, 0],
            eduPara: h ? h.eduPara.slice() : [0, 0, 0, 0],
            paraEff: h ? [0, 1, 2, 3].map((i) => paraPower(h, i)) : [1, 1, 1, 1],
            superMax: h ? (h.superMax | 0) : 0,
            jobLevel: h ? jobLevelOf(h) : 0,
            jobName: jt ? jt.TName : ''
          });
        }
      }
    }
    const cand = x.candidates.map((idx) => {
      const r = syainRow(idx);
      return {
        idx,
        name: r ? r.TName : '?',
        kyuryo: r ? (r.TKyuryo | 0) : 0,
        keiyaku: r ? (r.TKeiyaku | 0) : 0,
        point: r ? (r.TBosyuP | 0) : 0
      };
    });
    return {
      office: x.office | 0,
      capacity: cap,
      hired: devCount(),
      salary: salaryTotal(),
      roster,
      recruit: x.recruit ? { method: x.recruit.method, remain: x.recruit.remain } : null,
      candidates: cand,
      officeCost: officeCost(),
      officeMaxed: (x.office | 0) >= 2,
      bosyu: bosyuEnabled(x.office)
    };
  }

  window.STAFF = {
    capacity,
    officeCost,
    bosyuEnabled,
    isBosyuEnabled,
    devCount,
    salaryTotal,
    startRecruit,
    tickDay,
    generate,
    hire,
    upgradeOffice,
    paySalary,
    status,
    makeHuman,
    humanAt,
    paraValue,
    paraPower,
    eduRows,
    educate,
    jobLevelPoint,
    jobLevelOf,
    promoCost,
    promoGain,
    promote,
    nouryoku,
    ballTier,
    refineNumber,
    applyBall,
    fireGrowth,
    jobCandidates,
    changeJob,
    devBalls,
    devBallsHardware,
    devBallsContract,
    enabledRows,
    isEnabled,
    maxJobLevels,
    zyanruOK,
    naiyoOK,
    unlockNaiyo
  };
})();
