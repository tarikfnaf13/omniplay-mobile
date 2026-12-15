// OmniPlay Mobile — library screen: import games, browse, favourites, recent, settings.
// Games never leave the device; there is no network code here.
import * as DB from "./db.js";
import { SYSTEMS, EXTENSIONS, ARCHIVES, ACCEPT, extOf, cleanTitle, binSystem, initials } from "./systems.js";
import { storeZip, cueTracks } from "./zip.js";
import { PROFILES, PROFILE_LABEL, currentProfile, saveProfile, measureDevice, applyUiTier, summary, deviceTier } from "./device.js";
import { icon } from "./icons.js";

export const APP_VERSION = "0.3.0";

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

let games = [];
let tab = "library";        // library | recent | favorites
let systemFilter = "";      // a SYSTEMS key, only with the "library" tab
let selectedId = null;      // the highlighted game; a second tap on it starts it

// Shown on the system cards.
const MAKER = { NES: "Nintendo · 1983", SNES: "Nintendo · 1990", GB: "Nintendo · 1989", GBC: "Nintendo · 1998",
  GBA: "Nintendo · 2001", MD: "Sega · 1988", SMS: "Sega · 1985", GG: "Sega · 1990", PCE: "NEC · 1987", PS1: "Sony · 1994" };
const VIEWS = { library: ["TÜMÜ", "Tüm oyunlar"], recent: ["SON", "Son oynananlar"], favorites: ["FAV", "Favoriler"] };

function fmtPlaytime(secs) {
  if (!secs) return "hiç oynanmadı";
  const m = Math.floor(secs / 60);
  return m < 60 ? `${Math.max(m, 1)} dk` : `${Math.floor(m / 60)} sa ${m % 60} dk`;
}
const fmtSize = (n) => (n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

// ---------- toast + bottom sheet ----------
let toastTimer;
function toast(msg, ms = 2400) {
  const t = $("toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => (t.hidden = true), ms);
}

function sheet(html) {
  $("sheet-body").innerHTML = html;
  $("sheet").hidden = false;
  return $("sheet-body");
}
function closeSheet() { $("sheet").hidden = true; }
$("sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") closeSheet(); });

function confirmSheet(title, text, okText, danger = false) {
  return new Promise((resolve) => {
    const b = sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p>
      <div class="row"><button id="c-no">Vazgeç</button><button id="c-yes" class="${danger ? "danger" : "primary"}">${esc(okText)}</button></div>`);
    b.querySelector("#c-no").onclick = () => { closeSheet(); resolve(false); };
    b.querySelector("#c-yes").onclick = () => { closeSheet(); resolve(true); };
  });
}

function pickSystem(fileName) {
  return new Promise((resolve) => {
    const b = sheet(`<h2>Hangi sistem?</h2><p>${esc(fileName)} bir arşiv dosyası. İçindeki oyunun sistemini seç.</p>
      <div class="stack">${Object.entries(SYSTEMS).map(([k, s]) => `<button data-sys="${k}">${esc(s.full)}</button>`).join("")}</div>
      <div class="row"><button id="c-skip">Bu dosyayı atla</button></div>`);
    b.querySelector(".stack").onclick = (e) => {
      const k = e.target.closest("[data-sys]")?.dataset.sys;
      if (k) { closeSheet(); resolve(k); }
    };
    b.querySelector("#c-skip").onclick = () => { closeSheet(); resolve(null); };
  });
}

// ---------- library ----------
async function load() {
  games = await DB.all("games");
  render();
}

function visible() {
  let list = games;
  if (tab === "recent") list = list.filter((g) => g.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed);
  else if (tab === "favorites") list = list.filter((g) => g.favorite);
  if (tab !== "recent") list = [...list].sort((a, b) => a.title.localeCompare(b.title, "tr"));
  if (systemFilter) list = list.filter((g) => g.system === systemFilter);
  const q = $("q").value.trim().toLocaleLowerCase("tr");
  if (q) list = list.filter((g) => g.title.toLocaleLowerCase("tr").includes(q));
  return list;
}

function fmtAgo(ts) {
  if (!ts) return "—";
  const days = Math.floor((new Date().setHours(24, 0, 0, 0) - ts) / 86400000);
  return days <= 0 ? "bugün" : days === 1 ? "dün" : days < 30 ? `${days} gün önce` : new Date(ts).toLocaleDateString("tr-TR");
}
const lastPlayed = () => games.filter((g) => g.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed)[0];

// ---------- system carousel ----------
function views() {
  const present = Object.keys(SYSTEMS).filter((k) => games.some((g) => g.system === k));
  return [...Object.keys(VIEWS).map((t) => ({ tab: t, sys: "" })), ...present.map((s) => ({ tab: "library", sys: s }))];
}
const viewIndex = (list) => list.findIndex((v) => v.tab === tab && v.sys === systemFilter);

function countFor(v) {
  if (v.sys) return games.filter((g) => g.system === v.sys).length;
  if (v.tab === "recent") return games.filter((g) => g.lastPlayed).length;
  if (v.tab === "favorites") return games.filter((g) => g.favorite).length;
  return games.length;
}

function cardHtml(v) {
  const n = countFor(v);
  if (v.sys) {
    const s = SYSTEMS[v.sys];
    return `<button class="sys-card ${v.sys}" data-sys="${v.sys}" aria-label="${esc(s.full)}, ${n} oyun">
      <span class="code">${esc(s.name)}</span><span class="full">${esc(s.full)}</span>
      <span class="meta">${esc(MAKER[v.sys])}<b>${n} oyun</b></span></button>`;
  }
  const [code, full] = VIEWS[v.tab];
  const glyph = v.tab === "favorites" ? icon("star", "fill") : v.tab === "recent" ? icon("clock") : icon("grid");
  return `<button class="sys-card all ${v.tab}" data-tab="${v.tab}" aria-label="${full}, ${n} oyun">
    <span class="code">${code}</span><span class="full">${full}</span>
    <span class="meta">${glyph}<b><span id="n-${v.tab}">${n}</span> oyun</b></span></button>`;
}

let carouselSig = "";
let programmaticScroll = false, scrollTimer;
function renderCarousel(smooth) {
  const list = views();
  const sig = list.map((v) => `${v.tab}:${v.sys}:${countFor(v)}`).join("|");
  if (sig !== carouselSig) { $("tabs").innerHTML = list.map(cardHtml).join(""); carouselSig = sig; }
  const cards = [...$("tabs").children];
  const i = Math.max(0, viewIndex(list));
  cards.forEach((c, k) => { c.classList.toggle("on", k === i); c.setAttribute("aria-current", k === i ? "true" : "false"); });
  const c = cards[i], track = $("tabs");
  const left = c ? c.offsetLeft - (track.clientWidth - c.offsetWidth) / 2 : 0;
  if (c && Math.abs(track.scrollLeft - left) > 2) {
    programmaticScroll = true;
    track.scrollTo({ left, behavior: smooth ? "smooth" : "auto" });
  }
  const sys = systemFilter && SYSTEMS[systemFilter];
  document.body.style.setProperty("--tint", sys ? sys.color : "#3046d8");
}

function setView(v, smooth = true) {
  if (v.tab === tab && v.sys === systemFilter) return;
  tab = v.tab;
  systemFilter = v.sys;
  selectedId = null;
  render(smooth);
}
function stepView(d) {
  const list = views();
  setView(list[(Math.max(0, viewIndex(list)) + d + list.length) % list.length]);
}

// Swiping the carousel picks the card that ends up in the middle, like a console menu.
$("tabs").addEventListener("scroll", () => {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    if (programmaticScroll) { programmaticScroll = false; return; }
    const track = $("tabs"), mid = track.scrollLeft + track.clientWidth / 2;
    const cards = [...track.children];
    if (!cards.length) return;
    const near = cards.reduce((a, c) => (Math.abs(c.offsetLeft + c.offsetWidth / 2 - mid) < Math.abs(a.offsetLeft + a.offsetWidth / 2 - mid) ? c : a));
    const v = views()[cards.indexOf(near)];
    if (v) setView(v, false);
  }, 160);
}, { passive: true });
$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest(".sys-card");
  if (b) setView({ tab: b.dataset.tab || "library", sys: b.dataset.sys || "" });
});
$("prev").onclick = () => stepView(-1);
$("next").onclick = () => stepView(1);

// ---------- game list + detail ----------
function render(smooth = false) {
  renderCarousel(smooth);
  const list = visible();
  const sys = systemFilter && SYSTEMS[systemFilter];
  $("view-name").textContent = `${sys ? sys.full : VIEWS[tab][1]} · ${list.length}`;
  document.body.classList.toggle("no-games", !list.length);
  if (!list.length) {
    $("detail").innerHTML = "";
    $("list").innerHTML = games.length
      ? `<div class="empty">${icon("search", "ic-lg")}<b>Burada oyun yok</b><p>${tab === "favorites" ? "Bir oyunu seçip yıldıza dokunarak favorilere ekleyebilirsin." : tab === "recent" ? "Oynadığın oyunlar burada görünür." : "Aramana uyan oyun yok."}</p></div>`
      : `<div class="empty">${icon("gamepad", "ic-lg")}<b>Kütüphanen boş</b>
          <p>Sağ üstteki <b>+ Oyun ekle</b> ile telefonundaki oyun dosyalarını seç. NES, SNES, Game Boy / Color / Advance, Mega Drive, Master System, Game Gear, PC Engine ve PlayStation desteklenir.</p>
          <p>OmniPlay oyun içermez. Yalnızca sahibi olduğun oyunların yedeklerini kullan.</p></div>`;
    return;
  }
  if (!list.some((g) => g.id === selectedId)) {
    const last = lastPlayed();
    selectedId = (last && list.includes(last) ? last : list[0]).id;
  }
  $("list").innerHTML = list.map((g) => `
    <div class="game ${esc(g.system)}${g.id === selectedId ? " sel" : ""}" data-id="${esc(g.id)}" role="option" aria-selected="${g.id === selectedId}" tabindex="${g.id === selectedId ? 0 : -1}">
      <i class="tag ${esc(g.system)}">${esc(SYSTEMS[g.system].name)}</i>
      <span class="info"><span class="title">${esc(g.title)}</span><span class="sub">${fmtPlaytime(g.playSeconds)}</span></span>
      ${g.favorite ? `<span class="fav" aria-label="favori">${icon("star", "fill")}</span>` : ""}
    </div>`).join("");
  renderDetail();
}

function renderDetail() {
  const g = games.find((x) => x.id === selectedId);
  if (!g) return;
  const s = SYSTEMS[g.system];
  const isLast = g === lastPlayed();
  $("detail").innerHTML = `
    <div class="cover ${esc(g.system)}" aria-hidden="true">
      <span class="sys">${esc(s.name)}</span><span class="mono">${esc(initials(g.title))}</span>
    </div>
    <div class="d-info">
      <small>${isLast ? "KALDIĞIN YERDEN DEVAM ET" : esc(s.full.toLocaleUpperCase("tr"))}</small>
      <h2>${esc(g.title)}</h2>
      <dl>
        <div><dt>Oynama</dt><dd>${fmtPlaytime(g.playSeconds)}</dd></div>
        <div><dt>Son</dt><dd>${fmtAgo(g.lastPlayed)}</dd></div>
        <div><dt>Boyut</dt><dd>${fmtSize(g.size)}</dd></div>
      </dl>
    </div>
    <div class="d-actions">
        <button class="primary play" data-play="${esc(g.id)}">${icon("play", "fill")}OYNA</button>
        <button class="ib${g.favorite ? " on" : ""}" data-fav="${esc(g.id)}" aria-pressed="${g.favorite}" aria-label="Favori">${icon("star", g.favorite ? "fill" : "")}</button>
        <button class="ib" data-more="${esc(g.id)}" aria-label="${esc(g.title)} seçenekleri">${icon("more")}</button>
    </div>`;
}

function select(id, focus = false) {
  selectedId = id;
  for (const row of $("list").querySelectorAll(".game")) {
    const on = row.dataset.id === id;
    row.classList.toggle("sel", on);
    row.setAttribute("aria-selected", on);
    row.tabIndex = on ? 0 : -1;
    if (on) { row.scrollIntoView({ block: "nearest" }); if (focus) row.focus({ preventScroll: true }); }
  }
  renderDetail();
}
function stepGame(d) {
  const list = visible();
  const i = list.findIndex((g) => g.id === selectedId);
  if (list.length) select(list[Math.min(list.length - 1, Math.max(0, i + d))].id, true);
}

async function toggleFav(id) {
  const g = games.find((x) => x.id === id);
  if (!g) return;
  g.favorite = !g.favorite;
  await DB.put("games", g.id, g);
  render();
  toast(g.favorite ? "Favorilere eklendi" : "Favorilerden çıkarıldı");
}

function play(id) {
  location.href = `play.html?id=${encodeURIComponent(id)}`;
}

$("list").addEventListener("click", (e) => {
  const row = e.target.closest("[data-id]");
  if (!row) return;
  if (row.dataset.id === selectedId) play(row.dataset.id);
  else select(row.dataset.id);
});
$("detail").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (b?.dataset.play) play(b.dataset.play);
  else if (b?.dataset.fav) toggleFav(b.dataset.fav);
  else if (b?.dataset.more) gameMenu(b.dataset.more);
});
$("q").addEventListener("input", () => render());

// ---------- keyboard + gamepad: browse like a console ----------
const menuOpen = () => !$("sheet").hidden;
document.addEventListener("keydown", (e) => {
  if (menuOpen() || e.target.matches("input, select")) return;
  const act = { ArrowLeft: () => stepView(-1), ArrowRight: () => stepView(1), ArrowUp: () => stepGame(-1), ArrowDown: () => stepGame(1),
    Enter: () => selectedId && play(selectedId) }[e.key];
  if (act) { e.preventDefault(); act(); }
});

// Standard gamepad mapping: A 0, B 1, Y 3, LB 4, RB 5, Start 9, D-pad 12-15.
const PAD = { a: 0, b: 1, y: 3, lb: 4, rb: 5, start: 9, up: 12, down: 13, left: 14, right: 15 };
let padHeld = {}, padNext = 0;
function padLoop(t) {
  const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
  if (pad) {
    const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    const now = Object.fromEntries(Object.entries(PAD).map(([k, b]) => [k, !!pad.buttons[b]?.pressed]));
    now.up ||= ay < -0.6; now.down ||= ay > 0.6; now.left ||= ax < -0.6; now.right ||= ax > 0.6;
    const fresh = (k) => now[k] && !padHeld[k];
    if (menuOpen()) {
      if (fresh("b")) closeSheet();
    } else {
      const vert = now.up ? -1 : now.down ? 1 : 0;
      if (vert && (fresh("up") || fresh("down"))) { stepGame(vert); padNext = t + 380; }  // held: repeat after a pause
      else if (vert && t > padNext) { stepGame(vert); padNext = t + 110; }
      if (fresh("left") || fresh("lb")) stepView(-1);
      if (fresh("right") || fresh("rb")) stepView(1);
      if (fresh("a") && selectedId) play(selectedId);
      if (fresh("y") && selectedId) toggleFav(selectedId);
      if (fresh("start")) $("settings-btn").click();
    }
    padHeld = now;
  }
  requestAnimationFrame(padLoop);
}
function showHints() {
  const pad = [...(navigator.getGamepads?.() || [])].some(Boolean);
  $("hints").innerHTML = pad
    ? `<span><i>A</i>Oyna</span><span><i>Y</i>Favori</span><span><i>LB</i><i>RB</i>Sistem</span><span><i>START</i>Ayarlar</span>`
    : `<span><i>1×</i>Seç</span><span><i>2×</i>Oyna</span><span><i>◄ ►</i>Sistem değiştir</span>`;
}
window.addEventListener("gamepadconnected", showHints);
window.addEventListener("gamepaddisconnected", showHints);
requestAnimationFrame(padLoop);

async function gameMenu(id) {
  const g = games.find((x) => x.id === id);
  if (!g) return;
  const b = sheet(`<h2>${esc(g.title)}</h2>
    <table class="kv">
      <tr><td>Sistem</td><td>${esc(SYSTEMS[g.system].full)}</td></tr>
      <tr><td>Dosya</td><td>${esc(g.fileName)} · ${fmtSize(g.size)}</td></tr>
      <tr><td>Oynama süresi</td><td>${fmtPlaytime(g.playSeconds)}</td></tr>
      <tr><td>Son oynama</td><td>${g.lastPlayed ? new Date(g.lastPlayed).toLocaleString("tr-TR") : "—"}</td></tr>
    </table>
    <div class="stack">
      <button class="primary" id="m-play">Oyna</button>
      <button id="m-fav">${g.favorite ? "Favorilerden çıkar" : "Favorilere ekle"}</button>
      <button id="m-rename">Adını değiştir</button>
      <button class="danger" id="m-del">Kütüphaneden sil</button>
    </div>
    <div class="row"><button id="m-close">Kapat</button></div>`);
  b.querySelector("#m-play").onclick = () => play(id);
  b.querySelector("#m-close").onclick = closeSheet;
  b.querySelector("#m-fav").onclick = () => { closeSheet(); toggleFav(id); };
  b.querySelector("#m-rename").onclick = () => {
    const r = sheet(`<h2>Adını değiştir</h2><label for="r-name">Oyunun adı</label><input id="r-name" value="${esc(g.title)}">
      <div class="row"><button id="r-no">Vazgeç</button><button id="r-yes" class="primary">Kaydet</button></div>`);
    r.querySelector("#r-name").focus();
    r.querySelector("#r-no").onclick = closeSheet;
    r.querySelector("#r-yes").onclick = async () => {
      const v = r.querySelector("#r-name").value.trim();
      if (v) { g.title = v; await DB.put("games", g.id, g); }
      closeSheet();
      render();
    };
  };
  b.querySelector("#m-del").onclick = async () => {
    if (!(await confirmSheet("Oyunu sil", `“${g.title}” kütüphaneden ve bu cihazdan silinecek. Kayıtlı oyun durumların (save state) EmulatorJS'te kalır.`, "Sil", true))) return;
    await DB.del("roms", g.id);
    await DB.del("games", g.id);
    games = games.filter((x) => x.id !== id);
    render();
    toast("Oyun silindi");
  };
}

// ---------- import ----------
// Android's picker turns "accept" into MIME types and silently drops extensions it has no MIME
// for (.sfc, .nes, .gba…), which greys out every ROM. In the app, show all files and filter here.
if (!window.Capacitor?.isNativePlatform?.()) $("file").accept = ACCEPT;
$("add").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  let files = [...e.target.files];
  e.target.value = "";
  let added = 0, skipped = 0;
  const missingTracks = [];

  // A .cue sheet only works next to its .bin tracks: pack each complete set into one zip.
  const byName = new Map(files.map((f) => [f.name.toLowerCase(), f]));
  const jobs = [];
  for (const cue of files.filter((f) => extOf(f.name) === "cue")) {
    const tracks = cueTracks(await cue.text()).map((n) => byName.get(n.toLowerCase()));
    if (!tracks.length || tracks.some((t) => !t)) { missingTracks.push(cue.name); files = files.filter((f) => f !== cue); continue; }
    files = files.filter((f) => f !== cue && !tracks.includes(f));
    jobs.push({ cue, tracks });
  }
  for (const { cue, tracks } of jobs) {
    const zip = await storeZip([cue, ...tracks].map((f) => ({ name: f.name, blob: f })),
      (done, total) => toast(`${cleanTitle(cue.name)} hazırlanıyor… %${Math.floor((done / total) * 100)}`, 0));
    files.push(new File([zip], cue.name.replace(/\.cue$/i, ".zip"), { type: "application/zip" }));
    files[files.length - 1].system = "PS1";
  }

  for (const f of files) {
    const ext = extOf(f.name);
    let system = f.system || EXTENSIONS[ext] || (ext === "bin" ? binSystem(f.size) : undefined);
    if (!system && ARCHIVES.includes(ext)) system = await pickSystem(f.name);
    if (!system) { skipped++; continue; }
    const dup = games.find((g) => g.fileName === f.name && g.size === f.size);
    if (dup) { skipped++; continue; }
    const g = { id: uid(), title: cleanTitle(f.name), system, fileName: f.name, size: f.size,
                addedAt: Date.now(), lastPlayed: 0, playSeconds: 0, favorite: false };
    await DB.put("roms", g.id, f);
    await DB.put("games", g.id, g);
    games.push(g);
    added++;
  }
  render();
  if (missingTracks.length) {
    toast(`${missingTracks.join(", ")}: .cue dosyasını yanındaki .bin dosyalarıyla birlikte seç`, 6000);
  } else {
    toast(added ? `${added} oyun eklendi${skipped ? ` · ${skipped} atlandı` : ""}` : "Desteklenen yeni oyun bulunamadı");
  }
  // Ask the browser/WebView to keep our storage even when the phone is low on space.
  navigator.storage?.persist?.().catch(() => {});
};

// ---------- settings / about ----------
$("settings-btn").onclick = async () => {
  const bios = await DB.get("bios", "PS1");
  let usage = "";
  try {
    const est = await navigator.storage.estimate();
    usage = `${fmtSize(est.usage || 0)} kullanılıyor`;
  } catch { usage = "bilinmiyor"; }
  const stored = currentProfile();
  const prof = { ...stored, autoTier: deviceTier(stored.info) };
  const b = sheet(`<h2>Ayarlar</h2>
    <table class="kv">
      <tr><td>Depolama</td><td>${esc(usage)} · ${games.length} oyun</td></tr>
      <tr><td>PS1 BIOS</td><td>${bios ? `<span class="ok">Yüklü</span> (${esc(bios.name)})` : "Yok — çoğu oyun BIOS'suz da çalışır"}</td></tr>
    </table>
    <label for="s-prof">Performans profili <small>(${esc(summary(prof.info))})</small></label>
    <select id="s-prof">${["otomatik", ...PROFILES].map((k) => `<option value="${k}" ${prof.choice === k ? "selected" : ""}>${k === "otomatik" ? `Otomatik (${PROFILE_LABEL[prof.autoTier]})` : PROFILE_LABEL[k]}</option>`).join("")}</select>
    <p class="hint">Güçlü: PS1 için daha net görüntü ve geri sarma. Zayıf: kare atlama, sade arayüz, daha az pil.</p>
    <div class="stack">
      <button id="s-remeasure">Bu telefonu yeniden ölç</button>
      <button id="s-bios">${bios ? "PS1 BIOS'u değiştir" : "PS1 BIOS ekle (isteğe bağlı)"}</button>
      ${bios ? '<button class="danger" id="s-bios-del">PS1 BIOS\'u kaldır</button>' : ""}
    </div>
    <p>Kontroller, ses, görüntü filtresi ve kayıt yuvaları oyun ekranındaki menüden ayarlanır. Bluetooth / USB oyun kolları otomatik tanınır.</p>
    <div class="row"><button id="s-close">Kapat</button></div>`);
  b.querySelector("#s-close").onclick = closeSheet;
  b.querySelector("#s-prof").onchange = (e) => {
    saveProfile({ choice: e.target.value, info: prof.info });
    applyUiTier(currentProfile().tier);
    toast(`Profil: ${e.target.selectedOptions[0].textContent}`);
  };
  b.querySelector("#s-remeasure").onclick = () => {
    const info = measureDevice();
    saveProfile({ choice: "otomatik", info });
    applyUiTier(currentProfile().tier);
    closeSheet();
    toast(`Ölçüldü: ${PROFILE_LABEL[currentProfile().tier]} · ${summary(info)}`);
  };
  b.querySelector("#s-bios").onclick = () => $("bios-file").click();
  const del = b.querySelector("#s-bios-del");
  if (del) del.onclick = async () => { await DB.del("bios", "PS1"); closeSheet(); toast("PS1 BIOS kaldırıldı"); };
};
$("bios-file").onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  await DB.put("bios", "PS1", f);
  closeSheet();
  toast("PS1 BIOS kaydedildi");
};

$("about-btn").onclick = () => {
  const b = sheet(`<h2>OmniPlay Mobil ${APP_VERSION}</h2>
    <p>OmniPlay masaüstü emülatörünün Android sürümü. Oyunlar ve kayıtlar yalnızca bu cihazda tutulur; uygulama internete veri göndermez.</p>
    <table class="kv">
      <tr><td>Geliştirici</td><td>tarikfnaf13</td></tr>
      <tr><td>Lisans</td><td>GPL-3.0 veya sonrası</td></tr>
      <tr><td>Emülasyon</td><td>EmulatorJS (GPL-3.0) ve libretro çekirdekleri: FCEUmm, Snes9x, Gambatte, mGBA, Genesis Plus GX, Mednafen PCE, PCSX ReARMed — her biri kendi lisansıyla.</td></tr>
      <tr><td>Oyunlar</td><td>OmniPlay oyun içermez ve indirmez. Yalnızca sahibi olduğun oyunların yedeklerini kullan.</td></tr>
    </table>
    <div class="row"><button id="a-close">Kapat</button></div>`);
  b.querySelector("#a-close").onclick = closeSheet;
};

applyUiTier(currentProfile().tier);
$("ver").textContent = "v" + APP_VERSION;
showHints();
load();
