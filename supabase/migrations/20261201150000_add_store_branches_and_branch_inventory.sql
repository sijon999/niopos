BEGIN;

DO $migration$
BEGIN
  IF to_regclass('public.stores') IS NULL
    OR to_regclass('public.products') IS NULL
    OR to_regclass('public.purchases') IS NULL
    OR to_regclass('public.purchase_items') IS NULL
    OR to_regclass('public.supplier_payments') IS NULL
    OR to_regclass('public.purchase_returns') IS NULL
    OR to_regclass('public.purchase_return_items') IS NULL
    OR to_regclass('public.sales') IS NULL
    OR to_regclass('public.sale_items') IS NULL
    OR to_regclass('public.sale_returns') IS NULL
    OR to_regclass('public.sale_return_items') IS NULL
    OR to_regclass('public.stock_movements') IS NULL
    OR to_regclass('public.stock_adjustments') IS NULL
    OR to_regclass('public.stock_reconciliations') IS NULL
    OR to_regprocedure('public.get_my_store_id()') IS NULL
    OR to_regprocedure('public.has_store_permission(text)') IS NULL THEN
    RAISE EXCEPTION 'Store, inventory, and transaction schema is required for branch migration';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.products WHERE stock < 0
  ) THEN
    RAISE EXCEPTION 'Negative product stock must be resolved before branch inventory is initialized';
  END IF;
END;
$migration$;

CREATE TABLE public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branches_name_nonempty CHECK (length(btrim(name)) > 0),
  CONSTRAINT branches_code_nonempty CHECK (length(btrim(code)) > 0),
  CONSTRAINT branches_store_id_id_key UNIQUE (store_id, id)
);

CREATE UNIQUE INDEX branches_store_code_uidx
  ON public.branches (store_id, lower(code));
CREATE UNIQUE INDEX branches_one_default_per_store_uidx
  ON public.branches (store_id) WHERE is_default;
CREATE INDEX branches_store_id_idx ON public.branches (store_id);

ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.branches FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.branches TO authenticated;
CREATE POLICY branches_store_read
  ON public.branches FOR SELECT TO authenticated
  USING (store_id = (SELECT public.get_my_store_id()));
CREATE POLICY branches_store_manage
  ON public.branches FOR INSERT TO authenticated
  WITH CHECK (
    store_id = (SELECT public.get_my_store_id())
    AND (SELECT public.has_store_permission('settings'))
  );
CREATE POLICY branches_store_update
  ON public.branches FOR UPDATE TO authenticated
  USING (
    store_id = (SELECT public.get_my_store_id())
    AND (SELECT public.has_store_permission('settings'))
  )
  WITH CHECK (
    store_id = (SELECT public.get_my_store_id())
    AND (SELECT public.has_store_permission('settings'))
  );

CREATE OR REPLACE FUNCTION public.set_branch_store_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_store_id uuid;
BEGIN
  v_store_id := public.get_my_store_id();
  IF auth.uid() IS NULL THEN
    IF NEW.store_id IS NULL THEN
      RAISE EXCEPTION 'A store_id is required for trusted branch writes'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF v_store_id IS NULL
    OR (NEW.store_id IS NOT NULL AND NEW.store_id <> v_store_id)
    OR (TG_OP = 'UPDATE' AND OLD.store_id <> v_store_id) THEN
    RAISE EXCEPTION 'A branch cannot be assigned outside the current store'
      USING ERRCODE = '42501';
  END IF;

  NEW.store_id := v_store_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.set_branch_store_id()
  FROM PUBLIC, anon, authenticated;
CREATE TRIGGER a_set_branch_store_id
  BEFORE INSERT OR UPDATE ON public.branches
  FOR EACH ROW EXECUTE FUNCTION public.set_branch_store_id();

INSERT INTO public.branches (store_id, name, code, is_default)
SELECT store.id, 'Main', 'main', true
FROM public.stores AS store
ON CONFLICT DO NOTHING;

CREATE UNIQUE INDEX products_store_id_id_uidx
  ON public.products (store_id, id);

CREATE TABLE public.branch_inventory (
  store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id uuid NOT NULL,
  product_id uuid NOT NULL,
  quantity numeric NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (store_id, branch_id, product_id),
  CONSTRAINT branch_inventory_branch_store_fkey
    FOREIGN KEY (store_id, branch_id)
    REFERENCES public.branches (store_id, id) ON DELETE RESTRICT,
  CONSTRAINT branch_inventory_product_store_fkey
    FOREIGN KEY (store_id, product_id)
    REFERENCES public.products (store_id, id) ON DELETE CASCADE
);

ALTER TABLE public.branch_inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_inventory FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.branch_inventory FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.branch_inventory TO authenticated;
CREATE POLICY branch_inventory_store_read
  ON public.branch_inventory FOR SELECT TO authenticated
  USING (
    store_id = (SELECT public.get_my_store_id())
    AND (
      (SELECT public.has_store_permission('products'))
      OR (SELECT public.has_store_permission('inventory'))
      OR (SELECT public.has_store_permission('purchases'))
      OR (SELECT public.has_store_permission('stock_reconciliation'))
      OR (SELECT public.has_store_permission('pos'))
    )
  );

INSERT INTO public.branch_inventory (store_id, branch_id, product_id, quantity)
SELECT product.store_id, branch.id, product.id, COALESCE(product.stock, 0)
FROM public.products AS product
JOIN public.branches AS branch
  ON branch.store_id = product.store_id
 AND branch.is_default
WHERE product.store_id IS NOT NULL
ON CONFLICT (store_id, branch_id, product_id) DO NOTHING;

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'purchases', 'purchase_items', 'supplier_payments', 'purchase_returns',
    'purchase_return_items', 'sales', 'sale_items', 'sale_returns',
    'sale_return_items', 'stock_movements', 'stock_adjustments',
    'stock_reconciliations'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS branch_id uuid', v_table);
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_constraint
      WHERE conrelid = format('public.%I', v_table)::regclass
        AND conname = v_table || '_branch_id_fkey'
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (branch_id) REFERENCES public.branches(id) ON DELETE RESTRICT NOT VALID',
        v_table, v_table || '_branch_id_fkey'
      );
    END IF;
    EXECUTE format(
      'CREATE INDEX IF NOT EXISTS %I ON public.%I (store_id, branch_id)',
      v_table || '_store_branch_idx', v_table
    );
  END LOOP;
END;
$$;

UPDATE public.purchases AS purchase
SET branch_id = branch.id
FROM public.branches AS branch
WHERE purchase.branch_id IS NULL
  AND purchase.store_id = branch.store_id
  AND branch.is_default;

UPDATE public.sales AS sale
SET branch_id = branch.id
FROM public.branches AS branch
WHERE sale.branch_id IS NULL
  AND sale.store_id = branch.store_id
  AND branch.is_default;

UPDATE public.purchase_items AS item
SET branch_id = COALESCE(purchase.branch_id, branch.id)
FROM public.purchases AS purchase
JOIN public.branches AS branch ON branch.store_id = purchase.store_id AND branch.is_default
WHERE item.branch_id IS NULL
  AND item.purchase_id = purchase.id
  AND item.store_id = purchase.store_id;

UPDATE public.sale_items AS item
SET branch_id = COALESCE(sale.branch_id, branch.id)
FROM public.sales AS sale
JOIN public.branches AS branch ON branch.store_id = sale.store_id AND branch.is_default
WHERE item.branch_id IS NULL
  AND item.sale_id = sale.id
  AND item.store_id = sale.store_id;

UPDATE public.supplier_payments AS payment
SET branch_id = COALESCE(purchase.branch_id, branch.id)
FROM public.branches AS branch
LEFT JOIN public.purchases AS purchase
  ON purchase.store_id = branch.store_id
WHERE payment.branch_id IS NULL
  AND payment.store_id = branch.store_id
  AND branch.is_default
  AND (payment.purchase_id IS NULL OR purchase.id = payment.purchase_id);

UPDATE public.purchase_returns AS purchase_return
SET branch_id = COALESCE(purchase.branch_id, branch.id)
FROM public.branches AS branch
LEFT JOIN public.purchases AS purchase
  ON purchase.store_id = branch.store_id
WHERE purchase_return.branch_id IS NULL
  AND purchase_return.store_id = branch.store_id
  AND branch.is_default
  AND (
    purchase_return.original_purchase_id IS NULL
    OR purchase.id = purchase_return.original_purchase_id
  );

UPDATE public.sale_returns AS sale_return
SET branch_id = COALESCE(sale.branch_id, branch.id)
FROM public.branches AS branch
LEFT JOIN public.sales AS sale
  ON sale.store_id = branch.store_id
WHERE sale_return.branch_id IS NULL
  AND sale_return.store_id = branch.store_id
  AND branch.is_default
  AND (sale_return.original_sale_id IS NULL OR sale.id = sale_return.original_sale_id);

UPDATE public.purchase_return_items AS item
SET branch_id = COALESCE(purchase_return.branch_id, branch.id)
FROM public.purchase_returns AS purchase_return
JOIN public.branches AS branch
  ON branch.store_id = purchase_return.store_id AND branch.is_default
WHERE item.branch_id IS NULL
  AND item.return_id = purchase_return.id
  AND item.store_id = purchase_return.store_id;

UPDATE public.sale_return_items AS item
SET branch_id = COALESCE(sale_return.branch_id, branch.id)
FROM public.sale_returns AS sale_return
JOIN public.branches AS branch
  ON branch.store_id = sale_return.store_id AND branch.is_default
WHERE item.branch_id IS NULL
  AND item.return_id = sale_return.id
  AND item.store_id = sale_return.store_id;

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'supplier_payments', 'purchase_returns', 'purchase_return_items',
    'sale_returns', 'sale_return_items', 'stock_movements',
    'stock_adjustments', 'stock_reconciliations'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format(
      'UPDATE public.%I AS row SET branch_id = branch.id FROM public.branches AS branch WHERE row.branch_id IS NULL AND row.store_id = branch.store_id AND branch.is_default',
      v_table
    );
  END LOOP;
END;
$$;

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'purchases', 'purchase_items', 'supplier_payments', 'purchase_returns',
    'purchase_return_items', 'sales', 'sale_items', 'sale_returns',
    'sale_return_items', 'stock_movements', 'stock_adjustments',
    'stock_reconciliations'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format(
      'ALTER TABLE public.%I VALIDATE CONSTRAINT %I',
      v_table, v_table || '_branch_id_fkey'
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.assign_transaction_branch_id()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_row jsonb := pg_catalog.to_jsonb(NEW);
  v_store_id uuid := NULLIF(v_row ->> 'store_id', '')::uuid;
  v_requested_branch_id uuid := NULLIF(v_row ->> 'branch_id', '')::uuid;
  v_context_branch_id uuid := NULLIF(
    pg_catalog.current_setting('app.branch_id', true), ''
  )::uuid;
  v_source_id uuid;
  v_source_table text;
  v_source_branch_id uuid;
  v_branch_id uuid;
  v_branch_name text;
BEGIN
  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'A store is required for branch-scoped transactions'
      USING ERRCODE = '23502';
  END IF;

  IF TG_TABLE_NAME = 'purchase_items' THEN
    v_source_table := 'purchases';
    v_source_id := NULLIF(v_row ->> 'purchase_id', '')::uuid;
  ELSIF TG_TABLE_NAME = 'supplier_payments' AND v_row ->> 'purchase_id' IS NOT NULL THEN
    v_source_table := 'purchases';
    v_source_id := NULLIF(v_row ->> 'purchase_id', '')::uuid;
  ELSIF TG_TABLE_NAME = 'purchase_returns' AND v_row ->> 'original_purchase_id' IS NOT NULL THEN
    v_source_table := 'purchases';
    v_source_id := NULLIF(v_row ->> 'original_purchase_id', '')::uuid;
  ELSIF TG_TABLE_NAME = 'purchase_return_items' THEN
    v_source_table := 'purchase_returns';
    v_source_id := NULLIF(v_row ->> 'return_id', '')::uuid;
  ELSIF TG_TABLE_NAME = 'sale_items' THEN
    v_source_table := 'sales';
    v_source_id := NULLIF(v_row ->> 'sale_id', '')::uuid;
  ELSIF TG_TABLE_NAME = 'sale_returns' AND v_row ->> 'original_sale_id' IS NOT NULL THEN
    v_source_table := 'sales';
    v_source_id := NULLIF(v_row ->> 'original_sale_id', '')::uuid;
  ELSIF TG_TABLE_NAME = 'sale_return_items' THEN
    v_source_table := 'sale_returns';
    v_source_id := NULLIF(v_row ->> 'return_id', '')::uuid;
  ELSIF TG_TABLE_NAME = 'stock_movements' AND v_row ->> 'stock_adjustment_id' IS NOT NULL THEN
    v_source_table := 'stock_adjustments';
    v_source_id := NULLIF(v_row ->> 'stock_adjustment_id', '')::uuid;
  END IF;

  IF v_source_table IS NOT NULL THEN
    EXECUTE pg_catalog.format(
      'SELECT branch_id FROM public.%I WHERE id = $1 AND store_id = $2',
      v_source_table
    )
    INTO v_source_branch_id
    USING v_source_id, v_store_id;
    IF v_source_branch_id IS NULL THEN
      RAISE EXCEPTION 'Related transaction must belong to the same store'
        USING ERRCODE = '23503';
    END IF;
  END IF;

  IF v_requested_branch_id IS NOT NULL
    AND v_source_branch_id IS NOT NULL
    AND v_requested_branch_id <> v_source_branch_id THEN
    RAISE EXCEPTION 'Related transactions must use the same branch'
      USING ERRCODE = '23503';
  END IF;
  IF v_context_branch_id IS NOT NULL
    AND v_source_branch_id IS NOT NULL
    AND v_context_branch_id <> v_source_branch_id THEN
    RAISE EXCEPTION 'Related transactions must use the same branch'
      USING ERRCODE = '23503';
  END IF;
  IF v_context_branch_id IS NOT NULL
    AND v_requested_branch_id IS NOT NULL
    AND v_context_branch_id <> v_requested_branch_id THEN
    RAISE EXCEPTION 'Requested branch does not match the active branch'
      USING ERRCODE = '23503';
  END IF;

  v_branch_id := COALESCE(
    v_source_branch_id,
    v_context_branch_id,
    v_requested_branch_id
  );
  IF v_branch_id IS NULL THEN
    SELECT branch.id
    INTO v_branch_id
    FROM public.branches AS branch
    WHERE branch.store_id = v_store_id
      AND branch.is_default;
  END IF;

  SELECT branch.name
  INTO v_branch_name
  FROM public.branches AS branch
  WHERE branch.id = v_branch_id
    AND branch.store_id = v_store_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Branch must belong to the current store'
      USING ERRCODE = '23503';
  END IF;

  IF TG_OP = 'UPDATE' AND v_requested_branch_id IS DISTINCT FROM
    NULLIF(pg_catalog.to_jsonb(OLD) ->> 'branch_id', '')::uuid THEN
    RAISE EXCEPTION 'A transaction cannot be moved to another branch'
      USING ERRCODE = '42501';
  END IF;

  v_row := v_row || pg_catalog.jsonb_build_object('branch_id', v_branch_id);
  IF TG_OP = 'INSERT' AND v_row ? 'branch' THEN
    v_row := v_row || pg_catalog.jsonb_build_object('branch', v_branch_name);
  END IF;
  NEW := pg_catalog.jsonb_populate_record(NEW, v_row);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_transaction_branch_id()
  FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_table text;
  v_tables text[] := ARRAY[
    'purchases', 'purchase_items', 'supplier_payments', 'purchase_returns',
    'purchase_return_items', 'sales', 'sale_items', 'sale_returns',
    'sale_return_items', 'stock_movements', 'stock_adjustments',
    'stock_reconciliations'
  ];
BEGIN
  FOREACH v_table IN ARRAY v_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS b_assign_transaction_branch_id ON public.%I', v_table);
    EXECUTE format(
      'CREATE TRIGGER b_assign_transaction_branch_id BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.assign_transaction_branch_id()',
      v_table
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_product_stock_to_branch_inventory()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_store_id uuid := NEW.store_id;
  v_branch_id uuid;
  v_delta numeric := COALESCE(NEW.stock, 0) - COALESCE(OLD.stock, 0);
  v_branch_stock numeric;
BEGIN
  IF v_delta = 0 THEN
    RETURN NEW;
  END IF;
  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'A store is required for branch inventory updates'
      USING ERRCODE = '23502';
  END IF;

  v_branch_id := NULLIF(pg_catalog.current_setting('app.branch_id', true), '')::uuid;
  IF v_branch_id IS NULL THEN
    SELECT branch.id
    INTO v_branch_id
    FROM public.branches AS branch
    WHERE branch.store_id = v_store_id
      AND branch.is_default;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.branches AS branch
    WHERE branch.id = v_branch_id
      AND branch.store_id = v_store_id
  ) THEN
    RAISE EXCEPTION 'Branch must belong to the current store'
      USING ERRCODE = '23503';
  END IF;

  INSERT INTO public.branch_inventory (store_id, branch_id, product_id, quantity)
  VALUES (v_store_id, v_branch_id, NEW.id, 0)
  ON CONFLICT (store_id, branch_id, product_id) DO NOTHING;

  SELECT inventory.quantity
  INTO v_branch_stock
  FROM public.branch_inventory AS inventory
  WHERE inventory.store_id = v_store_id
    AND inventory.branch_id = v_branch_id
    AND inventory.product_id = NEW.id
  FOR UPDATE;
  IF v_branch_stock + v_delta < 0 THEN
    RAISE EXCEPTION 'Branch stock decrease exceeds the available quantity'
      USING ERRCODE = '23514';
  END IF;

  UPDATE public.branch_inventory
  SET quantity = v_branch_stock + v_delta,
      updated_at = pg_catalog.now()
  WHERE store_id = v_store_id
    AND branch_id = v_branch_id
    AND product_id = NEW.id;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.apply_product_stock_to_branch_inventory()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS b_apply_product_stock_to_branch_inventory
  ON public.products;
CREATE TRIGGER b_apply_product_stock_to_branch_inventory
  BEFORE UPDATE OF stock ON public.products
  FOR EACH ROW
  WHEN (OLD.stock IS DISTINCT FROM NEW.stock)
  EXECUTE FUNCTION public.apply_product_stock_to_branch_inventory();

CREATE OR REPLACE FUNCTION public.seed_default_branch_inventory_for_product()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_branch_id uuid;
BEGIN
  IF NEW.store_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT branch.id
  INTO v_branch_id
  FROM public.branches AS branch
  WHERE branch.store_id = NEW.store_id
    AND branch.is_default;
  IF v_branch_id IS NULL THEN
    RAISE EXCEPTION 'Default branch is missing for the product store';
  END IF;

  INSERT INTO public.branch_inventory (store_id, branch_id, product_id, quantity)
  VALUES (NEW.store_id, v_branch_id, NEW.id, COALESCE(NEW.stock, 0))
  ON CONFLICT (store_id, branch_id, product_id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.seed_default_branch_inventory_for_product()
  FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS a_seed_default_branch_inventory_for_product
  ON public.products;
CREATE TRIGGER a_seed_default_branch_inventory_for_product
  AFTER INSERT ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.seed_default_branch_inventory_for_product();

CREATE OR REPLACE FUNCTION public.set_current_transaction_branch(p_branch_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_store_id uuid := public.get_my_store_id();
BEGIN
  IF auth.uid() IS NULL OR v_store_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.branches AS branch
    WHERE branch.id = p_branch_id
      AND branch.store_id = v_store_id
  ) THEN
    RAISE EXCEPTION 'Branch is not available in the current store'
      USING ERRCODE = '42501';
  END IF;
  PERFORM pg_catalog.set_config('app.branch_id', p_branch_id::text, true);
END;
$$;
REVOKE ALL ON FUNCTION public.set_current_transaction_branch(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_current_transaction_branch(uuid)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
