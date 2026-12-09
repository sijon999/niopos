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

-- The audit trigger is shared by expense and expense_payment tables. Keep each
-- table's OLD/NEW field access in its own branch to avoid cross-table 42703 errors.
CREATE OR REPLACE FUNCTION public.write_expense_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
SET row_security = off
AS $$
DECLARE
  v_record jsonb;
  v_store_id uuid;
  v_expense_id uuid;
  v_action text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_record := to_jsonb(OLD);
  ELSE
    v_record := to_jsonb(NEW);
  END IF;

  v_store_id := (v_record ->> 'store_id')::uuid;
  v_expense_id := (v_record ->> 'id')::uuid;

  IF TG_TABLE_NAME = 'expense_payments' THEN
    v_action := 'payment_recorded';
  ELSIF TG_OP = 'INSERT' THEN
    v_action := 'created';
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'deleted';
  ELSIF TG_TABLE_NAME = 'expenses' THEN
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      v_action := 'deleted';
    ELSE
      v_action := 'updated';
    END IF;
  ELSE
    v_action := 'updated';
  END IF;

  INSERT INTO public.expense_audit_logs
    (store_id, expense_id, actor_id, action, before_data, after_data)
  VALUES (
    v_store_id,
    CASE WHEN TG_TABLE_NAME = 'expenses' THEN v_expense_id
         ELSE (v_record ->> 'expense_id')::uuid END,
    auth.uid(),
    v_action,
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) END
  );
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.write_expense_audit_log() FROM PUBLIC, anon, authenticated;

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
