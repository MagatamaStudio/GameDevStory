# KairoGames 本地静态复刻

> ゲーム発展国++ 的个人离线复刻骨架。仅本机使用，不公开分发；不包含游戏本体。

## 打开方式

- 直接双击 `index.html`（`file://` 可运行，无需服务器）。
- 也可用任意静态服务器预览（可选，不是必需）。

## 离线保证

- 无后端、无网络请求：数据以 `assets/data/game-data.js` 形式内嵌，全部脚本为经典 `<script>`，
  不使用 `fetch` / XHR / WebSocket / 外部 CDN。
- `js/main.js` 顶部有离线保护：运行期任何 `fetch` / `XMLHttpRequest` / `WebSocket` / `sendBeacon`
  调用都会直接抛错。
- 已在浏览器实测：网络请求 0 条、控制台报错 0 条。

## 素材与数据来源

- 图片：**复制**自 `../extracted/game/`（`kairo/title0/main00/interface0/fukidasi/number_time/face_0/body0/hard00/floor0/buttoneffect`），原文件未移动。
- 数据：**复制**自 `../extracted/data/game_data.json`，生成 `assets/data/game-data.js`（`window.GAME_DATA`）。

## 目录

```
index.html
css/style.css
js/rng.js       可复现随机数（Rndm(min,max) -> [min,max-1]）
js/tables.js    加载本地表（AddHard/AddZyanru/AddNaiyo/AddHousin…）
js/state.js     全局状态、格式化、截断除法
js/staff.js     社员：採用活動、候補生成、契約金/席分配、年度末年俸一括控除
js/item.js      道具：購入（CallItemHiyou）、使用（バク消し/炎/リポタン/転職）
js/save.js      存档：JSON 快照、localStorage 3 槽、CRC64+XOR 容器文件导出/导入
js/senden.js    宣伝：事务所过滤、购买扣款、Para[5]/[6]、既存作品加成、ZinkoHenka 写入/折叠（999 钳制）、合计 0 一次性提示
js/sim.js       新规企画制作費、开发 tick、里程碑、开发随机事件、完成
js/upgrade.js   方向性升级（条生成、落地奖励、结算、道具入口）
js/zyuchu.js    受注：委托列表刷新、接单、期限、完成判定、纳品结算
js/release.js   発売：レビュー、初始人气、槽位注册、寿命阶梯
js/sales.js     销售结算、粉丝增长、衰减与下架
js/hardware.js  自社硬件：企画入口、mode 7/8 开发、0→1 初始化、1→2 発売
js/ui.js        下拉框、预览、状态渲染
js/main.js      主循环（基础 10 tick/s，x1/x4/x16）、离线保护
assets/data/    离线数据副本
assets/img/     素材副本
```

## 已实现

- 时钟：`TimeHour` 0–139 推进、`TimeDay` 递增（初始 Day 12）。
- 初始資金：`GameForm` cctor `0x1CC294` 写入 `Shikin=5000`（`YEN("万円")` 口径，单位万円；
  上限 `999,999,999` 由 `0x16CD02` 钳制）。
- 新规企画：按 `remake_spec §5` 计算制作費并扣款，`§6` 计算開発量上限。
- 开发 tick：按职员数取 `per`（10/15/20/25），40%/80%/100% 里程碑带 30 tick 演出停顿，完成后进入発売待ち。
- 开发随机事件（`remake_spec §5`、MainProcess `0x185D8C`–`0x1877CD`）：每个企画独立
  `zenkaiTime[4]`（新规 `[dayWidth*2,0,0,0]`，每 tick 各 +1，`[0]` 钳 `dayWidth*0x30`）；
  `[3]` 达 `dayWidth*7` 时先重置为 `-Rndm(0,5)`，再要求进度 ≥20%，然后
  `r=Rndm(0,100)`、`Rndm(0,2)` 分入 Section A（悪、`EventTime[7]`）或 B（良、`EventTime[8]`）：
  A1 `r≤15 && mode≤2 && gameMax≥5` → 期待度 −10（钳 0）；A2 `r≤25 && gameMax≥10` → 4 方向 ×`(70−Rndm(0,10))%`；
  B1 `r≤15 && Para[0]>80 && gameMax≥5 && HardDevelop[hard]≥3 && Rndm(0,100)≤90`；
  B2 `r≤25 && gameMax≥8 && Para[0]>50` → 期待度 +20 / 知名度 +10（各钳 100）；
  B3 `r≤33 && Para[0]>30 && mode≤0 && gameMax≥5` → 4 方向 `<30 ? +10+Rndm(0,5) : ×(115+Rndm(0,30))%`。
  `EventTime[7]/[8]` 在発売时影响人气倍率（`release.js`：×50% / ×130% / ×118%）。
  `HardDevelop[AddHard 行]` 在企画开始时 +1（`0x23AB76`）。
- 方向性升级 `KikakuUpPara`（`remake_spec §10`）：`KikakuUpPara` 即 `Para` 下标（判定失败→4 バグ）；
  每 4 tick 生成一根条（`UpTime=15`、`UpMode=2`、`Y=-3t`），`ParaTime>0` 时自增、到 4 加计、超过 8 归零；
  落地 `ParaTime∈[1,3]` 时加计并置 1；确定时 `Para[0..4] += ParaPlus[0..4]`。升级期间开发暂停。
- 道具入口（`ModeForm 0x2B` / `0x231B28`）：`ItemPoint` 0..3 对应 4 个方向，同一方向会话后
  `ItemTimeP` 依次取 `12+Rndm(0,4)` / `6+Rndm(0,3)` / `3+Rndm(0,3)` / `Rndm(0,3)`；
  每次扣研究データ 30；mode 5 仅未达标方向可用，硬件企画/纳品待ち/会话中拒绝。
- 道具（`CallItemHiyou` / `0x22B523`）：售价 = `THiyou + 技術道具附加 + 事務所附加`；
  `THeruka==0` 的技术道具按已持种类数（`THeruka[j]==0` 且 `ItemHave[j]>=1`）追加
  1000/2000/6000/20000/48000（1/2/3/4/5 种；0 或 ≥6 种不加），再叠事務所
  （office 1/2 → +1500/+5000）；库存上限 99，购买扣款并入 `ItemHave`。
  リポタンD2048（`ItemPoint==6`）使用先减库存，再把在席全员
  （`ZisyaSyain[0..KaishaZisyaMax-1]`，含社長席）`HumanTairyoku` 直接设为
  `SyainTaikyu`；不增加研究データ（该分支只写体力）。
- 道具使用（`ModeForm 0x2B`，`ItemPoint!=7`）：先扣 `KaishaData -= TData`，
  `KikakuItemTimeP[TPoint]++`，仅 `THeruka==1` 的消耗品扣库存（技術道具可重复使用）。
  - バク消し（4，`THeruka==0`）：第 c 次 `amount = c=1? Rndm(0,5)+trunc(Para4/2) :
    c=2? Rndm(0,3)+trunc(Para4/4) : c=3? Rndm(0,3)+2 : 0`，`amount>Para4` 时取 `Para4`，
    `Para4 -= amount`。
  - 炎（5，`THeruka==0`）：試行数 `c=1?2 : c=2?1+Rndm(0,2) : Rndm(0,2)`；每次重建
    「席 1..KaishaZisyaMax-1 中在籍且 `ZisyaYoyakuHonou==0`」名单，`Rndm(0,list)` 取一人
    置 `YoyakuHonou=1`。该職員下一颗 HumanBall 变炎球：`Mode=2`、`Number=0`，
    成长 51 帧（t=25..75）每帧按 `Nouryoku` 与 `BallNumber` 加成重算命中率掷
    `Rndm(0,100)`，累计 `num>50` 钳 50；落地 `Para[index] += Number`。
    复刻在出球时即可结算规则值（不等动画落地）。
  - 転職の教科書（7，`THeruka==1`）：先建候选职种（自身除外）：`TPoint<=3` 恒可；
    4←`JobLevel[0]/[1]>=5`、5←`[2]/[3]>=5`、6←`[4]/[5]>=5`、7←`[4]/[5]/[6]>=5`。
    成功后 `JobType` 改为目标、目标职种 `JobLevel` 为 0 时置 1、同步 `SyainJobLevel`，
    月給不变；仅成功时扣库存。
- 侧栏「道具」：下拉列出 8 种道具（所持/价格、购入）；方向技術（0..3）在开发面板
  「方向性アップ」使用，4/5 需开发中企划，7 显示社員与目标职种下拉。
- 受注（`remake_spec §15`）：委托列表每日刷新（旧单当天清理、在办数决定新增 0–3 件、
  事务所等级过滤、报酬抽选 ×2/×1.6/×1.3）；接单置 mode 5、`sigotoMax=5000`、
  `KikakuPara` 7 项全清；开发由职员 HumanBall 驱动（同 mode 7/8）：在 `ZyuchuPara`
  未达标方向中均匀选球，tier/着地補正/研究球共用，`CallBallEnd` 不按目标封顶，
  `SigotoNow` 不推进；逐项达标即完工；
  纳品资金 +`Housyu`、研究データ +`TData+Rndm(0,5)`（上限 999）；期限每日递减，
  到期 `KaishaNinki−12` 并清空企画。
- 発売（`remake_spec §11–12`）：4 位评审计分（評審3 为两次独立 `Rndm(0,10)`）→ 点数 → `crossTen`；
  初始人气基础累加、阈值乘算、组合修正、発売修正、評審后加成与 GameMax 修正；槽位注册 + 寿命阶梯。
- 组合表 `KumiZyanruNaiyo`：原版在 `BootForm::GraphicLoad`（`0x133E7C`）解析字面量 `0x109BE3C`
  （`"20_81_"` + 1620 位数字，内容优先 `digits[i] → [i%20][i/20]`，`0x134070` 写回），
  実表为 20 型 × 81 内容、取值 0–5（2=良 / 4=悪 / 5=珍、1/3/0=中性）；型 17–19 与内容 77–80 在原字面量中全 0，
  数组仍按 32×128 分配、余下行列保持 0。运行时按 `Kumi[ZyanruPoint[型]][NaiyoPoint[内容]]` 取値
  （`0x144A33`）。数据存于 `GAME_DATA.combo_table`，`kumiZyanruNaiyo` 仍可整体覆盖。
- 销售结算（`remake_spec §13`）：每 tick 销量 U0/U1/U2、粉丝增长与倍率、单价阶梯、季节系数、
  衰减与下架、11 次冷却、里程碑。
- 宣伝（`remake_spec §13.5`、页 7 入口 `0x2079D0`、`AddHanbaiSendenNinki 0x138210`）：
  12 项按 `SendenOffice`（表列 `TEnabled`）≤ 事務所等级过滤（office 0/1/2 → 5/9/12 项）；
  购买需 `GameMax>0`，扣 `THiyou`；`TPoint==2`（ラジオ広告）首次点亮 `EventCall[1]`。
  `Para[6]` 知名度：`< TKikakuTimeiMax` 时 `+= TKikakuTimeiUp`（实表上限 ≤80，故 >100 钳不可达）；
  `Para[5]` 期待度：仅 `KikakuMode<=1`，`delta=trunc((ZyanruNinki+NaiyoNinki)/10)`，
  `Para[5]+delta < trunc(TKikakuTimeiMax/2)` 才加。
  对全部 `HanbaiGame[slot]>=0` 的槽位：`HanbaiEvent[slot][2]` 加 `TBonusUpPer`（钳 20），
  `HanbaiBonus[slot] = trunc(bonus × (增量+100)/100)`（已满 20 时增量 0，价格不变）。
  随后 `AddSdKouka` 按 `GameZinko[5][2]` 占 `TMax` 的百分比写 `ZinkoHenka[5][2]`：
  <70% → `plus<5 ? plus+Rndm(0,2) : plus-1+Rndm(0,trunc(plus/5))`；
  <95% → `plus<5 ? trunc(plus/2)+Rndm(0,2) : trunc(plus/2)-1+Rndm(0,3)`；
  <105% → 50% 概率 `Rndm(0,plus)`，否则保留旧值；≥105% 不写；`plus<=0` 直接写 0。
  `ZinkoHenka` 按原版两段消费（`js/senden.js`）：购买返回（`KaiwaNextAction==19`，`0x20031B`）
  只做上钳 `GameZinko+Henka<=999`，合计≠0 打开 ModeForm 0x31「自社ファンの変化」页；
  合计=0 时不折叠，`HelpTalk[14]==0` 时给一次性提示（`0x2008C3`，文本 `0x1109816c`：
  「しかしファンの数は変化ありませんでした…」）。页面首帧（`0x27A92C`）补下钳
  `Henka >= -GameZinko`；显示合计 `Σ(GameZinko+Henka)`、昨年比增长率
  （基数 `GameKakoZinko` 由年度始快照写入，`>0` 时 `trunc(total*100/kako)-100`，
  正红/负蓝/0「同じ」）、
  5 年龄段 × 2 性别的累计值与柱（柱宽 <300 / 300–499 / >=500 三段）。
  逐帧时序已复刻（60Hz，`FormTime` 在 `commonFramesUpdate_` 为真时递增）：62 帧前
  合计/增长率/柱只用 `GameZinko`，62 帧起并入 `ZinkoHenka` 且允许決定；文本行
  6–15/23–43 帧显示（16–22 隐藏），44 帧起全显示并按 `max(0,61-frame)` /
  `min(0,frame-61)` 纵向收拢，61 帧归位；>66 帧起 ▼ 按键图标按 `trunc(frame/8)%2` 闪烁。
  決定键（`0x2382F9`，`FormTime>61` 才成立）折叠 `GameZinko += ZinkoHenka` 并归零。
- 自社硬件销售（`remake_spec §14`）：`MyHardEnabled==2` 闸门、销量公式与硬件专用粉丝表、
  80/100/110% 上限帽、季节系数、单价 ¥120 的累计增量入账、周记录；
  `Bonus` 无条件衰减、`NinkiLong` 41/42 概率衰减且下限 20、`Long>10` 递减。
  `Long≤10` 后停在 10 并置 `KikakuDevelop=0`，但 `MyHardEnabled` 恒为 2、销售持续
  （全二进制验证无 3；生命周期见 `remake_spec §14.1`）。
- 自社硬件发售入口（`remake_spec §15 / §14.1`）：CPU/メディア/携帯機 三部件规划，
  `Calcu(-KikakuHiyou)` 扣款、`SigotoNow=1`、`KikakuMode=7`、`para` 清零；
  阶段目标按 case `0xD`/`0xE`：前半只考核 `newHardPara[0]=newHardPara[2]=CPU+Media+Keitai
  TDevPoint`（`[1]/[3]=0`），后半切换为 `[1]/[3]` 同值、`[0]/[2]=0`，切段时 para 清零。
  `SigotoNow` 在 mode 7/8 不推进（进度 tick 有 `KikakuMode==0` 闸门），成长完全由
  `STAFF.devBallsHardware` 的职员 HumanBall 驱动：每名职员 1/6 体力 −1、`HumanDevProcess +=
  SyainSpeed` 满 1000 出球，从未达标的阶段方向里按 `Rndm(0,count)` 选 index，tier/着地補正与
  软件共用，`CallBallEnd` 写入 `Para[idx]`（999 钳）后按阶段目标值封顶；研究球 index 6 同样可触发。
  两阶段逐项达标后进入 0→1：槽位预留（999→−1 取空位后占住）、`MyHardMaxSyukka`
  （部件/粉丝/等级/Keitai 乘数，用自增前 `KaishaHardMax`）、`NinkiLong=100`、
  `b=trunc(max/15000)`、`Ninki/Long=b+200`、`KaishaHardMax+=1`、`HardEnabled[25]=2`、
  `HardName/HardGraph/HardLicenseHave/HardDay`；下一 tick 1→2 并播报。
  无在职职员时 para 不成长（开发停在前/后半）。已完成后再点开发会被拒绝。
- 日切周刷新（`0x16FF8C` 确认日切后 `HanbaiWeekly[slot][0]=0`）：日切时归档为
  `前日販売`、写入新→旧日次历史（最多 12 条）并清零；软件与自社硬件共用槽位周计。
- 信息栏/状态页：顶栏显示自社ハード名与累计台数；侧栏 `ハード人気` 按
  `HardNinki+HardUpNinki` 降序（`0x1724BF` 排序段），自社硬件完成后以 `MyHardName` 上榜；
  `自社ハード` 状态块显示状態/当日/前日/累计/人气/人气寿命/制品寿命/上限/売上累计。
- 開発人数联动：软件开发 tick 的 `develop` 取在籍職員数（席 1..capacity−1，社長不算），
  `per` 仍为 ≤2→10 / ≤4→15 / ≤6→20 / 其余 25；中途采用/升职即时影响下一 tick。
- 社员/採用（`CommonCode 6–8`、`EventMode 3`、`0x14F1AB`）：`AddBosyu` 的 6 档方法受
  事務所等级解锁（`CallHikkosi 0x1400A0` 写 `BosyuEnabled[0..5]`）：Lv.1→`[1,1,1,0,0,0]`、
  Lv.2→`[1,1,1,1,1,0]`、Lv.3→`[1,1,1,1,1,1]`；未解禁方法不可开始（UI 下拉同步隐藏）。
  选中方法扣 `THiyou`、`TDay` 日后出候補；
  候補人数与 `BosyuPoint` 阈值按 `BosyuKetteiIndex`：0→`Rndm(0,2)+2`/0、
  1→`Rndm(0,2)+4`/0、2→`Rndm(0,2)+4`/1、3→`Rndm(0,2)+5`/`Rndm(0,2)+2`、
  4→`Rndm(0,3)+6`/`Rndm(0,2)+3`、5→`Rndm(0,3)+7`/`Rndm(0,2)+4`；
  过滤 `SyainEnabled==1`、`SyainSyurui==0`、未在籍、`BosyuPoint<=阈值`
  （阈值+1 有 10% 概率，原版无下界；`0x14F54A`）、事務所等级上限 0→≤1 / 1→≤3 / 2→≤5；
  目标人数逐轮重扫命中集合、随机取一人且不重复（`0x14F400–0x14F7DB`），
  无命中轮次同样消耗一轮；特殊候補在此之后追加。
- 採用/席（`CommonCode 1`）：契約金 `SyainKeiyaku` 一次性扣款，占 `1..capacity−1`
  第一个空席；`capacity = OfficeZisyaMax[KaishaOffice]` = 5/7/9；
  事務所拡張扣 `OfficeHikkosiHiyou` 6000/25000 并 `office+1`。
- 年度末年俸（`0x17E8C5`/`0x17EA25`、`EventMode 0x14`、`KaiwaNextAction 0x18`）：
  `month1==3` 且 `day%4==3` 且 `hour==TimeDayWidth−1` 时触发，按 `HelpTalk[7]` 状态分支：
  0→置 1，显示「ゲーム振興特例法により国が年俸を負担」文本且不扣款（初年度）；
  2→置 3，仅显示资金繰り注意；1/3→置 3，显示「合計年俸 <sum>万円」并对席
  1..capacity−1 的 `SyainKyuryo` 求和一次性扣款（`Calcu(-SyainKyuryo[i],5)` 即 `Shikin +=`
  并记入 `SyusiList[5]`，无单位换算）。
  另在 1 月（`month1==1` 且 `day%4==1`）且 `HelpTalk[7]==1` 时显示一度资金繰り注意
  （`AddEvent(0x14,1,0)` 的 temp=1 变体，置 3）。`SyainKyuryo` 存于個人记录（可被昇進改写）。
- ゲームデックス出展依頼（`0x170C44`–`0x170DE4`、`AddEvent(8,0,0)`）：事務所レベル
  `KaishaOffice>=1` 且 `month1==7`、`day%4==0`（每年第 168 日）时入队；DoEvent mode 8
  （`0x150B8F`）先清 `GameDexHuman`、置 `StatusY=0`（`EventGChange(4,4)` 仅备图形），
  再按 `HelpTalk[2]` 选文本——0 时置 1 并显示初回出展依頼（`0x10997B8`），非 0 显示
  「今年も…出展いたしますか？」（`0x10997AC`），末尾 `AddKaiwa(text, TModori=0x2C)`
  打开出展ブース菜单。复刻为 `sim.gameDexTick` + `gamedex.js`：5 档
  `DexHiyou`（0/1500/6000/25000/70000 万円）、光标 0..4 环绕、0 番拒绝、
  资金不足回菜单（原版 `ModeForm 0xF`/`ModeCaption 0x34`）、接受时 `DexIndex=StatusY`、
  `Calcu(−DexHiyou)` 扣款、`DexGuest=0`（4 番）、`NewsTalk[0x3C]/[0x3D]` 标记与
  `KaishaName` 结论文案；选择期间暂停时钟（原版停在カイワ等待输入）。
- 社員個人属性 / HumanBall Para 成長（`CallBallEnd 0x13E130`、`CallNouryoku 0x141CB0`、開発ループ）：
  毎名職員に `SyainSpeed`/`SyainTaikyu`/`SyainPara[0..3]`/`SyainEduPara`/`TJobType`/`TJobMuchP`/
  `SyainJobLevel[8]` を保持。開発 tick ごとに 1/6 で体力 −1（钳 0），`HumanDevProcess += SyainSpeed`
  が 1000 に達すると `HumanBallIndex = Rndm(0,4)`（0..3）の球を生成。`GetParaPower`
  =`clamp(1,999, EduPara + trunc((Para+extra)×TPer/100) + やる気補正)`，`CallNouryoku(mode 0..3)`
  =`P0/P1/P2/P3` 的 80/20 合成；着地増分は `cc=CallNouryoku` と `Rndm(0,100)` の tier
  （cc≤15/≤25/≤70/>70，含 mode 0/1/2），再经着地補正（n≤2→cc2+30、n≤5→cc2+15，roll 逐段 +1，上限 50）；
  やる気補正仅在 `SyainJobMuchP[syain] == JobTypePoint[jobType]` 时生效，按 MuchP 1..9 往 4 元素
  临时数组（初始 0）写入 `SyainPara` 的 20/30/10/50% 组合（1→[0]、2→[1]、3→[2]、4→[3]、
  5→[2]=P3×30%、6→[0][1]、7→全项×10%、8→[0]=P0×30%、9→[0]=P0×50%）；
  `CallBallEnd`：index 0..4 → `KikakuPara[idx] += n`（999 钳），5 → `Para[4]−n`，6 → 研究データ（`KaishaData`）。
  力量奖励（`roll<bonus`，bonus 按 `SyainPara[0]` 25/50/100/250→15/13/10/8/7，体力<60 再 +(60−体力)/4）
  会把普通球转成 para[4] 球（n 封顶 6，`0x19471C` 的 `KikakuMode==0` 闸门，仅通常開発）；
  独立 10% 分支（`0x1948CC`，无 mode 闸门）在企画力高于研究データ（或 ×120% 且掷中）时
  转成研究球 index 6，增量按 `para[1]` 30/60/120 阶梯累加、方針3 再 +、`TPoint∈{0,5}` 有 1/2 概率 ×150%，
  写入 `S.kaishaData`（999 钳）；受注(mode 5)与自社硬件(7/8)同样会出研究球。
- 研修（`ModeForm 0x13`、`0x235C00`–`0x2380xx`）：`AddEdu` 行受 `EduOffice>TEnabled → 隐藏` 门禁
  （`0x684`/`0x10002660`；max office 2，故 TEnabled 3 的宇宙旅行不可达）。每次研修扣
  `EduHiyou`（`0x68C`），掷 `Rndm(0,100)`（仅供パチンコ），`EventCall[18] += 1`，
  掷 `Rndm(0, EduSuperRnd[idx])`；`superRoll==0` 或累计第 3 次研修时，若 `SyainSuperMax>0`
  则消耗 1 点并进入超成長（`LevelSuperUp=1`），否则普通。逐项 `i=0..3`：パチンコ（`EduPoint==8`）
  且 `roll≤30` 时 `gain=-3×EduPlus`，超成長 `gain=3×EduPlus`（不查 `EduPMax`），普通则
  `SyainEduPara[i] < EduPMax[idx][i]` 时 `gain=EduPlus`，否则 0；`eduPara+gain>999` 钳至 999。
  `LevelUpData[i] = ParaData(...,gain,0) − ParaData(...)`，确认时 `SyainEduPara[i] += LevelUpData[i]`；
  `HumanTairyoku -= EduPlus[idx][4]`，`≤0` 钳 0（`0x237F99`）。`SyainSuperMax` 来自
  `AddSyain.TSuperMax`（`0x3F8`），研修/来访球的超成長库存共用。
- 昇進（`ModeForm 0x1B`、入口 `0x20D271` / 完成 `0x222559`）：取
  `SyainJobLevel[syain][jobType]` 为当前等级 `level`；`level>=5` 或
  `研究データ < JobTypeLevel[jobType][level]` 时拒绝；否则扣 `KaishaData`，
  `SyainPara[i] += JobLevelPoint[JobTypePoint[jobType]][level−1][i]`（不钳制），
  `SyainJobLevel += 1`，`SyainKyuryo = trunc(SyainKyuryo×120/100)`。
  费用按职种不同：程序员 15/25/40/55、编剧 15/20/30/50、设计师 15/25/28/45、
  音响 15/25/35/50、导演 30/40/60/88、制片 35/50/77/108、硬件 40/60/90/135、
  黑客 32/64/128/256（`Lv1..4`，`TLevel0/5` 不使用）。`AddJobLevel` 32 行按 `site`
  升序每 4 行一组对应 `TPoint`（JSON 行顺非调用顺）。初始 `TJobLebel` 原样使用；
  `level=0` 在原版确认路径会以 −1 索引 `JobLevelPoint`（越界异常），复刻改为拒绝并提示（偏差）。
  同时维护全局 `SyainJobLevel[9][8]`（席×職種）：採用/昇進/離席时与个人记录同步，
  `MyHardMaxSyukka` 按席 1..8 全職種求和计入销售上限。
- 类型/内容解锁（剧情向）：`ZyanruEnabled`/`NaiyoEnabled` 初值取表 `TEnabled`
  （类型 5 项解禁：テーブルゲーム/アドベンチャー/素材集/パズル/教育，其余 1；内容 8 项解禁：
  埋蔵金/動物/ロボット/時代劇/忍者/リバーシ/ゴルフ/マラソン，其余 0）。
  类型：受注納品（`ModeForm 0x34`）置 `ZyanruNaiyoNextCheck=1`，`SIM.tick`（对应 MainProcess
  `0x17E7E4`）消费后调用 `ZyanruOK 0x1C5F20`——取席 1..capacity−1（社長席除外）全職種
  `SyainJobLevel` 的最大值 `maxLv[0..7]`，对 `Enabled<=1` 的类型满足
  `(JobPoint==0 && JobLevel==0) || maxLv[JobPoint]>=JobLevel` 时置 2。
  内容：研修完成时（`0x2361C9`）对 `Enabled==0` 的内容检查
  `NaiyoPara0==EduPoint[EduIndex]`（即该研修行的 `TPoint`）、`NaiyoPara1==SyainJobType`、
  `NaiyoPara2<=SyainJobLevel`，满足置 1；随后 `NaiyoOK 0x1AC700` 统一 1→2 并播报。
  类型/内容下拉仅列出 `Enabled>=2` 的行（开发列表门禁 `0x1F80BC`/`0x1F85B2`），
  `MyHardMaxSyukka` 也只累加 `Enabled>=2` 项的等级（分母仍为全表行数）。
- 強制球种（`KikakuEventTime[9]`）：`devBalls` 掷出 `index=Rndm(0,4)` 后，若 mode 0 且
  `eventTime[9] >= 0` 且 `Rndm(0,8)==0`，则 `index = eventTime[9]`（可产出任意球种）。
  `startProject`/受注接单将 20 元素 `eventTime` 初始化为全 0、`[9]=-1`（即默认不强制）。
- 存档/读档（`remake_spec §16.1`）：3 个手动槽位，`localStorage` 保存 JSON 快照
  （`app/version/savedAt/state`，深拷贝全部 `S`）；读档原地替换 `S` 字段以保持模块引用。
- 文件导出/导入（`save_format §2–4`）：`[CRC64 大端 8 字节] + UTF-8 JSON` 整段反復 XOR；
  CRC-64 为反相 LSB、poly `0x1DB710640`、初/终 `0xFFFFFFFF`；浏览器无 SteamID 时用
  16 字节回退密钥；导入同时接受带容器与纯 JSON，CRC 不符即拒绝。
- 暂停 / 速度切换（x1 / x4 / x16）。

## 验收（规则级一致）

**定义**：相同初始状态与操作序列下，公式、阈值、分支条件、状态迁移、边界行为一致；
**不要求**逐帧时序、Unity 随机序列、动画与美术一致。

- 运行：`node test/rules.test.js`、`node test/sales.test.js`、`node test/upgrade.test.js`、`node test/zyuchu.test.js`、`node test/release.test.js`、`node test/hardware.test.js`、`node test/hardware_info.test.js`、`node test/staff.test.js`、`node test/save.test.js`、`node test/nouryoku.test.js`、`node test/item.test.js`、`node test/dev_event.test.js`、`node test/senden.test.js`
- 覆盖：截断除法（含负数）、Rndm 范围、制作費、SigotoMax（方針 0/1/2/3）、per 表、
  40%/80%/100% 里程碑与 30 tick 停顿、完成钳制、扣款只发生一次、资金/开发量不变量；
  开发随机事件：zenkai 種子/每 tick 推进/slot0 钳制、未到 7 天不耗 RNG、触发先重置 `[3]` 再判 ≥20%、
  抽签顺序 `Rndm(0,5)→Rndm(0,100)→Rndm(0,2)`、Section A1/A2 与 B1/B2/B3 的阈值/分支/钳制、
  已触发事件不重复、`devTick` 先抽签后增长、企画开始时 `HardDevelop[hard]+1`；
  销量 U0/U1/U2、粉丝增长与倍率、单价阶梯、末期加速、季节系数、衰减下限、
  下架与 11 次冷却、结算闸门；
  宣伝：事務所过滤 5/9/12、未発売/資金/等级门禁、扣款一次、`EventCall[1]` 仅 TPoint==2、
  知名度上限门禁（实表 100 钳不可达）、期待度半上限门禁与 mode 2/5 不增、
  `HanbaiEvent[2]` 钳 20 与 `HanbaiBonus` 增量缩放/已满增量 0、5×2 的 70/95/105 边界、
  `plus<5` 分支、RNG 抽签顺序、`plus<=0` 清零、旧档数组补修、
  购买 999 上钳与报告判定、报告页首帧负下钳、合计 0 一次性提示（`HelpTalk[14]` 门禁）、
  決定折叠归零、报告合计/增长率/10 格数据、缺数组补修；
  自社硬件销量公式与粉丝表、末期加速、80/100/110% 上限帽、¥120 累计增量入账、
  硬件衰减下限（NinkiLong 20）、Long≤10 停止倒计时后持续销售、闸门；
  方向升级映射与失败→4、条生成节奏（4 tick/根）、条寿命 16 tick、`ParaTime` 自增/4 加计/8 归零、
  落地奖励区间、结算与重复提交、point=0 立即完成、升级期间开发暂停与恢复、
  来访者 `Para[5]/[6]` 追加（`SyainSyurui!=0` 门禁、`SyainKyuryo`→`AddGaichu.TPoint` 映射、100 钳）；
  道具入口 `ItemPoint` 消耗序列与扣费、mode 5 方向门禁、硬件/纳品待ち/会话中拒绝；
  道具購入（技術道具已持种类附加 1000/2000/6000/20000/48000 与 0/≥6 种边界、
  事務所附加价格、库存 99 上限、资金不足与满仓拒绝）、
  `ItemPoint==6` 使用（先扣库存、社長席/职员全员体力回满、空席跳过、研究データ不变、非 6 号拒绝）、
  バク消し（4 次递减曲线、`Para4` 封顶、研究データ扣款与不足拒绝、技術道具不扣库存）、
  炎（候选名单重建、`YoyakuHonou` 去重、試行数序列、研究データ扣款）、
  転職（候选门槛 4/5/6/7 的 Lv5 组合、自身职种排除、新职种 Lv 初始化、库存消耗、非法目标拒绝）、
  炎球成长（51 帧判定、全命中钳 50、全落空 0）；
  受注列表刷新（补件数、报酬三分支、事务所门禁、旧单当日清理、≥6 不追加）、
  接单初始化（mode 5 / sigotoMax / para 全清 / 槽位占用与拒绝）、
  开发成长（职员 HumanBall、未达标方向均匀选球、不按目标封顶、无职员不成长）、
  逐项达标完工、纳品结算（资金/研究データ/上限）、
  期限递减与过期（人气 −12 钳 0、槽位释放）、SIM 主循环集成；
  评审 4 位计分（含評審3 双掷骰）、分数→点数阶梯、statBonus、初始人气基础/阈值/组合/発売修正、
  実表 20×81 组合解码（内容优先、非零 560、型 17–19 与内容 77–80 全空、4 位点値抽查与実表 +70 生效）、
  評審后加成与封顶、GameMax 修正、寿命阶梯、槽位选择（999→−1 与自社硬件保留槽）、発売主流程；
  硬件平台初始状态与占位行隐藏、部件费/开发点、`MyHardMaxSyukka`（部件/粉丝/仅解禁的类型内容/
  社员职业/Keitai 三段乘数）、图标编号、开发入口扣款与拒绝条件、mode 7/8 完成流程、
  0→1 全常数与槽位预留、1→2 切换、第二次发行的自增前 `KaishaHardMax`；
  日切归档（前日值/日次历史封顶 12 条/清零）、日切联动、人气榜 `HardNinki+HardUpNinki`
  降序与同分按 idx 升序、自社硬件以 `MyHardName` 上榜、`status()` 各字段与 0→1/1→2 状态；
  採用費扣款与不足拒绝、事务等级解锁表（`BosyuEnabled` Lv.1/2/3）与未解禁方法拒绝、
  候補人数/`BosyuPoint` 窗口与事务等级上限、
  「阈值+1」10% 分支、模板下标顺序、社長/既在籍/非一般職排除、契約金扣款与空席分配、
  满席拒绝、事務所拡張费用/等级、年俸合计、`HelpTalk[7]` 初年度国负担不扣款、
  次年 3 月末一括扣款、1 月注意仅一次、非结算日与同日二重不扣款、
  7 月第 1 周事务等级门禁与 `HelpTalk[2]` 初回/再出展文本、翌年再触发、同年第 2 周不重复、
  出展菜单 `DexHiyou` 全表/光标环绕/拒绝/资金不足/恰好够钱/`NewsTalk` 标记/`KaishaName` 文案、
  `develop` 取職員数并即时影响 per 表；
  社員属性（`makeHuman` 字段映射、`GetParaPower` 钳 1..999、`CallNouryoku` 四模式 80/20、
  着地 tier 的 cc/roll 四档与 mode、着地補正 +1 累积与上限 50、`CallBallEnd` 加算/999 钳/Para[4] 减、
  研究球 10% 分支与 `KaishaData` 增长/999 钳、
  やる気補正 MuchP=1..9 × JobTypePoint 命中/失配与临时项、
  速度→開発プロセス→着地球的成长与 999 钳、1/6 疲劳、空席/交代记录重建；
  研修：EduOffice 门禁（office 0/2 行数 5/15，Lv2 不含 `TEnabled≥3` 行）、费用扣款、`EventCall[18]` 计数与第 3 次强制超成長、
  `TSuperRnd` 掷骰 + `SyainSuperMax` 库存消耗、パチンコ 30% 命中退化、普通 `EduPMax` 上限、
  超成長 ×3 不查上限、`ParaData` 差值落 `SyainEduPara`、体力 `TPlus4` 消耗与 0 钳、重复至 999 钳；
  強制球：`eventTime[9]>=0` 且 1/8 命中时改球种、`eventTime[9]=-1` 保持原路径、缺 `eventTime` 安全、
  `startProject` 的 20 元素初始化与 `[9]=-1`）；
  昇進：`JobLevelPoint` 的 `site` 排序与 8 组 × 4 级载荷、逐职种 `TLevel` 费用、成功时研究データ扣款、
  `SyainPara` 加法、等级 +1、月給 ×1.2 与 `salaryTotal` 反映、研究データ不足与 level 0/5 拒绝、
  Lv4→5 可升且 5 封顶、`SyainPara` 不钳制（原版准拠）、旧存档 `kyuryo` 补全；
  职业等级同步：採用/昇進/离席后 `SyainJobLevel[9][8]` 镜像与个人记录一致，
  `MyHardMaxSyukka` 的职业等级项随合计变化；
  类型/内容解锁：初始 5/8 项、0/0 特例无条件解禁、全職種最大等级判定（含非现职种）、
  受注納品标记 `SIM.tick` 单次消费、`JobPoint==0` 用 `maxLv[0]`、
  研修按课程 `TPoint`/職種/等级解锁内容并 1→2、等级不足与课程不符拒绝、下拉/上限仅计解禁项；
  CRC64 空值/确定性/单字节变化、容器长度与 XOR、存储 CRC 大端、往返、错密钥/损坏/过短拒绝、
  快照深拷贝与原地恢复（含 `S` 身份保持）、旧档缺解禁数组按表补修、缺 `HelpTalk` 补 17 项、全 0 组合表读档按 `GAME_DATA` 重建、版本/app 校验、槽位保存/读回/独立/清除、
  损坏槽拒绝、容器文件导入、纯 JSON 导入、垃圾与篡改拒绝。
- 当前结果：rules 38 / 0；sales 95 / 0；upgrade 46 / 0；zyuchu 104 / 0；release 160 / 0；hardware 104 / 0；hardware_info 43 / 0；staff 137 / 0；save 63 / 0；nouryoku 182 / 0；item 102 / 0；dev_event 50 / 0；senden 66 / 0（合计 1190）。

## 占位与待确认

- 開発量（`sigotoNow`）仍按在籍人数取 `per`（10/15/20/25）；个人属性现只驱动
  `KikakuPara` 成长（影响発売レビュー/人气）。以下 HumanBall 细节未复刻：
  球飞行 15/105 tick 的时序（改为当场结算，规则值不变）。
  職員自身 `SyainPara` 的成长来源为昇進（`ModeForm 0x1B`，已実装）与研修
  （`ModeForm 0x13`，已実装）。
- 道具使用已实装 4 バク消し / 5 炎 / 6 リポタン / 7 転職の教科書。已知偏差/未复刻：
  原版道具入口在 `0x212680` 与 `0x22B1C1` 各加一次 `KikakuItemTimeP`（双重自增），
  复刻按单次自增实现（第 2/3/4 次的使用次数曲线以单次计）；
  炎球的 `KikakuZenkaiTime[1]` 追加触发条件未复刻（slot1 的「本業予約清除」属 HumanBall 系统，
  目前 zenkaiTime 仅推进/抽签，未接球处理）；
  炎球飞行/落地动画时序与 `ParaHonou` 标记未建模（规则值在出球时结算）；
  `KaishaZisyaMax==4` 的 `cc+10` 分支在容量 5/7/9 下不可达，保留为忠实死分支。
  新社員以 `TTaikyu` 为当前体力，研修按 `EduPlus[idx][4]` 消耗且不自动回满，
  故仅 `TTaikyu>20` 的社員可持续研修，需用道具恢复。
- 採用方法 3–5 已按事務所等级解锁实装（`CallHikkosi` 写 `BosyuEnabled`，见上）。
  剧情向的类型/内容解锁已按二进制实装（`ZyanruOK`/`NaiyoOK`/研修内判定，见上）；
  解禁提示以日志文本呈现，原版 `EduNewNaiyo` 对白框未复刻。
- `EventMode 3` 特殊候補已実装：5 条（`SyainPointIndex[90..94]`，即 TPoint 90..94，
  ミスターＸ / ｱﾌﾞﾌｧﾗ国王 / 森野ｸﾏｯｸｽ / ﾁﾝﾊﾟﾝGﾌｫｰｽ / カイロくん），
  受 `EventCall[70..74]==2` 与 `BosyuKetteiIndex>=3/4/5/5/5` 门禁，追加在普通候補末尾。
  原版 `SyainPointIndex[TPoint]` 由 `AddSyain` 写入插入顺序（`0x13C847` 逆映射），
  已按表内 TPoint 反查行号，无需字面量。剧情事件尚未実装，EventCall[70..74] 默认 0，
  正常流程不会出现，规则测试直接置 2 验证。
  普通候補已按原版逐轮重扫命中集合、随机不重复抽取。
- 方向升级的条按逻辑 tick 推进（原版为渲染帧），规则节奏（每 4 tick 一根、15 tick 落地）保持不变。
- `Para[5]/[6]` 的 `GaichuKitai/GaichuTimeido` 加项已实装：提交时仅 `SyainSyurui!=0`
  的来访者生效，索引取该行 `SyainKyuryo`（特来访者行 TPoint 70..89 的值域为 0..17，
  即 `AddGaichu.TPoint`），两项各钳 100（`js/upgrade.js` `visitorBonus`）。
  `EventTime[7]/[8]` 与宣伝（`AddSenden`）均已実装，`Para[5]/[6]` 的来源至此齐全；
  但两者都不进入発売人气公式，仅在开发面板显示（`release.js` 只带 `Para[0..4]`）。
- 宣伝已按二进制实装（列表/门禁/`Para[5]/[6]`/`HanbaiEvent`/`HanbaiBonus`/`ZinkoHenka` 写入与消费）。
  `ZinkoHenka` 的消费：`KaiwaNextAction==19`（`0x20031B`）做 999 钳制并按合计分流；
  合计=0 时若 `HelpTalk[14]==0` 先弹一次性提示（`0x2008C3`，文本 `0x1109816c`，已实装），
  否则直接关闭事件；合计≠0 时置 `ZinkoBackForm=当前 ModeForm` 并打开 ModeForm 0x31。
  页面在 `KeyFlag==7`（決定キー）且 `FormUnload==1` 时（`0x2382F9`–`0x2383BD`）把增量折叠进
  `GameZinko` 后归零（`0x2384E1–0x23864A`）；`FormUnload` 由 MainProcess/_draw3/_draw4/_draw5
  在表单卸载时直接置 1（`[GameForm+0x188]`，共 9 处内联写），确认路径随后复位 0。
  事件结束旁路（`0x220FD6`）：`EventActionMode` 6/7/8 动作完成后扫描 `ZinkoHenka`，任一格非 0
  才打开 0x31 页面，全 0 则跳过。复刻流程与二进制一致：购买只上钳并判定
  （`prepareReport`），页面首帧补负下钳并组装合计/增长率/10 格（`reportData`），
  決定时折叠（`confirmHenka`），UI 为 `index.html#fanModal`，逐帧动画与 `FormTime>61`
  決定门禁已在 `js/ui.js` 以 60Hz rAF 复刻（时序常量见 `js/senden.js` `frameFlags`/`cellTextState`）。
  `FormX`（`0xB10`）标题分支已复刻（`senden.js` `reportTitle`）：`0x27A7E6`/`0x27A810`
  按 FormX==0/1 分别描「自社ファンの変化」「ファン層の世代交代」，其他值不描标题；
  但三个 0x31 打开点（`0x200AA9`/`0x2040BF`/`0x22123B`）在开页前都经 `0x10003f60`
  把 FormX 置 0，正文也不随 FormX 变化，故 ==1 为忠实保留的死分支（未新增入口）。
  `GameKakoZinko`（`0x498`）年度快照已定位并实装：MainProcess 在周计数器 `%48==0`
  （年度始，`0x1707F1`–`0x170818`）进入快照分支，先清零再对 10 格累加
  `GameZinko[i%5][i/5]`（`0x170AD6`–`0x170C2A`，不含未结算 `ZinkoHenka`）。
  复刻为 `senden.annualSnapshot`，由 `sim.advanceClock` 在 `day%48==0` 时调用；
  首年前基数 0，按原版不显示增长率。同段 `0x170C44`–`0x170DE4` 的 7 月第 1 周
  `AddEvent(8,0,0)` 已复刻触发、`HelpTalk[2]` 文本分支与出展ブース菜单（`ModeForm 0x2C`）；
  出展确认后的 `KaiwaNextAction=0xF`（`0x1FD7F0` 起重建 `KaishaBestHonsu`/`KaishaBestProject`
  的 BestList，属出展画面派生列表）与会场当日流程（访客/人气、年末新闻 `0x1099984`）、
  新闻浏览页仍未接入。
  新闻文本已解出——`0x11097ddc` 增 /
  `0x11097de4` 减，`<0>`→会社名，`HenkaMode==0` 且合计正/负时经 `AddKaiwa` 显示，待接入新闻系统。
  `ZinkoHenka` 自身按购买逐格写入（`plus<=0` 直接清零，≥105% 保留旧值）。
- `Para[6]` 的 >100 钳制在实表下不可达（宣传上限最大 80、增幅最大 20），保留为忠实死分支。
- 初始公司人气 `S.kaishaNinki` 暂取 0：独立来源的初始值未确认，见 `js/state.js` 注记。
- 自社硬件平台映射已按二进制还原：`HardPointIndex` 非字面量，cctor 建空 `int[30]`，
  `AddHard`（`0x138A30`）逐行扫描 `HardEnabled` 首个空槽并写
  `HardPointIndex[TPoint]=slot`、`HardPoint[slot]=TPoint`；本表 26 行 `TEnabled` 均非 0，
  映射为恒等。`MyHardPoint` 由 cctor 初始化为 `0x19`（`0x1CAFEA`），
  故 `HardIndex = HardPointIndex[25] = 25`（`js/hardware.js` `pointIndexOf`）。
- 硬件 `KikakuHiyou` 无独立写入点：按 CPU/メディア/携帯機 三表 `THiyou` 合计，
  开発启动时扣一次（`remake_spec §18`）。
- `MyHardMaxSyukka` 与开发下拉均按 `ZyanruEnabled/NaiyoEnabled>=2` 过滤（已实装）。
  内容解锁的中间态 `1` 在原版被技能内 `NaiyoOK` 立即提升为 `2`，复刻同样瞬态，外部不可见。
  社员职业等级由 `SyainJobLevel[9][8]`（staff.js 同步）计入。
- 日切图表移位以 `lastDay` + 日次历史（最多 12 条）近似：原版 `HanbaiChart` 的
  逐段移位属渲染数据，未复刻其内部数组结构（`js/sales.js` `rollDay()`）。
- 存档文件沿用原版容器（CRC64 + 反復 XOR、无 SteamID 时用回退密钥），但 payload 为
  复刻 JSON，**与原版存档 payload 不互通**；字段级互通（`remake_spec §16.2`）需真实
  存档样本对照 CRC/XOR 后再做，见 `js/save.js`。
- 槽位存于浏览器 `localStorage`：`file://` 下是否可用取决于浏览器；无自动存档与云同步。

## 参考文档

- `../extracted/docs/remake_spec.md`（施工图）
- `../extracted/docs/development_loop.md`、`sales_formula.md`
