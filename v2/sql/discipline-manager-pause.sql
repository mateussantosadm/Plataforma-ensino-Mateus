-- Reversão operacional. Execute após retirar a interface nova e conferir o projeto.
-- Preserva as disciplinas, rascunhos, histórico e progresso. Não desfaz aprovações editoriais.
begin;
revoke execute on function public.osm_manage_disciplines(text,text,uuid,text,jsonb,uuid),
 osm_private.manage_disciplines(text,text,uuid,text,jsonb,uuid) from authenticated;
do $restore$
begin
 if (select legacy_add from osm_private.discipline_manager_access) then
  grant execute on function public.osm_add_discipline(text,jsonb) to authenticated;
 end if;
 if (select legacy_availability from osm_private.discipline_manager_access) then
  grant execute on function public.osm_set_discipline_available(text,boolean) to authenticated;
 end if;
end
$restore$;
commit;
