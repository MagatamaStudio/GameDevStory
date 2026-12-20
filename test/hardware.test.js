/* 自社ハード 入口/0→1 初始化（§14.1 / §15）规则级验收
 * 运行：node test/hardware.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/staff.js', 'js/hardware.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, TABLES: T, HARDWARE: H, STAFF } = ctx;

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
function arr(name, actual, expected) {
  eq(name, JSON.stringify(actual), JSON.stringify(expected));
}

function reset() {
  H.init();
  const base = { ...ctx.S };
  S.gameMax = 0;
  S.money = 10000000;
  S.kikaku = null;
  S.kaishaHardMax = 0;
  S.myHardEnabled = 0;
  S.myHardHanbai = -1;
  S.myHardNinki = 0;
  S.myHardNinkiLong = 0;
  S.myHardBonus = 0;
  S.myHardLong = 0;
  S.myHardKingaku = 0;
  S.myHardMaxSyukka = 0;
  S.kikakuDevelop = 0;
  S.kaishaFanMax = 0;
  S.gameDexHuman = 0;
  S.hardSyukka = {};
  S.syainJobLevel = undefined;
  S.clock.day = 12;
  S.clock.hour = 0;
  S.zyanruLevel = T.zyanru.map(() => 0);
  S.naiyoLevel = T.naiyo.map(() => 0);
  S.log.length = 0;
  S.kaishaData = 0;
  for (let i = 0; i < 8; i++) {
    S.hanbai.slotGame[i] = 999;
    S.hanbai.time[i] = 0;
    S.hanbai.weekly[i][0] = 0;
  }
}

// 職種レベルが全て 0 の社員を count 名配置し、開発が速いよう速度/技能を上書き
function installCrew(count) {
  const rows = T.syain.filter((r) => r.idx !== 0 &&
    [0, 1, 2, 3, 4, 5, 6, 7].every((i) => (r['TJobLebel' + i] | 0) === 0)).slice(0, count);
  S.staff = {
    office: 0,
    desks: [0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
    recruit: null, candidates: [], humans: [], rngS: 0, lastPaidDay: -1
  };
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

function runToComplete(k, limit) {
  for (let i = 0; i < (limit | 0); i++) {
    if (S.kikaku !== k) return true;
    H.devTick(k);
  }
  return S.kikaku !== k;
}

// ---- A. 初始平台状态 / 可选行 ----
reset();
eq('AddHard 行数 26', T.hard.length, 26);
eq('idx0 TEnabled2 → 2', S.hardEnabled[0], 2);
eq('idx1 TEnabled2 → 2', S.hardEnabled[1], 2);
eq('idx2 TEnabled1 → 0', S.hardEnabled[2], 0);
eq('idx25 占位 → 0', S.hardEnabled[25], 0);
const pick = T.pickable(T.hard).map((r) => r.idx);
ok('可选平台不含占位行 25', pick.indexOf(25) < 0);
ok('可选平台不含ネタ行 15/23/24', [15, 23, 24].every((i) => pick.indexOf(i) < 0));
ok('可选平台含 0/1/2', [0, 1, 2].every((i) => pick.indexOf(i) >= 0));
eq('hardPointIndex 25', S.hardPointIndex, 25);
eq('myHardPoint 25（cctor 0x1CAFEA）', S.myHardPoint, 25);
ok('HardPointIndex 按 AddHard 顺序为恒等',
  T.hard.every((r, i) => H.pointIndexOf(r.TPoint) === i));

// ---- B. 部件费 / 开发点 ----
reset();
eq('CPU 16bit 费', T.cpu[0].THiyou, 10000);
eq('CPU Potato 点', T.cpu[3].TDevPoint, 249);
eq('Media Punch 费', T.media[4].THiyou, 939999);
eq('Keitai Portable 点', T.keitai[1].TDevPoint, 100);
eq('hiyou 合计', H.hiyou(3, 4, 1), 900000 + 939999 + 40000);
eq('hiyou 最低', H.hiyou(0, 0, 0), 10000 + 30000 + 60000);

// ---- C. MyHardMaxSyukka 基础 & 部件 ----
reset();
eq('基础 200 万', H.maxSyukka(0, 0, 0), 2000000);
eq('CPU 16bit', H.maxSyukka(0, 0, 0) - 2000000, 0);
eq('CPU 最大值 +500 万', H.maxSyukka(3, 0, 0), 7000000);
eq('Media 最大值 +500 万', H.maxSyukka(0, 4, 0), 7000000);
eq('CPU3+Media4 = 1200 万', H.maxSyukka(3, 4, 0), 12000000);

// 粉丝 / 类型 / 内容 / 社员职业等级（全部按满值构造，与表行数无关）
reset();
S.kaishaFanMax = 1000;
eq('粉丝 ×700', H.maxSyukka(0, 0, 0), 2000000 + 700000);
S.zyanruLevel.fill(100);
S.naiyoLevel.fill(100);
// 仅统计 Enabled>=2：初始 5 类型（500 级）+8 内容（800 级），分母仍为全表行数
eq('类型+内容满级（仅解禁项）', H.maxSyukka(0, 0, 0),
  2000000 + 700000 + 1500000 + 592500);
S.zyanruEnabled[0] = 2;   // RPG 解禁后 +100 级 → +30 万
eq('解禁后类型项增加', H.maxSyukka(0, 0, 0),
  2000000 + 700000 + 1800000 + 592500);
S.syainJobLevel = Array.from({ length: 9 }, () => new Array(8).fill(0));
for (let i = 1; i <= 8; i++) S.syainJobLevel[i].fill(10);
eq('社员职业 640 级 +600 万', H.maxSyukka(0, 0, 0),
  2000000 + 700000 + 1800000 + 592500 + 6000000);

// ---- D. Keitai 乘数（用自增前 KaishaHardMax） ----
reset();
eq('Keitai 无惩罚 ×100', H.maxSyukka(3, 4, 0), 12000000);
eq('KHM=0 ×60', H.maxSyukka(3, 4, 1), 7200000);
S.kaishaHardMax = 2;
eq('KHM=2 ×60', H.maxSyukka(3, 4, 1), 7200000);
S.kaishaHardMax = 3;
eq('KHM=3 不变', H.maxSyukka(3, 4, 1), 12000000);
S.kaishaHardMax = 6;
eq('KHM=6 不变', H.maxSyukka(3, 4, 1), 12000000);
S.kaishaHardMax = 7;
S.clock.day = 12;   // 月 4
eq('KHM=7 非 12 月 ×94', H.maxSyukka(3, 4, 1), Math.trunc(12000000 * 94 / 100));
S.clock.day = 44;   // 月 12
eq('KHM=7 12 月 ×108', H.maxSyukka(3, 4, 1), Math.trunc(12000000 * 108 / 100));
S.kaishaHardMax = 8;
eq('KHM=8 12 月 ×112', H.maxSyukka(3, 4, 1), Math.trunc(12000000 * 112 / 100));

// ---- E. 图标编号 ----
reset();
eq('graph keitai0', H.graphFor(0, 0, 0), 0x19);
eq('graph keitai1', H.graphFor(0, 0, 1), 0x1A);
eq('graph CPU3+Media4 keitai0', H.graphFor(3, 4, 0), 0x1C);
eq('graph CPU3+Media4 keitai1', H.graphFor(3, 4, 1), 0x1B);

// ---- F. 开発開始 ----
reset();
S.money = 1000;
eq('资金不足拒绝', H.start({ cpu: 3, media: 4, keitai: 1 }), false);
eq('资金不足不建企画', S.kikaku, null);
eq('资金不足不扣费', S.money, 1000);

reset();
S.money = 1879999;
eq('刚好够钱', H.start({ cpu: 3, media: 4, keitai: 1 }), true);
eq('扣费归零', S.money, 0);
eq('mode=7', S.kikaku.mode, 7);
eq('hardware 标记', S.kikaku.hardware, true);
eq('sigotoNow=1', S.kikaku.sigotoNow, 1);
eq('sigotoMax=100', S.kikaku.sigotoMax, 100);
eq('develop=0（由职员驱动）', S.kikaku.develop, 0);
arr('para 清零', S.kikaku.para, [0, 0, 0, 0, 0, 0, 0]);
arr('前半只考核 [0]/[2]', S.kikaku.newHardPara, [699, 0, 699, 0, 0, 0, 0]);

eq('已有企画拒绝', H.start({ cpu: 0, media: 0, keitai: 0 }), false);

reset();
S.myHardEnabled = 1;
S.money = 10000000;
eq('已发售后拒绝再开发', H.start({ cpu: 0, media: 0, keitai: 0 }), false);

// ---- G. mode 7/8 开发到完成（职员 HumanBall 驱动，不推进 SigotoNow） ----
reset();
installCrew(0);
S.money = 1879999;
H.start({ cpu: 3, media: 4, keitai: 1 });
let k = S.kikaku;
for (let i = 0; i < 20000; i++) H.devTick(k);
eq('无职员停在 mode 7', k.mode, 7);
arr('无职员 para 全 0', k.para, [0, 0, 0, 0, 0, 0, 0]);
eq('硬件不推进 sigotoNow', k.sigotoNow, 1);

reset();
const crew = installCrew(4);
eq('职员 4 人', crew, 4);
S.money = 1879999;
H.start({ cpu: 3, media: 4, keitai: 1 });
k = S.kikaku;

let stage7 = 0;
const seen7 = [0, 0, 0, 0];
while (k.mode === 7 && stage7 < 20000) {
  H.devTick(k);
  if (k.mode === 7) for (let i = 0; i < 4; i++) seen7[i] = Math.max(seen7[i], k.para[i] | 0);
  stage7++;
}
ok('前半在限制内完成', k.mode === 8);
ok('前半 para0 有推进且不越界', seen7[0] > 0 && seen7[0] <= 699);
ok('前半 para2 有推进且不越界', seen7[2] > 0 && seen7[2] <= 699);
eq('前半 para1 未动', seen7[1], 0);
eq('前半 para3 未动', seen7[3], 0);
eq('前半 sigotoNow 恒 1', k.sigotoNow, 1);
arr('切后半后 para 清零', k.para, [0, 0, 0, 0, 0, 0, 0]);
ok('切后半后企画仍在', S.kikaku === k);
arr('后半只考核 [1]/[3]', k.newHardPara, [0, 699, 0, 699, 0, 0, 0]);

ok('后半在限制内完成', runToComplete(k, 40000));
eq('完成后企画清空', S.kikaku, null);
eq('后半 para1 达标', k.para[1], 699);
eq('后半 para3 达标', k.para[3], 699);
eq('后半 para0 保持 0', k.para[0], 0);
eq('后半 para2 保持 0', k.para[2], 0);

// ---- H. 0→1 初始化常数 ----
eq('myHardEnabled=1', S.myHardEnabled, 1);
eq('myHardMaxSyukka', S.myHardMaxSyukka, 7200000);
eq('b=trunc(720万/15000)=480 Bonus', S.myHardBonus, 480);
eq('Ninki=b+200', S.myHardNinki, 680);
eq('Long=b+200', S.myHardLong, 680);
eq('NinkiLong=100', S.myHardNinkiLong, 100);
eq('Kingaku=0', S.myHardKingaku, 0);
eq('KaishaHardMax+1', S.kaishaHardMax, 1);
eq('HardEnabled[25]=2', S.hardEnabled[25], 2);
eq('HardName', S.myHardName, '自社ハード1');
eq('HardGraph[25]=0x1B', S.hardGraph[25], 0x1B);
eq('HardLicenseHave[25]=1', S.hardLicenseHave[25], 1);
eq('HardDay[25]=当日', S.hardDay[25], 12);
eq('HardSyukka[25]=0', S.hardSyukka[25], 0);

// 槽位预留
eq('槽位选择 0', S.myHardHanbai, 0);
eq('本槽占位 999', S.hanbai.slotGame[0], 999);
eq('weekly 清零', S.hanbai.weekly[0][0], 0);

// 1→2
H.tick();
eq('下一 tick 進入販売', S.myHardEnabled, 2);

// ---- I. 槽位预留避开占用 ----
reset();
installCrew(4);
S.hanbai.slotGame[0] = 0;   // 软件占槽 0
S.money = 1879999;
H.start({ cpu: 3, media: 4, keitai: 1 });
k = S.kikaku;
ok('完成', runToComplete(k, 40000));
eq('避开占用的槽 0', S.myHardHanbai, 1);
eq('槽 1 占位 999', S.hanbai.slotGame[1], 999);
eq('槽 0 保留软件下标', S.hanbai.slotGame[0], 0);

// ---- J. 第二次发行：Keitai 用自增前 KHM ----
reset();
installCrew(4);
S.kaishaHardMax = 7;
S.clock.day = 44;
S.money = 10000000;
H.start({ cpu: 3, media: 4, keitai: 1 });
k = S.kikaku;
ok('完成', runToComplete(k, 40000));
eq('KHM=7 时上限 ×108', S.myHardMaxSyukka, Math.trunc(12000000 * 108 / 100));
eq('完成后 KHM=8', S.kaishaHardMax, 8);
eq('b=864', S.myHardBonus, Math.trunc(Math.trunc(12000000 * 108 / 100) / 15000));

// ---- K. 社员职业等级计入 MyHardMaxSyukka（staff.js 同步）----
reset();
S.staff = {
  office: 0,
  desks: [0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
  recruit: null, candidates: [], humans: [], rngS: 0
};
S.kaishaData = 999;
const rowA = T.syain.find((r) => r.TName === 'ビルゲイ子');     // 職種0 Lv2
const rowB = T.syain.find((r) => r.TName === '桃山モモコ');     // 職種3 Lv3
S.staff.desks[1] = rowA.idx;
S.staff.desks[2] = rowB.idx;
STAFF.humanAt(1);
STAFF.humanAt(2);
eq('镜像 Lv2（職種0）', S.syainJobLevel[1][0], 2);
eq('镜像 Lv3（職種3）', S.syainJobLevel[2][3], 3);
let sumJob = 0;
for (let d = 1; d <= 8; d++) for (let j = 0; j < 8; j++) sumJob += S.syainJobLevel[d][j] | 0;
eq('等级合计 9（全職種）', sumJob, 9);
eq('maxSyukka 计入等级', H.maxSyukka(0, 0, 0),
  2000000 + Math.trunc(Math.trunc(9 * 30000 / 320) * 100));
STAFF.promote(1);   // Lv2 → 3（費用 25）
eq('昇進后镜像 3', S.syainJobLevel[1][0], 3);
sumJob = 0;
for (let d = 1; d <= 8; d++) for (let j = 0; j < 8; j++) sumJob += S.syainJobLevel[d][j] | 0;
eq('昇進后等级合计 10', sumJob, 10);
eq('maxSyukka 随昇進更新', H.maxSyukka(0, 0, 0),
  2000000 + Math.trunc(Math.trunc(10 * 30000 / 320) * 100));

// ---- 汇总 ----
if (fails.length) console.log(fails.join('\n'));
console.log('自社ハード验收: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
