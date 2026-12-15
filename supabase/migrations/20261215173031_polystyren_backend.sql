-- Shared application state and server-verified username/PIN sessions.
create table public.poly_app_users (
  username text primary key,
  role text not null check (role in ('seller', 'warehouse', 'admin')),
  pin_salt text not null,
  pin_hash text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.poly_app_state (
  singleton_id smallint primary key default 1 check (singleton_id = 1),
  payload jsonb not null,
  version bigint not null default 1 check (version > 0),
  is_initialized boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.poly_login_attempts (
  username text primary key references public.poly_app_users(username) on delete cascade,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create table public.poly_app_sessions (
  token_hash text primary key,
  username text not null references public.poly_app_users(username) on delete cascade,
  role text not null check (role in ('seller', 'warehouse', 'admin')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

alter table public.poly_app_users enable row level security;
alter table public.poly_app_state enable row level security;
alter table public.poly_login_attempts enable row level security;
alter table public.poly_app_sessions enable row level security;

revoke all on public.poly_app_users, public.poly_app_state,
  public.poly_login_attempts, public.poly_app_sessions from public, anon, authenticated;
grant select, insert, update, delete on public.poly_app_users, public.poly_app_state,
  public.poly_login_attempts, public.poly_app_sessions to service_role;

insert into public.poly_app_users (username, role, pin_salt, pin_hash) values
  ('Robert', 'seller', 'cad165082332ffda2abdaaa328f38e50', '85a9d27226929c5451848b9aba1b1857fd09b93ba5836affb6e3283035933c05'),
  ('Martin', 'seller', '1676885e4f3f8c49594b1bdc81b926aa', 'b57cd58c56575d4a26df66e45ceb96949917df561e10565d41009017eb896c06'),
  ('TomášP', 'seller', 'eb0761495788b31d16ce1586c3dec2fa', '77aff94784d1f1b0ba11e55f5b0f7fe0412d85c3caf121fa4da141a396b157f8'),
  ('Tomáš', 'warehouse', '7a9ad76fd5a16e795c3223ad5976ea61', '823324799f24fa7830ac3dce99be31251b1929ca69dd447a4e11fe4460f5ed2b'),
  ('Petr', 'admin', '25b687451e65b777913576e81b285e6f', '00fa877935126a368d1e08dd17aad016c7a27190717530968d8992cfdaa6c623');

insert into public.poly_login_attempts (username)
select username from public.poly_app_users;

insert into public.poly_app_state (singleton_id, payload, version, is_initialized)
values (
  1,
  '{"stocks":{"Robert":0,"Martin":0,"TomášP":0},"cash":{"Robert":0,"Martin":0,"TomášP":0},"pendingDeliveries":[],"sales":[],"transfers":[],"warehouseLog":[],"mainWarehouse":0,"pricePerBag":596}'::jsonb,
  1,
  false
);
