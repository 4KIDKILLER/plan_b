import { _decorator, CCInteger, Component, Node } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('BackgroundControl')
export class BackgroundControl extends Component {

    @property(Node)
    background01: Node = null
    @property(Node)
    background02: Node = null

    @property(CCInteger)
    speed = 200


    start() {
        // console.log('设计分辨率', view.getDesignResolutionSize())
        // console.log('实际可视区域', view.getVisibleSize())
        // console.log('设备窗口尺寸', screen.windowSize)
    }

    updateBackground(deltaTime: number) {
        const deltaSpeed = this.speed * deltaTime

        // 1. 读取当前坐标快照
        const { x: x1, y: y1, z: z1 } = this.background01.position
        const { x: x2, y: y2, z: z2 } = this.background02.position

        // 2. 计算本帧移动后的目标 y
        let targetY1 = y1 - deltaSpeed
        let targetY2 = y2 - deltaSpeed

        // 3. 各自判断回绕，回绕时用"对方移动后的 y"对齐
        if (targetY1 < -1280) {
            targetY1 = targetY2 + 1280
        }
        if (targetY2 < -1280) {
            targetY2 = targetY1 + 1280
        }

        // 4. 统一写入
        this.background01.setPosition(x1, targetY1, z1)
        this.background02.setPosition(x2, targetY2, z2)
    }

    update(deltaTime: number) {
        this.updateBackground(deltaTime)
    
    }
}

