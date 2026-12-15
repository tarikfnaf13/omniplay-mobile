// Unit tests for the parts of OmniPlay Mobile that don't need a browser: system table, file
// name handling, generated covers, the stored-zip writer and the build output.
// Run: npm run build && node tests/unit.mjs
import { readFile, readdir } from "node:fs/promises";
import { crc32 } from "node:zlib";
import { fileURLToPath } from "node:url";
import { SYSTEMS, EXTENSIONS, ARCHIVES, ACCEPT, CORES, extOf, cleanTitle, binSystem, initials } from "../src/systems.js";
import { storeZip, cueTracks } from "../src/zip.js";
import { PROFILES, deviceTier, emulatorOptions, benchMs, loadProfile, saveProfile, summary } from "../src/device.js";

let passed = 0, failed = 0;
const check = (cond, name) => { if (cond) passed++; else { failed++; console.log("  FAIL " + name); } };
const src = (f) => readFile(fileURLToPath(new URL(`../src/${f}`, import.meta.url)), "utf8");

// ---------- system table ----------
for (const [key, s] of Object.entries(SYSTEMS)) {
  check(s.name && s.full && s.core && /^#[0-9a-f]{6}$/i.test(s.color), `${key}: complete entry`);
  check(Object.values(EXTENSIONS).includes(key), `${key}: has at least one extension`);
}
for (const [ext, sys] of Object.entries(EXTENSIONS)) {
  check(ext === ext.toLowerCase() && !ext.startsWith("."), `${ext}: bare lower-case extension`);
  check(sys in SYSTEMS, `${ext}: maps to a known system`);
  check(ACCEPT.split(",").includes("." + ext), `${ext}: offered in the file picker list`);
}
for (const a of [...ARCHIVES, "bin"]) check(ACCEPT.split(",").includes("." + a), `.${a} offered in the file picker list`);
check(new Set(ACCEPT.split(",")).size === ACCEPT.split(",").length, "file picker list has no duplicates");

const bundled = await readdir(fileURLToPath(new URL("../www/ejs/cores/", import.meta.url)));
for (const core of CORES) {
  check(bundled.includes(`${core}-wasm.data`), `${core}: core bundled in the app`);
  check(bundled.includes(`${core}-legacy-wasm.data`), `${core}: legacy (no-threads) core bundled`);
}

// ---------- file names ----------
const extCases = [["game.nes", "nes"], ["GAME.SFC", "sfc"], ["a.b.c.gba", "gba"], ["noext", ""], [".hidden", "hidden"],
  ["Tsubasa (Türkçe).smc", "smc"], ["disc.CUE", "cue"], ["x.", ""], ["arch.7z", "7z"], ["a/b/c.md", "md"],
  ["Final Fantasy VII (Disc 1).chd", "chd"], ["pce.PCE", "pce"], ["v1.2.gbc", "gbc"], ["a.Rar", "rar"]];
for (const [n, want] of extCases) check(extOf(n) === want, `extOf(${n}) = ${want}`);
for (const ext of Object.keys(EXTENSIONS)) {
  check(extOf(`Oyun.${ext}`) === ext && extOf(`OYUN.${ext.toUpperCase()}`) === ext, `extOf any case .${ext}`);
}

const titleCases = [
  ["Super Mario Bros. (World) [!].nes", "Super Mario Bros."], ["Sonic_The_Hedgehog.md", "Sonic The Hedgehog"],
  ["Tetris.gb", "Tetris"], ["Zelda (USA) (Rev 1) [!].sfc", "Zelda"], ["[!].nes", "[!]"],
  ["Captain Tsubasa III (Türkçe) (Kırmızı Kep).smc", "Captain Tsubasa III"], ["A  B.gba", "A B"],
  ["Pokemon - Red Version (USA, Europe) (SGB Enhanced).gb", "Pokemon - Red Version"],
  ["Crash Bandicoot (Europe).cue", "Crash Bandicoot"], ["noext", "noext"], ["game.tar.gz", "game.tar"],
  ["Kirby's Dream Land.gb", "Kirby's Dream Land"], ["Street Fighter II' Turbo.sfc", "Street Fighter II' Turbo"],
  ["Çılgın_Türk_Oyunu.nes", "Çılgın Türk Oyunu"], ["Mega Man 2 [o1].nes", "Mega Man 2"],
  ["R-Type (Japan).pce", "R-Type"], ["Game (Disc 1).chd", "Game"], ["___.nes", "___"],
];
for (const [n, want] of titleCases) check(cleanTitle(n) === want, `cleanTitle(${n}) = "${want}" (got "${cleanTitle(n)}")`);

const MB = 1024 * 1024;
for (const [size, want] of [[0, "MD"], [512 * 1024, "MD"], [4 * MB, "MD"], [10 * MB, "MD"], [16 * MB - 1, "MD"],
  [16 * MB, "PS1"], [100 * MB, "PS1"], [700 * MB, "PS1"]]) {
  check(binSystem(size) === want, `binSystem(${size}) = ${want}`);
}

const initialCases = [["Super Mario Bros", "SM"], ["Tetris", "TE"], ["the legend of zelda", "TL"], ["", "?"],
  ["Çılgın Türk", "ÇT"], ["ırmak işi", "Iİ"], ["Mega Man 2", "MM"], ["2 Fast", "2F"], ["R-Type", "RT"],
  ["!!!", "?"], ["Kirby's Adventure", "KS"], ["A", "A"], ["   spaced   out  ", "SO"], ["Pokémon Red", "PR"],
  ["ä", "Ä"], ["final fantasy vii", "FF"], ["Sonic & Knuckles", "SK"], ["123", "12"]];
for (const [t, want] of initialCases) check(initials(t) === want, `initials(${t}) = ${want} (got ${initials(t)})`);

// ---------- .cue sheets ----------
const cueCases = [
  ['FILE "Track 01.bin" BINARY\n  TRACK 01 MODE2/2352', ["Track 01.bin"]],
  ['FILE "a.bin" BINARY\nFILE "b.bin" BINARY\nFILE "c.bin" BINARY', ["a.bin", "b.bin", "c.bin"]],
  ["FILE game.bin BINARY", ["game.bin"]], ['file "lower.bin" binary', ["lower.bin"]],
  ['FILE "C:\\Games\\x.bin" BINARY', ["x.bin"]], ['FILE "dir/y.bin" BINARY', ["y.bin"]], ["", []],
  ['REM comment\n  FILE "z.bin" BINARY', ["z.bin"]], ['TRACK 01\nINDEX 01 00:00:00', []],
  ['\uFEFFFILE "bom.bin" BINARY'.replace("\uFEFF", ""), ["bom.bin"]],
  ['FILE "Türkçe Disk.bin" BINARY', ["Türkçe Disk.bin"]], ['  FILE   "spaced.bin"   BINARY', ["spaced.bin"]],
];
for (const [text, want] of cueCases) check(JSON.stringify(cueTracks(text)) === JSON.stringify(want), `cueTracks ${JSON.stringify(text).slice(0, 40)}`);

// ---------- stored zip: parse what storeZip writes and compare ----------
function readZip(buf) {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const endAt = buf.byteLength - 22;
  if (v.getUint32(endAt, true) !== 0x06054B50) throw new Error("no end record");
  const count = v.getUint16(endAt + 10, true);
  let p = v.getUint32(endAt + 16, true);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (v.getUint32(p, true) !== 0x02014B50) throw new Error("bad central header");
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), nlen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    if (v.getUint32(local, true) !== 0x04034B50) throw new Error("bad local header");
    const lnlen = v.getUint16(local + 26, true);
    const data = buf.subarray(local + 30 + lnlen, local + 30 + lnlen + size);
    out.push({ name, crc, data });
    p += 46 + nlen;
  }
  return out;
}
let seed = 42;
const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
for (let n = 0; n < 40; n++) {
  const entries = [];
  const files = 1 + Math.floor(rnd() * 4);
  for (let f = 0; f < files; f++) {
    const size = n === 0 ? 0 : Math.floor(rnd() * (n % 5 === 0 ? 300000 : 5000));
    const bytes = new Uint8Array(size).map(() => Math.floor(rnd() * 256));
    entries.push({ name: f === 0 ? `Oyun ${n}.cue` : `Oyun ${n} (Track ${f}) ç.bin`, blob: new Blob([bytes]), bytes });
  }
  let progressed = 0;
  const zip = new Uint8Array(await (await storeZip(entries, (d) => (progressed = d))).arrayBuffer());
  try {
    const got = readZip(zip);
    const ok = got.length === entries.length && got.every((g, i) => g.name === entries[i].name
      && g.crc === crc32(entries[i].bytes) && Buffer.compare(Buffer.from(g.data), Buffer.from(entries[i].bytes)) === 0);
    check(ok, `random zip #${n} (${files} files) round trips with correct CRCs`);
  } catch (e) {
    check(false, `random zip #${n}: ${e.message}`);
  }
}


// ---------- device profile (auto optimisation) ----------
const phones = [ // [cores, memoryGb, benchMs, webgl2] -> tier
  [[8, 8, 6, true], "guclu"], [[8, 12, 4, true], "guclu"], [[8, 6, 10, true], "guclu"], [[8, 8, 20, true], "guclu"],
  [[8, 4, 20, true], "orta"], [[6, 4, 25, true], "orta"], [[8, 3, 35, true], "zayif"], [[4, 4, 15, true], "orta"],
  [[4, 2, 40, true], "zayif"], [[4, 3, 60, true], "zayif"], [[2, 1, 90, true], "zayif"], [[8, 8, 6, false], "zayif"],
  [[8, 0, 8, true], "guclu"], [[4, 0, 35, true], "zayif"], [[6, 6, 28, true], "orta"],
];
for (const [[cores, memoryGb, bench, webgl2], want] of phones) {
  const got = deviceTier({ cores, memoryGb, benchMs: bench, webgl2 });
  check(got === want, `phone ${cores}c/${memoryGb}GB/${bench}ms/webgl2=${webgl2} -> ${want} (got ${got})`);
}
for (const tier of PROFILES) {
  for (const sys of Object.keys(SYSTEMS)) {
    const o = emulatorOptions(tier, sys);
    check(["enabled", "disabled"].includes(o.webgl2Enabled) && ["enabled", "disabled"].includes(o.rewindEnabled), `${tier}/${sys}: valid base options`);
    check(Object.values(o).every((v) => typeof v === "string"), `${tier}/${sys}: option values are strings`);
  }
}
check(emulatorOptions("guclu", "PS1").pcsx_rearmed_neon_enhancement_enable === "enabled", "strong phone: sharper PS1 picture");
check(emulatorOptions("zayif", "PS1").pcsx_rearmed_frameskip_type === "auto", "weak phone: PS1 skips frames when behind");
check(emulatorOptions("zayif", "SNES").snes9x_frameskip === "auto" && emulatorOptions("guclu", "SNES").snes9x_frameskip === "disabled", "SNES frameskip by tier");
check(emulatorOptions("zayif", "NES").webgl2Enabled === "disabled" && emulatorOptions("orta", "NES").webgl2Enabled === "enabled", "WebGL2 off only on weak phones");
check(emulatorOptions("guclu", "GB").rewindEnabled === "enabled" && emulatorOptions("orta", "GB").rewindEnabled === "disabled", "rewind only on strong phones");
let tick = 0;
check(benchMs(() => (tick += 7)) === 7, "speed test measures elapsed time");
check(benchMs() > 0, "speed test runs");
const mem = new Map();
const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
check(loadProfile(store) === null, "no saved profile at first");
saveProfile({ choice: "zayif", info: { cores: 8 } }, store);
check(loadProfile(store)?.choice === "zayif", "profile choice is saved");
store.setItem("omniplay-profile", "{broken");
check(loadProfile(store) === null, "broken saved profile is ignored");
check(summary({ cores: 8, memoryGb: 6, webgl2: true }) === "8 çekirdek · 6 GB", "summary text");
check(summary({ cores: 4, memoryGb: 0, webgl2: false }).includes("WebGL2 yok"), "summary mentions missing WebGL2");
const playSrc = await src("play.js");
check(/EJS_defaultOptions = emulatorOptions\(currentProfile\(\)\.tier, game\.system\)/.test(playSrc), "player uses the tuned options");
check(/html\.lite/.test(await src("style.css")), "light interface styles exist");

// ---------- build output and page wiring ----------
const [html, css, app] = await Promise.all([src("index.html"), src("style.css"), src("app.js")]);
for (const id of [...app.matchAll(/\$\("([\w-]+)"\)/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i)) {
  check(html.includes(`id="${id}"`), `index.html has #${id} used by app.js`);
}
for (const key of Object.keys(SYSTEMS)) {
  check(css.includes(`.cover.${key}`) && css.includes(`.sys-card.${key}`) && css.includes(`.tag.${key}`), `style.css colours the ${key} cover, carousel card and tag`);
}
check(!/https?:\/\//.test(app.replace(/\/\/.*$/gm, "")), "app.js makes no network requests");
check(/prefers-reduced-motion/.test(css), "background animation respects reduced motion");
check(!/#ff40a0|255, 64, 160/i.test(css), "no leftover pink from the old theme");
const built = await readdir(fileURLToPath(new URL("../www/", import.meta.url)));
for (const f of ["index.html", "app.js", "systems.js", "zip.js", "db.js", "play.html", "play.js", "style.css", "logo.png", "wallpaper.png", "device.js", "icons.js"]) {
  check(built.includes(f), `build contains ${f}`);
}
const builtFonts = await readdir(fileURLToPath(new URL("../www/fonts/", import.meta.url))).catch(() => []);
for (const f of ["RussoOne-Regular.ttf", "ChakraPetch-Regular.ttf", "ChakraPetch-SemiBold.ttf", "ChakraPetch-Bold.ttf", "OFL-RussoOne.txt", "OFL-ChakraPetch.txt"]) {
  check(builtFonts.includes(f), `build bundles fonts/${f}`);
  check(css.includes(f) || f.startsWith("OFL"), `style.css loads ${f} locally`);
}
check(!/[★⋯▶]/.test(app), "no glyph icons left in the library (SVG icons instead)");
check(/min-height: var\(--tap\)/.test(css) && /--tap: 48px/.test(css), "buttons keep 48px touch targets");
const builtCss = await readFile(fileURLToPath(new URL("../www/style.css", import.meta.url)), "utf8");
check(builtCss === css, "built style.css is up to date");

console.log(`OmniPlay Mobil unit: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
