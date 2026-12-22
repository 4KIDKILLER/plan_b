import { _decorator, Component, Label, Slider, Sprite, Toggle } from 'cc';
import { BattleAudio } from './BattleAudio';
const { ccclass, property } = _decorator;
const LEVEL_SPAN = BattleAudio.MAX_LEVEL - BattleAudio.MIN_LEVEL;

@ccclass('BattleSettings')
export class BattleSettings extends Component {
    @property(BattleAudio)
    private audio!: BattleAudio;

    @property(Toggle)
    private soundToggle!: Toggle;

    @property(Slider)
    private volumeSlider!: Slider;

    @property(Sprite)
    private volumeFill!: Sprite;

    @property(Label)
    private volumeValue!: Label;

    protected onEnable() {
        this.soundToggle.setIsCheckedWithoutNotify(this.audio.soundEnabled);
        this.showVolume();
        this.soundToggle.node.on(Toggle.EventType.TOGGLE, this.onToggle, this);
        this.volumeSlider.node.on('slide', this.onSlide, this);
    }

    protected onDisable() {
        this.soundToggle.node.off(Toggle.EventType.TOGGLE, this.onToggle, this);
        this.volumeSlider.node.off('slide', this.onSlide, this);
    }

    private onToggle() {
        this.audio.setSoundEnabled(this.soundToggle.isChecked);
    }

    private onSlide() {
        this.audio.setVolumeLevel(BattleAudio.MIN_LEVEL + this.volumeSlider.progress * LEVEL_SPAN);
        this.showVolume();
    }

    private showVolume() {
        // 将滑块吸附到整数档。最左端是 1 档，静音由开关独立控制。
        const level = this.audio.volumeLevel;
        const progress = (level - BattleAudio.MIN_LEVEL) / LEVEL_SPAN;
        this.volumeSlider.progress = progress;
        this.volumeFill.fillRange = progress;
        this.volumeValue.string = String(level);
    }
}
