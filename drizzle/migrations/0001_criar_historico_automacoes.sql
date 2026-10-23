CREATE TABLE public.historico_automacoes (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  tipo text not null,
  automacao text not null,
  usuario text not null default '',
  total integer not null default 0,
  acertos integer not null default 0,
  erros integer not null default 0,
  resumo text not null default '',
  detalhes jsonb not null default '[]'::jsonb
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.historico_automacoes TO authenticated;
GRANT ALL ON public.historico_automacoes TO service_role;

ALTER TABLE public.historico_automacoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Operadores registram no historico"
  ON public.historico_automacoes FOR INSERT
  TO authenticated WITH CHECK (true);

CREATE POLICY "Operadores leem o historico"
  ON public.historico_automacoes FOR SELECT
  TO authenticated USING (true);

CREATE INDEX idx_historico_automacoes_criado_em
  ON public.historico_automacoes (criado_em DESC);