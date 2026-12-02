ALTER TABLE public.purchase_items
  ADD COLUMN IF NOT EXISTS product_id_snapshot uuid,
  ADD COLUMN IF NOT EXISTS sku_snapshot text,
  ADD COLUMN IF NOT EXISTS barcode_snapshot text;

CREATE OR REPLACE FUNCTION public.snapshot_purchase_item_product_identity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_product record;
BEGIN
  IF NEW.product_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT product.id, product.name, product.sku, product.barcode
  INTO v_product
  FROM public.products AS product
  WHERE product.id = NEW.product_id
    AND product.store_id = NEW.store_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase item product must belong to the same store'
      USING ERRCODE = '23503';
  END IF;

  NEW.product_id_snapshot := v_product.id;
  NEW.product_name := v_product.name;
  NEW.sku_snapshot := v_product.sku;
  NEW.barcode_snapshot := v_product.barcode;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_purchase_item_product_identity()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS b_snapshot_purchase_item_product_identity
  ON public.purchase_items;
CREATE TRIGGER b_snapshot_purchase_item_product_identity
  BEFORE INSERT ON public.purchase_items
  FOR EACH ROW
  EXECUTE FUNCTION public.snapshot_purchase_item_product_identity();

NOTIFY pgrst, 'reload schema';
