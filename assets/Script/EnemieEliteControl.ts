import { _decorator } from 'cc';
import { EnemyFlight } from './EnemyFlight';
const { ccclass } = _decorator;

@ccclass('EnemieEliteControl')
export class EnemieEliteControl extends EnemyFlight {
    protected override readonly clipPrefix = 'EnemieElite';
}
