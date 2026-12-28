/**
 * Application navigation contract.
 * Modules navigate with these paths. Do not import another module's internals.
 */
export const ROUTES = {
  dashboard: "/",
  pos: "/pos",
  purchase: "/purchase",
  inventory: "/inventory",
  inventoryOrder: "/inventory/order",
  inventoryPurchase: "/inventory/receive",
  inventoryReceive: "/inventory/receive",
  inventoryAccessory: "/inventory/accessory",
  inventoryProcessing: "/inventory/processing", // ECO0692_ANHNT - P21 processing - 24/12/2026
  inventoryProcessingHistory: "/inventory/processing/history",
  inventoryOutbound: "/inventory/outbound",
  inventoryReturn: "/inventory/return",
  inventoryAdjust: "/inventory/adjust",
  inventoryCount: "/inventory/count",
  inventoryHistory: "/inventory/history",
  goldManagement: "/gold-management",
  labelPrint: "/label-print",
  customers: "/customers",
  customerCreate: "/customers?action=create",
  invoices: "/invoices",
  invoiceCreate: "/invoices?action=create",
  returns: "/returns",
  cashflow: "/cashflow",
  fundCash: "/fund-cash",
  fundGold: "/fund-gold",
  reports: "/reports",
  reportsRevenue: "/reports?view=revenue",
  products: "/products",
  categories: "/categories",
  employees: "/employees",
  branches: "/branches", // ECO0692_ANHNT - P22 - 25/12/2026
  branchTransfers: "/branch-transfers",
  suppliers: "/suppliers",
  settings: "/settings",
  audit: "/audit",
  workShifts: "/work-shifts",
  form02: "/form02",
  cashVouchers: "/cash-vouchers",
  vouchers: "/vouchers",
} as const;

export type AppRoute = (typeof ROUTES)[keyof typeof ROUTES];

export function invoiceDetailPath(invoiceNo: string): string {
  return `/invoices/${encodeURIComponent(invoiceNo)}`;
}
