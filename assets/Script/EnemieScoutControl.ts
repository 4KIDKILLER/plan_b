import { _decorator } from 'cc';
import { EnemyFlight } from './EnemyFlight';
const { ccclass } = _decorator;

@ccclass('EnemieScoutControl')
export class EnemieScoutControl extends EnemyFlight {
    protected override readonly clipPrefix = 'EnemieScout';
}
