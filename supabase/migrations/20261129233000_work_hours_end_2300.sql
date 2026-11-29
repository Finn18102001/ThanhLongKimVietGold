-- Customer 2026-11-29: STAFF login / close shift until 23:00 VN (same-day window).
-- Restore start 07:00 (was 20:00 overnight hard-test) + end 23:00 (was 06:00 test).

update public.pos_app_settings
set value_text = '07:00',
    updated_at = now(),
    updated_by = 'migration:20261129233000'
where key = 'work_hours_start';

update public.pos_app_settings
set value_text = '23:00',
    updated_at = now(),
    updated_by = 'migration:20261129233000'
where key = 'work_hours_end';
