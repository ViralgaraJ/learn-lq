-- E7: replace Dr. Upuli Warnakula's placeholder bio ("Hey i am dr. upali warnakula", name misspelled).
-- RUN BY HAND, in a transaction, only after the wording below is approved.
-- Only changes the row if it still has the old text, so it can't overwrite a bio someone has
-- since edited in Admin > Presenters. The new text uses her existing job title rather than
-- claims nobody has checked; add her specialism and experience before running if wanted.

BEGIN;

SELECT id, slug, name, title, bio FROM presenters WHERE name ILIKE '%warnakula%';

UPDATE presenters
SET bio = 'Dr. Upuli Warnakula, ' || title || ', presents in the Spaize Trans executive programme. '
       || 'Her sessions turn research and practice into clear, practical steps that leaders can use at work.',
    updated_at = now()
WHERE name ILIKE '%warnakula%'
  AND bio ILIKE 'hey i am dr. upali warnakula%';
-- Expect: UPDATE 1. Check the name column in the SELECT too: if it says "Upali", fix it in
-- Admin > Presenters (it is shown on every series she presents).

SELECT id, slug, name, title, bio FROM presenters WHERE name ILIKE '%warnakula%';
-- COMMIT;  -- or ROLLBACK;
