'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Edit2, Truck, Search, Mail, Phone, MapPin, Upload, Eye, Users, Wallet, ChevronLeft, ChevronRight, Printer, Download, Power } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import { supabase } from '@/lib/supabase';
import type { Supplier } from '@/types';
import { toast } from 'sonner';
import { useTranslation } from '@/hooks/use-translation';
import { useConfirmation } from '@/hooks/use-confirmation';
import { GenericImportCSVDialog } from '@/components/generic-import-csv-dialog';
import { fetchAllPages } from '@/lib/supabase-pagination';
import { escapeCsvCell, escapeHtml } from '@/lib/safe-export';

type SupplierSort = 'name' | 'total_buy' | 'total_due' | 'last_transaction';
type SupplierListPurchase = {
  id: string;
  supplier_id: string | null;
  purchase_date: string | null;
  total: number;
  paid_amount: number;
  due_amount: number;
  status: string;
};
type SupplierListPayment = {
  supplier_id: string | null;
  purchase_id: string | null;
  applied_to_previous_due: boolean;
  payment_date: string | null;
  amount: number;
};
type SupplierListReturn = {
  supplier_id: string | null;
  original_purchase_id: string | null;
  return_date: string | null;
  total: number;
  status: string;
};
type SupplierFinancialSummary = { total_buy: number; total_paid: number; total_due: number; total_return: number };
const PAGE_SIZE = 10;

const emptySupplierForm = {
  name: '',
  company_name: '',
  contact_person: '',
  email: '',
  phone: '',
  address: '',
  city: '',
  country: '',
  note: '',
};

export default function SuppliersPage() {
  const { t, locale } = useTranslation();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sortBy, setSortBy] = useState<SupplierSort>('name');
  const [page, setPage] = useState(1);
  const [lastTransactionBySupplier, setLastTransactionBySupplier] = useState<Record<string, string>>({});
  const [supplierFinancials, setSupplierFinancials] = useState<Record<string, SupplierFinancialSummary>>({});
  const [storeId, setStoreId] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [form, setForm] = useState({ ...emptySupplierForm });
  const { confirmUpdate, confirmAction, dialog: confirmationDialog } = useConfirmation();

  const loadData = useCallback(async () => {
    setLoading(true);
    const { data: currentStoreId, error: storeError } = await supabase.rpc('get_my_store_id');
    if (storeError || !currentStoreId) {
      console.error('Could not determine the current store for supplier management', storeError);
      toast.error(t('suppliers.loadFailed'));
      setLoading(false);
      return;
    }
    setStoreId(currentStoreId);
    const [supplierResult, purchaseDates, paymentDates, returnDates] = await Promise.all([
      fetchAllPages<Supplier>((from, to) => supabase.from('suppliers').select('*').eq('store_id', currentStoreId).order('name').range(from, to)),
      fetchAllPages<SupplierListPurchase>((from, to) => supabase.from('purchases').select('id, supplier_id, purchase_date, total, paid_amount, due_amount, status').eq('store_id', currentStoreId).order('id').range(from, to)),
      fetchAllPages<SupplierListPayment>((from, to) => supabase.from('supplier_payments').select('supplier_id, purchase_id, applied_to_previous_due, payment_date, amount').eq('store_id', currentStoreId).order('id').range(from, to)),
      fetchAllPages<SupplierListReturn>((from, to) => supabase.from('purchase_returns').select('supplier_id, original_purchase_id, return_date, total, status').eq('store_id', currentStoreId).order('id').range(from, to)),
    ]);
    const error = supplierResult.error || purchaseDates.error || paymentDates.error || returnDates.error;
    if (error || !supplierResult.data || !purchaseDates.data || !paymentDates.data || !returnDates.data) {
      console.error('Could not load supplier management data', error);
      toast.error(error?.message || t('suppliers.loadFailed'));
      setLoading(false);
      return;
    }
    const suppliersData = supplierResult.data;
    const purchasesData = purchaseDates.data;
    const paymentsData = paymentDates.data;
    const returnsData = returnDates.data;
    const latestTransactions: Record<string, string> = {};
    [...purchasesData.map((item) => ({ supplier_id: item.supplier_id, date: item.purchase_date })),
      ...paymentsData.map((item) => ({ supplier_id: item.supplier_id, date: item.payment_date })),
      ...returnsData.map((item) => ({ supplier_id: item.supplier_id, date: item.return_date }))].forEach(({ supplier_id, date }) => {
      if (supplier_id && date && (!latestTransactions[supplier_id] || date > latestTransactions[supplier_id])) {
        latestTransactions[supplier_id] = date;
      }
    });
    const summaries: Record<string, SupplierFinancialSummary> = {};
    suppliersData.forEach((supplier) => {
      const purchases = purchasesData.filter((purchase) => purchase.supplier_id === supplier.id && purchase.status === 'received');
      const payments = paymentsData.filter((payment) => payment.supplier_id === supplier.id);
      const returns = returnsData.filter((returned) => returned.supplier_id === supplier.id && returned.status === 'completed');
      const eligiblePurchaseIds = new Set(purchases.map((purchase) => purchase.id));
      const allocatedPayments = new Map<string, number>();
      payments.forEach((payment) => {
        if (payment.purchase_id && eligiblePurchaseIds.has(payment.purchase_id)) {
          allocatedPayments.set(payment.purchase_id, (allocatedPayments.get(payment.purchase_id) || 0) + Number(payment.amount || 0));
        }
      });
      const returnedByPurchase = new Map<string, number>();
      returns.forEach((returned) => {
        if (returned.original_purchase_id) {
          returnedByPurchase.set(returned.original_purchase_id, (returnedByPurchase.get(returned.original_purchase_id) || 0) + Number(returned.total || 0));
        }
      });
      const totalBuy = purchases.reduce((sum, purchase) => sum + Number(purchase.total || 0), 0);
      const totalPaidFromPurchases = purchases.reduce((sum, purchase) =>
        sum + Math.max(Number(purchase.paid_amount || 0), allocatedPayments.get(purchase.id) || 0), 0);
      const unallocatedPayments = payments.filter((payment) => !payment.purchase_id);
      const totalPaid = totalPaidFromPurchases + unallocatedPayments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      const invoiceDue = purchases.reduce((sum, purchase) => sum + Number(purchase.due_amount || 0), 0);
      const previousDuePaid = unallocatedPayments.filter((payment) => payment.applied_to_previous_due).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      const otherUnallocatedPayments = unallocatedPayments.filter((payment) => !payment.applied_to_previous_due).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
      const returnCredit = purchases.reduce((sum, purchase) => {
        const paid = Math.max(Number(purchase.paid_amount || 0), allocatedPayments.get(purchase.id) || 0);
        const originalDue = Math.max(0, Number(purchase.total || 0) - paid);
        return sum + Math.max(0, (returnedByPurchase.get(purchase.id) || 0) - originalDue);
      }, 0) + returns
        .filter((returned) => !returned.original_purchase_id || !eligiblePurchaseIds.has(returned.original_purchase_id))
        .reduce((sum, returned) => sum + Number(returned.total || 0), 0);
      summaries[supplier.id] = {
        total_buy: totalBuy,
        total_paid: totalPaid,
        total_due: Math.max(0, invoiceDue + Math.max(0, Number(supplier.previous_due || 0) - previousDuePaid) - otherUnallocatedPayments - returnCredit),
        total_return: returns.reduce((sum, returned) => sum + Number(returned.total || 0), 0),
      };
    });
    setSuppliers(suppliersData);
    setLastTransactionBySupplier(latestTransactions);
    setSupplierFinancials(summaries);
    setLoading(false);
  }, [t]);

  useEffect(() => { void loadData(); }, [loadData]);

  const normalizedSearch = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    const matchingSuppliers = suppliers.filter((supplier) =>
      (statusFilter === 'all' || supplier.status === statusFilter)
      && (!normalizedSearch || [
        supplier.name,
        supplier.company_name,
        supplier.contact_person,
        supplier.email,
        supplier.phone,
        supplier.alt_phone,
        supplier.address,
        supplier.city,
        supplier.note,
      ].some((value) => value?.toLowerCase().includes(normalizedSearch)))
    );
    return matchingSuppliers.sort((left, right) => {
      if (sortBy === 'last_transaction') {
        return (lastTransactionBySupplier[right.id] || '').localeCompare(lastTransactionBySupplier[left.id] || '');
      }
      if (sortBy === 'total_buy' || sortBy === 'total_due') {
        return Number(supplierFinancials[right.id]?.[sortBy] || 0) - Number(supplierFinancials[left.id]?.[sortBy] || 0);
      }
      return left.name.localeCompare(right.name);
    });
  }, [lastTransactionBySupplier, normalizedSearch, sortBy, statusFilter, supplierFinancials, suppliers]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visibleSuppliers = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const formatMoney = (value: number) => `৳${Number(value || 0).toLocaleString(locale === 'bn' ? 'bn-BD' : 'en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  useEffect(() => { setPage(1); }, [normalizedSearch, sortBy, statusFilter]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  const handleSave = async () => {
    if (!form.name) { toast.error(t('suppliers.nameRequired')); return; }
    if (editing) {
      const supplierId = editing.id;
      const confirmed = await confirmUpdate({
        successMessage: t('suppliers.updateSuccess'),
        action: async () => {
          if (!storeId) throw new Error(t('suppliers.loadFailed'));
          const { error } = await supabase.from('suppliers').update(form).eq('id', supplierId).eq('store_id', storeId);
          if (error) throw error;
          await loadData();
        },
      });
      if (confirmed) {
        setDialogOpen(false);
        setEditing(null);
        setForm({ ...emptySupplierForm });
      }
      return;
    } else {
      if (!storeId) {
        toast.error(t('suppliers.loadFailed'));
        return;
      }
      const { error: insertError } = await supabase
        .from('suppliers')
        .insert({ ...form, store_id: storeId, status: 'active', balance: 0 });
      if (insertError) {
        console.error('Could not create supplier', insertError);
        toast.error(`${t('common.createFailed')}: ${insertError.message}`);
        return;
      }
      toast.success(t('suppliers.createSuccess'));
    }
    setDialogOpen(false); setEditing(null); setForm({ ...emptySupplierForm });
    await loadData();
  };

  const handleStatusToggle = async (supplier: Supplier) => {
    if (!storeId) {
      toast.error(t('suppliers.loadFailed'));
      return;
    }
    const nextStatus = supplier.status === 'active' ? 'inactive' : 'active';
    await confirmAction({
      title: nextStatus === 'inactive' ? t('suppliers.profile.deactivateTitle') : t('suppliers.profile.activateTitle'),
      description: nextStatus === 'inactive' ? t('suppliers.profile.deactivateDescription') : t('suppliers.profile.activateDescription'),
      confirmLabel: nextStatus === 'inactive' ? t('suppliers.profile.deactivate') : t('suppliers.profile.activate'),
      destructive: nextStatus === 'inactive',
      successMessage: nextStatus === 'inactive' ? t('suppliers.profile.deactivated') : t('suppliers.profile.activated'),
      action: async () => {
        const { error } = await supabase.from('suppliers').update({ status: nextStatus }).eq('id', supplier.id).eq('store_id', storeId);
        if (error) throw error;
        await loadData();
      },
    });
  };

  const exportSuppliers = () => {
    const rows = [
      ['Supplier', 'Company', 'Contact Person', 'Phone', 'Email', 'Address', 'Total Purchase', 'Total Paid', 'Total Due', 'Total Returned', 'Status'],
      ...filtered.map((supplier) => {
        const summary = supplierFinancials[supplier.id];
        return [
          supplier.name,
          supplier.company_name || '',
          supplier.contact_person || '',
          supplier.phone || '',
          supplier.email || '',
          [supplier.address, supplier.city, supplier.country].filter(Boolean).join(', '),
          (summary?.total_buy || 0).toFixed(2),
          (summary?.total_paid || 0).toFixed(2),
          (summary?.total_due || 0).toFixed(2),
          (summary?.total_return || 0).toFixed(2),
          supplier.status,
        ];
      }),
    ];
    const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'suppliers.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const printSuppliers = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      toast.error(t('suppliers.profile.printBlocked'));
      return;
    }
    const rows = filtered.map((supplier) => {
      const summary = supplierFinancials[supplier.id];
      return `<tr><td>${escapeHtml(supplier.name)}</td><td>${escapeHtml(supplier.company_name || '')}</td><td>${escapeHtml([supplier.phone, supplier.email].filter(Boolean).join(' · '))}</td><td>${escapeHtml(formatMoney(summary?.total_buy || 0))}</td><td>${escapeHtml(formatMoney(summary?.total_paid || 0))}</td><td>${escapeHtml(formatMoney(summary?.total_due || 0))}</td><td>${escapeHtml(formatMoney(summary?.total_return || 0))}</td><td>${escapeHtml(supplier.status)}</td></tr>`;
    }).join('');
    printWindow.document.write(`<!doctype html><html><head><title>${escapeHtml(t('suppliers.title'))}</title><style>body{font:12px Arial,sans-serif;margin:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #ccc;padding:6px;text-align:left}th{background:#eee}</style></head><body><h1>${escapeHtml(t('suppliers.title'))}</h1><table><thead><tr><th>${escapeHtml(t('common.name'))}</th><th>${escapeHtml(t('suppliers.companyName'))}</th><th>${escapeHtml(t('common.contact'))}</th><th>${escapeHtml(t('suppliers.totalPurchases'))}</th><th>${escapeHtml(t('suppliers.totalPaid'))}</th><th>${escapeHtml(t('suppliers.totalDue'))}</th><th>${escapeHtml(t('suppliers.totalReturned'))}</th><th>${escapeHtml(t('common.status'))}</th></tr></thead><tbody>${rows}</tbody></table></body></html>`);
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-2xl font-bold font-heading">{t('suppliers.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('suppliers.subtitle')}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}><Upload className="w-4 h-4 mr-2" /> Import CSV</Button>
          <Button variant="outline" size="sm" onClick={printSuppliers}><Printer className="mr-2 h-4 w-4" />{t('common.print')}</Button>
          <Button variant="outline" size="sm" onClick={exportSuppliers}><Download className="mr-2 h-4 w-4" />{t('common.export')}</Button>
          <Button size="sm" className="bg-gradient-to-r from-slate-800 to-black" onClick={() => { setEditing(null); setForm({ ...emptySupplierForm }); setDialogOpen(true); }}>
            <Plus className="w-4 h-4 mr-2" /> {t('suppliers.addSupplier')}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: t('suppliers.totalSuppliers'), value: suppliers.length, icon: Users, color: 'from-slate-800 to-black' },
          { label: t('suppliers.activeSuppliers'), value: suppliers.filter((supplier) => supplier.status === 'active').length, icon: Truck, color: 'from-emerald-500 to-teal-600' },
          { label: t('suppliers.totalPurchases'), value: formatMoney(Object.values(supplierFinancials).reduce((sum, summary) => sum + summary.total_buy, 0)), icon: Wallet, color: 'from-blue-500 to-cyan-600' },
          { label: t('suppliers.totalDue'), value: formatMoney(Object.values(supplierFinancials).reduce((sum, summary) => sum + summary.total_due, 0)), icon: Wallet, color: 'from-amber-500 to-orange-600' },
        ].map((stat, index) => (
          <motion.div key={stat.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.05 }}>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                <div className={`flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br ${stat.color}`}>
                  <stat.icon className="h-5 w-5 text-white" />
                </div>
                <div className="min-w-0"><p className="text-xs text-muted-foreground">{stat.label}</p><p className="truncate text-xl font-bold">{stat.value}</p></div>
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input placeholder={t('suppliers.search')} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <select aria-label={t('common.status')} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="all">{t('suppliers.allStatuses')}</option>
            <option value="active">{t('common.active')}</option>
            <option value="inactive">{t('common.inactive')}</option>
          </select>
          <select aria-label={t('suppliers.sortBy')} value={sortBy} onChange={(event) => setSortBy(event.target.value as SupplierSort)} className="h-9 rounded-md border border-input bg-background px-3 text-sm">
            <option value="name">{t('suppliers.sortByName')}</option>
            <option value="total_buy">{t('suppliers.sortByPurchases')}</option>
            <option value="total_due">{t('suppliers.sortByDue')}</option>
            <option value="last_transaction">{t('suppliers.sortByLastTransaction')}</option>
          </select>
        </div>
        <p className="text-sm text-muted-foreground">{t('suppliers.showingSuppliers', { count: filtered.length })}</p>
      </div>

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table className="min-w-[1200px]">
            <TableHeader>
              <TableRow>
                <TableHead>{t('common.name')}</TableHead>
                <TableHead>{t('suppliers.companyName')}</TableHead>
                <TableHead>{t('common.contact')}</TableHead>
                <TableHead>{t('suppliers.totalPurchases')}</TableHead>
                <TableHead>{t('suppliers.totalPaid')}</TableHead>
                <TableHead>{t('suppliers.totalDue')}</TableHead>
                <TableHead>{t('suppliers.totalReturned')}</TableHead>
                <TableHead>{t('suppliers.lastTransaction')}</TableHead>
                <TableHead>{t('common.status')}</TableHead>
                <TableHead className="text-right">{t('common.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? Array.from({ length: 5 }).map((_, index) => (
                <TableRow key={index}>{Array.from({ length: 10 }).map((__, cellIndex) => <TableCell key={cellIndex}><div className="h-4 animate-pulse rounded bg-muted" /></TableCell>)}</TableRow>
              )) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={10} className="py-12 text-center text-muted-foreground">{t('suppliers.noSuppliers')}</TableCell></TableRow>
              ) : visibleSuppliers.map((supplier, index) => (
                <motion.tr key={supplier.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: index * 0.02 }} className="hover:bg-muted/50">
                  <TableCell className="font-medium">
                    <p>{supplier.name}</p>
                    {supplier.contact_person && <p className="text-xs font-normal text-muted-foreground">{supplier.contact_person}</p>}
                  </TableCell>
                  <TableCell>{supplier.company_name || '—'}</TableCell>
                  <TableCell>
                    <div className="space-y-0.5">
                      {supplier.email && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Mail className="h-3 w-3" />{supplier.email}</p>}
                      {supplier.phone && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Phone className="h-3 w-3" />{supplier.phone}</p>}
                      {(supplier.address || supplier.city || supplier.country) && <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{[supplier.address, supplier.city, supplier.country].filter(Boolean).join(', ')}</p>}
                    </div>
                  </TableCell>
                  <TableCell className="font-medium">{formatMoney(supplierFinancials[supplier.id]?.total_buy || 0)}</TableCell>
                  <TableCell className="font-medium text-emerald-600">{formatMoney(supplierFinancials[supplier.id]?.total_paid || 0)}</TableCell>
                  <TableCell className={Number(supplierFinancials[supplier.id]?.total_due || 0) > 0 ? 'font-medium text-amber-600' : 'text-muted-foreground'}>
                    {formatMoney(supplierFinancials[supplier.id]?.total_due || 0)}
                  </TableCell>
                  <TableCell>{formatMoney(supplierFinancials[supplier.id]?.total_return || 0)}</TableCell>
                  <TableCell className="whitespace-nowrap">{lastTransactionBySupplier[supplier.id] ? new Date(lastTransactionBySupplier[supplier.id]).toLocaleDateString(locale === 'bn' ? 'bn-BD' : 'en-US') : '—'}</TableCell>
                  <TableCell><Badge variant="secondary" className={supplier.status === 'active' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : ''}>{t(supplier.status === 'active' ? 'common.active' : 'common.inactive')}</Badge></TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Link href={`/admin/suppliers/${supplier.id}`}>
                        <Button size="icon" variant="ghost" className="h-8 w-8" title={t('suppliers.viewProfile')}><Eye className="h-4 w-4" /></Button>
                      </Link>
                      <Button size="icon" variant="ghost" className="h-8 w-8" title={t('suppliers.editSupplier')} onClick={() => {
                        setEditing(supplier);
                        setForm({
                          name: supplier.name,
                          company_name: supplier.company_name || '',
                          contact_person: supplier.contact_person || '',
                          email: supplier.email || '',
                          phone: supplier.phone || '',
                          address: supplier.address || '',
                          city: supplier.city || '',
                          country: supplier.country || '',
                          note: supplier.note || '',
                        });
                        setDialogOpen(true);
                      }}>
                        <Edit2 className="h-4 w-4" />
                      </Button>
                      <Button size="icon" variant="ghost" className={`h-8 w-8 ${supplier.status === 'active' ? 'text-rose-600' : 'text-emerald-600'}`} title={supplier.status === 'active' ? t('suppliers.profile.deactivate') : t('suppliers.profile.activate')} onClick={() => void handleStatusToggle(supplier)}>
                        <Power className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </motion.tr>
              ))}
            </TableBody>
          </Table>
        </div>
        {!loading && filtered.length > 0 && (
          <div className="flex items-center justify-between border-t px-4 py-3">
            <p className="text-sm text-muted-foreground">{t('suppliers.pageOf', { page, pageCount })}</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft className="mr-1 h-4 w-4" />{t('common.previous')}</Button>
              <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => setPage((current) => Math.min(pageCount, current + 1))}>{t('common.next')}<ChevronRight className="ml-1 h-4 w-4" /></Button>
            </div>
          </div>
        )}
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing ? t('suppliers.editSupplier') : t('suppliers.addSupplier')}</DialogTitle></DialogHeader>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2 col-span-full"><Label>{t('common.name')} *</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t('suppliers.companyName')}</Label><Input value={form.company_name} onChange={(e) => setForm({ ...form, company_name: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t('suppliers.contactPerson')}</Label><Input value={form.contact_person} onChange={(e) => setForm({ ...form, contact_person: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t('common.phone')}</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t('common.email')}</Label><Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t('suppliers.city')}</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div className="space-y-2 col-span-full"><Label>{t('common.address')}</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div className="space-y-2"><Label>{t('suppliers.country')}</Label><Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} /></div>
            <div className="space-y-2 col-span-full"><Label>{t('suppliers.note')}</Label><Input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{t('common.cancel')}</Button>
            <Button className="bg-gradient-to-r from-slate-800 to-black" onClick={handleSave}>{editing ? t('common.update') : t('common.create')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <GenericImportCSVDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        title={t('suppliers.title')}
        tableName="suppliers"
        templateName="supplier-import-template.csv"
        fields={[
          { key: 'name', label: t('common.name'), aliases: ['name', 'supplier', 'supplier_name', 'supplier name', 'সাপ্লাইয়ার', 'সরবরাহকারী'], required: true },
          { key: 'company_name', label: t('suppliers.companyName'), aliases: ['company_name', 'company name', 'company', 'প্রতিষ্ঠানের নাম'] },
          { key: 'contact_person', label: t('suppliers.contactPerson'), aliases: ['contact_person', 'contact person', 'যোগাযোগকারী'] },
          { key: 'email', label: t('common.email'), aliases: ['email', 'email_address', 'ইমেইল'] },
          { key: 'phone', label: t('common.phone'), aliases: ['phone', 'mobile', 'phone_number', 'মোবাইল'] },
          { key: 'address', label: t('common.address'), aliases: ['address', 'location', 'ঠিকানা'] },
          { key: 'city', label: t('suppliers.city'), aliases: ['city', 'town', 'শহর'] },
          { key: 'country', label: t('suppliers.country'), aliases: ['country', 'দেশ'] },
          { key: 'note', label: t('suppliers.note'), aliases: ['note', 'notes', 'নোট'] },
          { key: 'status', label: t('common.status'), aliases: ['status', 'স্ট্যাটাস'] },
        ]}
        existingNames={suppliers.map((item) => item.name)}
        preparePayload={async (values) => {
          if (!storeId) throw new Error(t('suppliers.loadFailed'));
          return {
            name: values.name,
            company_name: values.company_name || null,
            contact_person: values.contact_person || null,
            email: values.email || null,
            phone: values.phone || null,
            address: values.address || null,
            city: values.city || null,
            country: values.country || null,
            note: values.note || null,
            status: values.status?.toLowerCase() === 'inactive' ? 'inactive' : 'active',
            balance: 0,
            store_id: storeId,
          };
        }}
        onComplete={loadData}
      />
      {confirmationDialog}
    </div>
  );
}
