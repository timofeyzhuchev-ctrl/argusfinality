-- Quarantine the new schema, preserving every row. Reverse with resume.sql.
ALTER SCHEMA argus_lab RENAME TO argus_lab_paused;
