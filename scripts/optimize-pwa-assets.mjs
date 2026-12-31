import { readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const outputAssetsDir = resolve('apps/pwa/dist/pwa/assets');
// Kokoro and the existing speech recognizer use different ONNX Runtime builds.
const runtimeVersions = {
  asyncify: '1.26.0-dev.20260416-b7804b056c',
  jsep: '1.22.0-dev.20250409-89f8206ba4',
};
const outputFiles = readdirSync(outputAssetsDir);
const replacements = Object.entries(runtimeVersions).map(([variant, version]) => {
  const name = `ort-wasm-simd-threaded.${variant}`;
  const files = outputFiles.filter(file => file.startsWith(`${name}-`) && file.endsWith('.wasm'));
  if (files.length !== 1) throw new Error(`Expected one ${name} asset, found ${files.length}.`);
  return {
    file: files[0],
    url: `https://cdn.jsdelivr.net/npm/onnxruntime-web@${version}/dist/${name}.wasm`,
    count: 0,
  };
});

for (const file of outputFiles.filter(name => name.endsWith('.js'))) {
  const path = join(outputAssetsDir, file);
  const source = readFileSync(path, 'utf8');
  let optimized = source;
  for (const asset of replacements) {
    optimized = optimized.replaceAll(`/assets/${asset.file}`, () => {
      asset.count++;
      return asset.url;
    });
  }
  if (optimized !== source) writeFileSync(path, optimized);
}

for (const asset of replacements) {
  if (!asset.count) throw new Error(`No bundled references to ${asset.file}.`);
  unlinkSync(join(outputAssetsDir, asset.file));
  console.log(`Replaced ${asset.count} references to ${asset.file} with its pinned CDN URL.`);
}
