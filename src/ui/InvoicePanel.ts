import { ALL_PRODUCTS, isOptionCompatible } from '../catalog/resolver';
import type { BrandLine, CameraFocusTarget } from '../catalog/types';
import { buildVaultInvoiceMarkdown } from '../state/exportVault';
import type { AppState, AppStore } from '../state/store';

export interface PanelActions {
  onFocusComponent: (target: CameraFocusTarget, groupId?: string) => void;
  onPrintInvoice: () => void;
  onNotify: (message: string) => void;
}

function fmtUsd(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}$${Math.abs(amount).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class InvoicePanel {
  private host: HTMLElement;
  private store: AppStore;
  private actions: PanelActions;
  private activeTab: 'configure' | 'invoice' = 'configure';

  constructor(host: HTMLElement, store: AppStore, actions: PanelActions) {
    this.host = host;
    this.store = store;
    this.actions = actions;
  }

  openTab(tab: 'configure' | 'invoice'): void {
    this.activeTab = tab;
    this.render(this.store.getState());
  }

  render(state: AppState): void {
    const { resolved, invoice, viewport } = state;
    const isIssued = invoice.status === 'issued';
    const scrollHost = this.host.querySelector('.pane-scroll');
    const prevScroll = scrollHost ? scrollHost.scrollTop : 0;

    this.host.innerHTML = `
      <div class="pane-header">
        <div class="header-row">
          <div>
            <div class="brand-eyebrow">McLean’s Hearth · Ember Engine</div>
            <div class="total-banner">
              <span class="label">${invoice.invoiceId} · ${isIssued ? 'Signed Invoice' : 'Live Estimate'}</span>
            </div>
          </div>
          <div style="text-align:right">
            <span class="status-pill ${isIssued ? 'issued' : ''}">
              ${isIssued ? 'ISSUED · LOCKED' : 'DRAFT · SAMPLE PRICES'}
            </span>
            <div class="total-banner" style="justify-content:flex-end;margin-top:4px">
              <span class="amount">${fmtUsd(resolved.total)}</span>
            </div>
          </div>
        </div>

        <div class="mode-tabs">
          <button class="tab-btn ${this.activeTab === 'configure' ? 'active' : ''}" data-tab="configure">
            1. Configure 3D
          </button>
          <button class="tab-btn ${this.activeTab === 'invoice' ? 'active' : ''}" data-tab="invoice">
            2. Live Invoice (${resolved.lines.length})
          </button>
        </div>
      </div>

      <div class="pane-scroll">
        ${this.activeTab === 'configure' ? this.renderConfigure(state) : this.renderInvoice(state)}
      </div>
    `;

    const nextScroll = this.host.querySelector('.pane-scroll');
    if (nextScroll) nextScroll.scrollTop = prevScroll;

    // Bind tab switches
    this.host.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.tab as 'configure' | 'invoice';
        this.render(this.store.getState());
      });
    });

    if (this.activeTab === 'configure') {
      this.bindConfigureEvents();
    } else {
      this.bindInvoiceEvents();
    }

    // Smoothly scroll highlighted group/row into view when clicked from 3D
    if (viewport.highlightedGroupId) {
      const activeEl = this.host.querySelector(
        `[data-group-highlight="${viewport.highlightedGroupId}"]`
      );
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }

  private renderConfigure(state: AppState): string {
    const { resolved, selections, invoice, viewport } = state;
    const isIssued = invoice.status === 'issued';
    const currentLine: BrandLine = resolved.product.brandLine;
    const productsInLine = ALL_PRODUCTS.filter((p) => p.brandLine === currentLine);

    const groupsHtml = resolved.product.groups
      .map((group) => {
        const selectedOpt = resolved.selections[group.id];
        const isHighlighted = viewport.highlightedGroupId === group.id;

        const optionsHtml = group.options
          .map((opt) => {
            const compat = isOptionCompatible(opt, selections);
            const isSelected = selectedOpt?.id === opt.id;
            const disabled = isIssued || !compat.valid;
            const priceLabel =
              opt.sku === 'PREVIEW-ONLY'
                ? 'Preview'
                : opt.price === 0
                  ? 'Included'
                  : opt.price > 0
                    ? `+${fmtUsd(opt.price)}`
                    : fmtUsd(opt.price);

            return `
              <button
                class="option-card ${isSelected ? 'selected' : ''}"
                data-group="${group.id}"
                data-option="${opt.id}"
                data-focus="${opt.focusTarget}"
                ${disabled ? 'disabled' : ''}
              >
                <div class="option-left">
                  ${
                    opt.visual?.swatchHex
                      ? `<span class="swatch" style="background:${opt.visual.swatchHex}"></span>`
                      : ''
                  }
                  <div>
                    <div class="option-name">${escapeHtml(opt.label)}</div>
                    <div class="option-sub">
                      ${escapeHtml(!compat.valid && compat.reason ? compat.reason : opt.subtitle || opt.sku)}
                    </div>
                  </div>
                </div>
                <div class="option-price">${priceLabel}</div>
              </button>
            `;
          })
          .join('');

        return `
          <div class="option-group ${isHighlighted ? 'highlighted' : ''}" data-group-highlight="${group.id}">
            <div class="group-head">
              <h2 class="group-title">${escapeHtml(group.label)}</h2>
              <span class="group-tag">${escapeHtml(group.stepTag)}</span>
            </div>
            <div class="option-list">${optionsHtml}</div>
          </div>
        `;
      })
      .join('');

    return `
      ${
        isIssued
          ? `<div class="locked-notice">
              This invoice is <strong>ISSUED & LOCKED</strong> (signed by ${escapeHtml(invoice.signedBy)}).
              Switch to the <strong>Live Invoice</strong> tab to unlock if revisions are required.
            </div>`
          : ''
      }

      <div class="line-switch">
        <button class="line-btn ${currentLine === 'fpx-linear' ? 'active' : ''}" data-brand-line="fpx-linear" ${isIssued ? 'disabled' : ''}>
          <span class="kicker">Travis Industries</span>
          <span class="name">FPX Linear HO GS2</span>
        </button>
        <button class="line-btn ${currentLine === 'davinci' ? 'active' : ''}" data-brand-line="davinci" ${isIssued ? 'disabled' : ''}>
          <span class="kicker">Travis Industries</span>
          <span class="name">DaVinci Custom</span>
        </button>
      </div>

      ${
        productsInLine.length > 1
          ? `<div class="model-pills">
              ${productsInLine
                .map(
                  (p) => `
                  <button
                    class="model-pill ${p.id === resolved.product.id ? 'active' : ''}"
                    data-product-id="${p.id}"
                    ${isIssued ? 'disabled' : ''}
                  >
                    ${escapeHtml(p.name.replace(' Linear', ''))} · ${p.baseDimensions.glassWidthIn}"
                  </button>`
                )
                .join('')}
            </div>`
          : ''
      }

      ${groupsHtml}
    `;
  }

  private renderInvoice(state: AppState): string {
    const { resolved, invoice, viewport } = state;
    const isIssued = invoice.status === 'issued';

    const rowsHtml = resolved.lines
      .map((line) => {
        const isActive =
          viewport.highlightedGroupId !== null &&
          line.sourceGroupId === viewport.highlightedGroupId;
        return `
          <tr
            class="invoice-row ${isActive ? 'active-row' : ''}"
            data-line-focus="${line.focusTarget}"
            data-line-group="${line.sourceGroupId ?? ''}"
            data-group-highlight="${line.sourceGroupId ?? ''}"
            title="Click to inspect this component in 3D"
          >
            <td>
              ${escapeHtml(line.description)}
              <span class="sku-code">${escapeHtml(line.sku)} · ${line.category.toUpperCase()}</span>
            </td>
            <td class="num">${line.qty} ${escapeHtml(line.unit)}</td>
            <td class="num">${fmtUsd(line.unitPrice * line.qty)}</td>
          </tr>
        `;
      })
      .join('');

    return `
      <div class="ledger-paper">
        <div class="ledger-head">
          <div>
            <h2 class="ledger-brand">McLean’s Hearth</h2>
            <div class="ledger-sub">Northern Virginia & Washington DC · Authorized Travis Industries Retail POC</div>
          </div>
          <div class="ledger-stamp ${isIssued ? 'issued' : ''}">
            ${isIssued ? 'ISSUED' : 'DRAFT'}
          </div>
        </div>

        <div class="meta-grid">
          <div class="meta-field">
            <label for="f-inv-id">Invoice #</label>
            <input id="f-inv-id" data-meta="invoiceId" value="${escapeHtml(invoice.invoiceId)}" ${isIssued ? 'disabled' : ''} />
          </div>
          <div class="meta-field">
            <label for="f-terms">Terms / Issue Date</label>
            <input id="f-terms" data-meta="terms" value="${escapeHtml(invoice.terms)} · ${invoice.issueDate}" disabled />
          </div>
          <div class="meta-field">
            <label for="f-cust">Bill To (Customer)</label>
            <input id="f-cust" data-meta="customerName" value="${escapeHtml(invoice.customerName)}" ${isIssued ? 'disabled' : ''} />
          </div>
          <div class="meta-field">
            <label for="f-addr">Property Address</label>
            <input id="f-addr" data-meta="propertyAddress" value="${escapeHtml(invoice.propertyAddress)}" ${isIssued ? 'disabled' : ''} />
          </div>
          <div class="meta-field">
            <label for="f-tax">Sales Tax % (Equipment)</label>
            <input id="f-tax" type="number" step="0.1" min="0" max="15" data-meta="taxRatePercent" value="${invoice.taxRatePercent}" ${isIssued ? 'disabled' : ''} />
          </div>
          <div class="meta-field">
            <label for="f-dep">Deposit Schedule %</label>
            <input id="f-dep" type="number" step="5" min="0" max="100" data-meta="depositPercent" value="${invoice.depositPercent}" ${isIssued ? 'disabled' : ''} />
          </div>
        </div>

        <table class="invoice-table">
          <thead>
            <tr>
              <th>Line Item (Click Row to Focus 3D)</th>
              <th class="num">Qty</th>
              <th class="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="totals-box">
          <div class="totals-line">
            <span>Equipment & Venting Subtotal</span>
            <span>${fmtUsd(resolved.equipmentSubtotal)}</span>
          </div>
          <div class="totals-line">
            <span>Installation & Commissioning</span>
            <span>${fmtUsd(resolved.installSubtotal)}</span>
          </div>
          ${
            invoice.taxRatePercent > 0
              ? `<div class="totals-line">
                  <span>Estimated Tax (${invoice.taxRatePercent}% on taxable goods)</span>
                  <span>${fmtUsd(resolved.taxAmount)}</span>
                </div>`
              : ''
          }
          <div class="totals-line grand">
            <span>Project Total (Sample Pricing)</span>
            <span>${fmtUsd(resolved.total)}</span>
          </div>
          <div class="totals-line">
            <span>Deposit Due to Order (${invoice.depositPercent}%)</span>
            <span>${fmtUsd(resolved.depositAmount)}</span>
          </div>
          <div class="totals-line">
            <span>Balance at Final Commissioning</span>
            <span>${fmtUsd(resolved.balanceDue)}</span>
          </div>
        </div>

        <div class="tech-notes">
          <strong>Architectural & Spec Notes:</strong>
          <ul>
            <li>${escapeHtml(resolved.product.verifiedSpecNote)}</li>
            ${resolved.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}
            ${
              isIssued
                ? `<li><strong>Signed & Issued by:</strong> ${escapeHtml(invoice.signedBy)}</li>`
                : `<li><strong>Shut Lane Notice:</strong> Draft only. Replace placeholder SKUs/prices with Travis dealer price book and sign before sending.</li>`
            }
          </ul>
        </div>
      </div>

      <div class="action-stack">
        <button class="action-btn primary" data-inv-action="share">
          Copy 3D Invoice Link
        </button>
        <button class="action-btn" data-inv-action="print">
          Print / Save PDF
        </button>
        <button class="action-btn" data-inv-action="vault-yaml">
          Copy Vault YAML (10.06)
        </button>
        <button class="action-btn ${isIssued ? 'danger' : ''}" data-inv-action="lock">
          ${isIssued ? 'Unlock to Draft' : 'Sign & Lock Invoice'}
        </button>
      </div>
    `;
  }

  private bindConfigureEvents(): void {
    this.host.querySelectorAll<HTMLButtonElement>('[data-brand-line]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const line = btn.dataset.brandLine as BrandLine;
        const firstInLine = ALL_PRODUCTS.find((p) => p.brandLine === line);
        if (firstInLine) {
          this.store.setProduct(firstInLine.id);
        }
      });
    });

    this.host.querySelectorAll<HTMLButtonElement>('[data-product-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.productId) {
          this.store.setProduct(btn.dataset.productId);
        }
      });
    });

    this.host.querySelectorAll<HTMLButtonElement>('[data-group][data-option]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const groupId = btn.dataset.group!;
        const optionId = btn.dataset.option!;
        const focus = btn.dataset.focus as CameraFocusTarget;
        this.store.setSelection(groupId, optionId, focus);
        this.actions.onFocusComponent(focus, groupId);
      });
    });
  }

  private bindInvoiceEvents(): void {
    // Clicking any invoice row glides the 3D camera directly to that part!
    this.host.querySelectorAll<HTMLTableRowElement>('.invoice-row').forEach((row) => {
      row.addEventListener('click', () => {
        const focus = (row.dataset.lineFocus as CameraFocusTarget) || 'overview';
        const groupId = row.dataset.lineGroup || undefined;
        this.actions.onFocusComponent(focus, groupId);
      });
    });

    // Editable invoice header fields (Draft mode)
    this.host.querySelectorAll<HTMLInputElement>('[data-meta]').forEach((input) => {
      input.addEventListener('change', () => {
        const key = input.dataset.meta!;
        if (key === 'taxRatePercent' || key === 'depositPercent') {
          const val = Math.max(0, Number(input.value) || 0);
          this.store.updateInvoiceMeta({ [key]: val });
        } else {
          this.store.updateInvoiceMeta({ [key]: input.value });
        }
      });
    });

    this.host.querySelector('[data-inv-action="share"]')?.addEventListener('click', async () => {
      const url = this.store.getShareUrl();
      try {
        await navigator.clipboard.writeText(url);
        this.actions.onNotify('Copied interactive 3D invoice URL to clipboard.');
      } catch {
        this.actions.onNotify('URL updated in browser address bar.');
      }
    });

    this.host.querySelector('[data-inv-action="print"]')?.addEventListener('click', () => {
      this.actions.onPrintInvoice();
    });

    this.host
      .querySelector('[data-inv-action="vault-yaml"]')
      ?.addEventListener('click', async () => {
        const md = buildVaultInvoiceMarkdown(this.store.getState(), this.store.getShareUrl());
        try {
          await navigator.clipboard.writeText(md);
          this.actions.onNotify('Copied Obsidian 10.06 Invoice YAML note to clipboard.');
        } catch {
          console.log(md);
          this.actions.onNotify('Logged Obsidian YAML to browser console.');
        }
      });

    this.host.querySelector('[data-inv-action="lock"]')?.addEventListener('click', () => {
      const cur = this.store.getState().invoice;
      if (cur.status === 'issued') {
        this.store.toggleIssueLock('');
        this.actions.onNotify('Invoice unlocked back to DRAFT mode.');
      } else {
        const signer = window.prompt('Sign invoice as (Shut Lane owner approval):', cur.signedBy || 'Xhoni');
        if (signer !== null) {
          this.store.toggleIssueLock(signer);
          this.actions.onNotify(`Invoice locked & issued by ${signer || 'Owner'}.`);
        }
      }
    });
  }
}
