// Sightline: the Hall. Written by tm/frontend (claude-opus-5-5).
//
// A warm lit room with one stage in its middle: a turntable carrying a revolving wall, a giant
// standing before each face of it. Each face holds a glowing cloth in its giant's colour, a rim
// light at its head and its giant before it; the room's key, wash, shaft and dust take the colour
// of whichever giant faces us. As the wall turns, one giant's back goes and the next comes round;
// the one behind is changed while the wall hides him. The giants come from figures/figures.js
// (window.SightlineFigures). lib/turntable.js runs the sequence; this file draws one frame for a
// given view.

(function () {
  'use strict';

  var T = window.THREE;

  // Metres. The stage turns about x = 0, z = stage.z; at angle 0 face 0 looks down +z, at the visitor.
  var DIM = {
    plinthH: 1.1, standZ: -0.6,
    stage: { z: -4, r: 8.3 },                         // the turntable: its axis and its radius
    wall: { w: 15.6, h: 22.6, core: 0.4, reveal: 1 },  // the revolving wall: its core and the reveal round each cloth
    wallZ: -13, top: 44, pierX: 10, pierHalf: 1.3, pierFront: 6.5, pierPitch: 19,
    doorX: 7.3, doorW: 0.9, doorH: 2.1,
    hallX0: -70, hallX1: 70, floorZ1: 170
  };
  var HALF = DIM.wall.core / 2 + DIM.wall.reveal;     // the wall's half depth
  var SLOT = DIM.standZ - DIM.stage.z;                // a giant's feet in front of the axis

  // Hues are the giant's light; the room around them is warm sandstone. `open` is his cloth,
  // `side` the side his key light comes from.
  var GIANTS = {
    kern: { hue: '#2fc0d0', open: { w: 9.6, h: 19.5 }, side: 1 },
    quoin: { hue: '#f5a623', open: { w: 12.4, h: 12.6 }, side: -1 },
    heft: { hue: '#f0482e', open: { w: 14, h: 11.4 }, side: 1 },
    ply: { hue: '#9a6bff', open: { w: 8.8, h: 15 }, side: -1 }
  };
  Object.keys(GIANTS).forEach(function (k) { GIANTS[k].color = new T.Color(GIANTS[k].hue); });

  var LIGHT = {
    hemi: 0.32, front: 0.22,
    key: 1300, rim: 1100, wash: 60,
    cloth: 1.7, shaft: 0.075, dust: 1.6,
    reflect: 0.8, exposure: 1.05, bloom: 0.32
  };

  var MASK_LAYER = 1;   // the first view's flat picture draws only what is on this layer (Kern on face 0)

  // Motion blur, on unless ?noblur: per object, along each pixel's own motion. A velocity pass draws
  // every surface's screen motion since the last frame (its world matrix and the lens then and now);
  // the blur pass smears the lit room along it, the longest motion nearby leading, so a moving edge
  // trails over the still room behind it and still things stay sharp.
  var BLUR = !/[?&]noblur\b/.test(window.location.search);
  var MB = {
    shutter: 1,      // of a 60 fps frame the shutter is open: a smear is a whole frame's motion (360 degrees), so it reads at speed
    max: 36,         // CSS px a smear is at the most
    dead: 0.6,       // CSS px of motion per 60 fps frame below which nothing smears (the lens's idle drift)
    reach: 18,       // CSS px round a pixel looked at for a longer motion to follow
    samples: 32,     // along a smear: enough for the spin's longest without grain
    // while the wall turns (view.blur): a longer shutter and a longer longest smear, so the blur is
    // strong at its peak speed; it still follows the speed, so a giant lands crisp. whip: the turn
    // from one giant to the next; spin: the full turn through all four, a streak
    // (reach grown with the longest smear, so a long streak fades off instead of stopping short)
    whip: { shutter: 1.6, max: 72, reach: 36 },
    spin: { shutter: 3, max: 160, reach: 80 }
  };

  var renderer, scene, world, camera, floor;
  var size = { w: 1, h: 1, pr: 1 };
  var rt = {}, fs = {};
  var stoneMat, inkMat;
  var stage = null;     // the turntable: { group, faces: [face, face], key, wash, shaft, dust }
  var seated = {};      // giant instances by face and name: '0:kern'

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

  // The turntable's drum: its top and its rim in metres too.
  function drum(r, h, mat) {
    var geo = new T.CylinderGeometry(r, r, h, 128, 1);
    var pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    for (var i = 0; i < pos.count; i++) {
      if (Math.abs(nor.getY(i)) > 0.5) uv.setXY(i, pos.getX(i), pos.getZ(i));
      else uv.setXY(i, Math.atan2(pos.getX(i), pos.getZ(i)) * r, pos.getY(i));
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

  // The cloth in each face: lit from behind, paper warmed by the giant's hue, a slow light crossing it.
  function clothMaterial() {
    return new T.ShaderMaterial({
      uniforms: { uHue: { value: new T.Color() }, uTime: { value: 0 }, uGain: { value: LIGHT.cloth }, uSize: { value: new T.Vector2(1, 1) } },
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
  function shaftMaterial() {
    return new T.ShaderMaterial({
      uniforms: { uHue: { value: new T.Color() }, uTime: { value: 0 }, uGain: { value: LIGHT.shaft } },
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

  // Dust over the stage: points drifting up through a box, twinkling as they turn in the light.
  function dust(centre, half, count) {
    var geo = new T.BufferGeometry();
    var seeds = new Float32Array(count * 4), pos = new Float32Array(count * 3);
    var seed = 11;
    var rand = function () { seed = (seed * 16807 + 1) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < count * 4; i++) seeds[i] = rand();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new T.BufferAttribute(seeds, 4));
    geo.boundingSphere = new T.Sphere(centre.clone(), half.length());
    var mat = new T.ShaderMaterial({
      uniforms: {
        uHue: { value: new T.Color() }, uTime: { value: 0 },
        uCentre: { value: centre.clone() }, uHalf: { value: half.clone() }, uPx: { value: 900 }, uGain: { value: LIGHT.dust },
        // with the blur on the dust is drawn after the smear, over it, so it never smears: its own depth
        // test against the velocity pass's depth (tDepth, the target's size in px uTarget)
        uOcclude: { value: 0 }, tDepth: { value: null }, uTarget: { value: new T.Vector2(1, 1) }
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
        'uniform vec3 uHue; uniform float uGain; uniform float uOcclude; uniform sampler2D tDepth; uniform vec2 uTarget; varying float vGlow;',
        'void main(){ vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(q));',
        '  if (uOcclude > 0.5 && gl_FragCoord.z > texture2D(tDepth, gl_FragCoord.xy / uTarget).r + 1e-5) discard;',
        '  gl_FragColor = vec4(uHue * uGain * vGlow * a, 1.0); }'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending
    });
    var pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    return pts;
  }

  // The reveal's burst of dust off Kern: specks flying out from his body and slowing, each drawn as
  // a streak from where it was a shutter ago to where it is (its own motion blur: uShutter 0 draws
  // dots), as bright overall however long the streak. uT: seconds since the burst.
  var BURST = { count: 240, life: 0.75, shutter: 1 / 60, drag: 0.3, gain: 2 };
  function burst(count) {
    var geo = new T.BufferGeometry();
    var seeds = new Float32Array(count * 16), corners = new Float32Array(count * 8), index = [];
    var seed = 29;
    var rand = function () { seed = (seed * 16807 + 1) % 2147483647; return seed / 2147483647; };
    for (var i = 0; i < count; i++) {
      var sd = [rand(), rand(), rand(), rand()];
      for (var c = 0; c < 4; c++) {
        seeds.set(sd, (i * 4 + c) * 4);
        corners.set([c >> 1, (c & 1) * 2 - 1], (i * 4 + c) * 2);
      }
      index.push(i * 4, i * 4 + 1, i * 4 + 3, i * 4, i * 4 + 3, i * 4 + 2);
    }
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(count * 12), 3));
    geo.setAttribute('seed', new T.BufferAttribute(seeds, 4));
    geo.setAttribute('corner', new T.BufferAttribute(corners, 2));
    geo.setIndex(index);
    var mat = new T.ShaderMaterial({
      uniforms: {
        uHue: { value: new T.Color() }, uT: { value: 0 }, uShutter: { value: 0 }, uLife: { value: BURST.life }, uDrag: { value: BURST.drag },
        uCentre: { value: new T.Vector3() }, uHalf: { value: new T.Vector3() }, uView: { value: new T.Vector2(1, 1) }, uPx: { value: 900 }, uGain: { value: BURST.gain },
        uOcclude: { value: 0 }, tDepth: { value: null }, uTarget: { value: new T.Vector2(1, 1) }
      },
      vertexShader: [
        'uniform float uT; uniform float uShutter; uniform float uLife; uniform float uDrag; uniform vec3 uCentre; uniform vec3 uHalf; uniform vec2 uView; uniform float uPx;',
        'attribute vec4 seed; attribute vec2 corner; varying vec2 vAt; varying float vLen; varying float vR; varying float vGlow;',
        // where a speck is t seconds into the burst: from a point in his body, out from his middle, slowing
        'vec3 at(float t){',
        '  vec3 from = uCentre + (seed.xyz - 0.5) * 2.0 * uHalf;',
        '  vec3 away = vec3((from.xy - uCentre.xy) / uHalf.xy, (seed.w - 0.5) * 1.6 + 0.4);',
        '  vec3 dir = normalize(away + vec3(0.0, 0.25, 0.0));',
        '  float speed = 6.0 + 16.0 * fract(seed.w * 7.31 + seed.x);',
        '  return from + dir * speed * uDrag * (1.0 - exp(-max(t, 0.0) / uDrag));',
        '}',
        'vec2 px(vec4 c){ return (c.xy / c.w * 0.5 + 0.5) * uView; }',
        'void main(){',
        '  mat4 pv = projectionMatrix * viewMatrix;',
        '  vec4 c1 = pv * vec4(at(uT), 1.0), c0 = pv * vec4(at(uT - uShutter), 1.0);',
        '  vec2 s1 = px(c1), s0 = px(c0), d = s1 - s0;',
        '  float len = length(d); vec2 dir = len > 0.01 ? d / len : vec2(1.0, 0.0), nrm = vec2(-dir.y, dir.x);',
        '  float r = max((0.04 + 0.07 * seed.y) * uPx / c1.w, 0.75);',
        '  vec2 p = mix(s0, s1, corner.x) + dir * (corner.x * 2.0 - 1.0) * r + nrm * corner.y * r;',
        '  vAt = vec2(corner.x * len + (corner.x * 2.0 - 1.0) * r, corner.y * r); vLen = len; vR = r;',
        '  float life = uLife * (0.55 + 0.45 * fract(seed.z * 5.17));',
        '  float glow = smoothstep(0.0, 0.03, uT) * (1.0 - smoothstep(life * 0.35, life, uT));',
        '  vGlow = glow * (0.45 + 0.55 * fract(seed.y * 3.7)) * r / (r + len * 0.5);',
        '  gl_Position = vec4(p / uView * 2.0 - 1.0, c1.z / c1.w, 1.0);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uHue; uniform float uGain; uniform float uOcclude; uniform sampler2D tDepth; uniform vec2 uTarget;',
        'varying vec2 vAt; varying float vLen; varying float vR; varying float vGlow;',
        'void main(){',
        '  vec2 q = vec2(max(-vAt.x, 0.0) + max(vAt.x - vLen, 0.0), vAt.y);',
        '  float a = smoothstep(1.0, 0.0, length(q) / vR);',
        '  if (uOcclude > 0.5 && gl_FragCoord.z > texture2D(tDepth, gl_FragCoord.xy / uTarget).r + 1e-5) discard;',
        '  gl_FragColor = vec4(uHue * uGain * vGlow * a, 1.0);',
        '}'
      ].join('\n'),
      transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide   // a streak's winding turns with its direction
    });
    var mesh = new T.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    return mesh;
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
  // The reveal's opening: the room develops out of the paper like an overexposed picture coming
  // down to its own light (out of the dark, view.from 'ink': like a light coming up), its brightest first (his glowing bay, nearly paper already), its darkest
  // last, and a little sooner near his middle (uOrigin). openAt in JS is the same at the darkest,
  // for the header's swap. His rim light: where his surface turns from the lens (tFlat green) and a
  // line just inside his outline, uRimPx wide.
  var OPEN = { rate: 1.9, dark: 0.6, near: 0.35, soft: 0.7, header: 0.3,   // header: the room's brightness behind the header
    develop: { paper: 5.3, ink: -6 } };   // stops over (under) its own light a pixel starts, out of paper (ink)
  var NIGHT = new T.Vector3(0, 0, 0);     // the dark the room comes up out of: the page's curtain, pure black
  var OPEN_GLSL = 'float opened(vec2 uv, float lum){ float d = length((uv - uOrigin) * vec2(uAspect, 1.0)); return smoothstep(0.0, ' + OPEN.soft.toFixed(3) + ', uOpen * ' + OPEN.rate.toFixed(3) + ' - (1.0 - lum) * ' + OPEN.dark.toFixed(3) + ' - d * ' + OPEN.near.toFixed(3) + '); }';
  var RIM_GLSL = [
    'uniform sampler2D tFlat; uniform vec2 uRimPx;',
    'float rimOf(vec2 uv){ vec2 f = texture2D(tFlat, uv).rg; float lo = f.r;',
    '  for (int k = 0; k < 8; k++) { float a = float(k) * 0.7853982; lo = min(lo, texture2D(tFlat, uv + vec2(cos(a), sin(a)) * uRimPx).r); }',
    '  return max(f.r - lo, f.g); }'
  ].join('\n');
  var QUAD_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

  // Motion blur's two passes. Velocity: each surface's screen motion (uv) since the last frame, its
  // world matrix then set per object (velocityBefore). Motion: the smear.
  function motionPasses() {
    fs.vel = new T.ShaderMaterial({
      uniforms: { uPrevModel: { value: new T.Matrix4() }, uPrevViewProj: { value: new T.Matrix4() } },
      vertexShader: [
        'uniform mat4 uPrevModel; uniform mat4 uPrevViewProj; varying vec4 vNow; varying vec4 vThen;',
        'void main(){ vNow = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); vThen = uPrevViewProj * uPrevModel * vec4(position, 1.0); gl_Position = vNow; }'
      ].join('\n'),
      fragmentShader: 'varying vec4 vNow; varying vec4 vThen; void main(){ gl_FragColor = vec4((vNow.xy / vNow.w - vThen.xy / vThen.w) * 0.5, 0.0, 1.0); }'
    });
    fs.motion = new T.ShaderMaterial({
      uniforms: {
        tSrc: { value: null }, tVel: { value: null }, uRes: { value: new T.Vector2(1, 1) },
        uScale: { value: 0 }, uMax: { value: 1 }, uDead: { value: 1 }, uReach: { value: 1 }, uSeed: { value: 0 }
      },
      vertexShader: QUAD_VS,
      fragmentShader: [
        'uniform sampler2D tSrc; uniform sampler2D tVel; uniform vec2 uRes; uniform float uScale; uniform float uMax; uniform float uDead; uniform float uReach; uniform float uSeed;',
        'varying vec2 vUv;',
        // a pixel's motion in px of this frame's shutter, at most uMax
        'vec2 motion(vec2 uv){ vec2 v = texture2D(tVel, uv).xy * uRes * uScale; float l = length(v); return l > uMax ? v * (uMax / l) : v; }',
        'void main(){',
        '  vec3 here = texture2D(tSrc, vUv).rgb;',
        '  vec2 own = motion(vUv), lead = own;',
        // the longest motion within reach leads, so a moving edge smears over the still room beside it
        // (two rings, the inner turned half a step, so the lead changes gradually across a long streak)
        '  for (int k = 0; k < 16; k++) {',
        '    float a = float(k) * 0.3926991;',
        '    float r = k - k / 2 * 2 == 0 ? uReach : uReach * 0.5;',
        '    vec2 m = motion(vUv + vec2(cos(a), sin(a)) * r / uRes);',
        '    if (dot(m, m) > dot(lead, lead)) lead = m;',
        '  }',
        '  float len = length(lead);',
        '  if (len < uDead) { gl_FragColor = vec4(here, 1.0); return; }',
        '  lead *= smoothstep(uDead, uDead * 2.5, len);',
        '  float jitter = fract(sin(dot(gl_FragCoord.xy + uSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;',
        '  bool moving = dot(own, own) > uDead * uDead;',
        '  vec3 sum = here; float weight = 1.0;',
        '  for (int i = 0; i < ' + MB.samples + '; i++) {',
        '    float t = (float(i) + 0.5 + jitter) / ' + MB.samples + '.0 - 0.5;',
        '    vec2 uv = vUv + lead * t / uRes;',
        // a still pixel gathers only what moves past it; a moving one gathers all along its path
        '    vec2 m = motion(uv);',
        '    float w = moving || dot(m, m) > uDead * uDead ? 1.0 : 0.0;',
        '    sum += texture2D(tSrc, uv).rgb * w; weight += w;',
        '  }',
        '  gl_FragColor = vec4(sum / weight, 1.0);',
        '}'
      ].join('\n'),
      depthTest: false, depthWrite: false
    });
  }

  var thenViewProj = null, thenT = -1, nowViewProj = null;
  function velocityBefore(r, sc, cam, geo, material) {
    if (material !== fs.vel) return;
    material.uniforms.uPrevModel.value.copy(this.userData.then || this.matrixWorld);
    material.uniformsNeedUpdate = true;
  }

  // The velocity pass and the smear into rt.mb; then each surface's world matrix and the lens are
  // kept for the next frame. A frame after a pause (or the first) has no motion. kind: how the wall
  // is turning ('whip' or 'spin', MB's), or '' at rest.
  function smear(t, kind) {
    nowViewProj = nowViewProj || new T.Matrix4();
    nowViewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    var dt = thenT < 0 ? 0 : t - thenT;
    var fresh = !(dt > 0 && dt < 0.2);
    airborne(false);
    scene.traverse(function (o) { if (o.isMesh && o.onBeforeRender !== velocityBefore) o.onBeforeRender = velocityBefore; if (fresh) o.userData.then = null; });
    fs.vel.uniforms.uPrevViewProj.value.copy(fresh || !thenViewProj ? nowViewProj : thenViewProj);
    scene.overrideMaterial = fs.vel;
    renderer.setRenderTarget(rt.vel);
    renderer.setClearColor(0x000000, 1);
    renderer.render(scene, camera);
    renderer.setClearColor(0x1c1612, 1);
    scene.overrideMaterial = null;
    airborne(true);
    scene.traverse(function (o) { if (o.isMesh) o.userData.then = (o.userData.then || new T.Matrix4()).copy(o.matrixWorld); });
    thenViewProj = (thenViewProj || new T.Matrix4()).copy(nowViewProj);
    thenT = t;

    var m = fs.motion.uniforms;
    m.tSrc.value = rt.main.texture;
    m.tVel.value = rt.vel.texture;
    m.uRes.value.set(size.w, size.h);
    var blur = MB[kind] || MB;
    m.uScale.value = fresh ? 0 : blur.shutter * (1 / 60) / dt;   // this frame's motion as a 60 fps frame's, times the shutter
    m.uMax.value = blur.max;
    m.uDead.value = MB.dead;
    m.uReach.value = blur.reach;
    m.uSeed.value = (t * 61.7) % 97;
    pass(fs.motion, rt.mb);

    // the dust over the smear, sharp, hidden where the velocity pass's surfaces stand in front of it
    // (the reveal's burst too: it draws its own streaks)
    renderer.setRenderTarget(rt.mb);
    renderer.autoClear = false;
    [stage.dust, stage.burst].forEach(function (o) {
      if (o === stage.burst && !reveal.burst) return;
      var u = o.material.uniforms;
      u.uOcclude.value = 1;
      u.tDepth.value = rt.vel.depthTexture;
      u.uTarget.value.set(rt.mb.width, rt.mb.height);
      renderer.render(o, camera);
      u.uOcclude.value = 0;
    });
    renderer.autoClear = true;
    return rt.mb;
  }

  // the reveal's flat picture smeared with the room, so his ink and rim move as he does
  function smearFlat() {
    fs.motion.uniforms.tSrc.value = rt.flat.texture;
    pass(fs.motion, rt.flatMb);
    return rt.flatMb;
  }

  function makePasses() {
    fs.rimPx = { value: new T.Vector2() };   // the rim line's width, as uv of the full size targets
    fs.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    fs.scene = new T.Scene();
    fs.quad = new T.Mesh(new T.PlaneGeometry(2, 2));
    fs.quad.frustumCulled = false;
    fs.scene.add(fs.quad);
    // the reveal's rim light (tFlat's green, uRim its colour and strength) glows with the room
    fs.bright = new T.ShaderMaterial({
      uniforms: { tSrc: { value: null }, uThreshold: { value: 1.5 }, tFlat: { value: null }, uRim: { value: new T.Vector3() }, uRimPx: fs.rimPx },
      vertexShader: QUAD_VS,
      fragmentShader: RIM_GLSL + '\nuniform sampler2D tSrc; uniform float uThreshold; uniform vec3 uRim; varying vec2 vUv; void main(){ vec3 c = texture2D(tSrc, vUv).rgb; if (uRim.g > 0.0) c += uRim * rimOf(vUv); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * max(l - uThreshold, 0.0) / max(l, 1e-4), 1.0); }',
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
    // uFall: the hall going back and away, 0 to 1: the paper closes in round it from the edges, until it is gone
    fs.final = new T.ShaderMaterial({
      uniforms: {
        tLit: { value: null }, tBloom: { value: null }, tBloom2: { value: null }, tFlat: { value: null }, uRimPx: fs.rimPx,
        uReveal: { value: 0 }, uExposure: { value: LIGHT.exposure }, uBloom: { value: LIGHT.bloom }, uTime: { value: 0 }, uFall: { value: 0 },
        uPaper: { value: new T.Vector3(241 / 255, 241 / 255, 238 / 255) }, uInk: { value: new T.Vector3(22 / 255, 20 / 255, 15 / 255) },
        // the reveal: uSolid 1; Kern's ink uFlat; his rim uRim (colour and strength);
        // the room up out of the paper within uOpen of uOrigin (his middle on screen), uAspect wide
        uSolid: { value: 0 }, uFlat: { value: 1 }, uRim: { value: new T.Vector3() }, uOpen: { value: 0 },
        uOrigin: { value: new T.Vector2(0.5, 0.5) }, uAspect: { value: 1 }, uGlow: { value: new T.Vector3(1, 1, 1) },
        uBase: { value: new T.Vector3() }, uDevelop: { value: 0 },  // what the room comes up out of, and how
        uFigure: { value: new T.Vector3() }                          // his flat colour until he turns lit
      },
      vertexShader: QUAD_VS,
      fragmentShader: [
        'uniform sampler2D tLit; uniform sampler2D tBloom; uniform sampler2D tBloom2;',
        RIM_GLSL,
        'uniform float uReveal; uniform float uExposure; uniform float uBloom; uniform float uTime; uniform float uFall; uniform vec3 uPaper; uniform vec3 uInk;',
        'uniform float uSolid; uniform float uFlat; uniform vec3 uRim; uniform float uOpen; uniform vec2 uOrigin; uniform float uAspect; uniform vec3 uGlow; uniform vec3 uBase; uniform float uDevelop; uniform vec3 uFigure;',
        'varying vec2 vUv;',
        OPEN_GLSL,
        'vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }',
        'vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }',
        'void main(){',
        '  vec3 hdr = texture2D(tLit, vUv).rgb + (texture2D(tBloom, vUv).rgb + texture2D(tBloom2, vUv).rgb) * uBloom;',
        '  vec2 q = vUv - 0.5;',
        '  float vig = 1.0 - dot(q * vec2(0.9, 1.15), q * vec2(0.9, 1.15)) * 0.7;',
        '  vec3 lit = hdr * uExposure * max(vig, 0.0);',
        '  vec3 col = srgb(aces(lit));',
        '  float g = fract(sin(dot(floor(gl_FragCoord.xy) + fract(uTime * 7.31) * 97.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;',
        '  col += g * 0.022;',
        '  if (uReveal < 1.0 && uSolid > 0.5) {',
        // the room up out of the paper round him; he goes from ink to lit, his rim light over both
        '    float o = opened(vUv, dot(col, vec3(0.299, 0.587, 0.114)));',
        // overexposed it is paper's own white (underexposed, the dark); on its way to its own light
        // it passes through his glow (uGlow), so the room fills with his light before its colours
        '    vec3 dev = srgb(aces(lit * exp2((1.0 - o) * uDevelop)));',
        '    float dl = dot(dev, vec3(0.299, 0.587, 0.114));',
        '    dev = mix(mix(uPaper, uGlow, smoothstep(0.98, 0.6, dl)) * dl / 0.94, dev, smoothstep(0.4, 1.0, o));',
        '    vec3 room = mix(uBase, dev + g * 0.022, smoothstep(0.0, 0.25, o));',
        '    vec3 him = mix(col, uFigure, uFlat) + uRim * rimOf(vUv);',
        '    col = mix(room, him, texture2D(tFlat, vUv).r);',
        '  } else if (uReveal < 1.0) {',
        // the opening shot: Kern flat in ink on the paper
        '    col = mix(uPaper, uInk, texture2D(tFlat, vUv).r);',
        '  }',
        '  if (uFall > 0.0) {',
        '    float d = length(q * vec2(1.25, 1.0)) / 0.8;',
        '    col = mix(col, uPaper, smoothstep(0.0, 1.0, uFall * 1.6 - (1.0 - d) * 0.6));',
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
    if (BLUR) {
      rt.vel = new T.WebGLRenderTarget(1, 1, Object.assign({ depthTexture: new T.DepthTexture(1, 1) }, hf));
      rt.mb = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false });
      rt.flatMb = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
    }
    fs.reflect.value = rt.refl.texture;
    fs.height.value = rt.height.texture;
  }

  // ── The room ────────────────────────────────────────────────────────────
  function buildRoom() {
    var stone = stoneTexture();
    stoneMat = new T.MeshStandardMaterial({ map: stone, color: '#ece2d8', roughness: 0.9 });
    var plinthMat = new T.MeshStandardMaterial({ map: stone, color: '#9c8670', roughness: 0.55 });
    inkMat = new T.MeshStandardMaterial({ color: '#16140f', roughness: 0.5, metalness: 0.05 });

    // the back wall, plain, far behind the stage
    var wide = DIM.hallX1 - DIM.hallX0, deep = 2.4;
    var back = box(wide, DIM.top, deep, stoneMat);
    back.position.set((DIM.hallX0 + DIM.hallX1) / 2, DIM.top / 2, DIM.wallZ - deep / 2);
    world.add(back);

    // piers framing the stage, and past them
    [-1, 1, -2, 2].forEach(function (k) {
      var depth = DIM.pierFront - DIM.wallZ;
      var pier = box(DIM.pierHalf * 2, DIM.top, depth, stoneMat);
      pier.position.set(Math.sign(k) * (DIM.pierX + (Math.abs(k) - 1) * DIM.pierPitch), DIM.top / 2, DIM.wallZ + depth / 2);
      world.add(pier);
    });

    // a small door in the back wall, for scale
    var door = box(DIM.doorW, DIM.doorH, 0.12, new T.MeshStandardMaterial({ color: '#2b231c', roughness: 0.6 }));
    door.position.set(DIM.doorX, DIM.doorH / 2, DIM.wallZ + 0.02);
    world.add(door);
    var frame = box(DIM.doorW + 0.16, DIM.doorH + 0.08, 0.06, new T.MeshStandardMaterial({ color: '#8d7863', roughness: 0.5 }));
    frame.position.set(DIM.doorX, (DIM.doorH + 0.08) / 2, DIM.wallZ + 0.005);
    world.add(frame);

    // the ceiling, high and warm, mostly out of frame
    var ceil = new T.Mesh(new T.PlaneGeometry(wide, DIM.floorZ1), new T.MeshStandardMaterial({ color: '#6b5a4a', roughness: 1 }));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set((DIM.hallX0 + DIM.hallX1) / 2, DIM.top, DIM.wallZ + DIM.floorZ1 / 2);
    world.add(ceil);

    // the floor
    floor = new T.Mesh(new T.PlaneGeometry(wide, DIM.floorZ1 + 10), floorMaterial());
    floor.rotation.x = -Math.PI / 2;
    floor.position.set((DIM.hallX0 + DIM.hallX1) / 2, 0, DIM.wallZ - 5 + (DIM.floorZ1 + 10) / 2);
    floor.receiveShadow = true;
    scene.add(floor);   // outside `world`: the reflection pass mirrors the world and leaves the floor out

    // the whole hall's fill: a warm sky from above, a low warm light from where the visitor stands
    world.add(new T.HemisphereLight('#ffe9d2', '#5a4030', LIGHT.hemi));
    var front = new T.DirectionalLight('#ffd9b0', LIGHT.front);
    front.position.set(20, 30, 60);
    front.target.position.set(8, 0, 0);
    world.add(front, front.target);

    stage = buildStage(plinthMat);
  }

  function spot(parent, color, intensity, angle, penumbra, from, to, shadow) {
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
    parent.add(s, s.target);
    return s;
  }

  // The stage: the turning drum and the wall on it, a face either side, and the room's light on it.
  function buildStage(plinthMat) {
    var st = { group: new T.Group(), faces: [] };
    st.group.position.set(0, 0, DIM.stage.z);
    world.add(st.group);

    var plinth = drum(DIM.stage.r, DIM.plinthH, plinthMat);
    plinth.position.y = DIM.plinthH / 2;
    st.group.add(plinth);
    var core = box(DIM.wall.w, DIM.wall.h, DIM.wall.core, stoneMat);
    core.position.y = DIM.plinthH + DIM.wall.h / 2;
    st.group.add(core);

    [0, 1].forEach(function (k) {
      var face = { k: k, group: new T.Group(), name: '', giant: null, jambs: [] };
      face.group.rotation.y = k * Math.PI;              // face k looks down +z of its own group
      st.group.add(face.group);
      face.cloth = new T.Mesh(new T.PlaneGeometry(1, 1), clothMaterial());
      face.cloth.position.z = DIM.wall.core / 2 + 0.01;
      face.group.add(face.cloth);
      face.rim = spot(face.group, '#ffffff', LIGHT.rim, 0.85, 0.5, new T.Vector3(0, 10, DIM.wall.core / 2 + 0.35), new T.Vector3(0, 0, 16.5), true);
      face.seat = new T.Group();
      face.seat.position.set(0, DIM.plinthH, SLOT);
      face.group.add(face.seat);
      st.faces.push(face);
    });

    // the key from high in front on the giant's open side; a soft wash on the piers and wall
    var mid = DIM.plinthH + 6;
    st.key = spot(world, '#ffffff', LIGHT.key, 0.3, 0.7, new T.Vector3(7, 27, 17), new T.Vector3(0, mid, DIM.standZ), true);
    st.wash = [-1, 1].map(function (side) {
      var w = new T.PointLight('#ffffff', LIGHT.wash, 0, 2);
      w.position.set(side * 7, 13, 7);
      world.add(w);
      return w;
    });

    // a shaft from the skylight onto the giant's open side, and dust in it
    st.shaft = new T.Mesh(new T.CylinderGeometry(1.4, 4.6, 34, 48, 1, true), shaftMaterial());
    world.add(st.shaft);
    st.dust = dust(new T.Vector3(0, 10, 2.5), new T.Vector3(7, 10, 5), 520);
    world.add(st.dust);
    st.burst = burst(BURST.count);
    world.add(st.burst);
    return st;
  }

  // A face's reveal and cloth, sized to the giant who stands before it.
  function dress(face, def) {
    face.jambs.forEach(function (j) { face.group.remove(j); j.geometry.dispose(); });
    var W = DIM.wall.w, H = DIM.wall.h, o = def.open, d = DIM.wall.reveal, z = DIM.wall.core / 2 + d / 2, y0 = DIM.plinthH;
    var side = (W - o.w) / 2;
    var left = box(side, H, d, stoneMat), right = box(side, H, d, stoneMat), head = box(o.w, H - o.h, d, stoneMat);
    left.position.set(-W / 2 + side / 2, y0 + H / 2, z);
    right.position.set(W / 2 - side / 2, y0 + H / 2, z);
    head.position.set(0, y0 + o.h + (H - o.h) / 2, z);
    face.jambs = [left, right, head];
    face.jambs.forEach(function (j) { face.group.add(j); });
    face.cloth.scale.set(o.w, o.h, 1);
    face.cloth.position.y = y0 + o.h / 2;
    var u = face.cloth.material.uniforms;
    u.uHue.value.copy(def.color);
    u.uSize.value.set(o.w + 1.2, o.h + 1.6);
    face.rim.color.copy(def.color).lerp(WHITE, 0.25);
    face.rim.position.y = y0 + o.h - 0.6;
  }

  // ── Giants ──────────────────────────────────────────────────────────────
  // Put a giant on a face: one instance per face and giant, made once. Returns false while his
  // figure is not loaded.
  // a giant's figure for face k, built the first time (which takes a while: the stage warms the
  // ones it will seat mid turn first); null until his file is here
  function figure(k, name) {
    var F = window.SightlineFigures;
    if (!F || !F.ready(name)) return null;
    var id = k + ':' + name;
    if (!seated[id]) {
      var fig = F.create(name);
      fig.object.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        if (id === '0:kern') o.layers.enable(MASK_LAYER);
      });
      fig.name = name;
      seated[id] = fig;
    }
    return seated[id];
  }

  function seat(k, name) {
    var face = stage.faces[k];
    if (face.name === name) return true;
    var fig = figure(k, name);
    if (!fig) return false;
    if (face.giant) face.seat.remove(face.giant.object);
    face.giant = fig;
    face.name = name;
    face.seat.add(face.giant.object);
    dress(face, GIANTS[name]);
    return true;
  }

  // ── Frame ───────────────────────────────────────────────────────────────
  var mixed = new T.Color(), WHITE = new T.Color(1, 1, 1), UP = new T.Vector3(0, 1, 0);
  var shaftFrom = new T.Vector3(), shaftTo = new T.Vector3(), shaftDir = new T.Vector3();
  // view.hue: [from, to, mix]: the room's light, between two giants' colours
  function life(view) {
    var t = view.t, a = GIANTS[view.hue[0]], b = GIANTS[view.hue[1]] || a, m = view.hue[2];
    mixed.copy(a.color).lerp(b.color, m);
    var side = a.side + (b.side - a.side) * m;
    var st = stage;
    st.key.color.copy(mixed);
    st.key.intensity = LIGHT.key * (0.92 + 0.08 * Math.sin(t * 0.6) + 0.03 * Math.sin(t * 2.3));
    st.key.position.set(7 * side, 27, 17);
    st.key.target.position.set(0.7 * Math.sin(t * 0.23), DIM.plinthH + 6 + 0.5 * Math.sin(t * 0.31), DIM.standZ);
    st.wash.forEach(function (w) { w.color.copy(mixed); });
    // the shaft swings to the open side with the light
    shaftFrom.set(5 * side, DIM.top - 2, 5);
    shaftTo.set(0.8 * side, 0, 1.5);
    st.shaft.position.copy(shaftFrom).add(shaftTo).multiplyScalar(0.5);
    st.shaft.quaternion.setFromUnitVectors(UP, shaftDir.copy(shaftFrom).sub(shaftTo).normalize());
    st.shaft.scale.y = shaftFrom.distanceTo(shaftTo) / 34;
    st.shaft.material.uniforms.uHue.value.copy(mixed);
    st.shaft.material.uniforms.uTime.value = t;
    st.shaft.material.uniforms.uGain.value = LIGHT.shaft * (0.8 + 0.2 * Math.sin(t * 0.37));
    st.dust.material.uniforms.uHue.value.copy(mixed).lerp(WHITE, 0.45);
    st.dust.material.uniforms.uTime.value = t;
    // each face's rim lights its own giant while it faces the room, and goes as it turns away
    st.faces.forEach(function (face, k) {
      var facing = Math.cos(view.angle + k * Math.PI);
      face.rim.intensity = LIGHT.rim * (0.9 + 0.1 * Math.sin(t * 0.43 + k * 2.2)) * Math.max(0, Math.min(1, 0.15 + facing));
      face.cloth.material.uniforms.uTime.value = t + k * 13;
    });
  }

  var drawn = null;      // the lens of the last frame drawn
  // view.yaw: the lens swung round the axis Kern stands on, still facing the way it did
  function aim(view) {
    var yaw = view.yaw || 0, c = Math.cos(yaw), s = Math.sin(yaw), dz = view.z - DIM.standZ;
    camera.fov = view.fov;
    camera.aspect = size.w / size.h;
    camera.position.set(view.x * c + dz * s, view.y, DIM.standZ - view.x * s + dz * c);
    camera.rotation.set(0, yaw, 0);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[9] = 2 * view.horizon - 1;   // a shift lens: the eye line sits `horizon` down the frame
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld();
  }

  // view: { x, y, z, fov, horizon, reveal, t, angle, hue: [from, to, mix], moves: [face 0, face 1], fall }
  // and for the reveal (turntable.js solidify): from, yaw, flat, rim, open, flash, burst
  var reveal = { solid: false, burst: false, life: BURST.life, origin: new T.Vector2(0.5, 0.5), open: 0, centre: new T.Vector3(), half: new T.Vector3(), box: new T.Box3() };
  function render(view) {
    stage.group.rotation.y = view.angle;
    life(view);
    stage.faces.forEach(function (face, k) { if (face.giant) face.giant.update(view.t, view.moves[k] || 0); });
    aim(view);
    drawn = view;
    solid(view);

    var px = size.w * size.pr, py = size.h * size.pr;
    var dustPx = py / (2 * Math.tan(camera.fov * Math.PI / 360));
    // the reflection: the world mirrored under the floor
    world.scale.y = -1;
    floor.visible = false;
    stage.dust.material.uniforms.uPx.value = dustPx * 0.5;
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

    // the room (with the blur on its dust comes after the smear, in smear)
    fs.res.value.set(px, py);
    stage.dust.material.uniforms.uPx.value = dustPx;
    renderer.shadowMap.needsUpdate = true;
    renderer.setRenderTarget(rt.main);
    if (BLUR) stage.dust.visible = stage.burst.visible = false;
    renderer.render(scene, camera);
    stage.dust.visible = true;
    stage.burst.visible = reveal.burst;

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

    // motion blur (off with ?noblur): the lit room smeared along its motion
    var lit = BLUR ? smear(view.t, view.blur) : rt.main;
    var flat = BLUR && reveal.solid ? smearFlat() : rt.flat;

    // bloom: two widths
    fs.bright.uniforms.tSrc.value = lit.texture;
    fs.bright.uniforms.tFlat.value = flat.texture;
    pass(fs.bright, rt.b1);
    blur(rt.b1, rt.b2, 1);
    blur(rt.b1, rt.b2, 2.2);
    pass(fs.bright, rt.c1);
    blur(rt.c1, rt.c2, 1.5);
    blur(rt.c1, rt.c2, 3.5);

    var f = fs.final.uniforms;
    f.tLit.value = lit.texture;
    f.tBloom.value = rt.b1.texture;
    f.tBloom2.value = rt.c1.texture;
    f.tFlat.value = flat.texture;
    f.uReveal.value = view.reveal;
    f.uTime.value = view.t;
    f.uFall.value = view.fall || 0;
    pass(fs.final, null);
  }

  // The reveal's parts for this frame: Kern's middle on screen (where the room opens from), his
  // ink and rim, the light's overshoot, the burst off his body. Without them (the opening shot,
  // or after the reveal) every part is at rest.
  var RIM = { glow: 3.2, bloom: 6, px: 2.5 };    // his rim light's strength in the composite and in the bloom; its line's width, CSS px
  var rimTint = new T.Color();
  function solid(view) {
    var f = fs.final.uniforms, on = view.yaw != null && view.reveal < 1;
    reveal.solid = on;
    f.uSolid.value = on ? 1 : 0;
    f.uExposure.value = LIGHT.exposure * (1 + 0.3 * (view.flash || 0));
    fs.bright.uniforms.uRim.value.set(0, 0, 0);
    // a shorter reveal (view.pace) plays the dust faster and shorter lived, so it is done when the reveal is
    reveal.life = BURST.life / (view.pace || 1);
    reveal.burst = view.burst != null && view.burst < reveal.life;   // before it starts (below 0) it draws dark, its shaders ready
    var giant = stage.faces[0].giant;
    if (giant && (on || reveal.burst)) {
      reveal.box.setFromObject(giant.object);
      reveal.box.getCenter(reveal.centre);
      reveal.box.getSize(reveal.half).multiplyScalar(0.5);
    }
    if (on) {
      // out of the dark: the page's curtain black (#000), his flat figure the same, so nothing
      // shows until his bay comes up; out of the paper: his flat figure in ink on it
      f.uBase.value.copy(view.from === 'ink' ? NIGHT : f.uPaper.value);
      f.uFigure.value.copy(view.from === 'ink' ? NIGHT : f.uInk.value);
      f.uDevelop.value = OPEN.develop[view.from === 'ink' ? 'ink' : 'paper'];
      var p = project(reveal.centre.x, reveal.centre.y, reveal.centre.z);
      reveal.origin.set(p.x / size.w, 1 - p.y / size.h);
      reveal.open = view.open;
      f.uOrigin.value.copy(reveal.origin);
      f.uAspect.value = size.w / size.h;
      f.uOpen.value = view.open;
      f.uFlat.value = view.flat;
      rimTint.copy(GIANTS.kern.color).lerp(WHITE, 0.55);
      f.uGlow.value.set(rimTint.r, rimTint.g, rimTint.b);
      rimTint.copy(GIANTS.kern.color).lerp(WHITE, 0.35);
      f.uRim.value.set(rimTint.r, rimTint.g, rimTint.b).multiplyScalar(view.rim * RIM.glow);
      var hue = GIANTS.kern.color;
      fs.bright.uniforms.uRim.value.set(hue.r, hue.g, hue.b).multiplyScalar(view.rim * RIM.bloom);
    }
    stage.burst.visible = reveal.burst;
    if (reveal.burst) {
      var u = stage.burst.material.uniforms;
      u.uT.value = view.burst;
      u.uLife.value = reveal.life;
      u.uShutter.value = BLUR ? BURST.shutter * MB.shutter * (view.pace || 1) : 0;   // a frame of the dust's own clock
      u.uCentre.value.copy(reveal.centre);
      u.uHalf.value.copy(reveal.half).multiply(BURST_FROM);
      u.uView.value.set(size.w * size.pr, size.h * size.pr);
      u.uPx.value = size.h * size.pr / (2 * Math.tan(camera.fov * Math.PI / 360));
      u.uHue.value.copy(GIANTS.kern.color).lerp(WHITE, 0.5);
    }
  }
  var BURST_FROM = new T.Vector3(0.7, 0.8, 1);   // of his box the specks start within

  // How much of the room the reveal shows at a point (CSS px) in the last frame, for the room's
  // brightness behind the header (OPEN.header): OPEN_GLSL in JS, for the header's swap.
  function openAt(x, y) {
    if (!reveal.solid) return drawn && drawn.reveal >= 1 ? 1 : 0;
    var dx = (x / size.w - reveal.origin.x) * size.w / size.h, dy = 1 - y / size.h - reveal.origin.y;
    var d = Math.sqrt(dx * dx + dy * dy), t = Math.min(1, Math.max(0, (reveal.open * OPEN.rate - (1 - OPEN.header) * OPEN.dark - d * OPEN.near) / OPEN.soft));
    return t * t * (3 - 2 * t);
  }

  // Paper only: the opening shot before Kern has arrived.
  function paper() {
    fs.final.uniforms.uReveal.value = 0;
    renderer.setRenderTarget(rt.flat);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.setClearColor(0x1c1612, 1);
    fs.final.uniforms.tFlat.value = rt.flat.texture;
    fs.final.uniforms.tLit.value = rt.flat.texture;
    fs.final.uniforms.tBloom.value = rt.flat.texture;
    fs.final.uniforms.tBloom2.value = rt.flat.texture;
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
    fs.rimPx.value.set(RIM.px * pr / px, RIM.px * pr / py);
    rt.refl.setSize(Math.round(px / 2), Math.round(py / 2));
    rt.height.setSize(Math.round(px / 4), Math.round(py / 4));
    rt.b1.setSize(Math.round(px / 4), Math.round(py / 4));
    rt.b2.setSize(Math.round(px / 4), Math.round(py / 4));
    rt.c1.setSize(Math.round(px / 8), Math.round(py / 8));
    rt.c2.setSize(Math.round(px / 8), Math.round(py / 8));
    if (BLUR) {
      rt.vel.setSize(Math.round(px / 2), Math.round(py / 2));
      rt.mb.setSize(px, py);
      rt.flatMb.setSize(px, py);
    }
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
    if (BLUR) motionPasses();
    makeTargets();
    // his flat picture (red) and, for the reveal, a rim where his surface turns from the lens (green)
    fs.mask = new T.ShaderMaterial({
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vN; varying vec3 vV; void main(){ float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(1.0, f * f, 0.0, 1.0); }'
    });
    fs.heightMat = heightMaterial();
    buildRoom();
  }

  // dust and shafts have no surface: out of the passes that draw only surfaces
  function airborne(on) {
    stage.dust.visible = on;
    stage.shaft.visible = on;
    stage.burst.visible = on && reveal.burst;
  }

  var v = new T.Vector3();
  // A world point on screen, in CSS pixels; z > 1 when behind the lens.
  function project(x, y, z) {
    v.set(x, y, z).project(camera);
    return { x: (v.x + 1) / 2 * size.w, y: (1 - v.y) / 2 * size.h, behind: v.z > 1 };
  }

  // The screen box (CSS px) of a giant on face 0 through a lens: every point of his solid,
  // projected; before he has arrived, his outline's box on his middle plane (`plane`, metres
  // from his feet).
  function rectOf(lens, plane) {
    var face = stage.faces[0];
    stage.group.updateMatrixWorld(true);
    aim(lens);
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    var add = function () {
      v.project(camera);
      var sx = (v.x + 1) / 2 * size.w, sy = (1 - v.y) / 2 * size.h;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx;
      if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    };
    if (face.giant) {
      face.giant.object.traverse(function (o) {
        if (!o.isMesh || o.geometry.type === 'PlaneGeometry') return;      // his solid, not his eye paint
        var p = o.geometry.attributes.position;
        for (var i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); add(); }
      });
    } else {
      [[plane.x0, 0], [plane.x1, 0], [plane.x0, plane.h], [plane.x1, plane.h]].forEach(function (c) {
        v.set(c[0], c[1], 0).applyMatrix4(face.seat.matrixWorld);
        add();
      });
    }
    // and the point on the floor between his feet (his seat's origin), where the loader stands him
    v.set(0, 0, 0).applyMatrix4(face.seat.matrixWorld).project(camera);
    var foot = { x: (v.x + 1) / 2 * size.w, y: (1 - v.y) / 2 * size.h };
    if (drawn) aim(drawn);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0, foot: foot };
  }

  window.SightlineHall = {
    DIM: DIM, GIANTS: GIANTS, init: init, resize: resize, render: render, paper: paper, seat: seat,
    warm: function (k, name) { return !!figure(k, name); },
    project: project, rectOf: rectOf, openAt: openAt,
    seated: function () { return stage.faces.map(function (f) { return f.name; }); },
    giantObject: function (k) { return stage.faces[k].giant && stage.faces[k].giant.object; }   // for checks: a giant's own pose
  };
})();
