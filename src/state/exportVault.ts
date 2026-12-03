import type { AppState } from './store';

function yamlQuote(value: string): string {
  return JSON.stringify(value);
}

/**
 * Generates an Obsidian markdown invoice note whose YAML frontmatter matches
 * McLean's Hearth `10.06 Invoice Workflow.md` (`T-Invoice`).
 *
 * Respects Shut lane: `status` is exported as `draft` and `signed_by` is left
 * blank unless the user explicitly locked and signed it in the UI.
 */
export function buildVaultInvoiceMarkdown(state: AppState, shareUrl: string): string {
  const { invoice, resolved } = state;
  const linesYaml = resolved.lines
    .map(
      (line) =>
        `  - description: ${yamlQuote(`[${line.sku}] ${line.description}`)}\n` +
        `    qty: ${line.qty}\n` +
        `    unit: ${yamlQuote(line.unit)}\n` +
        `    unit_price: ${line.unitPrice}\n` +
        `    taxable: ${line.taxable}`
    )
    .join('\n');

  const billTo = [invoice.customerName, invoice.propertyAddress].filter(Boolean);

  return `---
type: "invoice"
id: ${yamlQuote(invoice.invoiceId)}
commission: ""
customer: ${yamlQuote(invoice.customerName)}
property: ${yamlQuote(invoice.propertyAddress)}
stage: "deposit"
issue_date: ${invoice.issueDate}
due_date: ${invoice.dueDate}
terms: ${yamlQuote(invoice.terms)}
bill_to: [${billTo.map(yamlQuote).join(', ')}]
lines:
${linesYaml}
tax_rate: ${invoice.taxRatePercent > 0 ? invoice.taxRatePercent : ''}
deposit_applied: 0
amount_paid: 0
client_note: ${yamlQuote(invoice.clientNote)}
status: ${yamlQuote(invoice.status)}
signed_by: ${invoice.status === 'issued' ? yamlQuote(invoice.signedBy) : ''}
sent_on:
sent_to:
paid_on:
pdf: ""
ember_invoice_url: ${yamlQuote(shareUrl)}
tags: ["invoice", "ember-engine", "${resolved.product.brandLine}"]
---

# ${invoice.invoiceId} — ${invoice.customerName} (${resolved.product.name})

- **Brand Line:** ${resolved.product.brandLabel}
- **Configuration:** ${resolved.layout} · Glass ${resolved.dimensions.glassWidthIn}" W × ${resolved.dimensions.glassHeightIn}" H
- **Rough Framing (Verify Manual):** ${resolved.dimensions.framingWidthIn}" W × ${resolved.dimensions.framingHeightIn}" H × ${resolved.dimensions.framingDepthIn}" D
- **TV / Mantel Clearance:** ${resolved.activeTvClearanceIn}" above opening${resolved.coolSmartActive ? ' (CoolSmart TV Wall™ active)' : ''}
- **Interactive 3D Invoice Link:** ${shareUrl}

## Technical Notes
${resolved.notes.map((n) => `- ${n}`).join('\n')}
`;
}
