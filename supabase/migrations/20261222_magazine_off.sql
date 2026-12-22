-- «مجله» no longer uses the API (2026-12-22): its articles are fixed and ship with the app (js/data/articles.js).
-- The weekly writer goes; what it wrote is kept in `archive` (no API access), then leaves the live tables.
-- Only rows of the old writer are moved: 'mag:<day>' and 'mag:<week>:all'. The read marks of the new articles
-- are 'mag:<article id>' and stay.
select cron.unschedule('tanara-magazine');

create table archive.magazine_20261222 as select * from public.magazine;
create table archive.ai_notes_mag_20261222 as
  select * from public.ai_notes where kind = 'mag' and key ~ '^mag:[0-9]{4}-[0-9]{2}-[0-9]{2}';
alter table archive.magazine_20261222 enable row level security;
alter table archive.ai_notes_mag_20261222 enable row level security;

delete from public.ai_notes where kind = 'mag' and key ~ '^mag:[0-9]{4}-[0-9]{2}-[0-9]{2}';
drop table public.magazine;
