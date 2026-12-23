-- «مرور هفته», «تحلیل روند» and «مرور ماهانه‌ی نگهداری» left the app (2026-12-23, HOOSHVAREH.md). What was written in them
-- is kept in `archive` (no API access; it goes with the member's account), then leaves the live tables. The table
-- `reviews` itself stays, empty, until every phone has the new app: an older copy still reads it when it syncs.
create table archive.reviews_20261223 as select * from public.reviews;
create table archive.ai_notes_review_20261223 as
  select * from public.ai_notes where kind in ('review', 'progress', 'maintain');
alter table archive.reviews_20261223 enable row level security;
alter table archive.ai_notes_review_20261223 enable row level security;
alter table archive.reviews_20261223 add foreign key (user_id) references auth.users(id) on delete cascade;
alter table archive.ai_notes_review_20261223 add foreign key (user_id) references auth.users(id) on delete cascade;

delete from public.reviews r using archive.reviews_20261223 a
  where r.user_id = a.user_id and r.week_start = a.week_start;
delete from public.ai_notes n using archive.ai_notes_review_20261223 a
  where n.user_id = a.user_id and n.key = a.key and n.kind in ('review', 'progress', 'maintain');
