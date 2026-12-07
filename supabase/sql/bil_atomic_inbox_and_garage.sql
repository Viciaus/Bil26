create or replace function public.bil_confirm_inbox_expense(
    p_expected_version bigint, p_data jsonb, p_item jsonb, p_expense jsonb, p_rules jsonb
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    caller uuid := auth.uid();
    household uuid := public.bil_v59_my_household();
    inbox_key text := 'inbox-' || caller::text;
    inbox jsonb;
    item jsonb;
    updated jsonb;
    result jsonb;
begin
    if caller is null or household is null then
        raise exception 'Profilo BIL non disponibile.' using errcode = '42501';
    end if;
    if coalesce(p_item->>'id','') = '' or coalesce(p_expense->>'id','') = ''
        or p_expense->>'inboxId' is distinct from p_item->>'id'
        or jsonb_typeof(p_rules) is distinct from 'object' then
        raise exception 'Movimento Inbox non valido.' using errcode = '22023';
    end if;

    select payload into inbox
    from public.bil_v59_shared_items
    where household_id = household and bucket = 'expense-inbox'
        and id = inbox_key and owner_id = caller
    for update;
    if not found then return jsonb_build_object('inbox_changed',true); end if;

    select value into item from jsonb_array_elements(inbox->'items')
    where value->>'id' = p_item->>'id';
    if item->>'status' = 'confirmed' then
        return jsonb_build_object('already_confirmed',true);
    end if;
    if item->>'status' is distinct from 'pending' or item is distinct from p_item then
        return jsonb_build_object('inbox_changed',true);
    end if;

    result := public.bil_save_expense_change(p_expected_version,p_data,p_expense->>'id',p_expense);
    if coalesce((result->>'conflict')::boolean,false) then return result; end if;
    if result->>'version' is null then
        raise exception 'Registrazione Inbox non confermata.';
    end if;
    updated := item || jsonb_build_object('status','confirmed','confirmedAt',clock_timestamp(),'ledgerExpenseId',p_expense->>'id');
    update public.bil_v59_shared_items
    set payload = inbox || jsonb_build_object(
        'items', (select jsonb_agg(case when value->>'id' = item->>'id' then updated else value end order by ord)
                  from jsonb_array_elements(inbox->'items') with ordinality as items(value,ord)),
        'rules', coalesce(inbox->'rules','{}'::jsonb) || p_rules,
        'updatedAt', clock_timestamp())
    where household_id = household and bucket = 'expense-inbox' and id = inbox_key and owner_id = caller
    returning payload into inbox;
    if not found then raise exception 'Conferma Inbox non salvata.'; end if;
    return result || jsonb_build_object('inbox',inbox);
end;
$$;

revoke all on function public.bil_confirm_inbox_expense(bigint,jsonb,jsonb,jsonb,jsonb) from public, anon;
grant execute on function public.bil_confirm_inbox_expense(bigint,jsonb,jsonb,jsonb,jsonb) to authenticated;

create or replace function public.bil_delete_garage_entry(
    p_expected_version bigint, p_data jsonb, p_expense_id text, p_entry_id text
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
    household uuid := public.bil_v59_my_household();
    result jsonb := '{}'::jsonb;
begin
    if auth.uid() is null or household is null then
        raise exception 'Profilo BIL non disponibile.' using errcode = '42501';
    end if;
    if p_expense_id is not null then
        result := public.bil_save_expense_change(p_expected_version,p_data,p_expense_id,null);
        if coalesce((result->>'conflict')::boolean,false) then return result; end if;
        if result->>'version' is null then raise exception 'Cancellazione della spesa non confermata.'; end if;
    end if;
    if p_entry_id is not null then
        update public.bil_v59_shared_items s
        set payload = jsonb_set(s.payload,'{entries}',(
            select coalesce(jsonb_agg(value order by ord),'[]'::jsonb)
            from jsonb_array_elements(s.payload->'entries') with ordinality as entries(value,ord)
            where value->>'id' is distinct from p_entry_id
        ))
        where s.household_id = household and s.bucket = 'garage' and s.id = 'garage-v132'
            and jsonb_typeof(s.payload->'entries') = 'array'
            and s.payload->'entries' @> jsonb_build_array(jsonb_build_object('id',p_entry_id));
    end if;
    return result || jsonb_build_object('deleted',true);
end;
$$;

revoke all on function public.bil_delete_garage_entry(bigint,jsonb,text,text) from public, anon;
grant execute on function public.bil_delete_garage_entry(bigint,jsonb,text,text) to authenticated;
