-- Hard-test: tan ca 06:00 VN (overnight window giữ start hiện tại, thường 20:00).
update public.pos_app_settings
set value_text = '06:00',
    updated_at = now()
where key = 'work_hours_end';
