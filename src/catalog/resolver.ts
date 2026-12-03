import { DAVINCI_PRODUCTS } from './davinci';
import { FPX_LINEAR_PRODUCTS } from './fpxLinear';
import type {
  ApplianceDimensions,
  CatalogOption,
  FireplaceProduct,
  GeometryLayout,
  ResolvedConfiguration,
  ResolvedInvoiceLine,
} from './types';

export const ALL_PRODUCTS: FireplaceProduct[] = [
  ...FPX_LINEAR_PRODUCTS,
  ...DAVINCI_PRODUCTS,
];

export function getProductById(id: string): FireplaceProduct {
  return ALL_PRODUCTS.find((p) => p.id === id) ?? ALL_PRODUCTS[0];
}

/**
 * Checks whether an option is compatible with the current selections map.
 * Used both by the UI (to disable incompatible options with a clear hint)
 * and by the resolver (to auto-heal invalid combinations).
 */
export function isOptionCompatible(
  option: CatalogOption,
  rawSelections: Record<string, string>
): { valid: boolean; reason?: string } {
  if (option.requires) {
    for (const [groupId, allowedIds] of Object.entries(option.requires)) {
      const current = rawSelections[groupId];
      if (!allowedIds.includes(current)) {
        return {
          valid: false,
          reason: `Requires ${groupId}: ${allowedIds.join(' or ')}`,
        };
      }
    }
  }
  if (option.excludes) {
    for (const [groupId, blockedIds] of Object.entries(option.excludes)) {
      const current = rawSelections[groupId];
      if (blockedIds.includes(current)) {
        return {
          valid: false,
          reason: `Incompatible with ${current}`,
        };
      }
    }
  }
  return { valid: true };
}

/**
 * Pure deterministic rules engine:
 * Takes a product + raw selection IDs + optional taxRate / depositPct,
 * and computes exact 3D parameters, clearances, and itemized invoice lines.
 */
export function resolveConfiguration(
  product: FireplaceProduct,
  rawSelections: Record<string, string>,
  taxRatePercent = 0,
  depositPercent = 50
): ResolvedConfiguration {
  const selections: Record<string, CatalogOption> = {};
  const workingIds: Record<string, string> = {
    ...product.defaultSelections,
    ...rawSelections,
  };
  const notes: string[] = [];

  // Pass 1: resolve every group & auto-heal any incompatible selection
  for (const group of product.groups) {
    const desiredId = workingIds[group.id] ?? product.defaultSelections[group.id];
    let chosen = group.options.find((o) => o.id === desiredId) ?? group.options[0];
    const check = isOptionCompatible(chosen, workingIds);
    if (!check.valid) {
      const fallback = group.options.find((o) => isOptionCompatible(o, workingIds).valid) ?? group.options[0];
      notes.push(`Adjusted "${group.label}" to "${fallback.label}" (${check.reason}).`);
      chosen = fallback;
      workingIds[group.id] = chosen.id;
    }
    selections[group.id] = chosen;
  }

  // Pass 2: compute parametric dimensions & visual flags
  const dimensions: ApplianceDimensions = { ...product.baseDimensions };
  let layout: GeometryLayout = product.defaultLayout;
  let coolSmartActive = false;
  let underlightHex = '#E0A73F';
  let underlightIntensity = 0.9;
  let mediaStyle: 'glass' | 'driftwood' | 'birch' | 'stones' = 'glass';
  let mediaHex = '#C2C8CE';
  let firebackMaterialKey = 'black-enamel';
  let faceStyle: 'clean' | 'shadowbox' | 'artisan' | 'trim' = 'clean';
  let faceMaterialKey = 'matte-black';
  let wallMaterialKey = 'lime-plaster';

  for (const [groupId, option] of Object.entries(selections)) {
    const v = option.visual;
    if (!v) continue;
    if (v.layout) layout = v.layout;
    if (typeof v.widthIn === 'number') {
      dimensions.glassWidthIn = v.widthIn;
      dimensions.framingWidthIn = v.widthIn + 6;
    }
    if (typeof v.heightIn === 'number') {
      dimensions.glassHeightIn = v.heightIn;
      dimensions.framingHeightIn = v.heightIn + 28;
    }
    if (typeof v.coolSmartKit === 'boolean') coolSmartActive = v.coolSmartKit;
    if (v.underlightHex !== undefined) underlightHex = v.underlightHex;
    if (typeof v.underlightIntensity === 'number') underlightIntensity = v.underlightIntensity;
    if (v.mediaStyle) {
      mediaStyle = v.mediaStyle;
      if (v.swatchHex) mediaHex = v.swatchHex;
    }
    if (groupId === 'fireback' && v.materialKey) firebackMaterialKey = v.materialKey;
    if (groupId === 'face') {
      if (v.faceStyle) faceStyle = v.faceStyle;
      if (v.materialKey) faceMaterialKey = v.materialKey;
    }
    if (groupId === 'wall' && v.materialKey) wallMaterialKey = v.materialKey;
  }

  const activeTvClearanceIn = coolSmartActive
    ? dimensions.coolSmartTvClearanceIn
    : dimensions.baseTvClearanceIn;

  // Pass 3: assemble clean, ordered invoice line items
  const lines: ResolvedInvoiceLine[] = [
    {
      id: 'base-unit',
      sku: product.baseSku,
      description: `${product.name} — Base Appliance`,
      qty: 1,
      unit: 'unit',
      unitPrice: product.basePrice,
      taxable: true,
      category: 'equipment',
      focusTarget: 'firebox',
    },
  ];

  for (const group of product.groups) {
    const opt = selections[group.id];
    if (!opt || opt.sku === 'PREVIEW-ONLY') continue;

    // Show non-zero options, plus key architectural selections (layout, span, glass, fuel) even at $0
    const alwaysShowGroup = ['layout', 'length', 'glassHeight', 'fuel', 'fireback', 'face'].includes(
      group.id
    );
    if (opt.price !== 0 || alwaysShowGroup) {
      lines.push({
        id: `opt-${group.id}-${opt.id}`,
        sku: opt.sku,
        description: `${group.label}: ${opt.label}`,
        qty: 1,
        unit: opt.category === 'installation' ? 'job' : 'ea',
        unitPrice: opt.price,
        taxable: opt.taxable,
        category: opt.category,
        focusTarget: opt.focusTarget,
        sourceGroupId: group.id,
      });
    }

    if (opt.autoAdds) {
      for (const extra of opt.autoAdds) {
        lines.push({
          id: `auto-${group.id}-${extra.sku}`,
          sku: extra.sku,
          description: extra.description,
          qty: 1,
          unit: extra.category === 'installation' ? 'job' : 'kit',
          unitPrice: extra.price,
          taxable: extra.taxable,
          category: extra.category,
          focusTarget: extra.focusTarget,
          sourceGroupId: group.id,
        });
      }
    }
  }

  const equipmentSubtotal = lines
    .filter((l) => l.category !== 'installation')
    .reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const installSubtotal = lines
    .filter((l) => l.category === 'installation')
    .reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const taxableSubtotal = lines
    .filter((l) => l.taxable)
    .reduce((sum, l) => sum + l.unitPrice * l.qty, 0);
  const subtotal = equipmentSubtotal + installSubtotal;
  const taxAmount = Math.round(taxableSubtotal * (taxRatePercent / 100) * 100) / 100;
  const total = Math.round((subtotal + taxAmount) * 100) / 100;
  const depositAmount = Math.round(total * (depositPercent / 100));
  const balanceDue = Math.round((total - depositAmount) * 100) / 100;

  if (product.zeroClearance) {
    notes.push('DaVinci Zero-Clearance + Safe Touch Glass™: combustibles may finish flush to viewing glass.');
  } else if (coolSmartActive) {
    notes.push(
      `CoolSmart TV Wall™ active: upper convective plenum reduces safe TV/mantel clearance from ${dimensions.baseTvClearanceIn}" to ${dimensions.coolSmartTvClearanceIn}".`
    );
  } else {
    notes.push(
      `Standard FPX non-combustible zone: ${dimensions.nonCombustibleAboveIn}" above opening; min ${dimensions.baseTvClearanceIn}" to TV/combustible mantel.`
    );
  }

  return {
    product,
    selections,
    layout,
    dimensions,
    activeTvClearanceIn,
    coolSmartActive,
    underlightHex,
    underlightIntensity,
    mediaStyle,
    mediaHex,
    firebackMaterialKey,
    faceStyle,
    faceMaterialKey,
    wallMaterialKey,
    lines,
    equipmentSubtotal,
    installSubtotal,
    taxableSubtotal,
    subtotal,
    taxAmount,
    total,
    depositAmount,
    balanceDue,
    notes,
  };
}
