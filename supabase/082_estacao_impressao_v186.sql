-- V186: Estação de impressão. O celular envia a folha de Retirada (romaneios/malotes) para o servidor
-- e uma aba aberta no computador (ligado à impressora por cabo) recebe e imprime. Substitui o antigo
-- Conector (Python) para esse caso, sem instalar nada: é só uma página do site aberta no PC.
create table if not exists public.impressao_fila (
  id uuid primary key default gen_random_uuid(),
  loja_id text not null references public.lojas(id),
  tipo text not null check (tipo in ('romaneios','malotes')),
  payload jsonb not null,
  situacao text not null default 'pendente' check (situacao in ('pendente','impresso','cancelado')),
  criado_por uuid references public.usuarios(id),
  criado_em timestamptz not null default now(),
  concluido_em timestamptz,
  concluido_por uuid references public.usuarios(id)
);
create index if not exists idx_impressao_fila_loja on public.impressao_fila(loja_id, situacao, criado_em);
