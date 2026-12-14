// Device profile: OmniPlay Mobil measures the phone once (CPU cores, memory, WebGL2, a short JS
// speed test), sorts it into a tier and tunes the emulator and the interface to match.
// The player can pin a tier in Settings. Pure functions here are unit-tested in tests/unit.mjs.

export const PROFILES = ["guclu", "orta", "zayif"];
export const PROFILE_LABEL = { otomatik: "Otomatik", guclu: "Güçlü", orta: "Orta", zayif: "Zayıf" };
const KEY = "omniplay-profile";

/** A fixed bit of work; ~5 ms on a recent flagship, 30+ ms on an entry-level phone. */
export function benchMs(now = () => performance.now()) {
  const t0 = now();
  let x = 0;
  for (let i = 0; i < 400000; i++) x = (x + i * i) % 1000003;
  return now() - t0 + (x < 0 ? 1 : 0);
}

export function measureDevice(nav = navigator, doc = document) {
  let webgl2 = false;
  try { webgl2 = !!doc.createElement("canvas").getContext("webgl2"); } catch {}
  const runs = [benchMs(), benchMs(), benchMs()];
  return {
    cores: nav.hardwareConcurrency || 4,
    memoryGb: nav.deviceMemory || 0,           // Chrome reports 0.25…8, rounded; 0 = unknown
    webgl2,
    benchMs: Math.round(Math.min(...runs) * 10) / 10,
  };
}

/** guclu / orta / zayif: 2 points each for cores, memory and the speed test. */
export function deviceTier(info) {
  const { cores = 4, memoryGb = 0, benchMs: bench = 50, webgl2 = true } = info;
  let score = cores >= 8 ? 2 : cores >= 4 ? 1 : 0;
  score += memoryGb >= 6 ? 2 : memoryGb >= 4 || memoryGb === 0 ? 1 : 0;
  score += bench < 12 ? 2 : bench < 30 ? 1 : 0;
  if (!webgl2) score = Math.min(score, 2);
  return score >= 5 ? "guclu" : score >= 3 ? "orta" : "zayif";
}

/**
 * EmulatorJS default options for a tier and system. Strong phones get the sharper PS1 renderer and
 * rewind; weak phones skip frames when they fall behind, use the lighter WebGL1 path and no rewind.
 */
export function emulatorOptions(tier, system) {
  const o = {
    webgl2Enabled: tier === "zayif" ? "disabled" : "enabled",
    rewindEnabled: tier === "guclu" ? "enabled" : "disabled",
    shader: "disabled",
  };
  const skip = tier === "zayif" ? "auto" : "disabled";
  const perCore = {
    SNES: { snes9x_frameskip: skip },
    GBA: { mgba_frameskip: skip },
    MD: { genesis_plus_gx_frameskip: skip }, SMS: { genesis_plus_gx_frameskip: skip }, GG: { genesis_plus_gx_frameskip: skip },
    PS1: {
      pcsx_rearmed_frameskip_type: tier === "guclu" ? "disabled" : "auto",
      pcsx_rearmed_neon_enhancement_enable: tier === "guclu" ? "enabled" : "disabled",
    },
  };
  return { ...o, ...(perCore[system] || {}) };
}

export function loadProfile(storage = globalThis.localStorage) {
  try {
    const p = JSON.parse(storage.getItem(KEY) || "null");
    if (p && p.info) return p;
  } catch {}
  return null;
}

export function saveProfile(p, storage = globalThis.localStorage) {
  try { storage.setItem(KEY, JSON.stringify(p)); } catch {}
}

/** The stored profile, measuring the device the first time. */
export function currentProfile(storage = globalThis.localStorage) {
  let p = loadProfile(storage);
  if (!p) {
    p = { choice: "otomatik", info: measureDevice() };
    saveProfile(p, storage);
  }
  return { ...p, tier: PROFILES.includes(p.choice) ? p.choice : deviceTier(p.info) };
}

/** Light interface on weak phones: no blur, no moving light (those cost the most on slow GPUs). */
export function applyUiTier(tier, root = document.documentElement) {
  root.classList.toggle("lite", tier === "zayif");
}

export function summary(info) {
  const mem = info.memoryGb ? ` · ${info.memoryGb} GB` : "";
  return `${info.cores} çekirdek${mem}${info.webgl2 ? "" : " · WebGL2 yok"}`;
}
