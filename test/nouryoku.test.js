/* #26 社員個人属性 / HumanBall Para 成長 规则级验收：
 * GetParaPower、CallNouryoku、着地 tier、着地補正、CallBallEnd 加算、疲労与開発プロセス。
 * 运行：node test/nouryoku.test.js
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

const { S, TABLES, STAFF, RNG, SIM } = ctx;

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

function freshStaff(desks) {
  S.staff = {
    office: 0,
    desks: desks || [0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
    recruit: null,
    candidates: [],
    humans: [],
    rngS: 0
  };
}

// ---- A. makeHuman：AddSyain → 個人レコード ----
const ROW = TABLES.syain.find((r) => r.TName === '加藤三木助');
ok('テンプレ存在', !!ROW);
const h = STAFF.makeHuman(ROW.idx);
eq('speed=TSpeed', h.speed, ROW.TSpeed | 0);
eq('taikyuMax=TTaikyu', h.taikyuMax, ROW.TTaikyu | 0);
eq('tairyoku 初期=体力上限', h.tairyoku, ROW.TTaikyu | 0);
arr('para=TPara0..3', h.para, [ROW.TPara0 | 0, ROW.TPara1 | 0, ROW.TPara2 | 0, ROW.TPara3 | 0]);
eq('jobType', h.jobType, ROW.TJobType | 0);
eq('jobMuchP', h.jobMuchP, ROW.TJobMuchP | 0);
eq('kyuryo=TKyuryo', h.kyuryo, ROW.TKyuryo | 0);
eq('devProcess 0', h.devProcess, 0);
arr('jobLevel 8 项', h.jobLevel, [0, 1, 2, 3, 4, 5, 6, 7].map((i) => ROW['TJobLebel' + i] | 0));

// ---- B. GetParaPower：trunc(para*TPer/100)，钳 1..999 ----
const JT = TABLES.jobType.find((r) => r.idx === (h.jobType | 0)) || TABLES.jobType[0];
for (let i = 0; i < 4; i++) {
  const per = JT['TPer' + i] | 0;
  let want = Math.trunc((h.para[i] | 0) * per / 100);
  if (want < 1) want = 1;
  eq('paraPower(' + i + ')', STAFF.paraPower(h, i), want);
}
const low = STAFF.makeHuman(ROW.idx);
low.para = [0, 0, 0, 0];
eq('paraPower 下限 1', STAFF.paraPower(low, 0), 1);
low.para = [9999, 0, 0, 0];
eq('paraPower 上限 999', STAFF.paraPower(low, 0), 999);

// ---- B2. やる気補正：MuchP == JobTypePoint のとき MuchP 別に加算 ----
function mk(jobType, jobMuchP, para) {
  return { jobType, jobMuchP, para: para.slice(), eduPara: [0, 0, 0, 0] };
}
const per = (jt, i) => TABLES.jobType[jt]['TPer' + i] | 0;
// 不一致（Coder TPoint0 / MuchP1）→ 補正なし
const noM = mk(0, 1, [10, 10, 10, 10]);
eq('MuchP≠TPoint 補正なし p0', STAFF.paraPower(noM, 0), Math.trunc(10 * per(0, 0) / 100));
// MuchP1（Writer TPoint1）：temp[0]=trunc(P0*20/100)
const m1 = mk(1, 1, [10, 10, 10, 10]);
eq('MuchP1 temp0', STAFF.paraPower(m1, 0), Math.trunc(10 * per(1, 0) / 100) + 2);
eq('MuchP1 他項は素通し', STAFF.paraPower(m1, 1), Math.trunc(10 * per(1, 1) / 100));
// MuchP5：temp[2]=trunc(P3*30/100)
const m5 = mk(5, 5, [100, 100, 100, 100]);
eq('MuchP5 temp2=P3*30%', STAFF.paraPower(m5, 2), Math.trunc(100 * per(5, 2) / 100) + 30);
// MuchP6：temp[0],temp[1]=P*20%
const m6 = mk(6, 6, [100, 50, 100, 100]);
eq('MuchP6 temp0', STAFF.paraPower(m6, 0), Math.trunc(100 * per(6, 0) / 100) + 20);
eq('MuchP6 temp1', STAFF.paraPower(m6, 1), Math.trunc(50 * per(6, 1) / 100) + 10);
eq('MuchP6 temp2 无', STAFF.paraPower(m6, 2), Math.trunc(100 * per(6, 2) / 100));
// MuchP7：全項 P*10%
const m7 = mk(7, 7, [10, 20, 30, 40]);
for (let i = 0; i < 4; i++) {
  eq('MuchP7 temp' + i, STAFF.paraPower(m7, i),
    Math.trunc([10, 20, 30, 40][i] * per(7, i) / 100) + Math.trunc([10, 20, 30, 40][i] * 10 / 100));
}
// MuchP8/9：temp[0]=P0*30% / *50%（TPoint 仅 0..7，实际不可触发但保留分支）
eq('MuchP8 不触发（TPoint 无 8）', STAFF.paraPower(mk(0, 8, [100, 0, 0, 0]), 0), 120);
// 上限钳制仍作用于含补正合计
const hi = mk(7, 7, [9999, 0, 0, 0]);
eq('やる気補正込みで 999 钳', STAFF.paraPower(hi, 0), 999);


// ---- C. CallNouryoku：P0/P1/P2/P3 的 80/20 合成 ----
function nv(mode) {
  const p = [0, 1, 2, 3].map((i) => STAFF.paraPower(h, i));
  if (mode === 0) return Math.trunc(p[0] * 80 / 200) + Math.trunc(p[1] * 20 / 200);
  if (mode === 1) return Math.trunc(p[0] * 20 / 200) + Math.trunc(p[1] * 80 / 200);
  if (mode === 2) return Math.trunc(p[0] * 20 / 200) + Math.trunc(p[2] * 80 / 200);
  return Math.trunc(p[0] * 20 / 200) + Math.trunc(p[3] * 80 / 200);
}
eq('nouryoku mode0', STAFF.nouryoku(h, 0), nv(0));
eq('nouryoku mode1', STAFF.nouryoku(h, 1), nv(1));
eq('nouryoku mode2', STAFF.nouryoku(h, 2), nv(2));
eq('nouryoku mode3', STAFF.nouryoku(h, 3), nv(3));
eq('nouryoku 越界 mode=4 归 0', STAFF.nouryoku(h, 4), 0);

// ---- D. 着地 tier：cc/roll → {n,mode} ----
const r0 = () => 0;   // 固定 0
function tier(cc, roll, stub) { return STAFF.ballTier(cc, roll, stub || r0); }
const t1 = tier(10, 10); eq('cc≤15 roll≤20 → 2', t1.n, 2); eq('…mode0', t1.mode, 0);
const t2 = tier(10, 30); eq('cc≤15 roll>20 → 1', t2.n, 1);
const t3 = tier(20, 30); eq('16..25 roll≤50 → 1', t3.n, 1);
const t4 = tier(20, 60); eq('16..25 roll≤93 → 2', t4.n, 2); eq('…mode1', t4.mode, 1);
const t5 = tier(20, 95); eq('16..25 roll>93 → 0', t5.n, 0); eq('…mode2', t5.mode, 2);
const t6 = tier(50, 10); eq('26..70 roll≤20 → 1+Rndm(0,2)', t6.n, 1);
const t7 = tier(50, 50, () => 1); eq('26..70 roll≤85 → 2+Rndm(0, (45)/8+1)', t7.n, 3);
const t8 = tier(50, 90); eq('26..70 roll>85 → 0', t8.n, 0);
const t9 = tier(100, 10); eq('>70 roll≤20 → 1+Rndm(0,3)', t9.n, 1);
const t10 = tier(100, 50, () => 1); eq('>70 roll≤80 → 5+Rndm(0, (30)/10+1)', t10.n, 6);
const t11 = tier(100, 90); eq('>70 roll>80 → 0', t11.n, 0); eq('…mode2', t11.mode, 2);

// ---- E. 着地補正 refineNumber：n≤2 → cc2+30，roll 逐段 +1，上限 50 ----
// h 的 nouryoku(h,0)；用 stub roll 固定 0 时所有阈值命中 → +6
const cc0 = STAFF.nouryoku(h, 0);
const cc2a = cc0 + 30; // n=1 ≤2
const wantAll = 1 + (0 < Math.trunc(cc2a / 5) + 5 ? 1 : 0)
  + (0 < Math.trunc((cc2a - 20) * 6 / 25) + 10 ? 1 : 0)
  + (0 < Math.trunc((cc2a - 45) * 7 / 55) + 16 ? 1 : 0)
  + (0 < Math.trunc((cc2a - 100) * 6 / 50) + 23 ? 1 : 0)
  + (0 < Math.trunc((cc2a - 150) * 10 / 80) + 29 ? 1 : 0)
  + (0 < 40 ? 1 : 0);
eq('refine roll=0 全命中', STAFF.refineNumber(h, 0, 1, () => 0), wantAll);
eq('refine roll=99 全落空', STAFF.refineNumber(h, 0, 1, () => 99), 1);
eq('refine 上限 50', STAFF.refineNumber(h, 0, 49, () => 0), 50);

// ---- F. CallBallEnd 加算：0..4 加算/999 钳、5 减 para[4]、6 研究データ ----
S.kaishaData = 0;
let K = { mode: 0, para: [0, 0, 0, 0, 0, 0, 0] };
STAFF.applyBall(K, 0, 5); eq('para[0]+=5', K.para[0], 5);
STAFF.applyBall(K, 3, 7); eq('para[3]+=7', K.para[3], 7);
K.para[1] = 998; STAFF.applyBall(K, 1, 5); eq('999 钳', K.para[1], 999);
STAFF.applyBall(K, 4, 3); eq('index4 → para[4]', K.para[4], 3);
K.para[4] = 2; STAFF.applyBall(K, 5, 9); eq('index5 → para[4] 减且钳 0', K.para[4], 0);
K.para[2] = 10; STAFF.applyBall(K, 6, 99);
eq('index6 不加 para', K.para[2], 10);
eq('index6 → 研究データ +99', S.kaishaData, 99);
S.kaishaData = 900; STAFF.applyBall(K, 6, 200); eq('研究データ 999 钳', S.kaishaData, 999);
const K2 = { mode: 0, para: [0, 0, 0, 0, 0, 0, 0] };
STAFF.applyBall(K2, 0, 0); eq('n=0 不写', K2.para[0], 0);
STAFF.applyBall({ mode: 0 }, 0, 5); // 无 para 不崩

// ---- G. devBalls：速度→開発プロセス→着地球，成长钳 999 ----
freshStaff([0, ROW.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
S.kaishaData = 999;   // 企画力 < 研究データ → 研究球分支不触发
const H = STAFF.humanAt(1);
H.speed = 2000;       // 每次 devBalls 都生成一颗球
H.tairyoku = 100;
H.para = [20, 20, 20, 20];
const KK = { mode: 0, para: [0, 0, 0, 0, 0, 0, 0] };
for (let i = 0; i < 60; i++) STAFF.devBalls(KK);
const sum = KK.para.reduce((a, b) => a + b, 0);
ok('devBalls 产生成长', sum > 0);
ok('各 para ≤ 999', KK.para.every((v) => v >= 0 && v <= 999));
ok('devProcess 有余数 <1000', H.devProcess < 1000);
ok('体力非负', H.tairyoku >= 0);

// ---- G2. 研究データ球：企画力 > 研究データ で 10% 分支，index 6 加研究データ ----
freshStaff([0, ROW.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
S.kaishaData = 0;
const HR = STAFF.humanAt(1);
HR.speed = 2000; HR.tairyoku = 100; HR.para = [40, 40, 40, 40];
const KR = { mode: 0, housin: 0, para: [0, 0, 0, 0, 0, 0, 0] };
for (let i = 0; i < 200; i++) STAFF.devBalls(KR);
ok('研究データ增长', (S.kaishaData | 0) > 0);
ok('研究データ ≤ 999', (S.kaishaData | 0) <= 999);

freshStaff([0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
STAFF.devBalls({ mode: 0, para: [0, 0, 0, 0, 0, 0, 0] }); // 空席安全
STAFF.devBalls({ mode: 0 }); // 无 para 安全
ok('空席/无 para 不崩', true);

// ---- H. 空席・社員交代でレコード再生成 ----
freshStaff([0, ROW.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
const hA = STAFF.humanAt(1);
hA.devProcess = 500;
const hB = STAFF.humanAt(1);
eq('同席同人 同一记录', hA, hB);
S.staff.desks[1] = -1;
eq('空席 → null', STAFF.humanAt(1), null);
S.staff.desks[1] = ROW.idx;
const hC = STAFF.humanAt(1);
eq('再就职 → 状态重置', hC.devProcess, 0);

// ---- I. devCount / per 未受影响 ----
freshStaff([0, ROW.idx, ROW.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
eq('devCount=2', STAFF.devCount(), 2);

// ---- J. 研修（ModeForm 0x13）----
const EDU = (idx) => TABLES.edu.find((r) => r.idx === idx);
const JT0 = TABLES.jobType.find((r) => r.idx === 0) || TABLES.jobType[0];

function eduStaff(office) {
  S.money = 10000;
  S.events.call.fill(0);
  S.staff = {
    office: office | 0,
    desks: [0, ROW.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1],
    recruit: null, candidates: [], humans: [], rngS: 0
  };
  const eh = STAFF.humanAt(1);
  eh.tairyoku = 100;
  eh.eduPara = [0, 0, 0, 0];
  eh.superMax = 0;
  return eh;
}
// 期待値：paraValue(plus) − paraValue(0)（MuchP=0 は補正なし）
function pvOf(eh, i, plus) {
  let v = (eh.eduPara[i] | 0) +
    Math.trunc(((eh.para[i] | 0) + plus) * (JT0['TPer' + i] | 0) / 100);
  if (v < 1) v = 1;
  if (v > 999) v = 999;
  return v;
}
function deltasOf(eh, gains) {
  return [0, 1, 2, 3].map((i) => pvOf(eh, i, gains[i]) - pvOf(eh, i, 0));
}
function withRolls(rolls, fn) {
  const orig = RNG.rndm;
  let n = 0;
  RNG.rndm = () => rolls[n++];
  try { return fn(); } finally { RNG.rndm = orig; }
}

// J1 门禁：EduOffice > KaishaOffice / 空席 / 不正 ID
let eh = eduStaff(0);
eq('Lv0 で Lv1 研修は不可', STAFF.educate(1, 5), false);
eq('不可時 資金不変', S.money, 10000);
eq('不可時 EventCall 不増', S.events.call[18], 0);
eq('空席は不可', STAFF.educate(2, 0), false);
eq('不正 ID は不可', STAFF.educate(1, 99), false);

// J2 資金・体力门禁（支付前）
eh = eduStaff(0);
S.money = 299;
eq('研修費不足 false', STAFF.educate(1, 0), false);
eq('不足で不扣款', S.money, 299);
eh.tairyoku = 20;
S.money = 10000;
eq('体力 20 では不可', STAFF.educate(1, 0), false);
eq('体力不足で不扣款', S.money, 10000);

// J3 通常成長（散歩：TPlus 0/3/3/0，TPlus4=20）
eh = eduStaff(0);
const bJ3 = eh.eduPara.slice();
const gJ3 = [0, 3, 3, 0];
const dJ3 = deltasOf(eh, gJ3);
withRolls([50, 9], () => STAFF.educate(1, 0));
eq('散歩 費用 −300', S.money, 9700);
eq('散歩 EventCall[18]=1', S.events.call[18], 1);
eq('散歩 体力 −20', eh.tairyoku, 80);
for (let i = 0; i < 4; i++) eq('散歩 eduPara[' + i + ']', eh.eduPara[i], bJ3[i] + dJ3[i]);

// J4 PMax cap：eduPara[1] 已经 30（TPMax1=30）→ 该方向不再成长
eh = eduStaff(0);
eh.eduPara[1] = 30;
const gJ4 = [0, 0, 3, 0];
const dJ4 = deltasOf(eh, gJ4);
withRolls([50, 9], () => STAFF.educate(1, 0));
for (let i = 0; i < 4; i++) eq('PMax eduPara[' + i + ']', eh.eduPara[i], (i === 1 ? 30 : 0) + dJ4[i]);

// J5 パチンコ（EduOffice=1）：hit(roll≤30) → gain = -3×EduPlus = +6，外れは 0
eh = eduStaff(1);
const dJ5 = deltasOf(eh, [6, 6, 6, 6]);
withRolls([0, 0], () => STAFF.educate(1, 8));
eq('パチンコ 費用 −800', S.money, 9200);
eq('パチンコ 体力 −50', eh.tairyoku, 50);
for (let i = 0; i < 4; i++) eq('パチンコ eduPara[' + i + ']', eh.eduPara[i], dJ5[i]);
eh = eduStaff(1);
withRolls([31, 0], () => STAFF.educate(1, 8));
arr('パチンコ外れ 成長なし', eh.eduPara, [0, 0, 0, 0]);
eq('パチンコ外れでも体力 −50', eh.tairyoku, 50);

// J6 超成長：TSuperRnd 命中 + SyainSuperMax>0 → 3 倍・PMax 無視・stock −1
eh = eduStaff(0);
eh.superMax = 2;
const dJ6 = deltasOf(eh, [0, 9, 9, 0]);
withRolls([50, 0], () => STAFF.educate(1, 0));   // sr=10 → 0
eq('超成長 stock 2→1', eh.superMax, 1);
for (let i = 0; i < 4; i++) eq('超成長 eduPara[' + i + ']', eh.eduPara[i], dJ6[i]);

// J7 3 回目は強制超成長（EventCall[0x12]==3）
eh = eduStaff(0);
eh.superMax = 1;
S.events.call[18] = 2;
const dJ7 = deltasOf(eh, [0, 9, 9, 0]);
withRolls([50, 9], () => STAFF.educate(1, 0));   // 9≠0 だが 3 回目
eq('3 回目 EventCall=3', S.events.call[18], 3);
eq('3 回目 stock 消費', eh.superMax, 0);
for (let i = 0; i < 4; i++) eq('3 回目 eduPara[' + i + ']', eh.eduPara[i], dJ7[i]);

// J8 stock 0：超成長抽選に当たっても通常成長
eh = eduStaff(0);
const dJ8 = deltasOf(eh, [0, 3, 3, 0]);
withRolls([50, 0], () => STAFF.educate(1, 0));
eq('stock 0 超成長なし', eh.superMax, 0);
for (let i = 0; i < 4; i++) eq('stock0 eduPara[' + i + ']', eh.eduPara[i], dJ8[i]);

// J9 Lv1 行（音楽ライブ）：office=1 で可、体力 25−30 → 0 钳
eh = eduStaff(1);
eh.tairyoku = 25;
withRolls([50, 9], () => STAFF.educate(1, 5));
eq('音楽ライブ 費用 −1600', S.money, 8400);
eq('体力 0 钳', eh.tairyoku, 0);

// J10 eduRows：EduOffice <= KaishaOffice
S.staff.office = 0;
eq('Lv0 研修行 5', STAFF.eduRows().length, 5);
S.staff.office = 2;
eq('Lv2 研修行 15', STAFF.eduRows().length, 15);
ok('Lv2 TEnabled≥3 を含まない', STAFF.eduRows().every((r) => (r.TEnabled | 0) <= 2));

// J11 反復超成長でも 999 钳・費用 1 回ごと
eh = eduStaff(0);
eh.superMax = 100;
S.money = 1000000;
for (let n = 0; n < 50; n++) {
  eh.tairyoku = 100;
  withRolls([50, 0], () => STAFF.educate(1, 0));
}
ok('反復後 eduPara ≤ 999', eh.eduPara.every((v) => v >= 0 && v <= 999));
eq('反復費用 50×300', S.money, 1000000 - 15000);

// ---- K. KikakuEventTime[9] 強制球種 ----
function ballRun(ev9) {
  freshStaff([0, ROW.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
  const hb = STAFF.humanAt(1);
  hb.speed = 2000;
  hb.tairyoku = 1000;
  hb.para = [0, 0, 0, 0];
  S.kaishaData = 500;   // 企画力 < 研究データ → 10% 研究球分支は不発
  const kb = { mode: 0, para: [0, 0, 0, 0, 0, 0, 0], eventTime: new Array(20).fill(0) };
  kb.eventTime[9] = ev9;
  for (let i = 0; i < 400; i++) STAFF.devBalls(kb);
  return S.kaishaData | 0;
}
eq('eventTime[9]<0 強制球なし', ballRun(-1), 500);
ok('eventTime[9]=6 で研究データ増', ballRun(6) > 500);
ok('研究データ ≤ 999', ballRun(6) <= 999);
freshStaff([0, ROW.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
STAFF.devBalls({ mode: 0, para: [0, 0, 0, 0, 0, 0, 0] }); // eventTime なしでも安全

// K2 新規企画の初期 KikakuEventTime
const HP = TABLES.pickable(TABLES.hard)[0].idx;
const ZP = TABLES.pickable(TABLES.zyanru)[0].idx;
const NP = TABLES.pickable(TABLES.naiyo)[0].idx;
S.money = 10000000;
S.kikaku = null;
eq('開発開始', SIM.startProject({
  hard: HP, zyanru: ZP, naiyo: NP, housin: 0,
  naiyoNinkiNow: TABLES.naiyo.find((r) => r.idx === NP).TNinki | 0
}), true);
eq('eventTime 20 項', S.kikaku.eventTime.length, 20);
eq('eventTime[9] 初期 -1', S.kikaku.eventTime[9], -1);

// ---- L. 昇進（ModeForm 0x1B）----
function promoStaff(name) {
  const r = TABLES.syain.find((x) => x.TName === name);
  freshStaff([0, r.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
  S.kaishaData = 999;
  return STAFF.humanAt(1);
}
function jtRow(pt) {
  return TABLES.jobType.find((r) => (r.TPoint | 0) === pt);
}

// L1 JobLevelPoint：AddJobLevel は site 昇順 4 行ずつ（JSON 行順ではない）
const JLP = STAFF.jobLevelPoint();
eq('JLP 8 组', JLP.length, 8);
arr('JLP g0 lv1', JLP[0][0], [8, 0, 3, 0]);
arr('JLP g0 lv4', JLP[0][3], [12, 4, 3, 4]);
arr('JLP g1 lv2', JLP[1][1], [0, 10, 3, 6]);
arr('JLP g3 lv4', JLP[3][3], [6, 3, 5, 14]);
arr('JLP g5 lv4', JLP[5][3], [14, 15, 12, 18]);
arr('JLP g7 lv4', JLP[7][3], [40, 30, 30, 30]);

// L2 費用 = JobTypeLevel[jobType][level]（職種ごとに異なる）
eq('職種0 Lv1 費用', STAFF.promoCost({ jobType: 0, jobLevel: [1, 0, 0, 0, 0, 0, 0, 0] }), jtRow(0).TLevel1 | 0);
eq('職種0 Lv4 費用', STAFF.promoCost({ jobType: 0, jobLevel: [4, 0, 0, 0, 0, 0, 0, 0] }), jtRow(0).TLevel4 | 0);
eq('職種1 Lv3 費用', STAFF.promoCost({ jobType: 1, jobLevel: [0, 3, 0, 0, 0, 0, 0, 0] }), jtRow(1).TLevel3 | 0);
eq('職種2 Lv2 費用', STAFF.promoCost({ jobType: 2, jobLevel: [0, 0, 2, 0, 0, 0, 0, 0] }), jtRow(2).TLevel2 | 0);
eq('職種3 Lv1 費用', STAFF.promoCost({ jobType: 3, jobLevel: [0, 0, 0, 1, 0, 0, 0, 0] }), jtRow(3).TLevel1 | 0);
eq('職種4 Lv2 費用', STAFF.promoCost({ jobType: 4, jobLevel: [0, 0, 0, 0, 2, 0, 0, 0] }), jtRow(4).TLevel2 | 0);
eq('職種5 Lv1 費用', STAFF.promoCost({ jobType: 5, jobLevel: [0, 0, 0, 0, 0, 1, 0, 0] }), jtRow(5).TLevel1 | 0);
eq('職種6 Lv1 費用', STAFF.promoCost({ jobType: 6, jobLevel: [0, 0, 0, 0, 0, 0, 1, 0] }), jtRow(6).TLevel1 | 0);
eq('職種7 Lv1 費用', STAFF.promoCost({ jobType: 7, jobLevel: [0, 0, 0, 0, 0, 0, 0, 1] }), jtRow(7).TLevel1 | 0);
arr('職種7 Lv1 gain', STAFF.promoGain({ jobType: 7, jobLevel: [0, 0, 0, 0, 0, 0, 0, 1] }), [1, 1, 1, 1]);

// L3 成功：研究データ −費用、para += JobLevelPoint、JobLevel+1、月給 ×1.2
let ph = promoStaff('ビルゲイ子');          // 職種0 Lv2 / 月給 300
const bParaL3 = ph.para.slice();
const bLvL3 = STAFF.jobLevelOf(ph);
eq('Lv2 費用 25', STAFF.promoCost(ph), 25);
arr('Lv2 gain', STAFF.promoGain(ph), [9, 3, 0, 0]);
eq('昇進成功', STAFF.promote(1), true);
eq('研究データ 999→974', S.kaishaData | 0, 974);
arr('para += gain', ph.para, [bParaL3[0] + 9, bParaL3[1] + 3, bParaL3[2], bParaL3[3]]);
eq('JobLevel +1', STAFF.jobLevelOf(ph), bLvL3 + 1);
eq('月給 300→360', ph.kyuryo, 360);
eq('salaryTotal 反映', STAFF.salaryTotal(), 360);

// L4 研究データ不足：全項目不変
ph = promoStaff('鳥谷あきを');              // 職種1 Lv3 / 費用 30
S.kaishaData = 29;
const bParaL4 = ph.para.slice();
const bLvL4 = STAFF.jobLevelOf(ph);
const bKyL4 = ph.kyuryo;
eq('データ不足 false', STAFF.promote(1), false);
eq('不足でデータ不変', S.kaishaData | 0, 29);
arr('不足で para 不変', ph.para, bParaL4);
eq('不足でレベル不変', STAFF.jobLevelOf(ph), bLvL4);
eq('不足で月給不変', ph.kyuryo, bKyL4);

// L5 レベル 0：対象外（原版は −1 索引で範囲外になるため拒否）
ph = promoStaff('井上こうぞう');            // 職種1 Lv0
eq('Lv0 cost null', STAFF.promoCost(ph), null);
eq('Lv0 promote false', STAFF.promote(1), false);
eq('Lv0 データ不変', S.kaishaData | 0, 999);

// L6 レベル 5：上限
ph = promoStaff('ミスターＸ');              // 職種0 Lv5
eq('Lv5 cost null', STAFF.promoCost(ph), null);
eq('Lv5 promote false', STAFF.promote(1), false);
eq('Lv5 データ不変', S.kaishaData | 0, 999);

// L7 Lv4→5 は可、以降は上限で拒否
ph = promoStaff('梶山奈保');                // 職種5 Lv4 / 月給 850
eq('Lv4 費用 108', STAFF.promoCost(ph), jtRow(5).TLevel4 | 0);
arr('Lv4 gain', STAFF.promoGain(ph), [14, 15, 12, 18]);
eq('Lv4→5 成功', STAFF.promote(1), true);
eq('Lv5 化', STAFF.jobLevelOf(ph), 5);
eq('Lv5 後 false', STAFF.promote(1), false);
eq('Lv4 費用 108 消費', S.kaishaData | 0, 891);
eq('月給 850→1020', ph.kyuryo, 1020);

// L8 原版准拠：para は clamp せず加算、月給 0 は ×1.2 でも 0
ph = promoStaff('石橋はしお');              // 職種1 Lv1 / 月給 0
ph.para = [999, 990, 0, 0];
eq('Lv1 費用 15', STAFF.promoCost(ph), jtRow(1).TLevel1 | 0);
arr('Lv1 gain', STAFF.promoGain(ph), [0, 12, 0, 5]);
STAFF.promote(1);
arr('para 非 clamp', ph.para, [999, 1002, 0, 5]);
eq('月給 0 のまま', ph.kyuryo, 0);

// L9 旧セーブ補正：kyuryo 欠落時は TKyuryo で補完
freshStaff([0, ROW.idx, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1]);
S.staff.humans[1] = {
  syain: ROW.idx, speed: 1, para: [0, 0, 0, 0], eduPara: [0, 0, 0, 0],
  superMax: 0, jobType: 0, jobMuchP: 0, jobLevel: [0, 0, 0, 0, 0, 0, 0, 0],
  devProcess: 0, yoyakuHonou: 0
};
eq('旧セーブ kyuryo 補完', STAFF.humanAt(1).kyuryo, ROW.TKyuryo | 0);

// L10 SyainJobLevel[9][8] 镜像：採用/昇進/離席
ph = promoStaff('ビルゲイ子');
arr('採用时镜像 = jobLevel', S.syainJobLevel[1], ph.jobLevel.slice());
S.kaishaData = 999;
STAFF.promote(1);
eq('昇進后镜像等级 3', S.syainJobLevel[1][0], 3);
arr('昇進后整行镜像', S.syainJobLevel[1], ph.jobLevel.slice());
arr('其他席保持 0', S.syainJobLevel[2], [0, 0, 0, 0, 0, 0, 0, 0]);
S.staff.desks[1] = -1;
STAFF.humanAt(1);
arr('离席镜像清零', S.syainJobLevel[1], [0, 0, 0, 0, 0, 0, 0, 0]);

console.log('社員属性/HumanBall/昇進 验收: ' + pass + ' passed, ' + fail + ' failed');
if (fail) {
  fails.forEach((f) => console.log('  FAIL ' + f));
  process.exit(1);
}
