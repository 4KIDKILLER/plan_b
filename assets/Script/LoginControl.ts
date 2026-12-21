import { _decorator, Component, director, Node, UITransform } from 'cc';

const { ccclass, property } = _decorator;
const GAME_SCENE = 'Start';

@ccclass('LoginControl')
export class LoginControl extends Component {
    @property(UITransform)
    private artwork: UITransform | null = null;

    @property(Node)
    private retryHint: Node | null = null;

    private loading = false;

    protected onEnable() {
        // 编辑器预览时可能缺少序列化引用，优先保留场景中手动绑定的组件。
        this.artwork ??= this.node.getChildByName('Artwork')?.getComponent(UITransform) ?? null;
        this.retryHint ??= this.artwork?.node.getChildByName('RetryHint') ?? null;
        this.node.on(Node.EventType.TOUCH_END, this.login, this);
        this.node.on(Node.EventType.SIZE_CHANGED, this.fitScreen, this);
        this.fitScreen();
    }

    protected onDisable() {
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
