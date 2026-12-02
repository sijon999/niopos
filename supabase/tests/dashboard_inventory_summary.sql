-- Run only against an isolated Supabase database after all migrations.
BEGIN;

CREATE EXTENSION IF NOT EXISTS pgtap;
SELECT plan(7);

CREATE TEMP TABLE dashboard_inventory_test_fixture AS
SELECT
  gen_random_uuid() AS owner_id,
  gen_random_uuid() AS other_owner_id,
  NULL::uuid AS store_id,
  NULL::uuid AS other_store_id,
  gen_random_uuid() AS active_product_id,
  gen_random_uuid() AS low_stock_product_id,
  gen_random_uuid() AS out_of_stock_product_id,
  gen_random_uuid() AS null_stock_product_id,
  gen_random_uuid() AS archived_product_id,
  gen_random_uuid() AS inactive_product_id,
  gen_random_uuid() AS other_store_product_id;

INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at
)
SELECT user_id,
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  user_id::text || '@dashboard-inventory.test',
  '',
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{"full_name":"Dashboard Inventory Test","store_name":"Dashboard Inventory Test"}'::jsonb,
  now(),
  now()
FROM (
  SELECT owner_id AS user_id FROM dashboard_inventory_test_fixture
  UNION ALL
  SELECT other_owner_id FROM dashboard_inventory_test_fixture
) AS test_users;

UPDATE public.profiles
SET role = 'store_owner', status = 'approved'
WHERE id IN (
  SELECT owner_id FROM dashboard_inventory_test_fixture
  UNION ALL
  SELECT other_owner_id FROM dashboard_inventory_test_fixture
);

INSERT INTO public.rbac_permission_catalog (
  permission_key, module_key, action_key, sort_order
)
VALUES ('actions.view_stock_value', 'actions', 'view_stock_value', 215)
ON CONFLICT (permission_key) DO NOTHING;

UPDATE public.roles
SET permissions = COALESCE(permissions, '{}'::jsonb)
  || '{"actions.view_stock_value":true}'::jsonb
WHERE role_key IN ('store_owner', 'admin', 'accountant');

UPDATE dashboard_inventory_test_fixture AS fixture
SET store_id = (SELECT profile.store_id
                FROM public.profiles AS profile
                WHERE profile.id = fixture.owner_id),
    other_store_id = (SELECT profile.store_id
                      FROM public.profiles AS profile
                      WHERE profile.id = fixture.other_owner_id);

INSERT INTO public.products (
  id, store_id, name, unit, cost_price, stock, min_stock, status, is_deleted
)
SELECT active_product_id, store_id, 'Dashboard Active Product', 'pcs', 2, 10, 5, 'active', false
FROM dashboard_inventory_test_fixture
UNION ALL
SELECT low_stock_product_id, store_id, 'Dashboard Low Stock Product', 'pcs', 5, 3, 3, 'active', false
FROM dashboard_inventory_test_fixture
UNION ALL
SELECT out_of_stock_product_id, store_id, 'Dashboard Out of Stock Product', 'pcs', 8, 0, 0, 'active', false
FROM dashboard_inventory_test_fixture
UNION ALL
SELECT null_stock_product_id, store_id, 'Dashboard Null Stock Product', 'pcs', 0, NULL, 0, 'active', false
FROM dashboard_inventory_test_fixture
UNION ALL
SELECT archived_product_id, store_id, 'Dashboard Archived Product', 'pcs', 10, 100, 10, 'active', true
FROM dashboard_inventory_test_fixture
UNION ALL
SELECT inactive_product_id, store_id, 'Dashboard Inactive Product', 'pcs', 20, 200, 10, 'inactive', false
FROM dashboard_inventory_test_fixture
UNION ALL
SELECT other_store_product_id, other_store_id, 'Other Store Product', 'pcs', 100, 1000, 10, 'active', false
FROM dashboard_inventory_test_fixture;

GRANT SELECT ON TABLE dashboard_inventory_test_fixture TO authenticated;
SET LOCAL ROLE authenticated;

SELECT set_config(
  'request.jwt.claim.sub',
  (SELECT owner_id::text FROM dashboard_inventory_test_fixture),
  true
);
SELECT set_config(
  'request.jwt.claims',
  jsonb_build_object(
    'sub', (SELECT owner_id::text FROM dashboard_inventory_test_fixture),
    'role', 'authenticated'
  )::text,
  true
);

SELECT is(
  (SELECT total_products FROM public.get_dashboard_inventory_summary()),
  4::bigint,
  'the summary counts only active, non-archived products in the authenticated store'
);
SELECT is(
  (SELECT stock_quantity FROM public.get_dashboard_inventory_summary()),
  13::numeric,
  'the summary totals current stock for the authenticated store'
);
SELECT is(
  (SELECT stock_value FROM public.get_dashboard_inventory_summary()),
  35::numeric,
  'the summary values active stock at product cost'
);
SELECT is(
  (SELECT low_stock_products FROM public.get_dashboard_inventory_summary()),
  1::bigint,
  'the summary counts positive stock at or below a positive alert threshold'
);
SELECT is(
  (SELECT out_of_stock_products FROM public.get_dashboard_inventory_summary()),
  2::bigint,
  'the summary counts active products with zero or null stock as out of stock'
);
SELECT is(
  (SELECT stock_quantity FROM public.get_dashboard_inventory_totals()),
  13::numeric,
  'the existing inventory totals RPC uses the same active product quantity'
);
SELECT is(
  (SELECT stock_value FROM public.get_dashboard_inventory_totals()),
  35::numeric,
  'the existing inventory totals RPC uses the same active stock valuation'
);

SELECT * FROM finish();
ROLLBACK;
