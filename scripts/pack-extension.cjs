"use strict";
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, "manifest.json"), "utf8"),
);
const version = manifest.version || "0.4.0";
const outDir = path.join(root, "dist");
const outZip = path.join(outDir, `flex-schedule-sync-extension-v${version}.zip`);

const includeFiles = [
  "manifest.json",
  "index.html",
  "sw.js",
  "LICENSE",
  "PRIVACY.md",
  "app/allow.html",
  "app/allow.js",
  "app/background.js",
  "app/connect.js",
  "app/core.js",
  "app/importers.js",
  "app/presets.js",
  "app/ai.js",
  "app/style.css",
  "app/ui.js",
  "app/web-helper.js",
  "app/assets/icon.svg",
  "app/assets/icon-16.png",
  "app/assets/icon-48.png",
  "app/assets/icon-128.png",
  "app/assets/spectral-medium.ttf",
  "app/assets/Lucide-LICENSE.txt",
  "app/assets/Spectral-LICENSE.txt",
];

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ -1) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const { name, data } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const compressed = zlib.deflateRawSync(data);
    const useStore = compressed.length >= data.length;
    const payload = useStore ? data : compressed;
    const method = useStore ? 0 : 8;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6); // UTF-8
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(payload.length, 18);
    lfh.writeUInt32LE(data.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, payload);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(dosTime, 12);
    cdh.writeUInt16LE(dosDate, 14);
    cdh.writeUInt32LE(crc, 16);
    cdh.writeUInt32LE(payload.length, 20);
    cdh.writeUInt32LE(data.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + payload.length;
  }

  const centralSize = centralParts.reduce((s, b) => s + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

const entries = [];
for (const rel of includeFiles) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) {
    console.warn("Bỏ qua (không thấy):", rel);
    continue;
  }
  entries.push({ name: rel, data: fs.readFileSync(full) });
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outZip, buildZip(entries));
console.log(
  `Đã đóng gói ${entries.length} tệp -> ${path.relative(root, outZip)} (${fs.statSync(outZip).size} bytes)`,
);
console.log(
  "Lưu ý trước khi nộp Chrome Web Store: cập nhật `externally_connectable.matches` trong manifest.json và `CUSTOM_ORIGINS` trong app/background.js nếu dùng tên miền riêng.",
);
