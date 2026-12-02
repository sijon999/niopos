BEGIN;

DO $migration$
BEGIN
  IF to_regprocedure('public.set_current_transaction_branch(uuid)') IS NULL
    OR to_regprocedure('public.complete_purchase_order(uuid,jsonb,numeric,numeric,numeric,text,text,text)') IS NULL
    OR to_regprocedure('public.cancel_purchase_order(uuid)') IS NULL
    OR to_regprocedure('public.complete_purchase_return(uuid,jsonb,text,text)') IS NULL
    OR to_regprocedure('public.cancel_sale(uuid)') IS NULL
    OR to_regprocedure('public.complete_sale_return(uuid,jsonb,text,uuid)') IS NULL
    OR to_regprocedure('public.complete_pos_sale(jsonb,uuid,numeric,text,numeric,uuid,uuid)') IS NULL
    OR to_regprocedure('public.adjust_inventory_stock(uuid,text,numeric,text,text,numeric)') IS NULL
    OR to_regprocedure('public.apply_stock_adjustment_atomic(uuid,text,numeric,text,text,text,numeric,uuid,uuid,numeric)') IS NULL THEN
    RAISE EXCEPTION 'Existing store-scoped transaction RPCs are required for branch wrappers';
  END IF;
END;
$migration$;

CREATE OR REPLACE FUNCTION public.complete_purchase_order_for_branch(
  p_supplier_id uuid,
  p_branch_id uuid,
  p_cart jsonb,
  p_tax_rate numeric,
  p_discount numeric,
  p_paid_amount numeric,
  p_payment_method text,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.set_current_transaction_branch(p_branch_id);
  RETURN public.complete_purchase_order(
    p_supplier_id, p_cart, p_tax_rate, p_discount, p_paid_amount,
    p_payment_method, p_notes, 'main'
  );
END;
$$;
REVOKE ALL ON FUNCTION public.complete_purchase_order_for_branch(uuid, uuid, jsonb, numeric, numeric, numeric, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_purchase_order_for_branch(uuid, uuid, jsonb, numeric, numeric, numeric, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_purchase_order_for_branch(
  p_purchase_id uuid,
  p_branch_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_purchase_branch_id uuid;
BEGIN
  SELECT purchase.branch_id
  INTO v_purchase_branch_id
  FROM public.purchases AS purchase
  WHERE purchase.id = p_purchase_id;
  IF v_purchase_branch_id IS NULL OR v_purchase_branch_id <> p_branch_id THEN
    RAISE EXCEPTION 'Purchase does not belong to the selected branch'
      USING ERRCODE = '23503';
  END IF;
  PERFORM public.set_current_transaction_branch(p_branch_id);
  RETURN public.cancel_purchase_order(p_purchase_id);
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_purchase_order_for_branch(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_purchase_order_for_branch(uuid, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_purchase_return_for_branch(
  p_purchase_id uuid,
  p_branch_id uuid,
  p_lines jsonb,
  p_reason text,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_purchase_branch_id uuid;
BEGIN
  SELECT purchase.branch_id
  INTO v_purchase_branch_id
  FROM public.purchases AS purchase
  WHERE purchase.id = p_purchase_id;
  IF v_purchase_branch_id IS NULL OR v_purchase_branch_id <> p_branch_id THEN
    RAISE EXCEPTION 'Purchase does not belong to the selected branch'
      USING ERRCODE = '23503';
  END IF;
  PERFORM public.set_current_transaction_branch(p_branch_id);
  RETURN public.complete_purchase_return(p_purchase_id, p_lines, p_reason, p_notes);
END;
$$;
REVOKE ALL ON FUNCTION public.complete_purchase_return_for_branch(uuid, uuid, jsonb, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_purchase_return_for_branch(uuid, uuid, jsonb, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_sale_for_branch(
  p_sale_id uuid,
  p_branch_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_sale_branch_id uuid;
BEGIN
  SELECT sale.branch_id
  INTO v_sale_branch_id
  FROM public.sales AS sale
  WHERE sale.id = p_sale_id;
  IF v_sale_branch_id IS NULL OR v_sale_branch_id <> p_branch_id THEN
    RAISE EXCEPTION 'Sale does not belong to the selected branch'
      USING ERRCODE = '23503';
  END IF;
  PERFORM public.set_current_transaction_branch(p_branch_id);
  RETURN public.cancel_sale(p_sale_id);
END;
$$;
REVOKE ALL ON FUNCTION public.cancel_sale_for_branch(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_sale_for_branch(uuid, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_sale_return_for_branch(
  p_sale_id uuid,
  p_branch_id uuid,
  p_items jsonb,
  p_refund_method text,
  p_idempotency_key uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_sale_branch_id uuid;
BEGIN
  SELECT sale.branch_id
  INTO v_sale_branch_id
  FROM public.sales AS sale
  WHERE sale.id = p_sale_id;
  IF v_sale_branch_id IS NULL OR v_sale_branch_id <> p_branch_id THEN
    RAISE EXCEPTION 'Sale does not belong to the selected branch'
      USING ERRCODE = '23503';
  END IF;
  PERFORM public.set_current_transaction_branch(p_branch_id);
  RETURN public.complete_sale_return(p_sale_id, p_items, p_refund_method, p_idempotency_key);
END;
$$;
REVOKE ALL ON FUNCTION public.complete_sale_return_for_branch(uuid, uuid, jsonb, text, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_sale_return_for_branch(uuid, uuid, jsonb, text, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_pos_sale_for_branch(
  p_cart jsonb,
  p_customer_id uuid,
  p_discount numeric,
  p_payment_method text,
  p_paid_amount numeric,
  p_idempotency_key uuid,
  p_offer_id uuid,
  p_branch_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_branch_key_hash text;
  v_branch_id_text text;
  v_branch_idempotency_key uuid;
BEGIN
  PERFORM public.set_current_transaction_branch(p_branch_id);
  v_branch_key_hash := pg_catalog.md5(p_idempotency_key::text || ':' || p_branch_id::text);
  v_branch_id_text := pg_catalog.substr(v_branch_key_hash, 1, 8) || '-'
    || pg_catalog.substr(v_branch_key_hash, 9, 4) || '-'
    || pg_catalog.substr(v_branch_key_hash, 13, 4) || '-'
    || pg_catalog.substr(v_branch_key_hash, 17, 4) || '-'
    || pg_catalog.substr(v_branch_key_hash, 21, 12);
  v_branch_idempotency_key := v_branch_id_text::uuid;
  RETURN public.complete_pos_sale(
    p_cart, p_customer_id, p_discount, p_payment_method, p_paid_amount,
    v_branch_idempotency_key, p_offer_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.complete_pos_sale_for_branch(jsonb, uuid, numeric, text, numeric, uuid, uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_pos_sale_for_branch(jsonb, uuid, numeric, text, numeric, uuid, uuid, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.adjust_inventory_stock_for_branch(
  p_product_id uuid,
  p_branch_id uuid,
  p_direction text,
  p_quantity numeric,
  p_reason text,
  p_note text DEFAULT NULL,
  p_purchase_price numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.set_current_transaction_branch(p_branch_id);
  RETURN public.adjust_inventory_stock(
    p_product_id, p_direction, p_quantity, p_reason, p_note, p_purchase_price
  );
END;
$$;
REVOKE ALL ON FUNCTION public.adjust_inventory_stock_for_branch(uuid, uuid, text, numeric, text, text, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_inventory_stock_for_branch(uuid, uuid, text, numeric, text, text, numeric)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.perform_stock_adjustment_for_branch(
  p_product_id uuid,
  p_branch_id uuid,
  p_adjustment_type text,
  p_quantity numeric,
  p_reason text,
  p_reason_details text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_expected_current_stock numeric DEFAULT NULL,
  p_idempotency_key uuid DEFAULT NULL,
  p_reconciliation_id uuid DEFAULT NULL,
  p_unit_cost numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_store_id uuid := public.get_my_store_id();
  v_product public.products%ROWTYPE;
  v_reconciliation public.stock_reconciliations%ROWTYPE;
  v_existing public.stock_adjustments%ROWTYPE;
  v_branch_quantity numeric;
  v_branch_target numeric;
  v_global_target numeric;
  v_delta numeric;
  v_reason text := NULLIF(pg_catalog.btrim(p_reason), '');
  v_details text := NULLIF(pg_catalog.btrim(p_reason_details), '');
  v_key uuid := COALESCE(p_idempotency_key, gen_random_uuid());
  v_result jsonb;
  v_adjustment_id uuid;
BEGIN
  IF auth.uid() IS NULL OR v_store_id IS NULL THEN
    RAISE EXCEPTION 'Authentication and store access are required'
      USING ERRCODE = '42501';
  END IF;
  IF p_adjustment_type NOT IN ('increase', 'decrease', 'set_actual')
    OR p_quantity IS NULL OR p_quantity < 0
    OR (p_adjustment_type <> 'set_actual' AND p_quantity = 0) THEN
    RAISE EXCEPTION 'Invalid adjustment';
  END IF;

  SELECT adjustment.*
  INTO v_existing
  FROM public.stock_adjustments AS adjustment
  WHERE adjustment.store_id = v_store_id
    AND adjustment.idempotency_key = v_key;
  IF FOUND THEN
    IF v_existing.product_id <> p_product_id
      OR v_existing.branch_id <> p_branch_id THEN
      RAISE EXCEPTION 'Adjustment idempotency key was already used for a different request'
        USING ERRCODE = '22023';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'adjustment_id', v_existing.id, 'idempotent_replay', true
    );
  END IF;

  PERFORM public.set_current_transaction_branch(p_branch_id);
  SELECT product.*
  INTO v_product
  FROM public.products AS product
  WHERE product.id = p_product_id
    AND product.store_id = v_store_id
    AND NOT COALESCE(product.is_deleted, false)
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product not found in the current store';
  END IF;

  INSERT INTO public.branch_inventory (store_id, branch_id, product_id, quantity)
  VALUES (v_store_id, p_branch_id, p_product_id, 0)
  ON CONFLICT (store_id, branch_id, product_id) DO NOTHING;
  SELECT inventory.quantity
  INTO v_branch_quantity
  FROM public.branch_inventory AS inventory
  WHERE inventory.store_id = v_store_id
    AND inventory.branch_id = p_branch_id
    AND inventory.product_id = p_product_id
  FOR UPDATE;

  IF p_expected_current_stock IS NOT NULL
    AND v_branch_quantity IS DISTINCT FROM p_expected_current_stock THEN
    RAISE EXCEPTION 'Branch stock changed; reload and retry';
  END IF;

  IF p_reconciliation_id IS NOT NULL THEN
    SELECT reconciliation.*
    INTO v_reconciliation
    FROM public.stock_reconciliations AS reconciliation
    WHERE reconciliation.id = p_reconciliation_id
      AND reconciliation.store_id = v_store_id
    FOR UPDATE;
    IF NOT FOUND OR v_reconciliation.product_id <> p_product_id
      OR v_reconciliation.branch_id <> p_branch_id
      OR v_reconciliation.adjustment_applied
      OR v_reconciliation.status <> 'DIFFERENCE_FOUND'
      OR p_adjustment_type <> 'set_actual'
      OR p_quantity <> v_reconciliation.physical_quantity THEN
      RAISE EXCEPTION 'Reconciliation is unavailable';
    END IF;
    v_reason := CASE v_reconciliation.reason
      WHEN 'Damaged Product' THEN 'damaged_products'
      WHEN 'Expired Product' THEN 'expired_products'
      WHEN 'Lost Product' THEN 'lost_missing_products'
      WHEN 'Theft' THEN 'lost_missing_products'
      WHEN 'Other' THEN 'other'
      WHEN 'damagedProduct' THEN 'damaged_products'
      WHEN 'expiredProduct' THEN 'expired_products'
      WHEN 'lostProduct' THEN 'lost_missing_products'
      WHEN 'other' THEN 'other'
      ELSE COALESCE(v_reconciliation.reason, 'physical_stock_correction')
    END;
    v_details := v_reconciliation.reason_details;
  END IF;

  IF p_adjustment_type = 'increase' THEN
    v_delta := p_quantity;
  ELSIF p_adjustment_type = 'decrease' THEN
    v_delta := -p_quantity;
  ELSE
    v_delta := p_quantity - v_branch_quantity;
  END IF;
  IF v_delta = 0 THEN
    RAISE EXCEPTION 'Adjustment does not change branch stock';
  END IF;
  IF p_adjustment_type = 'set_actual'
    AND NOT public.has_store_permission('stock_reconciliation.edit') THEN
    RAISE EXCEPTION 'Stock reconciliation permission required'
      USING ERRCODE = '42501';
  END IF;
  IF v_delta > 0
    AND NOT public.has_store_permission('actions.adjust_stock_increase')
    AND NOT (v_reason = 'opening_stock_correction'
      AND public.has_store_permission('products.create')) THEN
    RAISE EXCEPTION 'Stock increase permission required'
      USING ERRCODE = '42501';
  END IF;
  IF v_delta < 0
    AND NOT public.has_store_permission('actions.adjust_stock_decrease') THEN
    RAISE EXCEPTION 'Stock decrease permission required'
      USING ERRCODE = '42501';
  END IF;
  IF v_reason IS NULL OR v_reason NOT IN (
    'physical_stock_correction', 'damaged_products', 'expired_products',
    'lost_missing_products', 'found_extra_stock', 'opening_stock_correction',
    'internal_stock_correction', 'other'
  ) OR (v_reason = 'other' AND v_details IS NULL) THEN
    RAISE EXCEPTION 'Invalid adjustment reason';
  END IF;
  IF p_unit_cost IS NOT NULL AND (
    p_adjustment_type <> 'increase' OR p_unit_cost < 0
    OR NOT public.has_store_permission('products.edit')
    OR NOT public.has_store_permission('actions.view_purchase_price')
  ) THEN
    RAISE EXCEPTION 'Purchase-cost permission required'
      USING ERRCODE = '42501';
  END IF;

  v_branch_target := v_branch_quantity + v_delta;
  v_global_target := COALESCE(v_product.stock, 0) + v_delta;
  IF v_branch_target < 0 OR v_global_target < 0 THEN
    RAISE EXCEPTION 'Adjustment exceeds available stock';
  END IF;
  IF COALESCE(v_product.unit, '') !~*
    '^(kg|g|gram|grams|liter|litre|l|ml|meter|metre|m|cm|mm)$'
    AND (v_branch_target <> pg_catalog.trunc(v_branch_target)
      OR v_global_target <> pg_catalog.trunc(v_global_target)) THEN
    RAISE EXCEPTION 'Whole quantity required';
  END IF;

  v_result := public.apply_stock_adjustment_atomic(
    p_product_id, 'set_actual', v_global_target, v_reason, v_details,
    p_notes, COALESCE(v_product.stock, 0), v_key, p_reconciliation_id,
    p_unit_cost
  );
  IF COALESCE((v_result ->> 'idempotent_replay')::boolean, false) THEN
    RETURN v_result;
  END IF;

  v_adjustment_id := NULLIF(v_result ->> 'adjustment_id', '')::uuid;
  UPDATE public.stock_adjustments
  SET previous_quantity = v_branch_quantity,
      new_quantity = v_branch_target,
      difference = v_delta,
      quantity = pg_catalog.abs(v_delta),
      adjustment_type = CASE WHEN v_delta > 0 THEN 'increase' ELSE 'decrease' END,
      value_impact = v_delta * COALESCE(p_unit_cost, v_product.cost_price, 0)
  WHERE id = v_adjustment_id
    AND store_id = v_store_id;
  UPDATE public.stock_movements
  SET previous_stock = v_branch_quantity,
      new_stock = v_branch_target
  WHERE stock_adjustment_id = v_adjustment_id
    AND store_id = v_store_id;
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.perform_stock_adjustment_for_branch(
  uuid, uuid, text, numeric, text, text, text, numeric, uuid, uuid, numeric
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.perform_stock_adjustment_for_branch(
  uuid, uuid, text, numeric, text, text, text, numeric, uuid, uuid, numeric
) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_stock_reconciliations_for_branch(
  p_branch_id uuid,
  p_items jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_store_id uuid := public.get_my_store_id();
  v_user_id uuid := auth.uid();
  v_ids uuid[];
  v_expected_count integer;
  v_locked_count integer;
  v_item jsonb;
  v_product public.products%ROWTYPE;
  v_current_quantity numeric;
  v_physical_quantity numeric;
  v_difference numeric;
  v_reason text;
  v_details text;
  v_actor text;
  v_reconciliation_id uuid;
  v_inserted integer := 0;
BEGIN
  IF v_user_id IS NULL OR v_store_id IS NULL
    OR NOT public.has_store_permission('stock_reconciliation.create') THEN
    RAISE EXCEPTION 'Stock reconciliation permission is required'
      USING ERRCODE = '42501';
  END IF;
  PERFORM public.set_current_transaction_branch(p_branch_id);
  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items) IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(p_items) < 1
    OR pg_catalog.jsonb_array_length(p_items) > 500 THEN
    RAISE EXCEPTION 'Provide between 1 and 500 stock counts';
  END IF;

  SELECT pg_catalog.array_agg((item.value ->> 'product_id')::uuid
           ORDER BY (item.value ->> 'product_id')::uuid),
         pg_catalog.count(*)::integer
  INTO v_ids, v_expected_count
  FROM pg_catalog.jsonb_array_elements(p_items) AS item(value);
  IF pg_catalog.array_length(v_ids, 1) <> (
    SELECT pg_catalog.count(DISTINCT id)
    FROM pg_catalog.unnest(v_ids) AS ids(id)
  ) THEN
    RAISE EXCEPTION 'A product can only be verified once per request';
  END IF;

  PERFORM product.id
  FROM public.products AS product
  WHERE product.id = ANY(v_ids)
    AND product.store_id = v_store_id
  ORDER BY product.id
  FOR UPDATE;
  GET DIAGNOSTICS v_locked_count = ROW_COUNT;
  IF v_locked_count <> v_expected_count THEN
    RAISE EXCEPTION 'One or more products do not belong to this store';
  END IF;
  SELECT COALESCE(NULLIF(pg_catalog.btrim(profile.full_name), ''), profile.email)
  INTO v_actor
  FROM public.profiles AS profile
  WHERE profile.id = v_user_id;

  FOR v_item IN
    SELECT item.value
    FROM pg_catalog.jsonb_array_elements(p_items) AS item(value)
    ORDER BY (item.value ->> 'product_id')::uuid
  LOOP
    SELECT product.*
    INTO v_product
    FROM public.products AS product
    WHERE product.id = (v_item ->> 'product_id')::uuid
      AND product.store_id = v_store_id;
    INSERT INTO public.branch_inventory (store_id, branch_id, product_id, quantity)
    VALUES (v_store_id, p_branch_id, v_product.id, 0)
    ON CONFLICT (store_id, branch_id, product_id) DO NOTHING;
    SELECT inventory.quantity
    INTO v_current_quantity
    FROM public.branch_inventory AS inventory
    WHERE inventory.store_id = v_store_id
      AND inventory.branch_id = p_branch_id
      AND inventory.product_id = v_product.id
    FOR UPDATE;

    v_physical_quantity := (v_item ->> 'physical_quantity')::numeric;
    IF v_physical_quantity IS NULL OR v_physical_quantity < 0 THEN
      RAISE EXCEPTION 'Physical quantity must be zero or greater';
    END IF;
    IF COALESCE(v_product.unit, '') !~*
      '^(kg|g|gram|grams|liter|litre|l|ml|meter|metre|m|cm|mm)$'
      AND v_physical_quantity <> pg_catalog.trunc(v_physical_quantity) THEN
      RAISE EXCEPTION 'This product unit only accepts whole quantities';
    END IF;
    v_difference := v_physical_quantity - v_current_quantity;
    v_reason := NULLIF(pg_catalog.btrim(v_item ->> 'reason'), '');
    v_details := NULLIF(pg_catalog.btrim(v_item ->> 'reason_details'), '');
    IF pg_catalog.length(COALESCE(v_details, '')) > 500 THEN
      RAISE EXCEPTION 'Custom reason is too long';
    END IF;
    IF v_difference <> 0 AND v_reason IS NULL THEN
      RAISE EXCEPTION 'A reason is required when the physical count differs';
    END IF;
    IF v_reason IS NOT NULL AND v_reason NOT IN (
      'physical_stock_correction', 'damaged_products', 'expired_products',
      'lost_missing_products', 'found_extra_stock', 'opening_stock_correction',
      'internal_stock_correction', 'other'
    ) THEN
      RAISE EXCEPTION 'Select a valid stock reconciliation reason';
    END IF;
    IF v_reason = 'other' AND v_details IS NULL THEN
      RAISE EXCEPTION 'A custom reason is required when Other is selected';
    END IF;

    INSERT INTO public.stock_reconciliations (
      product_id, system_quantity, physical_quantity, difference, status,
      reason, reason_details, checked_by, checked_by_user_id, checked_at, store_id
    ) VALUES (
      v_product.id, v_current_quantity, v_physical_quantity, v_difference,
      CASE WHEN v_difference = 0 THEN 'CHECKED' ELSE 'DIFFERENCE_FOUND' END,
      v_reason, v_details, COALESCE(v_actor, v_user_id::text), v_user_id,
      pg_catalog.clock_timestamp(), v_store_id
    )
    RETURNING id INTO v_reconciliation_id;

    IF v_difference <> 0 THEN
      PERFORM public.perform_stock_adjustment_for_branch(
        v_product.id, p_branch_id, 'set_actual', v_physical_quantity,
        v_reason, v_details, NULL, v_current_quantity,
        v_reconciliation_id, v_reconciliation_id, NULL
      );
    END IF;
    v_inserted := v_inserted + 1;
  END LOOP;
  RETURN v_inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.record_stock_reconciliations_for_branch(uuid, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_stock_reconciliations_for_branch(uuid, jsonb)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.apply_stock_reconciliation_adjustment_for_branch(
  p_reconciliation_id uuid,
  p_branch_id uuid,
  p_expected_current_stock numeric,
  p_adjusted_by text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_reconciliation public.stock_reconciliations%ROWTYPE;
  v_reason text;
BEGIN
  SELECT reconciliation.*
  INTO v_reconciliation
  FROM public.stock_reconciliations AS reconciliation
  WHERE reconciliation.id = p_reconciliation_id
    AND reconciliation.store_id = public.get_my_store_id();
  IF NOT FOUND OR v_reconciliation.branch_id <> p_branch_id THEN
    RAISE EXCEPTION 'Reconciliation not found in the selected branch';
  END IF;
  v_reason := CASE v_reconciliation.reason
    WHEN 'Damaged Product' THEN 'damaged_products'
    WHEN 'Expired Product' THEN 'expired_products'
    WHEN 'Lost Product' THEN 'lost_missing_products'
    WHEN 'Theft' THEN 'lost_missing_products'
    WHEN 'Other' THEN 'other'
    WHEN 'damagedProduct' THEN 'damaged_products'
    WHEN 'expiredProduct' THEN 'expired_products'
    WHEN 'lostProduct' THEN 'lost_missing_products'
    WHEN 'other' THEN 'other'
    ELSE COALESCE(v_reconciliation.reason, 'physical_stock_correction')
  END;
  RETURN public.perform_stock_adjustment_for_branch(
    v_reconciliation.product_id, p_branch_id, 'set_actual',
    v_reconciliation.physical_quantity, v_reason,
    v_reconciliation.reason_details, NULL, p_expected_current_stock,
    p_reconciliation_id, p_reconciliation_id, NULL
  );
END;
$$;
REVOKE ALL ON FUNCTION public.apply_stock_reconciliation_adjustment_for_branch(uuid, uuid, numeric, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_stock_reconciliation_adjustment_for_branch(uuid, uuid, numeric, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.get_branch_inventory_totals(p_branch_id uuid)
RETURNS TABLE (stock_quantity numeric, stock_value numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    COALESCE(sum(inventory.quantity), 0)::numeric,
    CASE WHEN public.has_store_permission('actions.view_stock_value')
      THEN COALESCE(
        sum(inventory.quantity * COALESCE(product.cost_price, 0))
          FILTER (WHERE product.status = 'active' AND NOT COALESCE(product.is_deleted, false)),
        0
      )::numeric
      ELSE NULL::numeric
    END
  FROM public.branch_inventory AS inventory
  JOIN public.products AS product
    ON product.id = inventory.product_id
   AND product.store_id = inventory.store_id
  WHERE inventory.store_id = public.get_my_store_id()
    AND inventory.branch_id = p_branch_id;
$$;
REVOKE ALL ON FUNCTION public.get_branch_inventory_totals(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_branch_inventory_totals(uuid)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
