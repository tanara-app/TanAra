-- The chat with Hooshvareh left the app (2026-12-24, HOOSHVAREH.md). The conversations and their titles are kept in
-- `archive` (no API access; they go with the member's account), then leave the live tables. The table `chat` itself
-- stays, empty, until every phone has the new app: an older copy still reads it when it syncs.
create table archive.chat_20261224 as select * from public.chat;
create table archive.ai_notes_thread_20261224 as select * from public.ai_notes where kind = 'thread';
alter table archive.chat_20261224 enable row level security;
alter table archive.ai_notes_thread_20261224 enable row level security;
alter table archive.chat_20261224 add foreign key (user_id) references auth.users(id) on delete cascade;
alter table archive.ai_notes_thread_20261224 add foreign key (user_id) references auth.users(id) on delete cascade;

-- NOT RUN YET (2026-12-24): the part above ran; these two wait for the owner's yes in the confirmation Supabase asks for.
delete from public.chat c using archive.chat_20261224 a where c.id = a.id;
delete from public.ai_notes n using archive.ai_notes_thread_20261224 a
  where n.user_id = a.user_id and n.key = a.key and n.kind = 'thread';
