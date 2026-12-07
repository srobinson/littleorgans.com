// Sightline figures: cut each giant once and keep his pieces.
//
//   node sightline/figures/bake.cjs [name ...]       (all built giants when none is named)
//
// Runs three.js, eyes.js, figures.js and sculpt.js as the page would, and writes
// baked-<name>.js beside them: lengths in whole millimetres, triangles and walls as indices,
// the eye sheet's depths, each base64. figures.js loads them; the page never cuts.
'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const here = __dirname;
const context = { console: console, atob: (s) => Buffer.from(s, 'base64').toString('binary'), SightlineFiguresLive: true };
context.window = context;
vm.createContext(context);
[path.join(here, '../lib/three.min.js'), path.join(here, 'eyes.js'), path.join(here, 'figures.js'), path.join(here, 'sculpt.js')]
  .forEach((file) => vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file }));
// three.min.js declares THREE with `var` at its top: it is the context's own
context.THREE = vm.runInContext('THREE', context);

const F = context.SightlineFigures;
const b64 = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength).toString('base64');
const mm = (floats) => {
  const out = new Int16Array(floats.length);
  for (let i = 0; i < floats.length; i++) out[i] = Math.round(floats[i] * 1000);
  return out;
};

const wanted = process.argv.slice(2);
const names = wanted.length ? wanted : F.names.filter((name) => F.ready(name));
names.forEach((name) => {
  const started = Date.now();
  const cut = F.sculpt(name);
  const parts = {};
  let points = 0, triangles = 0;
  Object.keys(cut.parts).forEach((part) => {
    parts[part] = cut.parts[part].map((piece) => {
      const wide = piece.xs.length * 2 > 65535;
      const Index = wide ? Uint32Array : Uint16Array;
      points += piece.xs.length;
      triangles += piece.tris.length / 3;
      return {
        name: piece.name, wide: wide,
        xs: b64(mm(piece.xs)), ys: b64(mm(piece.ys)), top: b64(mm(piece.top)), mid: b64(mm(piece.mid)),
        tris: b64(new Index(piece.tris)), walls: b64(new Index(piece.walls))
      };
    });
  });
  const eye = cut.eye && { rect: cut.eye.rect, cols: cut.eye.cols, rows: cut.eye.rows, z: cut.eye.z.map((z) => b64(new Float32Array(z))) };
  const text = '// Written by bake.cjs from figures.js and sculpt.js: ' + name + '\'s pieces. Do not edit; bake again.\n' +
    '(window.SightlineFiguresBaked = window.SightlineFiguresBaked || {}).' + name + ' = ' + JSON.stringify({ parts: parts, eye: eye }) + ';\n';
  const file = path.join(here, 'baked-' + name + '.js');
  fs.writeFileSync(file, text);
  console.log(name + ': ' + points + ' points, ' + triangles + ' front triangles, ' + Math.round(text.length / 1024) + ' KB, ' + (Date.now() - started) + ' ms');
});
