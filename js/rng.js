/* 可复现随机数：与原版语义一致 Rndm(min,max) -> [min, max-1] */
(function () {
  let seed = 0x9e3779b9 >>> 0;

  function setSeed(s) {
    seed = (s >>> 0) || 1;
  }

  // mulberry32
  function rand() {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function rndm(min, max) {
    return min + Math.floor(rand() * (max - min));
  }

  window.RNG = { setSeed, rand, rndm };
})();
