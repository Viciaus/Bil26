create schema bil_apple_pay;
revoke all on schema bil_apple_pay from public;
grant usage on schema bil_apple_pay to anon, authenticated;

create table bil_apple_pay.devices (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  token_hash bytea unique not null,
  created_at timestamptz not null default now()
);
create table bil_apple_pay.deliveries (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  event_id text not null,
  amount numeric(14,4) not null,
  currency text not null,
  merchant text not null,
  occurred_on date not null,
  received_at timestamptz not null default now(),
  imported_at timestamptz,
  unique (owner_id, event_id)
);
create index on bil_apple_pay.deliveries (owner_id, received_at);
alter table bil_apple_pay.devices enable row level security;
alter table bil_apple_pay.deliveries enable row level security;
revoke all on all tables in schema bil_apple_pay from public, anon, authenticated;

create function bil_apple_pay.manage(p_action text)
returns text language plpgsql security definer set search_path = '' as $$
declare owner uuid := auth.uid();
declare new_token text;
begin
  if owner is null or public.bil_v59_my_household() is null then
    raise exception 'Profilo non disponibile' using errcode = '42501';
  end if;
  if p_action = 'status' then
    if exists(select 1 from bil_apple_pay.devices where owner_id = owner) then return 'active'; end if;
    return 'inactive';
  elsif p_action = 'revoke' then
    delete from bil_apple_pay.devices where owner_id = owner;
    return 'inactive';
  elsif p_action = 'pair' then
    new_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
    insert into bil_apple_pay.devices(owner_id, token_hash)
    values(owner, extensions.digest(new_token, 'sha256'))
    on conflict(owner_id) do update set token_hash=excluded.token_hash, created_at=now();
    return new_token;
  end if;
  raise exception 'Azione non disponibile' using errcode = '22023';
end $$;

create function bil_apple_pay.capture(p_token text, p_event_id text, p_amount numeric, p_currency text, p_merchant text, p_date date)
returns boolean language plpgsql security definer set search_path = '' as $$
declare owner uuid;
declare local_today date := (statement_timestamp() at time zone 'Europe/Rome')::date;
begin
  if p_token is null or length(p_token) <> 64 or p_token !~ '^[0-9a-f]{64}$' then
    raise exception 'Collegamento non valido' using errcode = '42501';
  end if;
  -- Lock the pairing row so revocation, retries and the daily limit are serialized.
  select d.owner_id into owner from bil_apple_pay.devices d
  where d.token_hash = extensions.digest(p_token, 'sha256') for update;
  if owner is null then raise exception 'Collegamento non valido' using errcode = '42501'; end if;
  if p_event_id is null or length(p_event_id) not between 8 and 128 or
     p_amount is null or not (p_amount > 0 and p_amount <= 1000000) or
     p_currency is null or p_currency !~ '^[A-Z]{3}$' or
     p_date is null or p_date < local_today - 30 or p_date > local_today + 1 or
     p_merchant is null or length(p_merchant) > 160 then
    raise exception 'Dati pagamento non validi' using errcode = '22023';
  end if;
  if exists(select 1 from bil_apple_pay.deliveries where owner_id=owner and event_id=p_event_id) then return true; end if;
  if (select count(*) from bil_apple_pay.deliveries where owner_id=owner and received_at>=now()-interval '24 hours') >= 100 then
    raise exception 'Limite giornaliero raggiunto' using errcode = '22023';
  end if;
  insert into bil_apple_pay.deliveries(owner_id,event_id,amount,currency,merchant,occurred_on)
  values(owner,p_event_id,p_amount,p_currency,coalesce(nullif(btrim(p_merchant),''),'Pagamento Apple Pay'),p_date);
  return true;
end $$;

create function bil_apple_pay.pending()
returns table(id uuid, amount numeric, currency text, merchant text, occurred_on date)
language sql stable security definer set search_path = '' as $$
  select d.id,d.amount,d.currency,d.merchant,d.occurred_on from bil_apple_pay.deliveries d
  where d.owner_id = auth.uid() and d.imported_at is null
  order by d.received_at,d.id limit 100;
$$;
create function bil_apple_pay.ack(p_ids uuid[])
returns void language sql security definer set search_path = '' as $$
  update bil_apple_pay.deliveries set imported_at=now()
  where owner_id=auth.uid() and id=any(p_ids) and imported_at is null;
$$;

create function public.bil_apple_pay_manage(p_action text)
returns text language sql set search_path = '' as $$
  select bil_apple_pay.manage(p_action);
$$;
create function public.bil_apple_pay_capture(p_token text, p_event_id text, p_amount numeric, p_currency text, p_merchant text, p_date date)
returns boolean language sql set search_path = '' as $$
  select bil_apple_pay.capture(p_token,p_event_id,p_amount,p_currency,p_merchant,p_date);
$$;
create function public.bil_apple_pay_pending()
returns table(id uuid, amount numeric, currency text, merchant text, occurred_on date)
language sql stable set search_path = '' as $$
  select * from bil_apple_pay.pending();
$$;
create function public.bil_apple_pay_ack(p_ids uuid[])
returns void language sql set search_path = '' as $$
  select bil_apple_pay.ack(p_ids);
$$;

revoke all on all functions in schema bil_apple_pay from public, anon, authenticated;
revoke all on function public.bil_apple_pay_manage(text), public.bil_apple_pay_capture(text,text,numeric,text,text,date),
  public.bil_apple_pay_pending(), public.bil_apple_pay_ack(uuid[]) from public, anon, authenticated;
grant execute on function bil_apple_pay.manage(text), bil_apple_pay.pending(), bil_apple_pay.ack(uuid[]),
  public.bil_apple_pay_manage(text), public.bil_apple_pay_pending(), public.bil_apple_pay_ack(uuid[]) to authenticated;
grant execute on function bil_apple_pay.capture(text,text,numeric,text,text,date),
  public.bil_apple_pay_capture(text,text,numeric,text,text,date) to anon;
