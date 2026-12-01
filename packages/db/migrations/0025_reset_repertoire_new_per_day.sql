-- Custom SQL migration file, put your code below! --
-- R-269: a repertoire's own new moves a day is not carried over to chapters
-- a day; every own number is reset, so the next migration can add the
-- NOT NULL chapters_per_day column.
DELETE FROM "repertoire_training_settings";
