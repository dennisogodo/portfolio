-- Daily Boardcoins for finishing a game, and the "tell me first" list.
alter table wallet_transactions drop constraint wallet_transactions_kind_check;
alter table wallet_transactions add constraint wallet_transactions_kind_check
  check (kind in ('purchase','bonus','play_reward','stake_lock','stake_refund','stake_loss','winnings','adjustment','purchase_reversal'));

create table play_rewards (
  user_id uuid not null references users on delete restrict,
  day date not null,
  amount int not null check (amount > 0),
  streak int not null check (streak > 0),
  era int not null check (era > 0),
  room_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);
create index on play_rewards (day);
create table news_list (user_id uuid primary key references users on delete cascade, created_at timestamptz not null default now());
alter table play_rewards enable row level security;
alter table news_list enable row level security;

-- Commission is now 10%. Rooms that are already open keep the rate they were created with.
update settings set value = '1000', updated_at = now() where key = 'commission_bps' and value = '2000';
