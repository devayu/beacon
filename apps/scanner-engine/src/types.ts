export interface ScanOptions {
  timeout?: number;
  waitUntil?: "load" | "domcontentloaded" | "networkidle";
  includeSelectors?: string[];
  excludeSelectors?: string[];
  disableRules?: string[];
  tags?: string[];
  viewport?: { width: number; height: number };
  userAgent?: string;
  screenshot?: boolean;
  highlightViolations?: boolean;
  inMemoryScreenshots?: boolean;
  outputDir?: string;
  colorScheme?: "light" | "dark" | "both" | "no-preference";
  reducedMotion?: "reduce" | "no-preference";
  cookies?: Array<{
    name: string;
    value: string;
    domain?: string;
    path?: string;
  }>;
  localStorage?: Record<string, string>;
}

export interface ElementBox {
  x: number;
  y: number;
  w: number;
  h: number;
  pw: number;
  ph: number;
}

export interface ViolationNode {
  html: string;
  target: string[];
  failureSummary: string;
  /** Element position in the full-page capture, in CSS pixels. pw/ph are the page size. */
  box?: ElementBox;
  /** Theme in which this node failed when dual-theme scanning is enabled. */
  colorScheme?: "light" | "dark";
  /** Compact diagnostic check metadata from axe-core (contrast ratios, colors, etc.). */
  checkData?: Record<string, unknown>;
}

export interface AccessibilityViolation {
  id: string;
  impact: "minor" | "moderate" | "serious" | "critical";
  description: string;
  help: string;
  helpUrl: string;
  tags?: string[];
  nodes: ViolationNode[];
}

export interface ScreenshotAsset {
  path?: string;
  name: string;
  buffer?: Buffer;
}

export type ScreenshotPaths = Partial<Record<"original" | "thumbnail" | "violations", ScreenshotAsset>>;

export interface ScanResult {
  url: string;
  timestamp: string;
  violations: AccessibilityViolation[];
  possibleViolations: AccessibilityViolation[];
  passes: number;
  incomplete: number;
  inapplicable: number;
  testEnvironment: {
    userAgent: string;
    viewport: { width: number; height: number };
    pageTitle?: string;
    favicon?: string;
    colorSchemesTested?: Array<"light" | "dark">;
  };
  screenshotPaths?: ScreenshotPaths;
}

export interface DarkModeInfo {
  cssMediaQuery: boolean;
  localStorage: string[];
  cookies: string[];
  dataAttributes: Array<{
    tag: string;
    attribute: string | null;
  }>;
  bodyClasses: string[];
  htmlClasses: string[];
}

export interface ReportSummary {
  totalUrls: number;
  totalViolations: number;
  criticalViolations: number;
  seriousViolations: number;
  averageViolationsPerPage: string | number;
  scanTimestamp: string;
}

export interface Report {
  summary: ReportSummary;
  results: ScanResult[];
}

export const MOBILE_VIEWPORTS = {
  iPhoneSE: { width: 375, height: 667 },
  iPhone12: { width: 390, height: 844 },
  iPad: { width: 768, height: 1024 },
  androidPhone: { width: 360, height: 640 },
} as const;
