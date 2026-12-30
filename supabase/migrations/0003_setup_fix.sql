-- Supabase refuses a delete without a filter when it comes from the web, which made choosing a password fail.
create or replace function public.portal_setup(p_code text, p_password text) returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_password is null or char_length(p_password) not between 10 and 72 then return null; end if;
  update private.manager set password_hash = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), setup_hash = null, setup_until = null
  where setup_hash = sha256(convert_to(p_code, 'UTF8')) and setup_until > now();
  if not found then return null; end if;
  delete from private.sessions where expires_at is not null; -- signs out every device
  return private.new_session();
end $$;
