-- ============================================================================
--  LOT 7 — Historique des diffusions e-mail (Super-Admin). Idempotent.
-- ============================================================================
create table if not exists diffusions (
  id bigserial primary key,
  sujet text not null, message text not null, cible text not null default 'ACTIVES',
  nb_destinataires integer not null default 0, nb_envoyes integer not null default 0, nb_echecs integer not null default 0,
  par text, created_at timestamptz not null default now()
);
alter table diffusions enable row level security;   -- aucune politique : accès via la fonction ci-dessous et le service_role uniquement

create or replace function admin_lister_diffusions() returns setof diffusions
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_super_admin('SUPPORT') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  return query select * from diffusions order by created_at desc limit 100;
end $$;
grant execute on function admin_lister_diffusions() to authenticated;
