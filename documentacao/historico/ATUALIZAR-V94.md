# V94 — Finalização do mapa do ciclo feita pelo conferente (aba Funcionários)

## Instalação
1. **Supabase → SQL Editor:** execute `supabase/042_desfazer_finalizacao_mapa_v94.sql`
   (só concede DELETE na tabela `mapa_fechamentos` à chave do servidor, para o botão **Retomar mapa**).
   A SQL 040 (V91) precisa estar aplicada. Se a 041 (V93) ainda não foi aplicada, aplique antes.
2. Faça o push. O Vercel publica; o cache do app passa a ser `registro-validades-v94-…`.

## O que mudou
- **Painel Conferente → Funcionários:**
  - nova coluna **Mapa do ciclo**: 🟢 *Finalizado* (com data e hora) ou 🟡 *Em andamento*;
  - nas **Ações**, botão com texto **✓ Concluir mapa** (marca o mapa do funcionário como finalizado no ciclo atual)
    ou **↻ Retomar mapa** (desfaz, para corrigir um clique no funcionário errado). Ambos pedem confirmação;
  - acima da tabela, o período do ciclo atual (dia 20 a dia 19).
- **Página de Lançamentos (funcionário):** o quadro *"Sinalizar mapa finalizado"* foi removido.
- **API `/mapa-ciclo`:**
  - `POST` e `DELETE` só para o **administrador da loja**, informando `funcionario_id`;
  - confere que é um funcionário ativo (não excluído) da **mesma loja**; outra loja → 404;
  - funcionário e gerente recebem 403;
  - vale só para o **ciclo atual**; concluir duas vezes não duplica;
  - auditoria: `finalizar_mapa_mensal` e `desfazer_finalizacao_mapa_mensal`, com quem marcou e para quem.
- **Dashboard:** a coluna *Finalização sinalizada* continua igual e passa a refletir as marcações do conferente.
- A marcação continua **não bloqueando** novos lançamentos.

## Verificação
- `npm run check`: lint sem erros, versão consistente, 428/428 testes (5 novos em `tests/mapa-ciclo-conferente-v94.test.js`).
- No Chrome (servidor simulado): botões nas ações, diálogo de confirmação, POST/DELETE com o funcionário certo,
  cancelar não envia nada, sem erros de JavaScript.
- **Não testado** com o Supabase real: confira concluir e retomar em um funcionário de teste no Vercel.
