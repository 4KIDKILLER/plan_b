import { _decorator, Button, Color, Component, Director, director, Label, Node, Sprite, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
import { EnemyFlight } from './EnemyFlight';
import { PlayerHealth } from './PlayerHealth';
const { ccclass, property } = _decorator;

@ccclass('BattleHUD')
export class BattleHUD extends Component {
    @property(PlayerHealth)
    private player!: PlayerHealth;

    @property(Node)
    private lifeBar!: Node;

    @property([Sprite])
    private lifeIcons: Sprite[] = [];

    @property(Node)
    private overlay!: Node;

    @property(Node)
    private panel!: Node;

    @property(Label)
    private killCount!: Label;

    @property(Button)
    private retryButton!: Button;

    private field!: Battlefield;
    private kills = 0;
    private finished = false;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
    }

    protected onEnable() {
        this.field.node.on(Battlefield.RESIZED, this.layout, this);
        this.field.node.on(EnemyFlight.DEFEATED, this.recordKill, this);
        this.player.node.on(PlayerHealth.LIVES_CHANGED, this.showLives, this);
        this.retryButton.node.on(Button.EventType.CLICK, this.restart, this);
        this.layout();
        this.showLives(this.player.lives);
    }

    protected onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.layout, this);
        this.field.node.off(EnemyFlight.DEFEATED, this.recordKill, this);
        this.player.node.off(PlayerHealth.LIVES_CHANGED, this.showLives, this);
        this.retryButton.node.off(Button.EventType.CLICK, this.restart, this);
        director.off(Director.EVENT_AFTER_PHYSICS, this.finish, this);
    }

    protected onDestroy() {
        if (this.finished) director.resume();
    }

    private layout() {
        const { bounds, safeArea } = this.field;
        const bar = this.lifeBar.getComponent(UITransform)!;
        this.lifeBar.setPosition(safeArea.xMax - bar.width / 2 - 20, safeArea.yMin + bar.height / 2 + 20);
        this.overlay.getComponent(UITransform)!.setContentSize(bounds.width, bounds.height);
        const panel = this.panel.getComponent(UITransform)!;
        const scale = Math.min(1, safeArea.width / panel.width, safeArea.height / panel.height);
        this.panel.setScale(scale, scale, 1);
        this.panel.setPosition(safeArea.center.x, safeArea.center.y);
    }

    private showLives(lives: number) {
        this.lifeIcons.forEach((icon, i) => {
            icon.grayscale = i >= lives;
            icon.color = i < lives ? Color.WHITE : new Color(156, 188, 229, 95);
        });
        // 本物理步的其他激光仍可能击毁敌机，统一在结算时锁定数量。
        if (lives === 0 && !this.finished) {
            director.once(Director.EVENT_AFTER_PHYSICS, this.finish, this);
        }
    }

    private recordKill() {
        if (!this.finished) this.kills++;
    }

    private finish() {
        this.finished = true;
        this.killCount.string = String(this.kills);
        this.overlay.active = true;
        director.pause();
    }

    private restart() {
        if (!this.finished || !this.retryButton.interactable) return;
        this.retryButton.interactable = false;
        const started = director.loadScene('Start', error => {
            if (error && this.isValid) this.retryButton.interactable = true;
        });
        if (!started) this.retryButton.interactable = true;
    }
}
