import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CartItem, Product, ProductVariant, Customer } from '@/types';

type PendingSaleAttempt = {
  fingerprint: string;
  idempotencyKey: string;
};

export type HeldSaleSnapshot = {
  cart: CartItem[];
  customer: Customer | null;
  discount: number;
  paymentMethod: string;
  paidAmount: number;
  offerId: string | null;
};

export function calcLineDiscount(item: Pick<CartItem, 'price' | 'quantity' | 'discount_type' | 'discount_value'>): number {
  const lineSubtotal = item.price * item.quantity;
  const dtype = item.discount_type || 'percentage';
  const dval = item.discount_value || 0;
  if (dval <= 0) return 0;
  if (dtype === 'percentage') {
    const pct = Math.min(Math.max(dval, 0), 100);
    return Math.round(lineSubtotal * pct / 100 * 100) / 100;
  }
  const fixed = dval * item.quantity;
  return Math.min(Math.max(fixed, 0), lineSubtotal);
}

export function calcLineTotal(item: Pick<CartItem, 'price' | 'quantity' | 'discount_type' | 'discount_value'>): number {
  const lineSubtotal = item.price * item.quantity;
  return Math.round((lineSubtotal - calcLineDiscount(item)) * 100) / 100;
}

export function clampCartQuantity(quantity: number, stock: number): number {
  if (!Number.isFinite(quantity) || !Number.isFinite(stock)) return 1;
  const normalizedQuantity = Math.floor(quantity);
  const normalizedStock = Math.max(1, Math.floor(stock));
  return Math.max(1, Math.min(normalizedQuantity, normalizedStock));
}

export function isValidDueSaleCustomer(
  paymentMethod: string,
  customer: Pick<Customer, 'name' | 'phone'> | null
): boolean {
  if (paymentMethod !== 'due') return true;
  return Boolean(customer?.name?.trim() && customer?.phone?.trim());
}

export function getCartItemId(item: Pick<CartItem, 'product_id' | 'variant_id'>): string {
  return item.variant_id ? `${item.product_id}::variant::${item.variant_id}` : item.product_id;
}

type POSState = {
  ownerId: string | null;
  cart: CartItem[];
  selectedCustomer: Customer | null;
  selectedCustomerId: string | null;
  discount: number;
  paymentMethod: string;
  selectedOfferId: string | null;
  searchQuery: string;
  selectedCategory: string;
  selectedBrand: string;
  paidAmount: number;
  pendingSaleAttempt: PendingSaleAttempt | null;
  setAuthUserId: (userId: string | null) => void;
  addToCart: (product: Product, variant?: ProductVariant) => void;
  restoreHeldSale: (snapshot: HeldSaleSnapshot) => void;
  removeFromCart: (cartItemId: string) => void;
  updateQuantity: (cartItemId: string, quantity: number) => void;
  updateItemDiscount: (cartItemId: string, discountType: 'percentage' | 'fixed', discountValue: number) => void;
  clearCart: () => void;
  setCustomer: (customer: Customer | null) => void;
  setDiscount: (discount: number) => void;
  setPaymentMethod: (method: string) => void;
  setSelectedOfferId: (offerId: string | null) => void;
  setSearchQuery: (query: string) => void;
  setSelectedCategory: (category: string) => void;
  setSelectedBrand: (brand: string) => void;
  setPaidAmount: (amount: number) => void;
  getOrCreateSaleAttempt: (fingerprint: string) => string;
  getSubtotal: () => number;
  getItemDiscounts: () => number;
  getTax: () => number;
  getTotal: () => number;
};

export const usePOSStore = create<POSState>()(
  persist(
    (set, get) => ({
      ownerId: null,
      cart: [],
      selectedCustomer: null,
      selectedCustomerId: null,
      discount: 0,
      paymentMethod: 'cash',
      selectedOfferId: null,
      searchQuery: '',
      selectedCategory: 'all',
      selectedBrand: 'all',
      paidAmount: 0,
      pendingSaleAttempt: null,

      setAuthUserId: (userId) =>
        set((state) => state.ownerId === userId ? state : {
          ownerId: userId,
          cart: [],
          selectedCustomer: null,
          selectedCustomerId: null,
          discount: 0,
          paymentMethod: 'cash',
          selectedOfferId: null,
          searchQuery: '',
          selectedCategory: 'all',
          selectedBrand: 'all',
          paidAmount: 0,
          pendingSaleAttempt: null,
        }),

      addToCart: (product, variant) => {
        const cart = get().cart;
        const cartItemId = getCartItemId({ product_id: product.id, variant_id: variant?.id });
        const existing = cart.find((item) => getCartItemId(item) === cartItemId);
        const stock = variant ? variant.stock_quantity : product.stock;
        if (stock <= 0) return;
        if (existing) {
          if (existing.quantity >= stock) return;
          set({
            cart: cart.map((item) =>
              getCartItemId(item) === cartItemId
                ? { ...item, quantity: item.quantity + 1 }
                : item
            ),
          });
        } else {
          const variantDetails = variant
            ? [variant.size, variant.color, variant.material, variant.weight, variant.design]
              .filter((detail): detail is string => Boolean(detail?.trim()))
              .join(' / ')
            : '';
          set({
            cart: [
              ...cart,
              {
                product_id: product.id,
                variant_id: variant?.id ?? null,
                name: variant
                  ? `${product.name} (${variantDetails || variant.variant_sku || variant.barcode || variant.id.slice(0, 8)})`
                  : product.name,
                sku: variant ? variant.variant_sku || variant.barcode || product.sku : product.sku,
                price: variant ? variant.selling_price : product.discount_price || product.selling_price,
                quantity: 1,
                stock,
                image_url: variant?.image_url || product.image_url,
                discount_type: 'fixed',
                discount_value: 0,
              },
            ],
          });
        }
      },

      restoreHeldSale: (snapshot) =>
        set({
          cart: snapshot.cart.map((item) => ({ ...item })),
          selectedCustomer: snapshot.customer,
          selectedCustomerId: snapshot.customer?.id ?? null,
          discount: snapshot.discount,
          paymentMethod: snapshot.paymentMethod,
          selectedOfferId: snapshot.offerId,
          paidAmount: snapshot.paidAmount,
          pendingSaleAttempt: null,
        }),

      removeFromCart: (cartItemId) =>
        set((state) => ({
          cart: state.cart.filter((item) => getCartItemId(item) !== cartItemId),
        })),

      updateQuantity: (cartItemId, quantity) =>
        set((state) => ({
          cart: state.cart.map((item) =>
            getCartItemId(item) === cartItemId
              ? { ...item, quantity: clampCartQuantity(quantity, item.stock) }
              : item
          ),
        })),

      updateItemDiscount: (cartItemId, discountType, discountValue) =>
        set((state) => ({
          cart: state.cart.map((item) =>
            getCartItemId(item) === cartItemId
              ? { ...item, discount_type: discountType, discount_value: Math.max(0, discountValue) }
              : item
          ),
        })),

      clearCart: () =>
        set({
          cart: [],
          selectedCustomer: null,
          selectedCustomerId: null,
          discount: 0,
          paymentMethod: 'cash',
          selectedOfferId: null,
          paidAmount: 0,
          pendingSaleAttempt: null,
        }),

      setCustomer: (customer) =>
        set({ selectedCustomer: customer, selectedCustomerId: customer?.id ?? null }),
      setDiscount: (discount) => set({ discount: Math.max(0, discount) }),
      setPaymentMethod: (method) => set({ paymentMethod: method }),
      setSelectedOfferId: (offerId) => set({ selectedOfferId: offerId }),
      setSearchQuery: (query) => set({ searchQuery: query }),
      setSelectedCategory: (category) => set({ selectedCategory: category }),
      setSelectedBrand: (brand) => set({ selectedBrand: brand }),
      setPaidAmount: (amount) => set({ paidAmount: amount }),
      getOrCreateSaleAttempt: (fingerprint) => {
        const pendingAttempt = get().pendingSaleAttempt;
        if (pendingAttempt?.fingerprint === fingerprint) {
          return pendingAttempt.idempotencyKey;
        }

        const idempotencyKey = crypto.randomUUID();
        set({ pendingSaleAttempt: { fingerprint, idempotencyKey } });
        return idempotencyKey;
      },

      getSubtotal: () =>
        get().cart.reduce((sum, item) => sum + item.price * item.quantity, 0),

      getItemDiscounts: () =>
        get().cart.reduce((sum, item) => sum + calcLineDiscount(item), 0),

      getTax: () => {
        const subtotal = get().getSubtotal();
        const itemDiscounts = get().getItemDiscounts();
        const afterDiscount = subtotal - itemDiscounts;
        return Math.round(Math.max(0, afterDiscount) * 0.05 * 100) / 100;
      },

      getTotal: () => {
        const subtotal = get().getSubtotal();
        const itemDiscounts = get().getItemDiscounts();
        const tax = get().getTax();
        return Math.round((subtotal - itemDiscounts + tax) * 100) / 100;
      },
    }),
    {
      name: 'niopos-pos-state',
      partialize: (state) => ({
        ownerId: state.ownerId,
        cart: state.cart,
        selectedCustomerId: state.selectedCustomerId,
        discount: state.discount,
        paymentMethod: state.paymentMethod,
        selectedOfferId: state.selectedOfferId,
        searchQuery: state.searchQuery,
        selectedCategory: state.selectedCategory,
        selectedBrand: state.selectedBrand,
        paidAmount: state.paidAmount,
        pendingSaleAttempt: state.pendingSaleAttempt,
      }),
    }
  )
);
