-- Opt in after deploying the API. Keep the token out of cron.job and migration logs.
-- Enable Supabase Cron and pg_net, then set both Vault entries in the dashboard.
do $$
begin
    if not exists (
        select 1 from vault.decrypted_secrets
        where name = 'krikbuzz_origin' and decrypted_secret ~ '^https://[a-zA-Z0-9.-]+$'
    ) or not exists (
        select 1 from vault.decrypted_secrets
        where name = 'krikbuzz_simulator_secret' and length(decrypted_secret) between 32 and 8192
          and decrypted_secret ~ '^[A-Za-z0-9._~-]+$'
    ) then
        raise exception 'Configure the HTTPS origin and simulator secret in Vault first';
    end if;

    perform cron.schedule(
        'krikbuzz-demo',
        '* * * * *',
        $job$
        select net.http_post(
            url := (select decrypted_secret from vault.decrypted_secrets
                    where name = 'krikbuzz_origin') || '/api/internal/simulator',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
                                               where name = 'krikbuzz_simulator_secret')
            ),
            body := '{}'::jsonb,
            timeout_milliseconds := 110000
        );
        $job$
    );
end
$$;
