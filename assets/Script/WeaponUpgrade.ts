import { _decorator, BoxCollider2D, clamp, Collider2D, Component, Contact2DType, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
import { PlayerWeapon } from './PlayerWeapon';
const { ccclass, property, requireComponent } = _decorator;

@ccclass('WeaponUpgrade')
@requireComponent([UITransform, BoxCollider2D])
export class WeaponUpgrade extends Component {
    @property({ min: 1, tooltip: '道具下落速度' })
    private speed = 160;

    private field!: Battlefield;
    private body!: UITransform;
    private collider!: BoxCollider2D;
    private collected = false;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
        this.body = this.getComponent(UITransform)!;
        this.collider = this.getComponent(BoxCollider2D)!;
    }

    protected onEnable() {
        this.collider.on(Contact2DType.BEGIN_CONTACT, this.collect, this);
        this.field.node.on(Battlefield.RESIZED, this.fit, this);
        this.fit();
    }

    protected onDisable() {
        this.collider.off(Contact2DType.BEGIN_CONTACT, this.collect, this);
        this.field.node.off(Battlefield.RESIZED, this.fit, this);
    }

    private fit() {
        const { x, y, z } = this.node.position;
        const { xMin, xMax } = this.field.safeArea;
        const half = this.body.width / 2;
        this.node.setPosition(clamp(x, xMin + half, xMax - half), y, z);
    }

    private collect(_self: Collider2D, other: Collider2D) {
        if (this.collected) return;
        const weapon = other.getComponent(PlayerWeapon);
        if (!weapon) return;
        this.collected = true;
        weapon.upgrade();
    }

    protected update(dt: number) {
        const { x, y, z } = this.node.position;
        const nextY = y - this.speed * dt;
        if (this.collected || nextY + this.body.height / 2 <= this.field.bounds.yMin) {
            this.node.destroy();
            return;
        }
        this.node.setPosition(x, nextY, z);
    }
}
