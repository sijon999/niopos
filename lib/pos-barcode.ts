import type { Product, ProductVariant } from '../types';

export type POSProductVariantMatch = {
  product: Product;
  variant: ProductVariant;
};

export function findPOSProductByBarcode(products: Product[], value: string): Product | undefined {
  const barcode = value.trim().toLowerCase();
  if (!barcode) return undefined;
  return products.find((item) =>
    item.barcode?.trim().toLowerCase() === barcode
    || item.sku?.trim().toLowerCase() === barcode
  );
}

export function findPOSProductVariantByBarcode(
  products: Product[],
  value: string
): POSProductVariantMatch | undefined {
  const barcode = value.trim().toLowerCase();
  if (!barcode) return undefined;

  for (const product of products) {
    const variant = product.product_variants?.find((item) =>
      item.status === 'active'
      && (item.barcode?.trim().toLowerCase() === barcode
        || item.variant_sku?.trim().toLowerCase() === barcode)
    );
    if (variant) return { product, variant };
  }
  return undefined;
}
