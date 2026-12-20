/* #20 社員/給与 规则级验收：採用費、候補生成、席分配、契約金、给与结算。
 * 运行：node test/staff.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/staff.js', 'js/sim.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, SIM, TABLES, RNG, STAFF } = ctx;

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

function freshStaff() {
  return {
    office: 0,
    desks: [0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
    recruit: null,
    candidates: [],
    lastPaidDay: -1
  };
}

function reset() {
  S.money = 10000000;
  S.gameMax = 0;
  S.kikaku = null;
  S.log.length = 0;
  S.clock.day = 12;
  S.clock.hour = 0;
  S.staff = freshStaff();
  S.helpTalk = new Array(17).fill(0);
  S.zyanruNaiyoNextCheck = 0;
  S.zyanruEnabled = TABLES.zyanru.map((r) => r.TEnabled | 0);
  S.naiyoEnabled = TABLES.naiyo.map((r) => ((r.TEnabled | 0) === 2 ? 2 : 0));
  S.syainJobLevel = Array.from({ length: 9 }, () => [0, 0, 0, 0, 0, 0, 0, 0]);
  S.events.call.fill(0);
}

const row = (idx) => TABLES.syain.find((r) => r.idx === idx);
const bosyu = (idx) => TABLES.bosyu.find((r) => r.idx === idx);

// ---- A. 初期状態 ----
reset();
eq('事務所 Lv0', S.staff.office, 0);
eq('初期席数 5', STAFF.capacity(), 5);
eq('社長席 0', S.staff.desks[0], 0);
eq('初期職員 0', STAFF.devCount(), 0);
eq('初期給与 0', STAFF.salaryTotal(), 0);
eq('社長給与 0', row(0).TKyuryo, 0);
eq('roster 只有社長', STAFF.status().roster.length, 1);

// ---- B. 採用活動入口 ----
reset();
eq('経費 知り合い 500', bosyu(0).THiyou, 500);
eq('採用開始', STAFF.startRecruit(0), true);
eq('扣採用費', S.money, 9999500);
eq('カウントダウン 1 日', S.staff.recruit.remain, 1);
eq('活動中は再開始不可', STAFF.startRecruit(0), false);
eq('再開始で二重扣款なし', S.money, 9999500);

reset();
S.money = 499;
eq('採用費不足 false', STAFF.startRecruit(0), false);
eq('不足不扣款', S.money, 499);
eq('不足不建活動', S.staff.recruit, null);

reset();
eq('未解禁の専門学校 false', STAFF.startRecruit(3), false);
eq('未解禁不扣款', S.money, 10000000);
eq('ハリウッド false', STAFF.startRecruit(5), false);

// ---- B2. 採用方法の事務所レベル解锁（CallHikkosi: BosyuEnabled） ----
reset();
arr('Lv1 解锁表', STAFF.bosyuEnabled(0), [1, 1, 1, 0, 0, 0]);
arr('Lv2 解锁表', STAFF.bosyuEnabled(1), [1, 1, 1, 1, 1, 0]);
arr('Lv3 解锁表', STAFF.bosyuEnabled(2), [1, 1, 1, 1, 1, 1]);
eq('Lv1 専門学校 不可', STAFF.isBosyuEnabled(0, 3), false);
eq('Lv1 会社説明会 不可', STAFF.isBosyuEnabled(0, 4), false);
eq('Lv2 専門学校 可', STAFF.isBosyuEnabled(1, 3), true);
eq('Lv2 会社説明会 可', STAFF.isBosyuEnabled(1, 4), true);
eq('Lv2 ハリウッド 不可', STAFF.isBosyuEnabled(1, 5), false);
eq('Lv3 ハリウッド 可', STAFF.isBosyuEnabled(2, 5), true);
arr('status.bosyu 反映事務所', STAFF.status().bosyu, [1, 1, 1, 0, 0, 0]);

reset();
S.staff.office = 1;
eq('Lv2 専門学校 開始可', STAFF.startRecruit(3), true);
eq('Lv2 専門学校 扣費 8000', S.money, 10000000 - 8000);
eq('Lv2 専門学校 日数 3', S.staff.recruit.remain, 3);

reset();
S.staff.office = 1;
eq('Lv2 ハリウッド 仍不可', STAFF.startRecruit(5), false);
eq('Lv2 不扣費', S.money, 10000000);

reset();
S.staff.office = 2;
eq('Lv3 ハリウッド 開始可', STAFF.startRecruit(5), true);
eq('Lv3 ハリウッド 扣費 35000', S.money, 10000000 - 35000);

// ---- C. 候補生成（EventMode 3） ----
reset();
RNG.setSeed(777);
const expect0 = (function () { RNG.setSeed(777); return RNG.rndm(0, 2) + 2; })();
RNG.setSeed(777);
STAFF.startRecruit(0);
STAFF.tickDay();
eq('知り合い 候補数=Rndm(0,2)+2', S.staff.candidates.length, expect0);
ok('知り合い 候補数 2..3', expect0 >= 2 && expect0 <= 3);
// 阈值 0：BosyuP=0 必入，BosyuP=1 有 10% 概率（阈值+1）
ok('知り合い 全員 BosyuP<=1', S.staff.candidates.every((i) => (row(i).TBosyuP | 0) <= 1));
ok('知り合い 全員 一般職', S.staff.candidates.every((i) => (row(i).TSyurui | 0) === 0));
ok('知り合い 社長除外', S.staff.candidates.indexOf(0) < 0);
eq('候補に重複なし', new Set(S.staff.candidates).size, S.staff.candidates.length);
ok('候補数 <= 目標', S.staff.candidates.length <= expect0);

// 抽取顺序为随机不重复（不是模板下标升序）
let unsorted = 0;
for (let seed = 1; seed <= 20; seed++) {
  reset();
  RNG.setSeed(seed);
  const c = STAFF.generate(1);
  if (c.join(',') !== c.slice().sort((a, b) => a - b).join(',')) unsorted++;
}
ok('候補抽取顺序非固定升序', unsorted > 0);

reset();
RNG.setSeed(4242);
const expect1 = (function () { RNG.setSeed(4242); return RNG.rndm(0, 2) + 4; })();
RNG.setSeed(4242);
STAFF.startRecruit(1);
for (let i = 0; i < bosyu(1).TDay; i++) STAFF.tickDay();
eq('雑誌 候補数=Rndm(0,2)+4', S.staff.candidates.length, expect1);
ok('雑誌 候補数 4..5', expect1 >= 4 && expect1 <= 5);

reset();
RNG.setSeed(90210);
const expect2 = (function () { RNG.setSeed(90210); return RNG.rndm(0, 2) + 4; })();
RNG.setSeed(90210);
STAFF.startRecruit(2);
for (let i = 0; i < bosyu(2).TDay; i++) STAFF.tickDay();
eq('ネット 候補数=Rndm(0,2)+4', S.staff.candidates.length, expect2);
ok('ネット 候補 BosyuP 0..1', S.staff.candidates.every((i) => (row(i).TBosyuP | 0) <= 1));

// 事務所等级上限：Lv1（office 0）下 BosyuPoint>1 的候補被过滤
reset();
RNG.setSeed(5);
const lv1 = STAFF.generate(5);
ok('Lv1 候補 BosyuP<=1', lv1.length > 0 && lv1.every((i) => (row(i).TBosyuP | 0) <= 1));

reset();
S.staff.office = 2;
RNG.setSeed(5);
const high = STAFF.generate(5);
ok('Lv3 ハリウッド候補あり', high.length > 0);
ok('Lv3 候補 BosyuP<=5', high.every((i) => (row(i).TBosyuP | 0) <= 5));
ok('Lv3 候補 社長/一般職/未在籍', high.every((i) => i !== 0 && (row(i).TSyurui | 0) === 0));

// ---- C2. BosyuPoint 无下界：阈值以下全部可入选 ----
reset();
S.staff.office = 2;
RNG.setSeed(777);
const lowOk = STAFF.generate(5);
ok('高阈值也含 BosyuP=0 候補', lowOk.some((i) => (row(i).TBosyuP | 0) === 0));

// ---- C3. EventMode 3 特殊候補（EventCall[70..74] / SyainPointIndex[90..94]） ----
const sp = (p) => TABLES.syain.find((r) => (r.TPoint | 0) === p).idx;
eq('TPoint 90 对应候補行 61', sp(90), 61);
eq('TPoint 94 对应候補行 65', sp(94), 65);

reset();
S.staff.office = 2;
S.events.call[70] = 2;
S.events.call[71] = 2;
RNG.setSeed(1234);
const m3 = STAFF.generate(3);
ok('method3 追加 TPoint90', m3.indexOf(sp(90)) >= 0);
eq('method3 不追加 TPoint91', m3.indexOf(sp(91)), -1);

reset();
S.staff.office = 2;
S.events.call[70] = 1;   // 只有 ==2 才成立
RNG.setSeed(1234);
eq('EventCall==1 不追加特殊候補', STAFF.generate(3).indexOf(sp(90)), -1);

reset();
S.staff.office = 2;
S.events.call[70] = 2;
RNG.setSeed(1234);
eq('method2 不追加特殊候補', STAFF.generate(2).indexOf(sp(90)), -1);

reset();
S.staff.office = 2;
for (let i = 70; i <= 74; i++) S.events.call[i] = 2;
RNG.setSeed(1234);
const m5 = STAFF.generate(5);
eq('特殊候補 90..94 全追加且在末尾',
  m5.slice(-5).join(','), [90, 91, 92, 93, 94].map(sp).join(','));

reset();
S.staff.office = 2;
S.events.call[70] = 2;
RNG.setSeed(1234);
STAFF.generate(3);
S.money = 10000000;
eq('特殊候補 採用可', STAFF.hire(sp(90)), true);
S.events.call[70] = 2;
const afterHire = STAFF.generate(3);
eq('已採用特殊候補不再出现', afterHire.indexOf(sp(90)), -1);

// ---- D. 採用（契約金 + 席分配） ----
reset();
RNG.setSeed(31337);
STAFF.generate(1);
const target = S.staff.candidates[0];
const kr = row(target);
ok('候補 契約金>0', (kr.TKeiyaku | 0) > 0);
S.money = kr.TKeiyaku;
eq('採用成功', STAFF.hire(target), true);
eq('扣契約金', S.money, 0);
eq('席 1 着席', S.staff.desks[1], target);
eq('候補から除去', S.staff.candidates.indexOf(target), -1);
eq('職員数 1', STAFF.devCount(), 1);
eq('再採用不可', STAFF.hire(target), false);

reset();
RNG.setSeed(31337);
STAFF.generate(1);
const poor = S.staff.candidates[0];
S.money = row(poor).TKeiyaku - 1;
eq('契約金不足 false', STAFF.hire(poor), false);
eq('不足で席空きのまま', S.staff.desks[1], -1);
eq('不足で資金不変', S.money, row(poor).TKeiyaku - 1);

reset();
S.staff.desks = [0, 1, 2, 3, 4, -1, -1, -1, -1, -1, -1, -1];
S.staff.candidates = [5];
eq('満席で採用不可', STAFF.hire(5), false);
eq('満席で席不変', S.staff.desks[5], -1);

// ---- E. 事務所拡張 ----
reset();
S.money = 6000;
eq('拡張成功', STAFF.upgradeOffice(), true);
eq('拡張費 6000', S.money, 0);
eq('office=1', S.staff.office, 1);
eq('席数 7', STAFF.capacity(), 7);

reset();
S.staff.office = 1;
S.money = 24999;
eq('Lv2 拡張費不足', STAFF.upgradeOffice(), false);
eq('office 不変', S.staff.office, 1);
S.money = 25000;
eq('Lv2 拡張成功', STAFF.upgradeOffice(), true);
eq('office=2', S.staff.office, 2);
S.money = 10000000;
eq('Lv3 拡張不可', STAFF.upgradeOffice(), false);
eq('Lv3 資金不変', S.money, 10000000);

// ---- F. 年度末年俸イベント（HelpTalk[7]） ----
reset();
S.staff.desks = [0, 1, 2, -1, -1, -1, -1, -1, -1, -1, -1, -1];
eq('年俸合計 200+200', STAFF.salaryTotal(), 400);

reset();
S.staff.desks = [0, 1, 2, -1, -1, -1, -1, -1, -1, -1, -1, -1];
S.money = 100000;
S.clock.day = 58;
S.clock.hour = 138;
SIM.tick();
eq('3 月末前日は不払い', S.money, 100000);
eq('前日は状態不変', S.helpTalk[7], 0);

S.clock.day = 59;   // month1=3, day%4=3
S.clock.hour = 138;
SIM.tick();
eq('初年度は国負担で控除なし', S.money, 100000);
eq('初年度 HelpTalk[7]=1', S.helpTalk[7], 1);
eq('初年度は lastPaidDay 未更新', S.staff.lastPaidDay, -1);

// 翌年 1 月（month1=1, day%4=1）に資金繰り注意を一度だけ表示
S.clock.day = 49;
S.clock.hour = 0;
SIM.tick();
eq('年明け注意で HelpTalk[7]=3', S.helpTalk[7], 3);
S.clock.hour = 1;
SIM.tick();
eq('注意は一度だけ（状態据え置き）', S.helpTalk[7], 3);

// 翌年 3 月末に年俸一括控除
S.clock.day = 107;  // month1=3, day%4=3
S.clock.hour = 138;
SIM.tick();
eq('2 年目 3 月末に年俸一括', S.money, 99600);
eq('lastPaidDay=107', S.staff.lastPaidDay, 107);
eq('同日二重払いなし', STAFF.paySalary(), false);
eq('二重払い後も同額', S.money, 99600);

reset();
S.staff.desks = [0, 1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1];
S.money = 1000;
S.clock.day = 59;
S.clock.hour = 100;   // 不是当天最后一 tick
SIM.tick();
eq('非最终 tick 不払い', S.money, 1000);

// ---- G. 開発人数联动 ----
reset();
S.staff.desks = [0, 1, 2, 3, -1, -1, -1, -1, -1, -1, -1, -1];
eq('職員 3 名', STAFF.devCount(), 3);

const H = TABLES.pickable(TABLES.hard)[0].idx;
const Z = TABLES.pickable(TABLES.zyanru)[0].idx;
const N = TABLES.pickable(TABLES.naiyo)[0].idx;
const NN = TABLES.pickable(TABLES.naiyo)[0].TNinki | 0;

eq('開発開始', SIM.startProject({ hard: H, zyanru: Z, naiyo: N, housin: 0, naiyoNinkiNow: NN }), true);
eq('develop=職員数', S.kikaku.develop, 3);
eq('per(3)=15', SIM.per(3), 15);
SIM.tick();
eq('1 tick で +15', S.kikaku.sigotoNow, 16);

// ---- H. 已採用者在下次候補中不再出現 ----
reset();
RNG.setSeed(2024);
STAFF.generate(1);
const hired = S.staff.candidates[0];
S.money = 10000000;
STAFF.hire(hired);
S.staff.office = 1;
RNG.setSeed(2024);
const again = STAFF.generate(1);
eq('再生成に既採用者なし', again.indexOf(hired), -1);

// ---- I. 类型/内容解锁（ZyanruOK 0x1C5F20 / NaiyoOK 0x1AC700 / 研修 0x2361C9） ----
const named = (n) => TABLES.syain.find((r) => r.TName === n);

reset();
eq('初期 类型解禁 5', S.zyanruEnabled.filter((v) => v === 2).length, 5);
eq('初期 内容解禁 8', S.naiyoEnabled.filter((v) => v === 2).length, 8);
eq('类型数组长度 20', S.zyanruEnabled.length, 20);
eq('内容数组长度 81', S.naiyoEnabled.length, 81);
eq('enabledRows 类型 5', STAFF.enabledRows('zyanru').length, 5);
eq('enabledRows 内容 8', STAFF.enabledRows('naiyo').length, 8);
eq('isEnabled 已解禁', STAFF.isEnabled('zyanru', 2), true);
eq('isEnabled 未解禁', STAFF.isEnabled('zyanru', 0), false);

// JobPoint==0 且 JobLevel==0 は無条件で解禁
reset();
S.zyanruEnabled[4] = 1;   // アドベンチャー（0/0）
const g0 = STAFF.zyanruOK();
eq('0/0 无职员也解禁', S.zyanruEnabled[4], 2);
ok('返回解禁名单', g0.indexOf('ｱﾄﾞﾍﾞﾝﾁｬｰ') >= 0);

// 職員の全職種 JobLevel 最大値で判定（現職種に限らない）
reset();
S.zyanruEnabled[0] = 1;   // RPG: JobPoint 1 / JobLevel 5
S.zyanruEnabled[1] = 1;   // シミュ: JobPoint 0 / JobLevel 4
eq('无职员未解禁', STAFF.zyanruOK().length, 0);
eq('RPG 仍锁定', S.zyanruEnabled[0], 1);

const oda = named('桂こじろう');   // 職種3、JobLevel[1]=5 / JobLevel[3]=3
S.staff.desks[1] = oda.idx;
STAFF.humanAt(1);
const g1 = STAFF.zyanruOK();
eq('RPG 解禁（非现职种等级）', S.zyanruEnabled[0], 2);
eq('アクション 解禁（Lv3）', S.zyanruEnabled[3], 2);
eq('シューティング 解禁（Lv3）', S.zyanruEnabled[5], 2);
eq('レース 解禁（Lv3）', S.zyanruEnabled[7], 2);
eq('シミュ 未解禁（JobPoint 0 无等级）', S.zyanruEnabled[1], 1);
eq('解禁数 4', g1.length, 4);
ok('RPG 在返回名单', g1.indexOf('RPG') >= 0);

// 受注納品フラグ → SIM.tick 消费并解禁
reset();
S.zyanruEnabled[0] = 1;
S.staff.desks[1] = oda.idx;
STAFF.humanAt(1);
S.zyanruNaiyoNextCheck = 1;
SIM.tick();
eq('tick 消费标记', S.zyanruNaiyoNextCheck, 0);
eq('tick 触发类型解禁', S.zyanruEnabled[0], 2);
SIM.tick();
eq('重复 tick 无副作用', S.zyanruEnabled[0], 2);

// JobPoint==0 / JobLevel>0 用 JobLevel[0]
reset();
S.zyanruEnabled[1] = 1;   // シミュレーション（0/4）
const bille = named('ビルゲイ子');
S.staff.desks[1] = bille.idx;
const hb = STAFF.humanAt(1);
hb.jobType = 0;
hb.jobLevel = [4, 0, 0, 0, 0, 0, 0, 0];
eq('JobPoint0 用 maxLv[0]', STAFF.zyanruOK().length, 1);
eq('シミュ 解禁', S.zyanruEnabled[1], 2);

// 研修：将棋（Para 0/0/2）需要 散歩（TPoint 0）+ 職種0 + Lv>=2
reset();
S.staff.desks[1] = bille.idx;
const hp = STAFF.humanAt(1);
hp.tairyoku = 100;
const E0 = TABLES.edu.find((r) => r.TPoint === 0).idx;   // 散歩
eq('将棋 初期锁定', S.naiyoEnabled[51], 0);
eq('研修成功', STAFF.educate(1, E0), true);
eq('将棋 解禁（1→2）', S.naiyoEnabled[51], 2);
eq('電車 未解禁（職種違い）', S.naiyoEnabled[12], 0);
eq('コンビニ 未解禁（Lv不足）', S.naiyoEnabled[17], 0);
eq('研修費扣款 300', S.money, 10000000 - 300);

// Lv 不足：将棋需要 Lv2，Lv1 不解禁
reset();
S.staff.desks[1] = bille.idx;
const hl = STAFF.humanAt(1);
hl.tairyoku = 100;
hl.jobLevel[0] = 1;
STAFF.educate(1, E0);
eq('Lv 不足不解禁将棋', S.naiyoEnabled[51], 0);

// 课程不同（読書 TPoint 1）不会解禁将棋
reset();
S.staff.desks[1] = bille.idx;
const hw = STAFF.humanAt(1);
hw.tairyoku = 100;
const E1 = TABLES.edu.find((r) => r.TPoint === 1).idx;   // 読書
STAFF.educate(1, E1);
eq('不同课程不解禁将棋', S.naiyoEnabled[51], 0);
eq('未解禁内容总数仍 8', S.naiyoEnabled.filter((v) => v === 2).length, 8);

// NaiyoOK：待確認 1 → 2
reset();
S.naiyoEnabled[0] = 1;
STAFF.naiyoOK();
eq('NaiyoOK 1→2', S.naiyoEnabled[0], 2);

// ---- 汇总 ----
console.log('社員/給与 验收: ' + pass + ' passed, ' + fail + ' failed');
if (fail) {
  fails.forEach((f) => console.log('  FAIL ' + f));
  process.exit(1);
}
