// Smoke test for every bundled core: imports one tiny self-made test program per system
// (each just loops forever; no commercial games), opens it in the player and records whether
// the core starts, whether the frame loop runs, and every console error on the way.
// Optional: SNES_ROM=<path to your own .sfc> also boots a real SNES game.
// Run: npm run build && node tests/systems.mjs   (screenshots in tests/shots/systems/)
import http from "node:http";
import { readFile, mkdir, writeFile, rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import { join, extname, basename } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../www/", import.meta.url));
const SHOTS = fileURLToPath(new URL("./shots/systems/", import.meta.url));
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml",
                ".json": "application/json", ".wasm": "application/wasm" };

// ---------- test programs (each one only spins in place) ----------
const NINTENDO_LOGO = [0xCE, 0xED, 0x66, 0x66, 0xCC, 0x0D, 0x00, 0x0B, 0x03, 0x73, 0x00, 0x83, 0x00, 0x0C, 0x00, 0x0D,
  0x00, 0x08, 0x11, 0x1F, 0x88, 0x89, 0x00, 0x0E, 0xDC, 0xCC, 0x6E, 0xE6, 0xDD, 0xDD, 0xD9, 0x99,
  0xBB, 0xBB, 0x67, 0x63, 0x6E, 0x0E, 0xEC, 0xCC, 0xDD, 0xDC, 0x99, 0x9F, 0xBB, 0xB9, 0x33, 0x3E];

function nes() {
  const prg = new Uint8Array(16384);
  prg.set([0x4C, 0x00, 0xC0]);                                   // JMP $C000
  prg.set([0x00, 0xC0, 0x00, 0xC0, 0x00, 0xC0], 0x3FFA);
  return [...[0x4E, 0x45, 0x53, 0x1A, 1, 1], ...new Array(10).fill(0), ...prg, ...new Uint8Array(8192)];
}
function gb(color) {
  const r = new Uint8Array(32768);
  r.set([0x00, 0xC3, 0x50, 0x01], 0x100);                        // NOP; JP $0150
  r.set(NINTENDO_LOGO, 0x104);
  r.set([..."OMNITEST"].map((c) => c.charCodeAt(0)), 0x134);
  if (color) r[0x143] = 0x80;
  let x = 0;
  for (let i = 0x134; i <= 0x14C; i++) x = (x - r[i] - 1) & 0xff;
  r[0x14D] = x;
  r.set([0x18, 0xFE], 0x150);                                    // JR -2
  return r;
}
function gba() {
  const r = new Uint8Array(1024);
  r.set([0xFE, 0xFF, 0xFF, 0xEA]);                               // B . (ARM)
  r.set([..."OMNITEST"].map((c) => c.charCodeAt(0)), 0xA0);
  r[0xB2] = 0x96;
  let c = 0;
  for (let i = 0xA0; i <= 0xBC; i++) c = (c - r[i]) & 0xff;
  r[0xBD] = (c - 0x19) & 0xff;
  return r;
}
function md() {
  const r = new Uint8Array(131072);
  r.set([0x00, 0xFF, 0xFE, 0x00, 0x00, 0x00, 0x02, 0x00]);       // SP, PC = $200
  r.set([..."SEGA MEGA DRIVE "].map((c) => c.charCodeAt(0)), 0x100);
  r.set([0x60, 0xFE], 0x200);                                    // BRA.S *
  return r;
}
function sms() {
  const r = new Uint8Array(32768);
  r.set([0xF3, 0x18, 0xFE]);                                     // DI; JR -2
  r.set([..."TMR SEGA"].map((c) => c.charCodeAt(0)), 0x7FF0);
  return r;
}
function pce() {
  const r = new Uint8Array(32768);
  r.set([0x78, 0x80, 0xFE]);                                     // SEI; BRA -2
  r.set([0x00, 0xE0], 0x1FFE);                                   // reset vector -> $E000 (bank 0)
  return r;
}

// A blank PS1 disc: one data track of empty 2352-byte sectors and its cue sheet. Imported as a
// pair, the app packs them into "Test PS1.zip"; the core then boots the (empty) disc.
const ps1Cue = Buffer.from('FILE "Test PS1.bin" BINARY\r\n  TRACK 01 MODE2/2352\r\n    INDEX 01 00:00:00\r\n');
const ps1Bin = new Uint8Array(2352 * 300);

// [system, library file name, files to import]
const CASES = [
  ["NES", "Test NES.nes", [["Test NES.nes", nes()]]],
  ["GB", "Test GB.gb", [["Test GB.gb", gb(false)]]],
  ["GBC", "Test GBC.gbc", [["Test GBC.gbc", gb(true)]]],
  ["GBA", "Test GBA.gba", [["Test GBA.gba", gba()]]],
  ["MD", "Test MD.md", [["Test MD.md", md()]]],
  ["SMS", "Test SMS.sms", [["Test SMS.sms", sms()]]],
  ["GG", "Test GG.gg", [["Test GG.gg", sms()]]],
  ["PCE", "Test PCE.pce", [["Test PCE.pce", pce()]]],
  ["PS1", "Test PS1.zip", [["Test PS1.cue", ps1Cue], ["Test PS1.bin", ps1Bin]]],
];
if (process.env.SNES_ROM) {
  const n = basename(process.env.SNES_ROM);
  CASES.push(["SNES", n, [[n, await readFile(process.env.SNES_ROM)]]]);
}
// Optional: SNES_RAR=<your own SNES game in a .rar>; the import asks for the system (answered SNES).
if (process.env.SNES_RAR) {
  const n = basename(process.env.SNES_RAR);
  CASES.push(["SNES", n, [[n, await readFile(process.env.SNES_RAR)]]]);
}

// ---------- harness (same DevTools plumbing as e2e.mjs) ----------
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
const profile = join(tmpdir(), `omni-sys-${Date.now()}`);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--window-size=412,915", "--no-first-run", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });

let ws, seq = 0;
const pending = new Map();
let log = [];
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const page = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === "page");
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((r) => (ws.onopen = r));
        ws.onmessage = (m) => {
          const d = JSON.parse(m.data);
          if (d.id && pending.has(d.id)) {
            const p = pending.get(d.id); pending.delete(d.id);
            d.error ? p.reject(new Error(d.error.message)) : p.resolve(d.result);
          }
          if (d.method === "Runtime.exceptionThrown") log.push("EXCEPTION " + (d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).split("\n")[0]);
          if (d.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(d.params.type))
            log.push(`${d.params.type.toUpperCase()} ` + d.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200));
          if (d.method === "Log.entryAdded" && ["error", "warning"].includes(d.params.entry.level))
            log.push(`${d.params.entry.level.toUpperCase()} ${d.params.entry.text.slice(0, 200)} ${d.params.entry.url || ""}`);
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
const waitFor = async (expr, ms) => {
  for (let t = 0; t < ms; t += 250) { if (await js(`return !!(${expr})`)) return true; await sleep(250); }
  return false;
};

const rows = [];
try {
  await mkdir(SHOTS, { recursive: true });
  await connect();
  for (const d of ["Page", "Runtime", "Log"]) await send(`${d}.enable`);
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36" });
  if (process.env.PROFILE) { // e.g. PROFILE=zayif: boot every core with that device profile's options
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem("omniplay-profile", JSON.stringify({ choice: "${process.env.PROFILE}", info: { cores: 4, memoryGb: 2, benchMs: 80, webgl2: true } }))` });
  }
  await send("Page.navigate", { url });
  await waitFor(`document.querySelector(".empty")`, 15000);
  log = [];
  await js(`
    const dt = new DataTransfer();
    for (const [name, b64] of ${JSON.stringify(CASES.flatMap(([, , fs]) => fs.map(([n, b]) => [n, Buffer.from(b).toString("base64")])))})
      dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], name));
    const input = document.getElementById("file"); input.files = dt.files; input.dispatchEvent(new Event("change"));`);
  // Archives ask which system is inside: answer SNES (the only archived case).
  await waitFor(`(document.querySelector("#sheet:not([hidden]) [data-sys=SNES]")?.click(), document.querySelectorAll(".game").length===${CASES.length})`, 20000);
  if (log.length) console.log("library:", log);
  const ids = await js(`
    const db = await new Promise(r=>{const q=indexedDB.open("omniplay");q.onsuccess=()=>r(q.result)});
    const all = await new Promise(r=>{const q=db.transaction("games").objectStore("games").getAll();q.onsuccess=()=>r(q.result)});
    return Object.fromEntries(all.map(g=>[g.fileName, [g.id, g.system]]));`);

  for (const [want, name] of CASES) {
    const [id, system] = ids[name] || [];
    log = [];
    await send("Page.navigate", { url: `${url}play.html?id=${id}` });
    const started = await waitFor(`window.__omniStarted===true || !document.getElementById("error").hidden`, 60000)
      && await js(`return window.__omniStarted===true`);
    // The frame counter proves the core is actually running, not just loaded.
    const f1 = started ? await js(`return window.EJS_emulator?.gameManager?.getFrameNum?.() ?? -1`) : -1;
    await sleep(1500);
    const f2 = started ? await js(`return window.EJS_emulator?.gameManager?.getFrameNum?.() ?? -1`) : -1;
    await sleep(Number(process.env.SHOT_WAIT_MS || 0));          // e.g. let a real game get past its intro
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    await writeFile(join(SHOTS, `${want}-${extname(name).slice(1)}.png`), Buffer.from(data, "base64"));
    // The core's own frame (independent of how headless Chrome composites WebGL).
    if (started) {
      if (process.env.SHOT_WAIT_MS) console.log(`      frame ${await js(`return window.EJS_emulator.gameManager.getFrameNum()`)} at screenshot`);
      const core = await js(`const b = await window.EJS_emulator.gameManager.screenshot(); let s = ""; for (const x of b) s += String.fromCharCode(x); return btoa(s);`);
      await writeFile(join(SHOTS, `${want}-${extname(name).slice(1)}-core.png`), Buffer.from(core, "base64"));
    }
    const err = await js(`return document.getElementById("error").hidden ? "" : document.getElementById("error").innerText`);
    rows.push({ want, system, started, running: f2 > f1, frames: `${f1}→${f2}`, err, log: [...new Set(log)] });
    const ok = system === want && started && f2 > f1;
    const opts = await js(`const o = window.EJS_defaultOptions || {}; return Object.entries(o).filter(([k]) => /frameskip|neon|webgl2/.test(k)).map(([k, v]) => k.replace(/^[a-z_]+?_(frameskip|neon)/, "$1") + "=" + v).join(" ")`);
    console.log(`${ok ? "✔" : "✖"} ${want.padEnd(4)} system=${system} started=${started} frames ${f1}→${f2}  [${opts}]${err ? " ERROR: " + err : ""}`);
    for (const l of new Set(log)) console.log(`      ${l}`);
  }
} catch (e) {
  console.log("crashed:", e.message);
  rows.push({ want: "harness", started: false });
} finally {
  ws?.close();
  chrome.kill();
  server.close();
  await sleep(500);
  await rm(profile, { recursive: true, force: true }).catch(() => {});
  const failed = rows.filter((r) => !(r.started && r.running)).length;
  console.log(`\n${rows.length - failed} running, ${failed} not running`);
  process.exit(failed ? 1 : 0);
}
