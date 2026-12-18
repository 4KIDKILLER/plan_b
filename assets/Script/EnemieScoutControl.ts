import { _decorator, Animation, CCInteger, Collider, Collider2D, Component, Contact2DType, Node, Vec3 } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('EnemieScoutControl')
export class EnemieScoutControl extends Component {

    @property(CCInteger)
    speed: number = 100

    @property(CCInteger)
    hp = 1

    collider: Collider2D = null
    private animation: Animation = null

    start() {
        this.collider = this.getComponent(Collider2D)
        if (this.collider) {
            this.collider.on(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this)
        }
        this.animation = this.getComponent(Animation)
    }

    onBeginContact() {
        if (this.hp <= 0) return

        this.hp -= 1
        if (this.hp > 0) {
            this.animation.play("EnemieScoutHit")
            return
        }

        this.removeContactListener()
        this.collider.enabled = false
        this.animation.once(Animation.EventType.FINISHED, () => {
            this.node.destroy()
        })
        this.animation.play("EnemieScoutDefeat")
    }

    update(deltaTime: number) {
        if (this.hp > 0) {
            const { x, y, z } = this.node.position
            const newY = y - deltaTime * this.speed

            this.node.setPosition(new Vec3(x, newY, z))
        }
    }

    private removeContactListener(): void {
        this.collider?.off(Contact2DType.BEGIN_CONTACT, this.onBeginContact, this)
    }

    protected onDestroy(): void {
        this.removeContactListener()
    }
}
