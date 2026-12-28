-- «سرزمین خانواده» left the app (2026-12-28, HOOSHVAREH.md). The weekly scores and the plots are kept in `archive` (no API
-- access; they go with the member's account), then leave the live tables. The tables and their functions stay, empty, until
-- every phone has the new app: an older copy still reads and writes them. `family_shop` (the shopping list) is not part of this.
create table archive.family_week_20261228 as select * from public.family_week;
create table archive.family_plot_20261228 as select * from public.family_plot;
alter table archive.family_week_20261228 enable row level security;
alter table archive.family_plot_20261228 enable row level security;
alter table archive.family_week_20261228 add foreign key (user_id) references auth.users(id) on delete cascade;
alter table archive.family_plot_20261228 add foreign key (user_id) references auth.users(id) on delete cascade;

delete from public.family_week w using archive.family_week_20261228 a where w.user_id = a.user_id and w.week = a.week;
delete from public.family_plot p using archive.family_plot_20261228 a where p.user_id = a.user_id;
