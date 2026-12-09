-- Keep expense paid totals and statuses synchronized with expense_payments.

CREATE OR REPLACE FUNCTION public.refresh_expense_payment_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_expense_id uuid;
  v_store_id uuid;
  v_paid numeric(14, 2);
  v_total numeric(14, 2);
  v_due_date date;
BEGIN
  v_expense_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.expense_id ELSE NEW.expense_id END;
  v_store_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.store_id ELSE NEW.store_id END;

  SELECT COALESCE(sum(p.amount), 0)
  INTO v_paid
  FROM public.expense_payments AS p
  WHERE p.expense_id = v_expense_id AND p.store_id = v_store_id;

  SELECT e.total_amount, e.due_date
  INTO v_total, v_due_date
  FROM public.expenses AS e
  WHERE e.id = v_expense_id AND e.store_id = v_store_id;

  UPDATE public.expenses
  SET paid_amount = LEAST(COALESCE(v_total, 0), COALESCE(v_paid, 0)),
      payment_status = CASE
        WHEN payment_status = 'cancelled' THEN 'cancelled'
        WHEN COALESCE(v_paid, 0) >= COALESCE(v_total, 0) THEN 'paid'
        WHEN COALESCE(v_paid, 0) > 0 THEN 'partially_paid'
        WHEN v_due_date < CURRENT_DATE THEN 'overdue'
        ELSE 'unpaid'
      END
  WHERE id = v_expense_id AND store_id = v_store_id;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_expense_payment_totals() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS expense_payment_refresh_totals ON public.expense_payments;
CREATE TRIGGER expense_payment_refresh_totals
  AFTER INSERT OR UPDATE OR DELETE ON public.expense_payments
  FOR EACH ROW EXECUTE FUNCTION public.refresh_expense_payment_totals();

-- Repair existing expenses whose payment rows were inserted before the total trigger ran.
UPDATE public.expenses AS e
SET paid_amount = LEAST(
      e.total_amount,
      COALESCE((SELECT sum(p.amount) FROM public.expense_payments AS p
                WHERE p.expense_id = e.id AND p.store_id = e.store_id), 0)
    ),
    payment_status = CASE
      WHEN e.payment_status = 'cancelled' THEN 'cancelled'
      WHEN COALESCE((SELECT sum(p.amount) FROM public.expense_payments AS p
                     WHERE p.expense_id = e.id AND p.store_id = e.store_id), 0) >= e.total_amount THEN 'paid'
      WHEN COALESCE((SELECT sum(p.amount) FROM public.expense_payments AS p
                     WHERE p.expense_id = e.id AND p.store_id = e.store_id), 0) > 0 THEN 'partially_paid'
      WHEN e.due_date < CURRENT_DATE THEN 'overdue'
      ELSE 'unpaid'
    END
WHERE e.deleted_at IS NULL;
