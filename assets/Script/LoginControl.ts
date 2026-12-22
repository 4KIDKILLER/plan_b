import { _decorator, Component, director, Node, tween, Tween, UIOpacity, UITransform } from 'cc';

const { ccclass, property } = _decorator;
const GAME_SCENE = 'Start';

@ccclass('LoginControl')
export class LoginControl extends Component {
    @property(UITransform)
    private artwork: UITransform | null = null;

    @property(UIOpacity)
    private startHint: UIOpacity | null = null;

    @property(Node)
    private retryHint: Node | null = null;

    private loading = false;
    private blink?: Tween<UIOpacity>;

    protected onEnable() {
        // 编辑器预览时可能缺少序列化引用，优先保留场景中手动绑定的组件。
        this.artwork ??= this.node.getChildByName('Artwork')?.getComponent(UITransform) ?? null;
        this.startHint ??= this.artwork?.node.getChildByName('StartHint')?.getComponent(UIOpacity) ?? null;
        this.retryHint ??= this.artwork?.node.getChildByName('RetryHint') ?? null;
        this.node.on(Node.EventType.TOUCH_END, this.login, this);
        this.node.on(Node.EventType.SIZE_CHANGED, this.fitScreen, this);
        this.fitScreen();
        if (this.startHint && !this.loading && !this.retryHint?.active) {
            this.startHint.opacity = 255;
            this.blink = tween(this.startHint)
                .to(0.8, { opacity: 90 }, { easing: 'sineInOut' })
                .to(0.8, { opacity: 255 }, { easing: 'sineInOut' })
                .union().repeatForever().start();
        }
    }

    protected onDisable() {
        this.blink?.stop();
        this.node.off(Node.EventType.TOUCH_END, this.login, this);
        this.node.off(Node.EventType.SIZE_CHANGED, this.fitScreen, this);
    }

    protected start() {
        director.preloadScene(GAME_SCENE);
    }

    private fitScreen() {
        const canvas = this.getComponent(UITransform);
        const artwork = this.artwork;
        if (!canvas?.width || !canvas.height || !artwork?.width || !artwork.height) return;
        const x = canvas.width / artwork.width;
        const y = canvas.height / artwork.height;
        // 竖屏等比铺满，极端比例保留原画中央 78% 宽、75% 高的标题和机翼。
        const scale = Math.min(Math.max(x, y), x / 0.78, y / 0.75);
        artwork.node.setScale(scale, scale, 1);
    }

    private login() {
        if (this.loading) return;
        this.loading = true;
        this.blink?.stop();
        if (this.startHint) this.startHint.node.active = false;
        if (this.retryHint) this.retryHint.active = false;
        const started = director.loadScene(GAME_SCENE, (error) => {
            if (error && this.isValid) this.allowRetry();
        });
        if (!started) this.allowRetry();
    }

    private allowRetry() {
        this.loading = false;
        if (this.retryHint) this.retryHint.active = true;
    }
}
