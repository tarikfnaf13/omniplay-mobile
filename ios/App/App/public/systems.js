// Supported systems: file extension -> system, and system -> EmulatorJS (libretro) core.
// Same cores as OmniPlay desktop where the phone can run them; PS1 uses pcsx_rearmed
// (fast on phones, works without a BIOS). PS2 is desktop-only.
export const SYSTEMS = {
  NES: { name: "NES", full: "Nintendo (NES / Famicom)", core: "fceumm", color: "#c8343c" },
  SNES: { name: "SNES", full: "Super Nintendo", core: "snes9x", color: "#7d5bbe" },
  GB: { name: "GB", full: "Game Boy", core: "gambatte", color: "#6f8f3a" },
  GBC: { name: "GBC", full: "Game Boy Color", core: "gambatte", color: "#2f9e8f" },
  GBA: { name: "GBA", full: "Game Boy Advance", core: "mgba", color: "#4c5fd7" },
  MD: { name: "MD", full: "Sega Mega Drive / Genesis", core: "genesis_plus_gx", color: "#2b2f3a" },
  SMS: { name: "SMS", full: "Sega Master System", core: "genesis_plus_gx", color: "#b0322b" },
  GG: { name: "GG", full: "Sega Game Gear", core: "genesis_plus_gx", color: "#3b3f8f" },
  PCE: { name: "PCE", full: "PC Engine / TurboGrafx-16", core: "mednafen_pce", color: "#d07a1e" },
  PS1: { name: "PS1", full: "PlayStation", core: "pcsx_rearmed", color: "#5a6270" },
};

export const EXTENSIONS = {
  nes: "NES", fds: "NES", unf: "NES", unif: "NES",
  sfc: "SNES", smc: "SNES",
  gb: "GB", gbc: "GBC", gba: "GBA",
  md: "MD", gen: "MD", smd: "MD", sms: "SMS", sg: "SMS", gg: "GG",
  pce: "PCE",
  chd: "PS1", pbp: "PS1", cue: "PS1", m3u: "PS1",
};

// Archives can hold any system: the player picks it on import. EmulatorJS unpacks all three.
export const ARCHIVES = ["zip", "7z", "rar"];

// ".bin" is both a Mega Drive cartridge (at most ~10 MB) and a PS1 disc track (tens of MB and up).
export function binSystem(size) {
  return size >= 16 * 1024 * 1024 ? "PS1" : "MD";
}

export const CORES = [...new Set(Object.values(SYSTEMS).map((s) => s.core))];

export function extOf(name) {
  const i = name.lastIndexOf(".");
  return i < 0 ? "" : name.slice(i + 1).toLowerCase();
}

export function cleanTitle(name) {
  // Same idea as the desktop app: drop the extension and bracketed tags like (USA) [!].
  const stem = name.replace(/\.[^.]+$/, "");
  const t = stem.replace(/\s*[([][^)\]]*[)\]]/g, "").replace(/[_]+/g, " ").replace(/\s{2,}/g, " ").trim();
  return t || stem;
}

export const ACCEPT = [...Object.keys(EXTENSIONS), "bin", ...ARCHIVES].map((e) => "." + e).join(",");

/** Up to two capital letters for a game's generated cover ("Super Mario Bros" → "SM"). */
export function initials(title) {
  const words = String(title).replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] || "?").slice(0, 2)).toLocaleUpperCase("tr");
}
