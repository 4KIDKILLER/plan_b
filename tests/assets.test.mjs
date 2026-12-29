import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
const uuid = path => read(path + '.meta').uuid;
const start = read('assets/Scenes/Start.scene');
const enemies = ['Scout', 'Elite', 'Boss'];
const enemyPath = kind => (kind === 'Scout' ? 'assets/Prefab/' : 'assets/resources/Battle/') + 'Enemie' + kind + '.prefab';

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

test('战斗音乐独立循环，射击和爆炸仍使用原音效源', () => {
    const audio = script(start, 'BattleAudio');
    assert.equal(start[audio.weapon.__id__], script(start, 'PlayerWeapon'));
    assert.equal(audio.node.__id__, script(start, 'Battlefield').node.__id__);
    const source = start[audio.node.__id__]._components.map(ref => start[ref.__id__])
        .find(item => item.__type__ === 'cc.AudioSource');
    assert.equal(source?._playOnAwake, false);
    const music = start[audio.music.__id__];
    assert.equal(music.__type__, 'cc.AudioSource');
    assert.equal(start[music.node.__id__]._parent.__id__, audio.node.__id__);
    assert.equal(music._clip, null, '背景音乐不应阻塞 Start 首帧');
    assert.ok(uuid('assets/resources/Battle/battle-music.wav'));
    assert.equal(music._loop, true);
    assert.equal(music._playOnAwake, false, '先读取本机静音设置再播放');
    assert.ok(music._volume > 0 && music._volume <= 1);
    assert.equal(audio.laserShot.__uuid__, uuid('assets/Audio/laser-shot.wav'));
    assert.equal(audio.explosion.__uuid__, uuid('assets/Audio/enemy-explosion.wav'));
});

test('左上角暂停按钮、得分、玩家生命和敌机血条均绑定至顶栏', () => {
    const hud = script(start, 'BattleHUD');
    const status = script(start, 'BattleStatus');
    const resolve = ref => start[ref.__id__];
    const bar = resolve(status.node);
    const pause = resolve(hud.pauseButton);
    assert.equal(pause.__type__, 'cc.Button');
    assert.equal(resolve(resolve(pause.node)._parent), bar);
    assert.equal(resolve(pause.node)._name, 'PauseButton');
    assert.equal(resolve(status.player), resolve(hud.player));
    const healthBar = resolve(resolve(resolve(status.playerFill).node)._parent);
    assert.equal(resolve(healthBar._parent), bar, '战机血条应位于顶栏');
    assert.ok(!start.some(item => item._name === 'LifeBar'), '不再显示右下角生命图标');
    assert.equal(resolve(status.enemies), resolve(script(start, 'EnemieControl').node));
    for (const ref of [status.scoreValue, status.targetName, hud.finalScore]) {
        assert.equal(resolve(ref).__type__, 'cc.Label');
    }
    for (const [ref, image] of [[status.playerFill, 'gold-fill'], [status.targetFill, 'red-fill']]) {
        const sprite = resolve(ref);
        assert.equal(sprite._type, 3);
        assert.equal(sprite._fillType, 0);
        assert.equal(sprite._spriteFrame.__uuid__, uuid(`assets/Image/hud-${image}.png`) + '@f9941');
    }
});

test('设置面板绑定音效、开关、水平滑块及继续按钮，初始隐藏且结算层在最上方', () => {
    const hud = script(start, 'BattleHUD');
    const settings = script(start, 'BattleSettings');
    const resolve = ref => start[ref.__id__];
    const overlay = resolve(hud.settingsOverlay);
    const layers = resolve(hud.node)._children.map(resolve);
    assert.equal(resolve(hud.resumeButton).__type__, 'cc.Button');
    assert.equal(overlay._active, false);
    assert.ok(overlay._components.map(resolve).some(c => c.__type__ === 'cc.BlockInputEvents'));
    const top = layers.indexOf(resolve(script(start, 'BattleStatus').node));
    assert.ok(top >= 0 && layers.indexOf(overlay) > top);
    assert.ok(layers.indexOf(resolve(hud.overlay)) > layers.indexOf(overlay));
    assert.equal(resolve(hud.settingsPanel), resolve(settings.node));
    assert.equal(resolve(settings.audio), script(start, 'BattleAudio'));
    const toggle = resolve(settings.soundToggle);
    const slider = resolve(settings.volumeSlider);
    assert.equal(toggle.__type__, 'cc.Toggle');
    assert.equal(slider.__type__, 'cc.Slider');
    assert.equal(slider._direction, 0);
    assert.equal(resolve(settings.volumeValue).__type__, 'cc.Label');
    assert.equal(resolve(settings.volumeFill)._type, 3, '音量进度必须使用填充模式');
    for (const [ref, image] of [[toggle._checkMark, 'on'], [slider._handle, 'thumb'], [settings.volumeFill, 'fill']]) {
        assert.equal(resolve(ref)._spriteFrame.__uuid__, uuid(`assets/Image/settings-${image}.png`) + '@f9941');
    }
});

test('战机传感器、生命组件和结算按钮已接入 Start', () => {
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
    assert.equal(resolve(hud.overlay)._active, false);
    assert.equal(resolve(hud.retryButton).__type__, 'cc.Button');
    assert.equal(resolve(hud.killCount).__type__, 'cc.Label');
});

test('通关横幅和尾焰初始隐藏，喷焰在机身下层，结算标题可切换', () => {
    const resolve = ref => start[ref.__id__];
    const hud = script(start, 'BattleHUD');
    const fighter = script(start, 'FighterJetControl');
    const banner = resolve(hud.successBanner);
    const flame = resolve(resolve(fighter.afterburner).node);
    const jet = resolve(fighter.node);
    for (const [node, file] of [[banner, 'hud-success'], [flame, 'jet-afterburner']]) {
        assert.equal(node._active, false);
        const sprite = node._components.map(resolve).find(c => c.__type__ === 'cc.Sprite');
        assert.equal(sprite._spriteFrame.__uuid__, uuid(`assets/Image/${file}.png`) + '@f9941');
    }
    assert.equal(resolve(banner._parent), resolve(hud.node));
    const message = banner._children.map(resolve).flatMap(n => n._components.map(resolve))
        .find(c => c.__type__ === 'cc.Label');
    assert.equal(message._string, '任务成功');
    assert.equal(resolve(hud.resultTitle)._string, '战斗结束');
    assert.equal(resolve(flame._parent), jet);
    assert.equal(resolve(jet._children[0]), flame);
    assert.equal(resolve(fighter.afterburner)._anchorPoint.y, 1);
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

test('Start 只绑定首波侦察机，特殊敌机与音乐按需加载', () => {
    const spawner = script(start, 'EnemieControl');
    assert.ok(Number.isFinite(spawner.scoutInterval) && spawner.scoutInterval > 0);
    assert.equal(spawner.scoutPrefab.__uuid__, uuid(enemyPath('Scout')));
    const scene = JSON.stringify(start);
    for (const file of [enemyPath('Elite'), enemyPath('Boss'), 'assets/resources/Battle/battle-music.wav']) {
        assert.ok(!scene.includes(uuid(file)), file + ' 被直接引用');
    }
    const firstWave = start[spawner.node.__id__]._children.map(ref => start[ref.__id__]);
    assert.ok(firstWave.length > 0);
    for (const node of firstWave) {
        assert.equal(start[node._prefab.__id__].asset.__uuid__, spawner.scoutPrefab.__uuid__);
    }
});

test('精英机绑定升级道具，道具具有图标和碰撞传感器', () => {
    const elite = script(read(enemyPath('Elite')), 'EnemieEliteControl');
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

test('Boss 可获取玩家和顶栏位置，绑定独立的圆形传感器子弹', () => {
    const field = script(start, 'Battlefield');
    const status = script(start, 'BattleStatus');
    assert.equal(field.player.__id__, script(start, 'PlayerHealth').node.__id__);
    const topBar = start[field.topBar.__id__];
    assert.equal(topBar.__type__, 'cc.UITransform');
    assert.equal(topBar.node.__id__, status.node.__id__);
    assert.equal(start[status.targetBar.__id__]._active, false);
    const boss = script(read(enemyPath('Boss')), 'EnemieBossControl');
    const path = 'assets/Prefab/BossBullet.prefab';
    assert.equal(boss.bulletPrefab.__uuid__, uuid(path));
    assert.ok(boss.fireInterval > 0);
    const prefab = read(path);
    const bullet = script(prefab, 'BossBullet');
    assert.ok(bullet.speed > 0);
    const parts = prefab[bullet.node.__id__]._components.map(ref => prefab[ref.__id__]);
    const collider = parts.find(c => c.__type__ === 'cc.CircleCollider2D');
    assert.ok(collider?._sensor && collider._radius > 0);
    assert.ok(parts.find(c => c.__type__ === 'cc.RigidBody2D')?.bullet);
    const sprite = parts.find(c => c.__type__ === 'cc.Sprite');
    assert.equal(sprite._spriteFrame.__uuid__, uuid('assets/Image/boss-plasma.png') + '@f9941');
});

for (const kind of enemies) {
    const name = 'Enemie' + kind;
    test(`${name} 血量和速度为正，具备飞行、受击和击毁动画`, () => {
        const prefab = read(enemyPath(kind));
        const enemy = script(prefab, name + 'Control');
        assert.ok(enemy.hp > 0 && enemy.speed > 0);
        assert.equal(enemy.points, { Scout: 10, Elite: 50, Boss: 200 }[kind]);
        assert.equal(enemy.level, enemies.indexOf(kind) + 1);
        assert.ok(enemy.displayName.length > 0);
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
