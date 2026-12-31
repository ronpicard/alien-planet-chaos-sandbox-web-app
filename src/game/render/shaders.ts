const HEAD = `#version 300 es
precision highp float;
precision highp int;
`

/** Fullscreen triangle; vUv has its origin at the bottom left, like the framebuffer. */
export const FULL_VS = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`

/** Strong lights level off, so things beside a sun keep their colour. */
const SOFT = `
vec3 soft(vec3 l) { return l / (1. + .5 * max(l.r, max(l.g, l.b))); }`

const NOISE = `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = .5, s = 0.;
  mat2 m = mat2(.8, .6, -.6, .8);
  for (int i = 0; i < 6; i++) { s += a * vnoise(p); p = m * p * 2.03 + 17.; a *= .5; }
  return s;
}`

/** Painted once per resize: gradient, nebula, stars, ringed planet and moons. */
export const SKY_FS = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform vec2 uSize;
uniform float uGround;
${NOISE}
vec3 stars(vec2 q, float n, float dens) {
  vec2 g = q * n, i = floor(g), f = fract(g) - .5;
  float h = hash(i);
  if (h > dens) return vec3(0);
  vec2 off = (vec2(hash(i + 3.), hash(i + 7.)) - .5) * .7;
  float d = length(f - off);
  float s = pow(hash(i + 11.), 5.) * 1.5 + .25;
  vec3 c = mix(vec3(1., .75, .9), vec3(.7, .9, 1.), hash(i + 5.));
  return c * s * (smoothstep(.09, .0, d) + .25 * smoothstep(.3, .0, d) * step(.9, hash(i + 13.)));
}
void moon(inout vec3 col, vec2 q, vec2 c, float r, vec3 tint) {
  vec2 d = (q - c) / r;
  float l = dot(d, d);
  if (l > 1.1) return;
  vec3 n = vec3(d, sqrt(max(0., 1. - l)));
  float cr = fbm(d * 3.4 + c * 40.);
  float lit = smoothstep(-.05, .75, dot(n, normalize(vec3(-.6, -.55, .35))));
  vec3 s = tint * (.55 + .7 * cr) * lit + tint * .035;
  col = mix(col, s, smoothstep(1., .97, sqrt(l)));
}
void main() {
  vec2 uv = vec2(vUv.x, 1. - vUv.y);
  float A = uSize.x / uSize.y;
  vec2 q = vec2(uv.x * A, uv.y);
  float hz = uv.y / uGround;
  vec3 col = mix(vec3(.018, .016, .045), vec3(.055, .028, .125), smoothstep(0., .45, hz));
  col = mix(col, vec3(.235, .055, .235), smoothstep(.36, .8, hz));
  col = mix(col, vec3(.62, .19, .38), smoothstep(.66, 1.02, hz));
  col = mix(col, vec3(.86, .52, .36), smoothstep(.86, 1.1, hz) * .7);

  // Nebula, folded by its own noise
  vec2 w = vec2(fbm(q * 1.7 + 3.), fbm(q * 1.7 + 19.));
  float n = fbm(q * 2.1 + w * 2.2);
  float band = exp(-pow((q.y - .36 - (q.x / A - .5) * -.42) * 2.5, 2.));
  float neb = smoothstep(.42, .95, n + band * .3) * (.35 + band);
  vec3 nc = mix(vec3(.62, .07, .42), vec3(.10, .34, .52), smoothstep(.35, .7, w.x));
  nc = mix(nc, vec3(.55, .78, .22), smoothstep(.62, .82, w.y) * .45);
  col += nc * neb * .62 * smoothstep(1.02, .6, hz);
  float dust = smoothstep(.45, .75, fbm(q * 4.2 - w * 1.5 + 40.)) * band;
  col *= 1. - dust * .5;

  float sf = smoothstep(.95, .3, hz) * (1. - dust * .6);
  col += (stars(q, 26., .22) * 1.1 + stars(q + 9.1, 58., .24) * .75 + stars(q + 4.7, 110., .2) * .5) * sf;

  // The ringed giant
  float R = A > 1. ? .275 : .235 * min(1., A * 1.55);
  vec2 c = A > 1. ? vec2(A * .735, .37) : vec2(A * .70, .30);
  vec2 d = (q - c) / R;
  float l = length(d);
  vec3 L = normalize(vec3(-.72, -.42, .42));
  float ta = -.36;
  mat2 rot = mat2(cos(ta), sin(ta), -sin(ta), cos(ta));
  vec2 e = rot * d;
  vec2 rp = vec2(e.x, e.y / .235);
  float rr = length(rp);
  // Ring density
  float rn = .5 + .5 * sin(rr * 46.) * sin(rr * 17. + 1.);
  rn = mix(rn, vnoise(vec2(rr * 60., 3.)), .55);
  float ring = smoothstep(1.32, 1.38, rr) * smoothstep(2.32, 2.18, rr) * (.35 + .75 * rn);
  ring *= 1. - .85 * smoothstep(.025, .0, abs(rr - 1.86));
  // Planet's shadow falls across the far side of the rings.
  vec2 sd = normalize(vec2(rot * L.xy) * vec2(1., 1. / .235));
  float across = abs(rp.x * sd.y - rp.y * sd.x);
  float shade = dot(rp, sd) < 0. ? smoothstep(.92, 1.06, across) : 1.;
  vec3 rc = mix(vec3(1., .62, .80), vec3(.95, .90, .72), vnoise(vec2(rr * 9., 8.))) * (.12 + .56 * shade);
  float front = step(0., e.y);
  if (front < .5) col = mix(col, rc, ring * .82);
  col += vec3(.85, .25, .55) * .22 * exp(-max(0., l - 1.) * 4.2);
  if (l < 1.02) {
    vec3 nn = vec3(d, sqrt(max(0., 1. - min(1., l * l))));
    vec3 pn = vec3(rot * nn.xy, nn.z);
    float lat = asin(clamp(pn.y, -1., 1.)) * 1.0 + pn.z * .16;
    float lon = atan(pn.x, pn.z);
    vec2 f = vec2(lon * 2.2, lat * 7.);
    float tw = fbm(f * vec2(1.6, 1.1) + 5.);
    float b = fbm(vec2(lat * 9. + tw * 1.1, 2.) + vec2(0., lon * .12));
    vec3 pc = mix(vec3(.38, .07, .30), vec3(.98, .50, .55), smoothstep(.25, .7, b));
    pc = mix(pc, vec3(1., .85, .68), smoothstep(.56, .8, fbm(vec2(lat * 15. + tw * 1.6, 9.))));
    pc = mix(pc, vec3(.42, .16, .52), smoothstep(.5, .85, abs(lat)));
    // A storm
    vec2 st = vec2(lon + .55, (lat - .34) * 2.1);
    float sr = length(st);
    pc = mix(pc, mix(vec3(1., .93, .8), vec3(.8, .22, .30), smoothstep(.0, .26, sr + .06 * sin(atan(st.y, st.x) * 3. + sr * 30.))), smoothstep(.3, .2, sr));
    float lit = dot(nn, L);
    float day = smoothstep(-.12, .62, lit);
    float rs = smoothstep(.1, .0, abs(e.y - .03 - (1. - nn.z) * .20)) * .5;
    pc *= (.035 + 1.02 * day) * (1. - rs * day);
    float rim = pow(1. - nn.z, 3.2);
    pc += vec3(1., .42, .66) * rim * (.12 + .75 * day);
    col = mix(col, pc * .74, smoothstep(1.01, .992, l));
  }
  if (front > .5) col = mix(col, rc, ring * .86);

  moon(col, q, A > 1. ? vec2(A * .455, .155) : vec2(A * .24, .20), .036, vec3(.78, .86, .95));
  moon(col, q, A > 1. ? vec2(A * .30, .30) : vec2(A * .40, .115), .017, vec3(.78, .95, .52));
  col += (hash(gl_FragCoord.xy) - .5) / 255.;
  o = vec4(col * .92, 1.);
}`

/** Per-frame backdrop: sky, aurora, three ridges with fog between them, and the ground. */
export const BACK_FS = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uSky, uL1, uL2, uL3, uGroundT, uNoise, uLight;
uniform vec2 uSize, uPar;
uniform float uGround, uTop, uTime, uChaos, uFlash;
${SOFT}
void main() {
  vec2 uv = vec2(vUv.x, 1. - vUv.y);
  vec3 L = soft(texture(uLight, vUv).rgb);
  float A = uSize.x / uSize.y;
  vec3 col = texture(uSky, vUv + uPar * vec2(.0035, .002)).rgb;
  float hz = uv.y / uGround;
  float lum = dot(col, vec3(.3, .5, .2));
  // Twinkle only where the sky is already bright and small, by nudging with fast noise.
  float tw = texture(uNoise, uv * vec2(A, 1.) * 9. + uTime * .013).r;
  col *= 1. + smoothstep(.3, .9, lum) * (tw - .5) * .5 * step(hz, .7);

  // Aurora: two hanging curtains
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float x = uv.x * A * .55 + fi * .37;
    float sway = texture(uNoise, vec2(x * .32 + uTime * .006, uTime * .004 + fi * .4)).r;
    float base = .30 + fi * .11 + (sway - .5) * .34 + uv.x * -.06;
    float up = base - hz;
    float rays = texture(uNoise, vec2(x * 1.9 + sway * .7 + uTime * .010, .13 + fi * .3 + uTime * .003)).g;
    float body = smoothstep(.0, .02, up) * exp(-up * (6.5 + 4. * rays)) * smoothstep(.18, .75, rays);
    float side = smoothstep(0., .3, sin(uv.x * 3.1 + fi * 1.3 + uTime * .02) * .5 + .5);
    vec3 ac = mix(vec3(.62, 1., .22), vec3(.12, .82, .72), smoothstep(0., .12, up));
    ac = mix(ac, vec3(.85, .16, .72), smoothstep(.1, .34, up));
    col += ac * body * side * (.42 + .4 * uChaos);
  }
  // Anger tints the sky
  col = mix(col, col * vec3(1.55, .72, .78) + vec3(.05, .0, .012), uChaos * .55 * smoothstep(-.1, .9, hz));
  float mist = texture(uNoise, uv * vec2(A, 1.) * .6 + vec2(uTime * .004, 0.)).r;
  col += L * (.05 + .10 * mist) + uFlash * vec3(.30, .34, .55) * mist * mist;

  float t = (uv.y - uTop) / (1. - uTop);
  if (t > 0.) {
    vec3 hc = mix(vec3(.52, .16, .40), vec3(.66, .15, .22), uChaos);
    vec4 c;
    float f;
    c = texture(uL1, vec2(uv.x * .94 + .03 + uPar.x * .006, t + uPar.y * .003));
    col = col * (1. - c.a) + c.rgb + c.a * L * .16;
    f = texture(uNoise, vec2(uv.x * A * .5 - uTime * .006, uv.y * 1.6)).r;
    col = mix(col, hc + L * .22, clamp(smoothstep(.62, 1.02, hz) * (.18 + .62 * f), 0., .7));
    c = texture(uL2, vec2(uv.x * .94 + .03 + uPar.x * .014, t + uPar.y * .006));
    col = col * (1. - c.a) + c.rgb + c.a * L * .24;
    f = texture(uNoise, vec2(uv.x * A * .7 + uTime * .010 + .4, uv.y * 2.1 + .2)).g;
    col = mix(col, hc * .72 + L * .24, clamp(smoothstep(.74, 1.02, hz) * (.05 + .72 * f), 0., .6));
    c = texture(uL3, vec2(uv.x * .94 + .03 + uPar.x * .026, t + uPar.y * .010));
    col = col * (1. - c.a) + c.rgb + c.a * L * .20;
    f = texture(uNoise, vec2(uv.x * A * .9 + uTime * .017, uv.y * 2.6 + .6)).r;
    col = mix(col, hc * .40 + L * .30, clamp(smoothstep(.84, 1.0, hz) * f * .62, 0., .5));
    c = texture(uGroundT, vec2(uv.x, t));
    col = col * (1. - c.a) + c.rgb * (1. + L * .8) + c.a * L * .16;
  }
  o = vec4(col, 1.);
}`

export const SPRITE_VS = `${HEAD}
layout(location=0) in vec2 aPos;
layout(location=1) in vec4 aAxes;
layout(location=2) in vec4 aUv;
layout(location=3) in vec4 aTint;
layout(location=4) in vec4 aFx;
uniform vec4 uView;
out vec2 vUv;
out vec2 vScreen;
flat out vec4 vTint;
flat out vec4 vFx;
out vec2 vLocal;
flat out vec2 vHalf;
void main() {
  vec2 q = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID >> 1) * 2 - 1);
  vec2 p = aPos + aAxes.xy * q.x + aAxes.zw * q.y;
  vec2 c = p * uView.xy + uView.zw;
  gl_Position = vec4(c, 0., 1.);
  vScreen = c * .5 + .5;
  vUv = mix(aUv.xy, aUv.zw, q * .5 + .5);
  vTint = aTint;
  vFx = aFx;
  vLocal = q;
  vHalf = vec2(length(aAxes.xy), length(aAxes.zw));
}`

export const SPRITE_FS = `${HEAD}
in vec2 vUv;
in vec2 vScreen;
flat in vec4 vTint;
flat in vec4 vFx;
in vec2 vLocal;
flat in vec2 vHalf;
out vec4 o;
uniform sampler2D uAtlas, uLight, uNoise;
uniform vec3 uAmbient;
uniform float uRim;
${SOFT}
void main() {
  vec4 t = texture(uAtlas, vUv);
  if (vFx.z > 0.) {
    // Torn edges for rubble: eat into the rectangle by a noisy amount.
    vec2 e = (1. - abs(vLocal)) * vHalf;
    vec2 q = vLocal * vHalf;
    float n = texture(uNoise, q * .021 + vFx.w * 7.).r * 7. + texture(uNoise, q * .09 + vFx.w * 3.).g * 3.;
    float d = min(e.x, e.y) - n + 1.6;
    t *= smoothstep(-.5, .7, d);
    t.rgb *= mix(.42, 1., smoothstep(.6, 3.4, d));
  }
  float a = t.a * vTint.a;
  if (a < .002 && vFx.y < .5) discard;
  vec3 c = t.rgb * vTint.rgb;
  vec3 L = soft(texture(uLight, vScreen).rgb);
  vec3 lit = c * (uAmbient + L * 1.15);
  if (uRim > 0. && vFx.y < .5) {
    // Rim light: where the outline faces the nearest light, let it catch.
    vec2 g = vec2(
      dot(texture(uLight, vScreen + vec2(.02, 0.)).rgb - texture(uLight, vScreen - vec2(.02, 0.)).rgb, vec3(.33)),
      dot(texture(uLight, vScreen + vec2(0., .03)).rgb - texture(uLight, vScreen - vec2(0., .03)).rgb, vec3(.33)));
    float m = length(g);
    if (m > .02) {
      vec2 s = g / m * uRim;
      float edge = t.a * (1. - texture(uAtlas, vUv + dFdx(vUv) * s.x + dFdy(vUv) * s.y).a);
      lit += edge * L * min(1., m * 4.) * 1.1;
    }
  }
  vec3 col = mix(lit, c * max(1., vFx.x), min(1., vFx.x));
  o = vec4(col * vTint.a, a * (1. - vFx.y));
}`

/** Additive radial lights into a small buffer that everything else samples. */
export const LIGHT_VS = `${HEAD}
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aCol;
uniform vec4 uView;
out vec2 vQ;
flat out vec3 vCol;
void main() {
  vec2 q = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID >> 1) * 2 - 1);
  gl_Position = vec4((aPos.xy + q * aPos.z) * uView.xy + uView.zw, 0., 1.);
  vQ = q;
  vCol = aCol;
}`
export const LIGHT_FS = `${HEAD}
in vec2 vQ;
flat in vec3 vCol;
out vec4 o;
void main() {
  float d = dot(vQ, vQ);
  if (d > 1.) discard;
  float f = (1. - d);
  o = vec4(vCol * f * f * (.35 + .65 / (1. + d * 14.)), 1.);
}`

/** Screen-space bending: black holes (from the traced table) and shock ripples. */
export const LENS_FS = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uScene, uHits, uBend, uNoise;
uniform vec2 uSize;
uniform vec4 uHole[3];
uniform vec4 uHoleB[3];
uniform vec4 uRip[6];
uniform int uHoles, uRips;
uniform float uTime;
vec4 disc(vec2 p, float t) {
  float r = length(p);
  float m = smoothstep(2.75, 3.25, r) * (1. - smoothstep(5.2, 9., r));
  if (m <= .001) return vec4(0);
  float a = atan(p.y, p.x) / 6.2831853;
  // Inner orbits run faster (Kepler). Two overlapping phases keep the shear from winding up for ever.
  float om = 1.9 * pow(r, -1.5);
  float n = 0.;
  for (int i = 0; i < 2; i++) {
    float ph = fract(t * .16 + float(i) * .5);
    float w = 1. - abs(ph * 2. - 1.);
    float th = a - om * (ph * 6.25);
    float s = textureLod(uNoise, vec2(r * .23 + float(i) * .37, th * 2.), .5).r * .6 + textureLod(uNoise, vec2(r * .71, th * 5. + .3), .5).g * .5;
    n += w * s;
  }
  n = smoothstep(.22, .86, n);
  // Relativistic beaming for circular orbits seen by a distant viewer.
  float b = min(.62, sqrt(.5 / max(.2, r - 1.)));
  float D = sqrt(1. - b * b) / (1. + b * p.x / r * .97);
  float h = pow(3. / r, 1.6) * D * D * (.16 + 1.25 * n * n);
  float k = clamp(pow(3. / r, .9) * D * .72, 0., 1.25);
  vec3 c = mix(vec3(.75, .04, .38), vec3(1., .36, .22), smoothstep(.18, .5, k));
  c = mix(c, vec3(1., .80, .52), smoothstep(.48, .8, k));
  c = mix(c, vec3(1., .97, 1.), smoothstep(.8, 1.15, k));
  return vec4(c * min(h * 1.15, 2.2), clamp(m * (.3 + n * .9), 0., 1.)) * m;
}
void main() {
  vec2 f = vUv * uSize;
  vec2 off = vec2(0);
  float bright = 0.;
  for (int i = 0; i < uRips; i++) {
    vec4 r = uRip[i];
    vec2 d = f - r.xy;
    float l = length(d);
    float w = (l - r.z) / (10. + r.z * .16);
    float g = exp(-w * w) * r.w;
    off += d / max(l, 1.) * g * -w * 22.;
    bright += g * .10;
  }
  vec4 glow = vec4(0);
  float dark = 1.;
  for (int i = 0; i < uHoles; i++) {
    vec4 h = uHole[i];
    vec2 p = (f - h.xy) / h.z;
    float r = length(p);
    if (r > 20.) continue;
    float cs = cos(uHoleB[i].x), sn = sin(uHoleB[i].x);
    p = mat2(cs, -sn, sn, cs) * p;
    vec2 q = p / max(r, 1e-4) * (r / (r + 4.)) * .5 + .5;
    vec4 hit = textureLod(uHits, q, 0.);
    vec4 bn = textureLod(uBend, q, 0.);
    float fade = 1. - smoothstep(9., 19., r);
    vec2 b = mat2(cs, sn, -sn, cs) * bn.xy * h.z * fade * h.w;
    off += b;
    float esc = mix(1., smoothstep(.4, .6, bn.z), h.w);
    dark *= mix(1., esc, step(r, 14.));
    // Higher images are squeezed into less than a pixel; average them out instead of letting them sparkle.
    vec4 nb = abs(textureLod(uHits, q + 1. / 320., 0.) - hit);
    vec4 d2 = disc(hit.zw, uTime + uHoleB[i].y) / (1. + .8 * max(0., nb.z + nb.w - .7));
    vec4 d1 = disc(hit.xy, uTime + uHoleB[i].y) / (1. + .8 * max(0., nb.x + nb.y - .7));
    vec4 d = vec4(d1.rgb + d2.rgb * (1. - d1.a * .7), max(d1.a, d2.a)) * h.w;
    glow.rgb += d.rgb;
    glow.a = max(glow.a, d.a);
  }
  vec3 c = texture(uScene, (f + off) / uSize).rgb;
  c = c * dark * (1. - glow.a * .55) * (1. + bright) + glow.rgb;
  o = vec4(c, 1.);
}`

export const WATER_VS = `${HEAD}
layout(location=0) in vec2 aPos;
layout(location=1) in vec4 aInfo;
uniform vec4 uView;
out vec2 vScreen;
out vec2 vWorld;
out vec4 vInfo;
void main() {
  vec2 c = aPos * uView.xy + uView.zw;
  gl_Position = vec4(c, 0., 1.);
  vScreen = c * .5 + .5;
  vWorld = aPos;
  vInfo = aInfo;
}`
export const WATER_FS = `${HEAD}
in vec2 vScreen;
in vec2 vWorld;
in vec4 vInfo;
out vec4 o;
uniform sampler2D uScene, uLight, uNoise;
uniform float uTime, uPx;
${SOFT}
void main() {
  float d = vInfo.x;
  float foam = vInfo.z, ice = smoothstep(.15, .6, vInfo.w);
  float t = uTime * (1. - ice);
  float n1 = textureLod(uNoise, vWorld * vec2(.0022, .0034) + vec2(t * .035, -t * .012), 2.4).r;
  float n2 = textureLod(uNoise, vWorld * vec2(.0050, .0072) + vec2(-t * .045, t * .02), 2.4).g;
  vec2 bend = (vec2(n1, n2) - .5) * .020 * min(1., d * .05);
  vec3 back = texture(uScene, vScreen + bend).rgb;
  vec3 L = soft(texture(uLight, vScreen).rgb);
  vec3 absorb = exp(-d * vec3(.0150, .0046, .0032) - .08);
  vec3 body = mix(vec3(.03, .50, .60), vec3(.05, .13, .40), smoothstep(0., 250., d));
  vec3 col = back * absorb * vec3(.86, 1.02, 1.05) + body * (1. - absorb.r * .85) * (.60 + L * .9);
  // Shafts of light and caustic threads, strongest near the surface
  float ca = pow(max(0., 1. - abs(n1 + n2 - 1.) * 5.), 2.);
  float shaft = textureLod(uNoise, vec2((vWorld.x + vWorld.y * .35) * .004 + t * .012, .37), 2.).g;
  col += vec3(.30, .95, .88) * (ca * .30 * exp(-d * .016) + smoothstep(.5, .85, shaft) * .16 * exp(-d * .008)) * (1. - ice);
  // Backlit crest, then the surface line
  col += vec3(.25, .85, .85) * exp(-d * .050) * .34;
  float line = smoothstep(3.4, .4, d);
  float fm = foam * 1.15 - d * .017;
  float fn = textureLod(uNoise, vWorld * .012 + vec2(t * .06, 0.), 1.2).r * .62 + textureLod(uNoise, vWorld * .034 - vec2(t * .05, 0.), 1.2).g * .5;
  float froth = smoothstep(1. - fm, 1.5 - fm, fn + .12);
  col = mix(col, vec3(.86, .98, 1.) * (.94 + L * .4), clamp(max(line * (.55 + foam * .45), froth * .92), 0., 1.));
  vec3 frost = mix(vec3(.45, .78, .95), vec3(.93, .99, 1.), texture(uNoise, vWorld * .016).r) * (.7 + L * .6);
  float crack = smoothstep(.035, .0, abs(texture(uNoise, vWorld * .0065 + .3).g - .5));
  col = mix(col, frost + crack * .35, ice * .82);
  float a = smoothstep(0., 1.4 * uPx, d);
  o = vec4(col * a, a);
}`

export const FX_VS = `${HEAD}
uniform vec4 uView;
uniform vec3 uAt;
uniform float uExt;
out vec2 vQ;
void main() {
  vec2 q = vec2((gl_VertexID & 1) * 2 - 1, (gl_VertexID >> 1) * 2 - 1);
  vQ = q * uExt;
  gl_Position = vec4((uAt.xy + q * uAt.z * uExt) * uView.xy + uView.zw, 0., 1.);
}`
export const FX_FS = `${HEAD}
in vec2 vQ;
out vec4 o;
uniform sampler2D uNoise;
uniform float uTime, uGain, uSeed;
uniform int uKind;
void main() {
  float r = length(vQ);
  float a = atan(vQ.y, vQ.x) / 6.2831853;
  if (uKind == 0) {
    // A star: boiling surface, limb darkening, corona, loops of plasma.
    vec3 c = vec3(0);
    float al = 0.;
    float ray = textureLod(uNoise, vec2(a * 3. + uSeed, r * .12 - uTime * .09), .5).r * .65 + textureLod(uNoise, vec2(a * 7. - uSeed, r * .2 - uTime * .16), .5).g * .45;
    float out1 = max(0., r - .97);
    float cor = exp(-out1 * (2.6 + 2.6 * (1. - ray))) * (1. - smoothstep(2., 3.4, r));
    c += mix(vec3(1., .22, .05), vec3(1., .72, .32), exp(-out1 * 3.2)) * cor * (.28 + ray * .85) * step(.9, r);
    if (r < 1.03) {
      float z = sqrt(max(0., 1. - r * r));
      vec2 s = vQ / (1. + z) * .55;
      float g1 = texture(uNoise, s * 1.1 + vec2(uTime * .022, uSeed)).r;
      float g2 = texture(uNoise, s * 2.7 - vec2(uTime * .035, -uSeed) + g1 * .22).g;
      float g = g1 * .55 + g2 * .55;
      vec3 b = mix(vec3(1., .30, .05), vec3(1., .74, .24), smoothstep(.25, .55, g));
      b = mix(b, vec3(1., .97, .80), smoothstep(.5, .85, g));
      b *= .70 + .62 * z;
      float in1 = smoothstep(1.02, .975, r);
      c = mix(c, b, in1);
      al = in1;
    }
    o = vec4(c * uGain, al * uGain);
  } else {
    // White hole: the same thing run backwards, all light and nothing kept.
    float ray = textureLod(uNoise, vec2(a * 5., r * .16 - uTime * .55), .5).r * textureLod(uNoise, vec2(a * 11. + .4, r * .1 - uTime * .4), .5).g;
    float core = exp(-r * r * 2.2) * 2.6;
    float ring = exp(-pow((r - 1.) * 5., 2.)) * .8;
    float beam = exp(-r * 1.15) * smoothstep(.12, .5, ray) * 1.9;
    vec3 c = vec3(1., .96, 1.) * core + vec3(.75, .55, 1.) * ring + mix(vec3(.6, .5, 1.), vec3(1., .5, .85), ray) * beam;
    c *= 1. - smoothstep(2.6, 3.4, r);
    o = vec4(c * uGain, 0.);
  }
}`

/** The funnel: a turning cylinder of dust that narrows to the ground. */
export const TOR_VS = `${HEAD}
uniform vec4 uView;
uniform vec4 uAxis; // base xy, up xy
uniform vec4 uDim;  // length, width, phase, margin
out vec2 vQ;
out vec2 vScreen;
void main() {
  // A strip of 24 slices that follows the same snaking line as the debris.
  float k = float(gl_VertexID >> 1) / 24.;
  float side = float(gl_VertexID & 1) * 2. - 1.;
  float R = uDim.y * (.16 + .84 * pow(k, 1.5)) * uDim.w;
  float o = side * R + sin(k * 4. - uDim.z * .22) * 26. * k;
  vec2 p = uAxis.xy + uAxis.zw * k * uDim.x + vec2(-uAxis.w, uAxis.z) * o;
  vec2 c = p * uView.xy + uView.zw;
  gl_Position = vec4(c, 0., 1.);
  vQ = vec2(side * uDim.w, k);
  vScreen = c * .5 + .5;
}`
export const TOR_FS = `${HEAD}
in vec2 vQ;
in vec2 vScreen;
out vec4 o;
uniform sampler2D uNoise, uLight;
uniform vec4 uDim;
uniform float uGain, uFront;
${SOFT}
void main() {
  float x = vQ.x, k = vQ.y;
  float ax = abs(x);
  float th = asin(clamp(x, -1., 1.)) / 6.2831853;
  if (uFront < .5) th = .5 - th;
  float turn = uDim.z * (.052 - .018 * k);
  // Bands climb as they turn
  vec2 a = vec2(th + turn, k * 1.15 + th * .34 - uDim.z * .012);
  float n = textureLod(uNoise, a * vec2(1., .9), 1.5).r * .62 + textureLod(uNoise, a * vec2(2., 3.1) + .3, 1.).g * .5;
  float edge = 1. - smoothstep(.50 + .34 * n, .74 + .34 * n, ax);
  float body = smoothstep(.22, .78, n);
  float round = sqrt(max(0., 1. - min(1., ax * ax * .92)));
  vec3 L = soft(texture(uLight, vScreen).rgb);
  vec3 c = mix(vec3(.13, .07, .20), vec3(.86, .74, .95), body * (.35 + .65 * round));
  c = mix(c, vec3(.95, .62, .78), .25 * smoothstep(-.2, -1., x));
  c *= (.80 + L * .9);
  float al = edge * (uFront > .5 ? .18 + .62 * body * body : .55 + .4 * body);
  al *= smoothstep(0., .03, k) * (1. - smoothstep(.72, 1., k)) * uGain;
  o = vec4(c * al, al);
}`

export const DOWN_FS = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uPx;
uniform float uCut;
void main() {
  vec3 c = texture(uTex, vUv).rgb * 4.;
  c += texture(uTex, vUv + uPx * vec2(1, 1)).rgb + texture(uTex, vUv + uPx * vec2(-1, 1)).rgb;
  c += texture(uTex, vUv + uPx * vec2(1, -1)).rgb + texture(uTex, vUv + uPx * vec2(-1, -1)).rgb;
  c /= 8.;
  if (uCut > 0.) {
    float m = max(c.r, max(c.g, c.b));
    c *= smoothstep(uCut, uCut + .7, m);
    c = min(c, vec3(5.));
  }
  o = vec4(c, 1.);
}`
export const UP_FS = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uPx;
uniform float uGain;
void main() {
  vec3 c = texture(uTex, vUv + uPx * vec2(-2, 0)).rgb + texture(uTex, vUv + uPx * vec2(2, 0)).rgb;
  c += texture(uTex, vUv + uPx * vec2(0, -2)).rgb + texture(uTex, vUv + uPx * vec2(0, 2)).rgb;
  c += (texture(uTex, vUv + uPx * vec2(1, 1)).rgb + texture(uTex, vUv + uPx * vec2(-1, 1)).rgb) * 2.;
  c += (texture(uTex, vUv + uPx * vec2(1, -1)).rgb + texture(uTex, vUv + uPx * vec2(-1, -1)).rgb) * 2.;
  o = vec4(c / 12. * uGain, 1.);
}`

export const FINAL_FS = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uScene, uBloom;
uniform vec2 uGrav;
uniform vec3 uShake;
uniform float uTime, uFlash, uAberr;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 q = vUv - .5;
  vec2 at = q * uShake.z + .5 + uShake.xy;
  vec3 c;
  if (uAberr > .002) {
    vec2 s = q * uAberr * .012;
    c = vec3(texture(uScene, at + s).r, texture(uScene, at).g, texture(uScene, at - s).b);
  } else c = texture(uScene, at).rgb;
  c += texture(uBloom, at).rgb * .55;
  c *= 1. + uFlash * .35;
  // The wall that counts as down glows faintly when it is not the ground.
  float wall = max(uGrav.x * (vUv.x * 2. - 1.), max(0., -uGrav.y) * (vUv.y * 2. - 1.));
  c += vec3(.55, .9, .2) * smoothstep(.965, 1., wall) * .30;
  // Roll bright values off instead of clipping them.
  // Work on the largest channel so bright colours keep their hue, then let the very brightest drift to white.
  float m = max(c.r, max(c.g, c.b));
  if (m > .62) {
    float k = .62 + .38 * (1. - exp((.62 - m) / .55));
    c *= k / m;
    c = mix(c, vec3(k), smoothstep(1.2, 4., m) * .8);
  }
  c *= 1. - dot(q, q) * .42;
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.) - .5) * .014;
  o = vec4(c, 1.);
}`
