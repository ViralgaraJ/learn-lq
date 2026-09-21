-- Optional email delivery for admin broadcasts: whether it was requested and how it went.
ALTER TABLE broadcasts
    ADD COLUMN email_requested boolean NOT NULL DEFAULT false,
    ADD COLUMN email_sent      int     NOT NULL DEFAULT 0,
    ADD COLUMN email_failed    int     NOT NULL DEFAULT 0;
