BEGIN;

CREATE OR REPLACE FUNCTION public.get_dashboard_inventory_summary()
RETURNS TABLE (
  total_products bigint,
  stock_quantity numeric,
  stock_value numeric,
  low_stock_products bigint,
  out_of_stock_products bigint
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    COUNT(*)::bigint,
    COALESCE(SUM(COALESCE(p.stock, 0)), 0)::numeric,
    CASE
      WHEN public.has_store_permission('actions.view_stock_value') THEN
        COALESCE(
          SUM(COALESCE(p.stock, 0) * COALESCE(p.cost_price, 0)),
          0
        )::numeric
      ELSE NULL::numeric
    END,
    COUNT(*) FILTER (
      WHERE COALESCE(p.stock, 0) > 0
        AND COALESCE(p.min_stock, 0) > 0
        AND COALESCE(p.stock, 0) <= COALESCE(p.min_stock, 0)
    ),
    COUNT(*) FILTER (WHERE COALESCE(p.stock, 0) <= 0)
  FROM public.products AS p
  WHERE p.store_id = (SELECT public.get_my_store_id())
    AND p.status = 'active'
    AND NOT COALESCE(p.is_deleted, false);
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_inventory_summary()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_inventory_summary()
  TO authenticated;

CREATE OR REPLACE FUNCTION public.get_dashboard_inventory_totals()
RETURNS TABLE (stock_quantity numeric, stock_value numeric)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT summary.stock_quantity, summary.stock_value
  FROM public.get_dashboard_inventory_summary() AS summary;
$$;

REVOKE ALL ON FUNCTION public.get_dashboard_inventory_totals()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_inventory_totals()
  TO authenticated;

COMMIT;
