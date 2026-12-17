import { _decorator, Vec3, Component, EventTouch, Input, Prefab, input, Node, instantiate, CCInteger } from 'cc';
const { ccclass, property } = _decorator;

enum LaserType {
    Azure,
    Helix,
    Solar
}

@ccclass('FighterJetControl')
export class FighterJetControl extends Component {

    //发射间隔(s)
    laserGap: number = 0.35
    //发射计时器
    laserTimer: number = 0

    @property(Node)
    laserContainer: Node = null
    @property(Prefab)
    laserAzurePrefab: Node = null
    @property(Prefab)
    laserHelixPrefab: Node = null
    @property(Prefab)
    laserSolarPrefab: Node = null
    @property(CCInteger)
    laserType = LaserType.Azure

    laserAzureContainer: Node = null
    laserHelixLeft: Node = null
    laserHelixRight: Node = null

    protected start(): void {
        this.laserAzureContainer = this.node.getChildByName("LaserAzureContainer")
        
        const LaserHelixContainer = this.node.getChildByName("LaserHelixContainer")
        this.laserHelixLeft =LaserHelixContainer.getChildByName("LaserHelixLeft")
        this.laserHelixRight =LaserHelixContainer.getChildByName("LaserHelixRight")
    }

    protected onLoad(): void {
        input.on(Input.EventType.TOUCH_MOVE, this.onTouchMove, this)
    }

    onTouchMove(event: EventTouch) {
        //x min:1740 max:1740
        //y min:-560 max:560
        const { x, y, z } = this.node.position

        const position = new Vec3(x + event.getDeltaX(), y + event.getDeltaY(), z)

        this.node.setPosition(position)
    }

    sendLaser(deltaTime: number) {
        this.laserTimer += deltaTime
        if (this.laserTimer >= this.laserGap) {
            this.laserTimer = 0
            switch (this.laserType) {
                case LaserType.Azure:
                    const laserAzureInstance = instantiate(this.laserAzurePrefab)
                    this.laserContainer.addChild(laserAzureInstance)
                    laserAzureInstance.setWorldPosition(this.laserAzureContainer.getWorldPosition())
                    break;
                case LaserType.Helix:
                    const laserHelixLeftInstance = instantiate(this.laserHelixPrefab)
                    const laserHelixRightInstance = instantiate(this.laserHelixPrefab)
                    this.laserContainer.addChild(laserHelixLeftInstance)
                    this.laserContainer.addChild(laserHelixRightInstance)
                    laserHelixLeftInstance.setWorldPosition(this.laserHelixLeft.getWorldPosition())
                    laserHelixRightInstance.setWorldPosition(this.laserHelixRight.getWorldPosition())
                    break;
                case LaserType.Solar:
                    break;
            }
        }
    }


    protected update(deltaTime: number): void {
        this.sendLaser(deltaTime)
    }
}

