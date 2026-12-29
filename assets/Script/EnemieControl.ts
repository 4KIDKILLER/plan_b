import { _decorator, assetManager, clamp, Component, director, Director, instantiate,
    isValid, Node, Prefab, resources, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
import { EnemyFlight } from './EnemyFlight';
import { EnemieScoutControl } from './EnemieScoutControl';
import { EnemieEliteControl } from './EnemieEliteControl';
import { EnemieBossControl } from './EnemieBossControl';
const { ccclass, property } = _decorator;

@ccclass('EnemieControl')
export class EnemieControl extends Component {
    static readonly BOSS_LOADING = 'boss-loading';

    readonly eliteScoreStep = 100;
    readonly bossScoreStep = 200;

    @property(Prefab)
    private scoutPrefab: Prefab | null = null;

    @property({ min: 0.01, tooltip: '侦察机生成间隔（秒）' })
    private scoutInterval = 1;

    private elitePrefab: Prefab | null = null;
    private bossPrefab: Prefab | null = null;
    private field!: Battlefield;
    private boss?: Node;
    private waitingForBoss = false;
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
        director.once(Director.EVENT_AFTER_DRAW, this.prepareEnemies, this);
        this.schedule(() => {
            if (!this.field.missionSucceeded && this.field.score < this.bossScoreStep) {
                this.spawn(this.scoutPrefab, EnemieScoutControl);
            }
        }, this.scoutInterval);
    }

    protected onDestroy() {
        director.off(Director.EVENT_AFTER_DRAW, this.prepareEnemies, this);
        for (const template of this.templates.values()) template.destroy();
    }

    // 首帧后独立准备两种敌机，优先满足精英机。限流但完成解析，避免出场时集中处理。
    private prepareEnemies() {
        if (!this.templates.has(EnemieEliteControl)) this.loadEnemy('Elite');
        if (!this.templates.has(EnemieBossControl)) this.loadEnemy('Boss');
    }

    private loadEnemy(kind: 'Elite' | 'Boss', delay = 2) {
        const path = 'Battle/Enemie' + kind;
        const options = { preset: 'preload', priority: kind === 'Elite' ? 0 : -1, xhrTimeout: 15000, maxRetryCount: 1 };
        assetManager.loadAny({ path, type: Prefab, bundle: resources.name }, options,
            (error, prefab: Prefab) => {
                if (!isValid(this, true) || this.field.missionSucceeded) return;
                if (error) {
                    console.warn(path + ' 加载失败，将重试', error);
                    if (kind === 'Boss' && this.waitingForBoss) this.node.emit(EnemieControl.BOSS_LOADING, true);
                    this.scheduleOnce(() => this.loadEnemy(kind, Math.min(delay * 2, 30)), delay);
                } else if (kind === 'Elite') {
                    this.elitePrefab = prefab;
                } else {
                    this.bossPrefab = prefab;
                }
            });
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
            if (!this.bossPrefab && !this.templates.has(EnemieBossControl)) {
                if (!this.waitingForBoss) this.node.emit(EnemieControl.BOSS_LOADING, false);
                this.waitingForBoss = true;
                return;
            }
            this.waitingForBoss = false;
            this.boss = this.spawn(this.bossPrefab, EnemieBossControl);
            return;
        }

        if (score >= (this.eliteCount + 1) * this.eliteScoreStep) {
            const elite = this.spawn(this.elitePrefab, EnemieEliteControl)?.getComponent(EnemieEliteControl);
            if (elite) elite.spawnOrder = ++this.eliteCount;
        }
    }

    private spawn(prefab: Prefab | null, type: typeof EnemyFlight) {
        const template = this.templates.get(type);
        const enemy = prefab ? instantiate(prefab) : template && instantiate(template);
        if (!enemy) {
            // 弱网下分数可能先达到阈值，等异步加载完成再出场。
            if (type === EnemieScoutControl) console.error('未绑定侦察机预制体，且没有可用的首波模板');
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
