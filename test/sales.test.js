/* 销量结算与衰减的规则级验收（remake_spec §13）
 * 运行：node test/sales.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/sales.js', 'js/sim.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, Sales, SIM, RNG } = ctx;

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
function withRndm(v, fn) {
  RNG.rndm = () => v;
  try { fn(); } finally { RNG.rndm = origRndm; }
}

function reset() {
  S.money = 0;
  S.games = [];
  S.syukkaList = [0, 0, 0];
  S.hardSyukka = {};
  S.gameDexHuman = 0;
  S.kaishaFanMax = 0;
  S.events.call.fill(0);
  S.events.queue.length = 0;
  for (let i = 0; i < 8; i++) {
    S.hanbai.slotGame[i] = 999;
    S.hanbai.time[i] = 0;
    S.hanbai.bonus[i] = 0;
    S.hanbai.long[i] = 0;
    S.hanbai.ninkiLong[i] = 0;
    S.hanbai.weekly[i][0] = 0;
  }
  S.clock.day = 28;
  S.clock.hour = 0;
  S.kikaku = null;
  S.log.length = 0;

  S.myHardEnabled = 0;
  S.myHardHanbai = -1;
  S.myHardPoint = 0;
  S.hardPointIndex = 0;
  S.myHardNinki = 0;
  S.myHardNinkiLong = 0;
  S.myHardBonus = 0;
  S.myHardLong = 0;
  S.myHardKingaku = 0;
  S.myHardMaxSyukka = 0;
  S.kikakuDevelop = 0;
}

function game(over) {
  return Object.assign({
    enabled: 2, hanbai: 0, hard: 0, ninki: 1000,
    syukka: 0, uriage: 0, title: 'テスト'
  }, over || {});
}

// 标准场景：Day28（week=8, season=7）、粉丝 500、平台累计 100 万
function standard(over) {
  reset();
  const g = game(over && over.game);
  S.games = [g];
  S.hanbai.slotGame[0] = 0;
  S.hanbai.bonus[0] = 20;
  S.hanbai.ninkiLong[0] = 50;
  S.hanbai.long[0] = 100;
  S.hardSyukka[0] = 1000000;
  S.gameDexHuman = 20000;
  S.kaishaFanMax = 500;
  return g;
}

// ---- A. 单价阶梯（§13.2） ----
eq('price 500万=700', Sales.priceFor(5000000), 700);
eq('price 500万+1=500', Sales.priceFor(5000001), 500);
eq('price 850万=500', Sales.priceFor(8500000), 500);
eq('price 850万+1=300', Sales.priceFor(8500001), 300);

// ---- B. 粉丝增长阶梯（§13.2） ----
eq('fanGain 0', Sales.fanGain(0), 0);
eq('fanGain 10000', Sales.fanGain(10000), 100);
eq('fanGain 20000', Sales.fanGain(20000), 112);
eq('fanGain 50000', Sales.fanGain(50000), 150);
eq('fanGain 100000', Sales.fanGain(100000), 200);

// ---- C. 粉丝倍率 R（§13.2） ----
eq('R 0', Sales.fanRate(0), 100);
eq('R 299', Sales.fanRate(299), 119);
eq('R 300', Sales.fanRate(300), 120);
eq('R 612', Sales.fanRate(612), 137);
eq('R 1000', Sales.fanRate(1000), 140);
eq('R 1999', Sales.fanRate(1999), 179);
eq('R 2000', Sales.fanRate(2000), 180);
eq('R 3000', Sales.fanRate(3000), 230);
eq('R 4999', Sales.fanRate(4999), 269);
eq('R 5000', Sales.fanRate(5000), 270);
eq('R 10000', Sales.fanRate(10000), 310);

// ---- D. 标准结算 golden ----
// U0=282,625; R=137 -> U1=387,196; 季节110 -> U2=425,915; 单价700 -> 本 tick 收入 29,814
const g1 = standard();
withRndm(21, () => Sales.settleAll());
eq('U2 golden 本数', g1.syukka, 425915);
eq('累计收入', g1.uriage, 29814);
eq('现金增量', S.money, 29814);
eq('粉丝增长', S.kaishaFanMax, 612);
eq('周记录', S.hanbai.weekly[0][0], 425915);
eq('SyukkaList[0]', S.syukkaList[0], 425915);
eq('SyukkaList[2]', S.syukkaList[2], 425915);
eq('里程碑 10 万', S.events.call[4], 1);
eq('里程碑 25 万', S.events.call[5], 1);
eq('里程碑 50 万未触发', S.events.call[6], 0);
eq('decay bonus', S.hanbai.bonus[0], 19);
eq('decay ninkiLong', S.hanbai.ninkiLong[0], 49);
eq('decay long', S.hanbai.long[0], 99);

// ---- E. 末期加速（Long<25） ----
const g2 = standard();
S.hanbai.long[0] = 20;
withRndm(21, () => Sales.settleAll());
// U1=387,196 / (25-20) = 77,439; ×110% = 85,182
eq('末期加速本数', g2.syukka, 85182);
eq('末期加速后 long', S.hanbai.long[0], 19);

// ---- F. 粉丝增长受周段闸门限制 ----
const g3 = standard();
S.clock.day = 4;                    // week=2，不增长
const fanBefore = S.kaishaFanMax;
withRndm(21, () => Sales.settleAll());
eq('周段不符不增粉', S.kaishaFanMax, fanBefore);
ok('周段不符仍结算', g3.syukka > 0);

// ---- G. 衰减下限 ----
const g4 = standard();
S.hanbai.ninkiLong[0] = 9;
S.hanbai.bonus[0] = 0;
withRndm(21, () => Sales.settleAll());
eq('ninkiLong 下限 10', S.hanbai.ninkiLong[0], 10);
eq('bonus 不降为负', S.hanbai.bonus[0], 0);
ok('长寿命不下架', g4.enabled === 2);

// ---- H. 下架与冷却（§13.3） ----
const g5 = standard();
S.hanbai.long[0] = 1;
withRndm(21, () => Sales.settleAll());
eq('long 归零下架', g5.enabled, 3);
eq('下架当 tick 即开始冷却', S.hanbai.time[0], 1);

let ticks = 0;
withRndm(21, () => {
  while (g5.enabled === 3 && ticks < 20) {
    Sales.settleAll();
    ticks++;
  }
});
eq('冷却后移除', g5.enabled, 4);
eq('下架后再冷却 10 次（合计 11）', ticks, 10);
eq('槽位释放', S.hanbai.slotGame[0], -1);
eq('游戏槽位清空', g5.hanbai, -1);

// ---- I. 结算闸门（§13.1） ----
reset();
const g6 = game();
S.games = [g6];
S.hanbai.slotGame[0] = 0;
S.hanbai.bonus[0] = 20;
S.hanbai.ninkiLong[0] = 50;
S.hanbai.long[0] = 100;
S.hardSyukka[0] = 1000000;
S.gameDexHuman = 20000;
S.kaishaFanMax = 500;
S.clock.hour = 1;
withRndm(21, () => SIM.tick());     // 1 -> 2，不结算
eq('非闸门不结算', g6.syukka, 0);

S.clock.hour = 13;
withRndm(21, () => SIM.tick());     // 13 -> 14，结算
eq('闸门结算', g6.syukka, 425915);
eq('闸门后衰减一次', S.hanbai.long[0], 99);

withRndm(21, () => SIM.tick());     // 14 -> 15，不结算
eq('非闸门不再衰减', S.hanbai.long[0], 99);

// ---- J. 自社硬件销售（§14） ----
// 硬件粉丝倍率表
eq('hR 0', Sales.hardFanRate(0), 100);
eq('hR 299', Sales.hardFanRate(299), 119);
eq('hR 300', Sales.hardFanRate(300), 120);
eq('hR 999', Sales.hardFanRate(999), 159);
eq('hR 1000', Sales.hardFanRate(1000), 140);
eq('hR 1999', Sales.hardFanRate(1999), 239);
eq('hR 2000', Sales.hardFanRate(2000), 200);
eq('hR 2999', Sales.hardFanRate(2999), 349);
eq('hR 3000', Sales.hardFanRate(3000), 250);
eq('hR 4999', Sales.hardFanRate(4999), 449);
eq('hR 5000', Sales.hardFanRate(5000), 300);
eq('hR 10000', Sales.hardFanRate(10000), 550);

function hardware() {
  reset();
  S.myHardEnabled = 2;
  S.myHardHanbai = 7;
  S.hardPointIndex = 3;
  S.myHardNinki = 600;
  S.myHardNinkiLong = 50;
  S.myHardBonus = 20;
  S.myHardLong = 100;
  S.myHardMaxSyukka = 1000000;
  S.kaishaFanMax = 500;
}

// 标准场景：N=600 NL=50 B=20 L=100 粉丝 500 → U0=811,930 ×131% ×110% = 1,169,990
hardware();
withRndm(21, () => Sales.settleAll());
eq('硬件 golden 台数', S.hardSyukka[3], 1169990);
eq('硬件 golden 累计销售额', S.myHardKingaku, 14039);
eq('硬件 golden 现金', S.money, 14039);
eq('硬件 golden 周记录', S.hanbai.weekly[7][0], 1169990);
eq('硬件 decay bonus', S.myHardBonus, 19);
eq('硬件 decay ninkiLong', S.myHardNinkiLong, 49);
eq('硬件 decay long', S.myHardLong, 99);

// 第二次已在 110% 帽外：只售 1 台，销售额不再增加
withRndm(7, () => Sales.settleAll());
eq('硬件 帽外仅售 1', S.hardSyukka[3], 1169991);
eq('硬件 帽外销售额不变', S.myHardKingaku, 14039);
eq('硬件 帽外现金不变', S.money, 14039);

// 放宽上限后连续结算：只入账新增部分（tick2 累计 2,278,507 → 27,342）
hardware();
S.myHardMaxSyukka = 5000000;
withRndm(21, () => Sales.settleAll());
withRndm(21, () => Sales.settleAll());
eq('硬件 两次销量', S.hardSyukka[3], 2278507);
eq('硬件 两次累计销售额', S.myHardKingaku, 27342);
eq('硬件 两次现金', S.money, 27342);

// 末期加速：L=20 → U0/5 ×131% ×110% = 233,997
hardware();
S.myHardLong = 20;
withRndm(21, () => Sales.settleAll());
eq('硬件 末期加速', S.hardSyukka[3], 233997);

// 80%..100% 帽：砍半后 531,814 ×110% = 584,995
hardware();
S.hardSyukka[3] = 850000;
withRndm(21, () => Sales.settleAll());
eq('硬件 80% 砍半', S.hardSyukka[3], 1434995);
eq('硬件 砍半销售额', S.myHardKingaku, 17219);

// 超 100%：Rndm(0,30)+2(B+NL) = 7+140 = 147 ×110% = 161
hardware();
S.hardSyukka[3] = 1050000;
withRndm(7, () => Sales.settleAll());
eq('硬件 超 100% 随机增量', S.hardSyukka[3], 1050161);
eq('硬件 超 100% 销售额', S.myHardKingaku, 12601);

// 超 110%：U=0 但 max(1,U) 仍售 1 台
hardware();
S.hardSyukka[3] = 1100001;
withRndm(21, () => Sales.settleAll());
eq('硬件 超 110% 仅售 1', S.hardSyukka[3], 1100002);
eq('硬件 超 110% 销售额', S.myHardKingaku, 13200);

// 衰减下限：NL<20 强制 20；Bonus 不降为负
hardware();
S.myHardNinkiLong = 10;
S.myHardBonus = 0;
withRndm(21, () => Sales.settleAll());
eq('硬件 ninkiLong 下限 20', S.myHardNinkiLong, 20);
eq('硬件 bonus 不降为负', S.myHardBonus, 0);

// Long≤10：只停止倒计时并置 KikakuDevelop=0，状态保持 2、继续销售（原版无 3）
hardware();
S.myHardLong = 10;
withRndm(21, () => Sales.settleAll());
eq('硬件 L=10 当 tick 台数', S.hardSyukka[3], 77997);
eq('硬件 L=10 仍在售', S.myHardEnabled, 2);
eq('硬件 L=10 KikakuDevelop', S.kikakuDevelop, 0);
eq('硬件 L=10 long 停在 10', S.myHardLong, 10);
withRndm(21, () => Sales.settleAll());
eq('硬件 L=10 继续销售', S.hardSyukka[3], 151897);
eq('硬件 L=10 继续入账', S.myHardKingaku, 1822);

// L=11 只递减到 10，不结束
hardware();
S.myHardLong = 11;
withRndm(21, () => Sales.settleAll());
eq('硬件 long 11→10', S.myHardLong, 10);
eq('硬件 L=11 仍在售', S.myHardEnabled, 2);

// 闸门：MyHardEnabled!=2 不结算也不衰减
hardware();
S.myHardEnabled = 1;
S.money = 0;
withRndm(21, () => Sales.settleAll());
eq('硬件 闸门关闭不结算', S.money, 0);
eq('硬件 闸门关闭不衰减', S.myHardBonus, 20);
eq('硬件 闸门关闭无销量', S.hardSyukka[3], undefined);

// ---- 汇总 ----
console.log('销量/衰减验收: ' + pass + ' passed, ' + fail + ' failed');
if (fail) {
  fails.forEach((f) => console.log('  FAIL ' + f));
  process.exit(1);
}
