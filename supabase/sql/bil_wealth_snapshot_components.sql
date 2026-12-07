alter table public.bil_monthly_personal_snapshots add column if not exists components jsonb;
alter table public.bil_v73_common_snapshots add column if not exists components jsonb;

CREATE OR REPLACE FUNCTION bil_month_end.capture(p_captured_at timestamp with time zone DEFAULT statement_timestamp())
 RETURNS TABLE(personal_count bigint, common_count bigint)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
    local_time timestamp := p_captured_at at time zone 'Europe/Rome';
    closing_date date := local_time::date;
    month_start date := date_trunc('month', local_time)::date;
begin
    if local_time::time < time '23:59' or closing_date + 1 <> (month_start + interval '1 month')::date then
        return query select 0::bigint, 0::bigint;
        return;
    end if;

    -- Both histories use one statement snapshot of the committed ledger.
    return query
    with members as (
        select household_id, user_id, display_name
        from public.bil_v59_members
    ), households as (
        select distinct household_id from members
    ), account_totals as (
        select a.household_id, a.owner_id,
               sum(a.balance) filter (where a.account_type is distinct from 'liability') as assets,
               sum(abs(a.balance)) filter (where a.account_type = 'liability') as debts
        from public.bil_v59_accounts a
        left join members m on m.household_id=a.household_id and m.user_id=a.owner_id
        where coalesce(a.owner_label, case when a.owner_id is null then 'Comune' else m.display_name end)
              = case when a.owner_id is null then 'Comune' else m.display_name end
        group by a.household_id, a.owner_id
    ), deposit_totals as (
        select household_id, owner_id, sum(amount) as value
        from public.bil_v59_deposit_accounts
        group by household_id, owner_id
    ), investment_totals as (
        select i.household_id, i.owner_id, sum(i.shares * coalesce(q.price, i.buy_price, 0)) as value,
               min(nullif(q.payload->>'asOf','')) as oldest_quote,
               max(nullif(q.payload->>'asOf','')) as latest_quote,
               count(distinct coalesce(i.isin,i.id)) filter (where q.price is null or nullif(q.payload->>'asOf','') is null) as no_dated_quotes
        from public.bil_v59_investment_lots i
        left join public.bil_v59_market_quotes q on q.household_id=i.household_id and q.isin=i.isin
            and q.price>0 and coalesce(nullif(q.payload->>'asOf',''),closing_date::text)<=closing_date::text
        where i.bought_on is null or i.bought_on<=closing_date
        group by i.household_id, i.owner_id
    ), installment_totals as (
        select m.household_id, m.user_id, sum(greatest(0,
            coalesce(nullif(d.item->>'total','')::numeric,0)
            - coalesce(nullif(d.item->>'initialPaid','')::numeric,0)
            - coalesce(p.paid,0))) as value
        from members m
        join public.bil_v59_shared_items i on i.household_id=m.household_id and i.owner_id=m.user_id
            and i.bucket='installment-debts' and i.id='debts-'||m.user_id::text
        cross join lateral jsonb_array_elements(coalesce(nullif(i.payload->'installmentDebts','null'::jsonb),'[]'::jsonb)) d(item)
        cross join lateral (
            select sum(nullif(payment->>'amount','')::numeric) as paid
            from jsonb_array_elements(coalesce(nullif(d.item->'payments','null'::jsonb),'[]'::jsonb)) payment
            where nullif(payment->>'date','') is null or payment->>'date'<=closing_date::text
        ) p
        where btrim(coalesce(nullif(d.item->>'partner',''),m.display_name))=m.display_name
        group by m.household_id,m.user_id
    ), personal as (
        insert into public.bil_monthly_personal_snapshots (household_id,user_id,snapshot_date,value,captured_at,components)
        select m.household_id,m.user_id,closing_date,round(
            coalesce(a.assets,0)-coalesce(a.debts,0)+coalesce(d.value,0)
            +coalesce(i.value,0)-coalesce(t.value,0),2),p_captured_at,jsonb_build_object(
            'liquidity',coalesce(a.assets,0),'deposits',coalesce(d.value,0),
            'investments',coalesce(i.value,0),'accountDebt',coalesce(a.debts,0),
            'installmentDebt',coalesce(t.value,0),'oldestQuote',i.oldest_quote,
            'latestQuote',i.latest_quote,'withoutDatedQuotes',coalesce(i.no_dated_quotes,0))
        from members m
        left join account_totals a on a.household_id=m.household_id and a.owner_id=m.user_id
        left join deposit_totals d on d.household_id=m.household_id and d.owner_id=m.user_id
        left join investment_totals i on i.household_id=m.household_id and i.owner_id=m.user_id
        left join installment_totals t on t.household_id=m.household_id and t.user_id=m.user_id
        on conflict (household_id,user_id,snapshot_date) do nothing
        returning 1
    ), shared_assets as (
        select h.household_id,
            coalesce(nullif(f.config->>'baseFondoCasa','')::numeric,0)
            + coalesce((select sum(g.base_amount) from public.bil_v59_goals g
                where g.household_id=h.household_id and g.key like 'custom:%'),0)
            + coalesce((select sum(c.amount) from public.bil_v59_goal_contributions c
                where c.household_id=h.household_id and (c.occurred_on is null or c.occurred_on<=closing_date) and (c.goal_key in ('casa','viaggi') or exists (
                    select from public.bil_v59_goals g where g.household_id=c.household_id
                        and g.key=c.goal_key and g.key like 'custom:%'
                ))),0) as goals,
            coalesce(a.assets,0) as accounts,
            coalesce(a.debts,0) as liabilities,
            s.payload->>'commonWealthMode' as wealth_mode
        from households h
        join public.bil_v59_households f on f.id=h.household_id
        left join account_totals a on a.household_id=h.household_id and a.owner_id is null
        left join public.bil_v59_shared_items s on s.household_id=h.household_id
            and s.bucket='goal-settings' and s.id='goals-v77'
    ), expense_sources as (
        select household_id,id,1 as priority,payload->>'scope' as scope,
               left(coalesce(nullif(payload->>'date',''),payload->>'month'),7) as period,
               coalesce(nullif(payload->>'amount','')::numeric,0) as amount
        from public.bil_v59_shared_items where bucket='expense-overrides'
        union all
        select household_id,id,2,'shared',to_char(occurred_on,'YYYY-MM'),amount
        from public.bil_v59_house_expenses
        union all
        select household_id,id,case bucket when 'house-expenses' then 3 else 4 end,
               case when bucket='house-expenses' then 'shared' else coalesce(nullif(payload->>'scope',''),'shared') end,
               left(coalesce(nullif(payload->>'date',''),payload->>'month'),7),
               coalesce(nullif(payload->>'amount','')::numeric,0)
        from public.bil_v59_shared_items where bucket in ('house-expenses','sharedExpenses')
        union all
        select household_id,id,5,
               case when payload->>'scope' in ('personal','shared') then payload->>'scope'
                    when payload->>'vehicleId' <> '' or payload->>'garageEntryId' <> ''
                    or (payload->>'inboxId' <> '' and payload->>'splitMode'='payer'
                        and coalesce(nullif(payload->>'settlementStatus',''),'settled')='settled') then 'personal'
                    else 'shared' end,
               to_char(occurred_on,'YYYY-MM'),amount
        from public.bil_v59_transactions where kind='spese'
    ), common_expenses as (
        select household_id,round(sum(abs(amount)),2) as value
        from (
            select distinct on (household_id,id) household_id,id,scope,period,amount
            from expense_sources order by household_id,id,priority
        ) expense
        where scope='shared' and period=to_char(month_start,'YYYY-MM')
        group by household_id
    ), common as (
        insert into public.bil_v73_common_snapshots as existing
            (household_id,month,value,goals,accounts,liabilities,common_expenses,captured_at,month_closed_at,components)
        select h.household_id,month_start,round(
            case when h.wealth_mode='envelopes' then
                case when h.accounts > 0 then h.accounts else h.goals end
            else h.goals+h.accounts end - h.liabilities,2),
            round(h.goals,2),round(h.accounts,2),round(h.liabilities,2),coalesce(e.value,0),p_captured_at,p_captured_at,
            jsonb_build_object('accounts',case when h.wealth_mode='envelopes' and h.accounts<=0 then 0 else h.accounts end,
                'goals',case when h.wealth_mode='envelopes' and h.accounts>0 then 0 else h.goals end,
                'liabilities',h.liabilities,'mode',coalesce(h.wealth_mode,'separate'))
        from shared_assets h left join common_expenses e using (household_id)
        on conflict (household_id,month) do update set
            value=excluded.value,goals=excluded.goals,accounts=excluded.accounts,
            liabilities=excluded.liabilities,common_expenses=excluded.common_expenses,
            captured_at=excluded.captured_at,month_closed_at=excluded.month_closed_at,components=excluded.components
        where existing.month_closed_at is null
        returning 1
    )
    select (select count(*) from personal),(select count(*) from common);
end;
$function$;

CREATE OR REPLACE FUNCTION public.bil_v59_load()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  h uuid;
  me text;
  v bigint;
  cfg jsonb;
  result jsonb;
  custom_goals jsonb;
begin
  h:=public.bil_v59_my_household();
  if h is null then return null; end if;

  select display_name into me
  from public.bil_v59_members
  where household_id=h and user_id=auth.uid();

  select version,config into v,cfg
  from public.bil_v59_households
  where id=h;

  select coalesce(jsonb_agg(
    g.payload ||
    jsonb_build_object(
      'id',replace(g.key,'custom:',''),
      'name',g.name,
      'target',g.target,
      'base',g.base_amount,
      'deposits',coalesce((
        select jsonb_agg(c.payload || jsonb_build_object(
          'id',c.id,'amount',c.amount,'date',c.occurred_on,'partner',c.partner
        ) order by c.occurred_on)
        from public.bil_v59_goal_contributions c
        where c.household_id=h and c.goal_key=g.key
      ),'[]'::jsonb)
    )
  ),'[]'::jsonb)
  into custom_goals
  from public.bil_v59_goals g
  where g.household_id=h and g.key like 'custom:%';

  result :=
    jsonb_build_object(
      'baseFondoCasa',coalesce((cfg->>'baseFondoCasa')::numeric,0),
      'targetFondoCasa',coalesce((cfg->>'targetFondoCasa')::numeric,0),
      'targetFondoViaggi',coalesce((cfg->>'targetFondoViaggi')::numeric,0),
      'monthlyBudget',coalesce((cfg->>'monthlyBudget')::numeric,0),
      'customPockets',custom_goals,
      'userMap',jsonb_build_object(auth.uid()::text,me),

      'stipendi',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'partner',me,'amount',amount,'date',occurred_on,'month',to_char(occurred_on,'YYYY-MM')) order by occurred_on)
        from public.bil_v59_transactions where household_id=h and owner_id=auth.uid() and kind='stipendi'
      ),'[]'::jsonb),
      'spese',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'partner',me,'amount',amount,'date',occurred_on,'cat',category,'desc',description) order by occurred_on)
        from public.bil_v59_transactions where household_id=h and owner_id=auth.uid() and kind='spese'
      ),'[]'::jsonb),
      'spesePersonali',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'partner',me,'amount',amount,'date',occurred_on,'cat',category,'desc',description) order by occurred_on)
        from public.bil_v59_transactions where household_id=h and owner_id=auth.uid() and kind='spesePersonali'
      ),'[]'::jsonb),

      'speseCasa',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'amount',amount,'date',occurred_on,'month',to_char(occurred_on,'YYYY-MM'),'cat',category,'desc',description) order by occurred_on)
        from public.bil_v59_house_expenses where household_id=h
      ),'[]'::jsonb),

      'fondoCasa',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'amount',amount,'date',occurred_on,'partner',partner) order by occurred_on)
        from public.bil_v59_goal_contributions where household_id=h and goal_key='casa'
      ),'[]'::jsonb),
      'fondoViaggi',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'amount',amount,'date',occurred_on,'partner',partner) order by occurred_on)
        from public.bil_v59_goal_contributions where household_id=h and goal_key='viaggi'
      ),'[]'::jsonb),

      'investimenti',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'partner',me,'isin',isin,'shares',shares,'buyPrice',buy_price,'date',bought_on) order by bought_on)
        from public.bil_v59_investment_lots where household_id=h and owner_id=auth.uid()
      ),'[]'::jsonb),
      'investmentValuations',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'partner',me,'isin',isin,'date',valued_on,'totalValue',total_value,'price',price,'shares',shares) order by valued_on)
        from public.bil_v59_investment_valuations where household_id=h and owner_id=auth.uid()
      ),'[]'::jsonb),
      'contiDeposito',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'partner',me,'name',name,'bank',bank,'amount',amount,'rate',rate,'date',opened_on,'maturity',maturity))
        from public.bil_v59_deposit_accounts where household_id=h and owner_id=auth.uid()
      ),'[]'::jsonb),
      'accounts',coalesce((
        select jsonb_agg(payload || jsonb_build_object('id',id,'owner',coalesce(owner_label,case when owner_id is null then 'Comune' else me end),'name',name,'type',account_type,'balance',balance))
        from public.bil_v59_accounts where household_id=h and (owner_id=auth.uid() or owner_id is null)
      ),'[]'::jsonb),

      'sharedExpenses',coalesce((
        select jsonb_agg(payload) from public.bil_v59_shared_items where household_id=h and bucket='sharedExpenses'
      ),'[]'::jsonb),
      'settlements',coalesce((
        select jsonb_agg(payload) from public.bil_v59_shared_items where household_id=h and bucket='settlements'
      ),'[]'::jsonb),

      'isinPrices',coalesce((
        select jsonb_object_agg(isin,price) from public.bil_v59_market_quotes where household_id=h
      ),'{}'::jsonb),
      'etfQuotes',coalesce((
        select jsonb_object_agg(isin,payload || jsonb_build_object('price',price)) from public.bil_v59_market_quotes where household_id=h
      ),'{}'::jsonb),

      'singoliViaggi','[]'::jsonb,
      'auditLog','[]'::jsonb,
      'deletedItems','[]'::jsonb,
      'portfolioSnapshots',coalesce((
        select jsonb_agg(jsonb_build_object(
          'id','month-'||s.snapshot_date::text,'date',s.snapshot_date,
          'owner',me,'value',s.value,'capturedAt',s.captured_at,'components',s.components
        ) order by s.snapshot_date)
        from public.bil_monthly_personal_snapshots s
        where s.household_id=h and s.user_id=auth.uid()
      ),'[]'::jsonb),
      'reconstructedPortfolioSnapshots',coalesce((
        select jsonb_agg(jsonb_build_object(
          'date',s.snapshot_date,'owner',me,'value',s.value,'quoteDate',s.quote_date
        ) order by s.snapshot_date)
        from public.bil_reconstructed_wealth s
        where s.household_id=h and s.user_id=auth.uid()
      ),'[]'::jsonb),
      'meta',jsonb_build_object('schemaVersion',9,'privacy','RLS')
    );

  return jsonb_build_object('version',v,'profile',me,'state',result);
end $function$;
