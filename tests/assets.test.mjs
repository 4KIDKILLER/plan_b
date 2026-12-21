import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const uuid = path => read(path + '.meta').uuid;
const start = read('assets/Scenes/Start.scene');
const enemies = ['Scout', 'Elite', 'Boss'];

// Creator 用压缩后的脚本 UUID 记录自定义组件，节点和组件之间用 __id__ 互相引用。
function script(asset, name) {
    const hex = uuid(`assets/Script/${name}.ts`).replaceAll('-', '');
    const type = hex.slice(0, 5) + Buffer.from(hex.slice(5) + '0', 'hex').toString('base64').slice(0, 18);
    const component = asset.find(item => item.__type__ === type);
    const owner = asset[component?.node?.__id__];
    assert.ok(owner?._components?.some(ref => asset[ref.__id__] === component), `${name} 未挂载`);
    return component;
}

test('Web Mobile 从 Login 启动，包含 Start 场景', () => {
    const build = read('buildConfig.web-mobile.json');
    for (const name of ['Login', 'Start']) {
        const path = `assets/Scenes/${name}.scene`;
        const entry = build.scenes.find(scene => scene.url === 'db://' + path);
        assert.equal(entry?.uuid, uuid(path), name);
        assert.equal(read(path).find(item => item.__type__ === 'cc.Scene')?._id, entry.uuid, name);
        if (name === 'Login') assert.equal(build.startScene, entry.uuid);
    }
});

test('战场、玩家控制和武器已挂载，发射点与激光容器引用有效', () => {
    script(start, 'Battlefield');
    const player = script(start, 'FighterJetControl');
    const weapon = script(start, 'PlayerWeapon');
    assert.equal(weapon.laserType, 0, '每局从一级 Azure 开始');
    assert.equal(weapon.node.__id__, player.node.__id__);
    const refs = ['laserContainer', 'centerMuzzle', 'leftMuzzle', 'rightMuzzle'];
    const nodes = refs.map(key => {
        const node = start[weapon[key]?.__id__];
        assert.equal(node?.__type__, 'cc.Node', key);
        return node;
    });
    assert.equal(new Set(nodes).size, refs.length, '发射点和容器不能重复引用同一节点');
});

test('战斗音效绑定玩家武器、战场和两段 WAV，进入场景时不自动播放', () => {
    const audio = script(start, 'BattleAudio');
    assert.equal(start[audio.weapon.__id__], script(start, 'PlayerWeapon'));
    assert.equal(audio.node.__id__, script(start, 'Battlefield').node.__id__);
    const source = start[audio.node.__id__]._components.map(ref => start[ref.__id__])
        .find(item => item.__type__ === 'cc.AudioSource');
    assert.equal(source?._playOnAwake, false);
    assert.equal(audio.laserShot.__uuid__, uuid('assets/Audio/laser-shot.wav'));
    assert.equal(audio.explosion.__uuid__, uuid('assets/Audio/enemy-explosion.wav'));
});

test('战机传感器、三条生命和结算按钮已接入 Start', () => {
    const player = script(start, 'FighterJetControl');
    const health = script(start, 'PlayerHealth');
    const hud = script(start, 'BattleHUD');
    const resolve = ref => start[ref.__id__];
    assert.equal(resolve(health.node), resolve(player.node));
    assert.equal(resolve(hud.player), health);
    const parts = resolve(player.node)._components.map(resolve);
    const body = parts.find(c => c.__type__ === 'cc.RigidBody2D');
    assert.ok(body?.enabledContactListener);
    assert.equal(body._allowSleep, false, '持续重叠时，无敌结束后仍需检测接触');
    assert.ok(parts.find(c => c.__type__ === 'cc.PolygonCollider2D')?._sensor);
    assert.ok(parts.some(c => c.__type__ === 'cc.UIOpacity'));
    assert.equal(hud.lifeIcons.length, 3);
    assert.equal(new Set(hud.lifeIcons.map(resolve)).size, 3);
    for (const icon of hud.lifeIcons.map(resolve)) {
        assert.equal(icon.__type__, 'cc.Sprite');
        assert.equal(resolve(resolve(icon.node)._parent), resolve(hud.lifeBar));
    }
    assert.equal(resolve(hud.overlay)._active, false);
    assert.equal(resolve(hud.retryButton).__type__, 'cc.Button');
    assert.equal(resolve(hud.killCount).__type__, 'cc.Label');
});

test('三种武器引用对应的激光预制体，弹体具备脚本、刚体和碰撞体', () => {
    const weapon = script(start, 'PlayerWeapon');
    for (const kind of ['Azure', 'Helix', 'Solar']) {
        const path = `assets/Prefab/Laser${kind}.prefab`;
        assert.equal(weapon[kind.toLowerCase() + 'Prefab']?.__uuid__, uuid(path), kind);
        const prefab = read(path);
        const laser = script(prefab, 'LaserControl');
        const types = prefab[laser.node.__id__]._components.map(ref => prefab[ref.__id__].__type__);
        assert.ok(types.includes('cc.RigidBody2D'), `${kind} 缺少刚体`);
        assert.ok(types.some(type => type.endsWith('Collider2D')), `${kind} 缺少碰撞体`);
    }
});

test('首波只有侦察机，三种敌机均绑定对应预制体', () => {
    const spawner = script(start, 'EnemieControl');
    assert.ok(Number.isFinite(spawner.scoutInterval) && spawner.scoutInterval > 0);
    for (const kind of enemies) {
        const prefab = spawner[kind.toLowerCase() + 'Prefab'];
        assert.equal(prefab?.__uuid__, uuid(`assets/Prefab/Enemie${kind}.prefab`), kind);
    }
    const firstWave = start[spawner.node.__id__]._children.map(ref => start[ref.__id__]);
    assert.ok(firstWave.length > 0);
    for (const node of firstWave) {
        assert.equal(start[node._prefab.__id__].asset.__uuid__, spawner.scoutPrefab.__uuid__);
    }
});

test('精英机绑定升级道具，道具具有图标和碰撞传感器', () => {
    const elite = script(read('assets/Prefab/EnemieElite.prefab'), 'EnemieEliteControl');
    const path = 'assets/Prefab/WeaponUpgrade.prefab';
    assert.equal(elite.upgradePrefab.__uuid__, uuid(path));
    const prefab = read(path);
    const upgrade = script(prefab, 'WeaponUpgrade');
    assert.ok(upgrade.speed > 0);
    const parts = prefab[upgrade.node.__id__]._components.map(ref => prefab[ref.__id__]);
    assert.ok(parts.find(c => c.__type__ === 'cc.RigidBody2D')?.enabledContactListener);
    assert.ok(parts.find(c => c.__type__ === 'cc.BoxCollider2D')?._sensor);
    const sprite = parts.find(c => c.__type__ === 'cc.Sprite');
    assert.equal(sprite._spriteFrame.__uuid__, read('assets/Image/weapon-upgrade.png.meta').subMetas.f9941.uuid);
});

for (const kind of enemies) {
    const name = 'Enemie' + kind;
    test(`${name} 血量和速度为正，具备飞行、受击和击毁动画`, () => {
        const prefab = read(`assets/Prefab/${name}.prefab`);
        const enemy = script(prefab, name + 'Control');
        assert.ok(enemy.hp > 0 && enemy.speed > 0);
        const animation = prefab.find(item => item.__type__ === 'cc.Animation' && item.node.__id__ === enemy.node.__id__);
        assert.ok(animation?.playOnLoad);
        for (const state of ['Flight', 'Hit', 'Defeat']) {
            const clip = name + state;
            const path = `assets/Animations/${kind}/${clip}.anim`;
            const id = uuid(path);
            assert.ok(read(path).some(item => item._name === clip), clip);
            assert.ok(animation._clips.some(ref => ref.__uuid__ === id), clip);
            if (state === 'Flight') assert.equal(animation._defaultClip?.__uuid__, id);
        }
    });
}
