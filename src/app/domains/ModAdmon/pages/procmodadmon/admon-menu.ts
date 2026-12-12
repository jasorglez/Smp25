const ROUTE_BY_PERMISSION: Record<string, string> = {
  dashboard: 'dashmodadmon',
  'dashboard-hco': 'dashboard-hco',
  setup: 'setup',
  bank: 'page01',
  transfers: 'transferencias',
  aportaciones: 'aportaciones',
  income: 'income',
  expend: 'expend',
  'expend-rapido': 'expend-rapido',
  'control-diario-ia': 'control-diario-ia',
  'stakeholder-expend': 'stakeholder-expend',
  customer: 'page02',
  providers: 'providers-st',
  electronic_invoice: 'page04',
  accounting_accounts: 'cuentas-contables',
  catalogs: 'catalogs',
  saldos: 'saldos',
  suscripcion: 'suscripcion',
};

const ICON_BY_PERMISSION: Record<string, string> = {
  dashboard: 'bi-graph-up-arrow',
  'dashboard-hco': 'bi-speedometer2',
  setup: 'bi-gear-fill',
  bank: 'bi-bank',
  transfers: 'bi-arrow-left-right',
  aportaciones: 'bi-wallet2',
  income: 'bi-cash-coin',
  expend: 'bi-cash-stack',
  'expend-rapido': 'bi-lightning-charge-fill',
  'control-diario-ia': 'bi-robot',
  'stakeholder-expend': 'bi-person-dash-fill',
  customer: 'bi-people-fill',
  providers: 'bi-people-fill',
  electronic_invoice: 'bi-receipt-cutoff',
  accounting_accounts: 'bi-diagram-3-fill',
  catalogs: 'bi-list-ul',
  saldos: 'bi-wallet-fill',
  suscripcion: 'bi-credit-card-2-front-fill',
};

const LABEL_BY_PERMISSION: Record<string, string> = {
  dashboard: 'dashboardBi',
  'dashboard-hco': 'dashboard',
  setup: 'setting',
  bank: 'bank',
  transfers: 'modules.administration.menu.transfers',
  aportaciones: 'modules.administration.menu.contribution',
  income: 'income',
  expend: 'expend',
  'expend-rapido': 'modules.administration.menu.quickExpense',
  'control-diario-ia': 'modules.administration.menu.dailyAiControl',
  'stakeholder-expend': 'modules.administration.menu.partnerWithdrawal',
  customer: 'customer',
  providers: 'modules.administration.menu.providers',
  electronic_invoice: 'modules.administration.menu.electronicInvoicing',
  accounting_accounts: 'modules.administration.menu.accountingAccounts',
  catalogs: 'modules.administration.menu.catalogs',
  saldos: 'modules.administration.menu.balances',
  suscripcion: 'Suscripción',
};

export function adminRouteForPermission(identifier: string): string | null {
  return ROUTE_BY_PERMISSION[identifier] || null;
}

export function adminIconForPermission(identifier: string): string {
  return ICON_BY_PERMISSION[identifier] || 'bi-grid';
}

export function adminLabelForPermission(identifier: string): string {
  return LABEL_BY_PERMISSION[identifier] || identifier;
}
