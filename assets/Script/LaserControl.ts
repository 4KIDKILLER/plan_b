import { _decorator, CCInteger, Collider2D, Component, Contact2DType, isValid, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
import { EnemyFlight } from './EnemyFlight';
const { ccclass, property, requireComponent } = _decorator;

@ccclass('LaserControl')
@requireComponent(UITransform)
export class LaserControl extends Component {
    @property(CCInteger)
    speed = 1700;

    private field!: Battlefield;
    private body!: UITransform;
    private collider!: Collider2D;
    private hit = false;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
        this.body = this.getComponent(UITransform)!;
        const collider = this.getComponent(Collider2D);
        if (!collider) throw new Error(this.node.name + ' 缺少 Collider2D');
        this.collider = collider;
    }

    protected onEnable() {
        this.collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
    }

    protected onDisable() {
        this.collider.off(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this);
    }

    private onBeginContact(_self: Collider2D, other: Collider2D) {
        // 同一物理步可能收到多个接触事件。仅首次有效命中生效，下一帧再销毁。
        if (this.hit || !isValid(this.node, true)) return;
        const enemy = other.getComponent(EnemyFlight);
        if (enemy?.takeHit()) this.hit = true;
    }

    protected update(dt: number) {
        const { x, y, z } = this.node.position;
        const nextY = y + this.speed * dt;
        const bottom = nextY - this.body.height * this.body.anchorY * this.node.scale.y;
        if (this.hit || this.field.missionSucceeded || bottom >= this.field.bounds.yMax) {
            this.node.destroy();
            return;
        }
        this.node.setPosition(x, nextY, z);
    }
}
