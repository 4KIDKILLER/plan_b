import { _decorator, clamp, Collider2D, Component, director, EventTouch, input, Input, lerp, UITransform, Vec2 } from 'cc';
import { Battlefield } from './Battlefield';
import { PlayerHealth } from './PlayerHealth';
import { PlayerWeapon } from './PlayerWeapon';
const { ccclass, property, requireComponent } = _decorator;

const IGNITION_DELAY = 1.1;
const FLIGHT_DURATION = 1.25;

@ccclass('FighterJetControl')
@requireComponent(UITransform)
export class FighterJetControl extends Component {
    static readonly DEPARTED = 'fighter-departed';

    @property({ min: 0, tooltip: '开局时机身与安全区底边的距离' })
    bottomMargin = 32;

    @property(UITransform)
    private afterburner!: UITransform;

    private field!: Battlefield;
    private body!: UITransform;
    private readonly delta = new Vec2();
    private departureTime = 0;
    private departureY = 0;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
        this.body = this.getComponent(UITransform)!;
    }

    protected onEnable() {
        this.field.node.on(Battlefield.MISSION_SUCCEEDED, this.beginDeparture, this);
        this.field.node.on(Battlefield.RESIZED, this.fitPlayer, this);
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.fitPlayer();
    }

    protected onDisable() {
        this.field.node.off(Battlefield.MISSION_SUCCEEDED, this.beginDeparture, this);
        this.field.node.off(Battlefield.RESIZED, this.fitPlayer, this);
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
    }

    protected start() {
        const bottom = this.body.height * this.body.anchorY * this.node.scale.y;
        this.moveTo(0, this.field.safeArea.yMin + bottom + this.bottomMargin);
    }

    private fitPlayer() {
        if (this.field.missionSucceeded) return;
        const { x, y } = this.node.position;
        this.moveTo(x, y);
    }

    private onTouchMove(event: EventTouch) {
        if (this.field.missionSucceeded || director.isPaused()) return;
        const delta = event.getUIDelta(this.delta);
        const { x, y } = this.node.position;
        this.moveTo(x + delta.x, y + delta.y);
    }

    private beginDeparture() {
        input.off(Input.EventType.TOUCH_MOVE, this.onTouchMove, this);
        this.getComponent(PlayerWeapon)!.enabled = false;
        this.getComponent(PlayerHealth)!.enabled = false;
        this.getComponent(Collider2D)!.enabled = false;
        this.departureY = this.node.position.y;
    }

    protected update(dt: number) {
        if (!this.field.missionSucceeded) return;
        this.departureTime += dt;
        if (this.departureTime < IGNITION_DELAY) return;

        const progress = Math.min(1, (this.departureTime - IGNITION_DELAY) / FLIGHT_DURATION);
        const flame = this.afterburner.node;
        flame.active = true;
        flame.setScale(1, 0.15 + 0.85 * Math.min(1, progress * 4), 1);

        // 终点随可见区域更新，机身和喷焰全部越过屏幕上沿才允许结算。
        const tail = Math.max(this.body.height * this.body.anchorY, this.afterburner.height - flame.position.y);
        const endY = this.field.bounds.yMax + tail * this.node.scale.y + 8;
        const { x, z } = this.node.position;
        this.node.setPosition(x, lerp(this.departureY, endY, progress * progress), z);
        if (progress >= 1) {
            this.node.active = false;
            this.node.emit(FighterJetControl.DEPARTED);
        }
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
