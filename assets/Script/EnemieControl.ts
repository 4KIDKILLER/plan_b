import { _decorator, Component, Prefab, instantiate } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('EnemieControl')
export class EnemieControl extends Component {

    @property(Prefab)
    enemieScoutPrefab: Prefab = null

    randomInt(min: number, max: number): number {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }

    start() {
        this.schedule(() => {
            const enemieScoutInsatance = instantiate(this.enemieScoutPrefab)
            this.node.addChild(enemieScoutInsatance)
            enemieScoutInsatance.setPosition(this.randomInt(-300, 300), 700, 0)
        }, 2)
    }

    update(deltaTime: number) {

    }
}

