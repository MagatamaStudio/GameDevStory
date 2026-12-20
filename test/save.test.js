/* #21 存档 规则级验收：CRC64 / XOR 容器、JSON 快照、localStorage 槽位、文件导入导出。
 * 运行：node test/save.test.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { console, Math, Date, JSON, TextEncoder, TextDecoder };
ctx.window = ctx;
ctx.localStorage = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; }
};
vm.createContext(ctx);

['assets/data/game-data.js', 'js/rng.js', 'js/tables.js', 'js/state.js', 'js/staff.js', 'js/release.js', 'js/save.js']
  .forEach((p) => vm.runInContext(fs.readFileSync(path.join(ROOT, p), 'utf8'), ctx, { filename: p }));

const { S, SAVE, TABLES } = ctx;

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
function throws(name, fn) {
  try { fn(); } catch (e) { pass++; return; }
  fail++;
  fails.push(name + ': did not throw');
}
function readBE(bytes, off) {
  let v = 0n;
  for (let i = 0; i < 8; i++) v = (v << 8n) | BigInt(bytes[off + i]);
  return v;
}

// ---- A. CRC64（反相 LSB，poly 0x1DB710640，初/终 0xFFFFFFFF） ----
eq('CRC 空输入=0', SAVE.crc64(new Uint8Array(0)), 0n);
const p1 = new TextEncoder().encode('kairo');
const p2 = new TextEncoder().encode('kairo!');
ok('CRC 确定', SAVE.crc64(p1) === SAVE.crc64(p1));
ok('CRC 单字节变化', SAVE.crc64(p1) !== SAVE.crc64(p2));
ok('CRC 64bit 范围', SAVE.crc64(p1) >= 0n && SAVE.crc64(p1) <= 0xFFFFFFFFFFFFFFFFn);

// ---- B. 容器 [CRC64 BE] + payload，整段 XOR ----
const key = SAVE.FALLBACK_KEY;
const payload = new TextEncoder().encode('{"hello":1}');
const enc = SAVE.encodeContainer(payload, key);
eq('容器长度=8+payload', enc.length, 8 + payload.length);
const raw = enc.slice();
for (let i = 0; i < raw.length; i++) raw[i] ^= key[i % key.length];
eq('存储 CRC 为大端', readBE(raw, 0), SAVE.crc64(payload));
ok('payload 已 XOR', enc.slice(8).join(',') !== payload.join(','));

const dec = SAVE.decodeContainer(enc, key);
eq('容器往返', Array.from(dec).join(','), Array.from(payload).join(','));

throws('错误密钥抛错', () => SAVE.decodeContainer(enc, new Uint8Array([9, 9, 9])));
const bad = enc.slice();
bad[10] ^= 0xFF;
throws('CRC 不符抛错', () => SAVE.decodeContainer(bad, key));
throws('过短抛错', () => SAVE.decodeContainer(new Uint8Array([1, 2, 3]), key));

// ---- C. 快照 / 恢复 ----
function reset() {
  S.money = 10000000;
  S.clock.day = 12;
  S.clock.hour = 0;
  S.kikaku = null;
  S.log.length = 0;
  S.staff.office = 0;
  S.staff.desks = [0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1];
  S.staff.candidates = [1, 2];
  S.games.length = 0;
  S.hanbai.weekly[0][0] = 0;
}

reset();
S.money = 123456;
S.clock.day = 59;
S.clock.hour = 77;
S.kikaku = { mode: 0, title: 'RPG・埋蔵金', sigotoNow: 5, sigotoMax: 100 };
S.staff.desks[1] = 3;
S.staff.office = 1;
S.games.push({ title: 'G1', syukka: 10 });
S.hanbai.weekly[0][0] = 42;
const snap = SAVE.snapshot();
eq('snapshot app', snap.app, 'KairoGames');
eq('snapshot version', snap.version, SAVE.VERSION);
ok('snapshot 深拷贝', snap.state.staff !== S.staff);

S.money = 1;
S.clock.day = 1;
S.kikaku = null;
S.staff.desks[1] = -1;
S.staff.office = 0;
S.games.length = 0;
S.hanbai.weekly[0][0] = 0;

eq('apply 成功', SAVE.apply(snap), true);
eq('恢复资金', S.money, 123456);
eq('恢复时钟', S.clock.day, 59);
eq('恢复 hour', S.clock.hour, 77);
eq('恢复企画', S.kikaku.title, 'RPG・埋蔵金');
eq('恢复职员席', S.staff.desks[1], 3);
eq('恢复事务所', S.staff.office, 1);
eq('恢复 games', S.games.length, 1);
eq('恢复周销量', S.hanbai.weekly[0][0], 42);
ok('S 对象身份保持', ctx.S === S);

eq('版本不符拒绝', SAVE.apply({ app: 'KairoGames', version: 99, state: snap.state }), false);
eq('缺 state 拒绝', SAVE.apply({ app: 'KairoGames', version: 1 }), false);
eq('错 app 拒绝', SAVE.apply({ app: 'X', version: 1, state: snap.state }), false);
eq('拒绝后资金不変', S.money, 123456);

// 旧 v2 存档无解禁数组 → 读档按 TEnabled 补修
const oldSnap = SAVE.snapshot();
delete oldSnap.state.zyanruEnabled;
delete oldSnap.state.naiyoEnabled;
eq('旧档 apply 成功', SAVE.apply(oldSnap), true);
eq('旧档 类型数组长度', S.zyanruEnabled.length, TABLES.zyanru.length);
eq('旧档 内容数组长度', S.naiyoEnabled.length, TABLES.naiyo.length);
eq('旧档 类型解禁 5', S.zyanruEnabled.filter((v) => v === 2).length, 5);

// 旧档无 HelpTalk → 补 17 个 0
const oldSnap2 = SAVE.snapshot();
delete oldSnap2.state.helpTalk;
eq('旧档 HelpTalk apply 成功', SAVE.apply(oldSnap2), true);
eq('旧档 HelpTalk 长度 17', S.helpTalk.length, 17);
eq('旧档 HelpTalk[7]=0', S.helpTalk[7], 0);

// 旧档组合表全 0 → 读档按 GAME_DATA 重建（静态表不持久化）
S.kumiZyanruNaiyo = Array.from({ length: 32 }, () => new Array(128).fill(0));
const oldSnap3 = SAVE.snapshot();
eq('零表旧档 apply 成功', SAVE.apply(oldSnap3), true);
eq('零表旧档 组合表重建 [0][3]=2', S.kumiZyanruNaiyo[0][3], 2);
eq('零表旧档 非零 560', S.kumiZyanruNaiyo.reduce((a, r) => a + r.filter((v) => v).length, 0), 560);

// ---- D. localStorage 槽位 ----
reset();
ctx.localStorage._d = {};
eq('空槽 info=null', SAVE.slotInfo(1), null);
eq('空槽 load=false', SAVE.loadSlot(1), false);

S.money = 777;
S.clock.day = 21;
eq('保存 Slot1', SAVE.saveSlot(1), true);
ok('写入 localStorage', (ctx.localStorage.getItem('kairo.save.1') || '').indexOf('KairoGames') >= 0);
const info = SAVE.slotInfo(1);
eq('槽位 day', info.day, 21);
eq('槽位 money', info.money, 777);
ok('槽位 savedAt', info.savedAt > 0);

S.money = 0;
S.clock.day = 1;
eq('读回 Slot1', SAVE.loadSlot(1), true);
eq('读回资金', S.money, 777);
eq('读回 day', S.clock.day, 21);
eq('槽位 2 独立', SAVE.slotInfo(2), null);
SAVE.saveSlot(2);
ok('槽位 2 存在', SAVE.slotInfo(2) !== null);

ctx.localStorage.setItem('kairo.save.3', '{broken');
eq('损坏槽 info=null', SAVE.slotInfo(3), null);
eq('损坏槽 load=false', SAVE.loadSlot(3), false);

eq('清除槽位', SAVE.clearSlot(1), true);
eq('清除后 info=null', SAVE.slotInfo(1), null);

// ---- E. 文件导出 / 导入 ----
reset();
S.money = 4242;
const bytes = SAVE.exportBytes();
ok('导出为容器', bytes.length > 8);
S.money = 0;
eq('导入容器', SAVE.importBytes(bytes), true);
eq('导入后资金', S.money, 4242);

const plain = new TextEncoder().encode(JSON.stringify(SAVE.snapshot()));
S.money = 0;
eq('导入纯 JSON', SAVE.importBytes(plain), true);
eq('纯 JSON 后资金', S.money, 4242);

S.money = 4242;
eq('垃圾数据拒绝', SAVE.importBytes(new Uint8Array([1, 2, 3, 4])), false);
const corrupt = bytes.slice();
corrupt[corrupt.length - 1] ^= 0xFF;
eq('容器损坏拒绝', SAVE.importBytes(corrupt), false);

// ---- F. 空状态与边界 ----
reset();
S.money = 0;
const snap0 = SAVE.snapshot();
S.money = 9;
eq('资金 0 可恢复', SAVE.apply(snap0), true);
eq('资金恢复为 0', S.money, 0);

// ---- 汇总 ----
console.log('存档 验收: ' + pass + ' passed, ' + fail + ' failed');
if (fail) {
  fails.forEach((f) => console.log('  FAIL ' + f));
  process.exit(1);
}
