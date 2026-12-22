import { _decorator, clamp, instantiate, lerp, Prefab, randomRange, Rect, Vec2 } from 'cc';
import { Battlefield } from './Battlefield';
import { BossBullet } from './BossBullet';
import { EnemyFlight } from './EnemyFlight';
const { ccclass, property } = _decorator;

@ccclass('EnemieBossControl')
export class EnemieBossControl extends EnemyFlight {
    static readonly HEALTH_CHANGED = 'boss-health-changed';
    protected override readonly clipPrefix = 'EnemieBoss';

    @property(Prefab)
    private bulletPrefab!: Prefab;

    @property({ min: 0.1, tooltip: '每轮扇形弹间隔（秒）' })
    private fireInterval = 1.8;

    private readonly patrol = new Rect();
    private readonly from = new Vec2();
    private readonly to = new Vec2();
    private entering = true;
    private bendY = 0;
    private duration = 0;
    private progress = 0;
    private fireTime = 0;

    protected override onEnable() {
        super.onEnable();
        this.field.node.on(Battlefield.RESIZED, this.fitPatrol, this);
        this.fitPatrol();
        this.node.parent?.emit(EnemieBossControl.HEALTH_CHANGED, this);
    }

    protected override onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.fitPatrol, this);
        this.node.parent?.emit(EnemieBossControl.HEALTH_CHANGED, null);
        super.onDisable();
    }

    override takeHit() {
        if (!super.takeHit()) return false;
        this.node.parent?.emit(EnemieBossControl.HEALTH_CHANGED, this.alive ? this : null);
        return true;
    }

    protected override onDefeated() {
        // 此时已经计入 Boss 得分，立即结束战斗，保留击毁动画。
        this.field.completeMission();
    }

    private fitPatrol() {
        // 按缩放后的整架机身留边，顶端避开 HUD，底端不越过战场中线。
        const area = this.field.safeArea;
        const w = this.body.width * this.node.scale.x;
        const h = this.body.height * this.node.scale.y;
        const left = area.xMin + w * this.body.anchorX + 12;
        const right = area.xMax - w * (1 - this.body.anchorX) - 12;
        const top = this.field.combatTop - h * (1 - this.body.anchorY) - 12;
        const bottom = Math.max(area.center.y + h * this.body.anchorY + 12, top - 160);
        this.patrol.set(left, Math.min(bottom, top), Math.max(0, right - left), Math.max(0, top - bottom));
        const { x, y, z } = this.node.position;
        const safeX = clamp(x, this.patrol.xMin, this.patrol.xMax);
        if (this.entering) {
            // 机身底边从屏幕上沿开始，调整窗口时保留入场进度。
            const startX = this.duration ? safeX : randomRange(left, right);
            const startY = this.field.bounds.yMax + h * this.body.anchorY;
            this.from.set(startX, startY);
            this.to.set(startX, top);
            this.bendY = (startY + top) / 2;
            this.duration = (startY - top) / this.speed;
            this.applyPosition();
            return;
        }
        this.node.setPosition(safeX, clamp(y, this.patrol.yMin, top), z);
        this.chooseDestination();
    }

    private chooseDestination() {
        const { x, y } = this.node.position;
        const { xMin, xMax, yMin, yMax, width } = this.patrol;
        this.from.set(x, y);
        let nextX = randomRange(xMin, xMax);
        // 过近的随机点会让机身原地晃动，至少横移巡航宽度的四分之一。
        if (Math.abs(nextX - x) < width / 4) {
            nextX = x + (x < (xMin + xMax) / 2 ? width / 4 : -width / 4);
        }
        this.to.set(nextX, randomRange(yMin, yMax));
        this.bendY = randomRange(yMin, yMax);
        this.duration = Math.max(1.2, Vec2.distance(this.from, this.to) / this.speed);
        this.progress = 0;
    }

    private applyPosition() {
        // 二次贝塞尔曲线的控制点也在巡航区内，转向前平滑减速。
        const t = this.progress * this.progress * (3 - 2 * this.progress);
        const x = lerp(this.from.x, this.to.x, t);
        const y = lerp(lerp(this.from.y, this.bendY, t), lerp(this.bendY, this.to.y, t), t);
        this.node.setPosition(x, y, this.node.position.z);
    }

    protected override update(dt: number) {
        if (!this.alive) return;
        this.progress = Math.min(1, this.progress + dt / this.duration);
        this.applyPosition();
        if (this.progress >= 1) {
            this.entering = false;
            this.chooseDestination();
        }
        if (this.entering) return;

        this.fireTime += dt;
        if (this.fireTime >= this.fireInterval) {
            this.fireTime %= this.fireInterval;
            this.fireVolley();
        }
    }

    private fireVolley() {
        const { x, y } = this.node.position;
        const muzzleY = y - this.body.height * this.node.scale.y * this.body.anchorY + 16;
        const player = this.field.player.position;
        const aim = Math.atan2(player.y - muzzleY, player.x - x);
        const spread = 12 * Math.PI / 180;
        for (let i = -2; i <= 2; i++) {
            const bullet = instantiate(this.bulletPrefab);
            bullet.setPosition(x, muzzleY, 0);
            bullet.getComponent(BossBullet)!.launch(this, aim + i * spread);
            this.node.parent!.addChild(bullet);
        }
    }
}
