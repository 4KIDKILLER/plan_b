import { _decorator, instantiate, Prefab } from 'cc';
import { EnemyFlight } from './EnemyFlight';
const { ccclass, property } = _decorator;

@ccclass('EnemieEliteControl')
export class EnemieEliteControl extends EnemyFlight {
    protected override readonly clipPrefix = 'EnemieElite';

    @property(Prefab)
    private upgradePrefab!: Prefab;

    protected override onDefeated() {
        // 在下一帧创建带刚体的道具，独立于敌机的击毁动画。
        this.scheduleOnce(() => {
            const upgrade = instantiate(this.upgradePrefab);
            upgrade.setPosition(this.node.position);
            this.node.parent!.addChild(upgrade);
        });
    }
}
