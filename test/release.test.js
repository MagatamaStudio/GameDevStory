/* 発売（§11 レビュー / §12 初期人气 / §12.6 槽位 / §13.1 寿命）规则级验收
 * 运行：node test/release.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js',
 'js/release.js', 'js/sales.js', 'js/sim.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, RELEASE, RNG } = ctx;

let pass = 0;
let fail = 0;
const fails = [];
function eq(name, actual, expected) {
  if (actual === expected) { pass++; return; }
  fail++;
  fails.push(name + ': got ' + actual + ', want ' + expected);
}
function ok(name, cond) {
  if (cond) { pass++; return; }
  fail++;
  fails.push(name + ': condition false');
}

const origRndm = RNG.rndm;
function fixed(v, fn) {
  RNG.rndm = () => v;
  try { fn(); } finally { RNG.rndm = origRndm; }
}
function seq(vals, fn) {
  let i = 0;
  RNG.rndm = () => vals[Math.min(i++, vals.length - 1)];
  try { fn(); } finally { RNG.rndm = origRndm; }
}

function reset() {
  RELEASE.init();
  S.gameMax = 0;
  S.kikaku = null;
  S.games.length = 0;
  S.kaishaNinki = 0;
  S.myHardHanbai = -1;
  S.clock.day = 12;
  S.clock.hour = 0;
  S.clock.weekHanbai = 10;
  S.gameDexHuman = 0;
  S.kaishaFanMax = 0;
  S.syukkaList = [0, 0, 0];
  S.events.call.fill(0);
  S.events.queue.length = 0;
  for (let i = 0; i < 8; i++) {
    S.hanbai.slotGame[i] = 999;
    S.hanbai.time[i] = 0;
    S.hanbai.bonus[i] = 0;
    S.hanbai.long[i] = 0;
    S.hanbai.maxLong[i] = 0;
    S.hanbai.ninkiLong[i] = 0;
    S.hanbai.weekly[i][0] = 0;
  }
  S.log.length = 0;
}

function K(over) {
  return Object.assign({
    mode: 2, hard: 0, zyanru: 0, naiyo: 0, housin: 0, title: 'テスト',
    para: [0, 0, 0, 0, 0, 0, 0], eventTime: new Array(9).fill(0)
  }, over || {});
}

// ---- A. 評審評分 ----
reset();
fixed(0, () => {
  eq('評審0 90+0', RELEASE.reviewScore(K({ para: [100, 0, 0, 0, 0] }), 0, 0), 270);
});
fixed(20, () => {
  eq('評審0 90+20', RELEASE.reviewScore(K({ para: [100, 0, 0, 0, 0] }), 0, 0), 330);
});
fixed(0, () => {
  eq('評審1 Rndm≤6 ×112', RELEASE.reviewScore(K({ para: [0, 100, 0, 0, 0] }), 1, 0), 336);
});
fixed(7, () => {
  eq('評審1 Rndm>6 不乘', RELEASE.reviewScore(K({ para: [0, 100, 0, 0, 0] }), 1, 0), 300);
});
eq('評審2 无修正', RELEASE.reviewScore(K({ para: [0, 0, 100, 0, 0] }), 2, 0), 250);
seq([2, 2], () => {
  eq('評審3 d=250 ×90', RELEASE.reviewScore(K({ para: [0, 0, 0, 100, 0] }), 3, 0), 225);
});
seq([0, 0], () => {
  eq('評審3 d=170 ×130', RELEASE.reviewScore(K({ para: [0, 0, 0, 100, 0] }), 3, 0), 221);
});
seq([2, 0], () => {
  eq('評審3 d=250 ×130', RELEASE.reviewScore(K({ para: [0, 0, 0, 100, 0] }), 3, 0), 325);
});
seq([0, 2], () => {
  eq('評審3 d=170 ×90', RELEASE.reviewScore(K({ para: [0, 0, 0, 100, 0] }), 3, 0), 153);
});
eq('GameMax=2 評審×110', RELEASE.reviewScore(K({ para: [0, 0, 100, 0, 0] }), 2, 2), 275);
fixed(0, () => {
  eq('GameMax=2 評審0 叠加×110', RELEASE.reviewScore(K({ para: [100, 0, 0, 0, 0] }), 0, 2), 297);
});

// ---- B. 分数→点数 ----
const P = (score, fn) => fixed(0, () => fn(RELEASE.scoreToPoint(score)));
[40, 41, 100, 101, 250, 251, 300, 301, 400, 401, 500, 501, 650, 651, 1100]
  .forEach((sc) => {
    const want = sc <= 40 ? 1 : sc <= 100 ? 2 : sc <= 250 ? 3 : sc <= 300 ? 4
      : sc <= 400 ? 5 : sc <= 500 ? 6 : sc <= 650 ? 7 : 8;
    P(sc, (v) => eq('point ' + sc, v, want));
  });
P(1101, (v) => eq('point 1101', v, 9));
P(1300, (v) => eq('point 1300', v, 9));
fixed(3, () => {
  eq('point 1300 Rndm=3', RELEASE.scoreToPoint(1300), 10);
  eq('point 1101 Rndm=3', RELEASE.scoreToPoint(1101), 10);
});
P(1301, (v) => eq('point 1301', v, 9));
fixed(1, () => eq('point 1301 Rndm=1', RELEASE.scoreToPoint(1301), 10));

// 四位評審总分
fixed(0, () => {
  const r = RELEASE.review(K(), 0);
  eq('review points', r.points.join(','), '1,1,1,1');
  eq('review crossTen', r.crossTen, 4);
});

// ---- C. statBonus ----
fixed(0, () => {
  const cases1 = [[0, 0], [99, 44], [100, 45], [199, 69], [200, 70], [499, 89], [500, 90], [1000, 100]];
  cases1.forEach(([p, w]) => eq('statBonus1 ' + p, RELEASE.statBonus(p, 1), w));
  const cases2 = [[99, 24], [100, 25], [199, 34], [200, 35], [499, 44], [500, 45], [1000, 50]];
  cases2.forEach(([p, w]) => eq('statBonus2 ' + p, RELEASE.statBonus(p, 2), w));
});

// ---- D. 基础人气与阈值 ----
reset();
fixed(0, () => {
  S.zyanruNinkiNow[0] = 10; S.naiyoNinkiNow[0] = 20;
  S.zyanruLevel[0] = 50; S.naiyoLevel[0] = 100;
  S.kaishaNinki = 30;
  eq('基础累加 150', RELEASE.ninkiBeforeReview(K()), 150);

  S.zyanruNinkiNow[0] = 0; S.naiyoNinkiNow[0] = 0;
  S.zyanruLevel[0] = 0; S.naiyoLevel[0] = 0; S.kaishaNinki = 0;
  eq('Para0>50 ×120', RELEASE.ninkiBeforeReview(K({ para: [51, 0, 0, 0, 0] })), 26);
  eq('Para0>100 再×108', RELEASE.ninkiBeforeReview(K({ para: [101, 0, 0, 0, 0] })), 58);
  eq('Para1 拖后腿 ×65', RELEASE.ninkiBeforeReview(K({ para: [40, 61, 0, 0, 0] })), 29);
  eq('Para1=80 Para0<60 ×65', RELEASE.ninkiBeforeReview(K({ para: [46, 80, 0, 0, 0] })), 36);
});

// ---- E0. 組合表本体（BootForm::GraphicLoad 0x133E7C / 字面量 0x109BE3C） ----
reset();
eq('組合表 32 行', S.kumiZyanruNaiyo.length, 32);
eq('組合表 128 列', S.kumiZyanruNaiyo[0].length, 128);
eq('組合表 非零 560', S.kumiZyanruNaiyo.reduce((a, r) => a + r.filter((v) => v).length, 0), 560);
eq('組合表 [0][0]=0', S.kumiZyanruNaiyo[0][0], 0);
eq('組合表 [0][1]=1', S.kumiZyanruNaiyo[0][1], 1);
eq('組合表 [0][3]=2', S.kumiZyanruNaiyo[0][3], 2);
eq('組合表 [1][0]=5', S.kumiZyanruNaiyo[1][0], 5);
eq('組合表 [2][2]=5', S.kumiZyanruNaiyo[2][2], 5);
eq('組合表 [3][4]=1', S.kumiZyanruNaiyo[3][4], 1);
eq('組合表 [5][7]=0', S.kumiZyanruNaiyo[5][7], 0);
eq('組合表 [16][0]=5', S.kumiZyanruNaiyo[16][0], 5);
eq('組合表 型17-19 全空', S.kumiZyanruNaiyo.slice(17, 20).every((r) => r.every((v) => v === 0)), true);
eq('組合表 内容77+ 全空', S.kumiZyanruNaiyo.every((r) => r.slice(77).every((v) => v === 0)), true);
eq('組合表 32 行外全空', S.kumiZyanruNaiyo.slice(20).every((r) => r.every((v) => v === 0)), true);

// 実表経由：(genrePoint 0, contentPoint 3)=2 → +20 +50
reset();
S.zyanruPoint[0] = 0;
S.naiyoPoint[0] = 3;
S.kumiZyanruNaiyo[0][3] = 0;
let realBase;
fixed(0, () => { realBase = RELEASE.ninkiBeforeReview(K()); });
S.kumiZyanruNaiyo[0][3] = 2;
let realCombo;
fixed(0, () => { realCombo = RELEASE.ninkiBeforeReview(K()); });
eq('実表 (0,3)=2 +70', realCombo - realBase, 70);

// 旧档修复：存档内全 0 的组合表在 apply 时按 GAME_DATA 重建
reset();
S.kumiZyanruNaiyo = Array.from({ length: 32 }, () => new Array(128).fill(0));
RELEASE.ensureKumi();
eq('ensureKumi 重建 [0][3]=2', S.kumiZyanruNaiyo[0][3], 2);
eq('ensureKumi 非零 560', S.kumiZyanruNaiyo.reduce((a, r) => a + r.filter((v) => v).length, 0), 560);

// ---- E. 組合修正 ----
function comboDelta(combo, para, rnd) {
  reset();
  S.kumiZyanruNaiyo[5][7] = 0;
  let base;
  fixed(0, () => { base = RELEASE.ninkiBeforeReview(K({ para })); });
  S.zyanruPoint[0] = 5;
  S.naiyoPoint[0] = 7;
  S.kumiZyanruNaiyo[5][7] = combo;
  let val;
  fixed(rnd, () => { val = RELEASE.ninkiBeforeReview(K({ para })); });
  return val - base;
}
eq('combo1 +40', comboDelta(1, [0, 0, 0, 0, 0], 0), 40);
eq('combo2 +70', comboDelta(2, [0, 0, 0, 0, 0], 0), 70);
eq('combo3 Rndm=2 −20', comboDelta(3, [0, 0, 0, 0, 0], 2), -20);
eq('combo3 Rndm=3 0', comboDelta(3, [0, 0, 0, 0, 0], 3), 0);
eq('combo4 Rndm=0 −60', comboDelta(4, [0, 0, 0, 0, 0], 0), -60);
eq('combo4 Rndm=1 −40', comboDelta(4, [0, 0, 0, 0, 0], 1), -40);
eq('combo5 P1<30 1/3 +35', comboDelta(5, [0, 20, 0, 0, 0], 0), 35);
eq('combo5 P1<30 否则 0', comboDelta(5, [0, 20, 0, 0, 0], 1), 0);
eq('combo5 30≤P1<80 1/3 +30', comboDelta(5, [0, 50, 0, 0, 0], 0), 30);
eq('combo5 30≤P1<80 否则 −15', comboDelta(5, [0, 50, 0, 0, 0], 1), -15);
eq('combo5 P1≥80 1/3 +35', comboDelta(5, [0, 80, 0, 0, 0], 0), 35);
eq('combo5 P1≥80 1/3 +10', comboDelta(5, [0, 80, 0, 0, 0], 1), 10);
eq('combo5 P1≥80 1/3 −15', comboDelta(5, [0, 80, 0, 0, 0], 2), -15);

// ---- F. 発売修正 ----
reset();
S.zyanruNinkiNow[0] = 100;
S.naiyoNinkiNow[0] = 0;
fixed(0, () => {
  eq('eventTime[7]=1 ×50', RELEASE.ninkiBeforeReview(K({ eventTime: [0, 0, 0, 0, 0, 0, 0, 1, 0] })), 50);
  eq('eventTime[8]=1 ×130', RELEASE.ninkiBeforeReview(K({ eventTime: [0, 0, 0, 0, 0, 0, 0, 0, 1] })), 130);
  eq('eventTime[8]=2 ×118', RELEASE.ninkiBeforeReview(K({ eventTime: [0, 0, 0, 0, 0, 0, 0, 0, 2] })), 118);
  eq('方針1 Rndm=0 ×50', RELEASE.ninkiBeforeReview(K({ housin: 1 })), 50);
});
fixed(1, () => {
  eq('方針1 Rndm=1 ×70', RELEASE.ninkiBeforeReview(K({ housin: 1 })), 70);
});

// ---- G. 評審后加成与上限 ----
reset();
S.hardUpNinki[0] = 49; S.zyanruNinkiNow[0] = 79; S.naiyoNinkiNow[0] = 79;
eq('cross36 追加系数 4', RELEASE.applyAftermath(K(), 36), 4);
eq('HardUpNinki 封顶 50', S.hardUpNinki[0], 50);
eq('ZyanruNinkiNow 封顶 80', S.zyanruNinkiNow[0], 80);
eq('NaiyoNinkiNow 封顶 80', S.naiyoNinkiNow[0], 80);
eq('cross32 系数 3', RELEASE.applyAftermath(K(), 32), 3);
eq('cross31 系数 2', RELEASE.applyAftermath(K(), 31), 2);
reset();
S.zyanruNinkiNow[0] = 10;
RELEASE.applyAftermath(K(), 30);
eq('cross30 类型 +2', S.zyanruNinkiNow[0], 12);

// ---- H. GameMax 修正 ----
// 用 Rndm=1 隔离低人气 ×133，逐级验证乘数/加法
fixed(1, () => {
  eq('GameMax0 ×70', RELEASE.applyGameMax(158, 0), 110);
  eq('GameMax1 ×90+5', RELEASE.applyGameMax(158, 1), 147);
  eq('GameMax2 ×110+10', RELEASE.applyGameMax(158, 2), 183);
  eq('GameMax3 +15', RELEASE.applyGameMax(158, 3), 173);
  eq('GameMax4 +20', RELEASE.applyGameMax(158, 4), 178);
  eq('GameMax5 不变', RELEASE.applyGameMax(158, 5), 158);
});
fixed(0, () => {
  eq('低人气 <300 ×133', RELEASE.applyGameMax(200, 6), 266);
  eq('低人气叠加在 GameMax 后', RELEASE.applyGameMax(158, 0), 146);
});
fixed(1, () => {
  eq('低人气 Rndm≠0 不变', RELEASE.applyGameMax(200, 6), 200);
  eq('≥300 不触发', RELEASE.applyGameMax(300, 6), 300);
});

// ---- I. 寿命阶梯 ----
reset();
fixed(0, () => {
  const want = {
    0: 60, 8: 60, 9: 65, 12: 65, 13: 70, 16: 70, 17: 75, 20: 75,
    21: 80, 24: 80, 25: 85, 28: 85, 29: 90, 30: 90, 31: 100, 32: 100,
    33: 105, 34: 105, 35: 110, 36: 110, 37: 115, 38: 120, 40: 120
  };
  Object.keys(want).forEach((k) => eq('long ' + k, RELEASE.longFor(Number(k)), want[k]));
});

// ---- J. 槽位选择 ----
reset();
eq('全 999 → 槽 0', RELEASE.slotOf(), 0);
reset();
S.hanbai.slotGame[0] = 0;
S.hanbai.slotGame[1] = 1;
eq('0009→ 999 转 -1 取 2', RELEASE.slotOf(), 2);
reset();
S.hanbai.slotGame[0] = 0;
S.hanbai.slotGame[1] = 1;
S.myHardHanbai = 2;
eq('保留自社硬件槽', RELEASE.slotOf(), 3);
eq('保留槽仍为 999', S.hanbai.slotGame[2], 999);
reset();
for (let i = 0; i < 8; i++) S.hanbai.slotGame[i] = i;
eq('满槽返回 -1', RELEASE.slotOf(), -1);

// ---- K. 発売主流程 ----
reset();
S.zyanruNinkiNow[0] = 10;
S.naiyoNinkiNow[0] = 20;
S.kikaku = K();
let game;
fixed(1, () => { game = RELEASE.release(); });
ok('release 返回游戏', !!game);
eq('enabled=2', game.enabled, 2);
eq('hanbai 槽 0', game.hanbai, 0);
eq('review crossTen=4', game.crossTen, 4);
eq('最終人气 26', game.ninki, 26);
eq('para 复制长度 5', game.para.length, 5);
eq('寿命 60', S.hanbai.long[0], 60);
eq('Bonus 42', S.hanbai.bonus[0], 42);
eq('NinkiLong 30', S.hanbai.ninkiLong[0], 30);
eq('slotGame 注册', S.hanbai.slotGame[0], 0);
eq('time 归零', S.hanbai.time[0], 0);
eq('weekly 归零', S.hanbai.weekly[0][0], 0);
eq('EventCall[0] 归零', S.events.call[0], 0);
eq('GameMax 自增', S.gameMax, 1);
eq('games 长度', S.games.length, 1);
eq('kikaku 清空', S.kikaku, null);
eq('类型人气不变（4/15=0）', S.zyanruNinkiNow[0], 10);
eq('内容人气不变（4/15=0）', S.naiyoNinkiNow[0], 20);
eq('HardUpNinki 不变（4/6=0）', S.hardUpNinki[0], 0);
fixed(1, () => eq('二次発売返回 null', RELEASE.release(), null));

reset();
S.kikaku = K({ mode: 0 });
fixed(1, () => eq('未完成拒绝発売', RELEASE.release(), null));
ok('未完成保留企画', S.kikaku !== null);

reset();
for (let i = 0; i < 8; i++) S.hanbai.slotGame[i] = i;
const kk = K();
S.kikaku = kk;
fixed(1, () => eq('无空槽返回 null', RELEASE.release(), null));
ok('无空槽保留企画', S.kikaku === kk);
eq('无空槽不增游戏数', S.games.length, 0);
eq('无空槽不改 GameMax', S.gameMax, 0);

// ---- 汇总 ----
if (fails.length) {
  console.log(fails.join('\n'));
}
console.log('発売验收: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
