-- Reference data required for the app to function (regions + shop plans).
-- Idempotent: safe to run on every deploy. Applied by `pnpm db:deploy`.
-- Demo users/listings from prisma/seed.ts are intentionally NOT included.

-- ─── Regions: global catch-alls (mirrors 20260605210000_global_regions) ─────
INSERT INTO "Region" (id, name, "nameUr", slug, city, country)
VALUES
  ('remote-worldwide-xps01', 'Remote / Worldwide', 'ریموٹ / عالمی', 'remote-worldwide', 'Remote',   'REMOTE'),
  ('global-london-xps01',    'London',             'لندن',           'london',           'London',   'GB'),
  ('global-dubai-xps01',     'Dubai',              'دبئی',           'dubai',            'Dubai',    'AE'),
  ('global-toronto-xps01',   'Toronto',            'ٹورنٹو',         'toronto',          'Toronto',  'CA'),
  ('global-newyork-xps01',   'New York',           'نیو یارک',       'new-york',         'New York', 'US'),
  ('global-sydney-xps01',    'Sydney',             'سڈنی',           'sydney',           'Sydney',   'AU')
ON CONFLICT (slug) DO NOTHING;

-- ─── Regions: Lahore sub-areas (mirrors prisma/seed.ts) ────────────────────
INSERT INTO "Region" (id, name, "nameUr", slug, city, country, lat, lng)
VALUES
  ('lahore-dha-1-xps01',       'DHA Phase 1', 'ڈی ایچ ا۔ فیز 1', 'lahore-dha-1',       'Lahore', 'PK', 31.4697, 74.4073),
  ('lahore-dha-2-xps01',       'DHA Phase 2', 'ڈی ایچ ا۔ فیز 2', 'lahore-dha-2',       'Lahore', 'PK', 31.4776, 74.3975),
  ('lahore-dha-3-xps01',       'DHA Phase 3', 'ڈی ایچ ا۔ فیز 3', 'lahore-dha-3',       'Lahore', 'PK', 31.4812, 74.3842),
  ('lahore-dha-4-xps01',       'DHA Phase 4', 'ڈی ایچ ا۔ فیز 4', 'lahore-dha-4',       'Lahore', 'PK', 31.4698, 74.3724),
  ('lahore-dha-5-xps01',       'DHA Phase 5', 'ڈی ایچ ا۔ فیز 5', 'lahore-dha-5',       'Lahore', 'PK', 31.4619, 74.3621),
  ('lahore-dha-6-xps01',       'DHA Phase 6', 'ڈی ایچ ا۔ فیز 6', 'lahore-dha-6',       'Lahore', 'PK', 31.4512, 74.3543),
  ('lahore-dha-7-xps01',       'DHA Phase 7', 'ڈی ایچ ا۔ فیز 7', 'lahore-dha-7',       'Lahore', 'PK', 31.4423, 74.3467),
  ('lahore-dha-8-xps01',       'DHA Phase 8', 'ڈی ایچ ا۔ فیز 8', 'lahore-dha-8',       'Lahore', 'PK', 31.4334, 74.3389),
  ('lahore-bahria-town-xps01', 'Bahria Town', 'بحریہ ٹاؤن',      'lahore-bahria-town', 'Lahore', 'PK', 31.3627, 74.1754),
  ('lahore-gulberg-xps01',     'Gulberg',     'گلبرگ',           'lahore-gulberg',     'Lahore', 'PK', 31.5091, 74.342),
  ('lahore-johar-town-xps01',  'Johar Town',  'جوہر ٹاؤن',       'lahore-johar-town',  'Lahore', 'PK', 31.4692, 74.2738),
  ('lahore-model-town-xps01',  'Model Town',  'ماڈل ٹاؤن',       'lahore-model-town',  'Lahore', 'PK', 31.4851, 74.3148),
  ('lahore-cantt-xps01',       'Cantt',       'کینٹ',            'lahore-cantt',       'Lahore', 'PK', 31.5204, 74.3587),
  ('lahore-iqbal-town-xps01',  'Iqbal Town',  'اقبال ٹاؤن',      'lahore-iqbal-town',  'Lahore', 'PK', 31.4913, 74.2958),
  ('lahore-faisal-town-xps01', 'Faisal Town', 'فیصل ٹاؤن',       'lahore-faisal-town', 'Lahore', 'PK', 31.5024, 74.2847),
  ('lahore-wapda-town-xps01',  'Wapda Town',  'واپڈا ٹاؤن',      'lahore-wapda-town',  'Lahore', 'PK', 31.4571, 74.2614),
  ('lahore-valencia-xps01',    'Valencia',    'ویلنشیا',         'lahore-valencia',    'Lahore', 'PK', 31.5312, 74.3124)
ON CONFLICT (slug) DO NOTHING;

-- ─── Shop plans (mirrors prisma/seed.ts) ───────────────────────────────────
INSERT INTO "Plan" (id, key, name, "priceMonthly", currency, "maxShops", "maxProducts", "maxImagesPerProduct", "featuredPlacement", analytics, "customBanner")
VALUES
  ('plan-free-xps01',      'FREE',      'Free',      0,    'PKR', 1, 2,  2, false, false, false),
  ('plan-premium-xps01',   'PREMIUM',   'Premium',   1500, 'PKR', 5, 30, 5, true,  true,  true),
  ('plan-promotion-xps01', 'PROMOTION', 'Promotion', 2500, 'PKR', 5, 50, 8, true,  true,  true)
ON CONFLICT (key) DO NOTHING;
