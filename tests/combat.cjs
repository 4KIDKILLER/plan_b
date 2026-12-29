// 在 Web Mobile 调试构建中运行真实的场景、动画和 Box2D，不修改项目资源。
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

async function createGamePage(t) {
    const root = path.resolve(process.env.GAME_BUILD || 'build/web-mobile');
    const browser = await chromium.launch(process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH }
        : { channel: 'chrome' });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true });
    // 只在当前页面提供本地构建文件，无须开 HTTP 端口。
    await page.route('**/*', route => {
        const url = new URL(route.request().url());
        const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
        if (url.origin !== 'http://localhost' || !file.startsWith(root + path.sep)) return route.abort();
        if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204 });
        return route.fulfill({ path: file });
    });
    return page;
}

test('Start 依赖下载失败后可点击重试，静音开局等启用声音再加载音乐', { timeout: 90000 }, async t => {
    const page = await createGamePage(t);
    const bg = JSON.parse(readFileSync(path.join(__dirname, '../assets/Image/bg.png.meta'), 'utf8'));
    let offline = true;
    let musicRequests = 0;
    await page.addInitScript(() => localStorage.setItem('plan_b.battleAudio', JSON.stringify({ soundOn: false })));
    await page.route('**/assets/main/**/' + bg.uuid + '.*', route => offline
        ? route.fulfill({ status: 503, body: 'offline' }) : route.fallback());
    await page.route('**/assets/resources/native/**/*.wav', route => {
        musicRequests++;
        return route.fallback();
    });
    await page.goto('http://localhost/index.html');
    await page.waitForFunction(() => window.cc?.director.getScene()?.getChildByName('Canvas')
        ?.getComponent('LoginControl')?.retryHint.activeInHierarchy);
    offline = false;
    await page.touchscreen.tap(8, 8);
    await page.waitForFunction(() => window.cc?.director.getScene()?.name === 'Start');
    await page.waitForFunction(() => window.cc.director.getScene().getChildByName('Canvas')
        .getChildByName('EnemieContainer').getComponent('EnemieControl').elitePrefab != null);
    assert.equal(musicRequests, 0);
    await page.evaluate(async () => {
        const { find } = await System.import('cc');
        window.audioControl = find('Canvas').getComponent('BattleAudio');
        audioControl.setSoundEnabled(true);
    });
    await page.waitForFunction(() => audioControl.music.playing);
    assert.ok(musicRequests > 0);
});

test('慢网连点只进入一次，首波不等待特殊敌机，资源就绪后补上出场', { timeout: 90000 }, async t => {
    const page = await createGamePage(t);
    async function hold(pattern) {
        let release;
        const ready = new Promise(resolve => { release = resolve; });
        t.after(release);
        await page.route(pattern, async route => {
            await ready;
            await route.fallback();
        });
        return release;
    }
    const start = await hold('**/assets/main/native/**/*.png');
    const enemies = await hold('**/assets/resources/native/**/*.png');
    const music = await hold('**/assets/resources/native/**/*.wav');
    await page.goto('http://localhost/index.html');
    await page.waitForFunction(() => window.cc?.director.getScene()?.name === 'Login');
    await page.evaluate(async () => {
        const { Director, director } = await System.import('cc');
        window.launches = 0;
        director.on(Director.EVENT_AFTER_SCENE_LAUNCH, () => window.launches++);
    });
    await page.touchscreen.tap(8, 8);
    await page.touchscreen.tap(8, 8);
    await page.waitForFunction(async () => {
        const { find, Label } = await System.import('cc');
        return find('Canvas/Artwork/StartHint')?.getComponent(Label).string === '正在加载…';
    });
    start();
    await page.waitForFunction(() => window.cc.director.getScene()?.name === 'Start');
    await page.evaluate(async () => {
        const { find } = await System.import('cc');
        const canvas = find('Canvas');
        window.spawner = find('Canvas/EnemieContainer').getComponent('EnemieControl');
        window.statusBar = find('Canvas/Game/TopBar').getComponent('BattleStatus');
        window.audioControl = canvas.getComponent('BattleAudio');
        if (!spawner.node.getChildByName('EnemieScout') || spawner.elitePrefab || spawner.bossPrefab
            || audioControl.music.clip) throw Error('首波与延迟资源未分开');
        find('Canvas/FighterJet').getComponent('PlayerWeapon').enabled = false;
        audioControl.setSoundEnabled(false);
        canvas.getComponent('Battlefield').recordDefeat(spawner.bossScoreStep);
    });
    await page.waitForFunction(() => statusBar.targetBar.active && statusBar.targetName.string === '首领加载中…');
    music();
    enemies();
    await page.waitForFunction(() => !!audioControl.music.clip);
    await page.waitForFunction(() => !!spawner.node.getChildByName('EnemieBoss') && statusBar.targetFill.fillRange === 1);
    assert.deepEqual(await page.evaluate(() => [launches, audioControl.music.playing,
        spawner.node.children.filter(node => node.name === 'EnemieBoss').length]), [1, false, 1]);
});

test('登录、音效设置、暂停、按得分刷怪、拾取升级、射击、生命、通关、失败与重开', { timeout: 180000 }, async t => {
    const page = await createGamePage(t);
    const cdp = await page.context().newCDPSession(page);
    const touch = async (from, to) => {
        if (!to) return page.touchscreen.tap(from.x, from.y);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [to] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await page.exposeFunction('touchGameUI', touch);
    await page.exposeFunction('resizeGameUI', height => page.setViewportSize({ width: 360, height }));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', msg => {
        if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.goto('http://localhost/index.html');
    await page.waitForFunction(() => window.cc?.director.getScene()?.name === 'Login');
    await page.evaluate(async () => {
        const { find, Label, UIOpacity, UITransform } = await System.import('cc');
        const login = find('Canvas').getComponent('LoginControl');
        const artwork = find('Canvas/Artwork');
        const hint = artwork.getChildByName('RetryHint');
        // 模拟编辑器预览启用脚本时没有注入场景引用。
        login.enabled = false;
        login.artwork = login.startHint = login.retryHint = undefined;
        artwork.setScale(0, 0, 1);
        login.enabled = true;
        if (login.artwork !== artwork.getComponent(UITransform) || !hint || login.retryHint !== hint
            || !(artwork.scale.x > 0 && artwork.scale.x === artwork.scale.y)) {
            throw Error('登录页未恢复原画缩放或重试提示引用');
        }
        const prompt = artwork.getChildByName('StartHint');
        if (!prompt?.activeInHierarchy || prompt.getComponent(Label)?.string !== '开始游戏'
            || !login.startHint || login.startHint !== prompt.getComponent(UIOpacity)) {
            throw Error('登录页缺少开始游戏提示');
        }
    });
    const promptDimmed = dim => {
        const canvas = window.cc.director.getScene().getChildByName('Canvas');
        const opacity = canvas.getComponent('LoginControl').startHint.opacity;
        return dim ? opacity < 150 : opacity > 200;
    };
    await page.waitForFunction(promptDimmed, true);
    await page.waitForFunction(promptDimmed, false);
    await page.touchscreen.tap(8, 8); // 远离文字的屏幕角落也应能开始游戏。
    await page.waitForFunction(() => window.cc.director.getScene()?.name === 'Start');
    const play = async victory => {
        const { Animation, AudioSource, Canvas, Director, Label, Node, Slider, Sprite, Toggle, UIOpacity, UITransform, Vec3,
            director, find, game, instantiate, isValid, view } = await System.import('cc');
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
        const field = find('Canvas').getComponent('Battlefield');
        const status = find('Canvas/Game/TopBar').getComponent('BattleStatus');
        check(!find('Canvas/Game/LifeBar'), '右下角仍有重复的生命图标');
        const checkScore = score => check(field.score === score && status.scoreValue.string === String(score),
            '期望 ' + score + ' 分，实际 ' + field.score + '，顶栏显示 ' + status.scoreValue.string);
        const checkLives = lives => {
            check(Math.abs(status.playerFill.fillRange - lives / 3) < 0.0001, '顶部生命条与剩余生命不符');
            check(health.lives === lives, '剩余生命异常，期望 ' + lives);
        };
        checkLives(3);
        checkScore(0);
        check(!field.missionSucceeded && !hud.successBanner.active && !hud.overlay.active, '开局保留了上一局的通关状态');
        const gun = player.getComponent('PlayerWeapon');
        const spawner = find('Canvas/EnemieContainer').getComponent('EnemieControl');
        const shots = gun.laserContainer;
        const enemies = spawner.node;
        await until(() => shots.children.length && enemies.children.length, '首波敌机或首轮激光缺失');

        check(enemies.children.every(child => child.name === 'EnemieScout'), '开局只应出现侦察机');
        check(!status.targetBar.active, '侦察机出场不应显示敌机血条');
        check(hud.kills === 0 && gun.laserType === 0, '开局击毁数或武器等级异常');
        // 后台资源的到达时间不固定，等待期间隔离随机撞机，保留后续碰撞用例的初始生命值。
        gun.enabled = false;
        spawner.enabled = false;
        for (const child of [...enemies.children, ...shots.children]) child.destroy();
        const audio = find('Canvas').getComponent('BattleAudio');
        const music = find('Canvas/BattleMusic').getComponent(AudioSource);
        await until(() => music.playing, '进入战斗后背景音乐未播放');
        check(music.loop && music.clip.name === 'battle-music', '背景音乐或循环设置错误');
        const musicVolume = music.volume;
        const settings = find('Canvas/Game/SettingsOverlay');
        const panel = settings.getChildByName('SettingsPanel');
        const toggle = panel.getChildByName('SoundToggle').getComponent(Toggle);
        const slider = panel.getChildByName('VolumeSlider').getComponent(Slider);
        const value = panel.getChildByName('VolumeValue').getComponent(Label);
        const resume = panel.getChildByName('ResumeButton');
        const point = (node, fraction = 0.5) => {
            const ui = node.getComponent(UITransform);
            const pos = ui.convertToWorldSpaceAR(new Vec3((fraction - ui.anchorX) * ui.width, 0));
            const { width, height } = view.getVisibleSize();
            return { x: pos.x / width * innerWidth, y: (1 - pos.y / height) * innerHeight };
        };
        const pause = point(find('Canvas/Game/TopBar/PauseButton'));
        check(pause.x > 0 && pause.x < innerWidth * 0.2 && pause.y > 0 && pause.y < innerHeight * 0.2 && !settings.active, '左上角暂停入口或初始状态异常');
        const checkSettings = (enabled, level) => {
            check(settings.active && director.isPaused(), '设置打开后未暂停游戏');
            check(toggle.isChecked === enabled && audio.soundEnabled === enabled, '音效开关与播放状态不一致');
            check(audio.volumeLevel === level && value.string === String(level)
                && Math.abs(slider.progress - (level - 1) / 9) < 0.0001, '音量档位或滑块位置错误，期望 ' + level);
        };
        const resumeGame = async () => {
            await window.touchGameUI(point(resume));
            check(!settings.active && !director.isPaused(), '继续游戏未关闭设置或未解除暂停');
        };

        if (!victory) {
            // 通关重开后应恢复触摸和重新刷怪，随后单独验证耗尽生命的失败分支。
            check(audio.soundEnabled && audio.volumeLevel === 5 && !settings.active, '通关重开后音量或面板状态错误');
            const x = player.position.x;
            await window.touchGameUI({ x: 90, y: 300 }, { x: 140, y: 300 });
            check(player.position.x !== x, '重开后仍不能拖拽战机');
            await frame();
            await window.touchGameUI(pause);
            await window.touchGameUI(point(toggle.node));
            checkSettings(false, 5);
            await resumeGame();

            function collide() {
                const node = instantiate(spawner.scoutPrefab);
                node.setPosition(player.position);
                enemies.addChild(node);
                node.getComponent('EnemyFlight').speed = 0;
                return node;
            }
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
            check(!field.missionSucceeded && !hud.successBanner.active && hud.resultTitle.string === '战斗结束',
                '生命耗尽误触发通关');
            check(hud.killCount.string === '0' && hud.finalScore.string === '0', '撞机被计入得分或击毁数');
            await window.touchGameUI(pause);
            check(!settings.active && hud.overlay.active && director.isPaused(), '结算期间设置入口仍能操作');
            return [player.position.x, player.position.y];
        }

        // 模拟旧预览只保留三种首波节点，未绑定新预制体字段。
        await until(() => spawner.elitePrefab && spawner.bossPrefab, '精英机或 Boss 未能在后台加载', 30000);
        const legacy = new Node('LegacyWave');
        legacy.addComponent(spawner.constructor);
        const prefabs = [spawner.scoutPrefab, spawner.elitePrefab, spawner.bossPrefab];
        for (const prefab of prefabs) legacy.addChild(instantiate(prefab));
        enemies.parent.addChild(legacy);
        spawner.enabled = true;
        await frame();
        check(legacy.children.every(child => child.name === 'EnemieScout'), '旧场景首波保留了特殊敌机');
        for (const child of legacy.children) child.destroy();
        const counts = { EnemieScout: 0, EnemieElite: 0, EnemieBoss: 0, WeaponUpgrade: 0, BossBullet: 0 };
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
            const volume = name === 'laser-shot' ? 0.3 : 0.4; // 第 5 档分别是 0.6 和 0.8 的一半。
            check(sounds.length === 1 && sounds[0].name === name && Math.abs(sounds[0].volume - volume) < 0.0001,
                action + ' 应播放一次 ' + name + '，实际 ' + JSON.stringify(sounds));
            sounds.length = 0;
        }

        async function checkVolley(index, muted = false) {
            const type = ['Azure', 'Helix', 'Solar'][index];
            const names = Array(index + 1).fill('Laser' + type);
            check(gun.laserType === index, '当前武器应为 ' + type);
            sounds.length = 0;
            gun.enabled = true;
            await until(() => shots.children.length, type + ' 未发射');
            gun.enabled = false;
            check(shots.children.map(n => n.name).join() === names.join(), type + ' 发射数量或预制体错误');
            if (muted) check(sounds.length === 0, '静音后射击仍播放音效');
            else expectOneSound('laser-shot', type + ' 每轮发射');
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
            for (let i = enemy.remainingHp; i > 0; i--) check(enemy.takeHit(), '敌机未接受伤害');
            check(!enemy.takeHit(), '已击毁的敌机仍能被命中');
        }
        // 在单独容器中快速击毁侦察机，保留真实扣血、计数和生成流程，不污染刷怪统计。
        const targets = new Node('Targets');
        enemies.parent.addChild(targets);
        async function advanceTo(score) {
            const count = (score - field.score) / 10;
            check(Number.isInteger(count) && count >= 0, '无法用侦察机推进至 ' + score + ' 分');
            const kills = hud.kills;
            for (let i = 0; i < count; i++) defeat(create(scout, targets, 0));
            await frame();
            checkScore(score);
            check(hud.kills === kills + count, '侦察机击毁数异常');
        }
        const startPosition = player.position.clone();
        await window.touchGameUI(pause);
        checkSettings(true, 10);
        const bg = find('Canvas/NewBg/bg');
        const material = bg.getComponent(Sprite).getMaterialInstance(0);
        const offset = () => material.getProperty('scrollOffset');
        const pausedOffset = offset();
        check(Number.isFinite(pausedOffset), '背景材质缺少滚动偏移量');
        await window.touchGameUI(point(toggle.node));
        await window.touchGameUI(point(slider.handle.node), point(slider.node, 0.01));
        checkSettings(false, 1);
        await window.touchGameUI(point(slider.node, 0.46));
        checkSettings(false, 5);
        check(player.position.equals(startPosition), '调整音量时战机被拖动');
        // 暂停时没有常规的帧更新，改变窗口尺寸后相机与遮罩仍要同时撑满屏幕。
        const camera = find('Canvas').getComponent(Canvas).cameraComponent;
        const mask = settings.getComponent(UITransform);
        for (const height of [780, 640]) {
            await window.resizeGameUI(height);
            await until(() => Math.abs(mask.height - height * 2) < 1
                && Math.abs(camera.orthoHeight * 2 - mask.height) < 1, '暂停期间遮罩或相机未随窗口调整');
            const backdrop = bg.getComponent(UITransform).getBoundingBox();
            check(backdrop.width >= mask.width - 1 && backdrop.height >= mask.height - 1, '屏幕上下或两侧存在黑边');
            checkSettings(false, 5);
        }
        check(offset() === pausedOffset, '暂停期间背景仍在滚动');
        const firstUpdate = new Promise(resolve => director.once(Director.EVENT_AFTER_UPDATE, () => {
            resolve({ offset: offset(), dt: game.deltaTime });
        }));
        await resumeGame();
        const resumed = await firstUpdate;
        const expected = (pausedOffset + bg.getComponent('NewBgControl').speed * resumed.dt) % 1;
        check(Math.abs(resumed.offset - expected) < 0.000001, '继续游戏后背景没有从暂停位置接着滚动');
        check(!music.playing && Math.abs(music.volume - musicVolume / 2) < 0.001, '静音或音乐音量设置未生效');
        await checkVolley(0, true);
        defeat(create(scout, targets, 0));
        await frame();
        check(sounds.length === 0, '静音后击毁敌机仍播放音效');
        checkScore(10);
        await window.touchGameUI(pause);
        checkSettings(false, 5);
        await window.touchGameUI(point(toggle.node));
        checkSettings(true, 5);
        await resumeGame();
        await until(() => music.playing, '重新开启声音后背景音乐没有恢复');

        async function checkPatrol(boss) {
            const area = field.safeArea;
            const ceiling = status.node.getComponent(UITransform).getBoundingBox().yMin;
            const body = boss.getComponent(UITransform);
            const entryX = boss.position.x;
            let previousY = boss.position.y;
            let partiallyVisible = false;
            await until(() => {
                const box = body.getBoundingBox();
                check(boss.position.y <= previousY + 0.01 && Math.abs(boss.position.x - entryX) < 0.1,
                    'Boss 应从顶部竖直飞入');
                previousY = boss.position.y;
                if (box.yMin < field.bounds.yMax - 20 && box.yMax > field.bounds.yMax + 20) {
                    partiallyVisible = true;
                }
                check(counts.BossBullet === 0, 'Boss 入场时提前开火');
                return box.yMax <= ceiling;
            }, 'Boss 没有飞入顶栏下方');
            check(partiallyVisible, 'Boss 跳过了机身逐渐进入屏幕的过程');
            let moved = false;
            const waitForVolley = async total => {
                await until(() => {
                    const box = body.getBoundingBox();
                    check(box.xMin >= area.xMin - 1 && box.xMax <= area.xMax + 1
                        && box.yMax <= ceiling + 1 && box.yMin >= area.center.y - 1, 'Boss 离开上半屏巡航区域');
                    if (Math.abs(boss.position.x - entryX) > 10) moved = true;
                    return counts.BossBullet >= total;
                }, 'Boss 未周期性发射子弹', 20000);
                check(counts.BossBullet === total, 'Boss 每轮应发射 5 颗子弹');
            };
            await waitForVolley(5);
            const bullets = enemies.children.filter(node => node.name === 'BossBullet');
            await until(() => {
                const xs = bullets.map(node => node.position.x);
                return Math.max(...xs) - Math.min(...xs) > 20;
            }, 'Boss 子弹未呈扇形散开');
            await window.touchGameUI(pause);
            checkSettings(true, 5);
            const paused = [boss, ...bullets].map(node => node.position.clone());
            await frame();
            await frame();
            check([boss, ...bullets].every((node, i) => node.position.equals(paused[i])) && counts.BossBullet === 5,
                '暂停时 Boss 或子弹仍在活动');
            await resumeGame();
            await waitForVolley(10);
            check(moved, 'Boss 未移动');
        }

        await checkVolley(0);
        // 手工投放用于碰撞测试的预制体不计入刷怪统计。
        enemies.off(Node.EventType.CHILD_ADDED, recordSpawn);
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
        check(!status.targetBar.active, '侦察机受击不应显示敌机血条');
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

        for (const prefab of [scout, spawner.elitePrefab]) {
            const enemy = create(prefab, enemies, 0).node;
            const height = enemy.getComponent(UITransform).getBoundingBox().height;
            enemy.setPosition(0, bottom - height / 2 + 2, 0);
            await frame();
            check(isValid(enemy), '仍有部分机身在屏内时被销毁');
            enemy.setPosition(0, bottom - height / 2 - 2, 0);
            await until(() => !isValid(enemy), '离屏敌机残留');
        }
        check(hud.kills === initialKills + 1, '敌机离屏被误计为击毁');
        checkScore(20);
        check(!enemies.getChildByName('WeaponUpgrade'), '敌机离屏时误掉落道具');
        check(sounds.length === 0, '击毁动画结束或离屏销毁时误播音效');
        enemies.on(Node.EventType.CHILD_ADDED, recordSpawn);
        spawner.enabled = true;

        const milestone = spawner.eliteScoreStep;
        await advanceTo(milestone - 10);
        check(!counts.EnemieElite && !counts.EnemieBoss && !counts.WeaponUpgrade,
            '精英机、Boss 或升级道具提前出现');
        await advanceTo(milestone);
        await until(() => enemies.getChildByName('EnemieElite'), milestone + ' 分时没有精英机');
        const elite = enemies.getChildByName('EnemieElite');
        elite.setPosition(0, -120, 0);
        const flight = elite.getComponent('EnemyFlight');
        const kills = hud.kills;
        for (let i = 1; i < flight.hp; i++) flight.takeHit();
        await frame();
        check(!status.targetBar.active, '精英机受击不应显示敌机血条');
        checkScore(milestone);
        const lastShot = create(gun.azurePrefab, shots, -120).node;
        await until(() => !isValid(lastShot) && enemies.getChildByName('WeaponUpgrade'), '激光击毁精英机未掉落道具');
        checkScore(milestone + 50);
        check(hud.kills === kills + 1 && counts.EnemieElite === 1 && counts.WeaponUpgrade === 1,
            '精英机生成、击毁或掉落数量异常');
        const pickup = enemies.getChildByName('WeaponUpgrade');
        const y = pickup.position.y;
        const strayShot = create(gun.azurePrefab, shots, y).node;
        await until(() => pickup.position.y < y - 20, '升级道具未向下移动');
        check(isValid(strayShot) && isValid(pickup) && gun.laserType === 0, '激光误触发升级道具');
        strayShot.destroy();
        // 首个 Boss 被击毁后本局结束，额外复制道具验证三级武器和无敌时拾取。
        const second = instantiate(pickup);
        const extraPickup = instantiate(pickup);
        pickup.setWorldPosition(player.worldPosition);
        await until(() => !isValid(pickup), '碰撞玩家后道具未消失');
        checkLives(3);
        await checkVolley(1);
        second.setPosition(player.position);
        targets.addChild(second);
        await until(() => !isValid(second), '第二枚道具未拾取');
        await checkVolley(2);
        AudioSource.prototype.playOneShot = playOneShot;
        await until(() => !isValid(elite), '精英机击毁后未销毁');

        const bossScore = spawner.bossScoreStep;
        await advanceTo(bossScore - 10);
        check(!counts.EnemieBoss && counts.EnemieElite === 1, 'Boss 提前出现或精英机重复生成');
        await until(() => enemies.getChildByName('EnemieScout'), '精英机阶段停止了侦察机生成');
        const survivor = enemies.getChildByName('EnemieScout');
        for (const child of enemies.children) if (child !== survivor) child.destroy();
        await advanceTo(bossScore);
        await until(() => enemies.getChildByName('EnemieBoss'), bossScore + ' 分时没有 Boss');
        const boss = enemies.getChildByName('EnemieBoss');
        check(boss.getComponent(UITransform).getBoundingBox().yMin >= field.bounds.yMax - 2,
            'Boss 应从屏幕上沿外生成');
        const before = counts.EnemieScout;
        const bossFlight = boss.getComponent('EnemyFlight');
        check(status.targetBar.active && status.targetFill.fillRange === 1, 'Boss 登场未显示满血血条');
        bossFlight.takeHit();
        await frame();
        check(status.targetBar.active && status.targetName.string.includes('重装')
            && Math.abs(status.targetFill.fillRange - bossFlight.remainingHp / bossFlight.hp) < 0.0001,
            'Boss 名称或剩余血量显示错误');
        defeat(survivor.getComponent('EnemyFlight'));
        await frame();
        checkScore(bossScore + 10);

        await checkPatrol(boss);
        check(counts.EnemieScout === before, 'Boss 在场时仍在生成侦察机');
        await until(() => health.lives < 3, 'Boss 瞄准弹未命中静止玩家', 25000);
        checkLives(2);
        check(health.invincible, '中弹未触发无敌');
        const attacker = create(scout, targets, player.position.y).node;
        extraPickup.setPosition(player.position);
        targets.addChild(extraPickup);
        await until(() => !isValid(extraPickup), '中弹无敌时无法拾取道具');
        check(health.lives === 2 && gun.laserType === 2, '中弹后撞机重复扣命或超过武器等级上限');
        attacker.destroy();

        // 最后一击来自真实激光。Boss 奖励跨过精英机分数线后，通关也不能补刷。
        const killsBeforeBoss = field.kills;
        const finalScore = field.score + 200;
        const departure = player.position.clone();
        const body = player.getComponent(UITransform);
        for (let i = bossFlight.remainingHp; i > 1; i--) check(bossFlight.takeHit(), 'Boss 未接受伤害');
        const finalShot = create(gun.azurePrefab, shots, boss.position.y).node;
        finalShot.setPosition(boss.position);
        gun.elapsed = 0;
        gun.enabled = true;
        await until(() => field.missionSucceeded, '激光击毁首个 Boss 后没有通关');
        const banner = hud.successBanner;
        const message = banner.getComponent(Label) || banner.getComponentInChildren(Label);
        check(banner.activeInHierarchy && message?.string === '任务成功' && point(banner).y < innerHeight * 0.35,
            '顶部未显示任务成功提示');
        check(!hud.overlay.active && !director.isPaused(), '通关后未等战机离场就结算');
        checkScore(finalScore);
        check(hud.kills === killsBeforeBoss + 1, 'Boss 未正确计入击毁数');
        const spawned = JSON.stringify(counts);
        let volleys = 0;
        shots.on(Node.EventType.CHILD_ADDED, () => volleys++);
        const flame = player.getChildByName('Afterburner');
        let inFlight = false;
        await window.touchGameUI(pause);
        check(!settings.active, '通关期间仍能打开设置');
        await window.touchGameUI({ x: 90, y: 300 }, { x: 230, y: 300 });
        await until(() => {
            check(Math.abs(player.position.x - departure.x) < 0.1, '通关时仍能横向拖动战机');
            const onScreen = body.getBoundingBox().yMin < field.bounds.yMax;
            if (onScreen && player.position.y > departure.y + 10) inFlight = flame.activeInHierarchy;
            check(!onScreen || (!hud.overlay.active && !director.isPaused()), '战机仍在屏内就结算或暂停');
            return hud.overlay.active && director.isPaused();
        }, '战机飞离后未暂停结算', 20000);
        const flameBottom = player.position.y + flame.getComponent(UITransform).getBoundingBox().yMin * player.scale.y;
        check(inFlight && !player.active && flameBottom >= field.bounds.yMax, '战机或喷焰未完全飞出屏幕');
        check(!status.targetBar.active && !enemies.getChildByName('BossBullet'), 'Boss 击毁后敌机血条或子弹残留');
        check(JSON.stringify(counts) === spawned && !volleys, '通关期间继续刷怪或射击');
        check(health.lives === 2 && field.score === finalScore && hud.kills === killsBeforeBoss + 1, '离场期间生命或计分被修改');
        check(hud.resultTitle.string === '任务成功' && hud.killCount.string === String(hud.kills)
            && hud.finalScore.string === String(field.score), '通关结算标题、得分或击毁数有误');
        await until(() => !music.playing, '通关结算后音乐仍在播放');
        return counts;
    };

    async function restart() {
        await page.touchscreen.tap(180, 394);
        await page.waitForFunction(() => {
            const director = window.cc.director;
            const canvas = director.getScene()?.getChildByName('Canvas');
            const health = canvas?.getChildByName('FighterJet')?.getComponent('PlayerHealth');
            const weapon = canvas?.getChildByName('FighterJet')?.getComponent('PlayerWeapon');
            const hud = canvas?.getChildByName('Game')?.getComponent('BattleHUD');
            const status = hud?.node.getChildByName('TopBar')?.getComponent('BattleStatus');
            return canvas?.getComponent('Battlefield')?.score === 0 && status?.scoreValue.string === '0'
                && !hud?.successBanner.active && !canvas.getComponent('Battlefield').missionSucceeded
                && !director.isPaused() && health?.lives === 3 && weapon?.laserType === 0 && hud?.kills === 0 && !hud.overlay.active
                && status.playerFill.fillRange === 1;
        });
    }

    const counts = await page.evaluate(play, true);
    t.diagnostic('通关局实际生成数量 ' + JSON.stringify(counts));
    await restart();
    const frozen = await page.evaluate(play, false);

    // 暂停后 Cocos 仍会派发输入。拖拽应被冻结，但重玩按钮仍应响应。
    await touch({ x: 80, y: 200 }, { x: 220, y: 260 });
    await cdp.detach();
    assert.deepEqual(await page.evaluate(async () => {
        const { find } = await System.import('cc');
        const { x, y } = find('Canvas/FighterJet').position;
        return [x, y];
    }), frozen, '结算时仍能拖动战机');
    await restart();
    assert.deepEqual(await page.evaluate(async () => {
        const { find } = await System.import('cc');
        const audio = find('Canvas').getComponent('BattleAudio');
        return [audio.soundEnabled, audio.volumeLevel, find('Canvas/Game/SettingsOverlay').active, audio.music.playing];
    }), [false, 5, false, false], '重开后应保留静音和音量，设置面板默认关闭');
    assert.deepEqual(errors, []);
});
