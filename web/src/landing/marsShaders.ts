// Procedural Mars, no image files. The surface is a function of the point on the unit sphere:
// height (dichotomy, Tharsis volcanoes, Valles Marineris, impact basins, four crater layers,
// polar caps) and albedo (bright dust, dark regions, ice). It is baked once into two textures
// (albedo, and normals from the height) laid out like THREE.SphereGeometry's UVs, then the
// planet shader only samples them and lights them, so scrolling stays cheap.

// 3D simplex noise: Ashima Arts and Stefan Gustavson (MIT). Hashes: Dave Hoskins (MIT).
const NOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float fbm(vec3 p, int octaves) {
  float sum = 0.0, amp = 0.5;
  for (int i = 0; i < 8; i++) {
    if (i >= octaves) break;
    sum += amp * snoise(p);
    p = p * 2.03 + vec3(1.7, 9.2, 3.1);
    amp *= 0.5;
  }
  return sum;
}
`

const SURFACE = /* glsl */ `
const float DEG = 0.017453292519943295;

// East longitude and latitude in degrees to a point on the unit sphere (east reads to the right).
vec3 dirLL(float lon, float lat) {
  lon *= DEG; lat *= DEG;
  return vec3(cos(lat) * cos(lon), sin(lat), -cos(lat) * sin(lon));
}

float blob(vec3 p, vec3 c, float r) {
  vec3 d = (p - c) / r;
  return exp(-dot(d, d));
}

struct Surf {
  float h;       // height, arbitrary units (slopes are what matter)
  float high;    // southern highlands vs northern plains
  float tharsis; // the volcanic bulge
  float volc;    // on a volcano
  float basin;   // inside an impact basin
  float canyon;  // inside a canyon
  float crat;    // inside a crater
  float rim;     // on a fresh crater rim
};

// One layer of craters: at most one per lattice cell, round, with a bowl, a raised rim, ejecta,
// and a central peak on the bigger ones. Older craters (rnd.z) are shallower and softer.
void craterLayer(vec3 p, float freq, float dens, inout Surf s, inout float h) {
  vec3 q = p * freq;
  vec3 ip = floor(q);
  vec3 fp = q - ip;
  for (int k = 0; k < 27; k++) {
    vec3 g = vec3(float(k % 3), float((k / 3) % 3), float(k / 9)) - 1.0;
    vec3 cell = ip + g;
    vec3 rnd = hash33(cell + 0.37 * freq);
    if (rnd.x > dens) continue;
    vec3 c = g + hash33(cell * 1.37 + 11.3);
    float r = mix(0.14, 0.46, rnd.y * rnd.y);
    float d = length(fp - c) / r;
    if (d > 2.4) continue;
    float fresh = (1.0 - rnd.z) * (1.0 - rnd.z);
    float bowl = d < 1.0 ? pow(d, mix(2.0, 5.0, r * 2.0)) - 1.0 : 0.0;
    float rimW = mix(0.32, 0.14, fresh);
    float rim = exp(-(d - 1.0) * (d - 1.0) / (rimW * rimW)) * mix(0.15, 0.4, fresh);
    float ejecta = d > 1.0 ? 0.1 * fresh * exp(-(d - 1.0) * 3.0) : 0.0;
    float peak = r > 0.34 ? 0.35 * fresh * exp(-d * d * 28.0) : 0.0;
    h += (bowl * mix(0.3, 0.8, fresh) + rim + ejecta + peak) * r / freq;
    s.crat = max(s.crat, (1.0 - smoothstep(0.6, 1.0, d)) * (0.35 + 0.65 * fresh));
    s.rim = max(s.rim, rim * fresh);
  }
}

// Shield volcano: broad cone, nested caldera, radial lava texture, optional basal cliff.
float volcano(vec3 p, vec3 c, float R, float H, float cal, float scarp, inout Surf s) {
  vec3 dv = p - c;
  float d = length(dv) / R;
  if (d > 1.8) return 0.0;
  float t = clamp(1.0 - d, 0.0, 1.0);
  float cone = H * (1.0 - pow(1.0 - t, 1.8));
  cone += scarp * H * 0.45 * (1.0 - smoothstep(0.92, 1.04, d));
  float caldera = -H * 0.28 * (1.0 - smoothstep(cal * 0.75, cal, d));
  caldera -= H * 0.18 * (1.0 - smoothstep(cal * 0.35, cal * 0.5, length(dv / R - vec3(cal * 0.35, 0.0, 0.0))));
  float lava = fbm(normalize(dv) * 7.0 + p * 30.0, 3) * 0.04 * H * t;
  s.volc = max(s.volc, 1.0 - smoothstep(0.7, 1.15, d));
  return cone + caldera + lava;
}

// Impact basin: deep smooth floor and a rough raised ring.
float basin(vec3 p, vec3 c, float R, float D, inout Surf s) {
  float d = length(p - c) / R;
  float floorH = -D * (1.0 - smoothstep(0.3, 1.0, d));
  float ring = D * 0.22 * exp(-pow((d - 1.06) / 0.16, 2.0)) * (0.55 + 0.6 * snoise(p * 22.0));
  s.basin = max(s.basin, 1.0 - smoothstep(0.7, 0.98, d));
  return floorH + ring;
}

// Angular distance (chord) from p to the great-circle arc a..b, and how far along it p sits.
float arcDist(vec3 p, vec3 a, vec3 b, out float along) {
  vec3 n = normalize(cross(a, b));
  float off = dot(p, n);
  vec3 q = normalize(p - n * off);
  float span = acos(clamp(dot(a, b), -1.0, 1.0));
  along = atan(dot(cross(a, q), n), dot(a, q)) / span;
  if (along >= 0.0 && along <= 1.0) return abs(off);
  along = clamp(along, 0.0, 1.0);
  return min(length(p - a), length(p - b));
}

// One chasma of the canyon system: flat floor, steep jagged walls, tapered ends.
float chasma(vec3 p, vec3 a, vec3 b, float w) {
  float along;
  float d = arcDist(p, a, b, along);
  float taper = smoothstep(0.0, 0.18, along) * smoothstep(1.0, 0.82, along);
  float ww = w * (0.3 + 0.7 * taper);
  return 1.0 - smoothstep(ww * 0.55, ww, d);
}

Surf surface(vec3 p) {
  Surf s = Surf(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  vec3 w = p + 0.16 * vec3(snoise(p * 1.3 + 3.1), snoise(p * 1.3 + 7.7), snoise(p * 1.3 + 1.9));
  float continental = fbm(w * 1.7, 6);

  // Old cratered highlands in the south, smooth plains in the north, on a tilted boundary.
  float dich = -p.y * 0.95 + dot(p, dirLL(150.0, 0.0)) * 0.25 + 0.2 + continental * 0.45;
  s.high = smoothstep(-0.08, 0.1, dich);
  s.tharsis = blob(p, dirLL(-108.0, 3.0), 0.5);
  float h = mix(-0.3, 0.25, s.high) + continental * 0.25 + s.tharsis * 0.5;
  h += blob(p, dirLL(147.0, 24.0), 0.2) * 0.18;

  h += volcano(p, dirLL(-133.8, 18.6), 0.1, 1.0, 0.16, 1.0, s);  // Olympus Mons
  h += volcano(p, dirLL(-120.5, -8.3), 0.065, 0.7, 0.26, 0.0, s); // Arsia
  h += volcano(p, dirLL(-112.9, 0.8), 0.055, 0.6, 0.22, 0.0, s);  // Pavonis
  h += volcano(p, dirLL(-104.5, 11.9), 0.058, 0.65, 0.2, 0.0, s); // Ascraeus
  h += volcano(p, dirLL(-110.6, 40.4), 0.2, 0.25, 0.08, 0.0, s);  // Alba
  h += volcano(p, dirLL(146.9, 24.8), 0.055, 0.45, 0.16, 0.0, s); // Elysium

  h += basin(p, dirLL(70.0, -42.0), 0.36, 1.0, s);  // Hellas
  h += basin(p, dirLL(-43.0, -50.0), 0.17, 0.7, s); // Argyre
  h += basin(p, dirLL(88.0, 13.0), 0.19, 0.45, s);  // Isidis

  // Valles Marineris: a few parallel chasmata, walls roughened by warping the lookup point.
  vec3 pc = normalize(p + 0.0045 * vec3(snoise(p * 70.0), snoise(p * 70.0 + 4.0), snoise(p * 70.0 + 8.0))
                        + 0.009 * vec3(snoise(p * 22.0 + 2.0), snoise(p * 22.0 + 6.0), snoise(p * 22.0 + 9.0)));
  float cny = chasma(pc, dirLL(-94.0, -7.5), dirLL(-56.0, -12.5), 0.028);         // Ius, Coprates
  cny = max(cny, chasma(pc, dirLL(-78.0, -3.5), dirLL(-64.0, -6.0), 0.045));       // Candor, Ophir, Melas
  cny = max(cny, chasma(pc, dirLL(-88.0, -2.5), dirLL(-77.0, -4.0), 0.018));       // Tithonium
  cny = max(cny, chasma(pc, dirLL(-60.0, -12.0), dirLL(-42.0, -9.0), 0.04) * 0.8); // Eos, Capri
  // Noctis Labyrinthus: a maze of troughs at the west end.
  float maze = smoothstep(0.8, 0.93, 1.0 - abs(snoise(p * 34.0))) * blob(p, dirLL(-101.0, -7.0), 0.075);
  cny = max(cny, maze * 0.28);
  // Chaos and outflow channels running north to Chryse.
  float chaos = blob(p, dirLL(-37.0, -6.0), 0.07) * (0.6 + 0.4 * step(0.15, snoise(p * 90.0)));
  float outflow = chasma(p, dirLL(-38.0, -4.0), dirLL(-44.0, 20.0), 0.07) * 0.35;
  outflow = max(outflow, chasma(p, dirLL(-33.0, -2.0), dirLL(-30.0, 18.0), 0.05) * 0.25);
  s.canyon = max(max(cny, outflow * 0.5), chaos * 0.6);
  float spurs = 0.25 * snoise(p * 140.0) * cny * (1.0 - cny);
  h -= cny * 0.9 + spurs + chaos * 0.35 + outflow * 0.2;

  // Craters: dense on the old highlands, sparse on plains, volcanoes and basin floors.
  float cm = mix(0.28, 1.0, s.high) * (1.0 - 0.85 * s.volc) * (1.0 - 0.55 * s.tharsis) * (1.0 - 0.7 * s.basin) * (1.0 - s.canyon);
  float ch = 0.0;
  craterLayer(p, 6.0, 0.18 * cm, s, ch);
  craterLayer(p, 13.0, 0.3 * cm, s, ch);
  craterLayer(p, 28.0, 0.34 * cm, s, ch);
  craterLayer(p, 60.0, 0.05 + 0.28 * cm, s, ch);

  // Polar layered caps sit slightly proud.
  float latD = asin(clamp(p.y, -1.0, 1.0)) / DEG;
  h += smoothstep(79.0, 86.0, latD) * 0.12;

  // Fine relief everywhere.
  h += fbm(p * 90.0, 3) * 0.012;

  s.h = h * 0.07 + ch * 0.75;
  return s;
}

vec3 albedoAt(vec3 p, Surf s) {
  float latD = asin(clamp(p.y, -1.0, 1.0)) / DEG;
  vec3 cDust = vec3(0.80, 0.44, 0.22);
  vec3 cOchre = vec3(0.68, 0.33, 0.16);
  vec3 cRust = vec3(0.52, 0.23, 0.12);
  vec3 cDark = vec3(0.30, 0.17, 0.11);

  vec3 w = p + 0.22 * vec3(snoise(p * 2.0 + 1.0), snoise(p * 2.0 + 5.0), snoise(p * 2.0 + 9.0));
  float n = fbm(w * 2.3, 6);
  float dark = n * 0.8 + exp(-pow((latD + 14.0) / 20.0, 2.0)) * 0.5 - 0.22;
  vec3 sy = p - dirLL(69.0, 9.0);
  dark += 0.85 * exp(-dot(sy * vec3(1.0, 0.5, 1.0), sy * vec3(1.0, 0.5, 1.0)) / 0.022); // Syrtis Major
  dark += 0.6 * blob(p, dirLL(-28.0, 46.0), 0.2);  // Acidalium
  dark += 0.35 * blob(p, dirLL(4.0, -4.0), 0.12);  // Meridiani
  dark += 0.3 * blob(p, dirLL(145.0, -22.0), 0.22); // Cimmerium
  dark -= 0.9 * s.tharsis + 0.55 * blob(p, dirLL(25.0, 20.0), 0.35) + 0.4 * blob(p, dirLL(-160.0, 10.0), 0.3);
  dark -= 0.9 * s.basin + 0.4 * s.volc;
  float dm = smoothstep(0.02, 0.42, dark);

  vec3 col = mix(cDust, cOchre, smoothstep(-0.45, 0.45, n + (1.0 - s.high) * 0.12));
  col = mix(col, cDark, dm * 0.82);
  col *= 0.86 + 0.28 * (0.5 + 0.5 * fbm(p * 26.0, 4));
  col *= 0.94 + 0.12 * (0.5 + 0.5 * snoise(p * 160.0));

  col = mix(col, mix(cRust, cDark, 0.45), s.canyon * 0.55);
  col = mix(col, col * 0.85, s.crat * 0.3);
  col = mix(col, min(col * 1.08, vec3(1.0)), s.rim * 0.3);

  // Polar caps: water ice with dark spiral troughs in the north, a small offset cap in the south.
  float tex = fbm(p * 9.0, 4);
  vec3 ice = vec3(0.93, 0.91, 0.88);
  float capN = smoothstep(80.0, 82.5, latD + tex * 3.5);
  float colat = acos(clamp(p.y, -1.0, 1.0));
  float spiral = sin(atan(p.z, p.x) * 2.0 + colat * 75.0 + tex * 3.0);
  float lanes = smoothstep(0.5, 0.95, spiral) * smoothstep(0.35, 0.05, colat);
  float frostN = smoothstep(72.0, 80.0, latD + tex * 4.0) * (0.5 + 0.5 * snoise(p * 34.0));
  col = mix(col, ice * 0.96, frostN * 0.3);
  col = mix(col, ice, capN * (1.0 - 0.5 * lanes));
  vec3 cS = dirLL(-45.0, -86.8);
  float capS = smoothstep(0.075, 0.05, length(p - cS) + tex * 0.02);
  float frostS = smoothstep(-74.0, -82.0, latD + tex * 4.0) * (0.5 + 0.5 * snoise(p * 30.0 + 3.0));
  col = mix(col, ice * 0.95, frostS * 0.28);
  col = mix(col, ice, capS);
  return col;
}
`

// Fullscreen pass that writes one texture of the bake: mode 0 albedo (sRGB), mode 1 normals.
export const bakeVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

export const bakeFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform int uMode;
uniform float uEps;
uniform float uEncode; // 1 when the normal target is 8-bit and needs n * 0.5 + 0.5
${NOISE}
${SURFACE}
// Same parameterisation as THREE.SphereGeometry, so the planet can use its own UVs.
vec3 spherePoint(vec2 uv) {
  float phi = uv.x * 6.283185307179586;
  float theta = (1.0 - uv.y) * 3.141592653589793;
  return vec3(-cos(phi) * sin(theta), cos(theta), sin(phi) * sin(theta));
}
void main() {
  vec3 p = spherePoint(vUv);
  if (uMode == 0) {
    Surf s = surface(p);
    gl_FragColor = vec4(pow(clamp(albedoAt(p, s), 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
  } else {
    vec3 t1 = normalize(cross(abs(p.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), p));
    vec3 t2 = cross(p, t1);
    float h0 = surface(p).h;
    float h1 = surface(normalize(p + t1 * uEps)).h;
    float h2 = surface(normalize(p + t2 * uEps)).h;
    vec3 grad = ((h1 - h0) * t1 + (h2 - h0) * t2) / uEps;
    vec3 n = normalize(p - grad);
    gl_FragColor = vec4(mix(n, n * 0.5 + 0.5, uEncode), 1.0);
  }
}
`

export const planetVertex = /* glsl */ `
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vPosV;
void main() {
  vUv = uv;
  vNormalV = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vPosV = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`

// Lit in view space: the sun is fixed relative to the camera and the planet turns under it.
export const planetFragment = /* glsl */ `
precision highp float;
uniform mat3 normalMatrix;
uniform sampler2D uAlbedo;
uniform sampler2D uNormal;
uniform float uEncode;
uniform vec3 uSun;
uniform float uExposure;
uniform vec3 uSky; // the page background, so the night side meets it rather than pure black
uniform float uOpacity;
varying vec2 vUv;
varying vec3 vNormalV;
varying vec3 vPosV;
void main() {
  vec3 albedo = pow(texture2D(uAlbedo, vUv).rgb, vec3(2.2));
  vec3 nObj = texture2D(uNormal, vUv).xyz;
  nObj = normalize(mix(nObj, nObj * 2.0 - 1.0, uEncode));
  vec3 n = normalize(normalMatrix * nObj);
  vec3 ng = normalize(vNormalV);
  vec3 v = normalize(-vPosV);
  vec3 l = normalize(uSun);

  float geo = dot(ng, l);
  // Dusty regolith: Lambert, with the bump lighting fading out right at the terminator.
  float diffuse = max(dot(n, l), 0.0) * smoothstep(-0.04, 0.1, geo);
  vec3 col = albedo * diffuse * uExposure;

  // Thin atmosphere: a pale haze that thickens toward the limb on the day side only.
  float mu = max(dot(ng, v), 0.0);
  float limb = pow(1.0 - mu, 4.0);
  float day = smoothstep(-0.1, 0.45, geo);
  vec3 haze = vec3(0.92, 0.78, 0.66);
  col = mix(col, haze * day * 0.9, limb * 0.5);

  col = col / (1.0 + col * 0.35); // gentle highlight roll-off
  col = max(mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.22), 0.0); // the roll-off greys; win back the rust
  vec3 outCol = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
  gl_FragColor = vec4(1.0 - (1.0 - outCol) * (1.0 - uSky), uOpacity);
}
`

export const starVertex = /* glsl */ `
attribute float aSize;
attribute float aBright;
uniform float uPixelRatio;
varying float vBright;
void main() {
  vBright = aBright;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPixelRatio;
}
`

export const starFragment = /* glsl */ `
precision highp float;
uniform float uOpacity;
varying float vBright;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.2, length(c));
  gl_FragColor = vec4(vec3(0.94, 0.94, 0.98), vBright * a * uOpacity);
}
`
