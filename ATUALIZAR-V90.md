# V90 — Revisão da suíte, OCR.space e melhorias operacionais

Base: V89. Este pacote contém apenas os arquivos modificados em relação à V89.

## Instalação
1. Faça backup do repositório e aplique os arquivos do ZIP nas mesmas pastas.
2. No Vercel (Settings → Environment Variables), crie `OCR_SPACE_API_KEY` com a chave obtida em https://ocr.space/ocrapi/freekey. Não coloque a chave no código frontend. Reimplante a aplicação.
3. Abra o Painel Conferente → Mapa de Validade → Importar mapa por foto. Autorize explicitamente o envio da fotografia ao provedor, faça um teste de leitura e confira cada linha antes de registrar.
4. Confirme o Dashboard, o Histórico de operações e a exportação CSV em conta administrativa. Revise o resultado num ambiente de testes antes de utilizar com dados reais.
5. Recarregue o site para atualizar o Service Worker V90 e o JavaScript.

Não há migração SQL nesta versão.

## O que mudou no software
- Substituição da API Google Cloud Vision por OCR.space, Engine 3, na rota autenticada `/api/mapas/foto-ocr`.
- A chave é lida somente pelo servidor (`OCR_SPACE_API_KEY`). A API aceita JPG/PNG/WEBP, verifica limites e trata erros do provedor sem gravar lançamentos.
- A tela pede consentimento para o envio ao provedor externo. É obrigatória a seleção de cada linha revisada e a validação do catálogo antes da gravação.
- Ajuste na compressão das fotografias para o limite de 1 MB do plano gratuito.
- Histórico: botão **Exportar CSV (período)**. Busca até 2.000 linhas por meio da paginação existente, recusa exportar período maior sem avisar, e protege o CSV contra fórmulas em células.
- Dashboard: quadro com até 15 mapas de funcionários por número de lançamentos ativos e unidades, sem misturar Estoque, seções especiais ou registros excluídos. Isso é um resumo operacional, não indicador de desempenho individual.
- Atualização das versões de cache e assets para V90.

## Testes
- Suíte de V89: 398 testes, 354 passaram e 44 falharam.
- Suíte revisada V90: **404 passaram / 404 executados / 0 falharam** (`npm run check`).
- A maior parte das 44 reprovações era causada por testes escritos para versões antigas do cache, comandos/rotas descontinuados, ou políticas anteriores ao cargo Gerente e à separação entre primeira importação e conferência.
- Testes de scanner foram adaptados à regra atual de 4 leituras confirmadas. A regra do scanner não foi reduzida para fazer o teste passar.
- Foram adicionados testes para OCR.space, política de revisão, CSV seguro e resumo de funcionários.
- A aprovação da suíte não valida a disponibilidade do Supabase, o serviço OCR.space com chave real, a qualidade da leitura manuscrita nem a integração do site já publicado. Esses testes ainda são necessários.

## Observações e limitações
- O plano gratuito OCR.space impõe limite de tamanho e uma cota de solicitações; confira as condições atuais no site do provedor.
- Fotos são transmitidas à OCR.space para processamento quando o conferente aceita. Não envie dados pessoais desnecessários; o processamento e a retenção no provedor seguem suas próprias políticas.
- O OCR pode confundir códigos, lotes e datas manuscritas. Nenhuma linha é marcada para lançamento automaticamente.
- Relatórios complexos de produtividade histórica, testes com contas reais de todas as permissões e avaliação do desempenho do banco em produção não estão concluídos nesta atualização.
