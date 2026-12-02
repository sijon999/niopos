CREATE OR REPLACE FUNCTION public.prevent_supplier_delete_with_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.purchases AS purchase
    WHERE purchase.supplier_id = OLD.id
  ) OR EXISTS (
    SELECT 1
    FROM public.supplier_payments AS payment
    WHERE payment.supplier_id = OLD.id
  ) OR EXISTS (
    SELECT 1
    FROM public.purchase_returns AS purchase_return
    WHERE purchase_return.supplier_id = OLD.id
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23503',
      MESSAGE = 'supplier_has_transaction_history';
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_supplier_delete_with_history()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS suppliers_prevent_transaction_history_delete
  ON public.suppliers;
CREATE TRIGGER suppliers_prevent_transaction_history_delete
  BEFORE DELETE ON public.suppliers
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_supplier_delete_with_history();
