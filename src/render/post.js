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

const FINAL = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tScene, tDepth, tBlur, tBloom;
  uniform vec2 res;           // render resolution
  uniform float ss;           // ambient-occlusion reach scale (render height / 720)
  uniform float near, far, focusDist, focusBand, focusRange, aspect, time, bloomK, dofK, aoK;
  uniform vec3 shaftColor;

  float linDepth(float d) {
    float z = d * 2.0 - 1.0;
    return (2.0 * near * far) / (far + near - z * (far - near));
  }
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  // screen-space ambient occlusion: neighbours nearer to the camera than this pixel (within reach) shade
  // it. Creases, wall feet, tree bases and the ground under characters darken; the shade is tinted warm,
  // as if light bounced off the ground (a cheap stand-in for global illumination).
  float occlusion(vec2 pix, float d, float rot) {
    float occ = 0.0;
    float r = clamp(300.0 / d, 3.0, 16.0); // radius in pixels at 720p, smaller far away
    for (int k = 0; k < 12; k++) {
      float a = float(k) * 2.399 + rot;
      float rr = r * (0.35 + 0.65 * fract(float(k) * 0.618));
      vec2 o = vec2(cos(a), sin(a)) * rr * ss / res;
      float n = linDepth(texture2D(tDepth, pix + o).x);
      float dz = d - n;
      occ += smoothstep(0.04, 0.35, dz) * smoothstep(2.2, 0.8, dz);
    }
    return occ / 12.0;
  }

  void main() {
    vec2 ip = floor(vUv * res);
    vec2 pix = (ip + 0.5) / res;
    vec3 sharp = texture2D(tScene, pix).rgb;
    vec3 blur = texture2D(tBlur, vUv).rgb;
    float dist = linDepth(texture2D(tDepth, pix).x);
    float ao = dist < far * 0.98 ? occlusion(pix, dist, ign(ip) * 6.283) : 0.0;
    sharp *= mix(vec3(1.0), vec3(0.5, 0.42, 0.4), ao * aoK);

    // depth of field around the focus plane, plus the miniature-look bands at the top and bottom
    float coc = smoothstep(focusBand, focusBand + focusRange, abs(dist - focusDist));
    coc = max(coc, smoothstep(0.8, 1.02, vUv.y) * 0.8);
    coc = max(coc, smoothstep(0.14, -0.02, vUv.y) * 0.6);
    vec3 col = mix(sharp, blur, clamp(coc * dofK, 0.0, 1.0));

    col += texture2D(tBloom, vUv).rgb * bloomK;

    // slanting light shafts from the upper left
    vec2 sp = vec2(vUv.x * aspect, vUv.y);
    float bands = sin(dot(sp, vec2(7.0, 4.2)) + sin(dot(sp, vec2(2.3, 1.1)) + time * 0.15) * 2.2);
    float shaft = pow(max(0.0, bands), 6.0) * smoothstep(0.25, 1.0, vUv.y) * smoothstep(1.0, 0.1, vUv.x);
    col += shaftColor * shaft * 0.12;

    // filmic shoulder for the highlights (lamps and bloom roll off instead of clipping), then display gamma
    col *= 1.08;                                                    // exposure
    col = col / (1.0 + col * 0.22) * 1.12;
    col = pow(max(col, 0.0), vec3(1.0 / 2.2));
    // the diorama grade: gentle contrast, warm sunny mids and highlights, slightly cool shadows, rich colour
    col = col * col * (3.0 - 2.0 * col) * 0.4 + col * 0.6;     // partial S-curve: contrast
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(luma), col, 1.22);
    col *= mix(vec3(0.92, 0.95, 1.03), vec3(1.03, 1.0, 0.94), smoothstep(0.1, 0.75, luma));
    col = max(col - 0.012, 0.0) * 1.012;

    vec2 vc = (vUv - 0.5) * vec2(aspect * 0.7, 1.0);
    float vig = smoothstep(0.95, 0.3, length(vc));
    col *= mix(0.7, 1.0, vig);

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
    this.finalMat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FINAL,
      uniforms: {
        tScene: { value: null }, tDepth: { value: null }, tBlur: { value: null }, tBloom: { value: null },
        res: { value: new THREE.Vector2() }, ss: { value: 1 }, near: { value: 1 }, far: { value: 100 },
        focusDist: { value: 30 }, focusBand: { value: 8 }, focusRange: { value: 22 },
        aspect: { value: 1 }, time: { value: 0 }, bloomK: { value: 0.55 }, dofK: { value: 1 }, aoK: { value: 0.85 },
        shaftColor: { value: new THREE.Color("#ffd6a0") },
      },
    });
    this.targets = null;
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
    };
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

    this.brightMat.uniforms.tSrc.value = T.scene.texture;
    this.pass(this.brightMat, T.qA);
    const bloom = this.blur(T.qA, T.qB, T.qA, T.qA.width, T.qA.height, 3);

    const u = this.finalMat.uniforms;
    u.tScene.value = T.scene.texture;
    u.tDepth.value = T.scene.depthTexture;
    u.tBlur.value = blurred.texture;
    u.tBloom.value = bloom.texture;
    u.near.value = camera.near;
    u.far.value = camera.far;
    u.focusDist.value = focusDist;
    u.aspect.value = this.iw / this.ih;
    u.time.value = time;
    this.pass(this.finalMat, null);
  }
}
