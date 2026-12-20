/* §21 存档：localStorage JSON 槽位 + 原版容器（CRC64 + 反復 XOR）文件导出
 * 容器格式见 extracted/docs/save_format.md §2–4；payload 为复刻 JSON（不与原版 payload 互通）。
 */
(function () {
  const APP = 'KairoGames';
  const VERSION = 2;   // v2：新增受注（zyuchu/kaishaData）状态，旧档不兼容
  const SLOT_PREFIX = 'kairo.save.';

  // 无 SteamID 时的回退密钥（save_format.md §3）
  const FALLBACK_KEY = new Uint8Array([
    0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77,
    0x88, 0x99, 0xAA, 0xBB, 0xCC, 0xDD, 0xEE, 0xFF
  ]);

  let crcTable = null;

  function getTable() {
    if (crcTable) return crcTable;
    crcTable = new Array(256);
    for (let i = 0; i < 256; i++) {
      let crc = BigInt(i);
      for (let j = 0; j < 8; j++) {
        if ((crc & 1n) === 0n) crc ^= 0x00000001DB710640n;
        crc >>= 1n;
      }
      crcTable[i] = crc;
    }
    return crcTable;
  }

  function crc64(bytes) {
    const table = getTable();
    let crc = 0xFFFFFFFFn;
    for (let i = 0; i < bytes.length; i++) {
      crc = (crc >> 8n) ^ table[Number((BigInt(bytes[i]) ^ (crc & 0xFFn)) & 0xFFn)];
    }
    return (crc ^ 0xFFFFFFFFn) & 0xFFFFFFFFFFFFFFFFn;
  }

  function xorRepeat(bytes, key) {
    const k = key || FALLBACK_KEY;
    for (let i = 0; i < bytes.length; i++) bytes[i] ^= k[i % k.length];
    return bytes;
  }

  function writeLongBE(out, off, value) {
    let v = value & 0xFFFFFFFFFFFFFFFFn;
    for (let i = 7; i >= 0; i--) {
      out[off + i] = Number(v & 0xFFn);
      v >>= 8n;
    }
  }

  function readLongBE(bytes, off) {
    let v = 0n;
    for (let i = 0; i < 8; i++) v = (v << 8n) | BigInt(bytes[off + i]);
    return v;
  }

  // [CRC64 大端 8 字节] + payload，整段 XOR
  function encodeContainer(payload, key) {
    const out = new Uint8Array(8 + payload.length);
    writeLongBE(out, 0, crc64(payload));
    out.set(payload, 8);
    return xorRepeat(out, key);
  }

  function decodeContainer(data, key) {
    const buf = new Uint8Array(data);
    xorRepeat(buf, key);
    if (buf.length < 8) throw new Error('save too short');
    const stored = readLongBE(buf, 0);
    const payload = buf.slice(8);
    if (stored !== crc64(payload)) throw new Error('save crc mismatch');
    return payload;
  }

  function snapshot() {
    return {
      app: APP,
      version: VERSION,
      savedAt: Date.now(),
      state: JSON.parse(JSON.stringify(window.S))
    };
  }

  function valid(snap) {
    return !!snap && snap.app === APP && snap.version === VERSION &&
      !!snap.state && !!snap.state.clock && typeof snap.state.money === 'number';
  }

  function apply(snap) {
    if (!valid(snap)) return false;
    const s = window.S;
    Object.keys(s).forEach((k) => { delete s[k]; });
    Object.assign(s, snap.state);
    if (window.ensureEnabled) window.ensureEnabled();
    if (window.ensureHardDevelop) window.ensureHardDevelop();
    if (window.ensureHelpTalk) window.ensureHelpTalk();
    if (window.ensureGameDexState) window.ensureGameDexState();
    if (window.ensureSendenState) window.ensureSendenState();
    if (window.ensureKumi) window.ensureKumi();
    return true;
  }

  function storage() {
    try { return window.localStorage || null; } catch (e) { return null; }
  }

  function slotKey(slot) {
    return SLOT_PREFIX + (slot | 0);
  }

  function saveSlot(slot) {
    const st = storage();
    if (!st) return false;
    try {
      st.setItem(slotKey(slot), JSON.stringify(snapshot()));
      return true;
    } catch (e) {
      return false;
    }
  }

  function slotInfo(slot) {
    const st = storage();
    if (!st) return null;
    let raw = null;
    try { raw = st.getItem(slotKey(slot)); } catch (e) { return null; }
    if (!raw) return null;
    try {
      const d = JSON.parse(raw);
      if (!valid(d)) return null;
      return { day: d.state.clock.day | 0, money: d.state.money | 0, savedAt: d.savedAt | 0 };
    } catch (e) {
      return null;
    }
  }

  function loadSlot(slot) {
    const st = storage();
    if (!st) return false;
    let raw = null;
    try { raw = st.getItem(slotKey(slot)); } catch (e) { return false; }
    if (!raw) return false;
    let d = null;
    try { d = JSON.parse(raw); } catch (e) { return false; }
    return apply(d);
  }

  function clearSlot(slot) {
    const st = storage();
    if (!st) return false;
    try { st.removeItem(slotKey(slot)); return true; } catch (e) { return false; }
  }

  function exportBytes() {
    const json = JSON.stringify(snapshot());
    return encodeContainer(new TextEncoder().encode(json), FALLBACK_KEY);
  }

  function importBytes(data) {
    let payload;
    try {
      payload = decodeContainer(data, FALLBACK_KEY);
    } catch (e) {
      // 兼容无容器的纯 JSON
      try { payload = new Uint8Array(data); } catch (e2) { return false; }
    }
    let snap;
    try { snap = JSON.parse(new TextDecoder().decode(payload)); } catch (e) { return false; }
    return apply(snap);
  }

  function download() {
    if (typeof document === 'undefined' || typeof Blob === 'undefined') return false;
    const bytes = exportBytes();
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kairo-save-' + (window.S.clock.day | 0) + '.dat';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return true;
  }

  window.SAVE = {
    VERSION,
    FALLBACK_KEY,
    crc64,
    encodeContainer,
    decodeContainer,
    snapshot,
    apply,
    saveSlot,
    slotInfo,
    loadSlot,
    clearSlot,
    exportBytes,
    importBytes,
    download
  };
})();
