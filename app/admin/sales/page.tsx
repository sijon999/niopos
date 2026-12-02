'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ShoppingBag,
  Search,
  Eye,
  X,
  CheckCircle2,
  Calendar,
  DollarSign,
  Receipt,
  Printer,
  Ban,
  Filter,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { supabase } from '@/lib/supabase';
import { ThermalReceipt } from '@/components/thermal-receipt';
import type {
  ReceiptCustomer,
  ReceiptItem,
  ReceiptSale,
  ReceiptSettings,
} from '@/components/thermal-receipt';
import type { Sale, SaleItem } from '@/types';
import { toast } from 'sonner';
import { useTranslation } from '@/hooks/use-translation';
import { useConfirmation } from '@/hooks/use-confirmation';

type DatePreset = 'all' | 'today' | 'yesterday' | 'thisWeek' | 'thisMonth' | 'custom';
type PaymentFilter = 'all' | 'cash' | 'card' | 'mobile' | 'bank' | 'due';
type StatusFilter = 'all' | 'completed' | 'cancelled';

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function localBoundary(value: string, end: boolean): string {
  const [year, month, day] = value.split('-').map(Number);
  const date = end
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  return date.toISOString();
}

function getPresetRange(
  preset: 'today' | 'yesterday' | 'thisWeek' | 'thisMonth'
): { from: string; to: string } {
  const today = startOfDay(new Date());
  switch (preset) {
    case 'today':
      return { from: toDateInputValue(today), to: toDateInputValue(today) };
    case 'yesterday': {
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      return { from: toDateInputValue(yesterday), to: toDateInputValue(yesterday) };
    }
    case 'thisWeek': {
      const now = new Date();
      const day = now.getDay();
      const diff = day === 0 ? 6 : day - 1;
      const monday = startOfDay(
        new Date(now.getFullYear(), now.getMonth(), now.getDate() - diff)
      );
      return { from: toDateInputValue(monday), to: toDateInputValue(today) };
    }
    case 'thisMonth': {
      const from = new Date(today.getFullYear(), today.getMonth(), 1);
      return { from: toDateInputValue(from), to: toDateInputValue(today) };
    }
  }
}

function formatDateTime(value: string, locale: 'en' | 'bn'): string {
  return new Date(value).toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatMoney(value: number): string {
  return `৳${Number(value).toFixed(2)}`;
}

function isSameDay(value: string): boolean {
  const date = new Date(value);
  const now = new Date();
  return (
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  );
}

const statusBadgeClass = (status: string): string =>
  status === 'completed'
    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
    : 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400';

const payStatusBadgeClass = (paymentStatus: string): string =>
  paymentStatus === 'paid'
    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400'
    : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400';

type HistoricalReceiptData = {
  sale: ReceiptSale;
  items: ReceiptItem[];
  customer: ReceiptCustomer | null;
  settings: ReceiptSettings;
};

export default function SalesPage() {
  const { t, locale } = useTranslation();
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');

  const [detailSale, setDetailSale] = useState<Sale | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [receiptToPrint, setReceiptToPrint] = useState<HistoricalReceiptData | null>(null);
  const [preparingReceiptId, setPreparingReceiptId] = useState<string | null>(null);
  const [printPortalReady, setPrintPortalReady] = useState(false);
  const { confirmAction, dialog: confirmationDialog } = useConfirmation();

  useEffect(() => {
    setPrintPortalReady(true);
  }, []);

  useEffect(() => {
    if (!receiptToPrint) return;

    const printTimer = window.setTimeout(() => window.print(), 50);
    const clearReceipt = (): void => setReceiptToPrint(null);
    window.addEventListener('afterprint', clearReceipt);
    return () => {
      window.clearTimeout(printTimer);
      window.removeEventListener('afterprint', clearReceipt);
    };
  }, [receiptToPrint]);

  const loadSales = useCallback(async (): Promise<void> => {
    setLoading(true);
    let query = supabase
      .from('sales')
      .select('*, sale_items(*), customers(name, phone)')
      .order('sale_date', { ascending: false });

    if (dateFrom) query = query.gte('sale_date', localBoundary(dateFrom, false));
    if (dateTo) query = query.lte('sale_date', localBoundary(dateTo, true));
    if (paymentMethod !== 'all') query = query.eq('payment_method', paymentMethod);
    if (statusFilter !== 'all') query = query.eq('status', statusFilter);

    const { data, error } = await query;
    if (error) {
      toast.error(t('sales.loadFailed'));
      setSales([]);
    } else {
      setSales((data as Sale[]) || []);
    }
    setLoading(false);
  }, [dateFrom, dateTo, paymentMethod, statusFilter, t]);

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const filteredSales = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return sales;
    return sales.filter((sale) => {
      const invoice = sale.invoice_number.toLowerCase();
      const customerName = (sale.customers?.name || '').toLowerCase();
      return invoice.includes(query) || customerName.includes(query);
    });
  }, [sales, search]);

  const completedSales = useMemo(
    () => filteredSales.filter((sale) => sale.status === 'completed'),
    [filteredSales]
  );

  const totalSales = useMemo(
    () => completedSales.reduce((sum, sale) => sum + Number(sale.total), 0),
    [completedSales]
  );

  const todaySales = useMemo(
    () =>
      completedSales
        .filter((sale) => isSameDay(sale.sale_date))
        .reduce((sum, sale) => sum + Number(sale.total), 0),
    [completedSales]
  );

  const totalDue = useMemo(
    () => completedSales.reduce((sum, sale) => sum + Number(sale.due_amount), 0),
    [completedSales]
  );

  const totalOrders = filteredSales.length;

  const productDiscounts = useMemo(
    () =>
      (detailSale?.sale_items || []).reduce(
        (sum, item) => sum + Number(item.discount_amount),
        0
      ),
    [detailSale]
  );

  const handlePresetChange = (preset: DatePreset): void => {
    setDatePreset(preset);
    if (preset === 'all') {
      setDateFrom('');
      setDateTo('');
    } else if (preset !== 'custom') {
      const range = getPresetRange(preset);
      setDateFrom(range.from);
      setDateTo(range.to);
    }
  };

  const openDetail = (sale: Sale): void => {
    setDetailSale(sale);
  };

  const handlePrint = async (sale: Sale): Promise<void> => {
    if (!sale.store_id) {
      toast.error(t('settings.loadFailed'));
      return;
    }

    setPreparingReceiptId(sale.id);
    const { data: settings, error } = await supabase
      .from('settings')
      .select('store_name, store_address, store_phone, store_email, currency_symbol, tax_rate, receipt_footer, domain, trade_license_no, tax_no')
      .eq('store_id', sale.store_id)
      .maybeSingle();

    if (error || !settings) {
      toast.error(t('settings.loadFailed'));
      setPreparingReceiptId(null);
      return;
    }

    const savedItems = sale.sale_items || [];
    const discount = Number(sale.discount ?? 0);
    const taxBase = Number(sale.subtotal) - discount;
    const savedTaxRate = sale.tax_rate_snapshot ?? (
      taxBase > 0
        ? Math.round((Number(sale.tax) * 100 / taxBase) * 100) / 100
        : 0
    );
    const receiptSale: ReceiptSale = {
      ...sale,
      discount,
      tax_rate_snapshot: savedTaxRate,
      currency_symbol_snapshot: sale.currency_symbol_snapshot,
    };
    const receiptItems = savedItems.map((item: SaleItem): ReceiptItem => ({
      id: item.id,
      name: item.product_name,
      sku: item.sku_snapshot ?? null,
      quantity: Number(item.quantity),
      price: Number(item.unit_price ?? item.price),
      discount_amount: Number(item.discount_amount ?? item.discount ?? 0),
      total: Number(item.total),
    }));
    const customer = sale.customer_name_snapshot?.trim()
      ? {
          name: sale.customer_name_snapshot,
          phone: sale.customer_phone_snapshot,
          address: sale.customer_address_snapshot,
        }
      : null;

    setReceiptToPrint({
      sale: receiptSale,
      items: receiptItems,
      customer,
      settings: settings as ReceiptSettings,
    });
    setPreparingReceiptId(null);
  };

  const handleCancel = async (sale: Sale): Promise<void> => {
    await confirmAction({
      title: 'Cancel sale',
      description: `Cancel invoice ${sale.invoice_number}? This will reverse the sale using the existing cancellation workflow.`,
      confirmLabel: 'Yes, Cancel Sale',
      destructive: true,
      successMessage: t('sales.cancelSuccess'),
      action: async () => {
        setCancellingId(sale.id);
        try {
          const { error } = await supabase.rpc('cancel_sale', {
            p_sale_id: sale.id,
          });
          if (error) throw error;
          setDetailSale(null);
          await loadSales();
        } finally {
          setCancellingId(null);
        }
      },
    });
  };

  const clearFilters = (): void => {
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
    setPaymentMethod('all');
    setStatusFilter('all');
    setSearch('');
  };

  const hasFilters =
    Boolean(dateFrom || dateTo) ||
    paymentMethod !== 'all' ||
    statusFilter !== 'all' ||
    Boolean(search.trim());

  const stats = [
    { label: t('dashboard.totalSales'), value: formatMoney(totalSales), icon: DollarSign, color: 'from-amber-500 to-orange-600' },
    { label: t('dashboard.todaySales'), value: formatMoney(todaySales), icon: Calendar, color: 'from-blue-500 to-cyan-600' },
    { label: t('dashboard.totalOrders'), value: totalOrders, icon: Receipt, color: 'from-slate-800 to-black' },
    { label: t('dashboard.dueSales'), value: formatMoney(totalDue), icon: ShoppingBag, color: 'from-rose-500 to-pink-600' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-slate-800 to-black flex items-center justify-center">
            <ShoppingBag className="w-6 h-6 text-amber-500" />
          </div>
          <div>
            <h2 className="text-2xl font-bold font-heading">
              {t('sales.title')}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t('sales.subtitle')}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((stat, index) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
          >
            <Card className="p-4">
              <div
                className={`w-10 h-10 rounded-lg bg-gradient-to-br ${stat.color} mb-3 flex items-center justify-center`}
              >
                <stat.icon className="w-5 h-5 text-white" />
              </div>
              <p className="text-xs text-muted-foreground">{stat.label}</p>
              <p className="text-xl font-bold mt-1">{stat.value}</p>
            </Card>
          </motion.div>
        ))}
      </div>

      <Card className="p-4 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('sales.search')}
              className="pl-9"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label={t('common.clearSearch')}
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-muted-foreground" />
              <select
                value={datePreset}
                onChange={(event) => handlePresetChange(event.target.value as DatePreset)}
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
              >
                <option value="all">{t('sales.allTime')}</option>
                <option value="today">{t('sales.today')}</option>
                <option value="yesterday">{t('sales.yesterday')}</option>
                <option value="thisWeek">{t('sales.thisWeek')}</option>
                <option value="thisMonth">{t('sales.thisMonth')}</option>
                <option value="custom">{t('sales.customRange')}</option>
              </select>
            </div>

            {datePreset === 'custom' && (
              <div className="flex items-center gap-2">
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(event) => setDateFrom(event.target.value)}
                  className="h-9 w-auto text-sm"
                />
                <span className="text-muted-foreground text-sm">{t('common.to')}</span>
                <Input
                  type="date"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(event) => setDateTo(event.target.value)}
                  className="h-9 w-auto text-sm"
                />
              </div>
            )}

            <select
              value={paymentMethod}
              onChange={(event) => setPaymentMethod(event.target.value as PaymentFilter)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm capitalize"
            >
              <option value="all">{t('sales.allPayments')}</option>
              <option value="cash">{t('pos.cash')}</option>
              <option value="card">{t('pos.card')}</option>
              <option value="mobile">{t('pos.mobile')}</option>
              <option value="bank">{t('sales.bank')}</option>
              <option value="due">{t('pos.due')}</option>
            </select>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as StatusFilter)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="all">{t('sales.allStatus')}</option>
              <option value="completed">{t('sales.status.completed')}</option>
              <option value="cancelled">{t('sales.status.cancelled')}</option>
            </select>

            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                {t('common.clear')}
              </Button>
            )}
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('sales.invoice')}</TableHead>
                <TableHead>{t('customers.title')}</TableHead>
                <TableHead>{t('common.date')}</TableHead>
                <TableHead className="text-center">{t('sales.items')}</TableHead>
                <TableHead className="text-right">{t('common.total')}</TableHead>
                <TableHead>{t('sales.paymentMethod')}</TableHead>
                <TableHead>{t('sales.paymentStatus.title')}</TableHead>
                <TableHead>{t('common.status')}</TableHead>
                <TableHead className="text-right">{t('common.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                Array.from({ length: 6 }).map((_, rowIndex) => (
                  <TableRow key={rowIndex}>
                    {Array.from({ length: 9 }).map((_, cellIndex) => (
                      <TableCell key={cellIndex}>
                        <div className="h-4 bg-muted rounded animate-pulse" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : filteredSales.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="py-16 text-center">
                    <ShoppingBag className="w-12 h-12 mx-auto mb-3 text-muted-foreground opacity-40" />
                    <p className="font-medium">{t('sales.noSales')}</p>
                    <p className="text-sm text-muted-foreground mt-1">
                      {t('sales.adjustFilters')}
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                <AnimatePresence>
                  {filteredSales.map((sale, index) => (
                    <motion.tr
                      key={sale.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ delay: index * 0.02 }}
                      className="hover:bg-muted/50 cursor-pointer"
                      onClick={() => openDetail(sale)}
                    >
                      <TableCell className="font-medium">{sale.invoice_number}</TableCell>
                      <TableCell className="text-sm">
                        {sale.customers?.name || t('pos.walkInCustomer')}
                      </TableCell>
                      <TableCell className="text-sm whitespace-nowrap">
                        {formatDateTime(sale.sale_date, locale)}
                      </TableCell>
                      <TableCell className="text-center text-sm">
                        {sale.sale_items?.length ?? 0}
                      </TableCell>
                      <TableCell className="text-right font-bold">
                        {formatMoney(Number(sale.total))}
                      </TableCell>
                      <TableCell className="text-sm capitalize">
                        {sale.payment_method}
                      </TableCell>
                      <TableCell>
                        <Badge className={payStatusBadgeClass(sale.payment_status)}>
                          {t(`sales.paymentStatus.${sale.payment_status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge className={statusBadgeClass(sale.status)}>
                          {t(`sales.status.${sale.status}`)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={(event) => {
                              event.stopPropagation();
                              openDetail(sale);
                            }}
                            aria-label={t('sales.viewSale')}
                          >
                            <Eye className="w-4 h-4" />
                          </Button>
                          {sale.status === 'completed' && (
                            <Button
                              size="icon"
                              variant="ghost"
                              className="text-rose-600 hover:text-rose-700"
                              onClick={(event) => {
                                event.stopPropagation();
                                handleCancel(sale);
                              }}
                              disabled={cancellingId === sale.id}
                              aria-label={t('sales.cancelSale')}
                            >
                              <Ban className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </motion.tr>
                  ))}
                </AnimatePresence>
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <Dialog open={Boolean(detailSale)} onOpenChange={(open) => !open && setDetailSale(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
          {detailSale && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <Receipt className="w-5 h-5 text-amber-500" />
                  <DialogTitle>{detailSale.invoice_number}</DialogTitle>
                </div>
                <p className="text-sm text-muted-foreground">
                  {formatDateTime(detailSale.sale_date, locale)}
                  {detailSale.customers?.name
                    ? ` · ${detailSale.customers.name}`
                    : ` · ${t('pos.walkInCustomer')}`}
                </p>
              </DialogHeader>

              <div className="flex flex-wrap gap-2">
                <Badge className={statusBadgeClass(detailSale.status)}>
                  {t(`sales.status.${detailSale.status}`)}
                </Badge>
                <Badge className={payStatusBadgeClass(detailSale.payment_status)}>
                  {detailSale.payment_status === 'paid' && (
                    <CheckCircle2 className="w-3 h-3 mr-1" />
                  )}
                  {t(`sales.paymentStatus.${detailSale.payment_status}`)}
                </Badge>
                <Badge variant="outline" className="capitalize">
                  {detailSale.payment_method}
                </Badge>
              </div>

              <ScrollArea className="flex-1 min-h-0 max-h-[40vh]">
                <div className="pr-2">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('products.productName')}</TableHead>
                        <TableHead className="text-center">{t('common.quantity')}</TableHead>
                        <TableHead className="text-right">{t('sales.unitPrice')}</TableHead>
                        <TableHead className="text-right">{t('products.discount')}</TableHead>
                        <TableHead className="text-right">{t('sales.lineTotal')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(detailSale.sale_items || []).map((item: SaleItem) => (
                        <TableRow key={item.id}>
                          <TableCell className="font-medium">
                            {item.product_name}
                          </TableCell>
                          <TableCell className="text-center">
                            {Number(item.quantity)}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatMoney(Number(item.unit_price))}
                          </TableCell>
                          <TableCell className="text-right">
                            {Number(item.discount_amount) > 0 ? (
                              <span className="text-rose-600 dark:text-rose-400">
                                {item.discount_type === 'percentage'
                                  ? `${Number(item.discount_value)}%`
                                  : item.discount_type === 'fixed'
                                  ? formatMoney(Number(item.discount_value))
                                  : '-'}
                                <span className="block text-xs text-muted-foreground">
                                  -{formatMoney(Number(item.discount_amount))}
                                </span>
                              </span>
                            ) : (
                              '-'
                            )}
                          </TableCell>
                          <TableCell className="text-right font-bold">
                            {formatMoney(Number(item.total))}
                          </TableCell>
                        </TableRow>
                      ))}
                      {(!detailSale.sale_items || detailSale.sale_items.length === 0) && (
                        <TableRow>
                          <TableCell colSpan={5} className="text-center py-8 text-muted-foreground">
                            {t('sales.noItems')}
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </ScrollArea>

              <Separator />

              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t('pos.subtotal')}</span>
                  <span className="font-medium">
                    {formatMoney(Number(detailSale.subtotal))}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t('sales.productDiscounts')}</span>
                  <span className="font-medium text-rose-600 dark:text-rose-400">
                    -{formatMoney(productDiscounts)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t('pos.tax')}</span>
                  <span className="font-medium">{formatMoney(Number(detailSale.tax))}</span>
                </div>
                <Separator />
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{t('common.total')}</span>
                  <span className="text-lg font-bold text-amber-600 dark:text-amber-400">
                    {formatMoney(Number(detailSale.total))}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t('sales.paid')}</span>
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                    {formatMoney(Number(detailSale.paid))}
                  </span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t('sales.change')}</span>
                  <span className="font-medium">{formatMoney(Number(detailSale.change))}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{t('pos.due')}</span>
                  <span className="font-medium text-amber-600 dark:text-amber-400">
                    {formatMoney(Number(detailSale.due_amount))}
                  </span>
                </div>
              </div>

              <DialogFooter className="gap-2">
                <Button
                  variant="outline"
                  onClick={() => handlePrint(detailSale)}
                  disabled={preparingReceiptId === detailSale.id}
                >
                  <Printer className="w-4 h-4 mr-2" /> {t('pos.printReceipt')}
                </Button>
                {detailSale.status === 'completed' && (
                  <Button
                    variant="outline"
                    className="text-rose-600 hover:text-rose-700 border-rose-300 hover:border-rose-400 dark:border-rose-900/50"
                    onClick={() => handleCancel(detailSale)}
                    disabled={cancellingId === detailSale.id}
                  >
                    <Ban className="w-4 h-4 mr-2" />
                    {cancellingId === detailSale.id ? t('sales.cancelling') : t('sales.cancelSale')}
                  </Button>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      {printPortalReady && receiptToPrint && createPortal(
        <ThermalReceipt
          sale={receiptToPrint.sale}
          items={receiptToPrint.items}
          customer={receiptToPrint.customer}
          settings={receiptToPrint.settings}
        />,
        document.body
      )}
      {confirmationDialog}
    </div>
  );
}
