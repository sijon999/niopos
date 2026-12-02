CREATE OR REPLACE FUNCTION public.validate_purchase_financial_amounts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.subtotal IS NOT DISTINCT FROM OLD.subtotal
      AND NEW.tax IS NOT DISTINCT FROM OLD.tax
      AND NEW.discount IS NOT DISTINCT FROM OLD.discount
      AND NEW.total IS NOT DISTINCT FROM OLD.total
      AND NEW.paid_amount IS NOT DISTINCT FROM OLD.paid_amount
      AND NEW.due_amount IS NOT DISTINCT FROM OLD.due_amount THEN
      RETURN NEW;
    END IF;
  END IF;

  IF COALESCE(NEW.subtotal, 0) < 0
    OR COALESCE(NEW.tax, 0) < 0
    OR COALESCE(NEW.discount, 0) < 0
    OR COALESCE(NEW.discount, 0) > COALESCE(NEW.subtotal, 0) + COALESCE(NEW.tax, 0)
    OR COALESCE(NEW.total, 0) < 0
    OR COALESCE(NEW.paid_amount, 0) < 0
    OR COALESCE(NEW.due_amount, 0) < 0
    OR COALESCE(NEW.paid_amount, 0) > COALESCE(NEW.total, 0)
    OR COALESCE(NEW.due_amount, 0) > COALESCE(NEW.total, 0)
    OR COALESCE(NEW.paid_amount, 0) + COALESCE(NEW.due_amount, 0) > COALESCE(NEW.total, 0) THEN
    RAISE EXCEPTION 'Invalid purchase financial amounts';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_purchase_financial_amounts() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS validate_purchase_financial_amounts ON public.purchases;
CREATE TRIGGER validate_purchase_financial_amounts
  BEFORE INSERT OR UPDATE OF subtotal, tax, discount, total, paid_amount, due_amount
  ON public.purchases
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_purchase_financial_amounts();
