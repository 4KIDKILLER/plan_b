import { _decorator, instantiate, Prefab } from 'cc';
import { EnemyFlight } from './EnemyFlight';
const { ccclass, property } = _decorator;

@ccclass('EnemieEliteControl')
export class EnemieEliteControl extends EnemyFlight {
    protected override readonly clipPrefix = 'EnemieElite';

    @property(Prefab)
    private upgradePrefab!: Prefab;

    spawnOrder = 0;

    protected override onDefeated() {
        if (this.spawnOrder !== 1 && this.spawnOrder !== 3) return;
        // 在下一帧创建带刚体的道具，独立于敌机的击毁动画。
        this.scheduleOnce(() => {
            if (this.field.missionSucceeded) return;
            const upgrade = instantiate(this.upgradePrefab);
            upgrade.setPosition(this.node.position);
            this.node.parent!.addChild(upgrade);
        });
    }
}
