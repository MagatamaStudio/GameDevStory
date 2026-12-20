/* §21 ゲームデックス 出展ブース（ModeForm 0x2C）
 * 打开：DoEvent mode 8 末尾 AddKaiwa(text, TModori=0x2C)（0x150B8F）。
 * 菜单：SubKeyEvent 0x233F90 —— StatusY 0..4；KeyFlag 1/3 上/下环绕，7 决定；
 *   0 拒绝（0x234481，AddKaiwa 0x1097C84），>0 先查资金（0x234300）：
 *   不足 → ModeFormBack=0x2C、ModeForm=0xF、ModeCaption=0x34（标题条文案 0x1097D4C）；
 *   足够 → DexIndex=StatusY、NewsTalk 标记、Calcu(-DexHiyou[StatusY],4)、DexGuest=0（仅 4 番）、
 *   结论文案（0x234AB8）并 AddKaiwa(...,0) + KaiwaNextAction=0xF（0x23525E）。
 * KaiwaNextAction 0xF 的 BestList 重建（0x1FD7F9 起）与会场当日流程未実装。
 */
(function () {
  // DexHiyou cctor（万円）：[0, 1500, 6000, 25000, 70000]
  const HIYOU = [0, 1500, 6000, 25000, 70000];
  const LABELS = [
    '出展しない', 'ゲストなし', 'ぬいぐるみを配置', 'コンパニオンを配置', '豪華ゲストを呼ぶ'
  ];

  const DECLINE = 'そうですか…せっかくの知名度を上げるチャンスだったのに…/来年こそは盛大に出展したいですね!!';
  const HEAD = 'かしこまりました。|さっそく出展ブースの準備を開始します。';
  const GUEST = [
    'ゲーム好きな有名芸能人が来てくれることになりました!!/話題性十分で日本中に<0>をアピールできそうですね!!',
    '日本に滞在中でゲーム好きのアブファラ国王が来てくれることになりました!!/話題性十分で世界中に<0>をアピールできそうですね!!',
    '量産型ロボットのカイロくんが来てくれることになりました!!/話題性十分で宇宙中に<0>をアピールできそうですね!!'
  ];
  const GUEST_OTHER = '<0>をアピールできそうですね!!';

  function state() {
    const s = window.S;
    if (!s.gameDex || typeof s.gameDex !== 'object') {
      s.gameDex = { pending: false, index: 0, guest: 0, statusY: 0 };
    }
    if (!Array.isArray(s.newsTalk) || s.newsTalk.length < 62) {
      s.newsTalk = new Array(64).fill(0);
    }
    return s;
  }

  // 原版 '/' 与 '|' 为换行控制符，日志里统一显示为 '／'
  function lines(text) {
    return text.replace(/[/|]/g, '／');
  }

  function kaishaName() {
    return window.S.kaishaName || 'カイロソフト';
  }

  function options() {
    return LABELS.map((text, i) => ({ index: i, text, cost: HIYOU[i] }));
  }

  // KeyFlag 1（上）−1、KeyFlag 3（下）+1，0..4 环绕
  function move(delta) {
    const s = state();
    s.gameDex.statusY = (s.gameDex.statusY + delta + 5) % 5;
    return s.gameDex.statusY;
  }

  function suffix(index) {
    const guest = state().gameDex.guest | 0;
    switch (index | 0) {
      case 1: return 'たくさんの人が来てくれるといいですね!!';
      case 2: return '/大手ぬいぐるみメーカーに発注しておきましたので、今回は親子連れにもアピールできそうですね!!';
      case 3: return '/人材派遣会社に優秀なコンパニオンを呼んでもらいました。|マスコミも多くやってきそうですね!!';
      case 4: return guest === 0 ? GUEST[0] : (guest === 1 ? GUEST[1] : (guest === 2 ? GUEST[2] : GUEST_OTHER));
      default: return '';
    }
  }

  function confirm() {
    const s = state();
    if (!s.gameDex.pending) return { ok: false, reason: 'not-pending' };

    const y = s.gameDex.statusY | 0;
    if (y <= 0) {
      s.gameDex.pending = false;
      window.logMsg(lines(DECLINE));
      return { ok: true, declined: true };
    }

    const cost = HIYOU[y] | 0;
    if ((s.money | 0) < cost) {
      // 原版 ModeForm 0xF / ModeCaption 0x34，关闭后回到 ModeFormBack=0x2C
      return { ok: false, reason: '資金が足りません…', cost };
    }

    s.gameDex.index = y;
    if (y < 4) {
      if ((s.newsTalk[0x3C] | 0) === 0) s.newsTalk[0x3C] = 1;
    } else if ((s.newsTalk[0x3D] | 0) === 0 && (s.newsTalk[0x3C] | 0) === 2) {
      s.newsTalk[0x3D] = 1;
    }

    s.money = (s.money | 0) - cost; // Calcu(-DexHiyou[y], 4)：Shikin += TMoney
    if (y === 4) s.gameDex.guest = 0; // 0x234D10

    let body = suffix(y);
    if (y === 4) body = body.replace('<0>', kaishaName());
    s.gameDex.pending = false;
    window.logMsg(lines(HEAD + body));
    return { ok: true, cost, index: y };
  }

  window.GAMEDEX = { HIYOU, LABELS, options, move, confirm, state };
})();
