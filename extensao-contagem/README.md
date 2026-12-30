# Extensão — Contagem GLP-1 (preenchedor do Forms)

Extensão para **Chrome/Edge** que preenche o Microsoft Forms da Contagem GLP-1
com a contagem mais recente, **sem precisar abrir o Console (F12) e colar nada**.

## Como funciona (versão simples)

1. No sistema (vconferencia), você faz a Contagem GLP-1 e toca em
   **"Preencher o Forms"** (ou salva a contagem). Isso guarda a contagem no
   navegador (em `localStorage`, na chave `rv_glp1_forms`). **Deixe a aba do
   sistema aberta.**
2. Abra a página do **Microsoft Forms** na primeira pergunta.
3. Clique no ícone da extensão → **"Preencher o Forms"**. Ela lê a contagem da
   aba do sistema e preenche página por página, **parando antes de enviar**.
   Confira e clique em **Enviar** no Forms.

Nada sai do navegador: a extensão só lê o que você já preparou no site aberto.
Ela **não** faz login nem acessa o servidor por conta própria.

O botão **"Abrir Atualizar Estoque"** só abre a tela de importação do estoque
no sistema (o upload continua sendo feito lá).

## Instalar (uso interno, sem loja)

1. Baixe/clone esta pasta `extensao-contagem/`.
2. No Chrome/Edge, abra `chrome://extensions` (ou `edge://extensions`).
3. Ative o **Modo do desenvolvedor** (canto superior).
4. Clique em **Carregar sem compactação** e escolha a pasta `extensao-contagem/`.
5. Fixe o ícone na barra para ficar à mão.

> Para publicar na Chrome Web Store depois, basta compactar a pasta em `.zip` e
> enviar pelo painel de desenvolvedor (precisa de conta de desenvolvedor).

## Domínios

A extensão só age em:

- `vconferencia.vercel.app` e `conferencia-ecru.vercel.app` (ler a contagem);
- `forms.office.com`, `forms.microsoft.com`, `forms.cloud.microsoft` (preencher).

Se o sistema usar outro endereço, acrescente-o em `host_permissions` e em
`APP_MATCHES` (`background.js`).

## Manutenção

- **`forms-glp1-console.js` é uma cópia de `public/assets/forms-glp1-console.js`.**
  Se o preenchedor mudar lá, copie o arquivo de novo para esta pasta.
- Se a Microsoft mudar o HTML do Forms, o preenchedor pode precisar de ajuste
  (mesmo risco do antigo script de Console).
- Extensões não funcionam no navegador do **celular** — isto é para computador.
