/* 開発ランダムイベント（KikakuZenkaiTime / EventTime[7][8]）の規則級検収
 * 根拠：MainProcess 0x185D8C–0x1877CD（開発ループ §5）
 * 運行：node test/dev_event.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/sim.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, SIM, TABLES, RNG } = ctx;
const DW = S.clock.dayWidth;

let pass = 0;
let fail = 0;
const fails = [];
function eq(name, actual, expected) {
  if (actual === expected) { pass++; return; }
  fail++;
  fails.push(name + ': got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected));
}
function ok(name, cond) { eq(name, !!cond, true); }

function reset() {
  S.money = 10000000;
  S.gameMax = 0;
  S.kikaku = null;
  S.log.length = 0;
  S.clock.day = 12;
  S.clock.hour = 0;
  S.hardDevelop = new Array(30).fill(0);
}

function eventTime() {
  return [0, 0, 0, 0, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}

// 抽签直前の状態を作る：zenkai[3] を dayWidth*7-1 に置き、次 tick で発火させる
function kikaku(over) {
  const k = {
    mode: 0, hard: 0, zyanru: 0, naiyo: 0, housin: 0,
    sigotoNow: Math.trunc(5000), sigotoMax: 10000,
    stopTime: 0, pending: null,
    eventTime: eventTime(),
    para: [0, 0, 0, 0, 0, 0, 0],
    itemTimeP: new Array(16).fill(0),
    zenkaiTime: [DW * 2, 0, 0, DW * 7 - 1],
    startedDay: 12
  };
  return Object.assign(k, over || {});
}

function stubRndm(values) {
  const calls = [];
  const orig = RNG.rndm;
  let i = 0;
  RNG.rndm = function (a, b) {
    calls.push([a, b]);
    if (i >= values.length) throw new Error('unexpected rndm(' + a + ',' + b + ')');
    return values[i++];
  };
  return {
    calls,
    used: () => i,
    restore: () => { RNG.rndm = orig; }
  };
}

function noRndm() {
  const orig = RNG.rndm;
  let called = false;
  RNG.rndm = function () { called = true; return 0; };
  return {
    wasCalled: () => called,
    restore: () => { RNG.rndm = orig; }
  };
}

const P = (list) => TABLES.pickable(list);
const H = P(TABLES.hard)[0].idx;
const Z = P(TABLES.zyanru)[0].idx;
const N = P(TABLES.naiyo)[0].idx;
const NN = P(TABLES.naiyo)[0].TNinki | 0;

// ---- 1. 企画開始：zenkai 種子と HardDevelop ----
reset();
ok('startProject 成功', SIM.startProject({ hard: H, zyanru: Z, naiyo: N, housin: 0, naiyoNinkiNow: NN }));
eq('zenkai 種子 [dayWidth*2,0,0,0]', S.kikaku.zenkaiTime.join(','),
  [DW * 2, 0, 0, 0].join(','));
eq('HardDevelop[hard]=1', S.hardDevelop[H], 1);
SIM.startProject; // no-op
reset();
ok('再开始后 HardDevelop 累加', SIM.startProject({ hard: H, zyanru: Z, naiyo: N, housin: 0, naiyoNinkiNow: NN }) &&
  S.hardDevelop[H] === 1);

// ---- 2. zenkai tick 与 slot0 钳 ----
reset();
let k = kikaku({ zenkaiTime: [DW * 0x30 - 1, 0, 0, 0] });
SIM.devEventTick(k);
eq('slot0 饱和到 dayWidth*0x30', k.zenkaiTime[0], DW * 0x30);
eq('slot1 每 tick +1', k.zenkaiTime[1], 1);
eq('slot2 每 tick +1', k.zenkaiTime[2], 1);
eq('slot3 每 tick +1', k.zenkaiTime[3], 1);

// ---- 3. 未到 7 天不抽签、不耗 RNG ----
reset();
k = kikaku({ zenkaiTime: [0, 0, 0, DW * 7 - 2] });
let rng = noRndm();
SIM.devEventTick(k);
eq('未到阈值不抽签', k.zenkaiTime[3], DW * 7 - 1);
ok('未到阈值不耗 RNG', !rng.wasCalled());
rng.restore();

// ---- 4. 先重置 [3]，再判进度<20% ----
reset();
k = kikaku({ sigotoNow: 1000 }); // 10%
rng = stubRndm([3]);             // 仅 reset 用 Rndm(0,5)
SIM.devEventTick(k);
eq('触发后 [3] = -Rndm(0,5)', k.zenkaiTime[3], -3);
eq('进度不足只重置一次 RNG', rng.calls.join('|'), '0,5');
eq('进度不足不触发事件', k.eventTime[7] + ',' + k.eventTime[8], '0,0');
rng.restore();

// ---- 5. 抽签顺序：Rndm(0,5) -> Rndm(0,100) -> Rndm(0,2) ----
reset();
k = kikaku({ para: [0, 0, 0, 0, 0, 0, 0] }); // 所有 Section 生效条件均不满足
rng = stubRndm([0, 12, 1]);
SIM.devEventTick(k);
eq('抽签调用顺序', rng.calls.map((c) => c.join(',')).join('|'), '0,5|0,100|0,2');
rng.restore();

// ---- 6. Section A1（悪イベント：期待度 -10） ----
reset();
S.gameMax = 5;
k = kikaku({ para: [10, 10, 10, 10, 0, 50, 10] });
rng = stubRndm([0, 10, 0]); // reset, r=10, Section A
SIM.devEventTick(k);
eq('A1 eventTime[7]=1', k.eventTime[7], 1);
eq('A1 期待度 -10', k.para[5], 40);
rng.restore();

reset();
S.gameMax = 5;
k = kikaku({ para: [10, 10, 10, 10, 0, 5, 10] });
rng = stubRndm([0, 10, 0]);
SIM.devEventTick(k);
eq('A1 期待度下限 0', k.para[5], 0);
rng.restore();

reset();
S.gameMax = 4; // GameMax<5 → 不触发
k = kikaku({ para: [10, 10, 10, 10, 0, 50, 10] });
rng = stubRndm([0, 10, 0]);
SIM.devEventTick(k);
eq('A1 GameMax<5 不触发', k.eventTime[7], 0);
eq('A1 GameMax<5 期待度不变', k.para[5], 50);
rng.restore();

reset();
S.gameMax = 5;
k = kikaku({ mode: 3, para: [10, 10, 10, 10, 0, 50, 10] });
rng = stubRndm([0, 10, 0]);
SIM.devEventTick(k);
eq('A1 mode>2 不触发', k.eventTime[7], 0);
rng.restore();

// ---- 7. Section A2（悪イベント：4 方向 ×(70-Rndm(0,10))%） ----
reset();
S.gameMax = 10;
k = kikaku({ para: [100, 50, 20, 10, 0, 50, 10] });
rng = stubRndm([0, 20, 0, 0, 0, 0, 0]); // reset, r=20, A, 4×Rndm(0,10)=0
SIM.devEventTick(k);
eq('A2 eventTime[7]=2', k.eventTime[7], 2);
eq('A2 Para[0..3] ×70%', k.para.slice(0, 4).join(','), '70,35,14,7');
eq('A2 只滚动 4 次 Rndm(0,10)', rng.calls.slice(3).join('|'), '0,10|0,10|0,10|0,10');
rng.restore();

reset();
S.gameMax = 9; // GameMax<10 → 不触发
k = kikaku({ para: [100, 50, 20, 10, 0, 50, 10] });
rng = stubRndm([0, 20, 0]);
SIM.devEventTick(k);
eq('A2 GameMax<10 不触发', k.eventTime[7], 0);
rng.restore();

// ---- 8. Section B1（良イベント 1：HardDevelop>=3 且 90%） ----
reset();
S.gameMax = 5;
S.hardDevelop[0] = 3;
k = kikaku({ para: [81, 0, 0, 0, 0, 0, 0] });
rng = stubRndm([0, 10, 1, 90]); // reset, r=10, B, Rndm(0,100)=90
SIM.devEventTick(k);
eq('B1 eventTime[8]=1', k.eventTime[8], 1);
eq('B1 追加 Rndm(0,100)', rng.calls[3].join(','), '0,100');
rng.restore();

reset();
S.gameMax = 5;
S.hardDevelop[0] = 3;
k = kikaku({ para: [81, 0, 0, 0, 0, 0, 0] });
rng = stubRndm([0, 10, 1, 91]); // Rndm=91 → 不触发
SIM.devEventTick(k);
eq('B1 Rndm>90 不触发', k.eventTime[8], 0);
rng.restore();

reset();
S.gameMax = 5;
S.hardDevelop[0] = 2; // HardDevelop<3 → 不掷 90
k = kikaku({ para: [81, 0, 0, 0, 0, 0, 0] });
rng = stubRndm([0, 10, 1]);
SIM.devEventTick(k);
eq('B1 HardDevelop<3 不触发', k.eventTime[8], 0);
eq('B1 HardDevelop<3 不掷 Rndm(0,100)', rng.used(), 3);
rng.restore();

reset();
S.gameMax = 5;
S.hardDevelop[0] = 3;
k = kikaku({ para: [80, 0, 0, 0, 0, 0, 0] }); // Para[0] 需 >80
rng = stubRndm([0, 10, 1]);
SIM.devEventTick(k);
eq('B1 Para[0]<=80 不触发', k.eventTime[8], 0);
rng.restore();

// ---- 9. Section B2（良イベント 2：期待度 +20 / 知名度 +10） ----
reset();
S.gameMax = 8;
k = kikaku({ para: [51, 0, 0, 0, 0, 90, 95] });
rng = stubRndm([0, 20, 1]);
SIM.devEventTick(k);
eq('B2 eventTime[8]=2', k.eventTime[8], 2);
eq('B2 期待度钳 100', k.para[5], 100);
eq('B2 知名度钳 100', k.para[6], 100);
rng.restore();

reset();
S.gameMax = 8;
k = kikaku({ para: [51, 0, 0, 0, 0, 50, 0] });
rng = stubRndm([0, 20, 1]);
SIM.devEventTick(k);
eq('B2 期待度 +20', k.para[5], 70);
eq('B2 知名度 +10', k.para[6], 10);
rng.restore();

reset();
S.gameMax = 7; // GameMax<8
k = kikaku({ para: [51, 0, 0, 0, 0, 50, 0] });
rng = stubRndm([0, 20, 1]);
SIM.devEventTick(k);
eq('B2 GameMax<8 不触发', k.eventTime[8], 0);
rng.restore();

reset();
S.gameMax = 8;
k = kikaku({ para: [50, 0, 0, 0, 0, 50, 0] }); // Para[0] 需 >50
rng = stubRndm([0, 20, 1]);
SIM.devEventTick(k);
eq('B2 Para[0]<=50 不触发', k.eventTime[8], 0);
rng.restore();

// ---- 10. Section B3（良イベント 3：4 方向 <30 +10+Rndm(0,5)，否则 ×(115+Rndm(0,30))%） ----
reset();
S.gameMax = 5;
k = kikaku({ mode: 0, para: [50, 20, 0, 29, 0, 0, 0] });
rng = stubRndm([0, 30, 1, 0, 4, 0, 0]); // reset, r=30, B, i0 Rndm(0,30)=0, i1..3 Rndm(0,5)
SIM.devEventTick(k);
eq('B3 eventTime[8]=3', k.eventTime[8], 3);
eq('B3 混合成长', k.para.slice(0, 4).join(','), '57,34,10,39');
rng.restore();

reset();
S.gameMax = 5;
k = kikaku({ mode: 1, para: [50, 20, 0, 29, 0, 0, 0] }); // mode<=0 才触发
rng = stubRndm([0, 30, 1]);
SIM.devEventTick(k);
eq('B3 mode>0 不触发', k.eventTime[8], 0);
rng.restore();

reset();
S.gameMax = 5;
k = kikaku({ para: [30, 20, 0, 29, 0, 0, 0] }); // Para[0] 需 >30
rng = stubRndm([0, 30, 1]);
SIM.devEventTick(k);
eq('B3 Para[0]<=30 不触发', k.eventTime[8], 0);
rng.restore();

// ---- 11. 已触发过的事件不再重复 ----
reset();
S.gameMax = 5;
k = kikaku({ para: [10, 10, 10, 10, 0, 50, 10], eventTime: Object.assign(eventTime(), { 7: 1 }) });
rng = stubRndm([0, 10, 0]);
SIM.devEventTick(k);
eq('eventTime[7]!=0 时跳过 Section A', k.eventTime[7], 1);
eq('跳过时期待度不变', k.para[5], 50);
rng.restore();

reset();
S.gameMax = 8;
k = kikaku({ para: [51, 0, 0, 0, 0, 50, 0], eventTime: Object.assign(eventTime(), { 8: 2 }) });
rng = stubRndm([0, 20, 1]);
SIM.devEventTick(k);
eq('eventTime[8]!=0 时跳过 Section B', k.eventTime[8], 2);
eq('跳过时期待度不变', k.para[5], 50);
rng.restore();

// ---- 12. devTick 集成：先抽签再增长（抽签用增长前进度） ----
reset();
ok('集成用企画建立', SIM.startProject({ hard: H, zyanru: Z, naiyo: N, housin: 0, naiyoNinkiNow: NN }));
k = S.kikaku;
k.sigotoNow = 5000;                       // 50%
k.zenkaiTime = [DW * 2, 0, 0, DW * 7 - 1];
S.gameMax = 5;
k.para = [10, 10, 10, 10, 0, 50, 10];
rng = stubRndm([0, 10, 0]);               // reset, r=10, A1
SIM.tick();
eq('集成：A1 生效', k.eventTime[7], 1);
eq('集成：期待度 -10', k.para[5], 40);
eq('集成：抽签后 sigoto 仍增长', k.sigotoNow, 5010);
eq('集成：zenkai 计数推进', k.zenkaiTime[1], 1);
rng.restore();

// ---- 汇总 ----
console.log('开发随机事件验收: ' + pass + ' passed, ' + fail + ' failed');
if (fail) {
  fails.forEach((f) => console.log('  FAIL ' + f));
  process.exit(1);
}
