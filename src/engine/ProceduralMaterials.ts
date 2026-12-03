import * as THREE from 'three';

/**
 * Generates lightweight procedural PBR textures on offscreen 2D canvases
 * so the POC has zero external image/HDRI network dependencies and loads
 * in milliseconds on iPhone cellular connections.
 */
class MaterialLibrary {
  private cache = new Map<string, THREE.MeshStandardMaterial>();

  get(key: string): THREE.MeshStandardMaterial {
    const existing = this.cache.get(key);
    if (existing) return existing;

    const mat = this.buildMaterial(key);
    this.cache.set(key, mat);
    return mat;
  }

  private buildMaterial(key: string): THREE.MeshStandardMaterial {
    switch (key) {
      case 'black-enamel':
        return new THREE.MeshStandardMaterial({
          color: new THREE.Color('#0c0f13'),
          metalness: 0.82,
          roughness: 0.09,
        });

      case 'matte-black':
        return new THREE.MeshStandardMaterial({
          color: new THREE.Color('#1d2126'),
          metalness: 0.45,
          roughness: 0.72,
        });

      case 'brushed-nickel': {
        const tex = this.makeBrushedTexture('#b8bec4', '#8e969e');
        return new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: tex,
          bumpScale: 0.003,
          metalness: 0.88,
          roughness: 0.28,
        });
      }

      case 'bronze-patina': {
        const tex = this.makeBrushedTexture('#6e5136', '#3c2919');
        return new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: tex,
          bumpScale: 0.004,
          metalness: 0.78,
          roughness: 0.36,
        });
      }

      case 'hammered-copper': {
        const { colorMap, bumpMap } = this.makeHammeredCopperTextures();
        return new THREE.MeshStandardMaterial({
          map: colorMap,
          bumpMap,
          bumpScale: 0.012,
          metalness: 0.9,
          roughness: 0.26,
        });
      }

      case 'herringbone-brick': {
        const { colorMap, bumpMap } = this.makeHerringboneTextures();
        return new THREE.MeshStandardMaterial({
          map: colorMap,
          bumpMap,
          bumpScale: 0.014,
          metalness: 0.05,
          roughness: 0.88,
        });
      }

      case 'ledgestone': {
        const { colorMap, bumpMap } = this.makeLedgestoneTextures();
        return new THREE.MeshStandardMaterial({
          map: colorMap,
          bumpMap,
          bumpScale: 0.018,
          metalness: 0.08,
          roughness: 0.86,
        });
      }

      case 'lime-plaster': {
        const tex = this.makePlasterTexture('#dad1c3', '#c8beae', 2);
        return new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: tex,
          bumpScale: 0.004,
          metalness: 0.02,
          roughness: 0.92,
        });
      }

      case 'limestone': {
        const tex = this.makeLimestoneTexture();
        return new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: tex,
          bumpScale: 0.005,
          metalness: 0.04,
          roughness: 0.84,
        });
      }

      case 'dark-slate': {
        const tex = this.makePlasterTexture('#2c323a', '#1d2228', 2);
        return new THREE.MeshStandardMaterial({
          map: tex,
          bumpMap: tex,
          bumpScale: 0.005,
          metalness: 0.12,
          roughness: 0.76,
        });
      }

      default:
        return new THREE.MeshStandardMaterial({
          color: new THREE.Color('#252a30'),
          metalness: 0.3,
          roughness: 0.7,
        });
    }
  }

  private configureTexture(canvas: HTMLCanvasElement, repeatX: number, repeatY: number): THREE.CanvasTexture {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  private makeBrushedTexture(lightHex: string, darkHex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 256, 256);
    grad.addColorStop(0, lightHex);
    grad.addColorStop(1, darkHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 2) {
      const alpha = 0.04 + ((y * 37) % 10) * 0.012;
      ctx.fillStyle = y % 4 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
      ctx.fillRect(0, y, 256, 1);
    }
    return this.configureTexture(c, 2, 2);
  }

  private makePlasterTexture(baseHex: string, mottledHex: string, repeat: number): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 420; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 8 + rand() * 28;
      ctx.fillStyle = i % 2 === 0 ? mottledHex : baseHex;
      ctx.globalAlpha = 0.08 + rand() * 0.08;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    return this.configureTexture(c, repeat, repeat);
  }

  private makeLimestoneTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#c4bbb0';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle limestone veining + slab joints
    let seed = 108;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 500; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(130,120,108,0.07)' : 'rgba(245,240,232,0.08)';
      ctx.fillRect(rand() * 512, rand() * 512, 24 + rand() * 64, 4 + rand() * 14);
    }

    ctx.strokeStyle = 'rgba(70,64,58,0.22)';
    ctx.lineWidth = 2;
    for (let y = 0; y < 512; y += 128) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 128);
    ctx.moveTo(128, 128);
    ctx.lineTo(128, 256);
    ctx.moveTo(384, 256);
    ctx.lineTo(384, 384);
    ctx.moveTo(256, 384);
    ctx.lineTo(256, 512);
    ctx.stroke();

    return this.configureTexture(c, 2.5, 2.5);
  }

  private makeHammeredCopperTextures(): {
    colorMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const color = document.createElement('canvas');
    const bump = document.createElement('canvas');
    color.width = bump.width = 256;
    color.height = bump.height = 256;
    const cctx = color.getContext('2d')!;
    const bctx = bump.getContext('2d')!;

    cctx.fillStyle = '#9b5532';
    cctx.fillRect(0, 0, 256, 256);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 256, 256);

    let seed = 77;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < 240; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      const r = 6 + rand() * 9;

      const cg = cctx.createRadialGradient(x - r * 0.25, y - r * 0.25, 1, x, y, r);
      cg.addColorStop(0, '#d88b5b');
      cg.addColorStop(0.65, '#9d5633');
      cg.addColorStop(1, '#582c18');
      cctx.fillStyle = cg;
      cctx.beginPath();
      cctx.arc(x, y, r, 0, Math.PI * 2);
      cctx.fill();

      const bg = bctx.createRadialGradient(x, y, 1, x, y, r);
      bg.addColorStop(0, '#363636');
      bg.addColorStop(0.85, '#b8b8b8');
      bg.addColorStop(1, '#808080');
      bctx.fillStyle = bg;
      bctx.beginPath();
      bctx.arc(x, y, r, 0, Math.PI * 2);
      bctx.fill();
    }

    return {
      colorMap: this.configureTexture(color, 3, 1.5),
      bumpMap: this.configureTexture(bump, 3, 1.5),
    };
  }

  private makeHerringboneTextures(): {
    colorMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const color = document.createElement('canvas');
    const bump = document.createElement('canvas');
    color.width = bump.width = 256;
    color.height = bump.height = 256;
    const cctx = color.getContext('2d')!;
    const bctx = bump.getContext('2d')!;

    cctx.fillStyle = '#2d2621';
    cctx.fillRect(0, 0, 256, 256);
    bctx.fillStyle = '#262626';
    bctx.fillRect(0, 0, 256, 256);

    const step = 32;
    for (let gx = -2; gx < 12; gx++) {
      for (let gy = -2; gy < 12; gy++) {
        const horiz = (gx + gy) % 2 === 0;
        const x = gx * step;
        const y = gy * step;
        const shade = 74 + ((gx * 17 + gy * 31) & 15);
        cctx.fillStyle = `rgb(${shade + 22}, ${shade + 6}, ${shade - 4})`;
        bctx.fillStyle = '#cfcfcf';
        if (horiz) {
          cctx.fillRect(x + 2, y + 2, step * 2 - 4, step - 4);
          bctx.fillRect(x + 2, y + 2, step * 2 - 4, step - 4);
        } else {
          cctx.fillRect(x + 2, y + 2, step - 4, step * 2 - 4);
          bctx.fillRect(x + 2, y + 2, step - 4, step * 2 - 4);
        }
      }
    }

    return {
      colorMap: this.configureTexture(color, 3.5, 1.4),
      bumpMap: this.configureTexture(bump, 3.5, 1.4),
    };
  }

  private makeLedgestoneTextures(): {
    colorMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const color = document.createElement('canvas');
    const bump = document.createElement('canvas');
    color.width = bump.width = 256;
    color.height = bump.height = 256;
    const cctx = color.getContext('2d')!;
    const bctx = bump.getContext('2d')!;

    cctx.fillStyle = '#181b1e';
    cctx.fillRect(0, 0, 256, 256);
    bctx.fillStyle = '#1d1d1d';
    bctx.fillRect(0, 0, 256, 256);

    let seed = 91;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const rowH = 16;
    for (let y = 0; y < 256; y += rowH) {
      let x = 0;
      while (x < 256) {
        const w = 28 + Math.floor(rand() * 56);
        const tone = 38 + Math.floor(rand() * 34);
        cctx.fillStyle = `rgb(${tone}, ${tone + 2}, ${tone + 5})`;
        cctx.fillRect(x + 1, y + 1, w - 2, rowH - 2);
        const hVal = 110 + Math.floor(rand() * 120);
        bctx.fillStyle = `rgb(${hVal}, ${hVal}, ${hVal})`;
        bctx.fillRect(x + 1, y + 1, w - 2, rowH - 2);
        x += w;
      }
    }

    return {
      colorMap: this.configureTexture(color, 3, 1.5),
      bumpMap: this.configureTexture(bump, 3, 1.5),
    };
  }
}

export const materialLibrary = new MaterialLibrary();
