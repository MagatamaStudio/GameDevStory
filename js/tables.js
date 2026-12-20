/* 数据表加载：读取本地 assets/data/game-data.js（无 fetch） */
(function () {
  const raw = (window.GAME_DATA && window.GAME_DATA.tables) || {};

  function rows(name) {
    const t = raw[name];
    return (t && t.rows) ? t.rows : [];
  }

  // idx 保留原表行号，便于与原版数组下标对齐
  const withIdx = (name) => rows(name).map((r, idx) => Object.assign({ idx }, r));

  const TABLES = {
    hard: withIdx('AddHard'),
    zyanru: withIdx('AddZyanru'),
    naiyo: withIdx('AddNaiyo'),
    housin: withIdx('AddHousin'),
    item: withIdx('AddItem'),
    gaichu: withIdx('AddGaichu'),
    syain: withIdx('AddSyain'),
    bosyu: withIdx('AddBosyu'),
    jobType: withIdx('AddJobType'),
    jobLevel: withIdx('AddJobLevel'),
    edu: withIdx('AddEdu'),
    cpu: withIdx('AddCPU'),
    media: withIdx('AddMedia'),
    keitai: withIdx('AddKeitai'),
    anken: withIdx('AddAnken'),
    senden: withIdx('AddSenden'),      // 宣伝プラン（TEnabled＝SendenOffice）
    sdKouka: withIdx('AddSdKouka'),    // 宣伝のジャンル人気変動（5×2）

    // 可选行：TEnabled 3 为隐藏/占位行（自社ﾊｰﾄﾞ予約・ネタ機），不可见
    pickable(list) {
      return list.filter((r) => (r.TEnabled | 0) > 0 && (r.TEnabled | 0) !== 3);
    }
  };

  window.TABLES = TABLES;
})();
