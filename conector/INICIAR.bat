@echo off
rem Abre o Conector sem janela preta. Ele fica no ícone perto do relógio (ícones ocultos).
rem Se ele já estiver aberto, só mostra a janela. Erros ao abrir: relatorios\erro_ao_iniciar.log
cd /d "%~dp0"
start "" pyw -3 conector_romaneio.py