alter table app.portal_principal add column display_name text check (display_name is null or char_length(btrim(display_name)) between 1 and 100);
