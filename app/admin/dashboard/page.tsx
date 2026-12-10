'use client';

import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import Link from 'next/link';
import {
  DollarSign,
  ShoppingCart,
  TrendingUp,
  Package,
  Users,
  AlertTriangle,
  Receipt,
  CreditCard,
  Truck,
  RotateCcw,
  Wallet,
  HandCoins,
  Banknote,
  UserCheck,
  FileText,
  ArrowUpRight,
  ArrowDownRight,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/providers';
import { toast } from 'sonner';
import { useTranslation } from '@/hooks/use-translation';
import { BrandMark } from '@/components/brand-mark';

const fmt = (n: number) => `৳${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function formatStockValue(value: number, currencySymbol: string, locale: string) {
  const numberLocale = locale === 'bn' ? 'bn-BD' : 'en-US';
  return `${currencySymbol}${value.toLocaleString(numberLocale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function sumRows<T>(
  result: { data: T[] | null; error: { message: string } | null },
  getValue: (row: T) => unknown
): number | null {
  if (result.error) return null;
  return (result.data || []).reduce((sum, row) => sum + Number(getValue(row) || 0), 0);
}

type DashboardMetricError = {
  metric: string;
  query: string;
  error: {
    name: string | null;
    message: string;
    code: string | null;
    details: string | null;
    hint: string | null;
  };
};

type DashboardSectionState = 'ready' | 'error' | 'unavailable';

type DashboardSection =
  | 'sales30'
  | 'financialYear'
  | 'category'
  | 'topProducts'
  | 'recentSales';

type DashboardInventoryProduct = {
  stock: number | string | null;
  min_stock: number | string | null;
  categories?: { name: string | null } | null;
};

type SupabaseErrorDetails = {
  name?: string;
  message: string;
  code?: string;
  details?: string;
  hint?: string;
};

function getMetricError(metric: string, query: string, error: SupabaseErrorDetails | null) {
  if (!error) return null;
  return {
    metric,
    query,
    error: {
      name: error.name ?? null,
      message: error.message,
      code: error.code ?? null,
      details: error.details ?? null,
      hint: error.hint ?? null,
    },
  } satisfies DashboardMetricError;
}

function normalizeSupabaseError(error: unknown): SupabaseErrorDetails {
  if (error instanceof Error) {
    return { name: error.name, message: error.message };
  }
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return {
      name: 'name' in error && typeof error.name === 'string' ? error.name : undefined,
      message: error.message,
      code: 'code' in error && typeof error.code === 'string' ? error.code : undefined,
      details: 'details' in error && typeof error.details === 'string' ? error.details : undefined,
      hint: 'hint' in error && typeof error.hint === 'string' ? error.hint : undefined,
    };
  }
  return { name: 'UnknownError', message: String(error) };
}

type StatBox = {
  labelKey: string;
  value: string;
  icon: any;
  color: string;
};

export default function DashboardPage() {
  const [stats, setStats] = useState<StatBox[]>([]);
  const [sales30Chart, setSales30Chart] = useState<any[]>([]);
  const [financialYearChart, setFinancialYearChart] = useState<any[]>([]);
  const [categoryData, setCategoryData] = useState<any[]>([]);
  const [topProducts, setTopProducts] = useState<any[]>([]);
  const [recentSales, setRecentSales] = useState<any[]>([]);
  const [sectionStates, setSectionStates] = useState<Record<DashboardSection, DashboardSectionState>>({
    sales30: 'unavailable',
    financialYear: 'unavailable',
    category: 'unavailable',
    topProducts: 'unavailable',
    recentSales: 'unavailable',
  });
  const [loading, setLoading] = useState(true);
  const [permissionLoadFailed, setPermissionLoadFailed] = useState(false);
  const { user, isLoading: authLoading } = useAuth();
  const { t, locale } = useTranslation();
  const userId = user?.id;
  const sectionMessage = (section: DashboardSection) =>
    t(sectionStates[section] === 'error' ? 'dashboard.metricsLoadFailed' : 'dashboard.metricsUnavailable');

  useEffect(() => {
    if (authLoading) return;
    if (!userId) {
      setLoading(false);
      return;
    }

    let active = true;
    let requestInFlight = false;
    let refreshAfterCurrentLoad = false;

    async function loadDashboard() {
      if (requestInFlight) {
        refreshAfterCurrentLoad = true;
        return;
      }
      requestInFlight = true;
      try {
      const permissionsResult = await supabase.rpc('get_my_permissions');
      if (!active) return;

      const permissionError = permissionsResult.error
        ? getMetricError('dashboard permissions', 'rpc(get_my_permissions)', permissionsResult.error)
        : !Array.isArray(permissionsResult.data)
          || !permissionsResult.data.every((permission: unknown) => typeof permission === 'string')
          ? getMetricError('dashboard permissions', 'rpc(get_my_permissions)', {
            name: 'InvalidPermissionResponse',
            message: 'The permission RPC returned an invalid response.',
          })
          : null;

      if (permissionError) {
        setPermissionLoadFailed(true);
        console.error('[Dashboard] Failed to load metrics:', JSON.stringify([permissionError]));
        toast.error(`${t('dashboard.metricsLoadFailed')}: ${permissionError.metric} — ${permissionError.error.message}`);
        setStats([]);
        setSales30Chart([]);
        setFinancialYearChart([]);
        setCategoryData([]);
        setTopProducts([]);
        setRecentSales([]);
        setSectionStates({
          sales30: 'error',
          financialYear: 'error',
          category: 'error',
          topProducts: 'error',
          recentSales: 'error',
        });
        return;
      }

      setPermissionLoadFailed(false);
      const permissions = new Set<string>(
        permissionsResult.data.filter((permission: unknown): permission is string => typeof permission === 'string')
      );
      const allows = (...permissionKeys: string[]) =>
        permissions.has('*') || permissionKeys.some((permission) => permissions.has(permission));
      const canReadSales = allows('sales.view', 'reports.view', 'sale_returns.view');
      const canReadSalesReturnReport = allows('sales.view', 'reports.view');
      const canReadCustomers = allows('customers.view', 'pos.view', 'reports.view');
      const canReadSuppliers = allows('suppliers.view');
      const canReadExpenses = allows('expenses.view');
      const canReadPurchases = allows('purchases.view');
      const canReadPurchaseReturns = allows('purchase_returns.view');
      const canReadInventory = allows('products.view', 'pos.view', 'inventory.view', 'purchases.view');
      const canReadCategoryStock = allows('products.view', 'pos.view');
      const canReadStockValue = allows('actions.view_stock_value');
      const canReadSettings = allows('settings.view', 'pos.view');
      const canReadProfit = canReadSales
        && allows('actions.view_profit')
        && allows('actions.view_financial_reports');
      const activeProductsQuery = canReadCategoryStock
        ? supabase.from('products')
          .select('stock, min_stock, categories(name)')
          .eq('status', 'active')
          .eq('is_deleted', false)
          .returns<DashboardInventoryProduct[]>()
        : supabase.from('products')
          .select('stock, min_stock')
          .eq('status', 'active')
          .eq('is_deleted', false)
          .returns<DashboardInventoryProduct[]>();
      const skippedQuery = { data: null, error: null, count: null };

      const now = new Date();
      const todayStartDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const tomorrowStartDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const todayStart = todayStartDate.toISOString();
      const tomorrowStart = tomorrowStartDate.toISOString();
      const todayEnd = new Date(tomorrowStartDate.getTime() - 1).toISOString();
      const todayDate = [
        todayStartDate.getFullYear(),
        String(todayStartDate.getMonth() + 1).padStart(2, '0'),
        String(todayStartDate.getDate()).padStart(2, '0'),
      ].join('-');
      const last30Start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29).toISOString();
      const financialYearStartYear = now.getFullYear() - (now.getMonth() < 6 ? 1 : 0);
      const fyStart = new Date(financialYearStartYear, 6, 1).toISOString();

      const [
        todaySalesRes, todayDueSalesRes, expensesRes,
        purchasesRes, duePurchasesRes,
        saleReturnsRes, purchaseReturnsRes,
        todayCollectionsRes, todayPaymentsRes,
        customersRes, suppliersRes,
        invoicesRes, customerDueRes,
        inventoryTotalsRes, activeProductsRes, settingsRes,
        recentSalesRes, todayProfitRes,
        sales30Res, fyRes, topProdRes,
      ] = await Promise.all([
        canReadSales
          ? supabase.from('sales').select('total, sale_date').eq('status', 'completed').gte('sale_date', todayStart).lt('sale_date', tomorrowStart)
          : Promise.resolve(skippedQuery),
        canReadSales
          ? supabase.from('sales').select('total, due_amount').eq('status', 'completed').gt('due_amount', 0).gte('sale_date', todayStart).lt('sale_date', tomorrowStart)
          : Promise.resolve(skippedQuery),
        canReadExpenses
          ? supabase.from('expenses').select('total_amount').eq('date', todayDate).neq('payment_status', 'cancelled').is('deleted_at', null)
          : Promise.resolve(skippedQuery),
        canReadPurchases
          ? supabase.from('purchases').select('total').eq('status', 'received').gte('purchase_date', todayStart).lt('purchase_date', tomorrowStart)
          : Promise.resolve(skippedQuery),
        canReadPurchases
          ? supabase.from('purchases').select('total, due_amount').eq('status', 'received').eq('payment_status', 'due').gte('purchase_date', todayStart).lt('purchase_date', tomorrowStart)
          : Promise.resolve(skippedQuery),
        canReadSalesReturnReport
          ? supabase.rpc('get_sales_return_report', {
          p_date_from: todayStart,
          p_date_to: todayEnd,
          p_customer_id: null,
          p_product_ids: [],
          p_category_ids: [],
          p_brand_ids: [],
          p_units: [],
          p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          })
          : Promise.resolve(skippedQuery),
        canReadPurchaseReturns
          ? supabase.from('purchase_returns').select('total').eq('status', 'completed').gte('return_date', todayStart).lt('return_date', tomorrowStart)
          : Promise.resolve(skippedQuery),
        canReadCustomers
          ? supabase.from('customer_payments').select('amount').gte('payment_date', todayStart).lt('payment_date', tomorrowStart)
          : Promise.resolve(skippedQuery),
        canReadPurchases
          ? supabase.from('supplier_payments').select('amount').gte('payment_date', todayStart).lt('payment_date', tomorrowStart)
          : Promise.resolve(skippedQuery),
        canReadCustomers
          ? supabase.from('customers').select('id', { count: 'exact', head: true })
          : Promise.resolve(skippedQuery),
        canReadSuppliers
          ? supabase.from('suppliers').select('id', { count: 'exact', head: true })
          : Promise.resolve(skippedQuery),
        canReadSales
          ? supabase.from('sales').select('id', { count: 'exact', head: true }).eq('status', 'completed')
          : Promise.resolve(skippedQuery),
        canReadCustomers
          ? supabase.from('customers').select('total_due')
          : Promise.resolve(skippedQuery),
        canReadInventory && canReadStockValue
          ? supabase.rpc('get_dashboard_inventory_totals')
          : Promise.resolve(skippedQuery),
        canReadInventory
          ? activeProductsQuery
          : Promise.resolve(skippedQuery),
        canReadSettings
          ? supabase.from('settings').select('currency, currency_symbol').maybeSingle()
          : Promise.resolve(skippedQuery),
        canReadSales
          ? supabase.from('sales').select('*, customers(name), sale_items(*)').eq('status', 'completed').order('sale_date', { ascending: false }).limit(5)
          : Promise.resolve(skippedQuery),
        canReadProfit
          ? supabase.rpc('get_sales_profit_summary', {
          p_date_from: todayStart,
          p_date_to: todayEnd,
          p_payment_method: null,
          p_customer_id: null,
          p_status: 'completed',
          p_min_amount: null,
          p_max_amount: null,
          p_product_ids: [],
          p_category_ids: [],
          p_brand_ids: [],
          p_units: [],
          })
          : Promise.resolve(skippedQuery),
        canReadSales
          ? supabase.from('sales').select('total, sale_date').eq('status', 'completed').gte('sale_date', last30Start).order('sale_date', { ascending: true })
          : Promise.resolve(skippedQuery),
        canReadSales
          ? supabase.from('sales').select('total, sale_date').eq('status', 'completed').gte('sale_date', fyStart).order('sale_date', { ascending: true })
          : Promise.resolve(skippedQuery),
        canReadSales
          ? supabase.from('sale_items')
            .select('product_name, quantity, total, sales!inner(status)')
            .eq('sales.status', 'completed')
            .order('total', { ascending: false })
            .limit(5)
          : Promise.resolve(skippedQuery),
      ]);

      if (!active) return;
      const metricErrors = [
        getMetricError('today sales', "sales.select(total,sale_date) where status='completed' and sale_date=today", todaySalesRes.error),
        getMetricError('due sales', "sales.select(total,due_amount) where status='completed' and due_amount>0 and sale_date=today", todayDueSalesRes.error),
        getMetricError('expenses', "expenses.select(total_amount) where date=today and payment_status!='cancelled' and deleted_at is null", expensesRes.error),
        getMetricError('today collections', 'customer_payments.select(amount) where payment_date=today', todayCollectionsRes.error),
        getMetricError('today purchases', "purchases.select(total) where status='received' and purchase_date=today", purchasesRes.error),
        getMetricError('due purchases', "purchases.select(total,due_amount) where status='received' and payment_status='due' and purchase_date=today", duePurchasesRes.error),
        getMetricError('sales returns', 'rpc(get_sales_return_report)', saleReturnsRes.error),
        getMetricError('purchase returns', "purchase_returns.select(total) where status='completed' and return_date=today", purchaseReturnsRes.error),
        getMetricError('today payments', 'supplier_payments.select(amount) where payment_date=today', todayPaymentsRes.error),
        getMetricError('customers', 'customers.select(id) count exact', customersRes.error),
        getMetricError('suppliers', 'suppliers.select(id) count exact', suppliersRes.error),
        getMetricError('invoices', "sales.select(id) count exact where status='completed'", invoicesRes.error),
        getMetricError('customer balances', 'customers.select(total_due)', customerDueRes.error),
        getMetricError('inventory totals', 'rpc(get_dashboard_inventory_totals)', inventoryTotalsRes.error),
        getMetricError('active inventory products', "products.select(stock,min_stock,categories(name)) where status='active' and is_deleted=false", activeProductsRes.error),
        getMetricError('store currency', 'settings.select(currency,currency_symbol).maybeSingle()', settingsRes.error),
        getMetricError('recent sales', "sales.select(*,customers(name),sale_items(*)) where status='completed' limit 5", recentSalesRes.error),
        getMetricError('sales profit', 'rpc(get_sales_profit_summary)', todayProfitRes.error),
        getMetricError('30-day sales chart', "sales.select(total,sale_date) where status='completed' and sale_date>=30-days-ago", sales30Res.error),
        getMetricError('financial-year sales chart', "sales.select(total,sale_date) where status='completed' and sale_date>=financial-year-start", fyRes.error),
        getMetricError('top products', "sale_items.select(product_name,quantity,total) joined to completed sales", topProdRes.error),
      ].filter((entry): entry is DashboardMetricError => entry !== null);
      if (metricErrors.length > 0) {
        console.error('[Dashboard] Failed to load metrics:', JSON.stringify(metricErrors));
        toast.error(`${t('dashboard.metricsLoadFailed')}: ${metricErrors[0].metric} — ${metricErrors[0].error.message}`);
      }

      const todaySales = canReadSales ? sumRows(todaySalesRes, (sale) => sale.total) : null;
      const todayDueSales = canReadSales ? sumRows(todayDueSalesRes, (sale) => sale.due_amount) : null;
      const expenses = canReadExpenses ? sumRows(expensesRes, (expense) => expense.total_amount) : null;
      const income = canReadCustomers ? sumRows(todayCollectionsRes, (payment) => payment.amount) : null;
      const totalPurchases = canReadPurchases ? sumRows(purchasesRes, (purchase) => purchase.total) : null;
      const duePurchases = canReadPurchases ? sumRows(duePurchasesRes, (purchase) => purchase.due_amount || purchase.total) : null;
      const returnReport = !canReadSalesReturnReport || saleReturnsRes.error
        ? null
        : saleReturnsRes.data as {
          total_return: number;
          profit_reversal: number;
        } | null;
      const saleReturns = returnReport ? Number(returnReport.total_return || 0) : null;
      const purchaseReturns = canReadPurchaseReturns ? sumRows(purchaseReturnsRes, (row) => row.total) : null;
      const todayCollections = income;
      const todayPayments = canReadPurchases ? sumRows(todayPaymentsRes, (payment) => payment.amount) : null;
      const activeProducts = !canReadInventory || activeProductsRes.error
        ? null
        : activeProductsRes.data || [];
      const inventoryTotals = !canReadInventory || inventoryTotalsRes.error
        ? null
        : inventoryTotalsRes.data?.[0] || null;
      const stockCount = activeProducts?.reduce(
        (sum, product) => sum + Number(product.stock || 0),
        0
      ) ?? null;
      const stockValue = !canReadInventory || !canReadStockValue || inventoryTotalsRes.error
        ? null
        : inventoryTotals?.stock_value == null
          ? null
          : Number(inventoryTotals.stock_value);
      const totalProducts = activeProducts?.length ?? null;
      const lowStockProducts = activeProducts?.filter((product) =>
        Number(product.min_stock) > 0
        && Number(product.stock) > 0
        && Number(product.stock) <= Number(product.min_stock)
      ).length ?? null;
      const outOfStockProducts = activeProducts?.filter((product) => Number(product.stock) <= 0).length ?? null;
      const currencySymbol = !canReadSettings || settingsRes.error
        ? ''
        : settingsRes.data?.currency_symbol?.trim()
          || (settingsRes.data?.currency === 'BDT' ? '৳' : settingsRes.data?.currency || '৳');
      const totalCustomerDue = canReadCustomers ? sumRows(customerDueRes, (customer) => customer.total_due) : null;
      const netProfit = !canReadProfit || todayProfitRes.error
        ? null
        : returnReport
          && expenses !== null
          ? Number(todayProfitRes.data || 0) - Number(returnReport.profit_reversal || 0) - expenses
          : null;

      const statBoxes: StatBox[] = [
        { labelKey: 'dashboard.todayTotalSales', value: todaySales === null ? '—' : fmt(todaySales), icon: ShoppingCart, color: 'from-amber-500 to-orange-600' },
        { labelKey: 'dashboard.netSales', value: saleReturns === null || todaySales === null ? '—' : fmt(todaySales - saleReturns), icon: ShoppingCart, color: 'from-slate-800 to-black' },
        { labelKey: 'dashboard.netProfit', value: netProfit === null ? '—' : fmt(netProfit), icon: TrendingUp, color: 'from-emerald-500 to-green-600' },
        { labelKey: 'dashboard.dueSales', value: todayDueSales === null ? '—' : fmt(todayDueSales), icon: CreditCard, color: 'from-amber-500 to-orange-600' },
        { labelKey: 'dashboard.expenses', value: expenses === null ? '—' : fmt(expenses), icon: CreditCard, color: 'from-rose-500 to-pink-600' },
        { labelKey: 'dashboard.income', value: income === null ? '—' : fmt(income), icon: HandCoins, color: 'from-teal-500 to-cyan-600' },
        { labelKey: 'dashboard.totalPurchases', value: totalPurchases === null ? '—' : fmt(totalPurchases), icon: Truck, color: 'from-blue-500 to-indigo-600' },
        { labelKey: 'dashboard.duePurchases', value: duePurchases === null ? '—' : fmt(duePurchases), icon: Truck, color: 'from-violet-500 to-purple-600' },
        { labelKey: 'dashboard.salesReturns', value: saleReturns === null ? '—' : fmt(saleReturns), icon: RotateCcw, color: 'from-orange-500 to-red-600' },
        { labelKey: 'dashboard.purchaseReturns', value: purchaseReturns === null ? '—' : fmt(purchaseReturns), icon: RotateCcw, color: 'from-red-500 to-rose-600' },
        { labelKey: 'dashboard.todayCollections', value: todayCollections === null ? '—' : fmt(todayCollections), icon: Wallet, color: 'from-green-500 to-emerald-600' },
        { labelKey: 'dashboard.todayPayments', value: todayPayments === null ? '—' : fmt(todayPayments), icon: Banknote, color: 'from-cyan-500 to-blue-600' },
        { labelKey: 'dashboard.stockQuantity', value: stockCount === null ? '—' : stockCount.toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US'), icon: Package, color: 'from-amber-600 to-yellow-600' },
        { labelKey: 'dashboard.stockValue', value: stockValue === null ? '—' : formatStockValue(stockValue, currencySymbol, locale), icon: DollarSign, color: 'from-lime-500 to-green-600' },
        { labelKey: 'dashboard.totalProducts', value: totalProducts === null ? '—' : totalProducts.toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US'), icon: Package, color: 'from-indigo-500 to-blue-600' },
        { labelKey: 'dashboard.lowStock', value: lowStockProducts === null ? '—' : lowStockProducts.toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US'), icon: AlertTriangle, color: 'from-amber-500 to-orange-600' },
        { labelKey: 'dashboard.outOfStock', value: outOfStockProducts === null ? '—' : outOfStockProducts.toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US'), icon: Package, color: 'from-rose-500 to-red-600' },
        { labelKey: 'dashboard.totalCustomers', value: !canReadCustomers || customersRes.error ? '—' : (customersRes.count || 0).toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US'), icon: Users, color: 'from-teal-600 to-cyan-700' },
        { labelKey: 'dashboard.totalSuppliers', value: !canReadSuppliers || suppliersRes.error ? '—' : (suppliersRes.count || 0).toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US'), icon: Truck, color: 'from-indigo-500 to-blue-600' },
        { labelKey: 'dashboard.totalInvoices', value: !canReadSales || invoicesRes.error ? '—' : (invoicesRes.count || 0).toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US'), icon: FileText, color: 'from-slate-600 to-gray-700' },
        { labelKey: 'dashboard.totalCustomerDue', value: totalCustomerDue === null ? '—' : fmt(totalCustomerDue), icon: UserCheck, color: 'from-pink-500 to-rose-600' },
      ];

      if (!active) return;
      setStats(statBoxes);
      setRecentSales(recentSalesRes.data || []);
      setSectionStates({
        sales30: !canReadSales ? 'unavailable' : sales30Res.error ? 'error' : 'ready',
        financialYear: !canReadSales ? 'unavailable' : fyRes.error ? 'error' : 'ready',
        category: !canReadCategoryStock ? 'unavailable' : activeProductsRes.error ? 'error' : 'ready',
        topProducts: !canReadSales ? 'unavailable' : topProdRes.error ? 'error' : 'ready',
        recentSales: !canReadSales ? 'unavailable' : recentSalesRes.error ? 'error' : 'ready',
      });

      const days30: any[] = [];
      if (canReadSales && !sales30Res.error) {
        for (let i = 29; i >= 0; i--) {
          const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
          const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000);
          const daySales = (sales30Res.data || []).filter(
            (sale) => new Date(sale.sale_date) >= dayStart && new Date(sale.sale_date) < dayEnd
          );
          const dayTotal = daySales.reduce((sum, sale) => sum + Number(sale.total), 0);
          days30.push({
            date: dayStart.toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-US', { day: 'numeric', month: 'short' }),
            sales: Math.round(dayTotal * 100) / 100,
          });
        }
      }
      setSales30Chart(days30);

      const fyData: any[] = [];
      if (canReadSales && !fyRes.error) {
        const months = Array.from({ length: 12 }, (_, index) =>
          new Date(financialYearStartYear, 6 + index, 1).toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-US', { month: 'short' })
        );
        fyData.push(...months.map((month) => ({ month, sales: 0 })));
        (fyRes.data || []).forEach((sale) => {
          const date = new Date(sale.sale_date);
          let monthIndex = date.getMonth() - 6;
          if (monthIndex < 0) monthIndex += 12;
          if (monthIndex >= 0 && monthIndex < 12) {
            fyData[monthIndex].sales += Number(sale.total);
          }
        });
      }
      setFinancialYearChart(fyData);

      const catMap: Record<string, number> = {};
      if (canReadCategoryStock && !activeProductsRes.error) {
        (activeProductsRes.data || []).forEach((product) => {
          const categoryName = product.categories?.name || 'Other';
          catMap[categoryName] = (catMap[categoryName] || 0) + Number(product.stock || 0);
        });
      }
      const colors = ['hsl(142, 71%, 45%)', 'hsl(173, 58%, 39%)', 'hsl(197, 37%, 24%)', 'hsl(43, 74%, 66%)', 'hsl(27, 87%, 67%)', 'hsl(0, 84%, 60%)', 'hsl(280, 65%, 60%)', 'hsl(210, 80%, 56%)'];
      setCategoryData(
        Object.entries(catMap).map(([name, value], i) => ({ name, value, color: colors[i % colors.length] }))
      );

      setTopProducts(
        (topProdRes.data || []).map((item: any) => ({
          name: item.product_name,
          quantity: Number(item.quantity),
          revenue: Number(item.total),
        }))
      );

      } catch (error) {
        setPermissionLoadFailed(false);
        const requestError = getMetricError(
          'dashboard request',
          'dashboard Supabase queries',
          normalizeSupabaseError(error)
        );
        if (requestError) {
          console.error('[Dashboard] Failed to load metrics:', JSON.stringify([requestError]));
          toast.error(`${t('dashboard.metricsLoadFailed')}: ${requestError.metric} — ${requestError.error.message}`);
        }
        setStats([]);
        setSales30Chart([]);
        setFinancialYearChart([]);
        setCategoryData([]);
        setTopProducts([]);
        setRecentSales([]);
        setSectionStates({
          sales30: 'error',
          financialYear: 'error',
          category: 'error',
          topProducts: 'error',
          recentSales: 'error',
        });
      } finally {
        requestInFlight = false;
        if (active) {
          setLoading(false);
          if (refreshAfterCurrentLoad) {
            refreshAfterCurrentLoad = false;
            void loadDashboard();
          }
        }
      }
    }
    void loadDashboard();
    let refreshTimeout: number | null = null;
    const scheduleDashboardRefresh = () => {
      if (refreshTimeout !== null) window.clearTimeout(refreshTimeout);
      refreshTimeout = window.setTimeout(() => {
        refreshTimeout = null;
        void loadDashboard();
      }, 400);
    };
    const channel = supabase.channel(`dashboard-${userId}`);
    [
      'sales',
      'sale_items',
      'expenses',
      'customer_payments',
      'purchases',
      'supplier_payments',
      'sale_returns',
      'purchase_returns',
      'products',
      'stock_reconciliations',
      'stock_adjustments',
      'settings',
      'customers',
      'suppliers',
      'categories',
      'employees',
    ].forEach((table) => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, scheduleDashboardRefresh);
    });
    channel.subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        console.error('[Dashboard] Realtime refresh subscription failed:', status);
      }
    });
    const intervalId = window.setInterval(() => void loadDashboard(), 60_000);
    const handleFocus = () => { void loadDashboard(); };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void loadDashboard();
    };
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      if (refreshTimeout !== null) window.clearTimeout(refreshTimeout);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void supabase.removeChannel(channel);
    };
  }, [authLoading, userId, locale, t]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i} className="p-4 h-24 animate-pulse bg-muted/50" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="p-6 h-80 animate-pulse bg-muted/50" />
          <Card className="p-6 h-80 animate-pulse bg-muted/50" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {permissionLoadFailed && (
        <p role="alert" className="text-sm text-destructive">
          {t('dashboard.metricsLoadFailed')}
        </p>
      )}
      {/* Welcome banner */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-slate-800 to-black p-6 sm:p-8"
      >
        <div className="absolute top-0 right-0 w-64 h-64 bg-amber-400/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
        <div className="relative flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <BrandMark className="h-6 w-auto" />
              <span className="text-amber-400 text-sm font-medium">Nirvul POS</span>
            </div>
            <h2 className="text-2xl font-bold font-heading text-white mb-1">
              {t('dashboard.welcomeName', { name: typeof user?.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : user?.email || t('dashboard.there') })}
            </h2>
            <p className="text-slate-300">
              {t('dashboard.storeToday')}
            </p>
          </div>
          <div className="flex gap-3">
            <Button asChild variant="secondary" className="bg-white/10 text-white hover:bg-white/20 border-0">
              <Link href="/admin/reports">{t('dashboard.viewReports')}</Link>
            </Button>
            <Button asChild className="bg-amber-500 text-slate-900 hover:bg-amber-400">
              <Link href="/admin/pos">{t('dashboard.newSale')}</Link>
            </Button>
          </div>
        </div>
      </motion.div>

      {/* Dashboard stat boxes */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
        {stats.map((stat, i) => (
          <motion.div
            key={stat.labelKey}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: i * 0.03 }}
          >
            <Card className="p-4 hover:shadow-lg transition-shadow">
              <div className="flex items-start gap-3">
                <div className={`w-10 h-10 rounded-lg bg-gradient-to-br ${stat.color} flex items-center justify-center shrink-0`}>
                  <stat.icon className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground truncate">{t(stat.labelKey)}</p>
                  <p className="text-lg font-bold font-heading mt-0.5">{stat.value}</p>
                </div>
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Sales Last 30 Days */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.3 }}
        >
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold font-heading">{t('dashboard.salesLast30Days')}</h3>
              </div>
              <Badge variant="secondary" className="bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                {t('dashboard.days30')}
              </Badge>
            </div>
            {sectionStates.sales30 === 'ready' ? (
              <ResponsiveContainer width="100%" height={280}>
                <AreaChart data={sales30Chart}>
                  <defs>
                    <linearGradient id="color30Sales" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(38, 92%, 50%)" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="hsl(38, 92%, 50%)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="date" stroke="hsl(var(--muted-foreground))" fontSize={10} interval={4} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }}
                  />
                  <Area type="monotone" dataKey="sales" stroke="hsl(38, 92%, 50%)" strokeWidth={2} fill="url(#color30Sales)" />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-[280px] text-muted-foreground text-sm">
                {sectionMessage('sales30')}
              </div>
            )}
          </Card>
        </motion.div>

        {/* Sales Current Financial Year */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.35 }}
        >
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold font-heading">{t('dashboard.financialYearSales')}</h3>
              </div>
              <Badge variant="secondary" className="bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
                {t('dashboard.annual')}
              </Badge>
            </div>
            {sectionStates.financialYear === 'ready' ? (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={financialYearChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <Tooltip
                    contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }}
                  />
                  <Bar dataKey="sales" fill="hsl(142, 71%, 45%)" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-[280px] text-muted-foreground text-sm">
                {sectionMessage('financialYear')}
              </div>
            )}
          </Card>
        </motion.div>
      </div>

      {/* Bottom row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Stock by Category */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.4 }}
        >
          <Card className="p-6">
            <h3 className="font-semibold font-heading mb-1">{t('dashboard.stockByCategory')}</h3>
            <p className="text-sm text-muted-foreground mb-4">{t('dashboard.inventoryDistribution')}</p>
            {sectionStates.category === 'ready' ? (
              <>
                <ResponsiveContainer width="100%" height={200}>
                  <PieChart>
                    <Pie data={categoryData} cx="50%" cy="50%" innerRadius={45} outerRadius={75} paddingAngle={3} dataKey="value">
                      {categoryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="space-y-1.5 mt-2">
                  {categoryData.slice(0, 5).map((cat) => (
                    <div key={cat.name} className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2">
                        <div className="w-3 h-3 rounded-full" style={{ backgroundColor: cat.color }} />
                        <span className="text-muted-foreground">{cat.name}</span>
                      </div>
                      <span className="font-medium">{cat.value}</span>
                    </div>
                  ))}
                  {categoryData.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">{t('common.noData')}</p>}
                </div>
              </>
            ) : (
              <div className="flex items-center justify-center h-[240px] text-muted-foreground text-sm">
                {sectionMessage('category')}
              </div>
            )}
          </Card>
        </motion.div>

        {/* Top Selling Products */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.45 }}
        >
          <Card className="p-6">
            <h3 className="font-semibold font-heading mb-4">{t('dashboard.topProducts')}</h3>
            {sectionStates.topProducts !== 'ready' ? (
              <div className="flex items-center justify-center h-[240px] text-muted-foreground text-sm">
                {sectionMessage('topProducts')}
              </div>
            ) : topProducts.length > 0 ? (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={topProducts} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" stroke="hsl(var(--muted-foreground))" fontSize={11} />
                  <YAxis dataKey="name" type="category" stroke="hsl(var(--muted-foreground))" fontSize={10} width={90} tick={{ fontSize: 10 }} />
                  <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }} />
                  <Bar dataKey="revenue" fill="hsl(38, 92%, 50%)" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex items-center justify-center h-[240px] text-muted-foreground text-sm">{t('dashboard.noSalesData')}</div>
            )}
          </Card>
        </motion.div>

        {/* Recent Sales */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.5 }}
        >
          <Card className="p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold font-heading">{t('dashboard.recentSales')}</h3>
              {sectionStates.recentSales === 'ready' && (
                <Button asChild variant="ghost" size="sm" className="text-primary">
                  <Link href="/admin/sales">{t('dashboard.viewAll')}</Link>
                </Button>
              )}
            </div>
            <div className="space-y-3">
              {sectionStates.recentSales !== 'ready' ? (
                <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">
                  {sectionMessage('recentSales')}
                </div>
              ) : recentSales.length > 0 ? recentSales.map((sale) => (
                <div key={sale.id} className="flex items-center justify-between py-2 border-b border-border/40 last:border-0">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                      <ShoppingCart className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{sale.invoice_number}</p>
                      <p className="text-xs text-muted-foreground">
                        {sale.customers?.name || t('pos.walkInCustomer')} · {t('dashboard.itemsCount', { count: sale.sale_items?.length || 0 })}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold">{fmt(Number(sale.total))}</p>
                    <p className="text-xs text-muted-foreground capitalize">{sale.payment_method}</p>
                  </div>
                </div>
              )) : (
                <div className="flex items-center justify-center py-12 text-muted-foreground text-sm">{t('dashboard.noSalesYet')}</div>
              )}
            </div>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
