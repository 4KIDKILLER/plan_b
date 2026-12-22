import { _decorator, Component, Label, Node, Sprite, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
import { EnemieBossControl } from './EnemieBossControl';
import { PlayerHealth } from './PlayerHealth';
const { ccclass, property } = _decorator;

@ccclass('BattleStatus')
export class BattleStatus extends Component {
    @property(PlayerHealth)
    private player!: PlayerHealth;

    @property(Node)
    private enemies!: Node;

    @property(Label)
    private scoreValue!: Label;

    @property(Sprite)
    private playerFill!: Sprite;

    @property(Node)
    private targetBar!: Node;

    @property(Label)
    private targetName!: Label;

    @property(Sprite)
    private targetFill!: Sprite;

    private field!: Battlefield;

    protected onLoad() {
        this.field = Battlefield.of(this.node);
    }

    protected onEnable() {
        this.field.node.on(Battlefield.RESIZED, this.layout, this);
        this.field.node.on(Battlefield.ENEMY_DEFEATED, this.showScore, this);
        this.field.node.on(Battlefield.MISSION_SUCCEEDED, this.hideStatus, this);
        this.player.node.on(PlayerHealth.LIVES_CHANGED, this.showLives, this);
        this.enemies.on(EnemieBossControl.HEALTH_CHANGED, this.showBoss, this);
        this.layout();
        this.showScore();
        this.showLives(this.player.lives);
        this.showBoss(this.enemies.getComponentInChildren(EnemieBossControl));
    }

    protected onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.layout, this);
        this.field.node.off(Battlefield.ENEMY_DEFEATED, this.showScore, this);
        this.field.node.off(Battlefield.MISSION_SUCCEEDED, this.hideStatus, this);
        this.player.node.off(PlayerHealth.LIVES_CHANGED, this.showLives, this);
        this.enemies.off(EnemieBossControl.HEALTH_CHANGED, this.showBoss, this);
    }

    private layout() {
        const area = this.field.safeArea;
        const width = this.getComponent(UITransform)!.width;
        const scale = Math.min(1.2, area.width / width);
        this.node.setScale(scale, scale, 1);
        this.node.setPosition(area.xMin, area.yMax - 8);
    }

    private showScore() {
        this.scoreValue.string = String(this.field.score);
    }

    private showLives(lives: number) {
        this.playerFill.fillRange = lives / PlayerHealth.MAX_LIVES;
    }

    private hideStatus() {
        this.targetBar.active = false;
        this.node.active = false;
    }

    private showBoss(boss: EnemieBossControl | null) {
        this.targetBar.active = !!boss && boss.healthRatio > 0;
        if (!this.targetBar.active || !boss) return;
        this.targetName.string = `LV.${boss.level}  ${boss.displayName}`;
        this.targetFill.fillRange = boss.healthRatio;
    }
}
