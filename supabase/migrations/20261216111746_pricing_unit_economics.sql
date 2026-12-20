-- Pricing adjustment so every paid plan keeps a positive margin when a
-- subscriber uses their full allowance (see docs/strategy/commercial-model.md,
-- "Unit economics at the limit").
--
-- Measured basis (Cloudflare Workers AI published rates for
-- @cf/meta/llama-3.3-70b-instruct-fp8-fast, LiveKit Cloud published overage,
-- USD/ZAR 17.4):
--   tutor message  ~1 500 in / 400 out tokens   ~ R0.023
--   practice set   ~  800 in / 1 500 out tokens ~ R0.063
--   teacher draft  ~1 500 in / 1 000 out tokens ~ R0.047
--   hosted class   45 min x 30 participants     ~ R11.70
-- Practice sets and hosted video were the costs the previous limits did not
-- cover. Learner prices are unchanged; educator prices rise; hosted-class
-- allowances become fair-use caps.
--
-- Rollback: re-run the catalogue section of 20261216110745_credit_bank_access_and_pricing.sql.
-- Data only: no schema change and no row is deleted.

-- Learner limits (prices unchanged: Plus R59, Pro R119).
update public.plan_features pf set usage_limit = v.lim, bank_cap = v.cap
from (values
 ('learner_plus_monthly','ai.practice.generate',8,24),
 ('learner_plus_annual','ai.practice.generate',8,24),
 ('learner_access','ai.practice.generate',8,24),
 ('learner_pro_monthly','ai.tutor.message',100,300),
 ('learner_pro_annual','ai.tutor.message',100,300),
 ('learner_pro_monthly','ai.practice.generate',12,36),
 ('learner_pro_annual','ai.practice.generate',12,36)
) as v(plan, feature, lim, cap)
where pf.plan_code = v.plan and pf.feature_code = v.feature;

-- Hosted live classes: fair-use caps sized to the plan price.
update public.plan_features pf set usage_limit = v.lim, limit_period = 'month'
from (values
 ('educator_starter',2),
 ('educator_professional_monthly',10),
 ('educator_professional_annual',10),
 ('educator_academy_monthly',25),
 ('educator_academy_annual',25),
 ('institution_professional_monthly',60)
) as v(plan, lim)
where pf.plan_code = v.plan and pf.feature_code = 'live.session.host';

-- Prices, family cover and plan copy.
update public.subscription_plans p set amount_minor = v.amount, max_linked_learners = coalesce(v.maxl, p.max_linked_learners),
  description = coalesce(v.descr, p.description), highlights = v.hl
from (values
 ('learner_plus_monthly',5900,null::int,null::text,
   array['40 AI tutor messages a day, banked when unused','8 practice sets a day','Exam preparation','8 study plans a month']),
 ('learner_pro_monthly',11900,null,null,
   array['100 AI tutor messages a day, banked when unused','12 practice sets a day','Unlimited study plans','Advanced learning analytics']),
 ('parent_family_plus_monthly',16900,3,'Everything in Family plus explained risk alerts, and Learner Pro for up to 3 linked children.',
   array['Learner Pro for up to 3 linked children','Explained academic risk alerts','Academic insights']),
 ('parent_family_plus_annual',169000,3,null,
   array['Everything in Family Plus','2 months free']),
 ('educator_starter',0,null,null,
   array['Host 2 live classes a month','5 AI teaching requests a day, banked when unused','Sell courses (20% Learnora commission)']),
 ('educator_professional_monthly',19900,null,null,
   array['Host 10 live classes a month','30 AI teaching requests a day, banked when unused','10% commission on course sales']),
 ('educator_professional_annual',199000,null,null,
   array['Everything in Educator Professional','2 months free']),
 ('educator_academy_monthly',49900,null,null,
   array['Host 25 live classes a month','80 AI teaching requests a day, banked when unused','5% commission on course sales']),
 ('educator_academy_annual',499000,null,null,
   array['Everything in Educator Academy','2 months free']),
 ('institution_professional_monthly',195000,null,'Analytics and up to 60 hosted live classes a month for up to 150 learners (about R13 per learner). Invoiced.',
   array['Up to 150 learners','Cross-class analytics','60 hosted live classes a month'])
) as v(code, amount, maxl, descr, hl)
where p.code = v.code;
