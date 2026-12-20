/* 规则级验收测试：只测公式/状态迁移/边界，不比对帧时序与随机序列。
 * 运行：node test/rules.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx; // 页面脚本使用 window.X，这里让 window 指向上下文自身
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/gamedex.js',
  'js/senden.js', 'js/sim.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, SIM, TABLES, RNG, GAMEDEX } = ctx;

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
  S.money = 10000000;
  S.gameMax = 0;
  S.kikaku = null;
  S.log.length = 0;
  S.clock.day = 12;
  S.clock.hour = 0;
}

const P = (list) => TABLES.pickable(list);
const H = P(TABLES.hard)[0].idx;
const Z = P(TABLES.zyanru)[0].idx;
const N = P(TABLES.naiyo)[0].idx;
const NN = P(TABLES.naiyo)[0].TNinki | 0;

// ---- A. 截断与随机 ----
eq('trunc 正数', ctx.truncDiv(5, 2), 2);
eq('trunc 负数向零', ctx.truncDiv(-3, 2), -1);
eq('trunc 负分母', ctx.truncDiv(3, -2), -1);
RNG.setSeed(12345);
for (let i = 0; i < 2000; i++) {
  const v = RNG.rndm(0, 100);
  if (!(Number.isInteger(v) && v >= 0 && v <= 99)) { ok('Rndm 范围', false); break; }
}
ok('Rndm 上界开区间', RNG.rndm(3, 3) === 3);
ok('Rndm 非负整数', Number.isInteger(RNG.rndm(5, 9)) && RNG.rndm(5, 9) >= 5);

// ---- B. 制作費（§5） ----
eq('制作費 golden', SIM.computeCost(H, Z, N, 0, NN), 1600);

reset();
S.money = 1599;
eq('制作費不足返回 false', SIM.startProject({ hard: H, zyanru: Z, naiyo: N, housin: 0, naiyoNinkiNow: NN }), false);
eq('制作費不足不扣款', S.money, 1599);
eq('制作費不足不建企画', S.kikaku, null);

reset();
eq('開発開始成功', SIM.startProject({ hard: H, zyanru: Z, naiyo: N, housin: 0, naiyoNinkiNow: NN }), true);
eq('扣款精确', S.money, 9998400);
eq('sigotoNow 初值=1', S.kikaku.sigotoNow, 1);
eq('mode=0', S.kikaku.mode, 0);

// ---- C. SigotoMax（§6） ----
eq('SigotoMax golden', SIM.computeSigotoMax(H, Z, N, 0), 14100);
eq('SigotoMax 方針1 ×75%', SIM.computeSigotoMax(H, Z, N, 1), 10575);
eq('SigotoMax 方針2 ×115%', SIM.computeSigotoMax(H, Z, N, 2), 16215);
eq('SigotoMax 方針3 无系数', SIM.computeSigotoMax(H, Z, N, 3), 14100);

// ---- D. 开发 tick per 表（§4.2） ----
eq('per(2)=10', SIM.per(2), 10);
eq('per(3)=15', SIM.per(3), 15);
eq('per(4)=15', SIM.per(4), 15);
eq('per(5)=20', SIM.per(5), 20);
eq('per(6)=20', SIM.per(6), 20);
eq('per(7)=25', SIM.per(7), 25);

// ---- E. 里程碑停顿与完成（§4.3/§6.1） ----
const k = S.kikaku;
let guard = 0;
while (k.pending !== '40' && guard++ < 2000) SIM.tick();
eq('40% 触发 pending', k.pending, '40');
eq('40% 触发 stopTime=1', k.stopTime, 1);
ok('40% 已越过阈值', k.sigotoNow * 100 >= k.sigotoMax * 40);

const nowAtPause = k.sigotoNow;
for (let i = 0; i < 28; i++) SIM.tick();
eq('停顿 29 tick 仍未抛出', k.stopTime, 29);
eq('停顿时不推进', k.sigotoNow, nowAtPause);
eq('eventTime[2] 仍为 0', k.eventTime[2], 0);
SIM.tick();
eq('第 30 tick 抛出', k.stopTime, 0);
eq('eventTime[2]=1', k.eventTime[2], 1);
eq('pending 清空', k.pending, null);

const moneyBefore = S.money;
guard = 0;
while (k.mode !== 2 && guard++ < 5000) SIM.tick();
eq('完成进入発売待ち', k.mode, 2);
eq('完成钳到上限', k.sigotoNow, k.sigotoMax);
eq('80% 里程碑记录', k.eventTime[3], 1);
eq('开发期间不扣款', S.money, moneyBefore);

// ---- F. 不变量 ----
ok('资金非负', S.money >= 0);
ok('sigotoNow 不超上限', k.sigotoNow <= k.sigotoMax);

// ---- G. 年度始 GameKakoZinko 快照 ----
S.clock.day = 47;
S.clock.hour = S.clock.dayWidth - 1;
S.gameZinko = [[100, 0], [0, 0], [0, 0], [0, 0], [50, 0]];
S.zinkoHenka = [[30, 0], [0, 0], [0, 0], [0, 0], [0, 0]];
S.gameKakoZinko = 0;
SIM.tick();
eq('跨年 day 48', S.clock.day, 48);
eq('年度始快照=ΣGameZinko', S.gameKakoZinko, 150);
S.clock.day = 49;
S.gameKakoZinko = 777;
SIM.tick();
eq('非年度始不快照', S.gameKakoZinko, 777);

// ---- H. 7 月第 1 週 ゲームデックス（MainProcess 0x170C44 / DoEvent mode 8） ----
function julyRollover(office) {
  S.staff.office = office;
  S.helpTalk[2] = 0;
  S.gameDex.pending = false;
  S.gameDex.statusY = 3;
  S.log.length = 0;
  S.clock.day = 167;
  S.clock.hour = S.clock.dayWidth - 1;
  SIM.tick();
}

julyRollover(0);
eq('事務所0 不発火', S.helpTalk[2], 0);
eq('事務所0 不待选', S.gameDex.pending, false);
ok('事務所0 無出展日志', !S.log.some((m) => m.indexOf('ゲームデックス') >= 0));

S.gameDexHuman = 50;
julyRollover(1);
eq('7月第1週 跨日=168', S.clock.day, 168);
eq('初回 HelpTalk[2]=1', S.helpTalk[2], 1);
eq('イベント開始で GameDexHuman=0', S.gameDexHuman, 0);
eq('DoEvent StatusY=0', S.gameDex.statusY, 0);
eq('DoEvent 打开 0x2C 待选', S.gameDex.pending, true);
ok('初回 出展依頼文本', S.log.some((m) => m.indexOf('ブース出展の要請') >= 0));

S.log.length = 0;
S.clock.hour = S.clock.dayWidth - 1;
SIM.tick();
eq('同年第2週跨日=169', S.clock.day, 169);
eq('第2週 HelpTalk[2] 不变', S.helpTalk[2], 1);
ok('第2週無出展日志', !S.log.some((m) => m.indexOf('ゲームデックス') >= 0));

S.log.length = 0;
S.clock.day = 215;
S.clock.hour = S.clock.dayWidth - 1;
SIM.tick();
eq('翌年 day 216', S.clock.day, 216);
ok('再出展詢問文本', S.log.some((m) => m.indexOf('出展いたしますか') >= 0));
eq('再出展 HelpTalk[2]=1', S.helpTalk[2], 1);

// ---- I. 出展ブース選択（ModeForm 0x2C / SubKeyEvent 0x233F90） ----
const GD = GAMEDEX;
eq('DexHiyou 全表', GD.HIYOU.join(','), '0,1500,6000,25000,70000');
eq('选项标签', GD.LABELS.join('|'),
  '出展しない|ゲストなし|ぬいぐるみを配置|コンパニオンを配置|豪華ゲストを呼ぶ');

function dexSetup(y, money) {
  S.gameDex.pending = true;
  S.gameDex.statusY = y;
  S.gameDex.index = 0;
  S.gameDex.guest = 0;
  S.money = money;
  S.newsTalk[0x3C] = 0;
  S.newsTalk[0x3D] = 0;
  S.log.length = 0;
}

dexSetup(0, 50000);
eq('光标上移 0→4', GD.move(-1), 4);
eq('光标下移 4→0', GD.move(1), 0);
eq('光标下移 0→1', GD.move(1), 1);

// 0 番（出展しない）：拒绝、不扣款、不写 DexIndex
dexSetup(0, 50000);
let dr = GD.confirm();
eq('拒绝 ok', dr.ok, true);
eq('拒绝 declined', dr.declined, true);
eq('拒绝不扣款', S.money, 50000);
eq('拒绝不写 DexIndex', S.gameDex.index, 0);
eq('拒绝清 pending', S.gameDex.pending, false);
eq('拒绝不写 NewsTalk', S.newsTalk[0x3C], 0);
ok('拒绝文案', S.log.some((m) => m.indexOf('来年こそは盛大に出展') >= 0));

// 资金不足（StatusY>0）：ModeForm 0xF / ModeCaption 0x34 后返回菜单
dexSetup(4, 69999);
dr = GD.confirm();
eq('不足 ok=false', dr.ok, false);
eq('不足文案', dr.reason, '資金が足りません…');
eq('不足不扣款', S.money, 69999);
eq('不足保持 pending', S.gameDex.pending, true);
eq('不足不改 DexIndex', S.gameDex.index, 0);
eq('不足不改光标', S.gameDex.statusY, 4);

// 接受 1 番：扣 1500、DexIndex=1、NewsTalk[0x3C]=1
dexSetup(1, 5000);
dr = GD.confirm();
eq('1番 扣款', S.money, 3500);
eq('1番 DexIndex', S.gameDex.index, 1);
eq('1番 NewsTalk[3C]', S.newsTalk[0x3C], 1);
eq('1番 NewsTalk[3D] 不变', S.newsTalk[0x3D], 0);
eq('1番 pending 清除', S.gameDex.pending, false);
ok('1番 文案', S.log.some((m) => m.indexOf('たくさんの人が来てくれる') >= 0));

// 边界：资金恰好等于费用（比较为 <）
dexSetup(1, 1500);
dr = GD.confirm();
eq('恰好够钱 ok', dr.ok, true);
eq('恰好够钱扣到 0', S.money, 0);

// 接受 2/3 番：0x3C 已为 1 时不再改写、不写 0x3D
dexSetup(2, 10000);
S.newsTalk[0x3C] = 1;
GD.confirm();
eq('2番 扣款', S.money, 4000);
eq('2番 0x3C 保持 1', S.newsTalk[0x3C], 1);
eq('2番 不写 0x3D', S.newsTalk[0x3D], 0);

// 接受 4 番：DexGuest 清零、有名芸能人文案、0x3C==2 时写 0x3D
dexSetup(4, 70000);
S.newsTalk[0x3C] = 2;
dr = GD.confirm();
eq('4番 扣款', S.money, 0);
eq('4番 DexIndex', S.gameDex.index, 4);
eq('4番 DexGuest=0', S.gameDex.guest, 0);
eq('4番 NewsTalk[3D]', S.newsTalk[0x3D], 1);
ok('4番 文案会社名', S.log.some((m) => m.indexOf('有名芸能人') >= 0 &&
  m.indexOf('カイロソフト') >= 0));

dexSetup(4, 70000);
S.newsTalk[0x3C] = 1;
GD.confirm();
eq('4番 0x3C!=2 不写 3D', S.newsTalk[0x3D], 0);
eq('4番 不写 3C', S.newsTalk[0x3C], 1);

// ---- 汇总 ----
console.log('规则级验收: ' + pass + ' passed, ' + fail + ' failed');
if (fail) {
  fails.forEach((f) => console.log('  FAIL ' + f));
  process.exit(1);
}
