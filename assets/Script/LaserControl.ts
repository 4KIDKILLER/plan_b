import { _decorator, CCInteger, Collider2D, Component, Contact2DType, Node, Vec3 } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('LaserOneControl')
export class LaserOneControl extends Component {

    @property(CCInteger)
    speed: number = 1700

    collider: Collider2D = null
    private hit = false

    start() {
        this.collider = this.getComponent(Collider2D)
        if (this.collider) {
            this.collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this)
        }
    }

    onBeginContact() {
        // Box2D 在碰撞回调期间锁定物理世界，等到下一次 update 再销毁。
        this.hit = true
    }

    update(deltaTime: number) {
        if (this.hit) {
            this.node.destroy()
            return
        }

        const { x, y, z } = this.node.position

        this.node.setPosition(new Vec3(x, y + this.speed * deltaTime, z))

        if (this.node.position.y >= 3700) {
            this.node.destroy()
        }
    }

    protected onDestroy(): void {
        this.collider.off(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this)
    }
}

