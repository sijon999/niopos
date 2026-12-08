BEGIN;

-- Require a named customer with a phone number for every due sale.
-- This protects the POS even if the web UI is bypassed.
CREATE OR REPLACE FUNCTION public.enforce_due_sale_customer_details()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF pg_catalog.lower(pg_catalog.coalesce(NEW.payment_method, '')) = 'due' THEN
    IF NEW.customer_id IS NULL THEN
      RAISE EXCEPTION 'A customer name and phone number are required for due sales'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.customers AS customer
      WHERE customer.id = NEW.customer_id
        AND customer.store_id = NEW.store_id
        AND pg_catalog.btrim(pg_catalog.coalesce(customer.name, '')) <> ''
        AND pg_catalog.btrim(pg_catalog.coalesce(customer.phone, '')) <> ''
    ) THEN
      RAISE EXCEPTION 'A customer name and phone number are required for due sales'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS enforce_due_sale_customer_details ON public.sales;
CREATE TRIGGER enforce_due_sale_customer_details
BEFORE INSERT ON public.sales
FOR EACH ROW
EXECUTE FUNCTION public.enforce_due_sale_customer_details();

CREATE OR REPLACE FUNCTION public.complete_pos_sale(
  p_cart jsonb,
  p_customer_id uuid DEFAULT NULL,
  p_discount numeric DEFAULT 0,
  p_payment_method text DEFAULT 'cash',
  p_paid_amount numeric DEFAULT 0,
  p_offer_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $function$
DECLARE
  v_store_id uuid;
BEGIN
  IF NOT (SELECT public.has_store_permission('pos')) THEN
    RAISE EXCEPTION 'POS sales permission is required'
      USING ERRCODE = '42501';
  END IF;

  v_store_id := (SELECT public.get_my_store_id());
  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'An approved store account is required'
      USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.lower(pg_catalog.coalesce(p_payment_method, '')) = 'due' THEN
    IF p_customer_id IS NULL THEN
      RAISE EXCEPTION 'A customer name and phone number are required for due sales'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.customers
      WHERE id = p_customer_id
        AND store_id = v_store_id
        AND pg_catalog.btrim(pg_catalog.coalesce(name, '')) <> ''
        AND pg_catalog.btrim(pg_catalog.coalesce(phone, '')) <> ''
    ) THEN
      RAISE EXCEPTION 'A customer name and phone number are required for due sales'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN public.complete_pos_sale_internal(
    p_cart,
    p_customer_id,
    p_discount,
    p_payment_method,
    p_paid_amount,
    p_offer_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_pos_sale(jsonb, uuid, numeric, text, numeric, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_pos_sale(jsonb, uuid, numeric, text, numeric, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.complete_pos_sale(
  p_cart jsonb,
  p_customer_id uuid DEFAULT NULL,
  p_discount numeric DEFAULT 0,
  p_payment_method text DEFAULT 'cash',
  p_paid_amount numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $function$
DECLARE
  v_store_id uuid;
BEGIN
  IF NOT (SELECT public.has_store_permission('pos')) THEN
    RAISE EXCEPTION 'POS sales permission is required'
      USING ERRCODE = '42501';
  END IF;

  v_store_id := (SELECT public.get_my_store_id());
  IF v_store_id IS NULL THEN
    RAISE EXCEPTION 'An approved store account is required'
      USING ERRCODE = '42501';
  END IF;

  IF pg_catalog.lower(pg_catalog.coalesce(p_payment_method, '')) = 'due' THEN
    IF p_customer_id IS NULL THEN
      RAISE EXCEPTION 'A customer name and phone number are required for due sales'
        USING ERRCODE = '23514';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.customers
      WHERE id = p_customer_id
        AND store_id = v_store_id
        AND pg_catalog.btrim(pg_catalog.coalesce(name, '')) <> ''
        AND pg_catalog.btrim(pg_catalog.coalesce(phone, '')) <> ''
    ) THEN
      RAISE EXCEPTION 'A customer name and phone number are required for due sales'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN public.complete_pos_sale_internal(
    p_cart,
    p_customer_id,
    p_discount,
    p_payment_method,
    p_paid_amount
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_pos_sale(jsonb, uuid, numeric, text, numeric)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_pos_sale(jsonb, uuid, numeric, text, numeric)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
