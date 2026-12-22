import { _decorator, Component, director, Node, Rect, ResolutionPolicy, screen, sys, UITransform, view, Widget } from 'cc';
const { ccclass, executionOrder, property } = _decorator;

// Start 的战斗节点及容器都以 Canvas 中心为原点，单位为 UI 设计坐标。
@ccclass('Battlefield')
@executionOrder(-100)
export class Battlefield extends Component {
    static readonly RESIZED = 'battlefield-resized';
    static readonly ENEMY_DEFEATED = 'enemy-defeated';
    static readonly MISSION_SUCCEEDED = 'mission-succeeded';

    @property(Node)
    player!: Node;

    @property(UITransform)
    private topBar!: UITransform;

    readonly bounds = new Rect();
    readonly safeArea = new Rect();
    private previousPolicy!: ResolutionPolicy;
    private defeated = 0;
    private totalScore = 0;
    private succeeded = false;

    get kills() { return this.defeated; }
    get score() { return this.totalScore; }
    get missionSucceeded() { return this.succeeded; }
    get combatTop() { return this.topBar.getBoundingBox().yMin; }

    recordDefeat(points: number) {
        if (this.succeeded) return;
        this.defeated++;
        this.totalScore += points;
        this.node.emit(Battlefield.ENEMY_DEFEATED, this.defeated, this.totalScore);
    }

    completeMission() {
        if (this.succeeded) return;
        this.succeeded = true;
        this.node.emit(Battlefield.MISSION_SUCCEEDED);
    }

    static of(node: Node): Battlefield {
        for (let parent = node.parent; parent; parent = parent.parent) {
            const field = parent.getComponent(Battlefield);
            if (field) return field;
        }
        throw new Error(node.name + ' 必须放在 Battlefield 下');
    }

    protected onEnable() {
        this.previousPolicy = view.getResolutionPolicy();
        view.on('canvas-resize', this.resize, this);
        this.resize();
    }

    protected onDisable() {
        view.off('canvas-resize', this.resize, this);
        view.setResolutionPolicy(this.previousPolicy);
    }

    private resize() {
        const design = view.getDesignResolutionSize();
        const viewport = screen.windowSize;
        if (!viewport.width || !viewport.height) return;

        // 长屏向上下扩展，宽屏向左右扩展，保留完整的设计战场。
        const tall = viewport.width * design.height <= viewport.height * design.width;
        view.setResolutionPolicy(tall ? ResolutionPolicy.FIXED_WIDTH : ResolutionPolicy.FIXED_HEIGHT);
        // 暂停时没有帧更新，窗口变化后需立即对齐 Canvas 和相机。
        if (director.isPaused()) this.getComponent(Widget)?.updateAlignment();

        const { width, height } = view.getVisibleSize();
        this.bounds.set(-width / 2, -height / 2, width, height);
        const safe = sys.getSafeAreaRect();
        // 部分平台在切换方向时会短暂返回无效的安全区。
        if (safe.width > 0 && safe.height > 0) {
            this.safeArea.set(safe.x - width / 2, safe.y - height / 2, safe.width, safe.height);
        } else {
            this.safeArea.set(this.bounds);
        }
        this.node.emit(Battlefield.RESIZED);
    }
}
