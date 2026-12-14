// OmniPlay Mobile — game screen. Loads the game file from the library and hands it to
// EmulatorJS (libretro cores compiled to WebAssembly, bundled under ejs/ — no CDN).
import * as DB from "./db.js";
import { SYSTEMS } from "./systems.js";
import { currentProfile, emulatorOptions } from "./device.js";

const id = new URLSearchParams(location.search).get("id");
let game = null;
let startedAt = 0;

function fail(msg) {
  const e = document.getElementById("error");
  e.innerHTML = `<div><p>${msg}</p><p><a href="index.html" style="color:#78e696">Kütüphaneye dön</a></p></div>`;
  e.hidden = false;
}

// Flush in-game saves (SRAM) and record play time. Safe to call more than once.
async function persist() {
  try { window.EJS_emulator?.gameManager?.saveSaveFiles(); } catch {}
  if (game && startedAt) {
    const secs = Math.round((Date.now() - startedAt) / 1000);
    startedAt = Date.now();
    const g = (await DB.get("games", game.id)) || game;
    g.playSeconds = (g.playSeconds || 0) + secs;
    g.lastPlayed = Date.now();
    await DB.put("games", g.id, g);
  }
}

async function goBack() {
  await persist();
  location.replace("index.html");
}
document.getElementById("back").onclick = goBack;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) persist();
  else if (game && window.EJS_emulator?.started) startedAt = Date.now();
});
// Android hardware back button (Capacitor App plugin, when running as the app).
window.Capacitor?.Plugins?.App?.addListener?.("backButton", goBack);

async function start() {
  game = id && (await DB.get("games", id));
  const rom = id && (await DB.get("roms", id));
  if (!game || !rom) return fail("Oyun bulunamadı. Kütüphaneden yeniden ekleyebilirsin.");
  const sys = SYSTEMS[game.system];
  document.title = `${game.title} · OmniPlay`;

  window.EJS_player = "#game";
  window.EJS_core = sys.core;
  window.EJS_gameUrl = new File([rom], game.fileName, { type: rom.type || "application/octet-stream" });
  window.EJS_gameName = `omniplay-${game.id}`;   // stable key for save files and states
  window.EJS_pathtodata = "ejs/";
  window.EJS_DEBUG_XX = true;                     // load the bundled (non-minified) sources
  window.EJS_language = "tr-TR";
  window.EJS_color = "#3159c9";
  window.EJS_backgroundColor = "#000000";
  window.EJS_startOnLoaded = true;
  window.EJS_startButtonName = "Oyna";
  window.EJS_threads = false;
  window.EJS_CacheLimit = 0;                      // the game already lives in our library; don't copy it
  window.EJS_disableDatabases = true;
  window.EJS_Buttons = { netplay: false, exitEmulation: false }; // no online play; our own back button exits
  window.EJS_defaultOptions = emulatorOptions(currentProfile().tier, game.system); // tuned to this phone
  if (game.system === "PS1") {
    const bios = await DB.get("bios", "PS1");
    if (bios) window.EJS_biosUrl = new File([bios], bios.name || "scph5501.bin");
  }
  window.EJS_onGameStart = () => { startedAt = Date.now(); window.__omniStarted = true; };

  // EmulatorJS looks up MediaRecorder (for its screen-recording button) while starting; iOS 14.0-14.2
  // and some WebKit builds don't have it, and the game then failed to start. A stand-in keeps the
  // game working; only the recording button is unavailable there.
  if (!window.MediaRecorder) {
    window.MediaRecorder = class { static isTypeSupported() { return false; } start() {} stop() {} };
  }
  const s = document.createElement("script");
  s.src = "ejs/loader.js";
  s.onerror = () => fail("Emülatör dosyaları yüklenemedi.");
  document.body.appendChild(s);
}

start();
