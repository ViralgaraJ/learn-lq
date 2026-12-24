-- S5: fix the wording of the support note shown in Admin Settings and HR Help & support.
-- RUN BY HAND, in a transaction. Only changes the row if it still has the old text,
-- so it can't overwrite a note someone has since edited.

BEGIN;

SELECT id, note FROM support_contact;

UPDATE support_contact
SET note = 'For sign-in problems, call the hotline. For anything else, send an email.'
WHERE note = 'For sign in problems call the hotlines and anything else sent email.';
-- Expect: UPDATE 1

SELECT id, note FROM support_contact;
-- COMMIT;  -- or ROLLBACK;
