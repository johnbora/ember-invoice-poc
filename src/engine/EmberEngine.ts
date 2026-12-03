import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import type { CameraFocusTarget, ResolvedConfiguration } from '../catalog/types';
import type { LightingMode } from '../state/store';
import { buildFireplaceAssembly, type BuiltFireplace } from './FireplaceBuilder';

export interface EngineCallbacks {
  onComponentClick?: (focusTarget: CameraFocusTarget, groupId?: string) => void;
  onFpsSample?: (fps: number, gpuScale: number) => void;
}

/**
 * Lean WebGL2-first Ember Engine harness.
 *
 * Key design principles (from AF-05 & D34):
 * - Fire is the light: flame shader time drives real-time warm point-light flicker.
 * - Mobile / iPhone friendly: capped DPR <= 2, adaptive scaling under load,
 *   full pause when tab is hidden, prefers-reduced-motion selects calm flame.
 * - Capture & AR are first-class: instant PNG still export + iPhone USDZ export.
 */
export class EmberEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private callbacks: EngineCallbacks;

  private ambientLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  private assembly: BuiltFireplace | null = null;
  private lastConfigKey = '';

  // Animation & camera interpolation state
  private rafId = 0;
  private elapsed = 0;
  private lastFrameMs = 0;
  private isHidden = false;
  private flameOn = true;
  private xrayMode = false;
  private reducedMotion = false;
  private dprScale = 1.0;

  // Smooth camera transition
  private camLerpAlpha = 1;
  private camStartPos = new THREE.Vector3();
  private camEndPos = new THREE.Vector3();
  private targetStart = new THREE.Vector3();
  private targetEnd = new THREE.Vector3();

  // Pointer click raycasting (distinguishes tap from orbit drag)
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = new THREE.Vector2();
  private fpsFrames = 0;
  private fpsLastReport = 0;

  constructor(container: HTMLElement, callbacks: EngineCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0a0c0e');
    this.scene.fog = new THREE.FogExp2('#0a0c0e', 0.085);

    const w = Math.max(container.clientWidth, 320);
    const h = Math.max(container.clientHeight, 240);
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.08, 35);
    this.camera.position.set(0.6, 1.15, 2.55);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // Required for crisp synchronous print/still capture
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    container.appendChild(canvas);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 0.85;
    this.controls.maxDistance = 6.2;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 0.85, 0);

    // Architectural room lighting (muted in Evening mode so the fire dominates!)
    this.ambientLight = new THREE.HemisphereLight('#d4dce8', '#15191f', 0.35);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight('#fff4e2', 0.48);
    this.keyLight.position.set(2.8, 3.6, 3.2);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#6d91ad', 0.28);
    this.rimLight.position.set(-2.5, 2.2, -2.4);
    this.scene.add(this.rimLight);

    this.bindEvents();
    this.lastFrameMs = performance.now();
    this.fpsLastReport = this.lastFrameMs;
    this.loop(this.lastFrameMs);
  }

  private bindEvents(): void {
    const resizeObserver = new ResizeObserver(() => this.resize());
    resizeObserver.observe(this.container);

    document.addEventListener('visibilitychange', () => {
      this.isHidden = document.hidden;
      if (!this.isHidden) {
        this.lastFrameMs = performance.now();
      }
    });

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointerdown', (e) => {
      this.pointerDownPos.set(e.clientX, e.clientY);
      // Cancel scripted focus glide if the user grabs the camera
      this.camLerpAlpha = 1;
    });

    canvas.addEventListener('pointerup', (e) => {
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist < 6) {
        this.handleCanvasTap(e.clientX, e.clientY);
      }
    });
  }

  private handleCanvasTap(clientX: number, clientY: number): void {
    if (!this.assembly || !this.callbacks.onComponentClick) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.assembly.root.children, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        if (cur.userData?.focusTarget) {
          this.callbacks.onComponentClick(
            cur.userData.focusTarget as CameraFocusTarget,
            cur.userData.groupId as string | undefined
          );
          return;
        }
        cur = cur.parent;
      }
    }
  }

  resize(): void {
    const w = Math.max(this.container.clientWidth, 300);
    const h = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const effectiveDpr = Math.min(window.devicePixelRatio || 1, 2) * this.dprScale;
    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.setSize(w, h, false);
  }

  applyConfiguration(config: ResolvedConfiguration): void {
    const configKey = JSON.stringify({
      p: config.product.id,
      l: config.layout,
      d: config.dimensions,
      cs: config.coolSmartActive,
      ul: config.underlightHex,
      ui: config.underlightIntensity,
      ms: config.mediaStyle,
      mh: config.mediaHex,
      fb: config.firebackMaterialKey,
      fs: config.faceStyle,
      fm: config.faceMaterialKey,
      wm: config.wallMaterialKey,
    });

    if (configKey === this.lastConfigKey) return;
    this.lastConfigKey = configKey;

    if (this.assembly) {
      this.scene.remove(this.assembly.root);
      this.assembly.dispose();
    }

    this.assembly = buildFireplaceAssembly(config);
    this.assembly.flameMaterial.uniforms.uReducedMotion.value = this.reducedMotion ? 1.0 : 0.0;
    this.scene.add(this.assembly.root);
    this.applyXrayVisuals();
  }

  setFlameOn(on: boolean): void {
    this.flameOn = on;
  }

  setLightingMode(mode: LightingMode): void {
    if (mode === 'daylight') {
      this.scene.background = new THREE.Color('#1a2027');
      (this.scene.fog as THREE.FogExp2).color.set('#1a2027');
      this.ambientLight.intensity = 1.05;
      this.keyLight.intensity = 1.25;
      this.rimLight.intensity = 0.55;
    } else {
      this.scene.background = new THREE.Color('#0a0c0e');
      (this.scene.fog as THREE.FogExp2).color.set('#0a0c0e');
      this.ambientLight.intensity = 0.34;
      this.keyLight.intensity = 0.44;
      this.rimLight.intensity = 0.25;
    }
  }

  setXrayMode(enabled: boolean): void {
    this.xrayMode = enabled;
    this.applyXrayVisuals();
  }

  private applyXrayVisuals(): void {
    if (!this.assembly) return;
    this.assembly.xrayGroup.visible = this.xrayMode;
    for (const wall of this.assembly.wallMeshes) {
      const mat = wall.material as THREE.MeshStandardMaterial;
      mat.transparent = this.xrayMode;
      mat.opacity = this.xrayMode ? 0.24 : 1.0;
      mat.depthWrite = !this.xrayMode;
      mat.needsUpdate = true;
    }
  }

  focusOn(target: CameraFocusTarget, instant = false): void {
    if (!this.assembly) return;
    const anchor = this.assembly.focusAnchors[target] ?? this.assembly.focusAnchors.overview;
    if (instant) {
      this.camera.position.copy(anchor.position);
      this.controls.target.copy(anchor.target);
      this.controls.update();
      this.camLerpAlpha = 1;
      return;
    }
    this.camStartPos.copy(this.camera.position);
    this.camEndPos.copy(anchor.position);
    this.targetStart.copy(this.controls.target);
    this.targetEnd.copy(anchor.target);
    this.camLerpAlpha = 0;
  }

  /**
   * Captures a high-clarity PNG snapshot of the current 3D fireplace
   * (used both for the Snapshot button and for @media print PDF invoices).
   */
  captureStillDataUrl(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  /**
   * Exports the configured fireplace geometry to Apple USDZ format
   * for one-tap native iPhone AR Quick Look ("View in Your Room").
   */
  async exportUsdzBlob(): Promise<Blob> {
    if (!this.assembly) {
      throw new Error('No fireplace loaded');
    }
    const exporter = new USDZExporter();
    const usdzBytes = await exporter.parseAsync(this.assembly.arExportGroup);
    return new Blob([new Uint8Array(usdzBytes)], { type: 'model/vnd.usdz+zip' });
  }

  private loop = (nowMs: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    if (this.isHidden) return;

    const dt = Math.min((nowMs - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = nowMs;
    this.elapsed += dt;

    // Smooth cubic ease camera focus
    if (this.camLerpAlpha < 1) {
      this.camLerpAlpha = Math.min(1, this.camLerpAlpha + dt * 2.4);
      const ease = 1 - Math.pow(1 - this.camLerpAlpha, 3);
      this.camera.position.lerpVectors(this.camStartPos, this.camEndPos, ease);
      this.controls.target.lerpVectors(this.targetStart, this.targetEnd, ease);
    }

    // Update flame shader + synchronized "fire is the light" flicker
    if (this.assembly) {
      const targetIntensity = this.flameOn ? 1.0 : 0.0;
      const curIntensity = this.assembly.flameMaterial.uniforms.uIntensity.value as number;
      const nextIntensity = THREE.MathUtils.lerp(curIntensity, targetIntensity, Math.min(1, dt * 6));
      this.assembly.flameMaterial.uniforms.uTime.value = this.elapsed;
      this.assembly.flameMaterial.uniforms.uIntensity.value = nextIntensity;

      // Multi-harmonic organic flicker (never repeats)
      const flicker = this.reducedMotion
        ? 0.94 + Math.sin(this.elapsed * 1.1) * 0.04
        : 0.88 +
          Math.sin(this.elapsed * 7.3) * 0.07 +
          Math.sin(this.elapsed * 13.1 + 1.4) * 0.05 +
          Math.sin(this.elapsed * 21.7 + 0.6) * 0.03;

      const lightBase = (3.6 / Math.max(1, this.assembly.flameLights.length)) * nextIntensity;
      this.assembly.flameLights.forEach((light, idx) => {
        const phase = Math.sin(this.elapsed * 5.7 + idx * 2.1) * 0.06;
        light.intensity = Math.max(0, lightBase * (flicker + phase));
        light.color.setHSL(0.082 + phase * 0.08, 0.92, 0.6);
      });
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    // Lightweight FPS & adaptive resolution check once per second
    this.fpsFrames++;
    if (nowMs - this.fpsLastReport >= 1000) {
      const fps = Math.round((this.fpsFrames * 1000) / (nowMs - this.fpsLastReport));
      this.fpsFrames = 0;
      this.fpsLastReport = nowMs;

      if (fps < 42 && this.dprScale > 0.65) {
        this.dprScale = Math.max(0.65, this.dprScale - 0.15);
        this.resize();
      } else if (fps >= 58 && this.dprScale < 1.0) {
        this.dprScale = Math.min(1.0, this.dprScale + 0.1);
        this.resize();
      }

      this.callbacks.onFpsSample?.(fps, this.dprScale);
    }
  };

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.assembly?.dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
