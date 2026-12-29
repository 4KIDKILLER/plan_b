import { _decorator, AudioClip, AudioSource, clamp, Component, director, Director, isValid, resources, sys } from 'cc';
import { Battlefield } from './Battlefield';
import { PlayerWeapon } from './PlayerWeapon';
const { ccclass, property, requireComponent } = _decorator;
const SETTINGS_KEY = 'plan_b.battleAudio';

@ccclass('BattleAudio')
@requireComponent(AudioSource)
export class BattleAudio extends Component {
    static readonly MIN_LEVEL = 1;
    static readonly MAX_LEVEL = 10;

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

    @property(AudioSource)
    private music: AudioSource | null = null;

    private musicVolume = 0;
    private musicPaused = false;
    private firstFrameDrawn = false;
    private loadingMusic = false;
    private source!: AudioSource;
    private soundOn = true;
    private level = BattleAudio.MAX_LEVEL;

    get soundEnabled() { return this.soundOn; }
    get volumeLevel() { return this.level; }

    protected onLoad() {
        this.source = this.getComponent(AudioSource)!;
        this.music ??= this.node.getChildByName('BattleMusic')?.getComponent(AudioSource) ?? null;
        this.musicVolume = this.music?.volume ?? 0;
        try {
            const saved = sys.localStorage.getItem(SETTINGS_KEY);
            if (saved) {
                const data = JSON.parse(saved);
                if (typeof data?.soundOn === 'boolean') this.soundOn = data.soundOn;
                if (Number.isInteger(data?.level)) {
                    this.level = clamp(data.level, BattleAudio.MIN_LEVEL, BattleAudio.MAX_LEVEL);
                }
            }
        } catch {
            // 存储不可用时仍可在本局调节。
        }
        this.applyVolume();
    }

    protected onEnable() {
        this.syncMusic();
        this.weapon.node.on(PlayerWeapon.FIRED, this.playShot, this);
        this.node.on(Battlefield.ENEMY_DEFEATED, this.playExplosion, this);
    }

    protected start() {
        director.once(Director.EVENT_AFTER_DRAW, this.afterFirstFrame, this);
    }

    protected onDestroy() {
        director.off(Director.EVENT_AFTER_DRAW, this.afterFirstFrame, this);
    }

    private afterFirstFrame() {
        this.firstFrameDrawn = true;
        if (this.enabledInHierarchy) this.syncMusic();
    }

    private loadMusic() {
        if (this.loadingMusic) return;
        this.loadingMusic = true;
        resources.load('Battle/battle-music', AudioClip, (error, clip) => {
            if (!isValid(this, true) || !this.music) return;
            this.loadingMusic = false;
            if (error) {
                console.warn('背景音乐加载失败', error);
                return;
            }
            this.music.clip = clip;
            if (this.enabledInHierarchy) this.syncMusic();
        });
    }

    protected onDisable() {
        this.music?.stop();
        this.weapon.node.off(PlayerWeapon.FIRED, this.playShot, this);
        this.node.off(Battlefield.ENEMY_DEFEATED, this.playExplosion, this);
    }

    setMusicPaused(paused: boolean) {
        this.musicPaused = paused;
        this.syncMusic();
    }

    private syncMusic() {
        if (!this.music || !this.firstFrameDrawn) return;
        if (!this.soundOn || this.musicPaused) {
            if (this.music.clip) this.music.pause();
            return;
        }
        if (!this.music.clip) this.loadMusic();
        else if (!this.music.playing) this.music.play();
    }

    private applyVolume() {
        const gain = this.level / BattleAudio.MAX_LEVEL;
        this.source.volume = gain;
        if (this.music) this.music.volume = this.musicVolume * gain;
    }

    setSoundEnabled(enabled: boolean) {
        if (this.soundOn === enabled) return;
        this.soundOn = enabled;
        this.syncMusic();
        this.save();
    }

    setVolumeLevel(value: number) {
        if (!Number.isFinite(value)) return;
        const level = clamp(Math.round(value), BattleAudio.MIN_LEVEL, BattleAudio.MAX_LEVEL);
        if (this.level === level) return;
        this.level = level;
        this.applyVolume();
        this.save();
    }

    private save() {
        try {
            sys.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ soundOn: this.soundOn, level: this.level }));
        } catch {
            // 禁用了本地存储时保留内存中的设置。
        }
    }

    private playShot() {
        if (this.soundOn) this.source.playOneShot(this.laserShot, this.shotVolume);
    }

    private playExplosion() {
        if (this.soundOn) this.source.playOneShot(this.explosion, this.explosionVolume);
    }
}
