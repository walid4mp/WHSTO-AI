// Shrinks the model from Blender: node scripts/pack.mjs model/out/mascot.glb assets/mascot.glb
// Quantized numbers need no decoder in the browser, so the pages' strict security policy can stay as it is.
import { statSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, resample, weld } from '@gltf-transform/functions';

const [from, to] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(from);
for (const animation of doc.getRoot().listAnimations()) {
  for (const channel of animation.listChannels()) if (channel.getTargetPath() === 'scale') channel.dispose();
}
await doc.transform(resample({ tolerance: 1e-3 }), dedup({ keepUniqueNames: true }), prune({ keepAttributes: false }), weld(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeWeight: 8 }));
await io.write(to, doc);
console.log(`${doc.getRoot().listAnimations().map((a) => a.getName()).join(' ')}\n${(statSync(from).size / 1024).toFixed(0)} KB to ${(statSync(to).size / 1024).toFixed(0)} KB`);
