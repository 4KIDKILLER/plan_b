import { _decorator, Component, Material, Sprite, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
const { ccclass, property } = _decorator;

@ccclass('NewBgControl')
export class NewBgControl extends Component {
    @property({ tooltip: '滚动速度（屏幕/秒）' })
    public speed: number = 0.1;

    private mat: Material | null = null;
    private scrollOffset = 0;
    private field!: Battlefield;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
    }

    protected onEnable() {
        this.field.node.on(Battlefield.RESIZED, this.coverScreen, this);
        this.coverScreen();
    }

    protected onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.coverScreen, this);
    }

    private coverScreen() {
        const { width, height } = this.field.bounds;
        const image = this.getComponent(UITransform)!;
        const scale = Math.max(width / image.width, height / image.height);
        this.node.setScale(scale, scale, 1);
    }

    start() {
        this.mat = this.getComponent(Sprite)?.getMaterialInstance(0) ?? null;
    }

    protected update(dt: number) {
        // director.pause() 会停止组件更新，恢复时只累计实际游戏时间。
        this.scrollOffset = (this.scrollOffset + this.speed * dt) % 1;
        this.mat?.setProperty('scrollOffset', this.scrollOffset);
    }
}

