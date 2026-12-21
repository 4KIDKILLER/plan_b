import { _decorator, Button, Component, director, Label, Node, Tween, tween, UITransform, Vec3 } from 'cc';

const { ccclass, property } = _decorator;
const GAME_SCENE = 'Start';

@ccclass('LoginControl')
export class LoginControl extends Component {
    @property(Node)
    private background: Node | null = null;

    @property(Node)
    private content: Node | null = null;

    @property(Node)
    private fighter: Node | null = null;

    @property(Button)
    private loginButton: Button | null = null;

    @property(Label)
    private buttonLabel: Label | null = null;

    private hover?: Tween<Node>;
    private readonly restPosition = new Vec3();

    protected onEnable() {
        if (!this.loginButton || !this.buttonLabel || !this.fighter || !this.content || !this.background) {
            this.enabled = false;
            throw new Error('LoginControl 缺少场景节点或登录按钮引用');
        }
        this.loginButton.node.on(Button.EventType.CLICK, this.login, this);
        this.node.on(Node.EventType.SIZE_CHANGED, this.fitScreen, this);
        this.fitScreen();
        this.restPosition.set(this.fighter.position);
        this.hover = tween(this.fighter)
            .to(1.6, { position: this.restPosition.clone().add(new Vec3(0, 20, 0)) }, { easing: 'sineInOut' })
            .to(1.6, { position: this.restPosition }, { easing: 'sineInOut' })
            .union()
            .repeatForever()
            .start();
    }

    protected onDisable() {
        this.hover?.stop();
        this.fighter?.setPosition(this.restPosition);
        this.loginButton?.node.off(Button.EventType.CLICK, this.login, this);
        this.node.off(Node.EventType.SIZE_CHANGED, this.fitScreen, this);
    }

    protected start() {
        director.preloadScene(GAME_SCENE);
    }

    private fitScreen() {
        const canvas = this.getComponent(UITransform);
        const design = this.content?.getComponent(UITransform);
        if (!canvas || !design || !this.background) return;
        const x = canvas.width / design.width;
        const y = canvas.height / design.height;
        // 背景铺满屏幕，前景等比缩放，确保按钮始终可见。
        const cover = Math.max(x, y);
        const fit = Math.min(x, y);
        this.background.setScale(cover, cover, 1);
        design.node.setScale(fit, fit, 1);
    }

    private login() {
        if (!this.loginButton?.interactable || !this.buttonLabel) return;

        this.loginButton.interactable = false;
        this.buttonLabel.string = '加载中…';
        const started = director.loadScene(GAME_SCENE, (error) => {
            if (error && this.isValid) this.allowRetry();
        });
        if (!started) this.allowRetry();
    }

    private allowRetry() {
        if (!this.loginButton || !this.buttonLabel) return;
        this.loginButton.interactable = true;
        this.buttonLabel.string = '点击重试';
    }
}
