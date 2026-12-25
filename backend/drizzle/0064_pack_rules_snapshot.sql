-- 5-кезең (#32.2): сатып алынған пакеттің ережелері мен шарттарының snapshot көшірмесі.
-- Мекеме кейін ұсыныстың planOnly / preorder / branches / choices / unitName т.б. өрістерін өзгертсе де,
-- бұрын сатып алынған пакет өз сәтіндегі ережесімен жұмыс істей береді.
alter table app.packs add column if not exists offer_snapshot jsonb;

update app.packs p set offer_snapshot = jsonb_build_object(
  'planOnly', coalesce((o.rules->>'planOnly')::boolean, false),
  'preorder', coalesce((o.rules->>'preorder')::boolean, true),
  'branches', case when jsonb_typeof(o.rules->'branches') = 'array' then o.rules->'branches' else null end,
  'carry', coalesce((o.rules->>'carry')::boolean, true),
  'extend', coalesce((o.rules->>'extend')::boolean, true),
  'validDays', o.valid_days,
  'unitName', o.unit_name,
  'regularUnitPrice', o.regular_unit_price,
  'choices', o.details->'choices',
  'portion', o.details->'portion',
  'prepMin', o.details->'prepMin'
) from app.offers o where o.id = p.offer_id and p.offer_snapshot is null;
