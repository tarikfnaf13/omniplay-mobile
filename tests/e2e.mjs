// End-to-end test in headless Chrome (DevTools protocol, no extra packages).
// Imports a tiny self-made NES test program (paints the screen blue; no commercial game),
// plays it through the bundled fceumm core, and checks play time is recorded.
// Run: npm run build && npm test   (screenshots in tests/shots/)
import http from "node:http";
import { readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join, extname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const ROOT = fileURLToPath(new URL("../www/", import.meta.url));
const SHOTS = fileURLToPath(new URL("./shots/", import.meta.url));
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
                ".json": "application/json", ".wasm": "application/wasm" };

// iNES test ROM: 16 KB PRG + 8 KB CHR, mapper 0. Waits for the PPU, sets the backdrop to blue,
// turns the background on and loops forever.
function testRom() {
  const code = [0x78, 0xD8, 0xA2, 0x40, 0x8E, 0x17, 0x40, 0xA2, 0xFF, 0x9A,
    0x2C, 0x02, 0x20, 0x10, 0xFB, 0x2C, 0x02, 0x20, 0x10, 0xFB,
    0xA9, 0x3F, 0x8D, 0x06, 0x20, 0xA9, 0x00, 0x8D, 0x06, 0x20, 0xA9, 0x12, 0x8D, 0x07, 0x20,
    0xA9, 0x00, 0x8D, 0x06, 0x20, 0x8D, 0x06, 0x20, 0xA9, 0x08, 0x8D, 0x01, 0x20];
  const loop = 0xC000 + code.length;
  code.push(0x4C, loop & 0xff, loop >> 8, 0x40); // JMP loop ; RTI (for NMI/IRQ)
  const rti = loop + 3;
  const prg = new Uint8Array(16384);
  prg.set(code);
  prg.set([rti & 0xff, rti >> 8, 0x00, 0xC0, rti & 0xff, rti >> 8], 0x3FFA); // NMI, RESET, IRQ
  const header = new Uint8Array([0x4E, 0x45, 0x53, 0x1A, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const rom = new Uint8Array(16 + 16384 + 8192);
  rom.set(header);
  rom.set(prg, 16);
  return Buffer.from(rom).toString("base64");
}

const server = http.createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p === "/") p = "/index.html";
  try {
    const body = await readFile(join(ROOT, p));
    res.writeHead(200, { "content-type": TYPES[extname(p)] || "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const url = `http://127.0.0.1:${server.address().port}/`;

const PORT = 9400 + Math.floor(Math.random() * 500);
const profile = join(tmpdir(), `omni-e2e-${Date.now()}`);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--window-size=412,915", "--no-first-run", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });

let ws, seq = 0;
const pending = new Map();
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const t = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = t.find((x) => x.type === "page");
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r) => (ws.onopen = r));
        ws.onmessage = (m) => {
          const d = JSON.parse(m.data);
          if (d.id && pending.has(d.id)) {
            const p = pending.get(d.id); pending.delete(d.id);
            d.error ? p.reject(new Error(d.error.message)) : p.resolve(d.result);
          }
          if (d.method === "Runtime.exceptionThrown") console.log("PAGE ERROR", d.params.exceptionDetails.exception?.description?.split("\n")[0]);
        };
        return;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Chrome did not start");
}
const js = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitFor = async (expr, ms = 20000) => {
  for (let t = 0; t < ms; t += 200) { if (await js(`return !!(${expr})`)) return; await sleep(200); }
  throw new Error(`timeout: ${expr}`);
};
const shot = async (name) => {
  const { data } = await send("Page.captureScreenshot", { format: "png" });
  await writeFile(join(SHOTS, name), Buffer.from(data, "base64"));
};
// Colour of one screen pixel, read from a 1x1 PNG screenshot (WebGL canvases can't be read back).
async function pixel(x, y) {
  const { data } = await send("Page.captureScreenshot", { format: "png", clip: { x, y, width: 1, height: 1, scale: 1 } });
  const png = Buffer.from(data, "base64");
  let off = 8, idat = [], colorType = 2;
  while (off < png.length) {
    const len = png.readUInt32BE(off), type = png.toString("ascii", off + 4, off + 8);
    if (type === "IHDR") colorType = png[off + 17];
    if (type === "IDAT") idat.push(png.subarray(off + 8, off + 8 + len));
    off += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)); // [filter byte, R, G, B(, A)] for one pixel
  return colorType === 0 ? [raw[1], raw[1], raw[1]] : [raw[1], raw[2], raw[3]];
}
const results = [];
const check = (name, ok) => { results.push([name, ok]); console.log(`${ok ? "✔" : "✖"} ${name}`); };

try {
  await mkdir(SHOTS, { recursive: true });
  await connect();
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
  await send("Page.navigate", { url });
  await waitFor(`document.querySelector(".empty")`);
  check("empty library explains what to do", await js(`return document.body.innerText.includes("Kütüphanen boş")`));
  await shot("1-bos-kutuphane.png");

  // Import the test ROM plus an unsupported file (skipped).
  await js(`
    const bytes = Uint8Array.from(atob(${JSON.stringify(testRom())}), c => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], "OmniPlay Test (Homebrew) [!].nes"));
    dt.items.add(new File(["x"], "notlar.txt"));
    const input = document.getElementById("file");
    input.files = dt.files;
    input.dispatchEvent(new Event("change"));`);
  await waitFor(`document.querySelectorAll(".game").length===1`);
  check("NES file imported, unsupported file skipped", await js(`return document.getElementById("toast").textContent.includes("1 oyun eklendi · 1 atlandı")`));
  check("title cleaned from the file name", await js(`return document.querySelector(".game .title").textContent.trim()==="OmniPlay Test"`));
  await shot("2-kutuphane.png");

  // Favourite through the ••• menu.
  await js(`document.querySelector("[data-more]").click()`);
  await waitFor(`!document.getElementById("sheet").hidden`);
  await shot("3-oyun-menusu.png");
  await js(`document.getElementById("m-fav").click()`);
  await waitFor(`document.getElementById("n-favorites").textContent==="1"`);
  check("favourite added", true);

  // Play: the highlighted game is shown in the detail panel; tapping it again starts it. The bundled core boots the ROM offline.
  check("highlighted game shown in the detail panel", await js(`return document.querySelector(".game").classList.contains("sel") && document.querySelector("#detail h2").textContent==="OmniPlay Test"`));
  await js(`document.querySelector(".game").click()`);
  await waitFor(`location.pathname.endsWith("play.html")`);
  await waitFor(`window.__omniStarted===true`, 60000);
  check("fceumm core starts the game (bundled, offline)", true);
  await sleep(2500);
  const r = await js(`const b = document.querySelector("#game canvas").getBoundingClientRect(); return [b.x + b.width / 2, b.y + Math.min(b.height, b.width * 0.9375) * 0.3];`);
  const [R, G, B] = await pixel(Math.round(r[0]), Math.round(r[1]));
  const blue = B > 150 && R < 120 ? "blue" : `rgb(${R},${G},${B})`;
  check(`game renders the test picture (${blue})`, blue === "blue");
  await shot("4-oyun.png");

  // Back to the library: play time and recent list are updated.
  await js(`document.getElementById("back").click()`);
  await waitFor(`location.pathname.endsWith("index.html") && document.querySelectorAll(".game").length===1`);
  check("play time recorded and game listed as recent", await js(`return document.getElementById("n-recent").textContent==="1" && !document.querySelector(".game .sub").textContent.includes("hiç oynanmadı")`));
  await shot("5-geri-donus.png");

  // Device profile: settings show it; pinning "Zayıf" switches the light interface on.
  await js(`document.getElementById("settings-btn").click()`);
  await waitFor(`document.getElementById("s-prof")`);
  check("settings show the performance profile", await js(`return document.getElementById("s-prof").options.length === 4`));
  await js(`const s = document.getElementById("s-prof"); s.value = "zayif"; s.dispatchEvent(new Event("change"))`);
  check("weak profile turns on the light interface", await js(`return document.documentElement.classList.contains("lite")`));
  await shot("6-ayarlar-profil.png");
  await js(`const s = document.getElementById("s-prof"); s.value = "otomatik"; s.dispatchEvent(new Event("change"))`);
} catch (e) {
  check(`crashed: ${e.message}`, false);
} finally {
  ws?.close();
  chrome.kill();
  server.close();
  await sleep(500);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
  const failed = results.filter(([, ok]) => !ok).length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
