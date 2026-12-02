'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Loader2, Package, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useConfirmation } from '@/hooks/use-confirmation';
import { useTranslation } from '@/hooks/use-translation';
import { supabase } from '@/lib/supabase';

type Branch = {
  id: string;
  name: string;
  is_default: boolean;
};

type ProductOption = {
  id: string;
  name: string;
  product_code: string | null;
  sku: string | null;
  barcode: string | null;
  unit: string | null;
  stock: number;
};

type StockAdjustmentRow = {
  id: string;
  adjusted_at: string;
  product_id: string;
  product_name: string;
  sku: string | null;
  barcode: string | null;
  previous_quantity: number;
  new_quantity: number;
  difference: number;
  reason: string | null;
  reason_details: string | null;
  notes: string | null;
  adjusted_by: string | null;
  branch_id: string | null;
};

const PAGE_SIZE = 25;
const DECIMAL_QUANTITY_UNITS = /^(kg|g|gram|grams|liter|litre|l|ml|meter|metre|m|cm|mm)$/i;

function isDecimalUnit(unit: string | null): boolean {
  return DECIMAL_QUANTITY_UNITS.test((unit || '').trim());
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) return error.message;
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') {
    return error.message;
  }
  return fallback;
}

export default function StockReconciliationPage() {
  const { t, locale } = useTranslation();
  const { confirmAction, dialog: confirmationDialog } = useConfirmation();
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [productCatalog, setProductCatalog] = useState<ProductOption[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const [productSearch, setProductSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<ProductOption | null>(null);
  const [physicalQuantity, setPhysicalQuantity] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const submissionLock = useRef(false);
  const idempotencyKeyRef = useRef<{ signature: string; key: string } | null>(null);
  const inventoryRequestId = useRef(0);

  const [historySearch, setHistorySearch] = useState('');
  const [debouncedHistorySearch, setDebouncedHistorySearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(0);
  const [historyRows, setHistoryRows] = useState<StockAdjustmentRow[]>([]);
  const [historyCount, setHistoryCount] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const historyRequestId = useRef(0);

  const permissionSet = useMemo(() => new Set(permissions), [permissions]);
  const canViewHistory = permissionSet.has('*')
    || permissionSet.has('stock_reconciliation.view')
    || permissionSet.has('inventory.view');
  const canSetActual = permissionSet.has('*') || permissionSet.has('stock_reconciliation.edit');
  const canIncrease = permissionSet.has('*') || permissionSet.has('actions.adjust_stock_increase');
  const canDecrease = permissionSet.has('*') || permissionSet.has('actions.adjust_stock_decrease');
  const selectedBranch = branches.find((branch) => branch.id === branchId) || null;

  const enteredQuantity = physicalQuantity.trim() === '' ? null : Number(physicalQuantity);
  const difference = selectedProduct && enteredQuantity !== null && Number.isFinite(enteredQuantity)
    ? enteredQuantity - selectedProduct.stock
    : null;
  const directionAllowed = difference === null || difference === 0
    || (difference > 0 ? canIncrease : canDecrease);
  const totalPages = Math.max(1, Math.ceil(historyCount / PAGE_SIZE));

  const matchingProducts = useMemo(() => {
    const query = productSearch.trim().toLocaleLowerCase();
    if (!query || selectedProduct) return [];
    return products.filter((product) => [
      product.name,
      product.product_code || '',
      product.sku || '',
      product.barcode || '',
    ].some((value) => value.toLocaleLowerCase().includes(query))).slice(0, 8);
  }, [productSearch, products, selectedProduct]);

  const branchNames = useMemo(
    () => new Map(branches.map((branch) => [branch.id, branch.name])),
    [branches]
  );

  useEffect(() => {
    let active = true;
    const loadPageData = async () => {
      setLoading(true);
      setPageError(null);
      try {
        const [branchResult, productResult, permissionResult] = await Promise.all([
          supabase.from('branches').select('id, name, is_default').order('name'),
          supabase.from('products')
            .select('id, name, product_code, sku, barcode, unit')
            .eq('is_deleted', false)
            .eq('status', 'active')
            .order('name'),
          supabase.rpc('get_my_permissions'),
        ]);
        if (branchResult.error) throw branchResult.error;
        if (productResult.error) throw productResult.error;
        if (permissionResult.error) throw permissionResult.error;
        if (!active) return;

        const availableBranches = (branchResult.data || []) as Branch[];
        if (availableBranches.length === 0) {
          throw new Error(t('stockAdjustments.noBranches'));
        }
        setBranches(availableBranches);
        setBranchId((current) => current || availableBranches.find((branch) => branch.is_default)?.id || availableBranches[0].id);
        setPermissions(permissionResult.data || []);
        setProductCatalog((productResult.data || []).map((product) => ({
          ...product,
          stock: 0,
        })) as ProductOption[]);
      } catch (error) {
        if (!active) return;
        console.error('[Stock adjustment] Failed to load products, branches, or permissions:', error);
        const message = getErrorMessage(error, t('stockAdjustments.loadFailed'));
        setPageError(message);
        toast.error(message);
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadPageData();
    return () => {
      active = false;
    };
  }, [t]);

  useEffect(() => {
    let active = true;
    const refreshPermissions = async () => {
      const { data, error } = await supabase.rpc('get_my_permissions');
      if (error) {
        console.error('[Stock adjustment] Failed to refresh permissions:', error);
        return;
      }
      if (active) setPermissions(data || []);
    };
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refreshPermissions();
    }, 15000);
    window.addEventListener('focus', refreshPermissions);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshPermissions);
    };
  }, []);

  const loadBranchInventory = useCallback(async () => {
    if (!branchId) return;
    const requestId = ++inventoryRequestId.current;
    setInventoryLoading(true);
    setInventoryError(null);
    setProducts([]);
    try {
      const { data, error } = await supabase
        .from('branch_inventory')
        .select('product_id, quantity')
        .eq('branch_id', branchId);
      if (error) throw error;
      if (requestId !== inventoryRequestId.current) return;
      const quantities = new Map((data || []).map((row) => [row.product_id, Number(row.quantity)]));
      setProducts(productCatalog.map((product) => ({
        ...product,
        stock: quantities.get(product.id) || 0,
      })));
    } catch (error) {
      if (requestId !== inventoryRequestId.current) return;
      console.error('[Stock adjustment] Failed to load branch inventory:', error);
      const message = getErrorMessage(error, t('stockAdjustments.loadFailed'));
      setInventoryError(message);
      toast.error(message);
    } finally {
      if (requestId === inventoryRequestId.current) setInventoryLoading(false);
    }
  }, [branchId, productCatalog, t]);

  useEffect(() => {
    void loadBranchInventory();
  }, [loadBranchInventory]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedHistorySearch(historySearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [historySearch]);

  const loadHistory = useCallback(async () => {
    if (!branchId || !canViewHistory) {
      setHistoryRows([]);
      setHistoryCount(0);
      setHistoryLoading(false);
      return;
    }

    const requestId = ++historyRequestId.current;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      let startDate: Date | null = null;
      let endDate: Date | null = null;
      if (dateFrom) {
        startDate = new Date(`${dateFrom}T00:00:00`);
        if (Number.isNaN(startDate.getTime())) throw new Error(t('stockAdjustments.invalidDateRange'));
      }
      if (dateTo) {
        endDate = new Date(`${dateTo}T00:00:00`);
        if (Number.isNaN(endDate.getTime())) throw new Error(t('stockAdjustments.invalidDateRange'));
      }
      if (dateFrom && dateTo && dateFrom > dateTo) {
        throw new Error(t('stockAdjustments.invalidDateRange'));
      }
      if (endDate) endDate.setDate(endDate.getDate() + 1);

      let query = supabase.from('stock_adjustments')
        .select(
          'id, adjusted_at, product_id, product_name, sku, barcode, previous_quantity, new_quantity, difference, reason, reason_details, notes, adjusted_by, branch_id',
          { count: 'exact' }
        )
        .eq('branch_id', branchId);
      if (startDate) query = query.gte('adjusted_at', startDate.toISOString());
      if (endDate) query = query.lt('adjusted_at', endDate.toISOString());
      if (debouncedHistorySearch) query = query.ilike('product_name', `%${debouncedHistorySearch}%`);

      const { data, error, count } = await query
        .order('adjusted_at', { ascending: false })
        .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
      if (error) throw error;
      if (requestId !== historyRequestId.current) return;
      setHistoryRows((data || []) as StockAdjustmentRow[]);
      setHistoryCount(count || 0);
    } catch (error) {
      if (requestId !== historyRequestId.current) return;
      console.error('[Stock adjustment] Failed to load adjustment history:', error);
      const message = getErrorMessage(error, t('stockAdjustments.loadFailed'));
      setHistoryRows([]);
      setHistoryCount(0);
      setHistoryError(message);
      toast.error(message);
    } finally {
      if (requestId === historyRequestId.current) setHistoryLoading(false);
    }
  }, [branchId, canViewHistory, dateFrom, dateTo, debouncedHistorySearch, page, t]);

  useEffect(() => {
    void loadHistory();
    return () => {
      historyRequestId.current += 1;
    };
  }, [loadHistory]);

  const handleProductSearch = (value: string) => {
    setProductSearch(value);
    setSelectedProduct(null);
    setPhysicalQuantity('');
    const barcode = value.trim().toLocaleLowerCase();
    const exactMatch = products.find((product) => product.barcode?.toLocaleLowerCase() === barcode);
    if (exactMatch) {
      setSelectedProduct(exactMatch);
      setProductSearch(exactMatch.name);
    }
  };

  const handleAdjustment = async () => {
    if (!selectedProduct || !selectedBranch || enteredQuantity === null || !Number.isFinite(enteredQuantity) || enteredQuantity < 0) {
      toast.error(t('stockAdjustments.invalidQuantity'));
      return;
    }
    if (!isDecimalUnit(selectedProduct.unit) && !Number.isInteger(enteredQuantity)) {
      toast.error(t('stockAdjustments.wholeQuantityOnly'));
      return;
    }
    if (difference === null) return;
    if (difference === 0) {
      toast.message(t('stockAdjustments.noChange'));
      return;
    }
    if (!canSetActual || !directionAllowed) {
      toast.error(t('stockAdjustments.noPermission'));
      return;
    }
    if (note.trim().length > 500) {
      toast.error(t('stockAdjustments.noteTooLong'));
      return;
    }

    const intendedQuantity = enteredQuantity;
    const intendedDifference = difference;
    setConfirming(true);
    try {
      await confirmAction({
        title: t('stockAdjustments.confirmTitle'),
        description: t('stockAdjustments.confirmBranchDescription', {
          product: selectedProduct.name,
          previous: String(selectedProduct.stock),
          next: String(intendedQuantity),
          unit: selectedProduct.unit || '',
          branch: selectedBranch.name,
        }),
        confirmLabel: t('stockAdjustments.updateStock'),
        cancelLabel: t('common.cancel'),
        destructive: intendedDifference < 0,
        successMessage: t('stockAdjustments.success'),
        action: async () => {
          if (submissionLock.current) return;
          submissionLock.current = true;
          setSaving(true);
          const signature = JSON.stringify([
            branchId,
            selectedProduct.id,
            intendedQuantity,
            note.trim(),
            selectedProduct.stock,
          ]);
          if (idempotencyKeyRef.current?.signature !== signature) {
            idempotencyKeyRef.current = { signature, key: crypto.randomUUID() };
          }
          try {
            const { error } = await supabase.rpc('perform_stock_adjustment_for_branch', {
              p_product_id: selectedProduct.id,
              p_branch_id: branchId,
              p_adjustment_type: 'set_actual',
              p_quantity: intendedQuantity,
              p_reason: 'physical_stock_correction',
              p_reason_details: null,
              p_notes: note.trim() || null,
              p_expected_current_stock: selectedProduct.stock,
              p_idempotency_key: idempotencyKeyRef.current.key,
              p_reconciliation_id: null,
              p_unit_cost: null,
            });
            if (error) throw error;
            idempotencyKeyRef.current = null;
            setSelectedProduct(null);
            setProductSearch('');
            setPhysicalQuantity('');
            setNote('');
            await Promise.all([loadBranchInventory(), loadHistory()]);
          } catch (error) {
            console.error('[Stock adjustment] Failed to update branch stock:', error);
            throw error;
          } finally {
            submissionLock.current = false;
            setSaving(false);
          }
        },
      });
    } finally {
      setConfirming(false);
    }
  };

  const selectProduct = (product: ProductOption) => {
    setSelectedProduct(product);
    setProductSearch(product.name);
    setPhysicalQuantity('');
  };

  return (
    <div className="space-y-6">
      {confirmationDialog}
      <header>
        <h1 className="text-2xl font-bold font-heading">{t('reconciliation.title')}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('reconciliation.subtitle')}</p>
      </header>

      {pageError && (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {pageError}
        </div>
      )}

      {loading ? (
        <Card className="flex items-center justify-center gap-2 p-8 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> {t('common.loading')}
        </Card>
      ) : (
        <>
          <Card className="space-y-5 p-4 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold">{t('stockAdjustments.newAdjustment')}</h2>
                <p className="text-sm text-muted-foreground">{t('stockAdjustments.simpleInstructions')}</p>
              </div>
              {branches.length > 1 ? (
                <div className="w-full sm:w-64">
                  <Label htmlFor="stock-branch">{t('stockAdjustments.branch')}</Label>
                  <Select
                    value={branchId}
                    onValueChange={(value) => {
                      setBranchId(value);
                      setSelectedProduct(null);
                      setProductSearch('');
                      setPhysicalQuantity('');
                      setPage(0);
                    }}
                  >
                    <SelectTrigger id="stock-branch" className="mt-1">
                      <SelectValue placeholder={t('stockAdjustments.branch')} />
                    </SelectTrigger>
                    <SelectContent>
                      {branches.map((branch) => (
                        <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : selectedBranch ? (
                <Badge variant="outline">{selectedBranch.name}</Badge>
              ) : null}
            </div>

            {!canSetActual && (
              <p role="status" className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
                {t('stockAdjustments.noPermission')}
              </p>
            )}
            {inventoryError && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <span className="text-destructive">{inventoryError}</span>
                <Button size="sm" variant="outline" onClick={() => void loadBranchInventory()} disabled={inventoryLoading}>
                  {t('stockAdjustments.retry')}
                </Button>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="relative space-y-1">
                <Label htmlFor="product-search">{t('stockAdjustments.productSearch')}</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="product-search"
                    value={productSearch}
                    onChange={(event) => handleProductSearch(event.target.value)}
                    placeholder={t('stockAdjustments.productSearchPlaceholder')}
                    className="pl-9"
                    autoComplete="off"
                    disabled={inventoryLoading}
                  />
                </div>
                {matchingProducts.length > 0 && (
                  <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover shadow-md">
                    {matchingProducts.map((product) => (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => selectProduct(product)}
                        className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted"
                      >
                        <span className="min-w-0 truncate font-medium">{product.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {product.barcode || product.sku || product.product_code || ''}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                {productSearch.trim() && !selectedProduct && matchingProducts.length === 0 && !inventoryLoading && (
                  <p className="text-sm text-muted-foreground">{t('stockAdjustments.noProductsFound')}</p>
                )}
              </div>

              <div className="space-y-1">
                <Label>{t('stockAdjustments.currentSystemStock')}</Label>
                <div className="flex min-h-10 items-center rounded-md border bg-muted/40 px-3 text-sm">
                  {selectedProduct ? (
                    <span className="font-semibold">
                      {selectedProduct.stock} {selectedProduct.unit || ''}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{t('stockAdjustments.selectProduct')}</span>
                  )}
                  {inventoryLoading && <Loader2 className="ml-auto h-4 w-4 animate-spin text-muted-foreground" />}
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="physical-stock">{t('stockAdjustments.actualQuantity')}</Label>
                <Input
                  id="physical-stock"
                  type="number"
                  min="0"
                  step={selectedProduct && isDecimalUnit(selectedProduct.unit) ? 'any' : '1'}
                  value={physicalQuantity}
                  onChange={(event) => setPhysicalQuantity(event.target.value)}
                  disabled={!selectedProduct || inventoryLoading || !canSetActual}
                  inputMode="decimal"
                />
              </div>

              <div className="space-y-1">
                <Label>{t('stockAdjustments.difference')}</Label>
                <div aria-live="polite" className="flex min-h-10 items-center">
                  {difference === null ? (
                    <span className="text-sm text-muted-foreground">—</span>
                  ) : difference > 0 ? (
                    <Badge className="bg-emerald-100 text-emerald-700 hover:bg-emerald-100">
                      <ArrowUp className="mr-1 h-3 w-3" /> +{difference} {selectedProduct?.unit || ''}
                    </Badge>
                  ) : difference < 0 ? (
                    <Badge className="bg-rose-100 text-rose-700 hover:bg-rose-100">
                      <ArrowDown className="mr-1 h-3 w-3" /> {difference} {selectedProduct?.unit || ''}
                    </Badge>
                  ) : (
                    <Badge variant="secondary">{t('stockAdjustments.noChange')}</Badge>
                  )}
                </div>
              </div>

              <div className="space-y-1 md:col-span-2">
                <Label htmlFor="stock-note">{t('stockAdjustments.noteOptional')}</Label>
                <Textarea
                  id="stock-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={t('stockAdjustments.notePlaceholder')}
                  maxLength={500}
                  rows={2}
                  disabled={!canSetActual}
                />
              </div>
            </div>

            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
              {difference !== null && difference !== 0 && !directionAllowed && (
                <p role="alert" className="text-sm text-destructive">{t('stockAdjustments.noPermission')}</p>
              )}
              <Button
                type="button"
                onClick={() => void handleAdjustment()}
                disabled={
                  confirming || saving || !selectedProduct || !selectedBranch
                  || !physicalQuantity.trim() || inventoryLoading || !canSetActual
                  || !directionAllowed || difference === 0
                }
                className="w-full sm:ml-auto sm:w-auto"
              >
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                {t('stockAdjustments.updateStock')}
              </Button>
            </div>
          </Card>

          <Card className="space-y-4 p-4 sm:p-6">
            <div>
              <h2 className="text-lg font-semibold">{t('stockAdjustments.history')}</h2>
              <p className="text-sm text-muted-foreground">{t('stockAdjustments.historyDescription')}</p>
            </div>

            {canViewHistory ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="relative sm:col-span-2 lg:col-span-1">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={historySearch}
                      onChange={(event) => {
                        setHistorySearch(event.target.value);
                        setPage(0);
                      }}
                      placeholder={t('stockAdjustments.search')}
                      className="pl-9"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="history-date-from">{t('stockAdjustments.from')}</Label>
                    <Input
                      id="history-date-from"
                      type="date"
                      value={dateFrom}
                      onChange={(event) => {
                        setDateFrom(event.target.value);
                        setPage(0);
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="history-date-to">{t('stockAdjustments.to')}</Label>
                    <Input
                      id="history-date-to"
                      type="date"
                      value={dateTo}
                      onChange={(event) => {
                        setDateTo(event.target.value);
                        setPage(0);
                      }}
                    />
                  </div>
                </div>

                {historyError && (
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
                    <span className="text-destructive">{historyError}</span>
                    <Button size="sm" variant="outline" onClick={() => void loadHistory()} disabled={historyLoading}>
                      {t('stockAdjustments.retry')}
                    </Button>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{t('stockAdjustments.date')}</TableHead>
                        <TableHead>{t('stockAdjustments.product')}</TableHead>
                        <TableHead>{t('stockAdjustments.previous')}</TableHead>
                        <TableHead>{t('stockAdjustments.actualQuantity')}</TableHead>
                        <TableHead>{t('stockAdjustments.difference')}</TableHead>
                        <TableHead>{t('stockAdjustments.reason')}</TableHead>
                        <TableHead>{t('stockAdjustments.adjustedBy')}</TableHead>
                        <TableHead>{t('stockAdjustments.branch')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {historyLoading ? (
                        <TableRow>
                          <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                            <span className="inline-flex items-center gap-2">
                              <Loader2 className="h-4 w-4 animate-spin" /> {t('stockAdjustments.loadingHistory')}
                            </span>
                          </TableCell>
                        </TableRow>
                      ) : historyError ? (
                        <TableRow>
                          <TableCell colSpan={8} className="py-10 text-center text-destructive">
                            {t('stockAdjustments.historyLoadFailed')}
                          </TableCell>
                        </TableRow>
                      ) : historyRows.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                            <Package className="mx-auto mb-2 h-8 w-8 opacity-50" />
                            {t('stockAdjustments.noData')}
                          </TableCell>
                        </TableRow>
                      ) : historyRows.map((row) => {
                        const rowDifference = Number(row.difference);
                        const reasonLabel = row.reason
                          ? t(`stockAdjustments.reasons.${row.reason}`)
                          : '—';
                        return (
                          <TableRow key={row.id}>
                            <TableCell className="whitespace-nowrap">
                              {new Date(row.adjusted_at).toLocaleString(locale)}
                            </TableCell>
                            <TableCell className="min-w-40">
                              <div className="font-medium">{row.product_name}</div>
                              <div className="text-xs text-muted-foreground">{row.sku || row.barcode || '—'}</div>
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{row.previous_quantity}</TableCell>
                            <TableCell className="whitespace-nowrap">{row.new_quantity}</TableCell>
                            <TableCell className={rowDifference > 0
                              ? 'whitespace-nowrap font-medium text-emerald-600'
                              : rowDifference < 0 ? 'whitespace-nowrap font-medium text-rose-600' : 'whitespace-nowrap'}>
                              {rowDifference > 0 ? `+${rowDifference}` : rowDifference}
                            </TableCell>
                            <TableCell className="min-w-40">
                              <span>{reasonLabel}</span>
                              {(row.notes || row.reason_details) && (
                                <span className="block text-xs text-muted-foreground">{row.notes || row.reason_details}</span>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">{row.adjusted_by || '—'}</TableCell>
                            <TableCell className="whitespace-nowrap">
                              {row.branch_id ? branchNames.get(row.branch_id) || '—' : '—'}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex flex-col gap-2 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                  <span>{historyCount} {t('stockAdjustments.records')}</span>
                  <div className="flex items-center justify-between gap-2 sm:justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page === 0 || historyLoading}
                      onClick={() => setPage((value) => Math.max(0, value - 1))}
                    >
                      {t('common.previous')}
                    </Button>
                    <span>{page + 1} / {totalPages}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={page + 1 >= totalPages || historyLoading}
                      onClick={() => setPage((value) => value + 1)}
                    >
                      {t('common.next')}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <p className="rounded-md bg-muted p-4 text-sm text-muted-foreground">
                {t('stockAdjustments.historyPermissionDenied')}
              </p>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
