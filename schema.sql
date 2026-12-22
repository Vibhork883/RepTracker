create table docs (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id uuid not null,
  kind text not null check (kind in ('profile','workout','template')),
  data jsonb not null,
  primary key (user_id, id)
);
alter table docs enable row level security;
create policy "own rows" on docs for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on table public.docs to authenticated;
