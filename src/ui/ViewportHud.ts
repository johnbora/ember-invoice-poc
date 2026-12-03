import type { AppState, AppStore } from '../state/store';

export interface HudActions {
  onResetCamera: () => void;
  onCaptureSnapshot: () => void;
  onExportAr: () => void;
}

export class ViewportHud {
  private host: HTMLElement;
  private store: AppStore;
  private actions: HudActions;
  private fpsEl: HTMLElement | null = null;

  constructor(host: HTMLElement, store: AppStore, actions: HudActions) {
    this.host = host;
    this.store = store;
    this.actions = actions;
  }

  render(state: AppState): void {
    const { resolved, viewport } = state;
    const { product, dimensions, layout, activeTvClearanceIn } = resolved;

    this.host.innerHTML = `
      <div class="hud-top">
        <div class="brand-plate">
          <div class="brand-eyebrow">${product.brandLabel}</div>
          <h1 class="brand-title">${product.name}</h1>
        </div>

        <div class="spec-ribbon">
          <div class="spec-chip">
            GLASS <strong>${dimensions.glassWidthIn}" × ${dimensions.glassHeightIn}"</strong>
          </div>
          <div class="spec-chip">
            FRAME <strong>${dimensions.framingWidthIn}"×${dimensions.framingHeightIn}"×${dimensions.framingDepthIn}"</strong>
          </div>
          <div class="spec-chip">
            TV CLR <strong>${activeTvClearanceIn}"</strong>
          </div>
          ${
            product.safeTouchGlass
              ? `<div class="spec-chip badge-safe">SAFE TOUCH™ · ZERO CLEARANCE</div>`
              : `<div class="spec-chip">${product.btuRange}</div>`
          }
          <div class="spec-chip" id="hud-fps">FPS <strong>--</strong></div>
        </div>
      </div>

      <div class="hud-bottom">
        <div class="hud-controls">
          <button class="hud-btn ${viewport.flameOn ? 'active' : ''}" data-action="flame">
            ${viewport.flameOn ? 'Flame: On' : 'Flame: Off'}
          </button>
          <button class="hud-btn ${viewport.lightingMode === 'daylight' ? 'active' : ''}" data-action="lighting">
            ${viewport.lightingMode === 'daylight' ? 'Daylight' : 'Evening'}
          </button>
          <button class="hud-btn ${viewport.xrayMode ? 'active' : ''}" data-action="xray">
            X-Ray Clearances
          </button>
          <button class="hud-btn" data-action="reset">Reset View</button>
          <button class="hud-btn" data-action="snapshot">PNG Still</button>
          <button class="hud-btn ar-btn" data-action="ar" title="Export configured fireplace to Apple USDZ for iPhone AR Quick Look">
            iPhone AR (.usdz)
          </button>
        </div>

        <div class="hud-hint">
          Drag to orbit · Scroll/pinch to zoom · Tap fireplace or invoice rows · Layout: ${layout}
        </div>
      </div>
    `;

    this.fpsEl = this.host.querySelector('#hud-fps');

    this.host.querySelector('[data-action="flame"]')?.addEventListener('click', () => {
      this.store.updateViewport({ flameOn: !this.store.getState().viewport.flameOn });
    });

    this.host.querySelector('[data-action="lighting"]')?.addEventListener('click', () => {
      const next = this.store.getState().viewport.lightingMode === 'evening' ? 'daylight' : 'evening';
      this.store.updateViewport({ lightingMode: next });
    });

    this.host.querySelector('[data-action="xray"]')?.addEventListener('click', () => {
      const next = !this.store.getState().viewport.xrayMode;
      this.store.updateViewport({
        xrayMode: next,
        activeFocus: next ? 'clearance' : 'overview',
      });
    });

    this.host.querySelector('[data-action="reset"]')?.addEventListener('click', () => {
      this.actions.onResetCamera();
    });

    this.host.querySelector('[data-action="snapshot"]')?.addEventListener('click', () => {
      this.actions.onCaptureSnapshot();
    });

    this.host.querySelector('[data-action="ar"]')?.addEventListener('click', () => {
      this.actions.onExportAr();
    });
  }

  updateFps(fps: number, scale: number): void {
    if (!this.fpsEl) return;
    const scaleTag = scale < 0.99 ? ` (${Math.round(scale * 100)}%)` : '';
    this.fpsEl.innerHTML = `FPS <strong>${fps}${scaleTag}</strong>`;
  }
}
