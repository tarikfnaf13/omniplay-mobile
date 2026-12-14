// The app in WebKit (the engine of Safari and of the iPhone app) at iPhone size, via Playwright:
// empty library, import self-made test programs, cover tiles, settings + device profile,
// and that each bundled core starts its game. Playwright is not a project dependency; run with
//   PLAYWRIGHT=<folder with node_modules/playwright> node tests/webkit.mjs   (after npm run build)
import http from "node:http";
import { readFile, mkdir } from "node:fs/promises";
import { join, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const PW = process.env.PLAYWRIGHT;
if (!PW) throw new Error("Set PLAYWRIGHT to a folder that has node_modules/playwright");
const { webkit, devices } = createRequire(join(PW, "package.json"))("playwright");
const ROOT = fileURLToPath(new URL("../www/", import.meta.url));
const SHOTS = fileURLToPath(new URL("./shots/webkit/", import.meta.url));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png",
                ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml" };

// Same tiny self-made programs as tests/systems.mjs (each just loops; no commercial games).
const { nes, gb, gba, md } = await import(pathToFileURL(fileURLToPath(new URL("./programs.mjs", import.meta.url))).href);

const server = http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/") p = "/index.html";
  try { res.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" }).end(await readFile(join(ROOT, p))); }
  catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const url = `http://127.0.0.1:${server.address().port}/`;

let passed = 0, failed = 0;
const check = (ok, name) => { ok ? passed++ : failed++; console.log(`${ok ? "✔" : "✖"} ${name}`); };

await mkdir(SHOTS, { recursive: true });
const browser = await webkit.launch();
const ctx = await browser.newContext({ ...devices["iPhone 15"] });
// Playwright's WebKit for Windows has no Web Audio (Safari on iPhone does). EmulatorJS needs it to
// start, so give the page a silent stand-in; sound itself can only be checked on a real iPhone.
await ctx.addInitScript(() => {
  if (window.AudioContext || window.webkitAudioContext) return;
  const node = () => ({ connect() {}, disconnect() {}, gain: { value: 1, setValueAtTime() {} }, onaudioprocess: null,
    start() {}, stop() {}, buffer: null, playbackRate: { value: 1 } });
  window.AudioContext = class {
    constructor() { this.sampleRate = 48000; this.state = "running"; this.currentTime = 0; this.destination = node(); }
    createScriptProcessor() { return node(); }
    createGain() { return node(); }
    createBufferSource() { return node(); }
    createBuffer(ch, len, rate) { return { numberOfChannels: ch, length: len, sampleRate: rate, getChannelData: () => new Float32Array(len) }; }
    resume() { return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    addEventListener() {}
  };
  window.__silentAudio = true;
});
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const logs = [];
page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") logs.push(m.text().slice(0, 160)); });
try {
  await page.goto(url);
  await page.waitForSelector(".empty");
  check(await page.locator("text=Kütüphanen boş").count() === 1, "empty library message in WebKit");
  await page.screenshot({ path: join(SHOTS, "1-bos.png") });

  const files = [["Test NES.nes", nes()], ["Test GB.gb", gb(false)], ["Test GBA.gba", gba()], ["Test Genesis.md", md()]];
  await page.setInputFiles("#file", files.map(([name, bytes]) => ({ name, mimeType: "application/octet-stream", buffer: Buffer.from(bytes) })));
  try {
    await page.waitForFunction(() => document.querySelectorAll(".game").length === 4, null, { timeout: 30000 });
  } catch (e) {
    console.log("DEBUG games:", await page.locator(".game").count(), "| toast:", await page.locator("#toast").textContent(),
      "| sheet:", (await page.locator("#sheet-body").textContent()).slice(0, 200), "| errors:", errors.join(" | "));
    throw e;
  }
  check(true, "four test programs imported through the file picker");
  check(await page.locator(".cover .mono").first().isVisible(), "cover tiles render");
  await page.screenshot({ path: join(SHOTS, "2-kutuphane.png") });

  await page.click("#settings-btn");
  await page.waitForSelector("#s-prof");
  check(await page.locator("#s-prof option").count() === 4, "settings show the device profile");
  await page.screenshot({ path: join(SHOTS, "3-ayarlar.png") });
  await page.click("#s-close");

  for (const title of ["Test NES", "Test GB", "Test GBA", "Test Genesis"]) {
    await page.goto(url);
    await page.waitForSelector(".game");
    await page.getByRole("button", { name: `${title} oyna`, exact: true }).click();
    try {
      await page.waitForFunction(() => window.__omniStarted === true, null, { timeout: 60000 });
      const f1 = await page.evaluate(() => window.EJS_emulator.gameManager.getFrameNum());
      await page.waitForTimeout(1500);
      const f2 = await page.evaluate(() => window.EJS_emulator.gameManager.getFrameNum());
      check(f2 > f1, `${title}: core starts and runs in WebKit (frames ${f1} → ${f2})`);
    } catch (e) {
      check(false, `${title}: did not start (${e.message.split("\n")[0]})`);
      console.log("DEBUG console:\n  " + [...new Set(logs)].slice(-8).join("\n  "));
    }
    await page.screenshot({ path: join(SHOTS, `4-${title.replace(/ /g, "-")}.png`) });
  }
  // Errors from the silent audio stand-in above (it only fakes what EmulatorJS needs to start) don't count.
  const real = errors.filter((e) => !/audioCtx|gain\.context|createPanner/.test(e));
  check(real.length === 0, `no page errors from the app${real.length ? ": " + real.slice(0, 3).join(" | ") : ""}`);
} finally {
  await browser.close();
  server.close();
}
console.log(`\nWebKit: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
