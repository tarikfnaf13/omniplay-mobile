// Showcase screenshots for promo videos: a library of made-up game titles (no real games),
// one "continue" game and favourites, captured at phone size. Not a test.
// Run: npm run build && node tests/showcase.mjs   (images in tests/shots/showcase/)
import http from "node:http";
import { readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join, extname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const ROOT = fileURLToPath(new URL("../www/", import.meta.url));
const SHOTS = fileURLToPath(new URL(`./shots/${process.env.OUT || "showcase"}/`, import.meta.url));
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
                ".json": "application/json", ".wasm": "application/wasm" };
const W = Number(process.env.W || 412), H = Number(process.env.H || 915);
const EXTRA = Number(process.env.EXTRA || 0);
const BASE_GAMES = ["Neon Runner.nes", "Pixel Kale.sfc", "Uzay Tavşanı.gba", "Kristal Mağarası.gb", "Retro Rally.md",
  "Gece Ninjası.pce", "Balon Avcısı.gbc", "Ejderha Adası.sfc", "Robot Fabrikası.sms", "Yıldız Pilotu.gg"];
const GAMES = [...BASE_GAMES, ...Array.from({ length: EXTRA }, (_, i) => `Deneme Oyunu ${String(i + 1).padStart(3, "0")}.${["nes", "sfc", "gba", "md", "gb"][i % 5]}`)];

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
  `--window-size=${W},${H}`, "--no-first-run", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });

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

try {
  await mkdir(SHOTS, { recursive: true });
  await connect();
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url });
  await waitFor(`document.querySelector(".empty")`);
  await shot("0-bos.png");
  await js(`
    const dt = new DataTransfer();
    for (const n of ${JSON.stringify(GAMES)}) dt.items.add(new File([new Uint8Array(1024)], n));
    const input = document.getElementById("file");
    input.files = dt.files;
    input.dispatchEvent(new Event("change"));`);
  await waitFor(`document.querySelectorAll(".game").length===${GAMES.length}`);
  await js(`
    const DB = await import("./db.js");
    const now = Date.now();
    for (const g of await DB.all("games")) {
      if (g.title === "Neon Runner") Object.assign(g, { lastPlayed: now, playSeconds: 4380, favorite: true });
      if (g.title === "Ejderha Adası") Object.assign(g, { lastPlayed: now - 86400000, playSeconds: 1500, favorite: true });
      if (g.title === "Uzay Tavşanı") Object.assign(g, { lastPlayed: now - 2 * 86400000, playSeconds: 620 });
      await DB.put("games", g.id, g);
    }`);
  await send("Page.reload");
  await waitFor(`document.querySelectorAll(".game").length===${GAMES.length} && document.querySelector(".hero")`);
  await sleep(600);
  await shot("1-kutuphane.png");
  await js(`window.scrollTo(0, 420)`); await sleep(300); await shot("2-kutuphane-asagi.png");
  await js(`window.scrollTo(0, document.body.scrollHeight)`); await sleep(400); await shot("2b-en-alt.png"); await js(`window.scrollTo(0, 0)`);
  await js(`document.querySelector('[data-tab="favorites"]').click()`); await sleep(300); await shot("3-favoriler.png");
  await js(`document.querySelector('[data-tab="library"]').click(); document.querySelector('[data-sys="SNES"]').click()`); await sleep(300); await shot("4-snes-filtre.png");
  await js(`document.querySelector('[data-sys=""]').click(); document.querySelector("[data-more]").click()`); await sleep(400); await shot("5-oyun-menusu.png");
  console.log("showcase saved to", SHOTS);
} catch (e) {
  console.log("showcase failed:", e.message);
  process.exitCode = 1;
} finally {
  ws?.close();
  chrome.kill();
  server.close();
  await sleep(500);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
