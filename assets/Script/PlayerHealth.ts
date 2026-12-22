import { _decorator, Collider2D, Component, Contact2DType, isValid, UIOpacity } from 'cc';
import { BossBullet } from './BossBullet';
import { EnemyFlight } from './EnemyFlight';
const { ccclass, requireComponent } = _decorator;

@ccclass('PlayerHealth')
@requireComponent(UIOpacity)
export class PlayerHealth extends Component {
    static readonly MAX_LIVES = 3;
    static readonly LIVES_CHANGED = 'player-lives-changed';

    private remaining = PlayerHealth.MAX_LIVES;
    private protection = 0;
    private collider!: Collider2D;
    private opacity!: UIOpacity;

    get lives() { return this.remaining; }
    get invincible() { return this.protection > 0; }

    protected onLoad() {
        this.collider = this.getComponent(Collider2D)!;
        this.opacity = this.getComponent(UIOpacity)!;
    }

    protected onEnable() {
        this.collider.on(Contact2DType.BEGIN_CONTACT, this.onContact, this);
    }

    protected onDisable() {
        this.collider.off(Contact2DType.BEGIN_CONTACT, this.onContact, this);
        this.opacity.opacity = 255;
    }

    private onContact(_self: Collider2D, other: Collider2D) {
        const bullet = other.getComponent(BossBullet);
        if (bullet) {
            // 无敌期间也消耗碰到的子弹，避免保护结束后再次命中。
            if (!bullet.consume()) return;
        } else {
            const enemy = other.getComponent(EnemyFlight);
            if (!enemy?.alive || !isValid(enemy.node, true)) return;
        }
        if (this.invincible || !this.remaining) return;

        // 先锁定本次受伤，避免同一物理步的多个接触重复扣命。
        this.remaining--;
        if (this.remaining > 0) {
            // 无敌期间只忽略伤害，保留碰撞检测以便拾取道具。
            this.protection = 3;
            this.opacity.opacity = 65;
        } else {
            this.collider.enabled = false;
        }
        this.node.emit(PlayerHealth.LIVES_CHANGED, this.remaining);
    }

    protected update(dt: number) {
        if (!this.invincible) return;
        this.protection = Math.max(0, this.protection - dt);
        if (this.invincible) {
            this.opacity.opacity = Math.ceil(this.protection / 0.2) % 2 ? 65 : 255;
        } else {
            this.opacity.opacity = 255;
            // 重建传感器，让仍与玩家重叠的敌机重新触发接触。
            this.collider.apply();
        }
    }
}
