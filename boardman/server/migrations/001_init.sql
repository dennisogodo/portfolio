-- Boardman schema. Works on plain PostgreSQL 14+ and on Supabase Postgres.
-- Only the server connects to these tables (see 002_rls.sql).
create extension if not exists pgcrypto;

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  password_hash text not null,
  email_verified_at timestamptz,
  status text not null default 'active' check (status in ('active','restricted','suspended')),
  -- restricted: may play free games, may not stake or buy
  kyc_status text not null default 'none' check (kyc_status in ('none','pending','verified','rejected')),
  date_of_birth date not null,
  country char(2) not null,
  last_ip inet,
  created_at timestamptz not null default now()
);
create unique index users_email_key on users (lower(email));

create sequence player_number start 100001;
create table profiles (
  user_id uuid primary key references users on delete cascade,
  username text not null check (username ~ '^[A-Za-z0-9_]{3,20}$'),
  player_id text not null unique default 'BM-' || nextval('player_number'),
  bio text not null default '' check (length(bio) <= 160),
  avatar_version int not null default 0,
  favourite_games text[] not null default '{}',
  show_online boolean not null default true,
  allow_invites text not null default 'everyone' check (allow_invites in ('everyone','friends','nobody')),
  -- Nearby is opt-in. Coordinates are rounded to about 1 km before they are stored.
  nearby_visible boolean not null default false,
  lat numeric(5,2), lng numeric(5,2), located_at timestamptz,
  last_seen_at timestamptz
);
create unique index profiles_username_key on profiles (lower(username));
create index profiles_nearby on profiles (lat, lng) where nearby_visible;

create table avatars (
  user_id uuid primary key references users on delete cascade,
  mime text not null, data bytea not null check (octet_length(data) <= 1048576)
);

create table auth_sessions (
  token_hash bytea primary key,
  user_id uuid not null references users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on auth_sessions (user_id);
create table email_codes (
  user_id uuid not null references users on delete cascade,
  purpose text not null check (purpose in ('verify','reset')),
  code_hash bytea not null,
  attempts int not null default 0,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (user_id, purpose)
);

create table settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());

create table games (
  id text primary key,
  name text not null, tagline text not null,
  enabled boolean not null default true,
  min_players int not null, max_players int not null,
  turn_seconds int not null check (turn_seconds between 5 and 3600),
  match_seconds int check (match_seconds between 60 and 10800),
  min_stake bigint not null default 50 check (min_stake > 0),
  max_stake bigint not null default 10000,
  options jsonb not null default '{}',
  sort int not null default 0,
  check (max_stake >= min_stake), check (max_players >= min_players)
);

-- Wallets ------------------------------------------------------------------
create table wallets (
  user_id uuid primary key references users on delete restrict,
  available bigint not null default 0 check (available >= 0),
  locked bigint not null default 0 check (locked >= 0),
  updated_at timestamptz not null default now()
);
create table wallet_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references wallets(user_id) on delete restrict,
  kind text not null check (kind in ('purchase','bonus','stake_lock','stake_refund','stake_loss','winnings','adjustment','purchase_reversal')),
  available_delta bigint not null,
  locked_delta bigint not null,
  available_after bigint not null check (available_after >= 0),
  locked_after bigint not null check (locked_after >= 0),
  -- Shown on settlement rows so the player can see the commission taken from the pool.
  commission bigint,
  room_id uuid, payment_id uuid,
  note text not null default '',
  idempotency_key text not null unique,
  created_at timestamptz not null default now()
);
create index on wallet_transactions (user_id, id desc);
create index on wallet_transactions (room_id);

create table boardcoin_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null, coins bigint not null check (coins > 0),
  -- Null until an administrator sets a price. A package without a price cannot be bought.
  price_minor bigint check (price_minor > 0),
  currency char(3),
  active boolean not null default true, sort int not null default 0,
  check ((price_minor is null) = (currency is null))
);
create table payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete restrict,
  package_id uuid not null references boardcoin_packages on delete restrict,
  provider text not null, reference text not null unique, provider_ref text,
  coins bigint not null, amount_minor bigint not null, currency char(3) not null,
  status text not null default 'pending' check (status in ('pending','paid','failed','mismatch','reversed')),
  checkout_url text, failure text,
  created_at timestamptz not null default now(), paid_at timestamptz
);
create index on payments (user_id, created_at desc);
create index on payments (status, created_at);
create table payment_events (
  id bigint generated always as identity primary key,
  provider text not null, reference text, payload_hash text not null, payload jsonb not null,
  outcome text not null, received_at timestamptz not null default now()
);

-- Rooms and games ----------------------------------------------------------
create table boardrooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  game text not null references games,
  host_id uuid not null references users,
  visibility text not null check (visibility in ('public','private')),
  seats int not null check (seats between 2 and 6),
  stake bigint not null default 0 check (stake >= 0),
  allow_spectators boolean not null default true,
  options jsonb not null default '{}',
  status text not null default 'open' check (status in ('open','countdown','active','finished','cancelled','expired')),
  source text not null default 'room' check (source in ('room','match','rematch')),
  full_at timestamptz, starts_at timestamptz,
  expires_at timestamptz not null,
  rematch_of uuid references boardrooms,
  created_at timestamptz not null default now(), closed_at timestamptz, close_reason text
);
create index on boardrooms (status, created_at desc);
create unique index one_rematch on boardrooms (rematch_of) where rematch_of is not null and status in ('open','countdown','active');
create table boardroom_seats (
  room_id uuid not null references boardrooms on delete cascade,
  seat int not null,
  user_id uuid not null references users,
  ready boolean not null default false,
  joined_at timestamptz not null default now(),
  primary key (room_id, seat), unique (room_id, user_id)
);
create index on boardroom_seats (user_id);
create table boardroom_invitations (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references boardrooms on delete cascade,
  from_user uuid not null references users, to_user uuid not null references users,
  status text not null default 'pending' check (status in ('pending','accepted','declined','expired')),
  created_at timestamptz not null default now(),
  unique (room_id, to_user)
);
create index on boardroom_invitations (to_user, status);

-- One row per staked room.
create table challenges (
  room_id uuid primary key references boardrooms,
  stake bigint not null check (stake > 0),
  commission_bps int not null check (commission_bps between 0 and 5000),
  status text not null default 'open' check (status in ('open','locked','settled','refunded')),
  pool bigint not null default 0,
  settled_at timestamptz
);
create table challenge_stakes (
  room_id uuid not null references challenges,
  user_id uuid not null references users,
  amount bigint not null check (amount > 0),
  status text not null default 'locked' check (status in ('locked','settled','refunded')),
  -- Joining, leaving and joining again produces a new attempt, so ledger keys stay unique.
  attempt int not null default 1,
  primary key (room_id, user_id)
);

create table game_sessions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null unique references boardrooms,
  game text not null references games,
  state jsonb not null,
  version int not null default 0,
  status text not null default 'active' check (status in ('active','finished','void')),
  turn_started_at timestamptz not null default now(),
  turn_deadline timestamptz,
  started_at timestamptz not null default now(), ended_at timestamptz
);
create index on game_sessions (status, turn_deadline);
create table game_players (
  session_id uuid not null references game_sessions on delete cascade,
  seat int not null, user_id uuid not null references users,
  clock_ms bigint, timeouts int not null default 0,
  disconnected_at timestamptz, eliminated boolean not null default false,
  primary key (session_id, seat), unique (session_id, user_id)
);
create index on game_players (user_id);
-- Append-only move log: what a disputed game is reviewed from.
create table game_moves (
  session_id uuid not null references game_sessions on delete cascade,
  version int not null, seat int, kind text not null check (kind in ('start','move','timeout','forfeit','resign')),
  move jsonb, state_hash text not null, created_at timestamptz not null default now(),
  primary key (session_id, version)
);
create table game_results (
  session_id uuid primary key references game_sessions,
  game text not null references games,
  winners uuid[] not null, draw boolean not null, reason text not null, scores jsonb not null,
  created_at timestamptz not null default now()
);
create table platform_commissions (
  id bigint generated always as identity primary key,
  room_id uuid not null unique references boardrooms, game text not null references games,
  pool bigint not null, amount bigint not null check (amount >= 0), created_at timestamptz not null default now()
);
create index on platform_commissions (created_at);
create table player_stats (
  user_id uuid not null references users on delete cascade, game text not null references games,
  rating int not null default 1200, wins int not null default 0, losses int not null default 0, draws int not null default 0,
  streak int not null default 0, best_streak int not null default 0,
  primary key (user_id, game)
);
create table achievements (
  user_id uuid not null references users on delete cascade, badge text not null, earned_at timestamptz not null default now(),
  primary key (user_id, badge)
);

create table matchmaking_queue (
  user_id uuid primary key references users on delete cascade,
  game text not null references games, seats int not null, skill_based boolean not null default true,
  rating int not null, enqueued_at timestamptz not null default now()
);
create table spectators (
  room_id uuid not null references boardrooms on delete cascade, user_id uuid not null references users on delete cascade,
  first_seen_at timestamptz not null default now(), last_seen_at timestamptz not null default now(),
  primary key (room_id, user_id)
);
create table room_messages (
  id bigint generated always as identity primary key,
  room_id uuid not null references boardrooms on delete cascade, user_id uuid not null references users,
  body text not null check (length(body) between 1 and 200), created_at timestamptz not null default now()
);
create index on room_messages (room_id, id desc);

-- Social ---------------------------------------------------------------------
create table friendships (
  requester uuid not null references users on delete cascade, addressee uuid not null references users on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  primary key (requester, addressee), check (requester <> addressee)
);
create unique index friendship_pair on friendships (least(requester, addressee), greatest(requester, addressee));
create table blocks (
  blocker uuid not null references users on delete cascade, blocked uuid not null references users on delete cascade,
  created_at timestamptz not null default now(), primary key (blocker, blocked), check (blocker <> blocked)
);
create index on blocks (blocked);
create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references users on delete cascade,
  kind text not null, title text not null, body text not null default '', data jsonb not null default '{}',
  read_at timestamptz, created_at timestamptz not null default now()
);
create index on notifications (user_id, id desc);
create table reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid not null references users, subject uuid references users, room_id uuid references boardrooms,
  reason text not null check (reason in ('cheating','abuse','fraud','dispute','other')),
  details text not null default '' check (length(details) <= 1000),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  resolution text, resolved_by uuid references users, created_at timestamptz not null default now(), resolved_at timestamptz
);
create index on reports (status, created_at);

-- Presence: a user is online while any server instance keeps the row fresh.
create table presence (
  user_id uuid not null references users on delete cascade, instance uuid not null, seen_at timestamptz not null default now(),
  primary key (user_id, instance)
);
create table system_heartbeat (id int primary key default 1 check (id = 1), beat_at timestamptz not null default now());
insert into system_heartbeat default values;

-- Administration -------------------------------------------------------------
create table admin_users (
  user_id uuid primary key references users on delete cascade,
  role text not null check (role in ('owner','finance','moderator','support')), created_at timestamptz not null default now()
);
create table audit_logs (
  id bigint generated always as identity primary key,
  actor uuid references users, action text not null, target text, details jsonb not null default '{}',
  ip inet, created_at timestamptz not null default now()
);
create table fraud_flags (
  id bigint generated always as identity primary key,
  kind text not null, room_id uuid references boardrooms, users uuid[] not null, details jsonb not null default '{}',
  status text not null default 'open' check (status in ('open','reviewed')), created_at timestamptz not null default now()
);

-- Ledger, commission, audit and move rows can never be edited or removed.
create function forbid_change() returns trigger language plpgsql as $$
begin raise exception '% is append-only', tg_table_name; end $$;
create trigger append_only before update or delete on wallet_transactions for each row execute function forbid_change();
create trigger append_only before update or delete on platform_commissions for each row execute function forbid_change();
create trigger append_only before update or delete on audit_logs for each row execute function forbid_change();
create trigger append_only before update or delete on game_moves for each row execute function forbid_change();

-- Base data. Prices are deliberately not set.
insert into games (id, name, tagline, min_players, max_players, turn_seconds, match_seconds, options, sort) values
  ('chess', 'Chess', 'The classic duel of kings', 2, 2, 600, 600, '{}', 1),
  ('ludo', 'Ludo', 'Race four tokens home', 2, 4, 20, null, '{"tokensToWin": 4}', 2),
  ('whot', 'Whot', 'Nigeria’s favourite card game', 2, 4, 25, null, '{"handSize": 5}', 3),
  ('scrabble', 'Scrabble', 'Build words, score big', 2, 4, 120, null, '{}', 4),
  ('monopoly', 'Monopoly', 'Buy, trade and bankrupt', 2, 4, 45, null, '{"maxRounds": 30}', 5),
  ('ayo', 'Ayo', 'Sow and capture, Olopon style', 2, 2, 45, null, '{"variant": "capture"}', 6);
insert into boardcoin_packages (name, coins, sort) values
  ('Starter', 500, 1), ('Bronze', 1000, 2), ('Silver', 2500, 3), ('Gold', 5000, 4), ('Platinum', 10000, 5);
