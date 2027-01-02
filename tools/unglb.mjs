// Unpacks a .glb that gltfpack compressed (EXT_meshopt_compression) into one that Blender reads: node tools/unglb.mjs in.glb out.glb
import fs from 'node:fs'; import { MeshoptDecoder as M } from 'three/addons/libs/meshopt_decoder.module.js';
await M.ready; const [, , a, b] = process.argv, d = fs.readFileSync(a), n = d.readUInt32LE(12), g = JSON.parse(d.subarray(20, 20 + n)), bin = d.subarray(28 + n); const parts = []; let at = 0;
for (const v of g.bufferViews) { const c = v.extensions?.EXT_meshopt_compression; let o;
  if (c) { o = new Uint8Array(c.count * c.byteStride); M.decodeGltfBuffer(o, c.count, c.byteStride, bin.subarray(c.byteOffset ?? 0, (c.byteOffset ?? 0) + c.byteLength), c.mode, c.filter); delete v.extensions; } else o = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
  v.buffer = 0; v.byteOffset = at; v.byteLength = o.length; parts.push(Buffer.from(o)); const pad = (4 - (o.length % 4)) % 4; if (pad) parts.push(Buffer.alloc(pad)); at += o.length + pad; }
g.buffers = [{ byteLength: at }]; for (const k of ['extensionsUsed', 'extensionsRequired']) { g[k] = (g[k] ?? []).filter((e) => e !== 'EXT_meshopt_compression'); if (!g[k].length) delete g[k]; }
let j = Buffer.from(JSON.stringify(g)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]); const h = Buffer.alloc(20); h.write('glTF'); h.writeUInt32LE(2, 4); h.writeUInt32LE(28 + j.length + at, 8); h.writeUInt32LE(j.length, 12); h.write('JSON', 16); const q = Buffer.alloc(8); q.writeUInt32LE(at, 0); q.write('BIN\0', 4);
fs.writeFileSync(b, Buffer.concat([h, j, q, ...parts]));
