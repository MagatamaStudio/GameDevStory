/* 日切周刷新 + 硬件信息栏/状态页规则级验收
 * 运行：node test/hardware_info.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js',
 'js/staff.js', 'js/release.js', 'js/sales.js', 'js/hardware.js', 'js/sim.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, TABLES: T, HARDWARE: H, STAFF, Sales, SIM } = ctx;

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

function reset() {
  ctx.RELEASE.init();
  H.init();
  installCrew(0);
  S.money = 10000000;
  S.kikaku = null;
  S.kaishaHardMax = 0;
  S.myHardEnabled = 0;
  S.myHardHanbai = -1;
  S.myHardName = '';
  S.myHardNinki = 0;
  S.myHardNinkiLong = 0;
  S.myHardBonus = 0;
  S.myHardLong = 0;
  S.myHardKingaku = 0;
  S.myHardMaxSyukka = 0;
  S.games.length = 0;
  S.gameMax = 0;
  S.kaishaFanMax = 0;
  S.hardSyukka = {};
  S.clock.day = 12;
  S.clock.hour = 0;
  S.hardUpNinki.fill(0);
  S.log.length = 0;
  for (let i = 0; i < 8; i++) {
    S.hanbai.slotGame[i] = 999;
    S.hanbai.time[i] = 0;
    S.hanbai.weekly[i][0] = 0;
    S.hanbai.lastDay[i] = 0;
    S.hanbai.hist[i].length = 0;
  }
}

// 職種レベル 0 の社員を count 名配置（硬件 para 由职员 HumanBall 驱动）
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

function finish(k) {
  for (let i = 0; i < 40000 && S.kikaku === k; i++) H.devTick(k);
  return S.kikaku === null;
}

// ---- A. 日切归档（0x16FF8C: weekly[0] 清零） ----
reset();
S.hanbai.weekly[0][0] = 123;
S.hanbai.weekly[3][0] = 45;
S.hanbai.lastDay[0] = 9;
Sales.rollDay();
eq('weekly[0] 归档到前日', S.hanbai.lastDay[0], 123);
eq('weekly[0] 清零', S.hanbai.weekly[0][0], 0);
eq('历史首位 = 当日', S.hanbai.hist[0][0], 123);
eq('空槽也归档 0', S.hanbai.lastDay[1], 0);
eq('另一槽位归档', S.hanbai.lastDay[3], 45);

reset();
for (let i = 1; i <= 15; i++) {
  S.hanbai.weekly[0][0] = i;
  Sales.rollDay();
}
eq('历史长度封顶 12', S.hanbai.hist[0].length, 12);
eq('历史新→旧', S.hanbai.hist[0][0], 15);
eq('历史第十二项', S.hanbai.hist[0][11], 4);

// ---- B. 日切在 SIM 时钟中触发 ----
reset();
S.clock.day = 12;
S.clock.hour = S.clock.dayWidth - 1;
S.hanbai.weekly[0][0] = 77;
SIM.tick();
eq('TimeDay +1', S.clock.day, 13);
eq('hour 归零', S.clock.hour, 0);
eq('tick 内完成归档', S.hanbai.lastDay[0], 77);
eq('tick 内清零', S.hanbai.weekly[0][0], 0);

// ---- C. 硬件人气榜（HardNinki + HardUpNinki，按降序） ----
reset();
let r = H.rank();
eq('初始仅 2 台可用平台', r.length, 2);
eq('第 1 名 ﾏｲｸﾛﾝ-SX(30)', r[0].idx, 1);
eq('第 2 名 ﾊﾟｿｺﾝｹﾞｰﾑ(10)', r[1].idx, 0);
eq('人气值 = TNinki', r[0].ninki, 30);

S.hardEnabled[3] = 2;
S.hardUpNinki[3] = 5;
r = H.rank();
eq('新平台入榜', r.length, 3);
eq('升级权重生效 35', r[0].ninki, 35);
eq('第 1 名 ﾌｧﾐｵﾝ', r[0].idx, 3);

S.hardEnabled[2] = 2;
r = H.rank();
eq('第 1 名 ﾌｧﾐｵﾝ', r[0].idx, 3);
eq('同分按下标升序（idx1）', r[1].idx, 1);
eq('同分第三名 idx2', r[2].idx, 2);

S.hardEnabled[4] = 0;
ok('禁用平台不入榜', H.rank().every((x) => x.idx !== 4));

S.hardEnabled[25] = 2;
S.hardUpNinki[25] = 7;
r = H.rank();
ok('自社硬件占位行入榜', r.some((x) => x.idx === 25 && x.ninki === 37));

// ---- D. 状态页数据 ----
reset();
eq('未发售 status=null', H.status(), null);

installCrew(4);
S.money = 1879999;
ok('开始开发', H.start({ cpu: 3, media: 4, keitai: 1 }));
let k = S.kikaku;
ok('开发完成', finish(k));

let st = H.status();
ok('完成后有 status', !!st);
eq('発売準備 1', st.enabled, 1);
eq('名称', st.name, '自社ハード1');
eq('上限', st.maxSyukka, 7200000);
eq('累计 0', st.syukka, 0);
eq('槽位', st.slot, 0);
eq('当日 0', st.today, 0);

S.hanbai.weekly[0][0] = 500;
S.hanbai.lastDay[0] = 320;
S.hardSyukka[S.hardPointIndex] = 900;
S.myHardKingaku = 10800;
st = H.status();
eq('当日取槽位周计', st.today, 500);
eq('前日取归档', st.yesterday, 320);
eq('累计取 HardSyukka', st.syukka, 900);
eq('売上取 Kingaku', st.uriage, 10800);

H.tick();
eq('1→2 后状态', H.status().enabled, 2);

// ---- E. 自社硬件上榜（完成 + レビュー加成） ----
reset();
installCrew(4);
S.money = 1879999;
H.start({ cpu: 3, media: 4, keitai: 1 });
k = S.kikaku;
ok('开发完成', finish(k));
S.hardUpNinki[25] = 5;
r = H.rank();
const self = r.find((x) => x.idx === 25);
ok('自社硬件在榜', !!self);
eq('人気 = 30 + 5', self.ninki, 35);
eq('榜中名称用 MyHardName', self.name, '自社ハード1');

// ---- 汇总 ----
if (fails.length) console.log(fails.join('\n'));
console.log('周刷新/信息栏验收: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
