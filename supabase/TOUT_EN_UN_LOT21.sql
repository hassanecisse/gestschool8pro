-- LOT 21 — Lecture groupée de collections (une requête au lieu de 5 à 40).
-- SECURITY INVOKER : les règles RLS de cycle_data s'appliquent exactement comme pour une lecture directe
-- (tenant, abonnement du cycle, droit de lecture par collection). Aucun droit nouveau n'est créé.
-- p_tenant : utile au propriétaire / support (qui n'a pas d'école propre) ; pour un utilisateur d'école, RLS le limite à son école.
create or replace function public.lire_collections(p_cycle cycle_code, p_noms text[], p_tenant uuid default null)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(jsonb_object_agg(c.collection, jsonb_build_object('payload', c.payload, 'version', c.version)), '{}'::jsonb)
  from cycle_data c
  where c.cycle = p_cycle
    and c.collection = any (p_noms[1:60])
    and c.tenant_id = coalesce(p_tenant, current_tenant_id());
$$;
revoke all on function public.lire_collections(cycle_code, text[], uuid) from public, anon;
grant execute on function public.lire_collections(cycle_code, text[], uuid) to authenticated, service_role;
