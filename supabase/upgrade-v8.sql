-- DataScope AI: 8-ci yeniləmə, AI söhbət tarixçəsi (ayrı-ayrı söhbətlər)
-- upgrade-v7.sql-dən SONRA işə salın: Supabase → SQL Editor → New query → bu faylı yapışdırın → Run
-- Fayl təkrar işə salına bilər.
--
-- Hər mesaj aid olduğu söhbətin id-si ilə saxlanılır. Bu yeniləmədən əvvəlki mesajlar
-- (conversation_id boş) tarixçədə bir "köhnə söhbət" kimi görünür.

alter table public.chat_messages add column if not exists conversation_id uuid;

create index if not exists chat_messages_conversation_idx on public.chat_messages (user_id, conversation_id, created_at);
