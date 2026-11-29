// Small, dependency-free ZIP (STORE). User media stays in the browser.
// Supports the ordinary ZIP32 format used by Windows Explorer and Archive Utility.
const encoder = new TextEncoder();
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

const header = size => { const bytes = new Uint8Array(size); return { bytes, view: new DataView(bytes.buffer) }; };
const u16 = (view, offset, value) => view.setUint16(offset, value, true);
const u32 = (view, offset, value) => view.setUint32(offset, value, true);

export async function makeZip(entries) {
  const local = [], central = [], paths = new Set();
  let offset = 0, centralSize = 0;
  if (entries.length > 65535) throw new Error("文件过多。");
  // Fixed valid DOS epoch date keeps archive metadata generic and reproducible.
  const dosDate = (1 << 5) | 1;
  for (const { name, data } of entries) {
    if (typeof name !== "string" || !name || name.includes("\\") || name.startsWith("/") || name.split("/").some(part => !part || part === "." || part === "..") || paths.has(name)) throw new Error("无效的文件路径。");
    paths.add(name);
    const filename = encoder.encode(name);
    const bytes = typeof data === "string" ? encoder.encode(data) : data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : new Uint8Array(data);
    if (filename.length > 65535 || bytes.byteLength > 0xffffffff || offset + bytes.byteLength + filename.length + 30 > 0xffffffff) throw new Error("打包内容过大。");
    const checksum = crc32(bytes);
    const fileHeader = header(30);
    u32(fileHeader.view, 0, 0x04034b50); u16(fileHeader.view, 4, 20); u16(fileHeader.view, 6, 0x0800);
    u16(fileHeader.view, 12, dosDate); u32(fileHeader.view, 14, checksum); u32(fileHeader.view, 18, bytes.length); u32(fileHeader.view, 22, bytes.length); u16(fileHeader.view, 26, filename.length);
    local.push(fileHeader.bytes, filename, bytes);

    const record = header(46);
    u32(record.view, 0, 0x02014b50); u16(record.view, 4, 20); u16(record.view, 6, 20); u16(record.view, 8, 0x0800);
    u16(record.view, 14, dosDate); u32(record.view, 16, checksum); u32(record.view, 20, bytes.length); u32(record.view, 24, bytes.length); u16(record.view, 28, filename.length); u32(record.view, 42, offset);
    central.push(record.bytes, filename);
    offset += 30 + filename.length + bytes.length;
    centralSize += 46 + filename.length;
  }
  if (offset + centralSize > 0xffffffff) throw new Error("打包内容过大。");
  const end = header(22);
  u32(end.view, 0, 0x06054b50); u16(end.view, 8, entries.length); u16(end.view, 10, entries.length); u32(end.view, 12, centralSize); u32(end.view, 16, offset);
  return new Blob([...local, ...central, end.bytes], { type: "application/zip" });
}
