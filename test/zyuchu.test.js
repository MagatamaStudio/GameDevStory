/* §15 受注 / §10.1 道具入口 规则级验收
 * 运行：node test/zyuchu.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/staff.js',
  'js/item.js', 'js/upgrade.js', 'js/zyuchu.js', 'js/sim.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, TABLES: T, RNG, CONTRACT: C, UPGRADE: U, SIM, STAFF } = ctx;
const Z = S.zyuchu;

let pass = 0;
let fail = 0;
const fails = [];
function eq(name, actual, expected) {
  if (actual === expected) { pass++; return; }
  fail++;
  fails.push(name + ': got ' + actual + ', want ' + expected);
}
function ok(name, cond) { eq(name, !!cond, true); }
function arr(name, actual, expected) { eq(name, JSON.stringify(actual), JSON.stringify(expected)); }

const realRndm = RNG.rndm;
// 用固定队列替换 Rndm：按调用顺序取值，队列耗尽返回 0
function useRng(vals) {
  const q = vals.slice();
  RNG.rndm = function () { return q.length ? q.shift() : 0; };
}
function realRng() { RNG.rndm = realRndm; }

function reset() {
  realRng();
  S.kikaku = null;
  S.kikakuDevelop = 0;
  S.money = 10000000;
  S.kaishaData = 10;
  S.kaishaNinki = 0;
  S.zyanruNaiyoNextCheck = 0;
  S.up = null;
  S.itemHave = new Array(8).fill(9); // 方向技术道具已持有，专测入口逻辑
  S.clock.day = 12;
  S.clock.hour = 0;
  S.staff.office = 0;
  for (let i = 0; i < S.staff.desks.length; i++) S.staff.desks[i] = i === 0 ? 0 : -1;
  S.staff.recruit = null;
  S.staff.candidates = [];
  for (let i = 0; i < Z.enabled.length; i++) {
    Z.enabled[i] = 0;
    Z.anken[i] = 0;
    Z.housyu[i] = 0;
    Z.simekiri[i] = 0;
    Z.nokoriDay[i] = 0;
    for (let k = 0; k < 7; k++) Z.para[i][k] = 0;
  }
  S.log.length = 0;
}

// 職種レベル 0 の社員を count 名、速度/4 属性を上書きして配置
function installCrew(count) {
  const rows = T.syain.filter((r) => r.idx !== 0 &&
    [0, 1, 2, 3, 4, 5, 6, 7].every((i) => (r['TJobLebel' + i] | 0) === 0)).slice(0, count);
  S.staff.office = 0;
  S.staff.desks = [0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1];
  S.staff.humans = [];
  S.staff.rngS = 0;
  S.staff.lastPaidDay = -1;
  rows.forEach((r, i) => { S.staff.desks[i + 1] = r.idx; });
  for (let d = 1; d <= rows.length; d++) {
    const h = STAFF.humanAt(d);
    h.speed = 2000;
    h.para = [999, 999, 999, 999];
    h.eduPara = [0, 0, 0, 0];
    h.tairyoku = 9999;
  }
  return rows.length;
}

function seedOffer(slot, anken) {
  const r = T.anken[anken];
  Z.enabled[slot] = 1;
  Z.anken[slot] = anken;
  Z.housyu[slot] = r.THousyu;
  Z.simekiri[slot] = r.TSimekiri;
  Z.nokoriDay[slot] = r.TNokoriDay;
  for (let k = 0; k < 4; k++) Z.para[slot][k] = r['TPara' + k];
}

function seedActive(slot, anken) {
  seedOffer(slot, anken);
  Z.enabled[slot] = 2;
}

function countEnabled() {
  let n = 0;
  for (let i = 0; i < Z.enabled.length; i++) if (Z.enabled[i] !== 0) n++;
  return n;
}

// ---- A. CallZyuchuList：初始补 3 件 ----
reset();
useRng([]);
C.callList();
eq('空状态补 3 件', countEnabled(), 3);
eq('slot0 anken0', Z.anken[0], 0);
eq('slot1 anken1', Z.anken[1], 1);
eq('slot2 anken2', Z.anken[2], 2);
eq('initial 报酬 ×2（800→1600）', Z.housyu[0], 1600);
eq('initial 报酬 ×2（1000→2000）', Z.housyu[1], 2000);
eq('initial 报酬 ×2（2000→4000）', Z.housyu[2], 4000);
eq('期限复制 TSimekiri', Z.simekiri[2], T.anken[2].TSimekiri);
eq('NokoriDay 复制', Z.nokoriDay[2], T.anken[2].TNokoriDay);
arr('要求 Para 复制', Z.para[2].slice(0, 4), [T.anken[2].TPara0, T.anken[2].TPara1,
  T.anken[2].TPara2, T.anken[2].TPara3]);

// ---- B. 报酬抽选分支（active=2 → 追加 1 件） ----
function rewardRun(vals) {
  reset();
  seedActive(0, 10);
  seedActive(1, 11);
  useRng(vals);
  C.callList();
  return { slot: 2, anken: Z.anken[2], housyu: Z.housyu[2] };
}

let r = rewardRun([0, 0, 0, 0]);
eq('×2 分支', r.housyu, T.anken[0].THousyu * 2);
eq('新单落第一个空槽', r.anken, 0);

r = rewardRun([0, 0, 0, 1, 0]);
eq('×160/100 分支', r.housyu, Math.trunc(T.anken[0].THousyu * 160 / 100));

r = rewardRun([0, 0, 0, 1, 1, 0]);
eq('×130/100 分支', r.housyu, Math.trunc(T.anken[0].THousyu * 130 / 100));

r = rewardRun([0, 0, 0, 1, 1, 1]);
eq('无加成分支', r.housyu, T.anken[0].THousyu);
eq('基础含 Rndm(0,3)*100', r.housyu, T.anken[0].THousyu + 0);

// ---- C. 事务所门禁：TOffice > KaishaOffice 不出现 ----
reset();
seedActive(0, 0);
seedActive(1, 1);
useRng([0, 4]);
C.callList();
eq('office0 可选仅 TPara TOffice0（第 5 项=6）', Z.anken[2], 6);
ok('被选案件 TOffice=0', (T.anken[6].TOffice | 0) === 0);

reset();
seedActive(0, 0);
seedActive(1, 1);
S.staff.office = 1;
useRng([0, 7]);
C.callList();
eq('office1 可选扩到 TOffice1（第 8 项=9）', Z.anken[2], 9);
eq('被选案件 TOffice=1', T.anken[9].TOffice | 0, 1);

// ---- D. 在办数 ≥6 不追加 ----
reset();
for (let i = 0; i < 6; i++) seedActive(i, i);
useRng([]);
C.callList();
eq('active=6 不追加', countEnabled(), 6);

// ---- E. 旧 Offer 当日清理 ----
reset();
for (let i = 0; i < 6; i++) seedOffer(i, i);
useRng([]);
C.callList();
eq('6 件旧单清理后补 3', countEnabled(), 3);
eq('slot3 空', Z.enabled[3], 0);
eq('slot4 空', Z.enabled[4], 0);
eq('slot5 空', Z.enabled[5], 0);

reset();
seedActive(0, 0);
Z.simekiri[0] = 5;
for (let i = 1; i <= 4; i++) seedOffer(i, i);
useRng([]);
C.callList();
eq('受注中不被清理', Z.enabled[0], 2);
eq('受注中期限不变', Z.simekiri[0], 5);
eq('旧单清后补 3（总 4）', countEnabled(), 4);

// ---- F. 接单 ----
reset();
seedOffer(0, 0);
eq('接单成功', C.accept(0), true);
eq('槽位置 2', Z.enabled[0], 2);
eq('mode=5', S.kikaku.mode, 5);
eq('sigotoNow=1', S.kikaku.sigotoNow, 1);
eq('sigotoMax=5000', S.kikaku.sigotoMax, 5000);
eq('series=-1', S.kikaku.series, -1);
eq('zyuchu=槽位', S.kikaku.zyuchu, 0);
eq('title=案件名', S.kikaku.title, T.anken[0].TName);
arr('KikakuPara 清零', S.kikaku.para, [0, 0, 0, 0, 0, 0, 0]);
eq('ItemTimeP 长度 16', S.kikaku.itemTimeP.length, 16);
arr('ItemTimeP 清零', S.kikaku.itemTimeP, new Array(16).fill(0));
eq('已有企画时拒绝', C.accept(1), false);

reset();
seedOffer(0, 0);
Z.enabled[0] = 0;
eq('空槽拒绝', C.accept(0), false);

reset();
seedOffer(0, 0);
U.start({ para: 0, point: 1 });
eq('升级中拒绝', C.accept(0), false);
U.commit(S.kikaku);

reset();
seedOffer(0, 0);
C.accept(0);
eq('受注中的槽位不能再接', C.accept(0), false);

// ---- G. 期限递减与失败 ----
reset();
seedOffer(0, 0);
C.accept(0);
Z.simekiri[0] = 2;
S.kaishaNinki = 5;
C.tickDay();
eq('期限 2→1', Z.simekiri[0], 1);
ok('未失败企画仍在', !!S.kikaku);
C.tickDay();
eq('到期企画清空', S.kikaku, null);
eq('失败槽位释放', Z.enabled[0] === 2, false);
eq('会社人気 -12 钳 0', S.kaishaNinki, 0);
eq('失败后当日刷新仍补 3', countEnabled(), 3);

reset();
seedOffer(0, 0);
C.accept(0);
Z.simekiri[0] = 5;
seedActive(1, 3);
Z.simekiri[1] = 1;
S.kaishaNinki = 20;
C.tickDay();
ok('别的受注过期不影响当前企画', !!S.kikaku);
eq('当前企画仍为 slot0', S.kikaku.zyuchu, 0);
eq('当前企画期限递减', Z.simekiri[0], 4);
eq('会社人気 20-12', S.kaishaNinki, 8);
ok('过期槽位不再是受注中', Z.enabled[1] !== 2);

// ---- H. 完成判定：逐项 >= 要求 ----
reset();
Z.para[0] = [8, 0, 18, 0, 0, 0, 0];
let k = { mode: 5, zyuchu: 0, para: [7, 0, 18, 0, 0, 0, 0] };
eq('一项未达标 false', C.requisitesMet(k), false);
k.para[0] = 8;
eq('全部达标 true', C.requisitesMet(k), true);
k.mode = 0;
eq('非 mode5 false', C.requisitesMet(k), false);

// ---- I. mode 5 HumanBall：未达标方向选球、不按目标封顶 ----
reset();
installCrew(0);
Z.para[0] = [2, 0, 0, 0, 0, 0, 0];
k = { mode: 5, zyuchu: 0, para: [0, 0, 0, 0, 0, 0, 0], develop: 0 };
for (let i = 0; i < 3000; i++) STAFF.devBallsContract(k);
arr('无职员 para 不成长', k.para, [0, 0, 0, 0, 0, 0, 0]);

reset();
installCrew(2);
Z.para[0] = [2, 0, 0, 0, 0, 0, 0];
k = { mode: 5, zyuchu: 0, para: [0, 0, 0, 0, 0, 0, 0], develop: 2 };
let guard = 0;
while (k.para[0] < 2 && guard < 500) { STAFF.devBallsContract(k); guard++; }
ok('para0 达标', k.para[0] >= 2);
ok('未达标方向不越界 999', k.para[0] <= 999);
eq('其他方向未动', k.para[1] + k.para[2] + k.para[3], 0);
STAFF.devBallsContract(k);
STAFF.devBallsContract(k);
eq('达标后不再追加', k.para[1] + k.para[2] + k.para[3], 0);

reset();
installCrew(1);
Z.para[0] = [1, 0, 0, 0, 0, 0, 0];
k = { mode: 5, zyuchu: 0, para: [0, 0, 0, 0, 0, 0, 0], develop: 1 };
guard = 0;
while (k.para[0] === 0 && guard < 500) { STAFF.devBallsContract(k); guard++; }
ok('首球至少 +1', k.para[0] >= 1);
ok('受注不按目标值封顶（目标 1，可超过）', k.para[0] > 1);

// ---- J. 完工 / 纳品结算 ----
reset();
seedOffer(0, 0);
C.accept(0);
k = S.kikaku;
Z.para[0] = [8, 0, 18, 0, 0, 0, 0];
k.para = [8, 0, 18, 0, 0, 0, 0];
useRng([3]);
eq('完工', C.complete(k), true);
eq('done 标记', k.done, true);
eq('formTime=TData+3', k.formTime, T.anken[0].TData + 3);
eq('sigotoNow 满值', k.sigotoNow, 5000);
eq('重复完工无效', C.complete(k), false);
realRng();

S.money = 0;
S.kaishaData = 0;
eq('纳品', C.deliver(k), true);
eq('资金 +报酬', S.money, T.anken[0].THousyu);
eq('研究データ +formTime', S.kaishaData, T.anken[0].TData + 3);
eq('触发类型/内容检查', S.zyanruNaiyoNextCheck, 1);
eq('槽位清空', Z.enabled[0], 0);
eq('企画清空', S.kikaku, null);

reset();
seedOffer(0, 0);
C.accept(0);
k = S.kikaku;
eq('未完工不可纳品', C.deliver(k), false);
k.done = true;
k.mode = 0;
eq('非受注不可纳品', C.deliver(k), false);

reset();
seedOffer(0, 0);
C.accept(0);
k = S.kikaku;
k.done = true;
k.formTime = 200;
S.kaishaData = 990;
C.deliver(k);
eq('研究データ上限 999', S.kaishaData, 999);

// ---- K. mode 5 主循环集成（SIM.tick，HumanBall 驱动） ----
reset();
seedOffer(0, 0);
C.accept(0);
Z.para[0] = [2, 0, 0, 0, 0, 0, 0];
installCrew(2);
useRng([]);
guard = 0;
let sigotoStayed = true;
while (!S.kikaku.done && guard < 1000) {
  if ((S.kikaku.sigotoNow | 0) !== 1) sigotoStayed = false;
  SIM.tick();
  guard++;
}
eq('在限制内完工', S.kikaku.done, true);
ok('完工前 sigotoNow 恒 1', sigotoStayed);
ok('para0 由 HumanBall 达标', S.kikaku.para[0] >= 2);
eq('其他方向未动', S.kikaku.para[1] + S.kikaku.para[2] + S.kikaku.para[3], 0);
eq('完工 formTime=TData+0', S.kikaku.formTime, T.anken[0].TData);
realRng();
eq('完成后可纳品', C.deliver(), true);
eq('纳品后清空', S.kikaku, null);

// ---- L. 道具入口（方向性升级） ----
reset();
S.kaishaData = 1000;
S.kikaku = { mode: 0, para: [0, 0, 0, 0, 0, 0, 0] };
useRng([0]);
let ur = U.useItem(0);
eq('第 1 次可用', ur.ok, true);
eq('第 1 次 12+Rndm(0,4)', ur.point, 12);
eq('研究データ扣 30', S.kaishaData, 970);
eq('ItemTimeP[0]=1', S.kikaku.itemTimeP[0], 1);
eq('UpTime=本数', S.up.upTime, 12);
ok('升级进行中', U.isActive());
eq('升级中再次使用拒绝', U.useItem(0).ok, false);
U.commit(S.kikaku);

useRng([0]);
ur = U.useItem(0);
eq('第 2 次 6+Rndm(0,3)', ur.point, 6);
U.commit(S.kikaku);

useRng([0]);
ur = U.useItem(0);
eq('第 3 次 3+Rndm(0,3)', ur.point, 3);
U.commit(S.kikaku);

useRng([0]);
ur = U.useItem(0);
eq('第 4 次 Rndm(0,3)', ur.point, 0);
eq('ItemTimeP[0]=4', S.kikaku.itemTimeP[0], 4);
eq('累计扣费 4×30', S.kaishaData, 880);
U.commit(S.kikaku);

reset();
S.kaishaData = 29;
S.kikaku = { mode: 0, para: [0, 0, 0, 0, 0, 0, 0] };
ur = U.useItem(0);
eq('研究データ不足拒绝', ur.ok, false);
eq('不足不扣费', S.kaishaData, 29);

reset();
Z.para[0] = [8, 0, 18, 0, 0, 0, 0];
S.kaishaData = 100;
S.kikaku = { mode: 5, zyuchu: 0, para: [7, 0, 18, 0, 0, 0, 0], itemTimeP: new Array(16).fill(0), done: false };
useRng([0]);
eq('mode5 未达标方向可用', U.useItem(0).ok, true);
U.commit(S.kikaku);
eq('达成的方向灰置', U.useItem(2).ok, false);
eq('要求 0 的方向灰置', U.useItem(1).ok, false);

reset();
S.kikaku = { mode: 7, para: [0, 0, 0, 0, 0, 0, 0] };
eq('硬件企画不可用道具', U.useItem(0).ok, false);

reset();
S.kikaku = { mode: 5, zyuchu: 0, para: [0, 0, 0, 0, 0, 0, 0], itemTimeP: new Array(16).fill(0), done: true };
Z.para[0] = [8, 0, 0, 0, 0, 0, 0];
S.kaishaData = 100;
eq('纳品待ち不可用道具', U.useItem(0).ok, false);

// ---- 汇总 ----
if (fails.length) console.log(fails.join('\n'));
console.log('受注/道具验收: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
