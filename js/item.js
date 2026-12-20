/* §10.1 道具：購入と使用（AddItem idx 4 バク消し / 5 炎 / 6 リポタン / 7 転職）
 * 購入：CallItemHiyou(t) = ItemHiyou[t] + 技術道具附加 + 事務所附加（KaishaOffice 1→+1500 / 2→+5000）；
 *       THeruka[t]==0 时统计「THeruka[j]==0 且 ItemHave[j]>=1」的种类数，
 *       1/2/3/4/5 种分别 +1000/2000/6000/20000/48000（0 或 ≥6 种不加）。
 *       所持上限 ItemHave < 0x63（99）。
 * 使用（THeruka==1 的消耗品才扣库存；技術道具可重复使用但每次耗研究データ）：
 *   4 バク消し：調達（KaishaData -= TData, ItemTimeP++），第 c 次：
 *       c=1 → Rndm(0,5)+trunc(Para4/2) / c=2 → Rndm(0,3)+trunc(Para4/4) /
 *       c=3 → Rndm(0,3)+2 / c>=4 → 0；clamp min(amount, Para4)；Para4 -= amount。
 *   5 炎：同上調達，試行数 c=1→2 / c=2→1+Rndm(0,2) / c>=3→Rndm(0,2)。
 *       每次重建「席 1..KaishaZisyaMax-1 中在籍且 YoyakuHonou==0」名单，
 *       Rndm(0,ListMax) 取一人并置 YoyakuHonou=1（其下一颗球变炎球）。
 *   6 リポタン：遍历 ZisyaSyain[0..KaishaZisyaMax-1]，非空席 Tairyoku = Taikyu，扣库存。
 *   7 転職：職種変更 + ItemHave−1（THeruka==1）。月給不变。
 */
(function () {
  const OFFICE_SURCHARGE = [0, 1500, 5000];
  const HAVE_MAX = 0x63;

  function st() {
    return window.S;
  }

  function row(idx) {
    return (window.TABLES.item || []).find((r) => r.idx === (idx | 0)) || null;
  }

  function have(idx) {
    const s = st();
    if (!Array.isArray(s.itemHave)) s.itemHave = new Array(8).fill(0);
    return s.itemHave[idx | 0] | 0;
  }

  // CallItemHiyou：技術道具按已持种类数附加，再叠事務所附加
  function techSurcharge(count) {
    if (count === 1) return 1000;
    if (count === 2) return 2000;
    if (count === 3) return 6000;
    if (count === 4) return 20000;
    if (count === 5) return 48000;
    return 0; // 0 或 ≥6 种不加
  }

  function price(idx) {
    const r = row(idx);
    if (!r) return 0;
    let p = r.THiyou | 0;
    if ((r.THeruka | 0) === 0) {
      const list = window.TABLES.item || [];
      let owned = 0;
      for (const it of list) {
        if ((it.THeruka | 0) === 0 && have(it.idx) >= 1) owned++;
      }
      p += techSurcharge(owned);
    }
    const office = st().staff.office | 0;
    return p + (OFFICE_SURCHARGE[office] || 0);
  }

  function buy(idx) {
    idx = idx | 0;
    const r = row(idx);
    if (!r) return { ok: false, reason: '道具がありません' };
    if (have(idx) >= HAVE_MAX) return { ok: false, reason: 'これ以上持てません' };
    const p = price(idx);
    if ((st().money | 0) < p) return { ok: false, reason: '資金が足りません' };

    st().money -= p;
    st().itemHave[idx] = have(idx) + 1;
    window.logMsg('購入: ' + r.TName + '（' + window.fmtNum(p) + '）');
    return { ok: true, price: p };
  }

  // バク消し（TPoint 4）：c は ItemTimeP 加算後の値
  function useBakkeshi(r, k, c) {
    const p4 = k.para[4] | 0;
    let amount;
    if (c === 1) amount = window.RNG.rndm(0, 5) + Math.trunc(p4 / 2);
    else if (c === 2) amount = window.RNG.rndm(0, 3) + Math.trunc(p4 / 4);
    else if (c === 3) amount = window.RNG.rndm(0, 3) + 2;
    else amount = 0;
    if (amount > p4) amount = p4;
    k.para[4] = p4 - amount;
    window.logMsg(r.TName + 'を使用: バグ -' + amount + '（残り ' + k.para[4] + '）');
    return { ok: true, amount, para4: k.para[4], count: c };
  }

  // 炎（TPoint 5）：試行ごとに候補を組み直し、1 人ずつ YoyakuHonou=1 にする
  function useHonoo(r, k, c) {
    let count;
    if (c === 1) count = 2;
    else if (c === 2) count = 1 + window.RNG.rndm(0, 2);
    else count = window.RNG.rndm(0, 2);

    const cap = window.STAFF.capacity();
    let fired = 0;
    for (let i = 0; i < count; i++) {
      const list = [];
      for (let desk = 1; desk < cap; desk++) {
        const h = window.STAFF.humanAt(desk);
        if (h && (h.yoyakuHonou | 0) === 0) list.push(desk);
      }
      if (!list.length) continue;
      const desk = list[window.RNG.rndm(0, list.length)];
      const h = window.STAFF.humanAt(desk);
      if (!h) continue;
      h.yoyakuHonou = 1;
      fired++;
    }
    window.logMsg(r.TName + 'を使用: 炎 ' + fired + ' 名（試行 ' + count + '）');
    return { ok: true, fired, count };
  }

  function use(idx, opts) {
    idx = idx | 0;
    const r = row(idx);
    if (!r) return { ok: false, reason: '道具がありません' };
    if (have(idx) <= 0) return { ok: false, reason: '持っていません' };

    const s = st();
    const tp = r.TPoint | 0;

    // リポタンD2048：库存 −1，全员体力回满
    if (tp === 6) {
      s.itemHave[idx] = have(idx) - 1;

      const cap = window.STAFF.capacity();
      let healed = 0;
      for (let desk = 0; desk < cap; desk++) {
        const h = window.STAFF.humanAt(desk);
        if (!h) continue;
        h.tairyoku = h.taikyuMax | 0;
        healed++;
      }
      window.logMsg(r.TName + 'を使用: 社員 ' + healed + ' 名の体力を回復');
      return { ok: true, healed };
    }

    // バク消し / 炎：KaishaData を TData 支払い、ItemTimeP を 1 加算してから効果
    if (tp === 4 || tp === 5) {
      const k = s.kikaku;
      if (!k || !k.para) return { ok: false, reason: '開発中の企画がありません' };
      const cost = r.TData | 0;
      if ((s.kaishaData | 0) < cost) return { ok: false, reason: '研究データが足りません' };

      s.kaishaData = (s.kaishaData | 0) - cost;
      if (!Array.isArray(k.itemTimeP)) k.itemTimeP = new Array(16).fill(0);
      const c = (k.itemTimeP[tp] | 0) + 1;
      k.itemTimeP[tp] = c;

      return tp === 4 ? useBakkeshi(r, k, c) : useHonoo(r, k, c);
    }

    // 転職の教科書：職種変更成功時のみ在庫 −1（THeruka==1）
    if (tp === 7) {
      const o = opts || {};
      if (!window.STAFF || !window.STAFF.changeJob) return { ok: false, reason: '転職できません' };
      if (!window.STAFF.changeJob(o.desk | 0, o.jobType | 0)) return { ok: false, reason: '転職できません' };
      if ((r.THeruka | 0) === 1) s.itemHave[idx] = have(idx) - 1;
      return { ok: true, desk: o.desk | 0, jobType: o.jobType | 0 };
    }

    return { ok: false, reason: 'この道具は未実装です' };
  }

  window.ITEM = { price, buy, use, have, HAVE_MAX };
})();
