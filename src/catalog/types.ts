export type BrandLine = 'fpx-linear' | 'davinci';

export type GeometryLayout =
  | 'single-sided'
  | 'see-thru'
  | 'bay-3-sided'
  | 'corner-left'
  | 'corner-right';

export type CameraFocusTarget =
  | 'overview'
  | 'firebox'
  | 'media'
  | 'fireback'
  | 'face'
  | 'clearance'
  | 'venting';

export type InvoiceCategory = 'equipment' | 'accessory' | 'venting' | 'installation';

export interface OptionVisual {
  /** Hex color swatch shown in UI and/or applied to 3D material */
  swatchHex?: string;
  /** Material key resolved by ProceduralMaterials.ts */
  materialKey?: string;
  /** Numeric parameter overrides (e.g., DaVinci modular length/height in inches) */
  widthIn?: number;
  heightIn?: number;
  layout?: GeometryLayout;
  /** Flame/Ember shader controls */
  underlightHex?: string;
  underlightIntensity?: number;
  mediaStyle?: 'glass' | 'driftwood' | 'birch' | 'stones';
  faceStyle?: 'clean' | 'shadowbox' | 'artisan' | 'trim';
  /** Clearance & architectural feature toggles */
  coolSmartKit?: boolean;
  exteriorWindowKit?: boolean;
}

export interface CatalogOption {
  id: string;
  label: string;
  subtitle?: string;
  /** Placeholder Travis SKU format — replace with dealer price book SKUs before live quoting */
  sku: string;
  /** Sample USD price — replace with dealer price book before live quoting */
  price: number;
  category: InvoiceCategory;
  taxable: boolean;
  focusTarget: CameraFocusTarget;
  visual?: OptionVisual;
  /** Compatibility rules */
  requires?: Record<string, string[]>;
  excludes?: Record<string, string[]>;
  /** Auto-added companion invoice items when this option is selected */
  autoAdds?: Array<{
    sku: string;
    description: string;
    price: number;
    category: InvoiceCategory;
    taxable: boolean;
    focusTarget: CameraFocusTarget;
  }>;
}

export interface OptionGroup {
  id: string;
  label: string;
  stepTag: string;
  focusTarget: CameraFocusTarget;
  options: CatalogOption[];
}

export interface ApplianceDimensions {
  /** Glass viewing width in inches */
  glassWidthIn: number;
  /** Glass viewing height in inches */
  glassHeightIn: number;
  /** Firebox interior depth in inches */
  depthIn: number;
  /** Minimum rough framing width in inches */
  framingWidthIn: number;
  /** Minimum rough framing height in inches */
  framingHeightIn: number;
  /** Minimum rough framing depth in inches */
  framingDepthIn: number;
  /** Non-combustible board height above viewing opening in inches (0 for DaVinci zero-clearance) */
  nonCombustibleAboveIn: number;
  /** Minimum TV / combustible mantel clearance above opening without CoolSmart (inches) */
  baseTvClearanceIn: number;
  /** Minimum TV / combustible mantel clearance with CoolSmart TV Wall kit (inches) */
  coolSmartTvClearanceIn: number;
}

export interface FireplaceProduct {
  id: string;
  brandLine: BrandLine;
  brandLabel: string;
  name: string;
  tagline: string;
  baseSku: string;
  /** Sample USD base unit price — replace with Travis dealer price book */
  basePrice: number;
  btuRange: string;
  heatingCapacity: string;
  safeTouchGlass: boolean;
  zeroClearance: boolean;
  verifiedSpecNote: string;
  baseDimensions: ApplianceDimensions;
  defaultLayout: GeometryLayout;
  defaultSelections: Record<string, string>;
  groups: OptionGroup[];
}

export interface ResolvedInvoiceLine {
  id: string;
  sku: string;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  taxable: boolean;
  category: InvoiceCategory;
  focusTarget: CameraFocusTarget;
  /** Which option group produced this line, for bidirectional highlighting */
  sourceGroupId?: string;
}

export interface ResolvedConfiguration {
  product: FireplaceProduct;
  selections: Record<string, CatalogOption>;
  layout: GeometryLayout;
  dimensions: ApplianceDimensions;
  activeTvClearanceIn: number;
  coolSmartActive: boolean;
  underlightHex: string;
  underlightIntensity: number;
  mediaStyle: 'glass' | 'driftwood' | 'birch' | 'stones';
  mediaHex: string;
  firebackMaterialKey: string;
  faceStyle: 'clean' | 'shadowbox' | 'artisan' | 'trim';
  faceMaterialKey: string;
  wallMaterialKey: string;
  lines: ResolvedInvoiceLine[];
  equipmentSubtotal: number;
  installSubtotal: number;
  taxableSubtotal: number;
  subtotal: number;
  taxAmount: number;
  total: number;
  depositAmount: number;
  balanceDue: number;
  notes: string[];
}
