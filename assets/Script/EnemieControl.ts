import { _decorator, clamp, Component, instantiate, Node, Prefab, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
import { EnemyFlight } from './EnemyFlight';
import { EnemieScoutControl } from './EnemieScoutControl';
import { EnemieEliteControl } from './EnemieEliteControl';
import { EnemieBossControl } from './EnemieBossControl';
const { ccclass, property } = _decorator;

@ccclass('EnemieControl')
export class EnemieControl extends Component {
    readonly eliteScoreStep = 100;
    readonly bossScoreStep = 200;

    @property(Prefab)
    private scoutPrefab: Prefab | null = null;

    @property(Prefab)
    private elitePrefab: Prefab | null = null;

    @property(Prefab)
    private bossPrefab: Prefab | null = null;

    @property({ min: 0.01, tooltip: '侦察机生成间隔（秒）' })
    private scoutInterval = 1;

    private field!: Battlefield;
    private boss?: Node;
    private eliteCount = 0;
    private readonly templates = new Map<typeof EnemyFlight, Node>();

    protected onLoad() {
        this.field = Battlefield.of(this.node);
        // 旧场景预览可能只保留了首波节点。保留独立模板，特殊敌机不能在开局出场。
        for (const [type, prefab] of [
            [EnemieScoutControl, this.scoutPrefab],
            [EnemieEliteControl, this.elitePrefab],
            [EnemieBossControl, this.bossPrefab],
        ] as const) {
            const source = this.node.children.find(child => child.getComponent<EnemyFlight>(type));
            if (!prefab && source) this.templates.set(type, instantiate(source));
            if (type !== EnemieScoutControl && source) source.destroy();
        }
    }

    protected onEnable() {
        this.field.node.on(Battlefield.RESIZED, this.fitEnemies, this);
    }

    protected onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.fitEnemies, this);
    }

    protected start() {
        this.layoutEnemies('initial');
        this.schedule(() => {
            if (!this.field.missionSucceeded && this.field.score < this.bossScoreStep) {
                this.spawn(this.scoutPrefab, EnemieScoutControl);
            }
        }, this.scoutInterval);
    }

    protected onDestroy() {
        for (const template of this.templates.values()) template.destroy();
    }

    protected update() {
        // 在物理回调结束后清理剩余敌机和道具，不计作击毁。
        if (this.field.missionSucceeded) {
            this.unscheduleAllCallbacks();
            for (const child of this.node.children) {
                if (child !== this.boss) child.destroy();
            }
            this.enabled = false;
            return;
        }
        if (this.boss?.isValid) return;
        const score = this.field.score;
        if (score >= this.bossScoreStep) {
            this.boss = this.spawn(this.bossPrefab, EnemieBossControl);
            return;
        }

        if (score >= (this.eliteCount + 1) * this.eliteScoreStep) {
            const elite = this.spawn(this.elitePrefab, EnemieEliteControl)?.getComponent(EnemieEliteControl);
            this.eliteCount++;
            if (elite) elite.spawnOrder = this.eliteCount;
        }
    }

    private spawn(prefab: Prefab | null, type: typeof EnemyFlight) {
        const template = this.templates.get(type);
        const enemy = prefab ? instantiate(prefab) : template && instantiate(template);
        if (!enemy) {
            console.error('未绑定敌机预制体，且没有可用的首波模板', type.name);
            return;
        }
        if (type !== EnemieBossControl) this.place(enemy, 'spawn');
        this.node.addChild(enemy);
        return enemy;
    }

    private fitEnemies() {
        this.layoutEnemies('resize');
    }

    // 初次进入时保留首波编队的横坐标。屏幕改变时只收回越界的敌机。
    private layoutEnemies(mode: 'initial' | 'resize') {
        for (const enemy of this.node.children) {
            // Boss 自行计算出生点和适配后的巡航范围。
            if (enemy.getComponent(EnemyFlight) && !enemy.getComponent(EnemieBossControl)) this.place(enemy, mode);
        }
    }

    private place(enemy: Node, mode: 'initial' | 'resize' | 'spawn') {
        const box = enemy.getComponent(UITransform)!.getBoundingBox();
        const { x, y, z } = enemy.position;
        const { xMin, xMax, yMax } = this.field.bounds;
        const left = xMin + (x - box.xMin);
        const right = xMax - (box.xMax - x);
        const nextX = mode === 'spawn' ? left + Math.random() * (right - left) : clamp(x, left, right);
        const nextY = mode === 'resize' ? y : yMax + (y - box.yMin);
        enemy.setPosition(nextX, nextY, z);
    }
}
