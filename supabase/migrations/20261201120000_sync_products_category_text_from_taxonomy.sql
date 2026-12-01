-- Sync denormalized products.category text from categories.name (POS/Kho filters).
-- No new table (§32.1 N/A). Additive data fix only.

update public.products p
set category = c.name
from public.categories c
where p.category_id = c.id
  and c.name is not null
  and trim(c.name) <> ''
  and p.category is distinct from c.name;
