-- Planification quotidienne (alertes J-7 / J-2, expiration, suspension). Prérequis : extensions pg_cron + pg_net activées
-- (Database → Extensions). Remplacez <PROJET> et <CRON_SECRET> (même valeur que le secret de la fonction).
select cron.schedule('gestschool-daily-checks', '0 7 * * *', $$
  select net.http_post(
    url := 'https://<PROJET>.supabase.co/functions/v1/daily-cron-checks',
    headers := jsonb_build_object('Content-Type','application/json','x-cron-secret','<CRON_SECRET>'),
    body := '{}'::jsonb);
$$);
