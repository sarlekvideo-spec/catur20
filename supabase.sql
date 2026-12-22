create extension if not exists pgcrypto with schema extensions;

create table public.players (
  id bigint generated always as identity primary key,
  name text not null,
  pass text not null,
  token uuid,
  best_level int not null default 0,
  best_moves int,
  best_ms bigint,
  best_at timestamptz
);
create unique index players_name_uq on public.players (lower(name));
create table public.visits (id int primary key, n bigint not null);
insert into public.visits values (1, 0);

-- Tabel dikunci; akses hanya lewat fungsi di bawah
alter table public.players enable row level security;
alter table public.visits enable row level security;

create function public.register(p_name text, p_pass text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  p_name := trim(p_name);
  if length(p_name) not between 3 and 20 or length(p_pass) < 6 then
    raise exception 'Nama 3-20 karakter, password minimal 6 karakter';
  end if;
  insert into players(name, pass) values (p_name, crypt(p_pass, gen_salt('bf')));
exception when unique_violation then
  raise exception 'Nama sudah dipakai';
end $$;

create function public.login(p_name text, p_pass text) returns json
language plpgsql security definer set search_path = public, extensions as $$
declare r players;
begin
  update players set token = gen_random_uuid()
  where lower(name) = lower(trim(p_name)) and pass = crypt(p_pass, pass)
  returning * into r;
  if not found then raise exception 'Nama atau password salah'; end if;
  return json_build_object('name', r.name, 'token', r.token,
    'unlocked', least(r.best_level + 1, 20));
end $$;

create function public.submit_win(p_token uuid, p_level int, p_moves int, p_ms bigint)
returns int language plpgsql security definer set search_path = public as $$
declare r players;
begin
  select * into r from players where token = p_token for update;
  if not found then raise exception 'Sesi berakhir, silakan login ulang'; end if;
  if p_level < 1 or p_level > least(r.best_level + 1, 20) or p_moves < 3 or p_ms < 0 then
    raise exception 'Data tidak valid';
  end if;
  if p_level > r.best_level
     or (p_level = r.best_level and (p_moves, p_ms) < (r.best_moves, r.best_ms)) then
    update players set best_level = p_level, best_moves = p_moves,
      best_ms = p_ms, best_at = now() where id = r.id;
  end if;
  return least(greatest(r.best_level, p_level) + 1, 20);
end $$;

create function public.leaderboard()
returns table(name text, level int, moves int, ms bigint)
language sql security definer set search_path = public as $$
  select p.name, p.best_level, p.best_moves, p.best_ms from players p
  where p.best_level > 0
  order by p.best_level desc, p.best_moves, p.best_ms, p.best_at
  limit 20;
$$;

create function public.visit() returns bigint
language sql security definer set search_path = public as $$
  update visits set n = n + 1 where id = 1 returning n;
$$;

grant execute on function public.register, public.login, public.submit_win,
  public.leaderboard, public.visit to anon;