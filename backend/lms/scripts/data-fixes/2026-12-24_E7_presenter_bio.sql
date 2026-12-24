-- E7: replace Dr. Upuli Warnakula's placeholder bio ("Hey i am dr. upali warnakula", name misspelled).
-- Wording approved 2026-12-24 (second version: production's title is a "|"-separated list,
-- so the bio no longer quotes the title column but says it in a sentence).
-- RUN BY HAND, in a transaction.
-- Only changes the row if it still has the old text, so it can't overwrite a bio someone has
-- since edited in Admin > Presenters.

BEGIN;

SELECT id, slug, name, title, bio FROM presenters WHERE name ILIKE '%warnakula%';

UPDATE presenters
SET bio = 'Dr. Upuli Warnakula is a corporate trainer, lecturer and researcher, and has worked '
       || 'as a cabin crew supervisor and trainer. In the Spaize Trans executive programme, her '
       || 'sessions turn research and practice into clear, practical steps that leaders can use at work.',
    updated_at = now()
WHERE slug = 'upuli-warnakula'
  AND bio ILIKE 'hey i am dr. upali warnakula%';
-- Expect: UPDATE 1.

SELECT id, slug, name, title, bio FROM presenters WHERE slug = 'upuli-warnakula';
-- COMMIT;  -- or ROLLBACK;
