/* 全局状态与工具函数 */
(function () {
  const S = {
    clock: { day: 12, hour: 0, dayWidth: 140, weekHanbai: 10 },

    // 原版初期 Shikin：GameForm cctor 0x1CC294 写入 0x1388 = 5000（単位は万円）
    money: 5000,

    gameMax: 0,
    kikaku: null,
    games: [],
    log: [],

    // §5.4 開発回数：HardDevelop[AddHard 行](cctor int[30])，企画開始時に +1
    hardDevelop: new Array(30).fill(0),


    // §12 発売人气用的公司/类型/内容状态（release.js 从表数据初始化）
    kaishaNinki: 0,                 // ⚠ 初始公司人气未确认，先取 0
    zyanruNinkiNow: [],             // AddZyanru.TNinki
    naiyoNinkiNow: [],              // AddNaiyo.TNinki
    zyanruPoint: [],                // AddZyanru.TPoint
    naiyoPoint: [],                 // AddNaiyo.TPoint
    zyanruLevel: [],                // 开发中成长，初始 0
    naiyoLevel: [],                 // 开发中成长，初始 0
    // §15 类型/内容解锁：0=未解禁 1=待确认 2=已解禁（初值取表 TEnabled）
    zyanruEnabled: [],
    naiyoEnabled: [],
    hardUpNinki: [],                // レビュー后累计，初始 0
    kumiZyanruNaiyo: [],            // 32×128 组合表；実表 20×81 由 release.js 启动时解码

    // §16 ストーリー：HelpTalk 進行状態（原版 HelpTalk 配列、[7]=年度末年俸イベント）
    // 0=初年度（国負担）1=初年度済 2=年明けイベント起動 3=以降の年度末
    helpTalk: new Array(17).fill(0),

    // §21 ゲームデックス出展ブース（ModeForm 0x2C）
    // pending=7 月事件后等待選択；index=DexIndex(0x27C)；guest=DexGuest(0x280)；
    // statusY=菜单光标（原版 StatusY 0xA8C，0..4）
    gameDex: { pending: false, index: 0, guest: 0, statusY: 0 },
    // 原版 NewsTalk short[]（0x9D4）：出展菜单只写 [0x3C]/[0x3D] 两个已读标记
    newsTalk: new Array(64).fill(0),
    // 原版 GameForm.KaishaName（0x4B0）：結論文案の <0> 置換用
    kaishaName: 'カイロソフト',

    // §14 自社硬件销售（销售由 myHardEnabled==2 闸门控制）
    myHardEnabled: 0,               // 0=无 1=発売直後 2=販売中（原版无 3）
    myHardHanbai: -1,               // 自社硬件专用槽位（发行时预留）
    myHardName: '',                 // 平台名：自社ハード{KaishaHardMax}
    myHardPoint: 0,                 // 自社ハード行 TPoint；cctor 初始 0x19（25）
    hardPointIndex: 0,              // 槽位：HardPointIndex[MyHardPoint]（AddHard 装载时生成）
    kaishaHardMax: 0,               // 自社硬件发行次数（每次发行 +1）
    hardEnabled: [],                // 平台状态，初始 = AddHard.TEnabled，发行时对应项置 2
    hardGraph: [],                  // 平台图标编号（发行时写入）
    hardLicenseHave: [],            // 平台授权（发行时写入 1）
    hardDay: [],                    // 平台发售日
    myHardNinki: 0,
    myHardNinkiLong: 0,
    myHardBonus: 0,
    myHardLong: 0,
    myHardKingaku: 0,               // 累计销售额（已入账部分）
    myHardMaxSyukka: 0,
    kikakuDevelop: 0,

    // §15 受注：研究データ（KaishaData）与新作交付后触发类型/内容检查
    kaishaData: 10,
    zyanruNaiyoNextCheck: 0,

    // §10.1 道具：ItemHave（库存，原版上限 99）
    itemHave: new Array(8).fill(0),

    // §15 受注槽位（原版容量 32）：enabled 0=空 1=Offer 2=受注中
    zyuchu: {
      enabled: new Array(32).fill(0),
      anken: new Array(32).fill(0),      // AddAnken 行号
      housyu: new Array(32).fill(0),     // 报酬（已含随机加成）
      simekiri: new Array(32).fill(0),   // 剩余期限（日）
      nokoriDay: new Array(32).fill(0),  // Offer 显示天数
      para: Array.from({ length: 32 }, () => [0, 0, 0, 0, 0, 0, 0]) // 要求 Para
    },

    // §20 社員：desks[0] 固定社長，1..capacity-1 為職員席（KaishaZisyaMax=5/7/9）
    staff: {
      office: 0,                     // KaishaOffice 0/1/2
      desks: [0, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1, -1], // ZisyaSyain
      recruit: null,                 // { method, remain }
      candidates: [],                // 採用候補（AddSyain 的 idx）
      lastPaidDay: -1
    },
    // SyainJobLevel[9][8]（席×職種），staff.js 在採用/昇進/離席時同步
    syainJobLevel: Array.from({ length: 9 }, () => [0, 0, 0, 0, 0, 0, 0, 0]),

    // §13 销售
    gameDexHuman: 0,
    kaishaFanMax: 0,
    syukkaList: [0, 0, 0],
    hardSyukka: {},                 // 平台索引 -> 累计台数
    hanbai: {
      slotGame: new Array(8).fill(999),
      time: new Array(8).fill(0),
      bonus: new Array(8).fill(0),
      long: new Array(8).fill(0),
      maxLong: new Array(8).fill(0),
      ninkiLong: new Array(8).fill(0),
      weekly: Array.from({ length: 8 }, () => [0]),
      lastDay: new Array(8).fill(0),          // 前日販売（日切时归档）
      hist: Array.from({ length: 8 }, () => []), // 日次販売历史，新→旧，最多 12
      // §13.5 宣伝：原版 HanbaiEvent int[8][16]，购宣伝时 [2] 累加并驱动 HanbaiBonus
      event: Array.from({ length: 8 }, () => new Array(16).fill(0))
    },

    // §13.5 宣伝：原版 GameZinko/ZinkoHenka int[5][2]（ジャンル×サブ）
    // GameZinko 为累计值；ZinkoHenka 为待结算增量，购买时只做 999 钳制并判定，
    // 在 ModeForm 0x31 页面決定时折叠归零（senden.js confirmHenka）
    gameZinko: Array.from({ length: 5 }, () => [0, 0]),
    zinkoHenka: Array.from({ length: 5 }, () => [0, 0]),
    // GameKakoZinko（0x498）：去年粉丝总数快照，用于「昨年からの全体の伸び率」。
    // 年度始（day%48==0）由 senden.annualSnapshot 写入 ΣGameZinko；首年前为 0 不显示。
    gameKakoZinko: 0,
    // FormX（0xB10）：ModeForm 0x31 标题选择。0=自社ファンの変化，1=ファン層の世代交代，
    // 其他值不描标题。原版三个 0x31 打开点（0x200AA9/0x2040BF/0x22123B）都先置 0，
    // 故正常流程恒为 0；字段保留以复刻本分支。
    formX: 0,

    events: { call: new Array(200).fill(0), queue: [] }
  };

  // §15 解禁配列の補修：表行数と一致しない（旧セーブ等）場合のみ TEnabled から作り直す
  function ensureEnabled() {
    const T = window.TABLES || {};
    const build = (list) => (list || []).map((r) => {
      const v = r.TEnabled | 0;
      return v === 2 ? 2 : (v === 1 ? 1 : 0);
    });
    const zr = T.zyanru || [];
    const ny = T.naiyo || [];
    if (!Array.isArray(S.zyanruEnabled) || S.zyanruEnabled.length !== zr.length) {
      S.zyanruEnabled = build(zr);
    }
    if (!Array.isArray(S.naiyoEnabled) || S.naiyoEnabled.length !== ny.length) {
      S.naiyoEnabled = build(ny);
    }
  }
  ensureEnabled();

  // HardDevelop 配列の補修：旧セーブ互換（cctor は int[30]）
  function ensureHardDevelop() {
    if (!Array.isArray(S.hardDevelop) || S.hardDevelop.length !== 30) {
      S.hardDevelop = new Array(30).fill(0);
    }
  }
  ensureHardDevelop();

  // HelpTalk 配列の補修：旧セーブに存在しない/長さ不一致なら初期値（全 0）で作り直す
  function ensureHelpTalk() {
    if (!Array.isArray(S.helpTalk) || S.helpTalk.length !== 17) {
      S.helpTalk = new Array(17).fill(0);
    }
  }
  ensureHelpTalk();

  // §21 出展ブース状態の補修：旧セーブ互換（gameDex 既定値、NewsTalk 長さ >= 0x3E）
  function ensureGameDexState() {
    if (!S.gameDex || typeof S.gameDex !== 'object') {
      S.gameDex = { pending: false, index: 0, guest: 0, statusY: 0 };
    } else {
      S.gameDex.pending = !!S.gameDex.pending;
      S.gameDex.index |= 0;
      S.gameDex.guest |= 0;
      S.gameDex.statusY = Math.min(4, Math.max(0, S.gameDex.statusY | 0));
    }
    if (!Array.isArray(S.newsTalk) || S.newsTalk.length < 62) {
      S.newsTalk = new Array(64).fill(0);
    }
    if (typeof S.kaishaName !== 'string' || !S.kaishaName) S.kaishaName = 'カイロソフト';
  }
  ensureGameDexState();

  // §13.5 宣伝配列の補修：旧セーブ互換（GameZinko/ZinkoHenka 5×2、HanbaiEvent 8×16）
  function ensureSendenState() {
    const zeros = (rows, cols) =>
      Array.from({ length: rows }, () => new Array(cols).fill(0));
    const fits = (arr, rows, cols) =>
      Array.isArray(arr) && arr.length === rows &&
      arr.every((r) => Array.isArray(r) && r.length === cols);

    if (!fits(S.gameZinko, 5, 2)) S.gameZinko = zeros(5, 2);
    if (!fits(S.zinkoHenka, 5, 2)) S.zinkoHenka = zeros(5, 2);
    if (!S.hanbai || typeof S.hanbai !== 'object') S.hanbai = {};
    if (!fits(S.hanbai.event, 8, 16)) S.hanbai.event = zeros(8, 16);
  }
  ensureSendenState();

  function log(msg) {
    S.log.unshift(msg);
    if (S.log.length > 100) S.log.length = 100;
  }

  function fmt(n) {
    return Math.trunc(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  // 所有除法统一截断
  function truncDiv(a, b) {
    return Math.trunc(a / b);
  }

  window.S = S;
  window.logMsg = log;
  window.fmtNum = fmt;
  window.truncDiv = truncDiv;
  window.ensureEnabled = ensureEnabled;
  window.ensureHardDevelop = ensureHardDevelop;
  window.ensureHelpTalk = ensureHelpTalk;
  window.ensureGameDexState = ensureGameDexState;
  window.ensureSendenState = ensureSendenState;
})();
