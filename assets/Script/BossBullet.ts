import { _decorator, CircleCollider2D, Component, isValid, UITransform, Vec2 } from 'cc';
import { Battlefield } from './Battlefield';
import type { EnemyFlight } from './EnemyFlight';
const { ccclass, property, requireComponent } = _decorator;

@ccclass('BossBullet')
@requireComponent([UITransform, CircleCollider2D])
export class BossBullet extends Component {
    @property({ min: 1, tooltip: '子弹飞行速度' })
    private speed = 380;

    private field!: Battlefield;
    private owner!: EnemyFlight;
    private readonly velocity = new Vec2();
    private radius = 0;
    private spent = false;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
        this.radius = this.getComponent(UITransform)!.width / 2;
    }

    launch(owner: EnemyFlight, angle: number) {
        this.owner = owner;
        this.velocity.set(Math.cos(angle) * this.speed, Math.sin(angle) * this.speed);
    }

    private get activeShot() {
        return !this.spent && isValid(this.owner, true) && this.owner.alive && isValid(this.node, true);
    }

    // 由玩家的碰撞回调消费；同一物理步内即使多次接触也只处理一次。
    consume() {
        if (!this.activeShot) return false;
        this.spent = true;
        return true;
    }

    protected update(dt: number) {
        const { x, y, z } = this.node.position;
        const nextX = x + this.velocity.x * dt;
        const nextY = y + this.velocity.y * dt;
        const { xMin, xMax, yMin, yMax } = this.field.bounds;
        if (!this.activeShot || nextX + this.radius < xMin || nextX - this.radius > xMax
            || nextY + this.radius < yMin || nextY - this.radius > yMax) {
            this.node.destroy();
            return;
        }
        this.node.setPosition(nextX, nextY, z);
    }
}
