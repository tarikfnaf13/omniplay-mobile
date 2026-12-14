// Builds www/ (the Capacitor web root): the app from src/ plus EmulatorJS and only the
// libretro cores OmniPlay Mobile uses, so the app works fully offline.
// Run: npm run build
import { cp, mkdir, rm, readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { CORES } from "../src/systems.js";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT = join(ROOT, "www");
const EJS = join(ROOT, "node_modules", "@emulatorjs", "emulatorjs", "data");
const CORE_PKG = (c) => join(ROOT, "node_modules", "@emulatorjs", `core-${c}`);

await rm(OUT, { recursive: true, force: true });
await cp(join(ROOT, "src"), OUT, { recursive: true });

const ejsOut = join(OUT, "ejs");
await mkdir(join(ejsOut, "cores", "reports"), { recursive: true });
await mkdir(join(ejsOut, "localization"), { recursive: true });
for (const f of ["loader.js", "emulator.css", "version.json"]) await cp(join(EJS, f), join(ejsOut, f));
await cp(join(EJS, "src"), join(ejsOut, "src"), { recursive: true });
await cp(join(EJS, "compression"), join(ejsOut, "compression"), { recursive: true });
for (const lang of ["tr-TR", "en-US"]) await cp(join(EJS, "localization", `${lang}.json`), join(ejsOut, "localization", `${lang}.json`));
await cp(join(ROOT, "node_modules", "@emulatorjs", "emulatorjs", "LICENSE"), join(ejsOut, "LICENSE-EmulatorJS.txt"));

// Non-threaded builds only (threads need cross-origin isolation): WebGL2 + legacy fallback.
let bytes = 0;
for (const core of CORES) {
  for (const variant of ["-wasm.data", "-legacy-wasm.data"]) {
    const src = join(CORE_PKG(core), core + variant);
    await cp(src, join(ejsOut, "cores", core + variant));
    bytes += (await stat(src)).size;
  }
  await cp(join(CORE_PKG(core), "reports", `${core}.json`), join(ejsOut, "cores", "reports", `${core}.json`));
}
console.log(`www/ built: ${CORES.length} cores (${(bytes / 1048576).toFixed(1)} MB)`, (await readdir(join(ejsOut, "cores"))).length, "core files");
