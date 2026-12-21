import { _decorator, clamp, Component, director, EventTouch, input, Input, UITransform, Vec2 } from 'cc';
import { Battlefield } from './Battlefield';
const { ccclass, property, requireComponent } = _decorator;

@ccclass('FighterJetControl')
@requireComponent(UITransform)
export class FighterJetControl extends Component {
    @property({ min: 0, tooltip: '开局时机身与安全区底边的距离' })
    bottomMargin = 32;

    private field!: Battlefield;
    private body!: UITransform;
    private readonly delta = new Vec2();

    protected onLoad() {
        this.field = Battlefield.of(this.node);
        this.body = this.getComponent(UITransform)!;
    }

    protected onEnable() {
        this.field.node.on(Battlefield.RESIZED, this.fitPlayer, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.fitPlayer();
    }

    protected onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.fitPlayer, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    }

    protected start() {
        const bottom = this.body.height * this.body.anchorY * this.node.scale.y;
        this.moveTo(0, this.field.safeArea.yMin + bottom + this.bottomMargin);
    }

    private fitPlayer() {
        const { x, y } = this.node.position;
        this.moveTo(x, y);
    }

    private onTouchMove(event: EventTouch) {
        if (director.isPaused()) return;
        const delta = event.getUIDelta(this.delta);
        const { x, y } = this.node.position;
        this.moveTo(x + delta.x, y + delta.y);
    }

    private moveTo(x: number, y: number) {
        const area = this.field.safeArea;
        const { width, height, anchorX, anchorY } = this.body;
        const w = width * this.node.scale.x;
        const h = height * this.node.scale.y;
        this.node.setPosition(
            clamp(x, area.xMin + w * anchorX, area.xMax - w * (1 - anchorX)),
            clamp(y, area.yMin + h * anchorY, area.yMax - h * (1 - anchorY)),
            this.node.position.z,
        );
    }
}
