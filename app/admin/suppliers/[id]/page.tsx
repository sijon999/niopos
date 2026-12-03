'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Building2, CalendarDays, Mail, MapPin, Phone, RotateCcw, Users, Wallet, Pencil, Printer, Download, FileText, ShieldOff, Eye, ChevronLeft, ChevronRight } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { supabase } from '@/lib/supabase';
import type { Supplier } from '@/types';
import { useTranslation } from '@/hooks/use-translation';
import { escapeCsvCell, escapeHtml } from '@/lib/safe-export';
import { useConfirmation } from '@/hooks/use-confirmation';

type SupplierPurchaseItem = {
  id: string;
  product_id: string | null;
  product_id_snapshot: string | null;
  product_name: string | null;
  sku_snapshot: string | null;
  barcode_snapshot: string | null;
  quantity: number;
  cost_price: number;
  total: number;
};

type SupplierPurchase = {
  id: string;
  po_number: string | null;
  purchase_date: string;
  subtotal: number;
  tax: number;
  discount: number;
  total: number;
  paid_amount: number;
  due_amount: number;
  payment_status: string | null;
  status: string;
  purchase_items: SupplierPurchaseItem[] | null;
};

type SupplierPayment = {
  id: string;
  purchase_id: string | null;
  applied_to_previous_due: boolean;
  amount: number;
  payment_date: string;
  payment_method: string | null;
  reference_number: string | null;
  note: string | null;
};

type SupplierReturnItem = {
  id: string;
  purchase_item_id: string | null;
  product_name: string | null;
  quantity: number;
  total: number;
};

type SupplierReturn = {
  id: string;
  po_number: string;
  original_purchase_id: string | null;
  return_date: string;
  total: number;
  status: string;
  reason: string | null;
  notes: string | null;
  created_at: string;
  purchase_return_items: SupplierReturnItem[] | null;
};

type ProfileTab = 'overview' | 'purchases' | 'payments' | 'dues' | 'returns' | 'activity';
type SupplierEditForm = {
  name: string;
  company_name: string;
  contact_person: string;
  phone: string;
  alt_phone: string;
  email: string;
  address: string;
  city: string;
  country: string;
  father_name: string;
  nid_number: string;
  date_of_birth: string;
  bank_account: string;
  alt_bank_account: string;
  referral_note: string;
  note: string;
  image_url: string;
};
type LedgerEntry = {
  id: string;
  date: string;
  type: string;
  reference: string;
  note: string;
  debit: number;
  credit: number;
  balance: number;
};
type ActivityEntry = {
  id: string;
  date: string;
  type: string;
  reference: string;
  note: string;
  amount: number;
  purchaseId: string | null;
};

type PageError = { message: string; code?: string };
type SelectedDue = { purchaseId: string | null; invoiceNumber: string; remainingDue: number };
const HISTORY_PAGE_SIZE = 10;

function getLocalDateInputValue() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function getSupplierEditForm(supplier: Supplier): SupplierEditForm {
  return {
    name: supplier.name || '',
    company_name: supplier.company_name || '',
    contact_person: supplier.contact_person || '',
    phone: supplier.phone || '',
    alt_phone: supplier.alt_phone || '',
    email: supplier.email || '',
    address: supplier.address || '',
    city: supplier.city || '',
    country: supplier.country || '',
    father_name: supplier.father_name || '',
    nid_number: supplier.nid_number || '',
    date_of_birth: supplier.date_of_birth || '',
    bank_account: supplier.bank_account || '',
    alt_bank_account: supplier.alt_bank_account || '',
    referral_note: supplier.referral_note || '',
    note: supplier.note || '',
    image_url: supplier.image_url || '',
  };
}

async function fetchAllPages<T>(
  loadPage: (from: number, to: number) => Promise<{ data: T[] | null; error: PageError | null }>
): Promise<{ data: T[] | null; error: PageError | null }> {
  const pageSize = 1000;
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await loadPage(from, from + pageSize - 1);
    if (error) return { data: null, error };
    const page = data || [];
    rows.push(...page);
    if (page.length < pageSize) return { data: rows, error: null };
  }
}

export default function SupplierProfilePage() {
  const params = useParams();
  const router = useRouter();
  const supplierId = params.id as string;
  const { t, locale } = useTranslation();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [purchases, setPurchases] = useState<SupplierPurchase[]>([]);
  const [payments, setPayments] = useState<SupplierPayment[]>([]);
  const [returns, setReturns] = useState<SupplierReturn[]>([]);
  const [storeId, setStoreId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ProfileTab>('overview');
  const [historySearch, setHistorySearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [selectedDue, setSelectedDue] = useState<SelectedDue | null>(null);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'cash',
    date: getLocalDateInputValue(),
    reference: '',
    note: '',
  });
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentRetryRequired, setPaymentRetryRequired] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [savingSupplier, setSavingSupplier] = useState(false);
  const [supplierForm, setSupplierForm] = useState<SupplierEditForm | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<SupplierPayment | null>(null);
  const [selectedReturn, setSelectedReturn] = useState<SupplierReturn | null>(null);
  const paymentIdempotencyKey = useRef<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const { confirmAction, dialog: confirmationDialog } = useConfirmation();

  const loadData = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    setLoadError(null);
    const { data: currentStoreId, error: storeError } = await supabase.rpc('get_my_store_id');
    if (storeError || !currentStoreId) {
      console.error('Could not determine the current store for supplier profile', storeError);
      setLoadError(storeError?.message || 'Could not verify the current store');
      setLoading(false);
      return;
    }
    setStoreId(currentStoreId);
    const [supplierResult, purchasesResult, paymentsResult, returnsResult] = await Promise.all([
      supabase.from('suppliers').select('*').eq('id', supplierId).eq('store_id', currentStoreId).single(),
      fetchAllPages<SupplierPurchase>(async (from, to) => {
        const { data, error } = await supabase
          .from('purchases')
          .select('id, po_number, purchase_date, subtotal, tax, discount, total, paid_amount, due_amount, payment_status, status, purchase_items!purchase_items_purchase_id_fkey(id, product_id, product_id_snapshot, product_name, sku_snapshot, barcode_snapshot, quantity, cost_price, total)')
          .eq('supplier_id', supplierId)
          .eq('store_id', currentStoreId)
          .order('purchase_date', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);
        return { data: data as unknown as SupplierPurchase[] | null, error };
      }),
      fetchAllPages<SupplierPayment>(async (from, to) => {
        const { data, error } = await supabase
          .from('supplier_payments')
          .select('id, purchase_id, applied_to_previous_due, amount, payment_date, payment_method, reference_number, note')
          .eq('supplier_id', supplierId)
          .eq('store_id', currentStoreId)
          .order('payment_date', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);
        return { data: data as SupplierPayment[] | null, error };
      }),
      fetchAllPages<SupplierReturn>(async (from, to) => {
        const { data, error } = await supabase
          .from('purchase_returns')
          .select('id, po_number, original_purchase_id, return_date, total, status, reason, notes, created_at, purchase_return_items!purchase_return_items_return_id_fkey(id, purchase_item_id, product_name, quantity, total)')
          .eq('supplier_id', supplierId)
          .eq('store_id', currentStoreId)
          .order('return_date', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to);
        return { data: data as unknown as SupplierReturn[] | null, error };
      }),
    ]);

    if (supplierResult.error) {
      if (supplierResult.error.code === 'PGRST116') {
        setNotFound(true);
      } else {
        console.error('Could not load supplier profile', supplierResult.error);
        setLoadError(supplierResult.error.message);
      }
      setLoading(false);
      return;
    }

    const transactionError = purchasesResult.error || paymentsResult.error || returnsResult.error;
    if (transactionError) {
      console.error('Could not load supplier transactions', transactionError);
      setLoadError(transactionError.message);
      setLoading(false);
      return;
    }

    setSupplier(supplierResult.data as Supplier);
    setPurchases(purchasesResult.data || []);
    setPayments(paymentsResult.data || []);
    setReturns(returnsResult.data || []);
    setLoading(false);
  }, [supplierId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const money = useCallback((value: number) =>
    `৳${Number(value || 0).toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
  [locale]);

  const dateText = useCallback((value: string | null | undefined) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-US');
  }, [locale]);

  const activePurchases = useMemo(
    () => purchases.filter((purchase) => purchase.status === 'received'),
    [purchases]
  );
  const duePurchases = useMemo(
    () => activePurchases.filter((purchase) => Number(purchase.due_amount || 0) > 0),
    [activePurchases]
  );
  const completedReturns = useMemo(
    () => returns.filter((returned) => returned.status === 'completed'),
    [returns]
  );
  const completedReturnTotals = useMemo(() => {
    const totals = new Map<string, number>();
    completedReturns.forEach((returned) => {
      if (!returned.original_purchase_id) return;
      totals.set(
        returned.original_purchase_id,
        (totals.get(returned.original_purchase_id) || 0) + Number(returned.total || 0)
      );
    });
    return totals;
  }, [completedReturns]);
  const linkedPaymentTotals = useMemo(() => {
    const totals = new Map<string, number>();
    payments.forEach((payment) => {
      if (!payment.purchase_id) return;
      totals.set(payment.purchase_id, (totals.get(payment.purchase_id) || 0) + Number(payment.amount || 0));
    });
    return totals;
  }, [payments]);
  const purchaseTotal = activePurchases.reduce((sum, purchase) => sum + Number(purchase.total || 0), 0);
  const purchasePaid = activePurchases.reduce((sum, purchase) =>
    sum + Math.max(Number(purchase.paid_amount || 0), linkedPaymentTotals.get(purchase.id) || 0), 0);
  const invoiceDue = activePurchases.reduce((sum, purchase) => sum + Number(purchase.due_amount || 0), 0);
  const returnCredit = activePurchases.reduce((sum, purchase) => {
    const returned = completedReturnTotals.get(purchase.id) || 0;
    const paid = Math.max(Number(purchase.paid_amount || 0), linkedPaymentTotals.get(purchase.id) || 0);
    const originalDue = Math.max(0, Number(purchase.total || 0) - paid);
    return sum + Math.max(0, returned - originalDue);
  }, 0) + completedReturns
    .filter((returned) => !returned.original_purchase_id || !activePurchases.some((purchase) => purchase.id === returned.original_purchase_id))
    .reduce((sum, returned) => sum + Number(returned.total || 0), 0);
  const unallocatedPaymentTotal = payments
    .filter((payment) => !payment.purchase_id)
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const previousDuePaid = payments
    .filter((payment) => payment.applied_to_previous_due)
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const totalPaid = purchasePaid + unallocatedPaymentTotal;
  const returnTotal = completedReturns.reduce((sum, returned) => sum + Number(returned.total || 0), 0);
  const previousDueRemaining = Math.max(
    0,
    Number(supplier?.previous_due || 0) - previousDuePaid
  );
  const purchaseDue = invoiceDue + previousDueRemaining;
  const otherUnallocatedPayments = payments
    .filter((payment) => !payment.purchase_id && !payment.applied_to_previous_due)
    .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const netBalance = purchaseDue - otherUnallocatedPayments - returnCredit;
  const currentOutstanding = Math.max(0, netBalance);
  const supplierCredit = Math.max(0, -netBalance);
  const transactionCount = purchases.length + payments.length + completedReturns.length;
  const purchaseInvoiceById = useMemo(
    () => new Map(purchases.map((purchase) => [purchase.id, purchase.po_number || '—'])),
    [purchases]
  );
  const ledgerHistory = useMemo(() => {
    const entries: Array<Omit<LedgerEntry, 'balance'>> = [];
    if (Number(supplier?.previous_due || 0) > 0 && supplier) {
      entries.push({
        id: 'opening-balance',
        date: supplier.created_at,
        type: t('suppliers.profile.openingBalance'),
        reference: t('suppliers.previousDue'),
        note: '',
        debit: Number(supplier.previous_due || 0),
        credit: 0,
      });
    }

    activePurchases.forEach((purchase) => {
      const linkedPayments = linkedPaymentTotals.get(purchase.id) || 0;
      entries.push({
        id: `purchase-${purchase.id}`,
        date: purchase.purchase_date,
        type: t('suppliers.profile.purchase'),
        reference: purchase.po_number || '—',
        note: purchase.status,
        debit: Number(purchase.total || 0),
        credit: Math.max(0, Number(purchase.paid_amount || 0) - linkedPayments),
      });
    });

    const activePurchaseIds = new Set(activePurchases.map((purchase) => purchase.id));
    payments.forEach((payment) => {
      if (payment.purchase_id && !activePurchaseIds.has(payment.purchase_id)) return;
      entries.push({
        id: `payment-${payment.id}`,
        date: payment.payment_date,
        type: t('suppliers.profile.payment'),
        reference: payment.reference_number || (payment.purchase_id
          ? purchaseInvoiceById.get(payment.purchase_id) || '—'
          : t('suppliers.previousDue')),
        note: [payment.payment_method, payment.note].filter(Boolean).join(' · '),
        debit: 0,
        credit: Number(payment.amount || 0),
      });
    });

    completedReturns.forEach((returned) => {
      entries.push({
        id: `return-${returned.id}`,
        date: returned.return_date,
        type: t('suppliers.profile.return'),
        reference: returned.po_number || '—',
        note: returned.reason || returned.notes || '',
        debit: 0,
        credit: Number(returned.total || 0),
      });
    });

    const opening = entries.filter((entry) => entry.id === 'opening-balance');
    const transactions = entries
      .filter((entry) => entry.id !== 'opening-balance')
      .sort((left, right) => left.date.localeCompare(right.date) || left.id.localeCompare(right.id));
    let balance = 0;
    return [...opening, ...transactions].map((entry) => {
      balance += entry.debit - entry.credit;
      return { ...entry, balance };
    });
  }, [activePurchases, completedReturns, linkedPaymentTotals, payments, purchaseInvoiceById, supplier, t]);
  const activityHistory = useMemo(() => {
    const entries: ActivityEntry[] = [
      ...(supplier?.created_at ? [{
        id: `supplier-created-${supplier.id}`,
        date: supplier.created_at,
        type: t('suppliers.profile.supplierCreated'),
        reference: supplier.name,
        note: '',
        amount: 0,
        purchaseId: null,
      }] : []),
      ...purchases.map((purchase) => ({
        id: `purchase-${purchase.id}`,
        date: purchase.purchase_date,
        type: purchase.status === 'cancelled' ? t('suppliers.profile.cancelledPurchase') : t('suppliers.profile.purchase'),
        reference: purchase.po_number || '—',
        note: purchase.status,
        amount: Number(purchase.total || 0),
        purchaseId: purchase.id,
      })),
      ...payments.map((payment) => ({
        id: `payment-${payment.id}`,
        date: payment.payment_date,
        type: t('suppliers.profile.payment'),
        reference: payment.reference_number || (payment.purchase_id
          ? purchaseInvoiceById.get(payment.purchase_id) || '—'
          : t('suppliers.previousDue')),
        note: [payment.payment_method, payment.note].filter(Boolean).join(' · '),
        amount: Number(payment.amount || 0),
        purchaseId: payment.purchase_id,
      })),
      ...returns.map((returned) => ({
        id: `return-${returned.id}`,
        date: returned.return_date,
        type: `${t('suppliers.profile.return')} · ${returned.status}`,
        reference: returned.po_number || '—',
        note: [
          (returned.purchase_return_items || []).map((item) => `${item.product_name || '—'} × ${item.quantity}`).join(', '),
          returned.reason,
          returned.notes,
        ].filter(Boolean).join(' · '),
        amount: Number(returned.total || 0),
        purchaseId: returned.original_purchase_id,
      })),
    ];
    return entries.sort((left, right) => right.date.localeCompare(left.date) || left.id.localeCompare(right.id));
  }, [payments, purchaseInvoiceById, purchases, returns, supplier, t]);
  const purchaseItemById = useMemo(() => new Map(
    purchases.flatMap((purchase) => (purchase.purchase_items || []).map((item) => [item.id, item] as const))
  ), [purchases]);
  const normalizedHistorySearch = historySearch.trim().toLowerCase();
  const isInHistoryDateRange = useCallback((date: string | null | undefined) => {
    const day = date?.slice(0, 10) || '';
    return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
  }, [dateFrom, dateTo]);
  const filteredPurchases = useMemo(() => purchases.filter((purchase) =>
    isInHistoryDateRange(purchase.purchase_date)
    && (!normalizedHistorySearch || [
      purchase.po_number,
      purchase.status,
      ...(purchase.purchase_items || []).flatMap((item) => [
        item.product_name,
        item.sku_snapshot,
        item.barcode_snapshot,
      ]),
    ].some((value) => value?.toLowerCase().includes(normalizedHistorySearch)))
  ), [isInHistoryDateRange, normalizedHistorySearch, purchases]);
  const filteredPayments = useMemo(() => payments.filter((payment) =>
    isInHistoryDateRange(payment.payment_date)
    && (!normalizedHistorySearch || [
      payment.reference_number,
      payment.payment_method,
      payment.note,
      payment.purchase_id ? purchaseInvoiceById.get(payment.purchase_id) : t('suppliers.previousDue'),
    ].some((value) => value?.toLowerCase().includes(normalizedHistorySearch)))
  ), [isInHistoryDateRange, normalizedHistorySearch, payments, purchaseInvoiceById, t]);
  const filteredReturns = useMemo(() => returns.filter((returned) =>
    isInHistoryDateRange(returned.return_date)
    && (!normalizedHistorySearch || [
      returned.po_number,
      returned.reason,
      returned.notes,
      returned.original_purchase_id ? purchaseInvoiceById.get(returned.original_purchase_id) : '',
      ...(returned.purchase_return_items || []).flatMap((item) => {
        const purchaseItem = item.purchase_item_id ? purchaseItemById.get(item.purchase_item_id) : null;
        return [item.product_name, purchaseItem?.sku_snapshot, purchaseItem?.barcode_snapshot];
      }),
    ].some((value) => value?.toLowerCase().includes(normalizedHistorySearch)))
  ), [isInHistoryDateRange, normalizedHistorySearch, purchaseInvoiceById, purchaseItemById, returns]);
  const filteredActivity = useMemo(() => activityHistory.filter((entry) =>
    isInHistoryDateRange(entry.date)
    && (!normalizedHistorySearch || [entry.type, entry.reference, entry.note]
      .some((value) => value.toLowerCase().includes(normalizedHistorySearch)))
  ), [activityHistory, isInHistoryDateRange, normalizedHistorySearch]);
  const currentHistoryCount = activeTab === 'purchases' ? filteredPurchases.length
    : activeTab === 'payments' ? filteredPayments.length
      : activeTab === 'returns' ? filteredReturns.length
        : filteredActivity.length;
  const historyPageCount = Math.max(1, Math.ceil(currentHistoryCount / HISTORY_PAGE_SIZE));
  const pageItems = <T,>(items: T[]) => items.slice((historyPage - 1) * HISTORY_PAGE_SIZE, historyPage * HISTORY_PAGE_SIZE);

  useEffect(() => {
    setHistoryPage(1);
  }, [activeTab, historySearch, dateFrom, dateTo]);
  useEffect(() => {
    if (historyPage > historyPageCount) setHistoryPage(historyPageCount);
  }, [historyPage, historyPageCount]);

  const historyControls = (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <Input
        value={historySearch}
        onChange={(event) => setHistorySearch(event.target.value)}
        placeholder={t('suppliers.profile.searchHistory')}
        className="sm:max-w-sm"
      />
      <div className="flex flex-wrap gap-2">
        <Input aria-label={t('suppliers.profile.dateFrom')} type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} className="w-auto" />
        <Input aria-label={t('suppliers.profile.dateTo')} type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} className="w-auto" />
      </div>
    </div>
  );
  const historyPagination = (
    <div className="flex items-center justify-between border-t px-4 py-3">
      <p className="text-sm text-muted-foreground">{t('suppliers.pageOf', { page: historyPage, pageCount: historyPageCount })} · {currentHistoryCount}</p>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={historyPage <= 1} onClick={() => setHistoryPage((current) => current - 1)}>
          <ChevronLeft className="mr-1 h-4 w-4" />{t('common.previous')}
        </Button>
        <Button variant="outline" size="sm" disabled={historyPage >= historyPageCount} onClick={() => setHistoryPage((current) => current + 1)}>
          {t('common.next')}<ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
  const fullAddress = [supplier?.address, supplier?.city, supplier?.country].filter(Boolean).join(', ');
  const paymentMethods = [
    { value: 'cash', label: t('suppliers.profile.cash') },
    { value: 'card', label: t('suppliers.profile.card') },
    { value: 'mobile', label: t('suppliers.profile.mobile') },
    { value: 'bank', label: t('suppliers.profile.bank') },
  ];

  const openDuePayment = (due: SelectedDue) => {
    const retryingSamePayment = paymentIdempotencyKey.current
      && selectedDue?.purchaseId === due.purchaseId;
    if (!retryingSamePayment) {
      paymentIdempotencyKey.current = null;
      setSelectedDue(due);
      setPaymentForm({
        amount: String(due.remainingDue),
        method: 'cash',
        date: getLocalDateInputValue(),
        reference: '',
        note: '',
      });
      setPaymentRetryRequired(false);
    }
    setPaymentOpen(true);
  };

  const collectDuePayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supplier || !selectedDue || processingPayment) return;

    const amount = Number(paymentForm.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > selectedDue.remainingDue) {
      toast.error(`${t('suppliers.profile.invalidPaymentAmount')} ${money(selectedDue.remainingDue)}`);
      return;
    }

    setProcessingPayment(true);
    paymentIdempotencyKey.current ||= crypto.randomUUID();
    try {
      const { data, error } = await supabase.rpc('collect_supplier_due_payment', {
        p_supplier_id: supplier.id,
        p_purchase_id: selectedDue.purchaseId,
        p_amount: amount,
        p_payment_method: paymentForm.method,
        p_payment_date: paymentForm.date,
        p_reference_number: paymentForm.reference.trim() || null,
        p_note: paymentForm.note.trim() || null,
        p_idempotency_key: paymentIdempotencyKey.current,
      });
      if (error) throw error;
      if (!data) throw new Error('Payment could not be recorded');

      paymentIdempotencyKey.current = null;
      setPaymentRetryRequired(false);
      setPaymentOpen(false);
      setSelectedDue(null);
      toast.success(t('suppliers.profile.paymentSuccess'));
      await loadData();
    } catch (error) {
      setPaymentRetryRequired(true);
      console.error('Could not record supplier due payment', error);
      const message = error instanceof Error ? error.message : String(error);
      toast.error(`${t('suppliers.profile.paymentFailed')}: ${message}`);
    } finally {
      setProcessingPayment(false);
    }
  };

  const cancelDuePayment = () => {
    const refreshBalances = Boolean(paymentIdempotencyKey.current);
    paymentIdempotencyKey.current = null;
    setPaymentRetryRequired(false);
    setPaymentOpen(false);
    setSelectedDue(null);
    if (refreshBalances) void loadData();
  };

  const openNextDuePayment = () => {
    if (previousDueRemaining > 0) {
      openDuePayment({
        purchaseId: null,
        invoiceNumber: t('suppliers.previousDue'),
        remainingDue: previousDueRemaining,
      });
      return;
    }
    const nextDue = duePurchases.find((purchase) => Number(purchase.due_amount || 0) > 0);
    if (!nextDue) return;
    openDuePayment({
      purchaseId: nextDue.id,
      invoiceNumber: nextDue.po_number || '—',
      remainingDue: Number(nextDue.due_amount || 0),
    });
  };

  const handleSaveSupplier = async () => {
    if (!supplier || !supplierForm?.name.trim()) {
      toast.error(t('suppliers.nameRequired'));
      return;
    }
    if (!storeId) {
      toast.error(t('suppliers.profile.loadFailed'));
      return;
    }
    setSavingSupplier(true);
    try {
      const payload = Object.fromEntries(
        Object.entries(supplierForm).map(([key, value]) => [
          key,
          key === 'date_of_birth' ? value || null : value.trim() || null,
        ])
      );
      const { error } = await supabase.from('suppliers').update(payload).eq('id', supplier.id).eq('store_id', storeId);
      if (error) throw error;
      setEditOpen(false);
      toast.success(t('suppliers.updateSuccess'));
      await loadData();
    } catch (error) {
      console.error('Could not update supplier profile', error);
      toast.error(error instanceof Error ? error.message : t('common.updateFailed'));
    } finally {
      setSavingSupplier(false);
    }
  };

  const handleStatusToggle = async () => {
    if (!supplier) return;
    const nextStatus = supplier.status === 'active' ? 'inactive' : 'active';
    await confirmAction({
      title: nextStatus === 'inactive' ? t('suppliers.profile.deactivateTitle') : t('suppliers.profile.activateTitle'),
      description: nextStatus === 'inactive' ? t('suppliers.profile.deactivateDescription') : t('suppliers.profile.activateDescription'),
      confirmLabel: nextStatus === 'inactive' ? t('suppliers.profile.deactivate') : t('suppliers.profile.activate'),
      destructive: nextStatus === 'inactive',
      successMessage: nextStatus === 'inactive' ? t('suppliers.profile.deactivated') : t('suppliers.profile.activated'),
      action: async () => {
        if (!storeId) throw new Error(t('suppliers.profile.loadFailed'));
        const { error } = await supabase.from('suppliers').update({ status: nextStatus }).eq('id', supplier.id).eq('store_id', storeId);
        if (error) throw error;
        await loadData();
      },
    });
  };

  const exportTransactions = () => {
    if (!supplier) return;
    const rows = [
      ['Date', 'Type', 'Reference', 'Related Purchase Invoice', 'Amount', 'Notes'],
      ...activityHistory.map((entry) => [
        dateText(entry.date),
        entry.type,
        entry.reference,
        entry.purchaseId ? purchaseInvoiceById.get(entry.purchaseId) || '' : '',
        entry.amount.toFixed(2),
        entry.note,
      ]),
    ];
    const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `supplier-${supplier.id}-transactions.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const printReceipt = (title: string, rows: Array<[string, string]>, items: string[] = []) => {
    const printWindow = window.open('', '_blank', 'width=520,height=720');
    if (!printWindow) {
      toast.error(t('suppliers.profile.printBlocked'));
      return;
    }
    const receiptRows = rows.map(([label, value]) =>
      `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`
    ).join('');
    const receiptItems = items.map((item) => `<li>${escapeHtml(item)}</li>`).join('');
    printWindow.document.write(`<!doctype html><html><head><title>${escapeHtml(title)}</title><meta charset="utf-8"><style>body{font:14px Arial,sans-serif;max-width:520px;margin:24px auto;color:#111}h1{text-align:center;font-size:20px}p{margin:8px 0}hr{border:0;border-top:1px dashed #555}li{margin:6px 0}</style></head><body><h1>${escapeHtml(title)}</h1><hr>${receiptRows}${receiptItems ? `<hr><ul>${receiptItems}</ul>` : ''}</body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  const printStatement = () => {
    if (!supplier) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error(t('suppliers.profile.printBlocked'));
      return;
    }
    const statementRows = ledgerHistory.map((entry) => `
      <tr>
        <td>${escapeHtml(dateText(entry.date))}</td>
        <td>${escapeHtml(entry.type)}</td>
        <td>${escapeHtml(entry.reference)}</td>
        <td>${escapeHtml(entry.note)}</td>
        <td>${escapeHtml(money(entry.debit))}</td>
        <td>${escapeHtml(money(entry.credit))}</td>
        <td>${escapeHtml(money(entry.balance))}</td>
      </tr>
    `).join('');
    printWindow.document.write(`<!doctype html><html><head><title>${escapeHtml(supplier.name)} - ${escapeHtml(t('suppliers.profile.statement'))}</title>
      <style>body{font:14px Arial,sans-serif;margin:32px;color:#111}h1{margin-bottom:4px}p{color:#555;margin-top:0}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{border:1px solid #ddd;padding:8px;text-align:left}th{background:#f3f4f6}.summary{display:flex;gap:24px;margin-top:20px}@media print{body{margin:12mm}}</style>
      </head><body><h1>${escapeHtml(supplier.name)}</h1><p>${escapeHtml(supplier.company_name || '')} ${escapeHtml(fullAddress)}</p>
      <h2>${escapeHtml(t('suppliers.profile.statement'))}</h2><div class="summary"><span>${escapeHtml(t('suppliers.profile.currentBalance'))}: ${escapeHtml(money(netBalance))}</span><span>${escapeHtml(t('suppliers.profile.totalTransactions'))}: ${transactionCount}</span></div>
      <table><thead><tr><th>${escapeHtml(t('suppliers.profile.date'))}</th><th>${escapeHtml(t('suppliers.profile.type'))}</th><th>${escapeHtml(t('suppliers.profile.reference'))}</th><th>${escapeHtml(t('suppliers.profile.notes'))}</th><th>${escapeHtml(t('suppliers.profile.debit'))}</th><th>${escapeHtml(t('suppliers.profile.credit'))}</th><th>${escapeHtml(t('suppliers.profile.balance'))}</th></tr></thead><tbody>${statementRows}</tbody></table></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  const profileTabs: Array<{ id: ProfileTab; label: string }> = [
    { id: 'overview', label: t('suppliers.profile.overview') },
    { id: 'purchases', label: t('suppliers.profile.purchaseHistory') },
    { id: 'payments', label: t('suppliers.profile.paymentHistory') },
    { id: 'dues', label: t('suppliers.profile.ledger') },
    { id: 'returns', label: t('suppliers.profile.returns') },
    { id: 'activity', label: t('suppliers.profile.activityHistory') },
  ];

  if (loading) {
    return <div className="flex h-64 items-center justify-center text-muted-foreground">{t('suppliers.profile.loading')}</div>;
  }

  if (notFound) {
    return (
      <div className="space-y-4 py-16 text-center">
        <p className="text-muted-foreground">{t('suppliers.profile.notFound')}</p>
        <Button onClick={() => router.push('/admin/suppliers')}>{t('suppliers.profile.back')}</Button>
      </div>
    );
  }

  if (loadError || !supplier) {
    return (
      <Card className="space-y-4 p-6 text-center">
        <p className="text-sm text-destructive">{t('suppliers.profile.loadFailed')}{loadError ? `: ${loadError}` : ''}</p>
        <div className="flex justify-center gap-2">
          <Button variant="outline" onClick={() => router.push('/admin/suppliers')}>{t('suppliers.profile.back')}</Button>
          <Button onClick={() => void loadData()}>{t('suppliers.profile.retry')}</Button>
        </div>
      </Card>
    );
  }

  const details = [
    { label: t('suppliers.fatherName'), value: supplier.father_name },
    { label: t('suppliers.nidNumber'), value: supplier.nid_number },
    { label: t('suppliers.dateOfBirth'), value: supplier.date_of_birth ? dateText(supplier.date_of_birth) : null },
    { label: t('suppliers.bankAccount'), value: supplier.bank_account },
    { label: t('suppliers.alternateBankAccount'), value: supplier.alt_bank_account },
    { label: t('suppliers.referralNote'), value: supplier.referral_note },
    { label: t('suppliers.note'), value: supplier.note },
    { label: t('suppliers.imageUrl'), value: supplier.image_url },
  ].filter((detail) => Boolean(detail.value));

  const formatPaymentStatus = (purchase: SupplierPurchase) =>
    purchase.payment_status || (Number(purchase.due_amount || 0) > 0 ? 'due' : 'paid');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" aria-label={t('suppliers.profile.back')} onClick={() => router.push('/admin/suppliers')}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <h2 className="break-words text-2xl font-bold font-heading">{supplier.name}</h2>
            <p className="text-sm text-muted-foreground">{t('suppliers.profile.subtitle')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => { setSupplierForm(getSupplierEditForm(supplier)); setEditOpen(true); }}>
            <Pencil className="mr-2 h-4 w-4" />{t('suppliers.editSupplier')}
          </Button>
          <Button size="sm" onClick={openNextDuePayment} disabled={currentOutstanding <= 0}>
            <Wallet className="mr-2 h-4 w-4" />{t('suppliers.profile.recordPayment')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setActiveTab('purchases')}>
            <Eye className="mr-2 h-4 w-4" />{t('suppliers.profile.viewPurchases')}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setActiveTab('dues')}>
            <FileText className="mr-2 h-4 w-4" />{t('suppliers.profile.viewLedger')}
          </Button>
          <Button size="sm" variant="outline" onClick={printStatement}>
            <Printer className="mr-2 h-4 w-4" />{t('suppliers.profile.printStatement')}
          </Button>
          <Button size="sm" variant="outline" onClick={exportTransactions}>
            <Download className="mr-2 h-4 w-4" />{t('suppliers.profile.exportTransactions')}
          </Button>
          <Button size="sm" variant="outline" className={supplier.status === 'active' ? 'text-rose-600' : ''} onClick={() => void handleStatusToggle()}>
            <ShieldOff className="mr-2 h-4 w-4" />{supplier.status === 'active' ? t('suppliers.profile.deactivate') : t('suppliers.profile.activate')}
          </Button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto border-b pb-2" role="tablist" aria-label={t('suppliers.profile.supplierInformation')}>
        {profileTabs.map((tab) => (
          <Button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            variant={activeTab === tab.id ? 'default' : 'ghost'}
            size="sm"
            className="shrink-0"
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </Button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-4">
          <Card className="space-y-4 p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-800 to-black text-xl font-bold text-white">
                {supplier.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <h3 className="break-words text-lg font-semibold">{supplier.name}</h3>
                {supplier.company_name && <p className="flex items-center gap-1 text-sm text-muted-foreground"><Building2 className="h-4 w-4" />{supplier.company_name}</p>}
                <Badge variant="secondary" className={`mt-1 capitalize ${supplier.status === 'active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : ''}`}>{t(supplier.status === 'active' ? 'common.active' : 'common.inactive')}</Badge>
              </div>
            </div>
            <Separator />
            <div className="space-y-2 text-sm">
              {supplier.contact_person && <p className="flex items-center gap-2"><Users className="h-4 w-4 text-muted-foreground" />{supplier.contact_person}</p>}
              {supplier.phone && <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-muted-foreground" />{supplier.phone}</p>}
              {supplier.alt_phone && <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-muted-foreground" />{supplier.alt_phone}</p>}
              {supplier.email && <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-muted-foreground" />{supplier.email}</p>}
              {fullAddress && <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-muted-foreground" />{fullAddress}</p>}
              {!supplier.contact_person && !supplier.phone && !supplier.alt_phone && !supplier.email && !fullAddress && (
                <p className="text-muted-foreground">{t('suppliers.profile.noContact')}</p>
              )}
            </div>
            {(details.length > 0 || supplier.created_at) && <Separator />}
            {(details.length > 0 || supplier.created_at) && (
              <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
                {details.map((detail) => (
                  <div key={detail.label} className="min-w-0">
                    <p className="text-xs text-muted-foreground">{detail.label}</p>
                    <p className="break-words font-bold">{detail.value}</p>
                  </div>
                ))}
                {supplier.created_at && (
                  <div>
                    <p className="text-xs text-muted-foreground">{t('suppliers.profile.createdAt')}</p>
                    <p className="flex items-center gap-1 font-bold"><CalendarDays className="h-4 w-4 text-muted-foreground" />{dateText(supplier.created_at)}</p>
                  </div>
                )}
              </div>
            )}
            <Separator />
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><p className="text-xs text-muted-foreground">{t('suppliers.previousDue')}</p><p className="font-bold">{money(Number(supplier.previous_due || 0))}</p></div>
              <div><p className="text-xs text-muted-foreground">{t('suppliers.balance')}</p><p className="font-bold">{money(netBalance)}</p></div>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[
              { label: t('suppliers.profile.purchaseOrders'), value: String(activePurchases.length) },
              { label: t('suppliers.profile.totalTransactions'), value: String(transactionCount) },
              { label: t('suppliers.totalPurchases'), value: money(purchaseTotal) },
              { label: t('suppliers.totalPaid'), value: money(totalPaid) },
              { label: t('suppliers.totalDue'), value: money(currentOutstanding) },
              { label: t('suppliers.totalReturned'), value: money(returnTotal) },
              { label: t('suppliers.profile.refundOrCreditReceived'), value: money(returnCredit) },
              { label: t('suppliers.profile.netPurchase'), value: money(purchaseTotal - returnTotal) },
              ...(supplierCredit > 0 ? [{ label: t('suppliers.creditBalance'), value: money(supplierCredit) }] : []),
              { label: t('suppliers.profile.lastPurchase'), value: activePurchases[0] ? dateText(activePurchases[0].purchase_date) : '—' },
            ].map((stat) => (
              <Card key={stat.label} className="p-4">
                <p className="text-xs text-muted-foreground">{stat.label}</p>
                <p className="mt-1 break-words font-bold">{stat.value}</p>
              </Card>
            ))}
          </div>
          <Card className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Wallet className="h-4 w-4 shrink-0" />
            <span>{t('suppliers.profile.balanceNote')}</span>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="p-4">
              <h3 className="mb-3 font-semibold">{t('suppliers.profile.recentPurchases')}</h3>
              {activePurchases.slice(0, 5).length === 0 ? <p className="text-sm text-muted-foreground">{t('suppliers.profile.noPurchases')}</p> : (
                <div className="space-y-2">
                  {activePurchases.slice(0, 5).map((purchase) => (
                    <button key={purchase.id} type="button" className="flex w-full items-center justify-between gap-3 text-left text-sm hover:text-primary" onClick={() => router.push(`/admin/purchases?purchase=${encodeURIComponent(purchase.id)}`)}>
                      <span>{purchase.po_number || '—'} · {dateText(purchase.purchase_date)}</span><span className="font-medium">{money(Number(purchase.total || 0))}</span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
            <Card className="p-4">
              <h3 className="mb-3 font-semibold">{t('suppliers.profile.recentPayments')}</h3>
              {payments.slice(0, 5).length === 0 ? <p className="text-sm text-muted-foreground">{t('suppliers.profile.noPayments')}</p> : (
                <div className="space-y-2">
                  {payments.slice(0, 5).map((payment) => (
                    <button key={payment.id} type="button" className="flex w-full items-center justify-between gap-3 text-left text-sm hover:text-primary" onClick={() => setSelectedPayment(payment)}>
                      <span>{dateText(payment.payment_date)} · {payment.purchase_id ? purchaseInvoiceById.get(payment.purchase_id) || '—' : t('suppliers.previousDue')}</span><span className="font-medium">{money(Number(payment.amount || 0))}</span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
            <Card className="p-4">
              <h3 className="mb-3 font-semibold">{t('suppliers.profile.recentReturns')}</h3>
              {completedReturns.slice(0, 5).length === 0 ? <p className="text-sm text-muted-foreground">{t('suppliers.profile.noReturns')}</p> : (
                <div className="space-y-2">
                  {completedReturns.slice(0, 5).map((returned) => (
                    <button key={returned.id} type="button" className="flex w-full items-center justify-between gap-3 text-left text-sm hover:text-primary" onClick={() => setSelectedReturn(returned)}>
                      <span>{returned.po_number} · {dateText(returned.return_date)}</span><span className="font-medium">{money(Number(returned.total || 0))}</span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
            <Card className="p-4">
              <h3 className="mb-3 font-semibold">{t('suppliers.profile.outstandingDues')}</h3>
              {duePurchases.slice(0, 5).length === 0 && previousDueRemaining <= 0 ? <p className="text-sm text-muted-foreground">{t('suppliers.profile.noDuePurchases')}</p> : (
                <div className="space-y-2">
                  {previousDueRemaining > 0 && <div className="flex justify-between gap-3 text-sm"><span>{t('suppliers.previousDue')}</span><span className="font-medium">{money(previousDueRemaining)}</span></div>}
                  {duePurchases.slice(0, 5).map((purchase) => (
                    <div key={purchase.id} className="flex justify-between gap-3 text-sm"><span>{purchase.po_number || '—'} · {dateText(purchase.purchase_date)}</span><span className="font-medium">{money(Number(purchase.due_amount || 0))}</span></div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}

      {activeTab === 'purchases' && (
        <>
          {historyControls}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="min-w-[1250px]">
              <TableHeader><TableRow>
                <TableHead>{t('suppliers.profile.purchaseInvoice')}</TableHead>
                <TableHead>{t('suppliers.profile.date')}</TableHead>
                <TableHead>{t('suppliers.profile.items')}</TableHead>
                <TableHead>{t('suppliers.profile.invoiceAdjustments')}</TableHead>
                <TableHead>{t('suppliers.profile.amount')}</TableHead>
                <TableHead>{t('suppliers.profile.paid')}</TableHead>
                <TableHead>{t('suppliers.profile.due')}</TableHead>
                <TableHead>{t('suppliers.profile.paymentStatus')}</TableHead>
                <TableHead>{t('suppliers.profile.status')}</TableHead>
                <TableHead>{t('suppliers.profile.action')}</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {filteredPurchases.length === 0 ? (
                  <TableRow><TableCell colSpan={10} className="py-8 text-center text-muted-foreground">{t('suppliers.profile.noPurchases')}</TableCell></TableRow>
                ) : pageItems(filteredPurchases).map((purchase) => (
                  <TableRow key={purchase.id}>
                    <TableCell className="font-medium">{purchase.po_number || '—'}</TableCell>
                    <TableCell className="whitespace-nowrap">{dateText(purchase.purchase_date)}</TableCell>
                    <TableCell className="max-w-[260px] whitespace-normal">
                      <div className="space-y-2">
                        {(purchase.purchase_items || []).length === 0 ? '—' : (purchase.purchase_items || []).map((item) => (
                          <div key={item.id}>
                            <p>{item.product_name || '—'} · {item.quantity} × {money(Number(item.cost_price || 0))}</p>
                            <p className="text-xs text-muted-foreground">{[
                              item.sku_snapshot && `SKU: ${item.sku_snapshot}`,
                              item.barcode_snapshot && `Barcode: ${item.barcode_snapshot}`,
                            ].filter(Boolean).join(' · ') || '—'}</p>
                          </div>
                        )) || '—'}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      <p>{t('suppliers.profile.subtotal')}: {money(Number(purchase.subtotal || 0))}</p>
                      <p>{t('suppliers.profile.discount')}: -{money(Number(purchase.discount || 0))}</p>
                      <p>{t('suppliers.profile.tax')}: {money(Number(purchase.tax || 0))}</p>
                    </TableCell>
                    <TableCell className="font-medium">{money(Number(purchase.total || 0))}</TableCell>
                    <TableCell className="text-emerald-600">{money(Number(purchase.paid_amount || 0))}</TableCell>
                    <TableCell className={Number(purchase.due_amount || 0) > 0 ? 'text-amber-600' : 'text-muted-foreground'}>{money(Number(purchase.due_amount || 0))}</TableCell>
                    <TableCell><Badge variant="outline" className="capitalize">{formatPaymentStatus(purchase)}</Badge></TableCell>
                    <TableCell><Badge variant={purchase.status === 'cancelled' ? 'destructive' : 'secondary'} className="capitalize">{purchase.status}</Badge></TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button size="sm" variant="outline" onClick={() => router.push(`/admin/purchases?purchase=${encodeURIComponent(purchase.id)}`)}>
                          <Eye className="mr-1 h-4 w-4" />{t('suppliers.profile.viewPurchase')}
                        </Button>
                        {purchase.status === 'received' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => window.location.assign(`/admin/purchases?return=${encodeURIComponent(purchase.id)}`)}
                          >
                            <RotateCcw className="mr-1 h-4 w-4" />{t('suppliers.profile.returnProducts')}
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              </Table>
            </div>
            {historyPagination}
          </Card>
        </>
      )}

      {activeTab === 'dues' && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              { label: t('suppliers.profile.openingBalance'), value: money(Number(supplier.previous_due || 0)) },
              { label: t('suppliers.profile.creditPurchases'), value: money(Math.max(0, purchaseTotal - purchasePaid)) },
              { label: t('suppliers.profile.totalPayments'), value: money(totalPaid) },
              { label: t('suppliers.profile.totalAdjustments'), value: money(returnTotal) },
              { label: t('suppliers.profile.currentBalance'), value: money(netBalance) },
            ].map((item) => (
              <Card key={item.label} className="p-4">
                <p className="text-xs text-muted-foreground">{item.label}</p>
                <p className="mt-1 break-words font-bold">{item.value}</p>
              </Card>
            ))}
          </div>
          <Card className="overflow-hidden">
            <div className="border-b p-4"><h3 className="font-semibold">{t('suppliers.profile.dueManagement')}</h3></div>
            <div className="overflow-x-auto">
              <Table className="min-w-[800px]">
                <TableHeader><TableRow>
                  <TableHead>{t('suppliers.profile.purchaseInvoice')}</TableHead>
                  <TableHead>{t('suppliers.profile.date')}</TableHead>
                  <TableHead>{t('suppliers.profile.originalAmount')}</TableHead>
                  <TableHead>{t('suppliers.profile.paid')}</TableHead>
                  <TableHead>{t('suppliers.profile.remainingDue')}</TableHead>
                  <TableHead>{t('suppliers.profile.paymentStatus')}</TableHead>
                  <TableHead>{t('suppliers.profile.action')}</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {previousDueRemaining > 0 && (
                    <TableRow key="previous-due">
                      <TableCell className="font-medium">{t('suppliers.previousDue')}</TableCell>
                      <TableCell>—</TableCell>
                      <TableCell>{money(Number(supplier.previous_due || 0))}</TableCell>
                      <TableCell className="text-emerald-600">{money(previousDuePaid)}</TableCell>
                      <TableCell className="font-semibold text-amber-700">{money(previousDueRemaining)}</TableCell>
                      <TableCell><Badge variant="outline">{t('suppliers.profile.due')}</Badge></TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          onClick={() => openDuePayment({
                            purchaseId: null,
                            invoiceNumber: t('suppliers.previousDue'),
                            remainingDue: previousDueRemaining,
                          })}
                        >
                          <Wallet className="mr-1 h-4 w-4" />{t('suppliers.profile.pay')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  )}
                  {duePurchases.length === 0 && previousDueRemaining === 0 ? (
                    <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">{t('suppliers.profile.noDuePurchases')}</TableCell></TableRow>
                  ) : duePurchases.map((purchase) => (
                    <TableRow key={purchase.id}>
                      <TableCell className="font-medium">{purchase.po_number || '—'}</TableCell>
                      <TableCell className="whitespace-nowrap">{dateText(purchase.purchase_date)}</TableCell>
                      <TableCell>{money(Number(purchase.total || 0))}</TableCell>
                      <TableCell className="text-emerald-600">{money(Number(purchase.paid_amount || 0))}</TableCell>
                      <TableCell className="font-semibold text-amber-700">{money(Number(purchase.due_amount || 0))}</TableCell>
                      <TableCell><Badge variant="outline" className="capitalize">{formatPaymentStatus(purchase)}</Badge></TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          onClick={() => openDuePayment({
                            purchaseId: purchase.id,
                            invoiceNumber: purchase.po_number || '—',
                            remainingDue: Number(purchase.due_amount || 0),
                          })}
                        >
                          <Wallet className="mr-1 h-4 w-4" />{t('suppliers.profile.pay')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
          <Card className="overflow-hidden">
            <div className="border-b p-4"><h3 className="font-semibold">{t('suppliers.profile.completeDueHistory')}</h3></div>
            <div className="overflow-x-auto">
              <Table className="min-w-[900px]">
                <TableHeader><TableRow>
                  <TableHead>{t('suppliers.profile.date')}</TableHead>
                  <TableHead>{t('suppliers.profile.type')}</TableHead>
                  <TableHead>{t('suppliers.profile.reference')}</TableHead>
                  <TableHead>{t('suppliers.profile.notes')}</TableHead>
                  <TableHead>{t('suppliers.profile.debit')}</TableHead>
                  <TableHead>{t('suppliers.profile.credit')}</TableHead>
                  <TableHead>{t('suppliers.profile.balance')}</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {ledgerHistory.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">{t('suppliers.profile.noLedgerEntries')}</TableCell></TableRow>
                  ) : ledgerHistory.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="whitespace-nowrap">{dateText(entry.date)}</TableCell>
                      <TableCell>{entry.type}</TableCell>
                      <TableCell className="font-medium">{entry.reference}</TableCell>
                      <TableCell className="max-w-[260px] whitespace-normal">{entry.note || '—'}</TableCell>
                      <TableCell>{entry.debit ? money(entry.debit) : '—'}</TableCell>
                      <TableCell>{entry.credit ? money(entry.credit) : '—'}</TableCell>
                      <TableCell className={entry.balance > 0 ? 'font-medium text-amber-700' : 'font-medium'}>{money(entry.balance)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>
          <Dialog
            open={paymentOpen}
            onOpenChange={(open) => {
              if (!processingPayment) setPaymentOpen(open);
            }}
          >
            <DialogContent>
              <DialogHeader><DialogTitle>{t('suppliers.profile.paymentDialogTitle')}</DialogTitle></DialogHeader>
              {selectedDue && (
                <form id="supplier-due-payment-form" onSubmit={(event) => void collectDuePayment(event)} className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    {selectedDue.invoiceNumber} · {t('suppliers.profile.remainingDue')}: {money(selectedDue.remainingDue)}
                  </p>
                  <div className="space-y-2">
                    <Label htmlFor="supplier-payment-amount">{t('suppliers.profile.amount')}</Label>
                    <Input
                      id="supplier-payment-amount"
                      type="number"
                      min="0.01"
                      max={selectedDue.remainingDue}
                      step="0.01"
                      required
                      value={paymentForm.amount}
                      disabled={processingPayment || paymentRetryRequired}
                      onChange={(event) => setPaymentForm({ ...paymentForm, amount: event.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="supplier-payment-method">{t('suppliers.profile.method')}</Label>
                    <select
                      id="supplier-payment-method"
                      className="h-10 w-full rounded-md border bg-background px-3"
                      value={paymentForm.method}
                      disabled={processingPayment || paymentRetryRequired}
                      onChange={(event) => setPaymentForm({ ...paymentForm, method: event.target.value })}
                    >
                      {paymentMethods.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="supplier-payment-date">{t('suppliers.profile.date')}</Label>
                    <Input
                      id="supplier-payment-date"
                      type="date"
                      required
                      value={paymentForm.date}
                      disabled={processingPayment || paymentRetryRequired}
                      onChange={(event) => setPaymentForm({ ...paymentForm, date: event.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="supplier-payment-reference">{t('suppliers.profile.referenceNumber')}</Label>
                    <Input
                      id="supplier-payment-reference"
                      maxLength={120}
                      value={paymentForm.reference}
                      disabled={processingPayment || paymentRetryRequired}
                      onChange={(event) => setPaymentForm({ ...paymentForm, reference: event.target.value })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="supplier-payment-note">{t('suppliers.profile.notes')}</Label>
                    <Input
                      id="supplier-payment-note"
                      maxLength={1000}
                      value={paymentForm.note}
                      disabled={processingPayment || paymentRetryRequired}
                      onChange={(event) => setPaymentForm({ ...paymentForm, note: event.target.value })}
                    />
                  </div>
                </form>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={cancelDuePayment} disabled={processingPayment}>
                  {t('suppliers.profile.cancel')}
                </Button>
                <Button type="submit" form="supplier-due-payment-form" disabled={processingPayment}>
                  {processingPayment ? t('suppliers.profile.processingPayment') : t('suppliers.profile.confirmPayment')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      {activeTab === 'payments' && (
        <>
          {historyControls}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="min-w-[1050px]">
                <TableHeader><TableRow>
                  <TableHead>{t('suppliers.profile.date')}</TableHead>
                  <TableHead>{t('suppliers.profile.reference')}</TableHead>
                  <TableHead>{t('suppliers.profile.amount')}</TableHead>
                  <TableHead>{t('suppliers.profile.method')}</TableHead>
                  <TableHead>{t('suppliers.profile.notes')}</TableHead>
                  <TableHead>{t('suppliers.profile.allocation')}</TableHead>
                  <TableHead>{t('suppliers.profile.action')}</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {filteredPayments.length === 0 ? (
                    <TableRow><TableCell colSpan={7} className="py-8 text-center text-muted-foreground">{t('suppliers.profile.noPayments')}</TableCell></TableRow>
                  ) : pageItems(filteredPayments).map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell className="whitespace-nowrap">{dateText(payment.payment_date)}</TableCell>
                      <TableCell>{payment.reference_number || '—'}</TableCell>
                      <TableCell className="font-medium text-emerald-600">{money(Number(payment.amount || 0))}</TableCell>
                      <TableCell>{paymentMethods.find((method) => method.value === payment.payment_method)?.label || payment.payment_method || '—'}</TableCell>
                      <TableCell className="max-w-[280px] whitespace-normal">{payment.note || '—'}</TableCell>
                      <TableCell>
                        {payment.purchase_id
                          ? <Button variant="link" className="h-auto p-0" onClick={() => router.push(`/admin/purchases?purchase=${encodeURIComponent(payment.purchase_id || '')}`)}>{purchaseInvoiceById.get(payment.purchase_id) || '—'}</Button>
                          : payment.applied_to_previous_due ? t('suppliers.previousDue') : t('suppliers.profile.unallocated')}
                      </TableCell>
                      <TableCell><Button size="sm" variant="outline" onClick={() => setSelectedPayment(payment)}><Eye className="mr-1 h-4 w-4" />{t('suppliers.profile.viewReceipt')}</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {historyPagination}
          </Card>
          <Dialog open={!!selectedPayment} onOpenChange={(open) => !open && setSelectedPayment(null)}>
            <DialogContent>
              <DialogHeader><DialogTitle>{t('suppliers.profile.paymentReceipt')}</DialogTitle></DialogHeader>
              {selectedPayment && <div className="space-y-2 text-sm">
                <p><strong>{t('suppliers.profile.receiptNumber')}:</strong> {selectedPayment.id}</p>
                <p><strong>{t('suppliers.profile.date')}:</strong> {dateText(selectedPayment.payment_date)}</p>
                <p><strong>{t('suppliers.profile.amount')}:</strong> {money(Number(selectedPayment.amount || 0))}</p>
                <p><strong>{t('suppliers.profile.method')}:</strong> {paymentMethods.find((method) => method.value === selectedPayment.payment_method)?.label || selectedPayment.payment_method || '—'}</p>
                <p><strong>{t('suppliers.profile.reference')}:</strong> {selectedPayment.reference_number || '—'}</p>
                <p><strong>{t('suppliers.profile.allocation')}:</strong> {selectedPayment.purchase_id ? purchaseInvoiceById.get(selectedPayment.purchase_id) || '—' : selectedPayment.applied_to_previous_due ? t('suppliers.previousDue') : t('suppliers.profile.unallocated')}</p>
                <p><strong>{t('suppliers.profile.notes')}:</strong> {selectedPayment.note || '—'}</p>
              </div>}
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedPayment(null)}>{t('suppliers.profile.cancel')}</Button>
                <Button onClick={() => selectedPayment && printReceipt(t('suppliers.profile.paymentReceipt'), [
                  [t('suppliers.profile.receiptNumber'), selectedPayment.id],
                  [t('suppliers.profile.supplier'), supplier.name],
                  [t('suppliers.profile.date'), dateText(selectedPayment.payment_date)],
                  [t('suppliers.profile.amount'), money(Number(selectedPayment.amount || 0))],
                  [t('suppliers.profile.method'), paymentMethods.find((method) => method.value === selectedPayment.payment_method)?.label || selectedPayment.payment_method || '—'],
                  [t('suppliers.profile.reference'), selectedPayment.reference_number || '—'],
                  [t('suppliers.profile.allocation'), selectedPayment.purchase_id ? purchaseInvoiceById.get(selectedPayment.purchase_id) || '—' : selectedPayment.applied_to_previous_due ? t('suppliers.previousDue') : t('suppliers.profile.unallocated')],
                  [t('suppliers.profile.notes'), selectedPayment.note || '—'],
                ])}><Printer className="mr-2 h-4 w-4" />{t('common.print')}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      {activeTab === 'returns' && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Card className="p-4"><p className="text-xs text-muted-foreground">{t('suppliers.totalReturned')}</p><p className="mt-1 text-lg font-bold">{money(returnTotal)}</p></Card>
            <Card className="p-4"><p className="text-xs text-muted-foreground">{t('suppliers.profile.refundOrCreditReceived')}</p><p className="mt-1 text-lg font-bold">{money(returnCredit)}</p><p className="mt-1 text-xs text-muted-foreground">{t('suppliers.profile.balanceNote')}</p></Card>
          </div>
          {historyControls}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="min-w-[1150px]">
                <TableHeader><TableRow>
                  <TableHead>{t('suppliers.profile.returnInvoice')}</TableHead>
                  <TableHead>{t('suppliers.profile.originalInvoice')}</TableHead>
                  <TableHead>{t('suppliers.profile.date')}</TableHead>
                  <TableHead>{t('suppliers.profile.items')}</TableHead>
                  <TableHead>{t('suppliers.profile.reason')}</TableHead>
                  <TableHead>{t('suppliers.profile.returnAmount')}</TableHead>
                  <TableHead>{t('suppliers.profile.refundOrCreditReceived')}</TableHead>
                  <TableHead>{t('suppliers.profile.status')}</TableHead>
                  <TableHead>{t('suppliers.profile.action')}</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {filteredReturns.length === 0 ? (
                    <TableRow><TableCell colSpan={9} className="py-8 text-center text-muted-foreground">{t('suppliers.profile.noReturns')}</TableCell></TableRow>
                  ) : pageItems(filteredReturns).map((returned) => (
                    <TableRow key={returned.id}>
                      <TableCell className="font-medium">{returned.po_number}</TableCell>
                      <TableCell>{returned.original_purchase_id ? purchaseInvoiceById.get(returned.original_purchase_id) || '—' : '—'}</TableCell>
                      <TableCell className="whitespace-nowrap">{dateText(returned.return_date)}</TableCell>
                      <TableCell className="max-w-[320px] whitespace-normal">
                        {(returned.purchase_return_items || []).map((item) => {
                          const purchaseItem = item.purchase_item_id ? purchaseItemById.get(item.purchase_item_id) : null;
                          return <div key={item.id}>
                            <p>{item.product_name || '—'} × {item.quantity} · {money(Number(item.total || 0))}</p>
                            <p className="text-xs text-muted-foreground">{[
                              purchaseItem?.sku_snapshot && `SKU: ${purchaseItem.sku_snapshot}`,
                              purchaseItem?.barcode_snapshot && `Barcode: ${purchaseItem.barcode_snapshot}`,
                            ].filter(Boolean).join(' · ') || '—'}</p>
                          </div>;
                        })}
                      </TableCell>
                      <TableCell className="max-w-[220px] whitespace-normal">{returned.reason || returned.notes || '—'}</TableCell>
                      <TableCell>{money(Number(returned.total || 0))}</TableCell>
                      <TableCell>{returned.status === 'completed' ? t('suppliers.profile.returnCreditNote') : '—'}</TableCell>
                      <TableCell><Badge variant={returned.status === 'completed' ? 'default' : 'secondary'} className="capitalize">{returned.status}</Badge></TableCell>
                      <TableCell><Button size="sm" variant="outline" onClick={() => setSelectedReturn(returned)}><Eye className="mr-1 h-4 w-4" />{t('suppliers.profile.viewDetails')}</Button></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {historyPagination}
          </Card>
          <Dialog open={!!selectedReturn} onOpenChange={(open) => !open && setSelectedReturn(null)}>
            <DialogContent>
              <DialogHeader><DialogTitle>{t('suppliers.profile.returnDetails')}</DialogTitle></DialogHeader>
              {selectedReturn && <div className="space-y-2 text-sm">
                <p><strong>{t('suppliers.profile.returnInvoice')}:</strong> {selectedReturn.po_number}</p>
                <p><strong>{t('suppliers.profile.originalInvoice')}:</strong> {selectedReturn.original_purchase_id ? purchaseInvoiceById.get(selectedReturn.original_purchase_id) || '—' : '—'}</p>
                <p><strong>{t('suppliers.profile.date')}:</strong> {dateText(selectedReturn.return_date)}</p>
                <p><strong>{t('suppliers.profile.returnAmount')}:</strong> {money(Number(selectedReturn.total || 0))}</p>
                <p><strong>{t('suppliers.profile.refundOrCreditReceived')}:</strong> {selectedReturn.status === 'completed' ? t('suppliers.profile.returnCreditNote') : '—'}</p>
                <p><strong>{t('suppliers.profile.reason')}:</strong> {selectedReturn.reason || '—'}</p>
                <p><strong>{t('suppliers.profile.notes')}:</strong> {selectedReturn.notes || '—'}</p>
                <p><strong>{t('suppliers.profile.status')}:</strong> {selectedReturn.status}</p>
                <ul className="list-disc space-y-1 pl-5">{(selectedReturn.purchase_return_items || []).map((item) => {
                  const purchaseItem = item.purchase_item_id ? purchaseItemById.get(item.purchase_item_id) : null;
                  return <li key={item.id}>{item.product_name || '—'} · {item.quantity} × {money(Number(item.total || 0) / Math.max(Number(item.quantity || 0), 1))}; {[
                    purchaseItem?.sku_snapshot && `SKU: ${purchaseItem.sku_snapshot}`,
                    purchaseItem?.barcode_snapshot && `Barcode: ${purchaseItem.barcode_snapshot}`,
                  ].filter(Boolean).join(' · ') || '—'}</li>;
                })}</ul>
              </div>}
              <DialogFooter>
                <Button variant="outline" onClick={() => setSelectedReturn(null)}>{t('suppliers.profile.cancel')}</Button>
                <Button onClick={() => selectedReturn && printReceipt(t('suppliers.profile.returnDetails'), [
                  [t('suppliers.profile.supplier'), supplier.name],
                  [t('suppliers.profile.returnInvoice'), selectedReturn.po_number],
                  [t('suppliers.profile.originalInvoice'), selectedReturn.original_purchase_id ? purchaseInvoiceById.get(selectedReturn.original_purchase_id) || '—' : '—'],
                  [t('suppliers.profile.date'), dateText(selectedReturn.return_date)],
                  [t('suppliers.profile.returnAmount'), money(Number(selectedReturn.total || 0))],
                  [t('suppliers.profile.refundOrCreditReceived'), selectedReturn.status === 'completed' ? t('suppliers.profile.returnCreditNote') : '—'],
                  [t('suppliers.profile.reason'), selectedReturn.reason || '—'],
                  [t('suppliers.profile.status'), selectedReturn.status],
                ], (selectedReturn.purchase_return_items || []).map((item) => `${item.product_name || '—'} × ${item.quantity} · ${money(Number(item.total || 0))}`))}><Printer className="mr-2 h-4 w-4" />{t('common.print')}</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}

      {activeTab === 'activity' && (
        <>
          <p className="text-sm text-muted-foreground">{t('suppliers.profile.activityNote')}</p>
          {historyControls}
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <Table className="min-w-[850px]">
              <TableHeader><TableRow>
                <TableHead>{t('suppliers.profile.date')}</TableHead>
                <TableHead>{t('suppliers.profile.type')}</TableHead>
                <TableHead>{t('suppliers.profile.reference')}</TableHead>
                <TableHead>{t('suppliers.profile.notes')}</TableHead>
                <TableHead>{t('suppliers.profile.amount')}</TableHead>
                <TableHead>{t('suppliers.profile.action')}</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {filteredActivity.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-muted-foreground">{t('suppliers.profile.noActivity')}</TableCell></TableRow>
                ) : pageItems(filteredActivity).map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap">{dateText(entry.date)}</TableCell>
                    <TableCell>{entry.type}</TableCell>
                    <TableCell className="font-medium">{entry.reference}</TableCell>
                    <TableCell className="max-w-[320px] whitespace-normal">{entry.note || '—'}</TableCell>
                    <TableCell>{entry.amount ? money(entry.amount) : '—'}</TableCell>
                    <TableCell>
                      {entry.purchaseId && <Button variant="link" className="h-auto p-0" onClick={() => router.push(`/admin/purchases?purchase=${encodeURIComponent(entry.purchaseId || '')}`)}>{t('suppliers.profile.viewPurchase')}</Button>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
            {historyPagination}
          </Card>
        </>
      )}

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader><DialogTitle>{t('suppliers.editSupplier')}</DialogTitle></DialogHeader>
          {supplierForm && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {([
                ['name', t('common.name'), 'text'],
                ['company_name', t('suppliers.companyName'), 'text'],
                ['contact_person', t('suppliers.contactPerson'), 'text'],
                ['phone', t('common.phone'), 'tel'],
                ['alt_phone', t('suppliers.alternatePhone'), 'tel'],
                ['email', t('common.email'), 'email'],
                ['address', t('common.address'), 'text'],
                ['city', t('suppliers.city'), 'text'],
                ['country', t('suppliers.country'), 'text'],
                ['father_name', t('suppliers.fatherName'), 'text'],
                ['nid_number', t('suppliers.nidNumber'), 'text'],
                ['date_of_birth', t('suppliers.dateOfBirth'), 'date'],
                ['bank_account', t('suppliers.bankAccount'), 'text'],
                ['alt_bank_account', t('suppliers.alternateBankAccount'), 'text'],
                ['referral_note', t('suppliers.referralNote'), 'text'],
                ['note', t('suppliers.note'), 'text'],
                ['image_url', t('suppliers.imageUrl'), 'url'],
              ] as Array<[keyof SupplierEditForm, string, string]>).map(([field, label, type]) => (
                <div key={field} className="space-y-2">
                  <Label htmlFor={`supplier-${field}`}>{label}{field === 'name' ? ' *' : ''}</Label>
                  <Input
                    id={`supplier-${field}`}
                    type={type}
                    value={supplierForm[field]}
                    required={field === 'name'}
                    onChange={(event) => setSupplierForm((current) => current ? { ...current, [field]: event.target.value } : current)}
                  />
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={savingSupplier}>{t('common.cancel')}</Button>
            <Button onClick={() => void handleSaveSupplier()} disabled={savingSupplier || !supplierForm?.name.trim()}>
              {savingSupplier ? t('suppliers.profile.saving') : t('common.update')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {confirmationDialog}
    </div>
  );
}
