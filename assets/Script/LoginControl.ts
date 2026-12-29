import { _decorator, assetManager, Component, director, isValid, Label, Node, SceneAsset, sys,
    tween, Tween, UIOpacity, UITransform } from 'cc';

const { ccclass, property } = _decorator;
const GAME_SCENE = 'Start';
const RETRY_KEY = 'plan_b.retryStart';

@ccclass('LoginControl')
export class LoginControl extends Component {
    @property(UITransform)
    private artwork: UITransform | null = null;

    @property(UIOpacity)
    private startHint: UIOpacity | null = null;

    @property(Node)
    private retryHint: Node | null = null;

    private preparing = false;
    private enterRequested = false;
    private prepared: SceneAsset | null = null;
    private blink?: Tween<UIOpacity>;

    protected onEnable() {
        // 编辑器预览时可能缺少序列化引用，优先保留场景中手动绑定的组件。
        this.artwork ??= this.node.getChildByName('Artwork')?.getComponent(UITransform) ?? null;
        this.startHint ??= this.artwork?.node.getChildByName('StartHint')?.getComponent(UIOpacity) ?? null;
        this.retryHint ??= this.artwork?.node.getChildByName('RetryHint') ?? null;
        this.node.on(Node.EventType.TOUCH_END, this.login, this);
        this.node.on(Node.EventType.SIZE_CHANGED, this.fitScreen, this);
        this.fitScreen();
        if (this.startHint && !this.enterRequested && !this.retryHint?.active) {
            this.startHint.opacity = 255;
            this.blink = tween(this.startHint)
                .to(0.8, { opacity: 90 }, { easing: 'sineInOut' })
                .to(0.8, { opacity: 255 }, { easing: 'sineInOut' })
                .union().repeatForever().start();
        }
        this.enterIfReady();
    }

    protected onDisable() {
        this.blink?.stop();
        this.node.off(Node.EventType.TOUCH_END, this.login, this);
        this.node.off(Node.EventType.SIZE_CHANGED, this.fitScreen, this);
    }

    protected start() {
        if (sys.isBrowser) {
            try {
                if (sessionStorage.getItem(RETRY_KEY)) {
                    sessionStorage.removeItem(RETRY_KEY);
                    this.login();
                    return;
                }
            } catch {
                // 浏览器禁用会话存储时仍可正常点击进入。
            }
        }
        this.prepareGame();
    }

    // 提前完成下载和解析，点击时复用同一个加载任务。只有玩家确认后才激活场景。
    private prepareGame() {
        if (this.preparing || this.prepared) return;
        const bundle = assetManager.bundles.find(item => !!item.getSceneInfo(GAME_SCENE));
        if (!bundle) {
            this.allowRetry();
            return;
        }
        this.preparing = true;
        bundle.loadScene(GAME_SCENE, { xhrTimeout: 15000, maxRetryCount: 1 }, (error, scene) => {
            if (!isValid(this, true)) return;
            if (error) return this.allowRetry();
            this.preparing = false;
            this.prepared = scene;
            this.enterIfReady();
        });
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
        if (this.enterRequested) return;
        // Creator 3.8.2 断网后可能复用半解析的场景。仅在玩家主动重试时重建 Web 运行环境。
        if (sys.isBrowser && this.retryHint?.active) {
            try {
                sessionStorage.setItem(RETRY_KEY, '1');
            } catch {
                // 存储不可用时，刷新后需再次点击开始。
            }
            window.location.reload();
            return;
        }
        this.enterRequested = true;
        if (this.retryHint) this.retryHint.active = false;
        if (this.prepared) {
            this.enterIfReady();
            return;
        }
        if (this.startHint) {
            this.startHint.node.active = true;
            const label = this.startHint.getComponent(Label);
            if (label) label.string = '正在加载…';
        }
        this.prepareGame();
    }

    private enterIfReady() {
        if (!this.enterRequested || !this.prepared || !this.enabledInHierarchy) return;
        director.runScene(this.prepared);
        this.prepared = null;
    }

    private allowRetry() {
        this.preparing = false;
        this.enterRequested = false;
        if (this.startHint) this.startHint.node.active = false;
        if (this.retryHint) this.retryHint.active = true;
    }
}
