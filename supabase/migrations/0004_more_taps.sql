-- Follow-ups set, phone numbers and current bills are counted like the other taps. Nothing about the homeowner is stored.
alter table private.taps drop constraint taps_type_check;
alter table private.taps add constraint taps_type_check check (type in ('knock', 'follow', 'deal', 'test', 'phone', 'bill'));
