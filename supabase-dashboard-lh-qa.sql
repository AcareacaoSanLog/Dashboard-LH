begin;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","email":"torrede.controle_txf@sanlog.com","role":"authenticated"}';

select 'allowed_select' as check_name, count(*)::int as visible_rows
from public.dashboard_state
where id = 'torre-controle-txf-latest';

select 'allowed_rpc' as check_name,
       public.save_dashboard_state(
         'torre-controle-txf-latest',
         jsonb_build_object(
           'version', 4,
           'mode', 'qa',
           'importId', '9999999999999-qa',
           'importEpoch', 9999999999999,
           'savedAt', now(),
           'rows', '[]'::jsonb,
           'treatmentRegistry', jsonb_build_object(
             'QA001', jsonb_build_object(
               'tracking', 'QA001',
               'treatment', 'QA autorizado',
               'updatedAt', now()
             )
           )
         )
       ) ? 'treatmentRegistry' as ok;

rollback;

begin;

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000002","email":"sem-acesso@example.com","role":"authenticated"}';

select 'denied_select' as check_name, count(*)::int as visible_rows
from public.dashboard_state
where id = 'torre-controle-txf-latest';

rollback;
