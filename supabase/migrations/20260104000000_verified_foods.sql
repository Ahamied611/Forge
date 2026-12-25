insert into food_sources values ('usda', 'USDA FoodData Central', 'https://fdc.nal.usda.gov');
-- "verified" is reserved for official reference values. Crowd-sourced products and own entries can never carry it.
alter table foods drop constraint foods_verification_check,
  add constraint foods_verification_check check (verification in ('database','manual','estimated') or (verification = 'verified' and source = 'usda'));
alter table diary_entries drop constraint diary_entries_verification_check,
  add constraint diary_entries_verification_check check (verification in ('database','manual','estimated') or (verification = 'verified' and source = 'usda'));
