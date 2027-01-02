// Ağaçlar, çalılar ve kayalar: dallar büyütülür, yapraklar resimli kartlardır; rüzgârda kıpırdar.
import { randomFrom } from '../random.js';
import { grade } from './grade.js';
import { dress } from './matter.js';
import { Body } from './space.js';
import { keep } from './store.js';

/** Rüzgâr: yere ve zamana göre değişen itiş. */
export const TOOLS_WIND = `uniform float time, wind; float gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float gn(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + 1.), f.x), f.y); }
  vec2 gust(vec3 p) { float g = gn(p.xz * .11 - vec2(time * .55, time * .2)), s = sin(time * 2.1 + p.x * .9 + p.z * 1.3) * .22 + sin(time * 4.7 + p.x * 2.7 - p.z * 2.1) * .1; return vec2(1., .35) * wind * (g * g * 1.1 + s * (.25 + g) * .8); }`;

/** Tür: boyu, gövdenin yüzeyi ve rengi, yaprak resmi ve rengi. */
const KINDS = {
  oak: { tall: 8, bark: 'bark', leaf: 'broad', green: ['#3f5524', '#71853c'] },
  birch: { tall: 9, bark: 'plaster', tint: '#d5cfc3', leaf: 'small', green: ['#5c7430', '#8c9c4e'] },
  pine: { tall: 11, bark: 'bark', tint: null, leaf: 'needle', green: ['#22351f', '#43583a'] },
  cypress: { tall: 9, bark: 'bark', leaf: 'needle', green: ['#27421f', '#456434'] },
  palm: { tall: 8, bark: 'bark', leaf: 'frond', green: ['#4f7327', '#8aa546'] },
  bush: { tall: 1.3, bark: 'bark', leaf: 'small', green: ['#40562b', '#6f8444'] },
  bare: { tall: 8, bark: 'bark', leaf: null },
};

class Mesher {
  constructor() { Object.assign(this, { at: [], face: [], index: [], uv: [] }); }

  /** Noktalardan geçen, kalınlığı değişen dal. */
  limb(points, radii, sides) {
    const first = this.at.length / 3, way = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), v = new THREE.Vector3();
    points.forEach((p, i) => {
      way.subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
      side.crossVectors(way, Math.abs(way.y) > 0.95 ? v.set(1, 0, 0) : v.set(0, 1, 0)).normalize();
      up.crossVectors(side, way);
      for (let j = 0; j < sides; j++) {
        const a = (j / sides) * 6.2831853, c = Math.cos(a), s = Math.sin(a);
        v.copy(side).multiplyScalar(c).addScaledVector(up, s);
        this.face.push(v.x, v.y, v.z);
        this.at.push(p.x + v.x * radii[i], p.y + v.y * radii[i], p.z + v.z * radii[i]);
        this.uv.push(0, 0);
        if (i) { const n = first + i * sides, k = (j + 1) % sides; this.index.push(n + j, n - sides + j, n + k, n + k, n - sides + j, n - sides + k); }
      }
    });
  }

  /** Ortasından asılı yaprak kartı; normali tacın dışına bakar ki ağaç tek gövde gibi aydınlansın. */
  card(at, right, up, out) {
    const n = this.at.length / 3;
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]]) {
      this.at.push(at.x + right.x * x + up.x * y, at.y + right.y * x + up.y * y, at.z + right.z * x + up.z * y);
      this.face.push(out.x, out.y, out.z);
      this.uv.push(x + 0.5, y);
    }
    this.index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
  }

  done() {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    shape.setAttribute('normal', new THREE.Float32BufferAttribute(this.face, 3));
    shape.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    shape.setIndex(this.index);
    return shape;
  }
}

const vec = (x, y, z) => new THREE.Vector3(x, y, z);

/** Bir ağacın iki örgüsü: odun ve yapraklar. `light`: uzaktakiler için az ve büyük kartlı hali. */
function grown(kind, seed, light) {
  const random = randomFrom(seed * 977 + 5), wood = new Mesher(), leaves = new Mesher(), { tall } = KINDS[kind], many = grade.plants * (light ? 0.28 : 1), large = light ? 1.8 : 1, sides = light ? 4 : 7;
  const loose = (amount) => (random() - 0.5) * 2 * amount, heart = vec(0, tall * (kind === 'bush' ? 0.3 : 0.62), 0);
  const tuft = (at, count, spread, size) => {
    for (let i = 0; i < count; i++) {
      const p = vec(at.x + loose(spread), at.y + loose(spread * 0.8), at.z + loose(spread)), out = p.clone().sub(heart).normalize(), right = vec(loose(1), loose(0.5), loose(1)).normalize(), up = out.clone().multiplyScalar(0.5).add(vec(loose(0.9), loose(0.6) + 0.15, loose(0.9))).normalize(), big = size * large * (0.75 + random() * 0.5);
      right.addScaledVector(up, -right.dot(up)).normalize();
      leaves.card(p, right.multiplyScalar(big), up.multiplyScalar(big), out.add(vec(loose(0.35), 0.25 + loose(0.3), loose(0.35))).normalize());
    }
  };
  const grow = (at, way, long, thick, depth, last) => {
    const points = [at.clone()], radii = [thick], p = at.clone(), d = way.clone(), parts = depth < 2 ? 5 : 3, thin = depth >= last ? 0.25 : 0.62;
    for (let i = 1; i <= parts; i++) {
      d.add(vec(loose(0.16), depth ? 0.07 : 0.02, loose(0.16))).normalize();
      p.addScaledVector(d, long / parts);
      points.push(p.clone());
      radii.push(thick * (1 - (1 - thin) * (i / parts)) * (depth === 0 && i === 1 ? 0.9 : 1));
    }
    if (!depth) radii[0] *= 1.55;
    if (!(light && depth > 2)) wood.limb(points, radii, Math.max(3, sides - depth));
    if (depth >= last) { if (KINDS[kind].leaf) tuft(p, Math.max(1, Math.round((kind === 'bush' ? 9 : 8) * many)), tall * (kind === 'bush' ? 0.16 : 0.075), tall * (kind === 'bush' ? 0.2 : 0.1)); return; }
    const count = depth === 0 ? 5 : 3, turn = random() * 6.28;
    for (let i = 0; i < count; i++) {
      const t = depth === 0 ? 0.5 + (0.5 * (i + 0.6)) / count : 0.45 + (0.55 * (i + 1)) / count, k = Math.min(parts, Math.max(1, Math.round(t * parts))), a = turn + (i / count) * 6.28 + loose(0.5), open = (kind === 'birch' ? 0.5 : 0.85) + loose(0.2);
      const next = vec(Math.cos(a) * Math.sin(open), Math.cos(open), Math.sin(a) * Math.sin(open)).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(vec(0, 1, 0), d));
      grow(points[k], next.normalize(), long * (depth === 0 ? 0.62 : 0.7) * (0.85 + random() * 0.3), radii[k] * 0.66, depth + 1, last);
    }
  };
  if (kind === 'oak' || kind === 'bare') grow(vec(0, -0.15, 0), vec(loose(0.06), 1, loose(0.06)), tall * 0.42, tall * 0.036, 0, 4);
  else if (kind === 'birch') grow(vec(0, -0.15, 0), vec(loose(0.05), 1, loose(0.05)), tall * 0.58, tall * 0.014, 0, 3);
  else if (kind === 'bush') for (let i = 0; i < 5; i++) grow(vec(loose(0.15), -0.05, loose(0.15)), vec(loose(0.8), 1, loose(0.8)).normalize(), tall * 0.4, 0.02, 1, 2);
  else if (kind === 'palm') {
    const points = Array.from({ length: 12 }, (_, i) => vec((i / 11) ** 2 * tall * 0.16, (i / 11) * tall * 0.88 - 0.1, 0)), top = points.at(-1);
    wood.limb(points, points.map((_, i) => 0.17 - 0.006 * i + (i % 2 ? 0.012 : 0)), 9);
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4, rise = 0.9 - (i / 18) * 1.5, out = vec(Math.cos(a), 0, Math.sin(a)), side = vec(-out.z, 0, out.x);
      let p = top.clone(), d = out.clone().multiplyScalar(Math.cos(rise)).setY(Math.sin(rise));
      for (let k = 0; k < 6; k++) { const q = p.clone().addScaledVector(d, 0.5), n = leaves.at.length / 3; for (const [o, v] of [[p, k / 6], [q, (k + 1) / 6]]) for (const s of [-1, 1]) { leaves.at.push(o.x + side.x * s * 0.42, o.y - 0.1, o.z + side.z * s * 0.42); leaves.face.push(out.x * 0.3, 0.95, out.z * 0.3); leaves.uv.push(s / 2 + 0.5, v); } leaves.index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); p = q; d.y -= 0.24; d.normalize(); }
    }
  } else {
    const thin = kind === 'cypress', levels = Math.round((thin ? 30 : 22) * (light ? 0.6 : 1));
    wood.limb([vec(0, -0.15, 0), vec(0, tall * 0.3, 0), vec(0, tall * 0.96, 0)], [tall * 0.024, tall * 0.018, 0.015], sides);
    for (let i = 0; i < levels; i++) {
      const t = i / levels, y = tall * (thin ? 0.08 + 0.9 * t : 0.14 + 0.84 * t), wide = thin ? tall * 0.1 * Math.sin(Math.min(1, t * 2 + 0.25) * 1.57) * (1 - t ** 3) + 0.1 : tall * 0.25 * (1 - t) ** 0.85 + 0.15, count = Math.max(4, Math.round((thin ? 9 : 11) * (1 - t * 0.5) * Math.sqrt(many)));
      for (let k = 0; k < count; k++) {
        const a = k * (6.28 / count) + i * 1.7 + loose(0.25), out = vec(Math.cos(a), 0, Math.sin(a)), long = wide * (0.8 + random() * 0.35), up = thin ? vec(out.x * 0.5, 1, out.z * 0.5).normalize().multiplyScalar(long * 1.5) : out.clone().setY(-0.28 + 0.5 * t + loose(0.1)).multiplyScalar(long), right = vec(-out.z, loose(0.35), out.x).multiplyScalar(Math.min(1.25, long * 0.8) * (light ? 1.2 : 1));
        leaves.card(vec(out.x * 0.04, y, out.z * 0.04), right, up, out.clone().setY(0.55).normalize());
        if (!thin && !light) leaves.card(vec(out.x * long * 0.25, y + 0.04, out.z * long * 0.25), vec(loose(0.2), 0.55, loose(0.2)).multiplyScalar(0.8), up.clone().multiplyScalar(0.7), out.clone().setY(0.35).normalize());
      }
    }
  }
  return { wood: wood.done(), leaves: leaves.done(), dispose() { this.wood.dispose(); this.leaves.dispose(); } };
}

/** Yaprak kartının resmi. */
function foliage(name, [dark, light]) {
  const side = 256, canvas = new OffscreenCanvas(side, side), c = canvas.getContext('2d'), random = randomFrom(name.length * 31 + 7), a = new THREE.Color(dark), b = new THREE.Color(light);
  const tone = (t) => `#${a.clone().lerp(b, t).getHexString()}`;
  const leaf = (x, y, turn, long, wide) => {
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.fillStyle = tone(random());
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(wide, -long * 0.45, 0, -long);
    c.quadraticCurveTo(-wide, -long * 0.45, 0, 0);
    c.fill();
    c.strokeStyle = tone(1);
    c.globalAlpha = 0.5;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(0, -long * 0.85);
    c.stroke();
    c.restore();
  };
  if (name === 'needle') {
    c.strokeStyle = '#4a3a28';
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(side / 2, side);
    c.lineTo(side / 2, 10);
    c.stroke();
    for (let t = 0; t < 1; t += 0.075) for (const s of [-1, 1]) { c.strokeStyle = tone(random() * 0.5); c.lineWidth = 2.4; const y = side * (0.99 - t * 0.93), long = side * 0.47 * (1 - t * 0.72) * (0.75 + random() * 0.3); c.beginPath(); c.moveTo(side / 2, y); c.quadraticCurveTo(side / 2 + s * long * 0.5, y - 5, side / 2 + s * long, y + 14 * random() - 24); c.stroke(); for (let k = 0.1; k < 1.02; k += 0.07) { c.strokeStyle = tone(random()); c.lineWidth = 1.9; c.beginPath(); c.moveTo(side / 2 + s * long * k, y - 12 * k); c.lineTo(side / 2 + s * (long * k + 9), y - 12 * k - 13); c.moveTo(side / 2 + s * long * k, y - 12 * k); c.lineTo(side / 2 + s * (long * k + 11), y - 12 * k + 7); c.stroke(); } }
  } else if (name === 'frond') {
    for (let t = 0; t < 1; t += 0.03) for (const s of [-1, 1]) { c.strokeStyle = tone(random()); c.lineWidth = 3.4; const y = side * (1 - t), long = side * 0.48 * Math.sin(0.35 + t * 2.6); c.beginPath(); c.moveTo(side / 2, y); c.quadraticCurveTo(side / 2 + s * long * 0.6, y - 6, side / 2 + s * long, y - 26); c.stroke(); }
    c.fillStyle = tone(1);
    c.fillRect(side / 2 - 2.5, 0, 5, side);
  } else {
    const small = name === 'small', count = small ? 46 : 30;
    c.strokeStyle = '#4a3a26';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(side / 2, side);
    c.quadraticCurveTo(side * 0.46, side * 0.5, side / 2, side * 0.12);
    c.stroke();
    for (let i = 0; i < count; i++) { const t = i / count, y = side * (0.97 - t * 0.84), x = side / 2 + (random() - 0.5) * side * 0.62 * Math.sin(0.5 + t * 2.3); leaf(x, y, (x - side / 2) / 62 + (random() - 0.5) * 1.3, small ? 44 : 64, small ? 19 : 27); }
  }
  const map = new THREE.CanvasTexture(canvas);
  Object.assign(map, { colorSpace: THREE.SRGBColorSpace, premultiplyAlpha: true, anisotropy: 4 });
  return map;
}

/** Yaprakların malzemesi: kenarları yumuşak kesilir, arkadan vuran güneşi geçirir. */
function leafy(kind, own, tint, snowy = false) {
  const { leaf, green } = KINDS[kind], material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.72, alphaTest: 0.42, alphaToCoverage: true, color: tint ?? '#ffffff' });
  material.userData = { solid: 1, casts: true, takes: true, fill: () => { material.map ??= keep(`leaf/${leaf}/${green}`, () => foliage(leaf, green)); } };
  material.customProgramCacheKey = () => `leaf${snowy}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.vertexShader = shader.vertexShader.replace('void main() {', `${TOOLS_WIND} void main() {`).replace('#include <project_vertex>', `vec4 mvPosition = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        mvPosition = instanceMatrix * mvPosition;
      #endif
      vec4 inWorld = modelMatrix * mvPosition; float bend = clamp(transformed.y * .02, 0., .3) + uv.y * .05; inWorld.xz += gust(inWorld.xyz) * bend; mvPosition = viewMatrix * inWorld; gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 sunny; void main() {')
      .replace('#include <map_fragment>', 'vec4 s = texture2D(map, vMapUv); vec2 far = fwidth(vMapUv * 256.); s.rgb /= max(s.a, .01); s.a *= 1. + max(0., log2(max(far.x, far.y))) * .3; diffuseColor *= s;' + (snowy ? ' diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .85, .92), smoothstep(.0, .6, normalize(vNormal * mat3(viewMatrix)).y + (s.g - .2) * .8) * .9);' : ''))
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * (reflectedLight.directDiffuse * 1.1) * pow(max(0., dot(normalize(-vViewPosition), sunny)), 2.);\n#include <opaque_fragment>');
  };
  return material;
}

const woody = (kind) => dress(KINDS[kind].bark, { tint: KINDS[kind].tint ?? null });
const windy = () => ({ time: { value: 0 }, wind: { value: 1 }, sunny: { value: new THREE.Vector3() } });
const blow = (own, { wind, pen }, eye, time) => {
  own.time.value = time;
  own.wind.value = wind;
  own.sunny.value.copy(pen.kept.get('heaven').way).transformDirection(eye.matrixWorldInverse);
};

/** Tek ağaç ya da çalı. `tall` metre, `tint` yaprakların rengine karışır (sonbahar: '#e08a3c'). */
export class Tree extends Body {
  constructor(kind = 'oak', { tall, seed = 1, tint = null, ...more } = {}) {
    if (!KINDS[kind]) throw new Error(`Tree: there is no "${kind}"; use ${Object.keys(KINDS).join(', ')}`);
    super({ ...more });
    Object.assign(this, { kind, tall: tall ?? KINDS[kind].tall, seed });
    this.r = this.tall / 2;
    this.own = windy();
    this.raise = () => {
      const { wood, leaves } = grown(kind, seed, false);
      this.part(wood, woody(kind), false);
      if (KINDS[kind].leaf) this.part(leaves, leafy(kind, this.own, tint), false);
    };
    this.foot = [0.15, 0.15];
  }

  settle() {
    super.settle();
    this.object.scale.multiplyScalar(this.tall / KINDS[this.kind].tall);
  }

  refresh() {
    super.refresh();
    const { space } = this;
    for (const { material } of this.parts) material.userData.fill?.();
    if (space?.pen) blow(this.own, space, space.eye, space.time);
  }

  centre() { return super.centre().add(new THREE.Vector3(0, this.tall / 2, 0)); }
}

/** Orman: açıklığın çevresine serpilen yüzlerce ağaç. */
export class Woods {
  constructor(land, { thick, kind, seed, snowy }) {
    const kinds = kind === 'mixed' ? snowy ? ['bare', 'pine', 'pine'] : ['oak', 'birch', 'pine', 'bush'] : [kind, 'bush'];
    for (const one of kinds) if (!KINDS[one]) throw new Error(`World: there are no trees "${one}"; use mixed, ${Object.keys(KINDS).join(', ')}`);
    const random = randomFrom(seed * 131 + 3), total = Math.round(420 * Math.min(1, thick) * (0.4 + 0.6 * grade.plants)), seats = new Map(), matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    this.object = new THREE.Group();
    this.own = windy();
    this.seats = [];
    for (let i = 0, tries = 0; i < total && tries < total * 12; tries++) {
      const r = 11 + 165 * random() ** 1.5, a = random() * 6.2831853, x = Math.cos(a) * r, z = Math.sin(a) * r, y = land.height(x, z);
      // Kameranın durduğu yan ile yol ve kıyı boş kalır.
      if ((z > 0 && Math.abs(x) < 7 + z * 0.35 && r < 60) || land.coast(x, z) < 16 || (land.road && Math.abs((land.road.along === 'x' ? z : x) - land.road.at) < land.road.wide / 2 + 2.5)) continue;
      const which = random() < 0.22 ? kinds.at(-1) : kinds[Math.floor(random() * (kinds.length - 1))], far = r > 48, variant = Math.floor(random() * 3), key = `${which}/${variant}/${far}`, size = 0.72 + random() * 0.6;
      turn.setFromAxisAngle(up, random() * 6.28);
      if (!seats.has(key)) seats.set(key, []);
      seats.get(key).push({ matrix: matrix.compose(new THREE.Vector3(x, y, z), turn, new THREE.Vector3(size, size * (0.9 + random() * 0.25), size)).clone(), x, z, tone: 0.72 + random() * 0.5 });
      i += 1;
    }
    for (const [key, list] of seats) {
      const [which, variant, far] = key.split('/'), made = grown(which, Number(variant) + seed * 3, far === 'true');
      for (const [shape, material] of [[made.wood, woody(which)], ...(KINDS[which].leaf ? [[made.leaves, leafy(which, this.own, null, snowy)]] : [])]) {
        const mesh = new THREE.InstancedMesh(shape, material, list.length);
        list.forEach(({ matrix: at, tone }, i) => { mesh.setMatrixAt(i, at); mesh.setColorAt(i, new THREE.Color(tone, tone, tone * 0.94)); });
        mesh.castShadow = far !== 'true' || grade.level > 1;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        this.object.add(mesh);
        this.seats.push({ mesh, list });
      }
    }
  }

  /** Sonradan konan evin yerindeki ağaçlar kalkar. */
  refresh(world, eye, time, feet) {
    blow(this.own, world, eye, time);
    const key = feet.map((one) => one.map((n) => n.toFixed(0))).join(';'), none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const { mesh, list } of this.seats) {
      mesh.material.userData.fill?.();
      if (key === this.key) continue;
      list.forEach(({ matrix, x, z }, i) => mesh.setMatrixAt(i, feet.some(([fx, fz, w, d]) => Math.hypot(x - fx, z - fz) < Math.hypot(w, d) + 2) ? none : matrix));
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.key = key;
  }
}

/** Kaya: her `seed` başka bir biçimdir. */
export class Rock extends Body {
  constructor({ size = 1, seed = 1, matter = 'rock', tint = null, flat = 0.75, ...more } = {}) {
    super({ r: size / 2, ...more });
    this.foot = [size * 0.3, size * 0.3];
    this.raise = () => this.carve(size, seed, matter, tint, flat);
  }

  carve(size, seed, matter, tint, flat) {
    const shape = new THREE.IcosahedronGeometry(1, grade.level ? 20 : 8), at = shape.getAttribute('position'), random = randomFrom(seed * 53 + 1), v = new THREE.Vector3();
    const cuts = Array.from({ length: 13 }, () => [new THREE.Vector3(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), 0.62 + random() * 0.3]), rough = Array.from({ length: 5 }, () => [random() * 4 + 3, random() * 4 + 3, random() * 4 + 3, random() * 6]);
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i);
      let far = 1;
      for (const [way, cut] of cuts) { const d = v.dot(way); if (d > 0) far = Math.min(far, cut / d); }
      for (const [a, b, c, d] of rough) far += Math.sin(v.x * a + d) * Math.sin(v.y * b + d * 2) * Math.sin(v.z * c + d * 3) * 0.022;
      v.multiplyScalar(far * (size / 2));
      at.setXYZ(i, v.x, v.y * flat, v.z);
    }
    shape.computeVertexNormals();
    this.part(shape, dress(matter, { tint, size: Math.min(1, 0.25 + size * 0.15) }), false);
  }
}
