/* §10.1 道具（AddItem 4 バク消し / 5 炎 / 6 リポタン / 7 転職）规则级验收
 * 运行：node test/item.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/staff.js', 'js/item.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, TABLES: T, STAFF, ITEM, RNG } = ctx;

const realRndm = RNG.rndm;
function useRng(vals) {
  const q = vals.slice();
  RNG.rndm = function () { return q.length ? q.shift() : 0; };
}
function realRng() { RNG.rndm = realRndm; }

let pass = 0;
let fail = 0;
const fails = [];
function eq(name, actual, expected) {
  if (actual === expected) { pass++; return; }
  fail++;
  fails.push(name + ': got ' + actual + ', want ' + expected);
}
function ok(name, cond) { eq(name, !!cond, true); }

function reset() {
  realRng();
  S.kikaku = null;
  S.staff.office = 0;
  for (let i = 0; i < S.staff.desks.length; i++) S.staff.desks[i] = i === 0 ? 0 : -1;
  S.staff.humans = [];
  S.money = 10000000;
  S.kaishaData = 10;
  S.itemHave = new Array(8).fill(0);
  S.log.length = 0;
}

// ---- A. CallItemHiyou 价格（ItemHiyou + 事務所附加） ----
reset();
eq('office0 価格 500', ITEM.price(6), 500);
S.staff.office = 1;
eq('office1 価格 2000', ITEM.price(6), 2000);
S.staff.office = 2;
eq('office2 価格 5500', ITEM.price(6), 5500);
eq('库存上限 99', ITEM.HAVE_MAX, 99);

// ---- A2. THeruka==0 技術道具：已持種類数附加 ----
reset();
eq('0 种时技术道具 2000', ITEM.price(0), 2000);
S.itemHave[0] = 1;
eq('持有 1 种 +1000', ITEM.price(1), 3000);
eq('目标自身也计入', ITEM.price(0), 3000);
S.itemHave[1] = 1;
eq('持有 2 种 +2000', ITEM.price(2), 4000);
S.itemHave[2] = 1;
eq('持有 3 种 +6000', ITEM.price(3), 8000);
S.itemHave[3] = 1;
eq('持有 4 种 +20000', ITEM.price(4), 22000);
S.itemHave[4] = 1;
eq('持有 5 种 +48000', ITEM.price(5), 50000);
S.itemHave[5] = 1;
eq('持有 6 种不加', ITEM.price(0), 2000);
eq('消耗品 6 号不受附加', ITEM.price(6), 500);
eq('消耗品 7 号不受附加', ITEM.price(7), 500);
S.staff.office = 1;
eq('office1 技术道具叠加 1500', ITEM.price(0), 3500);
S.staff.office = 2;
eq('office2 技术道具叠加 5000', ITEM.price(0), 7000);
S.staff.office = 0;
S.itemHave = new Array(8).fill(0);
eq('清空后回到 2000', ITEM.price(0), 2000);

reset();
const r2 = ITEM.buy(0);
ok('技术道具可购买', r2.ok);
eq('技术道具扣款 2000', S.money, 9998000);
eq('技术道具入库', ITEM.have(0), 1);

// ---- B. 購入：扣款 / 入库 ----
reset();
let r = ITEM.buy(6);
ok('office0 购买成功', r.ok);
eq('扣款 500', S.money, 9999500);
eq('库存 +1', ITEM.have(6), 1);
eq('购入价返回', r.price, 500);

S.staff.office = 1;
r = ITEM.buy(6);
ok('office1 购买成功', r.ok);
eq('office1 扣款 2000', S.money, 9997500);
eq('库存 2', ITEM.have(6), 2);

reset();
S.itemHave[6] = 99;
S.money = 10000000;
r = ITEM.buy(6);
ok('库存 99 拒绝', !r.ok);
eq('库存 99 不扣款', S.money, 10000000);
eq('库存保持 99', ITEM.have(6), 99);

reset();
S.money = 499;
r = ITEM.buy(6);
ok('资金不足拒绝', !r.ok);
eq('资金不足不扣款', S.money, 499);
eq('资金不足不入库', ITEM.have(6), 0);

// ---- C. 使用：全员 HumanTairyoku = SyainTaikyu ----
reset();
S.staff.desks[1] = 1;   // TTaikyu 8
S.staff.desks[2] = 2;   // TTaikyu 9
const pres = STAFF.humanAt(0);
const h1 = STAFF.humanAt(1);
const h2 = STAFF.humanAt(2);
pres.tairyoku = 5;
h1.tairyoku = 1;
h2.tairyoku = 0;
eq('社长体力上限 80', pres.taikyuMax, 80);
eq('职员1 体力上限 8', h1.taikyuMax, 8);
eq('职员2 体力上限 9', h2.taikyuMax, 9);
S.itemHave[6] = 2;

r = ITEM.use(6);
ok('使用成功', r.ok);
eq('回复 3 名（含社长席）', r.healed, 3);
eq('社长体力回满', pres.tairyoku, 80);
eq('职员1 回满', h1.tairyoku, 8);
eq('职员2 回满', h2.tairyoku, 9);
eq('库存 -1', ITEM.have(6), 1);
eq('研究数据不变', S.kaishaData, 10);
eq('空席无记录', STAFF.humanAt(3), null);

// ---- D. 使用拒绝 ----
reset();
r = ITEM.use(6);
ok('无库存拒绝', !r.ok);
eq('无库存不改体力', STAFF.humanAt(0).tairyoku, 80);

reset();
S.itemHave[0] = 1;
r = ITEM.use(0);
ok('非 6 号道具拒绝', !r.ok);
eq('非 6 号库存不变', ITEM.have(0), 1);
eq('非 6 号不扣社长体力', STAFF.humanAt(0).tairyoku, 80);

// ---- E. 空席场景：无在职职员仍消耗库存 ----
reset();
for (let i = 0; i < S.staff.desks.length; i++) S.staff.desks[i] = -1;
S.staff.humans = [];
S.itemHave[6] = 1;
r = ITEM.use(6);
ok('全空席仍可使用', r.ok);
eq('全空席回复 0 名', r.healed, 0);
eq('全空席仍扣库存', ITEM.have(6), 0);

// ---- F. バク消し（TPoint 4）：研究データ -30、技术道具不扣库存 ----
reset();
S.itemHave[4] = 1;
S.kaishaData = 100;
S.kikaku = { mode: 0, para: [0, 0, 0, 0, 10, 0, 0], itemTimeP: new Array(16).fill(0) };
useRng([0]);
let r4 = ITEM.use(4);
eq('バク 1 回 ok', r4.ok, true);
eq('バク 1 回 0+10/2', r4.amount, 5);
eq('バグ残 5', S.kikaku.para[4], 5);
eq('研究データ -30', S.kaishaData, 70);
eq('ItemTimeP[4]=1', S.kikaku.itemTimeP[4], 1);
eq('技术道具不扣库存', ITEM.have(4), 1);

useRng([0]);
r4 = ITEM.use(4);
eq('バク 2 回 0+5/4', r4.amount, 1);
eq('バグ残 4', S.kikaku.para[4], 4);
eq('ItemTimeP[4]=2', S.kikaku.itemTimeP[4], 2);

useRng([0]);
r4 = ITEM.use(4);
eq('バク 3 回 0+2', r4.amount, 2);
eq('バグ残 2', S.kikaku.para[4], 2);
eq('ItemTimeP[4]=3', S.kikaku.itemTimeP[4], 3);

useRng([0]);
S.kaishaData = 100;
r4 = ITEM.use(4);
eq('バク 4 回 = 0', r4.amount, 0);
eq('バグ不变', S.kikaku.para[4], 2);
eq('第 4 次仍扣研究', S.kaishaData, 70);

reset();
S.itemHave[4] = 1;
S.kaishaData = 100;
S.kikaku = { mode: 0, para: [0, 0, 0, 0, 3, 0, 0], itemTimeP: new Array(16).fill(0) };
useRng([4]);
r4 = ITEM.use(4);
eq('clamp 到 Para4', r4.amount, 3);
eq('Para4 归零', S.kikaku.para[4], 0);

reset();
S.itemHave[4] = 1;
S.kaishaData = 29;
S.kikaku = { mode: 0, para: [0, 0, 0, 0, 5], itemTimeP: new Array(16).fill(0) };
r4 = ITEM.use(4);
eq('研究不足拒绝', r4.ok, false);
eq('不足不扣研究', S.kaishaData, 29);
eq('不足不加 ItemTimeP', S.kikaku.itemTimeP[4], 0);

reset();
S.itemHave[4] = 1;
S.kaishaData = 100;
eq('无企划拒绝', ITEM.use(4).ok, false);
eq('无企划不扣研究', S.kaishaData, 100);

// ---- G. 炎（TPoint 5）：候选重建与 YoyakuHonou ----
reset();
S.staff.desks[1] = 1;
S.staff.desks[2] = 2;
S.staff.humans = [];
S.itemHave[5] = 1;
S.kaishaData = 100;
S.kikaku = { mode: 0, para: [0, 0, 0, 0, 0, 0, 0], itemTimeP: new Array(16).fill(0) };
useRng([0, 0]);
let r5 = ITEM.use(5);
eq('炎 1 回 ok', r5.ok, true);
eq('炎 1 回 2 名', r5.fired, 2);
eq('社員 1 予約', STAFF.humanAt(1).yoyakuHonou, 1);
eq('社員 2 予約', STAFF.humanAt(2).yoyakuHonou, 1);
eq('炎 研究 -30', S.kaishaData, 70);
eq('炎 ItemTimeP=1', S.kikaku.itemTimeP[5], 1);
eq('炎不扣库存', ITEM.have(5), 1);

useRng([]);
r5 = ITEM.use(5);
eq('炎 2 回 試行 1', r5.count, 1);
eq('全员已预约则不移交', r5.fired, 0);
eq('炎 2 回研究再扣', S.kaishaData, 40);

// ---- H. 転職（TPoint 7）：候选门槛与库存 ----
reset();
S.staff.desks[1] = 1;
S.staff.humans = [];
S.itemHave[7] = 1;
let h = STAFF.humanAt(1);
h.jobType = 0;
h.jobLevel = [2, 0, 0, 0, 0, 0, 0, 0];
let cand = STAFF.jobCandidates(h);
eq('无 Lv5 仅前三职业', cand.join(','), '1,2,3');

let r7 = ITEM.use(7, { desk: 1, jobType: 2 });
eq('転職成功', r7.ok, true);
eq('jobType=2', STAFF.humanAt(1).jobType, 2);
eq('新職 Lv 初始 1', STAFF.humanAt(1).jobLevel[2], 1);
eq('SyainJobLevel 同步', S.syainJobLevel[1][2], 1);
eq('消耗教科书', ITEM.have(7), 0);

S.itemHave[7] = 1;
eq('非法目标拒绝', ITEM.use(7, { desk: 1, jobType: 99 }).ok, false);
eq('失败不扣库存', ITEM.have(7), 1);

reset();
S.staff.desks[1] = 1;
S.staff.humans = [];
h = STAFF.humanAt(1);
h.jobType = 0;
h.jobLevel = [5, 5, 0, 0, 0, 0, 0, 0];
cand = STAFF.jobCandidates(h);
ok('Lv5 编程+剧本 满足导演', cand.indexOf(4) >= 0);
ok('不满足制作人', cand.indexOf(5) < 0);
ok('不满足硬工', cand.indexOf(6) < 0);

h.jobLevel = [0, 0, 5, 5, 0, 0, 0, 0];
cand = STAFF.jobCandidates(h);
ok('Lv5 设计+音效 满足制作人', cand.indexOf(5) >= 0);

h.jobLevel = [0, 0, 0, 0, 5, 5, 0, 0];
cand = STAFF.jobCandidates(h);
ok('Lv5 导演+制作人 满足硬工', cand.indexOf(6) >= 0);
ok('不满足黑客', cand.indexOf(7) < 0);

h.jobLevel = [0, 0, 0, 0, 5, 5, 5, 0];
cand = STAFF.jobCandidates(h);
ok('Lv5 导演+制作人+硬工 满足黑客', cand.indexOf(7) >= 0);
ok('自身职业排除', cand.indexOf(0) < 0);

// ---- I. 炎球成长（Mode 2）：51 帧判定、上限 50 ----
reset();
S.staff.desks[1] = 1;
S.staff.humans = [];
h = STAFF.humanAt(1);
eq('全命中封顶 50', STAFF.fireGrowth(h, 0, () => 0), 50);
eq('全落空为 0', STAFF.fireGrowth(h, 0, () => 99), 0);

// ---- 汇总 ----
if (fails.length) console.log(fails.join('\n'));
console.log('道具验收: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
