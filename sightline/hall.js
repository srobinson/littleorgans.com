// Sightline: the Hall. Written by tm/frontend (claude-opus-5-5).
//
// A warm lit room of four bays on one reflecting floor. Each bay carries its
// own coloured light: a key from the front, a rim through the opening, a
// glowing cloth behind the giant, a shaft from above and dust moving in it.
// The giants come from figures/figures.js (window.SightlineFigures); a bay
// shows a placeholder until its giant is ready. sightline.js drives the lens,
// the turn and the moves; this file draws one frame for a given view.

(function () {
  'use strict';

  var T = window.THREE;

  // Metres. Bay k is centred on x = k * pitch; the back wall faces +z.
  var DIM = {
    pitch: 19,
    wallZ: -5, wallDepth: 2.4, top: 44,
    pierHalf: 1.3, pierFront: 6.5,
    plinthH: 1.1, plinthX0: -5.6, plinthX1: 4.9, plinthZ0: -3.6, plinthZ1: 2.5,
    standZ: -0.6,
    doorX: 7.3, doorW: 0.9, doorH: 2.1,
    hallX0: -60, hallX1: 120, floorZ1: 160
  };

  // Hall order. Hues are the bay's light; the room around them is warm sandstone.
  var BAYS = [
    { name: 'Kern', key: 'kern', role: 'Reviewer', hue: '#2fc0d0', open: { w: 9.6, h: 19.5 }, size: { h: 14, w: 7.2, d: 3 }, side: 1 },
    { name: 'Quoin', key: 'quoin', role: 'Lead', hue: '#f5a623', open: { w: 12.4, h: 12.6 }, size: { h: 10, w: 9.1, d: 3.4 }, side: -1 },
    { name: 'Heft', key: 'heft', role: 'Builder', hue: '#f0482e', open: { w: 14, h: 11.4 }, size: { h: 8.5, w: 10.3, d: 4.6 }, side: 1 },
    { name: 'Ply', key: 'ply', role: 'Lander', hue: '#9a6bff', open: { w: 8.8, h: 15 }, size: { h: 11.5, w: 5.4, d: 2.6 }, side: -1 }
  ];

  var LIGHT = {
    hemi: 0.32, front: 0.22,
    key: 1300, rim: 1100, wash: 60,
    cloth: 1.7, shaft: 0.075, dust: 1.6,
    reflect: 0.8, exposure: 1.05, bloom: 0.32
  };

  var MASK_LAYER = 1;   // the first view's flat picture draws only what is on this layer (Kern)

  var renderer, scene, world, camera, floor;
  var size = { w: 1, h: 1, pr: 1 };
  var rt = {}, fs = {};
  var bays = [];
  var wallMat, inkMat;

  // ── Textures ────────────────────────────────────────────────────────────
  // Sandstone panels: 2.4 m courses, a fine grain, faint tie holes. One tile is 4.8 m square.
  function stoneTexture() {
    var c = document.createElement('canvas');
    c.width = c.height = 1024;
    var g = c.getContext('2d');
    g.fillStyle = '#d2c3ae';
    g.fillRect(0, 0, 1024, 1024);
    var img = g.getImageData(0, 0, 1024, 1024), d = img.data;
    var seed = 7;
    var rand = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < d.length; i += 4) {
      var n = (rand() - 0.5) * 16;
      d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.9;
    }
    g.putImageData(img, 0, 0);
    // cloudy variation, panel by panel
    for (var p = 0; p < 4; p++) {
      var px = (p % 2) * 512, py = Math.floor(p / 2) * 512;
      for (var b = 0; b < 26; b++) {
        var gx = px + rand() * 512, gy = py + rand() * 512, r = 40 + rand() * 140;
        var grad = g.createRadialGradient(gx, gy, 0, gx, gy, r);
        var dark = rand() < 0.5;
        grad.addColorStop(0, dark ? 'rgba(90,70,50,0.07)' : 'rgba(255,245,230,0.07)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.save();
        g.beginPath(); g.rect(px, py, 512, 512); g.clip();
        g.fillRect(px, py, 512, 512);
        g.restore();
      }
    }
    // seams
    g.fillStyle = 'rgba(60,45,30,0.28)';
    g.fillRect(0, 0, 1024, 3); g.fillRect(0, 512, 1024, 3);
    g.fillRect(0, 0, 3, 1024); g.fillRect(512, 0, 3, 1024);
    g.fillStyle = 'rgba(255,250,240,0.18)';
    g.fillRect(0, 3, 1024, 2); g.fillRect(0, 515, 1024, 2);
    // tie holes
    g.fillStyle = 'rgba(50,38,26,0.35)';
    [[128, 128], [384, 128], [128, 384], [384, 384]].forEach(function (h) {
      for (var q = 0; q < 4; q++) {
        g.beginPath();
        g.arc(h[0] + (q % 2) * 512, h[1] + Math.floor(q / 2) * 512, 5, 0, 6.2832);
        g.fill();
      }
    });
    var tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.repeat.set(1 / 4.8, 1 / 4.8);
    return tex;
  }

  // A box whose UVs run in metres, so one stone texture tiles every surface alike.
  function box(w, h, d, mat) {
    var geo = new T.BoxGeometry(w, h, d);
    var uv = geo.attributes.uv;
    var faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (var f = 0; f < 6; f++) {
      for (var v = 0; v < 4; v++) {
        var i = f * 4 + v;
        uv.setXY(i, uv.getX(i) * faces[f][0], uv.getY(i) * faces[f][1]);
      }
    }
    var m = new T.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    return m;
  }

  // ── Shaders ─────────────────────────────────────────────────────────────
  var NOISE = [
    'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float noise(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y); }'
  ].join('\n');

  // The cloth behind each opening: lit from behind, paper warmed by the bay's hue, a slow light crossing it.
  function clothMaterial(hue, w, h) {
    return new T.ShaderMaterial({
      uniforms: { uHue: { value: hue.clone() }, uTime: { value: 0 }, uGain: { value: LIGHT.cloth }, uSize: { value: new T.Vector2(w, h) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 uHue; uniform float uTime; uniform float uGain; uniform vec2 uSize; varying vec2 vUv;',
        NOISE,
        'void main(){',
        '  vec2 p = vUv * uSize;',
        '  float sweep = 0.5 + 0.5 * sin(p.x * 0.22 - uTime * 0.31 + sin(p.y * 0.17 + uTime * 0.13) * 1.6);',
        '  float n = noise(p * 0.35 + vec2(uTime * 0.07, -uTime * 0.11));',
        '  vec2 e = min(vUv, 1.0 - vUv) * uSize;',
        '  float edge = smoothstep(0.0, 2.2, min(e.x, e.y * 1.4));',
        '  float rise = mix(0.5, 1.0, smoothstep(0.0, 0.6, vUv.y));',
        '  vec3 paper = vec3(0.88, 0.88, 0.855);',
        '  vec3 c = mix(paper, uHue, 0.42 + 0.14 * sweep);',
        '  gl_FragColor = vec4(c * uGain * rise * (0.55 + 0.45 * edge) * (0.9 + 0.12 * n + 0.1 * sweep), 1.0);',
        '}'
      ].join('\n')
    });
  }

  // A shaft of light from the skylight: an open cone, soft at its edges, streaks drifting down it.
  function shaftMaterial(hue) {
    return new T.ShaderMaterial({
      uniforms: { uHue: { value: hue.clone() }, uTime: { value: 0 }, uGain: { value: LIGHT.shaft } },
      vertexShader: [
        'varying vec3 vN; varying vec3 vV; varying vec2 vUv;',
        'void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uHue; uniform float uTime; uniform float uGain; varying vec3 vN; varying vec3 vV; varying vec2 vUv;',
        NOISE,
        'void main(){',
        '  float face = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);',
        '  float along = smoothstep(1.0, 0.72, vUv.y) * smoothstep(0.0, 0.25, vUv.y);',
        '  float streak = 0.55 + 0.45 * noise(vec2(vUv.x * 22.0, vUv.y * 2.0 + uTime * 0.12));',
        '  float drift = 0.75 + 0.25 * sin(uTime * 0.5 + vUv.x * 6.2832);',
        '  gl_FragColor = vec4(uHue * uGain * face * along * streak * drift, 1.0);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide
    });
  }

  // Dust in the bay: points drifting up through a box, twinkling as they turn in the light.
  function dust(hue, centre, half, count) {
    var geo = new T.BufferGeometry();
    var seeds = new Float32Array(count * 4), pos = new Float32Array(count * 3);
    var seed = 11 + centre.x * 3;
    var rand = function () { seed = (seed * 16807 + 1) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < count * 4; i++) seeds[i] = rand();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new T.BufferAttribute(seeds, 4));
    geo.boundingSphere = new T.Sphere(centre.clone(), half.length());
    var mat = new T.ShaderMaterial({
      uniforms: {
        uHue: { value: hue.clone().lerp(new T.Color(1, 1, 1), 0.45) }, uTime: { value: 0 },
        uCentre: { value: centre.clone() }, uHalf: { value: half.clone() }, uPx: { value: 900 }, uGain: { value: LIGHT.dust }
      },
      vertexShader: [
        'uniform float uTime; uniform vec3 uCentre; uniform vec3 uHalf; uniform float uPx;',
        'attribute vec4 seed; varying float vGlow;',
        'void main(){',
        '  vec3 p = seed.xyz;',
        '  p.y = fract(p.y + uTime * (0.003 + seed.w * 0.007));',
        '  p.x = fract(p.x + 0.025 * sin(uTime * (0.11 + seed.w * 0.2) + seed.z * 6.2832));',
        '  p.z = fract(p.z + 0.02 * cos(uTime * (0.09 + seed.x * 0.15) + seed.y * 6.2832));',
        '  vec3 w = uCentre + (p - 0.5) * 2.0 * uHalf;',
        '  vec4 mv = modelViewMatrix * vec4(w, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = (0.05 + 0.07 * seed.w) * uPx / -mv.z;',
        '  float twinkle = pow(0.5 + 0.5 * sin(uTime * (0.7 + seed.w * 1.9) + seed.x * 40.0), 3.0);',
        '  float cone = 1.0 - smoothstep(0.25, 1.0, length((p.xz - 0.5) * 2.0));',
        '  vGlow = twinkle * cone * smoothstep(0.0, 0.12, p.y) * smoothstep(1.0, 0.8, p.y);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uHue; uniform float uGain; varying float vGlow;',
        'void main(){ vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(q));',
        '  gl_FragColor = vec4(uHue * uGain * vGlow * a, 1.0); }'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    var pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  // The floor: polished warm stone carrying the room's reflection (rt.refl). The reflection
  // fades and softens with the height of what it shows (rt.height), so it holds at the contact
  // and dies away below.
  function floorMaterial() {
    var mat = new T.MeshStandardMaterial({ color: '#4a3a2e', roughness: 0.66, metalness: 0 });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.tReflect = fs.reflect;
      sh.uniforms.tHeight = fs.height;
      sh.uniforms.uRes = fs.res;
      sh.uniforms.uReflect = { value: LIGHT.reflect };
      sh.fragmentShader = 'uniform sampler2D tReflect; uniform sampler2D tHeight; uniform vec2 uRes; uniform float uReflect;\n' + sh.fragmentShader.replace(
        '#include <opaque_fragment>',
        [
          'vec2 suv = gl_FragCoord.xy / uRes;',
          'float hgt = texture2D(tHeight, suv).r;',
          'float spread = 0.0012 + min(hgt, 30.0) * 0.00055;',
          'vec3 refl = vec3(0.0); float wsum = 0.0;',
          'for (int i = -4; i <= 4; i++) { float wgt = 1.0 - abs(float(i)) / 5.0;',
          '  refl += texture2D(tReflect, suv + vec2(float(i) * spread * 0.18, float(i) * spread)).rgb * wgt; wsum += wgt; }',
          'refl /= wsum;',
          'float ndv = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);',
          'float fres = 0.3 + 0.7 * pow(1.0 - ndv, 3.0);',
          'outgoingLight += refl * uReflect * fres * exp(-hgt * 0.3);',
          '#include <opaque_fragment>'
        ].join('\n')
      );
    };
    return mat;
  }

  // Height above the floor, for the reflection's fade: drawn over the mirrored world.
  function heightMaterial() {
    return new T.ShaderMaterial({
      vertexShader: 'varying float vH; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vH = abs(w.y); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float vH; void main(){ gl_FragColor = vec4(vH, 0.0, 0.0, 1.0); }'
    });
  }

  // ── Fullscreen passes: bloom and the composite ───────────────────────────
  var QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  function makePasses() {
    fs.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    fs.scene = new T.Scene();
    fs.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    fs.quad.frustumCulled = false;
    fs.scene.add(fs.quad);
    fs.bright = new T.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uThreshold: { value: 1.5 } },
      vertexShader: QUAD_VS,
      fragmentShader: 'uniform sampler2D tSrc; uniform float uThreshold; varying vec2 vUv; void main(){ vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * max(l - uThreshold, 0.0) / max(l, 1e-4), 1.0); }',
      depthTest: false, depthWrite: false
    });
    fs.blur = new T.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uStep: { value: new T.Vector2() } },
      vertexShader: QUAD_VS,
      fragmentShader: [
        'uniform sampler2D tSrc; uniform vec2 uStep; varying vec2 vUv;',
        'void main(){ vec3 c = texture2D(tSrc, vUv).rgb * 0.2270;',
        '  c += (texture2D(tSrc, vUv + uStep * 1.3846).rgb + texture2D(tSrc, vUv - uStep * 1.3846).rgb) * 0.3162;',
        '  c += (texture2D(tSrc, vUv + uStep * 3.2308).rgb + texture2D(tSrc, vUv - uStep * 3.2308).rgb) * 0.0703;',
        '  gl_FragColor = vec4(c, 1.0); }'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    fs.final = new T.ShaderMaterial({
      uniforms: {
        tLit: { value: null }, tBloom: { value: null }, tBloom2: { value: null }, tFlat: { value: null },
        uReveal: { value: 0 }, uExposure: { value: LIGHT.exposure }, uBloom: { value: LIGHT.bloom }, uTime: { value: 0 },
        uPaper: { value: new T.Vector3(241 / 255, 241 / 255, 238 / 255) }, uInk: { value: new T.Vector3(22 / 255, 20 / 255, 15 / 255) }
      },
      vertexShader: QUAD_VS,
      fragmentShader: [
        'uniform sampler2D tLit; uniform sampler2D tBloom; uniform sampler2D tBloom2; uniform sampler2D tFlat;',
        'uniform float uReveal; uniform float uExposure; uniform float uBloom; uniform float uTime; uniform vec3 uPaper; uniform vec3 uInk;',
        'varying vec2 vUv;',
        'vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
        'vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }',
        'void main(){',
        '  vec3 hdr = texture2D(tLit, vUv).rgb + (texture2D(tBloom, vUv).rgb + texture2D(tBloom2, vUv).rgb) * uBloom;',
        '  vec2 q = vUv - 0.5;',
        '  float vig = 1.0 - dot(q * vec2(0.9, 1.15), q * vec2(0.9, 1.15)) * 0.7;',
        '  vec3 col = srgb(aces(hdr * uExposure * vig));',
        '  float g = fract(sin(dot(floor(gl_FragCoord.xy) + fract(uTime * 7.31) * 97.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;',
        '  col += g * 0.022;',
        '  if (uReveal < 1.0) {',
        '    float m = texture2D(tFlat, vUv).r;',
        '    vec3 paper = mix(uPaper, uInk, m);',
        // the room closes in from the edges; the lit cloth behind him, nearly paper already, comes last
        '    float lum = dot(col, vec3(0.299, 0.587, 0.114));',
        '    float d = length(q * vec2(1.25, 1.0)) / 0.8;',
        '    float front = uReveal * 1.7 - 0.25 - (1.0 - d) * 0.9 - lum * 0.35;',
        '    col = mix(paper, col, smoothstep(0.0, 0.3, front));',
        '  }',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
    fs.reflect = { value: null };
    fs.height = { value: null };
    fs.res = { value: new T.Vector2(1, 1) };
  }

  function pass(mat, target) {
    fs.quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(fs.scene, fs.cam);
  }

  function makeTargets() {
    var hf = { type: T.HalfFloatType, depthBuffer: true };
    rt.main = new T.WebGLRenderTarget(1, 1, Object.assign({ samples: 4 }, hf));
    rt.refl = new T.WebGLRenderTarget(1, 1, hf);
    rt.height = new T.WebGLRenderTarget(1, 1, hf);
    rt.flat = new T.WebGLRenderTarget(1, 1, { samples: 4 });
    rt.b1 = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
    rt.b2 = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
    rt.c1 = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
    rt.c2 = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
    fs.reflect.value = rt.refl.texture;
    fs.height.value = rt.height.texture;
  }

  // ── The room ────────────────────────────────────────────────────────────
  function buildRoom() {
    var P = DIM.pitch;
    var stone = stoneTexture();
    wallMat = new T.MeshStandardMaterial({ map: stone, color: '#ece2d8', roughness: 0.9 });
    var plinthMat = new T.MeshStandardMaterial({ map: stone, color: '#9c8670', roughness: 0.55 });
    inkMat = new T.MeshStandardMaterial({ color: '#16140f', roughness: 0.5, metalness: 0.05 });

    // the back wall, one slab with an opening per bay; its thickness is each opening's reveal
    var shape = new T.Shape();
    shape.moveTo(DIM.hallX0, 0); shape.lineTo(DIM.hallX1, 0); shape.lineTo(DIM.hallX1, DIM.top); shape.lineTo(DIM.hallX0, DIM.top); shape.lineTo(DIM.hallX0, 0);
    BAYS.forEach(function (b, k) {
      var x0 = k * P - b.open.w / 2, x1 = k * P + b.open.w / 2, y0 = DIM.plinthH - 0.2, y1 = DIM.plinthH + b.open.h;
      var hole = new T.Path();
      hole.moveTo(x0, y0); hole.lineTo(x0, y1); hole.lineTo(x1, y1); hole.lineTo(x1, y0); hole.lineTo(x0, y0);
      shape.holes.push(hole);
    });
    var wallGeo = new T.ExtrudeGeometry(shape, { depth: DIM.wallDepth, bevelEnabled: false, curveSegments: 1 });
    var wall = new T.Mesh(wallGeo, wallMat);
    wall.position.z = DIM.wallZ - DIM.wallDepth;
    wall.castShadow = wall.receiveShadow = true;
    world.add(wall);

    // piers between the bays and past them
    for (var k = -2; k <= 4; k++) {
      var depth = DIM.pierFront - DIM.wallZ;
      var pier = box(DIM.pierHalf * 2, DIM.top, depth, wallMat);
      pier.position.set((k + 0.5) * P, DIM.top / 2, DIM.wallZ + depth / 2);
      world.add(pier);
    }

    // the ceiling, high and warm, mostly out of frame
    var ceil = new T.Mesh(new T.PlaneGeometry(DIM.hallX1 - DIM.hallX0, DIM.floorZ1), new T.MeshStandardMaterial({ color: '#6b5a4a', roughness: 1 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set((DIM.hallX0 + DIM.hallX1) / 2, DIM.top, DIM.wallZ + DIM.floorZ1 / 2);
    world.add(ceil);

    // the floor
    floor = new T.Mesh(new T.PlaneGeometry(DIM.hallX1 - DIM.hallX0, DIM.floorZ1 + 10), floorMaterial());
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((DIM.hallX0 + DIM.hallX1) / 2, 0, DIM.wallZ - 5 + (DIM.floorZ1 + 10) / 2);
    floor.receiveShadow = true;
    scene.add(floor);   // outside `world`: the reflection pass mirrors the world and leaves the floor out

    // the whole hall's fill: a warm sky from above, a low warm light from where the visitor stands
    world.add(new T.HemisphereLight('#ffe9d2', '#5a4030', LIGHT.hemi));
    var front = new T.DirectionalLight('#ffd9b0', LIGHT.front);
    front.position.set(20, 30, 60);
    front.target.position.set(28, 0, 0);
    world.add(front, front.target);

    BAYS.forEach(function (b, k) { bays.push(buildBay(b, k, plinthMat)); });
  }

  function spot(color, intensity, angle, penumbra, from, to, shadow) {
    var s = new T.SpotLight(color, intensity, 0, angle, penumbra, 2);
    s.position.copy(from);
    s.target.position.copy(to);
    if (shadow) {
      s.castShadow = true;
      s.shadow.mapSize.set(1024, 1024);
      s.shadow.camera.near = 2;
      s.shadow.camera.far = 90;
      s.shadow.bias = -0.0004;
      s.shadow.normalBias = 0.03;
      s.shadow.radius = 3;
    }
    world.add(s, s.target);
    return s;
  }

  function buildBay(b, k, plinthMat) {
    var P = DIM.pitch, x = k * P;
    var hue = new T.Color(b.hue);
    var bay = { def: b, x: x, hue: hue, group: new T.Group(), giant: null, real: false, move: 0 };
    world.add(bay.group);

    // the plinth
    var pw = DIM.plinthX1 - DIM.plinthX0, pd = DIM.plinthZ1 - DIM.plinthZ0;
    var plinth = box(pw, DIM.plinthH, pd, plinthMat);
    plinth.position.set(x + (DIM.plinthX0 + DIM.plinthX1) / 2, DIM.plinthH / 2, (DIM.plinthZ0 + DIM.plinthZ1) / 2);
    world.add(plinth);

    // the cloth behind the opening
    var cw = b.open.w + 1.2, ch = b.open.h + 1.6;
    var cloth = new T.Mesh(new T.PlaneGeometry(cw, ch), clothMaterial(hue, cw, ch));
    cloth.position.set(x, DIM.plinthH - 0.4 + ch / 2, DIM.wallZ - DIM.wallDepth - 0.05);
    world.add(cloth);
    bay.cloth = cloth;

    // a small door beside the plinth, for scale
    var door = box(DIM.doorW, DIM.doorH, 0.12, new T.MeshStandardMaterial({ color: '#2b231c', roughness: 0.6 }));
    door.position.set(x + DIM.doorX, DIM.doorH / 2, DIM.wallZ + 0.02);
    world.add(door);
    var frame = box(DIM.doorW + 0.16, DIM.doorH + 0.08, 0.06, new T.MeshStandardMaterial({ color: '#8d7863', roughness: 0.5 }));
    frame.position.set(x + DIM.doorX, (DIM.doorH + 0.08) / 2, DIM.wallZ + 0.005);
    world.add(frame);

    // the bay's light: a key from high in front on the giant's open side, a rim through the opening,
    // and a soft wash on the piers and wall around it
    var midY = DIM.plinthH + b.size.h * 0.5;
    bay.key = spot(hue, LIGHT.key, 0.3, 0.7, new T.Vector3(x + 7 * b.side, 27, 17), new T.Vector3(x, midY, DIM.standZ), true);
    bay.keyAim = bay.key.target.position.clone();
    bay.rim = spot(hue.clone().lerp(new T.Color(1, 1, 1), 0.25), LIGHT.rim, 0.85, 0.5,
      new T.Vector3(x, DIM.plinthH + b.open.h - 0.6, DIM.wallZ - DIM.wallDepth + 0.3), new T.Vector3(x, 0, 9), true);
    bay.wash = new T.PointLight(hue, LIGHT.wash, 0, 2);
    bay.wash.position.set(x, 13, 7);
    world.add(bay.wash);

    // a shaft from the skylight onto the giant's open side, and dust in it
    var shaftH = 34;
    var shaft = new T.Mesh(new T.CylinderGeometry(1.4, 4.6, shaftH, 48, 1, true), shaftMaterial(hue));
    var from = new T.Vector3(x + 5 * b.side, DIM.top - 2, 5), to = new T.Vector3(x + 0.8 * b.side, 0, 1.5);
    shaft.position.copy(from).add(to).multiplyScalar(0.5);
    shaft.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), from.clone().sub(to).normalize());
    shaft.scale.y = from.distanceTo(to) / shaftH;
    world.add(shaft);
    bay.shaft = shaft;
    bay.dust = dust(hue, new T.Vector3(x, 10, 2.5), new T.Vector3(7, 10, 5), 520);
    world.add(bay.dust);

    setGiant(bay, placeholder(b), false);
    return bay;
  }

  // ── Giants ──────────────────────────────────────────────────────────────
  // A stand in until figures delivers the giant: a stack of blocks his size, breathing.
  function placeholder(b) {
    var g = new T.Group(), s = b.size, body = new T.Group();
    var part = function (w, h, d, x, y) { var m = box(w, h, d, inkMat); m.position.set(x, y, 0); return m; };
    var legH = s.h * 0.42, torsoH = s.h * 0.42, headH = s.h * 0.14;
    g.add(part(s.w * 0.14, legH, s.d * 0.5, -s.w * 0.12, legH / 2), part(s.w * 0.14, legH, s.d * 0.5, s.w * 0.12, legH / 2));
    body.add(part(s.w * 0.5, torsoH, s.d * 0.7, 0, torsoH / 2), part(s.w * 0.24, headH, s.d * 0.5, 0, torsoH + headH / 2));
    var arm = part(s.w * 0.4, s.w * 0.08, s.d * 0.3, s.w * 0.35, torsoH * 0.8);
    body.add(arm);
    body.position.y = legH;
    g.add(body);
    return {
      object: g, height: s.h, width: s.w, depth: s.d,
      update: function (t, move) {
        body.rotation.z = 0.02 * Math.sin(t * 0.7);
        body.scale.y = 1 + 0.01 * Math.sin(t * 1.3);
        arm.rotation.z = move * 0.6;
      }
    };
  }

  function setGiant(bay, fig, real) {
    if (bay.giant) bay.group.remove(bay.giant.object);
    bay.giant = fig;
    bay.real = real;
    fig.object.position.set(bay.x, DIM.plinthH, DIM.standZ);
    fig.object.traverse(function (o) {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = true;
      if (bay.def.key === 'kern') o.layers.enable(MASK_LAYER);
    });
    bay.group.add(fig.object);
  }

  // Swap in the next giant figures has built, one per call. Building one costs the main thread
  // dearly, so sightline.js calls this only while the first view holds, never mid walk.
  // Returns false once nothing is left to place.
  function adoptNext() {
    var F = window.SightlineFigures;
    if (!F) return false;
    for (var i = 0; i < bays.length; i++) {
      var bay = bays[i];
      if (bay.real || bay.failed) continue;
      var ready = false;
      try { ready = F.ready(bay.def.key); } catch (e) { ready = false; }
      if (!ready) { bay.failed = true; continue; }   // not built in this load: his placeholder stays
      try {
        setGiant(bay, F.create(bay.def.key), true);
      } catch (e) {
        console.error('Sightline: could not place ' + bay.def.key, e);
        bay.failed = true;
      }
      return true;
    }
    return false;
  }

  // ── Frame ───────────────────────────────────────────────────────────────
  var target = new T.Vector3();
  function life(t) {
    bays.forEach(function (bay, k) {
      var ph = k * 1.7;
      bay.key.intensity = LIGHT.key * (0.92 + 0.08 * Math.sin(t * 0.6 + ph) + 0.03 * Math.sin(t * 2.3 + ph * 2));
      bay.key.target.position.set(bay.keyAim.x + 0.7 * Math.sin(t * 0.23 + ph), bay.keyAim.y + 0.5 * Math.sin(t * 0.31 + ph), bay.keyAim.z);
      bay.rim.intensity = LIGHT.rim * (0.9 + 0.1 * Math.sin(t * 0.43 + ph * 1.3));
      bay.cloth.material.uniforms.uTime.value = t + k * 13;
      bay.shaft.material.uniforms.uTime.value = t + k * 7;
      bay.shaft.material.uniforms.uGain.value = LIGHT.shaft * (0.8 + 0.2 * Math.sin(t * 0.37 + ph));
      bay.dust.material.uniforms.uTime.value = t + k * 31;
    });
  }

  // view: { x, y, z, fov, horizon, reveal, t, moves: [4] }
  function render(view) {
    life(view.t);
    bays.forEach(function (bay, k) { bay.giant.update(view.t, view.moves[k] || 0); });

    camera.fov = view.fov;
    camera.aspect = size.w / size.h;
    camera.position.set(view.x, view.y, view.z);
    camera.rotation.set(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9] = 2 * view.horizon - 1;   // a shift lens: the eye line sits `horizon` down the frame
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();

    var px = size.w * size.pr, py = size.h * size.pr;
    // the reflection: the world mirrored under the floor
    world.scale.y = -1;
    floor.visible = false;
    bays.forEach(function (bay) { bay.dust.material.uniforms.uPx.value = py * 0.5 / (2 * Math.tan(camera.fov * Math.PI / 360)); });
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(rt.refl);
    renderer.render(scene, camera);
    airborne(false);
    scene.overrideMaterial = fs.heightMat;
    renderer.setRenderTarget(rt.height);
    renderer.setClearColor(0x000000, 1);
    renderer.render(scene, camera);
    renderer.setClearColor(0x1c1612, 1);
    scene.overrideMaterial = null;
    airborne(true);
    world.scale.y = 1;
    floor.visible = true;

    // the room
    fs.res.value.set(px, py);
    bays.forEach(function (bay) { bay.dust.material.uniforms.uPx.value = py / (2 * Math.tan(camera.fov * Math.PI / 360)); });
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(rt.main);
    renderer.render(scene, camera);

    // the flat first picture: Kern alone, as a mask
    if (view.reveal < 1) {
      airborne(false);
      scene.overrideMaterial = fs.mask;
      camera.layers.set(MASK_LAYER);
      renderer.setRenderTarget(rt.flat);
      renderer.setClearColor(0x000000, 1);
      renderer.render(scene, camera);
      renderer.setClearColor(0x1c1612, 1);
      camera.layers.set(0);
      scene.overrideMaterial = null;
      airborne(true);
    }

    // bloom: two widths
    fs.bright.uniforms.tSrc.value = rt.main.texture;
    pass(fs.bright, rt.b1);
    blur(rt.b1, rt.b2, 1);
    blur(rt.b1, rt.b2, 2.2);
    pass(fs.bright, rt.c1);
    blur(rt.c1, rt.c2, 1.5);
    blur(rt.c1, rt.c2, 3.5);

    var f = fs.final.uniforms;
    f.tLit.value = rt.main.texture;
    f.tBloom.value = rt.b1.texture;
    f.tBloom2.value = rt.c1.texture;
    f.tFlat.value = rt.flat.texture;
    f.uReveal.value = view.reveal;
    f.uTime.value = view.t;
    pass(fs.final, null);
  }

  function blur(a, b, spread) {
    var u = fs.blur.uniforms;
    u.tSrc.value = a.texture;
    u.uStep.value.set(spread / a.width, 0);
    pass(fs.blur, b);
    u.tSrc.value = b.texture;
    u.uStep.value.set(0, spread / a.height);
    pass(fs.blur, a);
  }

  function resize(w, h, pr) {
    size.w = w; size.h = h; size.pr = pr;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    var px = Math.round(w * pr), py = Math.round(h * pr);
    rt.main.setSize(px, py);
    rt.flat.setSize(px, py);
    rt.refl.setSize(Math.round(px / 2), Math.round(py / 2));
    rt.height.setSize(Math.round(px / 4), Math.round(py / 4));
    rt.b1.setSize(Math.round(px / 4), Math.round(py / 4));
    rt.b2.setSize(Math.round(px / 4), Math.round(py / 4));
    rt.c1.setSize(Math.round(px / 8), Math.round(py / 8));
    rt.c2.setSize(Math.round(px / 8), Math.round(py / 8));
  }

  function init(canvas) {
    renderer = new T.WebGLRenderer({ canvas: canvas, antialias: false, powerPreference: 'high-performance' });
    renderer.outputColorSpace = T.LinearSRGBColorSpace;   // the composite writes sRGB itself
    renderer.toneMapping = T.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.setClearColor(0x1c1612, 1);
    scene = new T.Scene();
    world = new T.Group();
    scene.add(world);
    camera = new T.PerspectiveCamera(42, 1, 0.5, 600);
    makePasses();
    makeTargets();
    fs.mask = new T.MeshBasicMaterial({ color: 0xffffff });
    fs.heightMat = heightMaterial();
    buildRoom();
  }

  // dust and shafts have no surface: out of the passes that draw only surfaces
  function airborne(on) {
    bays.forEach(function (bay) { bay.dust.visible = on; bay.shaft.visible = on; });
  }

  var v = new T.Vector3();
  // A world point on screen, in CSS pixels; z > 1 when behind the lens.
  function project(x, y, z) {
    v.set(x, y, z).project(camera);
    return { x: (v.x + 1) / 2 * size.w, y: (1 - v.y) / 2 * size.h, behind: v.z > 1 };
  }

  window.SightlineHall = {
    DIM: DIM, BAYS: BAYS, init: init, adoptNext: adoptNext, resize: resize, render: render, project: project,
    giants: function () { return bays.map(function (b) { return { name: b.def.key, real: b.real, placeholder: !b.real }; }); },
    giantObject: function (k) { return bays[k].giant.object; }   // for checks: the giant's own pose
  };
})();
