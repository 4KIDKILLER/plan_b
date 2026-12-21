import { _decorator } from 'cc';
import { EnemyFlight } from './EnemyFlight';
const { ccclass } = _decorator;

@ccclass('EnemieBossControl')
export class EnemieBossControl extends EnemyFlight {
    protected override readonly clipPrefix = 'EnemieBoss';
}
