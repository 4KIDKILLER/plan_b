import { _decorator, Animation, AnimationState, CCInteger, Collider2D, Component, isValid, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
const { ccclass, property, requireComponent } = _decorator;

@ccclass('EnemyFlight')
@requireComponent([UITransform, Animation])
export class EnemyFlight extends Component {
    get alive() { return this.enabledInHierarchy && this.remainingHp > 0; }
    get healthRatio() { return this.remainingHp / this.hp; }

    @property({ type: CCInteger, min: 1 })
    speed = 200;

    @property({ type: CCInteger, min: 1, tooltip: '初始生命值' })
    hp = 1;

    @property({ type: CCInteger, min: 1, tooltip: '击毁得分' })
    points = 10;

    @property({ type: CCInteger, min: 1, tooltip: '敌机等级' })
    level = 1;

    @property({ tooltip: '顶栏显示名称' })
    displayName = '侦察机';

    protected readonly clipPrefix: string = 'Enemy';

    protected field!: Battlefield;
    protected body!: UITransform;
    private collider!: Collider2D;
    private animation!: Animation;
    private remainingHp = 0;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
        this.body = this.getComponent(UITransform)!;
        this.animation = this.getComponent(Animation)!;
        const collider = this.getComponent(Collider2D);
        if (!collider) throw new Error(this.node.name + ' 缺少 Collider2D');
        this.collider = collider;
        this.remainingHp = this.hp;
    }

    protected onEnable() {
        this.animation.on(Animation.EventType.FINISHED, this.onAnimationFinished, this);
    }

    protected onDisable() {
        this.animation.off(Animation.EventType.FINISHED, this.onAnimationFinished, this);
    }

    // 由激光统一发起判定，只有存活且实际接受伤害的敌机才消耗弹丸。
    takeHit(): boolean {
        if (!this.alive || this.field.missionSucceeded || !isValid(this.node, true)) return false;

        this.remainingHp--;
        if (this.remainingHp > 0) {
            this.animation.play(this.clipPrefix + 'Hit');
        } else {
            this.collider.enabled = false;
            this.animation.play(this.clipPrefix + 'Defeat');
            this.field.recordDefeat(this.points);
            this.onDefeated();
        }
        return true;
    }

    protected onDefeated() {}

    private onAnimationFinished(_event: string, state: AnimationState) {
        if (this.remainingHp === 0 && state.name === this.clipPrefix + 'Defeat') {
            this.node.destroy();
        } else if (this.remainingHp > 0 && state.name === this.clipPrefix + 'Hit') {
            this.animation.play();
        }
    }

    protected update(dt: number) {
        if (this.remainingHp <= 0) return;
        const { x, y, z } = this.node.position;
        const nextY = y - dt * this.speed;
        const top = nextY + this.body.height * (1 - this.body.anchorY) * this.node.scale.y;
        if (top <= this.field.bounds.yMin) {
            this.node.destroy();
            return;
        }
        this.node.setPosition(x, nextY, z);
    }
}
