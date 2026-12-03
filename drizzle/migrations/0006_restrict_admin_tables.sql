DROP POLICY IF EXISTS "Operadores leem o historico" ON public.historico_automacoes;
CREATE POLICY "Admins leem o historico" ON public.historico_automacoes FOR SELECT TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin')));
DROP POLICY IF EXISTS "Autenticados veem monitor" ON public.monitor_sessoes;
CREATE POLICY "Admins veem monitor" ON public.monitor_sessoes FOR SELECT TO authenticated
USING ((select auth.uid()) = created_by OR (select public.has_role((select auth.uid()), 'admin')));