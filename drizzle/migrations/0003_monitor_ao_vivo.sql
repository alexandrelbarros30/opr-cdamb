CREATE TABLE public.monitor_sessoes (
  id text PRIMARY KEY,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  usuario text NOT NULL DEFAULT '',
  maquina text NOT NULL DEFAULT '',
  automacao text NOT NULL DEFAULT '',
  ativa boolean NOT NULL DEFAULT false,
  progresso text NOT NULL DEFAULT '',
  total integer NOT NULL DEFAULT 0,
  feitos integer NOT NULL DEFAULT 0,
  linhas jsonb NOT NULL DEFAULT '[]'::jsonb,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.monitor_sessoes TO authenticated;
GRANT ALL ON public.monitor_sessoes TO service_role;
ALTER TABLE public.monitor_sessoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Autenticados veem monitor" ON public.monitor_sessoes FOR SELECT TO authenticated USING (true);
CREATE POLICY "Dono insere monitor" ON public.monitor_sessoes FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);
CREATE POLICY "Dono atualiza monitor" ON public.monitor_sessoes FOR UPDATE TO authenticated USING (auth.uid() = created_by) WITH CHECK (auth.uid() = created_by);
CREATE POLICY "Dono apaga monitor" ON public.monitor_sessoes FOR DELETE TO authenticated USING (auth.uid() = created_by);
ALTER TABLE public.monitor_sessoes REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.monitor_sessoes;