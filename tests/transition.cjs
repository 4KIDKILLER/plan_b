// Web Mobile 调试构建。每个样本使用独立浏览器上下文，计时到 Start 首帧绘制结束。
const { chromium } = require('playwright');
const { createServer } = require('node:http');
const { createReadStream } = require('node:fs');
const { once } = require('node:events');
const path = require('node:path');

const root = path.resolve(process.env.GAME_BUILD || 'build/web-mobile');
const types = {
    '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css',
    '.json': 'application/json', '.wasm': 'application/wasm', '.wav': 'audio/wav',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
};
const server = createServer((req, res) => {
    const file = path.resolve(root, '.' + new URL(req.url, 'http://localhost').pathname);
    if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
    res.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
    createReadStream(file).on('error', () => res.writeHead(404).end()).pipe(res);
});

async function measure(browser, dwell, profile) {
    const page = await browser.newPage({
        viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true,
    });
    try {
        if (profile !== 'local') {
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Network.enable');
            await cdp.send('Network.emulateNetworkConditions', {
                offline: false, latency: 50, downloadThroughput: 6e6, uploadThroughput: 1e6,
            });
            if (profile === 'mobile') await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        }
        await page.addInitScript(() => {
            performance.setResourceTimingBufferSize(2000);
            window.timing = {};
            addEventListener('touchend', () => { timing.tap = performance.now(); }, { capture: true, once: true });
        });
        await page.goto('http://127.0.0.1:' + server.address().port + '/index.html');
        await page.waitForFunction(() => window.cc?.director.getScene()?.name === 'Login');
        await page.evaluate(async () => {
            const { director, Director } = await System.import('cc');
            timing.login = performance.now();
            director.once(Director.EVENT_BEFORE_SCENE_LAUNCH, () => { timing.launch = performance.now(); });
            director.on(Director.EVENT_AFTER_DRAW, function draw() {
                if (!timing.tap) return;
                timing.feedback ??= performance.now();
                if (director.getScene()?.name === 'Start') {
                    timing.draw = performance.now();
                    director.off(Director.EVENT_AFTER_DRAW, draw);
                }
            });
        });
        if (dwell) await page.waitForTimeout(dwell);
        await page.touchscreen.tap(8, 8);
        await page.waitForFunction(() => window.timing.draw, null, { timeout: 60000 });
        return await page.evaluate(() => {
            const { login, tap, feedback, launch, draw } = timing;
            const media = performance.getEntriesByType('resource').filter(entry =>
                entry.responseEnd <= draw && /\.(png|wav|webp)$/.test(new URL(entry.name).pathname));
            return {
                dwellMs: Math.round(tap - login), nextDrawMs: Math.round(feedback - tap),
                launchMs: Math.round(launch - tap), startDrawMs: Math.round(draw - tap),
                mediaFiles: media.length,
                mediaMiB: +(media.reduce((sum, entry) => sum + entry.encodedBodySize, 0) / 1048576).toFixed(2),
            };
        });
    } finally {
        await page.context().close();
    }
}

async function main() {
    const browser = await chromium.launch(process.env.CHROME_PATH
        ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
    try {
        server.listen(0, '127.0.0.1');
        await once(server, 'listening');
        for (const profile of (process.env.PROFILES || 'local,network,mobile').split(',')) {
            if (!['local', 'network', 'mobile'].includes(profile)) throw Error('未知测试环境 ' + profile);
            for (const dwell of [0, 3000]) {
                for (let i = 0; i < Number(process.env.RUNS || 3); i++) {
                    console.log(JSON.stringify({ profile, dwell, ...await measure(browser, dwell, profile) }));
                }
            }
        }
    } finally {
        server.close();
        await browser.close();
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
