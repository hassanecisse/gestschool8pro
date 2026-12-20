-- ============================================================================
--  LOT 7 — Cycle Technique & Professionnel (PRO) commandable, onboarding 100 % international,
--  échelle de notation (nombre / lettres), périodes (trimestres / semestres).
--  Idempotent. N'altère aucune donnée existante. Le cycle UNIV reste dans l'énumération
--  (« Bientôt disponible ») : l'architecture est prête pour une mise à jour ultérieure.
-- ============================================================================

-- 1) Réglages pédagogiques de l'école
alter table tenants
  add column if not exists echelle_type text not null default 'NOMBRE',
  add column if not exists type_periode text not null default 'TRIMESTRE';
alter table tenants drop constraint if exists tenants_echelle_type_chk;
alter table tenants add  constraint tenants_echelle_type_chk check (echelle_type in ('NOMBRE','LETTRES'));
alter table tenants drop constraint if exists tenants_type_periode_chk;
alter table tenants add  constraint tenants_type_periode_chk check (type_periode in ('TRIMESTRE','SEMESTRE'));

create or replace function reglages_pedagogiques() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('echelle_type', t.echelle_type, 'type_periode', t.type_periode)
    from tenants t where t.id = current_tenant_id();
$$;

create or replace function maj_reglages_pedagogiques(p_echelle_type text, p_type_periode text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if not tenant_access(v_t) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if p_echelle_type not in ('NOMBRE','LETTRES') or p_type_periode not in ('TRIMESTRE','SEMESTRE') then raise exception 'REGLAGE_INVALIDE'; end if;
  update tenants set echelle_type = p_echelle_type, type_periode = p_type_periode where id = v_t;
end $$;
grant execute on function reglages_pedagogiques(), maj_reglages_pedagogiques(text, text) to authenticated, service_role;

-- 2) Cycle PRO commandable + pack « 3 cycles » (les autres combinaisons = somme des cycles choisis)
update tarifs_cycles set libelle = 'Technique & Professionnel', description = 'CAP, BEP, BT, Bac Pro · théorie, TP et stages',
       prix_mensuel = 20000, prix_trimestriel = 55000, prix_annuel = 200000, max_eleves = 800, max_comptes_personnel = 10, commandable = true
 where code = 'PRO';
insert into tarifs_cycles(code, libelle, description, cycles_inclus, prix_mensuel, prix_trimestriel, prix_annuel, max_eleves, max_comptes_personnel, commandable, ordre)
values ('TRIPLE', 'Pack 3 cycles', 'Fondamental + Lycée + Technique & Professionnel', '{FONDAMENTAL,LYCEE,PRO}', 42000, 115000, 420000, null, 30, true, 35)
on conflict (code) do nothing;

-- 3) Devises et pays supplémentaires (taux INDICATIFS pour 1 FCFA, à tenir à jour)
insert into devises(code, nom, symbole, decimales, taux_pour_1_xof) values
  ('GBP','Livre sterling','£',2,0.00134),('NGN','Naira nigérian','₦',2,2.55),('GHS','Cedi ghanéen','GH₵',2,0.0265),
  ('DZD','Dinar algérien','DA',2,0.228),('TND','Dinar tunisien','DT',3,0.00528),('CDF','Franc congolais','FC',2,4.8),
  ('EGP','Livre égyptienne','E£',2,0.083),('MRU','Ouguiya mauritanien','UM',2,0.068),('GMD','Dalasi gambien','D',2,0.115),
  ('LRD','Dollar libérien','L$',2,0.31),('SLE','Leone sierra-léonais','Le',2,0.0385),('RWF','Franc rwandais','FRw',0,2.3),
  ('KES','Shilling kényan','KSh',2,0.22),('ZAR','Rand sud-africain','R',2,0.031),('MGA','Ariary malgache','Ar',0,7.7),
  ('BRL','Réal brésilien','R$',2,0.0092),('INR','Roupie indienne','₹',2,0.14),('CNY','Yuan renminbi','¥',2,0.0123),
  ('AED','Dirham des Émirats','AED',2,0.0062),('TRY','Livre turque','₺',2,0.058),('HTG','Gourde haïtienne','G',2,0.22),
  ('LBP','Livre libanaise','LL',0,152),('XPF','Franc CFP','F',0,0.182),('KMF','Franc comorien','CF',0,0.75),('DJF','Franc djiboutien','Fdj',0,0.30)
on conflict (code) do nothing;
insert into pays_devises(code_pays, nom, indicatif, devise, fuseau) values
  ('MR','Mauritanie','+222','MRU','Africa/Nouakchott'),('GM','Gambie','+220','GMD','Africa/Banjul'),('SL','Sierra Leone','+232','SLE','Africa/Freetown'),
  ('LR','Libéria','+231','LRD','Africa/Monrovia'),('GH','Ghana','+233','GHS','Africa/Accra'),('NG','Nigéria','+234','NGN','Africa/Lagos'),
  ('DZ','Algérie','+213','DZD','Africa/Algiers'),('TN','Tunisie','+216','TND','Africa/Tunis'),('EG','Égypte','+20','EGP','Africa/Cairo'),
  ('CD','RD Congo','+243','CDF','Africa/Kinshasa'),('RW','Rwanda','+250','RWF','Africa/Kigali'),('KE','Kenya','+254','KES','Africa/Nairobi'),
  ('ZA','Afrique du Sud','+27','ZAR','Africa/Johannesburg'),('MG','Madagascar','+261','MGA','Indian/Antananarivo'),('KM','Comores','+269','KMF','Indian/Comoro'),
  ('DJ','Djibouti','+253','DJF','Africa/Djibouti'),('GB','Royaume-Uni','+44','GBP','Europe/London'),('DE','Allemagne','+49','EUR','Europe/Berlin'),
  ('ES','Espagne','+34','EUR','Europe/Madrid'),('IT','Italie','+39','EUR','Europe/Rome'),('PT','Portugal','+351','EUR','Europe/Lisbon'),
  ('LU','Luxembourg','+352','EUR','Europe/Luxembourg'),('BR','Brésil','+55','BRL','America/Sao_Paulo'),('HT','Haïti','+509','HTG','America/Port-au-Prince'),
  ('IN','Inde','+91','INR','Asia/Kolkata'),('CN','Chine','+86','CNY','Asia/Shanghai'),('AE','Émirats arabes unis','+971','AED','Asia/Dubai'),
  ('TR','Turquie','+90','TRY','Europe/Istanbul'),('LB','Liban','+961','LBP','Asia/Beirut'),('NC','Nouvelle-Calédonie','+687','XPF','Pacific/Noumea'),
  ('PF','Polynésie française','+689','XPF','Pacific/Tahiti')
on conflict (code_pays) do nothing;
