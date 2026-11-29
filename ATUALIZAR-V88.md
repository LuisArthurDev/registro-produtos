# V88 — Sessão estável e navegação sem tela de login intermediária

- Ao abrir outra página com sessão salva, mostrar **Confirmando sua sessão…** enquanto o servidor autentica; não exibir momentaneamente o formulário de login.
- A primeira resposta 401 em uma operação exige confirmação adicional de `/api/sessao` antes de limpar credenciais. Falhas de rede não fazem logout.
- Atualizar o horário de atividade silenciosamente a cada 4 minutos **somente quando houve interação nos últimos 12 minutos**, mantendo o limite de 30 minutos de ociosidade e as permissões atuais.
- Para sessões não persistentes, renovar a validade absoluta de 8 horas ao confirmar atividade. Sessões com “Permanecer conectado” continuam com as regras existentes.
- Se sessão realmente expirou ou usuário foi inativado, bloquear acesso e pedir login normalmente.
- Sem migração SQL. Publicar os 6 arquivos e testar navegação Painel ↔ Lançamentos, períodos longos de digitação e falha de internet.
