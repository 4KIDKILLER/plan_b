import { _decorator, Button, Component, Director, director, Label, Node, tween, UITransform } from 'cc';
import { Battlefield } from './Battlefield';
import { BattleAudio } from './BattleAudio';
import { FighterJetControl } from './FighterJetControl';
import { PlayerHealth } from './PlayerHealth';
const { ccclass, property } = _decorator;

@ccclass('BattleHUD')
export class BattleHUD extends Component {
    @property(PlayerHealth)
    private player!: PlayerHealth;

    @property(Node)
    private overlay!: Node;

    @property(Node)
    private panel!: Node;

    @property(Node)
    private successBanner!: Node;

    @property(Label)
    private resultTitle!: Label;

    @property(Label)
    private killCount!: Label;

    @property(Label)
    private finalScore!: Label;

    @property(Button)
    private retryButton!: Button;

    @property(Button)
    private pauseButton!: Button;

    @property(Node)
    private settingsOverlay!: Node;

    @property(Node)
    private settingsPanel!: Node;

    @property(Button)
    private resumeButton!: Button;

    private field!: Battlefield;
    private finished = false;

    get kills() { return this.field.kills; }

    protected onLoad() {
        this.field = Battlefield.of(this.node);
    }

    protected onEnable() {
        this.field.node.on(Battlefield.RESIZED, this.layout, this);
        this.field.node.on(Battlefield.MISSION_SUCCEEDED, this.showSuccess, this);
        this.player.node.on(FighterJetControl.DEPARTED, this.finish, this);
        this.player.node.on(PlayerHealth.LIVES_CHANGED, this.onLivesChanged, this);
        this.retryButton.node.on(Button.EventType.CLICK, this.restart, this);
        this.pauseButton.node.on(Button.EventType.CLICK, this.openSettings, this);
        this.resumeButton.node.on(Button.EventType.CLICK, this.resumeGame, this);
        this.layout();
        this.onLivesChanged(this.player.lives);
    }

    protected onDisable() {
        this.field.node.off(Battlefield.RESIZED, this.layout, this);
        this.field.node.off(Battlefield.MISSION_SUCCEEDED, this.showSuccess, this);
        this.player.node.off(FighterJetControl.DEPARTED, this.finish, this);
        this.player.node.off(PlayerHealth.LIVES_CHANGED, this.onLivesChanged, this);
        this.retryButton.node.off(Button.EventType.CLICK, this.restart, this);
        this.pauseButton.node.off(Button.EventType.CLICK, this.openSettings, this);
        this.resumeButton.node.off(Button.EventType.CLICK, this.resumeGame, this);
        director.off(Director.EVENT_AFTER_PHYSICS, this.finish, this);
        this.resumeGame();
    }

    protected onDestroy() {
        if (this.finished) director.resume();
    }

    private layout() {
        this.layoutPanel(this.overlay, this.panel);
        this.layoutPanel(this.settingsOverlay, this.settingsPanel);
        const area = this.field.safeArea;
        const banner = this.successBanner.getComponent(UITransform)!;
        const scale = Math.min(1, (area.width - 32) / banner.width);
        this.successBanner.setScale(scale, scale, 1);
        this.successBanner.setPosition(area.center.x, area.yMax - banner.height * scale / 2 - 26);
    }

    private layoutPanel(overlay: Node, content: Node) {
        const { bounds, safeArea } = this.field;
        overlay.getComponent(UITransform)!.setContentSize(bounds.width, bounds.height);
        const panel = content.getComponent(UITransform)!;
        const scale = Math.min(1, safeArea.width / panel.width, safeArea.height / panel.height);
        content.setScale(scale, scale, 1);
        content.setPosition(safeArea.center.x, safeArea.center.y);
    }

    private openSettings() {
        if (this.finished || this.field.missionSucceeded || !this.player.lives || director.isPaused()) return;
        this.settingsOverlay.active = true;
        this.field.getComponent(BattleAudio)?.setMusicPaused(true);
        director.pause();
    }

    private resumeGame() {
        if (!this.settingsOverlay.active || this.finished) return;
        this.settingsOverlay.active = false;
        director.resume();
        if (this.enabledInHierarchy) this.field.getComponent(BattleAudio)?.setMusicPaused(false);
    }

    private onLivesChanged(lives: number) {
        // 本物理步的其他激光仍可能击毁敌机，统一在结算时锁定数量。
        if (lives === 0 && !this.finished && !this.field.missionSucceeded) {
            director.once(Director.EVENT_AFTER_PHYSICS, this.finish, this);
        }
    }

    private showSuccess() {
        // 同一物理步内击毁 Boss 和耗尽生命时，优先完成通关演出。
        director.off(Director.EVENT_AFTER_PHYSICS, this.finish, this);
        this.pauseButton.node.active = false;
        this.successBanner.active = true;
        const scale = this.successBanner.scale.clone();
        this.successBanner.setScale(scale.x * 0.7, scale.y * 0.7, 1);
        tween(this.successBanner).to(0.32, { scale }, { easing: 'backOut' }).start();
    }

    private finish() {
        if (this.finished) return;
        this.finished = true;
        this.pauseButton.node.active = false;
        this.settingsOverlay.active = false;
        this.successBanner.active = false;
        if (this.field.missionSucceeded) this.resultTitle.string = '任务成功';
        this.killCount.string = String(this.kills);
        this.finalScore.string = String(this.field.score);
        this.overlay.active = true;
        this.field.getComponent(BattleAudio)?.setMusicPaused(true);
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
