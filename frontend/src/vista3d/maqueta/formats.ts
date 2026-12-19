/**
 * File formats of the printable model: binary STL and 3MF (a ZIP stored without compression, with its own CRC32).
 * No packages: both are small enough to write by hand.
 */
import type { Shell } from './mesh';

/** Binary STL: 80-byte header, triangle count, then 50 bytes per triangle (normal, 3 vertices, attribute). */
export function buildStl(mesh: Shell, title = 'GravelWorks maqueta'): Uint8Array<ArrayBuffer> {
  const count = mesh.triangles.length / 3;
  const bytes = new Uint8Array(new ArrayBuffer(84 + 50 * count));
  const view = new DataView(bytes.buffer);
  const header = new TextEncoder().encode(title.slice(0, 79));
  bytes.set(header, 0);
  view.setUint32(80, count, true);
  const v = mesh.vertices;
  let offset = 84;
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const a = mesh.triangles[i] * 3;
    const b = mesh.triangles[i + 1] * 3;
    const c = mesh.triangles[i + 2] * 3;
    const ux = v[b] - v[a];
    const uy = v[b + 1] - v[a + 1];
    const uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a];
    const wy = v[c + 1] - v[a + 1];
    const wz = v[c + 2] - v[a + 2];
    let nx = uy * wz - uz * wy;
    let ny = uz * wx - ux * wz;
    let nz = ux * wy - uy * wx;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    for (const value of [nx, ny, nz, v[a], v[a + 1], v[a + 2], v[b], v[b + 1], v[b + 2], v[c], v[c + 1], v[c + 2]]) {
      view.setFloat32(offset, value, true);
      offset += 4;
    }
    view.setUint16(offset, 0, true);
    offset += 2;
  }
  return bytes;
}

let crcTable: Uint32Array | null = null;

/** CRC-32 (IEEE 802.3), the one a ZIP stores. */
export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export type ZipEntry = { name: string; data: Uint8Array };

/** A ZIP with every entry stored (method 0), names in UTF-8. `date` becomes the DOS time of the entries. */
export function buildZip(entries: ZipEntry[], date: Date): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1);
  const dosDate = (Math.max(0, date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();

  const named = entries.map((entry) => ({ ...entry, nameBytes: encoder.encode(entry.name), crc: crc32(entry.data) }));
  const localSize = named.reduce((sum, e) => sum + 30 + e.nameBytes.length + e.data.length, 0);
  const centralSize = named.reduce((sum, e) => sum + 46 + e.nameBytes.length, 0);
  const bytes = new Uint8Array(new ArrayBuffer(localSize + centralSize + 22));
  const view = new DataView(bytes.buffer);

  let offset = 0;
  const offsets: number[] = [];
  for (const entry of named) {
    offsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true); // version needed
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 names
    view.setUint16(offset + 8, 0, true); // stored
    view.setUint16(offset + 10, dosTime, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, entry.crc, true);
    view.setUint32(offset + 18, entry.data.length, true);
    view.setUint32(offset + 22, entry.data.length, true);
    view.setUint16(offset + 26, entry.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    bytes.set(entry.nameBytes, offset + 30);
    bytes.set(entry.data, offset + 30 + entry.nameBytes.length);
    offset += 30 + entry.nameBytes.length + entry.data.length;
  }

  const centralStart = offset;
  named.forEach((entry, index) => {
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true); // version made by
    view.setUint16(offset + 6, 20, true); // version needed
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint16(offset + 12, dosTime, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, entry.crc, true);
    view.setUint32(offset + 20, entry.data.length, true);
    view.setUint32(offset + 24, entry.data.length, true);
    view.setUint16(offset + 28, entry.nameBytes.length, true);
    view.setUint32(offset + 42, offsets[index], true);
    bytes.set(entry.nameBytes, offset + 46);
    offset += 46 + entry.nameBytes.length;
  });

  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 8, named.length, true);
  view.setUint16(offset + 10, named.length, true);
  view.setUint32(offset + 12, centralSize, true);
  view.setUint32(offset + 16, centralStart, true);
  return bytes;
}

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const num = (value: number) => String(Math.round(value * 10000) / 10000);

/** The `3D/3dmodel.model` document: one object holding the whole mesh, in millimeters. */
export function buildModelXml(mesh: Shell, title: string): string {
  const vertices: string[] = [];
  for (let i = 0; i < mesh.vertices.length; i += 3) {
    vertices.push(`<vertex x="${num(mesh.vertices[i])}" y="${num(mesh.vertices[i + 1])}" z="${num(mesh.vertices[i + 2])}"/>`);
  }
  const triangles: string[] = [];
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    triangles.push(`<triangle v1="${mesh.triangles[i]}" v2="${mesh.triangles[i + 1]}" v3="${mesh.triangles[i + 2]}"/>`);
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<model unit="millimeter" xml:lang="es-CL" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
    `<metadata name="Title">${escapeXml(title)}</metadata>`,
    '<metadata name="Application">GravelWorks</metadata>',
    '<resources>',
    `<object id="1" name="${escapeXml(title)}" type="model"><mesh>`,
    `<vertices>${vertices.join('')}</vertices>`,
    `<triangles>${triangles.join('')}</triangles>`,
    '</mesh></object>',
    '</resources>',
    '<build><item objectid="1"/></build>',
    '</model>',
  ].join('\n');
}

const CONTENT_TYPES = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
  '<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>',
  '</Types>',
].join('\n');

const RELS = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
  '<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>',
  '</Relationships>',
].join('\n');

/** A 3MF package: content types, the relationship to the model and the model itself. */
export function build3mf(mesh: Shell, title: string, date: Date): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  return buildZip(
    [
      { name: '[Content_Types].xml', data: encoder.encode(CONTENT_TYPES) },
      { name: '_rels/.rels', data: encoder.encode(RELS) },
      { name: '3D/3dmodel.model', data: encoder.encode(buildModelXml(mesh, title)) },
    ],
    date,
  );
}
