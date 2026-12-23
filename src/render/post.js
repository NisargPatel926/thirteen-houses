// The miniature-diorama look. The 3D world renders at full screen resolution with multisampling; blur and
// bloom work on smaller copies. The final pass adds ambient occlusion, tilt-shift depth of field, bloom,
// soft light shafts, a warm filmic grade and a vignette.

import * as THREE from "three";

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BLUR = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform vec2 dir; // texel step
  void main() {
    vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
    c += texture2D(tSrc, vUv + dir * 1.38).rgb * 0.316;
    c += texture2D(tSrc, vUv - dir * 1.38).rgb * 0.316;
    c += texture2D(tSrc, vUv + dir * 3.23).rgb * 0.07;
    c += texture2D(tSrc, vUv - dir * 3.23).rgb * 0.07;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const BRIGHT = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform float threshold;
  void main() {
    vec3 c = texture2D(tSrc, vUv).rgb;
    float l = max(c.r, max(c.g, c.b));
    gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.35, l), 1.0);
  }
`;

// Ambient occlusion, worked out at half size and then smoothed (AO_BLUR) so it is soft rather than speckled.
const AO = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tDepth;
  uniform vec2 dres, res;     // depth (full) resolution, this target's resolution
  uniform float near, far, tanHalf, aspect, aoRadius;

  float linDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * near * far) / (far + near - z * (far - near));
  }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  // view-space position of a pixel from its depth
  vec3 viewPos(vec2 uv) {
    float d = linDepth(texture2D(tDepth, uv).x);
    return vec3((uv * 2.0 - 1.0) * vec2(tanHalf * aspect, tanHalf) * d, -d);
  }

  // screen-space ambient occlusion (normal-oriented, Alchemy-style): neighbours within aoRadius world
  // units that rise above this pixel's surface shade it. Wall feet, the ground round rocks and trees,
  // creases between stones and the floor under characters darken; flat ground stays clean. The shade is
  // tinted warm, as if light bounced off the ground (a cheap stand-in for global illumination).
  float occlusion(vec2 pix, vec3 P, float rot) {
    vec2 px = 1.0 / dres;
    vec3 r = viewPos(pix + vec2(px.x, 0.0)) - P, l = P - viewPos(pix - vec2(px.x, 0.0));
    vec3 u = viewPos(pix + vec2(0.0, px.y)) - P, dn = P - viewPos(pix - vec2(0.0, px.y));
    vec3 dx = abs(r.z) < abs(l.z) ? r : l;
    vec3 dy = abs(u.z) < abs(dn.z) ? u : dn;
    vec3 N = normalize(cross(dx, dy));
    float d = -P.z;
    // the radius in pixels that aoRadius world units cover at this depth
    float rpx = clamp(aoRadius * dres.y / (2.0 * tanHalf * d), 2.0, 48.0);
    float occ = 0.0;
    for (int k = 0; k < 14; k++) {
      float a = float(k) * 2.399 + rot;
      float rr = rpx * (0.2 + 0.8 * fract(float(k) * 0.618 + rot * 0.1));
      vec3 S = viewPos(pix + vec2(cos(a), sin(a)) * rr * px);
      vec3 v = S - P;
      float vv = dot(v, v);
      float fall = max(0.0, 1.0 - vv / (aoRadius * aoRadius * 2.25));
      occ += max(0.0, dot(v, N) - 0.03) / (vv + 0.02) * fall;
    }
    return clamp(occ * aoRadius * 1.6 / 14.0, 0.0, 1.0);
  }

  void main() {
    vec2 ip = floor(vUv * res);
    vec2 pix = (floor(vUv * dres) + 0.5) / dres;
    vec3 P = viewPos(pix);
    float ao = -P.z < far * 0.98 ? occlusion(pix, P, ign(ip) * 6.283) : 0.0;
    gl_FragColor = vec4(ao, -P.z, 0.0, 1.0);
  }
`;

// A depth-aware blur of the occlusion: neighbours at a very different depth (across an edge) count less.
const AO_BLUR = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform vec2 dir;
  uniform float edge; // how sharply depth cuts the blur off: less for a view of a whole country
  void main() {
    vec2 c = texture2D(tSrc, vUv).rg;
    float sum = c.r, wsum = 1.0;
    for (int k = -3; k <= 3; k++) {
      if (k == 0) continue;
      vec2 s = texture2D(tSrc, vUv + dir * float(k)).rg;
      float w = exp(-abs(s.g - c.g) * edge) * (1.0 - abs(float(k)) / 4.5);
      sum += s.r * w;
      wsum += w;
    }
    gl_FragColor = vec4(sum / wsum, c.g, 0.0, 1.0);
  }
`;

const FINAL = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene, tDepth, tBlur, tWide, tBloom, tAO;
  uniform vec2 res;           // render resolution
  uniform float ss;           // ambient-occlusion reach scale (render height / 720)
  uniform float near, far, focusDist, focusBand, focusRange, aspect, time, bloomK, dofK, aoK, bandK;
  uniform vec3 shaftColor;
  uniform vec3 gLow, gHigh;   // the region's colour grade: tint of the shadows, of the highlights
  uniform float gSat, gExposure, gVignette;

  float linDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * near * far) / (far + near - z * (far - near));
  }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  void main() {
    vec2 ip = floor(vUv * res);
    vec2 pix = (ip + 0.5) / res;
    vec3 sharp = texture2D(tScene, pix).rgb;
    vec3 blur = texture2D(tBlur, vUv).rgb;
    float dist = linDepth(texture2D(tDepth, pix).x);
    float ao = texture2D(tAO, vUv).r;
    sharp *= mix(vec3(1.0), vec3(0.42, 0.34, 0.33), min(0.8, ao * aoK));

    // depth of field around the focus plane, plus the miniature-look bands at the top and bottom
    float coc = smoothstep(focusBand, focusBand + focusRange, abs(dist - focusDist));
    coc = max(coc, smoothstep(0.76, 1.05, vUv.y) * bandK);
    coc = max(coc, smoothstep(0.17, -0.06, vUv.y) * 0.9 * bandK);
    coc = clamp(coc * dofK, 0.0, 1.0);
    // two strengths of blur, so it grows with distance from the band in focus instead of just fading in
    vec3 col = mix(sharp, blur, smoothstep(0.0, 0.5, coc));
    col = mix(col, texture2D(tWide, vUv).rgb, smoothstep(0.35, 1.0, coc));

    col += texture2D(tBloom, vUv).rgb * bloomK;

    // slanting light shafts from the upper left
    vec2 sp = vec2(vUv.x * aspect, vUv.y);
    float bands = sin(dot(sp, vec2(7.0, 4.2)) + sin(dot(sp, vec2(2.3, 1.1)) + time * 0.15) * 2.2);
    float shaft = pow(max(0.0, bands), 6.0) * smoothstep(0.25, 1.0, vUv.y) * smoothstep(1.0, 0.1, vUv.x);
    col += shaftColor * shaft * 0.12;

    // filmic shoulder for the highlights (lamps and bloom roll off instead of clipping), then display gamma
    col *= gExposure;
    col = col / (1.0 + col * 0.2) * 1.1;
    col = pow(max(col, 0.0), vec3(1.0 / 2.2));
    // the diorama grade: contrast, rich colour, the region's tints in the shadows and the lights
    vec3 s = min(col, 1.0); // the curve turns back down past 1: a bright flame's red would sink below its green
    col = mix(col, s * s * (3.0 - 2.0 * s) + (col - s), 0.5);
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma), col, gSat);
    col *= mix(gLow, gHigh, smoothstep(0.1, 0.75, luma));
    col = max(col, 0.0);

    vec2 vc = (vUv - 0.5) * vec2(aspect * 0.7, 1.0);
    col *= 1.0 - gVignette * smoothstep(0.32, 0.95, length(vc));

    // a little noise against banding in the fog and sky
    col += (ign(ip + time * 60.0) - 0.5) * (1.5 / 255.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class Post {
  constructor(renderer) {
    this.renderer = renderer;
    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);

    this.blurMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BLUR, uniforms: { tSrc: { value: null }, dir: { value: new THREE.Vector2() } } });
    this.brightMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: BRIGHT, uniforms: { tSrc: { value: null }, threshold: { value: 0.9 } } });
    this.aoMat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: AO,
      uniforms: {
        tDepth: { value: null }, dres: { value: new THREE.Vector2() }, res: { value: new THREE.Vector2() },
        near: { value: 1 }, far: { value: 100 }, tanHalf: { value: 0.18 }, aspect: { value: 1 }, aoRadius: { value: 0.75 },
      },
    });
    this.aoBlurMat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: AO_BLUR, uniforms: { tSrc: { value: null }, edge: { value: 4 }, dir: { value: new THREE.Vector2() } } });
    this.finalMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FINAL,
      uniforms: {
        tScene: { value: null }, tDepth: { value: null }, tBlur: { value: null }, tWide: { value: null }, tBloom: { value: null },
        tAO: { value: null }, res: { value: new THREE.Vector2() }, ss: { value: 1 }, near: { value: 1 }, far: { value: 100 },
        focusDist: { value: 30 }, focusBand: { value: 8 }, focusRange: { value: 22 },
        aspect: { value: 1 }, time: { value: 0 }, bloomK: { value: 0.55 }, dofK: { value: 1 }, aoK: { value: 2.2 }, bandK: { value: 1 },
        shaftColor: { value: new THREE.Color("#ffd6a0") },
        gLow: { value: new THREE.Vector3(1, 1, 1) }, gHigh: { value: new THREE.Vector3(1, 1, 1) },
        gSat: { value: 1.2 }, gExposure: { value: 1 }, gVignette: { value: 0.4 },
      },
    });
    this.targets = null;
  }

  /** Take the region's grade (world/climate.js). */
  setLook(L) {
    const u = this.finalMat.uniforms;
    u.gLow.value.copy(L.low);
    u.gHigh.value.copy(L.high);
    u.gSat.value = L.sat;
    u.gExposure.value = L.exposure;
    u.gVignette.value = L.vignette;
    u.shaftColor.value.copy(L.sun).multiplyScalar(L.sunK / 3.7);
  }

  /** fw x fh: the render resolution in device pixels. */
  setSize(fw, fh) {
    if (this.targets) Object.values(this.targets).forEach((t) => t.dispose());
    const opts = (w, h, filter) => {
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, minFilter: filter, magFilter: filter, depthBuffer: false });
      return rt;
    };
    const scene = new THREE.WebGLRenderTarget(fw, fh, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, samples: 4 });
    scene.depthTexture = new THREE.DepthTexture(fw, fh);
    scene.depthTexture.type = THREE.UnsignedIntType;
    // blur and bloom at a quarter and an eighth of the size (in each direction: a half and a quarter)
    const bw = Math.max(1, Math.round(fw / 4)), bh = Math.max(1, Math.round(fh / 4));
    const hw = bw, hh = bh;
    const qw = Math.max(1, bw >> 1), qh = Math.max(1, bh >> 1);
    this.targets = {
      scene,
      halfA: opts(hw, hh, THREE.LinearFilter), halfB: opts(hw, hh, THREE.LinearFilter),
      qA: opts(qw, qh, THREE.LinearFilter), qB: opts(qw, qh, THREE.LinearFilter),
      wideA: opts(qw, qh, THREE.LinearFilter), wideB: opts(qw, qh, THREE.LinearFilter),
      aoA: opts(Math.max(1, fw >> 1), Math.max(1, fh >> 1), THREE.LinearFilter),
      aoB: opts(Math.max(1, fw >> 1), Math.max(1, fh >> 1), THREE.LinearFilter),
    };
    this.aoMat.uniforms.dres.value.set(fw, fh);
    this.aoMat.uniforms.res.value.set(this.targets.aoA.width, this.targets.aoA.height);
    this.iw = fw; this.ih = fh;
    this.finalMat.uniforms.res.value.set(fw, fh);
    this.finalMat.uniforms.ss.value = fh / 720;
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  blur(src, a, b, w, h, iterations) {
    let from = src;
    for (let k = 0; k < iterations; k++) {
      this.blurMat.uniforms.tSrc.value = from.texture;
      this.blurMat.uniforms.dir.value.set((1 + k) / w, 0);
      this.pass(this.blurMat, a);
      this.blurMat.uniforms.tSrc.value = a.texture;
      this.blurMat.uniforms.dir.value.set(0, (1 + k) / h);
      this.pass(this.blurMat, b);
      from = b;
    }
    return b;
  }

  render(scene, camera, { focusDist, time }) {
    const T = this.targets, r = this.renderer;
    r.setRenderTarget(T.scene);
    r.render(scene, camera);

    const blurred = this.blur(T.scene, T.halfA, T.halfB, T.halfA.width, T.halfA.height, 2);

    const wide = this.blur(blurred, T.wideA, T.wideB, T.wideA.width, T.wideA.height, 3);

    this.brightMat.uniforms.tSrc.value = T.scene.texture;
    this.pass(this.brightMat, T.qA);
    const bloom = this.blur(T.qA, T.qB, T.qA, T.qA.width, T.qA.height, 3);

    // occlusion at half size, smoothed across and down
    const a = this.aoMat.uniforms;
    a.tDepth.value = T.scene.depthTexture;
    a.near.value = camera.near;
    a.far.value = camera.far;
    a.tanHalf.value = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    a.aspect.value = this.iw / this.ih;
    this.pass(this.aoMat, T.aoA);
    this.aoBlurMat.uniforms.tSrc.value = T.aoA.texture;
    this.aoBlurMat.uniforms.dir.value.set(1 / T.aoA.width, 0);
    this.pass(this.aoBlurMat, T.aoB);
    this.aoBlurMat.uniforms.tSrc.value = T.aoB.texture;
    this.aoBlurMat.uniforms.dir.value.set(0, 1 / T.aoA.height);
    this.pass(this.aoBlurMat, T.aoA);

    const u = this.finalMat.uniforms;
    u.tAO.value = T.aoA.texture;
    u.tScene.value = T.scene.texture;
    u.tDepth.value = T.scene.depthTexture;
    u.tBlur.value = blurred.texture;
    u.tWide.value = wide.texture;
    u.tBloom.value = bloom.texture;
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.focusDist.value = focusDist;
    u.aspect.value = this.iw / this.ih;
    u.time.value = time;
    this.pass(this.finalMat, null);
  }
}
