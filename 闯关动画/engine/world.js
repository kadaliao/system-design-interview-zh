// 闯关动画 · 世界：渲染器、后期（泛光 / 移轴景深 / 调色 / 颗粒）、天空、星空、云海、远景浮岛、灯光与镜头。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { W, H, OW, OH, PORTRAIT, rnd, noise1, clamp } from './util.js';

export const PAL = {
  cyan: 0x3ee8ff, indigo: 0x8b8dfc, pink: 0xff6ec7, amber: 0xffc04d, lime: 0x9dff6a, red: 0xff4d5e,
  white: 0xf4f1ff, ink: 0x1b1d3a, stone: 0x3a3560, grass: 0x2f6b5e, sand: 0xc9a27a, wood: 0x8a5a3c, steel: 0x9aa3c7,
};

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(OW, OH, false);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;
  const FOG = new THREE.Color(0x1a1840);
  scene.fog = new THREE.FogExp2(FOG, 0.0042);

  const camera = new THREE.PerspectiveCamera(32, OW / OH, 0.5, 2000);

  // ── 灯光：月光主光（投影）+ 天光 + 冷色轮廓光 + 暖色补光 ──
  const hemi = new THREE.HemisphereLight(0x7d86e0, 0x24123a, 0.85); scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xc9d0ff, 2.3); moon.position.set(-40, 70, 35);
  moon.castShadow = true; moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 220 });
  moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03; moon.shadow.radius = 4;
  scene.add(moon); scene.add(moon.target);
  const rim = new THREE.DirectionalLight(0x48e0ff, 1.1); rim.position.set(30, 20, -60); scene.add(rim);
  const warm = new THREE.PointLight(0xffa860, 30, 90, 1.6); warm.position.set(12, 14, 18); scene.add(warm);

  // ── 天空：竖直渐变 + 地平线暖光带 ──
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTop: { value: new THREE.Color(0x03051a) }, uMid: { value: new THREE.Color(0x121845) }, uHor: { value: new THREE.Color(0x3d2a6e) }, uGlow: { value: new THREE.Color(0xd2667a) }, uMood: { value: new THREE.Color(0x000000) }, uMoodA: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 vP; uniform vec3 uTop,uMid,uHor,uGlow,uMood; uniform float uMoodA;
      void main(){ float y=vP.y; vec3 c = mix(uHor, uMid, smoothstep(-0.05,0.25,y)); c = mix(c, uTop, smoothstep(0.25,0.85,y));
        c += uGlow * 0.55 * exp(-abs(y-0.0)*14.0) * (0.6+0.4*smoothstep(-1.,1.,vP.x));
        c = mix(c, c*0.45 + uMood*0.5, uMoodA);
        gl_FragColor = vec4(c,1.); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyMat); sky.renderOrder = -10; scene.add(sky);

  // ── 星空：确定性位置 + 闪烁 ──
  const NS = 1800, sp = new Float32Array(NS * 3), ss = new Float32Array(NS), sph = new Float32Array(NS);
  for (let i = 0; i < NS; i++) {
    const u = rnd(i * 3 + 1), v = rnd(i * 3 + 2) * 0.92 + 0.04, th = u * Math.PI * 2, y = v, r = Math.sqrt(1 - y * y);
    sp.set([Math.cos(th) * r * 850, y * 850 - 40, Math.sin(th) * r * 850], i * 3);
    ss[i] = 1 + Math.pow(rnd(i * 7 + 5), 6) * 5; sph[i] = rnd(i * 11) * 6.28;
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  sg.setAttribute('aS', new THREE.BufferAttribute(ss, 1)); sg.setAttribute('aP', new THREE.BufferAttribute(sph, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 } },
    vertexShader: 'attribute float aS; attribute float aP; uniform float uT; varying float vA; void main(){ vA = 0.55+0.45*sin(uT*1.7+aP*3.); gl_PointSize = aS; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying float vA; void main(){ float d=length(gl_PointCoord-0.5); float a=smoothstep(0.5,0.0,d); gl_FragColor=vec4(vec3(0.85,0.88,1.0)*1.4, a*vA); }',
  });
  scene.add(new THREE.Points(sg, starMat));

  // ── 云海：fbm 噪声，缓慢流动 ──
  const cloudMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, uniforms: { uT: { value: 0 }, uC1: { value: new THREE.Color(0x2b2a66) }, uC2: { value: new THREE.Color(0x8b6fb8) }, uGlow: { value: new THREE.Color(0xd2667a) } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `varying vec3 vW; uniform float uT; uniform vec3 uC1,uC2,uGlow;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.; for(int i=0;i<6;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
      void main(){ vec2 p = vW.xz*0.018 + vec2(uT*0.012, uT*0.004);
        float c = fbm(p + fbm(p*0.7 + uT*0.006)*1.3);
        float d = length(vW.xz); float edge = smoothstep(820., 300., d);
        vec3 col = mix(uC1, uC2, smoothstep(0.35, 0.85, c)); col += uGlow*0.25*smoothstep(0.6,0.95,c);
        gl_FragColor = vec4(col, smoothstep(0.28,0.62,c)*0.92*edge); }`,
  });
  const clouds = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800, 1, 1), cloudMat);
  clouds.rotation.x = -Math.PI / 2; clouds.position.y = -42; clouds.renderOrder = -5; scene.add(clouds);
  const clouds2 = clouds.clone(); clouds2.material = cloudMat.clone(); clouds2.material.uniforms.uT = { value: 0 };
  clouds2.position.y = -70; clouds2.scale.setScalar(1.3); scene.add(clouds2);

  // ── 后期 ──
  const rt = new THREE.WebGLRenderTarget(OW, OH, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, rt); composer.setPixelRatio(1); composer.setSize(OW, OH);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(OW, OH), 0.5, 0.5, 0.92); composer.addPass(bloom);
  const tiltShader = {
    uniforms: { tDiffuse: { value: null }, uDelta: { value: new THREE.Vector2() }, uFocus: { value: 0.5 }, uBand: { value: 0.16 }, uAmt: { value: 3.2 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uDelta; uniform float uFocus,uBand,uAmt; varying vec2 vUv;
      void main(){ float d = max(0., abs(vUv.y-uFocus)-uBand); float r = clamp(d*uAmt,0.,1.); vec4 c=vec4(0.); float tw=0.;
        for(int i=-7;i<=7;i++){ float fi=float(i); float w=exp(-fi*fi/24.); c+=texture2D(tDiffuse, vUv+uDelta*fi*r)*w; tw+=w; } gl_FragColor=c/tw; }`,
  };
  const tiltH = new ShaderPass(tiltShader), tiltV = new ShaderPass(tiltShader);
  tiltH.uniforms.uDelta.value.set(2.6 / OW, 0); tiltV.uniforms.uDelta.value.set(0, 2.6 / OH);
  composer.addPass(tiltH); composer.addPass(tiltV);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uFrame: { value: 0 }, uFade: { value: 1 }, uFlash: { value: new THREE.Vector4(1, 1, 1, 0) }, uVig: { value: 0.42 }, uSat: { value: 1.08 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uFrame,uFade,uVig,uSat; uniform vec4 uFlash; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
      void main(){ vec2 d = vUv-0.5; float r2 = dot(d,d);
        vec2 off = d*r2*0.010; vec3 c; c.r = texture2D(tDiffuse, vUv+off).r; c.g = texture2D(tDiffuse, vUv).g; c.b = texture2D(tDiffuse, vUv-off).b;
        float l = dot(c, vec3(0.299,0.587,0.114)); c = mix(vec3(l), c, uSat);
        c *= 1.0 - uVig*smoothstep(0.08, 0.62, r2*1.6);
        c += (h(vUv*vec2(${OW}.,${OH}.)+uFrame*1.37)-0.5)*0.016;
        c = mix(c, uFlash.rgb, uFlash.a);
        gl_FragColor = vec4(c*uFade, 1.); }`,
  });
  composer.addPass(grade);

  // ── 镜头：场景设定基础位姿，引擎叠加轻微的“手持”漂移 ──
  const camState = { pos: new THREE.Vector3(30, 22, 30), tgt: new THREE.Vector3(0, 2, 0), fov: 32, roll: 0, shake: 0, drift: 1 };
  const cam = {
    set(pos, tgt, fov = 32, roll = 0) { camState.pos.set(...pos); camState.tgt.set(...tgt); camState.fov = fov; camState.roll = roll; },
    /** 以 target 为中心的轨道位姿：az 方位角(度)、el 仰角(度)、dist 距离 */
    orbit(tgt, az, el, dist, fov = 32) {
      const a = az * Math.PI / 180, e = el * Math.PI / 180;
      camState.pos.set(tgt[0] + Math.sin(a) * Math.cos(e) * dist, tgt[1] + Math.sin(e) * dist, tgt[2] + Math.cos(a) * Math.cos(e) * dist);
      camState.tgt.set(...tgt); camState.fov = fov; camState.roll = 0;
    },
    shake(a) { camState.shake = a; },
    drift(a) { camState.drift = a; },
  };
  // 竖屏：横屏构图（设计画面）整幅放进竖屏里宽 view.w、中心 (view.cx, view.cy) 的矩形，上下露出更多天空与近景
  const view = { w: 1300, cx: 540, cy: 640 };
  const dofRaw = { focus: 0.5, band: 0.16, amt: 3.2 };
  const fx = {
    dof(focus = 0.5, band = 0.16, amt = 3.2) { dofRaw.focus = focus; dofRaw.band = band; dofRaw.amt = amt; },
    bloom(strength = 0.5, radius = 0.5, threshold = 0.92) { bloom.strength = strength; bloom.radius = radius; bloom.threshold = threshold; },
    flash(r, g, b, a) { grade.uniforms.uFlash.value.set(r, g, b, clamp(a)); },
    exposure(e = 1.05) { renderer.toneMappingExposure = e; },
    /** 情绪：给天空 / 雾加色（如 BOSS 战的暗红）。amt∈[0,1] */
    mood(color = 0x000000, amt = 0) {
      skyMat.uniforms.uMood.value.set(color); skyMat.uniforms.uMoodA.value = amt;
      scene.fog.color.copy(FOG).lerp(new THREE.Color(color), amt * 0.5);
      hemi.color.set(0x7d86e0).lerp(new THREE.Color(color), amt * 0.6);
    },
    reset() { this.dof(); this.bloom(); this.flash(1, 1, 1, 0); this.exposure(); this.mood(); grade.uniforms.uVig.value = 0.42; moon.intensity = 2.3; warm.intensity = 30; },
  };

  function render(frame, t, fade) {
    starMat.uniforms.uT.value = t; cloudMat.uniforms.uT.value = t; clouds2.material.uniforms.uT.value = t * 0.6 + 40;
    const dr = camState.drift, sh = camState.shake;
    const nx = noise1(t * 0.35, 1) * 0.35 * dr + noise1(t * 9, 4) * sh, ny = noise1(t * 0.3, 2) * 0.25 * dr + noise1(t * 9, 5) * sh, nz = noise1(t * 0.32, 3) * 0.3 * dr;
    camera.position.set(camState.pos.x + nx, camState.pos.y + ny, camState.pos.z + nz);
    camera.lookAt(camState.tgt);
    if (camState.roll) camera.rotateZ(camState.roll * Math.PI / 180);
    camera.fov = camState.fov; camera.updateProjectionMatrix();
    let { focus, band, amt } = dofRaw;
    if (PORTRAIT) {
      // 每像素对应的视线斜率按设计画面算（设计画面宽 view.w 像素 ↔ 横屏水平视场），再扩到整个竖屏
      const s = Math.tan(camState.fov * Math.PI / 360) * (W / H) / (view.w / 2), n = camera.near, hR = view.w * H / W;
      camera.projectionMatrix.makePerspective(-view.cx * s * n, (OW - view.cx) * s * n, view.cy * s * n, -(OH - view.cy) * s * n, n, camera.far);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      // 移轴景深：设计画面里的对焦带换算到竖屏 uv（uv.y 自下而上）
      focus = 1 - (view.cy + (0.5 - focus) * hR) / OH; band = band * hR / OH; amt = amt * OH / hR;
    }
    for (const p of [tiltH, tiltV]) { p.uniforms.uFocus.value = focus; p.uniforms.uBand.value = band; p.uniforms.uAmt.value = amt; }
    // 投影跟着镜头目标走，保证主体总在阴影范围内
    moon.target.position.copy(camState.tgt); moon.position.copy(camState.tgt).add(new THREE.Vector3(-40, 70, 35));
    grade.uniforms.uFrame.value = frame % 997; grade.uniforms.uFade.value = fade;
    composer.render();
  }
  return { THREE, renderer, scene, camera, cam, fx, render, view, lights: { hemi, moon, rim, warm }, PAL };
}
