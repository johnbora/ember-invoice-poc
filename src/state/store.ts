import { getProductById, resolveConfiguration } from '../catalog/resolver';
import type { CameraFocusTarget, ResolvedConfiguration } from '../catalog/types';

export type InvoiceStatus = 'draft' | 'issued';
export type LightingMode = 'evening' | 'daylight';

export interface InvoiceMeta {
  invoiceId: string;
  customerName: string;
  propertyAddress: string;
  issueDate: string;
  dueDate: string;
  terms: string;
  taxRatePercent: number;
  depositPercent: number;
  status: InvoiceStatus;
  signedBy: string;
  clientNote: string;
}

export interface ViewportState {
  flameOn: boolean;
  lightingMode: LightingMode;
  xrayMode: boolean;
  activeFocus: CameraFocusTarget;
  highlightedGroupId: string | null;
}

export interface AppState {
  productId: string;
  selections: Record<string, string>;
  invoice: InvoiceMeta;
  viewport: ViewportState;
  resolved: ResolvedConfiguration;
}

interface SerializedSharePayload {
  p: string;
  s: Record<string, string>;
  i: {
    id: string;
    cn: string;
    pa: string;
    st: InvoiceStatus;
    sb: string;
    tx: number;
    dp: number;
    nt: string;
  };
}

type Listener = (state: AppState) => void;

function todayIso(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function encodeBase64Url(json: string): string {
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(token: string): string {
  const padded = token.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((token.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export class AppStore {
  private state: AppState;
  private listeners = new Set<Listener>();

  constructor() {
    const initial = this.loadInitialState();
    this.state = initial;
  }

  private loadInitialState(): AppState {
    let productId = 'fpx-4415-ho-gs2';
    let selections: Record<string, string> = {};
    const invoice: InvoiceMeta = {
      invoiceId: 'IV-0001',
      customerName: 'Sample Homeowner',
      propertyAddress: 'McLean, VA',
      issueDate: todayIso(0),
      dueDate: todayIso(15),
      terms: 'Net 15',
      taxRatePercent: 0,
      depositPercent: 50,
      status: 'draft',
      signedBy: '',
      clientNote: 'Sample prototype estimate — replace catalog prices with verified Travis dealer price book.',
    };

    const hash = window.location.hash;
    const match = hash.match(/cfg=([A-Za-z0-9_-]+)/);
    if (match) {
      try {
        const parsed = JSON.parse(decodeBase64Url(match[1])) as SerializedSharePayload;
        if (parsed.p) productId = parsed.p;
        if (parsed.s) selections = parsed.s;
        if (parsed.i) {
          invoice.invoiceId = parsed.i.id || invoice.invoiceId;
          invoice.customerName = parsed.i.cn ?? invoice.customerName;
          invoice.propertyAddress = parsed.i.pa ?? invoice.propertyAddress;
          invoice.status = parsed.i.st === 'issued' ? 'issued' : 'draft';
          invoice.signedBy = parsed.i.sb ?? '';
          invoice.taxRatePercent = Number.isFinite(parsed.i.tx) ? parsed.i.tx : 0;
          invoice.depositPercent = Number.isFinite(parsed.i.dp) ? parsed.i.dp : 50;
          invoice.clientNote = parsed.i.nt ?? invoice.clientNote;
        }
      } catch {
        // Ignore malformed URL hash and fall back to defaults
      }
    }

    const product = getProductById(productId);
    const resolved = resolveConfiguration(
      product,
      selections,
      invoice.taxRatePercent,
      invoice.depositPercent
    );
    const normalizedSelections: Record<string, string> = {};
    for (const [k, v] of Object.entries(resolved.selections)) {
      normalizedSelections[k] = v.id;
    }

    return {
      productId: product.id,
      selections: normalizedSelections,
      invoice,
      viewport: {
        flameOn: true,
        lightingMode: 'evening',
        xrayMode: false,
        activeFocus: 'overview',
        highlightedGroupId: null,
      },
      resolved,
    };
  }

  getState(): AppState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(syncUrl = true): void {
    if (syncUrl) {
      this.syncHash();
    }
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private recompute(): void {
    const product = getProductById(this.state.productId);
    const resolved = resolveConfiguration(
      product,
      this.state.selections,
      this.state.invoice.taxRatePercent,
      this.state.invoice.depositPercent
    );
    const normalized: Record<string, string> = {};
    for (const [k, v] of Object.entries(resolved.selections)) {
      normalized[k] = v.id;
    }
    this.state = {
      ...this.state,
      productId: product.id,
      selections: normalized,
      resolved,
    };
  }

  setProduct(productId: string): void {
    if (this.state.invoice.status === 'issued') return;
    const product = getProductById(productId);
    this.state = {
      ...this.state,
      productId: product.id,
      selections: { ...product.defaultSelections },
      viewport: {
        ...this.state.viewport,
        activeFocus: 'overview',
        highlightedGroupId: null,
      },
    };
    this.recompute();
    this.emit(true);
  }

  setSelection(groupId: string, optionId: string, focusTarget?: CameraFocusTarget): void {
    if (this.state.invoice.status === 'issued') return;
    this.state = {
      ...this.state,
      selections: {
        ...this.state.selections,
        [groupId]: optionId,
      },
      viewport: {
        ...this.state.viewport,
        activeFocus: focusTarget ?? this.state.viewport.activeFocus,
        highlightedGroupId: groupId,
      },
    };
    this.recompute();
    this.emit(true);
  }

  updateInvoiceMeta(patch: Partial<InvoiceMeta>): void {
    this.state = {
      ...this.state,
      invoice: {
        ...this.state.invoice,
        ...patch,
      },
    };
    this.recompute();
    this.emit(true);
  }

  toggleIssueLock(signerName: string): void {
    const isIssued = this.state.invoice.status === 'issued';
    if (isIssued) {
      this.updateInvoiceMeta({ status: 'draft' });
    } else {
      this.updateInvoiceMeta({
        status: 'issued',
        signedBy: signerName.trim() || 'Xhoni — McLean’s Hearth',
      });
    }
  }

  updateViewport(patch: Partial<ViewportState>): void {
    this.state = {
      ...this.state,
      viewport: {
        ...this.state.viewport,
        ...patch,
      },
    };
    this.emit(false);
  }

  getShareUrl(): string {
    const payload: SerializedSharePayload = {
      p: this.state.productId,
      s: this.state.selections,
      i: {
        id: this.state.invoice.invoiceId,
        cn: this.state.invoice.customerName,
        pa: this.state.invoice.propertyAddress,
        st: this.state.invoice.status,
        sb: this.state.invoice.signedBy,
        tx: this.state.invoice.taxRatePercent,
        dp: this.state.invoice.depositPercent,
        nt: this.state.invoice.clientNote,
      },
    };
    const token = encodeBase64Url(JSON.stringify(payload));
    const base = window.location.href.split('#')[0];
    return `${base}#cfg=${token}`;
  }

  private syncHash(): void {
    try {
      const shareUrl = this.getShareUrl();
      const hash = '#' + shareUrl.split('#')[1];
      window.history.replaceState(null, '', hash);
    } catch {
      // Ignore history errors in restricted frames
    }
  }
}
