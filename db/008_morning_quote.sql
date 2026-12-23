-- =============================================================================
-- 008_morning_quote.sql
--
-- A good-morning notification with a motivating quote, for people who want it.
--   * Each admin / super admin switches it on for themselves and picks the time
--     (07:30 by default, in the shop's timezone). Off until switched on.
--   * One quote a day, the same for everyone, in order; it starts again at the end.
--   * Mostly Thirukkural (Tamil verse + a simple English meaning written for this
--     app), plus classic thoughts retold in simple words.
--   * Sent by the same Edge Function and 5-minute job as the restock reminders.
--
-- Adds two tables and functions only. One transaction. Requires 006.
-- =============================================================================

begin;

set local lock_timeout = '10s';

do $$
begin
  if to_regclass('public.push_subscriptions') is null then
    raise exception 'Run 006_restock_reminders_push.sql first. Nothing was changed.';
  end if;
  if to_regclass('public.morning_quotes') is not null then
    raise exception 'Migration 008 has already been applied. Nothing was changed.';
  end if;
end $$;

create table public.morning_quotes (
  id      integer primary key,          -- 1, 2, 3 ... without gaps: the daily order
  verse   text,                         -- original verse, if there is one
  meaning text not null,
  source  text not null
);

create table public.morning_settings (
  user_id     uuid primary key,
  shop_id     uuid not null references public.shops(id),
  is_enabled  boolean not null default false,
  send_time   time not null default '07:30',
  last_sent   date,
  foreign key (user_id, shop_id) references public.users(id, shop_id) on delete cascade
);
create index morning_settings_shop_idx on public.morning_settings(shop_id);

alter table public.morning_quotes   enable row level security;
alter table public.morning_settings enable row level security;
revoke all on public.morning_quotes   from anon, authenticated;
revoke all on public.morning_settings from anon, authenticated;

insert into public.morning_quotes (id, verse, meaning, source) values
  (1, 'மகன்தந்தைக்கு ஆற்றும் உதவி இவன்தந்தை' || E'\n' || 'என்நோற்றான் கொல்எனும் சொல்.', 'The best gift a son gives his father: making the world ask, “What did he do to deserve such a child?” Walk into today proud.', 'திருக்குறள் 70'),
  (2, 'வெள்ளத் தனைய மலர்நீட்டம் மாந்தர்தம்' || E'\n' || 'உள்ளத் தனையது உயர்வு.', 'A lotus rises as high as the water. A person rises as high as their spirit. Lift your spirit today.', 'திருக்குறள் 595'),
  (3, 'முயற்சி திருவினை ஆக்கும் முயற்றின்மை' || E'\n' || 'இன்மை புகுத்தி விடும்.', 'Effort brings fortune. Keep moving and good things will find you.', 'திருக்குறள் 616'),
  (4, null, 'When something blocks your way, it can become the way. Use today''s obstacle as your next step.', 'Marcus Aurelius, Meditations 5.20 · in simple words'),
  (5, 'தெய்வத்தான் ஆகா தெனினும் முயற்சிதன்' || E'\n' || 'மெய்வருத்தக் கூலி தரும்.', 'Even where luck does not help, hard work always pays its wages. Give today your best.', 'திருக்குறள் 619'),
  (6, 'ஊழையும் உப்பக்கம் காண்பர் உலைவின்றித்' || E'\n' || 'தாழாது உஞற்று பவர்.', 'Those who keep going without tiring can overtake even fate.', 'திருக்குறள் 620'),
  (7, 'இடுக்கண் வருங்கால் நகுக அதனை' || E'\n' || 'அடுத்தூர்வது அஃதொப்ப தில்.', 'When trouble comes, smile. Nothing defeats trouble like a cheerful heart.', 'திருக்குறள் 621'),
  (8, null, 'Give your full heart to the work. Let go of worry about the result.', 'Bhagavad Gita 2.47 · in simple words'),
  (9, 'எண்ணிய எண்ணியாங்கு எய்துவர் எண்ணியார்' || E'\n' || 'திண்ணியர் ஆகப் பெறின்.', 'People get exactly what they aim for, when their will is firm. Hold on to your goal.', 'திருக்குறள் 666'),
  (10, 'உள்ளுவ தெல்லாம் உயர்வுள்ளல் மற்றது' || E'\n' || 'தள்ளினுந் தள்ளாமை நீர்த்து.', 'Let every thought be a high one. Even if it does not come true, thinking big makes you bigger.', 'திருக்குறள் 596'),
  (11, 'அருமை உடைத்தென்று அசாவாமை வேண்டும்' || E'\n' || 'பெருமை முயற்சி தரும்.', 'Never say “this is too hard.” Effort itself will give you the greatness you need.', 'திருக்குறள் 611'),
  (12, null, 'A journey of a thousand miles begins under your own feet. Take the first step now.', 'Tao Te Ching 64 · in simple words'),
  (13, 'ஆக்கம் அதர்வினாய்ச் செல்லும் அசைவிலா' || E'\n' || 'ஊக்க முடையா னுழை.', 'Success asks for the address of the person who never loses energy, and walks to their door.', 'திருக்குறள் 594'),
  (14, 'இடும்பைக்கு இடும்பை படுப்பர் இடும்பைக்கு' || E'\n' || 'இடும்பை படாஅ தவர்.', 'Those who refuse to be troubled by trouble give trouble a hard time.', 'திருக்குறள் 623'),
  (15, 'ஞாலம் கருதினுங் கைகூடுங் காலம்' || E'\n' || 'கருதி இடத்தாற் செயின்.', 'Choose the right time and the right place, and even the whole world is within reach.', 'திருக்குறள் 484'),
  (16, null, 'Lift yourself up by your own strength. You can be your own best friend.', 'Bhagavad Gita 6.5 · in simple words'),
  (17, 'கான முயலெய்த அம்பினில் யானை' || E'\n' || 'பிழைத்தவேல் ஏந்தல் இனிது.', 'Better to aim at an elephant and miss than to hit a rabbit. Aim big today.', 'திருக்குறள் 772'),
  (18, 'அடுக்கி வரினும் அழிவிலான் உற்ற' || E'\n' || 'இடுக்கண் இடுக்கட் படும்.', 'Troubles may come one after another. For a person who never gives up, trouble itself gets into trouble.', 'திருக்குறள் 625'),
  (19, 'வினைத்திட்பம் என்பது ஒருவன் மனத்திட்பம்' || E'\n' || 'மற்றைய எல்லாம் பிற.', 'Strength in action is really strength of mind. Everything else comes after.', 'திருக்குறள் 661'),
  (20, null, 'Drop by drop, the water pot fills. Small good efforts every day become something great.', 'Buddha, Dhammapada 122 · in simple words'),
  (21, 'வாணிகம் செய்வார்க்கு வாணிகம் பேணிப்' || E'\n' || 'பிறவும் தமபோல் செயின்.', 'Good business means caring for the customer''s interest as if it were your own. That is how trust grows.', 'திருக்குறள் 120'),
  (22, 'துன்பம் உறவரினும் செய்க துணிவாற்றி' || E'\n' || 'இன்பம் பயக்கும் வினை.', 'Even if it is hard at first, do it with courage. Work like this ends in joy.', 'திருக்குறள் 669'),
  (23, 'ஆக்கம் இழந்தேமென்று அல்லாவார் ஊக்கம்' || E'\n' || 'ஒருவந்தம் கைத்துடை யார்.', 'People with real drive never cry “I have lost everything.” Their energy is their wealth.', 'திருக்குறள் 593'),
  (24, null, 'At dawn, remember: I am rising to do the work I was made for.', 'Marcus Aurelius, Meditations 5.1 · in simple words'),
  (25, 'உள்ளம் உடைமை உடைமை பொருளுடைமை' || E'\n' || 'நில்லாது நீங்கி விடும்.', 'A strong spirit is the one possession that truly stays. Money comes and goes.', 'திருக்குறள் 592'),
  (26, 'வெள்ளத் தனைய இடும்பை அறிவுடையான்' || E'\n' || 'உள்ளத்தின் உள்ளக் கெடும்.', 'Trouble may rise like a flood. One brave thought in a wise mind makes it disappear.', 'திருக்குறள் 622'),
  (27, 'எண்ணித் துணிக கருமம் துணிந்தபின்' || E'\n' || 'எண்ணுவம் என்பது இழுக்கு.', 'Think well, then act. Once you have begun, go forward without doubt.', 'திருக்குறள் 467'),
  (28, null, 'Conquering others takes strength. Conquering yourself is true power.', 'Tao Te Ching 33 · in simple words'),
  (29, 'கலங்காது கண்ட வினைக்கண் துளங்காது' || E'\n' || 'தூக்கங் கடிந்து செயல்.', 'See clearly what must be done. Then do it without shaking and without delay.', 'திருக்குறள் 668'),
  (30, 'உருவுகண்டு எள்ளாமை வேண்டும் உருள்பெருந்தேர்க்கு' || E'\n' || 'அச்சாணி அன்னார் உடைத்து.', 'Never judge by size. A small pin holds the wheel of a great chariot. Your small efforts move big things.', 'திருக்குறள் 667'),
  (31, 'சிதைவிடத்து ஒல்கார் உரவோர் புதையம்பிற்' || E'\n' || 'பட்டுப்பா டூன்றுங் களிறு.', 'An elephant stands firm even when arrows strike it. Strong people do not bend when things go wrong.', 'திருக்குறள் 597'),
  (32, null, 'Some things are in our hands, some are not. Put your energy into what is yours to do.', 'Epictetus, Enchiridion 1 · in simple words'),
  (33, 'தொட்டனைத் தூறும் மணற்கேணி மாந்தர்க்குக்' || E'\n' || 'கற்றனைத் தூறும் அறிவு.', 'The deeper you dig in sand, the more water flows. The more you learn, the wiser you become.', 'திருக்குறள் 396'),
  (34, 'மடுத்தவா யெல்லாம் பகடன்னான் உற்ற' || E'\n' || 'இடுக்கண் இடர்ப்பாடு உடைத்து.', 'Like the bull that pulls the cart through every rough patch, keep pulling. The difficulty will give up first.', 'திருக்குறள் 624'),
  (35, 'வையத்துள் வாழ்வாங்கு வாழ்பவன் வான்உறையும்' || E'\n' || 'தெய்வத்துள் வைக்கப் படும்.', 'Live well in this world, and you will be honoured like those in heaven.', 'திருக்குறள் 50'),
  (36, null, 'Life is long enough for great things, when we use our time well. Use today well.', 'Seneca, On the Shortness of Life 1 · in simple words'),
  (37, 'சொல்லுதல் யார்க்கும் எளிய அரியவாம்' || E'\n' || 'சொல்லிய வண்ணம் செயல்.', 'Saying is easy for everyone. Doing what you said is rare. Be the rare one today.', 'திருக்குறள் 664'),
  (38, 'இன்பம் விழையான் வினைவிழைவான் தன்கேளிர்' || E'\n' || 'துன்பம் துடைத்தூன்றும் தூண்.', 'One who loves the work more than comfort becomes a pillar that holds up the whole family.', 'திருக்குறள் 615'),
  (39, 'இனிய உளவாக இன்னாத கூறல்' || E'\n' || 'கனிஇருப்பக் காய்கவர்ந் தற்று.', 'Kind words are like ripe fruit. Why pick the sour ones? Make someone smile this morning.', 'திருக்குறள் 100'),
  (40, null, 'Win over anger with calmness. Win over a hard day with goodness.', 'Buddha, Dhammapada 223 · in simple words'),
  (41, 'காலத்தி னாற்செய்த நன்றி சிறிதெனினும்' || E'\n' || 'ஞாலத்தின் மாணப் பெரிது.', 'A small help at the right time is greater than the world. Be that help for someone today.', 'திருக்குறள் 102'),
  (42, 'சுழன்றும்ஏர்ப் பின்னது உலகம் அதனால்' || E'\n' || 'உழந்தும் உழவே தலை.', 'The whole world turns behind those who work the land and feed it. Your honest work feeds families too.', 'திருக்குறள் 1031'),
  (43, null, 'Every town is our town. Everyone is our own.', 'கணியன் பூங்குன்றனார், புறநானூறு 192 · யாதும் ஊரே யாவரும் கேளிர்'),
  (44, 'கேடில் விழுச்செல்வம் கல்வி யொருவற்கு' || E'\n' || 'மாடல்ல மற்றை யவை.', 'Learning is the wealth no one can take away. Learn one new thing today.', 'திருக்குறள் 400'),
  (45, 'ஆள்வினையும் ஆன்ற அறிவும் எனஇரண்டின்' || E'\n' || 'நீள்வினையால் நீளும் குடி.', 'Steady effort and good knowledge: with these two working without a break, a family rises.', 'திருக்குறள் 1022');

create function public._quote_of(p_day date)
returns jsonb language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('verse', q.verse, 'meaning', q.meaning, 'source', q.source)
  from morning_quotes q
  where q.id = 1 + mod(mod(p_day - date '2026-12-24', (select count(*)::int from morning_quotes))
                       + (select count(*)::int from morning_quotes), (select count(*)::int from morning_quotes))
$$;

create function public.get_morning(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare me record; s record; v_day date;
begin
  select * into me from _auth(p_token, array['admin','super_admin']);
  v_day := (now() at time zone _shop_tz(me.shop_id))::date;
  select * into s from morning_settings where user_id = me.user_id;
  return jsonb_build_object('name', me.user_name, 'day', v_day,
    'enabled', coalesce(s.is_enabled, false),
    'time', to_char(coalesce(s.send_time, time '07:30'), 'HH24:MI'),
    'quote', _quote_of(v_day));
end;
$$;

create function public.set_morning(p_token uuid, p_time time, p_enabled boolean)
returns void language plpgsql security definer set search_path = public
as $$
declare me record;
begin
  select * into me from _auth(p_token, array['admin','super_admin']);
  if p_time is null or p_enabled is null then raise exception 'Choose a time'; end if;
  insert into morning_settings (user_id, shop_id, is_enabled, send_time)
  values (me.user_id, me.shop_id, p_enabled, date_trunc('minute', p_time))
  on conflict (user_id) do update set is_enabled = excluded.is_enabled, send_time = excluded.send_time;
end;
$$;

-- For the sender: claims everyone whose morning message is due (once a day, up to
-- 2 hours after the set time) and who has at least one phone registered.
create function public.claim_morning_quotes()
returns table(user_name text, quote jsonb, subscriptions jsonb)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
begin
  return query
  with due as (
    select ms.user_id, u.name, (now() at time zone sh.timezone)::date as day
    from morning_settings ms
    join users u  on u.id = ms.user_id and u.is_active and u.role in ('admin','super_admin')
    join shops sh on sh.id = ms.shop_id and sh.is_active and sh.code <> 'demo'
    where ms.is_enabled
      and (now() at time zone sh.timezone) >= (now() at time zone sh.timezone)::date + ms.send_time
      and (now() at time zone sh.timezone) <  (now() at time zone sh.timezone)::date + ms.send_time + interval '2 hours'
      and exists (select 1 from push_subscriptions p where p.user_id = ms.user_id)
  ), claimed as (
    update morning_settings ms set last_sent = due.day
    from due where ms.user_id = due.user_id and ms.last_sent is distinct from due.day
    returning due.user_id, due.name, due.day
  )
  select c.name, _quote_of(c.day),
         (select jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'auth', p.auth))
          from push_subscriptions p where p.user_id = c.user_id)
  from claimed c;
end;
$$;

revoke all on function public._quote_of(date)        from public, anon, authenticated;
revoke all on function public.claim_morning_quotes() from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.claim_morning_quotes() to service_role;
  end if;
end $$;

commit;
