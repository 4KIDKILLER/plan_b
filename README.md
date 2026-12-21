# plan_b

使用 Cocos Creator 3.8.2 打开项目。预览完整流程时，打开 `assets/Scenes/Login.scene`，点击「登录」进入 `Start` 战斗场景。当前为本地一键进入，无需账号。

编辑器的初始预览场景保存在本机。新检出项目时，可在「项目设置 → 预览设置」中将初始预览场景设为 `Login`。

Web Mobile 构建可导入 `buildConfig.web-mobile.json`。手动创建构建任务时，勾选 `Login` 和 `Start`，将 `Login` 设为初始场景。

## 战斗场景

| 组件 | 职责和配置 |
| --- | --- |
| `Battlefield` | 挂在 Canvas 上，提供可见范围和设备安全区。战机、激光容器和敌机容器共用 Canvas 中心坐标，容器保持原点、无旋转、单位缩放。 |
| `FighterJetControl` | 处理拖拽、初始位置和边界约束。用 `bottomMargin` 调整出生时的底部间距。 |
| `PlayerHealth` | 每局 3 条命。与存活敌机接触扣 1 条命，剩余生命大于 0 时闪烁并免伤 3 秒。保护结束时仍在重叠会再次受伤。 |
| `BattleHUD` | 在安全区右下角显示剩余生命。只统计激光击毁的敌机，离屏和撞机不计入。生命耗尽后暂停并显示本局击毁数，点「再来一局」重新进入 Start。 |
| `PlayerWeapon` | 挂在 FighterJet 上。用 `laserType` 选择 Azure、Helix 或 Solar，用 `fireInterval` 设置发射间隔。发射点和预制体直接绑定在组件上。 |
| `EnemieControl` | 挂在 EnemieContainer 上。场景内的敌机组成首波编队，`rules` 中每项指定后续生成的预制体和间隔秒数。有有效规则时只执行这些规则。没有有效规则时，每种首波机型保留一个独立模板，侦察机、精英机和 Boss 分别每 1、3、10 秒生成一次。 |
| `LaserControl` | 监听物理接触。第一架接受伤害的敌机消耗该弹，激光在下一帧或完全离屏时销毁。 |
| `EnemyFlight` | 管理飞行、扣血、受击和击毁。预制体配置初始 `hp` 和 `speed`，各型号子类指定动画前缀。 |

新增敌机时可复制现有预制体，保留刚体与传感器碰撞体，使用对应型号的控制组件。动画名称由型号前缀加 `Flight`、`Hit`、`Defeat` 组成。默认循环播放 `Flight`，后两种动画单次播放。将预制体加入 `EnemieControl.rules` 即可定时生成。

## 验证

使用 Node.js 20 或更高版本，首次运行前执行 `npm ci`。TypeScript 和 Playwright 仅用于开发检查。

- `npm test` 离线检查场景、脚本、预制体和动画引用。
- `npm run typecheck` 对项目脚本执行严格类型检查。首次打开项目后，Creator 会生成所需的 `temp/tsconfig.cocos.json`。跳过引擎声明文件本身的检查。
- `npm run test:game` 使用本机 Chrome 运行 Web Mobile 调试构建，检查登录、持续刷怪、三种武器、同阵营碰撞、伤害、动画、离屏销毁、无敌闪烁、结算暂停和重开。刷怪测试在正常配置和空规则下分别移除首波，再等待至少两轮 Boss。默认读取 `build/web-mobile`，可用 `GAME_BUILD` 指定构建目录，或用 `CHROME_PATH` 指定浏览器可执行文件。
