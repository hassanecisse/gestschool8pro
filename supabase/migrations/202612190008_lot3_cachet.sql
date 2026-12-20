-- =====================================================================
-- Lot 3 — Cachet / signature du Directeur (facultatif), imprimé en bas des bulletins, reçus et attestations
-- Stockage : bucket privé « logos-ecoles », chemin « <tenant_id>/cachet.<ext> » ; réservé au Directeur.
-- =====================================================================
alter table tenants add column if not exists cachet_path text;

create or replace function definir_cachet(p_chemin text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or current_app_role() <> 'DIRECTEUR' then raise exception 'ACCES_REFUSE: réservé au directeur' using errcode = '42501'; end if;
  if p_chemin is not null and p_chemin !~ ('^' || v_t::text || '/cachet\.(png|jpg|jpeg|webp)$') then raise exception 'CHEMIN_CACHET_INVALIDE'; end if;
  update tenants set cachet_path = p_chemin where id = v_t;
end $$;
revoke execute on function definir_cachet(text) from public, anon;
grant execute on function definir_cachet(text) to authenticated;

-- Le fichier « cachet.* » ne peut être écrit que par un directeur (le logo reste ouvert à la permission « parametres »)
do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists logos_ecriture on storage.objects;
    drop policy if exists logos_maj      on storage.objects;
    drop policy if exists logos_suppr    on storage.objects;
    create policy logos_ecriture on storage.objects for insert to authenticated
      with check (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
                  and (current_app_role() = 'DIRECTEUR' or (peut('parametres', 'update') and name !~ '/cachet\.')));
    create policy logos_maj on storage.objects for update to authenticated
      using (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
             and (current_app_role() = 'DIRECTEUR' or (peut('parametres', 'update') and name !~ '/cachet\.')));
    create policy logos_suppr on storage.objects for delete to authenticated
      using (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
             and (current_app_role() = 'DIRECTEUR' or (peut('parametres', 'update') and name !~ '/cachet\.')));
  end if;
end $$;

-- get_mon_etat : expose cachet_path (redéfinition par remplacement dans la définition courante)
do $$
declare d text;
begin
  select pg_get_functiondef('public.get_mon_etat()'::regprocedure) into d;
  if d not like '%cachet_path%' then
    d := replace(d, '''logo_path'', t.logo_path,', '''logo_path'', t.logo_path, ''cachet_path'', t.cachet_path,');
    execute d;
  end if;
end $$;
