ALTER TABLE public.historico_automacoes ADD COLUMN IF NOT EXISTS created_by uuid DEFAULT auth.uid();
GRANT UPDATE ON public.historico_automacoes TO authenticated;
CREATE POLICY "Operadores atualizam suas execucoes" ON public.historico_automacoes FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());