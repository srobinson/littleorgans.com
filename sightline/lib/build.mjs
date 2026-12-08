// Sightline: build the stage's one script and the manifest the loader reads.
// Written by tm/frontend (claude-opus-5-5).
//
//   node sightline/lib/build.mjs --deps <dir>
//
// <dir> holds node_modules with three@0.170.0 and esbuild (a scratch install, never in the fork).
// Writes /assets/sightline/stage.min.js: three.js r170 cut to what the stage uses (MIT,
// three.LICENSE beside it), then figures/delaunay.js, figures/figures.js, hall.js and lib/turntable.js,
// minified. Then /assets/sightline/manifest.json: that script, each giant's /assets/sightline/<name>.bin
// (bake.cjs), then the page's faces and pictures (index.html fetches nothing itself), in load order,
// with their exact sizes on disk. Its URLs are root absolute, and the stage's and the giants' carry
// ?v=<the first 8 hex of the file's sha256>, so a browser's cached copy (4 h) never pairs with a newer
// page. Rerun front-inline.py after it: it versions the manifest's own URL the same way.
//
// The cut: only the three.js classes the stage's sources name (`T.<Name>`) are bundled; shader
// code is kept only for the materials the stage draws with (basic, standard and physical, and the
// shadow depth passes) and loses its comments and indents; WebXR and PMREM, which the stage never
// starts, are left out.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const lib = path.dirname(fileURLToPath(import.meta.url));
const site = path.dirname(lib);
const root = path.dirname(site);
const OUT = '/assets/sightline/';   // the stage's runtime files, as the page fetches them (and their place under the root)
const args = process.argv.slice(2);
const deps = args[args.indexOf('--deps') + 1];
if (args.indexOf('--deps') < 0 || !deps) throw new Error('build.mjs: pass --deps <dir with node_modules/three and esbuild>');
const modules = path.resolve(deps, 'node_modules');
const esbuild = createRequire(path.join(modules, 'x.js'))('esbuild');
const threeSrc = path.join(modules, 'three/src');
const version = JSON.parse(fs.readFileSync(path.join(modules, 'three/package.json'), 'utf8')).version;
if (version !== '0.170.0') throw new Error('build.mjs: wants three 0.170.0, found ' + version);

const SOURCES = ['figures/delaunay.js', 'figures/figures.js', 'hall.js', 'lib/turntable.js'];
const GIANTS = [['kern', 'Kern'], ['quoin', 'Quoin'], ['heft', 'Heft'], ['ply', 'Ply']];
// the live home's faces (site.css's @font-face, which front-inline.py leaves out) and the page's pictures
const PAGE = [
  { id: 'barlow-500', url: '/assets/fonts/Barlow-Medium.woff2', kind: 'font', family: 'Barlow', weight: 500 },
  { id: 'barlow-400', url: '/assets/fonts/Barlow-Regular.woff2', kind: 'font', family: 'Barlow', weight: 400 },
  { id: 'barlow-sc-600', url: '/assets/fonts/BarlowSemiCondensed-SemiBold.woff2', kind: 'font', family: 'Barlow Semi Condensed', weight: 600 },
  { id: 'one-job', url: '/assets/room/one-job.svg', kind: 'image' },
  { id: 'briefing', url: '/assets/room/briefing.svg', kind: 'image' }
];
// the shader programs the stage compiles (ShaderChunk keys), and the chunks WebGLProgram adds itself
const PROGRAMS = ['meshbasic', 'meshphysical', 'depth', 'distanceRGBA'];
const DIRECT = ['tonemapping_pars_fragment', 'colorspace_pars_fragment'];

// Features no material on the stage ever turns on (no maps but the eye's, no environment, fog,
// morphs, skins, instances or the physical extras beyond clearcoat): their #ifdef blocks go.
const NEVER = new Set(('USE_TANGENT USE_IRIDESCENCE USE_IRIDESCENCEMAP USE_IRIDESCENCE_THICKNESSMAP USE_SHEEN ' +
  'USE_SHEEN_COLORMAP USE_SHEEN_ROUGHNESSMAP USE_ANISOTROPY USE_ANISOTROPYMAP USE_DISPLACEMENTMAP USE_ENVMAP ' +
  'ENVMAP_TYPE_CUBE_UV ENVMAP_TYPE_CUBE ENVMAP_MODE_REFLECTION ENVMAP_BLENDING_MULTIPLY ENV_WORLDPOS USE_LIGHTMAP ' +
  'USE_TRANSMISSION USE_TRANSMISSIONMAP USE_THICKNESSMAP USE_CLEARCOAT_NORMALMAP USE_CLEARCOATMAP ' +
  'USE_CLEARCOAT_ROUGHNESSMAP USE_ALPHAMAP USE_AOMAP USE_BATCHING USE_BATCHING_COLOR USE_EMISSIVEMAP ' +
  'USE_SPECULAR_COLORMAP USE_SPECULAR_INTENSITYMAP USE_METALNESSMAP USE_NORMALMAP USE_NORMALMAP_OBJECTSPACE ' +
  'USE_NORMALMAP_TANGENTSPACE USE_ROUGHNESSMAP USE_SKINNING USE_SPECULARMAP USE_COLOR_ALPHA USE_ALPHAHASH USE_BUMPMAP ' +
  'USE_INSTANCING USE_INSTANCING_COLOR USE_INSTANCING_MORPH USE_MORPHTARGETS USE_MORPHNORMALS USE_MORPHCOLORS ' +
  'USE_FOG FOG_EXP2 USE_LOGDEPTHBUF USE_DISPERSION USE_LIGHT_PROBES DECODE_VIDEO_TEXTURE DECODE_VIDEO_TEXTURE_EMISSIVE ' +
  'USE_UV1 USE_UV2 USE_UV3 USE_COLOR').split(' '));
const NEVER_IF = /^#(?:ifdef (\w+)|if defined\( ?(\w+) ?\))$/;

// drop each `#ifdef X` block for X in NEVER, keeping its #else part; a block with #elif stays whole
function unfeatured(lines) {
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const m = NEVER_IF.exec(lines[i]);
    if (!m || !NEVER.has(m[1] || m[2])) { out.push(lines[i]); continue; }
    let depth = 0, elseAt = -1, end = -1, elif = false;
    for (let j = i + 1; j < lines.length; j++) {
      const l = lines[j];
      if (/^#if/.test(l)) depth++;
      else if (/^#endif/.test(l)) { if (depth === 0) { end = j; break; } depth--; }
      else if (depth === 0 && /^#else/.test(l)) elseAt = j;
      else if (depth === 0 && /^#elif/.test(l)) elif = true;
    }
    if (end < 0 || elif) { out.push(lines[i]); continue; }
    if (elseAt >= 0) out.push(...unfeatured(lines.slice(elseAt + 1, end)));
    i = end;
  }
  return out;
}

// GLSL without comments, indents, blank lines or never used features; every line kept whole for
// the preprocessor
function tightGlsl(source) {
  return source.replace(/`([^`]*)`/g, (all, body) => '`' + unfeatured(body
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, '').trim())
    .filter(Boolean))
    .join('\n') + '`');
}

// ── Which shader chunks are reachable ───────────────────────────────────────
const chunkIndex = fs.readFileSync(path.join(threeSrc, 'renderers/shaders/ShaderChunk.js'), 'utf8');
const chunkFile = {};      // chunk key -> file (ShaderChunk/<key>.glsl.js)
for (const m of chunkIndex.matchAll(/import (\w+) from '\.\/ShaderChunk\/(\w+)\.glsl\.js';/g)) chunkFile[m[1]] = m[2];
const programFiles = [...chunkIndex.matchAll(/import \* as (\w+) from '\.\/ShaderLib\/(\w+)\.glsl\.js';/g)].map((m) => m[2]);
const glslOf = (file) => tightGlsl(fs.readFileSync(file, 'utf8'));   // includes inside never used features do not count
const keep = new Set();
const walk = (text) => {
  for (const m of text.matchAll(/#include <(\w+)>/g)) {
    if (keep.has(m[1]) || !chunkFile[m[1]]) continue;
    keep.add(m[1]);
    walk(glslOf(path.join(threeSrc, 'renderers/shaders/ShaderChunk', chunkFile[m[1]] + '.glsl.js')));
  }
};
DIRECT.forEach((key) => { keep.add(key); walk(glslOf(path.join(threeSrc, 'renderers/shaders/ShaderChunk', key + '.glsl.js'))); });
PROGRAMS.forEach((name) => walk(glslOf(path.join(threeSrc, 'renderers/shaders/ShaderLib', name + '.glsl.js'))));
walk('#include <opaque_fragment>');   // hall.js's floor splices its reflection in before this one

const cut = {
  name: 'sightline-cut',
  setup(build) {
    build.onLoad({ filter: /[\\/]renderers[\\/]shaders[\\/]ShaderChunk[\\/]\w+\.glsl\.js$/ }, (a) => {
      const key = path.basename(a.path, '.glsl.js');
      return { contents: keep.has(key) ? tightGlsl(fs.readFileSync(a.path, 'utf8')) : 'export default "";', loader: 'js' };
    });
    build.onLoad({ filter: /[\\/]renderers[\\/]shaders[\\/]ShaderLib[\\/]\w+\.glsl\.js$/ }, (a) => {
      const name = path.basename(a.path, '.glsl.js');
      const unused = programFiles.includes(name) && !PROGRAMS.includes(name);
      return { contents: unused ? 'export const vertex = "", fragment = "";' : tightGlsl(fs.readFileSync(a.path, 'utf8')), loader: 'js' };
    });
    build.onLoad({ filter: /[\\/]webxr[\\/]WebXRManager\.js$/ }, () => ({
      loader: 'js', resolveDir: path.join(threeSrc, 'renderers/webxr'),
      contents: [
        "import { EventDispatcher } from '../../core/EventDispatcher.js';",
        'export class WebXRManager extends EventDispatcher {',
        '  constructor() { super(); this.enabled = false; this.isPresenting = false; this.cameraAutoUpdate = true; }',
        '  setAnimationLoop() {} dispose() {} updateCamera() {} getCamera() {}',
        '  getEnvironmentBlendMode() { return undefined; } hasDepthSensing() { return false; } getDepthSensingMesh() { return null; }',
        '}'
      ].join('\n')
    }));
    build.onLoad({ filter: /[\\/]extras[\\/]PMREMGenerator\.js$/ }, () => ({
      loader: 'js',
      contents: "export class PMREMGenerator { constructor() { throw new Error('Sightline: no environment maps in this build'); } }"
    }));
  }
};

// ── The script ──────────────────────────────────────────────────────────────
const sources = SOURCES.map((file) => fs.readFileSync(path.join(site, file), 'utf8'));
const names = [...new Set(sources.flatMap((text) => [...text.matchAll(/\bT\.([A-Z]\w*)/g)].map((m) => m[1])))].sort();
const entry = "import { " + names.join(', ') + " } from 'three/src/Three.js';\nwindow.THREE = { " + names.join(', ') + ' };\n';
const three = await esbuild.build({
  stdin: { contents: entry, resolveDir: lib, loader: 'js' },
  nodePaths: [modules], bundle: true, minify: true, format: 'iife', target: 'chrome110',
  legalComments: 'none', write: false, plugins: [cut], logLevel: 'error'
});
const own = await Promise.all(sources.map((text) => esbuild.transform(text, { minify: true, target: 'chrome110', legalComments: 'none' })));
const banner = '/* Sightline stage. three.js r170, cut to what the stage uses: MIT, Copyright 2010-2024 three.js authors, see ' + OUT + 'three.LICENSE. Delaunator 5.1.0 in delaunay.js: ISC, Copyright (c) 2026 Mapbox. Then figures.js, hall.js, turntable.js. Built by sightline/lib/build.mjs. */\n';
const script = banner + three.outputFiles[0].text + own.map((o) => o.code).join('');
const onDisk = (url) => path.join(root, url);
fs.writeFileSync(onDisk(OUT + 'stage.min.js'), script);

// ── The manifest ────────────────────────────────────────────────────────────
const sizeOf = (url) => fs.statSync(onDisk(url)).size;
const versioned = (url) => url + '?v=' + crypto.createHash('sha256').update(fs.readFileSync(onDisk(url))).digest('hex').slice(0, 8);
const assets = [{ id: 'three', label: 'the hall', url: versioned(OUT + 'stage.min.js'), bytes: sizeOf(OUT + 'stage.min.js'), kind: 'script' }]
  .concat(GIANTS.map(([id, label]) => ({ id: id, label: label, url: versioned(OUT + id + '.bin'), bytes: sizeOf(OUT + id + '.bin'), kind: 'binary' })))
  .concat(PAGE.map((a) => Object.assign({ id: a.id, label: 'the page', url: a.url, bytes: sizeOf(a.url) }, a)));
fs.writeFileSync(onDisk(OUT + 'manifest.json'), JSON.stringify({ assets: assets }, null, 2) + '\n');
console.log('three classes: ' + names.length + ', shader chunks kept: ' + keep.size + ' of ' + Object.keys(chunkFile).length);
assets.forEach((a) => console.log(a.url + ': ' + a.bytes + ' bytes'));
