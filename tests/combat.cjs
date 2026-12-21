// 在 Web Mobile 调试构建中运行真实的场景、动画和 Box2D，不修改项目资源。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require('playwright');

test('登录、持续刷怪、射击、生命、结算与重开', { timeout: 120000 }, async t => {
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
    await page.touchscreen.tap(180, 508);
    await page.waitForFunction(() => window.cc.director.getScene()?.name === 'Start');
    const { counts, frozen } = await page.evaluate(async () => {
        const { Animation, Director, Node, PolygonCollider2D, UIOpacity, UITransform, director, find, game, instantiate, isValid } = await System.import('cc');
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
        const collider = player.getComponent(PolygonCollider2D);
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

        // 同时覆盖正常配置和编辑器只保留首波、rules 为空的情况，不把预置敌机计入新增数量。
        collider.enabled = false; // 刷怪测试持续两轮 Boss，避免随机碰撞触发结算。
        const empty = new Node('EmptyRules');
        empty.addComponent(spawner.constructor);
        for (const rule of spawner.rules) empty.addChild(instantiate(rule.prefab));
        enemies.parent.addChild(empty);
        await frame();
        const groups = [enemies, empty];
        const counts = groups.map(group => {
            const added = { EnemieScout: 0, EnemieElite: 0, EnemieBoss: 0 };
            for (const child of group.children) child.destroy();
            return added;
        });
        const listeners = counts.map(added => child => added[child.name]++);
        groups.forEach((group, i) => group.on(Node.EventType.CHILD_ADDED, listeners[i]));
        await until(() => counts.every(c => c.EnemieScout >= 2), '首波销毁后未持续生成侦察机');
        await until(() => counts.every(c => c.EnemieElite >= 2 && c.EnemieBoss >= 2),
            '未持续生成精英机或 Boss', 60000);
        groups.forEach((group, i) => group.off(Node.EventType.CHILD_ADDED, listeners[i]));
        empty.destroy();
        spawner.enabled = false;
        gun.enabled = false;
        for (const child of [...enemies.children, ...shots.children]) child.destroy();
        await frame();
        collider.enabled = true;
        const initialKills = hud.kills;

        for (const [index, type] of ['Azure', 'Helix', 'Solar'].entries()) {
            gun.laserType = index;
            const names = Array(type === 'Helix' ? 2 : 1).fill('Laser' + type);
            gun.enabled = true;
            await until(() => shots.children.length, type + ' 未发射');
            gun.enabled = false;
            check(shots.children.map(n => n.name).join() === names.join(), type + ' 发射数量或预制体错误');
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
        const scout = spawner.rules.find(r => r.prefab.name === 'EnemieScout').prefab;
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
        for (let i = hit.remainingHp; i > 0; i--) {
            const solar = create(gun.solarPrefab, shots, 0).node;
            await until(() => !isValid(solar), 'Solar 未命中');
        }
        check(animation.getState('EnemieScoutDefeat').isPlaying, '未播放击毁动画');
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

        for (const rule of spawner.rules) {
            const enemy = create(rule.prefab, enemies, 0).node;
            const height = enemy.getComponent(UITransform).getBoundingBox().height;
            enemy.setPosition(0, bottom - height / 2 + 2, 0);
            await frame();
            check(isValid(enemy), '仍有部分机身在屏内时被销毁');
            enemy.setPosition(0, bottom - height / 2 - 2, 0);
            await until(() => !isValid(enemy), '离屏敌机残留');
        }
        check(hud.kills === initialKills + 1, '敌机离屏被误计为击毁');

        // 真实的 Box2D 重叠接触。每次受伤后再加入一架，确保无敌期间的新碰撞也不扣命。
        const collide = () => create(scout, enemies, player.position.y).node;
        for (const remaining of [2, 1]) {
            const attackers = [collide(), collide()];
            await until(() => health.lives <= remaining, '撞机没有扣命');
            checkLives(remaining);
            check(health.invincible, '受伤后没有无敌');
            attackers.push(collide());
            const levels = new Set();
            let elapsed = 0;
            while (health.invincible && elapsed < 4) {
                levels.add(opacity.opacity);
                await frame();
                elapsed += game.deltaTime;
                check(health.lives === remaining, '无敌期间重复扣命');
                if (elapsed >= 1 && attackers.length) {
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
    t.diagnostic('正常配置与空规则的新增数量 ' + JSON.stringify(counts));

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
        const hud = canvas?.getChildByName('Game')?.getComponent('BattleHUD');
        return !director.isPaused() && health?.lives === 3 && hud?.kills === 0 && !hud.overlay.active
            && hud.lifeIcons.every(icon => !icon.grayscale && icon.color.a === 255);
    });
    assert.deepEqual(errors, []);
});
