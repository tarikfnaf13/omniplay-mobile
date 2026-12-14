// Tiny self-made test programs, one per system (each only spins in place; no commercial games).
// Shared by tests/systems.mjs and tests/webkit.mjs.
const NINTENDO_LOGO = [0xCE, 0xED, 0x66, 0x66, 0xCC, 0x0D, 0x00, 0x0B, 0x03, 0x73, 0x00, 0x83, 0x00, 0x0C, 0x00, 0x0D,
  0x00, 0x08, 0x11, 0x1F, 0x88, 0x89, 0x00, 0x0E, 0xDC, 0xCC, 0x6E, 0xE6, 0xDD, 0xDD, 0xD9, 0x99,
  0xBB, 0xBB, 0x67, 0x63, 0x6E, 0x0E, 0xEC, 0xCC, 0xDD, 0xDC, 0x99, 0x9F, 0xBB, 0xB9, 0x33, 0x3E];

export function nes() {
  const prg = new Uint8Array(16384);
  prg.set([0x4C, 0x00, 0xC0]);                                   // JMP $C000
  prg.set([0x00, 0xC0, 0x00, 0xC0, 0x00, 0xC0], 0x3FFA);
  return [...[0x4E, 0x45, 0x53, 0x1A, 1, 1], ...new Array(10).fill(0), ...prg, ...new Uint8Array(8192)];
}
export function gb(color) {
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
export function gba() {
  const r = new Uint8Array(1024);
  r.set([0xFE, 0xFF, 0xFF, 0xEA]);                               // B . (ARM)
  r.set([..."OMNITEST"].map((c) => c.charCodeAt(0)), 0xA0);
  r[0xB2] = 0x96;
  let c = 0;
  for (let i = 0xA0; i <= 0xBC; i++) c = (c - r[i]) & 0xff;
  r[0xBD] = (c - 0x19) & 0xff;
  return r;
}
export function md() {
  const r = new Uint8Array(131072);
  r.set([0x00, 0xFF, 0xFE, 0x00, 0x00, 0x00, 0x02, 0x00]);       // SP, PC = $200
  r.set([..."SEGA MEGA DRIVE "].map((c) => c.charCodeAt(0)), 0x100);
  r.set([0x60, 0xFE], 0x200);                                    // BRA.S *
  return r;
}
export function sms() {
  const r = new Uint8Array(32768);
  r.set([0xF3, 0x18, 0xFE]);                                     // DI; JR -2
  r.set([..."TMR SEGA"].map((c) => c.charCodeAt(0)), 0x7FF0);
  return r;
}
export function pce() {
  const r = new Uint8Array(32768);
  r.set([0x78, 0x80, 0xFE]);                                     // SEI; BRA -2
  r.set([0x00, 0xE0], 0x1FFE);                                   // reset vector -> $E000 (bank 0)
  return r;
}
