import * as THREE from 'three';

/**
 * Custom GLSL Linear Gas Ribbon Flame Shader.
 *
 * Honors McLean's Hearth AF-05 rules:
 * 1. Continuous non-looping domain-warped FBM noise driven by monotonic time.
 * 2. Brand flame palette: Tyrian (#8E2F35) -> Terracotta (#B25B3A) ->
 *    Hearthgold (#E0A73F) -> Ember Core (#F7E7BC), plus a crisp blue gas
 *    ribbon ignition base characteristic of Travis direct-vent burners.
 * 3. Runs cleanly in WebGL2 on iPhone Safari and desktop GPUs.
 */
const FLAME_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLAME_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uIntensity;
  uniform float uSpanMeters;
  uniform float uReducedMotion;
  uniform vec3 uUnderlightColor;
  uniform float uUnderlightStrength;

  varying vec2 vUv;

  // Hash + smooth 2D value noise (zero texture lookups, never loops)
  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      value += amp * noise(p);
      p = rot * p * 2.04 + vec2(13.7, 7.3);
      amp *= 0.5;
    }
    return value;
  }

  void main() {
    if (uIntensity <= 0.005) discard;

    float speed = mix(1.0, 0.22, uReducedMotion);
    float t = uTime * speed;

    // Horizontal ribbon mask: taper smoothly near ends of linear burner
    float edgeMask = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);

    // Scale noise horizontally to real physical span so wider 72"/84" units
    // gain more individual gas flame tongues rather than stretched flames.
    float freqX = max(3.2, uSpanMeters * 5.2);
    vec2 p = vec2(vUv.x * freqX, vUv.y * 2.4);

    // Domain warp for organic buoyant draft
    float warp1 = fbm(vec2(p.x * 0.85, p.y * 0.9 - t * 1.15));
    float warp2 = fbm(vec2(p.x * 1.65 + warp1 * 1.4, p.y * 1.8 - t * 2.05));

    // Subtle horizontal sway that varies along the ribbon
    float sway = (warp1 - 0.5) * 0.28 * pow(vUv.y, 1.1);
    float tongue = fbm(vec2((vUv.x + sway) * freqX * 1.35, vUv.y * 2.2 - t * 2.45));

    // Shape height envelope: tall dancing ribbons along burner bar
    float flameHeight = (0.48 + 0.42 * tongue + 0.16 * warp2) * mix(0.65, 1.0, uIntensity);
    float verticalMask = smoothstep(flameHeight, 0.04, vUv.y);
    float baseFade = smoothstep(0.0, 0.06, vUv.y);

    float density = verticalMask * baseFade * edgeMask;
    // Carve wispy licks near the top tips
    float tipNoise = smoothstep(0.28, 0.78, warp2 * 0.65 + tongue * 0.55);
    density *= mix(1.0, tipNoise, smoothstep(0.18, 0.85, vUv.y));

    if (density < 0.02) discard;

    // McLean's Hearth palette gradient
    vec3 gasBlue    = vec3(0.22, 0.48, 0.84);
    vec3 tyrian     = vec3(0.557, 0.184, 0.208); // #8E2F35
    vec3 deepFlame  = vec3(0.698, 0.357, 0.227); // #B25B3A
    vec3 hearthgold = vec3(0.878, 0.655, 0.247); // #E0A73F
    vec3 emberCore  = vec3(0.969, 0.906, 0.737); // #F7E7BC

    float coreHeat = smoothstep(0.18, 0.72, density) * (1.0 - vUv.y * 0.62);
    vec3 col = mix(tyrian, deepFlame, smoothstep(0.05, 0.35, density));
    col = mix(col, hearthgold, smoothstep(0.25, 0.65, density));
    col = mix(col, emberCore, coreHeat * 0.85);

    // Authentic Travis gas ribbon blue base right above the burner ports
    float blueBand = smoothstep(0.22, 0.03, vUv.y) * smoothstep(0.12, 0.5, density);
    col = mix(col, gasBlue, blueBand * 0.68);

    // Subtle bleed from Ember-Glo / DaVinci RGB under-lighting near base
    float underBleed = smoothstep(0.25, 0.0, vUv.y) * uUnderlightStrength * 0.35;
    col += uUnderlightColor * underBleed;

    // Additive-friendly alpha
    float alpha = clamp(density * 1.15 * uIntensity, 0.0, 0.96);
    gl_FragColor = vec4(col * (1.1 + coreHeat * 0.55), alpha);
  }
`;

export function createFlameMaterial(spanMeters: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: FLAME_VERTEX_SHADER,
    fragmentShader: FLAME_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uSpanMeters: { value: spanMeters },
      uReducedMotion: { value: 0.0 },
      uUnderlightColor: { value: new THREE.Color('#E0A73F') },
      uUnderlightStrength: { value: 1.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
