-- From the automatic security review of 20261222_bazgasht_off.sql: the archived notes go with the member's account,
-- as they did in the live table.
alter table archive.ai_notes_bazgasht_20261222
  add foreign key (user_id) references auth.users(id) on delete cascade;
