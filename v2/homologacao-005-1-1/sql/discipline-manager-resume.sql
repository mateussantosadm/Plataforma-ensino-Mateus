-- Retomada após pausa, sem alterar os catálogos.
begin;
revoke execute on function public.osm_add_discipline(text,jsonb), public.osm_set_discipline_available(text,boolean)
 from authenticated;
grant execute on function public.osm_manage_disciplines(text,text,uuid,text,jsonb,uuid),
 osm_private.manage_disciplines(text,text,uuid,text,jsonb,uuid) to authenticated;
commit;
