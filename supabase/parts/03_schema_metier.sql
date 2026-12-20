-- ---------------------------------------------------------------------
-- 13. CALCUL DES PRIX — unique source de vérité (jamais côté navigateur)
-- ---------------------------------------------------------------------
create or replace function calculer_commande(
  p_cycles cycle_code[], p_periode periode_facturation,
  p_promo text default null, p_tenant uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_cycles cycle_code[];
  v_mois   integer;
  v_brut   numeric := 0;
  v_lignes jsonb := '[]'::jsonb;
  v_codes  text[] := '{}';
  v_tarif  tarifs_cycles;
  v_prix   numeric;
  v_c      cycle_code;
  v_promo  codes_promo;
  v_remise numeric := 0;
  v_montant numeric;
  v_devise char(3);
begin
  select array(select distinct c from unnest(coalesce(p_cycles, '{}')) c order by c) into v_cycles;
  if cardinality(v_cycles) = 0 then raise exception 'AUCUN_CYCLE: sélectionnez au moins un cycle'; end if;
  v_mois := case p_periode when 'MENSUEL' then 1 when 'TRIMESTRIEL' then 3 else 12 end;
  select devise_facturation into v_devise from saas_settings where id = 1;

  -- 1) Un pack correspond-il EXACTEMENT à la sélection ? (ex. Complexe = Fondamental + Lycée)
  select * into v_tarif from tarifs_cycles
   where est_actif and commandable and cardinality(cycles_inclus) > 1
     and cycles_inclus @> v_cycles and v_cycles @> cycles_inclus
   order by ordre limit 1;

  if found then
    v_prix := case p_periode when 'MENSUEL' then v_tarif.prix_mensuel
                             when 'TRIMESTRIEL' then v_tarif.prix_trimestriel else v_tarif.prix_annuel end;
    if v_prix <= 0 then raise exception 'TARIF_NON_CONFIGURE: % (%)', v_tarif.code, p_periode; end if;
    v_brut := v_prix; v_codes := array[v_tarif.code];
    v_lignes := jsonb_build_array(jsonb_build_object('code', v_tarif.code, 'libelle', v_tarif.libelle, 'prix', v_prix));
  else
    -- 2) Sinon : somme des tarifs de chaque cycle seul
    foreach v_c in array v_cycles loop
      select * into v_tarif from tarifs_cycles
       where est_actif and commandable and cycles_inclus = array[v_c]::cycle_code[] limit 1;
      if not found then raise exception 'CYCLE_NON_COMMANDABLE: % n''est pas encore disponible', v_c; end if;
      v_prix := case p_periode when 'MENSUEL' then v_tarif.prix_mensuel
                               when 'TRIMESTRIEL' then v_tarif.prix_trimestriel else v_tarif.prix_annuel end;
      if v_prix <= 0 then raise exception 'TARIF_NON_CONFIGURE: % (%)', v_tarif.code, p_periode; end if;
      v_brut := v_brut + v_prix; v_codes := v_codes || v_tarif.code;
      v_lignes := v_lignes || jsonb_build_object('code', v_tarif.code, 'libelle', v_tarif.libelle, 'prix', v_prix);
    end loop;
  end if;

  -- 3) Code promo
  if p_promo is not null and trim(p_promo) <> '' then
    select * into v_promo from codes_promo where code = upper(trim(p_promo)) and est_actif;
    if not found
       or (v_promo.debut is not null and v_promo.debut > now())
       or (v_promo.fin   is not null and v_promo.fin   < now())
       or (v_promo.max_utilisations is not null and v_promo.nb_utilisations >= v_promo.max_utilisations) then
      raise exception 'PROMO_INVALIDE: code inconnu, expiré ou épuisé';
    end if;
    if v_promo.cycles_applicables is not null and not (v_promo.cycles_applicables && v_cycles) then
      raise exception 'PROMO_NON_APPLICABLE: ce code ne concerne pas les cycles choisis';
    end if;
    if v_promo.periodes_applicables is not null and not (p_periode = any (v_promo.periodes_applicables)) then
      raise exception 'PROMO_NON_APPLICABLE: ce code ne concerne pas cette durée';
    end if;
    if p_tenant is not null then
      if v_promo.premier_achat_seulement
         and exists (select 1 from abonnements where tenant_id = p_tenant and statut = 'PAYE') then
        raise exception 'PROMO_NON_ELIGIBLE: réservé au premier achat';
      end if;
      if v_promo.une_fois_par_ecole
         and exists (select 1 from abonnements where tenant_id = p_tenant and statut = 'PAYE' and promo_code = v_promo.code) then
        raise exception 'PROMO_NON_ELIGIBLE: code déjà utilisé par cette école';
      end if;
    end if;
    v_remise := case v_promo.type when 'POURCENTAGE' then round(v_brut * v_promo.valeur / 100)
                                  else least(round(v_promo.valeur), v_brut) end;
  end if;

  v_montant := v_brut - v_remise;
  if v_montant < 100 then
    raise exception 'MONTANT_TROP_FAIBLE: le montant à payer doit être d''au moins 100 %', v_devise;
  end if;

  return jsonb_build_object(
    'cycles', to_jsonb(v_cycles), 'tarif_codes', to_jsonb(v_codes), 'lignes', v_lignes,
    'periode', p_periode, 'mois', v_mois, 'montant_brut', v_brut, 'remise', v_remise,
    'montant', v_montant, 'devise', v_devise, 'promo_code', upper(nullif(trim(coalesce(p_promo, '')), ''))
  );
end $$;

-- ---------------------------------------------------------------------
-- 14. STATUT D'UNE ÉCOLE — recalcul à partir des échéances
-- ---------------------------------------------------------------------
create or replace function recalculer_statut(p_tenant uuid) returns statut_tenant
language plpgsql security definer set search_path = public as $$
declare t tenants; v_grace integer; v_valide boolean; v_nouveau statut_tenant;
begin
  select * into t from tenants where id = p_tenant for update;
  if not found then return null; end if;
  if t.statut = 'archive' or t.suspendu_par_admin then return t.statut; end if;

  select delai_grace_jours into v_grace from saas_settings where id = 1;
  select exists (select 1 from tenant_cycles c
                  where c.tenant_id = p_tenant and c.est_actif
                    and c.expire_le + make_interval(days => v_grace) > now()) into v_valide;

  if not v_valide then
    v_nouveau := 'suspendu';
  elsif not exists (select 1 from abonnements where tenant_id = p_tenant and statut = 'PAYE')
        and t.essai_fin is not null and t.essai_fin > now() and t.essai_consomme then
    v_nouveau := 'essai';
  else
    v_nouveau := 'actif';
  end if;

  if v_nouveau <> t.statut then
    update tenants
       set statut = v_nouveau,
           motif_suspension = case when v_nouveau = 'suspendu' then 'ABONNEMENT_EXPIRE' else null end
     where id = p_tenant;
  end if;
  return v_nouveau;
end $$;

-- ---------------------------------------------------------------------
-- 15. INSCRIPTION D'UNE ÉCOLE (appelée UNIQUEMENT par l'Edge Function register-school)
-- ---------------------------------------------------------------------
create or replace function register_new_school(
  p_user_id        uuid,
  p_nom_ecole      text,
  p_pays           char(2),
  p_ville          text,
  p_adresse        text,
  p_telephone      text,          -- format international, ex. +22370000000
  p_email_contact  text,
  p_devise         char(3),
  p_nom_complet    text,          -- nom du directeur
  p_cycles         cycle_code[],
  p_mode           text,          -- 'ESSAI' ou 'PAYANT'
  p_langue         text default 'fr',
  p_fuseau         text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s            saas_settings;
  v_pays       pays_devises;
  v_cycles     cycle_code[];
  v_c          cycle_code;
  v_tel        text := normaliser_telephone(p_telephone);
  v_mail       text := normaliser_email(p_email_contact);
  v_tenant     uuid := gen_random_uuid();
  v_essai_ok   boolean := false;
  v_motif      text := null;
  v_fin        timestamptz;
begin
  select * into s from saas_settings where id = 1;
  if not s.inscription_ouverte then raise exception 'INSCRIPTIONS_FERMEES: les inscriptions sont temporairement fermées'; end if;
  if p_mode not in ('ESSAI', 'PAYANT') then raise exception 'MODE_INVALIDE'; end if;

  -- Validations de forme (le serveur ne fait jamais confiance au formulaire)
  if char_length(trim(coalesce(p_nom_ecole, ''))) < 2 then raise exception 'NOM_ECOLE_INVALIDE'; end if;
  if char_length(trim(coalesce(p_nom_complet, ''))) < 2 then raise exception 'NOM_DIRECTEUR_INVALIDE'; end if;
  if p_email_contact !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then raise exception 'EMAIL_INVALIDE'; end if;
  if char_length(v_tel) not between 8 and 15 then raise exception 'TELEPHONE_INVALIDE: format international attendu'; end if;
  select * into v_pays from pays_devises where code_pays = upper(p_pays) and est_actif;
  if not found then raise exception 'PAYS_INVALIDE'; end if;
  perform 1 from devises where code = upper(p_devise) and est_actif;
  if not found then raise exception 'DEVISE_INVALIDE'; end if;
  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'UTILISATEUR_INTROUVABLE'; end if;
  if exists (select 1 from profiles where id = p_user_id) then raise exception 'UTILISATEUR_DEJA_RATTACHE'; end if;

  -- Cycles demandés : chacun doit être commandable (PRO / UNIV = bientôt disponibles)
  select array(select distinct c from unnest(coalesce(p_cycles, '{}')) c order by c) into v_cycles;
  if cardinality(v_cycles) = 0 then raise exception 'AUCUN_CYCLE'; end if;
  foreach v_c in array v_cycles loop
    if not exists (select 1 from tarifs_cycles
                    where est_actif and commandable and cycles_inclus = array[v_c]::cycle_code[]) then
      raise exception 'CYCLE_NON_COMMANDABLE: %', v_c;
    end if;
  end loop;

  -- ANTI-ABUS DE L'ESSAI GRATUIT : téléphone ET e-mail normalisés ne doivent jamais avoir servi
  if p_mode = 'ESSAI' then
    if not s.essai_actif then
      v_motif := 'ESSAI_DESACTIVE';
    elsif exists (select 1 from tenants where telephone_norm = v_tel or email_norm = v_mail) then
      v_motif := 'ECOLE_DEJA_INSCRITE';
    else
      begin
        insert into essais_utilises(type, valeur_norm, tenant_id) values ('TEL', v_tel, v_tenant);
        insert into essais_utilises(type, valeur_norm, tenant_id) values ('EMAIL', v_mail, v_tenant);
        v_essai_ok := true;
      exception when unique_violation then
        v_motif := 'ESSAI_DEJA_UTILISE';
        -- le sous-bloc est annulé : aucune trace partielle dans essais_utilises
      end;
    end if;
  end if;

  if v_essai_ok then
    v_fin := now() + make_interval(days => s.essai_duree_jours);
    insert into tenants(id, nom_ecole, pays, ville, adresse, telephone, email_contact, devise_affichage,
                        langue, fuseau, statut, essai_debut, essai_fin, essai_consomme, created_by)
    values (v_tenant, trim(p_nom_ecole), upper(p_pays), nullif(trim(p_ville), ''), nullif(trim(p_adresse), ''),
            trim(p_telephone), trim(p_email_contact), upper(p_devise), coalesce(p_langue, 'fr'),
            coalesce(p_fuseau, v_pays.fuseau), 'essai', now(), v_fin, true, p_user_id);
    foreach v_c in array v_cycles loop
      insert into tenant_cycles(tenant_id, cycle, est_actif, expire_le) values (v_tenant, v_c, true, v_fin);
    end loop;
  else
    -- Commande payante : école créée mais verrouillée jusqu'au paiement (webhook FedaPay)
    insert into tenants(id, nom_ecole, pays, ville, adresse, telephone, email_contact, devise_affichage,
                        langue, fuseau, statut, motif_suspension, created_by)
    values (v_tenant, trim(p_nom_ecole), upper(p_pays), nullif(trim(p_ville), ''), nullif(trim(p_adresse), ''),
            trim(p_telephone), trim(p_email_contact), upper(p_devise), coalesce(p_langue, 'fr'),
            coalesce(p_fuseau, v_pays.fuseau), 'suspendu', 'EN_ATTENTE_PAIEMENT', p_user_id);
    foreach v_c in array v_cycles loop
      insert into tenant_cycles(tenant_id, cycle, est_actif, expire_le) values (v_tenant, v_c, false, now());
    end loop;
  end if;

  insert into profiles(id, tenant_id, nom_complet, telephone, role, est_actif)
  values (p_user_id, v_tenant, trim(p_nom_complet), trim(p_telephone), 'DIRECTEUR', true);

  insert into notifications_logs(tenant_id, type, destinataire, canal)
  values (v_tenant, 'BIENVENUE', trim(p_email_contact), 'EMAIL');

  perform log_audit(v_tenant, 'ECOLE_INSCRITE', 'tenants', v_tenant::text,
    jsonb_build_object('mode', p_mode, 'essai_accorde', v_essai_ok, 'motif_refus_essai', v_motif,
                       'cycles', to_jsonb(v_cycles), 'pays', upper(p_pays)), 'SYSTEME');

  return jsonb_build_object(
    'tenant_id', v_tenant,
    'statut', case when v_essai_ok then 'essai' else 'suspendu' end,
    'essai_fin', v_fin,
    'paiement_requis', not v_essai_ok,
    'cycles', to_jsonb(v_cycles),
    'motif_refus_essai', v_motif
  );
end $$;

-- ---------------------------------------------------------------------
-- 16. PAIEMENTS : validation (webhook) — idempotente
-- ---------------------------------------------------------------------
create or replace function valider_paiement(p_abonnement uuid, p_transaction_id text, p_payload jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare a abonnements; v_c cycle_code; v_base timestamptz; v_fin_max timestamptz := null; v_new timestamptz; v_statut statut_tenant;
begin
  select * into a from abonnements where id = p_abonnement for update;
  if not found then raise exception 'ABONNEMENT_INTROUVABLE'; end if;
  if a.statut = 'PAYE' then
    return jsonb_build_object('deja_traite', true, 'fin_periode', a.fin_periode);   -- webhook rejoué : sans effet
  end if;
  if a.tenant_id is null then raise exception 'ECOLE_SUPPRIMEE'; end if;
  if not exists (select 1 from tenants where id = a.tenant_id) then raise exception 'ECOLE_INTROUVABLE'; end if;

  foreach v_c in array a.cycles loop
    select greatest(now(), case when est_actif then expire_le else now() end) into v_base
      from tenant_cycles where tenant_id = a.tenant_id and cycle = v_c;
    if not found then v_base := now(); end if;
    v_new := v_base + make_interval(months => a.mois);
    insert into tenant_cycles(tenant_id, cycle, est_actif, expire_le)
    values (a.tenant_id, v_c, true, v_new)
    on conflict (tenant_id, cycle) do update set est_actif = true, expire_le = excluded.expire_le;
    v_fin_max := greatest(coalesce(v_fin_max, v_new), v_new);
  end loop;

  update abonnements
     set statut = 'PAYE', paye_le = now(), fedapay_transaction_id = coalesce(p_transaction_id, fedapay_transaction_id),
         payload_webhook = p_payload, debut_periode = now(), fin_periode = v_fin_max
   where id = a.id;

  if a.promo_code is not null then
    update codes_promo set nb_utilisations = nb_utilisations + 1 where code = a.promo_code;
  end if;

  v_statut := recalculer_statut(a.tenant_id);

  insert into notifications_logs(tenant_id, type, destinataire, canal, echeance)
  select a.tenant_id, 'PAIEMENT_RECU', email_contact, 'EMAIL', current_date from tenants where id = a.tenant_id
  on conflict do nothing;

  perform log_audit(a.tenant_id, 'PAIEMENT_VALIDE', 'abonnements', a.id::text,
    jsonb_build_object('montant', a.montant, 'source', a.source, 'cycles', to_jsonb(a.cycles),
                       'fin_periode', v_fin_max, 'statut_ecole', v_statut), 'WEBHOOK');
  return jsonb_build_object('deja_traite', false, 'fin_periode', v_fin_max, 'statut_ecole', v_statut);
end $$;

create or replace function echouer_paiement(p_abonnement uuid, p_statut statut_paiement, p_payload jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_statut not in ('ECHOUE', 'ANNULE', 'REMBOURSE') then raise exception 'STATUT_INVALIDE'; end if;
  update abonnements set statut = p_statut, payload_webhook = p_payload
   where id = p_abonnement and statut = 'EN_ATTENTE';
  perform log_audit((select tenant_id from abonnements where id = p_abonnement), 'PAIEMENT_' || p_statut,
                    'abonnements', p_abonnement::text, '{}'::jsonb, 'WEBHOOK');
end $$;

-- ---------------------------------------------------------------------
-- 17. TÂCHES QUOTIDIENNES (appelées par l'Edge Function daily-cron-checks)
-- ---------------------------------------------------------------------

-- Suspend automatiquement les écoles dont plus aucun cycle n'est valide
-- et journalise l'expiration de chaque cycle (une seule fois).
create or replace function appliquer_expirations() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; v_avant statut_tenant; v_apres statut_tenant; v_susp jsonb := '[]'::jsonb; v_g integer;
begin
  select delai_grace_jours into v_g from saas_settings where id = 1;

  -- Cycles échus (journal « EXPIRATION_CYCLE »)
  insert into notifications_logs(tenant_id, cycle, type, echeance, canal, destinataire)
  select c.tenant_id, c.cycle, 'EXPIRATION_CYCLE', c.expire_le::date, 'EMAIL', t.email_contact
    from tenant_cycles c join tenants t on t.id = c.tenant_id
   where c.est_actif and c.expire_le + make_interval(days => v_g) <= now() and t.statut in ('essai', 'actif')
  on conflict do nothing;

  for r in select id, nom_ecole, email_contact, statut from tenants where statut in ('essai', 'actif') loop
    v_avant := r.statut;
    v_apres := recalculer_statut(r.id);
    if v_apres = 'suspendu' and v_avant <> 'suspendu' then
      insert into notifications_logs(tenant_id, type, echeance, canal, destinataire)
      values (r.id, 'SUSPENSION', current_date, 'EMAIL', r.email_contact) on conflict do nothing;
      perform log_audit(r.id, 'SUSPENSION_AUTO', 'tenants', r.id::text,
                        jsonb_build_object('motif', 'ABONNEMENT_EXPIRE', 'avant', v_avant), 'SYSTEME');
      v_susp := v_susp || jsonb_build_object('tenant_id', r.id, 'nom_ecole', r.nom_ecole);
    elsif v_apres <> v_avant then
      perform log_audit(r.id, 'STATUT_RECALCULE', 'tenants', r.id::text,
                        jsonb_build_object('avant', v_avant, 'apres', v_apres), 'SYSTEME');
    end if;
  end loop;
  return jsonb_build_object('suspendues', v_susp, 'nb_suspendues', jsonb_array_length(v_susp));
end $$;

-- Journalise les alertes J-7 / J-2 (seuils lus dans saas_settings). Retourne les NOUVELLES
-- alertes (dédoublonnées) afin que la fonction Edge puisse envoyer les e-mails.
create or replace function generer_alertes() returns jsonb
language plpgsql security definer set search_path = public as $$
declare s saas_settings; v_out jsonb;
begin
  select * into s from saas_settings where id = 1;
  with candidats as (
    select c.tenant_id, c.cycle, c.expire_le,
           ceil(extract(epoch from (c.expire_le - now())) / 86400)::int as jours,
           t.email_contact, t.nom_ecole
      from tenant_cycles c join tenants t on t.id = c.tenant_id
     where c.est_actif and t.statut in ('essai', 'actif')
       and c.expire_le > now() and c.expire_le <= now() + make_interval(days => s.alerte_seuil_1)
  ), choisis as (
    select *, case when jours <= s.alerte_seuil_2 then 'ALERTE_2' else 'ALERTE_1' end as type,
              case when jours <= s.alerte_seuil_2 then s.alerte_seuil_2 else s.alerte_seuil_1 end as seuil
      from candidats
  ), ins as (
    insert into notifications_logs(tenant_id, cycle, type, seuil_jours, echeance, canal, destinataire)
    select tenant_id, cycle, type, seuil, expire_le::date, 'EMAIL', email_contact from choisis
    on conflict do nothing
    returning id, tenant_id, cycle, type, seuil_jours, echeance, destinataire
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'log_id', i.id, 'tenant_id', i.tenant_id, 'nom_ecole', t.nom_ecole, 'cycle', i.cycle,
           'type', i.type, 'seuil_jours', i.seuil_jours, 'echeance', i.echeance, 'destinataire', i.destinataire)), '[]'::jsonb)
    into v_out
    from ins i join tenants t on t.id = i.tenant_id;
  return v_out;
end $$;

-- Marque le résultat d'envoi d'une notification
create or replace function marquer_notification(p_id bigint, p_statut text, p_erreur text default null) returns void
language sql security definer set search_path = public as $$
  update notifications_logs
     set statut = p_statut, erreur = p_erreur, envoye_le = case when p_statut = 'ENVOYE' then now() end
   where id = p_id;
$$;
