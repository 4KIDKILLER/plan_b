import { _decorator, Component, Enum, instantiate, Node, Prefab, UITransform, Vec3 } from 'cc';
const { ccclass, executionOrder, property } = _decorator;

export enum LaserType {
    Azure,
    Helix,
    Solar,
}

@ccclass('PlayerWeapon')
@executionOrder(10) // 等战机完成初始定位后再发射第一轮。
export class PlayerWeapon extends Component {
    static readonly FIRED = 'player-weapon-fired';

    @property({ type: Enum(LaserType) })
    laserType = LaserType.Azure;

    @property({ min: 0.01, tooltip: '每轮射击间隔（秒）' })
    fireInterval = 0.35;

    @property(Node)
    private laserContainer: Node | null = null;

    @property(Node)
    private centerMuzzle: Node | null = null;

    @property(Node)
    private leftMuzzle: Node | null = null;

    @property(Node)
    private rightMuzzle: Node | null = null;

    @property(Prefab)
    private azurePrefab: Prefab | null = null;

    @property(Prefab)
    private helixPrefab: Prefab | null = null;

    @property(Prefab)
    private solarPrefab: Prefab | null = null;

    private container!: UITransform;
    private readonly spawnPoint = new Vec3();
    private elapsed = 0;

    upgrade() {
        if (this.laserType < LaserType.Solar) this.laserType++;
    }

    protected start() {
        const container = this.laserContainer?.getComponent(UITransform);
        if (!container || !(this.fireInterval > 0)) {
            this.enabled = false;
            throw new Error('PlayerWeapon 需要有效的激光容器和正数射击间隔');
        }
        this.container = container;
        this.fire();
    }

    protected update(dt: number) {
        this.elapsed += dt;
        if (this.elapsed < this.fireInterval) return;

        // 保留帧间余量，卡顿恢复时只发射一轮。
        this.elapsed %= this.fireInterval;
        this.fire();
    }

    private fire() {
        switch (this.laserType) {
            case LaserType.Azure:
                this.launch(this.azurePrefab, this.centerMuzzle);
                break;
            case LaserType.Helix:
                this.launch(this.helixPrefab, this.leftMuzzle);
                this.launch(this.helixPrefab, this.rightMuzzle);
                break;
            case LaserType.Solar:
                this.launch(this.solarPrefab, this.leftMuzzle);
                this.launch(this.solarPrefab, this.centerMuzzle);
                this.launch(this.solarPrefab, this.rightMuzzle);
                break;
            default:
                return;
        }
        // 多发齐射只触发一次开火音效。
        this.node.emit(PlayerWeapon.FIRED);
    }

    private launch(prefab: Prefab | null, muzzle: Node | null) {
        if (!prefab || !muzzle) {
            this.enabled = false;
            throw new Error('PlayerWeapon 缺少预制体或发射点 ' + LaserType[this.laserType]);
        }
        const laser = instantiate(prefab);
        this.container.convertToNodeSpaceAR(muzzle.worldPosition, this.spawnPoint);
        laser.setPosition(this.spawnPoint);
        this.container.node.addChild(laser);
    }
}
