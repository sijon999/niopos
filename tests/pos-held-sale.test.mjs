import assert from 'node:assert/strict';
import test from 'node:test';

const customer = { id: 'customer-1', name: 'Test Customer', phone: '5551234' };
const localStorageValues = new Map();
const localStorage = {
  getItem: (key) => localStorageValues.get(key) ?? null,
  setItem: (key, value) => localStorageValues.set(key, value),
  removeItem: (key) => localStorageValues.delete(key),
};
globalThis.window = { localStorage };
const { calcLineDiscount, calcLineTotal, clampCartQuantity, getCartItemId, isValidDueSaleCustomer, usePOSStore } = await import('../store/pos-store.ts');
const { findPOSProductByBarcode, findPOSProductVariantByBarcode } = await import('../lib/pos-barcode.ts');

test('clamps typed cart quantities to a positive whole number within stock', () => {
  assert.equal(clampCartQuantity(0, 20), 1);
  assert.equal(clampCartQuantity(-5, 20), 1);
  assert.equal(clampCartQuantity(12.8, 20), 12);
  assert.equal(clampCartQuantity(99, 20), 20);
  assert.equal(clampCartQuantity(Number.NaN, 20), 1);
});

test('requires a named customer with a phone number for due sales', () => {
  assert.equal(isValidDueSaleCustomer('cash', null), true);
  assert.equal(isValidDueSaleCustomer('due', null), false);
  assert.equal(isValidDueSaleCustomer('due', { name: 'Customer', phone: null }), false);
  assert.equal(isValidDueSaleCustomer('due', { name: '  ', phone: '5551234' }), false);
  assert.equal(isValidDueSaleCustomer('due', { name: 'Customer', phone: '5551234' }), true);
});

test('keeps variants distinct and increments only the selected variant within its stock', () => {
  const product = {
    id: 'shirt-1',
    name: 'Shirt',
    sku: 'SHIRT',
    selling_price: 20,
    discount_price: null,
    stock: 0,
    image_url: null,
  };
  const small = {
    id: 'variant-small',
    product_id: product.id,
    variant_sku: 'SHIRT-S',
    barcode: null,
    size: 'S',
    color: 'Blue',
    material: null,
    weight: null,
    design: null,
    selling_price: 22,
    stock_quantity: 2,
    image_url: null,
  };
  const large = { ...small, id: 'variant-large', variant_sku: 'SHIRT-L', size: 'L', selling_price: 25, stock_quantity: 3 };

  usePOSStore.getState().clearCart();
  usePOSStore.getState().addToCart(product, small);
  usePOSStore.getState().addToCart(product, small);
  usePOSStore.getState().addToCart(product, small);
  usePOSStore.getState().addToCart(product, large);

  const { cart } = usePOSStore.getState();
  assert.equal(cart.length, 2);
  assert.equal(cart[0].product_id, product.id);
  assert.equal(cart[0].variant_id, small.id);
  assert.equal(cart[0].sku, small.variant_sku);
  assert.equal(cart[0].price, small.selling_price);
  assert.equal(cart[0].stock, small.stock_quantity);
  assert.equal(cart[0].quantity, 2);
  assert.equal(cart[1].variant_id, large.id);
  assert.equal(cart[1].quantity, 1);
  assert.notEqual(getCartItemId(cart[0]), getCartItemId(cart[1]));
  usePOSStore.getState().updateItemDiscount(getCartItemId(cart[0]), 'percentage', 10);
  const state = usePOSStore.getState();
  assert.equal(state.getSubtotal(), 69);
  assert.equal(state.getItemDiscounts(), 4.4);
  assert.equal(state.getTax(), 3.23);
  assert.equal(state.getTotal(), 67.83);
});

test('adds simple products directly and increments repeated clicks up to stock', () => {
  const product = {
    id: 'coffee-direct',
    name: 'Coffee',
    sku: 'COF-1',
    selling_price: 8,
    discount_price: null,
    stock: 2,
    image_url: null,
  };
  usePOSStore.getState().clearCart();

  usePOSStore.getState().addToCart(product);
  usePOSStore.getState().addToCart(product);
  usePOSStore.getState().addToCart(product);

  const { cart } = usePOSStore.getState();
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 2);
  assert.equal(cart[0].price, 8);
});

test('restores a multi-product held sale without changing quantities, prices, discounts, or totals', () => {
  const cart = [
    {
      product_id: 'pen-1',
      name: 'Pen',
      sku: 'PEN-1',
      price: 2,
      quantity: 5,
      stock: 20,
      image_url: null,
      discount_type: 'percentage',
      discount_value: 12.5,
    },
    {
      product_id: 'book-1',
      name: 'Book',
      sku: 'BOOK-1',
      price: 10,
      quantity: 2,
      stock: 10,
      image_url: null,
      discount_type: 'fixed',
      discount_value: 1.25,
    },
  ];

  usePOSStore.getState().restoreHeldSale({
    cart: [{
      product_id: 'stale-item',
      name: 'Stale item',
      price: 99,
      quantity: 1,
      stock: 2,
      discount_type: 'fixed',
      discount_value: 3,
    }],
    customer: null,
    discount: 0,
    paymentMethod: 'cash',
    paidAmount: 0,
    offerId: null,
  });
  usePOSStore.getState().restoreHeldSale({
    cart,
    customer,
    discount: 4,
    paymentMethod: 'mobile',
    paidAmount: 20,
    offerId: 'offer-1',
  });

  const state = usePOSStore.getState();
  assert.deepEqual(state.cart, cart);
  assert.equal(state.getSubtotal(), 30);
  assert.equal(calcLineDiscount(state.cart[0]), 1.25);
  assert.equal(calcLineDiscount(state.cart[1]), 2.5);
  assert.equal(calcLineTotal(state.cart[0]), 8.75);
  assert.equal(calcLineTotal(state.cart[1]), 17.5);
  assert.equal(state.getItemDiscounts(), 3.75);
  assert.equal(state.getTax(), 1.31);
  assert.equal(state.getTotal(), 27.56);
  assert.equal(state.discount, 4);
  assert.equal(state.selectedCustomer, customer);
  assert.equal(state.selectedCustomerId, customer.id);
  assert.equal(state.paymentMethod, 'mobile');
  assert.equal(state.paidAmount, 20);
  assert.equal(state.selectedOfferId, 'offer-1');
});

test('restores a single held item instead of incrementing it in the current cart', () => {
  const cart = [{
    product_id: 'pen-1',
    name: 'Pen',
    price: 2,
    quantity: 5,
    stock: 20,
    discount_type: 'fixed',
    discount_value: 0.5,
  }];

  usePOSStore.getState().restoreHeldSale({
    cart,
    customer: null,
    discount: 0,
    paymentMethod: 'cash',
    paidAmount: 0,
    offerId: null,
  });

  const state = usePOSStore.getState();
  assert.deepEqual(state.cart, cart);
  assert.equal(state.cart.length, 1);
  assert.equal(state.cart[0].quantity, 5);
  assert.equal(calcLineDiscount(state.cart[0]), 2.5);
  assert.equal(state.getSubtotal(), 10);
});

test('finds a scanned barcode or SKU and adds exactly one matching product to the cart', () => {
  const product = {
    id: 'coffee-1',
    name: 'Coffee',
    sku: 'COF-1',
    barcode: 'AbC123',
    selling_price: 8,
    discount_price: null,
    stock: 10,
    image_url: null,
  };

  assert.equal(findPOSProductByBarcode([product], ' abc123 '), product);
  assert.equal(findPOSProductByBarcode([product], ' cof-1 '), product);

  usePOSStore.getState().clearCart();
  const match = findPOSProductByBarcode([product], 'ABC123');
  usePOSStore.getState().addToCart(match);

  const state = usePOSStore.getState();
  assert.equal(state.cart.length, 1);
  assert.equal(state.cart[0].product_id, product.id);
  assert.equal(state.cart[0].quantity, 1);
});

test('finds active product variants by barcode or SKU without matching inactive variants', () => {
  const product = {
    id: 'shoe-1',
    name: 'Shoe',
    product_variants: [
      { id: 'shoe-variant-1', status: 'active', variant_sku: 'SHOE-BLUE', barcode: 'Blue-123' },
      { id: 'shoe-variant-2', status: 'inactive', variant_sku: 'SHOE-OLD', barcode: 'Old-123' },
    ],
  };

  assert.deepEqual(findPOSProductVariantByBarcode([product], ' blue-123 '), {
    product,
    variant: product.product_variants[0],
  });
  assert.equal(findPOSProductVariantByBarcode([product], 'shoe-blue').variant, product.product_variants[0]);
  assert.equal(findPOSProductVariantByBarcode([product], 'old-123'), undefined);
});

test('POS barcode lookup matches leading-zero barcodes without numeric coercion', () => {
  const product = {
    id: 'zero-barcode',
    name: 'Zero Barcode Product',
    sku: null,
    barcode: '00125',
    selling_price: 1,
    discount_price: null,
    stock: 1,
    image_url: null,
  };

  assert.equal(findPOSProductByBarcode([product], '00125'), product);
  assert.equal(findPOSProductByBarcode([product], '125'), undefined);
});
