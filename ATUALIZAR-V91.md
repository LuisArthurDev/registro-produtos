# V91 — ciclo mensal dos mapas e melhorias operacionais

## Instalação (ambiente de homologação antes de produção)
1. Faça backup do Supabase.
2. Execute **supabase/040_ciclo_mensal_mapa_v91.sql** no SQL Editor **após** as migrações da V90.
3. Publique os arquivos deste patch nas mesmas pastas do seu projeto. Não substitua o projeto inteiro pelo ZIP: este pacote contém apenas arquivos novos ou alterados.
4. Confirme as variáveis de ambiente existentes da V90 (inclusive OCR_SPACE_API_KEY, caso utilize importação por foto).
5. Faça deploy no Vercel e recarregue as páginas. O cache do app foi atualizado para V91.

## Acompanhamento mensal
- **Ciclo operacional:** começa à meia-noite de São Paulo de cada dia 20 e termina dia 19 seguinte.
- A tabela `mapa_fechamentos` usa `(loja_id, funcionario_id, ciclo_inicio)` como chave. **Não há DELETE/reset de dados**: um novo período simplesmente começa sem sinalização, preservando anteriores.
- Funcionário ativo pode, na página de Lançamentos, clicar **Sinalizar mapa finalizado**. O banco grava uma ocorrência única por ciclo. Não é um encerramento que bloqueie novos lançamentos.
- Administrador/Gerente veem, no Dashboard, quantidade de produtos atribuídos ao mapa no período, lançamentos feitos pela própria pessoa identificados na auditoria, média de referência dos últimos três ciclos COM lançamentos e se finalização foi sinalizada.
- Há consulta aos 12 últimos ciclos e exportação CSV do ciclo selecionado.
- A média histórica **não é meta obrigatória**; ciclos sem lançamentos não entram na média. Registros de autoria sem auditoria não aparecem em “bipados pela pessoa”. Para mapas importados/legados, os dados dependem das datas de criação preservadas. Funcionários inativos continuam aparecendo com indicação “Inativo” desde que não excluídos logicamente.

## Outras melhorias
- Novo acesso à Central de novidades no Dashboard, que reutiliza os indicadores existentes e marca vistos ao abrir a aba.
- Botão **Corrigir último** nos últimos lançamentos confirmados, usando PATCH sobre o ID original e exigindo permissão no servidor. Não cria nova entrada. Válido apenas quando a resposta do backend contém ID.
- Histórico com filtro **Importações e conferências**, respeitando os limites da paginação e da exportação CSV preexistentes.
- **Saldo Procfit**: relatório CSV de diferenças de quantidade por EAN contra mapas ativos de funcionários, deixando “Sem saldo importado” separado de zero. Não altera o saldo, o mapa ou o Procfit. Abas especiais são excluídas da soma para evitar mistura de conceitos.
- Índices SQL adicionais para consultas recorrentes, sem editar dados existentes.
- O Dashboard carrega o ciclo em uma requisição separada, para não aguardar o novo relatório antes de mostrar os indicadores anteriores.

## Validação
- `npm run check`: 411 testes, 411 aprovados, 0 reprovados (validação local de sintaxe e testes automatizados).
- Não foi executada a migração no Supabase real nem testada a carga com usuários reais, scanner, OCR, importações e Procfit em produção.

## Limitações e próximos testes necessários
- Valide o fechamento com dois funcionários diferentes, confirmando que um não pode fechar o mapa do outro.
- No dia 19 registre conclusão; no dia 20 (em ambiente de testes/data simulada) verifique o ciclo novo em branco e o ciclo anterior consultável.
- Os números de “bipados pela pessoa” são auditados, e podem ser inferiores ao número real de lançamentos se o histórico de auditoria não estiver completo.
- Para assegurar desempenho real, é necessário comparar `EXPLAIN ANALYZE` no Supabase com o volume atual e revisar os endpoints mais lentos. Sem acesso ao ambiente de produção não é possível certificar esses resultados.
- Os testes automatizados não substituem uma auditoria de segurança com contas reais e dados reais.
