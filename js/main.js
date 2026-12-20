/* 启动、主循环、离线保护 */
(function () {
  // ---- 离线保护：任何网络调用直接抛错（本页面不需要后端） ----
  const offlineOnly = function () {
    throw new Error('本地离线版禁止网络请求');
  };
  try { window.fetch = offlineOnly; } catch (e) {}
  try { window.XMLHttpRequest = function () { offlineOnly(); }; } catch (e) {}
  try { window.WebSocket = function () { offlineOnly(); }; } catch (e) {}
  try {
    if (navigator.sendBeacon) navigator.sendBeacon = function () { offlineOnly(); };
  } catch (e) {}

  const SPEEDS = [1, 4, 16];

  let paused = false;
  let speed = 1;
  let acc = 0;
  let last = 0;

  function setPauseLabel() {
    const btn = document.getElementById('btnPause');
    if (btn) btn.textContent = paused ? '再開' : '一時停止';
  }

  function setSpeedLabel() {
    const btn = document.getElementById('btnSpeed');
    if (btn) btn.textContent = 'x' + speed;
  }

  function togglePause() {
    paused = !paused;
    setPauseLabel();
  }

  function cycleSpeed() {
    const i = SPEEDS.indexOf(speed);
    speed = SPEEDS[(i + 1) % SPEEDS.length];
    setSpeedLabel();
  }

  // 出展ブース选择期间原版停在カイワ等待输入，时钟不前进
  function waitingEvent() {
    const s = window.S;
    return !!(s && s.gameDex && s.gameDex.pending);
  }

  function frame(ts) {
    if (!last) last = ts;
    let dt = ts - last;
    last = ts;
    if (dt > 250) dt = 250;              // 切后台回来不要暴走

    if (!paused && !waitingEvent()) {
      acc += (dt / 1000) * 10 * speed;   // 基础 10 tick/秒
      let guard = 0;
      while (acc >= 1 && guard < 200 && !waitingEvent()) {
        window.SIM.tick();
        acc -= 1;
        guard++;
      }
    }

    window.UI.render();
    requestAnimationFrame(frame);
  }

  function boot() {
    window.RNG.setSeed(Date.now() >>> 0);
    if (window.CONTRACT) window.CONTRACT.init();
    window.UI.init();
    window.logMsg('本地离线版启动：数据与素材均为本地副本');
    setPauseLabel();
    setSpeedLabel();
    requestAnimationFrame(frame);
  }

  window.APP = { togglePause, cycleSpeed };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
