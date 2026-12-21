// 在 Web Mobile 调试构建中运行真实的场景、动画和 Box2D，不修改项目资源。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

test('登录、按击毁数刷怪、拾取升级、射击、音效、生命、结算与重开', { timeout: 120000 }, async t => {
    const root = path.resolve(process.env.GAME_BUILD || 'build/web-mobile');
    const browser = await chromium.launch(process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH }
        : { channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => {
        if (msg.type() === 'error') errors.push(msg.text());
    });
    // 只在当前页面提供本地构建文件，无须开 HTTP 端口。
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (url.origin !== 'http://localhost' || !file.startsWith(root + path.sep)) return route.abort();
        if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204 });
        return route.fulfill({ path: file });
    });
    await page.goto('http://localhost/index.html');
    await page.waitForFunction(() => window.cc?.director.getScene()?.name === 'Login');
    await page.evaluate(async () => {
        const { find, UITransform } = await System.import('cc');
        const login = find('Canvas').getComponent('LoginControl');
        const artwork = find('Canvas/Artwork');
        const hint = artwork.getChildByName('RetryHint');
        // 模拟编辑器预览启用脚本时没有注入场景引用。
        login.enabled = false;
        login.artwork = login.retryHint = undefined;
        artwork.setScale(0, 0, 1);
        login.enabled = true;
        if (login.artwork !== artwork.getComponent(UITransform) || !hint || login.retryHint !== hint
            || !(artwork.scale.x > 0 && artwork.scale.x === artwork.scale.y)) {
            throw Error('登录页未恢复原画缩放或重试提示引用');
        }
    });
    await page.touchscreen.tap(180, 508);
    await page.waitForFunction(() => window.cc.director.getScene()?.name === 'Start');
    const { counts, frozen } = await page.evaluate(async () => {
        const { Animation, AudioSource, Director, Node, UIOpacity, UITransform, director, find, game, instantiate, isValid } = await System.import('cc');
        const check = (ok, message) => { if (!ok) throw Error(message); };
        const frame = () => new Promise(resolve => director.once(Director.EVENT_AFTER_DRAW, () => resolve()));
        async function until(condition, reason, timeout = 10000) {
            const deadline = performance.now() + timeout;
            while (!condition()) {
                check(performance.now() < deadline, reason);
                await frame();
            }
        }

        const player = find('Canvas/FighterJet');
        const health = player.getComponent('PlayerHealth');
        const opacity = player.getComponent(UIOpacity);
        const hud = find('Canvas/Game').getComponent('BattleHUD');
        const checkLives = lives => {
            check(health.lives === lives && hud.lifeIcons.length === 3 && hud.lifeIcons.every((icon, i) =>
                icon.grayscale === (i >= lives) && icon.color.a === (i < lives ? 255 : 95)
            ), '剩余生命显示异常，期望 ' + lives);
        };
        checkLives(3);
        check(!hud.overlay.active, '开局显示了结算面板');
        const gun = player.getComponent('PlayerWeapon');
        const spawner = find('Canvas/EnemieContainer').getComponent('EnemieControl');
        const shots = gun.laserContainer;
        const enemies = spawner.node;
        await until(() => shots.children.length && enemies.children.length, '首波敌机或首轮激光缺失');

        check(enemies.children.every(child => child.name === 'EnemieScout'), '开局只应出现侦察机');
        check(hud.kills === 0 && gun.laserType === 0, '开局击毁数或武器等级异常');
        gun.enabled = false;
        // 模拟旧预览只保留三种首波节点，未绑定新预制体字段。
        const legacy = new Node('LegacyWave');
        legacy.addComponent(spawner.constructor);
        const prefabs = [spawner.scoutPrefab, spawner.elitePrefab, spawner.bossPrefab];
        for (const prefab of prefabs) legacy.addChild(instantiate(prefab));
        enemies.parent.addChild(legacy);
        for (const child of [...enemies.children, ...shots.children]) child.destroy();
        await frame();
        check(legacy.children.every(child => child.name === 'EnemieScout'), '旧场景首波保留了特殊敌机');
        for (const child of legacy.children) child.destroy();
        const counts = { EnemieScout: 0, EnemieElite: 0, EnemieBoss: 0, WeaponUpgrade: 0 };
        const recordSpawn = node => counts[node.name]++;
        enemies.on(Node.EventType.CHILD_ADDED, recordSpawn);
        await until(() => counts.EnemieScout >= 2, '首波销毁后未持续生成侦察机');
        await until(() => legacy.getChildByName('EnemieScout'), '旧场景首波销毁后不再生成侦察机');
        legacy.destroy();
        for (const child of enemies.children) child.destroy();
        await frame();

        // 记录音效后仍调用引擎播放。
        const sounds = [];
        const playOneShot = AudioSource.prototype.playOneShot;
        AudioSource.prototype.playOneShot = function (clip, scale = 1) {
            sounds.push({ name: clip.name, volume: this.volume * scale });
            return playOneShot.call(this, clip, scale);
        };
        function expectOneSound(name, action) {
            check(sounds.length === 1 && sounds[0].name === name && sounds[0].volume > 0 && sounds[0].volume <= 1,
                action + ' 应播放一次 ' + name + '，实际 ' + JSON.stringify(sounds));
            sounds.length = 0;
        }

        async function checkVolley(index) {
            const type = ['Azure', 'Helix', 'Solar'][index];
            const names = Array(index + 1).fill('Laser' + type);
            check(gun.laserType === index, '当前武器应为 ' + type);
            sounds.length = 0;
            gun.enabled = true;
            await until(() => shots.children.length, type + ' 未发射');
            gun.enabled = false;
            check(shots.children.map(n => n.name).join() === names.join(), type + ' 发射数量或预制体错误');
            expectOneSound('laser-shot', type + ' 每轮发射');
            for (const child of shots.children) child.destroy();
            await frame();
        }

        function create(prefab, parent, y) {
            const node = instantiate(prefab);
            node.setPosition(0, y, 0);
            parent.addChild(node);
            const control = node.getComponent('EnemyFlight') || node.getComponent('LaserControl');
            control.speed = 0;
            return control;
        }
        const scout = spawner.scoutPrefab;
        function defeat(enemy) {
            for (let i = 0; i < enemy.hp; i++) check(enemy.takeHit(), '敌机未接受伤害');
            check(!enemy.takeHit(), '已击毁的敌机仍能被命中');
        }
        // 在单独容器中快速击毁侦察机，保留真实扣血、计数和生成流程，不污染刷怪统计。
        const targets = new Node('Targets');
        enemies.parent.addChild(targets);
        async function advanceTo(kills) {
            for (let i = hud.kills; i < kills; i++) defeat(create(scout, targets, 0));
            await frame();
            check(hud.kills === kills, '击毁数应为 ' + kills + '，实际 ' + hud.kills);
        }

        let extraPickup;
        await checkVolley(0);
        for (const level of [1, 2]) {
            const milestone = level * 15;
            await advanceTo(milestone - 1);
            check(counts.EnemieElite === level - 1 && !counts.EnemieBoss && counts.WeaponUpgrade === level - 1,
                '精英机、Boss 或升级道具提前出现');
            await advanceTo(milestone);
            await until(() => enemies.getChildByName('EnemieElite'), milestone + ' 击毁时没有精英机');
            const elite = enemies.getChildByName('EnemieElite');
            elite.setPosition(0, -120, 0);
            const flight = elite.getComponent('EnemyFlight');
            for (let i = 1; i < flight.hp; i++) flight.takeHit();
            const lastShot = create(gun.azurePrefab, shots, -120).node;
            await until(() => !isValid(lastShot) && enemies.getChildByName('WeaponUpgrade'), '激光击毁精英机未掉落道具');
            check(hud.kills === milestone + 1 && counts.EnemieElite === level && counts.WeaponUpgrade === level,
                '精英机生成、击毁或掉落数量异常');
            const pickup = enemies.getChildByName('WeaponUpgrade');
            const y = pickup.position.y;
            const strayShot = create(gun.azurePrefab, shots, y).node;
            await until(() => pickup.position.y < y - 20, '升级道具未向下移动');
            check(isValid(strayShot) && isValid(pickup) && gun.laserType === level - 1, '激光误触发升级道具');
            strayShot.destroy();
            if (level === 2) extraPickup = instantiate(pickup);
            pickup.setWorldPosition(player.worldPosition);
            await until(() => !isValid(pickup), '碰撞玩家后道具未消失');
            checkLives(3);
            await checkVolley(level);
            await until(() => !isValid(elite), '精英机击毁后未销毁');
        }

        await advanceTo(49);
        check(!counts.EnemieBoss && counts.EnemieElite === 2, 'Boss 提前出现或精英机重复生成');
        const survivor = enemies.getChildByName('EnemieScout');
        check(survivor, '精英机阶段停止了侦察机生成');
        for (const child of enemies.children) if (child !== survivor) child.destroy();
        await advanceTo(50);
        await until(() => enemies.getChildByName('EnemieBoss'), '50 击毁时没有 Boss');
        const boss = enemies.getChildByName('EnemieBoss');
        const before = counts.EnemieScout;
        defeat(survivor.getComponent('EnemyFlight'));
        let elapsed = 0;
        while (elapsed < spawner.scoutInterval * 1.5) {
            await frame();
            elapsed += game.deltaTime;
        }
        check(hud.kills === 51 && counts.EnemieScout === before, 'Boss 在场时仍在生成侦察机');
        defeat(boss.getComponent('EnemyFlight'));
        await until(() => !isValid(boss), 'Boss 击毁后未销毁');
        check(counts.EnemieScout === before, 'Boss 击毁动画期间提前恢复了刷怪');
        await until(() => counts.EnemieScout > before, 'Boss 销毁后未恢复侦察机生成');
        check(hud.kills === 52 && counts.EnemieBoss === 1 && counts.EnemieElite === 2 && counts.WeaponUpgrade === 2,
            'Boss 击毁后特殊敌机、掉落或击毁数量异常');
        enemies.off(Node.EventType.CHILD_ADDED, recordSpawn);
        targets.destroy();
        spawner.enabled = false;
        for (const child of enemies.children) child.destroy();
        await frame();
        const initialKills = hud.kills;
        sounds.length = 0;

        const pair = [create(scout, enemies, 0), create(scout, enemies, 0)];
        const lasers = [create(gun.azurePrefab, shots, 300), create(gun.helixPrefab, shots, 300)];
        for (let i = 0; i < 5; i++) await frame();
        check(pair.every(e => e.remainingHp === e.hp), '敌机互相扣血');
        check(lasers.every(l => isValid(l.node)), '激光互相抵消');

        const shot = lasers[0].node;
        shot.setPosition(0, 0, 0);
        await until(() => !isValid(shot), '命中后激光残留');
        check(pair.reduce((damage, enemy) => damage + enemy.hp - enemy.remainingHp, 0) === 1, '同一发激光重复结算');
        const hit = pair.find(e => e.remainingHp < e.hp);
        pair.find(e => e !== hit).node.destroy();
        const target = hit.node;
        const animation = target.getComponent(Animation);
        await until(() => animation.getState('EnemieScoutFlight').isPlaying, '受击后未恢复飞行动画');
        check(sounds.length === 0, '普通受击或直接移除敌机误播音效');
        for (let i = hit.remainingHp; i > 0; i--) {
            const solar = create(gun.solarPrefab, shots, 0).node;
            await until(() => !isValid(solar), 'Solar 未命中');
        }
        check(animation.getState('EnemieScoutDefeat').isPlaying, '未播放击毁动画');
        expectOneSound('enemy-explosion', '击毁敌机');
        await until(() => !isValid(target), '击毁后敌机残留');
        check(hud.kills === initialKills + 1, '击毁单架敌机应且只应计数一次');

        const { yMin: bottom, yMax: top } = find('Canvas').getComponent('Battlefield').bounds;
        const laser = lasers[1].node;
        const halfHeight = laser.getComponent(UITransform).getBoundingBox().height / 2;
        laser.setPosition(0, top + halfHeight - 2, 0);
        await frame();
        check(isValid(laser), '激光离屏前被销毁');
        laser.setPosition(0, top + halfHeight + 2, 0);
        await until(() => !isValid(laser), '离屏激光残留');

        for (const prefab of prefabs) {
            const enemy = create(prefab, enemies, 0).node;
            const height = enemy.getComponent(UITransform).getBoundingBox().height;
            enemy.setPosition(0, bottom - height / 2 + 2, 0);
            await frame();
            check(isValid(enemy), '仍有部分机身在屏内时被销毁');
            enemy.setPosition(0, bottom - height / 2 - 2, 0);
            await until(() => !isValid(enemy), '离屏敌机残留');
        }
        check(hud.kills === initialKills + 1, '敌机离屏被误计为击毁');
        check(!enemies.getChildByName('WeaponUpgrade'), '敌机离屏时误掉落道具');
        check(sounds.length === 0, '击毁动画结束或离屏销毁时误播音效');
        AudioSource.prototype.playOneShot = playOneShot;

        // 真实的 Box2D 重叠接触。每次受伤后再加入一架，确保无敌期间的新碰撞也不扣命。
        const collide = () => create(scout, enemies, player.position.y).node;
        for (const remaining of [2, 1]) {
            const attackers = [collide(), collide()];
            await until(() => health.lives <= remaining, '撞机没有扣命');
            checkLives(remaining);
            check(health.invincible, '受伤后没有无敌');
            attackers.push(collide());
            if (remaining === 2) {
                extraPickup.getComponent('WeaponUpgrade').speed = 0;
                extraPickup.setPosition(player.position);
                enemies.addChild(extraPickup);
            }
            const levels = new Set();
            let elapsed = 0;
            while (health.invincible && elapsed < 4) {
                levels.add(opacity.opacity);
                await frame();
                elapsed += game.deltaTime;
                check(health.lives === remaining, '无敌期间重复扣命');
                if (elapsed >= 1 && attackers.length) {
                    check(!isValid(extraPickup) && gun.laserType === 2, '无敌时无法拾取道具或超过武器等级上限');
                    for (const enemy of attackers.splice(0)) enemy.destroy();
                }
            }
            check(!health.invincible && elapsed >= 2.8 && elapsed < 3.5, '无敌时间偏离 3 秒');
            check(levels.size > 1 && opacity.opacity === 255, '无敌时未闪烁或结束后未恢复不透明');
        }
        collide();
        await until(() => hud.overlay.active && director.isPaused(), '生命耗尽没有暂停并显示结算');
        checkLives(0);
        check(hud.killCount.string === String(initialKills + 1), '结算击毁数有误');
        return { counts, frozen: [player.position.x, player.position.y] };
    });
    t.diagnostic('实际生成数量 ' + JSON.stringify(counts));

    // 暂停后 Cocos 仍会派发输入。拖拽应被冻结，但重玩按钮仍应响应。
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 80, y: 200 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 220, y: 260 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
    assert.deepEqual(await page.evaluate(async () => {
        const { find } = await System.import('cc');
        const { x, y } = find('Canvas/FighterJet').position;
        return [x, y];
    }), frozen, '结算时仍能拖动战机');
    await page.touchscreen.tap(180, 394);
    await page.waitForFunction(() => {
        const director = window.cc.director;
        const canvas = director.getScene()?.getChildByName('Canvas');
        const health = canvas?.getChildByName('FighterJet')?.getComponent('PlayerHealth');
        const weapon = canvas?.getChildByName('FighterJet')?.getComponent('PlayerWeapon');
        const hud = canvas?.getChildByName('Game')?.getComponent('BattleHUD');
        return !director.isPaused() && health?.lives === 3 && weapon?.laserType === 0 && hud?.kills === 0 && !hud.overlay.active
            && hud.lifeIcons.every(icon => !icon.grayscale && icon.color.a === 255);
    });
    assert.deepEqual(errors, []);
});
