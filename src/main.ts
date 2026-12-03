import './styles.css';
import type { CameraFocusTarget } from './catalog/types';
import { EmberEngine } from './engine/EmberEngine';
import { AppStore, type AppState } from './state/store';
import { InvoicePanel } from './ui/InvoicePanel';
import { ViewportHud } from './ui/ViewportHud';

const canvasHost = document.getElementById('canvas-host')!;
const hudHost = document.getElementById('viewport-hud')!;
const panelHost = document.getElementById('invoice-panel')!;
const printHost = document.getElementById('print-sheet')!;
const toastEl = document.getElementById('toast')!;

let toastTimer = 0;
function showToast(message: string): void {
  toastEl.textContent = message;
  toastEl.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('visible'), 3200);
}

const store = new AppStore();

const engine = new EmberEngine(canvasHost, {
  onComponentClick: (focusTarget, groupId) => {
    store.updateViewport({
      activeFocus: focusTarget,
      highlightedGroupId: groupId ?? null,
    });
    engine.focusOn(focusTarget);
    if (groupId) {
      showToast(`Focused 3D component: ${groupId.toUpperCase()}`);
    }
  },
  onFpsSample: (fps, scale) => {
    hud.updateFps(fps, scale);
  },
});

const hud = new ViewportHud(hudHost, store, {
  onResetCamera: () => {
    store.updateViewport({ activeFocus: 'overview', highlightedGroupId: null });
    engine.focusOn('overview');
  },
  onCaptureSnapshot: () => {
    const dataUrl = engine.captureStillDataUrl();
    const link = document.createElement('a');
    const st = store.getState();
    link.download = `${st.invoice.invoiceId}-${st.productId}.png`;
    link.href = dataUrl;
    link.click();
    showToast('Saved live 3D fireplace PNG snapshot.');
  },
  onExportAr: async () => {
    try {
      showToast('Building Apple USDZ package for iPhone AR Quick Look…');
      const blob = await engine.exportUsdzBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('rel', 'ar');
      link.href = url;
      link.download = `${store.getState().productId}.usdz`;
      // iOS Safari recognizes an <a rel="ar"> containing an <img> as AR Quick Look
      const img = document.createElement('img');
      img.alt = 'AR Quick Look';
      link.appendChild(img);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 15000);
      showToast('USDZ ready — opens directly in AR Quick Look on iPhone Safari.');
    } catch (err) {
      console.error(err);
      showToast('Could not generate USDZ export in this browser.');
    }
  },
});

const panel = new InvoicePanel(panelHost, store, {
  onFocusComponent: (target: CameraFocusTarget, groupId?: string) => {
    const shouldAutoXray = target === 'clearance' || target === 'venting';
    store.updateViewport({
      activeFocus: target,
      highlightedGroupId: groupId ?? null,
      xrayMode: shouldAutoXray ? true : store.getState().viewport.xrayMode,
    });
    engine.focusOn(target);
  },
  onPrintInvoice: () => {
    populatePrintSheet(store.getState());
    window.print();
  },
  onNotify: showToast,
});

function populatePrintSheet(state: AppState): void {
  const { resolved, invoice } = state;
  const stillUrl = engine.captureStillDataUrl();
  const fmt = (n: number) =>
    `${n < 0 ? '-' : ''}$${Math.abs(n).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  printHost.innerHTML = `
    <div class="print-sheet-wrap">
      <div class="print-header">
        <div>
          <div style="font-family:var(--font-display);font-style:italic;font-size:28px;">McLean’s Hearth</div>
          <div style="font-family:var(--font-label);letter-spacing:0.14em;font-size:11px;text-transform:uppercase;">
            Northern Virginia & Washington DC · Interactive 3D Fireplace Specification & Invoice
          </div>
        </div>
        <div style="text-align:right;font-family:var(--font-mono);font-size:12px;">
          <div><strong>${invoice.invoiceId}</strong> · ${invoice.status.toUpperCase()}</div>
          <div>Issued: ${invoice.issueDate} · Terms: ${invoice.terms}</div>
          <div>Bill To: ${invoice.customerName} (${invoice.propertyAddress})</div>
        </div>
      </div>

      <img class="print-hero" src="${stillUrl}" alt="Configured 3D fireplace render" />

      <div class="print-specs">
        <div><strong>APPLIANCE</strong><br/>${resolved.product.name}</div>
        <div><strong>GLASS / LAYOUT</strong><br/>${resolved.dimensions.glassWidthIn}" × ${resolved.dimensions.glassHeightIn}" (${resolved.layout})</div>
        <div><strong>ROUGH FRAMING</strong><br/>${resolved.dimensions.framingWidthIn}" W × ${resolved.dimensions.framingHeightIn}" H × ${resolved.dimensions.framingDepthIn}" D</div>
        <div><strong>TV CLEARANCE</strong><br/>${resolved.activeTvClearanceIn}" above opening</div>
      </div>

      <table class="invoice-table">
        <thead>
          <tr>
            <th>SKU</th>
            <th>Description</th>
            <th class="num">Qty</th>
            <th class="num">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${resolved.lines
            .map(
              (l) => `
              <tr>
                <td style="font-family:var(--font-mono);font-size:10px;">${l.sku}</td>
                <td>${l.description}</td>
                <td class="num">${l.qty} ${l.unit}</td>
                <td class="num">${fmt(l.unitPrice * l.qty)}</td>
              </tr>`
            )
            .join('')}
        </tbody>
      </table>

      <div class="totals-box">
        <div class="totals-line"><span>Equipment & Venting</span><span>${fmt(resolved.equipmentSubtotal)}</span></div>
        <div class="totals-line"><span>Installation & Commissioning</span><span>${fmt(resolved.installSubtotal)}</span></div>
        ${
          invoice.taxRatePercent > 0
            ? `<div class="totals-line"><span>Sales Tax (${invoice.taxRatePercent}%)</span><span>${fmt(resolved.taxAmount)}</span></div>`
            : ''
        }
        <div class="totals-line grand"><span>Total</span><span>${fmt(resolved.total)}</span></div>
        <div class="totals-line"><span>Deposit (${invoice.depositPercent}%)</span><span>${fmt(resolved.depositAmount)}</span></div>
        <div class="totals-line"><span>Balance Due</span><span>${fmt(resolved.balanceDue)}</span></div>
      </div>

      <div class="tech-notes">
        <p><strong>Interactive 3D Version:</strong> Open your digital invoice link to orbit in 3D, toggle X-Ray framing clearances, or preview in iPhone AR.</p>
        <p>${resolved.product.verifiedSpecNote}</p>
      </div>
    </div>
  `;
}

let lastProductId = '';
let lastLayout = '';

function syncApp(state: AppState, isInitial = false): void {
  engine.applyConfiguration(state.resolved);
  engine.setFlameOn(state.viewport.flameOn);
  engine.setLightingMode(state.viewport.lightingMode);
  engine.setXrayMode(state.viewport.xrayMode);

  if (
    isInitial ||
    state.productId !== lastProductId ||
    state.resolved.layout !== lastLayout
  ) {
    lastProductId = state.productId;
    lastLayout = state.resolved.layout;
    engine.focusOn('overview', isInitial);
  }

  hud.render(state);
  panel.render(state);
}

// Keyboard shortcuts matching Ember Engine v2 ergonomics
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  if (e.key === 'Escape') {
    engine.focusOn('overview');
  } else if (e.key.toLowerCase() === 'f') {
    store.updateViewport({ flameOn: !store.getState().viewport.flameOn });
  } else if (e.key.toLowerCase() === 'x') {
    store.updateViewport({ xrayMode: !store.getState().viewport.xrayMode });
  }
});

// Keep printed view fresh even if user presses Ctrl+P directly
window.addEventListener('beforeprint', () => {
  populatePrintSheet(store.getState());
});

store.subscribe((next) => syncApp(next, false));
syncApp(store.getState(), true);
