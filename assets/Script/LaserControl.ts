import { _decorator, CCInteger, Component, Node, Vec3 } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('LaserOneControl')
export class LaserOneControl extends Component {

    @property(CCInteger)
    speed: number = 1700

    start() {

    }

    update(deltaTime: number) {
        const { x, y, z } = this.node.position

        this.node.setPosition(new Vec3(x, y + this.speed * deltaTime, z))

        if(this.node.position.y >= 3700){
            this.node.destroy()
        }
    }
}

