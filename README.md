# plan_b

使用 Cocos Creator 3.8.2 打开项目。预览完整流程时，打开 `assets/Scenes/Login.scene`，轻触原画任意位置进入 `Start` 战斗场景。当前为本地一键进入，无需账号。

编辑器的初始预览场景保存在本机。新检出项目时，可在「项目设置 → 预览设置」中将初始预览场景设为 `Login`。

Web Mobile 构建可导入 `buildConfig.web-mobile.json`。手动创建构建任务时，勾选 `Login` 和 `Start`，将 `Login` 设为初始场景。发布配置已启用 MD5 缓存。部署时可以给文件名带版本哈希的资源设置长期缓存，入口 HTML 和没有版本号的文件应允许浏览器重新验证。

## 手机浏览器的场景加载

详见 [Login 到 Start 场景加载优化](docs/Login-Start-场景加载优化.md)（[PDF 阅读版](output/pdf/Login-Start-场景加载优化.pdf)）。文档包含资源拆分、进场时序、弱网恢复、实测结果和真机验收步骤。

`LoginControl` 在登录页用 `Bundle.loadScene` 提前加载并解析 Start。轻触时若仍在加载，原位置显示「正在加载…」，重复点击共用同一次请求。加载完成后通过 `director.runScene` 进入战斗。Creator 3.8.2 在依赖请求失败后可能复用不完整的场景数据。Web 版点击重试会刷新页面并自动继续进场，浏览器禁用会话存储时需要再点击一次开始。持续断网时不会自动反复刷新。

Start 保留首波侦察机、玩家、界面和短音效等开局依赖。精英机、Boss 和背景音乐放在 `assets/resources/Battle`，由脚本在首帧后加载。请保持场景中 `BattleMusic` 的 Clip 为空，避免再次让音乐阻塞进场。两种敌机独立限速加载，失败后退避重试。若到达 Boss 分数时资源仍未就绪，顶栏会提示加载状态，准备好后自动出场。

## 战斗场景

进入战斗后，`Canvas/BattleMusic` 循环播放 `assets/resources/Battle/battle-music.wav`。静音开局时等开启音效后再加载音乐。点左上角的暂停按钮可暂停战斗和音乐并打开设置，点「继续游戏」从原进度恢复。结算时音乐停止，重开后从头播放。设置中的音效开关同时控制背景音乐、激光声和爆炸声。拖动滑块或点按轨道可选择 1–10 档，默认开启、10 档。关闭音效会保留音量，重新开局和下次启动会读取本机保存的设置。

每局从 0 分、单发激光开始，顶部显示本局得分。黄条对应玩家的 3 条生命。仅在 Boss 存活时显示其等级、名称和红色血条。

| 敌机 | 生命值 | 击毁得分 | 出场规则 |
| --- | ---: | ---: | --- |
| Scout 侦察机 | 2 | 10 | 首波出现，之后每秒 1 架。 |
| Elite 精英机 | 5 | 50 | 100 分出场，击毁后掉落升级徽章。 |
| Boss 重装首领机 | 36 | 200 | 200 分出场，停止生成其他敌机。击毁即通关。 |

驾驶战机碰到徽章后才会升级武器。精英机的掉落按出场顺序计算，通关前只会遇到第 1 架，漏掉的道具不会补发。

击毁首个 Boss 时计入 200 分和 1 架击毁数，立即停止刷怪、开火、拖拽和伤害判定。顶部显示「任务成功」，战机点火加速向上飞离，尾焰完全离开屏幕后再暂停并显示得分和击毁数。退出动画期间不能打开设置。若同一物理步中击毁 Boss 并耗尽生命，优先判定通关。点「再来一局」重置本局进度。

Boss 从屏幕顶部缓慢飞入，入场期间不开火。整架机身进入顶栏下方后，Boss 在上半屏随机巡航，每 1.8 秒向玩家当前位置发射一轮 5 颗扇形弹，弹道间隔 12°。中间一颗瞄准玩家发射时的位置，玩家可以侧移躲避。击毁 Boss 后场上剩余的 Boss 子弹失效并消失。

| 组件 | 职责和配置 |
| --- | --- |
| `Battlefield` | 挂在 Canvas 上，提供可见范围和设备安全区，分别记录本局得分和击毁数。战机、激光容器和敌机容器共用 Canvas 中心坐标，容器保持原点、无旋转、单位缩放。 |
| `FighterJetControl` | 处理拖拽、初始位置和边界约束。用 `bottomMargin` 调整出生时的底部间距，通关后驱动尾焰和离场动画。 |
| `PlayerHealth` | 每局 3 条命。撞机或被 Boss 子弹命中扣 1 条命，剩余生命大于 0 时闪烁并免伤 3 秒。两类伤害共用无敌时间，保护结束时仍与敌机重叠会再次受伤。 |
| `BattleHUD` | 管理暂停、设置、任务成功提示和胜负结算。生命耗尽后暂停并显示本局得分和击毁数，点「再来一局」重新进入 Start。击毁数只统计激光击毁的敌机，离屏和撞机不计入。 |
| `BattleStatus` | 根据安全区放置顶部暂停按钮、得分和血条。战机剩余生命只显示在顶部金色血条中。监听 Boss 出场、受击和击毁，更新红色血条。 |
| `PlayerWeapon` | 挂在 FighterJet 上。武器从 Azure 单发升为 Helix 双发，再升为 Solar 三发，最高三级。用 `fireInterval` 设置发射间隔。 |
| `WeaponUpgrade` | 控制徽章下落与拾取。每个道具只升级一次，无敌期间也能拾取。离屏后自动销毁。 |
| `EnemieControl` | 挂在 EnemieContainer 上，绑定侦察机，后台加载精英机和 Boss。`scoutInterval` 控制侦察机生成间隔，`eliteScoreStep` 和 `bossScoreStep` 设置精英机和 Boss 的出场分数。 |
| `EnemieEliteControl` | 在精英机的预制体上绑定 `upgradePrefab`，按 `spawnOrder` 判断击毁时是否掉落道具。 |
| `EnemieBossControl` | 根据顶栏与机身大小计算巡航区域。Boss 预制体上的 `speed` 控制入场和巡航速度，`fireInterval` 控制弹幕间隔，`bulletPrefab` 指定子弹。 |
| `BossBullet` | 控制敌方子弹方向与速度，接触玩家、完全飞出屏幕或 Boss 被击毁时销毁。 |
| `BattleSettings` | 将 `Toggle` 与 `Slider` 绑定到战斗音效，按整数档同步滑块位置、填充和数值。 |
| `BattleAudio` | 在本机保存音效开关和音量档位。开启时每轮射击播放一次激光声，每次击毁播放一次爆炸声。10 档使用原始音量，1 档为原始音量的 10%。 |
| `LaserControl` | 监听物理接触。第一架接受伤害的敌机消耗该弹，激光在下一帧或完全离屏时销毁。 |
| `EnemyFlight` | 管理飞行、扣血、受击和击毁。预制体配置生命值 `hp`、速度 `speed`、分值 `points`、等级 `level` 和名称 `displayName`，各型号子类指定动画前缀。 |

新增敌机时可复制现有预制体，保留刚体与传感器碰撞体，使用对应型号的控制组件，并在 `EnemieControl` 中配置生成条件。动画名称由型号前缀加 `Flight`、`Hit`、`Defeat` 组成。默认循环播放 `Flight`，后两种动画单次播放。

## 验证

使用 Node.js 20 或更高版本，首次运行前执行 `npm ci`。TypeScript 和 Playwright 仅用于开发检查。

- `npm test` 离线检查场景、脚本、预制体和动画引用。
- `npm run test:transition` 使用本机 Chrome 和本地临时 HTTP 服务测量 Web Mobile 调试构建。每次新建浏览器上下文，分别在 Login 出现后立即点击及停留 3 秒后点击，每组默认 3 次。可用 `PROFILES=network RUNS=1 npm run test:transition` 快速复测。支持 `GAME_BUILD` 与 `CHROME_PATH`。
  - `local` 为本地直连，`network` 模拟下行 48 Mbps 和 50 ms 延迟，`mobile` 额外模拟 CPU 降速 4 倍。模拟结果用于同机对照，实际体验需在目标手机上验证。
  - `startDrawMs` 从触摸结束计到 Start 首次触发 `EVENT_AFTER_DRAW`。`mediaMiB` 为此前完成下载的 PNG、WebP 与 WAV 响应正文总量，排除登录页 JPG、引擎和脚本。该指标与整个游戏的下载量不同。
- `npm run typecheck` 对项目脚本执行严格类型检查。首次打开项目后，Creator 会生成所需的 `temp/tsconfig.cocos.json`。跳过引擎声明文件本身的检查。
- `npm run test:game` 使用本机 Chrome 运行 Web Mobile 调试构建，检查登录、持续刷怪、三种敌机的击毁得分、顶栏、精英机和 Boss 的出场顺序、Boss 专属血条、巡航边界、连续齐射、中弹伤害、通关停刷、战机飞离、胜负结算、道具拾取和三种武器。还会检查设置面板的暂停与继续、静音、滑块调节、重开后的偏好，以及碰撞、动画、离屏销毁、无敌闪烁和结算。默认读取 `build/web-mobile`，可用 `GAME_BUILD` 指定构建目录，或用 `CHROME_PATH` 指定浏览器可执行文件。
