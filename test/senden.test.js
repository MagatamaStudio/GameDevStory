/* 宣伝（AddSenden / AddSdKouka / AddHanbaiSendenNinki）规则级验收
 * 根拠：SubKeyEvent 页 7 处理器 0x2079D0–、AddHanbaiSendenNinki 0x138210、
 * Zinko 循环 0x208914–0x209F3A；下游 999 钳制 0x20031B、
 * 合计 0 一次性提示 0x2008C3（HelpTalk[14]）、ModeForm 0x31 折叠归零 0x2382A6–0x2387FF
 * 運行：node test/senden.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/senden.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, SENDEN, TABLES, RNG } = ctx;

let pass = 0;
let fail = 0;
const fails = [];
function eq(name, actual, expected) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) { pass++; return; }
  fail++;
  fails.push(name + ': got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected));
}
function ok(name, cond) { eq(name, !!cond, true); }

function reset() {
  S.money = 1000000;
  S.gameMax = 3;
  S.kikaku = null;
  S.log.length = 0;
  S.staff.office = 0;
  S.hanbai.slotGame = new Array(8).fill(-1);
  S.hanbai.bonus = new Array(8).fill(0);
  S.hanbai.event = Array.from({ length: 8 }, () => new Array(16).fill(0));
  S.gameZinko = Array.from({ length: 5 }, () => [0, 0]);
  S.zinkoHenka = Array.from({ length: 5 }, () => [0, 0]);
  S.gameKakoZinko = 0;
  S.events.call[1] = 0;
  S.zyanruNinkiNow = new Array(20).fill(0);
  S.naiyoNinkiNow = new Array(81).fill(0);
  S.helpTalk[14] = 0;
}

function zeroZinko() {
  S.gameZinko = Array.from({ length: 5 }, () => [0, 0]);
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

function kikaku(over) {
  const k = {
    mode: 0, zyanru: 0, naiyo: 0,
    para: [0, 0, 0, 0, 0, 0, 0]
  };
  return Object.assign(k, over || {});
}

// ---- A. 列表与事务等级门禁 ----
reset();
eq('宣伝总数 12', SENDEN.MAX, 12);
eq('事務所0 可選 5 項', SENDEN.available().map((r) => r.idx), [0, 1, 2, 3, 4]);
S.staff.office = 1;
eq('事務所1 可選 9 項', SENDEN.available().map((r) => r.idx), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
S.staff.office = 2;
eq('事務所2 可選 12 項', SENDEN.available().length, 12);
S.staff.office = 5;
eq('事務所>2 仍 12 項', SENDEN.available().length, 12);

reset();
S.gameMax = 0;
eq('未発売拒绝', SENDEN.buy(0), { ok: false, reason: 'まだゲームを発売していません' });
eq('gameMax=0 拒绝', SENDEN.buy(0).ok, false);
S.gameMax = -1;
eq('gameMax<0 拒绝', SENDEN.buy(0).ok, false);
S.gameMax = 1;
S.staff.office = 0;
eq('事務所等级不足拒绝', SENDEN.buy(5), { ok: false, reason: '事務所レベルが足りません' });
S.staff.office = 1;
ok('事務所等级足够可买', SENDEN.buy(5).ok);

reset();
S.money = 299;
eq('資金不足拒绝', SENDEN.buy(0).ok, false);
eq('資金不足不扣款', S.money, 299);
S.money = 300;
const r0 = SENDEN.buy(0);
ok('資金正好可买', r0.ok);
eq('扣款一次', S.money, 0);
eq('日志写入', S.log[0], '宣伝: 雑誌に広告（¥300）');
eq('未知 idx 返回失败', SENDEN.buy(99).ok, false);
eq('sdKouka 未知 idx 返回 null', SENDEN.sdKouka(99), null);

// ---- B. EventCall[1]（ラジオ広告 TPoint==2） ----
reset();
SENDEN.buy(2);
eq('ラジオ広告点亮 EventCall[1]', S.events.call[1], 1);
S.events.call[1] = 0;
SENDEN.buy(1);
eq('他項目不点亮', S.events.call[1], 0);
SENDEN.buy(2);
SENDEN.buy(2);
eq('重复购买保持 1', S.events.call[1], 1);

// ---- C. Para[6] 知名度 ----
reset();
S.kikaku = kikaku({ para: [0, 0, 0, 0, 0, 0, 14] });
SENDEN.buy(0);                                      // +6，上限 20
eq('知名度 14→20', S.kikaku.para[6], 20);
reset();
S.kikaku = kikaku({ para: [0, 0, 0, 0, 0, 0, 20] });
SENDEN.buy(0);
eq('已达宣传上限不再加', S.kikaku.para[6], 20);
reset();
S.kikaku = kikaku({ para: [0, 0, 0, 0, 0, 0, 18] });
SENDEN.buy(0);
eq('上限只门禁不钳制（18→24）', S.kikaku.para[6], 24);
// TKikakuTimeiMax 最大 80，+Up 后不可能超过 100，故 >100 钳制在实表下不可达
reset();
S.kikaku = kikaku({ para: [0, 0, 0, 0, 0, 0, 98] });
SENDEN.buy(0);
eq('已超宣传上限时不再增长', S.kikaku.para[6], 98);
reset();
S.staff.office = 2;
S.kikaku = kikaku({ para: [0, 0, 0, 0, 0, 0, 79] });
SENDEN.buy(11);                                     // 上限 80，+20
eq('上限 80 时 79+20=99 不钳', S.kikaku.para[6], 99);
reset();
S.staff.office = 2;
S.kikaku = kikaku({ para: [0, 0, 0, 0, 0, 0, 80] });
SENDEN.buy(11);
eq('达 80 上限不再加', S.kikaku.para[6], 80);

// ---- D. Para[5] 期待度 ----
reset();
S.kikaku = kikaku({ mode: 0, zyanru: 2, naiyo: 3 });
S.zyanruNinkiNow[2] = 30;
S.naiyoNinkiNow[3] = 30;                            // delta = 6
const p1 = SENDEN.buy(1);                           // 上限 25 → 半值 12
eq('期待度 +6', S.kikaku.para[5], 6);
eq('返回 para5=6', p1.para5, 6);
const p2 = SENDEN.buy(1);
eq('增量后达半值门禁则停止（6+6<12 为假）', S.kikaku.para[5], 6);
eq('未加时 para5 返回 0', p2.para5, 0);
S.kikaku.para[5] = 7;
const p3 = SENDEN.buy(1);
eq('7+6<12 为假，保持不变', S.kikaku.para[5], 7);
eq('未加时 para5 返回 0（二）', p3.para5, 0);
S.kikaku.para[5] = 0;
S.zyanruNinkiNow[2] = 15;
S.naiyoNinkiNow[3] = 15;                            // delta = 3
SENDEN.buy(1);
eq('delta 截断为 3', S.kikaku.para[5], 3);

reset();
S.kikaku = kikaku({ mode: 1, zyanru: 2, naiyo: 3, para: [0, 0, 0, 0, 0, 0, 0] });
S.zyanruNinkiNow[2] = 40;
S.naiyoNinkiNow[3] = 40;                            // delta 8，上限 20 → 半值 10
SENDEN.buy(0);
eq('mode=1 期待度生效', S.kikaku.para[5], 8);
eq('mode=1 知名度同时生效', S.kikaku.para[6], 6);

reset();
S.kikaku = kikaku({ mode: 2, zyanru: 2, naiyo: 3 });
S.zyanruNinkiNow[2] = 30;
S.naiyoNinkiNow[3] = 30;
const pm2 = SENDEN.buy(1);
eq('mode=2 期待度不增', S.kikaku.para[5], 0);
eq('mode=2 para5 返回 0', pm2.para5, 0);
eq('mode=2 知名度仍增', S.kikaku.para[6], 6);
reset();
S.kikaku = kikaku({ mode: 5 });
SENDEN.buy(0);
eq('mode=5 期待度不增', S.kikaku.para[5], 0);
eq('mode=5 知名度仍增', S.kikaku.para[6], 6);
reset();
S.kikaku = null;
ok('无企画时购买安全', SENDEN.buy(0).ok);

// ---- E. HanbaiEvent / HanbaiBonus ----
reset();
S.hanbai.slotGame = [5, -1, -1, 7, -1, -1, -1, -1];
S.hanbai.bonus = [1000, 1000, 1000, 1000, 1000, 1000, 1000, 1000];
const rb = SENDEN.buy(4);                            // TBonusUpPer = 7
eq('仅已発売槽位生效', rb.slots, [0, 3]);
eq('slot0 HanbaiEvent[2]=7', S.hanbai.event[0][2], 7);
eq('slot3 HanbaiEvent[2]=7', S.hanbai.event[3][2], 7);
eq('空槽不增长', S.hanbai.event[1][2], 0);
eq('slot0 底数 ×1.07', S.hanbai.bonus[0], 1070);
eq('slot3 底数 ×1.07', S.hanbai.bonus[3], 1070);
eq('空槽底数不变', S.hanbai.bonus[1], 1000);

reset();
S.hanbai.slotGame = [0, -1, -1, -1, -1, -1, -1, -1];
S.hanbai.bonus = [1000, 0, 0, 0, 0, 0, 0, 0];
S.hanbai.event[0][2] = 18;
SENDEN.buy(0);                                        // +5 钳 20
eq('HanbaiEvent 上限 20（18+5）', S.hanbai.event[0][2], 20);
eq('钳制后增量 +2 → ×1.02', S.hanbai.bonus[0], 1020);
reset();
S.hanbai.slotGame = [0, -1, -1, -1, -1, -1, -1, -1];
S.hanbai.bonus = [1000, 0, 0, 0, 0, 0, 0, 0];
S.hanbai.event[0][2] = 20;
SENDEN.buy(0);
eq('已满 20 保持', S.hanbai.event[0][2], 20);
eq('已满时底数不变', S.hanbai.bonus[0], 1000);

// ---- F. ZinkoHenka 5×2 分支 ----
// F1. idx0 全零底数：70% 以下分支 + 空项
reset();
zeroZinko();
let rng = stubRndm([0, 1, 0, 0, 0, 0, 1, 0]);
SENDEN.sdKouka(0);
rng.restore();
eq('idx0 全零底数结果', S.zinkoHenka,
  [[4, 3], [5, 4], [5, 5], [4, 4], [0, 0]]);
eq('idx0 抽签序列', rng.calls,
  [[0, 1], [0, 2], [0, 1], [0, 1], [0, 1], [0, 1], [0, 2], [0, 2]]);
eq('idx0 空中签次数', rng.used(), 8);

// F2. idx4 各分支：70 边界 / 95 边界 / 105 上限 / plus<=0
reset();
zeroZinko();
S.zinkoHenka = [[9, 9], [9, 9], [9, 9], [9, 77], [55, 66]];
S.gameZinko[0][0] = 0;      // 0%   <70
S.gameZinko[0][1] = 84;     // 70%  → <95
S.gameZinko[1][0] = 24;     // 80%  → <95
S.gameZinko[1][1] = 20;     // 100% → <105
S.gameZinko[3][0] = 40;     // 50%  <70（plus2<5）
S.gameZinko[3][1] = 165;    // 110% → >=105 不写
S.gameZinko[4][0] = 152;    // 95%  → <105
S.gameZinko[4][1] = 170;    // 106% → >=105 不写
rng = stubRndm([0, 1, 2, 0, 3, 0, 1]);
SENDEN.sdKouka(4);
rng.restore();
eq('idx4 各分支结果', S.zinkoHenka,
  [[5, 3], [8, 3], [0, 0], [2, 77], [55, 66]]);
eq('idx4 抽签序列', rng.calls,
  [[0, 1], [0, 3], [0, 3], [0, 2], [0, 15], [0, 2], [0, 2]]);

// F3. pct<95 且 plus<5
reset();
zeroZinko();
S.gameZinko[1][1] = 40;     // idx2 TPlus11=2 / TMax11=50 → 80%
rng = stubRndm([0, 1, 0, 0, 0, 0, 1, 0]);
S.zinkoHenka[1][1] = 0;
SENDEN.sdKouka(2);
rng.restore();
eq('plus<5 半值 +Rndm(0,2)', S.zinkoHenka[1][1], 2);

// F4. pct>=105 保留旧值且不耗 RNG（idx0 cell00 max30）
reset();
zeroZinko();
S.gameZinko[0][0] = 33;     // 110%
S.zinkoHenka[0][0] = 42;
rng = stubRndm([0, 0, 0, 0, 0, 0, 0, 0]);
SENDEN.sdKouka(0);
rng.restore();
eq('>=105 保留旧值', S.zinkoHenka[0][0], 42);
eq('>=105 不自增 20', S.zinkoHenka[0][0] !== 20, true);

// ---- G. 存档补修 ----
reset();
S.gameZinko = [];
S.zinkoHenka = [[1]];
S.hanbai.event = [];
ctx.ensureSendenState();
eq('gameZinko 修復 5×2', S.gameZinko, [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
eq('zinkoHenka 修復 5×2', S.zinkoHenka, [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
eq('HanbaiEvent 修復 8×16', S.hanbai.event.length, 8);
eq('HanbaiEvent 行宽 16', S.hanbai.event[7].length, 16);
const keepG = S.gameZinko;
const keepE = S.hanbai.event;
ctx.ensureSendenState();
ok('合法数组保持引用 gameZinko', S.gameZinko === keepG);
ok('合法数组保持引用 event', S.hanbai.event === keepE);

// ---- H. ZinkoHenka 下游：购买判定 → 报告页決定折叠（0x20031B / 0x2382F9） ----
// H1. buy 只写增量并返回报告，不折叠
reset();
zeroZinko();
rng = stubRndm([0, 1, 0, 0, 0, 0, 1, 0]);            // 与 F1 相同抽签
const hb = SENDEN.buy(0);
rng.restore();
eq('buy 后 GameZinko 不变', S.gameZinko,
  [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
eq('buy 后 ZinkoHenka 保留增量', S.zinkoHenka,
  [[4, 3], [5, 4], [5, 5], [4, 4], [0, 0]]);
eq('buy 返回报告=true', hb.zinkoReport, true);
eq('buy 返回合计 34', hb.zinkoSum, 34);
eq('buy 返回 8 格增量', hb.zinkoChanges.length, 8);
eq('buy 返回无提示', hb.zinkoTip, false);

// H2. 決定キー折叠：GameZinko += ZinkoHenka，增量归零
const cf = SENDEN.confirmHenka();
eq('決定后折叠 GameZinko=增量', S.gameZinko,
  [[4, 3], [5, 4], [5, 5], [4, 4], [0, 0]]);
eq('決定后 ZinkoHenka 归零', S.zinkoHenka,
  [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
eq('決定返回 8 格增量', cf.changes.length, 8);

// H3. 合计超 999：购买判定时增量压到 999-GameZinko
reset();
zeroZinko();
S.gameZinko[0][0] = 998;
S.zinkoHenka[0][0] = 10;                             // 998+10 > 999 → 增量 1
const st2 = SENDEN.prepareReport();
eq('999 钳制 增量 10→1', st2.changes, [[0, 0, 1]]);
eq('999 钳制后合计 1', st2.sum, 1);
eq('999 钳制后报告=true', st2.report, true);
eq('999 钳制不改 GameZinko', S.gameZinko[0][0], 998);

// H4. GameZinko 已满 999：增量压到 0，合计 0 → 不报告
reset();
zeroZinko();
S.gameZinko[0][0] = 999;
S.zinkoHenka[0][0] = 5;
const st3 = SENDEN.prepareReport();
eq('已满 999 增量压 0', S.zinkoHenka[0][0], 0);
eq('已满时合计 0', st3.sum, 0);
eq('已满时不报告', st3.report, false);
eq('已满时 GameZinko 不变', S.gameZinko[0][0], 999);
ok('合计 0 首次提示', st3.tip);
eq('提示后 HelpTalk[14]=1', S.helpTalk[14], 1);

// H5. 增减抵消（合计 0）：不报告，增量保留待后续结算
reset();
zeroZinko();
S.zinkoHenka[0][0] = 5;
S.zinkoHenka[1][0] = -5;
const st4 = SENDEN.prepareReport();
eq('抵消合计 0', st4.sum, 0);
eq('抵消不报告', st4.report, false);
eq('正增量保留', S.zinkoHenka[0][0], 5);
eq('负增量保留', S.zinkoHenka[1][0], -5);
eq('抵消时 GameZinko 不变', S.gameZinko[0][0], 0);
ok('抵消首次提示', st4.tip);

// H5b. 提示只出现一次：全流程 HelpTalk[14] 门禁
reset();
zeroZinko();
S.zinkoHenka[0][0] = 5;
S.zinkoHenka[1][0] = -5;
SENDEN.prepareReport();
const st4b = SENDEN.prepareReport();
ok('第二次合计 0 不再提示', !st4b.tip);
eq('HelpTalk[14] 保持 1', S.helpTalk[14], 1);

// H6. 报告页首帧下钳：增量不把累计值压到 0 以下
reset();
zeroZinko();
S.gameZinko[2][1] = 3;
S.zinkoHenka[2][1] = -10;
const st5 = SENDEN.clampHenka();
eq('首帧下钳 -10→-3', S.zinkoHenka[2][1], -3);
eq('下钳后合计 -3', st5.sum, -3);
eq('下钳不改 GameZinko', S.gameZinko[2][1], 3);
SENDEN.confirmHenka();
eq('负增量折叠 GameZinko=0', S.gameZinko[2][1], 0);
eq('负增量归零', S.zinkoHenka[2][1], 0);

// H7. 数组缺失时补修
reset();
S.gameZinko = null;
S.zinkoHenka = null;
const st6 = SENDEN.prepareReport();
eq('缺失 GameZinko 补 5×2', S.gameZinko,
  [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
eq('缺失 ZinkoHenka 补 5×2', S.zinkoHenka,
  [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
eq('缺失时合计 0', st6.sum, 0);

// H8. 报告页数据与增长率
reset();
zeroZinko();
S.gameZinko[0][0] = 100;
S.zinkoHenka[0][0] = 20;
S.gameZinko[4][1] = 50;
S.zinkoHenka[4][1] = -10;
S.gameKakoZinko = 140;
const d = SENDEN.reportData();
eq('报告合计 = Σ(GameZinko+Henka)', d.total, 160);
eq('报告基准合计 = Σ(GameZinko)', d.baseTotal, 150);
eq('cell[0] age0/男', d.cells[0],
  { age: 0, gender: 0, base: 100, value: 120, henka: 20 });
eq('cell[9] age4/女', d.cells[9],
  { age: 4, gender: 1, base: 50, value: 40, henka: -10 });
eq('增长率截断 114%', SENDEN.growth(160), { ratio: 114, diff: 14 });
eq('增长率负值', SENDEN.growth(100), { ratio: 71, diff: -29 });
eq('增长率持平', SENDEN.growth(140), { ratio: 100, diff: 0 });
S.gameKakoZinko = 0;
eq('GameKakoZinko=0 不显示', SENDEN.growth(160), null);

// H9. 逐帧时序（FormTime 门）
const ff = (n) => SENDEN.frameFlags(n);
eq('frame 61 不含增量/不可确认', ff(61),
  { includeHenka: false, canConfirm: false, pressVisible: false });
eq('frame 62 起含增量/可确认', ff(62),
  { includeHenka: true, canConfirm: true, pressVisible: false });
eq('frame 66 无按键图标', ff(66).pressVisible, false);
eq('frame 67 闪烁亮相', ff(67).pressVisible, true);
eq('frame 71 闪烁亮相', ff(71).pressVisible, true);
eq('frame 72 闪烁暗相', ff(72).pressVisible, false);
eq('frame 79 trunc(9)%2=1 暗相', ff(79).pressVisible, false);
eq('frame 80 trunc(10)%2=0 亮相', ff(80).pressVisible, true);

// H10. 逐帧文本显隐/位移
eq('frame 5 隐藏', SENDEN.cellTextState(5, 20),
  { visible: false, offset: 0 });
eq('frame 6 显示(有变化)', SENDEN.cellTextState(6, 20),
  { visible: true, offset: 0 });
eq('frame 6 隐藏(无变化)', SENDEN.cellTextState(6, 0).visible, false);
eq('frame 15 显示', SENDEN.cellTextState(15, -10).visible, true);
eq('frame 16 隐藏', SENDEN.cellTextState(16, -10).visible, false);
eq('frame 22 隐藏', SENDEN.cellTextState(22, -10).visible, false);
eq('frame 23 显示', SENDEN.cellTextState(23, -10).visible, true);
eq('frame 43 显示', SENDEN.cellTextState(43, -10).visible, true);
eq('frame 44 全显', SENDEN.cellTextState(44, 0).visible, true);
eq('frame 44 正增量位移 +17', SENDEN.cellTextState(44, 20).offset, 17);
eq('frame 44 负增量位移 -17', SENDEN.cellTextState(44, -20).offset, -17);
eq('frame 44 零增量位移 0', SENDEN.cellTextState(44, 0).offset, 0);
eq('frame 61 位移归零', SENDEN.cellTextState(61, 20).offset, 0);
eq('frame 62 位移 0', SENDEN.cellTextState(62, -20).offset, 0);

// H11. FormX 标题分支（0x27A7E6/0x27A810）
eq('FormX=0 标题', SENDEN.reportTitle(0), '自社ファンの変化');
eq('FormX=1 标题', SENDEN.reportTitle(1), 'ファン層の世代交代');
eq('FormX=2 不描标题', SENDEN.reportTitle(2), '');
eq('FormX 缺省', SENDEN.reportTitle(), '自社ファンの変化');

// H12. 年度始快照（MainProcess 0x1707F1–0x170C2A）
reset();
zeroZinko();
S.gameZinko[0][0] = 100;
S.gameZinko[4][1] = 50;
S.zinkoHenka[0][0] = 30;
S.gameKakoZinko = 7;
eq('快照=ΣGameZinko（不含 Henka）', SENDEN.annualSnapshot(), 150);
eq('快照写入 GameKakoZinko', S.gameKakoZinko, 150);
eq('快照不动 Henka', S.zinkoHenka[0][0], 30);
reset();
zeroZinko();
eq('全零快照=0', SENDEN.annualSnapshot(), 0);

// ---- 汇总 ----
console.log('宣伝验收: ' + pass + ' passed, ' + fail + ' failed');
if (fail) {
  fails.forEach((f) => console.log('  FAIL ' + f));
  process.exit(1);
}
