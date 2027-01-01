import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import * as esbuild from "esbuild";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..");
const distDir = join(rootDir, "dist");
const publicDir = join(rootDir, "public");
const watch = process.argv.includes("--watch");

// CRC32 + minimal PNG writer so we emit crisp 16/48/128px toolbar icons with zero external deps.
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function generateIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.24;

  const isInsideRoundedRect = (x, y) => {
    const cx = Math.max(radius, Math.min(size - 1 - radius, x));
    const cy = Math.max(radius, Math.min(size - 1 - radius, y));
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= radius * radius;
  };

  // Simple bold geometric "P" glyph centered inside the rounded square.
  const isInsideP = (u, v) => {
    const stem = u >= 0.31 && u <= 0.44 && v >= 0.23 && v <= 0.78;
    const topBar = u >= 0.31 && u <= 0.59 && v >= 0.23 && v <= 0.35;
    const midBar = u >= 0.31 && u <= 0.59 && v >= 0.47 && v <= 0.59;
    const bx = (u - 0.56) / 0.16;
    const by = (v - 0.41) / 0.18;
    const outerBowl = u >= 0.52 && bx * bx + by * by <= 1;
    const ibx = (u - 0.55) / 0.065;
    const iby = (v - 0.41) / 0.07;
    const innerHole = u >= 0.44 && ibx * ibx + iby * iby <= 1;
    return stem || topBar || midBar || (outerBowl && !innerHole);
  };

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter: None
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      if (!isInsideRoundedRect(x + 0.5, y + 0.5)) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;
      if (isInsideP(u, v)) {
        raw[px] = 255;
        raw[px + 1] = 255;
        raw[px + 2] = 255;
        raw[px + 3] = 255;
      } else {
        // Gradient from #2563eb (37, 99, 235) to #4f46e5 (79, 70, 229)
        const t = (u + v) / 2;
        raw[px] = Math.round(37 + (79 - 37) * t);
        raw[px + 1] = Math.round(99 + (70 - 99) * t);
        raw[px + 2] = Math.round(235 + (229 - 235) * t);
        raw[px + 3] = 255;
      }
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function copyStaticAndIcons() {
  mkdirSync(distDir, { recursive: true });
  cpSync(publicDir, distDir, { recursive: true });
  const iconsDir = join(distDir, "icons");
  mkdirSync(iconsDir, { recursive: true });
  for (const size of [16, 48, 128]) {
    writeFileSync(join(iconsDir, `icon-${size}.png`), generateIconPng(size));
  }
}

rmSync(distDir, { recursive: true, force: true });
copyStaticAndIcons();

const sharedOptions = {
  bundle: true,
  sourcemap: false,
  target: ["chrome116"],
  outdir: distDir,
  logLevel: "info",
};

const esmOptions = {
  ...sharedOptions,
  format: "esm",
  entryPoints: {
    background: join(rootDir, "src/background.ts"),
    popup: join(rootDir, "src/popup.ts"),
  },
};

const iifeOptions = {
  ...sharedOptions,
  format: "iife",
  entryPoints: {
    "page-hook": join(rootDir, "src/page-hook.ts"),
    "content-relay": join(rootDir, "src/content-relay.ts"),
  },
};

if (watch) {
  const [ctxEsm, ctxIife] = await Promise.all([
    esbuild.context(esmOptions),
    esbuild.context(iifeOptions),
  ]);
  await Promise.all([ctxEsm.watch(), ctxIife.watch()]);
  console.log("Watching @kch/perks-extension...");
} else {
  await Promise.all([esbuild.build(esmOptions), esbuild.build(iifeOptions)]);
}
