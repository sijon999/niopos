BEGIN;

ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS variant_id uuid;

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_variants_id_store_unique
  ON public.product_variants (id, store_id);

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_constraint
    WHERE conname = 'sale_items_variant_store_fk'
      AND conrelid = 'public.sale_items'::regclass
  ) THEN
    ALTER TABLE public.sale_items
      ADD CONSTRAINT sale_items_variant_store_fk
      FOREIGN KEY (variant_id, store_id)
      REFERENCES public.product_variants (id, store_id);
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS idx_sale_items_variant_store
  ON public.sale_items (variant_id, store_id);

DO $migration$
DECLARE
  v_signature regprocedure;
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.complete_pos_sale_internal(jsonb, uuid, numeric, text, numeric, uuid)'::regprocedure
  ]
  LOOP
    SELECT pg_catalog.pg_get_functiondef(v_signature) INTO v_definition;
    v_definition := pg_catalog.replace(v_definition, chr(13), '');

    v_old := $old$v_product products%ROWTYPE;$old$;
    v_new := $new$v_product products%ROWTYPE;
  v_variant_id uuid;
  v_variant public.product_variants%ROWTYPE;$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one product row declaration in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$SELECT * INTO v_product FROM products WHERE id = (v_item->>'product_id')::uuid FOR UPDATE;$old$;
    v_new := $new$SELECT * INTO v_product FROM products WHERE id = (v_item->>'product_id')::uuid FOR UPDATE;
    v_variant_id := NULLIF(v_item->>'variant_id', '')::uuid;
    IF v_variant_id IS NOT NULL THEN
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Product unavailable';
      END IF;
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = v_variant_id
        AND product_id = v_product.id
        AND store_id = v_product.store_id
        AND status = 'active'
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Product variant unavailable';
      END IF;
    END IF;$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> 2 * pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected two product row lookups in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$IF v_product.stock < v_quantity THEN
      RAISE EXCEPTION 'Insufficient stock';
    END IF;$old$;
    v_new := $new$IF v_variant_id IS NOT NULL THEN
      IF COALESCE(v_variant.stock_quantity, 0) < v_quantity THEN
        RAISE EXCEPTION 'Insufficient variant stock';
      END IF;
    ELSIF COALESCE(v_product.stock, 0) < v_quantity THEN
      RAISE EXCEPTION 'Insufficient stock';
    END IF;$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one product stock check in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$v_price := COALESCE(v_product.discount_price, v_product.selling_price, 0);$old$;
    v_new := $new$IF v_variant_id IS NOT NULL THEN
      v_price := COALESCE(v_variant.selling_price, 0);
    ELSE
      v_price := COALESCE(v_product.discount_price, v_product.selling_price, 0);
    END IF;$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> 2 * pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected two product price calculations in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$sale_id, product_id, product_name, quantity, price, discount, total,
      discount_type, discount_value, discount_amount, unit_price, final_unit_price$old$;
    v_new := $new$sale_id, product_id, variant_id, product_name, quantity, price, discount, total,
      discount_type, discount_value, discount_amount, unit_price, final_unit_price$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one sale item column list in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$v_sale_id, v_product.id, v_product.name, v_quantity, v_price, v_line_discount, v_line_total,$old$;
    v_new := $new$v_sale_id, v_product.id, v_variant_id, v_product.name, v_quantity, v_price, v_line_discount, v_line_total,$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one sale item value list in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$v_final_unit_price, v_product.sku$old$;
    v_new := $new$v_final_unit_price,
      CASE
        WHEN v_variant_id IS NULL THEN v_product.sku
        ELSE COALESCE(v_variant.variant_sku, v_variant.barcode, v_product.sku)
      END$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one SKU snapshot value in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$UPDATE products SET stock = stock - v_quantity, updated_at = now() WHERE id = v_product.id;$old$;
    v_new := $new$IF v_variant_id IS NOT NULL THEN
      UPDATE public.product_variants
      SET stock_quantity = stock_quantity - v_quantity
      WHERE id = v_variant_id
        AND product_id = v_product.id
        AND store_id = v_product.store_id
        AND stock_quantity >= v_quantity;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Insufficient variant stock';
      END IF;
    ELSE
      UPDATE products SET stock = stock - v_quantity, updated_at = now() WHERE id = v_product.id;
    END IF;$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one product stock update in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$VALUES (v_product.id, 'out', v_quantity, v_invoice_number, 'POS sale');$old$;
    v_new := $new$VALUES (
      v_product.id,
      'out',
      v_quantity,
      v_invoice_number,
      CASE
        WHEN v_variant_id IS NULL THEN 'POS sale'
        ELSE 'POS sale variant ' || COALESCE(v_variant.variant_sku, v_variant.id::text)
      END
    );$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one POS stock movement row in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    EXECUTE v_definition;
  END LOOP;
END;
$migration$;

DO $migration$
DECLARE
  v_signature regprocedure;
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  FOREACH v_signature IN ARRAY ARRAY[
    'public.complete_pos_sale(jsonb, uuid, numeric, text, numeric)'::regprocedure,
    'public.complete_pos_sale(jsonb, uuid, numeric, text, numeric, uuid)'::regprocedure
  ]
  LOOP
    SELECT pg_catalog.pg_get_functiondef(v_signature) INTO v_definition;
    v_definition := pg_catalog.replace(v_definition, chr(13), '');

    v_old := $old$  v_store_id uuid;$old$;
    v_new := $new$  v_store_id uuid;
  v_item jsonb;
  v_product_id uuid;
  v_variant_id uuid;
  v_quantity numeric;$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one store id declaration in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    v_old := $old$  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'An approved store account is required'
      USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.lower(pg_catalog.coalesce(p_payment_method, '')) = 'due' THEN$old$;
    v_new := $new$  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'An approved store account is required'
      USING ERRCODE = '42501';
  END IF;

  IF p_cart IS NULL OR pg_catalog.jsonb_typeof(p_cart) <> 'array'
    OR pg_catalog.jsonb_array_length(p_cart) = 0 THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_cart)
  LOOP
    v_product_id := NULLIF(v_item ->> 'product_id', '')::uuid;
    v_variant_id := NULLIF(v_item ->> 'variant_id', '')::uuid;
    v_quantity := NULLIF(v_item ->> 'quantity', '')::numeric;
    IF v_product_id IS NULL OR v_quantity IS NULL OR v_quantity <= 0 OR v_quantity > 100000 THEN
      RAISE EXCEPTION 'Invalid cart item';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.products AS product
      WHERE product.id = v_product_id
        AND product.store_id = v_store_id
        AND product.status = 'active'
        AND COALESCE(product.is_deleted, false) = false
    ) THEN
      RAISE EXCEPTION 'Product is not available in this store'
        USING ERRCODE = '42501';
    END IF;

    IF v_variant_id IS NULL THEN
      IF EXISTS (
        SELECT 1
        FROM public.products AS product
        WHERE product.id = v_product_id
          AND product.store_id = v_store_id
          AND (
            product.product_type = 'variant'
            OR EXISTS (
              SELECT 1
              FROM public.product_variants AS variant
              WHERE variant.product_id = product.id
                AND variant.store_id = v_store_id
                AND variant.status = 'active'
            )
          )
      ) THEN
        RAISE EXCEPTION 'A product variant must be selected';
      END IF;
    ELSIF v_quantity <> pg_catalog.trunc(v_quantity) THEN
      RAISE EXCEPTION 'Variant quantity must be a whole number';
    ELSIF NOT EXISTS (
      SELECT 1
      FROM public.product_variants AS variant
      WHERE variant.id = v_variant_id
        AND variant.product_id = v_product_id
        AND variant.store_id = v_store_id
        AND variant.status = 'active'
    ) THEN
      RAISE EXCEPTION 'Product variant is not available in this store'
        USING ERRCODE = '42501';
    END IF;
  END LOOP;

  PERFORM product.id
  FROM public.products AS product
  WHERE product.store_id = v_store_id
    AND product.id IN (
      SELECT (item.value ->> 'product_id')::uuid
      FROM pg_catalog.jsonb_array_elements(p_cart) AS item(value)
    )
  ORDER BY product.id
  FOR UPDATE;

  PERFORM variant.id
  FROM public.product_variants AS variant
  WHERE variant.store_id = v_store_id
    AND variant.id IN (
      SELECT NULLIF(item.value ->> 'variant_id', '')::uuid
      FROM pg_catalog.jsonb_array_elements(p_cart) AS item(value)
      WHERE NULLIF(item.value ->> 'variant_id', '') IS NOT NULL
    )
  ORDER BY variant.id
  FOR UPDATE;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT (item.value ->> 'product_id')::uuid AS product_id,
             SUM((item.value ->> 'quantity')::numeric) AS requested_quantity
      FROM pg_catalog.jsonb_array_elements(p_cart) AS item(value)
      WHERE NULLIF(item.value ->> 'variant_id', '') IS NULL
      GROUP BY 1
    ) AS requested
    JOIN public.products AS product
      ON product.id = requested.product_id
     AND product.store_id = v_store_id
    WHERE COALESCE(product.stock, 0) < requested.requested_quantity
  ) THEN
    RAISE EXCEPTION 'Insufficient stock for one or more products';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM (
      SELECT (item.value ->> 'product_id')::uuid AS product_id,
             (item.value ->> 'variant_id')::uuid AS variant_id,
             SUM((item.value ->> 'quantity')::numeric) AS requested_quantity
      FROM pg_catalog.jsonb_array_elements(p_cart) AS item(value)
      WHERE NULLIF(item.value ->> 'variant_id', '') IS NOT NULL
      GROUP BY 1, 2
    ) AS requested
    JOIN public.product_variants AS variant
      ON variant.id = requested.variant_id
     AND variant.product_id = requested.product_id
     AND variant.store_id = v_store_id
    WHERE COALESCE(variant.stock_quantity, 0) < requested.requested_quantity
  ) THEN
    RAISE EXCEPTION 'Insufficient stock for one or more variants';
  END IF;

  IF pg_catalog.lower(pg_catalog.coalesce(p_payment_method, '')) = 'due' THEN$new$;
    IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
      RAISE EXCEPTION 'Expected one POS store-validation insertion point in %', v_signature;
    END IF;
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);

    IF v_signature = 'public.complete_pos_sale(jsonb, uuid, numeric, text, numeric)'::regprocedure THEN
      v_old := $old$  RETURN public.complete_pos_sale_internal(
    p_cart,
    p_customer_id,
    p_discount,
    p_payment_method,
    p_paid_amount
  );$old$;
      v_new := $new$  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_array_elements(p_cart) AS item(value)
    WHERE NULLIF(item.value ->> 'variant_id', '') IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'This POS sale RPC cannot process selected variants';
  END IF;

  RETURN public.complete_pos_sale_internal(
    p_cart,
    p_customer_id,
    p_discount,
    p_payment_method,
    p_paid_amount
  );$new$;
      IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
        RAISE EXCEPTION 'Expected one legacy POS sale delegate in %', v_signature;
      END IF;
      v_definition := pg_catalog.replace(v_definition, v_old, v_new);
    END IF;

    EXECUTE v_definition;
  END LOOP;
END;
$migration$;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef('public.cancel_sale(uuid)'::regprocedure)
  INTO v_definition;
  v_definition := pg_catalog.replace(v_definition, chr(13), '');

  v_old := $old$UPDATE products SET stock = stock + v_item.quantity, updated_at = now()
      WHERE id = v_item.product_id;$old$;
  v_new := $new$IF v_item.variant_id IS NOT NULL THEN
        UPDATE public.product_variants
        SET stock_quantity = stock_quantity + v_item.quantity
        WHERE id = v_item.variant_id
          AND product_id = v_item.product_id
          AND store_id = v_sale.store_id;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'Cannot cancel sale: variant is unavailable';
        END IF;
      ELSE
        UPDATE products SET stock = stock + v_item.quantity, updated_at = now()
        WHERE id = v_item.product_id;
      END IF;$new$;
  IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
    RAISE EXCEPTION 'Expected one sale cancellation stock update';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'public.complete_sale_return(uuid, jsonb, text, uuid)'::regprocedure
  ) INTO v_definition;
  v_definition := pg_catalog.replace(v_definition, chr(13), '');

  v_old := $old$'sale_item_id',v_sale_item.id,'product_id',v_sale_item.product_id$old$;
  v_new := $new$'sale_item_id',v_sale_item.id,'variant_id',v_sale_item.variant_id,'product_id',v_sale_item.product_id$new$;
  IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
    RAISE EXCEPTION 'Expected one returned sale-item identity payload';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := $old$IF v_line->>'condition'='good' THEN UPDATE public.products SET stock=stock+(v_line->>'quantity')::numeric,updated_at=now() WHERE id=(v_line->>'product_id')::uuid AND store_id=v_store_id; v_error:='return_stock_update_failed'; ELSE$old$;
  v_new := $new$IF v_line->>'condition'='good' THEN
   IF NULLIF(v_line->>'variant_id','') IS NOT NULL THEN
    IF (v_line->>'quantity')::numeric <> pg_catalog.trunc((v_line->>'quantity')::numeric) THEN
      RAISE EXCEPTION USING ERRCODE='22023', MESSAGE='Variant return quantity must be a whole number';
    END IF;
    UPDATE public.product_variants
    SET stock_quantity=stock_quantity+(v_line->>'quantity')::integer
    WHERE id=(v_line->>'variant_id')::uuid
      AND product_id=(v_line->>'product_id')::uuid
      AND store_id=v_store_id;
    v_error:='return_variant_stock_update_failed';
   ELSE
    UPDATE public.products SET stock=stock+(v_line->>'quantity')::numeric,updated_at=now() WHERE id=(v_line->>'product_id')::uuid AND store_id=v_store_id;
    v_error:='return_stock_update_failed';
   END IF;
  ELSE$new$;
  IF pg_catalog.length(v_definition) - pg_catalog.length(pg_catalog.replace(v_definition, v_old, '')) <> pg_catalog.length(v_old) THEN
    RAISE EXCEPTION 'Expected one returned inventory update block';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;

DO $migration$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'product_variants'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.product_variants;
  END IF;
END;
$migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;