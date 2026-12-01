# Registro de Validades

Sistema da loja para mapas de validade por funcionário, Queima, Vencidos, Estoque, catálogo EAN e conferência com o saldo do Procfit.
Versão atual: **V92** (dezembro/2026).

```
GitHub Pages (/docs)  ──redireciona──>  Vercel: public/ (site/PWA) + api/ (API)
                                                    └──> Supabase: Postgres + RLS
```

## Novidade da V92

Os botões XLS da Conferência e do Mapa foram trocados por **Gerar TXT Procfit**, no formato aceito pela
*Importação de dados de outra fonte* do Procfit (partes de até 80 itens ou **Arquivo único**). Fórmulas Especiais e as
abas Termolábil, Psicotrópicos e Antibióticos nunca entram no arquivo. Passo a passo da importação:
[ATUALIZAR-V92.md](documentacao/historico/ATUALIZAR-V92.md).

## Pastas

| Pasta | Conteúdo |
|---|---|
| `public/` | Site/PWA publicado pelo Vercel (`index.html`, `lancamentos.html`, `visualizacao.html`, `assets/`, `sw.js`) |
| `api/` | API do Vercel (`index.js` + módulos). Usa a chave secreta do Supabase **somente no servidor** |
| `supabase/` | Migrações SQL em ordem numérica (001 a 040) |
| `scripts/` | Importações e conversões em Python (ODS, SQLite, controle de vencidos) |
| `tests/` | Testes (`node --test` e `unittest` do Python) |
| `.github/workflows/` | Validação, migrações, notificações das 8h, grupos de produtos e controle de vencidos |
| `docs/` | Página de redirecionamento do GitHub Pages (`docs/config.js` aponta para o Vercel) |
| `documentacao/` | Guias de configuração e operação |
| `documentacao/historico/` | Guias de cada versão (`ATUALIZAR-V*`), correções antigas e o README anterior |
| `atualizacao-produtos.ods` | **Fica na raiz**: o workflow *atualizar-grupos-produtos* procura o arquivo aqui |

## Publicar uma versão

1. Se a versão tiver SQL nova, rode a migração antes (GitHub Actions → *Supabase - preparar e importar*).
2. Ao alterar arquivos de `public/assets/`, atualize no `public/sw.js` o nome do cache (`registro-validades-vNN-…`)
   e a lista `STATIC`, e o `?v=` do `app.js` nos três HTML. **Todo módulo importado pelo `app.js` precisa estar
   em `STATIC`**, senão o app não abre sem internet.
3. Faça o push. O GitHub Actions roda `npm run check`, e o Vercel publica `public/` e `api/`.
4. Feche e reabra o app no celular para receber o cache novo.

## Testar localmente

Requer **Node.js 20+** e Python 3.

```
npm run check
python -m unittest discover -s tests -p "testar*.py"
```

## Guias

- Configuração do Vercel e do Actions: [CONFIGURACAO-ACTIONS-VERCEL.md](documentacao/CONFIGURACAO-ACTIONS-VERCEL.md)
- Repositório único e GitHub Pages: [PUBLICACAO-REPOSITORIO-UNICO.md](documentacao/PUBLICACAO-REPOSITORIO-UNICO.md)
- Actions que não aparecem ou não iniciam: [RECUPERAR-GITHUB-ACTIONS.md](documentacao/RECUPERAR-GITHUB-ACTIONS.md)
- Vercel e redirecionamento: [VERCEL_E_REDIRECIONAMENTO.md](documentacao/VERCEL_E_REDIRECIONAMENTO.md)
- OneSignal e notificações das 8h: [INSTALAR-ONESIGNAL-8H-ACTIONS.md](documentacao/INSTALAR-ONESIGNAL-8H-ACTIONS.md)
- Importação inicial de dados: [IMPORTACAO.md](documentacao/IMPORTACAO.md)
- Scanner de EAN pela câmera: [SCANNER-CAMERA-E-INTERFACE.md](documentacao/SCANNER-CAMERA-E-INTERFACE.md)
- Status e lacunas da migração: [STATUS_E_LACUNAS.md](documentacao/STATUS_E_LACUNAS.md)
- Histórico de todas as versões: [documentacao/historico/](documentacao/historico/)

## Segurança

- `SUPABASE_SECRET_KEY` fica só nas variáveis do Vercel e do Actions. Nunca em `public/`, no GitHub ou em conversas.
- PINs com scrypt; sessões guardadas apenas como hash SHA-256; bloqueio de 15 minutos após 5 PINs errados.
- `private_data/` (dados e PINs gerados) nunca é versionado.

## Pendências conhecidas

- **Migrações 024 e 035 não estão no repositório.** O workflow `migracao-supabase.yml` referencia
  `supabase/024_corrigir_importacao_queima_ean_ambiguo.sql`. O banco em produção provavelmente já recebeu essa correção,
  mas um banco novo montado do zero falha nessa etapa. Recupere os arquivos originais ou remova a etapa do workflow.
- Revisão de dezembro/2026, para depois de validar a V92 no Vercel:
  - cada chamada da API faz duas consultas seguidas (sessão e usuário), que podem virar uma só;
  - o login não tem limite de tentativas por IP;
  - o login ainda aceita PIN de 4 dígitos;
  - o CSS tem cerca de 230 `!important`;
  - `app.js` e `api/index.js` são arquivos únicos muito grandes.
