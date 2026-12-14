// OmniPlay Mobile — library screen: import games, browse, favourites, recent, settings.
// Games never leave the device; there is no network code here.
import * as DB from "./db.js";
import { SYSTEMS, EXTENSIONS, ARCHIVES, ACCEPT, extOf, cleanTitle, binSystem, initials } from "./systems.js";
import { storeZip, cueTracks } from "./zip.js";
import { PROFILES, PROFILE_LABEL, currentProfile, saveProfile, measureDevice, applyUiTier, summary, deviceTier } from "./device.js";

export const APP_VERSION = "0.2.0";

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

let games = [];
let tab = "library";
let systemFilter = "";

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

function render() {
  $("n-library").textContent = `(${games.length})`;
  $("n-recent").textContent = `(${games.filter((g) => g.lastPlayed).length})`;
  $("n-favorites").textContent = `(${games.filter((g) => g.favorite).length})`;
  document.querySelectorAll("#tabs [data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));

  const present = [...new Set(games.map((g) => g.system))];
  $("chips").innerHTML = present.length > 1
    ? [["", "Tümü"], ...present.map((s) => [s, SYSTEMS[s].name])].map(([k, t]) =>
        `<button data-sys="${k}" class="${systemFilter === k ? "on" : ""}">${k ? `<i class="dot ${k}"></i>` : ""}${esc(t)}</button>`).join("")
    : "";

  const list = visible();
  if (!list.length) {
    $("list").innerHTML = games.length
      ? `<div class="empty"><b>Burada oyun yok.</b><p>${tab === "favorites" ? "Bir oyunun ⋯ menüsünden favorilere ekleyebilirsin." : tab === "recent" ? "Oynadığın oyunlar burada görünür." : "Aramana uyan oyun yok."}</p></div>`
      : `<div class="empty"><b>Kütüphanen boş</b>
          <p>“+ Oyun ekle” ile telefonundaki oyun dosyalarını seç. NES, SNES, Game Boy / Color / Advance, Mega Drive, Master System, Game Gear, PC Engine ve PlayStation desteklenir.</p>
          <p>OmniPlay oyun içermez. Yalnızca sahibi olduğun oyunların yedeklerini kullan.</p></div>`;
    return;
  }
  // "Continue" card for the last played game, only on the plain library view.
  const last = games.filter((g) => g.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed)[0];
  const showHero = last && tab === "library" && !systemFilter && !$("q").value.trim();
  const hero = showHero ? `
    <div class="hero ${esc(last.system)}" data-id="${esc(last.id)}" role="button" tabindex="0" aria-label="${esc(last.title)} devam et">
      <div class="hero-text">
        <small>KALDIĞIN YERDEN DEVAM ET</small>
        <b>${esc(last.title)}</b>
        <span>${esc(SYSTEMS[last.system].full)} · ${fmtPlaytime(last.playSeconds)}</span>
      </div>
      <span class="hero-play" aria-hidden="true">▶</span>
    </div>` : "";
  $("list").innerHTML = hero + list.map((g) => `
    <div class="game" data-id="${esc(g.id)}" role="button" tabindex="0" aria-label="${esc(g.title)} oyna">
      <div class="cover ${esc(g.system)}" aria-hidden="true">
        <span class="sys">${esc(SYSTEMS[g.system].name)}</span>
        <span class="mono">${esc(initials(g.title))}</span>
        ${g.favorite ? '<span class="fav">★</span>' : ""}
      </div>
      <div class="info">
        <div class="title">${g.favorite ? '<span class="star">★</span> ' : ""}${esc(g.title)}</div>
        <div class="sub">${fmtPlaytime(g.playSeconds)}</div>
      </div>
      <button class="more" data-more="${esc(g.id)}" aria-label="${esc(g.title)} seçenekleri">⋯</button>
    </div>`).join("");
}

function play(id) {
  location.href = `play.html?id=${encodeURIComponent(id)}`;
}

$("list").addEventListener("click", (e) => {
  const more = e.target.closest("[data-more]");
  if (more) return gameMenu(more.dataset.more);
  const card = e.target.closest("[data-id]");
  if (card) play(card.dataset.id);
});
$("list").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.dataset?.id) play(e.target.dataset.id);
});
$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("[data-tab]");
  if (b) { tab = b.dataset.tab; render(); }
});
$("chips").addEventListener("click", (e) => {
  const b = e.target.closest("[data-sys]");
  if (b) { systemFilter = b.dataset.sys; render(); }
});
$("q").addEventListener("input", render);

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
  b.querySelector("#m-fav").onclick = async () => {
    g.favorite = !g.favorite;
    await DB.put("games", g.id, g);
    closeSheet();
    render();
    toast(g.favorite ? "Favorilere eklendi" : "Favorilerden çıkarıldı");
  };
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
load();
