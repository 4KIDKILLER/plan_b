import { _decorator, CCInteger, Component, Node, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
const { ccclass, property } = _decorator;

@ccclass('BackgroundControl')
export class BackgroundControl extends Component {
    @property(Node)
    private background01: Node | null = null;

    @property(Node)
    private background02: Node | null = null;

    @property(CCInteger)
    speed = 50;

    private field!: Battlefield;
    private tile!: UITransform;
    private offset = 0;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
        const tile = this.background02?.getComponent(UITransform);
        if (!this.background01 || !tile || !tile.height || !tile.width) {
            throw new Error('BackgroundControl 需要两张有效的背景图');
        }
        this.tile = tile;
    }

    protected onEnable() {
        this.field.node.on(Battlefield.RESIZED, this.resize, this);
        this.resize();
    }

    protected onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.resize, this);
    }

    private resize() {
        const { width, height } = this.field.bounds;
        const scale = Math.max(width / this.tile.width, height / this.tile.height);
        this.node.setScale(scale, scale, 1);
        this.positionTiles();
    }

    protected update(dt: number) {
        this.offset = (this.offset + this.speed * dt / this.node.scale.y) % this.tile.height;
        this.positionTiles();
    }

    private positionTiles() {
        this.background01!.setPosition(0, this.tile.height - this.offset, 0);
        this.tile.node.setPosition(0, -this.offset, 0);
    }
}
