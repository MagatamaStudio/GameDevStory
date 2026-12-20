/* KikakuUpPara 方向性アップ的规则级验收（remake_spec §10）
 * 运行：node test/upgrade.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON };
ctx.window = ctx;
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/sales.js', 'js/upgrade.js', 'js/sim.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, UPGRADE, SIM } = ctx;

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
  S.up = null;
  S.kikaku = null;
  S.money = 100000000;
  S.games = [];
  S.clock.day = 12;
  S.clock.hour = 0;
  S.log.length = 0;
}

function kikaku() {
  return { para: [0, 0, 0, 0, 0, 0, 0] };
}

// 跑完一次会话，返回轨迹（spawn 用 upTime 递减时刻记录，避免同 tick 落地抵消）
function run(para, point, success, k) {
  const target = k || kikaku();
  S.kikaku = target;
  UPGRADE.start({ para, point, success });
  const u = S.up;
  const decrements = [];
  let prevUp = u.upTime;
  while (!u.done && u.tick < 300) {
    UPGRADE.frame();
    if (u.upTime !== prevUp) { decrements.push(u.tick); prevUp = u.upTime; }
  }
  return { u, k: target, decrements };
}

// ---- 1. 映射 ----
reset();
S.kikaku = kikaku();
UPGRADE.start({ para: 3, point: 0 });
eq('upPara 0..3 直接作为下标', S.up.para, 3);
UPGRADE.commit();
UPGRADE.start({ para: 1, point: 0, success: false });
eq('判定失败 → 4（バグ）', S.up.para, 4);
UPGRADE.commit();
UPGRADE.start({ para: 9, point: 0 });
eq('越界下标 → 4', S.up.para, 4);
UPGRADE.commit();

// ---- 2. 开始清空与并发保护 ----
reset();
S.kikaku = kikaku();
UPGRADE.start({ para: 2, point: 5 });
ok('开始后 active', S.up.active);
eq('开始后 ParaPlus 全 0', S.up.paraPlus.slice(0, 5).join(','), '0,0,0,0,0');
eq('开始后 ParaTime 全 0', S.up.paraTime.slice(0, 5).join(','), '0,0,0,0,0');
eq('会话中再次 start 被拒绝', UPGRADE.start({ para: 1, point: 1 }), false);
UPGRADE.commit();

// ---- 3. 条生成节奏：每 4 tick 一根 ----
reset();
{
  const r = run(2, 5);
  eq('KikakuUpTime 递减时刻（=生成条）', r.decrements.join(','), '1,6,11,16,21');
  eq('会话总长（最后一条落地）', r.u.tick, 36);
  eq('5 根条累计升级（标准相位）', r.u.paraPlus[2], 4);
  eq('最终 ParaTime 落地置 1', r.u.paraTime[2], 1);
}

// ---- 4. 单条寿命：UpTime=15，Y>0 落地 ----
reset();
{
  const r = run(0, 1);
  eq('1 根条会话长度 16 tick', r.u.tick, 16);
  eq('单条落地不触发奖励（相位 0）', r.u.paraPlus[0], 0);
  eq('落地后 ParaTime=1', r.u.paraTime[0], 1);
}

// ---- 5. _draw5 累积：>0 才推进，4 加计，超过 8 归零 ----
reset();
S.kikaku = kikaku();
UPGRADE.start({ para: 0, point: 1 });
{
  const u = S.up;
  const seq = [];
  u.paraTime[0] = 1;
  for (let i = 0; i < 9; i++) { UPGRADE.frame(); seq.push(u.paraTime[0]); }
  eq('ParaTime 序列 2..8→0', seq.join(','), '2,3,4,5,6,7,8,0,0');
  eq('到 4 时 ParaPlus+1', u.paraPlus[0], 1);
}
UPGRADE.commit();

reset();
S.kikaku = kikaku();
UPGRADE.start({ para: 0, point: 1 });
{
  const u = S.up;
  for (let i = 0; i < 5; i++) UPGRADE.frame();
  eq('ParaTime=0 时不自增', u.paraTime[0], 0);
  eq('ParaTime=0 时不加计', u.paraPlus[0], 0);
}
UPGRADE.commit();

// ---- 6. 落地奖励：ParaTime ∈ [1,3] ----
reset();
S.kikaku = kikaku();
UPGRADE.start({ para: 1, point: 1 });
{
  const u = S.up;
  u.bars = [{ para: 1, t: 0 }];
  u.paraTime[1] = 2;
  UPGRADE.frame();
  eq('落地时 ParaTime=3 → 奖励 +1', u.paraPlus[1], 1);
  eq('落地后 ParaTime=1', u.paraTime[1], 1);
}
UPGRADE.commit();

reset();
S.kikaku = kikaku();
UPGRADE.start({ para: 1, point: 1 });
{
  const u = S.up;
  u.bars = [{ para: 1, t: 0 }];
  u.paraTime[1] = 4;
  UPGRADE.frame();
  eq('落地时 ParaTime=5 → 无奖励', u.paraPlus[1], 0);
  eq('落地后仍置 1', u.paraTime[1], 1);
}
UPGRADE.commit();

// ---- 7. 失败路径写入 Para[4] ----
reset();
{
  const r = run(1, 2, false);
  eq('失败会话 +1', r.u.paraPlus[4], 1);
  UPGRADE.commit(r.k);
  eq('结算写入 Para[4]', r.k.para.join(','), '0,0,0,0,1,0,0');
}

// ---- 8. 结算与二次提交 ----
reset();
{
  const r = run(2, 5);
  const res = UPGRADE.commit(r.k);
  eq('结算快照', res.plus.join(','), '0,0,4,0,0');
  eq('Para[2] += 4', r.k.para.join(','), '0,0,4,0,0,0,0');
  ok('结算后 active=false', !S.up.active);
  eq('重复提交返回 null', UPGRADE.commit(r.k), null);
  eq('重复提交不重复加', r.k.para.join(','), '0,0,4,0,0,0,0');
}

// ---- 9. point=0 立即完成 ----
reset();
{
  const r = run(3, 0);
  eq('point=0 不生成条', r.decrements.length, 0);
  ok('point=0 立即 done', S.up.done);
  UPGRADE.commit(r.k);
  eq('无升级写入', r.k.para.join(','), '0,0,0,0,0,0,0');
}

// ---- 10. 与 SIM 主循环集成：升级期间开发暂停 ----
reset();
{
  SIM.startProject({ hard: 0, zyanru: 0, naiyo: 0, housin: 0, naiyoNinkiNow: 0 });
  ok('开发已开始', !!S.kikaku);
  const before = S.kikaku.sigotoNow;
  UPGRADE.start({ para: 0, point: 1 });
  for (let i = 0; i < 20; i++) SIM.tick();
  eq('升级期间开发量不变', S.kikaku.sigotoNow, before);
  ok('升级已跑完', S.up.done);
  UPGRADE.commit();
  SIM.tick();
  ok('确定后开发恢复', S.kikaku.sigotoNow > before);
}

// ---- 11. Para[5]/[6]：来访者 GaichuKitai/GaichuTimeido ----
const gRow = (p) => ctx.TABLES.gaichu.find((r) => (r.TPoint | 0) === p);
const sRow = (idx) => ctx.TABLES.syain.find((r) => r.idx === idx);

reset();
{
  const k = kikaku();
  S.kikaku = k;
  UPGRADE.start({ para: 0, point: 0, syain: 43 });   // P72 S3 K0 → gaichu[0]
  eq('来访者 43 映射 TPoint0', sRow(43).TKyuryo, 0);
  UPGRADE.commit();
  eq('Para[5] += GaichuKitai[0]', k.para[5], gRow(0).TKitai);
  eq('Para[6] += GaichuTimeido[0]', k.para[6], gRow(0).TTimeido);
}

reset();
{
  const k = kikaku();
  k.para[5] = 95;
  k.para[6] = 98;
  S.kikaku = k;
  UPGRADE.start({ para: 0, point: 0, syain: 60 });   // K17 → gaichu[17]
  eq('来访者 60 映射 TPoint17', sRow(60).TKyuryo, 17);
  UPGRADE.commit();
  eq('Kitai 加后钳 100', k.para[5], 100);
  eq('Timeido 加后钳 100', k.para[6], 100);
}

reset();
{
  const k = kikaku();
  S.kikaku = k;
  UPGRADE.start({ para: 0, point: 0, syain: 1 });    // 一般職（Syurui=0）
  UPGRADE.commit();
  eq('一般職不加期待度', k.para[5], 0);
  eq('一般職不加知名度', k.para[6], 0);
}

reset();
{
  const k = kikaku();
  S.kikaku = k;
  UPGRADE.start({ para: 0, point: 0 });              // 无来访者
  UPGRADE.commit();
  eq('无来访者 Para[5] 不变', k.para[5], 0);
  eq('无来访者 Para[6] 不变', k.para[6], 0);
}

console.log('方向升级验收: ' + pass + ' passed, ' + fail + ' failed');
if (fail) {
  fails.forEach((f) => console.log('  - ' + f));
  process.exit(1);
}
