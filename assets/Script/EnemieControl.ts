import { _decorator, clamp, Component, instantiate, Node, Prefab, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
import { EnemyFlight } from './EnemyFlight';
import { EnemieScoutControl } from './EnemieScoutControl';
import { EnemieEliteControl } from './EnemieEliteControl';
import { EnemieBossControl } from './EnemieBossControl';
const { ccclass, property } = _decorator;

const defaultSpawns = [
    [EnemieScoutControl, 1],
    [EnemieEliteControl, 3],
    [EnemieBossControl, 10],
] as const;

@ccclass('EnemySpawnRule')
class EnemySpawnRule {
    @property(Prefab)
    prefab: Prefab | null = null;

    @property({ min: 0.01, tooltip: '生成间隔（秒）' })
    interval = 1;
}

@ccclass('EnemieControl')
export class EnemieControl extends Component {
    @property({ type: [EnemySpawnRule], tooltip: '留空时沿用首波敌机，按侦察机 1 秒、精英 3 秒、Boss 10 秒生成' })
    rules: EnemySpawnRule[] = [];

    private field!: Battlefield;
    private readonly templates: Node[] = [];

    protected onLoad() {
        this.field = Battlefield.of(this.node);
    }

    protected onEnable() {
        this.field.node.on(Battlefield.RESIZED, this.fitEnemies, this);
    }

    protected onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.fitEnemies, this);
    }

    protected start() {
        this.layoutEnemies('initial');
        let scheduled = false;
        for (const rule of this.rules) {
            const prefab = rule?.prefab;
            if (!prefab?.data?.getComponent(EnemyFlight) || !(rule.interval > 0)) {
                console.warn('忽略无效的敌机生成规则', prefab?.name, rule?.interval);
                continue;
            }
            this.schedule(() => this.spawn(instantiate(prefab)), rule.interval);
            scheduled = true;
        }
        if (!scheduled) this.scheduleFirstWave();
    }

    private scheduleFirstWave() {
        // 旧场景或编辑器热重载可能没有 rules。保留独立模板，首波被击毁后仍能生成。
        for (const [type, interval] of defaultSpawns) {
            const source = this.node.children.find(child => child.getComponent<EnemyFlight>(type));
            if (!source) continue;
            const template = instantiate(source);
            this.templates.push(template);
            this.schedule(() => this.spawn(instantiate(template)), interval);
        }
        if (!this.templates.length) console.error('没有可用的生成规则或首波敌机，请检查 EnemieControl');
    }

    protected onDestroy() {
        for (const template of this.templates) template.destroy();
    }

    private spawn(enemy: Node) {
        this.place(enemy, 'spawn');
        this.node.addChild(enemy);
    }

    private fitEnemies() {
        this.layoutEnemies('resize');
    }

    // 初次进入时保留首波编队的横坐标。屏幕改变时只收回越界的敌机。
    private layoutEnemies(mode: 'initial' | 'resize') {
        for (const enemy of this.node.children) {
            if (enemy.getComponent(EnemyFlight)) this.place(enemy, mode);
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
