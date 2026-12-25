-- Trade "other": keep what the company typed.
alter table public.staff_requests add column if not exists trade_other text;

do $mig$
declare d text := pg_get_functiondef('public.submit_staff_request(jsonb)'::regprocedure);
begin
  if position('trade_other' in d) = 0 then
    d := replace(d, 'status, service_type)', 'status, service_type, trade_other)');
    d := replace(d, 'else ''direct'' end);', 'else ''direct'' end, case when l->>''trade'' = ''other'' then left(trim(l->>''trade_other''), 80) end);');
    execute d;
  end if;
end $mig$;

select position('trade_other' in pg_get_functiondef('public.submit_staff_request(jsonb)'::regprocedure)) > 0 as updated;
