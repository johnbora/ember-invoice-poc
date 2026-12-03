import * as THREE from 'three';
import type { CameraFocusTarget, ResolvedConfiguration } from '../catalog/types';
import { createFlameMaterial } from './FlameShader';
import { materialLibrary } from './ProceduralMaterials';

const IN = 0.0254; // Exact inches -> meters

export interface BuiltFireplace {
  root: THREE.Group;
  arExportGroup: THREE.Group;
  flameMaterial: THREE.ShaderMaterial;
  flameLights: THREE.PointLight[];
  underLights: THREE.PointLight[];
  xrayGroup: THREE.Group;
  wallMeshes: THREE.Mesh[];
  glassMeshes: THREE.Mesh[];
  focusAnchors: Record<CameraFocusTarget, { target: THREE.Vector3; position: THREE.Vector3 }>;
  dispose: () => void;
}

function tagInteractive(
  obj: THREE.Object3D,
  focusTarget: CameraFocusTarget,
  groupId?: string
): void {
  obj.userData.focusTarget = focusTarget;
  if (groupId) obj.userData.groupId = groupId;
}

function makeWallMaterialClone(key: string): THREE.MeshStandardMaterial {
  const clone = materialLibrary.get(key).clone();
  return clone;
}

function makeGlassMaterial(safeTouch: boolean): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color: safeTouch ? new THREE.Color('#eef5f9') : new THREE.Color('#e6edf2'),
    transparent: true,
    opacity: safeTouch ? 0.14 : 0.18,
    roughness: 0.06,
    metalness: 0.05,
    reflectivity: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function makeNonCombustibleTexture(zeroClearance: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 128);

  ctx.fillStyle = zeroClearance ? 'rgba(122, 123, 78, 0.24)' : 'rgba(178, 91, 58, 0.26)';
  ctx.fillRect(0, 0, 256, 128);

  ctx.strokeStyle = zeroClearance ? 'rgba(122, 123, 78, 0.72)' : 'rgba(224, 167, 63, 0.72)';
  ctx.lineWidth = 2;
  for (let x = -128; x < 384; x += 20) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 128, 128);
    ctx.stroke();
  }
  ctx.strokeRect(1, 1, 254, 126);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Builds the complete parametric Travis Industries fireplace + room wall +
 * X-Ray framing/clearance overlay from exact resolved inch specifications.
 */
export function buildFireplaceAssembly(config: ResolvedConfiguration): BuiltFireplace {
  const root = new THREE.Group();
  root.name = 'EmberFireplaceAssembly';

  // Separate group for AR Quick Look export (excludes room floor & X-Ray overlays)
  const arExportGroup = new THREE.Group();
  arExportGroup.name = 'TravisApplianceAR';
  root.add(arExportGroup);

  const disposables: Array<{ dispose: () => void }> = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposables.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposables.push(m);
    return m;
  };

  const { dimensions, layout, product } = config;
  const glassW = dimensions.glassWidthIn * IN;
  const glassH = dimensions.glassHeightIn * IN;
  const depth = dimensions.depthIn * IN;

  // Architectural wall & hearth elevation (in meters)
  const hearthElevation = 0.48; // ~19" raised architectural hearth
  const wallH = 2.75; // ~9 ft ceiling
  const chaseW = Math.max(glassW + 0.65, 1.95);
  const chaseD = layout === 'see-thru' ? depth + 0.08 : depth + 0.14;
  const openBottomY = hearthElevation;
  const openTopY = openBottomY + glassH;
  const frontZ = chaseD / 2;
  const backZ = -chaseD / 2;

  const wallMat = trackMat(makeWallMaterialClone(config.wallMaterialKey));
  const wallMeshes: THREE.Mesh[] = [];
  const addWallBox = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), wallMat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    tagInteractive(mesh, 'overview', 'wall');
    arExportGroup.add(mesh);
    wallMeshes.push(mesh);
    return mesh;
  };

  // --- 1. ARCHITECTURAL CHASE / WALL GEOMETRY BY LAYOUT ---
  // Base pedestal below firebox opening
  addWallBox(chaseW, openBottomY, chaseD, 0, openBottomY / 2, 0);

  // Upper chase wall above firebox opening
  const upperH = wallH - openTopY;
  addWallBox(chaseW, upperH, chaseD, 0, openTopY + upperH / 2, 0);

  // Side cheeks depending on Single-Sided / See-Thru / Bay / Corner
  const sideCheekW = (chaseW - glassW) / 2;
  const hasLeftGlass = layout === 'bay-3-sided' || layout === 'corner-left';
  const hasRightGlass = layout === 'bay-3-sided' || layout === 'corner-right';
  const hasBackGlass = layout === 'see-thru';

  if (!hasLeftGlass) {
    addWallBox(sideCheekW, glassH, chaseD, -glassW / 2 - sideCheekW / 2, openBottomY + glassH / 2, 0);
  }
  if (!hasRightGlass) {
    addWallBox(sideCheekW, glassH, chaseD, glassW / 2 + sideCheekW / 2, openBottomY + glassH / 2, 0);
  }

  // Back wall enclosure (except See-Thru, which stays open through the wall!)
  if (!hasBackGlass) {
    const backWallThickness = 0.09;
    addWallBox(
      glassW + (hasLeftGlass ? 0 : 0.02) + (hasRightGlass ? 0 : 0.02),
      glassH,
      backWallThickness,
      0,
      openBottomY + glassH / 2,
      backZ + backWallThickness / 2
    );
  }

  // Subtle architectural hearth bench ledge
  const hearthMat = trackMat(materialLibrary.get('dark-slate').clone());
  const hearthSlab = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(chaseW + 0.24, 0.055, chaseD + 0.34)),
    hearthMat
  );
  hearthSlab.position.set(0, openBottomY - 0.03, layout === 'see-thru' ? 0 : 0.12);
  hearthSlab.receiveShadow = true;
  hearthSlab.castShadow = true;
  tagInteractive(hearthSlab, 'overview', 'wall');
  arExportGroup.add(hearthSlab);

  // Room floor (outside AR export so AR places cleanly on real floors/walls)
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#14181d'),
      roughness: 0.85,
      metalness: 0.08,
    })
  );
  const floor = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(14, 14)), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  root.add(floor);

  // --- 2. FIREBOX INTERIOR & FIREBACK LINER ---
  const fireboxInteriorD = chaseD - (hasBackGlass ? 0.04 : 0.11);
  const fireboxCenterZ = hasBackGlass ? 0 : 0.035;
  const fireboxDarkMat = trackMat(materialLibrary.get('matte-black').clone());
  const firebackMat = trackMat(materialLibrary.get(config.firebackMaterialKey).clone());

  // Floor & ceiling baffle inside firebox
  const floorPan = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(glassW, 0.025, fireboxInteriorD)),
    fireboxDarkMat
  );
  floorPan.position.set(0, openBottomY + 0.012, fireboxCenterZ);
  tagInteractive(floorPan, 'firebox', 'fuel');
  arExportGroup.add(floorPan);

  const ceilingBaffle = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(glassW, 0.02, fireboxInteriorD)),
    fireboxDarkMat
  );
  ceilingBaffle.position.set(0, openTopY - 0.01, fireboxCenterZ);
  arExportGroup.add(ceilingBaffle);

  // Fireback rear liner (omitted on See-Thru)
  if (!hasBackGlass) {
    const backLiner = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(glassW - 0.01, glassH - 0.02)),
      firebackMat
    );
    backLiner.position.set(0, openBottomY + glassH / 2, backZ + 0.098);
    tagInteractive(backLiner, 'fireback', 'fireback');
    arExportGroup.add(backLiner);
  }

  // Interior side liners (on closed sides)
  if (!hasLeftGlass) {
    const leftLiner = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(fireboxInteriorD, glassH - 0.02)),
      firebackMat
    );
    leftLiner.rotation.y = Math.PI / 2;
    leftLiner.position.set(-glassW / 2 + 0.008, openBottomY + glassH / 2, fireboxCenterZ);
    tagInteractive(leftLiner, 'fireback', 'fireback');
    arExportGroup.add(leftLiner);
  }
  if (!hasRightGlass) {
    const rightLiner = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(fireboxInteriorD, glassH - 0.02)),
      firebackMat
    );
    rightLiner.rotation.y = -Math.PI / 2;
    rightLiner.position.set(glassW / 2 - 0.008, openBottomY + glassH / 2, fireboxCenterZ);
    tagInteractive(rightLiner, 'fireback', 'fireback');
    arExportGroup.add(rightLiner);
  }

  // --- 3. BURNER MEDIA BED + EMBER-GLO / RGB UNDERLIGHT ---
  const burnerW = glassW * 0.88;
  const burnerY = openBottomY + 0.032;

  const underlightColor = new THREE.Color(config.underlightHex || '#000000');
  const underlitBedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.mediaHex),
      emissive: underlightColor,
      emissiveIntensity: config.underlightIntensity * 1.4,
      roughness: 0.22,
      metalness: 0.35,
    })
  );
  const underlitBed = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(burnerW, 0.022, Math.min(fireboxInteriorD * 0.56, 0.24))),
    underlitBedMat
  );
  underlitBed.position.set(0, burnerY, fireboxCenterZ);
  tagInteractive(underlitBed, 'media', 'media');
  arExportGroup.add(underlitBed);

  // Instanced crushed glass shards (ultra-cheap: 1 draw call!)
  const shardCount = Math.min(180, Math.floor(dimensions.glassWidthIn * 2.6));
  const shardGeo = trackGeo(new THREE.OctahedronGeometry(0.011, 0));
  const shardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.mediaHex),
      emissive: underlightColor,
      emissiveIntensity: config.underlightIntensity * 0.6,
      roughness: 0.14,
      metalness: 0.45,
    })
  );
  const shards = new THREE.InstancedMesh(shardGeo, shardMat, shardCount);
  const dummy = new THREE.Object3D();
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < shardCount; i++) {
    dummy.position.set(
      (rand() - 0.5) * (burnerW - 0.04),
      burnerY + 0.015 + rand() * 0.012,
      fireboxCenterZ + (rand() - 0.5) * 0.15
    );
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    const s = 0.65 + rand() * 0.9;
    dummy.scale.set(s * 1.2, s * 0.6, s);
    dummy.updateMatrix();
    shards.setMatrixAt(i, dummy.matrix);
  }
  shards.instanceMatrix.needsUpdate = true;
  tagInteractive(shards, 'media', 'media');
  arExportGroup.add(shards);

  // Optional Fyre-Art logs (Driftwood / Birch) or river stones
  if (config.mediaStyle === 'driftwood' || config.mediaStyle === 'birch') {
    const isBirch = config.mediaStyle === 'birch';
    const logMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(isBirch ? '#dcd4c8' : '#7b6855'),
        roughness: isBirch ? 0.78 : 0.9,
        metalness: 0.04,
      })
    );
    const logCount = Math.max(4, Math.round(dimensions.glassWidthIn / 9));
    for (let i = 0; i < logCount; i++) {
      const t = logCount === 1 ? 0 : i / (logCount - 1) - 0.5;
      const logLen = 0.18 + rand() * 0.14;
      const logR = 0.018 + rand() * 0.012;
      const logMesh = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(logR * 0.78, logR, logLen, 8)),
        logMat
      );
      logMesh.position.set(
        t * (burnerW - 0.24) + (rand() - 0.5) * 0.04,
        burnerY + 0.036 + (i % 2) * 0.018,
        fireboxCenterZ + (i % 2 === 0 ? 0.025 : -0.028)
      );
      logMesh.rotation.set(
        (rand() - 0.5) * 0.45,
        (rand() - 0.5) * 0.9,
        Math.PI / 2 + (rand() - 0.5) * 0.32
      );
      tagInteractive(logMesh, 'media', 'media');
      arExportGroup.add(logMesh);
    }
  } else if (config.mediaStyle === 'stones') {
    const stoneMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color('#4a443f'),
        roughness: 0.72,
        metalness: 0.1,
      })
    );
    const stoneCount = Math.max(8, Math.round(dimensions.glassWidthIn / 4));
    for (let i = 0; i < stoneCount; i++) {
      const stone = new THREE.Mesh(trackGeo(new THREE.DodecahedronGeometry(0.024, 1)), stoneMat);
      stone.position.set(
        (rand() - 0.5) * (burnerW - 0.08),
        burnerY + 0.024,
        fireboxCenterZ + (rand() - 0.5) * 0.13
      );
      stone.scale.set(1.25, 0.58, 0.95);
      tagInteractive(stone, 'media', 'media');
      arExportGroup.add(stone);
    }
  }

  // --- 4. CUSTOM GLSL FLAME RIBBONS (MULTI-PLANE FOR 360° ORBITING) ---
  const flameH = Math.min(glassH * 0.86, 0.42);
  const flameMaterial = trackMat(createFlameMaterial(burnerW));
  flameMaterial.uniforms.uUnderlightColor.value.copy(underlightColor);
  flameMaterial.uniforms.uUnderlightStrength.value = config.underlightIntensity;

  const flameGeo = trackGeo(new THREE.PlaneGeometry(burnerW * 0.96, flameH, 1, 1));
  const flameOffsetsZ = [-0.022, 0, 0.022];
  flameOffsetsZ.forEach((zOff, idx) => {
    const plane = new THREE.Mesh(flameGeo, flameMaterial);
    plane.position.set(0, burnerY + flameH / 2 + 0.005, fireboxCenterZ + zOff);
    if (idx === 0) plane.rotation.y = 0.03;
    if (idx === 2) plane.rotation.y = -0.03;
    plane.renderOrder = 2;
    root.add(plane);
  });

  // --- 5. VIEWING GLASS PANES (SAFE TOUCH / CERAMIC) ---
  const glassMat = trackMat(makeGlassMaterial(product.safeTouchGlass));
  const glassMeshes: THREE.Mesh[] = [];
  const addGlassPane = (w: number, h: number, x: number, y: number, z: number, rotY = 0) => {
    const pane = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, h)), glassMat);
    pane.position.set(x, y, z);
    pane.rotation.y = rotY;
    pane.renderOrder = 3;
    tagInteractive(pane, 'face', product.brandLine === 'davinci' ? 'glassHeight' : 'face');
    arExportGroup.add(pane);
    glassMeshes.push(pane);
  };

  // Front glass
  addGlassPane(glassW, glassH, 0, openBottomY + glassH / 2, frontZ - 0.004, 0);
  // Back glass for See-Thru
  if (hasBackGlass) {
    addGlassPane(glassW, glassH, 0, openBottomY + glassH / 2, backZ + 0.004, Math.PI);
  }
  // Return panes for Bay / Corners
  const returnW = chaseD - 0.08;
  if (hasLeftGlass) {
    addGlassPane(
      returnW,
      glassH,
      -glassW / 2 + 0.004,
      openBottomY + glassH / 2,
      fireboxCenterZ,
      -Math.PI / 2
    );
  }
  if (hasRightGlass) {
    addGlassPane(
      returnW,
      glassH,
      glassW / 2 - 0.004,
      openBottomY + glassH / 2,
      fireboxCenterZ,
      Math.PI / 2
    );
  }

  // --- 6. FACE / TRIM ARCHITECTURE (FPX LINEAR) ---
  if (config.faceStyle !== 'clean' && layout === 'single-sided') {
    const faceMat = trackMat(materialLibrary.get(config.faceMaterialKey).clone());
    const borderW =
      config.faceStyle === 'artisan'
        ? 0.078
        : config.faceStyle === 'shadowbox'
          ? 0.052
          : 0.026;
    const faceDepth =
      config.faceStyle === 'shadowbox' ? 0.048 : config.faceStyle === 'artisan' ? 0.028 : 0.014;

    const addBar = (w: number, h: number, x: number, y: number) => {
      const bar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, faceDepth)), faceMat);
      bar.position.set(x, y, frontZ + faceDepth / 2 - 0.002);
      bar.castShadow = true;
      tagInteractive(bar, 'face', 'face');
      arExportGroup.add(bar);
    };

    const outerW = glassW + borderW * 2;
    addBar(outerW, borderW, 0, openTopY + borderW / 2);
    addBar(outerW, borderW, 0, openBottomY - borderW / 2);
    addBar(borderW, glassH, -glassW / 2 - borderW / 2, openBottomY + glassH / 2);
    addBar(borderW, glassH, glassW / 2 + borderW / 2, openBottomY + glassH / 2);
  }

  // --- 7. COOLSMART TV WALL PLENUM LOUVER (FPX) ---
  if (config.coolSmartActive) {
    const louverMat = trackMat(materialLibrary.get('matte-black').clone());
    const louverY = wallH - 0.24;
    const louver = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(Math.min(glassW * 0.9, 1.3), 0.055, 0.025)),
      louverMat
    );
    louver.position.set(0, louverY, frontZ + 0.008);
    tagInteractive(louver, 'clearance', 'comfort');
    arExportGroup.add(louver);
  }

  // --- 8. FIRE-IS-THE-LIGHT DYNAMIC LIGHT RIG ---
  const flameLights: THREE.PointLight[] = [];
  const lightCount = dimensions.glassWidthIn >= 58 ? 3 : 2;
  for (let i = 0; i < lightCount; i++) {
    const frac = i / (lightCount - 1) - 0.5;
    const pl = new THREE.PointLight(new THREE.Color('#ffaa46'), 3.4 / lightCount, 5.2, 1.55);
    pl.position.set(frac * (burnerW * 0.7), burnerY + flameH * 0.45, fireboxCenterZ + 0.04);
    root.add(pl);
    flameLights.push(pl);
  }

  const underLights: THREE.PointLight[] = [];
  if (config.underlightIntensity > 0.01) {
    const ul = new THREE.PointLight(underlightColor, 1.3 * config.underlightIntensity, 2.2, 1.8);
    ul.position.set(0, burnerY + 0.05, fireboxCenterZ);
    root.add(ul);
    underLights.push(ul);
  }

  // --- 9. ARCHITECTURAL X-RAY / ROUGH FRAMING & CLEARANCE OVERLAY ---
  const xrayGroup = new THREE.Group();
  xrayGroup.name = 'XRayClearanceOverlay';
  xrayGroup.visible = false;
  root.add(xrayGroup);

  const frameW = dimensions.framingWidthIn * IN;
  const frameH = Math.min(dimensions.framingHeightIn * IN, wallH - 0.12);
  const frameD = dimensions.framingDepthIn * IN;

  // Rough framing stud cage wireframe
  const cageGeo = trackGeo(new THREE.BoxGeometry(frameW, frameH, frameD));
  const cageEdges = trackGeo(new THREE.EdgesGeometry(cageGeo));
  const cageMat = trackMat(new THREE.LineBasicMaterial({ color: new THREE.Color('#E0A73F') }));
  const cageLines = new THREE.LineSegments(cageEdges, cageMat);
  cageLines.position.set(0, openBottomY - 0.06 + frameH / 2, 0);
  xrayGroup.add(cageLines);

  // Non-combustible zone (FPX) OR Zero-Clearance band (DaVinci)
  const ncH = product.zeroClearance ? 0.18 : dimensions.nonCombustibleAboveIn * IN;
  const ncTex = makeNonCombustibleTexture(product.zeroClearance);
  disposables.push(ncTex);
  const ncMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: ncTex,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const ncZone = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(glassW + 0.18, ncH)), ncMat);
  ncZone.position.set(0, openTopY + ncH / 2, frontZ + 0.012);
  xrayGroup.add(ncZone);

  // Ghost TV Mounting Clearance Guide (visibly drops lower when CoolSmart is ON!)
  const tvClearanceM = config.activeTvClearanceIn * IN;
  const tvW = 1.45; // 65" TV width (~57")
  const tvH = 0.82; // 65" TV height (~32")
  const tvBottomY = openTopY + tvClearanceM;
  const tvEdges = trackGeo(new THREE.EdgesGeometry(trackGeo(new THREE.BoxGeometry(tvW, tvH, 0.04))));
  const tvLineMat = trackMat(
    new THREE.LineBasicMaterial({
      color: new THREE.Color(config.coolSmartActive || product.zeroClearance ? '#7A7B4E' : '#4E93AB'),
    })
  );
  const tvOutline = new THREE.LineSegments(tvEdges, tvLineMat);
  tvOutline.position.set(0, tvBottomY + tvH / 2, frontZ + 0.04);
  xrayGroup.add(tvOutline);

  // Clearance vertical dimension stem from top of glass to bottom of TV
  const stemPoints = [
    new THREE.Vector3(0, openTopY, frontZ + 0.03),
    new THREE.Vector3(0, tvBottomY, frontZ + 0.03),
  ];
  const stemGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(stemPoints));
  const stemLine = new THREE.Line(
    stemGeo,
    trackMat(new THREE.LineBasicMaterial({ color: new THREE.Color('#E0A73F') }))
  );
  xrayGroup.add(stemLine);

  // Flue / Venting pipe preview inside framing chase
  const pipeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#8e969e'),
      metalness: 0.78,
      roughness: 0.32,
      wireframe: false,
    })
  );
  const ventPipeH = Math.max(0.55, wallH - openTopY - 0.15);
  const ventPipe = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.1, 0.1, ventPipeH, 16)),
    pipeMat
  );
  ventPipe.position.set(0, openTopY + ventPipeH / 2 + 0.05, fireboxCenterZ - 0.04);
  tagInteractive(ventPipe, 'venting', 'venting');
  xrayGroup.add(ventPipe);

  // --- 10. CAMERA FOCUS ANCHORS FOR BIDIRECTIONAL INVOICE CLICKS ---
  const spanDist = Math.max(2.15, glassW * 1.48);
  const midY = openBottomY + glassH * 0.55;
  const isCornerOrBay = layout !== 'single-sided';

  const focusAnchors: Record<CameraFocusTarget, { target: THREE.Vector3; position: THREE.Vector3 }> = {
    overview: {
      target: new THREE.Vector3(0, midY + 0.18, 0),
      position: new THREE.Vector3(isCornerOrBay ? spanDist * 0.62 : spanDist * 0.24, midY + 0.35, spanDist),
    },
    firebox: {
      target: new THREE.Vector3(0, midY, fireboxCenterZ),
      position: new THREE.Vector3(0.18, midY + 0.08, Math.max(1.35, glassW * 1.05)),
    },
    media: {
      target: new THREE.Vector3(0, burnerY + 0.06, fireboxCenterZ),
      position: new THREE.Vector3(0.42, burnerY + 0.32, Math.max(1.1, glassW * 0.85)),
    },
    fireback: {
      target: new THREE.Vector3(0, midY + 0.04, backZ + 0.1),
      position: new THREE.Vector3(-0.35, midY + 0.1, Math.max(1.25, glassW * 0.95)),
    },
    face: {
      target: new THREE.Vector3(0, midY, frontZ),
      position: new THREE.Vector3(0.58, midY + 0.14, Math.max(1.5, glassW * 1.1)),
    },
    clearance: {
      target: new THREE.Vector3(0, openTopY + 0.45, frontZ),
      position: new THREE.Vector3(0.32, openTopY + 0.52, Math.max(2.25, glassW * 1.55)),
    },
    venting: {
      target: new THREE.Vector3(0, openTopY + 0.65, 0),
      position: new THREE.Vector3(1.15, openTopY + 0.82, Math.max(2.15, glassW * 1.45)),
    },
  };

  return {
    root,
    arExportGroup,
    flameMaterial,
    flameLights,
    underLights,
    xrayGroup,
    wallMeshes,
    glassMeshes,
    focusAnchors,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
