import { _decorator, AudioClip, AudioSource, Component } from 'cc';
import { Battlefield } from './Battlefield';
import { PlayerWeapon } from './PlayerWeapon';
const { ccclass, property, requireComponent } = _decorator;

@ccclass('BattleAudio')
@requireComponent(AudioSource)
export class BattleAudio extends Component {
    @property(PlayerWeapon)
    private weapon!: PlayerWeapon;

    @property(AudioClip)
    private laserShot!: AudioClip;

    @property({ range: [0, 1, 0.01], slide: true })
    private shotVolume = 0.6;

    @property(AudioClip)
    private explosion!: AudioClip;

    @property({ range: [0, 1, 0.01], slide: true })
    private explosionVolume = 0.8;

    private source!: AudioSource;

    protected onLoad() {
        this.source = this.getComponent(AudioSource)!;
    }

    protected onEnable() {
        this.weapon.node.on(PlayerWeapon.FIRED, this.playShot, this);
        this.node.on(Battlefield.ENEMY_DEFEATED, this.playExplosion, this);
    }

    protected onDisable() {
        this.weapon.node.off(PlayerWeapon.FIRED, this.playShot, this);
        this.node.off(Battlefield.ENEMY_DEFEATED, this.playExplosion, this);
    }

    private playShot() {
        this.source.playOneShot(this.laserShot, this.shotVolume);
    }

    private playExplosion() {
        this.source.playOneShot(this.explosion, this.explosionVolume);
    }
}
