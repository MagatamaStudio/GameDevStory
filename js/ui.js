/* UI：下拉框、预览、状态渲染、按钮绑定 */
(function () {
  const T = window.TABLES;
  const $ = (id) => document.getElementById(id);

  let els = {};
  let logKey = '';
  let rankKey = '';
  let hwKey = '';
  let staffKey = '';
  let saveKey = '';
  let zyuchuKey = '';
  let jobStaffKey = '';
  let jobTypeKey = '';
  let itemsBuilt = false;
  let sendenOfficeKey = '';

  function optionText(r) {
    return (r.TName || '?') + (r.TName_en ? ' / ' + r.TName_en : '');
  }

  function fillSelect(sel, list) {
    sel.innerHTML = '';
    list.forEach((r) => {
      const o = document.createElement('option');
      o.value = String(r.idx);
      o.textContent = optionText(r);
      sel.appendChild(o);
    });
  }

  function selectedRow(list, sel) {
    const idx = parseInt(sel.value, 10);
    return list.find((r) => r.idx === idx) || list[0];
  }

  // 事務所レベルで解禁された採用方法のみ表示（CallHikkosi の BosyuEnabled）
  function renderBosyuSelect() {
    const office = (window.S.staff && window.S.staff.office) | 0;
    const rows = T.bosyu.filter((r) => window.STAFF.isBosyuEnabled(office, r.idx));
    const cur = els.selBosyu.value;
    fillSelect(els.selBosyu, rows);
    if (rows.some((r) => String(r.idx) === cur)) els.selBosyu.value = cur;
  }

  // 解禁済み（Enabled>=2）の类型/内容のみ表示。解禁時のみ再構築し選択を保持。
  let devSelectKey = '';
  function renderDevSelects() {
    if (!els.selZyanru || !window.STAFF) return;
    const zr = window.STAFF.enabledRows('zyanru');
    const ny = window.STAFF.enabledRows('naiyo');
    const key = zr.map((r) => r.idx).join(',') + '|' + ny.map((r) => r.idx).join(',');
    if (key === devSelectKey) return;
    devSelectKey = key;

    const keepZ = els.selZyanru.value;
    const keepN = els.selNaiyo.value;
    fillSelect(els.selZyanru, zr);
    fillSelect(els.selNaiyo, ny);
    if (zr.some((r) => String(r.idx) === keepZ)) els.selZyanru.value = keepZ;
    if (ny.some((r) => String(r.idx) === keepN)) els.selNaiyo.value = keepN;
    updatePreview();
  }

  function naiyoNinkiNow() {
    const idx = parseInt(els.selNaiyo.value, 10);
    const live = window.S.naiyoNinkiNow[idx];
    return live !== undefined ? (live | 0) : (selectedRow(T.naiyo, els.selNaiyo).TNinki | 0);
  }

  function updatePreview() {
    const hard = parseInt(els.selHard.value, 10);
    const zyanru = parseInt(els.selZyanru.value, 10);
    const naiyo = parseInt(els.selNaiyo.value, 10);
    const housin = parseInt(els.selHousin.value, 10);

    const cost = window.SIM.computeCost(hard, zyanru, naiyo, housin, naiyoNinkiNow());
    const max = window.SIM.computeSigotoMax(hard, zyanru, naiyo, housin);

    els.costPreview.textContent = window.fmtNum(cost);
    els.sigotoPreview.textContent = window.fmtNum(max);
    els.hardInfo.textContent = '開発費 ' + window.fmtNum(selectedRow(T.hard, els.selHard).TKaihatuhi | 0);
    els.zyanruInfo.textContent = '開発量 ' + (selectedRow(T.zyanru, els.selZyanru).TSigoto | 0);
    els.naiyoInfo.textContent = '開発量 ' + (selectedRow(T.naiyo, els.selNaiyo).TSigoto | 0);
  }

  function setPanel(id) {
    ['panelIdle', 'panelDev', 'panelHwDev', 'panelDone'].forEach((p) => {
      $(p).classList.toggle('hidden', p !== id);
    });
  }

  function hwList(list) {
    return (list || []).filter((r) => (r.TEnabled | 0) !== 3);
  }

  function updateHwPreview() {
    if (!els.selCPU || !window.HARDWARE) return;
    const cpu = parseInt(els.selCPU.value, 10);
    const media = parseInt(els.selMedia.value, 10);
    const keitai = parseInt(els.selKeitai.value, 10);
    if (isNaN(cpu) || isNaN(media) || isNaN(keitai)) return;

    els.hwCost.textContent = window.fmtNum(window.HARDWARE.hiyou(cpu, media, keitai));
    els.hwMax.textContent = window.fmtNum(window.HARDWARE.maxSyukka(cpu, media, keitai));
    els.cpuInfo.textContent = '開発点 +' + (selectedRow(T.cpu, els.selCPU).TDevPoint | 0);
    els.mediaInfo.textContent = '開発点 +' + (selectedRow(T.media, els.selMedia).TDevPoint | 0);
    els.keitaiInfo.textContent = '開発点 +' + (selectedRow(T.keitai, els.selKeitai).TDevPoint | 0);
  }

  function render() {
    if (window.S.gameDex && window.S.gameDex.pending) dexOpenModal();
    else if (dexOpen) dexCloseModal();
    const s = window.S;
    const c = s.clock;

    els.money.textContent = window.fmtNum(s.money);
    els.date.textContent = 'Day ' + c.day + ' · ' + String(c.hour).padStart(3, '0') + '/' + c.dayWidth;
    els.gameMax.textContent = String(s.gameMax);
    els.kaishaData.textContent = window.fmtNum(s.kaishaData | 0);
    renderDevSelects();
    renderHardwarePanels();
    renderStaff();
    renderItems();
    renderContracts();
    renderSenden();
    renderSave();

    const hwDone = (s.myHardEnabled | 0) >= 1;
    els.btnHardStart.disabled = hwDone;
    els.hwMsg.textContent = hwDone ? '発売済み: ' + s.myHardName : '';

    const k = s.kikaku;
    if (!k) {
      setPanel('panelIdle');
    } else if (k.mode === 7 || k.mode === 8) {
      setPanel('panelHwDev');
      const t = k.newHardPara;
      let pct = 100;
      for (let i = 0; i < 4; i++) {
        const tp = t[i] | 0;
        const pi = tp > 0 ? Math.max(0, Math.min(100, Math.trunc((k.para[i] | 0) * 100 / tp))) : 100;
        if (pi < pct) pct = pi;
        els['hw' + i].textContent = window.fmtNum(k.para[i] | 0) + ' / ' + window.fmtNum(tp);
      }
      els.hwProgressFill.style.width = pct + '%';
      els.hwProgressText.textContent = pct + '%';
      els.hwDevTitle.textContent = '自社ハード開発（' + (k.mode === 7 ? '前半' : '後半') + '）';
      els.hwStage.textContent = k.mode === 7 ? '前半' : '後半';
      els.hwDevNow.textContent = (window.STAFF ? window.STAFF.devCount() : 0) + ' 人';
    } else if (k.mode === 5) {
      setPanel('panelDev');
      const req = s.zyuchu.para[k.zyuchu] || [0, 0, 0, 0];
      let pct = 100;
      for (let i = 0; i < 4; i++) {
        const rq = req[i] | 0;
        const pi = rq > 0 ? Math.max(0, Math.min(100, Math.trunc((k.para[i] | 0) * 100 / rq))) : 100;
        if (pi < pct) pct = pi;
      }
      let met = 0;
      for (let i = 0; i < 4; i++) if ((k.para[i] | 0) >= (req[i] | 0)) met++;
      els.devTitle.textContent = '受注: ' + k.title;
      els.progressFill.style.width = pct + '%';
      els.progressText.textContent = pct + '%';
      els.devNow.textContent = met + ' / 4 項目';
      els.devCount.textContent = String(k.develop);
      els.devState.textContent = k.done
        ? '納品待ち'
        : '進行中（残り ' + (s.zyuchu.simekiri[k.zyuchu] | 0) + ' 日）';
      for (let i = 0; i < 4; i++) {
        els['p' + i].textContent = (k.para[i] | 0) + ' / ' + (req[i] | 0);
      }
      els.p4.textContent = '0';
      els.p5.textContent = String(k.para[5] | 0);
      els.p6.textContent = String(k.para[6] | 0);
      els.zyuchuReq.hidden = false;
      els.zyuchuReq.textContent = '要求 おもしろさ ' + (req[0] | 0) + ' / 独創性 ' + (req[1] | 0) +
        ' / グラフィック ' + (req[2] | 0) + ' / サウンド ' + (req[3] | 0) +
        ' · 報酬 ' + window.fmtNum(s.zyuchu.housyu[k.zyuchu] | 0);
      els.btnDeliver.classList.toggle('hidden', !k.done);
      renderUpgrade();
    } else if (k.mode === 0 || k.mode === 1) {
      setPanel('panelDev');
      els.zyuchuReq.hidden = true;
      els.btnDeliver.classList.add('hidden');
      const pct = Math.max(0, Math.min(100, Math.trunc(k.sigotoNow * 100 / k.sigotoMax)));
      els.devTitle.textContent = k.mode === 1 ? 'バグ取り' : '開発中: ' + k.title;
      els.progressFill.style.width = pct + '%';
      els.progressText.textContent = pct + '%';
      els.devNow.textContent = window.fmtNum(k.sigotoNow) + ' / ' + window.fmtNum(k.sigotoMax);
      els.devCount.textContent = String(k.develop);
      els.devState.textContent = k.stopTime > 0 ? '演出待ち' : '進行中';
      els.p0.textContent = String(k.para[0]);
      els.p1.textContent = String(k.para[1]);
      els.p2.textContent = String(k.para[2]);
      els.p3.textContent = String(k.para[3]);
      els.p4.textContent = String(k.para[4]);
      els.p5.textContent = String(k.para[5] | 0);
      els.p6.textContent = String(k.para[6] | 0);
      renderUpgrade();
    } else {
      setPanel('panelDone');
      const slot = window.RELEASE ? window.RELEASE.slotOf() : -1;
      els.releaseInfo.textContent = slot < 0 ? '空きスロットなし' : '空きスロット: #' + slot;
      els.btnRelease.disabled = slot < 0;
    }

    const key = s.log.length + '|' + (s.log[0] || '');
    if (key !== logKey) {
      logKey = key;
      els.logList.innerHTML = '';
      s.log.slice(0, 40).forEach((m) => {
        const li = document.createElement('li');
        li.textContent = m;
        els.logList.appendChild(li);
      });
    }
  }

  function renderHardwarePanels() {
    const st = window.HARDWARE ? window.HARDWARE.status() : null;

    if (st) {
      els.hwStat.hidden = false;
      els.hwStatText.textContent = st.name + ' · ' + window.fmtNum(st.syukka) + '台';
    } else {
      els.hwStat.hidden = true;
    }
    els.hwInfoBlock.hidden = !st;

    const rank = window.HARDWARE ? window.HARDWARE.rank() : [];
    const rk = rank.map((r) => r.idx + ':' + r.ninki).join(',');
    if (rk !== rankKey) {
      rankKey = rk;
      els.hardRank.innerHTML = '';
      rank.slice(0, 8).forEach((r, i) => {
        const li = document.createElement('li');
        const no = document.createElement('span');
        no.className = 'rk';
        no.textContent = String(i + 1);
        const nm = document.createElement('span');
        nm.className = 'nm';
        nm.textContent = r.name;
        const vl = document.createElement('span');
        vl.className = 'vl';
        vl.textContent = String(r.ninki);
        li.appendChild(no);
        li.appendChild(nm);
        li.appendChild(vl);
        els.hardRank.appendChild(li);
      });
      if (!rank.length) {
        const li = document.createElement('li');
        li.textContent = 'データなし';
        els.hardRank.appendChild(li);
      }
    }

    if (!st) {
      hwKey = '';
      return;
    }
    const key = [st.enabled, st.syukka, st.today, st.yesterday, st.ninki, st.ninkiLong, st.long].join(',');
    if (key === hwKey) return;
    hwKey = key;

    const rows = [
      ['状態', st.enabled === 1 ? '発売準備' : '販売中'],
      ['当日販売', window.fmtNum(st.today) + ' 台'],
      ['前日販売', window.fmtNum(st.yesterday) + ' 台'],
      ['累計販売', window.fmtNum(st.syukka) + ' 台'],
      ['人気', String(st.ninki)],
      ['人気寿命', String(st.ninkiLong)],
      ['製品寿命', String(st.long)],
      ['販売上限', window.fmtNum(st.maxSyukka) + ' 台'],
      ['売上累計', '¥' + window.fmtNum(st.uriage)]
    ];
    els.hwInfo.innerHTML = '';
    rows.forEach((row) => {
      const l = document.createElement('label');
      l.textContent = row[0];
      const b = document.createElement('b');
      b.textContent = row[1];
      els.hwInfo.appendChild(l);
      els.hwInfo.appendChild(b);
    });
  }

  function renderStaff() {
    if (!window.STAFF || !els.staffList) return;
    const st = window.STAFF.status();
    const rk = st.recruit ? st.recruit.method + ':' + st.recruit.remain : '';
    const rs = st.roster.map((r) => (r.president ? 'P' :
      r.idx + ':' + r.tairyoku + ':' + r.superMax + ':' + r.eduPara.join('.') +
      ':' + r.kyuryo + ':' + r.jobLevel + ':' + r.para.join('.'))).join(',');
    const key = [st.office, st.capacity, st.salary, rk, rs,
      st.candidates.map((c) => c.idx).join(',')].join('|');
    if (key === staffKey) {
      els.btnOffice.disabled = st.officeMaxed || window.S.money < st.officeCost;
      updatePromo();
      return;
    }
    staffKey = key;

    renderBosyuSelect();
    els.staffOffice.textContent = 'Lv.' + (st.office + 1);
    els.staffSeats.textContent = (st.hired + 1) + ' / ' + st.capacity;
    els.staffSalary.textContent = window.fmtNum(st.salary);

    els.staffList.innerHTML = '';
    st.roster.forEach((r) => {
      const li = document.createElement('li');
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = r.name + (r.president ? '（社長）' : '');
      const vl = document.createElement('span');
      vl.className = 'vl';
      if (r.president) {
        vl.textContent = window.fmtNum(r.kyuryo);
      } else {
        const pa = (r.paraEff || r.para || []).join('/');
        vl.textContent = '¥' + window.fmtNum(r.kyuryo) + ' · ' + r.jobName + ' Lv.' + (r.jobLevel | 0) +
          ' · 速' + (r.speed | 0) + ' 体' + (r.tairyoku | 0) + '/' + (r.taikyu | 0) + ' P' + pa +
          ((r.superMax | 0) > 0 ? ' 超' + r.superMax : '');
      }
      li.appendChild(nm);
      li.appendChild(vl);
      els.staffList.appendChild(li);
    });

    if (st.recruit) {
      const m = T.bosyu.find((r) => r.idx === st.recruit.method);
      els.staffRecruitMsg.textContent = '採用中: ' + (m ? m.TName : '?') + ' · 残り ' + st.recruit.remain + ' 日';
    } else {
      els.staffRecruitMsg.textContent = '';
    }

    els.candList.innerHTML = '';
    st.candidates.forEach((c) => {
      const li = document.createElement('li');
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = c.name + '（' + window.fmtNum(c.keiyaku) + '）';
      const vl = document.createElement('span');
      vl.className = 'vl';
      vl.textContent = window.fmtNum(c.kyuryo);
      const b = document.createElement('button');
      b.className = 'btn small';
      b.textContent = '採用';
      b.addEventListener('click', () => {
        if (window.STAFF.hire(c.idx)) render();
      });
      li.appendChild(nm);
      li.appendChild(vl);
      li.appendChild(b);
      els.candList.appendChild(li);
    });

    const workers = st.roster.filter((r) => !r.president);
    const prevW = els.selEduStaff.value;
    els.selEduStaff.innerHTML = '';
    workers.forEach((r) => {
      const o = document.createElement('option');
      o.value = String(r.desk);
      o.textContent = r.name;
      els.selEduStaff.appendChild(o);
    });
    if (prevW && workers.some((r) => String(r.desk) === prevW)) els.selEduStaff.value = prevW;

    const edus = window.STAFF.eduRows();
    const prevE = els.selEdu.value;
    els.selEdu.innerHTML = '';
    edus.forEach((r) => {
      const o = document.createElement('option');
      o.value = String(r.idx);
      o.textContent = r.TName + ' ¥' + window.fmtNum(r.THiyou | 0) +
        ' 体-' + (r.TPlus4 | 0);
      els.selEdu.appendChild(o);
    });
    if (prevE && edus.some((r) => String(r.idx) === prevE)) els.selEdu.value = prevE;

    els.btnEdu.disabled = workers.length === 0 || edus.length === 0;

    els.btnOffice.disabled = st.officeMaxed || window.S.money < st.officeCost;
    els.btnOffice.textContent = st.officeMaxed
      ? '事務所 最大'
      : '事務所拡張 ' + window.fmtNum(st.officeCost);

    updatePromo();
  }

  function updatePromo() {
    if (!els.btnPromo) return;
    const desk = parseInt(els.selEduStaff.value, 10);
    const h = isNaN(desk) ? null : window.STAFF.humanAt(desk);
    if (!h) {
      els.btnPromo.disabled = true;
      els.promoCost.textContent = '';
      return;
    }
    const lv = window.STAFF.jobLevelOf(h);
    const cost = window.STAFF.promoCost(h);
    if (lv >= 5) {
      els.btnPromo.disabled = true;
      els.promoCost.textContent = 'Lv.5 最大';
    } else if (cost == null) {
      els.btnPromo.disabled = true;
      els.promoCost.textContent = 'Lv.0 昇進不可';
    } else {
      const enough = (window.S.kaishaData | 0) >= cost;
      els.btnPromo.disabled = !enough;
      els.promoCost.textContent = 'Lv.' + lv + '→' + (lv + 1) + ' · 研究データ ' +
        window.fmtNum(cost) + (enough ? '' : '（不足）');
    }
  }

  function itemRow(idx) {
    return (T.item || []).find((r) => (r.idx | 0) === (idx | 0)) || null;
  }

  function selectedItemIdx() {
    return parseInt(els.selItem.value, 10);
  }

  function setItemMsg(text) {
    if (els.itemMsg) els.itemMsg.textContent = text || '';
  }

  function renderJobSelectors() {
    const st = window.STAFF.status();
    const workers = st.roster.filter((r) => !r.president);
    const key = workers.map((r) => {
      const h = window.STAFF.humanAt(r.desk);
      return r.desk + ':' + r.name + ':' + (h ? (h.jobType | 0) : -1) + ':' + r.jobName;
    }).join(',');

    if (key !== jobStaffKey) {
      jobStaffKey = key;
      const prev = els.selJobStaff.value;
      els.selJobStaff.innerHTML = '';
      workers.forEach((r) => {
        const o = document.createElement('option');
        o.value = String(r.desk);
        o.textContent = r.name + '（' + r.jobName + '）';
        els.selJobStaff.appendChild(o);
      });
      if (prev && workers.some((r) => String(r.desk) === prev)) els.selJobStaff.value = prev;
      jobTypeKey = '';
    }
    updateJobTypes();
  }

  function updateJobTypes() {
    const desk = parseInt(els.selJobStaff.value, 10);
    const h = isNaN(desk) ? null : window.STAFF.humanAt(desk);
    if (!h) {
      jobTypeKey = '';
      els.selJobType.innerHTML = '';
      els.btnItemUse.disabled = true;
      return;
    }
    const cands = window.STAFF.jobCandidates(h);
    const key = (h.jobType | 0) + '|' + cands.join(',');
    if (key === jobTypeKey) return;
    jobTypeKey = key;
    const prev = els.selJobType.value;
    els.selJobType.innerHTML = '';
    cands.forEach((jt) => {
      const row = T.jobType.find((r) => (r.TPoint | 0) === jt);
      const o = document.createElement('option');
      o.value = String(jt);
      o.textContent = row ? row.TName : 'Job' + jt;
      els.selJobType.appendChild(o);
    });
    if (prev && cands.some((c) => String(c) === prev)) els.selJobType.value = prev;
    els.btnItemUse.disabled = cands.length === 0;
  }

  function renderItems() {
    if (!window.ITEM || !els.selItem) return;
    if (!itemsBuilt) {
      els.selItem.innerHTML = '';
      (T.item || []).forEach((r) => {
        const o = document.createElement('option');
        o.value = String(r.idx);
        o.textContent = (r.TPoint | 0) + '. ' + (r.TName || '?');
        els.selItem.appendChild(o);
      });
      els.selItem.value = '6';
      itemsBuilt = true;
    }

    const idx = selectedItemIdx();
    const r = itemRow(idx);
    if (!r) return;
    const tp = r.TPoint | 0;
    const n = window.ITEM.have(idx);
    const p = window.ITEM.price(idx);

    els.itemHaveInfo.textContent = '×' + n;
    els.itemPriceInfo.textContent = '¥' + window.fmtNum(p);
    els.btnItemBuy.disabled = n >= window.ITEM.HAVE_MAX || (window.S.money | 0) < p;

    // TPoint<=3 的方向技在开发面板使用；4/5 需开发中企划；7 需社员
    els.jobRow.hidden = tp !== 7;
    if (tp <= 3) {
      els.btnItemUse.textContent = '使用（開発画面）';
      els.btnItemUse.disabled = true;
      return;
    }
    els.btnItemUse.textContent = tp === 6 ? '使用（全員回復）' : '使用';
    els.btnItemUse.disabled = n <= 0;
    if (tp === 7) renderJobSelectors();
  }

  function renderContracts() {
    if (!els.zyuchuList || !window.CONTRACT) return;
    const list = window.CONTRACT.offers();
    const act = window.CONTRACT.activeInfo();
    const key = (window.S.kikaku ? 'K' : '-') +
      '|' + (act ? act.slot + ':' + act.simekiri + ':' + act.name : '-') +
      '|' + list.map((o) => o.slot + ':' + o.anken + ':' + o.housyu).join(',');
    if (key === zyuchuKey) return;
    zyuchuKey = key;

    els.zyuchuList.innerHTML = '';

    if (act) {
      const li = document.createElement('li');
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = '受注中: ' + act.name;
      const vl = document.createElement('span');
      vl.className = 'vl';
      vl.textContent = '残り ' + act.simekiri + ' 日';
      li.appendChild(nm);
      li.appendChild(vl);
      els.zyuchuList.appendChild(li);
    }

    list.forEach((o) => {
      const li = document.createElement('li');
      const nm = document.createElement('span');
      nm.className = 'nm';
      nm.textContent = o.name;
      const sub = document.createElement('small');
      sub.textContent = '¥' + window.fmtNum(o.housyu) + ' · 期限 ' + o.simekiri +
        ' 日 · 要求 ' + o.para.join('/');
      nm.appendChild(document.createElement('br'));
      nm.appendChild(sub);
      const b = document.createElement('button');
      b.className = 'btn small';
      b.textContent = '受注';
      b.disabled = !!window.S.kikaku || !!(window.UPGRADE && window.UPGRADE.isActive());
      b.addEventListener('click', () => {
        if (window.CONTRACT.accept(o.slot)) {
          zyuchuKey = '';
          render();
        }
      });
      li.appendChild(nm);
      li.appendChild(b);
      els.zyuchuList.appendChild(li);
    });

    if (!act && !list.length) {
      const li = document.createElement('li');
      li.textContent = '案件なし';
      els.zyuchuList.appendChild(li);
    }
  }

  // 宣伝：SendenOffice（表 TEnabled）≤ 事務所レベルの項目のみ表示
  function renderSenden() {
    if (!els.selSenden || !window.SENDEN) return;
    const rows = window.SENDEN.available();
    const key = rows.map((r) => r.idx).join(',');
    if (key !== sendenOfficeKey) {
      const keep = els.selSenden.value;
      els.selSenden.innerHTML = '';
      rows.forEach((r) => {
        const o = document.createElement('option');
        o.value = String(r.idx);
        o.textContent = (r.TPoint | 0) + '. ' + (r.TName || '?');
        els.selSenden.appendChild(o);
      });
      if (rows.some((r) => String(r.idx) === keep)) els.selSenden.value = keep;
      sendenOfficeKey = key;
    }
    const idx = parseInt(els.selSenden.value, 10);
    const r = rows.find((x) => x.idx === idx) || rows[0];
    if (!r) return;

    const cost = r.THiyou | 0;
    els.sendenCost.textContent = '¥' + window.fmtNum(cost);
    els.sendenTimei.textContent = '+' + (r.TKikakuTimeiUp | 0) +
      '（上限 ' + (r.TKikakuTimeiMax | 0) + '）';
    els.sendenBonus.textContent = '+' + (r.TBonusUpPer | 0) + ' / 作品';
    const k = window.S.kikaku;
    els.sendenNow.textContent = k
      ? '期待 ' + (k.para[5] | 0) + ' / 知名 ' + (k.para[6] | 0)
      : '企画なし';
    els.btnSenden.disabled = (window.S.gameMax | 0) <= 0 ||
      (window.S.money | 0) < cost;
  }

  // 自社ファンの変化（ModeForm 0x31）
  const FAN_AGES = ['小学生', '中高生', '大学生', '社会人', '熟年層'];
  const FAN_GENDERS = ['男', '女'];
  let fanReportOpen = false;

  // 原版柱宽（0x27Bxxx）：<300 → 24v/300；300–499 → 24+6(v-300)/200；>=500 → 30+(8v-4000)/200
  function fanBarWidth(v) {
    v = v | 0;
    if (v < 300) return Math.trunc(v * 24 / 300);
    if (v < 500) return 24 + Math.trunc(6 * (v - 300) / 200);
    return 30 + Math.trunc((v * 8 - 4000) / 200);
  }

  // 原版 FormTime 逐帧（60Hz）：62 帧前用 GameZinko，62 帧起含 Henka 且可确认
  const FAN_STEP = 1000 / 60;
  let fanRaf = 0;
  let fanLast = 0;
  let fanAccum = 0;
  let fanFrame = 0;
  let fanData = null;
  let fanName = '';
  let fanCellEls = [];

  function fanApply() {
    const S = window.SENDEN;
    const flags = S.frameFlags(fanFrame);
    const shown = flags.includeHenka ? fanData.total : fanData.baseTotal;

    els.fanTotal.textContent = fanName + 'のファン 合計 ' + window.fmtNum(shown);

    const g = S.growth(shown);
    els.fanGrowthRow.hidden = !g;
    if (g) {
      els.fanGrowth.textContent = g.diff > 0 ? '+ ' + g.diff + '%'
        : g.diff < 0 ? '- ' + (-g.diff) + '%' : '同じ';
      els.fanGrowth.className = g.diff > 0 ? 'up' : (g.diff < 0 ? 'down' : '');
    }

    fanCellEls.forEach(({ val, bar }, i) => {
      const cell = fanData.cells[i];
      const v = flags.includeHenka ? cell.value : cell.base;
      bar.style.width = Math.min(100, Math.max(0, fanBarWidth(v) * 2)) + '%';
      const st = S.cellTextState(fanFrame, cell.henka);
      val.hidden = !st.visible;
      val.style.transform = st.offset ? 'translateY(' + st.offset + 'px)' : '';
      val.textContent = window.fmtNum(cell.value);
    });

    els.fanPress.hidden = !flags.pressVisible;
    els.btnFanClose.disabled = !flags.canConfirm;
  }

  function fanTick(ts) {
    if (!fanReportOpen) return;
    if (!fanLast) fanLast = ts;
    fanAccum = Math.min(fanAccum + (ts - fanLast), FAN_STEP * 10);
    fanLast = ts;
    while (fanAccum >= FAN_STEP) {
      fanAccum -= FAN_STEP;
      fanFrame += 1;
      fanApply();
    }
    fanRaf = requestAnimationFrame(fanTick);
  }

  function openFanReport() {
    if (!window.SENDEN || fanReportOpen) return;
    const data = window.SENDEN.reportData();
    fanReportOpen = true;
    fanData = data;
    fanFrame = 0;
    fanLast = 0;
    fanAccum = 0;

    const nameEl = $('companyName');
    fanName = (nameEl && nameEl.textContent) || 'カイロソフト';
    els.fanTitle.textContent = window.SENDEN.reportTitle(window.S.formX);

    els.fanTable.innerHTML = '';
    els.fanTable.appendChild(document.createElement('span'));
    FAN_GENDERS.forEach((label) => {
      const col = document.createElement('span');
      col.className = 'fanCol';
      col.textContent = label;
      els.fanTable.appendChild(col);
    });

    let changed = false;
    fanCellEls = data.cells.map((cell, i) => {
      if (i % 2 === 0) {
        const lab = document.createElement('span');
        lab.className = 'fanLbl';
        lab.textContent = FAN_AGES[cell.age];
        els.fanTable.appendChild(lab);
      }
      const box = document.createElement('div');
      box.className = 'fanCell';
      const bar = document.createElement('div');
      bar.className = 'fanBar';
      const val = document.createElement('b');
      val.className = 'fanVal' + (cell.henka > 0 ? ' up' : (cell.henka < 0 ? ' down' : ''));
      box.appendChild(bar);
      box.appendChild(val);
      els.fanTable.appendChild(box);
      if (cell.henka !== 0) changed = true;
      return { val, bar };
    });

    els.fanEmpty.hidden = changed;
    els.fanModal.classList.remove('hidden');
    fanApply();
    fanRaf = requestAnimationFrame(fanTick);
    els.btnFanClose.focus();
  }

  function closeFanReport() {
    if (!fanReportOpen) return;
    if (!window.SENDEN.frameFlags(fanFrame).canConfirm) return;
    fanReportOpen = false;
    if (fanRaf) cancelAnimationFrame(fanRaf);
    fanRaf = 0;
    window.SENDEN.confirmHenka();
    els.fanModal.classList.add('hidden');
    render();
  }

  // ゲームデックス 出展ブース（ModeForm 0x2C）
  let dexOpen = false;

  function dexRender() {
    if (!window.GAMEDEX) return;
    const g = window.S.gameDex;
    const cur = (g && g.statusY) | 0;
    els.dexOptions.innerHTML = '';
    window.GAMEDEX.options().forEach((o) => {
      const li = document.createElement('li');
      li.className = 'dexRow' + (o.index === cur ? ' sel' : '');
      const name = document.createElement('span');
      name.className = 'dexName';
      name.textContent = o.text;
      li.appendChild(name);
      if (o.cost > 0) {
        const cost = document.createElement('b');
        cost.textContent = '¥' + window.fmtNum(o.cost);
        li.appendChild(cost);
      }
      li.addEventListener('click', () => {
        window.S.gameDex.statusY = o.index;
        dexRender();
      });
      els.dexOptions.appendChild(li);
    });
    els.dexMsg.textContent = '';
  }

  function dexOpenModal() {
    if (dexOpen || !window.S.gameDex || !window.S.gameDex.pending) return;
    dexOpen = true;
    els.dexModal.classList.remove('hidden');
    dexRender();
    els.btnDexOk.focus();
  }

  function dexCloseModal() {
    dexOpen = false;
    els.dexModal.classList.add('hidden');
  }

  function dexMove(delta) {
    if (!dexOpen || !window.GAMEDEX) return;
    window.GAMEDEX.move(delta);
    dexRender();
  }

  function dexConfirm() {
    if (!dexOpen || !window.GAMEDEX) return;
    const res = window.GAMEDEX.confirm();
    if (res.ok) {
      dexCloseModal();
      render();
    } else {
      els.dexMsg.textContent = res.reason || '';
    }
  }

  function slotRaw(k) {
    try {
      const st = window.localStorage;
      return st ? (st.getItem('kairo.save.' + k) || '') : '';
    } catch (e) {
      return '';
    }
  }

  function stamp(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function resetViewCache() {
    logKey = ''; rankKey = ''; hwKey = ''; staffKey = ''; saveKey = ''; zyuchuKey = '';
    jobStaffKey = ''; jobTypeKey = ''; devSelectKey = ''; sendenOfficeKey = '';
    renderDevSelects();
    updatePreview();
    updateHwPreview();
  }

  function doSaveSlot(slot) {
    if (window.SAVE.saveSlot(slot)) {
      saveKey = '';
      window.logMsg('セーブしました（Slot ' + slot + '）');
      render();
    } else {
      window.logMsg('セーブに失敗しました');
    }
  }

  function doLoadSlot(slot) {
    if (window.SAVE.loadSlot(slot)) {
      resetViewCache();
      window.logMsg('ロードしました（Slot ' + slot + '）');
      render();
    } else {
      window.logMsg('ロードに失敗しました');
    }
  }

  function renderSave() {
    if (!els.saveSlots || !window.SAVE) return;
    const raws = [1, 2, 3].map((k) => slotRaw(k));
    const key = raws.map((r) => r.length + '#' + r.slice(-24)).join('|');
    if (key === saveKey) return;
    saveKey = key;

    els.saveSlots.innerHTML = '';
    [1, 2, 3].forEach((slot, i) => {
      const info = raws[i] ? window.SAVE.slotInfo(slot) : null;
      const li = document.createElement('li');
      const nm = document.createElement('span');
      nm.className = 'nm';
      const t = document.createElement('b');
      t.textContent = 'Slot ' + slot;
      const sub = document.createElement('small');
      sub.textContent = info
        ? 'Day ' + info.day + ' · ¥' + window.fmtNum(info.money) + ' · ' + stamp(info.savedAt)
        : '空き';
      nm.appendChild(t);
      nm.appendChild(sub);

      const saveBtn = document.createElement('button');
      saveBtn.className = 'btn small';
      saveBtn.textContent = '保存';
      saveBtn.addEventListener('click', () => doSaveSlot(slot));

      const loadBtn = document.createElement('button');
      loadBtn.className = 'btn small';
      loadBtn.textContent = '読込';
      loadBtn.disabled = !info;
      loadBtn.addEventListener('click', () => doLoadSlot(slot));

      li.appendChild(nm);
      li.appendChild(saveBtn);
      li.appendChild(loadBtn);
      els.saveSlots.appendChild(li);
    });
  }

  function renderUpgrade() {
    const u = window.UPGRADE.state();
    const k = window.S.kikaku;
    const active = !!(u && u.active);
    const data = window.S.kaishaData | 0;
    const mode5 = !!(k && k.mode === 5);

    els.upButtons.forEach((b) => {
      const dir = parseInt(b.dataset.para, 10);
      let dis = active || !k;
      if (!dis && mode5) {
        const req = (window.S.zyuchu.para[k.zyuchu] || [])[dir] | 0;
        if ((k.para[dir] | 0) >= req || k.done) dis = true;
      }
      if (!dis && window.ITEM && window.ITEM.have(dir) <= 0) dis = true;
      if (!dis) {
        const item = T.item.find((r) => r.idx === dir);
        if (data < ((item && item.TData) | 0)) dis = true;
      }
      b.disabled = dis;
    });

    if (!active) {
      els.upStatus.textContent = '未実行（研究データ ' + data + ' / 方向を選ぶと抽選開始）';
      els.btnUpCommit.classList.add('hidden');
      return;
    }

    const left = u.upTime;
    const falling = u.bars.length;
    els.upStatus.textContent = '方向性アップ中: ' + window.UPGRADE.paraName(u.para) +
      ' · 残り ' + left + ' 本 · 落下中 ' + falling + ' · +' + u.paraPlus[u.para];

    if (u.done) {
      els.btnUpCommit.classList.remove('hidden');
      els.upStatus.textContent += ' · 完了（確定してください）';
    } else {
      els.btnUpCommit.classList.add('hidden');
    }
  }

  function init() {
    els = {
      money: $('money'), date: $('date'), gameMax: $('gameMax'), kaishaData: $('kaishaData'),
      selHard: $('selHard'), selZyanru: $('selZyanru'), selNaiyo: $('selNaiyo'), selHousin: $('selHousin'),
      costPreview: $('costPreview'), sigotoPreview: $('sigotoPreview'),
      hardInfo: $('hardInfo'), zyanruInfo: $('zyanruInfo'), naiyoInfo: $('naiyoInfo'),
      btnStart: $('btnStart'), btnPause: $('btnPause'), btnSpeed: $('btnSpeed'),
      btnRelease: $('btnRelease'), releaseInfo: $('releaseInfo'),
      panelIdle: $('panelIdle'), panelDev: $('panelDev'), panelDone: $('panelDone'),
      devTitle: $('devTitle'), progressFill: $('progressFill'), progressText: $('progressText'),
      devNow: $('devNow'), devCount: $('devCount'), devState: $('devState'),
      p0: $('p0'), p1: $('p1'), p2: $('p2'), p3: $('p3'), p4: $('p4'), p5: $('p5'), p6: $('p6'),
      selCPU: $('selCPU'), selMedia: $('selMedia'), selKeitai: $('selKeitai'),
      cpuInfo: $('cpuInfo'), mediaInfo: $('mediaInfo'), keitaiInfo: $('keitaiInfo'),
      hwCost: $('hwCost'), hwMax: $('hwMax'), hwMsg: $('hwMsg'), btnHardStart: $('btnHardStart'),
      hwDevTitle: $('hwDevTitle'), hwProgressFill: $('hwProgressFill'), hwProgressText: $('hwProgressText'),
      hwDevNow: $('hwDevNow'), hwStage: $('hwStage'),
      hw0: $('hw0'), hw1: $('hw1'), hw2: $('hw2'), hw3: $('hw3'),
      hwStat: $('hwStat'), hwStatText: $('hwStatText'),
      hardRank: $('hardRank'), hwInfoBlock: $('hwInfoBlock'), hwInfo: $('hwInfo'),
      upStatus: $('upStatus'), btnUpCommit: $('btnUpCommit'),
      upButtons: Array.prototype.slice.call(document.querySelectorAll('.upBtn')),
      zyuchuReq: $('zyuchuReq'), btnDeliver: $('btnDeliver'), zyuchuList: $('zyuchuList'),
      staffOffice: $('staffOffice'), staffSeats: $('staffSeats'), staffSalary: $('staffSalary'),
      staffList: $('staffList'), selBosyu: $('selBosyu'), btnBosyu: $('btnBosyu'),
      staffRecruitMsg: $('staffRecruitMsg'), candList: $('candList'), btnOffice: $('btnOffice'),
      selEduStaff: $('selEduStaff'), selEdu: $('selEdu'), btnEdu: $('btnEdu'),
      btnPromo: $('btnPromo'), promoCost: $('promoCost'),
      itemHaveInfo: $('itemHaveInfo'), itemPriceInfo: $('itemPriceInfo'),
      selItem: $('selItem'), itemMsg: $('itemMsg'),
      jobRow: $('jobRow'), selJobStaff: $('selJobStaff'), selJobType: $('selJobType'),
      btnItemBuy: $('btnItemBuy'), btnItemUse: $('btnItemUse'),
      selSenden: $('selSenden'), btnSenden: $('btnSenden'), sendenMsg: $('sendenMsg'),
      sendenCost: $('sendenCost'), sendenTimei: $('sendenTimei'),
      sendenBonus: $('sendenBonus'), sendenNow: $('sendenNow'),
      fanModal: $('fanModal'), fanTitle: $('fanTitle'), fanTotal: $('fanTotal'),
      fanGrowthRow: $('fanGrowthRow'), fanGrowth: $('fanGrowth'),
      fanTable: $('fanTable'), fanEmpty: $('fanEmpty'), btnFanClose: $('btnFanClose'),
      fanPress: $('fanPress'),
      dexModal: $('dexModal'), dexOptions: $('dexOptions'), dexMsg: $('dexMsg'),
      btnDexUp: $('btnDexUp'), btnDexDown: $('btnDexDown'), btnDexOk: $('btnDexOk'),
      saveSlots: $('saveSlots'), btnExport: $('btnExport'), btnImport: $('btnImport'), fileImport: $('fileImport'),
      logList: $('logList')
    };

    fillSelect(els.selHard, T.pickable(T.hard));
    fillSelect(els.selHousin, T.housin);
    renderDevSelects();
    fillSelect(els.selCPU, hwList(T.cpu));
    fillSelect(els.selMedia, hwList(T.media));
    fillSelect(els.selKeitai, hwList(T.keitai));
    renderBosyuSelect();

    [els.selHard, els.selZyanru, els.selNaiyo, els.selHousin].forEach((sel) => {
      sel.addEventListener('change', updatePreview);
    });
    [els.selCPU, els.selMedia, els.selKeitai].forEach((sel) => {
      sel.addEventListener('change', updateHwPreview);
    });

    els.btnBosyu.addEventListener('click', () => {
      if (window.STAFF.startRecruit(parseInt(els.selBosyu.value, 10))) render();
    });
    els.btnOffice.addEventListener('click', () => {
      if (window.STAFF.upgradeOffice()) render();
    });
    els.btnEdu.addEventListener('click', () => {
      const desk = parseInt(els.selEduStaff.value, 10);
      const edu = parseInt(els.selEdu.value, 10);
      if (isNaN(desk) || isNaN(edu)) return;
      if (window.STAFF.educate(desk, edu)) render();
    });
    els.selEduStaff.addEventListener('change', updatePromo);
    els.btnPromo.addEventListener('click', () => {
      const desk = parseInt(els.selEduStaff.value, 10);
      if (isNaN(desk)) return;
      if (window.STAFF.promote(desk)) render();
      else updatePromo();
    });

    els.selItem.addEventListener('change', () => {
      setItemMsg('');
      render();
    });
    els.selJobStaff.addEventListener('change', () => {
      jobTypeKey = '';
      render();
    });

    els.btnItemBuy.addEventListener('click', () => {
      const res = window.ITEM.buy(selectedItemIdx());
      if (!res.ok) {
        setItemMsg('購入できません: ' + res.reason);
        window.logMsg('購入できません: ' + res.reason);
      } else {
        setItemMsg('購入しました（¥' + window.fmtNum(res.price) + '）');
      }
      render();
    });
    els.btnItemUse.addEventListener('click', () => {
      const idx = selectedItemIdx();
      const r = itemRow(idx);
      if (!r) return;
      let res;
      if ((r.TPoint | 0) === 7) {
        const desk = parseInt(els.selJobStaff.value, 10);
        const jobType = parseInt(els.selJobType.value, 10);
        if (isNaN(desk) || isNaN(jobType)) {
          setItemMsg('転職できる社員がいません');
          return;
        }
        res = window.ITEM.use(idx, { desk, jobType });
      } else {
        res = window.ITEM.use(idx);
      }
      if (!res.ok) {
        setItemMsg('使用できません: ' + res.reason);
        window.logMsg('使用できません: ' + res.reason);
      } else {
        const tp = r.TPoint | 0;
        let msg = '使用しました';
        if (tp === 6) msg = '体力回復: ' + res.healed + ' 名';
        else if (tp === 4) msg = 'バグ -' + res.amount + '（残り ' + res.para4 + '）';
        else if (tp === 5) msg = '炎: ' + res.fired + ' 名 ×' + res.count;
        else if (tp === 7) msg = '転職しました';
        setItemMsg(msg);
      }
      render();
    });

    els.selSenden.addEventListener('change', () => {
      els.sendenMsg.textContent = '';
      renderSenden();
    });
    els.btnSenden.addEventListener('click', () => {
      const res = window.SENDEN.buy(parseInt(els.selSenden.value, 10));
      if (res.ok) {
        let msg = '宣伝しました（¥' + window.fmtNum(res.cost) + '）';
        if (res.zinkoTip) {
          msg += '／しかしファンの数は変化ありませんでした…この宣伝方法ではこれ以上自社ファンが増えないようです。他の方法で自社ファン拡大を目指しましょう!!';
        }
        els.sendenMsg.textContent = msg;
        render();
        if (res.zinkoReport) {
          window.S.formX = 0; // 0x200AA9 等打开点先置 FormX=0
          openFanReport();
        }
      } else {
        els.sendenMsg.textContent = '宣伝できません: ' + res.reason;
        window.logMsg('宣伝できません: ' + res.reason);
        render();
      }
    });
    els.btnFanClose.addEventListener('click', closeFanReport);

    els.btnDexUp.addEventListener('click', () => dexMove(-1));
    els.btnDexDown.addEventListener('click', () => dexMove(1));
    els.btnDexOk.addEventListener('click', dexConfirm);
    document.addEventListener('keydown', (e) => {
      if (!dexOpen) return;
      if (e.key === 'ArrowUp') { e.preventDefault(); dexMove(-1); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); dexMove(1); }
      else if (e.key === 'Enter') { e.preventDefault(); dexConfirm(); }
    });

    els.btnExport.addEventListener('click', () => {
      if (window.SAVE.download()) window.logMsg('セーブを書き出しました');
    });
    els.btnImport.addEventListener('click', () => els.fileImport.click());
    els.fileImport.addEventListener('change', () => {
      const f = els.fileImport.files && els.fileImport.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => {
        if (window.SAVE.importBytes(fr.result)) {
          resetViewCache();
          window.logMsg('セーブを読み込みました');
        } else {
          window.logMsg('読み込みに失敗しました');
        }
        els.fileImport.value = '';
        render();
      };
      fr.onerror = () => {
        window.logMsg('読み込みに失敗しました');
        els.fileImport.value = '';
      };
      fr.readAsArrayBuffer(f);
    });

    els.btnHardStart.addEventListener('click', () => {
      const ok = window.HARDWARE.start({
        cpu: parseInt(els.selCPU.value, 10),
        media: parseInt(els.selMedia.value, 10),
        keitai: parseInt(els.selKeitai.value, 10)
      });
      if (ok) render();
      else updateHwPreview();
    });

    els.btnStart.addEventListener('click', () => {
      const ok = window.SIM.startProject({
        hard: parseInt(els.selHard.value, 10),
        zyanru: parseInt(els.selZyanru.value, 10),
        naiyo: parseInt(els.selNaiyo.value, 10),
        housin: parseInt(els.selHousin.value, 10),
        naiyoNinkiNow: naiyoNinkiNow()
      });
      if (ok) render();
    });

    els.upButtons.forEach((b) => {
      b.addEventListener('click', () => {
        if (!window.S.kikaku) return;
        const res = window.UPGRADE.useItem(parseInt(b.dataset.para, 10), window.S.kikaku);
        if (!res || !res.ok) window.logMsg('道具使用不可: ' + ((res && res.reason) || '?'));
        render();
      });
    });

    els.btnDeliver.addEventListener('click', () => {
      if (window.CONTRACT.deliver(window.S.kikaku)) {
        zyuchuKey = '';
        render();
      }
    });

    els.btnUpCommit.addEventListener('click', () => {
      window.UPGRADE.commit(window.S.kikaku);
      render();
    });

    els.btnRelease.addEventListener('click', () => {
      window.RELEASE.release();
      render();
    });

    els.btnPause.addEventListener('click', () => window.APP.togglePause());
    els.btnSpeed.addEventListener('click', () => window.APP.cycleSpeed());

    updatePreview();
    updateHwPreview();
    render();
  }

  window.UI = { init, render };
})();
