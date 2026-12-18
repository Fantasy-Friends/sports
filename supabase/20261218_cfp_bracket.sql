-- 2026-27 College Football Playoff bracket (event_type 'bracket-cfp').
-- Belongs to the 2026 season, which already runs into Jan 2027 (NFL W18).
-- Entries lock at the first kickoff: (9) Indiana at (8) BYU, Fri Dec 18,
-- 8:00 PM ET. Results are recorded in config.results (game id -> team id) and
-- config.championship_total_points (tiebreaker), then finalize in /admin.
-- Idempotent: re-running refreshes teams/games but never touches results.

do $$
declare
  v_season_id uuid;
begin
  select season_id into v_season_id from public.seasons where year = 2026;
  if v_season_id is null then
    raise exception 'cfp bracket seed failed: 2026 season missing';
  end if;

  insert into public.events (season_id, slug, name, event_type, tier, status, starts_at, ends_at, lock_at, config)
  values (
    v_season_id,
    '2026-cfp-bracket',
    'College Football Playoff Bracket 2026–27',
    'bracket-cfp',
    1,
    'open-entry',
    '2026-12-19 01:00:00+00',
    '2027-01-26 05:00:00+00',
    '2026-12-19 01:00:00+00',
    jsonb_build_object(
      'teams', jsonb_build_array(
        jsonb_build_object('seed', 1,  'id', 'georgia',     'name', 'Georgia',     'abbr', 'UGA'),
        jsonb_build_object('seed', 2,  'id', 'utah',        'name', 'Utah',        'abbr', 'UTAH'),
        jsonb_build_object('seed', 3,  'id', 'notre-dame',  'name', 'Notre Dame',  'abbr', 'ND'),
        jsonb_build_object('seed', 4,  'id', 'wake-forest', 'name', 'Wake Forest', 'abbr', 'WAKE'),
        jsonb_build_object('seed', 5,  'id', 'texas',       'name', 'Texas',       'abbr', 'TEX'),
        jsonb_build_object('seed', 6,  'id', 'tennessee',   'name', 'Tennessee',   'abbr', 'TENN'),
        jsonb_build_object('seed', 7,  'id', 'miami',       'name', 'Miami',       'abbr', 'MIA'),
        jsonb_build_object('seed', 8,  'id', 'byu',         'name', 'BYU',         'abbr', 'BYU'),
        jsonb_build_object('seed', 9,  'id', 'indiana',     'name', 'Indiana',     'abbr', 'IND'),
        jsonb_build_object('seed', 10, 'id', 'texas-tech',  'name', 'Texas Tech',  'abbr', 'TTU'),
        jsonb_build_object('seed', 11, 'id', 'iowa',        'name', 'Iowa',        'abbr', 'IOWA'),
        jsonb_build_object('seed', 12, 'id', 'boise-state', 'name', 'Boise State', 'abbr', 'BSU')
      ),
      'games', jsonb_build_object(
        'R1-8v9',  jsonb_build_object('label', 'First Round · Provo',        'kickoff', '2026-12-19T01:00:00Z'),
        'R1-6v11', jsonb_build_object('label', 'First Round · Knoxville',    'kickoff', '2026-12-19T17:00:00Z'),
        'R1-5v12', jsonb_build_object('label', 'First Round · Austin',       'kickoff', '2026-12-19T20:30:00Z'),
        'R1-7v10', jsonb_build_object('label', 'First Round · Miami Gardens','kickoff', '2026-12-20T00:30:00Z'),
        'QF-2',    jsonb_build_object('label', 'Fiesta Bowl',                'kickoff', '2026-12-31T00:30:00Z'),
        'QF-3',    jsonb_build_object('label', 'Cotton Bowl',                'kickoff', '2027-01-01T17:00:00Z'),
        'QF-1',    jsonb_build_object('label', 'Peach Bowl',                 'kickoff', '2027-01-01T21:00:00Z'),
        'QF-4',    jsonb_build_object('label', 'Rose Bowl',                  'kickoff', '2027-01-02T01:00:00Z'),
        'SF-1',    jsonb_build_object('label', 'Semifinal · Peach v Rose winners'),
        'SF-2',    jsonb_build_object('label', 'Semifinal · Fiesta v Cotton winners'),
        'FINAL',   jsonb_build_object('label', 'National Championship · Las Vegas', 'kickoff', '2027-01-26T00:30:00Z')
      ),
      'results', '{}'::jsonb,
      'championship_total_points', null
    )
  )
  on conflict (season_id, slug) do update
    set name = excluded.name,
        event_type = excluded.event_type,
        lock_at = excluded.lock_at,
        config = excluded.config
               || jsonb_build_object(
                    'results', coalesce(public.events.config -> 'results', '{}'::jsonb),
                    'championship_total_points', public.events.config -> 'championship_total_points'
                  );
end $$;
