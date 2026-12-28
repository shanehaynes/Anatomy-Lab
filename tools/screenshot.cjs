// Take a picture of the app. Needs Playwright, which cloud sessions have built in.
//   node tools/screenshot.cjs OUT.png [--show "Structure name"] [--click "css selector"]
const { spawn } = require('node:child_process');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { chromium } = require('playwright');

const APP = path.join(__dirname, '..', 'app');
const URL = 'http://localhost:5199'; // the port set in app/vite.config.ts
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { show: { type: 'string' }, click: { type: 'string' } },
});
const out = positionals[0];
if (!out) {
  console.error('usage: node tools/screenshot.cjs OUT.png [--show "Structure name"] [--click "css selector"]');
  process.exit(1);
}

/** Start the dev server, or return null when one is already running (Vite allows one per project). */
async function startServer() {
  if (await fetch(URL).then((r) => r.ok, () => false)) return null;
  const vite = path.join(APP, 'node_modules', 'vite', 'bin', 'vite.js');
  const server = spawn(process.execPath, [vite], { cwd: APP });
  await new Promise((resolve, reject) => {
    let log = '';
    const read = (d) => { log += d; if (log.includes('Local')) resolve(); };
    server.stdout.on('data', read);
    server.stderr.on('data', read);
    server.on('exit', () => reject(new Error(`the app did not start (run npm --prefix app ci?)\n${log}`)));
  });
  return server;
}

async function main() {
  const server = await startServer();
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
    page.on('pageerror', (e) => console.error('page error:', e.message));
    await page.goto(URL);
    await page.waitForFunction(() => {
      const s = window.__app?.st.loadState.value;
      if (s?.error) throw new Error(s.error);
      return s?.progress === 1;
    }, null, { timeout: 120000 });
    if (values.show) {
      const found = await page.evaluate((name) => {
        const { atlas, cmd } = window.__app;
        const group = atlas.groupByName.get(name);
        const ids = atlas.byName.get(name)?.map((s) => s.id) ?? (group ? atlas.descendants(group.id) : []);
        if (ids.length) cmd.reveal(ids, group?.id);
        return ids.length > 0;
      }, values.show);
      if (!found) throw new Error(`no structure is called "${values.show}"`);
    }
    if (values.click) await page.click(values.click);
    await page.waitForTimeout(3000); // let the camera and panels settle
    await page.screenshot({ path: out, timeout: 60000 });
    console.log(`saved ${out}`);
  } finally {
    await browser?.close();
    server?.kill();
  }
}

main().catch((e) => { console.error(e.message); process.exit(1); });
