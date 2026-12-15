"""Conector Procfit — Conferência de Romaneio (v8.0).

Liga a aba Romaneios do site (Painel Conferente) à tela do Procfit
"Conferencia de Rom. Transf (Checkout)". O programa pergunta ao site o que fazer
e executa no Procfit por mensagens dirigidas às janelas, sem mexer no mouse:

  abrir      botão + da barra, Romaneio, Volumes; devolve o número da conferência
  item       aba F2: Qtde Digit -> TAB -> EAN -> TAB (Descrição) -> TAB -> Lote -> TAB
  finalizar  ESC, lê o Diverg. (seta azul copia, X fecha), botão ✓ (Ctrl+G)
  nota       (v8.4) troca para a tela "Geracao de Notas do Faturamento do Deposito",
             Ctrl+I, 151, TAB x5, 151, TAB, 805, TAB x2, 805, TAB x11 (config "nota_sequencia"),
             digita cada romaneio + ENTER e avisa o site para finalizar a nota manualmente
  fechar     (v8.9) conferência ou nota cancelada no site: aperta o X (Cancelar) da barra do Procfit
  abrir+editar (v8.18) corrigir um Diverg.: lupa amarela (ou Ctrl+L) → janela "Consulta" → clique no filtro
             "Estoque Transferência (Romaneio)" → número do romaneio → ENTER → dois cliques na linha,
             lápis amarelo (editar), 6 TABs; daí itens e finalizar iguais a uma conferência nova
  apagar     (v8.18) item a mais: lê o Diverg., seleciona a linha na grade F2 (barra da aba F2:
             primeiro → próximo), aperta o "-" dessa barra (perto do + vermelho), OK, e confere no Diverg.

v8.13: se a tela não estiver aberta (ao abrir um romaneio ou gerar uma nota), o conector
  1. abre o Procfit (config "procfit_exe") se ele estiver fechado;
  2. faz o login: pede usuário e senha no site (aba Romaneios) e digita na tela de login;
  3. vai na aba Funções (1º ícone do grupo ERP), clica na 1ª bola azul (abre a árvore toda),
     digita o nome da tela ("busca_conferencia" / "busca_nota") e aperta ENTER;
  4. confere o título da tela que abriu; na Conferência aperta F2 e arrasta a coluna
     "Qtde Digit" para antes do EAN/Produto (a tela sempre abre com ela no fim).
  O PC fica bloqueado o tempo todo (também esperando a senha no site).

v9.0 (12/12/2026): Procfit só do conector numa ÁREA DE TRABALHO OCULTA do Windows ("procfit_oculto": true).
  O PC fica livre (sem bloqueio de teclado e mouse); o Procfit da pessoa continua sendo dela.
  Ctrl+I, TAB etc. vão só para o Procfit oculto (estado do Ctrl/Shift só na thread dele); o botão
  "👁 Ver o Procfit do conector" mostra a tela dele ao vivo e deixa clicar e digitar nela.
  Leitor do PC: um bipe (digitação rápida + Enter) vai para o site; a digitação normal passa.

Segurança: cada campo é conferido depois de digitado, nada é repetido às cegas,
e qualquer mensagem nova do Procfit pausa a conferência (o site mostra "Parado").
Somente Windows.
"""
import ctypes, ctypes.wintypes as wt, datetime as dt, glob, json, os, queue, re, shutil, subprocess, sys, threading, time, traceback, urllib.error, urllib.request
from pathlib import Path
import tkinter as tk
from tkinter import ttk, messagebox

if sys.platform != 'win32':
    raise SystemExit('Execute este programa no Windows.')

VERSAO = 'conector-romaneio-9.13.0'
PASTA = Path(__file__).resolve().parent
CONFIG = PASTA / 'config.json'
PADRAO = {
    'url': 'https://vconferencia.vercel.app',
    'chave': '',
    'intervalo': 2.0,                 # segundos entre consultas ao site
    'passo_a_passo': False,           # pede "Executar" antes de cada item (só para testes)
    'parar_antes_ctrl_g': False,      # mostra o Diverg. e espera você confirmar o ✓
    # Posições relativas à janela "Conferencia de Rom. Transf (Checkout)" (medidas em 02/12/2026).
    'botao_novo': [85, 94], 'botao_gravar': [187, 94], 'botao_diverg': [420, 132],
    'botao_cancelar': [239, 94],      # v8.9: X vermelho da barra (mesma posição na Geração de Notas)
    'aba_f1': [52, 403], 'aba_f2': [145, 403],
    'tabs_depois_volumes': 5,         # TABs depois do Volumes até poder bipar (informado pela loja)
    # Divergências: posições na tela inteira.
    'diverg_copiar': [428, 90], 'diverg_fechar': [683, 90],
    # Colunas da grade F2: distância da borda esquerda da grade (Qtde Digit é a primeira).
    'col_qtde': 0, 'col_ean': 73, 'col_descricao': 265, 'col_lote': 661, 'tolerancia_coluna': 16,
    # Gerar nota: tela do Procfit e o que digitar depois de trocar para ela (informado pela loja em 02/12/2026).
    # "ctrl+i" = atalho; "tab*5" = 5 TABs; "enter"; qualquer outro texto é digitado no campo do cursor.
    'nota_tela': 'Notas do Faturamento do Deposito',
    'nota_sequencia': ['ctrl+i', '151', 'tab*5', '151', 'tab', '805', 'tab*2', '805', 'tab*11'],
    # v8.13: abrir o Procfit, login e abrir as telas pela aba Funções (medido em 03/12/2026).
    'procfit_exe': r'C:\Users\Aniversario\Desktop\PROCFIT BUSINESS SUITE.EXE',
    'login_espera_min': 10,               # minutos esperando alguém informar a senha no site
    'travado_espera_min': 10,             # v8.14: minutos esperando o Procfit destravar antes de parar
    'erp_funcoes': [57, 61],              # 1º ícone (bola vermelha) do grupo ERP, relativo ao grupo
    'funcoes_expandir': [41, 52],         # 1ª bola azul da tela Funções (abre a árvore toda), relativo à tela
    # Com acento: sem ele a busca para em "Conferencia de Transferência na Loja" (testado em 03/12/2026).
    'busca_conferencia': 'Conferência de Rom',
    'busca_nota': 'Gera',
    # v8.18: tela para alterar o romaneio (Diverg. de item sem estoque). Aberta pela aba Funções em 03/12/2026.
    'busca_transferencia': 'Transferência de Produtos', 'transferencia_tela': 'Produtos entre Estoque',
    'nota_gravar': True,                  # v8.16: marca "Processar S/N" e grava a nota com Ctrl+G (False = finalizar à mão)
    # Grade F2 recém-aberta: título "Qtde Digit" (último) e para onde arrastar (em cima do EAN/Produto), relativos à grade.
    'qtde_digit_titulo': [812, 11], 'qtde_digit_destino': [49, 11],
    # v8.18: corrigir Diverg. (medido em 03/12/2026). Lápis amarelo = 3º botão da barra de cima (depois da lupa e do +).
    'botao_editar': [137, 94], 'tabs_depois_editar': 6,
    # Lupa amarela (1º botão; atalho Ctrl+L) abre a janela "Consulta". Posições relativas à Consulta:
    # filtro da coluna "Estoque Transferência (Romaneio)" e a 1ª linha do resultado.
    'botao_lupa': [35, 94], 'consulta_filtro_romaneio': [1057, 79], 'consulta_linha1': [60, 101],
    'consulta_filtro_conferencia': [55, 79],   # v9.9: 1ª coluna da lupa (Conferência) — plano B do campo "Registro..."
    'consulta_celula1': [10, 95, 105, 108],   # célula "Conferência" da 1ª linha (x0, y0, x1, y1): com texto = resultado chegou
    'consulta_espera_max_s': 90,              # a Consulta pode demorar até ~1 minuto
    # Barra da aba F2 (TDBAdvNavigator): 13 botões do mesmo tamanho. 0 = primeiro, 2 = próximo,
    # 5 = "-" (excluir, ao lado do + vermelho). NÃO é o "-" da barra de cima.
    'nav_botoes': 13, 'nav_primeiro': 0, 'nav_proximo': 2, 'nav_excluir': 5,
    # v8.19: alterar o romaneio na "Transferencia de Produtos entre Estoque" (medido em 03/12/2026, tela maximizada).
    # Campo "Estoque Transferência" (nº do romaneio) e colunas Produto e Quantidade da grade F1 (x0, x1), relativos à tela.
    'transf_romaneio_x': 229, 'transf_col_produto': [229, 333], 'transf_col_qtde': [756, 859],
    'transf_paginas_max': 100,            # PageDown na grade até achar o produto (romaneio grande, com barra de rolagem)
    # v8.20: Imprimir documentos (Romaneio Inverso + NF-e), ensinado pela loja e medido em 04/12/2026. Relativos à janela.
    'transf_link_inverso': [712, 132], 'transf_link_nf': [818, 132],     # links da Transferência
    'relat_pdf': [650, 60], 'relat_fechar': [702, 60],                    # "Romaneio para Guarda": 1ª bola vermelha (PDF) e X
    'nfcons_linha1': [65, 170], 'nfcons_fechar': [546, 60],              # "Consulta Nota por Romaneio": Registro da 1ª linha e X
    'nf_visualizar': [545, 94],                                          # "Digitacao de NF de Faturamento": impressora com lupa
    'nf_registro': [215, 153], 'nf_numero': [215, 360], 'nf_motivo': [351, 565], 'nf_faturamento': [215, 613],
    'nf_espera_max_s': 180,               # a NF de Faturamento pode demorar para carregar
    # Verificar o Motivo pelo Depósito (caminho rápido, ensinado pela loja): Geração de Notas → link "Notas Geradas".
    'nota_link_geradas': [415, 132], 'notas_geradas_linha1': [80, 170],
    'pasta_pbs': r'C:\pbs',               # onde o Procfit grava o PDF da NF-e (NFE<registro><usuário>.PDF)
    'pasta_impressao': '',                # vazio = pasta "impressao" do conector
    # v8.38: Conferência de Transferência (recebimento na loja), ensinada e medida em 05/12/2026.
    'busca_transf_conf': 'Conferencia de Transfer',   # sem acento (com acento a busca cai na Checkout)
    'busca_followup': 'Follow Up dos Romaneios _ Loja',
    'erp_consultas': [57, 161],           # 2º ícone do grupo ERP (embaixo das Funções), relativo ao grupo
    'transf_destino': '151',              # Destino no Follow Up (a loja)
    'transf_diverg_link': [83, 132],      # link "Divergências Romaneio", relativo à tela
    # Barra das telas de consulta (Follow Up, Divergências): posições na tela inteira, Procfit maximizado.
    'cons_executar': [173, 90], 'cons_copiar': [427, 90], 'cons_fechar': [683, 90],
    'followup_espera_s': 180, 'cons_copiar_espera_s': 30,
    'coleta_lote_largura': 150,           # largura mínima da coluna Lote da F1-Coleta para ler o lote inteiro
    # v9.0: Procfit do conector numa área de trabalho oculta (False = jeito antigo: Procfit da tela + PC bloqueado).
    'procfit_oculto': True, 'area_oculta': 'ConectorOculto',
    'leitor_intervalo_ms': 45,            # leitor do PC: teclas mais rápidas que isso (e Enter no fim) = bipe
    'busca_cadastro': 'Produtos.',        # v9.3: aba Funções → "Produtos." abre o Cadastro de Produtos (Completo)
    'painel_bipes': False,                # v9.2: janelinha dos bipes por cima da tela (liga/desliga na janela e no ícone)
    # v9.5: etiqueta de Lote e Validade (EAN bipado depois de etiqueta L), ensinada pela loja em 12/12/2026.
    'busca_etiquetas': '5) Etiquetas',    # aba Funções → tela "Etiquetas de Lote Validade"
    'etq_tela': 'Etiquetas de Lote Validade',
    'etq_relat': 'Etiquetas de Lote e Validade',   # relatório aberto pela impressora com lupa
    'etq_visualizar': [545, 94],          # impressora com lupa (barra de cima da tela), relativo à tela
    'etq_imprimir': [87, 59],             # impressora ao lado do raio, no relatório
    'etq_impressora': 'BALCAO',           # trecho do nome da impressora na janela Imprimir
    'etq_confirmar_espera_s': 900,        # quanto o PC espera a pessoa confirmar a impressão no site
    # v9.10 (15/12/2026): Estoque. Um SEGUNDO Procfit escondido, numa área só dele, com o login do Estoque
    # (Configurações → Login do Estoque…). Só abre a consulta "Estoque Atual dos Produtos" e manda ao site
    # apenas os saldos que mudaram. Não divide nada com o Procfit dos romaneios.
    'estoque_ativo': True,
    'area_estoque': 'ConectorEstoque',
    'estoque_loja': '151',                # Empresa e os dois Centros de Estoque
    'estoque_produto_ini': '0', 'estoque_produto_fim': '9999999',
    'estoque_busca': 'Estoque Atual dos', # digitado na árvore de Consultas
    'estoque_horarios': ['13:00', '16:00'],   # além da 1ª leitura do dia (ao ligar o PC)
    'estoque_de_hora_em_hora': False,
    'estoque_subgrupos_fora': ['BRINDE', 'DEFAULT', 'NAO UTILIZAR', 'SERVICOS', 'SERVICOS FARMACEUTICOS', 'TESTADORES'],
    'estoque_espera_s': 600, 'estoque_copiar_espera_s': 180,
    'estoque_minimo_linhas': 1000,        # menos que isso = consulta incompleta: não manda nada
    'estoque_lote': 500,
    'estoque_faixa_juntar': 10,            # v9.13: na Contagem GLP-1, junta numa faixa os códigos a até 10 de distância
}

# ------------------------------------------------------------------ Win32
u = ctypes.WinDLL('user32', use_last_error=True)
k = ctypes.WinDLL('kernel32', use_last_error=True)
EnumProc = ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
PTR = ctypes.c_size_t
u.EnumWindows.argtypes = [EnumProc, wt.LPARAM]
u.EnumChildWindows.argtypes = [wt.HWND, EnumProc, wt.LPARAM]
u.GetClassNameW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
u.GetWindowTextW.argtypes = [wt.HWND, wt.LPWSTR, ctypes.c_int]
u.GetWindowThreadProcessId.argtypes = [wt.HWND, ctypes.POINTER(wt.DWORD)]
u.GetParent.argtypes = [wt.HWND]; u.GetParent.restype = wt.HWND
u.IsWindow.argtypes = [wt.HWND]; u.IsWindowVisible.argtypes = [wt.HWND]
u.GetWindowRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT)]
u.SendMessageTimeoutW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM, wt.UINT, wt.UINT, ctypes.POINTER(PTR)]
u.SendMessageTimeoutW.restype = wt.LPARAM
u.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
u.OpenClipboard.argtypes = [wt.HWND]; u.GetClipboardData.argtypes = [wt.UINT]; u.GetClipboardData.restype = wt.HANDLE
u.EmptyClipboard.argtypes = []
k.GlobalLock.argtypes = [wt.HGLOBAL]; k.GlobalLock.restype = ctypes.c_void_p
k.GlobalUnlock.argtypes = [wt.HGLOBAL]

class GUITHREADINFO(ctypes.Structure):
    _fields_ = [('cbSize', wt.DWORD), ('flags', wt.DWORD), ('hwndActive', wt.HWND), ('hwndFocus', wt.HWND),
                ('hwndCapture', wt.HWND), ('hwndMenuOwner', wt.HWND), ('hwndMoveSize', wt.HWND),
                ('hwndCaret', wt.HWND), ('rcCaret', wt.RECT)]
u.GetGUIThreadInfo.argtypes = [wt.DWORD, ctypes.POINTER(GUITHREADINFO)]

WM_GETTEXT, WM_GETTEXTLENGTH, WM_KEYDOWN, WM_KEYUP, WM_CHAR = 0xD, 0xE, 0x100, 0x101, 0x102
WM_MOUSEMOVE, WM_LBUTTONDOWN, WM_LBUTTONUP, EM_SETSEL = 0x200, 0x201, 0x202, 0xB1
BM_CLICK, BM_GETCHECK = 0xF5, 0xF0
WM_MDIACTIVATE, WM_MDIGETACTIVE = 0x222, 0x229
VK_TAB, VK_RETURN, VK_ESCAPE, VK_HOME, VK_INSERT, VK_F1, VK_F2 = 9, 13, 27, 0x24, 0x2D, 0x70, 0x71
VK_BACK, WM_SETTEXT = 8, 0xC
CF_UNICODETEXT = 13
GWL_STYLE, WS_VISIBLE = -16, 0x10000000
u.GetWindowLongW.argtypes = [wt.HWND, ctypes.c_int]
TELA = 'Rom. Transf (Checkout)'      # v8.13: há outras telas de conferência no Procfit; só esta serve


class Bloqueio:
    """Bloqueia o teclado e o mouse FÍSICOS do PC (ganchos de baixo nível do Windows).
    O conector continua mexendo no Procfit porque usa mensagens dirigidas e eventos marcados como injetados.
    Emergência: Ctrl + Shift + F12, depois a senha de emergência e Enter (v8.8). O Ctrl+Alt+Del do Windows sempre funciona."""
    SENHA_SHA256 = '5be59141765cafc5826f195b1fe0d8e4826600a434ab6b16e7f39b4f253cdd0e'   # senha de emergência (guardada só como hash)
    PRAZO_SENHA = 20                                                                 # segundos para digitar
    WH_KEYBOARD_LL, WH_MOUSE_LL, WM_QUIT = 13, 14, 0x12
    Proc = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, ctypes.c_int, wt.WPARAM, wt.LPARAM)

    class KBD(ctypes.Structure):
        _fields_ = [('vkCode', wt.DWORD), ('scanCode', wt.DWORD), ('flags', wt.DWORD), ('time', wt.DWORD), ('extra', ctypes.c_size_t)]

    class MOUSE(ctypes.Structure):
        _fields_ = [('x', ctypes.c_long), ('y', ctypes.c_long), ('mouseData', wt.DWORD), ('flags', wt.DWORD), ('time', wt.DWORD), ('extra', ctypes.c_size_t)]

    def __init__(self, ao_emergencia, ao_aviso=None):
        self.ao_emergencia, self.ao_aviso = ao_emergencia, ao_aviso or (lambda texto: None)
        self.tid = None; self.thread = None; self.ctrl = self.shift = False
        self.senha = None; self.prazo = 0                 # None = não está pedindo a senha
        self.ao_bipe = None; self.bipe_buf = ''; self.bipe_t = 0.0   # v8.41: leitor do PC
        self.ao_digitando = None; self.ao_finalizar = None           # v8.47: digitação à mão e Ctrl+Enter
        # v9.0: só o leitor (Procfit oculto): nada é bloqueado; teclas muito rápidas + Enter = bipe para o site.
        self.so_leitor = False; self.leitor_ms = 45; self.leitor_buf = ''; self.leitor_t = 0; self.engolir = None
        u.SetWindowsHookExW.argtypes = [ctypes.c_int, self.Proc, ctypes.c_void_p, wt.DWORD]; u.SetWindowsHookExW.restype = ctypes.c_void_p
        u.CallNextHookEx.argtypes = [ctypes.c_void_p, ctypes.c_int, wt.WPARAM, wt.LPARAM]; u.CallNextHookEx.restype = ctypes.c_ssize_t
        u.UnhookWindowsHookEx.argtypes = [ctypes.c_void_p]
        u.PostThreadMessageW.argtypes = [wt.DWORD, wt.UINT, wt.WPARAM, wt.LPARAM]
        u.GetMessageW.argtypes = [ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT]
        k.GetModuleHandleW.argtypes = [wt.LPCWSTR]; k.GetModuleHandleW.restype = ctypes.c_void_p
        self._kb = self.Proc(self._teclado); self._ms = self.Proc(self._mouse)

    @property
    def ativo(self):
        return bool(self.thread and self.thread.is_alive())

    def ligar(self):
        if self.ativo: return
        pronto = threading.Event()
        self.thread = threading.Thread(target=self._laco, args=(pronto,), daemon=True); self.thread.start()
        pronto.wait(2)

    def desligar(self):
        if self.ativo and self.tid:
            u.PostThreadMessageW(self.tid, self.WM_QUIT, 0, 0); self.thread.join(2)

    def _laco(self, pronto):
        self.tid = k.GetCurrentThreadId(); self.ctrl = self.shift = False; self.senha = None
        mod = k.GetModuleHandleW(None)
        hk = u.SetWindowsHookExW(self.WH_KEYBOARD_LL, self._kb, mod, 0)
        hm = None if self.so_leitor else u.SetWindowsHookExW(self.WH_MOUSE_LL, self._ms, mod, 0)   # v9.0: mouse livre
        self.ganchos_ok = bool(hk and (hm or self.so_leitor))
        self.leitor_buf = ''; self.engolir = None
        pronto.set()
        try:
            msg = wt.MSG()
            while u.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0: pass
        finally:
            if hk: u.UnhookWindowsHookEx(hk)
            if hm: u.UnhookWindowsHookEx(hm)
            self.tid = None

    def _teclado(self, n, w, l):
        if n == 0:
            info = self.KBD.from_address(l)
            if not info.flags & 0x10 and self.so_leitor:    # v9.0: PC livre, só reconhece o leitor
                if self._leitor(w in (0x100, 0x104), info.vkCode, info.time): return 1
                return u.CallNextHookEx(None, n, w, l)
            if not info.flags & 0x10:                       # tecla física (não injetada)
                baixo = w in (0x100, 0x104); vk = info.vkCode
                if vk in (0x11, 0xA2, 0xA3): self.ctrl = baixo
                elif vk in (0x10, 0xA0, 0xA1): self.shift = baixo
                elif vk == 0x7B and baixo and self.ctrl and self.shift:
                    self.senha = ''; self.prazo = time.monotonic() + self.PRAZO_SENHA
                    self.ao_aviso('EMERGÊNCIA — digite a senha e aperte Enter (Esc cancela): ')
                elif baixo and self.senha is not None:
                    self._tecla_senha(vk)
                elif baixo and self.ctrl and vk == 0x0D and self.ao_finalizar:
                    # v8.47: Ctrl+Enter = Finalizar (pede no site, igual ao botão do celular).
                    self.bipe_buf = ''
                    threading.Thread(target=self.ao_finalizar, daemon=True).start()
                elif baixo and self.ao_bipe and not self.ctrl:
                    self._tecla_bipe(vk)
                return 1
        return u.CallNextHookEx(None, n, w, l)

    def _leitor(self, baixo, vk, t):
        """v9.0: o leitor de código de barras é um teclado que digita muito rápido e termina com Enter. Teclas com
        menos de leitor_ms entre elas formam o código; o Enter que fecha um código de 4+ caracteres é engolido (não
        chega ao programa da pessoa) e o código vai para o site. A digitação normal passa como sempre.
        Devolve True para engolir a tecla."""
        if not baixo:
            if self.engolir == vk: self.engolir = None; return True
            return False
        rapido = bool(self.leitor_buf) and (t - self.leitor_t) <= self.leitor_ms
        ch = None
        if 0x30 <= vk <= 0x39: ch = chr(vk)
        elif 0x60 <= vk <= 0x69: ch = str(vk - 0x60)
        elif 0x41 <= vk <= 0x5A: ch = chr(vk)                   # etiqueta L…
        if ch:
            self.leitor_buf = (self.leitor_buf if rapido else '')[:30] + ch; self.leitor_t = t
            return False
        if vk in (0x0D, 0x09) and rapido and len(self.leitor_buf) >= 4:
            cod, self.leitor_buf = self.leitor_buf[:20], ''
            self.engolir = vk
            if self.ao_bipe:
                threading.Thread(target=self.ao_bipe, args=(cod,), daemon=True).start()
            return True
        if vk not in (0x10, 0xA0, 0xA1): self.leitor_buf = ''  # Shift (L maiúsculo) não interrompe o código
        return False

    def _tecla_bipe(self, vk):
        """v8.41: leitor de código de barras do PC (é um teclado: números + Enter). Com o PC bloqueado as teclas não
        chegam ao Procfit; o código vai para o site como bipe (1 unidade), igual ao celular."""
        agora = time.monotonic()
        # v8.47: digitação à mão no teclado do PC (EAN ou etiqueta L): até 20 s entre as teclas (antes 2 s só dava
        # para o leitor). O que está sendo digitado aparece na janelinha; Esc apaga.
        if agora - self.bipe_t > 20: self.bipe_buf = ''         # sobra de tecla solta: recomeça
        self.bipe_t = agora
        if 0x30 <= vk <= 0x39: self.bipe_buf += chr(vk)
        elif 0x60 <= vk <= 0x69: self.bipe_buf += str(vk - 0x60)
        elif 0x41 <= vk <= 0x5A: self.bipe_buf += chr(vk)       # etiqueta L…
        elif vk in (0x0D, 0x09):                                # Enter (ou Tab, em alguns leitores)
            cod, self.bipe_buf = self.bipe_buf[:20], ''
            if len(cod) >= 3:
                try: self.ao_bipe(cod)
                except Exception: pass
        elif vk == 0x08: self.bipe_buf = self.bipe_buf[:-1]
        elif vk == 0x1B: self.bipe_buf = ''
        else: return
        if self.ao_digitando:
            try: self.ao_digitando(self.bipe_buf)
            except Exception: pass

    def _tecla_senha(self, vk):
        """Senha de emergência digitada com o PC bloqueado (as teclas não chegam a nenhum programa)."""
        if time.monotonic() > self.prazo:
            self.senha = None; self.ao_aviso(None); return
        if 0x30 <= vk <= 0x39 or 0x60 <= vk <= 0x69:               # números (em cima das letras ou teclado numérico)
            if len(self.senha) < 20: self.senha += str((vk - 0x30) if vk <= 0x39 else (vk - 0x60))
            self.ao_aviso('EMERGÊNCIA — digite a senha e aperte Enter (Esc cancela): ' + '•' * len(self.senha))
        elif vk == 0x08:                                            # Backspace
            self.senha = self.senha[:-1]
            self.ao_aviso('EMERGÊNCIA — digite a senha e aperte Enter (Esc cancela): ' + '•' * len(self.senha))
        elif vk == 0x1B:                                            # Esc
            self.senha = None; self.ao_aviso(None)
        elif vk == 0x0D:                                            # Enter
            import hashlib
            certa = hashlib.sha256(self.senha.encode()).hexdigest() == self.SENHA_SHA256
            self.senha = None
            if certa: threading.Thread(target=self.ao_emergencia, daemon=True).start()
            else: self.ao_aviso('Senha de emergência errada. O PC continua bloqueado. (Ctrl+Shift+F12 para tentar de novo)')

    def _mouse(self, n, w, l):
        if n == 0 and not self.MOUSE.from_address(l).flags & 0x1:   # mouse físico
            return 1
        return u.CallNextHookEx(None, n, w, l)


class Parada(Exception):
    """Erro que pausa a conferência no site, com a mensagem para o conferente."""


class TelaFechada(Parada):
    """v8.13: a tela procurada não está aberta no Procfit (o conector pode abri-la)."""


class Travado(Parada):
    """v8.14: o Procfit não respondeu a uma mensagem (travado ou ocupado). O conector espera ele voltar."""


class Interrompido(Exception):
    """v9.1: a busca dos itens de um pendente parou porque outra ação entrou na frente (volta a ela depois)."""


class JaConferida(Exception):
    """O romaneio já tem conferência no Procfit (número em .args[0]); ela foi aberta pelo Registro."""

class ItemRecusado(Exception):
    """v8.38: o Procfit recusou só este código (a mensagem já foi fechada): o item fica com erro e a conferência segue.
    v8.39: fora_romaneio = a mensagem dizia que o produto não pertence ao romaneio: pula o item (sem código interno)."""
    def __init__(self, msg='', fora_romaneio=False):
        super().__init__(msg); self.fora_romaneio = fora_romaneio


def cls(h):
    b = ctypes.create_unicode_buffer(256); u.GetClassNameW(h, b, 256); return b.value

def titulo(h):
    b = ctypes.create_unicode_buffer(256); u.GetWindowTextW(h, b, 256); return b.value

def pid(h):
    p = wt.DWORD(); u.GetWindowThreadProcessId(h, ctypes.byref(p)); return p.value

def rect(h):
    r = wt.RECT(); u.GetWindowRect(h, ctypes.byref(r)); return (r.left, r.top, r.right, r.bottom)

def visivel(h):
    return bool(u.IsWindow(h) and u.IsWindowVisible(h))

def filhos(h):
    out = []
    @EnumProc
    def cb(x, _): out.append(int(x)); return True
    u.EnumChildWindows(h, cb, 0); return out

def janelas_topo(p=None):
    out = []
    @EnumProc
    def cb(h, _):
        if p is None or pid(h) == p: out.append(int(h))
        return True
    u.EnumWindows(cb, 0); return out

def enviar(h, m, w=0, l=0, espera=1500):
    r = PTR()
    if not u.SendMessageTimeoutW(h, m, w, l, 2, espera, ctypes.byref(r)):
        raise Travado(f'O Procfit não respondeu (controle {cls(h)}). Confira se ele está travado.')
    return int(r.value)

def ler(h):
    n = min(enviar(h, WM_GETTEXTLENGTH), 4096); b = ctypes.create_unicode_buffer(n + 1)
    enviar(h, WM_GETTEXT, len(b), ctypes.cast(b, ctypes.c_void_p).value); return b.value

def tecla(h, vk):
    for tipo, lp in ((WM_KEYDOWN, 1), (WM_KEYUP, 0xC0000001)):
        if not u.PostMessageW(h, tipo, vk, lp):
            raise Parada('Não consegui enviar a tecla ao Procfit.')

def digitar(h, texto):
    for c in texto:
        enviar(h, WM_CHAR, ord(c), 1); time.sleep(0.015)

def digitar_fila(h, texto):
    """v8.58: letras pela FILA do Procfit (PostMessage), na mesma ordem do clique e dos BACKSPACE (também postados).
    O digitar() manda direto (SendMessage), que passa na frente da fila: com o Procfit ocupado depois de expandir a
    árvore, as letras chegavam antes do clique/BACKSPACE e eram apagadas (busca errada nas Funções/Consultas, 11/12)."""
    for c in texto:
        if not u.PostMessageW(h, WM_CHAR, ord(c), 1):
            raise Parada('Não consegui enviar as letras ao Procfit.')
        time.sleep(0.015)

def foco(janela):
    """Controle com o foco do teclado na thread do Procfit (só leitura).
    Só existe quando o Procfit é a janela da frente: por isso o conector o traz para a frente."""
    info = GUITHREADINFO(); info.cbSize = ctypes.sizeof(GUITHREADINFO)
    tid = u.GetWindowThreadProcessId(janela, None)
    return int(info.hwndFocus or 0) if u.GetGUIThreadInfo(tid, ctypes.byref(info)) else 0

u.GetAncestor.argtypes = [wt.HWND, wt.UINT]; u.GetAncestor.restype = wt.HWND
u.GetForegroundWindow.restype = wt.HWND
u.SetForegroundWindow.argtypes = [wt.HWND]; u.IsIconic.argtypes = [wt.HWND]; u.ShowWindow.argtypes = [wt.HWND, ctypes.c_int]
u.keybd_event.argtypes = [wt.BYTE, wt.BYTE, wt.DWORD, ctypes.c_size_t]

# ------------------------------------------------------------------ v9.0: área de trabalho oculta
# O Procfit do conector roda numa área de trabalho (desktop) do Windows que ninguém vê. As mensagens do Windows só
# passam entre janelas da mesma área: a thread que mexe no Procfit entra nela com entrar_area_oculta().
OCULTO = {'ligado': False, 'nome': 'ConectorOculto', 'hdesk': None}
_na_area = threading.local()
_trava_teclado = threading.Lock()
_mods_presos = set()                         # Ctrl/Shift "apertados" pelo conector (só valem no Procfit oculto)
_MOD_VKS = {0x10: (0x10, 0xA0), 0x11: (0x11, 0xA2), 0x12: (0x12, 0xA4)}
_EXT = {0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0x27, 0x28, 0x2D, 0x2E}   # PgUp..setas, Insert, Delete
u.CreateDesktopW.restype = wt.HANDLE
u.CreateDesktopW.argtypes = [wt.LPCWSTR, wt.LPCWSTR, ctypes.c_void_p, wt.DWORD, wt.DWORD, ctypes.c_void_p]
u.OpenDesktopW.restype = wt.HANDLE; u.OpenDesktopW.argtypes = [wt.LPCWSTR, wt.DWORD, wt.BOOL, wt.DWORD]
u.SetThreadDesktop.argtypes = [wt.HANDLE]
u.AttachThreadInput.argtypes = [wt.DWORD, wt.DWORD, wt.BOOL]
u.GetKeyboardState.argtypes = [ctypes.c_void_p]; u.SetKeyboardState.argtypes = [ctypes.c_void_p]
u.MapVirtualKeyW.argtypes = [wt.UINT, wt.UINT]; u.MapVirtualKeyW.restype = wt.UINT

def configurar_oculto(cfg):
    OCULTO['ligado'] = bool(cfg.get('procfit_oculto', True))
    OCULTO['nome'] = str(cfg.get('area_oculta') or 'ConectorOculto')

def area_oculta():
    if not OCULTO['hdesk']:
        h = u.OpenDesktopW(OCULTO['nome'], 0, False, 0x10000000) \
            or u.CreateDesktopW(OCULTO['nome'], None, None, 0, 0x10000000, None)        # GENERIC_ALL
        if not h: raise Parada(f'Não consegui criar a área de trabalho oculta do Procfit (erro {ctypes.get_last_error()}).')
        OCULTO['hdesk'] = h
    return OCULTO['hdesk']

def entrar_area_oculta():
    """Põe a thread atual na área oculta. Só numa thread sem janelas (a de trabalho, a do visualizador)."""
    if not OCULTO['ligado'] or getattr(_na_area, 'ok', False): return
    if not u.SetThreadDesktop(area_oculta()):
        raise Parada(f'Não consegui entrar na área oculta do Procfit (erro {ctypes.get_last_error()}).')
    _na_area.ok = True

class _STARTUPINFO(ctypes.Structure):
    _fields_ = [('cb', wt.DWORD), ('lpReserved', wt.LPWSTR), ('lpDesktop', wt.LPWSTR), ('lpTitle', wt.LPWSTR),
                ('x', wt.DWORD), ('y', wt.DWORD), ('cx', wt.DWORD), ('cy', wt.DWORD), ('cxc', wt.DWORD), ('cyc', wt.DWORD),
                ('fill', wt.DWORD), ('flags', wt.DWORD), ('show', wt.WORD), ('r2', wt.WORD), ('r3', ctypes.c_void_p),
                ('i', wt.HANDLE), ('o', wt.HANDLE), ('e', wt.HANDLE)]

class _PINFO(ctypes.Structure):
    _fields_ = [('hp', wt.HANDLE), ('ht', wt.HANDLE), ('pid', wt.DWORD), ('tid', wt.DWORD)]

k.CreateProcessW.argtypes = [wt.LPCWSTR, wt.LPWSTR, ctypes.c_void_p, ctypes.c_void_p, wt.BOOL, wt.DWORD,
                             ctypes.c_void_p, wt.LPCWSTR, ctypes.POINTER(_STARTUPINFO), ctypes.POINTER(_PINFO)]

_AREAS = {}                                   # v9.10: outras áreas ocultas (a do Estoque) → handle

def area_nomeada(nome):
    """v9.10: área de trabalho oculta com outro nome (a do Procfit do Estoque)."""
    if nome == OCULTO['nome']: return area_oculta()
    if nome not in _AREAS:
        h = u.OpenDesktopW(nome, 0, False, 0x10000000) or u.CreateDesktopW(nome, None, None, 0, 0x10000000, None)
        if not h: raise Parada(f'Não consegui criar a área oculta "{nome}" (erro {ctypes.get_last_error()}).')
        _AREAS[nome] = h
    return _AREAS[nome]

def entrar_area(nome):
    """v9.10: põe a thread atual na área `nome` (só numa thread sem janelas)."""
    if getattr(_na_area, 'nome', None) == nome: return
    if getattr(_na_area, 'ok', False) or getattr(_na_area, 'nome', None):
        raise Parada('Esta thread já está em outra área oculta.')
    if not u.SetThreadDesktop(area_nomeada(nome)):
        raise Parada(f'Não consegui entrar na área oculta "{nome}" (erro {ctypes.get_last_error()}).')
    _na_area.nome = nome

def abrir_na_area_oculta(exe, nome=None):
    """Abre o programa na área oculta (o Procfit do conector; v9.10: `nome` = outra área). Devolve o pid."""
    nome = nome or OCULTO['nome']
    area_nomeada(nome)
    si = _STARTUPINFO(); si.cb = ctypes.sizeof(si); si.lpDesktop = 'WinSta0\\' + nome
    pi = _PINFO(); cmd = ctypes.create_unicode_buffer(f'"{exe}"')
    if not k.CreateProcessW(str(exe), cmd, None, None, False, 0, None, str(Path(exe).parent), ctypes.byref(si), ctypes.byref(pi)):
        raise Parada(f'Não consegui abrir o Procfit na área oculta (erro {ctypes.get_last_error()}).')
    k.CloseHandle(pi.hp); k.CloseHandle(pi.ht)
    return pi.pid

def thread_procfit():
    """Thread das janelas do Procfit na área da thread atual (menu, login ou a aplicação)."""
    tops = [h for h in janelas_topo() if cls(h) in ('TFMenu', 'TFAcesso') and visivel(h)] \
        or [h for h in janelas_topo() if cls(h) == 'TApplication' and 'PROCFIT' in titulo(h).upper()]
    return u.GetWindowThreadProcessId(tops[0], None) if tops else 0

def alvo_teclado():
    """(thread, controle com o cursor) do Procfit — vale também com ele escondido (GetGUIThreadInfo)."""
    tid = thread_procfit()
    if not tid: raise Parada('O Procfit do conector não está aberto.')
    info = GUITHREADINFO(); info.cbSize = ctypes.sizeof(GUITHREADINFO)
    alvo = int(info.hwndFocus or info.hwndActive or 0) if u.GetGUIThreadInfo(tid, ctypes.byref(info)) else 0
    if not alvo: raise Parada('O Procfit do conector não tem nenhum campo com o cursor para receber a tecla.')
    return tid, alvo

def _nulo(h, ms=3000):
    r = PTR(); u.SendMessageTimeoutW(h, 0, 0, 0, 2, ms, ctypes.byref(r))   # WM_NULL: espera a fila do Procfit andar

def tecla_dirigida(vk, mods=()):
    """v9.0: tecla só para o Procfit (sem teclado de verdade). Com Ctrl/Shift: liga o estado deles SÓ na thread do
    Procfit (AttachThreadInput + SetKeyboardState), posta a tecla, espera a fila andar e devolve o estado."""
    tid, alvo = alvo_teclado()
    scan = u.MapVirtualKeyW(vk, 0) & 0xFF
    lp = 1 | (scan << 16) | ((1 << 24) if vk in _EXT else 0)
    with _trava_teclado:
        eu = k.GetCurrentThreadId(); preso = False
        if mods:
            if not u.AttachThreadInput(eu, tid, True):
                raise Parada(f'Não consegui mandar Ctrl/Shift ao Procfit (erro {ctypes.get_last_error()}).')
            preso = True
        try:
            if preso:
                kb = (ctypes.c_ubyte * 256)(); u.GetKeyboardState(kb); orig = bytes(kb)
                for m in mods:
                    for v in _MOD_VKS.get(m, ()): kb[v] = 0x80
                u.SetKeyboardState(kb)
            if not u.PostMessageW(alvo, WM_KEYDOWN, vk, lp) or not u.PostMessageW(alvo, WM_KEYUP, vk, lp | 0xC0000000):
                raise Parada('Não consegui enviar a tecla ao Procfit.')
            if preso:
                _nulo(alvo); time.sleep(0.05); _nulo(alvo)     # a tecla já foi tratada antes de soltar o Ctrl/Shift
                u.SetKeyboardState((ctypes.c_ubyte * 256).from_buffer_copy(orig))
        finally:
            if preso: u.AttachThreadInput(eu, tid, False)

u.IsWindowEnabled.argtypes = [wt.HWND]

def char_dirigido(c):
    """v9.0: letra (WM_CHAR) no campo com o cursor do Procfit (visualizador)."""
    _, alvo = alvo_teclado()
    u.PostMessageW(alvo, WM_CHAR, ord(c), 1)

def teclado(vk, flags=0):
    """Igual ao keybd_event do Windows; com o Procfit oculto, vai só para ele (Ctrl/Shift ficam guardados
    até a próxima tecla)."""
    if not OCULTO['ligado']:
        u.keybd_event(vk, 0, flags, 0); return
    if vk in _MOD_VKS:
        if flags & 2: _mods_presos.discard(vk)
        else: _mods_presos.add(vk)
        return
    if flags & 2: return                                       # a tecla dirigida já manda o "soltar"
    try:
        tecla_dirigida(vk, tuple(_mods_presos))
    except Exception:
        _mods_presos.clear(); raise

def para_frente(janela):
    """Traz a janela principal do Procfit para a frente (o TAB do Procfit só anda com ela ativa).
    v9.0: com o Procfit oculto não há "frente": as teclas vão dirigidas a ele."""
    raiz = u.GetAncestor(janela, 2)
    if OCULTO['ligado']:
        if u.IsIconic(raiz): u.ShowWindow(raiz, 9)
        return
    fg = u.GetForegroundWindow()
    if fg and pid(fg) == pid(raiz): return
    if u.IsIconic(raiz): u.ShowWindow(raiz, 9)
    u.keybd_event(0x12, 0, 0, 0); u.keybd_event(0x12, 0, 2, 0)   # ALT solto: o Windows libera a troca de janela
    u.SetForegroundWindow(raiz)
    fim = time.monotonic() + 2
    while time.monotonic() < fim:
        fg = u.GetForegroundWindow()
        if fg and pid(fg) == pid(raiz): time.sleep(0.2); return
        time.sleep(0.05)
    raise Parada('Não consegui trazer o Procfit para a frente. Clique nele uma vez e toque em Retomar.')

def ativar_mdi(h):
    """Deixa a tela `h` (filha do MDIClient) como a tela ativa do Procfit, como clicar na aba dela."""
    cliente = u.GetParent(h)
    if cls(cliente) != 'MDIClient': return
    if enviar(cliente, WM_MDIGETACTIVE) == h: return
    enviar(cliente, WM_MDIACTIVATE, h, 0)
    fim = time.monotonic() + 3
    while time.monotonic() < fim and enviar(cliente, WM_MDIGETACTIVE) != h: time.sleep(0.1)
    if enviar(cliente, WM_MDIGETACTIVE) != h:
        raise Parada(f'Não consegui trocar o Procfit para a tela "{titulo(h)}".')
    time.sleep(0.5)

def atalho_ctrl(letra):
    """Ctrl+letra como teclado de verdade (o Procfit confere se o Ctrl está apertado). Passa pelo bloqueio do PC."""
    if letra.lower() == 'e':                                   # v9.9: Ctrl+E = Excluir o registro inteiro
        raise Parada('Bloqueado: o conector ia apertar Ctrl+E (Excluir registro) no Procfit. Nada foi feito.')
    vk = ord(letra.upper())
    if OCULTO['ligado']:
        tecla_dirigida(vk, (0x11,)); return
    u.keybd_event(0x11, 0, 0, 0); time.sleep(0.05)
    u.keybd_event(vk, 0, 0, 0); time.sleep(0.05); u.keybd_event(vk, 0, 2, 0)
    time.sleep(0.05); u.keybd_event(0x11, 0, 2, 0)

# v9.9 (exploração de 14/12/2026): botões da barra das telas de cadastro (TFExecute) que o conector NUNCA aperta.
# Posição x do centro, relativa à tela (a mesma régua de botao_lupa=35, botao_gravar=187…; um botão a cada ~51 px).
# "Copiar registro" gera um número novo na hora, mesmo sem gravar; Excluir apaga o registro inteiro.
BOTOES_PROIBIDOS = {289: 'Excluir (−)', 655: 'E-mail', 811: 'Copiar registro (seta curva →)',
                    915: 'EDI Exportação', 965: 'EDI Importação'}

def clicar(raiz, x, y):
    """Clique dirigido no ponto (x, y) da tela: vai para o controle visível mais interno; o mouse não se move."""
    if cls(raiz) == 'TFExecute':                               # v9.9: trava dos botões perigosos da barra
        r0 = rect(raiz); dx, dy = x - r0[0], y - r0[1]
        if 76 <= dy <= 112:
            for bx, nome in BOTOES_PROIBIDOS.items():
                if abs(dx - bx) <= 22:
                    raise Parada(f'Bloqueado: o conector ia apertar o botão "{nome}" da barra do Procfit '
                                 f'(x={dx}, y={dy} na tela "{titulo(raiz)}"). Nada foi feito.')
    if getattr(_na_area, 'so_estoque', False):                 # v9.10: Procfit do Estoque só consulta o estoque
        c = cls(raiz)
        if c not in ('TFExecute_Cons', 'TFFuncoes_Cons', 'TFMenu', 'TFAcesso'):
            raise Parada(f'Bloqueado: no Procfit do Estoque o conector só usa a consulta de estoque (ia clicar em {c}).')
        if c == 'TFExecute_Cons' and 70 <= y <= 112 and not any(abs(x - bx) <= 15 and abs(y - by) <= 15 for bx, by in _na_area.botoes_ok):
            raise Parada(f'Bloqueado: no Procfit do Estoque só a seta verde e a seta azul podem ser apertadas (x={x}, y={y}).')
    alvo = raiz
    while True:
        dentro = [c for c in filhos(alvo) if u.GetParent(c) == alvo and visivel(c)
                  and rect(c)[0] <= x < rect(c)[2] and rect(c)[1] <= y < rect(c)[3]]
        if not dentro: break
        alvo = dentro[0]
    r = rect(alvo); lp = ((y - r[1]) << 16) | ((x - r[0]) & 0xFFFF)
    u.PostMessageW(alvo, WM_MOUSEMOVE, 0, lp); u.PostMessageW(alvo, WM_LBUTTONDOWN, 1, lp)
    time.sleep(0.08); u.PostMessageW(alvo, WM_LBUTTONUP, 0, lp)
    return alvo

def tecla_real(vk):
    """v8.18: tecla como teclado de verdade (vai para a janela da frente; passa pelo bloqueio do PC).
    v9.0: com o Procfit oculto vai dirigida a ele (teclado())."""
    teclado(vk, 0); time.sleep(0.03); teclado(vk, 2)

class _BMI(ctypes.Structure):
    _fields_ = [('biSize', wt.DWORD), ('biWidth', ctypes.c_long), ('biHeight', ctypes.c_long), ('biPlanes', wt.WORD),
                ('biBitCount', wt.WORD), ('biCompression', wt.DWORD), ('biSizeImage', wt.DWORD),
                ('a', ctypes.c_long), ('b', ctypes.c_long), ('c', wt.DWORD), ('d', wt.DWORD)]

_g = ctypes.WinDLL('gdi32')
u.GetWindowDC.argtypes = [wt.HWND]; u.GetWindowDC.restype = wt.HDC
u.ReleaseDC.argtypes = [wt.HWND, wt.HDC]; u.PrintWindow.argtypes = [wt.HWND, wt.HDC, wt.UINT]
_g.CreateCompatibleDC.argtypes = [wt.HDC]; _g.CreateCompatibleDC.restype = wt.HDC
_g.CreateCompatibleBitmap.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int]; _g.CreateCompatibleBitmap.restype = wt.HBITMAP
_g.SelectObject.argtypes = [wt.HDC, wt.HGDIOBJ]; _g.SelectObject.restype = wt.HGDIOBJ
_g.DeleteObject.argtypes = [wt.HGDIOBJ]; _g.DeleteDC.argtypes = [wt.HDC]
_g.GetDIBits.argtypes = [wt.HDC, wt.HBITMAP, wt.UINT, wt.UINT, ctypes.c_void_p, ctypes.c_void_p, wt.UINT]

def foto(janela):
    """(largura, altura, pixels BGRA de cima para baixo) da janela inteira, por PrintWindow (não precisa estar na frente)."""
    g = _g; r = rect(janela); w, h = r[2] - r[0], r[3] - r[1]
    if w <= 0 or h <= 0: return 0, 0, b''
    hdc = u.GetWindowDC(janela); mdc = g.CreateCompatibleDC(hdc); bmp = g.CreateCompatibleBitmap(hdc, w, h)
    try:
        g.SelectObject(mdc, bmp); u.PrintWindow(janela, mdc, 2)
        bi = _BMI(); bi.biSize = ctypes.sizeof(_BMI); bi.biWidth = w; bi.biHeight = -h; bi.biPlanes = 1; bi.biBitCount = 32
        buf = ctypes.create_string_buffer(w * h * 4); g.GetDIBits(mdc, bmp, 0, h, buf, ctypes.byref(bi), 0)
    finally:
        g.DeleteObject(bmp); g.DeleteDC(mdc); u.ReleaseDC(janela, hdc)
    return w, h, buf.raw

def linha_tem_texto(janela, x0, y0, x1, y1, minimo=12):
    """v8.18: "foto" (PrintWindow) de um retângulo da janela; True se houver texto nele, isto é, pixels bem diferentes
    da cor de fundo (a cor mais comum). A grade da Consulta não deixa ler o texto: é assim que se vê o resultado."""
    w, h, dados = foto(janela)
    if not w: return False
    cores = []
    for y in range(max(0, y0), min(h, y1)):
        for x in range(max(0, x0), min(w, x1)):
            i = (y * w + x) * 4; cores.append((dados[i], dados[i + 1], dados[i + 2]))
    if not cores: return False
    fundo = max(set(cores), key=cores.count)
    return sum(1 for c in cores if sum(abs(a - b) for a, b in zip(c, fundo)) > 120) >= minimo

# v8.19: OCR do próprio Windows 10 (Windows.Media.Ocr), chamado pelo PowerShell. As grades do Procfit não deixam
# ler o texto das células (nem WM_GETTEXT nem Ctrl+C): é lendo a "foto" que o conector acha a linha do produto.
OCR_PS = r'''param([string]$Imagem)
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
$null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
$null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Foundation, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Await($op, [Type]$t) { $task = $asTask.MakeGenericMethod($t).Invoke($null, @($op)); $task.Wait(-1) | Out-Null; $task.Result }
$f = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($Imagem)) ([Windows.Storage.StorageFile])
$s = Await ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
$d = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder])
$b = Await ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$e = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
if (-not $e) { 'SEM_OCR'; exit 2 }
$r = Await ($e.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
$s.Dispose()
foreach ($l in $r.Lines) { foreach ($w in $l.Words) { $q = $w.BoundingRect
  "{0}`t{1}`t{2}`t{3}" -f [int]$q.X, [int]$q.Y, [int]$q.Height, $w.Text } }
'''

def ler_tela(janela, x0, y0, x1, y1, escala=3, margem=0):
    """v8.19: lê o texto do retângulo (x0, y0)-(x1, y1) da janela (coordenadas relativas a ela) com o OCR do Windows.
    Devolve [(x, y, texto)] por palavra: x da borda esquerda e y do meio da palavra, em coordenadas da janela.
    v8.26: margem = pixels brancos em volta do recorte (o OCR perde dígito encostado na borda e "1" sozinho)."""
    w, h, d = foto(janela)
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    if x1 <= x0 or y1 <= y0: return []
    m = max(0, int(margem))
    lw, lh = (x1 - x0 + 2 * m) * escala, (y1 - y0 + 2 * m) * escala; passo = (lw * 3 + 3) & ~3
    branco = b'\xff\xff\xff' * (m * escala)
    vazia = (b'\xff\xff\xff' * lw + b'\0' * (passo - lw * 3))
    linhas = [vazia] * (m * escala)
    for y in range(y1 - 1, y0 - 1, -1):                           # BMP: de baixo para cima, 24 bits
        lin = bytearray(branco)
        for x in range(x0, x1):
            i = (y * w + x) * 4; lin += d[i:i + 3] * escala
        lin += branco
        lin += b'\0' * (passo - len(lin)); linhas.extend([bytes(lin)] * escala)
    linhas += [vazia] * (m * escala)
    x0 -= m; y0 -= m
    corpo = b''.join(linhas)
    cab = b'BM' + (54 + len(corpo)).to_bytes(4, 'little') + b'\0\0\0\0' + (54).to_bytes(4, 'little')
    cab += (40).to_bytes(4, 'little') + lw.to_bytes(4, 'little') + lh.to_bytes(4, 'little') + (1).to_bytes(2, 'little')
    cab += (24).to_bytes(2, 'little') + b'\0' * 24
    import tempfile
    pasta = Path(tempfile.gettempdir()); img = pasta / f'conector_ocr_{os.getpid()}.bmp'; ps = pasta / 'conector_ocr.ps1'
    img.write_bytes(cab + corpo)
    if not ps.exists() or ps.read_text(encoding='utf-8-sig') != OCR_PS: ps.write_text(OCR_PS, encoding='utf-8-sig')
    try:
        r = subprocess.run(['powershell', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', str(ps), str(img)],
                           capture_output=True, timeout=60, creationflags=0x08000000)
    except subprocess.TimeoutExpired:
        raise Parada('A leitura da tela (OCR do Windows) demorou demais.') from None
    saida = r.stdout.decode('utf-8', 'replace') if b'\0' not in r.stdout else r.stdout.decode('utf-16-le', 'replace')
    if 'SEM_OCR' in saida: raise Parada('O OCR do Windows não está disponível neste PC (idioma sem reconhecimento de texto).')
    if r.returncode != 0: raise Parada(f'A leitura da tela (OCR do Windows) falhou: {r.stderr.decode("cp850", "replace")[:300]}')
    out = []
    for l in saida.splitlines():
        p = l.split('\t')
        if len(p) == 4 and p[0].lstrip('-').isdigit():
            px, py, ph = int(p[0]), int(p[1]), int(p[2])
            out.append((x0 + px // escala, y0 + (py + ph // 2) // escala, p[3].strip()))
    return out

# v8.27: dígitos da fonte das grades do Procfit (sem suavização: o desenho é sempre igual, pixel a pixel).
# O OCR do Windows trocava "3" por "a", "5" por "6" e pulava linhas; a comparação de pixels não erra.
_DIG = {
    '1': '..#/.##/###/..#/..#/..#/..#/..#/..#/..#',
    '7': '#####/....#/...#./...#./..#../..#../..#../.#.../.#.../.#...',
    '0': '.###./##.##/#...#/#...#/#...#/#...#/#...#/#...#/##.##/.###.',
    '8': '.###./#...#/#...#/#...#/.###./#...#/#...#/#...#/#...#/.###.',
    '5': '.####/.#.../#..../#..../####./#...#/....#/....#/#...#/.###.',
    '3': '.###./#...#/....#/....#/..##./....#/....#/....#/#...#/.###.',
    '2': '..###./.#...#/.#...#/.....#/.....#/....#./...#../..#.../.#..../######',
    '9': '.###./#...#/#...#/#...#/#...#/.##.#/....#/....#/#..##/.###.',
    '6': '.###./##..#/#..../#..../#.##./#...#/#...#/#...#/#...#/.###.',
    '4': '....#./...##./...##./..#.#./....#./.#..#./#...#./######/....#./....#.',
}
DIGITOS = {v: k for k, v in _DIG.items()}

def ler_digitos(janela, x0, x1, y0, y1):
    """v8.27: lê números de uma coluna da grade comparando os pixels de cada dígito com DIGITOS.
    Fundo de cada linha = cor mais comum dela (vale para linha selecionada, texto claro no azul).
    Devolve {y do meio da linha: texto, ou None se algum desenho não é dígito conhecido}."""
    w, h, d = foto(janela)
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    lum = lambda x, y: (d[(y * w + x) * 4] + d[(y * w + x) * 4 + 1] + d[(y * w + x) * 4 + 2]) // 3
    fundo = {}
    for y in range(y0, y1):
        cont = {}
        for x in range(x0, x1): v = lum(x, y) // 16; cont[v] = cont.get(v, 0) + 1
        fundo[y] = max(cont, key=cont.get) * 16 + 8
    # Fundo claro: tinta = pixel escuro (< 110, o mesmo limite com que os desenhos foram tirados; o cinza da
    # suavização das bordas fica de fora). Fundo escuro (linha selecionada): tinta = pixel claro.
    tinta = lambda x, y: lum(x, y) < 110 if fundo[y] >= 128 else lum(x, y) > 200
    ys = [y for y in range(y0, y1) if any(tinta(x, y) for x in range(x0, x1))]
    bandas = []
    for y in ys:
        if bandas and y == bandas[-1][1] + 1: bandas[-1][1] = y
        else: bandas.append([y, y])
    out = {}
    for ya, yb in bandas:
        if yb - ya < 5 or yb - ya > 16: continue             # linha da grade / não é texto de uma linha
        xs = [x for x in range(x0, x1) if any(tinta(x, y) for y in range(ya, yb + 1))]
        gs = []
        for x in xs:
            if gs and x == gs[-1][1] + 1: gs[-1][1] = x
            else: gs.append([x, x])
        txt = ''
        for xa, xb in gs:
            b = '/'.join(''.join('#' if tinta(x, y) else '.' for x in range(xa, xb + 1)) for y in range(ya, yb + 1))
            ch = DIGITOS.get(b)
            if ch is None: txt = None; break
            txt += ch
        out[(ya + yb) // 2] = txt or None
    return out

# v8.38: letras e números das grades lidos pelos pixels, com modelos desenhados na fonte da grade (Arial 13 px,
# achada comparando com _DIG). O OCR trocava letras de lote ("B9793C" → "39793c") e até concordava no erro.
_g.CreateFontW.restype = wt.HFONT
_g.CreateFontW.argtypes = [ctypes.c_int] * 5 + [wt.DWORD] * 8 + [wt.LPCWSTR]
_g.TextOutW.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int, wt.LPCWSTR, ctypes.c_int]
_g.SetBkColor.argtypes = [wt.HDC, wt.COLORREF]; _g.SetTextColor.argtypes = [wt.HDC, wt.COLORREF]
_g.PatBlt.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, wt.DWORD]
u.GetDC.restype = wt.HDC; u.GetDC.argtypes = [wt.HWND]
LETRAS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ/-.'
_MODELOS = None

def _desenhar(nome, alt, q, textos, fundo=0xFFFFFF, letra=0, claro=False):
    """{texto: pixels de tinta (x, y)} desenhando cada texto com GDI na fonte pedida (cores COLORREF; claro = tinta é o\r
    pixel claro, como texto branco na linha selecionada)."""
    f = _g.CreateFontW(alt, 0, 0, 0, 400, 0, 0, 0, 0, 0, 0, q, 0, nome)
    sdc = u.GetDC(None); dc = _g.CreateCompatibleDC(sdc); W = H = 40
    bmp = _g.CreateCompatibleBitmap(sdc, W, H); _g.SelectObject(dc, bmp); _g.SelectObject(dc, f)
    out = {}
    try:
        for t in textos:
            _g.SetBkColor(dc, fundo); _g.SetTextColor(dc, letra)
            _g.ExtTextOutW(dc, 0, 0, 2, ctypes.byref(wt.RECT(0, 0, W, H)), None, 0, None)          # ETO_OPAQUE: pinta o fundo
            _g.TextOutW(dc, 5, 5, t, len(t))
            bi = _BMI(); bi.biSize = ctypes.sizeof(_BMI); bi.biWidth = W; bi.biHeight = -H; bi.biPlanes = 1; bi.biBitCount = 32
            buf = ctypes.create_string_buffer(W * H * 4); _g.GetDIBits(dc, bmp, 0, H, buf, ctypes.byref(bi), 0); d = buf.raw
            lm = lambda x, y: (d[(y*W+x)*4] + d[(y*W+x)*4+1] + d[(y*W+x)*4+2]) // 3
            out[t] = {(x, y) for y in range(H) for x in range(W) if (lm(x, y) > 200 if claro else lm(x, y) < 110)}
    finally:
        _g.DeleteObject(bmp); _g.DeleteDC(dc); u.ReleaseDC(None, sdc); _g.DeleteObject(f)
    return out

_g.ExtTextOutW.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int, wt.UINT, ctypes.c_void_p, wt.LPCWSTR, wt.UINT, ctypes.c_void_p]
_MODELOS_COR = {}

def modelos_letras(cor=None):
    """[(letra, pixels relativos ao topo das maiúsculas, largura)] na fonte cujos dígitos batem com _DIG.
    cor = (r, g, b) do fundo escuro da linha selecionada: modelos de letra branca sobre essa cor."""
    if cor is not None:
        fonte = modelos_letras() and _MODELOS_COR['fonte']
        if cor not in _MODELOS_COR:
            ref = cor[0] | (cor[1] << 8) | (cor[2] << 16)
            ds = _desenhar(*fonte, ['H'] + list(LETRAS), fundo=ref, letra=0xFFFFFF, claro=True)
            topo = min(y for _, y in ds['H']); out = []
            for ch in LETRAS:
                p = ds[ch]
                if not p: continue
                x0 = min(x for x, _ in p); pts = frozenset((x - x0, y - topo) for x, y in p)
                out.append((ch, pts, max(x for x, _ in pts) + 1))
            out.sort(key=lambda t: -len(t[1])); _MODELOS_COR[cor] = out
        return _MODELOS_COR[cor]
    global _MODELOS
    if _MODELOS is not None: return _MODELOS
    def padrao(p):
        xs, ys = [x for x, _ in p], [y for _, y in p]
        return '/'.join(''.join('#' if (x, y) in p else '.' for x in range(min(xs), max(xs) + 1)) for y in range(min(ys), max(ys) + 1))
    melhor = None
    for nome in ('Arial', 'Tahoma', 'MS Sans Serif', 'Segoe UI', 'Verdana'):
        for alt in range(-11, -16, -1):
            for q in (0, 3, 4, 5):
                ds = _desenhar(nome, alt, q, list(_DIG))
                ok = sum(1 for k, v in _DIG.items() if ds[k] and padrao(ds[k]) == v)
                if not melhor or ok > melhor[0]: melhor = (ok, nome, alt, q)
                if ok == len(_DIG): break
            if melhor[0] == len(_DIG): break
        if melhor[0] == len(_DIG): break
    if melhor[0] < len(_DIG): raise Parada('Não achei a fonte das grades do Procfit para ler Lote e Validade.')
    _MODELOS_COR['fonte'] = (melhor[1], melhor[2], melhor[3])
    ds = _desenhar(melhor[1], melhor[2], melhor[3], ['H'] + list(LETRAS)); topo = min(y for _, y in ds['H'])
    out = []
    for ch in LETRAS:
        p = ds[ch]
        if not p: continue
        x0 = min(x for x, _ in p); pts = frozenset((x - x0, y - topo) for x, y in p)
        out.append((ch, pts, max(x for x, _ in pts) + 1))
    out.sort(key=lambda t: -len(t[1]))
    _MODELOS = out
    return out

def ler_texto_px(janela, x0, x1, y0, y1):
    """v8.38: lê o texto (maiúsculas, números, / - .) de uma coluna da grade comparando os pixels com os modelos.
    Letras encostadas são separadas tentando cada modelo (a última coluna pode ser dividida). Só aceita uma leitura
    única e completa: {y do meio da linha: texto, ou None}."""
    mod = modelos_letras()
    w, h, d = foto(janela)
    x0, y0, x1, y1 = max(0, x0), max(0, y0), min(w, x1), min(h, y1)
    lum = lambda x, y: (d[(y * w + x) * 4] + d[(y * w + x) * 4 + 1] + d[(y * w + x) * 4 + 2]) // 3
    linha = {}
    for y in range(y0, y1):
        cont = {}
        for x in range(x0, x1): v = lum(x, y) // 16; cont[v] = cont.get(v, 0) + 1
        linha[y] = cont
    # Fundo = cor mais comum na linha e nas 3 de cima e de baixo (uma linha como a base do "2028" tem mais tinta
    # que fundo e virava "fundo escuro").
    fundo = {}
    for y in range(y0, y1):
        cont = {}
        for yy in range(max(y0, y - 3), min(y1, y + 4)):
            for k, n in linha[yy].items(): cont[k] = cont.get(k, 0) + n
        fundo[y] = max(cont, key=cont.get) * 16 + 8
    tinta = lambda x, y: lum(x, y) < 110 if fundo[y] >= 128 else lum(x, y) > 200
    ys = [y for y in range(y0, y1) if any(tinta(x, y) for x in range(x0, x1))]
    bandas = []
    for y in ys:
        if bandas and y <= bandas[-1][1] + 2: bandas[-1][1] = y
        else: bandas.append([y, y])
    res = {}
    for ya, yb in bandas:
        if yb - ya < 5 or yb - ya > 16: continue
        ink = frozenset((x, y) for y in range(max(y0, ya - 1), min(y1, yb + 2)) for x in range(x0, x1) if tinta(x, y))
        mod = modelos_letras()
        if fundo[(ya + yb) // 2] < 128:                       # linha selecionada: letra branca no azul
            cores = {}
            for x in range(x0, x1):
                i = (((ya + yb) // 2) * w + x) * 4; k = (d[i + 2], d[i + 1], d[i]); cores[k] = cores.get(k, 0) + 1
            mod = modelos_letras(max(cores, key=cores.get))
        achados = set()
        def busca(rest, txt, folga, prof=0):
            if len(achados) > 1 or prof > 40: return
            if not rest: achados.add(txt); return
            s = min(x for x, _ in rest)
            for ch, pts, wc in mod:
                for oy in (0, -1, 1):
                    alvo = {(s + dx, ya + oy + dy) for dx, dy in pts}
                    if not alvo <= ink: continue
                    ate = s + wc - 1 - (1 if folga and wc >= 3 else 0)
                    if any(s <= x <= ate and (x, y) not in alvo for x, y in rest): continue
                    busca(rest - alvo, txt + ch, folga, prof + 1)
                    break
        for folga in (False, True):
            achados.clear(); busca(ink, '', folga)
            if len(achados) == 1: break
        res[(ya + yb) // 2] = achados.pop() if len(achados) == 1 else None
    return res

def codigo(v):
    """Código de produto sem zeros à esquerda (e sem ".0")."""
    return re.sub(r'^0+(?=\d)', '', re.sub(r'\.0+$', '', str(v or '').strip()))

def duplo_clique(raiz, x, y):
    """v8.18: dois cliques dirigidos no ponto (x, y) da tela (como clicar(), com WM_LBUTTONDBLCLK no 2º)."""
    alvo = clicar(raiz, x, y); time.sleep(0.05)
    r = rect(alvo); lp = ((y - r[1]) << 16) | ((x - r[0]) & 0xFFFF)
    u.PostMessageW(alvo, 0x203, 1, lp); time.sleep(0.05); u.PostMessageW(alvo, WM_LBUTTONUP, 0, lp)
    return alvo

u.SetCursorPos.argtypes = [ctypes.c_int, ctypes.c_int]
u.ScreenToClient.argtypes = [wt.HWND, ctypes.POINTER(wt.POINT)]

def arrastar(alvo, x0, y, x1, passos=25):
    """v8.13: arrasta com o botão esquerdo de (x0, y) até (x1, y) (coordenadas de tela) por mensagens dirigidas.
    A grade do Procfit decide onde soltar pela posição do ponteiro do Windows: ele acompanha o arrasto
    (sem clique físico) e volta para onde estava no fim."""
    def lp(x):
        p = wt.POINT(x, y); u.ScreenToClient(alvo, ctypes.byref(p)); return ((p.y & 0xFFFF) << 16) | (p.x & 0xFFFF)
    antes = wt.POINT(); u.GetCursorPos(ctypes.byref(antes))
    try:
        u.SetCursorPos(x0, y); time.sleep(0.05)
        u.PostMessageW(alvo, WM_MOUSEMOVE, 0, lp(x0)); time.sleep(0.1)
        u.PostMessageW(alvo, WM_LBUTTONDOWN, 1, lp(x0)); time.sleep(0.3)
        for i in range(1, passos + 1):
            x = x0 + (x1 - x0) * i // passos
            u.SetCursorPos(x, y); u.PostMessageW(alvo, WM_MOUSEMOVE, 1, lp(x)); time.sleep(0.04)
        time.sleep(0.3)
        u.PostMessageW(alvo, WM_LBUTTONUP, 0, lp(x1)); time.sleep(0.5)
    finally:
        u.SetCursorPos(antes.x, antes.y)

def ler_clipboard():
    for _ in range(15):
        if u.OpenClipboard(None): break
        time.sleep(0.1)
    else:
        raise Parada('A área de transferência está ocupada por outro programa.')
    try:
        h = u.GetClipboardData(CF_UNICODETEXT)
        if not h: return ''
        p = k.GlobalLock(h)
        try: return ctypes.wstring_at(p)
        finally: k.GlobalUnlock(h)
    finally:
        u.CloseClipboard()

def limpar_clipboard():
    if u.OpenClipboard(None):
        try: u.EmptyClipboard()
        finally: u.CloseClipboard()

u.SetClipboardData.argtypes = [wt.UINT, wt.HANDLE]; u.SetClipboardData.restype = wt.HANDLE
k.GlobalAlloc.argtypes = [wt.UINT, ctypes.c_size_t]; k.GlobalAlloc.restype = wt.HGLOBAL

_trava_clipboard = threading.RLock()   # v9.10: o Procfit do Estoque e o dos romaneios nunca copiam ao mesmo tempo

def guardar_clipboard():
    """v9.0: texto que a pessoa tinha copiado (o conector usa a área de transferência para ler listas)."""
    try: return ler_clipboard() or None
    except Exception: return None

def devolver_clipboard(texto):
    """v9.0: põe de volta o texto que a pessoa tinha copiado."""
    if not texto: return
    for _ in range(15):
        if u.OpenClipboard(None): break
        time.sleep(0.1)
    else: return
    try:
        u.EmptyClipboard()
        dados = ctypes.create_unicode_buffer(texto); tam = ctypes.sizeof(dados)
        h = k.GlobalAlloc(0x0002, tam)                          # GMEM_MOVEABLE
        p = k.GlobalLock(h); ctypes.memmove(p, dados, tam); k.GlobalUnlock(h)
        u.SetClipboardData(CF_UNICODETEXT, h)
    finally:
        u.CloseClipboard()


def tabela_tsv(texto):
    """v8.38: cópia da seta azul de uma consulta (cabeçalho, às vezes linha em branco, linhas com TAB) →
    lista de dicionários com o nome da coluna em minúsculas."""
    linhas = [l for l in texto.replace('\r', '').split('\n') if l.strip()]
    if not linhas: return []
    cab = [c.strip().lower() for c in linhas[0].split('\t')]
    out = []
    for l in linhas[1:]:
        cel = l.split('\t')
        if [c.strip().lower() for c in cel] == cab: continue          # cabeçalho repetido
        out.append({cab[i]: cel[i].strip() if i < len(cel) else '' for i in range(len(cab))})
    return out


def ler_diverg_tsv(texto):
    """Texto copiado pela seta azul do Diverg.: cabeçalho, linha em branco, linhas com TAB."""
    linhas = [l for l in texto.replace('\r', '').split('\n') if l.strip()]
    if not linhas or 'Produto' not in linhas[0]:
        raise Parada('A cópia do Diverg. veio num formato inesperado.')
    cab = [c.strip().lower().rstrip('.') for c in linhas[0].split('\t')]
    def col(nome):
        if nome not in cab: raise Parada(f'O Diverg. não trouxe a coluna {nome!r}.')
        return cab.index(nome)
    ip, idesc, iq, ic = col('produto'), col('descricao'), col('qtde'), col('conf')
    num = lambda v: float((v or '0').strip().replace('.', '').replace(',', '.') or 0)
    itens = []
    for l in linhas[1:]:
        c = l.split('\t')
        if len(c) <= max(ip, idesc, iq, ic): continue
        q, f = num(c[iq]), num(c[ic])
        itens.append({'produto': c[ip].strip(), 'descricao': c[idesc].strip(),
                      'qtde': int(q) if q == int(q) else q, 'conf': int(f) if f == int(f) else f})
    return itens

def tem_divergencia(itens):
    return any(float(i['qtde']) != float(i['conf']) for i in itens)


# ------------------------------------------------------------------ v8.20: PDFs e impressora
def texto_pdf(arq):
    """Texto do PDF (para conferir que o documento é do romaneio certo)."""
    from pypdf import PdfReader
    return ''.join(p.extract_text() or '' for p in PdfReader(arq).pages)

def juntar_pdfs(arquivos, destino):
    from pypdf import PdfReader, PdfWriter
    w = PdfWriter()
    for a in arquivos:
        for pg in PdfReader(a).pages: w.add_page(pg)
    with open(destino, 'wb') as f: w.write(f)
    return len(w.pages)

def impressoras_do_pc():
    """(lista de nomes, impressora padrão do Windows)."""
    import win32print
    nomes = [x[2] for x in win32print.EnumPrinters(win32print.PRINTER_ENUM_LOCAL | win32print.PRINTER_ENUM_CONNECTIONS)]
    try: padrao = win32print.GetDefaultPrinter()
    except Exception: padrao = ''
    return sorted(set(nomes)), padrao

def _dc_impressora_pb(impressora):
    """v8.55: DC da impressora pedindo ao driver modo monocromático (preto e branco).
    Se o driver não aceitar, usa o DC normal (a página já vai em tons de cinza mesmo assim)."""
    import win32print, win32gui, win32ui
    try:
        h = win32print.OpenPrinter(impressora)
        try: dm = win32print.GetPrinter(h, 2)['pDevMode']
        finally: win32print.ClosePrinter(h)
        if dm is not None:
            dm.Color = 1                                     # DMCOLOR_MONOCHROME
            dm.Fields = dm.Fields | 0x800                    # DM_COLOR
            return win32ui.CreateDCFromHandle(win32gui.CreateDC('WINSPOOL', impressora, dm))
    except Exception:
        pass
    dc = win32ui.CreateDC(); dc.CreatePrinterDC(impressora)
    return dc


def imprimir_pdf(arq, impressora, titulo='Documentos dos romaneios'):
    """Manda o PDF inteiro para a impressora, sem abrir janela: cada página é desenhada (300 dpi) no papel,
    proporcional e centralizada na área imprimível. Um trabalho só no spooler = folhas na ordem.
    v8.55: sempre em preto e branco (página em tons de cinza + driver em modo monocromático)."""
    import pypdfium2 as pdfium, win32con
    from PIL import ImageWin
    pdf = pdfium.PdfDocument(arq); paginas = len(pdf)
    dc = _dc_impressora_pb(impressora)
    try:
        lw, lh = dc.GetDeviceCaps(win32con.HORZRES), dc.GetDeviceCaps(win32con.VERTRES)
        dc.StartDoc(titulo)
        for i in range(len(pdf)):
            img = pdf[i].render(scale=300 / 72).to_pil().convert('L')
            esc = min(lw / img.width, lh / img.height)
            w, h = int(img.width * esc), int(img.height * esc); x, y = (lw - w) // 2, (lh - h) // 2
            dc.StartPage(); ImageWin.Dib(img).draw(dc.GetHandleOutput(), (x, y, x + w, y + h)); dc.EndPage()
        dc.EndDoc()
    except Exception:
        try: dc.AbortDoc()
        except Exception: pass
        raise
    finally:
        dc.DeleteDC(); pdf.close()
    return paginas


# ------------------------------------------------------------------ site
class Site:
    def __init__(self, cfg):
        self.url = cfg['url'].rstrip('/'); self.chave = cfg['chave'].strip()

    def _req(self, metodo, rota, corpo=None):
        dados = json.dumps(corpo).encode() if corpo is not None else None
        req = urllib.request.Request(self.url + '/api/' + rota, data=dados, method=metodo, headers={
            'X-Agente-Token': self.chave, 'X-Agente-Versao': VERSAO, 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.loads(r.read().decode('utf-8') or '{}')
        except urllib.error.HTTPError as e:
            try: msg = json.loads(e.read().decode('utf-8')).get('mensagem')
            except Exception: msg = None
            raise RuntimeError(f'Site respondeu {e.code}: {msg or e.reason}') from None

    def proximo(self):
        return self._req('GET', 'agente/romaneios/proximo')

    def resultado(self, **corpo):
        return self._req('POST', 'agente/romaneios/resultado', corpo)

    def nota(self, **corpo):
        return self._req('POST', 'agente/romaneios/nota', corpo)

    def fechado(self, **corpo):
        return self._req('POST', 'agente/romaneios/fechado', corpo)

    def ajuste(self, **corpo):                              # v8.19: alterar o romaneio (etapa inicio | fim)
        return self._req('POST', 'agente/romaneios/ajuste', corpo)

    # v8.20: impressoras do PC, Motivo da NF-e (StandBy) e Imprimir documentos
    def impressoras(self, lista, padrao):
        return self._req('POST', 'agente/romaneios/impressoras', {'impressoras': lista, 'padrao': padrao})

    def nfe(self, **corpo):
        return self._req('POST', 'agente/romaneios/nfe', corpo)

    def impressao(self, **corpo):
        return self._req('POST', 'agente/romaneios/impressao', corpo)

    def transf(self, **corpo):                              # v8.38: Conferência de Transferência (recebimento)
        return self._req('POST', 'agente/romaneios/transf', corpo)

    def bipe_conferir(self, codigo):                        # v8.42: confere o código (sem gravar) no romaneio aberto
        return self._req('POST', 'agente/romaneios/bipe', {'codigo': codigo, 'conferir': True})

    def bipe_final(self, conferencia_id, codigo, quantidade):   # v8.42: guardados → um item por produto, na finalização
        return self._req('POST', 'agente/romaneios/bipe', {'conferencia_id': conferencia_id, 'codigo': codigo,
                                                           'quantidade': quantidade, 'final': True})

    def finalizar_pc(self):                                 # v8.47: Ctrl+Enter no teclado do PC
        return self._req('POST', 'agente/romaneios/finalizar-pc', {})

    def transf_bipe(self, codigo):                          # v8.46: leitor do PC na Conferência de Transferência
        return self._req('POST', 'agente/romaneios/transf-bipe', {'codigo': codigo})

    def painel(self):                                       # v8.41: janelinha dos bipes
        return self._req('GET', 'agente/romaneios/painel')

    def itens_romaneio(self, conferencia_id, itens):
        """v8.23: itens lidos na Transferência (código interno + quantidade) → lista da conferência no site."""
        return self._req('POST', 'agente/romaneios/itens-romaneio', {'conferencia_id': conferencia_id, 'itens': itens})

    def itens_pendente(self, pendente_id, itens=None, erro=None):
        """v9.1: itens (ou o erro da leitura) de um romaneio PENDENTE importado sem lista."""
        corpo = {'id': pendente_id}
        if erro: corpo['erro'] = str(erro)[:400]
        else: corpo['itens'] = itens
        return self._req('POST', 'agente/romaneios/itens-pendente', corpo)

    def produto_procfit(self, fila_id, ean, produto=None, erro=None):
        """v9.3: o que o Cadastro de Produtos do Procfit tem para um EAN sem cadastro no site."""
        corpo = {'id': fila_id, 'ean': ean}
        if erro: corpo['erro'] = str(erro)[:300]
        elif produto: corpo['produto'] = produto
        else: corpo['nao_encontrado'] = True
        return self._req('POST', 'agente/romaneios/produto-procfit', corpo)

    def tem_acao(self):
        """v9.1: algo entrou na frente da busca dos itens dos pendentes? {'acao': bool, 'motivo': texto}"""
        return self._req('GET', 'agente/romaneios/tem-acao')

    def subir_pdf(self, url, arq):
        """v8.21: PDF juntado → Storage do site pelo link curto que o site deu (a pessoa visualiza antes de imprimir)."""
        with open(arq, 'rb') as f: dados = f.read()
        req = urllib.request.Request(url, data=dados, method='PUT', headers={'Content-Type': 'application/pdf', 'x-upsert': 'true'})
        try:
            with urllib.request.urlopen(req, timeout=120) as r: r.read()
        except urllib.error.HTTPError as e:
            raise RuntimeError(f'O site não aceitou o PDF juntado ({e.code}).') from None

    def baixar_pdf(self, url, destino):
        with urllib.request.urlopen(url, timeout=120) as r: dados = r.read()
        if not dados.startswith(b'%PDF'): raise RuntimeError('O arquivo baixado do site não é um PDF.')
        with open(destino, 'wb') as f: f.write(dados)

    # v8.13: login do Procfit pelo site (a senha vem uma vez só e o site a apaga ao entregar)
    def login_pedir(self, usuario, mensagem=None):
        return self._req('POST', 'agente/romaneios/login', {'etapa': 'pedir', 'usuario': usuario, 'mensagem': mensagem})

    def login_buscar(self):
        return self._req('GET', 'agente/romaneios/login')

    def login_fim(self):
        return self._req('POST', 'agente/romaneios/login', {'etapa': 'fim'})

    def estoque_enviar(self, itens):
        """v9.10 (site V169): saldos que mudaram, até 500 por vez."""
        return self._req('POST', 'agente/romaneios/estoque', {'itens': itens})

    def estoque_pedido(self):
        """v9.12/v9.13 (site V170): há pedido do botão "Atualizar saldo agora"? Devolve o pedido (que traz os códigos
        da contagem em 'codigos') ou None. Site sem a V170 ou fora do ar: None (sem encher o log)."""
        try:
            r = self._req('GET', 'agente/romaneios/estoque/pedido')
            return r if r.get('pedido') else None
        except Exception:
            return None

    def estoque_pedido_fim(self, mensagem):
        return self._req('POST', 'agente/romaneios/estoque/pedido', {'mensagem': mensagem[:300]})


# ------------------------------------------------------------------ Procfit
class Procfit:
    def __init__(self, cfg, log, pedir_login=None, fim_login=None):
        self.cfg, self.log = cfg, log
        self.linha_pronta = False   # True quando o TAB do lote já abriu a próxima linha na Qtde Digit
        # v8.13: pedir_login(usuario, mensagem) -> (usuario, senha) ou None se o login foi feito no PC;
        # fim_login() apaga o pedido no site. Sem eles (diagnóstico), a tela de login só gera Parada.
        self.pedir_login, self.fim_login = pedir_login, fim_login
        # v8.14: True a partir do momento em que o item pode ter sido gravado no Procfit (TAB final do lote
        # na F2, ou o 1º ENTER na F1). Se travar depois disso, refazer poderia duplicar o item.
        self.sem_volta = False
        self.apagou = False         # v8.18: o OK da exclusão da linha já foi apertado
        self.ao_trocar_conferencia = None   # v8.32: (conf, antiga, nova) → avisa o site / guarda a troca

    def responde(self):
        """v8.14: o Procfit responde a mensagens? (WM_NULL com SMTO_ABORTIFHUNG em cada menu aberto)."""
        ms = self.menus()
        if not ms: return False
        r = PTR()
        return all(u.SendMessageTimeoutW(h, 0, 0, 0, 2, 1500, ctypes.byref(r)) for h in ms)

    def descartar_linha(self, modo):
        """v8.14: depois de uma trava antes de gravar: ESC descarta a linha pela metade (nada foi gravado)."""
        tela = self.tela()
        if modo == 'F1':
            alvo = foco(tela)
            if alvo: tecla(alvo, VK_ESCAPE); time.sleep(0.3)
        else:
            self.esc(tela)
        self.linha_pronta = False; time.sleep(0.4)
        self.log('  Linha pela metade descartada (ESC).')

    # --- localizar
    def _telas(self, trecho):
        """TFExecute com o trecho no título e marcadas como visíveis por elas mesmas (WS_VISIBLE), mesmo que
        o Procfit inteiro esteja minimizado/escondido (aí IsWindowVisible diz False para todas)."""
        achadas = []
        @EnumProc
        def f(h, _):
            if (cls(h) in ('TFExecute', 'TFExecute_Cons') and trecho.lower() in titulo(h).lower()   # v8.38: + telas de consulta
                    and u.GetWindowLongW(h, GWL_STYLE) & WS_VISIBLE): achadas.append(int(h))
            return True
        for t in janelas_topo():
            if cls(t) == 'TFMenu': u.EnumChildWindows(t, f, 0)
        return achadas

    def achar_tela(self, trecho, nome):
        # v8.9: espera até 6 s (o Procfit some por instantes ao trocar de tela) e mostra o Procfit se estiver minimizado.
        fim = time.monotonic() + 6; restaurou = False
        while True:
            achadas = self._telas(trecho)
            vis = [h for h in achadas if visivel(h)]
            if vis or time.monotonic() > fim: break
            if achadas and not restaurou:
                raiz = u.GetAncestor(achadas[0], 2)
                self.log(f'O Procfit está minimizado/escondido: mostrando a janela para achar "{nome}".')
                u.ShowWindow(raiz, 9 if u.IsIconic(raiz) else 5); restaurou = True
            time.sleep(0.3)
        if not vis:
            abertas = [titulo(h) for h in janelas_mdi()] if not achadas else []
            raise TelaFechada(f'Abra no Procfit a tela "{nome}".'
                         + (f' (Telas abertas agora: {", ".join(abertas)}.)' if abertas else ''))
        if len(vis) > 1:
            raise Parada(f'Há mais de uma tela "{nome}" aberta no Procfit. Deixe só uma.')
        return vis[0]

    def tela(self, frente=True, abrir=False):
        """abrir=True (v8.13): se a tela não estiver aberta, abre o Procfit/login/aba Funções e prepara a grade F2."""
        if abrir: self.garantir_telas()
        h = self.achar_tela(TELA, 'Conferencia de Rom. Transf (Checkout)')
        if frente:
            para_frente(h); ativar_mdi(h)        # v8.4: a Geração de Notas pode ter ficado na frente
            self.fechar_mensagens(pid(h))
        return h

    def fechar_mensagens(self, p):
        """v8.15: depois do Retomar, fecha as mensagens de erro do Procfit que ficaram abertas (todas têm o botão
        "Sair"). Janela com Sim/Não é pergunta: não responde e para. Devolve quantas fechou."""
        fechadas = 0
        for d in sorted(self.dialogos(p), key=lambda h: -h):
            if 'aguarde' in titulo(d).lower() or not visivel(d): continue
            if self.botao(d, 'sim') or self.botao(d, 'não') or self.botao(d, 'nao'):
                raise Parada(f'O Procfit está com uma pergunta aberta ({self.texto_dialogo(d) or cls(d)}). '
                             'Responda no PC e toque em Retomar.')
            if not self.botao(d, 'sair'): continue
            self.log(f'  Fechando a mensagem do Procfit (Sair): {self.texto_dialogo(d) or cls(d)}')
            self.apertar(d, 'sair'); fechadas += 1
        if fechadas: self.linha_pronta = False; time.sleep(0.4)
        return fechadas

    # --- v8.13: abrir o Procfit, login e abrir telas pela aba Funções
    @staticmethod
    def tela_login():
        return next((h for h in janelas_topo() if cls(h) == 'TFAcesso' and visivel(h)), None)

    @staticmethod
    def menus():
        return [h for h in janelas_topo() if cls(h) == 'TFMenu' and visivel(h)]

    @staticmethod
    def menu():
        """Menu principal do Procfit. Com mais de um Procfit aberto, usa o que já tem a aba Funções;
        sem isso, para (não dá para saber em qual abrir a tela)."""
        ms = Procfit.menus()
        if len(ms) <= 1: return ms[0] if ms else None
        com_funcoes = [m for m in ms if Procfit.funcoes(m)]
        if len(com_funcoes) == 1: return com_funcoes[0]
        raise Parada(f'Há {len(ms)} Procfit abertos neste PC. Feche os outros e deixe só um, depois toque em Retomar.')

    def garantir_telas(self):
        """Abre as duas telas do conector que estiverem faltando (pedido da loja): a Conferência
        (com F2 e a Qtde Digit na frente) e a Geração de Notas."""
        h, nova = self.garantir_tela(TELA, 'Conferencia de Rom. Transf (Checkout)', self.cfg['busca_conferencia'])
        if nova: self.ajustar_conferencia(h)
        self.garantir_tela(self.cfg['nota_tela'], 'Geracao de Notas do Faturamento do Deposito', self.cfg['busca_nota'])

    def garantir_tela(self, trecho, nome, busca):
        """Devolve (tela, aberta_agora). Só abre quando a tela não existe; duas telas iguais continuam sendo erro."""
        if self.tela_login():
            self.preparar_procfit()
        try:
            return self.achar_tela(trecho, nome), False
        except TelaFechada:
            self.log(f'A tela "{nome}" não está aberta: vou abri-la no Procfit.')
        self.preparar_procfit()
        return self.abrir_pelas_funcoes(busca, trecho, nome), True

    def preparar_procfit(self):
        """Abre o Procfit se estiver fechado e faz o login se a tela de login estiver aberta."""
        if self.menu() and not self.tela_login(): return
        if not self.menu() and not self.tela_login():
            exe = Path(self.cfg['procfit_exe'])
            if not exe.exists():
                raise Parada(f'O Procfit está fechado e não o achei em {exe}. Abra o Procfit no PC e toque em Retomar.')
            if OCULTO['ligado']:                           # v9.0: Procfit só do conector, na área oculta
                self.log(f'O Procfit do conector está fechado: abrindo {exe.name} na área oculta (ninguém vê).')
                abrir_na_area_oculta(exe, getattr(self, 'area', None))   # v9.10: o do Estoque tem área própria
            else:
                self.log(f'O Procfit está fechado: abrindo {exe.name}.')
                subprocess.Popen([str(exe)], cwd=str(exe.parent))
            fim = time.monotonic() + 120
            while time.monotonic() < fim and not self.tela_login() and not self.menu(): time.sleep(0.5)
            if not self.tela_login() and not self.menu():
                raise Parada('Abri o Procfit, mas a tela de login não apareceu em 2 minutos. Confira o PC.')
            time.sleep(2)                                  # a tela de login termina de carregar (servidor, bases)
        if self.tela_login(): self.login()
        fim = time.monotonic() + 30
        while time.monotonic() < fim and (not self.menu() or self.tela_login()): time.sleep(0.3)
        if not self.menu() or self.tela_login():
            raise Parada('Depois do login, o Procfit não mostrou o menu principal. Confira o PC.')

    def campos_login(self, acesso):
        grupo = next((h for h in filhos(acesso) if cls(h) == 'TGroupBox' and titulo(h).strip().lower() == 'login'), None)
        eds = sorted([h for h in filhos(grupo) if cls(h) == 'TEdit' and visivel(h)], key=lambda h: rect(h)[0]) if grupo else []
        if len(eds) != 2: raise Parada('A tela de login do Procfit mudou: não achei os campos de usuário e senha.')
        return eds                                         # [usuário, senha] (da esquerda para a direita)

    def escrever(self, ed, texto, nome, conferir=True):
        vazio = ctypes.create_unicode_buffer('')
        enviar(ed, WM_SETTEXT, 0, ctypes.cast(vazio, ctypes.c_void_p).value)
        digitar(ed, texto); time.sleep(0.1)
        if conferir and ler(ed) != texto:
            raise Parada(f'Login: digitei o {nome}, mas o campo mostra {ler(ed)!r}.')

    def login(self):
        """Pede usuário e senha no site e entra no Procfit. Senha errada: avisa no site e pede de novo (3 vezes)."""
        if not self.pedir_login:
            raise Parada('O Procfit está na tela de login. Faça o login no PC e toque em Retomar.')
        mensagem = None
        try:
            for tentativa in range(1, 4):
                acesso = self.tela_login()
                if not acesso: break
                usuario_ed, senha_ed = self.campos_login(acesso)
                atual = ler(usuario_ed).strip()
                resposta = self.pedir_login(atual, mensagem)
                if resposta is None: continue              # alguém fez o login direto no PC
                usuario, senha = resposta; resposta = None
                acesso = self.tela_login()
                if not acesso: break
                para_frente(acesso)
                try:
                    if usuario.strip() and usuario.strip().upper() != atual.upper():
                        self.escrever(usuario_ed, usuario.strip(), 'usuário')
                    self.escrever(senha_ed, senha, 'senha', conferir=False)
                finally:
                    senha = None
                self.escolher_base(acesso)                  # v9.9: Produção ou Homologação (config "procfit_base")
                p = pid(acesso); base = self.dialogos(p)
                b = self.botao(acesso, 'confirmar')
                if not b: raise Parada('Não achei o botão Confirmar na tela de login do Procfit.')
                self.log(f'Login: usuário {usuario.strip() or atual} informado; apertando Confirmar (tentativa {tentativa}).')
                r = rect(b); clicar(acesso, (r[0] + r[2]) // 2, (r[1] + r[3]) // 2)
                erro = self.esperar_login(p, base, acesso)
                if erro is None:
                    self.log('Login no Procfit feito.')
                    time.sleep(2); self.esperar_aguarde(p)  # Lembretes e o menu terminam de abrir
                    return
                mensagem = f'O Procfit recusou o login: {erro}'
                self.log(f'  {mensagem}')
            if self.tela_login():
                raise Parada(f'O login do Procfit falhou 3 vezes ({mensagem}). Faça o login no PC e toque em Retomar.')
        finally:
            if self.fim_login:
                try: self.fim_login()
                except Exception as e: self.log(f'Não consegui apagar o pedido de login no site: {e}')

    BASES = {1: '01 - PRODUÇÃO - LOCAL', 2: '02 - Homologação Local'}

    def escolher_base(self, acesso):
        """v9.9: escolhe a base na lista do login (TDBGrid): "procfit_base" no config.json = 1 (Produção) ou 2
        (Homologação Local, a cópia para testar versões novas sem mexer na loja). Sem a opção: não mexe (como antes).
        A grade não deixa ler o texto: clica na linha (19 px cada) e confere pela cor azul da seleção."""
        n = self.cfg.get('procfit_base')
        if not n: return
        n = int(n)
        if n not in self.BASES: raise Parada(f'config.json: "procfit_base" = {n}; use 1 (Produção) ou 2 (Homologação).')
        grades = [h for h in filhos(acesso) if cls(h) == 'TDBGrid' and visivel(h)]
        if len(grades) != 1: raise Parada('Login: não achei a lista de bases (Produção/Homologação) do Procfit.')
        g = grades[0]; r = rect(g); y = r[1] + 9 + (n - 1) * 19
        clicar(acesso, r[0] + 60, y); time.sleep(0.6)
        w, h, px = foto(g); yy, xx = y - r[1], w - 40              # fundo da linha (o texto fica à esquerda)
        if w and 0 <= yy < h:
            i = (yy * w + xx) * 4; b_, g_, r_ = px[i], px[i + 1], px[i + 2]
            if not (b_ > 150 and r_ < 90):
                raise Parada(f'Login: cliquei na base {self.BASES[n]}, mas ela não ficou selecionada. Confira no PC.')
        self.log(f'Login: base {self.BASES[n]} selecionada.' + ('  *** HOMOLOGAÇÃO: nada vai para a loja de verdade. ***' if n == 2 else ''))

    def esperar_login(self, p, base, acesso, limite=90):
        """None = entrou (a tela de login fechou). Texto = mensagem de erro do Procfit (já fechada)."""
        fim = time.monotonic() + limite
        while time.monotonic() < fim:
            if not visivel(acesso):
                if self.menu(): return None
            novos = [d for d in self.dialogos(p) - base if d != acesso and 'aguarde' not in titulo(d).lower()]
            if novos:
                time.sleep(1.0)                            # janelas passageiras fecham sozinhas
                ficou = [d for d in novos if visivel(d)]
                if ficou:
                    d = ficou[0]; txt = self.texto_dialogo(d) or '(sem texto legível)'
                    if visivel(acesso):                    # ainda na tela de login: é erro de login
                        nome = next((n for n in ('ok', 'sair', 'fechar') if self.botao(d, n)), None)
                        if not nome: raise Parada(f'O Procfit mostrou "{txt}" no login. Responda no PC e toque em Retomar.')
                        self.apertar(d, nome)
                        return txt
                    raise Parada(f'Depois do login o Procfit mostrou: {txt} [{cls(d)}]. Responda no PC e toque em Retomar.')
                base = base | set(novos)
            time.sleep(0.2)
        raise Parada('O login do Procfit não terminou em 90 segundos. Confira o PC.')

    @staticmethod
    def funcoes(m=None):
        """Aba Funções (TFFuncoes) aberta no menu `m` (padrão: o menu que o conector usa)."""
        out = []
        @EnumProc
        def f(h, _):
            if cls(h) == 'TFFuncoes' and u.GetWindowLongW(h, GWL_STYLE) & WS_VISIBLE: out.append(int(h))
            return True
        m = m or Procfit.menu()
        if m: u.EnumChildWindows(m, f, 0)
        return out[0] if out else None

    def abrir_pelas_funcoes(self, busca, trecho, nome):
        """v8.58: tenta 2 vezes (a 1ª busca do dia às vezes não abre nada)."""
        try:
            return self._abrir_pelas_funcoes(busca, trecho, nome)
        except Parada as e:
            if 'não abriu' not in str(e): raise
            achadas = [h for h in self._telas(trecho) if visivel(h)]
            if len(achadas) == 1: return achadas[0]        # abriu atrasada
            self.log(f'  {e} Tentando de novo.')
            return self._abrir_pelas_funcoes(busca, trecho, nome)

    def _abrir_pelas_funcoes(self, busca, trecho, nome):
        """Aba Funções → 1ª bola azul (árvore toda) → digita o nome → ENTER → confere o título da tela nova."""
        m = self.menu()
        if not m: raise Parada('O menu principal do Procfit não está aberto.')
        para_frente(m)
        func = self.funcoes()
        if not func:
            grupo = next((h for h in filhos(m) if cls(h) == 'TRzGroup' and titulo(h) == 'ERP' and visivel(h)), None)
            if not grupo: raise Parada('Não achei o grupo ERP na barra lateral do Procfit.')
            r = rect(grupo); dx, dy = self.cfg['erp_funcoes']
            self.log('  Abrindo a aba Funções (1º ícone do ERP).')
            clicar(m, r[0] + dx, r[1] + dy)
            fim = time.monotonic() + 15
            while time.monotonic() < fim and not self.funcoes(): time.sleep(0.3)
            func = self.funcoes()
            if not func: raise Parada('O 1º ícone do ERP não abriu a aba Funções do Procfit.')
        ativar_mdi(func); time.sleep(0.5)
        p = pid(func); base = self.dialogos(p); antes = set(janelas_mdi())
        r = rect(func); dx, dy = self.cfg['funcoes_expandir']
        clicar(func, r[0] + dx, r[1] + dy); time.sleep(1.2); self.esperar_aguarde(p)
        self.esperar_livre(func, 'expandindo a aba Funções')
        arv = [h for h in filhos(func) if cls(h) == 'TdxDBTreeList' and visivel(h)]
        if len(arv) != 1: raise Parada('Não achei a árvore da aba Funções do Procfit.')
        arv = arv[0]; ra = rect(arv)
        clicar(func, ra[0] + 60, ra[1] + 10); time.sleep(0.4)      # foco na árvore (só seleciona o 1º item)
        for _ in range(len(busca) + 10): tecla(arv, VK_BACK); time.sleep(0.02)   # apaga uma busca anterior
        time.sleep(0.3)
        digitar_fila(arv, busca); time.sleep(0.6)
        self.esperar_livre(arv, 'digitando na aba Funções')
        self.log(f'  Funções: digitei "{busca}"; apertando ENTER.')
        tecla(arv, VK_RETURN)
        fim = time.monotonic() + 45
        while time.monotonic() < fim:
            if self.aguarde(p): self.esperar_aguarde(p)
            novas = [h for h in janelas_mdi() if h not in antes]
            if novas or self._telas(trecho): break
            if self.dialogos(p) - base: break
            time.sleep(0.3)
        time.sleep(1.0); self.esperar_aguarde(p)
        self.vigiar(p, base, 1.0, f'ao abrir "{nome}" pela aba Funções')
        achadas = [h for h in self._telas(trecho) if visivel(h)]
        if len(achadas) == 1:
            self.log(f'  Tela "{titulo(achadas[0])}" aberta pela aba Funções.')
            return achadas[0]
        if len(achadas) > 1: raise Parada(f'Há mais de uma tela "{nome}" aberta no Procfit. Deixe só uma.')
        outras = [titulo(h) for h in janelas_mdi() if h not in antes]
        if outras:
            raise Parada(f'Digitei "{busca}" na aba Funções, mas abriu a tela "{outras[0]}" em vez de "{nome}". '
                         'Feche-a no PC e toque em Retomar.')
        raise Parada(f'Digitei "{busca}" na aba Funções e apertei ENTER, mas a tela "{nome}" não abriu.')

    # --- v9.3: Cadastro de Produtos (Completo) — ler um produto pelo EAN (sem editar nada)
    CADASTRO = 'Cadastro de Produtos (Completo)'

    def tela_cadastro(self):
        """Acha (ou abre pela aba Funções → "Produtos.") o Cadastro de Produtos. Ele demora a abrir (até ~1 min)."""
        if self.tela_login(): self.preparar_procfit()
        achadas = self._telas('Cadastro de Produtos')
        if achadas: return achadas[0]
        self.log(f'  Abrindo a tela "{self.CADASTRO}" pela aba Funções ("{self.cfg["busca_cadastro"]}").')
        self.preparar_procfit()
        try:
            return self._abrir_pelas_funcoes(self.cfg['busca_cadastro'], 'Cadastro de Produtos', self.CADASTRO)
        except Parada as e:
            if 'não abriu' not in str(e): raise
        fim = time.monotonic() + 120                       # abriu devagar: espera mais (não digita de novo)
        while time.monotonic() < fim:
            achadas = self._telas('Cadastro de Produtos')
            if achadas:
                time.sleep(2); self.log(f'  Tela "{self.CADASTRO}" aberta.'); return achadas[0]
            time.sleep(1)
        raise Parada(f'Digitei "{self.cfg["busca_cadastro"]}" na aba Funções, mas a tela "{self.CADASTRO}" não abriu.')

    @staticmethod
    def campos_cadastro(tela):
        """Campos do formulário por linha (coluna da esquerda): 0 Produto, 1 Descrição, 10 Seções de Produtos,
        11 Grupo do Produto. Nas linhas com "...", o 1º campo é o código e o 2º, o nome."""
        eds = [(h, rect(h)) for h in filhos(tela) if cls(h) == 'TDBEdit' and visivel(h)]
        if not eds: raise Parada('Não achei os campos do Cadastro de Produtos do Procfit.')
        x0 = min(r[0] for _, r in eds)
        ys = sorted({r[1] for _, r in eds if r[0] == x0})
        def linha(i):
            if i >= len(ys): raise Parada('O Cadastro de Produtos do Procfit mudou de formato (faltam campos).')
            return [h for h, r in sorted(eds, key=lambda e: e[1][0]) if r[1] == ys[i]]
        prod, desc, sec, gru = linha(0), linha(1), linha(10), linha(11)
        if len(sec) < 2 or len(gru) < 2:
            raise Parada('O Cadastro de Produtos do Procfit mudou de formato (Seção/Grupo não estão onde eu esperava).')
        return {'produto': prod[0], 'descricao': desc[0], 'secao_cod': sec[0], 'secao': sec[1], 'grupo_cod': gru[0], 'grupo': gru[1]}

    def cadastro_por_ean(self, ean):
        """Digita o EAN no campo "Registro..." e ENTER. Devolve {codigo_interno, descricao, secao, grupo} ou None
        (EAN que o Procfit não tem: os campos ficam vazios)."""
        tela = self.tela_cadastro()
        para_frente(tela); ativar_mdi(tela); p = pid(tela)
        self.fechar_mensagens(p)
        rt = rect(tela)
        reg = [h for h in filhos(tela) if cls(h) == 'TEdit' and visivel(h) and rect(h)[1] < rt[1] + 80]
        if len(reg) != 1: raise Parada('Não achei o campo "Registro..." no Cadastro de Produtos do Procfit.')
        reg = reg[0]; campos = self.campos_cadastro(tela)
        r = rect(reg); clicar(reg, r[0] + 20, r[1] + 10); time.sleep(0.3)
        vazio = ctypes.create_unicode_buffer('')
        enviar(reg, 0x000C, 0, ctypes.cast(vazio, ctypes.c_void_p).value); time.sleep(0.2)   # WM_SETTEXT ''
        digitar_fila(reg, ean); time.sleep(0.5)
        self.esperar_livre(reg, 'digitando o EAN no Cadastro de Produtos')
        if ler(reg).strip() != ean: raise Parada(f'O EAN não ficou certo no campo "Registro..." ({ler(reg)!r}).')
        base = self.dialogos(p)
        tecla(reg, VK_RETURN); time.sleep(1.5); self.esperar_aguarde(p); time.sleep(1.0)
        novos = self.dialogos(p) - base
        if novos:
            txt = ' / '.join(self.texto_dialogo(d) for d in novos)
            for d in novos:
                try: tecla(d, VK_RETURN); time.sleep(0.5)
                except Exception: pass
            raise Parada(f'O Procfit mostrou uma mensagem ao pesquisar o EAN {ean}: {txt}')
        v = {k: ler(h).strip() for k, h in campos.items()}
        if not v['produto']: return None
        if not re.fullmatch(r'\d{1,10}', v['produto']) or not v['descricao']:
            raise Parada(f'Li um produto estranho no Cadastro de Produtos (Produto {v["produto"]!r}, Descrição {v["descricao"]!r}).')
        return {'codigo_interno': v['produto'], 'descricao': v['descricao'], 'secao': v['secao'], 'grupo': v['grupo'],
                'secao_codigo': v['secao_cod'], 'grupo_codigo': v['grupo_cod']}

    def ajustar_conferencia(self, tela):
        """Tela recém-aberta: aba F2 e coluna "Qtde Digit" (a última) arrastada para antes do EAN/Produto."""
        para_frente(tela); ativar_mdi(tela)
        g = self.grade(tela, 'F2')
        r = rect(g); (tx, ty), (dx, _) = self.cfg['qtde_digit_titulo'], self.cfg['qtde_digit_destino']
        if r[2] - r[0] < tx + 30:
            raise Parada('A grade F2 está estreita demais para mover a coluna Qtde Digit. Maximize o Procfit e toque em Retomar.')
        clicar(tela, r[0] + 30, r[1] + 30); time.sleep(0.4)          # a grade só arrasta coluna com o foco
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        arrastar(g, r[0] + tx, r[1] + ty, r[0] + dx)
        self.linha_pronta = False
        self.log('  Aba F2: coluna Qtde Digit arrastada para antes do EAN/Produto.')

    def voltar_para_conferencia(self):
        """v8.6: com a Conferencia de Rom. Transf (Checkout) aberta mas outra aba na frente, volta para ela.
        Só troca a aba dentro do Procfit (não puxa o Procfit para a frente). True se trocou."""
        try: h = self.achar_tela(TELA, 'Conferencia de Rom. Transf (Checkout)')
        except Parada: return False                       # não está aberta (ou há duas): não mexe
        cliente = u.GetParent(h)
        if cls(cliente) != 'MDIClient' or enviar(cliente, WM_MDIGETACTIVE) == h: return False
        ativar_mdi(h); return True

    def ponto(self, tela, chave):
        r = rect(tela); dx, dy = self.cfg[chave]; return r[0] + dx, r[1] + dy

    def campos(self, tela):
        """TDBEdit da coluna da esquerda do cabeçalho, de cima para baixo:
        Conferência, Data, Usuário, Romaneio, Empresa, Entidade, Volumes, Tipo, Pendente."""
        eds = [h for h in filhos(tela) if cls(h) == 'TDBEdit' and visivel(h)]
        if not eds: raise Parada('Não encontrei os campos do cabeçalho da conferência.')
        x0 = min(rect(h)[0] for h in eds)
        col = sorted([h for h in eds if abs(rect(h)[0] - x0) <= 3], key=lambda h: rect(h)[1])
        if len(col) < 7: raise Parada(f'O cabeçalho mudou: esperava 7 ou mais campos, achei {len(col)}.')
        cp = {'conferencia': col[0], 'romaneio': col[3], 'empresa': col[4], 'volumes': col[6]}
        if len(col) >= 9: cp['pendente'] = col[8]          # Pendente Transação Romaneio: N → S depois de gravar
        return cp

    def aba(self, tela, modo):
        abas = [h for h in filhos(tela) if cls(h) == 'TRzTabSheet']
        return next((h for h in abas if titulo(h).startswith(modo + '-')), None)

    def grade(self, tela, modo='F2'):
        """Deixa visível a aba F1-Coleta ou F2-Conf.(Manual) e devolve a grade dela.
        Troca de aba com a tecla F1/F2 (como o operador faz); se não mudar, clica no título da aba."""
        folha = self.aba(tela, modo)
        if not folha: raise Parada(f'Não encontrei a aba {modo} na tela de conferência.')
        if not visivel(folha):
            ed = self.editor(tela)
            if ed: tecla(ed, VK_ESCAPE); time.sleep(0.25)
            alvo = foco(tela) or tela
            tecla(alvo, VK_F1 if modo == 'F1' else VK_F2); time.sleep(0.6)
            if not visivel(folha):
                self.log(f'  Tecla {modo} não trocou a aba; clicando no título da aba.')
                clicar(tela, *self.ponto(tela, 'aba_f1' if modo == 'F1' else 'aba_f2')); time.sleep(0.6)
            if not visivel(folha): raise Parada(f'Não consegui abrir a aba {modo}.')
            self.linha_pronta = False
        g = [h for h in filhos(folha) if cls(h) == 'TCRDBGrid' and visivel(h)]
        if len(g) != 1: raise Parada(f'Não encontrei a grade da aba {modo}.')
        return g[0]

    def editor(self, tela):
        eds = [h for h in filhos(tela) if 'InplaceEdit' in cls(h) and visivel(h)]
        return eds[0] if eds else None

    # --- mensagens do Procfit
    def dialogos(self, p):
        ignorar = ('TFMenu', 'TApplication', 'THintWindow', 'tooltips_class32', 'TPUtilWindow',
                   'TFLembretes',                  # v8.13: painel Lembretes que abre depois do login
                   'TRzCustomHintWindow')          # v8.19: dica (tooltip) do botão sob o mouse; parou o ✓ em 04/12/2026
        return {h for h in janelas_topo(p) if visivel(h) and cls(h) not in ignorar
                and rect(h)[2] - rect(h)[0] > 60}

    def texto_dialogo(self, h):
        partes = [titulo(h)]
        for c in filhos(h):
            try:
                t = ler(c).strip()
                if t and t not in partes: partes.append(t)
            except Parada:
                pass
        return ' | '.join(p for p in partes if p)[:400]

    def aguarde(self, p):
        """Janelas "Aguarde..." do Procfit: só indicam que ele está trabalhando."""
        return [h for h in self.dialogos(p) if 'aguarde' in titulo(h).lower()]

    def esperar_aguarde(self, p, limite=180):
        fim = time.monotonic() + limite
        while time.monotonic() < fim and self.aguarde(p): time.sleep(0.3)
        if self.aguarde(p):
            raise Parada(f'O Procfit ficou mais de {limite // 60} minutos em "Aguarde...". Confira o PC.')

    def vigiar(self, p, base, segundos, onde):
        fim = time.monotonic() + segundos
        while time.monotonic() < fim:
            if self.aguarde(p):                      # trabalhando: espera terminar e continua vigiando
                self.esperar_aguarde(p); fim = max(fim, time.monotonic() + 1.0)
            novos = {h for h in self.dialogos(p) - base if 'aguarde' not in titulo(h).lower()}
            if novos:
                # Janelas passageiras (processando, listas) abrem e fecham sozinhas: só conta se ficar aberta.
                descr = '; '.join(f'{cls(h)} "{self.texto_dialogo(h)}"' for h in novos)
                self.log(f'  Janela nova do Procfit {onde}: {descr}. Esperando para ver se fecha sozinha…')
                ate = time.monotonic() + float(self.cfg.get('janela_passageira_s', 4))
                while time.monotonic() < ate and any(visivel(h) for h in novos): time.sleep(0.1)
                ficou = [h for h in novos if visivel(h)]
                if ficou:
                    txt = '; '.join(f'{self.texto_dialogo(h) or "(sem texto legível)"} [{cls(h)}]' for h in ficou)
                    raise Parada(f'O Procfit mostrou uma mensagem {onde}: {txt}. '
                                 'Responda no PC e toque em Retomar no site.')
                self.log('  A janela fechou sozinha; continuando.')
                base = base | novos
                fim = max(fim, time.monotonic() + 0.5)
            time.sleep(0.1)

    # --- grade
    def coluna(self, grade, ed):
        return rect(ed)[0] - rect(grade)[0]

    def na_coluna(self, grade, ed, chave):
        return abs(self.coluna(grade, ed) - self.cfg[chave]) <= self.cfg['tolerancia_coluna']

    def conferir_qtde_digit(self, grade, ed):
        """v8.13: a célula da Qtde Digit termina onde começa o EAN (~73). Se a 1ª coluna for o EAN/Produto
        (Qtde Digit não foi arrastada), a célula é bem mais larga: ESC e para antes de digitar a quantidade."""
        fim = rect(ed)[2] - rect(grade)[0]
        if abs(fim - self.cfg['col_ean']) > self.cfg['tolerancia_coluna'] + 6:
            tecla(ed, VK_ESCAPE)
            raise Parada('A 1ª coluna da aba F2 não é a Qtde Digit. No Procfit, arraste o título "Qtde Digit" para a '
                         'frente do "EAN/Produto" e toque em Retomar. Nada foi lançado.')

    def celula(self, tela, grade, chave, valor, nome):
        """Digita `valor` na célula da coluna `chave` da linha atual, conferindo coluna e conteúdo."""
        ed = self.editor(tela)
        if ed and chave == 'col_qtde' and self.na_coluna(grade, ed, chave): self.conferir_qtde_digit(grade, ed)
        if ed and self.na_coluna(grade, ed, chave):
            atual = ler(ed)
            if atual.strip():
                raise Parada(f'{nome}: a célula já tem {atual!r}. Parei para não sobrescrever.')
        elif ed:
            raise Parada(f'{nome}: a célula aberta está na coluna errada (x={self.coluna(grade, ed)}). Nada foi digitado.')
        else:
            # A célula só abre quando se começa a digitar: o 1º caractere vai para a grade.
            enviar(grade, WM_CHAR, ord(valor[0]), 1)
            fim = time.monotonic() + 2.5; ed = None
            while time.monotonic() < fim:
                ed = self.editor(tela)
                if ed: break
                time.sleep(0.05)
            if not ed:
                raise Parada(f'{nome}: a célula não abriu para digitação.')
            if not self.na_coluna(grade, ed, chave):
                tecla(ed, VK_ESCAPE)
                raise Parada(f'{nome}: o cursor estava na coluna errada (x={self.coluna(grade, ed)}). '
                             'Apertei ESC e parei.')
            if chave == 'col_qtde': self.conferir_qtde_digit(grade, ed)
            conteudo = ler(ed)
            if conteudo != valor[0]:
                tecla(ed, VK_ESCAPE)
                raise Parada(f'{nome}: a célula já tinha conteúdo ({conteudo!r}). Apertei ESC e parei.')
        enviar(ed, EM_SETSEL, 0, -1)
        digitar(ed, valor); time.sleep(0.1)
        lido = ler(ed)
        if lido != valor:
            raise Parada(f'{nome}: digitei {valor!r} mas a célula mostra {lido!r}. Confira a linha no Procfit.')
        self.log(f'  {nome}: {valor} conferido.')
        if chave == 'col_lote': self.sem_volta = True     # v8.14: o TAB do lote grava a linha
        self.tab_e_esperar(tela, grade, ed, nome)

    def tab_e_esperar(self, tela, grade, ed, nome):
        """v8.10: TAB e espera o cursor sair da coluna (o Procfit às vezes demora para validar a célula).
        Se não andar, repete o TAB uma vez (o conteúdo já foi conferido, o TAB só avança)."""
        x0 = self.coluna(grade, ed); p = pid(tela); base = self.dialogos(p)
        for tentativa in (1, 2):
            tecla(ed, VK_TAB)
            # v8.30: o TAB vai para a fila do Procfit. Se ele estiver lento/travado (MDIClient sem responder),
            # o TAB ainda vai ser processado: repetir o TAB cedo demais pulava o Lote e GRAVAVA a linha
            # (depois, ao refazer, dava "Conferência Divergente" com a quantidade em dobro).
            # Então espera enquanto o Procfit não responde (até 'tab_espera_trava_s') e só conta o prazo
            # normal com ele respondendo.
            fim = time.monotonic() + float(self.cfg.get('tab_espera_s', 4))
            limite_trava = time.monotonic() + float(self.cfg.get('tab_espera_trava_s', 120))
            while time.monotonic() < fim:
                time.sleep(0.1)
                try:
                    if self.aguarde(p): self.esperar_aguarde(p); fim = max(fim, time.monotonic() + 1.0)
                    if self.dialogos(p) - base: return        # mensagem do Procfit: quem chamou (vigiar) trata
                    enviar(tela, 0, 0, 0, 1000)                 # WM_NULL: Travado se o Procfit estiver ocupado
                    atual = self.editor(tela)
                    if not atual or abs(self.coluna(grade, atual) - x0) > self.cfg['tolerancia_coluna']:
                        time.sleep(0.15); return
                except Travado:
                    if time.monotonic() > limite_trava: raise
                    fim = max(fim, time.monotonic() + 1.5)   # ocupado: o TAB ainda está na fila; espera mais
            if tentativa == 1:
                self.log(f'  {nome}: o TAB não andou; repetindo.')
                para_frente(tela)
                ed = self.editor(tela) or ed
        raise Parada(f'{nome}: o Procfit não passou para a próxima coluna depois do TAB (x={x0}). '
                     'Confira a linha no Procfit e toque em Retomar.')

    def preparar_linha(self, tela, grade):
        """Linha nova com o cursor na Qtde Digit: Insert abre a linha e Home vai para a 1ª coluna."""
        clicar(tela, rect(grade)[0] + 30, rect(grade)[1] + 30); time.sleep(0.25)
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        # v8.15: ESC na grade descarta uma linha pela metade (item que deu erro); sem linha nova, não faz nada.
        # Sem isso, o Insert gravaria a linha errada antes de abrir a próxima.
        tecla(grade, VK_ESCAPE); time.sleep(0.3)
        tecla(grade, VK_INSERT); time.sleep(0.4)
        tecla(grade, VK_HOME); time.sleep(0.25)

    # ================================================================ v8.38: Conferência de Transferência (recebimento)
    # Ensinado pela loja e medido em 05/12/2026 (romaneio 23047269, Recebimento 9965538).
    TRANSF_CONF = 'Conferencia de Transfer'          # título vem com o acento quebrado: "Conferencia de TransferÃƒ..."
    FOLLOWUP = 'Follow Up dos Romaneios _ Loja'
    DIVERG_LOJA = 'Divergencias de Conferencia Lojas'

    def tc_tela(self):
        """Tela "Conferencia de Transferência na Loja" (abre pela aba Funções se não estiver aberta)."""
        h, _ = self.garantir_tela(self.TRANSF_CONF, 'Conferencia de Transferência na Loja', self.cfg['busca_transf_conf'])
        para_frente(h); ativar_mdi(h); self.fechar_mensagens(pid(h))
        return h

    def tc_campos(self, tela):
        """Coluna da esquerda do cabeçalho, de cima para baixo: Conferência, Data, Usuário, Estoque Recebimento,
        Empresa, NF de Faturamento, Estoque Transferência (Romaneio), Volumes."""
        eds = [h for h in filhos(tela) if cls(h) == 'TDBEdit' and visivel(h)]
        if not eds: raise Parada('Não encontrei os campos da Conferencia de Transferência.')
        x0 = min(rect(h)[0] for h in eds)
        col = sorted([h for h in eds if abs(rect(h)[0] - x0) <= 3], key=lambda h: rect(h)[1])
        if len(col) < 8: raise Parada(f'A Conferencia de Transferência mudou: esperava 8 campos, achei {len(col)}.')
        return dict(zip(['conferencia', 'data', 'usuario', 'recebimento', 'empresa', 'nf', 'romaneio', 'volumes'], col))

    def consultas(self):
        """Aba "Consultas" (2ª bola azul do ERP, embaixo das Funções), aberta se preciso."""
        m = self.menu()
        if not m: raise Parada('O menu principal do Procfit não está aberto.')
        para_frente(m)
        achar = lambda: next((h for h in janelas_mdi() if cls(h) == 'TFFuncoes_Cons' and visivel(h)), None)
        cons = achar()
        if not cons:
            grupo = next((h for h in filhos(m) if cls(h) == 'TRzGroup' and titulo(h) == 'ERP' and visivel(h)), None)
            if not grupo: raise Parada('Não achei o grupo ERP na barra lateral do Procfit.')
            r = rect(grupo); dx, dy = self.cfg['erp_consultas']
            self.log('  Abrindo a aba Consultas (2º ícone do ERP).')
            clicar(m, r[0] + dx, r[1] + dy)
            fim = time.monotonic() + 15
            while time.monotonic() < fim and not cons: cons = achar(); time.sleep(0.3)
            if not cons: raise Parada('O 2º ícone do ERP não abriu a aba Consultas do Procfit.')
        return cons

    def abrir_consulta(self, busca, trecho, nome):
        """v8.58: tenta 2 vezes (em 11/12 a 1ª abertura do Follow Up falhou 3 vezes seguidas)."""
        try:
            return self._abrir_consulta(busca, trecho, nome)
        except Parada as e:
            if 'não abriu' not in str(e): raise
            self.log(f'  {e} Tentando de novo.')
            return self._abrir_consulta(busca, trecho, nome)

    def _abrir_consulta(self, busca, trecho, nome):
        """Igual às Funções, mas na aba Consultas: bola azul (árvore toda) → digita o nome → ENTER."""
        achadas = [h for h in self._telas(trecho) if visivel(h)]
        if achadas: return achadas[0]
        self.preparar_procfit()
        cons = self.consultas(); ativar_mdi(cons); time.sleep(0.5)
        p = pid(cons); base = self.dialogos(p); antes = set(janelas_mdi())
        r = rect(cons); dx, dy = self.cfg['funcoes_expandir']
        clicar(cons, r[0] + dx, r[1] + dy); time.sleep(1.2); self.esperar_aguarde(p)
        self.esperar_livre(cons, 'expandindo a aba Consultas')
        arv = [h for h in filhos(cons) if cls(h) == 'TdxDBTreeList' and visivel(h)]
        if len(arv) != 1: raise Parada('Não achei a árvore da aba Consultas do Procfit.')
        arv = arv[0]; ra = rect(arv)
        clicar(cons, ra[0] + 60, ra[1] + 10); time.sleep(0.4)
        for _ in range(len(busca) + 10): tecla(arv, VK_BACK); time.sleep(0.02)
        time.sleep(0.3); digitar_fila(arv, busca); time.sleep(0.6)
        self.esperar_livre(arv, 'digitando na aba Consultas')
        self.log(f'  Consultas: digitei "{busca}"; apertando ENTER.')
        tecla(arv, VK_RETURN)
        fim = time.monotonic() + 45
        while time.monotonic() < fim:
            if self.aguarde(p): self.esperar_aguarde(p)
            if [h for h in self._telas(trecho) if visivel(h)] or self.dialogos(p) - base: break
            time.sleep(0.3)
        time.sleep(1.0); self.esperar_aguarde(p)
        self.vigiar(p, base, 1.0, f'ao abrir "{nome}" pela aba Consultas')
        achadas = [h for h in self._telas(trecho) if visivel(h)]
        if achadas:
            self.log(f'  Tela "{titulo(achadas[0])}" aberta pela aba Consultas.'); return achadas[0]
        outras = [titulo(h) for h in janelas_mdi() if h not in antes]
        raise Parada(f'Digitei "{busca}" na aba Consultas, mas abriu {outras[0]!r}.' if outras
                     else f'Digitei "{busca}" na aba Consultas e apertei ENTER, mas a tela "{nome}" não abriu.')

    def copiar_consulta(self, janela, nome):
        """Seta azul da barra de uma tela de consulta → texto (TAB entre colunas) da grade inteira."""
        return tabela_tsv(self.copiar_texto(janela, nome))

    def copiar_texto(self, janela, nome, espera=None):
        """v9.10: o texto cru da seta azul (o Estoque tem colunas com o mesmo nome; o tabela_tsv ficaria com a última)."""
        para_frente(janela); ativar_mdi(janela); time.sleep(0.4)
        with _trava_clipboard:
            guardado = guardar_clipboard()                   # v9.0: devolve o que a pessoa tinha copiado
            try:
                limpar_clipboard()
                clicar(janela, *self.cfg['cons_copiar'])
                texto = ''; fim = time.monotonic() + float(espera or self.cfg.get('cons_copiar_espera_s', 30))
                while time.monotonic() < fim and not texto.strip():
                    time.sleep(0.3)
                    if hasattr(self, 'checar'): self.checar()          # v9.11: Estoque cancelado
                    if self.aguarde(pid(janela)): self.esperar_aguarde(pid(janela))
                    texto = ler_clipboard()
            finally:
                devolver_clipboard(guardado)
        if not texto.strip(): raise Parada(f'A seta azul de "{nome}" não copiou a lista.')
        return texto

    @staticmethod
    def conexao_caiu(msg):
        """v9.8: a rede do Procfit caiu ("[DBNETLIB] Erro geral de rede") e a tela ficou com os dados fechados
        ("Cannot perform this operation on a closed dataset", 12/12 15:28). Fechar e abrir a tela reabre os dados."""
        m = str(msg).lower()
        return 'closed dataset' in m or 'dbnetlib' in m or 'erro geral de rede' in m

    def reabrir_por_rede(self, tela, nome, motivo=None):
        """v9.8: fecha as mensagens, ESC e fecha a tela (WM_CLOSE = o X de cima da tela); o chamador abre de novo.
        v9.8.3 (ensinado pela loja): é também o jeito de sair do "Não é Permitido Iniciar uma Nova Operação":
        ESC, X de cima para fechar a Conferência e Ctrl+I. Se perguntar para cancelar, responde Sim."""
        p = pid(tela)
        self.log(f'  {motivo or f"A conexão do Procfit caiu e a tela {nome} ficou sem os dados"}: ESC e fechando a tela {nome} (X de cima) para abrir de novo.')
        self.fechar_mensagens(p); time.sleep(0.5)
        para_frente(tela); ativar_mdi(tela)
        tecla(foco(tela) or tela, VK_ESCAPE); time.sleep(0.5); self.fechar_mensagens(p)
        base = self.dialogos(p)
        u.PostMessageW(tela, 0x10, 0, 0); fim = time.monotonic() + 8
        while time.monotonic() < fim and u.IsWindow(tela) and visivel(tela):
            novos = [h for h in self.dialogos(p) - base if visivel(h) and 'aguarde' not in titulo(h).lower()]
            if novos:
                txt = self.texto_dialogo(novos[0])
                if self.conexao_caiu(txt) or 'nova opera' in txt.lower():    # o mesmo erro de novo: fecha e espera
                    self.fechar_mensagens(p); base = self.dialogos(p); continue
                if 'pendente' in txt.lower() or 'possível fechar' in txt.lower() or 'possivel fechar' in txt.lower():
                    # v9.8.5: "Existe Operação Pendente, Portanto não é Possível Fechar o Formulário" (12/12 15:34): a
                    # operação ficou presa (o X dá "closed dataset"): só reabrindo o Procfit.
                    self.fechar_mensagens(p)
                    self.reiniciar_procfit(f'A tela {nome} não fecha (operação pendente presa)')
                    return
                if self.botao(novos[0], 'sim'):                              # "cancelar a operação?": Sim
                    self.log(f'  O Procfit perguntou ao fechar a tela: {txt}. Apertando "Sim".')
                    self.apertar(novos[0], 'sim'); base = self.dialogos(p); time.sleep(0.5); continue
                raise Parada(f'Ao fechar a tela {nome} (depois da queda de rede) o Procfit perguntou: {txt}. Responda no PC e toque em Retomar.')
            time.sleep(0.2)
        if u.IsWindow(tela) and visivel(tela):
            raise Parada(f'A conexão do Procfit caiu e não consegui fechar a tela {nome}. Feche-a no PC (ou reinicie o Procfit) e toque em Retomar.')
        time.sleep(1.0)

    def reiniciar_procfit(self, motivo):
        """v9.8 (pedido da loja): o erro se repete mesmo com a tela reaberta → fecha o Procfit do conector (o X do
        menu principal = WM_CLOSE; confirma o "Sim" se perguntar) e abre de novo (login pelo site, se pedir).
        Só é chamado na ABERTURA de uma conferência: nada em edição se perde."""
        m = self.menu()
        self.log(f'  {motivo}: fechando o Procfit do conector e abrindo de novo.')
        if m:
            p = pid(m); self.fechar_mensagens(p); time.sleep(0.4)
            u.PostMessageW(m, 0x10, 0, 0); fim = time.monotonic() + 40
            while time.monotonic() < fim and u.IsWindow(m):
                for d in self.dialogos(p):
                    if not visivel(d) or 'aguarde' in titulo(d).lower(): continue
                    if self.botao(d, 'sim'): self.apertar(d, 'sim')
                    elif self.botao(d, 'sair'): self.apertar(d, 'sair')
                    elif self.botao(d, 'ok'): self.apertar(d, 'ok')
                time.sleep(0.5)
            if u.IsWindow(m):
                self.log('  O Procfit não fechou pelo X em 40 s: encerrando o processo do Procfit do conector.')
                k = ctypes.windll.kernel32; hp = k.OpenProcess(0x0001, False, p)
                if hp: k.TerminateProcess(hp, 1); k.CloseHandle(hp)
                time.sleep(3)
            time.sleep(3)
        self.preparar_procfit()
        self.log('  Procfit aberto de novo.')

    def tc_fechar_tela(self, tela):
        """Fecha a Conferencia de Transferência (WM_CLOSE), usada quando ela mostra uma conferência já gravada: o
        Ctrl+I só abre uma nova com a tela vazia. Se o Procfit perguntar algo, para (não descarta nada sozinho)."""
        p = pid(tela); base = self.dialogos(p)
        u.PostMessageW(tela, 0x10, 0, 0); fim = time.monotonic() + 5
        while time.monotonic() < fim and u.IsWindow(tela) and visivel(tela):
            novos = [h for h in self.dialogos(p) - base if visivel(h) and 'aguarde' not in titulo(h).lower()]
            if novos:
                raise Parada(f'Ao fechar a Conferencia de Transferência o Procfit perguntou: {self.texto_dialogo(novos[0])}. Responda no PC.')
            time.sleep(0.15)
        if u.IsWindow(tela) and visivel(tela): raise Parada('Não consegui fechar a Conferencia de Transferência para abrir uma nova.')
        self.log('  Conferencia de Transferência fechada; abrindo de novo, vazia.')

    def fechar_tela_consulta(self, janela):
        if not visivel(janela): return
        ativar_mdi(janela); time.sleep(0.2); clicar(janela, *self.cfg['cons_fechar'])
        fim = time.monotonic() + 4
        while time.monotonic() < fim and visivel(janela): time.sleep(0.15)

    def recebimentos(self, rom):
        """Follow Up dos Romaneios _ Loja: Data Inicial = dia 1º do mês anterior, Data Final = hoje, Origem vazia,
        Destino = loja; seta verde; seta azul copia tudo. Devolve as linhas do romaneio (Recebimento, NF, Status...)."""
        t = self.abrir_consulta(self.cfg['busca_followup'], self.FOLLOWUP, self.FOLLOWUP)
        para_frente(t); ativar_mdi(t); time.sleep(0.4)
        p = pid(t); base = self.dialogos(p)
        # Consulta já com resultado na tela: procura o romaneio nela antes de voltar aos Parâmetros (consultar de
        # novo demora). Só usa se achar o romaneio com Recebimento (sem ele, a nota pode ter sido recebida depois).
        if next((h for h in filhos(t) if cls(h) == 'TdxDBGrid' and visivel(h)), None):
            try:
                linhas = self.copiar_consulta(t, 'Follow Up dos Romaneios')
                achadas = [x for x in linhas if re.sub(r'\D', '', x.get('romaneio', '')) == str(rom)]
                if any(re.sub(r'\D', '', x.get('recebimento', '')) for x in achadas):
                    self.log(f'  Follow Up: romaneio {rom} achado no resultado que já estava na tela ({len(linhas)} linha(s)).')
                    return achadas
                self.log(f'  Follow Up: romaneio {rom} {"sem Recebimento" if achadas else "não está"} no resultado da tela; consultando de novo.')
            except Parada as e:
                self.log(f'  Follow Up: não copiei o resultado da tela ({e}); consultando de novo.')
        hoje = dt.date.today(); ini = (hoje.replace(day=1) - dt.timedelta(days=1)).replace(day=1)
        aba = next((h for h in filhos(t) if cls(h) == 'TRzTabSheet' and titulo(h).startswith('Par')), None)
        if aba and not visivel(aba):                       # resultado anterior na frente: volta para Parâmetros
            ra = rect(aba); clicar(t, ra[0] + 30, ra[1] - 12); time.sleep(0.6)
        datas = sorted([h for h in filhos(t) if cls(h) == 'TDateEdit' and visivel(h)], key=lambda h: rect(h)[1])
        eds = sorted([h for h in filhos(t) if cls(h) == 'TEdit' and visivel(h)], key=lambda h: rect(h)[1])
        if len(datas) < 2 or len(eds) < 2: raise Parada('O Follow Up dos Romaneios mudou: não achei Datas, Origem e Destino.')
        def pôr(h, txt, nome):
            b = ctypes.create_unicode_buffer(txt); enviar(h, WM_SETTEXT, 0, ctypes.cast(b, ctypes.c_void_p).value); time.sleep(0.15)
            if ler(h).strip() != txt: raise Parada(f'Follow Up: escrevi {txt!r} em {nome}, mas o campo mostra {ler(h)!r}.')
        pôr(datas[0], ini.strftime('%d/%m/%Y'), 'Data Inicial'); pôr(datas[1], hoje.strftime('%d/%m/%Y'), 'Data Final')
        pôr(eds[0], '', 'Origem'); pôr(eds[1], str(self.cfg['transf_destino']), 'Destino')
        self.log(f'  Follow Up: {ini:%d/%m/%Y} a {hoje:%d/%m/%Y}, destino {self.cfg["transf_destino"]}; seta verde.')
        clicar(t, *self.cfg['cons_executar']); time.sleep(1.5)
        fim = time.monotonic() + float(self.cfg.get('followup_espera_s', 180))
        grade = None
        while time.monotonic() < fim:
            if self.aguarde(p): self.esperar_aguarde(p, 600)
            try: enviar(t, 0, 0, 0, 1000)                 # WM_NULL: ainda consultando?
            except Travado: time.sleep(0.5); continue
            grade = next((h for h in filhos(t) if cls(h) == 'TdxDBGrid' and visivel(h)), None)
            if grade: break
            if self.dialogos(p) - base: break
            time.sleep(0.5)
        self.vigiar(p, base, 1.0, 'na consulta do Follow Up')
        if not grade: raise Parada('O Follow Up dos Romaneios não mostrou o resultado. Confira o Procfit.')
        time.sleep(1.0)
        linhas = self.copiar_consulta(t, 'Follow Up dos Romaneios')
        achadas = [x for x in linhas if re.sub(r'\D', '', x.get('romaneio', '')) == str(rom)]
        self.log(f'  Follow Up: {len(linhas)} linha(s); romaneio {rom}: {len(achadas)}.')
        return achadas

    def consulta_pelo_atalho(self, tela, n, trecho, antes, segundos=30):
        """v9.9: Consulta Auxiliar pelo teclado: Shift+F<n> abre a n-ésima consulta (botões com ícone de tabela) da
        tela, na ordem da barra. Plano B quando o clique no link não abre. Se o Procfit mostrar erro (Access violation
        já apareceu no Cadastro de Produtos com o atalho), fecha o erro e devolve None."""
        try:
            p = pid(tela); base = self.dialogos(p)
            para_frente(tela); ativar_mdi(tela); time.sleep(0.3)
            self.log(f'  O link não abriu "{trecho}"; tentando o atalho Shift+F{n}.')
            tecla_dirigida(0x6F + n, (0x10,))                       # VK_F1 = 0x70
            fim = time.monotonic() + segundos
            while time.monotonic() < fim:
                if self.aguarde(p): self.esperar_aguarde(p)
                j = next((h for h in janelas_mdi() if h not in antes and trecho.lower() in titulo(h).lower()), None)
                if j: self.log(f'  Shift+F{n} abriu "{titulo(j)}".'); return j
                novos = [d for d in self.dialogos(p) - base if visivel(d)]
                if novos:
                    for d in novos:
                        self.log(f'  Shift+F{n}: o Procfit mostrou "{self.texto_dialogo(d) or titulo(d)}"; fechando.')
                        self.fechar_com_esc(d)
                    return None
                time.sleep(0.3)
        except Travado:
            raise
        except Exception as e:
            self.log(f'  Shift+F{n} não funcionou: {e}')
        return None

    def tc_diverg(self, tela):
        """Link "Divergências Romaneio" → "Divergencias de Conferencia Lojas Por Romaneio" → seta azul → X.
        Traz todos os produtos do romaneio (Qtde Original, Qtde Conferida, Divergência)."""
        para_frente(tela); ativar_mdi(tela)
        p = pid(tela); antes = set(janelas_mdi())
        clicar(tela, *self.ponto(tela, 'transf_diverg_link'))
        janela = None; fim = time.monotonic() + 30
        while time.monotonic() < fim and not janela:
            if self.aguarde(p): self.esperar_aguarde(p)
            janela = next((h for h in janelas_mdi() if h not in antes and self.DIVERG_LOJA.lower() in titulo(h).lower()), None)
            time.sleep(0.2)
        if not janela:
            janela = next((h for h in self._telas(self.DIVERG_LOJA) if visivel(h)), None)   # já estava aberta
        if not janela:
            janela = self.consulta_pelo_atalho(tela, 1, self.DIVERG_LOJA, antes)          # v9.9: plano B Shift+F1
        if not janela: raise Parada('O link "Divergências Romaneio" não abriu a lista de divergências (nem o Shift+F1).')
        try:
            time.sleep(1.0); self.esperar_aguarde(p)
            linhas = self.copiar_consulta(janela, 'Divergências Romaneio')
        finally:
            self.fechar_tela_consulta(janela)
            para_frente(tela); ativar_mdi(tela)
        def num(v):
            v = str(v or '').strip().replace('.', '').replace(',', '.')
            try: return float(v)
            except ValueError: return 0.0
        itens = [{'produto': re.sub(r'\D', '', x.get('produto', '')).lstrip('0') or x.get('produto', ''), 'descricao': x.get('descrição', x.get('descricao', '')),
                  'qtde': num(x.get('qtde original')), 'conf': num(x.get('qtde conferida')), 'div': num(x.get('divergência', x.get('divergencia')))}
                 for x in linhas if x.get('produto')]
        if not itens:
            # v8.52 (regra da loja): lista vazia = sem divergência → grava, lança no mapa e conclui no site.
            self.log('  Divergências Romaneio: lista vazia = sem divergência.')
            return []
        self.log(f'  Divergências Romaneio: {len(itens)} produto(s), {sum(1 for i in itens if i["div"])} com diferença.')
        return itens

    def tc_abrir(self, t):
        """Ctrl+I, Estoque Recebimento, TAB, Romaneio, TAB, TAB (cursor na F1-Coleta). Devolve o nº da conferência.
        Se a tela já estiver nesta conferência (mesmo romaneio), reaproveita."""
        tela = self.tc_tela(); cp = self.tc_campos(tela)
        rom, receb = str(t['romaneio']), str(t['recebimento'])
        sem_rom = len(t.get('recebimentos') or []) > 1                # v8.46: vários Recebimentos → romaneio em branco
        num, rom_tela = re.sub(r'\D', '', ler(cp['conferencia'])), re.sub(r'\D', '', ler(cp['romaneio']))
        if sem_rom and num and num == str(t.get('procfit_conferencia') or ''):
            self.log(f'  Conferencia de Transferência: a conferência {num} (romaneio {rom}, vários Recebimentos) já está na tela: reaproveitando.')
            return num
        if num and rom_tela == rom:
            if num == str(t.get('procfit_conferencia') or ''):            # aberta por este mesmo pedido do site
                self.log(f'  Conferencia de Transferência: o romaneio {rom} já está aberto na conferência {num}: reaproveitando.')
                return num
            # Outra conferência deste romaneio na tela (já existia no Procfit): é o caso "já informado".
            self.log(f'  O romaneio {rom} já está na conferência {num} (aberta na tela): tratando como já conferido.')
            raise JaConferida(num)
        if num or ler(cp['recebimento']).strip():
            # Conferência não gravada (de um pedido anterior): X + Sim descarta. Gravada: o X não pergunta nada.
            self.tc_cancelar(tela, f'a conferência {num or "(sem número)"} que estava na tela', gravada_ok=True)
            tela = self.tc_tela()
        def ctrl_i(tela):
            p = pid(tela); base = self.dialogos(p)
            atalho_ctrl('i'); time.sleep(1.0); self.esperar_aguarde(p); self.vigiar(p, base, 1.0, 'ao apertar CTRL+I')
            cp = self.tc_campos(tela)
            limpa = not re.sub(r'\D', '', ler(cp['conferencia'])) and not ler(cp['recebimento']).strip() and not ler(cp['romaneio']).strip()
            return limpa and foco(tela) == cp['recebimento']
        try:
            ok_i = ctrl_i(tela)
        except Parada as e:
            if not (self.conexao_caiu(e) or 'nova opera' in str(e).lower()): raise   # v9.8.3: também a Nova Operação
            self.reabrir_por_rede(tela, 'Conferencia de Transferência')     # v9.8: rede caiu → reabre a tela
            tela = self.tc_tela()
            try:
                ok_i = ctrl_i(tela)
            except Parada as e2:
                if not (self.conexao_caiu(e2) or 'nova opera' in str(e2).lower()): raise
                self.reiniciar_procfit('O erro de conexão se repetiu')      # 2ª vez: reabre o Procfit
                tela = self.tc_tela(); ok_i = ctrl_i(tela)
        if not ok_i:
            # O Ctrl+I não limpou (a tela mostrava uma conferência gravada): descarta o que o Ctrl+I possa ter
            # começado, fecha a tela, abre de novo (vazia) e tenta mais uma vez.
            self.log('  O Ctrl+I não limpou a Conferencia de Transferência: fechando e abrindo a tela de novo.')
            self.tc_cancelar(tela, 'o que o Ctrl+I começou', gravada_ok=True)
            self.tc_fechar_tela(tela)
            tela = self.tc_tela()
            if not ctrl_i(tela):
                raise Parada('Depois do Ctrl+I a Conferencia de Transferência não ficou vazia com o cursor no "Estoque Recebimento". '
                             'Deixe a tela vazia no PC e toque em Retomar.')
        p = pid(tela); base = self.dialogos(p); cp = self.tc_campos(tela)
        digitar(cp['recebimento'], receb); time.sleep(0.2)
        if ler(cp['recebimento']).strip() != receb:
            raise Parada(f'Estoque Recebimento: digitei {receb} mas o campo mostra {ler(cp["recebimento"])!r}.')
        self.log(f'  Estoque Recebimento: {receb} conferido; TAB.')
        tecla(cp['recebimento'], VK_TAB); time.sleep(1.0); self.esperar_aguarde(p)
        self.vigiar(p, base, 1.5, f'ao informar o Recebimento {receb}')
        cp = self.tc_campos(tela)
        if foco(tela) != cp['romaneio']:
            raise Parada(f'Depois do Recebimento {receb} o cursor não foi para o "Estoque Transferência (Romaneio)".')
        if sem_rom:
            if ler(cp['romaneio']).strip():
                raise Parada(f'Vários Recebimentos: o romaneio devia ficar em branco, mas o campo mostra {ler(cp["romaneio"])!r}.')
            self.log(f'  Vários Recebimentos: romaneio em branco (vai no fim, com o maior Recebimento); TAB TAB.')
        else:
            digitar(cp['romaneio'], rom); time.sleep(0.2)
            if ler(cp['romaneio']).strip() != rom:
                raise Parada(f'Romaneio: digitei {rom} mas o campo mostra {ler(cp["romaneio"])!r}.')
            self.log(f'  Romaneio: {rom} conferido; TAB TAB.')
        for i in (1, 2):
            tecla(foco(tela) or cp['romaneio'], VK_TAB); time.sleep(1.0); self.esperar_aguarde(p)
            ja = self.tc_ja_informado(p, base)
            if ja:
                # "ATENÇÃO!! Romaneio já informado na Conferência:3149717": fecha, descarta a inclusão e abre a
                # conferência que já existe pelo Registro (sem mexer nela).
                self.log(f'  Procfit: romaneio {rom} já informado na conferência {ja}; abrindo ela pelo Registro.')
                self.tc_cancelar(self.tc_tela(), f'a inclusão do romaneio {rom}', voltar_ok=True)
                try:
                    self.tc_registro(self.tc_tela(), ja)
                except Travado:
                    raise
                except Parada as e:                     # v8.59: tela num estado estranho: fecha, reabre vazia e tenta de novo
                    tela2 = self.tc_tela()
                    self.log(f'  O Registro {ja} não abriu com a tela assim ({e}); fechando e abrindo a tela vazia.')
                    self.fechar_mensagens(pid(tela2))
                    self.tc_fechar_tela(tela2); self.tc_registro(self.tc_tela(), ja)
                raise JaConferida(ja)
            self.vigiar(p, base, 1.5, f'no TAB {i} depois do romaneio {rom}')
        num = re.sub(r'\D', '', ler(self.tc_campos(tela)['conferencia']))
        if not num: raise Parada(f'O Procfit não deu número para a conferência do romaneio {rom}.')
        self.log(f'  Conferencia de Transferência {num} aberta (Recebimento {receb}, romaneio {rom}); cursor em {cls(foco(tela)) or "?"}.')
        return num

    def tc_campo(self, tela, nome, valor, onde):
        """v8.46: troca o valor de um campo do cabeçalho da conferência aberta (clique, apaga, digita, confere, TAB)."""
        para_frente(tela); ativar_mdi(tela)
        p = pid(tela); self.fechar_mensagens(p)
        # v9.4: linha da F1-Coleta pendente (código recusado que ficou na grade) prende a tela: o Procfit trava o
        # cabeçalho e responde "Não é Permitido Iniciar uma Nova Operação sem Concluir a Anterior" ao lápis.
        self.tc_soltar_grade(tela)
        base = self.dialogos(p); h = self.tc_campos(tela)[nome]
        valor = str(valor)
        if u.GetWindowLongW(h, -16) & 0x800:                                     # ES_READONLY
            # v8.48 (ensinado pela loja): conferência já gravada (Ctrl+G) → campos travados. Lápis amarelo (3º botão da
            # barra, o mesmo das outras telas) libera a edição; o Ctrl+G da finalização salva depois.
            for vez in (1, 2):
                self.log(f'  {onde} travado: apertando o lápis (editar).')
                clicar(tela, *self.ponto(tela, 'botao_editar')); time.sleep(1.2); self.esperar_aguarde(p)
                try:
                    self.vigiar(p, base, 1.0, 'ao apertar o lápis (editar) na Conferencia de Transferência')
                except Parada as e:
                    if 'nova opera' not in str(e).lower() or vez == 2: raise
                    # Já está em edição (ou com a grade pendente): fecha o aviso, solta a grade e confere de novo.
                    self.log('  O Procfit disse que já há uma operação aberta: fechando o aviso e soltando a F1-Coleta.')
                    self.fechar_mensagens(p); time.sleep(0.4); self.tc_soltar_grade(tela, forte=True)
                    base = self.dialogos(p)
                h = self.tc_campos(tela)[nome]
                if not (u.GetWindowLongW(h, -16) & 0x800): break
            if u.GetWindowLongW(h, -16) & 0x800:
                raise Parada(f'Apertei o lápis, mas o campo {onde} continua bloqueado na Conferencia de Transferência. '
                             f'Troque para {valor} no Procfit e toque em Retomar.')
            self.log('  Conferência em edição (lápis).')
        # v8.47: teclado de verdade (como na F1-Coleta). Com mensagens (WM_SETTEXT/WM_CHAR) o Procfit, com itens já
        # gravados, devolvia o número antigo no meio ("99846739984674") ou deixava o campo vazio.
        for tentativa in (1, 2):
            r = rect(h); clicar(tela, (r[0] + r[2]) // 2, (r[1] + r[3]) // 2); time.sleep(0.4)
            if foco(tela) != h:                                                  # v8.49: segunda tentativa
                self.fechar_mensagens(p); time.sleep(0.6)
                clicar(tela, (r[0] + r[2]) // 2, (r[1] + r[3]) // 2); time.sleep(0.6)
            if foco(tela) != h:
                # v9.5: com uma mensagem do Procfit aberta (mesmo atrás de outra janela) a janela principal fica
                # desligada e nenhum clique pega: fecha as mensagens, solta a grade e clica de novo.
                self.fechar_mensagens(p); self.tc_soltar_grade(tela); time.sleep(0.4)
                clicar(tela, (r[0] + r[2]) // 2, (r[1] + r[3]) // 2); time.sleep(0.6)
            if foco(tela) != h:
                atual = foco(tela)
                raise Parada(f'Não consegui pôr o cursor no campo {onde} da Conferencia de Transferência '
                             f'(o cursor está em {cls(atual) or "?"} {ler(atual)!r}).')
            tecla_real(0x24); time.sleep(0.05)                                   # Home
            teclado(0x10, 0); time.sleep(0.03); tecla_real(0x23); time.sleep(0.03); teclado(0x10, 2)   # Shift+End
            time.sleep(0.05); tecla_real(0x2E); time.sleep(0.25)                  # Delete
            for ch in valor: tecla_real(ord(ch)); time.sleep(0.05)
            time.sleep(0.3)
            if ler(h).strip() == valor: break
            self.log(f'  {onde}: digitei {valor} mas o campo mostra {ler(h)!r}; tentando de novo.')
        else:
            raise Parada(f'{onde}: digitei {valor} mas o campo mostra {ler(h)!r}. Arrume o campo no Procfit e toque em Retomar.')
        tecla(h, VK_TAB); time.sleep(1.0); self.esperar_aguarde(p)
        if nome == 'romaneio':
            ja = self.tc_ja_informado(p, base, esc=True)
            if ja: raise Parada(f'O Procfit disse que o romaneio {valor} já foi informado na conferência {ja}. Confira no PC e toque em Retomar.')
        self.vigiar(p, base, 1.5, f'ao informar {onde} {valor}')
        self.log(f'  {onde}: {valor} informado na conferência aberta.')

    def tc_soltar_grade(self, tela, forte=False):
        """v9.4: ESC no editor da F1-Coleta e na grade (descarta a linha nova/pendente, como a pessoa faz). Não mexe
        em linha já lançada. forte: ESC duas vezes na grade."""
        try: g = self.tc_grade(tela)
        except Parada: return
        f = foco(tela)
        if not forte and f != g and cls(f) != 'TDBGridInplaceEdit': return
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.3)
        for _ in range(2 if forte else 1): tecla(g, VK_ESCAPE); time.sleep(0.3)
        _nulo(g)

    def tc_limpar_romaneio(self):
        """v8.49: depois de o Procfit recusar o romaneio ("já informado"...), o cursor fica preso no campo do romaneio com
        o número recusado: apaga (teclado de verdade) para poder voltar ao Estoque Recebimento."""
        tela = self.tc_tela(); h = self.tc_campos(tela)['romaneio']
        if foco(tela) != h:
            r = rect(h); clicar(tela, (r[0] + r[2]) // 2, (r[1] + r[3]) // 2); time.sleep(0.4)
        if foco(tela) != h: self.log('  Romaneio recusado: o cursor não está no campo do romaneio; sigo.'); return
        tecla_real(0x24); time.sleep(0.05)
        teclado(0x10, 0); time.sleep(0.03); tecla_real(0x23); time.sleep(0.03); teclado(0x10, 2)
        time.sleep(0.05); tecla_real(0x2E); time.sleep(0.4)
        self.log(f'  Romaneio recusado apagado do campo (agora {ler(h)!r}).')

    def tc_recebimento_tela(self, tela):
        return re.sub(r'\D', '', ler(self.tc_campos(tela)['recebimento']))

    def fechar_com_esc(self, d):
        """v8.49 (ensinado pela loja): mensagem de erro da Conferencia de Transferência fecha com ESC (não com Sair)."""
        para_frente(d); time.sleep(0.2); tecla_real(VK_ESCAPE); time.sleep(0.6)
        if u.IsWindow(d) and visivel(d): tecla(d, VK_ESCAPE); time.sleep(0.6)
        return not (u.IsWindow(d) and visivel(d))

    def tc_ja_informado(self, p, base, segundos=2.0, esc=False):
        """Mensagem "Romaneio já informado na Conferência:N" aberta? Fecha (Sair; esc=True: ESC) e devolve N; senão None."""
        fim = time.monotonic() + segundos
        while time.monotonic() < fim:
            for d in self.dialogos(p) - base:
                m = re.search(r'j[áa] informado na Confer\w*\s*:?\s*(\d+)', self.texto_dialogo(d), re.I)
                if m and esc:
                    self.log(f'  Procfit: "{self.texto_dialogo(d)[:120]}" — fechando com ESC.')
                    if not self.fechar_com_esc(d): raise Parada('A mensagem "romaneio já informado" não fechou com ESC. Feche no PC e toque em Retomar.')
                    return m.group(1)
                if m:
                    if self.botao(d, 'sair'): self.apertar(d, 'sair')
                    else: tecla(d, VK_ESCAPE)
                    time.sleep(0.8)
                    return m.group(1)
            time.sleep(0.1)
        return None

    def tc_registro(self, tela, num):
        """Abre uma conferência existente pelo campo "Registro...". v9.9: se ele não abrir, plano B pela lupa
        (filtro da coluna Conferência → dois cliques), o mesmo caminho que já funciona na Conferência de Rom."""
        try:
            return self._tc_registro(tela, num)
        except Travado:
            raise
        except Parada as e:
            erro = e
        self.log(f'  O Registro não abriu a conferência {num} ({erro}); plano B: lupa com o filtro Conferência.')
        p = pid(tela); self.fechar_mensagens(p); self.fechar_consulta(p)
        tela = self.tc_tela()
        try:
            self._pesquisar_lupa(tela, 'consulta_filtro_conferencia', str(num), 'Conferência', 'a conferência')
        except Travado:
            raise
        except Parada as e2:
            try: self.fechar_consulta(pid(tela))
            except Exception: pass
            raise Parada(f'{erro} Plano B pela lupa também falhou: {e2}') from None
        fim = time.monotonic() + 10
        while time.monotonic() < fim and re.sub(r'\D', '', ler(self.tc_campos(self.tc_tela())['conferencia'])) != str(num):
            time.sleep(0.3)
        atual = re.sub(r'\D', '', ler(self.tc_campos(self.tc_tela())['conferencia']))
        if atual != str(num): raise Parada(f'Pesquisei a conferência {num} pela lupa, mas a tela mostra a {atual or "(vazia)"}.')
        self.log(f'  Conferência {num} aberta pela lupa (plano B).')

    def _tc_registro(self, tela, num):
        """Número no campo "Registro..." do topo da tela + ENTER. Confere o número."""
        r0 = rect(tela)
        cand = [h for h in filhos(tela) if visivel(h) and cls(h) == 'TEdit' and rect(h)[1] - r0[1] < 60]
        if not cand: raise Parada('Não achei o campo "Registro" no topo da Conferencia de Transferência.')
        reg = min(cand, key=lambda h: rect(h)[0]); p = pid(tela); base = self.dialogos(p)
        para_frente(tela); ativar_mdi(tela)
        rr = rect(reg); clicar(tela, (rr[0] + rr[2]) // 2, (rr[1] + rr[3]) // 2); time.sleep(0.3)
        digitar(reg, str(num)); time.sleep(0.2)
        if ler(reg).strip() != str(num): raise Parada(f'Digitei {num} no Registro, mas o campo mostra {ler(reg)!r}.')
        tecla(reg, VK_RETURN); time.sleep(1.5); self.esperar_aguarde(p)
        self.vigiar(p, base, 1.5, f'ao abrir a conferência {num} pelo Registro')
        atual = re.sub(r'\D', '', ler(self.tc_campos(tela)['conferencia']))
        if atual != str(num): raise Parada(f'Abri o Registro {num}, mas a tela mostra a conferência {atual or "(vazia)"}.')
        self.log(f'  Conferência {num} aberta pelo Registro.')

    def tc_reler(self, num, rom):
        """v8.56: "Puxar divergência do Procfit" (site V148): abre a conferência GRAVADA pelo Registro e lê o
        Divergências Romaneio de novo, depois de a loja corrigir à mão. Não muda nada no Procfit. Conferência em
        edição (não gravada) na tela: para, para não descartar o trabalho de ninguém."""
        num, rom = str(num), str(rom)
        tela = self.tc_tela(); cp = self.tc_campos(tela)
        atual = re.sub(r'\D', '', ler(cp['conferencia']))
        if atual != num:
            if (atual or ler(cp['recebimento']).strip()) and not (u.GetWindowLongW(cp['recebimento'], -16) & 0x800):
                raise Parada(f'A Conferencia de Transferência está com a conferência {atual or "(sem número)"} em edição (não gravada). '
                             'Grave (Ctrl+G) ou cancele no PC e toque em "Puxar divergência do Procfit" de novo.')
            try:
                self.tc_registro(tela, num)
            except Travado:
                raise
            except Parada as e:
                self.log(f'  O Registro {num} não abriu com a tela assim ({e}); fechando e abrindo a tela vazia.')
                self.fechar_mensagens(pid(tela))
                self.tc_fechar_tela(tela); tela = self.tc_tela(); self.tc_registro(tela, num)
        else:
            self.log(f'  A conferência {num} já está na tela.')
        rom_tela = re.sub(r'\D', '', ler(self.tc_campos(tela)['romaneio']))
        if rom_tela != rom:
            raise Parada(f'A conferência {num} está com o romaneio {rom_tela or "(vazio)"}, não com o {rom}. Confira no Procfit.')
        time.sleep(2.0); self.esperar_aguarde(pid(tela))
        esperado = self.tc_diverg(self.tc_tela())
        if not esperado:
            # v8.57: lista vazia conclui sem ocorrência: confirma com uma segunda leitura (a 1ª pode ter copiado
            # antes de a lista carregar; 09/12 15:44 leu vazio 1 min depois de gravar com 4 divergências).
            self.log('  Lista vazia na releitura: conferindo de novo daqui a 4 s.')
            time.sleep(4.0); self.esperar_aguarde(pid(tela))
            esperado = self.tc_diverg(self.tc_tela())
        return esperado

    def tc_editar(self, num, rom):
        """v9.7 (site V166): "Editar conferência" com ocorrência (esqueceram de bipar): abre a conferência GRAVADA
        pelo Registro e aperta o lápis; daí em diante é igual a uma conferência aberta (itens, Finalizar, Ctrl+G).
        Outra conferência em edição (não gravada) na tela: para, para não descartar o trabalho de ninguém."""
        num, rom = str(num), str(rom)
        tela = self.tc_tela(); cp = self.tc_campos(tela)
        atual = re.sub(r'\D', '', ler(cp['conferencia']))
        gravada = bool(u.GetWindowLongW(cp['recebimento'], -16) & 0x800)
        if atual == num and not gravada:
            self.log(f'  A conferência {num} já está na tela e em edição.')
        else:
            if atual != num and (atual or ler(cp['recebimento']).strip()) and not gravada:
                raise Parada(f'A Conferencia de Transferência está com a conferência {atual or "(sem número)"} em edição (não gravada). '
                             'Grave (Ctrl+G) ou cancele no PC e toque em Retomar.')
            if atual != num:
                try:
                    self.tc_registro(tela, num)
                except Travado:
                    raise
                except Parada as e:
                    self.log(f'  O Registro {num} não abriu com a tela assim ({e}); fechando e abrindo a tela vazia.')
                    self.fechar_mensagens(pid(tela))
                    self.tc_fechar_tela(tela); tela = self.tc_tela(); self.tc_registro(tela, num)
            tela = self.tc_tela()
            rom_tela = re.sub(r'\D', '', ler(self.tc_campos(tela)['romaneio']))
            if rom_tela != rom:
                raise Parada(f'A conferência {num} está com o romaneio {rom_tela or "(vazio)"}, não com o {rom}. Confira no Procfit.')
            p = pid(tela); self.fechar_mensagens(p); self.tc_soltar_grade(tela)
            for vez in (1, 2):
                base = self.dialogos(p)
                self.log(f'  Conferência {num}: apertando o lápis (editar).')
                para_frente(tela); ativar_mdi(tela)
                clicar(tela, *self.ponto(tela, 'botao_editar')); time.sleep(1.2); self.esperar_aguarde(p)
                try:
                    self.vigiar(p, base, 1.0, 'ao apertar o lápis (editar) na Conferencia de Transferência')
                except Parada as e:
                    if 'nova opera' not in str(e).lower() or vez == 2: raise
                    self.log('  O Procfit disse que já há uma operação aberta: fechando o aviso e soltando a F1-Coleta.')
                    self.fechar_mensagens(p); time.sleep(0.4); self.tc_soltar_grade(tela, forte=True)
                if not (u.GetWindowLongW(self.tc_campos(tela)['recebimento'], -16) & 0x800): break
            if u.GetWindowLongW(self.tc_campos(tela)['recebimento'], -16) & 0x800:
                raise Parada(f'Apertei o lápis, mas a conferência {num} continua travada (gravada). Aperte o lápis no Procfit e toque em Retomar.')
            self.log(f'  Conferência {num} em edição (lápis): pronta para os códigos que faltaram.')
        time.sleep(1.0); self.esperar_aguarde(pid(tela))
        esperado = None
        try: esperado = self.tc_diverg(self.tc_tela())
        except Travado: raise
        except Parada as e: self.log(f'  Divergências Romaneio não lido ao editar: {e}. Sigo sem a lista.')
        return esperado

    def tc_conferir(self, tela, t):
        num = re.sub(r'\D', '', ler(self.tc_campos(tela)['conferencia']))
        esperado = str(t.get('procfit_conferencia') or '')
        if not num or (esperado and num != esperado):
            raise Parada(f'A Conferencia de Transferência está na conferência {num or "(vazia)"}, mas o site espera a '
                         f'{esperado or "?"} (romaneio {t.get("romaneio")}). Confira o Procfit e toque em Retomar.')

    def tc_grade(self, tela):
        g = [h for h in filhos(tela) if cls(h) == 'TCRDBGrid' and visivel(h)]
        if len(g) != 1: raise Parada('Não encontrei a grade F1-Coleta da Conferencia de Transferência.')
        return g[0]

    def tc_item(self, t, it, ao_trocar=None):
        """Lança um código (EAN, código interno ou etiqueta L) na F1-Coleta.
        v8.40 (pedido da loja): se o Procfit recusar (não pertence ao romaneio, EAN não encontrado...), o aviso é
        fechado e o ESC apertado (em tc_digitar); o item fica com erro no site e a bipagem continua. O conector
        NÃO tenta mais o código interno sozinho: a pessoa digita o código interno pelo site, se quiser."""
        cod = str(it['codigo']).upper(); self.tc_ultimo_ci = None
        recs = [str(x) for x in (t.get('recebimentos') or [])]
        try:
            return self.tc_digitar(t, it, cod)
        except ItemRecusado as e:
            if not (e.fora_romaneio and len(recs) > 1):
                self.log(f'  {cod} recusado pelo Procfit: aviso fechado e ESC; item pulado.'
                         + ('' if e.fora_romaneio else ' Se quiser, digite o código interno pelo site.'))
                raise
            ultimo = e
        # v8.46: vários Recebimentos — o produto não pertence ao Recebimento da tela: troca para o(s) outro(s) e bipa de novo.
        atual = self.tc_recebimento_tela(self.tc_tela())
        for rec in [r for r in recs if r != atual]:
            self.log(f'  {cod} não pertence ao Recebimento {atual or "?"}: trocando o Estoque Recebimento para {rec}.')
            self.tc_campo(self.tc_tela(), 'recebimento', rec, 'Estoque Recebimento'); atual = rec
            if ao_trocar:
                try: ao_trocar(rec)
                except Exception as e3: self.log(f'  Não avisei o site da troca de Recebimento: {e3}')
            try:
                self.tc_digitar(t, it, cod)
                return f'Lançado no Recebimento {rec}.'
            except ItemRecusado as e2:
                ultimo = e2
                if not e2.fora_romaneio: raise
        self.log(f'  {cod} não pertence a nenhum dos Recebimentos ({", ".join(recs)}); item pulado.')
        raise ItemRecusado(f'{ultimo} Não pertence a nenhum dos Recebimentos ({", ".join(recs)}).', fora_romaneio=True)

    def tc_digitar(self, t, it, cod):
        """Digita `cod` na F1-Coleta como teclado de verdade + ENTER (1 bipe = 1 unidade)."""
        tela = self.tc_tela(); self.tc_conferir(tela, t)
        p = pid(tela); base = self.dialogos(p); g = self.tc_grade(tela)
        f = foco(tela)
        if f != g and cls(f) != 'TDBGridInplaceEdit':
            r = rect(g); clicar(tela, r[0] + 80, r[3] - 15); time.sleep(0.4)     # área vazia da grade: só o foco
            if foco(tela) != g and cls(foco(tela)) != 'TDBGridInplaceEdit':
                raise Parada('Não consegui pôr o cursor na F1-Coleta para lançar o código.')
        self.log(f'Transf. item {it["seq"]}: {cod}.')
        for ch in cod:
            if ch.isalpha():
                teclado(0x10, 0); time.sleep(0.03); tecla_real(ord(ch)); time.sleep(0.03); teclado(0x10, 2)
            else:
                tecla_real(ord(ch))
            time.sleep(0.06)
        time.sleep(0.2)
        ed = self.editor(tela)
        lido = ler(ed).strip().upper() if ed else ''
        if lido and lido != cod:
            tecla(ed, VK_ESCAPE)
            raise ItemRecusado(f'Digitei {cod} mas a F1-Coleta mostra {lido!r}. Apertei ESC; nada foi lançado.')
        self.sem_volta = True
        tecla_real(VK_RETURN); time.sleep(0.6); self.esperar_aguarde(p)
        try:
            self.vigiar(p, base, 1.2, f'ao lançar {cod}')
        except Parada as e:
            # Mensagem do Procfit sobre o código (produto fora do romaneio, não cadastrado...): fecha e segue.
            if self.fechar_mensagens(p):
                # v8.39: depois de fechar o aviso, sempre ESC (descarta o código recusado na F1-Coleta).
                time.sleep(0.3); ed2 = self.editor(tela)
                if ed2: tecla(ed2, VK_ESCAPE)
                else: tecla_real(VK_ESCAPE)
                time.sleep(0.4)
                # v9.4: e ESC na grade: a linha nova vazia ficava pendente e travava o lápis/Estoque Recebimento
                # ("Não é Permitido Iniciar uma Nova Operação sem Concluir a Anterior", 12/12 11:38).
                tecla(g, VK_ESCAPE); time.sleep(0.3); self.fechar_mensagens(p)
                msg = str(e).replace('Responda no PC e toque em Retomar no site.', '').strip()
                fora = bool(re.search(r'pertence|n[ãa]o (est[áa]|consta|faz parte)\w*.{0,30}romaneio', msg, re.I))
                raise ItemRecusado(msg, fora_romaneio=fora) from None
            raise
        self.log(f'  {cod} lançado na F1-Coleta.')
        if re.fullmatch(r'L\d{10}', cod):
            try: self.tc_ultimo_ci = self.tc_produto_etiqueta(tela, cod)
            except Travado: raise
            except Exception as e3: self.log(f'  Etiqueta {cod}: não li o produto na F1-Coleta ({e3}).')
        return None

    def tc_produto_etiqueta(self, tela, cod):
        """v9.4: etiqueta L lançada → código interno (coluna Produto) da linha da F1-Coleta cujo EAN é a etiqueta, para
        o site contar a unidade no produto (o site não conhece a etiqueta). Só lê a tela; None se não achar."""
        cache = self.__dict__.setdefault('_etiquetas', {})
        if cod in cache: return cache[cod]
        time.sleep(0.4); self.esperar_aguarde(pid(tela))
        g = self.tc_grade(tela); r0 = rect(tela)
        self.tc_rolar(g, False)
        # "Codigo LV" = os números da etiqueta sem os zeros (L0001678586 → 1678586); o EAN com a letra L não é lido
        # pelos pixels. Sem a coluna LV, tenta o EAN.
        try: cols = self.tc_colunas(tela, g, ('lv', 'produto')); chave = 'lv'
        except Parada: cols = self.tc_colunas(tela, g, ('ean', 'produto')); chave = 'ean'
        rg = rect(g); y0, y1 = rg[1] - r0[1] + 22, rg[3] - r0[1] - 18
        eans = ler_texto_px(tela, cols[chave][0], cols[chave][1], y0, y1)
        prods = ler_texto_px(tela, cols['produto'][0], cols['produto'][1], y0, y1)
        dig = cod[1:].lstrip('0')
        for y, v in eans.items():
            if not v: continue
            v = v.upper()
            if v == cod or re.sub(r'\D', '', v).lstrip('0') == dig:
                p = next((pv for yy, pv in prods.items() if abs(yy - y) <= 7), None)
                if p and p.isdigit():
                    ci = codigo(p); cache[cod] = ci
                    self.log(f'  Etiqueta {cod} = produto {ci} (lido na F1-Coleta).')
                    return ci
        self.log(f'  Etiqueta {cod}: linha não encontrada na parte visível da F1-Coleta.')
        return None

    # ================================================================ v9.5: Etiquetas de Lote Validade
    # Ensinado pela loja em 12/12/2026: Funções → "5) Etiquetas" → Ctrl+I → TAB×3 → loja (Centro de Estoque) → TAB×3 →
    # EAN → TAB → lote → TAB → validade (MM/AAAA) → TAB → 1 → ENTER → Ctrl+G → Registro = etiqueta → impressora com lupa
    # → impressora ao lado do raio → BALCAO → (a pessoa confirma no site) → OK → Codigo LV vira a etiqueta L.
    def etq_tela(self):
        h, _ = self.garantir_tela(self.cfg['etq_tela'], self.cfg['etq_tela'], self.cfg['busca_etiquetas'])
        para_frente(h); ativar_mdi(h); self.fechar_mensagens(pid(h))
        return h

    def etq_campos(self, tela):
        eds = [h for h in filhos(tela) if cls(h) == 'TDBEdit' and visivel(h)]
        if not eds: raise Parada('Não encontrei os campos da tela Etiquetas de Lote Validade.')
        x0 = min(rect(h)[0] for h in eds)
        col = sorted([h for h in eds if abs(rect(h)[0] - x0) <= 3], key=lambda h: rect(h)[1])
        if len(col) < 6: raise Parada(f'A tela Etiquetas de Lote Validade mudou: esperava 6 campos, achei {len(col)}.')
        return dict(zip(['etiqueta', 'data', 'usuario', 'movimento', 'produto', 'centro'], col))

    @staticmethod
    def etq_teclas(texto):
        """Digita como teclado (dirigido ao campo com o cursor): letras com Shift, números, / - . e espaço."""
        especiais = {'/': 0x6F, '-': 0x6D, '.': 0xBE, ' ': 0x20, ',': 0xBC}
        for ch in str(texto):
            if ch.isalpha():
                teclado(0x10, 0); time.sleep(0.03); tecla_real(ord(ch.upper())); time.sleep(0.03); teclado(0x10, 2)
            elif ch.isdigit(): tecla_real(ord(ch))
            elif ch in especiais: tecla_real(especiais[ch])
            else: raise Parada(f'Não sei digitar o caractere {ch!r} no Procfit.')
            time.sleep(0.06)

    def etq_cancelar(self, tela, oque='a etiqueta em edição'):
        """X (Cancelar) + Sim: descarta a etiqueta não gravada."""
        p = pid(tela); base = self.dialogos(p)
        self.log(f'  Etiquetas: apertando o X (Cancelar) para descartar {oque}.')
        clicar(tela, *self.ponto(tela, 'botao_cancelar')); time.sleep(1.2)
        for d in self.dialogos(p) - base:
            if self.botao(d, 'sim'): self.apertar(d, 'sim'); time.sleep(0.8)
        self.fechar_mensagens(p)

    def etq_criar(self, ean, lote, validade, loja):
        """Inclui e grava (Ctrl+G) a etiqueta. Devolve o número da etiqueta. ItemRecusado se o Procfit recusar
        o EAN/lote/validade (a etiqueta não gravada é descartada)."""
        mm, aaaa = validade.split('/')
        tela = self.etq_tela(); p = pid(tela); cp = self.etq_campos(tela)
        if not (u.GetWindowLongW(cp['movimento'], -16) & 0x800):          # ficou uma etiqueta em edição
            self.etq_cancelar(tela, 'uma etiqueta que estava em edição'); tela = self.etq_tela(); cp = self.etq_campos(tela)
        base = self.dialogos(p)
        self.log(f'Etiqueta de Lote e Validade: EAN {ean}, lote {lote}, validade {validade}, loja {loja}.')
        atalho_ctrl('i'); time.sleep(1.2); self.esperar_aguarde(p)
        self.vigiar(p, base, 1.0, 'ao apertar Ctrl+I na tela Etiquetas de Lote Validade')
        cp = self.etq_campos(tela)
        num = re.sub(r'\D', '', ler(cp['etiqueta']))
        if foco(tela) != cp['movimento']:
            raise Parada(f'Depois do Ctrl+I o cursor devia estar no Movimento da etiqueta, mas está em {cls(foco(tela)) or "?"}.')
        gravou = False
        try:
            for _ in range(3): tecla_real(VK_TAB); time.sleep(0.35)
            if foco(tela) != cp['centro']: raise Parada('Depois de 3 TABs o cursor devia estar no Centro de Estoque da etiqueta.')
            self.etq_teclas(loja); time.sleep(0.2)
            if re.sub(r'\D', '', ler(cp['centro'])) != loja: raise Parada(f'Digitei a loja {loja} no Centro de Estoque, mas o campo mostra {ler(cp["centro"])!r}.')
            for _ in range(3): tecla_real(VK_TAB); time.sleep(0.4)
            self.esperar_aguarde(p); self.vigiar(p, base, 0.8, f'ao informar a loja {loja} na etiqueta')
            g = next((h for h in filhos(tela) if cls(h) == 'TCRDBGrid' and visivel(h)), None)
            f = foco(tela)
            if not g or (f != g and cls(f) != 'TDBGridInplaceEdit'): raise Parada('Depois da loja o cursor devia estar na coluna Ean da etiqueta.')
            # v9.6: a grade guarda a coluna da última vez (depois de um X, os TABs caíam na Qtde e o EAN ia para lá,
            # 12/12 14:56): Home volta para a 1ª coluna (Ean).
            ed = self.editor(tela)
            if ed: tecla(ed, VK_ESCAPE); time.sleep(0.3)
            tecla(g, VK_HOME); time.sleep(0.4)
            for valor, nome in ((ean, 'EAN'), (lote, 'lote'), (f'{mm}{aaaa}', 'validade')):
                self.etq_teclas(valor); time.sleep(0.25)
                ed = self.editor(tela); lido = ler(ed).strip().upper() if ed else ''
                esperado = f'{mm}/{aaaa}' if nome == 'validade' else valor.upper()
                if lido and lido != esperado: raise Parada(f'Digitei {nome} {esperado} na etiqueta, mas o campo mostra {lido!r}.')
                tecla_real(VK_TAB); time.sleep(0.8); self.esperar_aguarde(p)
                self.vigiar(p, base, 1.0, f'ao informar o {nome} {valor} na etiqueta')
            self.etq_teclas('1'); time.sleep(0.2); tecla_real(VK_RETURN); time.sleep(0.8); self.esperar_aguarde(p)
            self.vigiar(p, base, 1.0, 'ao informar a quantidade 1 na etiqueta')
            self.sem_volta = True
            atalho_ctrl('g'); time.sleep(1.5); self.esperar_aguarde(p, 300); gravou = True
            self.vigiar(p, base, 2.0, 'ao gravar a etiqueta (Ctrl+G) — confira no Procfit se ela foi gravada antes de Retomar')
        except Parada as e:
            if gravou: raise
            msg = str(e).replace('Responda no PC e toque em Retomar no site.', '').strip()
            self.fechar_mensagens(p); self.tc_soltar_grade(tela, forte=True); self.etq_cancelar(tela)
            raise ItemRecusado(f'Etiqueta não gravada: {msg}') from None
        depois = re.sub(r'\D', '', ler(self.etq_campos(tela)['etiqueta']))
        num = depois or num
        if not num: raise Parada('Gravei a etiqueta (Ctrl+G), mas não li o número dela. Confira no Procfit e toque em Retomar.')
        self.log(f'  Etiqueta {num} gravada (Ctrl+G).')
        return num

    def etq_registro(self, num):
        """Abre a etiqueta pelo "Registro..." do topo (número + ENTER) e confere o número na tela."""
        tela = self.etq_tela(); r0 = rect(tela); p = pid(tela)
        cand = [h for h in filhos(tela) if visivel(h) and cls(h) == 'TEdit' and rect(h)[1] - r0[1] < 60]
        if not cand: raise Parada('Não achei o campo "Registro" da tela Etiquetas de Lote Validade.')
        reg = min(cand, key=lambda h: rect(h)[0]); base = self.dialogos(p)
        enviar(reg, EM_SETSEL, 0, -1); digitar(reg, str(num)); time.sleep(0.2)
        if ler(reg).strip() != str(num): raise Parada(f'Digitei {num} no Registro da etiqueta, mas o campo mostra {ler(reg)!r}.')
        enviar(reg, WM_KEYDOWN, VK_RETURN, 1); enviar(reg, WM_CHAR, 13, 1); enviar(reg, WM_KEYUP, VK_RETURN, 0xC0000001)
        time.sleep(1.5); self.esperar_aguarde(p); self.vigiar(p, base, 1.0, f'ao abrir a etiqueta {num} pelo Registro')
        atual = re.sub(r'\D', '', ler(self.etq_campos(tela)['etiqueta']))
        if atual != str(num): raise Parada(f'Abri o Registro {num}, mas a tela de etiquetas mostra {atual or "(vazia)"}.')
        self.log(f'  Etiqueta {num} aberta pelo Registro.')
        return tela

    def etq_imprimir(self, num, confirmar):
        """Impressora com lupa → relatório → impressora ao lado do raio → janela Imprimir (BALCAO) → confirmar() decide
        OK ou Cancelar. Fecha o relatório. Devolve True se imprimiu."""
        tela = self.etq_registro(num); p = pid(tela)
        antes = set(janelas_mdi())
        clicar(tela, *self.ponto(tela, 'etq_visualizar'))
        nome = self.cfg['etq_relat'].lower(); rel = None; fim = time.monotonic() + 20
        while time.monotonic() < fim and not rel:
            time.sleep(0.4)
            rel = next((h for h in set(janelas_mdi()) - antes if cls(h) == 'TFExecute_Relat' and nome in titulo(h).lower()), None)
        if not rel: raise Parada(f'A impressora com lupa não abriu o relatório "{self.cfg["etq_relat"]}" da etiqueta {num}.')
        time.sleep(1.0); self.esperar_aguarde(p); self.fechar_mensagens(p)
        try:
            ativar_mdi(rel)
            par = next((h for h in filhos(rel) if visivel(h) and cls(h) == 'TEdit'), None)
            if par and re.sub(r'\D', '', ler(par)) != str(num):
                enviar(par, EM_SETSEL, 0, -1); digitar(par, str(num)); time.sleep(0.2)
            base = self.dialogos(p)
            clicar(rel, *self.ponto(rel, 'etq_imprimir'))
            d = None; fim = time.monotonic() + 20
            while time.monotonic() < fim and not d:
                time.sleep(0.4)
                d = next((x for x in self.dialogos(p) - base if cls(x) == 'TppPrintDialog'), None)
                if not d and any(cls(x) == 'TFErro' for x in self.dialogos(p) - base):
                    self.vigiar(p, base, 0.5, 'ao abrir a impressão da etiqueta')
            if not d: raise Parada(f'A impressora do relatório não abriu a janela Imprimir da etiqueta {num}.')
            combo = next((c for c in filhos(d) if visivel(c) and 'combo' in cls(c).lower()), None)
            impressora = ler(combo).strip() if combo else ''
            if self.cfg['etq_impressora'].lower() not in impressora.lower():
                self.apertar(d, 'cancelar')
                raise Parada(f'A janela Imprimir está com a impressora {impressora or "(?)"}, não a {self.cfg["etq_impressora"]}. '
                             'Escolha a impressora no Procfit e toque em Retomar.')
            self.log(f'  Janela Imprimir aberta ({impressora}): esperando a confirmação no site.')
            ok = confirmar(impressora)
            self.apertar(d, 'ok' if ok else 'cancelar'); time.sleep(1.5); self.esperar_aguarde(p, 300)
            self.vigiar(p, set(self.dialogos(p)), 0.5, 'ao imprimir a etiqueta')
            self.log(f'  Etiqueta {num}: ' + ('mandada para a impressora.' if ok else 'impressão cancelada no site.'))
            return ok
        finally:
            if u.IsWindow(rel):
                try:
                    self.fechar_mensagens(p); ativar_mdi(rel); clicar(rel, *self.ponto(rel, 'relat_fechar')); time.sleep(1.5)
                    self.fechar_mensagens(p)
                except Parada as e:
                    self.log(f'  Não consegui fechar o relatório da etiqueta: {e}')

    def etq_codigo_l(self, num):
        """Etiqueta gravada → (código L, código interno): Codigo LV da linha da F1-Produtos Etiquetas, com zeros até 10."""
        tela = self.etq_registro(num); time.sleep(0.8)
        g = next((h for h in filhos(tela) if cls(h) == 'TCRDBGrid' and visivel(h)), None)
        if not g: raise Parada('Não encontrei a grade da etiqueta.')
        self.tc_rolar(g, False)
        cols = self.tc_colunas(tela, g, ('lv', 'produto'))
        r0, rg = rect(tela), rect(g); y0, y1 = rg[1] - r0[1] + 22, rg[3] - r0[1] - 18
        lvs = ler_texto_px(tela, cols['lv'][0], cols['lv'][1], y0, y1)
        prods = ler_texto_px(tela, cols['produto'][0], cols['produto'][1], y0, y1)
        for y in sorted(lvs):
            v = re.sub(r'\D', '', lvs[y] or '')
            if v:
                pr = next((pv for yy, pv in prods.items() if abs(yy - y) <= 7 and pv and pv.isdigit()), None)
                cod = 'L' + v.zfill(10)
                self.log(f'  Etiqueta {num}: Codigo LV {v} → {cod}' + (f' (produto {codigo(pr)}).' if pr else '.'))
                return cod, (codigo(pr) if pr else None)
        raise Parada(f'Não consegui ler o Codigo LV da etiqueta {num}. Confira no Procfit e toque em Retomar.')

    def tc_colunas(self, tela, g, quais):
        """Colunas da F1-Coleta na parte visível da grade, pelas divisórias e pelo texto do título (como na
        Transferência). quais ⊂ {produto, validade, lote, qtde}. Devolve {nome: (x0, x1)} relativos à tela.
        O OCR erra o título ("Lote" → "Late", "Qtde" → "?tde", às vezes some): Lote = a coluna antes da Qtde."""
        r0, rg = rect(tela), rect(g); topo = rg[1] - r0[1]
        cab = ler_tela(tela, rg[0] - r0[0], topo, rg[2] - r0[0] - 18, topo + 22, margem=4)
        bordas = self.divisorias(tela, g)
        faixas = [(a, b) for a, b in zip(bordas, bordas[1:]) if b - a > 6]
        achar = lambda x: next(((a, b) for a, b in faixas if a <= x + 2 < b), None)
        dentro = lambda f: (f[0] + 2, f[1] - 1) if f else None
        pal = sorted(cab)
        def col(teste):
            xs = [x for x, _, t in pal if teste(t.lower())]
            return dentro(achar(xs[0])) if xs else None
        # "Qtde" sozinho é a última coluna; "Qtde Unit." vem antes (o OCR separa "Qtde" e "Unit.").
        qtde = [x for i, (x, _, t) in enumerate(pal) if re.fullmatch(r'.?tde\.?', t.lower())
                and not (i + 1 < len(pal) and pal[i + 1][2].lower().startswith('unit'))]
        fq = achar(qtde[-1]) if qtde else None
        cols = {'produto': col(lambda t: t.startswith('produto')), 'validade': col(lambda t: t.startswith('valid')),
                'qtde': dentro(fq), 'lote': col(lambda t: bool(re.fullmatch(r'l[oa0]t[eo]\.?', t))),
                'ean': col(lambda t: t.strip('.:') in ('ean', 'eam', 'fan')),
                'lv': col(lambda t: t.strip('.:') in ('lv', 'iv', '1v'))}
        if not cols['lote'] and fq and fq in faixas and faixas.index(fq) > 0: cols['lote'] = dentro(faixas[faixas.index(fq) - 1])
        if not cols['ean'] and cols['produto']:                                   # v9.4: EAN = a 1ª coluna larga antes do Produto
            antes = [f for f in faixas if f[1] <= cols['produto'][0] + 2 and f[1] - f[0] > 40]
            if antes: cols['ean'] = dentro(antes[0])
        cols = {k: cols[k] for k in quais}
        falta = [k for k, v in cols.items() if not v]
        if falta: raise Parada(f'Não achei na F1-Coleta a(s) coluna(s) {", ".join(falta)} (título lido: {" ".join(t for _, _, t in pal)[:200]}).')
        return cols

    @staticmethod
    def tc_rolar(g, direita):
        """Rola a grade F1-Coleta até o fim à direita (ou de volta à esquerda): WM_HSCROLL SB_PAGERIGHT/SB_PAGELEFT
        repetido (SB_RIGHT não chega ao fim nessa grade)."""
        for _ in range(10): u.PostMessageW(g, 0x114, 3 if direita else 2, 0); time.sleep(0.1)
        time.sleep(0.4)

    def tc_arrumar_colunas(self, tela, g):
        """Deixa Produto, Validade, Lote e Qtde na mesma tela: estreita a coluna larga do 2º "Localizador" (vazia) e
        alarga o Lote se estiver cortado — arrastando a divisória no título, como a pessoa faria. Devolve as colunas."""
        r0 = rect(tela); yt = rect(g)[1] + 10
        for _ in range(1):                       # só o 2º "Localizador" (> 300 px); a Descrição fica como está
            self.tc_rolar(g, False)
            bordas = self.divisorias(tela, g)
            faixas = [(a, b) for a, b in zip(bordas, bordas[1:]) if b - a > 6]
            larga = max(faixas, key=lambda f: f[1] - f[0], default=None)
            if not larga or larga[1] - larga[0] < 300: break
            xb = r0[0] + larga[1] + 1
            arrastar(g, xb, yt, r0[0] + larga[0] + 40); time.sleep(0.6)
            self.log(f'  F1-Coleta: coluna larga ({larga[1] - larga[0]} px) estreitada para caber Lote e Qtde.')
        self.tc_rolar(g, False)
        try: cols = self.tc_colunas(tela, g, ('produto', 'validade', 'lote', 'qtde'))
        except Parada: return None
        lx0, lx1 = cols['lote']; minimo = int(self.cfg['coleta_lote_largura'])
        if lx1 - lx0 < minimo:
            xb = r0[0] + lx1 + 1
            arrastar(g, xb, yt, xb + minimo - (lx1 - lx0)); time.sleep(0.6)
            self.tc_rolar(g, False)
            try: cols = self.tc_colunas(tela, g, ('produto', 'validade', 'lote', 'qtde'))
            except Parada: return None
            self.log(f'  F1-Coleta: coluna Lote alargada ({lx1 - lx0} → {cols["lote"][1] - cols["lote"][0]} px).')
        return cols

    def tc_pagina(self, tela, g, cols, y0, y1):
        """Lê a parte visível da F1-Coleta: [(y, produto, validade, lote, qtde)]."""
        perto = lambda m, y: next((v for yy, v in m.items() if abs(yy - y) <= 7), None)
        num = lambda v: bool(re.fullmatch(r'\d+([.,]\d+)?', v))
        (px0, px1), (vx0, vx1), (lx0, lx1), (qx0, qx1) = cols['produto'], cols['validade'], cols['lote'], cols['qtde']
        # Tudo pelos pixels (modelos desenhados na fonte da grade, inclusive a linha selecionada); ilegível = None.
        prods = {y: v if v and v.isdigit() else None for y, v in ler_texto_px(tela, px0, px1, y0, y1).items()}
        if not prods: return []
        qts = {y: v if v and num(v) else None for y, v in ler_texto_px(tela, qx0, qx1, y0, y1).items()}
        vals = {y: v if v and re.fullmatch(r'\d{2}/(\d{2}/)?\d{4}', v) else None for y, v in ler_texto_px(tela, vx0, vx1, y0, y1).items()}
        lotes = {y: v if v and re.fullmatch(r'[A-Z0-9][A-Z0-9./-]{0,39}', v) else None for y, v in ler_texto_px(tela, lx0, lx1, y0, y1).items()}
        out = []
        for y in sorted(prods):
            q = perto(qts, y)
            out.append((y, codigo(prods[y]) if prods[y] else None, perto(vals, y), perto(lotes, y),
                        float(q.replace('.', '').replace(',', '.')) if q else None))
        return out

    def tc_ler_coleta(self, tela):
        """Produto, Validade, Lote e Qtde de cada linha da F1-Coleta, lidos na tela (como os itens da Transferência).
        As colunas são arrumadas para caberem juntas (tc_arrumar_colunas). A linha selecionada (texto branco no azul)
        que não der para ler é lida de novo com a seleção uma linha acima (↑: nunca cria linha nova).
        Desce página a página (PageDown) só quando a página está cheia."""
        para_frente(tela); ativar_mdi(tela)
        g = self.tc_grade(tela); r0 = rect(tela)
        antes = {k: ler(h).strip() for k, h in self.tc_campos(tela).items() if k in ('conferencia', 'recebimento', 'romaneio')}
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.3)
        cols = self.tc_arrumar_colunas(tela, g)
        if not cols: raise Parada('Não consegui deixar Produto, Validade, Lote e Qtde visíveis juntos na F1-Coleta. '
                                  'Arraste essas colunas para perto do Produto no PC e toque em Retomar.')
        rg = rect(g); y0, y1 = rg[1] - r0[1] + 22, rg[3] - r0[1] - 18
        try: nav = self.navegador(tela); self.nav_clicar(tela, nav, 'nav_primeiro'); time.sleep(0.5)
        except Parada: pass
        lidas, anterior = [], None
        for pagina in range(int(self.cfg['transf_paginas_max'])):
            linhas = self.tc_pagina(tela, g, cols, y0, y1)
            if not linhas: break
            pag = [x[1:] for x in linhas]
            if tuple(pag) == anterior: break
            k = next((n for n in range(min(len(lidas), len(pag)), 0, -1) if lidas[-n:] == pag[:n]), 0) if pagina else 0
            lidas += pag[k:]; anterior = tuple(pag)
            if len(pag) < (y1 - y0) // 21: break                                 # página não cheia: é o fim (sem PageDown)
            tecla(g, 0x22); time.sleep(0.7)                                       # PageDown
            ed = self.editor(tela)
            if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        depois = {k: ler(h).strip() for k, h in self.tc_campos(tela).items() if k in ('conferencia', 'recebimento', 'romaneio')}
        if depois != antes:
            raise Parada(f'Depois de ler a F1-Coleta o cabeçalho da conferência mudou ({antes} → {depois}). Nada foi gravado; confira no PC.')
        if not lidas: raise Parada('Não li nenhuma linha na F1-Coleta.')
        ruins = [i + 1 for i, (p, v, l, q) in enumerate(lidas) if not p or not q]
        if ruins: raise Parada(f'Não consegui ler o Produto/Qtde da(s) linha(s) {", ".join(map(str, ruins[:10]))} da F1-Coleta.')
        sem = sum(1 for _, v, l, _ in lidas if not v or not l)
        self.log(f'  F1-Coleta: {len(lidas)} linha(s) lida(s)' + (f'; {sem} sem Lote/Validade legível' if sem else '') + '.')
        return [{'produto': p, 'validade': v or '', 'lote': (l or '').upper(), 'quantidade': int(q)} for p, v, l, q in lidas]

    def tc_finalizar(self, t):
        """Divergências Romaneio → (aba especial: lê Lote/Validade) → volta → Ctrl+G. Devolve (esperado, lidos, erro_aba)."""
        tela = self.tc_tela(); self.tc_conferir(tela, t)
        recs = [str(x) for x in (t.get('recebimentos') or [])]
        if len(recs) > 1:
            # v8.46: vários Recebimentos — antes de gravar, o MAIOR Recebimento com o romaneio.
            # v8.48 (regra da loja): só grava se o Procfit aceitar o romaneio com o Recebimento. Erro ao pôr o romaneio =
            # Recebimento errado para ele → tenta o próximo (do maior para o menor). Nenhum aceitou → para, sem gravar.
            rom = str(t['romaneio']); erros = []; aceito = None
            # v8.51: a lista do Divergências só vem depois de GRAVAR o romaneio (em edição veio vazia, 09/12/2026).
            # Ordem: Recebimento + romaneio aceitos → Ctrl+G → Divergências (e F1-Coleta). Se a conferência já está
            # gravada com o romaneio (Retomar depois de gravar), vai direto às Divergências.
            cp = self.tc_campos(tela)
            if (u.GetWindowLongW(cp['recebimento'], -16) & 0x800) and re.sub(r'\D', '', ler(cp['romaneio'])) == rom \
                    and self.tc_recebimento_tela(tela) in recs:
                aceito = self.tc_recebimento_tela(tela)
                self.log(f'  Conferência já gravada com o Recebimento {aceito} e o romaneio {rom}: indo às Divergências.')
                t['recebimento'] = aceito
                return self.tc_depois_de_gravar(t)
            for rec in sorted(recs, key=int, reverse=True):
                self.log(f'  Vários Recebimentos: tentando o Recebimento {rec} com o romaneio {rom} antes de gravar.')
                tela = self.tc_tela()
                if self.tc_recebimento_tela(tela) != rec: self.tc_campo(tela, 'recebimento', rec, 'Estoque Recebimento')
                try:
                    self.tc_campo(self.tc_tela(), 'romaneio', rom, 'Estoque Transferência (Romaneio)')
                except Travado: raise
                except Parada as e:
                    erros.append(f'{rec}: {e}')
                    self.log(f'  O Procfit não aceitou o romaneio {rom} com o Recebimento {rec}: {e}')
                    pp = pid(self.tc_tela())                                      # v8.49: erro do Procfit fecha com ESC
                    for d in [x for x in self.dialogos(pp) if cls(x) == 'TFErro' or 'erro' in titulo(x).lower()]: self.fechar_com_esc(d)
                    self.tc_limpar_romaneio()      # v8.49: o Procfit prende o cursor no romaneio recusado
                    continue
                aceito = rec; break
            if not aceito:
                raise Parada(f'O Procfit não aceitou o romaneio {rom} com nenhum dos Recebimentos ({", ".join(recs)}). '
                             'Nada foi gravado. ' + ' | '.join(erros)[:600])
            self.log(f'  Romaneio {rom} aceito com o Recebimento {aceito}.')
            tela = self.tc_tela(); self.tc_conferir(tela, t)
            t['recebimento'] = aceito
            self.tc_gravar()
            return self.tc_depois_de_gravar(t)
        esperado = self.tc_diverg(tela)
        lidos, erro_aba = None, None
        if t.get('aba_especial'):
            try: lidos = self.tc_ler_coleta(tela)
            except Parada as e: erro_aba = str(e); self.log(f'  Aba especial: {e}')
        tela = self.tc_tela(); p = pid(tela); base = self.dialogos(p)
        self.log('  Gravando a Conferencia de Transferência (Ctrl+G).')
        atalho_ctrl('g'); time.sleep(1.0); self.esperar_aguarde(p, 600)
        self.vigiar(p, base, 3.0, 'ao gravar a Conferencia de Transferência (Ctrl+G) — confira no Procfit se ela foi gravada antes de Retomar')
        self.log(f'  Ctrl+G feito; conferência na tela agora: {ler(self.tc_campos(tela)["conferencia"]) or "(vazia)"}.')
        self.tc_confirmar_gravacao(tela)
        return esperado, lidos, erro_aba

    def tc_gravar(self):
        tela = self.tc_tela(); p = pid(tela); base = self.dialogos(p)
        self.log('  Gravando a Conferencia de Transferência (Ctrl+G).')
        atalho_ctrl('g'); time.sleep(1.0); self.esperar_aguarde(p, 600)
        self.vigiar(p, base, 3.0, 'ao gravar a Conferencia de Transferência (Ctrl+G) — confira no Procfit se ela foi gravada antes de Retomar')
        self.log(f'  Ctrl+G feito; conferência na tela agora: {ler(self.tc_campos(tela)["conferencia"]) or "(vazia)"}.')
        self.tc_confirmar_gravacao(tela)

    def tc_confirmar_gravacao(self, tela, segundos=8.0):
        """v9.9: prova de que o Ctrl+G gravou (o caso do 23101801 de 12/12). Gravada = a tela tem o número da conferência
        e os campos do cabeçalho ficam só-leitura (o Procfit volta ao modo consulta). Só registra no log: não para nem
        grava de novo. Tela limpa depois do Ctrl+G = a prova fica para a reabertura pelo Registro/lupa."""
        try:
            fim = time.monotonic() + segundos
            while True:
                cp = self.tc_campos(tela); num = re.sub(r'\D', '', ler(cp['conferencia']))
                travado = bool(u.GetWindowLongW(cp['recebimento'], -16) & 0x800)
                if num and travado:
                    self.log(f'  Gravação confirmada: conferência {num} no modo consulta (campos travados).'); return True
                if time.monotonic() > fim: break
                time.sleep(0.4)
            if not num:
                self.log('  Depois do Ctrl+G a tela ficou sem número: a gravação será conferida ao reabrir pelo Registro.')
            else:
                self.log(f'  ATENÇÃO: depois do Ctrl+G a conferência {num} ainda está editável (não confirmei a gravação). '
                         'Confira no Procfit.')
        except Exception as e:
            self.log(f'  Não consegui conferir a gravação na tela: {e}')
        return False

    def tc_depois_de_gravar(self, t):
        """v8.51 (vários Recebimentos): conferência já gravada → (reabre pelo Registro, se a tela limpou) → Divergências
        Romaneio → (aba especial: F1-Coleta). Devolve (esperado, lidos, erro_aba), sem gravar de novo."""
        num = str(t.get('procfit_conferencia') or '')
        tela = self.tc_tela()
        if num and re.sub(r'\D', '', ler(self.tc_campos(tela)['conferencia'])) != num:
            self.log(f'  A tela não mostra mais a conferência {num}: abrindo pelo Registro para ler as Divergências.')
            self.tc_registro(tela, num); tela = self.tc_tela()
        try:
            esperado = self.tc_diverg(tela)
        except Parada as e:
            raise Parada(f'A conferência {num} JÁ ESTÁ GRAVADA no Procfit, mas não consegui ler as Divergências: {e} '
                         'Toque em Retomar para tentar ler de novo (não grava outra vez).') from None
        lidos, erro_aba = None, None
        if t.get('aba_especial'):
            try: lidos = self.tc_ler_coleta(self.tc_tela())
            except Parada as e: erro_aba = str(e); self.log(f'  Aba especial: {e}')
        return esperado, lidos, erro_aba

    def tc_cancelar(self, tela, oque, gravada_ok=False, voltar_ok=False):
        """X (Cancelar) da barra + Sim em "Os dados pendentes serão perdidos".
        gravada_ok: se o X não perguntar nada e a conferência continuar, é uma conferência já gravada só sendo
        exibida (nada a descartar): devolve False em vez de parar."""
        para_frente(tela); ativar_mdi(tela); p = pid(tela)
        self.esperar_livre(tela, 'antes do X (Cancelar)'); time.sleep(0.3)
        base = self.dialogos(p)
        self.log(f'  Apertando o X (Cancelar) para descartar {oque}.')
        clicar(tela, *self.ponto(tela, 'botao_cancelar')); time.sleep(1.2)
        # v8.58: depois do "Romaneio já informado" o Procfit demora a mostrar o "Os dados pendentes serão perdidos";
        # em 11/12 a pergunta veio depois de 1,2 s e o conector parou. Espera até 8 s pela pergunta ou pela tela limpa.
        fim = time.monotonic() + (2.5 if gravada_ok else 8)
        while True:
            novos = [h for h in self.dialogos(p) - base if visivel(h)]
            if novos or time.monotonic() > fim: break
            try:
                if not re.sub(r'\D', '', ler(self.tc_campos(tela)['conferencia'])): break
            except Travado:
                pass
            time.sleep(0.3)
        time.sleep(0.3)
        novos = [h for h in self.dialogos(p) - base if visivel(h)]
        for d in novos:
            if self.botao(d, 'sim'): self.apertar(d, 'sim'); time.sleep(1.0)
            elif self.botao(d, 'sair'): self.apertar(d, 'sair'); time.sleep(0.5)
        if gravada_ok and not novos and re.sub(r'\D', '', ler(self.tc_campos(tela)['conferencia'])):
            self.log('  O X não perguntou nada: é uma conferência já gravada, só exibida na tela (nada a descartar).')
            return False
        cp = self.tc_campos(tela); resto = re.sub(r'\D', '', ler(cp['conferencia']))
        if resto and voltar_ok and (u.GetWindowLongW(cp['recebimento'], -16) & 0x800):
            # v8.59: às vezes o X descarta a inclusão e a tela VOLTA para a conferência anterior (já gravada, só
            # exibida: campos somente leitura). Nada a descartar: segue para o Registro, como a loja faria.
            self.log(f'  O X descartou {oque} e a tela voltou para a conferência {resto} (já gravada); seguindo pelo Registro.')
            return True
        if resto:
            raise Parada(f'Apertei o X, mas {oque} continua na Conferencia de Transferência. Confira o Procfit.')

    # --- Diverg.
    def ler_diverg(self, tela):
        with _trava_clipboard:                               # v9.10: não junto com a cópia do Estoque
            guardado = guardar_clipboard()                   # v9.0: devolve o que a pessoa tinha copiado
            try: return self._ler_diverg(tela)
            finally: devolver_clipboard(guardado)

    def _ler_diverg(self, tela):
        p = pid(tela)
        antes = set(janelas_mdi())
        limpar_clipboard()
        clicar(tela, *self.ponto(tela, 'botao_diverg'))
        janela = None; fim = time.monotonic() + 6
        while time.monotonic() < fim and not janela:
            janela = next((h for h in janelas_mdi() if h not in antes and 'diverg' in titulo(h).lower()), None)
            time.sleep(0.15)
        if not janela:
            raise Parada('O botão Diverg. não abriu a janela Divergências.')
        try:
            time.sleep(0.8)
            x, y = self.cfg['diverg_copiar']; clicar(janela, x, y)
            texto = ''; fim = time.monotonic() + 4
            while time.monotonic() < fim and not texto.strip():
                time.sleep(0.25); texto = ler_clipboard()
            if not texto.strip():
                raise Parada('A seta azul do Diverg. não copiou a lista.')
            itens = ler_diverg_tsv(texto)
        finally:
            x, y = self.cfg['diverg_fechar']
            if visivel(janela): clicar(janela, x, y)
            fim = time.monotonic() + 4
            while time.monotonic() < fim and visivel(janela): time.sleep(0.15)
        if visivel(janela):
            raise Parada('A janela Divergências não fechou. Feche no X vermelho e toque em Retomar.')
        self.linha_pronta = False
        self.log(f'  Diverg.: {len(itens)} produto(s), divergência={tem_divergencia(itens)}.')
        return itens

    # --- ações
    def numero(self, tela):
        return re.sub(r'\D', '', ler(self.campos(tela)['conferencia']))

    @staticmethod
    def janela_consulta(p):
        return next((h for h in janelas_topo(p) if cls(h) == 'TFConsulta' and visivel(h)), None)

    def fechar_consulta(self, p):
        """v8.18: fecha a janela "Consulta" que ficou aberta (ela impede o X e as outras ações)."""
        d = self.janela_consulta(p)
        if not d: return False
        u.PostMessageW(d, 0x10, 0, 0)                            # WM_CLOSE
        fim = time.monotonic() + 3
        while time.monotonic() < fim and visivel(d): time.sleep(0.1)
        if visivel(d): tecla(d, VK_ESCAPE); time.sleep(0.5)
        self.log('  Janela "Consulta" do Procfit fechada.' if not visivel(d) else '  Não consegui fechar a janela "Consulta".')
        return not visivel(d)

    def pesquisar_romaneio(self, tela, rom):
        try: self._pesquisar_romaneio(tela, rom)
        except Parada:
            try: self.fechar_consulta(pid(tela))
            except Exception: pass
            raise

    def _pesquisar_romaneio(self, tela, rom):
        """v8.18: lupa amarela (ou Ctrl+L) → janela "Consulta" → filtro da coluna "Estoque Transferência (Romaneio)"
        → digita o romaneio → ENTER → espera a linha aparecer → dois cliques nela (abre a conferência na tela)."""
        self._pesquisar_lupa(tela, 'consulta_filtro_romaneio', rom, 'Estoque Transferência (Romaneio)', 'o romaneio')

    def _pesquisar_lupa(self, tela, chave_filtro, rom, coluna, oque):
        """v9.9: o mesmo caminho da lupa, para qualquer coluna da Consulta (chave_filtro = ponto do filtro no config).
        Usado pelo romaneio (Conferência de Rom.) e pelo número da conferência (plano B do campo "Registro...")."""
        p = pid(tela)
        d = self.janela_consulta(p)
        if not d:
            clicar(tela, *self.ponto(tela, 'botao_lupa'))
            fim = time.monotonic() + 5
            while time.monotonic() < fim and not (d := self.janela_consulta(p)): time.sleep(0.2)
        if not d:
            self.log('  A lupa não abriu a Consulta; tentando Ctrl+L.')
            para_frente(tela); atalho_ctrl('l')
            fim = time.monotonic() + 5
            while time.monotonic() < fim and not (d := self.janela_consulta(p)): time.sleep(0.2)
        if not d: raise Parada('Nem a lupa amarela nem o Ctrl+L abriram a janela "Consulta" do Procfit.')
        self.esperar_aguarde(p); time.sleep(0.5)
        base = self.dialogos(p)
        r = rect(d); fx, fy = self.cfg[chave_filtro]
        clicar(d, r[0] + fx, r[1] + fy); time.sleep(0.4)
        def filtro():
            return next((h for h in filhos(d) if cls(h) == 'TCRGridTitleEdit' and visivel(h)), None)
        ed = None; fim = time.monotonic() + 3
        while time.monotonic() < fim and not ed: ed = filtro(); time.sleep(0.1)
        if not ed: raise Parada(f'Cliquei no filtro "{coluna}" da Consulta, mas o campo não abriu.')
        if not (rect(ed)[0] - r[0] <= fx <= rect(ed)[2] - r[0]):
            raise Parada(f'O campo de filtro que abriu na Consulta não é o da coluna {coluna} (x={rect(ed)[0] - r[0]}).')
        # O filtro só pesquisa com teclado de verdade (testado em 03/12/2026): mensagens dirigidas escreviam o texto,
        # mas o ENTER não pesquisava. Apaga o que tinha, digita cada número como tecla e dá ENTER (com a Consulta na frente).
        vazio = ctypes.create_unicode_buffer('')
        enviar(ed, WM_SETTEXT, 0, ctypes.cast(vazio, ctypes.c_void_p).value); time.sleep(0.2)
        para_frente(d)
        # O cursor fica no filtro ou no TEdit de dentro dele (que aparece depois da 1ª tecla e guarda o texto).
        no_filtro = lambda h: bool(h) and (h == (filtro() or ed) or u.GetParent(h) == (filtro() or ed))
        if not no_filtro(foco(d)):
            raise Parada(f'O cursor não ficou no filtro {coluna} da Consulta. Nada foi digitado.')
        for ch in rom: tecla_real(ord(ch)); time.sleep(0.1)
        time.sleep(0.3)
        campo = foco(d)
        if not no_filtro(campo):
            raise Parada(f'O cursor saiu do filtro da Consulta enquanto eu digitava {oque}. Confira no PC.')
        if re.sub(r'\D', '', ler(campo)) != rom:
            raise Parada(f'Consulta: digitei {rom} no filtro {coluna}, mas ele mostra {ler(campo)!r}.')
        self.log(f'  Filtro {coluna} = {ler(campo)}; ENTER.')
        tecla_real(VK_RETURN); time.sleep(1.0)
        # A Consulta pode demorar até ~1 minuto: espera a 1ª linha ter texto (a célula Conferência deixa de ser vazia).
        lx, ly = self.cfg['consulta_linha1']; limite = float(self.cfg.get('consulta_espera_max_s', 90))
        fim = time.monotonic() + limite; ultimo_aviso = time.monotonic()
        while not linha_tem_texto(d, *self.cfg['consulta_celula1']):
            if time.monotonic() > fim:
                raise Parada(f'Pesquisei {oque} {rom} na Consulta e esperei {limite:g} s, mas nenhuma conferência apareceu. '
                             f'Confira no Procfit se {oque} tem conferência.')
            if not visivel(d): raise Parada('A janela Consulta fechou enquanto eu esperava o resultado.')
            self.vigiar(p, base, 0.5, 'esperando o resultado da Consulta')
            if time.monotonic() - ultimo_aviso > 10:
                ultimo_aviso = time.monotonic(); self.log('  Consulta ainda carregando…')
        time.sleep(0.5)
        self.log(f'  Consulta: {oque} {rom} apareceu; dois cliques na 1ª linha.')
        duplo_clique(d, r[0] + lx, r[1] + ly)
        fim = time.monotonic() + 8
        while time.monotonic() < fim and visivel(d): time.sleep(0.2)
        if visivel(d):
            raise Parada(f'Dei dois cliques na linha da Consulta, mas ela não fechou. {oque[0].upper() + oque[1:]} {rom} apareceu na lista? Confira no PC.')
        self.esperar_aguarde(p)

    def abrir_edicao(self, conf):
        """v8.18: corrigir um romaneio com Diverg.: abre a conferência que já existe (lupa → Consulta → romaneio →
        dois cliques), aperta o lápis amarelo e dá 6 TABs até a grade. Daí em diante é igual a uma conferência nova."""
        rom = str(conf['romaneio']); alvo = re.sub(r'\D', '', str(conf.get('editar_procfit') or ''))
        self.log(f'Corrigindo o Diverg. do romaneio {rom} (conferência {alvo or "?"} no Procfit).')
        tela, numero = self.abrir_pela_consulta(rom, alvo)
        p = pid(tela); base = self.dialogos(p)
        self.log(f'  Conferência {numero} aberta pela Consulta; apertando o lápis (editar).')
        clicar(tela, *self.ponto(tela, 'botao_editar')); time.sleep(0.6)
        self.esperar_aguarde(p)
        self.vigiar(p, base, 1.5, 'ao apertar o lápis amarelo (editar)')
        n = int(self.cfg['tabs_depois_editar'])
        for i in range(1, n + 1):
            alvo_tab = foco(tela)
            if not alvo_tab: raise Parada(f'Perdi o cursor do Procfit no TAB {i} depois do lápis.')
            tecla(alvo_tab, VK_TAB); time.sleep(0.35)
            self.vigiar(p, base, 0.3, f'no TAB {i} depois do lápis')
        self.log(f'  {n} TABs dados depois do lápis; cursor em {cls(foco(tela)) or "?"}.')
        self.linha_pronta = False
        self.log(f'Conferência {numero} em edição: pronta para bipar.')
        return numero

    def abrir_pela_consulta(self, rom, alvo=''):
        """v8.18/v8.19: põe na tela da Conferência de Rom. a conferência do romaneio (lupa → Consulta → romaneio →
        dois cliques), sem editar. Se outra conferência não gravada estiver na tela, descarta com o X antes.
        Devolve (tela, número da conferência)."""
        tela = self.tela(abrir=True); p = pid(tela)
        antes = self.numero(tela)
        self.fechar_consulta(p)                                  # Consulta que ficou aberta de uma tentativa anterior
        ja_na_tela = bool(antes) and antes == alvo and re.sub(r'\D', '', ler(self.campos(tela)['romaneio'])) == rom
        if ja_na_tela:
            self.log(f'  A conferência {antes} do romaneio {rom} já está na tela: sem X e sem pesquisar.')
        else:
            if antes and not self.gravada(tela):
                self.descartar_aberto('conferencia', f'a conferência {antes}')
                tela = self.tela(); p = pid(tela)
            self.pesquisar_romaneio(tela, rom)
        tela = self.tela(); p = pid(tela); base = self.dialogos(p)
        fim = time.monotonic() + 15
        while time.monotonic() < fim:
            if re.sub(r'\D', '', ler(self.campos(tela)['romaneio'])) == rom and self.numero(tela): break
            time.sleep(0.3)
        cp = self.campos(tela); numero = self.numero(tela)
        if re.sub(r'\D', '', ler(cp['romaneio'])) != rom or not numero:
            raise Parada(f'Pesquisei o romaneio {rom} na Consulta, mas a tela não mostra a conferência dele.')
        if alvo and numero != alvo:
            raise Parada(f'A Consulta abriu a conferência {numero} do romaneio {rom}, mas o site espera a {alvo}. '
                         'Abra a certa no PC e toque em Retomar.')
        return tela, numero

    # --- v8.18: apagar a linha de um item a mais
    def navegador(self, tela):
        navs =[h for h in filhos(tela) if cls(h) == 'TDBAdvNavigator' and visivel(h)]
        if len(navs) != 1: raise Parada('Não achei a barra de botões da aba F2 (primeiro/próximo/-).')
        return navs[0]

    def nav_clicar(self, tela, nav, chave):
        r = rect(nav); n = int(self.cfg['nav_botoes']); i = int(self.cfg[chave])
        largura = (r[2] - r[0]) / n
        clicar(tela, int(r[0] + largura * (i + 0.5)), (r[1] + r[3]) // 2); time.sleep(0.35)

    def apagar(self, conf, it):
        """Seleciona a linha `it['linha']` da grade F2 (primeiro + próximo), aperta o "-" da barra da aba F2 e o OK.
        Confere no Diverg. (antes × depois) se saiu exatamente a quantidade do item; se não, para."""
        self.apagou = False
        linha = int(it.get('linha') or 0)
        if linha < 1: raise Parada('O site não informou a linha do item na grade F2. Nada foi apagado.')
        tela = self.tela(); p = pid(tela)
        self.conferir_tela(tela, conf)
        self.esc(tela)                                         # linha nova vazia (do último item) sai antes
        antes = self.ler_diverg(tela)
        tela = self.tela(); base = self.dialogos(p)
        self.grade(tela, 'F2'); nav = self.navegador(tela)
        self.log(f'Apagar item {it["seq"]}: {it["quantidade"]} x {it["codigo"]} lote {it.get("lote")} (linha {linha} da F2).')
        self.nav_clicar(tela, nav, 'nav_primeiro')
        for _ in range(linha - 1): self.nav_clicar(tela, nav, 'nav_proximo')
        self.vigiar(p, base, 0.5, 'ao selecionar a linha')
        self.nav_clicar(tela, nav, 'nav_excluir')
        d = None; fim = time.monotonic() + 4
        while time.monotonic() < fim and not d:
            d = next((x for x in self.dialogos(p) - base if 'aguarde' not in titulo(x).lower()), None)
            time.sleep(0.1)
        if not d:
            self.apagou = True                                 # sem confirmação: pode ter apagado direto
            raise Parada('Apertei o "-" da aba F2, mas o Procfit não pediu confirmação. Confira no PC se a linha saiu antes de Retomar.')
        self.log(f'  Procfit: {self.texto_dialogo(d)}')
        nome = next((b for b in ('ok', 'sim') if self.botao(d, b)), None)
        self.apagou = True
        if nome: self.apertar(d, nome)
        else:
            tecla(foco(d) or d, VK_RETURN)
            ate = time.monotonic() + 3
            while time.monotonic() < ate and visivel(d): time.sleep(0.1)
            if visivel(d): raise Parada(f'Não consegui confirmar a exclusão (OK) no Procfit: {self.texto_dialogo(d)}. Responda no PC.')
        self.esperar_aguarde(p)
        self.vigiar(p, base, 1.5, 'depois de apagar a linha')
        depois = self.ler_diverg(self.tela())
        cod = lambda v: re.sub(r'^0+(?=\d)', '', re.sub(r'\.0+$', '', str(v or '').strip()))
        a = {cod(i['produto']): float(i['conf']) for i in antes}; dd = {cod(i['produto']): float(i['conf']) for i in depois}
        saiu = {k: a.get(k, 0) - dd.get(k, 0) for k in set(a) | set(dd) if a.get(k, 0) != dd.get(k, 0)}
        q = float(it['quantidade']); alvo = cod(it.get('codigo_interno'))
        certo = saiu == {alvo: q} if alvo else (len(saiu) == 1 and list(saiu.values())[0] == q)
        if not certo:
            mud = ', '.join(f'{k}: -{v:g}' for k, v in saiu.items()) or 'nada mudou'
            raise Parada(f'Apaguei a linha {linha} da F2, mas o Diverg. mudou diferente do esperado (esperava -{q:g} do produto '
                         f'{alvo or "?"}; mudou: {mud}). Confira a conferência no Procfit antes de Retomar.')
        self.log(f'  Linha apagada e conferida no Diverg. (produto {alvo or "?"}: -{q:g}).')
        self.linha_pronta = False
        return depois

    # --- v8.19: alterar o romaneio na "Transferencia de Produtos entre Estoque" (Diverg. de item sem estoque)
    TRANSF = 'Transferencia de Produtos entre Estoque'

    def transf_tela(self):
        """Acha (ou abre pela aba Funções) a tela da Transferência e a põe na frente. A busca da aba Funções às vezes
        para no item de cima ("Envio"): tenta duas vezes."""
        if self.tela_login(): self.preparar_procfit()
        try:
            t = self.achar_tela(self.cfg['transferencia_tela'], self.TRANSF)
        except TelaFechada:
            self.log(f'A tela "{self.TRANSF}" não está aberta: vou abri-la no Procfit.')
            self.preparar_procfit()
            try:
                t = self.abrir_pelas_funcoes(self.cfg['busca_transferencia'], self.cfg['transferencia_tela'], self.TRANSF)
            except Parada as e:
                if 'não abriu' not in str(e): raise
                self.log('  A busca da aba Funções parou em outro item: tentando de novo.')
                t = self.abrir_pelas_funcoes(self.cfg['busca_transferencia'], self.cfg['transferencia_tela'], self.TRANSF)
        para_frente(t); ativar_mdi(t); time.sleep(0.4)
        return t

    def transf_campo_romaneio(self, tela):
        r0 = rect(tela); x = int(self.cfg['transf_romaneio_x'])
        col = sorted([h for h in filhos(tela) if cls(h) == 'TDBEdit' and visivel(h) and abs(rect(h)[0] - r0[0] - x) <= 4],
                     key=lambda h: rect(h)[1])
        if not col: raise Parada(f'Não achei o campo "Estoque Transferência" na tela "{self.TRANSF}".')
        return col[0]

    def transf_grade(self, tela):
        g = [h for h in filhos(tela) if cls(h) == 'TCRDBGrid' and visivel(h)]
        if len(g) != 1: raise Parada(f'Não achei a grade "F1-Produtos da Transferência" na tela "{self.TRANSF}".')
        return g[0]

    def transf_abrir(self, rom, editar=True):
        """X (descarta uma alteração pela metade) → Registro... → nº do romaneio (teclado de verdade) → ENTER →
        confere o "Estoque Transferência" → lápis amarelo (editar=False: só abre, para conferir o que foi gravado,
        e não aperta o X). Devolve (tela, pid)."""
        tela = self.transf_tela(); p = pid(tela)
        self.fechar_consulta(p); self.fechar_mensagens(p)
        outras = [d for d in self.dialogos(p) if 'aguarde' not in titulo(d).lower()]
        if outras:
            txt = '; '.join(f'{self.texto_dialogo(d) or "(sem texto)"} [{cls(d)}]' for d in outras)
            raise Parada(f'Há uma janela aberta no Procfit ({txt}). Feche-a no PC e toque em Tentar de novo.')
        base = self.dialogos(p)

        def ja_aberto():
            """v8.34: o romaneio já está na tela da Transferência? Então não precisa pesquisar no Registro..."""
            try: return ler(self.transf_campo_romaneio(tela)).strip() == rom
            except Parada: return False

        if not editar and ja_aberto():
            self.log(f'  Romaneio {rom} já está aberto na Transferência: sem pesquisar no Registro...')
            return tela, p
        if editar:
            ed = self.editor(tela)
            if ed: tecla(ed, VK_ESCAPE); time.sleep(0.3)
            clicar(tela, *self.ponto(tela, 'botao_cancelar')); time.sleep(0.6); self.esperar_aguarde(p)
            # 04/12/2026: a pergunta do X aparece logo; esperar 3 s (padrão) atrasava a digitação quando não havia nada.
            if self.confirmar_cancelamento(p, base, espera=1.0): self.log('  Havia uma alteração não gravada na tela: descartada com o X.')
            self.vigiar(p, base, 0.4, 'ao apertar o X antes de abrir o romaneio')
            if ja_aberto():
                self.log(f'  Romaneio {rom} já está aberto na Transferência: sem pesquisar no Registro...')
                clicar(tela, *self.ponto(tela, 'botao_editar')); time.sleep(1.2); self.esperar_aguarde(p)
                self.vigiar(p, base, 1.0, 'ao apertar o lápis (editar) na Transferência')
                self.log(f'  Romaneio {rom} em edição (lápis).')
                return tela, p
        para_frente(tela)
        reg = min([h for h in filhos(tela) if cls(h) == 'TEdit' and visivel(h)], key=lambda h: (rect(h)[1], rect(h)[0]))
        r = rect(reg); clicar(tela, r[0] + 10, r[1] + 8); time.sleep(0.5)
        if foco(tela) != reg: raise Parada('Cliquei no "Registro..." da Transferência, mas o cursor não foi para lá.')
        v = ctypes.create_unicode_buffer(''); enviar(reg, WM_SETTEXT, 0, ctypes.cast(v, ctypes.c_void_p).value); time.sleep(0.2)
        for ch in rom: tecla_real(ord(ch)); time.sleep(0.1)
        time.sleep(0.3)
        if ler(reg).strip() != rom:
            raise Parada(f'Digitei o romaneio {rom} no "Registro..." da Transferência, mas ficou "{ler(reg)}".')
        self.log(f'  Transferência: Registro... = {rom}; ENTER.')
        tecla_real(VK_RETURN); fim = time.monotonic() + 60
        while time.monotonic() < fim:
            time.sleep(0.5)
            if self.dialogos(p) - base - set(self.aguarde(p)): break
            try:
                if ler(self.transf_campo_romaneio(tela)).strip() == rom: break
            except Parada: pass
        self.esperar_aguarde(p); self.vigiar(p, base, 0.8, f'ao abrir o romaneio {rom} na Transferência')
        atual = ler(self.transf_campo_romaneio(tela)).strip()
        if atual != rom: raise Parada(f'Pesquisei o romaneio {rom} na Transferência, mas a tela mostra "{atual or "nada"}".')
        if not editar:
            self.log(f'  Romaneio {rom} aberto de novo na Transferência (sem editar).')
            return tela, p
        clicar(tela, *self.ponto(tela, 'botao_editar')); time.sleep(1.2); self.esperar_aguarde(p)
        self.vigiar(p, base, 1.0, 'ao apertar o lápis (editar) na Transferência')
        self.log(f'  Romaneio {rom} aberto na Transferência e em edição (lápis).')
        return tela, p

    @staticmethod
    def transf_colunas(cab):
        """v8.26: colunas pelo título da grade (o usuário pode arrastar/redimensionar colunas: as posições fixas do
        config liam a coluna errada). cab = palavras do título [(x, y, texto)], x relativo à tela. Usa "Quantidade"
        e os dois "Produto" (1º = código, 2º = descrição). Devolve {'produto': (x0, x1), 'qtde': (x0, x1)} ou None."""
        hs = sorted(cab)
        q = next((x for x, _, t in hs if 'uantid' in t.lower()), None)      # o OCR às vezes perde o "Q"
        prods = [x for x, _, t in hs if 'produto' in t.lower()]
        if q is None or len(prods) < 2 or not (q < prods[0] < prods[1]): return None
        prox = min((x for x, _, t in hs if x > q + 20), default=prods[0])   # título seguinte ao "Quantidade"
        return {'qtde': (q - 40, prox - 3), 'produto': (prods[0] - 40, prods[1] - 3)}

    @staticmethod
    def divisorias(tela, g):
        """v8.26: x (relativo à tela) das linhas verticais do título da grade: escuras no alto E embaixo do título
        (onde não há texto). Devolve a lista ordenada (bordas das colunas)."""
        w, h, d = foto(tela); r0, rg = rect(tela), rect(g); topo = rg[1] - r0[1]
        escuro = lambda x, y: 0 <= y < h and 0 <= x < w and sum(d[(y * w + x) * 4:(y * w + x) * 4 + 3]) // 3 < 150
        xs = range(max(0, rg[0] - r0[0]), min(w, rg[2] - r0[0]))
        return [x for x in xs if all(escuro(x, topo + dy) for dy in (3, 5, 19, 20))]

    def transf_colunas_tela(self, tela, g):
        """v8.26: colunas "Quantidade" e "Produto" (código) da grade, pelas divisórias + texto do título.
        Sem divisórias legíveis: estimativa pelo título; sem título: o config (transf_col_*)."""
        r0, rg = rect(tela), rect(g); topo = rg[1] - r0[1]
        arq = PASTA / 'colunas_transferencia.json'
        try:
            cab = ler_tela(tela, rg[0] - r0[0], topo, rg[2] - r0[0] - 18, topo + 22)
        except Parada as e:
            # v8.27: OCR falhou (ex.: "Falha ao inicializar o thread" com pouca memória): últimas colunas achadas.
            salvas = getattr(self, 'transf_cols', None)
            if not salvas:
                try: salvas = {k: tuple(v) for k, v in json.loads(arq.read_text(encoding='utf-8')).items()}
                except Exception: salvas = None
            if salvas:
                self.log(f'  Não li o título da grade ({e}); uso as colunas salvas {salvas}.')
                self.transf_cols = salvas
                return salvas
            raise
        bordas = self.divisorias(tela, g)
        cols = None
        if len(bordas) >= 4:
            faixas = list(zip(bordas, bordas[1:]))
            achar = lambda x: next(((a, b) for a, b in faixas if a <= x < b), None)
            q = next((x for x, _, t in sorted(cab) if 'uantid' in t.lower()), None)
            prods = [x for x, _, t in sorted(cab) if 'produto' in t.lower()]
            fq, fp = (achar(q) if q is not None else None), (achar(prods[0]) if prods else None)
            if fq and fp and fq != fp:
                cols = {'qtde': (fq[0] + 2, fq[1] - 1), 'produto': (fp[0] + 2, fp[1] - 1)}
                try: arq.write_text(json.dumps(cols), encoding='utf-8')
                except Exception: pass
        if not cols:
            est = self.transf_colunas(cab)
            if est: cols = est
        if not cols:
            cols = getattr(self, 'transf_cols', None) or {'produto': tuple(self.cfg['transf_col_produto']), 'qtde': tuple(self.cfg['transf_col_qtde'])}
        if cols != getattr(self, 'transf_cols', None): self.log(f'  Colunas da Transferência: {cols}.')
        self.transf_cols = cols
        return cols

    def ler_coluna(self, tela, x0, x1, y0, y1, valido, area=None):
        """v8.26: lê uma coluna estreita em 2 (ou 3) escalas do OCR e só aceita o valor de uma linha quando duas
        leituras concordam (o OCR às vezes troca/perde dígitos). Devolve {y: texto ou None (sem consenso)}."""
        leituras = []
        for esc in (3, 2, 5):
            linhas = {}
            ax0, ax1 = area or (x0, x1)
            pal = [p for p in ler_tela(tela, ax0, y0, ax1, y1, escala=esc, margem=8) if x0 - 4 <= p[0] <= x1]
            for x, y, t in sorted(pal, key=lambda p: p[0]):
                k = next((yy for yy in linhas if abs(yy - y) <= 7), y)
                linhas.setdefault(k, t.strip())                  # 1ª palavra da linha (mais à esquerda)
            leituras.append(linhas)
            if len(leituras) >= 2:
                base = leituras[0] if len(leituras[0]) >= len(leituras[1]) else leituras[1]
                todos = {}
                for y in base:
                    votos = [next((t for yy, t in l.items() if abs(yy - y) <= 7), None) for l in leituras]
                    votos = [v for v in votos if v and valido(v)]
                    todos[y] = next((v for v in votos if votos.count(v) >= 2), None)
                if all(v is not None for v in todos.values()) or len(leituras) == 3: return todos
        return {}

    def transf_linhas(self, tela, g):
        """Linhas visíveis da grade (OCR): [(y, produto ou None, quantidade ou None)], y relativo à tela.
        v8.26: colunas achadas pelo título e lidas uma a uma (estreitas), com conferência entre leituras."""
        r0, rg = rect(tela), rect(g)
        y0, y1 = rg[1] - r0[1] + 22, rg[3] - r0[1] - 18
        cols = self.transf_colunas_tela(tela, g)
        (px0, px1), (qx0, qx1) = cols['produto'], cols['qtde']
        # v8.27: primeiro pelos pixels (exato); OCR só se algum desenho não for dígito conhecido.
        prods = ler_digitos(tela, px0, px1, y0, y1)
        qts = ler_digitos(tela, qx0, qx1, y0, y1)
        ruins = sorted(y for y in prods if prods[y] is None or next((v for yy, v in qts.items() if abs(yy - y) <= 7), None) is None)
        if ruins and prods:
            # A linha selecionada (texto branco no azul) tem outro desenho: move a seleção uma linha (seta, sem
            # editar), lê de novo essa linha e devolve a seleção para onde estava.
            vai, volta = (0x26, 0x28) if ruins[0] != min(prods) else (0x28, 0x26)    # VK_UP / VK_DOWN
            tecla(g, vai); time.sleep(0.5)
            p2, q2 = ler_digitos(tela, px0, px1, y0, y1), ler_digitos(tela, qx0, qx1, y0, y1)
            perto = lambda m, y: next((v for yy, v in m.items() if abs(yy - y) <= 3), None)
            prods = {y: v if v is not None else perto(p2, y) for y, v in prods.items()}
            qts = {y: v if v is not None else perto(q2, y) for y, v in qts.items()}
            tecla(g, volta); time.sleep(0.4)
            ed = self.editor(tela)
            if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        if not prods or None in prods.values():
            self.log('  Código: desenho desconhecido na grade; usando o OCR.')
            ocr = self.ler_coluna(tela, px0, px1, y0, y1, lambda v: v.isdigit())
            prods = {y: (v or next((t for yy, t in ocr.items() if abs(yy - y) <= 7), None)) for y, v in prods.items()} if prods else ocr
        if not qts or None in qts.values():
            # A Quantidade é lida junto com as colunas até o código ("1" sozinho numa faixa estreita o OCR não lê).
            ocr = self.ler_coluna(tela, qx0, qx1, y0, y1, lambda v: bool(re.fullmatch(r'\d+([.,]\d+)?', v)), area=(min(qx0, px0), max(qx1, px1)))
            qts = {y: (v or next((t for yy, t in ocr.items() if abs(yy - y) <= 7), None)) for y, v in qts.items()} if qts else ocr
        out = []
        for y, c in prods.items():
            t = next((t for yq, t in qts.items() if abs(yq - y) <= 7), None)
            q = float(t.replace('.', '').replace(',', '.')) if t else None
            out.append((y, codigo(c) if c else None, q))
        return out

    def transf_achar(self, tela, g, alvo):
        """Vai para a 1ª linha (botão "primeiro" da barra F1) e procura o produto na parte visível da grade; se não
        está, PageDown (desce uma página, como a barra de rolagem) e lê de novo, até achar ou a grade parar de mudar.
        Devolve (y, quantidade) da linha. Produto em duas linhas = para (não sei qual mudar)."""
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        nav = self.navegador(tela); self.nav_clicar(tela, nav, 'nav_primeiro'); time.sleep(0.5)
        anterior, vistos = None, set()
        for pagina in range(int(self.cfg['transf_paginas_max'])):
            linhas = self.transf_linhas(tela, g)
            achou = [(y, q) for y, c, q in linhas if c == alvo]
            vistos.update(c for _, c, _ in linhas)
            if len(achou) > 1: raise Parada(f'O produto {alvo} aparece em {len(achou)} linhas da Transferência. Altere no PC.')
            if achou:
                if pagina: self.log(f'  Produto {alvo} achado depois de descer {pagina} página(s) na grade.')
                return achou[0]
            assinatura = tuple(c for _, c, _ in linhas)
            if assinatura == anterior: break                  # PageDown não mudou nada: fim da grade
            anterior = assinatura
            tecla(g, 0x22); time.sleep(0.7)                   # VK_NEXT (PageDown)
            ed = self.editor(tela)
            if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        raise Parada(f'Não achei o produto {alvo} na grade do romaneio (li {len(vistos)} produto(s)). '
                     'Confira no PC se ele está no romaneio.')

    def transf_excluir(self, tela, p, y, alvo):
        """Linha já achada: clica no Produto dela → "-" da barra F1 → "Confirm" OK → "Confirme a Exclusão" Sim."""
        r0 = rect(tela); (px0, px1) = (getattr(self, 'transf_cols', None) or {}).get('produto') or self.cfg['transf_col_produto']
        clicar(tela, r0[0] + (px0 + px1) // 2, r0[1] + y); time.sleep(0.5)
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        base = self.dialogos(p); nav = self.navegador(tela)
        self.nav_clicar(tela, nav, 'nav_excluir')
        respondidas = 0; fim = time.monotonic() + 6
        while time.monotonic() < fim and respondidas < 2:
            d = next((x for x in self.dialogos(p) - base if 'aguarde' not in titulo(x).lower() and cls(x) != 'TRzCustomHintWindow'), None)
            if not d: time.sleep(0.1); continue
            nome = next((b for b in ('ok', 'sim') if self.botao(d, b)), None)
            if not nome: raise Parada(f'Ao excluir o produto {alvo} o Procfit perguntou: {self.texto_dialogo(d)}. Responda no PC.')
            self.log(f'  Procfit: {self.texto_dialogo(d)} → {nome.upper()}')
            self.apertar(d, nome); respondidas += 1; fim = time.monotonic() + 3
        if not respondidas: raise Parada(f'Apertei o "-" para excluir o produto {alvo}, mas o Procfit não pediu confirmação. Confira no PC.')
        self.esperar_aguarde(p); self.vigiar(p, base, 1.0, f'ao excluir o produto {alvo}')

    def transf_quantidade(self, tela, p, g, y, alvo, nova):
        """Clica na célula Quantidade da linha, digita a quantidade (o 1º dígito vai à grade e abre o editor) e ENTER.
        O ENTER pode abrir uma linha nova vazia: ESC no editor e ESC na grade a descartam."""
        r0 = rect(tela); (qx0, qx1) = (getattr(self, 'transf_cols', None) or {}).get('qtde') or self.cfg['transf_col_qtde']; base = self.dialogos(p)
        clicar(tela, r0[0] + (qx0 + qx1) // 2, r0[1] + y); time.sleep(0.5)
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        valor = str(int(nova))
        enviar(g, WM_CHAR, ord(valor[0]), 1); time.sleep(0.5)
        ed = self.editor(tela)
        if not ed: raise Parada(f'Não consegui abrir a célula Quantidade do produto {alvo} para digitar.')
        for ch in valor[1:]: enviar(ed, WM_CHAR, ord(ch), 1); time.sleep(0.05)
        time.sleep(0.2)
        if ler(ed).strip() != valor:
            tecla(ed, VK_ESCAPE)
            raise Parada(f'Digitei {valor} na Quantidade do produto {alvo}, mas ficou "{ler(ed)}". Nada mudado nessa linha.')
        tecla(ed, VK_RETURN); time.sleep(0.8); self.esperar_aguarde(p)
        self.vigiar(p, base, 0.8, f'ao mudar a quantidade do produto {alvo}')
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.3)
        tecla(g, VK_ESCAPE); time.sleep(0.4)

    def transf_ler_todos(self, rom, verificar=None):
        """v8.23: abre o romaneio na Transferência SEM editar (sem lápis, sem X) e lê a grade inteira, descendo
        página a página (PageDown). A última página costuma repetir linhas da anterior: a sobreposição é descartada.
        Devolve [{codigo_interno, quantidade}] na ordem da grade. Linha sem quantidade legível = para (não manda
        lista errada ao site).
        v9.1: verificar() é chamado antes de abrir e a cada página (levanta Interrompido para parar no meio)."""
        verificar = verificar or (lambda: None)
        verificar()
        tela, p = self.transf_abrir(rom, editar=False); g = self.transf_grade(tela)
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        nav = self.navegador(tela); self.nav_clicar(tela, nav, 'nav_primeiro'); time.sleep(0.5)
        lidas, anterior = [], None
        for pagina in range(int(self.cfg['transf_paginas_max'])):
            verificar()
            pag = [(c, q) for _, c, q in sorted(self.transf_linhas(tela, g))]
            if not pag: break
            if tuple(pag) == anterior: break                       # PageDown não mudou nada: fim da grade
            # Sobreposição: o fim do que já li igual ao começo desta página (a grade parou no fim e repetiu linhas).
            k = next((n for n in range(min(len(lidas), len(pag)), 0, -1) if lidas[-n:] == pag[:n]), 0) if pagina else 0
            lidas += pag[k:]; anterior = tuple(pag)
            tecla(g, 0x22); time.sleep(0.7)                         # VK_NEXT (PageDown)
            ed = self.editor(tela)
            if ed: tecla(ed, VK_ESCAPE); time.sleep(0.2)
        if not lidas: raise Parada(f'Não li nenhum produto na grade do romaneio {rom} na Transferência.')
        sem = sum(1 for c, _ in lidas if not c)
        if sem: raise Parada(f'Não consegui ler com certeza o código de {sem} produto(s) na Transferência.')
        ruins = [c for c, q in lidas if not q or q != int(q)]
        if ruins: raise Parada(f'Não consegui ler a quantidade de {len(ruins)} produto(s) na Transferência ({", ".join(ruins[:5])}).')
        # v8.31: o mesmo produto pode aparecer em mais de uma linha do romaneio (lotes diferentes, por exemplo):
        # soma as quantidades para ele ir ao site uma vez só, na ordem da 1ª aparição.
        somados = {}
        for c, q in lidas: somados[c] = somados.get(c, 0) + int(q)
        if len(somados) < len(lidas):
            repetidos = [c for c in somados if sum(1 for x, _ in lidas if x == c) > 1]
            self.log(f'  Produtos repetidos no romaneio {rom}, quantidades somadas: {", ".join(repetidos[:10])}.')
        return [{'codigo_interno': c, 'quantidade': q} for c, q in somados.items()]

    def ajustar(self, rom, itens):
        """Altera o romaneio: cada item {produto, qtde_nova} — 0 exclui a linha; outro valor troca a Quantidade.
        Confere cada mudança lendo a grade de novo. NÃO grava (✓): a pessoa confere e grava no PC."""
        tela, p = self.transf_abrir(rom); g = self.transf_grade(tela); feitos = []
        for it in itens:
            alvo = codigo(it.get('produto')); nova = int(it.get('qtde_nova'))
            if not alvo: raise Parada('O site mandou um produto sem código.')
            try:
                y, q = self.transf_achar(tela, g, alvo)
            except Parada as e:
                if nova != 0 or 'Não achei o produto' not in str(e): raise
                feitos.append(f'{alvo} já não estava no romaneio'); self.log(f'  Produto {alvo}: já não está no romaneio.'); continue
            atual = it.get('qtde_atual')
            self.log(f'  Produto {alvo}: quantidade na tela {q if q is not None else "?"}'
                     + (f' (site: {atual})' if atual is not None else '') + f' → {"excluir" if nova == 0 else nova}.')
            if nova == 0:
                self.transf_excluir(tela, p, y, alvo)
                try:
                    self.transf_achar(tela, g, alvo)
                    raise Parada(f'Apertei o "-" e confirmei, mas o produto {alvo} continua na grade. Confira no PC.')
                except Parada as e:
                    if 'Não achei o produto' not in str(e): raise
                feitos.append(f'{alvo} excluído')
            else:
                if q is not None and q == nova: feitos.append(f'{alvo} já estava com {nova}'); continue
                self.transf_quantidade(tela, p, g, y, alvo, nova)
                _, depois = self.transf_achar(tela, g, alvo)
                if depois is None or depois != nova:
                    raise Parada(f'Digitei {nova} na Quantidade do produto {alvo}, mas a grade mostra '
                                 f'{depois if depois is not None else "(não consegui ler)"}. Confira no PC.')
                feitos.append(f'{alvo}: {q:g} → {nova}' if q is not None else f'{alvo} → {nova}')
            self.log(f'  Conferido na grade: {feitos[-1]}.')
        return feitos

    def transf_gravar(self, rom, itens):
        """v8.19: ✓ (Ctrl+G) na Transferência; abre o romaneio de novo pelo Registro (sem lápis) e confere na grade
        que o gravado é o pedido (excluído não aparece; quantidade = a nova)."""
        tela = self.transf_tela(); p = pid(tela); base = self.dialogos(p)
        ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.3)
        self.log('  Gravando a alteração do romaneio (✓ / Ctrl+G).')
        clicar(tela, *self.ponto(tela, 'botao_gravar')); time.sleep(1.0)
        self.esperar_aguarde(p)
        self.vigiar(p, base, 2.5, 'ao gravar a alteração do romaneio (✓ / Ctrl+G)')
        # 04/12/2026: não pesquisa o romaneio de novo no Registro (a loja achou demorado e repetido): depois do ✓ ele
        # continua na tela; confere o campo e a grade ali mesmo. O Diverg. relido na Conferência de Rom. confirma o gravado.
        tela = self.transf_tela(); p = pid(tela)
        atual = ler(self.transf_campo_romaneio(tela)).strip()
        if atual != rom: raise Parada(f'Gravei (✓), mas a Transferência mostra o romaneio "{atual or "nada"}" em vez do {rom}. Confira no PC.')
        g = self.transf_grade(tela)
        for it in itens:
            alvo = codigo(it.get('produto')); nova = int(it.get('qtde_nova'))
            try:
                _, q = self.transf_achar(tela, g, alvo); achou = True
            except Parada as e:
                if 'Não achei o produto' not in str(e): raise
                achou, q = False, None
            if nova == 0 and achou:
                raise Parada(f'Gravei (✓), mas reabrindo o romaneio {rom} o produto {alvo} continua nele. Confira no PC.')
            if nova and (not achou or q != nova):
                raise Parada(f'Gravei (✓), mas reabrindo o romaneio {rom} o produto {alvo} está com '
                             f'{q if achou and q is not None else "(não achei / não li)"} em vez de {nova}. Confira no PC.')
        self.log(f'  Alteração gravada e conferida reabrindo o romaneio {rom}.')

    def diverg_do_romaneio(self, rom, alvo=''):
        """v8.19: abre a conferência do romaneio na Conferência de Rom. pela lupa (sem lápis) e lê o Diverg."""
        tela, numero = self.abrir_pela_consulta(rom, alvo)
        p = pid(tela)
        # Clicar no Diverg. logo depois dos dois cliques da Consulta deu "Access violation" (testado em 03/12/2026):
        # espera a conferência carregar e, se o Procfit der erro, fecha (Sair) e tenta de novo.
        for tentativa in range(3):
            time.sleep(3); self.esperar_aguarde(p)
            self.log(f'  Conferência {numero} do romaneio {rom} aberta pela lupa: lendo o Diverg.')
            try:
                return self.ler_diverg(self.tela())
            except Travado:
                raise
            except Parada as e:
                fechou = self.fechar_mensagens(p)
                if tentativa == 2 or not fechou: raise
                self.log(f'  O Procfit deu erro ao abrir o Diverg. ({e}); fechei e vou tentar de novo.')

    # --- v8.20: documentos do romaneio (Romaneio Inverso + NF-e) e Motivo da NF-e. Ensinado pela loja em 04/12/2026.
    def _mdi(self, pred):
        return next((h for h in janelas_mdi() if pred(h)), None)

    def _esperar(self, f, segundos, msg):
        fim = time.monotonic() + segundos
        while time.monotonic() < fim:
            v = f()
            if v: return v
            time.sleep(0.4)
        raise Parada(msg)

    def _campo_em(self, janela, chave):
        dx, dy = self.cfg[chave]; r0 = rect(janela)
        h = next((f for f in filhos(janela) if visivel(f) and cls(f) == 'TDBEdit'
                  and abs(rect(f)[0] - r0[0] - dx) <= 3 and abs(rect(f)[1] - r0[1] - dy) <= 3), None)
        return ler(h).strip() if h else None

    CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'

    def garantir_chrome(self):
        """v9.0: com o Procfit oculto, o PDF que ele abre no Chrome iria para um Chrome na área oculta (e a pessoa
        depois não veria o Chrome dela). Se o Chrome não estiver aberto, abre o processo dele na área normal, sem janela."""
        if not OCULTO['ligado']: return
        try:
            r = subprocess.run(['tasklist', '/FI', 'IMAGENAME eq chrome.exe', '/NH'], capture_output=True, text=True,
                               timeout=15, creationflags=0x08000000)
            if 'chrome.exe' in r.stdout.lower(): return
            exe = self.CHROME if os.path.exists(self.CHROME) else shutil.which('chrome')
            if not exe: return
            subprocess.Popen([exe, '--no-startup-window'], creationflags=0x00000008, close_fds=True)   # DETACHED
            self.log('  Chrome aberto sem janela na área normal (os PDFs do Procfit oculto abrem nele).'); time.sleep(3)
        except Exception as e:
            self.log(f'  Não consegui conferir o Chrome: {e}')

    def fechar_aba_chrome(self, titulo_re, espera=6):
        """v9.0: com o Procfit oculto, um Chrome que tenha aberto na área oculta é fechado inteiro (só tem PDFs do
        conector) e a aba no Chrome da pessoa é fechada por uma thread da área normal."""
        if not OCULTO['ligado']: return self._fechar_aba_chrome(titulo_re, espera)
        padrao = re.compile(titulo_re + r' - Google Chrome$', re.I)
        for h in janelas_topo():                                # área oculta (esta thread)
            if visivel(h) and cls(h) == 'Chrome_WidgetWin_1' and padrao.match(titulo(h) or ''):
                u.PostMessageW(h, 0x0010, 0, 0); self.log('  Janela do Chrome da área oculta fechada.'); return True
        res = {}
        t = threading.Thread(target=lambda: res.update(ok=self._fechar_aba_chrome(titulo_re, espera)), daemon=True)
        t.start(); t.join(espera + 5)
        return res.get('ok', False)

    def _fechar_aba_chrome(self, titulo_re, espera=6):
        """O Procfit abre no Chrome cada PDF que gera. Fecha só a aba com esse título (Ctrl+W com ela na frente);
        as outras abas da pessoa não são tocadas. Devolve True se fechou. (Teclado de verdade: roda na área normal.)"""
        padrao = re.compile(titulo_re + r' - Google Chrome$', re.I)
        fim = time.monotonic() + espera
        while time.monotonic() < fim:
            h = next((x for x in janelas_topo() if visivel(x) and cls(x) == 'Chrome_WidgetWin_1' and padrao.match(titulo(x) or '')), None)
            if h:
                tit = titulo(h); antes = u.GetForegroundWindow()
                u.keybd_event(0x12, 0, 0, 0); u.keybd_event(0x12, 0, 2, 0); u.SetForegroundWindow(h); time.sleep(0.4)
                if u.GetForegroundWindow() != h: return False
                u.keybd_event(0x11, 0, 0, 0); u.keybd_event(0x57, 0, 0, 0); time.sleep(0.03)
                u.keybd_event(0x57, 0, 2, 0); u.keybd_event(0x11, 0, 2, 0); time.sleep(0.8)
                if OCULTO['ligado'] and antes and u.IsWindow(antes):        # v9.0: devolve a janela que a pessoa usava
                    u.keybd_event(0x12, 0, 0, 0); u.keybd_event(0x12, 0, 2, 0); u.SetForegroundWindow(antes)
                self.log(f'  Aba do Chrome fechada: {tit.rsplit(" - ", 1)[0]}.')
                return True
            time.sleep(0.3)
        return False

    def docs_transf(self, rom):
        """Romaneio aberto na Transferência (Registro... + ENTER, sem lápis)."""
        tela, p = self.transf_abrir(rom, editar=False)
        time.sleep(1.5)
        return tela, p

    def docs_romaneio_pdf(self, rom, arq):
        """Link "Romaneio Inverso" → relatório "Romaneio para Guarda" → 1ª bola vermelha (PDF) → Save As (caminho
        completo) → X. Confere o arquivo e que ele traz o número do romaneio."""
        self.garantir_chrome()
        tela, p = self.docs_transf(rom)
        for velho in [h for h in janelas_mdi() if cls(h) == 'TFExecute_Relat']:
            clicar(velho, *self.ponto(velho, 'relat_fechar')); time.sleep(1)
        clicar(tela, *self.ponto(tela, 'transf_link_inverso'))
        rel = self._esperar(lambda: self._mdi(lambda h: cls(h) == 'TFExecute_Relat'), 60,
                            f'O Romaneio Inverso do romaneio {rom} não abriu.')
        self.esperar_aguarde(p); time.sleep(2)
        if os.path.exists(arq): os.remove(arq)
        clicar(rel, *self.ponto(rel, 'relat_pdf'))
        d = self._esperar(lambda: next((x for x in janelas_topo(p) if visivel(x) and cls(x) == 'TRzShellOpenSaveForm'), None), 20,
                          'Apertei o PDF do Romaneio Inverso, mas a janela "Save As" não abriu.')
        ed = next((f for f in filhos(d) if cls(f) == 'TRzEdit' and visivel(f)), None)
        sv = next((f for f in filhos(d) if cls(f) == 'TRzBitBtn' and 'save' in titulo(f).lower()), None)
        if not ed or not sv: raise Parada('Não achei o nome do arquivo / botão Save na janela "Save As" do Procfit.')
        v = ctypes.create_unicode_buffer(arq); enviar(ed, WM_SETTEXT, 0, ctypes.cast(v, ctypes.c_void_p).value); time.sleep(0.3)
        if ler(ed).strip().lower() != arq.lower(): raise Parada('Não consegui escrever o nome do arquivo no "Save As".')
        r = rect(sv); clicar(d, (r[0] + r[2]) // 2, (r[1] + r[3]) // 2)
        self._esperar(lambda: os.path.exists(arq) and os.path.getsize(arq) > 0, 40, f'O PDF do Romaneio Inverso do {rom} não foi salvo.')
        time.sleep(0.8)
        clicar(rel, *self.ponto(rel, 'relat_fechar'))
        self._esperar(lambda: not self._mdi(lambda h: cls(h) == 'TFExecute_Relat'), 15, 'O relatório do Romaneio Inverso não fechou.')
        self.fechar_aba_chrome(r'(PROCFIT BUSINESS SUITE|' + re.escape(os.path.basename(arq)) + ')')
        if rom not in texto_pdf(arq): raise Parada(f'O PDF do Romaneio Inverso salvo não traz o romaneio {rom}. Confira no PC.')
        self.log(f'  Romaneio Inverso do {rom} salvo em PDF.')

    def docs_nf(self, rom, ja_aberto=False):
        """Link "NF Faturamento" → "Consulta Nota por Romaneio" → dois cliques no Registro → "Digitacao de NF de Faturamento".
        Devolve (janela, {registro, nf, motivo, faturamento}). O 1º clique depois de fechar o relatório costuma dar
        "Access violation": fecha (Sair) e clica de novo. ja_aberto: o romaneio já está na Transferência (não redigita)."""
        if ja_aberto:
            tela = self.transf_tela(); p = pid(tela)
            if ler(self.transf_campo_romaneio(tela)).strip() != rom: tela, p = self.docs_transf(rom)
        else:
            tela, p = self.docs_transf(rom)
        cons = None
        for tentativa in range(3):
            time.sleep(1.5); tela = self.transf_tela(); self.fechar_mensagens(p)
            clicar(tela, *self.ponto(tela, 'transf_link_nf'))
            def abriu():
                if any(cls(d) == 'TFErro' for d in self.dialogos(p)): return 'erro'
                return self._mdi(lambda h: 'consulta nota por romaneio' in titulo(h).lower())
            cons = self._esperar(abriu, 60, f'A "Consulta Nota por Romaneio" do romaneio {rom} não abriu.')
            if cons != 'erro': break
            self.log(f'  O Procfit deu erro ao abrir a NF Faturamento (tentativa {tentativa + 1}); fecho (Sair) e clico de novo.')
            time.sleep(1); self.fechar_mensagens(p); cons = None
        if not cons: raise Parada(f'O Procfit deu erro 3 vezes ao abrir a NF Faturamento do romaneio {rom}.')
        self.esperar_aguarde(p); time.sleep(2)
        nf_tela = lambda: self._mdi(lambda h: 'digitacao de nf de faturamento' in titulo(h).lower())
        h0 = nf_tela(); antes = self._campo_em(h0, 'nf_registro') if h0 else None
        clicar(cons, *self.ponto(cons, 'nfcons_linha1')); time.sleep(0.2)
        duplo_clique(cons, *self.ponto(cons, 'nfcons_linha1'))
        t0 = time.monotonic(); h = None; reg = None
        while time.monotonic() - t0 < float(self.cfg['nf_espera_max_s']):
            time.sleep(0.8)
            if self.aguarde(p): continue
            erro = next((d for d in self.dialogos(p) if cls(d) == 'TFErro'), None)
            if erro: raise Parada(f'O Procfit deu erro ao abrir a NF do romaneio {rom}: {self.texto_dialogo(erro)}')
            h = nf_tela()
            reg = self._campo_em(h, 'nf_registro') if h else None
            # Mesma NF já na tela (romaneio impresso de novo): depois de 10 s sem mudar, vale a que está (o PDF confere).
            if reg and (reg != antes or time.monotonic() - t0 > 10): break
        if not h or not reg: raise Parada(f'A NF de Faturamento do romaneio {rom} não carregou em {self.cfg["nf_espera_max_s"]} s.')
        time.sleep(1)
        dados = {k: self._campo_em(h, 'nf_' + k) or '' for k in ('registro', 'numero', 'motivo', 'faturamento')}
        try: clicar(cons, *self.ponto(cons, 'nfcons_fechar')); time.sleep(0.8)
        except Exception: pass
        self.log(f'  NF {dados["numero"]} (registro {dados["registro"]}) do romaneio {rom}: Motivo "{dados["motivo"]}", '
                 f'Depósito Faturamento {dados["faturamento"] or "?"}.')
        return h, dados

    def docs_nf_pdf(self, h, rom, registro, arq):
        """Impressora com lupa (1º botão azul): o Procfit grava C:\\pbs\\NFE<registro>...PDF e abre no Chrome.
        Copia o arquivo para a pasta da impressão e fecha a aba."""
        self.garantir_chrome()
        p = pid(h); para_frente(h); ativar_mdi(h); time.sleep(0.5)
        inicio = time.time()
        clicar(h, *self.ponto(h, 'nf_visualizar'))
        padrao = os.path.join(self.cfg['pasta_pbs'], f'NFE{registro}*.PDF')
        def pronto():
            for f in glob.glob(padrao):
                try:
                    if os.path.getmtime(f) >= inicio - 2 and os.path.getsize(f) > 0: return f
                except OSError: pass
            return None
        src = self._esperar(pronto, 90, f'O PDF da NF-e (registro {registro}) não apareceu em {self.cfg["pasta_pbs"]}.')
        tam = -1
        while tam != os.path.getsize(src): tam = os.path.getsize(src); time.sleep(0.7)   # terminou de gravar
        shutil.copyfile(src, arq)
        self.esperar_aguarde(p)
        self.fechar_aba_chrome(r'(NFE' + re.escape(registro) + r'.*\.PDF|PROCFIT BUSINESS SUITE)')
        if rom not in texto_pdf(arq): raise Parada(f'O PDF da NF-e (registro {registro}) não traz o romaneio {rom}. Confira no PC.')
        self.log(f'  NF-e do romaneio {rom} copiada ({os.path.basename(src)}).')

    def motivo_nfe(self, rom, deposito=None):
        """Lê o Motivo da NF-e do Depósito (verificar se saiu do StandBy). Com o nº do Depósito usa o caminho rápido
        ensinado pela loja (Geração de Notas → Registro = Depósito → "Notas Geradas" → dois cliques na 1ª nota);
        sem ele, o da Transferência (Registro = romaneio → NF Faturamento)."""
        if deposito:
            try: return self.motivo_pelo_deposito(str(deposito))
            except Travado: raise
            except Parada as e:
                self.log(f'  Caminho rápido (Notas Geradas) não deu: {e} Tentando pela Transferência.')
                p = pid(self.menus()[0]) if self.menus() else 0
                if p: self.fechar_mensagens(p)
        _, dados = self.docs_nf(rom)
        return dados

    def motivo_pelo_deposito(self, dep):
        """v8.20: Geração de Notas → Registro... = Depósito Faturamento + ENTER → link "Notas Geradas" (todas as NF do
        Depósito) → dois cliques na 1ª → "Digitacao de NF de Faturamento" → lê o Motivo (aparece ~1 s depois do Registro).
        Todas as notas do Depósito têm o mesmo Motivo (informado pela loja). ~5 s."""
        tela, _ = self.garantir_tela(self.cfg['nota_tela'], 'Geracao de Notas do Faturamento do Deposito', self.cfg['busca_nota'])
        p = pid(tela); para_frente(tela); ativar_mdi(tela); time.sleep(0.4)
        self.fechar_mensagens(p)
        for velho in [h for h in janelas_mdi() if 'notas geradas' in titulo(h).lower()]:
            clicar(velho, *self.ponto(velho, 'nfcons_fechar')); time.sleep(0.6)
        outras = [d for d in self.dialogos(p) if 'aguarde' not in titulo(d).lower()]
        if outras: raise Parada(f'Há uma janela aberta no Procfit ({self.texto_dialogo(outras[0]) or cls(outras[0])}).')
        if self.dados_nota(tela).get('deposito_faturamento') != dep:
            reg = min([h for h in filhos(tela) if cls(h) == 'TEdit' and visivel(h)], key=lambda h: (rect(h)[1], rect(h)[0]))
            r = rect(reg); clicar(tela, r[0] + 10, r[1] + 8); time.sleep(0.5)
            if foco(tela) != reg: raise Parada('Cliquei no "Registro..." da Geração de Notas, mas o cursor não foi para lá.')
            v = ctypes.create_unicode_buffer(''); enviar(reg, WM_SETTEXT, 0, ctypes.cast(v, ctypes.c_void_p).value); time.sleep(0.2)
            for ch in dep: tecla_real(ord(ch)); time.sleep(0.1)
            time.sleep(0.3)
            if ler(reg).strip() != dep: raise Parada(f'Digitei o Depósito {dep} no "Registro...", mas ficou "{ler(reg)}".')
            self.log(f'  Geração de Notas: Registro... = {dep}; ENTER.')
            base = self.dialogos(p); tecla_real(VK_RETURN)
            self._esperar(lambda: self.dados_nota(tela).get('deposito_faturamento') == dep or (self.dialogos(p) - base - set(self.aguarde(p))), 60,
                          f'Pesquisei o Depósito {dep} na Geração de Notas, mas ele não apareceu.')
            self.esperar_aguarde(p); self.vigiar(p, base, 0.8, f'ao abrir o Depósito {dep} na Geração de Notas')
            if self.dados_nota(tela).get('deposito_faturamento') != dep: raise Parada(f'O Depósito {dep} não abriu na Geração de Notas.')
        time.sleep(0.6)
        clicar(tela, *self.ponto(tela, 'nota_link_geradas'))
        lista = self._esperar(lambda: self._mdi(lambda h: 'notas geradas' in titulo(h).lower()), 60, 'A lista "Notas Geradas" não abriu.')
        self.esperar_aguarde(p); time.sleep(1.2)
        nf_tela = lambda: self._mdi(lambda h: 'digitacao de nf de faturamento' in titulo(h).lower())
        h0 = nf_tela(); antes = self._campo_em(h0, 'nf_registro') if h0 else None
        clicar(lista, *self.ponto(lista, 'notas_geradas_linha1')); time.sleep(0.2)
        duplo_clique(lista, *self.ponto(lista, 'notas_geradas_linha1'))
        t0 = time.monotonic(); h = reg = None
        while time.monotonic() - t0 < float(self.cfg['nf_espera_max_s']):
            time.sleep(0.6)
            if self.aguarde(p): continue
            erro = next((d for d in self.dialogos(p) if cls(d) == 'TFErro'), None)
            if erro: raise Parada(f'O Procfit deu erro ao abrir a nota do Depósito {dep}: {self.texto_dialogo(erro)}')
            h = nf_tela(); reg = self._campo_em(h, 'nf_registro') if h else None
            # Nota do mesmo Depósito já na tela (todas têm o mesmo Motivo): vale sem esperar trocar.
            mesma = reg and time.monotonic() - t0 > 1.5 and self._campo_em(h, 'nf_faturamento') == dep
            if reg and (reg != antes or mesma or time.monotonic() - t0 > 10): break
        if not h or not reg: raise Parada(f'A nota do Depósito {dep} não abriu pela lista "Notas Geradas".')
        fim = time.monotonic() + 10                    # o Motivo chega ~1 s depois do Registro
        while time.monotonic() < fim and not self._campo_em(h, 'nf_motivo'): time.sleep(0.5)
        dados = {k: self._campo_em(h, 'nf_' + k) or '' for k in ('registro', 'numero', 'motivo', 'faturamento')}
        try: clicar(lista, *self.ponto(lista, 'nfcons_fechar')); time.sleep(0.6)
        except Exception: pass
        if dados['faturamento'] and dados['faturamento'] != dep:
            raise Parada(f'A nota aberta é do Depósito {dados["faturamento"]}, não do {dep}.')
        self.log(f'  Depósito {dep}: NF {dados["numero"]} (registro {dados["registro"]}), Motivo "{dados["motivo"]}".')
        return dados

    @staticmethod
    def _esperar_vazio(campo, segundos):
        """True quando o campo fica vazio dentro do prazo (tela pronta para uma conferência nova)."""
        fim = time.monotonic() + segundos
        while time.monotonic() < fim:
            if not ler(campo).strip(): return True
            time.sleep(0.2)
        return not ler(campo).strip()

    def abrir(self, conf):
        if conf.get('editar'): return self.abrir_edicao(conf)   # v8.18: corrigir um Diverg.
        tela = self.tela(abrir=True); p = pid(tela); base = self.dialogos(p)   # v8.13: abre a tela se precisar
        antes = self.numero(tela); cp = self.campos(tela)
        if antes and re.sub(r'\D', '', ler(cp['romaneio'])) == str(conf['romaneio']) and not self.gravada(tela):
            # Retomar depois de um erro: a conferência deste romaneio já está aberta na tela; não aperta + de novo.
            self.log(f'Romaneio {conf["romaneio"]} já está aberto na conferência {antes}: reaproveitando.')
            self.linha_pronta = False
            return antes
        self.log(f'Abrindo romaneio {conf["romaneio"]} (conferência anterior na tela: {antes or "nenhuma"}).')
        if antes and not self.gravada(tela):
            # v8.17: conferência aberta à mão (ou que ficou pela metade): X (Cancelar) antes do +.
            self.descartar_aberto('conferencia', f'a conferência {antes}')
            tela = self.tela(); p = pid(tela); base = self.dialogos(p)
            if self.numero(tela) == antes and not self.gravada(tela):
                # v8.23: conferência aberta pela lupa (só consulta, ex.: depois de ler o Diverg.) — o X não a fecha,
                # mas o Ctrl+I (Incluir) abre a nova por cima. Segue em vez de parar.
                self.log(f'  A conferência {antes} continua na tela depois do X (aberta só para consulta); vou direto ao Ctrl+I.')
        # v8.23: romaneio novo = Ctrl+I (Incluir, mesmo atalho do +), como na loja.
        # "Não é Permitido Iniciar uma Nova Operação sem Concluir a Anterior" (conferência que ficou aberta pela
        # lupa): fecha a mensagem (Sair), aperta o X de novo e repete o Ctrl+I uma vez.
        for tentativa in (1, 2, 3):                                          # a 3ª só depois de reabrir o Procfit
            para_frente(tela); ativar_mdi(tela); time.sleep(0.3)
            atalho_ctrl('i'); time.sleep(0.8)
            try:
                self.esperar_aguarde(p); self.vigiar(p, base, 1.5, 'ao apertar Ctrl+I (novo)')
            except Parada as e:
                # v9.8: rede caiu. v9.8.2: "Nova Operação" de novo depois do X (12/12 15:32: a tela ficou presa
                # depois da queda: o X dava "closed dataset" e o Ctrl+I seguia recusado) também reabre o Procfit.
                # v9.8.3 (ensinado pela loja): "Nova Operação" = ESC, X de cima para fechar a Conferência e Ctrl+I.
                nova_op = 'nova opera' in str(e).lower()
                if tentativa < 3 and (self.conexao_caiu(e) or nova_op):
                    if tentativa == 1:                                                       # 1ª: reabre a tela
                        self.reabrir_por_rede(tela, 'Conferência de Rom.', 'O Procfit não deixou iniciar (operação anterior aberta)' if nova_op else None)
                    else: self.reiniciar_procfit('O Procfit continua recusando o Ctrl+I (erro de conexão ou operação presa)')   # 2ª: reabre o Procfit
                    tela = self.tela(abrir=True); p = pid(tela); base = self.dialogos(p); antes = None
                    continue
                if tentativa >= 2 or 'nova opera' not in str(e).lower(): raise
                self.log('  O Procfit não deixou iniciar (operação anterior aberta): Sair, X de novo e Ctrl+I outra vez.')
                self.fechar_mensagens(p); self.fechar_consulta(p)
                self.descartar_aberto('conferencia', f'a conferência {antes or "anterior"}')
                tela = self.tela(); p = pid(tela); base = self.dialogos(p)
                continue
            cp = self.campos(tela)
            if self._esperar_vazio(cp['romaneio'], 5): break
            if tentativa >= 2:
                raise Parada(f'O Ctrl+I não abriu uma conferência nova (o Romaneio continua preenchido'
                             f'{f", conferência {antes} na tela" if antes else ""}). Feche-a no PC e toque em Retomar.')
            self.log('  Ctrl+I não limpou a tela; X de novo e outra tentativa.')
            self.descartar_aberto('conferencia', f'a conferência {antes or "anterior"}')
            tela = self.tela(); p = pid(tela); base = self.dialogos(p)
        self.log(f'  Conferência nova (Ctrl+I); cursor em {cls(foco(tela)) or "?"}.')
        # Romaneio: clica no campo (só para pôr o cursor nele), digita e TAB.
        rom = cp['romaneio']; r = rect(rom)
        clicar(tela, r[0] + 8, r[1] + 8); time.sleep(0.3)
        if foco(tela) != rom:
            raise Parada('Não consegui pôr o cursor no campo Romaneio.')
        enviar(rom, EM_SETSEL, 0, -1); digitar(rom, str(conf['romaneio'])); time.sleep(0.15)
        if re.sub(r'\D', '', ler(rom)) != str(conf['romaneio']):
            raise Parada(f'Romaneio: digitei {conf["romaneio"]} mas o campo mostra {ler(rom)!r}.')
        tecla(rom, VK_TAB)                       # o Procfit busca a transferência ao sair do campo
        self.vigiar(p, base, 2.0, 'ao informar o romaneio')
        fim = time.monotonic() + 20              # o Procfit pode demorar para buscar a transferência
        while time.monotonic() < fim and (not ler(cp['empresa']).strip() or foco(tela) != cp['volumes']):
            time.sleep(0.2)
        if not ler(cp['empresa']).strip():
            raise Parada('O Procfit não carregou o romaneio (Empresa ficou vazia). Confira o número.')
        if foco(tela) != cp['volumes']:
            raise Parada(f'Depois do TAB do Romaneio o cursor não foi para Volumes (está em {cls(foco(tela)) or "?"}).')
        # Volumes, depois TAB 5 vezes até a área de bipagem.
        vol = cp['volumes']
        enviar(vol, EM_SETSEL, 0, -1); digitar(vol, str(conf['volumes'])); time.sleep(0.15)
        if re.sub(r'\D', '', ler(vol)) != str(conf['volumes']):
            raise Parada(f'Volumes: digitei {conf["volumes"]} mas o campo mostra {ler(vol)!r}.')
        for n in range(1, int(self.cfg['tabs_depois_volumes']) + 1):
            alvo = foco(tela)
            if not alvo: raise Parada(f'Perdi o cursor do Procfit no TAB {n} depois do Volumes.')
            tecla(alvo, VK_TAB); time.sleep(0.35)
            self.vigiar(p, base, 0.3, f'no TAB {n} depois do Volumes')
        self.log(f'  {self.cfg["tabs_depois_volumes"]} TABs dados; cursor em {cls(foco(tela)) or "?"}.')
        numero = self.numero(tela)
        if not numero:
            raise Parada('O Procfit não mostrou o número da conferência.')
        self.linha_pronta = False
        self.log(f'Conferência {numero} aberta.')
        return numero                            # o Diverg. só é lido ao finalizar

    def conferir_tela(self, tela, conf):
        n = self.numero(tela)
        esperada = str(conf.get('procfit_conferencia') or '')
        if esperada and n != esperada:
            # v8.32: depois de um erro o Procfit pode ter aberto outra conferência do MESMO romaneio.
            # Se o romaneio da tela for o mesmo, passa a usar o número da tela e avisa o site.
            rom_tela = re.sub(r'\D', '', ler(self.campos(tela)['romaneio']))
            if n and rom_tela and rom_tela == re.sub(r'\D', '', str(conf.get('romaneio') or '')):
                self.log(f'A tela do Procfit está na conferência {n} do mesmo romaneio {rom_tela} '
                         f'(o site tinha a {esperada}): passo a usar a {n}.')
                conf['procfit_conferencia'] = n
                if self.ao_trocar_conferencia: self.ao_trocar_conferencia(conf, esperada, n)
                return
            raise Parada(f'A tela do Procfit está na conferência {n or "(vazia)"}'
                         + (f' (romaneio {rom_tela})' if rom_tela else '')
                         + f', mas o site espera a {esperada} (romaneio {conf.get("romaneio")}).')

    def item_f1(self, tela, p, base, it):
        """F1-Coleta: é só digitar o código bipado (cada bipe = 1 unidade)."""
        self.grade(tela, 'F1')
        self.log(f'Item {it["seq"]} (F1): {it["quantidade"]} x etiqueta {it["codigo"]}.')
        cod = it['codigo'].upper()
        for n in range(1, int(it['quantidade']) + 1):
            para_frente(tela); time.sleep(0.2)
            alvo = foco(tela)
            if not alvo: raise Parada('F1: não encontrei o cursor do Procfit para digitar a etiqueta.')
            # v8.29: a F1 não aceita caracteres mandados direto ao campo: digita como teclado de verdade
            # (igual ao leitor de código de barras) e confirma com ENTER.
            for ch in cod:
                if ch.isalpha():
                    teclado(0x10, 0); time.sleep(0.03)       # Shift: "L" maiúsculo
                    tecla_real(ord(ch)); time.sleep(0.03); teclado(0x10, 2)
                else:
                    tecla_real(ord(ch))
                time.sleep(0.06)
            time.sleep(0.2)
            campo = self.editor(tela) or foco(tela) or alvo
            lido = ler(campo).strip().upper()
            if lido and lido != cod:
                tecla(campo, VK_ESCAPE)
                raise Parada(f'F1: digitei {cod} mas o campo mostra {lido!r} ({n - 1} de {it["quantidade"]} lançados). Apertei ESC.')
            if not lido: self.log(f'  F1: o campo não deixa ler o texto; confirmo {cod} com ENTER.')
            self.sem_volta = True                             # v8.14: cada ENTER já conta um bipe no Procfit
            tecla_real(VK_RETURN); time.sleep(0.5)            # o leitor manda ENTER no fim do bipe
            self.vigiar(p, base, 1.2, f'ao bipar a etiqueta ({n} de {it["quantidade"]})')
        self.log(f'  Etiqueta {it["codigo"]}: {it["quantidade"]} bipe(s) conferido(s).')

    def item(self, conf, it):
        self.sem_volta = False
        tela = self.tela(); p = pid(tela); base = self.dialogos(p)
        self.conferir_tela(tela, conf)
        if it['modo'] == 'F1':
            self.item_f1(tela, p, base, it)
            return
        g = self.grade(tela, 'F2')
        self.log(f'Item {it["seq"]}: {it["quantidade"]} x {it["codigo"]} lote {it.get("lote") or "(sem lote)"}.')
        if not self.linha_pronta:
            self.preparar_linha(tela, g)
        self.linha_pronta = False
        self.celula(tela, g, 'col_qtde', str(it['quantidade']), 'Qtde Digit')
        self.celula(tela, g, 'col_ean', it['codigo'], 'EAN')
        try:
            self.vigiar(p, base, 1.5, 'ao bipar o EAN')   # produto não encontrado etc.
        except Parada as e:
            # v8.25: o Procfit às vezes não acha o EAN ("EAN não cadastrado"): Sair e digita o código interno
            # (o site já o conhece pelo cadastro) na mesma coluna "EAN/Produto".
            cod = re.sub(r'\D', '', str(it.get('codigo_interno') or ''))
            if not re.search(r'cadastrad|encontrad', str(e), re.I): raise
            ean = str(it['codigo'])
            # v8.43: mensagem antiga de OUTRO código (não fechou no Retomar) não pode virar erro deste item.
            outro = re.search(r'cadastrado\s*-\s*(\d{6,14})', str(e), re.I)
            if outro and outro.group(1).lstrip('0') != ean.lstrip('0'):
                self.fechar_mensagens(p)
                raise Parada(f'Havia uma mensagem antiga do Procfit sobre o código {outro.group(1)} (não é o {ean}). '
                             'Fechei a mensagem; confira a linha no Procfit e toque em Retomar.')
            if cod and cod.lstrip('0') == ean.lstrip('0'):   # já era o código interno (produto sem EAN)
                raise Parada(f'{e} O código interno {ean} também não foi aceito: confira o número no Procfit.')
            # v8.43: UPC de 12 números (ex.: 041554541533) costuma estar no Procfit como EAN-13 com um 0 na frente.
            tentativas = ([('EAN-13', '0' + ean)] if re.fullmatch(r'\d{12}', ean) else []) + ([('código interno', cod)] if cod else [])
            if not tentativas:
                raise Parada(f'{e} O EAN {ean} não tem código interno no cadastro do site: lance este item à mão no Procfit.')
            ultimo = e
            for nome, alt in tentativas:
                self.log(f'  O Procfit não achou {ean}: Sair e digito o {nome} {alt}.')
                try:
                    self.usar_codigo_interno(tela, p, g, alt); ultimo = None; break
                except Parada as e2:
                    if not re.search(r'cadastrad|encontrad', str(e2), re.I): raise
                    ultimo = e2
            if ultimo:
                raise Parada(f'{ultimo} Tentei também {" e ".join(f"{n} {a}" for n, a in tentativas)}: '
                             'lance este item à mão no Procfit.')
            base = self.dialogos(p)
        ed = self.editor(tela)
        if ed and not self.na_coluna(g, ed, 'col_descricao'):
            raise Parada(f'Depois do EAN o cursor não foi para a Descrição (x={self.coluna(g, ed)}).')
        tecla(ed or g, VK_TAB); time.sleep(0.35)
        if (it.get('lote') or '').strip():
            self.celula(tela, g, 'col_lote', it['lote'], 'Lote')
        else:
            # v8.28: item salvo no site sem lote → passa a célula Lote vazia com TAB (o TAB grava a linha).
            ed = self.editor(tela)
            if ed and not self.na_coluna(g, ed, 'col_lote'):
                raise Parada(f'Item sem lote: o cursor não está na coluna Lote (x={self.coluna(g, ed)}). Nada foi gravado.')
            if ed and ler(ed).strip():
                raise Parada(f'Item sem lote: a célula Lote já tem {ler(ed)!r}. Parei para não gravar errado.')
            self.log('  Lote: vazio (item salvo sem lote no site); TAB.')
            self.sem_volta = True
            if ed: self.tab_e_esperar(tela, g, ed, 'Lote vazio')
            else: tecla(g, VK_TAB); time.sleep(0.5)
        self.vigiar(p, base, 1.2, 'ao informar o lote')
        self.linha_pronta = True

    def usar_codigo_interno(self, tela, p, g, cod):
        """v8.25: fecha a mensagem "EAN não cadastrado" (Sair) e troca o EAN pelo código interno na célula
        EAN/Produto da mesma linha (a Qtde Digit já foi digitada). Confere o que ficou na célula e dá TAB."""
        if not self.fechar_mensagens(p):
            raise Parada('O Procfit não achou o EAN e não consegui fechar a mensagem dele (Sair). Feche no PC e toque em Retomar.')
        self.linha_pronta = False               # fechar_mensagens zera; a linha continua a mesma
        para_frente(tela); time.sleep(0.4)
        base = self.dialogos(p)
        ed = self.editor(tela)
        if ed and not self.na_coluna(g, ed, 'col_ean'):
            raise Parada(f'Depois do "EAN não cadastrado" o cursor foi para outra coluna (x={self.coluna(g, ed)}). '
                         f'Digite o código interno {cod} no Procfit e toque em Retomar.')
        if not ed:
            enviar(g, WM_CHAR, ord(cod[0]), 1)  # a célula abre com o 1º dígito
            fim = time.monotonic() + 2.5
            while time.monotonic() < fim and not ed:
                ed = self.editor(tela); time.sleep(0.05)
            if not ed or not self.na_coluna(g, ed, 'col_ean'):
                if ed: tecla(ed, VK_ESCAPE)
                raise Parada(f'Depois do "EAN não cadastrado" não consegui abrir a célula EAN/Produto. '
                             f'Digite o código interno {cod} no Procfit e toque em Retomar.')
        enviar(ed, EM_SETSEL, 0, -1); digitar(ed, cod); time.sleep(0.1)
        lido = ler(ed).strip()
        if lido != cod:
            raise Parada(f'Código interno: digitei {cod!r} mas a célula mostra {lido!r}. Confira a linha no Procfit.')
        self.log(f'  Código interno: {cod} conferido.')
        self.tab_e_esperar(tela, g, ed, 'Código interno')
        self.vigiar(p, base, 1.5, f'ao digitar o código interno {cod}')

    # --- Gerar nota (v8.4)
    def digitar_foco(self, tela, valor, nome, exigir_vazio=False):
        """Digita `valor` no campo onde está o cursor da tela e confere. Em grade, abre a célula com o 1º caractere."""
        alvo = foco(tela)
        if not alvo or alvo not in set(filhos(tela)):
            raise Parada(f'{nome}: o cursor do Procfit não está na tela de Geração de Notas.')
        if 'grid' in cls(alvo).lower():
            enviar(alvo, WM_CHAR, ord(valor[0]), 1)
            fim = time.monotonic() + 2.5; ed = None
            while time.monotonic() < fim and not ed:
                ed = self.editor(tela); time.sleep(0.05)
            if not ed: raise Parada(f'{nome}: a célula da grade não abriu para digitação.')
            if ler(ed) != valor[0]:
                tecla(ed, VK_ESCAPE); raise Parada(f'{nome}: a célula já tinha conteúdo ({ler(ed)!r}). Apertei ESC e parei.')
            digitar(ed, valor[1:]); campo = ed
        else:
            atual = ler(alvo).strip()
            if exigir_vazio and atual:
                raise Parada(f'{nome}: o campo já tem {atual!r}. Parei para não sobrescrever.')
            enviar(alvo, EM_SETSEL, 0, -1); digitar(alvo, valor); campo = alvo
        time.sleep(0.1)
        lido = ler(campo).strip()
        if lido != valor:
            raise Parada(f'{nome}: digitei {valor!r} mas o campo mostra {lido!r}.')
        self.log(f'  {nome}: {valor} conferido ({cls(campo)}).')
        return campo

    def esperar_livre(self, h, onde):
        """v8.36: espera o Procfit terminar o que está fazendo (voltar a responder mensagens) antes de seguir.
        Na Geração de Notas, cada romaneio informado faz o Procfit carregar os itens por alguns segundos, e esse
        tempo cresce com a nota; antes o conector desistia em 1,5 s e parava achando que ele tinha travado."""
        limite = float(self.cfg.get('nota_espera_romaneio_s', 120))
        t0 = time.monotonic(); r = PTR()
        while not u.SendMessageTimeoutW(h, 0, 0, 0, 0, 1000, ctypes.byref(r)):   # WM_NULL
            if time.monotonic() - t0 > limite:
                raise Travado(f'O Procfit ficou mais de {limite:.0f} s sem responder {onde}. Confira se ele está travado.')
            time.sleep(0.3)
        espera = time.monotonic() - t0
        if espera > 3: self.log(f'  Procfit ocupado {espera:.0f} s {onde}; continuei quando ele terminou.')

    def tabs(self, tela, p, base, n, onde):
        for i in range(1, n + 1):
            alvo = foco(tela)
            if not alvo: raise Parada(f'Perdi o cursor do Procfit no TAB {i} de {n} {onde}.')
            tecla(alvo, VK_TAB); time.sleep(0.35)
            self.vigiar(p, base, 0.3, f'no TAB {i} de {n} {onde}')
        self.log(f'  {n} TAB(s) {onde}; cursor em {cls(foco(tela)) or "?"}.')

    def nota(self, romaneios):
        self.garantir_telas()                                   # v8.13: abre as que faltarem
        tela = self.achar_tela(self.cfg['nota_tela'], 'Geracao de Notas do Faturamento do Deposito')
        para_frente(tela); ativar_mdi(tela)
        self.fechar_mensagens(pid(tela))                       # v8.15: mensagem que ficou do "Tentar de novo"
        # v8.17: nota aberta à mão (ou pela metade de um "Tentar de novo"): X (Cancelar) antes do Ctrl+I.
        aberta = self.dados_nota(tela).get('deposito_faturamento')
        if aberta:
            self.descartar_aberto('nota', f'a nota do Depósito Faturamento {aberta}')
            tela = self.achar_tela(self.cfg['nota_tela'], 'Geracao de Notas do Faturamento do Deposito')
            para_frente(tela); ativar_mdi(tela)
        p = pid(tela); base = self.dialogos(p)
        self.log(f'Gerar nota: tela "{titulo(tela)}" ativa; {len(romaneios)} romaneio(s).')
        passo_txt = 0
        for passo in self.cfg['nota_sequencia']:
            s = str(passo).strip(); m = re.fullmatch(r'(?i)tab(?:\*(\d+))?', s)
            if s.lower() == 'ctrl+i' or re.fullmatch(r'(?i)ctrl\+[a-z]', s):
                atalho_ctrl(s[-1]); time.sleep(0.8)
                self.esperar_aguarde(p); self.vigiar(p, base, 1.0, f'ao apertar {s.upper()}')
                self.log(f'  {s.upper()} apertado; cursor em {cls(foco(tela)) or "?"}.')
            elif m:
                self.tabs(tela, p, base, int(m.group(1) or 1), f'(depois do passo {passo_txt or s})')
            elif s.lower() == 'enter':
                tecla(foco(tela) or tela, VK_RETURN); time.sleep(0.5); self.vigiar(p, base, 1.0, 'ao apertar ENTER')
            else:
                passo_txt += 1
                self.digitar_foco(tela, s, f'Campo {passo_txt} ({s})')
        for n, rom in enumerate(romaneios, 1):
            rom = re.sub(r'\D', '', str(rom))
            self.esperar_livre(tela, f'antes do romaneio {n} de {len(romaneios)}')
            campo = self.digitar_foco(tela, rom, f'Romaneio {n} de {len(romaneios)}', exigir_vazio=True)
            tecla(campo, VK_RETURN); time.sleep(0.6)
            self.esperar_livre(tela, f'ao carregar o romaneio {rom}')   # v8.36: Procfit demora mais a cada romaneio
            self.esperar_aguarde(p)
            self.vigiar(p, base, 1.5, f'ao informar o romaneio {rom}')
        self.log(f'Gerar nota: {len(romaneios)} romaneio(s) digitado(s).')
        dados = self.dados_nota(tela)
        if self.cfg.get('nota_gravar', True):
            self.gravar_nota(tela, p, base); dados['gravada'] = True
        else:
            self.log('Gerar nota: "nota_gravar" desligado; a finalização é manual.')
        return dados

    def gravar_nota(self, tela, p, base):
        """v8.16: marca "Processar S/N" (caixa CHK10_PROCESSAR, só aceita o mouse: usa BM_CLICK) e grava com Ctrl+G.
        Qualquer janela do Procfit depois do Ctrl+G para o conector (o texto vai para o site); nada é respondido sozinho."""
        caixa = lambda nome: next((h for h in filhos(tela) if cls(h) == 'TDBCheckBox' and titulo(h) == nome), None)
        chk = caixa('CHK10_PROCESSAR')
        if not chk: raise Parada('Não achei a caixa "Processar S/N" na Geração de Notas. Marque-a e grave (Ctrl+G) à mão.')
        para_frente(tela); ativar_mdi(tela)
        if enviar(chk, BM_GETCHECK) != 1:
            enviar(chk, BM_CLICK); time.sleep(0.6); self.vigiar(p, base, 0.8, 'ao marcar Processar S/N')
        if enviar(chk, BM_GETCHECK) != 1:
            raise Parada('A caixa "Processar S/N" não ficou marcada. Marque-a e grave (Ctrl+G) à mão.')
        nfe = caixa('CHK10_EMITIR_NFE')
        self.log(f'  Processar S/N marcado (Emitir NFe: {"sim" if nfe and enviar(nfe, BM_GETCHECK) == 1 else "não"}).')
        situacao = next((h for h in filhos(tela) if cls(h) == 'TDBEdit' and visivel(h) and (ler(h) or '').strip() == 'PENDENTE'), None)
        antes = (ler(situacao) or '').strip() if situacao else '?'
        atalho_ctrl('g'); time.sleep(1.0)
        self.esperar_aguarde(p, 600)                            # gerar a nota pode demorar
        self.vigiar(p, base, 3.0, 'ao gravar a nota (Ctrl+G) — confira no Procfit se ela foi gravada antes de "Tentar de novo"')
        depois = (ler(situacao) or '').strip() if situacao and u.IsWindow(situacao) else '?'
        self.log(f'  Ctrl+G: nota gravada (situação {antes} → {depois}).')

    def dados_nota(self, tela):
        """v8.16: lê no cabeçalho da Geração de Notas o "Depósito Faturamento" e a "Empresa Destino" (código e nome),
        para o site montar o formulário de Retirada de Loja. Os rótulos não são janelas: a coluna de códigos
        (TDBEdit mais à esquerda) segue a ordem fixa da tela: 0 Depósito Faturamento, 1 Data, 2 Usuário,
        3 Empresa Origem, 4 Espécie, 5 Série, 6 Mapa, 7 Filial, 8 Empresa Destino. Só lê, não clica."""
        try:
            eds = [(rect(h), h) for h in filhos(tela) if cls(h) == 'TDBEdit' and visivel(h)]
            if not eds: return {}
            x0 = min(r[0] for r, _ in eds)
            col = sorted((r, h) for r, h in eds if r[0] == x0)
            if len(col) < 9: self.log(f'  Cabeçalho da nota: só {len(col)} campo(s) na coluna; não li o Depósito.'); return {}
            texto = lambda h: (ler(h) or '').strip()
            dep, (rd, hd) = texto(col[0][1]), col[8]
            dest = texto(hd)
            nome = next((texto(h) for r, h in eds if r[1] == rd[1] and r[0] > rd[0]), '')
            out = {}
            if re.fullmatch(r'\d{3,15}', dep): out['deposito_faturamento'] = dep
            if re.fullmatch(r'\d{1,10}', dest): out['destino'] = dest; out['destino_nome'] = nome[:120]
            self.log(f'  Depósito Faturamento: {dep or "?"} · Empresa Destino: {dest or "?"} {nome}'.rstrip())
            return out
        except Parada as e:
            self.log(f'  Não consegui ler o Depósito/Destino da nota: {e}'); return {}

    def descartar_aberto(self, alvo, oque):
        """v8.17: antes de uma conferência nova ou de uma nota nova, aperta o X (Cancelar) para descartar o que foi
        aberto à mão no Procfit (responde Sim na confirmação "Os dados pendentes serão perdidos"). Se o Procfit
        responder com uma mensagem simples (botão Sair), fecha e segue; pergunta diferente para o conector."""
        self.log(f'  Há {oque} aberto(a) na tela: apertando o X (Cancelar) antes de começar.')
        try:
            self.cancelar(alvo)
        except Travado:
            raise
        except Parada as e:
            p = pid(self.menus()[0]) if self.menus() else 0
            if not p or not self.fechar_mensagens(p) or any('aguarde' not in titulo(d).lower() for d in self.dialogos(p)):
                raise Parada(f'Ao descartar {oque} com o X: {e}') from None
            self.log(f'  Mensagem do Procfit depois do X fechada (Sair): {e}')
        self.linha_pronta = False; time.sleep(0.5)

    def cancelar(self, alvo):
        """v8.9: cancelado no site → aperta o X (Cancelar) da barra da tela da conferência ou da Geração de Notas.
        Se o Procfit perguntar algo depois do X, para e deixa a resposta para a pessoa no PC."""
        try:
            if alvo == 'nota': tela = self.achar_tela(self.cfg['nota_tela'], 'Geracao de Notas do Faturamento do Deposito')
            else: tela = self.achar_tela(TELA, 'Conferencia de Rom. Transf (Checkout)')
        except TelaFechada:
            # v8.13: tela fechada (ou Procfit fechado) = não há nada em andamento para cancelar.
            self.log('  A tela não está aberta no Procfit: não há nada para cancelar (X não apertado).')
            self.linha_pronta = False
            return 'A tela não estava aberta no Procfit; nada para cancelar.'
        para_frente(tela); ativar_mdi(tela)
        p = pid(tela)
        self.fechar_consulta(p)                               # v8.18: Consulta (lupa) aberta impede o X
        # v8.12: apertar o X com uma janela do Procfit já aberta dá "Cannot make a visible window modal".
        # Antes do X: fecha esse erro (causado pelo X anterior) e, se a confirmação do cancelamento
        # de um X anterior ainda está aberta, responde Sim nela em vez de apertar o X de novo.
        for d in self.dialogos(p):
            if cls(d) == 'TFErro' and 'visible window modal' in self.texto_dialogo(d).lower():
                self.log('  Fechando o erro "Cannot make a visible window modal" do Procfit (Sair).')
                self.apertar(d, 'sair')
        pendente = [d for d in self.dialogos(p) if cls(d) == 'TFConfirme' and self.botao(d, 'sim')]
        if pendente:
            self.log('  A confirmação do cancelamento já estava aberta: respondendo "Sim" (sem apertar o X de novo).')
            self.apertar(pendente[0], 'sim'); self.esperar_aguarde(p)
            self.linha_pronta = False
            return
        self.fechar_mensagens(p)                              # v8.15: erro que ficou aberto (botão Sair)
        outras = [d for d in self.dialogos(p) if 'aguarde' not in titulo(d).lower()]
        if outras:
            txt = '; '.join(f'{self.texto_dialogo(d) or "(sem texto legível)"} [{cls(d)}]' for d in outras)
            raise Parada(f'Há uma janela aberta no Procfit ({txt}); não apertei o X. Feche-a no PC e cancele de novo.')
        base = self.dialogos(p)
        if alvo != 'nota':
            ed = self.editor(tela)
            if ed: tecla(ed, VK_ESCAPE); time.sleep(0.3)      # sai da célula em edição antes do X
        clicar(tela, *self.ponto(tela, 'botao_cancelar')); time.sleep(0.5)
        self.esperar_aguarde(p)
        self.confirmar_cancelamento(p, base)
        self.vigiar(p, base, 1.5, 'ao apertar o X (Cancelar)')
        self.linha_pronta = False
        self.log(f'  X (Cancelar) apertado na tela "{titulo(tela)}".')

    def confirmar_cancelamento(self, p, base, espera=3.0):
        """v8.11: depois do X o Procfit pergunta "Confirme o Cancelamento da Operação / Os Dados Pendentes
        Serão Perdidos..." (janela TFConfirme, botões Não/Sim). O cancelamento já foi pedido no site: aperta Sim."""
        fim = time.monotonic() + espera
        while time.monotonic() < fim:
            for d in self.dialogos(p) - base:
                if cls(d) != 'TFConfirme' or not self.botao(d, 'sim'): continue
                self.log('  Procfit pediu confirmação do cancelamento: apertando "Sim".')
                self.apertar(d, 'sim'); self.esperar_aguarde(p)
                return True
            time.sleep(0.1)
        return False

    def botao(self, d, nome):
        b = [c for c in filhos(d) if visivel(c) and titulo(c).replace('&', '').strip().lower() == nome]
        return b[0] if b else None

    def apertar(self, d, nome):
        """Aperta o botão `nome` (Sim, Sair…) da janela `d` e espera ela fechar."""
        b = self.botao(d, nome)
        if not b: raise Parada(f'Não achei o botão "{nome}" na janela "{titulo(d)}" do Procfit. Responda no PC.')
        r = rect(b); clicar(d, (r[0] + r[2]) // 2, (r[1] + r[3]) // 2)
        for tentativa in range(2):
            ate = time.monotonic() + 3
            while time.monotonic() < ate and visivel(d): time.sleep(0.1)
            if not visivel(d): return
            if tentativa == 0: u.PostMessageW(b, BM_CLICK, 0, 0)
        raise Parada(f'Não consegui apertar "{nome}" na janela "{titulo(d)}" do Procfit. Responda no PC.')

    def esc(self, tela):
        # v8.40: ESC na aba que já está aberta (F1 depois de um código L, por exemplo); não volta para a F2.
        f1 = self.aba(tela, 'F1')
        g = self.grade(tela, 'F1' if f1 and visivel(f1) else 'F2'); ed = self.editor(tela)
        if ed: tecla(ed, VK_ESCAPE); time.sleep(0.3)
        tecla(g, VK_ESCAPE); time.sleep(0.4)
        self.linha_pronta = False

    def gravada(self, tela):
        cp = self.campos(tela)
        return 'pendente' in cp and ler(cp['pendente']).strip().upper() == 'S'

    def gravar(self, tela, edicao=False):
        """Botão ✓ (Ctrl+G). Gravado = "Pendente Transação Romaneio" passa de N para S.
        Devolve False se a conferência já estava gravada (Retomar depois de um erro na gravação).
        v8.18 (edicao=True): correção de Diverg. — a conferência já tinha Pendente = S antes; aperta o ✓ do mesmo jeito
        e confere só que o Procfit não mostrou mensagem e o Pendente continua S."""
        if edicao:
            p = pid(tela); base = self.dialogos(p)
            clicar(tela, *self.ponto(tela, 'botao_gravar')); time.sleep(0.5)
            self.esperar_aguarde(p)
            self.vigiar(p, base, 2.5, 'ao gravar a correção (✓ / Ctrl+G)')
            # Romaneio com Diverg. pode continuar com Pendente = N no Procfit: não serve para confirmar aqui.
            self.log(f'  Correção gravada (✓ / Ctrl+G); Pendente Transação Romaneio = {"S" if self.gravada(tela) else "N"}.')
            return True
        if self.gravada(tela):
            self.log('  A conferência já está gravada no Procfit (Pendente = S): não gravo de novo.')
            return False
        p = pid(tela); base = self.dialogos(p)
        clicar(tela, *self.ponto(tela, 'botao_gravar')); time.sleep(0.5)
        self.esperar_aguarde(p)
        self.vigiar(p, base, 2.0, 'ao gravar (✓ / Ctrl+G)')
        fim = time.monotonic() + 8
        while time.monotonic() < fim and not self.gravada(tela): time.sleep(0.3)
        if not self.gravada(tela):
            raise Parada('Apertei o ✓ (Ctrl+G), mas o Procfit não confirmou a gravação '
                         '(Pendente Transação Romaneio continua N). Confira no PC.')
        self.log('  Gravação confirmada (Pendente Transação Romaneio = S).')
        return True


# ------------------------------------------------------------------ v9.10: Estoque
# Login do Estoque guardado criptografado pelo Windows (DPAPI): só esta conta do Windows, neste PC, consegue abrir.
ARQ_LOGIN_ESTOQUE = PASTA / 'estoque_login.dat'
ARQ_ESTOQUE_ESTADO = PASTA / 'estoque_estado.json'      # última leitura (para não repetir no mesmo dia)
PEDIDO_SITE = 'pedido do site (Atualizar saldo agora)'   # v9.12
ARQ_ESTOQUE_ENVIADO = PASTA / 'estoque_enviado.json'    # último saldo mandado ao site, por produto

class _BLOB(ctypes.Structure):
    _fields_ = [('n', wt.DWORD), ('p', ctypes.POINTER(ctypes.c_char))]

_crypt = ctypes.WinDLL('crypt32')
_crypt.CryptProtectData.argtypes = [ctypes.POINTER(_BLOB), wt.LPCWSTR, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, wt.DWORD, ctypes.POINTER(_BLOB)]
_crypt.CryptUnprotectData.argtypes = [ctypes.POINTER(_BLOB), ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, wt.DWORD, ctypes.POINTER(_BLOB)]
k.LocalFree.argtypes = [ctypes.c_void_p]

def _dpapi(dados, proteger):
    buf = ctypes.create_string_buffer(dados, len(dados))
    entrada = _BLOB(len(dados), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))); saida = _BLOB()
    ok = (_crypt.CryptProtectData(ctypes.byref(entrada), 'Conector Procfit - Estoque', None, None, None, 1, ctypes.byref(saida))
          if proteger else _crypt.CryptUnprotectData(ctypes.byref(entrada), None, None, None, None, 1, ctypes.byref(saida)))
    if not ok: raise Parada(f'O Windows não conseguiu {"proteger" if proteger else "abrir"} o login do Estoque (erro {ctypes.get_last_error()}).')
    try: return ctypes.string_at(saida.p, saida.n)
    finally: k.LocalFree(saida.p)

def salvar_login_estoque(usuario, senha):
    ARQ_LOGIN_ESTOQUE.write_bytes(_dpapi(json.dumps({'usuario': usuario, 'senha': senha}).encode('utf-8'), True))

def ler_login_estoque():
    """(usuário, senha) ou None se não foi configurado."""
    if not ARQ_LOGIN_ESTOQUE.exists(): return None
    d = json.loads(_dpapi(ARQ_LOGIN_ESTOQUE.read_bytes(), False).decode('utf-8'))
    return (d.get('usuario') or '', d.get('senha') or '') if d.get('usuario') else None

def _sem_acento(s):
    import unicodedata
    return ''.join(c for c in unicodedata.normalize('NFD', str(s)) if unicodedata.category(c) != 'Mn').upper().strip()

def _num_br(s):
    s = str(s or '').strip().replace('.', '').replace(',', '.')
    try: return float(s)
    except ValueError: return None

def estoque_ler_tsv(texto, cfg, so_codigos=None):
    """Cópia da "Estoque Atual dos Produtos" → {código: {ean, descricao, secao, quantidade}} da loja, sem os
    SubGrupos de fora. Confere o cabeçalho: qualquer coisa diferente para tudo (nada vai ao site).
    v9.13: com so_codigos (Contagem GLP-1) traz só esses códigos e não tira SubGrupo nenhum."""
    linhas = [l for l in texto.replace('\r', '').split('\n') if l.strip()]
    if not linhas: raise Parada('Estoque: a cópia veio vazia.')
    cab = [_sem_acento(c) for c in linhas[0].split('\t')]
    precisa = {'EMPRESA', 'C.ESTOQUE', 'PRODUTO', 'DESCRICAO', 'EAN', 'SECAO', 'SUBGRUPO', 'SALDO'}
    if not precisa <= set(cab):
        raise Parada(f'Estoque: a consulta não trouxe as colunas esperadas (faltou {", ".join(sorted(precisa - set(cab)))}). Nada foi enviado.')
    i = {n: cab.index(n) for n in precisa}                      # index = a 1ª coluna com esse nome
    loja = str(cfg.get('estoque_loja', '151')); fora = {_sem_acento(s) for s in cfg.get('estoque_subgrupos_fora', [])}
    out = {}; outra_loja = 0
    for l in linhas[1:]:
        c = l.split('\t')
        if len(c) < len(cab) - 3: continue
        cod = re.sub(r'\D', '', c[i['PRODUTO']])
        if so_codigos is not None and cod not in so_codigos: continue
        if c[i['EMPRESA']].strip() != loja or c[i['C.ESTOQUE']].strip() != loja:
            outra_loja += 1; continue
        if so_codigos is None and _sem_acento(c[i['SUBGRUPO']]) in fora: continue
        qtd = _num_br(c[i['SALDO']])
        if not cod or qtd is None: continue
        out[cod] = {'codigo_interno': cod, 'ean': c[i['EAN']].strip(), 'descricao': c[i['DESCRICAO']].strip(),
                    'secao': c[i['SECAO']].strip(), 'quantidade': max(qtd, 0)}  # negativo vai como 0
    if outra_loja: raise Parada(f'Estoque: a consulta trouxe {outra_loja} linha(s) de outra loja. Nada foi enviado.')
    return out

def estoque_diferencas(atual, enviado):
    """O que mandar: saldo diferente do último enviado; produto que tinha saldo e sumiu/zerou vai como 0.
    Produto novo com saldo 0 não vai (o site não precisa dele)."""
    mudou = [x for cod, x in atual.items()
             if (cod in enviado and enviado[cod] != x['quantidade']) or (cod not in enviado and x['quantidade'] > 0)]
    sumiu = [{'codigo_interno': cod, 'ean': '', 'descricao': '', 'secao': '', 'quantidade': 0}
             for cod, q in enviado.items() if cod not in atual and q > 0]
    return mudou + sumiu

def estoque_faixas(codigos, gap=10):
    """v9.13: agrupa os códigos da Contagem GLP-1 em faixas (Produto Inicial, Produto Final). Junta os que estão a
    até 'gap' de distância (71039,71040 → 71039-71040; 92780,92783 → 92780-92783); código sozinho vira ele e ele mesmo
    (92843 → 92843-92843)."""
    nums = sorted({int(re.sub(r'\D', '', str(c))) for c in codigos if re.sub(r'\D', '', str(c))})
    faixas = []
    for n in nums:
        if faixas and n - faixas[-1][1] <= gap: faixas[-1][1] = n
        else: faixas.append([n, n])
    return [(a, b) for a, b in faixas]

def estoque_vencido(agora, ultima_ok, horarios, de_hora_em_hora):
    """Motivo da leitura automática, ou None. A 1ª do dia vale uma vez só (PC reiniciado não repete);
    cada horário vale se não houve leitura desde ele."""
    if not ultima_ok or ultima_ok.date() != agora.date(): return 'primeira leitura do dia'
    for h in horarios:
        hh, mm = (int(x) for x in str(h).split(':'))
        marco = agora.replace(hour=hh, minute=mm, second=0, microsecond=0)
        if agora >= marco and ultima_ok < marco: return f'horário das {h}'
    if de_hora_em_hora and (agora - ultima_ok).total_seconds() >= 3600: return 'de hora em hora'
    return None


class EstoqueCancelado(Parada):
    """v9.11: a pessoa cancelou a leitura do Estoque (menu Estoque → Cancelar)."""


class ProcfitEstoque(Procfit):
    """v9.10: o Procfit do Estoque. Área oculta própria, login próprio (DPAPI) e SÓ a consulta
    "Estoque Atual dos Produtos": preencher os parâmetros, seta verde, seta azul. Qualquer outra tela é recusada."""
    def __init__(self, cfg, log):
        super().__init__(cfg, log, self._login_guardado, None)
        self.area = cfg.get('area_estoque') or 'ConectorEstoque'
        self.parar_evt = None                          # v9.11: Event do "Cancelar a leitura"

    def checar(self):
        if self.parar_evt is not None and self.parar_evt.is_set():
            raise EstoqueCancelado('Leitura do estoque cancelada.')

    def _login_guardado(self, usuario_atual, mensagem):
        if mensagem:                                   # não insiste: senha errada várias vezes pode bloquear o usuário
            raise Parada(f'O Procfit recusou o login do Estoque ({mensagem}). Confira em Configurações → Login do Estoque.')
        d = ler_login_estoque()
        if not d: raise Parada('Login do Estoque não configurado (Configurações → Login do Estoque…).')
        return d

    def _proibido(self, *a, **k):
        raise Parada('Bloqueado: o Procfit do Estoque só abre a consulta de estoque.')
    abrir_pelas_funcoes = garantir_telas = garantir_tela = tela = nota = _proibido

    @staticmethod
    def _eh_estoque(h):
        """A tela "Estoque Atual dos Produtos" (o título da janela é só "Consultas"): 9 campos nos Parâmetros."""
        return cls(h) == 'TFExecute_Cons' and sum(1 for c in filhos(h) if cls(c) == 'TEdit') == 9

    def tela_estoque(self):
        achadas = [h for h in janelas_mdi() if self._eh_estoque(h)]
        if achadas: return achadas[0]
        self.preparar_procfit()
        achadas = [h for h in janelas_mdi() if self._eh_estoque(h)]
        if achadas: return achadas[0]
        busca = self.cfg['estoque_busca']
        cons = self.consultas(); ativar_mdi(cons); time.sleep(0.5)
        p = pid(cons); base = self.dialogos(p); antes = set(janelas_mdi())
        r = rect(cons); dx, dy = self.cfg['funcoes_expandir']
        clicar(cons, r[0] + dx, r[1] + dy); time.sleep(1.2); self.esperar_aguarde(p)
        self.esperar_livre(cons, 'expandindo a aba Consultas')
        arv = [h for h in filhos(cons) if cls(h) == 'TdxDBTreeList' and visivel(h)]
        if len(arv) != 1: raise Parada('Não achei a árvore da aba Consultas do Procfit do Estoque.')
        arv = arv[0]; ra = rect(arv)
        clicar(cons, ra[0] + 60, ra[1] + 10); time.sleep(0.4)
        for _ in range(len(busca) + 10): tecla(arv, VK_BACK); time.sleep(0.02)
        time.sleep(0.3); digitar_fila(arv, busca); time.sleep(0.6)
        self.esperar_livre(arv, 'digitando na aba Consultas')
        tecla(arv, VK_RETURN)
        fim = time.monotonic() + 60
        while time.monotonic() < fim:
            self.checar()
            if self.aguarde(p): self.esperar_aguarde(p)
            novas = [h for h in janelas_mdi() if h not in antes]
            if any(self._eh_estoque(h) for h in novas) or self.dialogos(p) - base: break
            time.sleep(0.5)
        time.sleep(1.0); self.esperar_aguarde(p)
        self.vigiar(p, base, 1.0, 'ao abrir a consulta de estoque')
        novas = [h for h in janelas_mdi() if h not in antes]
        achadas = [h for h in novas if self._eh_estoque(h)]
        if achadas:
            self.log('  Estoque: consulta "Estoque Atual dos Produtos" aberta.'); return achadas[0]
        for h in novas:                                 # abriu outra coisa: fecha e para
            if cls(h) == 'TFExecute_Cons': u.PostMessageW(h, 0x10, 0, 0)
        raise Parada(f'Estoque: digitei "{busca}" na aba Consultas, mas não abriu a "Estoque Atual dos Produtos".')

    def ler_estoque(self):
        """Preenche os Parâmetros, seta verde, seta azul. Devolve o texto copiado."""
        self.checar()
        t = self.tela_estoque(); ativar_mdi(t); time.sleep(0.4)
        self.checar()
        p = pid(t); base = self.dialogos(p)
        aba = next((h for h in filhos(t) if cls(h) == 'TRzTabSheet' and titulo(h).startswith('Par')), None)
        if not aba: raise Parada('Estoque: não achei a aba Parâmetros.')
        if not visivel(aba):                            # resultado anterior na frente: volta para Parâmetros
            ra = rect(aba); clicar(t, ra[0] + 30, ra[1] - 12); time.sleep(0.8)
            if not visivel(aba): raise Parada('Estoque: não consegui voltar para a aba Parâmetros.')
        eds = sorted([h for h in filhos(aba) if cls(h) == 'TEdit'], key=lambda h: rect(h)[1])
        if len(eds) != 9: raise Parada(f'Estoque: a aba Parâmetros mudou (esperava 9 campos, achei {len(eds)}).')
        loja = str(self.cfg['estoque_loja'])
        valores = [loja, loja, loja, str(self.cfg['estoque_produto_ini']), str(self.cfg['estoque_produto_fim']), '', '', '', '']
        for h, v in zip(eds, valores):
            b = ctypes.create_unicode_buffer(v); enviar(h, WM_SETTEXT, 0, ctypes.cast(b, ctypes.c_void_p).value); time.sleep(0.1)
            if ler(h).strip() != v: raise Parada(f'Estoque: escrevi {v!r} num campo dos Parâmetros, mas ele mostra {ler(h)!r}.')
        self.log(f'  Estoque: Empresa/Centros {loja}, produtos {valores[3]} a {valores[4]}; seta verde.')
        t0 = time.monotonic()
        clicar(t, *self.cfg['cons_executar']); time.sleep(2)
        fim = time.monotonic() + float(self.cfg.get('estoque_espera_s', 600)); grade = None
        while time.monotonic() < fim:
            self.checar()
            if self.aguarde(p): self.esperar_aguarde(p, 900)
            try: enviar(t, 0, 0, 0, 1000)               # WM_NULL: ainda consultando?
            except Travado: time.sleep(0.5); continue
            grade = next((h for h in filhos(t) if cls(h) == 'TdxDBGrid' and visivel(h)), None)
            if grade or self.dialogos(p) - base: break
            time.sleep(0.5)
        self.vigiar(p, base, 1.0, 'na consulta de estoque')
        if not grade: raise Parada('Estoque: a consulta não mostrou o resultado a tempo.')
        self.log(f'  Estoque: consulta pronta em {time.monotonic() - t0:.0f} s; copiando (seta azul).')
        time.sleep(1.0)
        return self.copiar_texto(t, 'Estoque Atual dos Produtos', self.cfg.get('estoque_copiar_espera_s', 180))

    def ler_estoque_faixas(self, faixas):
        """v9.13 (Contagem GLP-1): lê só as faixas de código pedidas. Abre a consulta uma vez e, para cada faixa, põe o
        Produto Inicial e o Final, seta verde e seta azul. Junta tudo num texto só (cabeçalho + linhas)."""
        self.checar()
        t = self.tela_estoque(); ativar_mdi(t); time.sleep(0.4)
        p = pid(t); loja = str(self.cfg['estoque_loja'])
        cab = None; linhas = []
        for ini, fim in faixas:
            self.checar()
            aba = next((h for h in filhos(t) if cls(h) == 'TRzTabSheet' and titulo(h).startswith('Par')), None)
            if not aba: raise Parada('Estoque: não achei a aba Parâmetros.')
            if not visivel(aba):                        # resultado anterior na frente: volta para Parâmetros
                ra = rect(aba); clicar(t, ra[0] + 30, ra[1] - 12); time.sleep(0.8)
                if not visivel(aba): raise Parada('Estoque: não consegui voltar para a aba Parâmetros.')
            eds = sorted([h for h in filhos(aba) if cls(h) == 'TEdit'], key=lambda h: rect(h)[1])
            if len(eds) != 9: raise Parada(f'Estoque: a aba Parâmetros mudou (esperava 9 campos, achei {len(eds)}).')
            valores = [loja, loja, loja, str(ini), str(fim), '', '', '', '']
            for h, v in zip(eds, valores):
                b = ctypes.create_unicode_buffer(v); enviar(h, WM_SETTEXT, 0, ctypes.cast(b, ctypes.c_void_p).value); time.sleep(0.08)
                if ler(h).strip() != v: raise Parada(f'Estoque: escrevi {v!r} num campo, mas ele mostra {ler(h)!r}.')
            self.log(f'  Estoque (Contagem): produtos {ini} a {fim}; seta verde.')
            base = self.dialogos(p); t0 = time.monotonic()
            clicar(t, *self.cfg['cons_executar']); time.sleep(1.2)
            fim_t = time.monotonic() + float(self.cfg.get('estoque_espera_s', 600)); grade = None
            while time.monotonic() < fim_t:
                self.checar()
                if self.aguarde(p): self.esperar_aguarde(p, 900)
                try: enviar(t, 0, 0, 0, 1000)
                except Travado: time.sleep(0.5); continue
                grade = next((h for h in filhos(t) if cls(h) == 'TdxDBGrid' and visivel(h)), None)
                if grade or self.dialogos(p) - base: break
                time.sleep(0.4)
            self.vigiar(p, base, 1.0, 'na consulta de estoque (faixa)')
            if not grade: raise Parada(f'Estoque: a faixa {ini}-{fim} não mostrou resultado a tempo.')
            time.sleep(0.6)
            texto = self.copiar_texto(t, 'Estoque Atual dos Produtos', self.cfg.get('estoque_copiar_espera_s', 180))
            ls = [l for l in texto.replace('\r', '').split('\n') if l.strip()]
            if ls:
                if cab is None: cab = ls[0]
                linhas += ls[1:]
        if cab is None: raise Parada('Estoque: nenhuma faixa trouxe resultado.')
        return cab + '\n' + '\n'.join(linhas)


def janelas_mdi():
    out = []
    @EnumProc
    def f(h, _):
        if cls(u.GetParent(h)) == 'MDIClient' and visivel(h): out.append(int(h))
        return True
    for t in janelas_topo():
        if cls(t) == 'TFMenu': u.EnumChildWindows(t, f, 0)
    return out



# ------------------------------------------------------------------ bandeja do Windows (v8.5)
# Ícone nos "ícones ocultos" da barra de tarefas, feito só com a API do Windows (nada para instalar).
LRESULT = ctypes.c_ssize_t
WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)

class WNDCLASSW(ctypes.Structure):
    _fields_ = [('style', wt.UINT), ('lpfnWndProc', WNDPROC), ('cbClsExtra', ctypes.c_int), ('cbWndExtra', ctypes.c_int),
                ('hInstance', wt.HINSTANCE), ('hIcon', wt.HICON), ('hCursor', wt.HANDLE), ('hbrBackground', wt.HBRUSH),
                ('lpszMenuName', wt.LPCWSTR), ('lpszClassName', wt.LPCWSTR)]

class NOTIFYICONDATAW(ctypes.Structure):
    _fields_ = [('cbSize', wt.DWORD), ('hWnd', wt.HWND), ('uID', wt.UINT), ('uFlags', wt.UINT), ('uCallbackMessage', wt.UINT),
                ('hIcon', wt.HICON), ('szTip', wt.WCHAR * 128), ('dwState', wt.DWORD), ('dwStateMask', wt.DWORD),
                ('szInfo', wt.WCHAR * 256), ('uVersion', wt.UINT), ('szInfoTitle', wt.WCHAR * 64), ('dwInfoFlags', wt.DWORD),
                ('guidItem', ctypes.c_byte * 16), ('hBalloonIcon', wt.HICON)]

shell32 = ctypes.WinDLL('shell32', use_last_error=True)
shell32.Shell_NotifyIconW.argtypes = [wt.DWORD, ctypes.POINTER(NOTIFYICONDATAW)]
u.DefWindowProcW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]; u.DefWindowProcW.restype = LRESULT
u.RegisterClassW.argtypes = [ctypes.POINTER(WNDCLASSW)]
u.CreateWindowExW.argtypes = [wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                              wt.HWND, wt.HMENU, wt.HINSTANCE, wt.LPVOID]
u.CreateWindowExW.restype = wt.HWND
u.LoadImageW.argtypes = [wt.HINSTANCE, wt.LPCWSTR, wt.UINT, ctypes.c_int, ctypes.c_int, wt.UINT]; u.LoadImageW.restype = wt.HANDLE
u.LoadIconW.argtypes = [wt.HINSTANCE, wt.LPVOID]; u.LoadIconW.restype = wt.HICON
u.CreatePopupMenu.restype = wt.HMENU
u.AppendMenuW.argtypes = [wt.HMENU, wt.UINT, ctypes.c_size_t, wt.LPCWSTR]
u.TrackPopupMenu.argtypes = [wt.HMENU, wt.UINT, ctypes.c_int, ctypes.c_int, ctypes.c_int, wt.HWND, wt.LPVOID]
u.DestroyMenu.argtypes = [wt.HMENU]; u.GetCursorPos.argtypes = [ctypes.POINTER(wt.POINT)]
u.RegisterWindowMessageW.argtypes = [wt.LPCWSTR]; u.RegisterWindowMessageW.restype = wt.UINT
u.FindWindowW.argtypes = [wt.LPCWSTR, wt.LPCWSTR]; u.FindWindowW.restype = wt.HWND
u.GetMessageW.argtypes = [ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT]
u.TranslateMessage.argtypes = [ctypes.POINTER(wt.MSG)]; u.DispatchMessageW.argtypes = [ctypes.POINTER(wt.MSG)]
u.PostQuitMessage.argtypes = [ctypes.c_int]; u.DestroyWindow.argtypes = [wt.HWND]
k.GetModuleHandleW.argtypes = [wt.LPCWSTR]; k.GetModuleHandleW.restype = wt.HMODULE
k.CreateMutexW.argtypes = [wt.LPVOID, wt.BOOL, wt.LPCWSTR]; k.CreateMutexW.restype = wt.HANDLE

CLASSE_BANDEJA = 'ConectorProcfitRomaneioBandeja'
WM_BANDEJA, WM_MOSTRAR = 0x8001, 0x8002            # WM_APP + 1 / + 2
ICONE = PASTA / 'conector.ico'

def criar_icone():
    """Gera conector.ico (quadrado verde-água com "R") na 1ª vez. Sem Pillow, usa o ícone padrão do Windows."""
    if ICONE.exists(): return True
    try:
        from PIL import Image, ImageDraw, ImageFont
        img = Image.new('RGBA', (64, 64), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
        d.rounded_rectangle((2, 2, 62, 62), radius=14, fill=(24, 185, 173, 255))
        try: fonte = ImageFont.truetype('segoeuib.ttf', 42)
        except OSError: fonte = ImageFont.load_default()
        d.text((32, 33), 'R', fill='white', font=fonte, anchor='mm')
        img.save(ICONE, sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64)])
        return True
    except Exception:
        return False

class Bandeja:
    """Ícone perto do relógio. Clique: abre a janela. Botão direito: Abrir / Sair.
    Roda numa thread própria; fala com o tkinter só pela fila do App."""
    def __init__(self, ao_abrir, ao_sair, ao_atualizar=None, ao_ver=None, ao_painel=None, painel_ligado=None):
        self.ao_abrir, self.ao_sair, self.ao_atualizar, self.ao_ver = ao_abrir, ao_sair, ao_atualizar, ao_ver
        self.ao_painel, self.painel_ligado = ao_painel, painel_ligado      # v9.2: liga/desliga a janelinha dos bipes
        self.hwnd = None; self.dados = None; self.dica_atual = 'Conector Procfit'
        self._proc = WNDPROC(self._wndproc)                 # referência guardada (senão o Python apaga)
        self.msg_barra = u.RegisterWindowMessageW('TaskbarCreated')   # Explorer reiniciou: pôr o ícone de novo
        pronto = threading.Event()
        threading.Thread(target=self._laco, args=(pronto,), daemon=True).start()
        pronto.wait(3)

    def _laco(self, pronto):
        inst = k.GetModuleHandleW(None)
        wc = WNDCLASSW(); wc.lpfnWndProc = self._proc; wc.hInstance = inst; wc.lpszClassName = CLASSE_BANDEJA
        u.RegisterClassW(ctypes.byref(wc))
        self.hwnd = u.CreateWindowExW(0, CLASSE_BANDEJA, 'Conector Procfit', 0, 0, 0, 0, 0, None, None, inst, None)
        hicon = u.LoadImageW(None, str(ICONE), 1, 0, 0, 0x10 | 0x40) if ICONE.exists() else None   # LR_LOADFROMFILE|LR_DEFAULTSIZE
        n = NOTIFYICONDATAW(); n.cbSize = ctypes.sizeof(NOTIFYICONDATAW); n.hWnd = self.hwnd; n.uID = 1
        n.uFlags = 1 | 2 | 4; n.uCallbackMessage = WM_BANDEJA            # NIF_MESSAGE | NIF_ICON | NIF_TIP
        n.hIcon = hicon or u.LoadIconW(None, ctypes.c_void_p(32512)); n.szTip = self.dica_atual
        self.dados = n; shell32.Shell_NotifyIconW(0, ctypes.byref(n))    # NIM_ADD
        pronto.set()
        msg = wt.MSG()
        while u.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            u.TranslateMessage(ctypes.byref(msg)); u.DispatchMessageW(ctypes.byref(msg))

    def _wndproc(self, h, m, w, l):
        if m == WM_BANDEJA:
            evento = l & 0xFFFF
            if evento in (0x202, 0x203): self.ao_abrir()                   # clique / duplo clique
            elif evento == 0x205: self._menu()                             # botão direito
            return 0
        if m == WM_MOSTRAR: self.ao_abrir(); return 0
        if m == self.msg_barra and self.dados: shell32.Shell_NotifyIconW(0, ctypes.byref(self.dados)); return 0
        if m == 0x0002: u.PostQuitMessage(0); return 0                     # WM_DESTROY
        return u.DefWindowProcW(h, m, w, l)

    def _menu(self):
        menu = u.CreatePopupMenu()
        u.AppendMenuW(menu, 0, 1, 'Abrir o Conector')
        if self.ao_ver: u.AppendMenuW(menu, 0, 4, 'Ver o Procfit do conector')            # v9.0
        if self.ao_painel:                                                                    # v9.2 (MF_CHECKED = ligada)
            u.AppendMenuW(menu, 0x8 if self.painel_ligado and self.painel_ligado() else 0, 5, 'Mostrar a janela de bipagem na frente')
        u.AppendMenuW(menu, 0, 3, 'Atualizar (fecha e abre de novo)'); u.AppendMenuW(menu, 0x800, 0, None)   # MF_SEPARATOR
        u.AppendMenuW(menu, 0, 2, 'Sair (desliga o conector)')
        pt = wt.POINT(); u.GetCursorPos(ctypes.byref(pt)); u.SetForegroundWindow(self.hwnd)
        escolha = u.TrackPopupMenu(menu, 0x100 | 0x2, pt.x, pt.y, 0, self.hwnd, None)   # TPM_RETURNCMD | TPM_RIGHTBUTTON
        u.DestroyMenu(menu)
        if escolha == 1: self.ao_abrir()
        elif escolha == 2: self.ao_sair()
        elif escolha == 3 and self.ao_atualizar: self.ao_atualizar()
        elif escolha == 4 and self.ao_ver: self.ao_ver()
        elif escolha == 5 and self.ao_painel: self.ao_painel()

    def dica(self, texto):
        texto = ('Conector Procfit — ' + texto)[:127]
        if not self.dados or texto == self.dica_atual: return
        self.dica_atual = texto; self.dados.szTip = texto; self.dados.uFlags = 4
        shell32.Shell_NotifyIconW(1, ctypes.byref(self.dados)); self.dados.uFlags = 1 | 2 | 4   # NIM_MODIFY

    def aviso(self, titulo_, texto):
        """Balão do Windows (aparece uma vez, perto do relógio)."""
        if not self.dados: return
        self.dados.szInfoTitle = titulo_[:63]; self.dados.szInfo = texto[:255]; self.dados.uFlags = 0x10   # NIF_INFO
        shell32.Shell_NotifyIconW(1, ctypes.byref(self.dados)); self.dados.uFlags = 1 | 2 | 4

    def remover(self):
        if self.dados: shell32.Shell_NotifyIconW(2, ctypes.byref(self.dados)); self.dados = None   # NIM_DELETE
        if self.hwnd: u.PostMessageW(self.hwnd, 0x0010, 0, 0)            # WM_CLOSE

ATALHO_INICIO = Path(os.environ.get('APPDATA', '')) / 'Microsoft' / 'Windows' / 'Start Menu' / 'Programs' / 'Startup' / 'Conector Procfit.lnk'

def pythonw():
    w = Path(sys.executable).with_name('pythonw.exe')
    return w if w.exists() else Path(sys.executable)

def iniciar_com_windows(ligar):
    """Cria/apaga o atalho na pasta Inicializar do Windows (abre oculto, só o ícone da bandeja)."""
    if not ligar:
        if ATALHO_INICIO.exists(): ATALHO_INICIO.unlink()
        return
    ps = ("$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:ATALHO);"
          "$s.TargetPath=$env:ALVO;$s.Arguments=$env:ARGS;$s.WorkingDirectory=$env:PASTA_CONECTOR;"
          "$s.IconLocation=$env:ICONE;$s.Description='Conector Procfit - Conferência de Romaneio';$s.Save()")
    env = {**os.environ, 'ATALHO': str(ATALHO_INICIO), 'ALVO': str(pythonw()), 'PASTA_CONECTOR': str(PASTA),
           'ARGS': f'"{Path(__file__).resolve()}" --oculto', 'ICONE': str(ICONE) if ICONE.exists() else str(pythonw())}
    subprocess.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', ps], env=env, check=True,
                   capture_output=True, timeout=30, creationflags=0x08000000)   # CREATE_NO_WINDOW
    if not ATALHO_INICIO.exists(): raise RuntimeError('o Windows não criou o atalho')


# ------------------------------------------------------------------ v9.0: visualizador do Procfit oculto
u.ChildWindowFromPointEx.argtypes = [wt.HWND, wt.POINT, wt.UINT]; u.ChildWindowFromPointEx.restype = wt.HWND
u.ScreenToClient.argtypes = [wt.HWND, ctypes.POINTER(wt.POINT)]

def controle_no_ponto(raiz, x, y):
    """v9.11: o controle mais interno no ponto (x, y) da tela, respeitando o que está POR CIMA (ordem z) e pulando os
    invisíveis e desabilitados — como o Windows faz com o mouse de verdade."""
    h = raiz
    for _ in range(40):
        p = wt.POINT(x, y); u.ScreenToClient(h, ctypes.byref(p))
        c = u.ChildWindowFromPointEx(h, p, 0x1 | 0x2)            # CWP_SKIPINVISIBLE | CWP_SKIPDISABLED
        if not c or c == h: return h
        h = c
    return h


class Visor:
    """Janela que mostra ao vivo um Procfit escondido do conector, com as mensagens dele por cima.
    v9.11: dois Procfit — 'automacoes' (romaneios, notas, transferências) e 'estoque' (só a consulta de estoque).
    Precisão: imagem presa no canto (sem centralizar), tamanho real com rolagem ou ajustada, o clique vai para o
    controle que está por cima no ponto (ChildWindowFromPointEx) e um marcador mostra onde o clique caiu.
    No Procfit do Estoque só dá para responder mensagens (OK/Sim/Não) e usar Enter/Esc: o login dele é só para o estoque."""
    TECLAS = {'Tab': 0x09, 'ISO_Left_Tab': 0x09, 'Return': 0x0D, 'KP_Enter': 0x0D, 'Escape': 0x1B, 'BackSpace': 0x08,
              'Delete': 0x2E, 'Insert': 0x2D, 'Home': 0x24, 'End': 0x23, 'Prior': 0x21, 'Next': 0x22, 'Left': 0x25,
              'Up': 0x26, 'Right': 0x27, 'Down': 0x28, **{f'F{i}': 0x6F + i for i in range(1, 13)}}
    SO_MOD = ('Control_L', 'Control_R', 'Shift_L', 'Shift_R', 'Alt_L', 'Alt_R', 'Caps_Lock', 'Num_Lock', 'Win_L', 'Win_R')
    NOMES = {'automacoes': 'Procfit das automações (romaneios, notas, transferências)', 'estoque': 'Procfit do Estoque'}

    def __init__(self, app, qual='automacoes'):
        from PIL import Image, ImageTk                      # Pillow (já instalado neste PC)
        self.Image, self.ImageTk = Image, ImageTk
        self.app, self.qual = app, qual; self.cmds = queue.Queue(); self.aberto = True
        self.quadro = None; self._ultimo = None; self.img_tk = None; self.aviso = ''
        self.escala = 1.0; self.origem = (0, 0); self.marca = None
        w = tk.Toplevel(app.root); self.win = w
        w.title(f'{self.NOMES[qual]} — ao vivo'); w.geometry('1100x720')
        barra = ttk.Frame(w, padding=(8, 6)); barra.pack(fill='x')
        self.v_ctrl = tk.BooleanVar(value=False)
        txt_ctrl = 'Deixar responder mensagens (OK, Sim, Não)' if qual == 'estoque' else 'Deixar clicar e digitar neste Procfit'
        ttk.Checkbutton(barra, text=txt_ctrl, variable=self.v_ctrl, command=lambda: self.tela.focus_set()).pack(side='left')
        self.v_real = tk.BooleanVar(value=False)
        ttk.Checkbutton(barra, text='Tamanho real (100%)', variable=self.v_real, command=self._trocar_zoom).pack(side='left', padx=10)
        ttk.Button(barra, text='Fechar', command=self.fechar).pack(side='right')
        self.v_pos = tk.StringVar(value='')
        ttk.Label(barra, textvariable=self.v_pos, foreground='#6b7280', width=14).pack(side='right')
        self.v_info = tk.StringVar(value='')
        ttk.Label(w, textvariable=self.v_info, foreground='#4b5563', padding=(8, 0)).pack(fill='x')
        ttk.Label(w, textvariable=app.status if qual == 'automacoes' else app.v_estoque_txt,
                  padding=(8, 0), font=('Segoe UI', 10, 'bold')).pack(fill='x')
        area = ttk.Frame(w); area.pack(fill='both', expand=True, padx=6, pady=6)
        self.tela = tk.Canvas(area, bg='#1f2937', highlightthickness=0, bd=0, cursor='crosshair')
        self.rx = ttk.Scrollbar(area, orient='horizontal', command=self.tela.xview)
        self.ry = ttk.Scrollbar(area, orient='vertical', command=self.tela.yview)
        self.tela.configure(xscrollcommand=self.rx.set, yscrollcommand=self.ry.set)
        self.tela.grid(row=0, column=0, sticky='nsew'); area.rowconfigure(0, weight=1); area.columnconfigure(0, weight=1)
        self.tela.bind('<Button-1>', lambda e: self._mouse(e, 1))
        self.tela.bind('<Double-Button-1>', lambda e: self._mouse(e, 2))
        self.tela.bind('<Button-3>', lambda e: self._mouse(e, 3))
        self.tela.bind('<MouseWheel>', self._roda)
        self.tela.bind('<Motion>', self._mexeu)
        self.tela.bind('<Configure>', lambda e: setattr(self, '_ultimo', None))   # redesenha no tamanho novo
        w.bind('<KeyPress>', self._tecla)
        w.protocol('WM_DELETE_WINDOW', self.fechar)
        threading.Thread(target=self._laco, daemon=True).start()
        w.after(150, self._mostrar)

    def fechar(self):
        self.aberto = False
        try: self.win.destroy()
        except tk.TclError: pass

    def _trocar_zoom(self):
        if self.v_real.get():
            self.rx.grid(row=1, column=0, sticky='we'); self.ry.grid(row=0, column=1, sticky='ns')
        else:
            self.rx.grid_remove(); self.ry.grid_remove(); self.tela.xview_moveto(0); self.tela.yview_moveto(0)
        self._ultimo = None

    # --- thread na área oculta (do Procfit escolhido)
    def _laco(self):
        try:
            if self.qual == 'estoque': entrar_area(self.app.cfg.get('area_estoque') or 'ConectorEstoque')
            else: entrar_area_oculta()
        except Exception as e:
            self.aviso = str(e); return
        proxima = 0.0
        while self.aberto:
            try: cmd = self.cmds.get(timeout=0.05)
            except queue.Empty: cmd = None
            if cmd:
                try: self._executar(cmd); self.aviso = ''
                except Exception as e: self.aviso = f'Não consegui: {e}'
                proxima = time.monotonic() + 0.25                # mostra logo o resultado do clique / tecla
                continue
            if time.monotonic() >= proxima:
                proxima = time.monotonic() + 0.5
                try: self.quadro = self._capturar()
                except Exception as e: self.quadro = None; self.aviso = f'Não consegui ver o Procfit: {e}'

    def _janelas(self):
        """Janelas visíveis do Procfit, da de cima para a de baixo."""
        tops = [h for h in janelas_topo() if visivel(h) and cls(h) != 'TApplication']
        pids = {pid(h) for h in tops if cls(h) in ('TFMenu', 'TFAcesso')}
        return [h for h in tops if pid(h) in pids and rect(h)[2] > rect(h)[0] and rect(h)[3] > rect(h)[1]]

    def _capturar(self):
        jan = self._janelas()
        if not jan: return None
        rs = {h: rect(h) for h in jan}
        x0 = max(min(r[0] for r in rs.values()), -50); y0 = max(min(r[1] for r in rs.values()), -50)
        x1 = min(max(r[2] for r in rs.values()), x0 + 4000); y1 = min(max(r[3] for r in rs.values()), y0 + 3000)
        base = self.Image.new('RGB', (x1 - x0, y1 - y0), (31, 41, 55))
        for h in reversed(jan):                                  # de baixo para cima: as mensagens ficam por cima
            w_, h_, px = foto(h)
            if w_ and len(px) >= w_ * h_ * 4:
                im = self.Image.frombuffer('RGBA', (w_, h_), px, 'raw', 'BGRA', 0, 1).convert('RGB')
                base.paste(im, (rs[h][0] - x0, rs[h][1] - y0))
        return base, (x0, y0)

    def _executar(self, cmd):
        tipo = cmd[0]
        if tipo in ('clique', 'duplo', 'direito', 'roda'):
            x, y = cmd[1]
            raiz = next((h for h in self._janelas() if rs_dentro(rect(h), x, y)), None)
            if not raiz: return
            if self.qual == 'estoque' and cls(raiz) in ('TFMenu', 'TFAcesso') and tipo != 'roda':
                raise Parada('no Procfit do Estoque só dá para responder mensagens (o login dele é só para o estoque).')
            alvo = controle_no_ponto(raiz, x, y)
            # as mesmas travas do conector: botões perigosos da barra das telas de cadastro
            tela = alvo
            while tela and cls(tela) not in ('TFExecute', 'TFExecute_Cons', 'TFMenu'): tela = u.GetParent(tela)
            if tela and cls(tela) == 'TFExecute' and tipo != 'roda':
                r0 = rect(tela); dx, dy = x - r0[0], y - r0[1]
                if 76 <= dy <= 112:
                    for bx, nome in BOTOES_PROIBIDOS.items():
                        if abs(dx - bx) <= 22: raise Parada(f'o botão "{nome}" é bloqueado no conector.')
            r = rect(alvo); lp = ((y - r[1]) << 16) | ((x - r[0]) & 0xFFFF)
            if tipo == 'roda':
                u.PostMessageW(alvo, 0x020A, (cmd[2] & 0xFFFF) << 16, ((y & 0xFFFF) << 16) | (x & 0xFFFF)); return
            u.PostMessageW(alvo, WM_MOUSEMOVE, 0, lp)
            if tipo == 'direito':
                u.PostMessageW(alvo, 0x204, 2, lp); time.sleep(0.05); u.PostMessageW(alvo, 0x205, 0, lp); return
            if tipo == 'duplo':                                  # o 1º clique já foi: completa com o duplo
                u.PostMessageW(alvo, 0x203, 1, lp); time.sleep(0.05); u.PostMessageW(alvo, WM_LBUTTONUP, 0, lp); return
            u.PostMessageW(alvo, WM_LBUTTONDOWN, 1, lp); time.sleep(0.06); u.PostMessageW(alvo, WM_LBUTTONUP, 0, lp)
            _nulo(alvo, 800)
        elif tipo == 'tecla': tecla_dirigida(cmd[1], cmd[2])
        elif tipo == 'char': char_dirigido(cmd[1])

    # --- janela (tkinter)
    def _mostrar(self):
        if not self.aberto: return
        try:
            q = self.quadro
            if q is None:
                self.img_tk = None; self._ultimo = None; self.tela.delete('all')
                self.tela.create_text(20, 20, anchor='nw', fill='white', font=('Segoe UI', 12),
                                      text=self.aviso or f'O {self.NOMES[self.qual]} não está aberto agora.\n'
                                                         'Ele abre sozinho (escondido) quando o conector precisa.')
            elif q is not self._ultimo:
                img, origem = q; self._ultimo = q
                lw, lh = max(self.tela.winfo_width(), 50), max(self.tela.winfo_height(), 50)
                e = 1.0 if self.v_real.get() else min(lw / img.width, lh / img.height, 1.0)
                if e < 1: img = img.resize((max(round(img.width * e), 1), max(round(img.height * e), 1)), self.Image.LANCZOS)
                self.escala, self.origem = e, origem
                self.img_tk = self.ImageTk.PhotoImage(img)
                self.tela.delete('all'); self.tela.create_image(0, 0, anchor='nw', image=self.img_tk)
                self.tela.configure(scrollregion=(0, 0, img.width, img.height))
                if self.marca and time.monotonic() - self.marca[2] < 1.5:   # onde o último clique caiu
                    mx, my = (self.marca[0] - origem[0]) * e, (self.marca[1] - origem[1]) * e
                    self.tela.create_oval(mx - 6, my - 6, mx + 6, my + 6, outline='#ef4444', width=2)
            ocupado = self.app.estoque_rodando if self.qual == 'estoque' else self.app.ocupado
            if self.aviso: info = self.aviso
            elif not self.v_ctrl.get(): info = 'Só olhando. Marque a opção acima para mexer.'
            elif ocupado: info = 'CUIDADO: o conector está usando este Procfit agora — evite mexer até ele terminar.'
            elif self.qual == 'estoque': info = 'Clique só nas mensagens (OK, Sim, Não). Enter e Esc também funcionam.'
            else: info = 'Clique na imagem e digite: vai para este Procfit.'
            self.v_info.set(info)
        except tk.TclError:
            return
        self.win.after(250, self._mostrar)

    def _ponto(self, e):
        """Ponto da tela do Procfit sob o mouse (conta a rolagem e a escala; a imagem fica presa no canto)."""
        if not self.img_tk: return None
        cx, cy = self.tela.canvasx(e.x), self.tela.canvasy(e.y)
        if not (0 <= cx < self.img_tk.width() and 0 <= cy < self.img_tk.height()): return None
        return int(cx / self.escala) + self.origem[0], int(cy / self.escala) + self.origem[1]

    def _mexeu(self, e):
        pt = self._ponto(e); self.v_pos.set(f'x {pt[0]}  y {pt[1]}' if pt else '')

    def _mouse(self, e, n):
        self.tela.focus_set()
        if not self.v_ctrl.get(): return
        pt = self._ponto(e)
        if not pt: return
        self.marca = (pt[0], pt[1], time.monotonic()); self._ultimo = None
        self.cmds.put(({1: 'clique', 2: 'duplo', 3: 'direito'}[n], pt))

    def _roda(self, e):
        if not self.v_ctrl.get():
            if self.v_real.get(): self.tela.yview_scroll(-1 if e.delta > 0 else 1, 'units')
            return
        pt = self._ponto(e)
        if pt: self.cmds.put(('roda', pt, int(e.delta)))

    def _tecla(self, e):
        if not self.v_ctrl.get() or e.keysym in self.SO_MOD: return 'break' if self.v_ctrl.get() else None
        if self.qual == 'estoque':                               # só Enter, Esc e Tab para responder mensagens
            if e.keysym in ('Return', 'KP_Enter', 'Escape', 'Tab'): self.cmds.put(('tecla', self.TECLAS[e.keysym], ()))
            return 'break'
        ctrl, shift = bool(e.state & 0x4), bool(e.state & 0x1)
        mods = tuple(m for m, lig in ((0x11, ctrl), (0x10, shift)) if lig)
        if ctrl and e.keysym.lower() == 'e': self.aviso = 'Ctrl+E (Excluir) é bloqueado no conector.'; return 'break'
        if e.keysym in self.TECLAS: self.cmds.put(('tecla', self.TECLAS[e.keysym], mods))
        elif ctrl and len(e.keysym) == 1 and e.keysym.isalnum(): self.cmds.put(('tecla', ord(e.keysym.upper()), mods))
        elif e.char and e.char.isprintable(): self.cmds.put(('char', e.char))
        return 'break'

def rs_dentro(r, x, y):
    return r[0] <= x < r[2] and r[1] <= y < r[3]


# ------------------------------------------------------------------ programa
class App:
    def __init__(self, root):
        self.root = root
        root.title(f'Conector Procfit — Conferência de Romaneio (v{VERSAO.rsplit("-", 1)[-1]})'); root.geometry('900x640')
        self.cfg = {**PADRAO, **(json.loads(CONFIG.read_text('utf-8')) if CONFIG.exists() else {})}
        for velho in ('ler_diverg_ao_abrir', 'ler_diverg_a_cada_item'): self.cfg.pop(velho, None)
        self.fila = queue.Queue(); self.rodando = threading.Event(); self.parar = threading.Event()
        self.decisao = queue.Queue()
        (PASTA / 'relatorios').mkdir(exist_ok=True)
        self.arquivo_log = PASTA / 'relatorios' / f'romaneio_{dt.date.today():%Y%m%d}.log'
        self.site = None
        configurar_oculto(self.cfg)                       # v9.0: Procfit do conector na área oculta
        self.procfit = Procfit(self.cfg, self.log, self.pedir_login, self.fim_login)
        self.bloqueio = Bloqueio(self.emergencia, self.aviso_emergencia); self.faixa_normal = ''
        self.bloqueio.leitor_ms = int(self.cfg.get('leitor_intervalo_ms', 45))
        self.visor = None
        self.estoque_rodando = False; self.estoque_trava = threading.Lock()     # v9.10
        self.estoque_falhou_em = None; self.estoque_parar = threading.Event()  # v9.11: cancelar a leitura
        self.visores = {}                                                       # v9.11: 'automacoes' / 'estoque'

        # v8.44: site e chave saem da tela principal e vão para o modal "Configurar site e chave" (barra de ferramentas).
        self.v_url = tk.StringVar(value=self.cfg['url']); self.v_chave = tk.StringVar(value=self.cfg['chave'])
        self.v_passo = tk.BooleanVar(value=self.cfg['passo_a_passo'])
        self.v_parar = tk.BooleanVar(value=self.cfg['parar_antes_ctrl_g'])
        self.v_bloq = tk.BooleanVar(value=self.cfg.get('bloquear_pc', True))
        self.v_inicio = tk.BooleanVar(value=ATALHO_INICIO.exists())
        self.v_painel = tk.BooleanVar(value=bool(self.cfg.get('painel_bipes')))     # v9.2
        self.v_hora = tk.BooleanVar(value=bool(self.cfg.get('estoque_de_hora_em_hora')))   # v9.10
        self.painel_dados = None

        # v9.11: todos os botões na barra de menus (pedido da loja). A janela fica só com o estado e o registro.
        menu = tk.Menu(root); root.config(menu=menu); self.menu_bar = menu
        m_con = tk.Menu(menu, tearoff=0); menu.add_cascade(label='Conector', menu=m_con)
        m_con.add_command(label='▶  Ligar', command=self.ligar)
        m_con.add_command(label='■  Desligar', command=self.desligar)
        m_con.add_separator()
        m_con.add_command(label='Testar leitura do Procfit (só leitura)', command=self.diagnostico)
        m_con.add_command(label='Reiniciar o conector', command=lambda: self.pedir_reinicio('menu Reiniciar'))
        m_con.add_separator()
        m_con.add_command(label='Esconder a janela (fica no ícone do relógio)', command=self.esconder)

        m_est = tk.Menu(menu, tearoff=0, postcommand=self._menu_estoque); menu.add_cascade(label='Estoque', menu=m_est)
        self.m_est = m_est
        m_est.add_command(label='📦  Atualizar estoque agora', command=lambda: self.estoque_iniciar('menu Atualizar estoque'))
        m_est.add_command(label='✖  Cancelar a leitura do estoque', command=self.estoque_cancelar_leitura)
        m_est.add_separator()
        m_est.add_command(label='Login do Estoque…', command=self.modal_estoque)
        m_est.add_checkbutton(label='Também de hora em hora', variable=self.v_hora, command=self._alternar_hora)
        m_est.add_separator()
        m_est.add_command(label='Abrir a lista de ignorados pelo site', command=lambda: self._abrir_arquivo(PASTA / 'estoque_ignorados.json'))
        m_est.add_command(label='📄  Log do Estoque de hoje',
                          command=lambda: self._abrir_arquivo(PASTA / 'relatorios' / f'estoque_{dt.date.today():%Y%m%d}.log'))

        m_ver = tk.Menu(menu, tearoff=0); menu.add_cascade(label='Ver Procfit', menu=m_ver)
        m_ver.add_command(label='👁  Procfit das automações (romaneios, notas, transferências)', command=lambda: self.abrir_visor('automacoes'))
        m_ver.add_command(label='👁  Procfit do Estoque', command=lambda: self.abrir_visor('estoque'))

        m_conf = tk.Menu(menu, tearoff=0); menu.add_cascade(label='Configurações', menu=m_conf)
        m_conf.add_command(label='Site e chave do programa…', command=self.modal_config)
        m_conf.add_command(label='Login do Estoque…', command=self.modal_estoque)          # v9.10
        m_conf.add_separator()
        m_conf.add_checkbutton(label='Passo a passo nos itens (confirmar cada item)', variable=self.v_passo, command=self.salvar_cfg)
        m_conf.add_checkbutton(label='Parar antes do ✓ / Ctrl+G e mostrar o Diverg.', variable=self.v_parar, command=self.salvar_cfg)
        m_conf.add_checkbutton(label=('Leitor de código de barras do PC durante a conferência' if OCULTO['ligado']
                                      else 'Bloquear teclado e mouse do PC durante o romaneio'), variable=self.v_bloq, command=self.salvar_cfg)
        m_conf.add_checkbutton(label='Mostrar a janela de bipagem na frente durante a conferência', variable=self.v_painel, command=self.aplicar_painel)
        m_conf.add_checkbutton(label='Iniciar junto com o Windows', variable=self.v_inicio, command=self.alternar_inicio)
        m_conf.add_separator()
        m_conf.add_command(label='📄  Log de hoje', command=lambda: self._abrir_arquivo(self.arquivo_log))
        m_conf.add_command(label='📁  Abrir a pasta do conector', command=lambda: os.startfile(str(PASTA)))

        # Cabeçalho: estado do conector, do site e do Estoque.
        cab = tk.Frame(root, bg='#0f172a', padx=12, pady=8); cab.pack(fill='x')
        self.status = tk.StringVar(value='Desligado.')
        tk.Label(cab, textvariable=self.status, bg='#0f172a', fg='white', font=('Segoe UI', 11, 'bold'),
                 anchor='w', justify='left', wraplength=860).pack(fill='x')
        self.v_site_txt = tk.StringVar(); self._texto_site()   # v9.11.1: não aparece mais na tela (fica em Configurações)
        self.v_estoque_txt = tk.StringVar(value='Estoque: ' + self._texto_estoque())                         # v9.10
        tk.Label(cab, textvariable=self.v_estoque_txt, bg='#0f172a', fg='#93c5fd', font=('Segoe UI', 9), anchor='w',
                 justify='left', wraplength=860).pack(fill='x')

        self.painel = ttk.Frame(root, padding=(8, 4, 8, 0)); self.painel.pack(fill='x')
        self.pergunta = tk.StringVar()
        ttk.Label(self.painel, textvariable=self.pergunta, wraplength=860, foreground='#9a3412').pack(fill='x')
        self.botoes = ttk.Frame(self.painel); self.botoes.pack(fill='x', pady=4)

        # v9.11: dois registros separados — Geral (romaneios, notas, transferências) e Estoque.
        abas = ttk.Notebook(root); abas.pack(fill='both', expand=True, padx=8, pady=(4, 8))
        def caixa_log(titulo_aba):
            f = ttk.Frame(abas); abas.add(f, text=titulo_aba)
            t = tk.Text(f, height=20, wrap='word', font=('Consolas', 9), relief='flat', bg='#f8fafc', padx=6, pady=4)
            rol = ttk.Scrollbar(f, command=t.yview); t.configure(yscrollcommand=rol.set)
            rol.pack(side='right', fill='y'); t.pack(side='left', fill='both', expand=True)
            t.tag_configure('erro', foreground='#b91c1c'); t.tag_configure('ok', foreground='#047857')
            return t
        self.txt = caixa_log('  Registro geral  '); self.txt_est = caixa_log('  Registro do Estoque  ')
        self._criar_faixa(); self._criar_painel()
        # v8.41: leitor de código de barras do PC com o PC bloqueado → bipes para o site (janelinha mostra).
        self.bipes = queue.Queue(); self.ultimo_bipe = None
        self.trava_guardados = threading.Lock(); self.guardados = self._ler_guardados()   # v8.42
        self.bloqueio.ao_bipe = self.bipes.put
        self.bloqueio.ao_digitando = lambda txt: self.fila.put(('digitando', txt))     # v8.47
        self.bloqueio.ao_finalizar = self.finalizar_pelo_pc                            # v8.47: Ctrl+Enter
        threading.Thread(target=self.laco_bipes, daemon=True).start()
        if criar_icone():
            try: root.iconbitmap(str(ICONE))
            except tk.TclError: pass
        self.bandeja = Bandeja(lambda: self.fila.put(('mostrar', None)), lambda: self.fila.put(('sair', None)),
                               lambda: self.fila.put(('atualizar', None)), lambda: self.fila.put(('visor', None)),
                               lambda: self.fila.put(('painel_alternar', None)), lambda: bool(self.cfg.get('painel_bipes')))
        self.avisou_bandeja = False
        # v8.7: reinício (botão Atualizar ou arquivo do conector trocado). Nunca no meio de um lançamento.
        self.ocupado = False; self.reiniciar_ao_sair = False; self.reinicio_pendente = None
        self.arquivo_mtime = self._mtime(); self.erro_versao = None
        root.after(3000, self.vigiar_atualizacao)
        threading.Thread(target=self.estoque_agenda, daemon=True).start()          # v9.10: horários do Estoque
        root.protocol('WM_DELETE_WINDOW', self.esconder)     # o X só esconde; para sair: ícone > botão direito > Sair
        if '--oculto' in sys.argv: root.withdraw()
        root.after(150, self.drenar)
        if re.fullmatch(r'[0-9a-fA-F]{64}', self.cfg['chave'].strip()):
            root.after(800, self.ligar)                       # liga sozinho ao abrir (a chave já está salva)
            self.log('Ligando automaticamente…')

    # --- v8.44: modal de configuração (site e chave)
    def _texto_site(self):
        ok = re.fullmatch(r'[0-9a-fA-F]{64}', self.v_chave.get().strip())
        self.v_site_txt.set(f'Site: {self.v_url.get().strip() or "(não configurado)"} · chave {"configurada" if ok else "FALTANDO"}')

    def modal_config(self):
        if getattr(self, 'janela_config', None) and self.janela_config.winfo_exists():
            self.janela_config.lift(); return
        self.mostrar()
        d = tk.Toplevel(self.root); self.janela_config = d
        d.title('Configurar site e chave'); d.transient(self.root); d.resizable(False, False)
        f = ttk.Frame(d, padding=14); f.pack(fill='both', expand=True)
        url = tk.StringVar(value=self.v_url.get()); chave = tk.StringVar(value=self.v_chave.get()); ver = tk.BooleanVar(value=False)
        ttk.Label(f, text='Endereço do site').grid(row=0, column=0, sticky='w')
        ttk.Entry(f, textvariable=url, width=60).grid(row=1, column=0, columnspan=2, sticky='we', pady=(0, 8))
        ttk.Label(f, text='Chave do programa (64 caracteres)').grid(row=2, column=0, sticky='w')
        e_chave = ttk.Entry(f, textvariable=chave, width=60, show='•'); e_chave.grid(row=3, column=0, columnspan=2, sticky='we')
        ttk.Checkbutton(f, text='Mostrar a chave', variable=ver,
                        command=lambda: e_chave.configure(show='' if ver.get() else '•')).grid(row=4, column=0, sticky='w')
        ttk.Label(f, text='Gere a chave no site: Painel Conferente → Romaneios → Programa do PC → Gerar chave.',
                  foreground='#4b5563').grid(row=5, column=0, columnspan=2, sticky='w', pady=(6, 0))
        erro = tk.StringVar(); ttk.Label(f, textvariable=erro, foreground='#b91c1c').grid(row=6, column=0, columnspan=2, sticky='w', pady=(6, 0))

        def salvar():
            u_, c_ = url.get().strip().rstrip('/'), chave.get().strip()
            if not re.fullmatch(r'https?://\S+', u_): erro.set('Informe o endereço completo do site (começando com https://).'); return
            if not re.fullmatch(r'[0-9a-fA-F]{64}', c_): erro.set('A chave precisa ter 64 caracteres (0-9 e a-f).'); return
            mudou = (u_, c_) != (self.cfg['url'].rstrip('/'), self.cfg['chave'].strip())
            self.v_url.set(u_); self.v_chave.set(c_); self.salvar_cfg(); self._texto_site()
            d.destroy()
            self.log('Configuração salva (site e chave).')
            if mudou and self.rodando.is_set():
                self.log('Site ou chave mudou: religando o conector.'); self.desligar(); self._religar()
            elif not self.rodando.is_set():
                self.ligar()

        b = ttk.Frame(f); b.grid(row=7, column=0, columnspan=2, sticky='e', pady=(12, 0))
        ttk.Button(b, text='Cancelar', command=d.destroy).pack(side='right')
        ttk.Button(b, text='Salvar', command=salvar).pack(side='right', padx=6)
        d.bind('<Return>', lambda e: salvar()); d.bind('<Escape>', lambda e: d.destroy())
        d.update_idletasks()
        x = self.root.winfo_rootx() + (self.root.winfo_width() - d.winfo_width()) // 2
        y = self.root.winfo_rooty() + 60
        d.geometry(f'+{max(x, 0)}+{max(y, 0)}'); d.grab_set(); e_chave.focus_set()

    # --- v9.10: Estoque
    def modal_estoque(self):
        if getattr(self, 'janela_estoque', None) and self.janela_estoque.winfo_exists():
            self.janela_estoque.lift(); return
        self.mostrar()
        d = tk.Toplevel(self.root); self.janela_estoque = d
        d.title('Login do Estoque'); d.transient(self.root); d.resizable(False, False)
        f = ttk.Frame(d, padding=14); f.pack(fill='both', expand=True)
        try: atual = ler_login_estoque()
        except Exception as e: atual = None; self.log_est(f'Estoque: não consegui abrir o login guardado: {e}')
        usuario = tk.StringVar(value=atual[0] if atual else ''); senha = tk.StringVar(); ver = tk.BooleanVar(value=False)
        hora = self.v_hora
        ttk.Label(f, text='Usuário do Procfit (o login que vê o Estoque Atual dos Produtos)').grid(row=0, column=0, sticky='w')
        e_u = ttk.Entry(f, textvariable=usuario, width=40); e_u.grid(row=1, column=0, sticky='we', pady=(0, 8))
        ttk.Label(f, text='Senha' + (' (em branco = manter a guardada)' if atual else '')).grid(row=2, column=0, sticky='w')
        e_s = ttk.Entry(f, textvariable=senha, width=40, show='•'); e_s.grid(row=3, column=0, sticky='we')
        ttk.Checkbutton(f, text='Mostrar a senha', variable=ver, command=lambda: e_s.configure(show='' if ver.get() else '•')).grid(row=4, column=0, sticky='w')
        ttk.Label(f, text='Guardada criptografada pelo Windows: só esta conta, neste PC, consegue abrir.\n'
                          'Esse login só é usado no Procfit do Estoque (escondido), e só na consulta de estoque.',
                  foreground='#4b5563').grid(row=5, column=0, sticky='w', pady=(6, 0))
        ttk.Label(f, text='Leituras automáticas: ao ligar o PC (1 vez por dia), 13:00 e 16:00.').grid(row=6, column=0, sticky='w', pady=(8, 0))
        ttk.Checkbutton(f, text='Também de hora em hora', variable=hora).grid(row=7, column=0, sticky='w')
        erro = tk.StringVar(); ttk.Label(f, textvariable=erro, foreground='#b91c1c').grid(row=8, column=0, sticky='w', pady=(6, 0))

        def salvar(e=None):
            u_, s_ = usuario.get().strip(), senha.get()
            if not u_: erro.set('Informe o usuário.'); return
            if not s_ and not atual: erro.set('Informe a senha.'); return
            try:
                if s_ or u_ != atual[0]:
                    salvar_login_estoque(u_, s_ or atual[1])
            except Exception as ex:
                erro.set(f'Não consegui guardar: {ex}'); return
            finally:
                senha.set('')
            self.cfg['estoque_de_hora_em_hora'] = bool(hora.get()); self.salvar_cfg()
            self.log_est(f'Estoque: login do usuário {u_} guardado' + (' · de hora em hora ligado.' if hora.get() else '.'))
            d.destroy()

        b = ttk.Frame(f); b.grid(row=9, column=0, sticky='we', pady=(12, 0))
        ttk.Button(b, text='📦 Atualizar estoque agora',
                   command=lambda: (salvar() if usuario.get().strip() and (senha.get() or atual) else None,
                                    self.estoque_iniciar('botão Atualizar estoque'))).pack(side='left')
        ttk.Button(b, text='Cancelar', command=d.destroy).pack(side='right')
        ttk.Button(b, text='Salvar', command=salvar).pack(side='right', padx=6)
        d.bind('<Return>', salvar); d.bind('<Escape>', lambda e: d.destroy())
        d.update_idletasks()
        x = self.root.winfo_rootx() + (self.root.winfo_width() - d.winfo_width()) // 2
        d.geometry(f'+{max(x, 0)}+{max(self.root.winfo_rooty() + 60, 0)}'); d.grab_set()
        (e_s if atual else e_u).focus_set()

    def _menu_estoque(self):
        """v9.11: "Cancelar a leitura" só fica ativo com uma leitura em andamento."""
        self.m_est.entryconfigure(1, state='normal' if self.estoque_rodando else 'disabled')
        self.m_est.entryconfigure(0, state='disabled' if self.estoque_rodando else 'normal')

    def _alternar_hora(self):
        self.cfg['estoque_de_hora_em_hora'] = bool(self.v_hora.get()); self.salvar_cfg()
        self.log_est(f'Estoque: de hora em hora {"ligado" if self.v_hora.get() else "desligado"}.')

    def _abrir_arquivo(self, arq):
        if arq.exists(): os.startfile(str(arq))
        else: self.log_est(f'O arquivo {arq.name} ainda não existe.')

    def estoque_cancelar_leitura(self):
        """v9.11: para a leitura do Estoque no próximo passo. O que já foi ao site fica; nada é perdido."""
        if not self.estoque_rodando: self.log_est('Estoque: não há leitura em andamento.'); return
        self.estoque_parar.set(); self.log_est('Estoque: cancelando a leitura… (para no próximo passo)')
        self.fila.put(('estoque_txt', None))

    def _estoque_estado(self, novo=None):
        if novo is not None:
            ARQ_ESTOQUE_ESTADO.write_text(json.dumps(novo, ensure_ascii=False, indent=1), 'utf-8'); return novo
        try: return json.loads(ARQ_ESTOQUE_ESTADO.read_text('utf-8'))
        except Exception: return {}

    def _texto_estoque(self):
        e = self._estoque_estado()
        if getattr(self, 'estoque_rodando', False):
            return 'cancelando…' if self.estoque_parar.is_set() else 'LENDO AGORA no Procfit do Estoque (menu Estoque → Cancelar para parar).'
        if not ARQ_LOGIN_ESTOQUE.exists(): return 'login não configurado (Configurações → Login do Estoque…).'
        if not e.get('ultima_ok'): return 'ainda não foi lido.'
        t = dt.datetime.fromisoformat(e['ultima_ok'])
        return f'última leitura {t:%d/%m %H:%M} — {e.get("enviados", 0)} saldo(s) mudaram e foram ao site ({e.get("produtos", 0)} produtos lidos).'

    def estoque_agenda(self):
        """A cada 30 s: vê se chegou a hora de ler o Estoque. Espera 1 minuto depois de abrir (o PC acabou de ligar)."""
        time.sleep(60)
        while True:
            try:
                if self.cfg.get('estoque_ativo', True) and ARQ_LOGIN_ESTOQUE.exists() and not self.estoque_rodando \
                        and re.fullmatch(r'[0-9a-fA-F]{64}', self.cfg['chave'].strip()):
                    e = self._estoque_estado()
                    datas = [dt.datetime.fromisoformat(e[k_]) for k_ in ('ultima_ok', 'cancelada_em') if e.get(k_)]
                    ultima = max(datas) if datas else None            # v9.11: cancelada = aquele horário já foi
                    motivo = estoque_vencido(dt.datetime.now(), ultima, self.cfg.get('estoque_horarios', []),
                                             self.cfg.get('estoque_de_hora_em_hora'))
                    # depois de uma falha, tenta de novo só em 15 minutos
                    if motivo and not (self.estoque_falhou_em and time.monotonic() - self.estoque_falhou_em < 900):
                        self.estoque_iniciar(motivo)
                    else:
                        ped = Site(self.cfg).estoque_pedido()  # v9.12/v9.13: pedido do site (Contagem GLP-1, por códigos)
                        if ped: self.estoque_iniciar(PEDIDO_SITE, ped.get('codigos') or None)
                elif self.cfg.get('estoque_ativo', True) and not ARQ_LOGIN_ESTOQUE.exists() and not self.estoque_rodando \
                        and re.fullmatch(r'[0-9a-fA-F]{64}', self.cfg['chave'].strip()):
                    site = Site(self.cfg)
                    if site.estoque_pedido():
                        site.estoque_pedido_fim('O login do Estoque não está configurado no Conector (Configurações → Login do Estoque).')
                        self.log_est('Estoque: o site pediu uma leitura, mas o login do Estoque não está configurado.')
            except Exception as ex:
                self.log_est(f'Estoque: erro no agendamento: {ex}')
            time.sleep(30)

    def estoque_iniciar(self, motivo, codigos=None):
        if not ARQ_LOGIN_ESTOQUE.exists():
            self.log_est('Estoque: configure antes o login (Configurações → Login do Estoque…).'); return
        if not OCULTO['ligado']:
            self.log_est('Estoque: só funciona com o Procfit do conector escondido ("procfit_oculto": true).'); return
        if not self.estoque_trava.acquire(blocking=False):
            self.log_est('Estoque: já há uma leitura em andamento.'); return
        self.estoque_rodando = True; self.estoque_parar.clear()
        self.fila.put(('estoque_txt', None))
        threading.Thread(target=self._estoque_rodar, args=(motivo, codigos), daemon=True).start()

    def _estoque_rodar(self, motivo, codigos=None):
        """Thread própria, na área oculta do Estoque: nunca encosta no Procfit dos romaneios."""
        t0 = time.monotonic(); resultado = 'A leitura terminou sem resultado.'
        try:
            entrar_area(self.cfg.get('area_estoque') or 'ConectorEstoque')
            _na_area.so_estoque = True
            _na_area.botoes_ok = [tuple(self.cfg['cons_executar']), tuple(self.cfg['cons_copiar'])]
            self.log_est(f'Estoque: lendo ({motivo}) no Procfit do Estoque (área oculta própria).')
            pf = ProcfitEstoque(self.cfg, self.log_est); pf.parar_evt = self.estoque_parar
            if codigos:                                   # v9.13: só os produtos da Contagem GLP-1, por faixas de código
                faixas = estoque_faixas(codigos, self.cfg.get('estoque_faixa_juntar', 10))
                self.log_est(f'Estoque (Contagem): lendo {len(codigos)} produto(s) da contagem em {len(faixas)} faixa(s).')
                try:
                    texto = pf.ler_estoque_faixas(faixas)
                except Parada as ex:
                    if Procfit.conexao_caiu(ex):
                        for h in janelas_mdi():
                            if ProcfitEstoque._eh_estoque(h): u.PostMessageW(h, 0x10, 0, 0)
                    raise
                alvo = {re.sub(r'\D', '', str(c)) for c in codigos if re.sub(r'\D', '', str(c))}
                atual = estoque_ler_tsv(texto, self.cfg, so_codigos=alvo); texto = None
                try: enviado = {k_: float(v) for k_, v in json.loads(ARQ_ESTOQUE_ENVIADO.read_text('utf-8')).items()}
                except Exception: enviado = {}
                itens = list(atual.values())              # refresca TODOS os saldos pedidos (não só os que mudaram)
                site = Site(self.cfg); lote = int(self.cfg.get('estoque_lote', 500)); ok = 0; ign = 0
                for i in range(0, len(itens), lote):
                    pf.checar()
                    parte = itens[i:i + lote]
                    r = site.estoque_enviar(parte)
                    recusadas = {int(x.get('linha', 0)) - 1 for x in (r.get('ignorados') or [])}
                    for n, x in enumerate(parte):
                        if n not in recusadas: enviado[x['codigo_interno']] = x['quantidade']
                    ok += len(parte) - len(recusadas); ign += len(recusadas)
                    ARQ_ESTOQUE_ENVIADO.write_text(json.dumps(enviado), 'utf-8')
                nao_achados = len(alvo) - len(atual)
                resultado = (f'Contagem: {ok} saldo(s) atualizados'
                             + (f'; {nao_achados} produto(s) não apareceram no Procfit' if nao_achados > 0 else '')
                             + (f'; {ign} recusado(s) pelo site' if ign else '') + '.')
                self.log_est(f'Estoque (Contagem): pronto em {time.monotonic() - t0:.0f} s — {resultado}')
                return
            try:
                texto = pf.ler_estoque()
            except Parada as ex:
                if Procfit.conexao_caiu(ex):              # rede caiu: fecha a consulta; a próxima tentativa abre de novo
                    for h in janelas_mdi():
                        if ProcfitEstoque._eh_estoque(h): u.PostMessageW(h, 0x10, 0, 0)
                raise
            atual = estoque_ler_tsv(texto, self.cfg); texto = None
            minimo = int(self.cfg.get('estoque_minimo_linhas', 1000))
            if len(atual) < minimo:
                raise Parada(f'Estoque: só {len(atual)} produtos na consulta (mínimo {minimo}). Pode estar incompleta; nada foi enviado.')
            try: enviado = {k_: float(v) for k_, v in json.loads(ARQ_ESTOQUE_ENVIADO.read_text('utf-8')).items()}
            except Exception: enviado = {}
            mandar = estoque_diferencas(atual, enviado)
            com_saldo = sum(1 for q in enviado.values() if q > 0)
            zerando = sum(1 for x in mandar if x['quantidade'] == 0)
            if com_saldo > 500 and zerando > com_saldo * 0.5:
                raise Parada(f'Estoque: a leitura zeraria {zerando} de {com_saldo} produtos com saldo. Parece errado; nada foi enviado.')
            self.log_est(f'Estoque: {len(atual)} produtos lidos; {len(mandar)} saldo(s) mudaram desde o último envio.')
            site = Site(self.cfg); lote = int(self.cfg.get('estoque_lote', 500)); ok = 0; ignorados = []
            for i in range(0, len(mandar), lote):
                pf.checar()                               # v9.11: cancelado entre um lote e outro
                parte = mandar[i:i + lote]
                r = site.estoque_enviar(parte)
                # v9.10.1: linha ignorada pelo site NÃO entra no "já enviado" (vai de novo na próxima leitura)
                recusadas = {int(x.get('linha', 0)) - 1 for x in (r.get('ignorados') or [])}
                for n, x in enumerate(parte):
                    if n in recusadas:
                        ignorados.append({**x, 'motivo': next((g.get('motivo') for g in r['ignorados'] if int(g.get('linha', 0)) - 1 == n), '')})
                    else:
                        enviado[x['codigo_interno']] = x['quantidade']
                ok += len(parte) - len(recusadas)
                ARQ_ESTOQUE_ENVIADO.write_text(json.dumps(enviado), 'utf-8')     # o que já foi não é mandado de novo
            if ignorados:
                (PASTA / 'estoque_ignorados.json').write_text(json.dumps(ignorados, ensure_ascii=False, indent=1), 'utf-8')
                resumo = {}
                for x in ignorados: resumo[x['motivo']] = resumo.get(x['motivo'], 0) + 1
                self.log_est(f'  Estoque: o site ignorou {len(ignorados)} produto(s): '
                         + '; '.join(f'{m or "sem motivo"}: {q}' for m, q in resumo.items()) + ' (lista em estoque_ignorados.json).')
            self._estoque_estado({'ultima_ok': dt.datetime.now().isoformat(timespec='seconds'), 'motivo': motivo,
                                  'produtos': len(atual), 'enviados': ok, 'ignorados': len(ignorados)})
            self.estoque_falhou_em = None
            self.log_est(f'Estoque: pronto em {time.monotonic() - t0:.0f} s — {ok} saldo(s) enviados ao site.')
            resultado = f'Leitura pronta: {len(atual)} produtos lidos, {ok} saldo(s) mudaram.'
        except EstoqueCancelado:
            # o horário cancelado conta como feito (não recomeça em seguida); o próximo horário roda normal
            e = self._estoque_estado(); e['cancelada_em'] = dt.datetime.now().isoformat(timespec='seconds')
            self._estoque_estado(e)
            self.log_est('Estoque: leitura CANCELADA. O que já tinha ido ao site continua lá; o resto vai na próxima leitura.')
            resultado = 'A leitura foi cancelada no Conector.'
        except Exception as ex:
            self.estoque_falhou_em = time.monotonic()
            self.log_est(f'Estoque: NÃO atualizado — {ex} (tento de novo em 15 minutos se for horário automático).')
            resultado = f'A leitura falhou: {ex}'
        finally:
            if motivo == PEDIDO_SITE:                     # v9.12: avisa o site que o pedido terminou
                try: Site(self.cfg).estoque_pedido_fim(resultado)
                except Exception as ex: self.log_est(f'Estoque: não consegui avisar o site do fim do pedido: {ex}')
            self.estoque_parar.clear()
            self.estoque_rodando = False; self.estoque_trava.release()
            self.fila.put(('estoque_txt', None))

    def _religar(self, tentativas=900):
        """Espera o laço de trabalho parar (desligar) e liga de novo com a configuração nova."""
        if self.rodando.is_set() and tentativas: self.root.after(200, lambda: self._religar(tentativas - 1)); return
        self.ligar()

    # --- faixa "PC bloqueado" (não rouba o foco do Procfit e deixa o clique passar)
    def _criar_faixa(self):
        f = tk.Toplevel(self.root); f.overrideredirect(True); f.attributes('-topmost', True); f.attributes('-alpha', 0.9)
        larg, alt = self.root.winfo_screenwidth(), self.root.winfo_screenheight()
        f.geometry(f'{larg}x34+0+{alt - 34}'); f.configure(bg='#b91c1c')
        self.faixa_txt = tk.StringVar()
        tk.Label(f, textvariable=self.faixa_txt, bg='#b91c1c', fg='white', font=('Segoe UI', 11, 'bold')).pack(fill='both', expand=True)
        f.update_idletasks()
        self.faixa_hwnd = u.GetParent(f.winfo_id()) or f.winfo_id()
        u.GetWindowLongW.argtypes = [wt.HWND, ctypes.c_int]; u.SetWindowLongW.argtypes = [wt.HWND, ctypes.c_int, ctypes.c_long]
        estilo = u.GetWindowLongW(self.faixa_hwnd, -20) | 0x08000000 | 0x20 | 0x80000 | 0x80   # NOACTIVATE, TRANSPARENT, LAYERED, TOOLWINDOW
        u.SetWindowLongW(self.faixa_hwnd, -20, estilo)
        self.faixa = f; u.ShowWindow(self.faixa_hwnd, 0)

    def _faixa(self, texto):
        if texto:
            self.faixa_txt.set(texto); u.ShowWindow(self.faixa_hwnd, 8)    # SW_SHOWNA: aparece sem ativar
        else:
            u.ShowWindow(self.faixa_hwnd, 0)

    # --- v8.41: janelinha dos bipes (por cima, não rouba o foco do Procfit, o clique passa)
    SIT_ITEM = {'pendente': ('enviando', '#fbbf24'), 'lancado': ('lançado', '#4ade80'), 'erro': ('ERRO', '#f87171'),
                'cancelado': ('retirado', '#9ca3af'), 'apagado': ('apagado', '#9ca3af'), 'apagar': ('apagando', '#fbbf24')}

    def _criar_painel(self):
        p = tk.Toplevel(self.root); p.overrideredirect(True); p.attributes('-topmost', True); p.attributes('-alpha', 0.94)
        larg, alt = 560, 400
        p.geometry(f'{larg}x{alt}+{self.root.winfo_screenwidth() - larg - 8}+{self.root.winfo_screenheight() - alt - 34 - 8}')
        p.configure(bg='#111827')
        self.pn_titulo = tk.StringVar(); self.pn_resumo = tk.StringVar(); self.pn_ultimo = tk.StringVar()
        tk.Label(p, textvariable=self.pn_titulo, bg='#111827', fg='white', font=('Segoe UI', 13, 'bold'), anchor='w').pack(fill='x', padx=10, pady=(8, 0))
        tk.Label(p, textvariable=self.pn_resumo, bg='#111827', fg='#d1d5db', font=('Segoe UI', 10), anchor='w').pack(fill='x', padx=10)
        self.pn_ultimo_lbl = tk.Label(p, textvariable=self.pn_ultimo, bg='#1f2937', fg='white', font=('Segoe UI', 12, 'bold'),
                                      anchor='w', justify='left', wraplength=530)
        self.pn_ultimo_lbl.pack(fill='x', padx=10, pady=6, ipady=4)
        self.pn_lista = tk.Text(p, bg='#111827', fg='#e5e7eb', font=('Consolas', 10), bd=0, highlightthickness=0, wrap='none')
        self.pn_lista.pack(fill='both', expand=True, padx=10, pady=(0, 8))
        for sit, (_, cor) in self.SIT_ITEM.items(): self.pn_lista.tag_configure(sit, foreground=cor)
        p.update_idletasks()
        self.painel_hwnd = u.GetParent(p.winfo_id()) or p.winfo_id()
        estilo = u.GetWindowLongW(self.painel_hwnd, -20) | 0x08000000 | 0x20 | 0x80000 | 0x80   # NOACTIVATE, TRANSPARENT, LAYERED, TOOLWINDOW
        u.SetWindowLongW(self.painel_hwnd, -20, estilo)
        self.painel_win = p; u.ShowWindow(self.painel_hwnd, 0)

    def alternar_painel(self):
        """v9.2: pelo menu do ícone perto do relógio."""
        self.v_painel.set(not self.v_painel.get()); self.aplicar_painel()

    def aplicar_painel(self):
        """v9.2: liga/desliga a janelinha dos bipes (fica salvo no config)."""
        self.cfg['painel_bipes'] = bool(self.v_painel.get())
        try: self.salvar_cfg()
        except Exception: pass
        self.log('Janela de bipagem: ' + ('ligada (aparece na frente durante a conferência).' if self.cfg['painel_bipes'] else 'desligada.'))
        if self.cfg['painel_bipes'] and self.painel_dados: self._desenhar_painel(self.painel_dados)
        elif hasattr(self, 'painel_hwnd'): u.ShowWindow(self.painel_hwnd, 0)

    def _desenhar_painel(self, dados):
        self.painel_dados = dados
        c = (dados or {}).get('conferencia')
        if not c or not self.cfg.get('painel_bipes'): u.ShowWindow(self.painel_hwnd, 0); return
        if dados.get('tipo') == 'transf': return self._desenhar_painel_transf(dados)
        itens = dados.get('itens') or []
        validos = [i for i in itens if i.get('situacao') not in ('cancelado', 'apagado')]
        unid = sum(int(i.get('quantidade') or 0) for i in validos if i.get('situacao') != 'erro')
        self.pn_titulo.set(f'Romaneio {c["romaneio"]} · {c.get("volumes") or "?"} volume(s)'
                           + (f' · Procfit {c["procfit_conferencia"]}' if c.get('procfit_conferencia') else ''))
        gd = (dados.get('guardados') or {}).get('itens') or []
        resumo = (f'{sum(x["n"] for x in gd)} un. guardada(s) · ' if gd else '') + f'{unid} unidade(s) enviada(s)'
        lista = c.get('importado') or []
        if lista: resumo += f' · lista do romaneio: {sum(int(x.get("quantidade") or 0) for x in lista)} unidade(s)'
        if c.get('finalizar_pedido'): resumo += ' · FINALIZAÇÃO PEDIDA'
        self.pn_resumo.set(resumo + '  —  bipe no leitor do PC; finalize no celular')
        ult = self.ultimo_bipe
        if ult:
            self.pn_ultimo.set(ult[0]); self.pn_ultimo_lbl.configure(bg='#7f1d1d' if ult[1] else '#14532d')
        else:
            self.pn_ultimo.set('Pronto para bipar.'); self.pn_ultimo_lbl.configure(bg='#1f2937')
        t = self.pn_lista; t.configure(state='normal'); t.delete('1.0', 'end')
        gd = (dados.get('guardados') or {}).get('itens') or []
        if gd:
            t.insert('end', f'GUARDADOS — vão ao Procfit ao Finalizar no celular ({len(gd)} produto(s), '
                            f'{sum(x["n"] for x in gd)} un.)\n', 'pendente')
            for x in reversed(gd):
                t.insert('end', f'    {x["codigo"]:<14} {str(x.get("descricao") or "")[:30]:<30} {x["n"]:>3}\n')
            if itens: t.insert('end', '\nJÁ ENVIADOS\n', 'lancado')
        for i in list(reversed(itens))[:40]:
            sit = i.get('situacao') or ''; rot = self.SIT_ITEM.get(sit, (sit, ''))[0]
            desc = (i.get('descricao') or ('etiqueta' if i.get('modo') == 'F1' else 'sem cadastro'))[:30]
            t.insert('end', f'{str(i.get("seq") or ""):>3} {str(i.get("codigo") or ""):<14} {desc:<30} {str(i.get("quantidade") or ""):>3}  ')
            t.insert('end', rot + '\n', sit)
            if sit == 'erro' and i.get('mensagem'): t.insert('end', f'      {str(i["mensagem"])[:70]}\n', 'erro')
        t.configure(state='disabled')
        u.ShowWindow(self.painel_hwnd, 8)                        # SW_SHOWNA: aparece sem ativar

    def _desenhar_painel_transf(self, dados):
        """v8.46: janelinha na Conferência de Transferência — conferido x romaneio por produto e os últimos bipes."""
        c, itens = dados['conferencia'], dados.get('itens') or []
        recs = c.get('recebimentos') or []
        self.pn_titulo.set(f'Transferência · romaneio {c["romaneio"]} · receb. {c.get("recebimento") or "?"}'
                           + (f' (de {", ".join(recs)})' if len(recs) > 1 else '')
                           + (f' · Procfit {c["procfit_conferencia"]}' if c.get('procfit_conferencia') else ''))
        cod = lambda v: re.sub(r'^0+(?=\d)', '', re.sub(r'\.0+$', '', str(v or '').strip()))
        bip = {}
        for i in itens:
            if i.get('situacao') in ('lancado', 'pendente') and i.get('codigo_interno'):
                k = cod(i['codigo_interno']); bip[k] = bip.get(k, 0) + 1
        esp = {}
        for e in c.get('esperado') or []:
            k = cod(e.get('produto'))
            if k in esp: esp[k]['qtde'] += float(e.get('qtde') or 0)
            else: esp[k] = {'qtde': float(e.get('qtde') or 0), 'descricao': e.get('descricao') or ''}
        total = int(sum(x['qtde'] for x in esp.values())); feitos = int(sum(min(bip.get(k, 0), x['qtde']) for k, x in esp.items()))
        validos = [i for i in itens if i.get('situacao') != 'cancelado']
        self.pn_resumo.set((f'{feitos}/{total} unidade(s) do romaneio · ' if esp else '') + f'{len(validos)} bipe(s)'
                           + (' · FINALIZAÇÃO PEDIDA' if c.get('finalizar_pedido') else '') + '  —  bipe no leitor do PC; finalize no celular')
        ult = self.ultimo_bipe
        if ult: self.pn_ultimo.set(ult[0]); self.pn_ultimo_lbl.configure(bg='#7f1d1d' if ult[1] else '#14532d')
        else: self.pn_ultimo.set('Pronto para bipar.'); self.pn_ultimo_lbl.configure(bg='#1f2937')
        t = self.pn_lista; t.configure(state='normal'); t.delete('1.0', 'end')
        falta = [(k, x) for k, x in esp.items() if bip.get(k, 0) != x['qtde']]
        if falta:
            t.insert('end', f'FALTANDO / A MAIS ({len(falta)} produto(s))\n', 'pendente')
            for k, x in falta[:12]:
                n = bip.get(k, 0); t.insert('end', f'    {k:<8} {x["descricao"][:32]:<32} {n:>3}/{int(x["qtde"]):<3}\n', 'erro' if n > x['qtde'] else '')
            t.insert('end', '\nÚLTIMOS BIPES\n', 'lancado')
        for i in list(reversed(itens))[:30]:
            sit = i.get('situacao') or ''; rot = self.SIT_ITEM.get(sit, (sit, ''))[0]
            desc = (i.get('descricao') or ('etiqueta' if str(i.get('codigo') or '').upper().startswith('L') else 'sem cadastro'))[:30]
            t.insert('end', f'{str(i.get("seq") or ""):>3} {str(i.get("codigo") or ""):<14} {desc:<30} ')
            t.insert('end', rot + '\n', sit)
            if sit == 'erro' and i.get('mensagem'): t.insert('end', f'      {str(i["mensagem"])[:70]}\n', 'erro')
        t.configure(state='disabled')
        u.ShowWindow(self.painel_hwnd, 8)

    # --- v8.42: bipes do leitor do PC guardados (arquivo: sobrevivem a um reinício do conector)
    ARQ_GUARDADOS = PASTA / 'bipes_guardados.json'

    def _ler_guardados(self):
        try:
            g = json.loads(self.ARQ_GUARDADOS.read_text(encoding='utf-8'))
            return g if isinstance(g, dict) and g.get('id') and isinstance(g.get('itens'), list) else {}
        except Exception: return {}

    def _salvar_guardados(self):
        try:
            if self.guardados: self.ARQ_GUARDADOS.write_text(json.dumps(self.guardados, ensure_ascii=False), encoding='utf-8')
            elif self.ARQ_GUARDADOS.exists(): self.ARQ_GUARDADOS.unlink()
        except Exception as e: self.log(f'  Não consegui guardar os bipes em arquivo: {e}')

    def guardar(self, conf_id, romaneio, cod, desc):
        with self.trava_guardados:
            if self.guardados.get('id') != conf_id: self.guardados = {'id': conf_id, 'romaneio': romaneio, 'itens': []}
            it = next((x for x in self.guardados['itens'] if x['codigo'] == cod), None)
            if not it: it = {'codigo': cod, 'n': 0, 'descricao': desc}; self.guardados['itens'].append(it)
            it['n'] += 1; self._salvar_guardados(); return it['n']

    def enviar_guardados(self, site, conf_id):
        """Finalização pedida: manda os guardados (um item por produto, com a quantidade somada) antes do Ctrl+G.
        Devolve True se mandou algo (o laço lança os itens e só depois finaliza)."""
        with self.trava_guardados:
            if self.guardados.get('id') != conf_id or not self.guardados.get('itens'): return False
            lista = list(self.guardados['itens'])
        self.estado(f'Enviando {len(lista)} produto(s) guardado(s) do leitor do PC…')
        self.log(f'Finalização pedida: enviando {len(lista)} produto(s) guardado(s) do leitor do PC '
                 f'({sum(x["n"] for x in lista)} unidade(s)).')
        for it in lista:
            try:
                site.bipe_final(conf_id, it['codigo'], it['n'])
                self.log(f'  {it["n"]} x {it["codigo"]} enviado.')
            except Exception as e:
                if 'Site respondeu' not in str(e): raise          # sem internet: tenta de novo na próxima volta
                self.log(f'  {it["n"]} x {it["codigo"]} RECUSADO pelo site e descartado: {e}')
                self.ultimo_bipe = (f'✖ {it["codigo"]} ({it["n"]} un.) não foi enviado: {e}', True)
            with self.trava_guardados:
                self.guardados['itens'] = [x for x in self.guardados.get('itens', []) if x['codigo'] != it['codigo']]
                if not self.guardados['itens']: self.guardados = {}
                self._salvar_guardados()
        return True

    def laco_bipes(self):
        """Envia os bipes do leitor do PC e atualiza a janelinha enquanto o PC está bloqueado."""
        import winsound
        proxima = 0.0; mostrando = False
        while True:
            try: cod = self.bipes.get(timeout=0.3)
            except queue.Empty: cod = None
            ativo = self.bloqueio.ativo and self.rodando.is_set()
            if cod:
                if not ativo: continue                          # sobra de um bipe de quando o PC estava bloqueado
                if getattr(self, 'painel_tipo', None) == 'transf':
                    # v8.46: Conferência de Transferência — cada bipe vai direto ao site (1 unidade, como o celular) e o
                    # conector lança na F1-Coleta pela fila normal.
                    try:
                        r = Site(self.cfg).transf_bipe(cod)
                        it = r.get('item') or {}
                        desc = it.get('descricao') or ('etiqueta (o Procfit identifica)' if r.get('etiqueta') else 'sem cadastro no site')
                        aviso = ' · NÃO ESTÁ NA LISTA DO ROMANEIO' if r.get('na_lista') is False else ''
                        self.ultimo_bipe = (f'{"⚠" if aviso else "✔"} {cod} · {desc}{aviso}', bool(aviso))
                        self.log(f'Bipe do leitor do PC (transferência): {cod} (romaneio {r.get("romaneio")}).')
                        if aviso:
                            try: winsound.MessageBeep(winsound.MB_ICONEXCLAMATION)
                            except Exception: pass
                    except Exception as e:
                        msg = re.sub(r'^Site respondeu \d+: ', '', str(e))
                        self.ultimo_bipe = (f'✖ {cod} · {msg}', True)
                        self.log(f'Bipe do leitor do PC recusado (transferência): {cod} — {msg}')
                        try: winsound.MessageBeep(winsound.MB_ICONHAND)
                        except Exception: pass
                    proxima = 0.0; continue
                try:
                    # v8.42: confere no site e GUARDA (soma o mesmo código). Vai ao Procfit tudo de uma vez quando o
                    # celular pede Finalizar — o mesmo produto em duas linhas faz o Procfit parar ("Conferência Divergente!!!").
                    r = Site(self.cfg).bipe_conferir(cod)
                    desc = (r.get('item') or {}).get('descricao') or ('etiqueta (o Procfit identifica)' if cod.startswith('L') else 'sem cadastro no site')
                    n = self.guardar(r['conferencia_id'], r.get('romaneio'), cod, desc)
                    self.ultimo_bipe = (f'✔ {cod} · {desc} · {n} un. guardada(s)', False)
                    self.log(f'Bipe do leitor do PC guardado: {cod} ({n} un.; romaneio {r.get("romaneio")}).')
                except Exception as e:
                    msg = re.sub(r'^Site respondeu \d+: ', '', str(e))
                    self.ultimo_bipe = (f'✖ {cod} · {msg}', True)
                    self.log(f'Bipe do leitor do PC recusado: {cod} — {msg}')
                    try: winsound.MessageBeep(winsound.MB_ICONHAND)
                    except Exception: pass
                proxima = 0.0                                   # atualiza a janelinha já
            if not ativo:
                if mostrando: self.fila.put(('painel', None)); mostrando = False; self.ultimo_bipe = None
                continue
            if time.monotonic() < proxima: continue
            proxima = time.monotonic() + 2
            try:
                dados = Site(self.cfg).painel()
                c = dados.get('conferencia')
                self.painel_tipo = dados.get('tipo') if c else None     # v8.46: 'romaneio' ou 'transf'
                with self.trava_guardados:
                    g = self.guardados
                    if g and self.painel_tipo != 'transf' and (not c or c.get('id') != g.get('id')):
                        self.log(f'Romaneio {g.get("romaneio")} não está mais aberto: {len(g["itens"])} produto(s) guardado(s) descartado(s).')
                        self.guardados = {}; self._salvar_guardados()
                    dados['guardados'] = json.loads(json.dumps(self.guardados))
                self.fila.put(('painel', dados)); mostrando = True
            except Exception as e:
                if 'Site respondeu 404' not in str(e) and getattr(self, 'erro_painel', None) != str(e):
                    self.erro_painel = str(e); self.log(f'Janelinha dos bipes: não consegui ler o site ({e}).')

    def finalizar_pelo_pc(self):
        """v8.47: Ctrl+Enter no teclado do PC (bloqueado) = Finalizar a conferência em andamento (Romaneio ou
        Transferência). Pede no site, igual ao botão do celular; o laço principal finaliza em seguida."""
        import winsound
        if not (self.bloqueio.ativo and self.rodando.is_set()): return
        try:
            r = Site(self.cfg).finalizar_pc()
            self.ultimo_bipe = (f'✔ FINALIZAÇÃO PEDIDA (Ctrl+Enter) · romaneio {r.get("romaneio")}', False)
            self.log(f'Ctrl+Enter no PC: finalização pedida no site ({"Transferência" if r.get("tipo") == "transf" else "Romaneio"} {r.get("romaneio")}).')
        except Exception as e:
            msg = re.sub(r'^Site respondeu \d+: ', '', str(e))
            self.ultimo_bipe = (f'✖ Ctrl+Enter: {msg}', True)
            self.log(f'Ctrl+Enter no PC: não finalizou — {msg}')
            try: winsound.MessageBeep(winsound.MB_ICONHAND)
            except Exception: pass
        self.fila.put(('digitando', ''))

    def pode_bloquear(self):
        """Opção do conector ligada E o site não pediu "Conferir no PC" (v8.33)."""
        return self.cfg.get('bloquear_pc', True) and getattr(self, 'bloq_site', True)

    def bloquear(self, motivo, forcar=True):
        """v8.46 (pedido da loja): TODO ato automático do conector bloqueia o PC, mesmo com "Conferir no PC" ligado
        no site. Esse botão só deixa o PC livre ENTRE um ato e outro (o laço principal libera a cada volta).
        Só a opção "bloquear o PC" do próprio conector desliga o bloqueio."""
        if not self.cfg.get('bloquear_pc', True): return
        if OCULTO['ligado']:
            # v9.0: nada é bloqueado (o Procfit do conector está na área oculta); só o leitor do PC fica ligado.
            if not self.bloqueio.ativo:
                self.bloqueio.so_leitor = True; self.bloqueio.ligar()
                self.log(f'Leitor do PC ligado ({motivo}). O PC continua livre.')
            return
        if not self.bloqueio.ativo:
            self.bloqueio.so_leitor = False
            self.bloqueio.ligar(); self.log('PC BLOQUEADO (teclado e mouse). Emergência: Ctrl+Shift+F12 e a senha.')
        self.faixa_normal = f'PC BLOQUEADO — conector lançando {motivo}. Libera ao finalizar ou se der erro. Emergência: Ctrl+Shift+F12 + senha'
        self.fila.put(('faixa', self.faixa_normal))

    def aviso_emergencia(self, texto):
        """Chamado pelo bloqueio enquanto a senha é digitada; None volta a faixa normal."""
        self.fila.put(('faixa', texto or self.faixa_normal))

    def liberar(self, motivo):
        if self.bloqueio.ativo:
            self.bloqueio.desligar()
            self.log(f'Leitor do PC desligado ({motivo}).' if self.bloqueio.so_leitor else f'PC liberado ({motivo}).')
        self.fila.put(('faixa', ''))

    # --- login do Procfit pelo site (v8.13)
    def pedir_login(self, usuario, mensagem=None):
        """Pede usuário e senha na aba Romaneios e espera. O PC continua bloqueado (pedido da loja).
        Devolve (usuário, senha), ou None se a tela de login fechou (login feito direto no PC)."""
        site = self.site
        try:
            if not site: raise RuntimeError('sem site')
            site.login_pedir(usuario, mensagem)
        except Exception as e:
            return self.esperar_login_no_pc(f'não consegui pedir a senha no site: {e}')
        self.log('Pedi no site (aba Romaneios / Conferência de Transferência) o usuário e a senha do Procfit.' + (f' Aviso: {mensagem}' if mensagem else ''))
        faixa_antes = self.faixa_normal
        self.estado('Esperando o login do Procfit no site (aba Romaneios ou Conferência de Transferência)…')
        self.aviso_bandeja('Login do Procfit', 'Informe o usuário e a senha do Procfit no site (aba Romaneios ou Conferência de Transferência).')
        if self.bloqueio.ativo and not self.bloqueio.so_leitor:
            self.faixa_normal = 'PC BLOQUEADO — esperando o login do Procfit no site. Emergência: Ctrl+Shift+F12 + senha'
            self.fila.put(('faixa', self.faixa_normal))
        minutos = float(self.cfg.get('login_espera_min', 10)); fim = time.monotonic() + minutos * 60
        try:
            while not self.parar.is_set() and time.monotonic() < fim:
                if not self.procfit.tela_login():
                    self.log('A tela de login do Procfit fechou (login feito no PC).'); return None
                try: r = site.login_buscar()
                except Exception as e:
                    self.log(f'Não consegui buscar o login no site: {e}'); self.esperar(3); continue
                if not r.get('pedido'): raise Parada('O login do Procfit foi cancelado no site.')
                if r.get('senha'):
                    self.log('Login do Procfit recebido do site.')
                    return (r.get('usuario') or usuario), r['senha']
                self.esperar(2)
            if self.parar.is_set(): raise Parada('Conector desligado enquanto esperava o login do Procfit.')
            raise Parada(f'Ninguém informou o login do Procfit no site em {minutos:g} minutos.')
        finally:
            self.estado('Fazendo o login no Procfit…')
            if self.bloqueio.ativo and not self.bloqueio.so_leitor:
                self.faixa_normal = faixa_antes; self.fila.put(('faixa', self.faixa_normal))

    def esperar_login_no_pc(self, motivo):
        """Sem o pedido pelo site (ex.: site sem a V117): libera o PC, pede o login no próprio Procfit e espera
        a tela de login fechar. Depois bloqueia de novo e devolve None (login feito no PC)."""
        self.log(f'Login do Procfit: {motivo}. Liberando o PC para o login ser feito no Procfit.')
        faixa = self.faixa_normal; estava = self.bloqueio.ativo
        self.liberar('login do Procfit no PC')
        if OCULTO['ligado']:                              # v9.0: o login é feito pelo visualizador
            self.estado('Faça o login no Procfit do conector pela janela "Ver o Procfit do conector" (o conector espera).')
            self.aviso_bandeja('Login do Procfit', 'Faça o login no Procfit do conector pela janela que abriu (clique e digite nela).')
            self.fila.put(('visor', None))
        else:
            self.estado('Faça o login no Procfit aqui no PC (o conector espera).')
            self.aviso_bandeja('Login do Procfit', 'Faça o login no Procfit neste PC. O conector continua sozinho depois.')
        minutos = float(self.cfg.get('login_espera_min', 10)); fim = time.monotonic() + minutos * 60
        while not self.parar.is_set() and time.monotonic() < fim and self.procfit.tela_login(): time.sleep(1)
        if self.procfit.tela_login():
            raise Parada(f'O Procfit ficou na tela de login por {minutos:g} minutos. Faça o login no PC e toque em Retomar.')
        self.log('Login feito no PC. Bloqueando de novo e continuando.')
        time.sleep(3)
        if estava and self.pode_bloquear():
            self.bloqueio.ligar(); self.faixa_normal = faixa; self.fila.put(('faixa', faixa))
        return None

    def fim_login(self):
        if self.site: self.site.login_fim()

    def emergencia(self):
        self.log('EMERGÊNCIA: Ctrl+Shift+F12 + senha — PC liberado e conector desligado.')
        self.liberar('emergência'); self.parar.set(); self._responder('cancelar')

    # --- interface
    def log(self, texto):
        linha = f'{dt.datetime.now():%H:%M:%S} {texto}'
        self.fila.put(('log', linha))
        try:
            with self.arquivo_log.open('a', encoding='utf-8') as f: f.write(linha + '\n')
        except OSError:
            pass

    def log_est(self, texto):
        """v9.11: registro só do Estoque (aba própria e arquivo estoque_AAAAMMDD.log)."""
        linha = f'{dt.datetime.now():%H:%M:%S} {texto}'
        self.fila.put(('log_est', linha))
        try:
            with (PASTA / 'relatorios' / f'estoque_{dt.date.today():%Y%m%d}.log').open('a', encoding='utf-8') as f: f.write(linha + '\n')
        except OSError:
            pass

    def estado(self, texto):
        # v9.0: a dica do ícone é trocada pela thread da janela (a de trabalho está na área oculta).
        self.fila.put(('status', texto)); self.fila.put(('dica', texto))

    def aviso_bandeja(self, titulo_, texto):
        self.fila.put(('aviso', (titulo_, texto)))

    # --- bandeja (v8.5)
    def mostrar(self):
        self.root.deiconify(); self.root.state('normal'); self.root.lift()
        self.root.attributes('-topmost', True); self.root.after(300, lambda: self.root.attributes('-topmost', False))
        self.root.focus_force()

    def abrir_visor(self, qual='automacoes'):
        """v9.0: janela que mostra um Procfit escondido do conector ao vivo. v9.11: 'automacoes' ou 'estoque'."""
        v = self.visores.get(qual)
        if v and v.aberto:
            try: v.win.deiconify(); v.win.lift(); v.win.focus_force(); return
            except tk.TclError: pass
        try:
            v = self.visores[qual] = Visor(self, qual); v.win.lift(); v.win.focus_force()
            if qual == 'automacoes': self.visor = v
        except Exception as e:
            self.log(f'Não consegui abrir o visualizador do Procfit: {e}')

    def esconder(self):
        self.salvar_cfg(); self.root.withdraw()
        if not self.avisou_bandeja:
            self.avisou_bandeja = True
            self.bandeja.aviso('O Conector continua ligado',
                               'Ele fica no ícone perto do relógio (ícones ocultos). Clique nele para abrir; botão direito > Sair para desligar.')

    def alternar_inicio(self):
        try:
            iniciar_com_windows(self.v_inicio.get())
            self.log('Vai iniciar junto com o Windows (oculto, no ícone perto do relógio).' if self.v_inicio.get()
                     else 'Não inicia mais junto com o Windows.')
        except Exception as e:
            self.v_inicio.set(ATALHO_INICIO.exists())
            messagebox.showerror('Iniciar com o Windows', f'Não consegui alterar a inicialização: {e}')

    def drenar(self):
        try:
            while True:
                tipo, valor = self.fila.get_nowait()
                if tipo in ('log', 'log_est'):                 # v9.11: cores (erro em vermelho, pronto em verde)
                    t = self.txt if tipo == 'log' else self.txt_est
                    b = valor.lower()
                    tag = ('erro' if any(p in b for p in ('erro', 'não atualizado', 'não consegui', 'falhou', 'bloqueado', 'parada', 'cancelada'))
                           else 'ok' if any(p in b for p in ('pronto', 'feito', 'conferido', 'gravad')) else None)
                    t.insert('end', valor + '\n', tag or ()); t.see('end')
                    if int(t.index('end-1c').split('.')[0]) > 3000: t.delete('1.0', '500.0')   # não cresce sem fim
                elif tipo == 'status': self.status.set(valor)
                elif tipo == 'perguntar': self._mostrar_pergunta(*valor)
                elif tipo == 'faixa': self._faixa(valor)
                elif tipo == 'painel': self._desenhar_painel(valor)
                elif tipo == 'digitando':                       # v8.47: o que está sendo digitado no teclado do PC
                    if hasattr(self, 'pn_ultimo'):
                        if valor:
                            self.pn_ultimo.set(f'Digitando: {valor}▌   (Enter envia · Esc apaga · Ctrl+Enter finaliza)')
                            self.pn_ultimo_lbl.configure(bg='#1e3a8a')
                        else:
                            ult = self.ultimo_bipe
                            self.pn_ultimo.set(ult[0] if ult else 'Pronto para bipar.')
                            self.pn_ultimo_lbl.configure(bg=('#7f1d1d' if ult[1] else '#14532d') if ult else '#1f2937')
                elif tipo == 'dica':
                    try: self.bandeja.dica(valor)
                    except Exception: pass
                elif tipo == 'aviso':
                    try: self.bandeja.aviso(*valor)
                    except Exception: pass
                elif tipo == 'visor': self.abrir_visor()
                elif tipo == 'estoque_txt': self.v_estoque_txt.set('Estoque: ' + self._texto_estoque())   # v9.10
                elif tipo == 'painel_alternar': self.alternar_painel()
                elif tipo == 'mostrar': self.mostrar()
                elif tipo == 'sair': self.fechar()
                elif tipo == 'atualizar': self.pedir_reinicio('botão Atualizar')
        except queue.Empty:
            pass
        self.root.after(150, self.drenar)

    def _mostrar_pergunta(self, texto, opcoes):
        self.mostrar()
        self.pergunta.set(texto)
        for b in self.botoes.winfo_children(): b.destroy()
        for rotulo, valor in opcoes:
            ttk.Button(self.botoes, text=rotulo, command=lambda v=valor: self._responder(v)).pack(side='left', padx=3)
        self.root.deiconify(); self.root.lift()

    def _responder(self, valor):
        self.fila.put(('status', self.status.get()))
        self.pergunta.set('')
        for b in self.botoes.winfo_children(): b.destroy()
        self.decisao.put(valor)

    def perguntar(self, texto, opcoes):
        """Chamado pela thread de trabalho: libera o PC e espera um clique do operador."""
        self.liberar('aguardando sua resposta no conector')
        while not self.decisao.empty(): self.decisao.get_nowait()
        self.fila.put(('perguntar', (texto, opcoes)))
        while not self.parar.is_set():
            try: return self.decisao.get(timeout=0.3)
            except queue.Empty: pass
        return 'cancelar'

    def ler_opcoes(self):
        self.cfg['passo_a_passo'] = self.v_passo.get(); self.cfg['parar_antes_ctrl_g'] = self.v_parar.get()
        self.cfg['bloquear_pc'] = self.v_bloq.get()
        if hasattr(self, 'v_painel'): self.cfg['painel_bipes'] = bool(self.v_painel.get())

    def salvar_cfg(self):
        self.cfg.update(url=self.v_url.get().strip(), chave=self.v_chave.get().strip()); self.ler_opcoes()
        CONFIG.write_text(json.dumps(self.cfg, ensure_ascii=False, indent=1), 'utf-8')

    def ligar(self):
        self.salvar_cfg()
        if not re.fullmatch(r'[0-9a-fA-F]{64}', self.cfg['chave']):
            self.modal_config(); return                       # v8.44: abre o modal para colar a chave
        if self.rodando.is_set(): return
        self.parar.clear(); self.rodando.set()
        threading.Thread(target=self.trabalhar, daemon=True).start()

    def desligar(self):
        self.parar.set(); self._responder('cancelar'); self.liberar('conector desligado'); self.estado('Desligando…')

    # --- atualizar / reiniciar (v8.7)
    @staticmethod
    def _mtime():
        try: return Path(__file__).resolve().stat().st_mtime
        except OSError: return None

    def pedir_reinicio(self, motivo):
        self.reinicio_pendente = motivo
        if self.ocupado: self.log(f'Atualizar ({motivo}): vou reiniciar assim que terminar o lançamento em andamento.')
        self._tentar_reinicio()

    def _tentar_reinicio(self):
        if not self.reinicio_pendente or self.ocupado or self.estoque_rodando: return   # v9.10: nem no meio do Estoque
        self.log(f'Reiniciando o conector ({self.reinicio_pendente})…')
        self.reiniciar_ao_sair = True; self.fechar()

    def vigiar_atualizacao(self):
        """A cada 3 s: se o conector_romaneio.py foi trocado (nova versão), reinicia sozinho quando estiver livre."""
        try:
            m = self._mtime()
            if m and self.arquivo_mtime and m != self.arquivo_mtime and not self.reinicio_pendente:
                if time.time() - m >= 3:                           # espera o arquivo terminar de ser gravado
                    fonte = Path(__file__).resolve().read_text('utf-8-sig')   # v8.13: aceita arquivo com BOM
                    try:
                        compile(fonte, str(Path(__file__).resolve()), 'exec'); self.erro_versao = None
                        self.reinicio_pendente = 'nova versão do conector'
                        self.log('Nova versão do conector encontrada.')
                    except SyntaxError as e:
                        if self.erro_versao != m:
                            self.erro_versao = m
                            self.log(f'Nova versão do conector com erro (linha {e.lineno}); continuo na versão atual.')
            self._tentar_reinicio()
        except Exception as e:
            self.log(f'Não consegui verificar atualização: {e}')
        if not self.reiniciar_ao_sair: self.root.after(3000, self.vigiar_atualizacao)

    def fechar(self):
        try: self.estava_oculto = self.root.state() == 'withdrawn'
        except tk.TclError: self.estava_oculto = True
        self.salvar_cfg(); self.parar.set(); self.bloqueio.desligar()
        try: self.bandeja.remover()
        except Exception: pass
        self.root.destroy()

    def diagnostico(self):
        """Somente leitura: mostra o que o programa enxerga na tela do Procfit. v9.0: numa thread na área oculta."""
        threading.Thread(target=self._diagnostico, daemon=True).start()

    def _diagnostico(self):
        try:
            entrar_area_oculta()
            pf = Procfit(self.cfg, self.log); tela = pf.tela(frente=False); cp = pf.campos(tela)
            self.log('DIAGNÓSTICO (só leitura): ' + ', '.join(f'{k}={ler(h)!r}' for k, h in cp.items()))
            abas = [titulo(h) for h in filhos(tela) if cls(h) == 'TRzTabSheet' and visivel(h)]
            ed = pf.editor(tela)
            self.log(f'  aba visível: {abas}; célula em edição: {repr(ler(ed)) if ed else "nenhuma"}')
        except Exception as e:
            self.log(f'DIAGNÓSTICO: {e}')

    # --- trabalho
    def esperar(self, s):
        fim = time.monotonic() + s
        while time.monotonic() < fim and not self.parar.is_set(): time.sleep(0.1)

    def trabalhar(self):
        site = Site(self.cfg); pausado_msg = None; sem_site_desde = None
        self.site = site                                  # v8.13: usado para pedir o login do Procfit
        self.log(f'Ligado ({VERSAO}). Site: {site.url}')
        try:
            entrar_area_oculta()                           # v9.0: esta thread mexe só no Procfit da área oculta
            if OCULTO['ligado']:
                self.log(f'Procfit do conector: área de trabalho oculta "{OCULTO["nome"]}" '
                         f'({"já aberto" if Procfit.menus() or Procfit.tela_login() else "abre quando precisar"}).')
        except Exception as e:
            self.log(f'ERRO: {e}'); self.rodando.clear(); self.estado(f'Erro: {e}'); return
        try:
            while not self.parar.is_set():
                self.ler_opcoes()
                if not self.cfg['bloquear_pc']: self.liberar('opção de bloqueio desligada')
                try:
                    r = site.proximo(); sem_site_desde = None
                except Exception as e:
                    sem_site_desde = sem_site_desde or time.monotonic()
                    if time.monotonic() - sem_site_desde > 60: self.liberar('sem contato com o site há mais de 1 minuto')
                    self.estado(f'Sem contato com o site: {e}'); self.esperar(5); continue
                acao = r.get('acao')
                # v8.33: botão "Conferir no PC" no site → não bloqueia teclado/mouse até "Bloquear o PC de novo".
                bloq = r.get('bloquear_pc', True) is not False
                anterior = self.estado_bloq_site()
                if bloq != anterior:
                    self.log('Site: "Conferir no PC" — bloqueio do PC desligado.' if not bloq
                             else 'Site: "Bloquear o PC de novo" — bloqueio do PC ligado; vou conferir o que foi lançado no PC.')
                    self.estado_bloq_site(bloq)
                    # v8.35: ao religar, lê no Diverg. o que a pessoa lançou direto no Procfit e manda ao site.
                    if bloq: self.sincronizar_pc = True
                self.bloq_site = bloq
                if not bloq: self.liberar('Conferir no PC (botão no site)')
                ca = r.get('conferencia_ativa')
                if bloq and not r.get('pausado') and ca and ca.get('situacao') in ('aberta', 'finalizando'):
                    # v8.35: conferência em andamento → o PC fica bloqueado já (não só quando chega um item).
                    if not self.bloqueio.ativo: self.bloquear(f'a conferência do romaneio {ca.get("romaneio")}')
                    if getattr(self, 'sincronizar_pc', False): self.sincronizar(site, ca)
                # v8.45: o mesmo para a Conferência de Transferência: ao religar o bloqueio, lê o Divergências Romaneio
                # e o que foi lançado direto no Procfit vira bipagem no site.
                ta = r.get('transf_ativa')
                if bloq and not r.get('pausado') and ta and ta.get('situacao') in ('localizar', 'aberta', 'finalizando') \
                        and not self.bloqueio.ativo:
                    # v8.46: Conferência de Transferência em andamento → PC bloqueado já (o leitor do PC bipa e a
                    # janelinha aparece, como na Conferência de Romaneio).
                    self.bloquear(f'a Conferência de Transferência do romaneio {ta.get("romaneio")}')
                if bloq and not r.get('pausado') and ta and ta.get('situacao') == 'aberta' and getattr(self, 'sincronizar_pc', False):
                    self.ocupado = True
                    try: self.transf_sincronizar(site, ta)
                    finally: self.ocupado = False
                    continue                                       # a próxima ação pode ter mudado
                if r.get('pausado'):
                    self.liberar('conferência parada por erro')
                    if pausado_msg != r.get('mensagem'):
                        pausado_msg = r.get('mensagem'); self.log(f'Conferência parada no site: {pausado_msg}')
                    self.estado('Parado: resolva no Procfit e toque em Retomar no site.'); self.esperar(self.cfg['intervalo']); continue
                pausado_msg = None
                self.enviar_impressoras(site)                     # v8.20: lista de impressoras para o site
                if acao == 'nada':
                    if r.get('ativa') is False: self.liberar('nenhuma conferência em andamento')
                    if r.get('fila_pausada'):                    # v8.20: fila offline (pausada no site)
                        self.estado('Fila pausada no site — o PC está livre. Toque em "Enviar fila ao Conector" para continuar.')
                        self.esperar(self.cfg['intervalo']); continue
                    # v8.36: com "Conferir no PC" (PC livre) a pessoa está usando o Procfit: não troca a aba sozinho.
                    # v8.38: na Conferência de Transferência não volta para a aba da Checkout.
                    if r.get('ativa') and bloq and not r.get('transf'):   # v8.6: conferência em andamento -> aba da Conferência na frente
                        try:
                            if self.procfit.voltar_para_conferencia():
                                self.log('Voltei o Procfit para a aba "Conferencia de Rom. Transf (Checkout)".')
                            self.falha_voltar_aba = None
                        except Exception as e:
                            # v8.36: registra uma vez só (antes repetia a cada 3 s enquanto o Procfit estava ocupado).
                            if getattr(self, 'falha_voltar_aba', None) != str(e):
                                self.falha_voltar_aba = str(e)
                                self.log(f'Não consegui voltar para a aba da Conferência: {e} (tento de novo em silêncio)')
                    self.estado('Conferência em andamento — aguardando o próximo item do celular.' if r.get('ativa')
                                else 'Online — aguardando uma conferência no site.')
                    self.esperar(self.cfg['intervalo']); continue
                if acao == 'cadastrar_produto':                   # v9.3: EAN sem cadastro no site → Cadastro de Produtos
                    self.ocupado = True
                    try: self.cadastrar_produto(site, r.get('produto') or {})
                    finally: self.ocupado = False
                    continue
                if acao == 'itens_pendente':                      # v9.1: PC livre → itens dos pendentes sem lista
                    if not OCULTO['ligado']:
                        # Jeito antigo (Procfit da tela): não mexe no Procfit da pessoa só para isso.
                        self.estado('Online — aguardando uma conferência no site.'); self.esperar(self.cfg['intervalo']); continue
                    self.ocupado = True
                    try: self.buscar_itens_pendente(site, r['pendente'])
                    finally: self.ocupado = False
                    continue
                if acao == 'finalizar':                            # v8.42: bipes guardados do leitor do PC vão antes
                    try:
                        if self.enviar_guardados(site, r['conferencia']['id']): continue
                    except Exception as e:
                        self.log(f'Não consegui enviar os bipes guardados ({e}); tento de novo.'); self.esperar(3); continue
                self.ocupado = True
                try:
                    if str(acao).startswith('transf_'): self.transferencia(site, r); continue   # v8.38
                    if acao == 'fechar': self.cancelar_procfit(site, r['fechar']); continue
                    if acao == 'nota': self.gerar_nota(site, r['nota']); continue
                    if acao == 'ajuste': self.alterar_romaneio(site, r['ajuste']); continue
                    # v8.21: duas etapas — juntar (sem imprimir) e, depois que a pessoa visualiza no site, imprimir.
                    if acao in ('juntar_documentos', 'imprimir'): self.juntar_documentos(site, r['impressao']); continue
                    if acao == 'imprimir_documentos': self.imprimir_documentos(site, r['impressao']); continue
                    if acao == 'verificar_nfe': self.verificar_nfe(site, r['verificar']); continue
                    self.executar(site, r)
                finally:
                    self.ocupado = False
        finally:
            self.liberar('conector desligado'); self.rodando.clear(); self.estado('Desligado.'); self.log('Desligado.')

    # --- v9.3: produto bipado sem cadastro no site → lê no Cadastro de Produtos do Procfit e o site cadastra
    def cadastrar_produto(self, site, prod):
        ean, fila_id = str(prod.get('ean') or '').strip(), prod.get('id')
        if not ean or not fila_id: self.esperar(3); return
        if not OCULTO['ligado']:
            # Jeito antigo (Procfit da tela): não mexe no Procfit da pessoa só para isso.
            try: site.produto_procfit(fila_id, ean, erro='O Procfit do conector (oculto) está desligado.')
            except Exception: pass
            self.esperar(3); return
        self.estado(f'Buscando no Cadastro de Produtos do Procfit o EAN {ean} (sem cadastro no site)…')
        self.log(f'EAN {ean} sem cadastro no site: buscando no Cadastro de Produtos do Procfit.')
        try:
            dados = self.procfit.cadastro_por_ean(ean)
        except Exception as e:
            self.log(f'  Não consegui ler o EAN {ean} no Procfit: {e}')
            try: site.produto_procfit(fila_id, ean, erro=e)
            except Exception as e2: self.log(f'  (e não consegui avisar o site: {e2})')
            self.esperar(5 if isinstance(e, Travado) else 1); return
        try:
            r = site.produto_procfit(fila_id, ean, produto=dados)
        except Exception as e:
            self.log(f'  Li o EAN {ean} no Procfit, mas o site não aceitou: {e}'); self.esperar(3); return
        if dados:
            self.log(f'  Cadastrado no site: {dados["codigo_interno"]} · {dados["descricao"]} · Seção {dados["secao"] or "?"} · '
                     f'Grupo {dados["grupo"] or "?"}' + (f' ({r.get("itens")} item(ns) bipado(s) completado(s))' if r.get('itens') else '') + '.')
        else:
            self.log(f'  O EAN {ean} não está no Cadastro de Produtos do Procfit (o site avisa).')

    # --- v9.1: itens dos romaneios pendentes importados sem lista
    def buscar_itens_pendente(self, site, pend):
        """Lê os itens do romaneio na Transferência do Procfit (sem editar) e manda ao site. Se outra ação entrar na
        frente no site (conferência, nota, impressão…), para no meio e volta a este romaneio depois."""
        rom = str(pend.get('romaneio') or '').strip()
        if not rom: return
        self.estado(f'Buscando no Procfit os itens do romaneio pendente {rom}…')
        self.log(f'Romaneio pendente {rom} sem lista: buscando os itens na Transferência do Procfit.')
        prox = [0.0]

        def verificar():
            if self.parar.is_set(): raise Interrompido('conector desligado')
            if time.monotonic() < prox[0]: return
            prox[0] = time.monotonic() + 3
            try: r = site.tem_acao()
            except Exception: return                       # sem internet: segue lendo
            if r.get('acao'): raise Interrompido(r.get('motivo') or 'outra ação no site')

        t0 = time.monotonic()
        try:
            lista = self.procfit.transf_ler_todos(rom, verificar)
            r = site.itens_pendente(pend['id'], itens=lista)
            if r.get('ignorado'): self.log(f'  Itens do {rom} lidos, mas o site não guardou: {r["ignorado"]}.')
            else: self.log(f'  Romaneio {rom}: {len(lista)} produto(s), {sum(x["quantidade"] for x in lista)} unidade(s) '
                           f'enviados ao site ({time.monotonic() - t0:.0f} s).')
        except Interrompido as e:
            self.log(f'  Leitura dos itens do {rom} pausada ({e}). Volto a ela quando o PC ficar livre.')
        except Travado as e:
            self.log(f'  Procfit ocupado ao ler os itens do {rom} ({e}); tento de novo em seguida.'); self.esperar(5)
        except Exception as e:
            self.log(f'  Não consegui ler os itens do romaneio {rom}: {e}. O site tenta de novo em 30 minutos.')
            try: site.itens_pendente(pend['id'], erro=str(e))
            except Exception as e2: self.log(f'  Não consegui avisar o site do erro: {e2}')
            try:
                pp = pid(self.procfit.menus()[0]) if self.procfit.menus() else 0
                if pp: self.procfit.fechar_mensagens(pp)
            except Exception: pass

    # --- v8.32: conferência trocada no Procfit (mesmo romaneio, número novo depois de um erro)
    ARQ_TROCAS = PASTA / 'trocas_conferencia.json'

    def _trocas(self):
        try: return json.loads(self.ARQ_TROCAS.read_text(encoding='utf-8'))
        except Exception: return {}

    def aplicar_troca(self, conf):
        """Se o site ainda tem o número antigo, usa o novo que o conector já aceitou."""
        t = self._trocas().get(str(conf.get('id')))
        if t and str(conf.get('procfit_conferencia') or '') == t['antiga']:
            conf['procfit_conferencia'] = t['nova']
        return conf

    def trocar_conferencia(self, site, conf, antiga, nova):
        t = self._trocas(); t[str(conf['id'])] = {'antiga': antiga, 'nova': nova, 'romaneio': str(conf.get('romaneio'))}
        try: self.ARQ_TROCAS.write_text(json.dumps(t, ensure_ascii=False, indent=1), encoding='utf-8')
        except Exception as e: self.log(f'  Não consegui guardar a troca de conferência: {e}')
        try:
            site.resultado(conferencia_id=conf['id'], acao='conferencia', sucesso=True, procfit_conferencia=nova)
            self.log(f'  Site avisado: conferência {antiga} → {nova}.')
        except Exception as e:
            self.log(f'  O site não aceitou a troca de conferência ({e}); o conector segue usando a {nova}.')

    # --- v8.35: "Conferir no PC" → "Bloquear o PC de novo"
    ARQ_BLOQ = PASTA / 'bloqueio_site.json'

    def estado_bloq_site(self, novo=None):
        """Último estado do botão do site, guardado em arquivo (vale também depois de reiniciar o conector)."""
        if novo is None:
            try: return json.loads(self.ARQ_BLOQ.read_text(encoding='utf-8')).get('bloquear', True) is not False
            except Exception: return True
        try: self.ARQ_BLOQ.write_text(json.dumps({'bloquear': bool(novo)}), encoding='utf-8')
        except Exception as e: self.log(f'  Não consegui guardar o estado do bloqueio: {e}')

    def sincronizar(self, site, ca):
        """Lê o Diverg. da conferência aberta e manda ao site: o que foi lançado direto no Procfit vira item no site."""
        self.sincronizar_pc = False
        conf = self.aplicar_troca({'id': ca['id'], 'romaneio': ca.get('romaneio'), 'procfit_conferencia': ca.get('procfit_conferencia')})
        self.procfit.ao_trocar_conferencia = lambda c, a, n: self.trocar_conferencia(site, c, a, n)
        self.estado(f'Conferindo no Diverg. o que foi lançado no PC (romaneio {conf["romaneio"]})…')
        self.log(f'Conferindo no Diverg. os itens lançados no PC (romaneio {conf["romaneio"]}).')
        try:
            tela = self.procfit.tela(); self.procfit.conferir_tela(tela, conf)
            itens = self.procfit.ler_diverg(tela)
            try:
                r = site.resultado(conferencia_id=conf['id'], acao='sincronizar', sucesso=True, esperado=itens)
            except RuntimeError as e:
                if 'inválida' not in str(e): raise
                site.resultado(conferencia_id=conf['id'], acao='esperado', sucesso=True, esperado=itens)
                self.log('  O site ainda não tem a V138: só a lista do Diverg. foi atualizada.'); return
            menos = ', '.join('%s (-%s)' % (x['codigo_interno'], x['quantidade']) for x in (r.get('a_menos') or [])[:10])
            self.log(f'  Site atualizado: {r.get("adicionados", 0)} produto(s) lançado(s) no PC ({r.get("unidades", 0)} unidade(s)).'
                     + (f' A menos no Procfit que no site: {menos}.' if menos else ''))
        except Travado:
            self.sincronizar_pc = True; raise
        except Exception as e:
            self.log(f'  Não consegui conferir os itens lançados no PC: {e}')

    # --- v8.45: "Conferir no PC" → "Bloquear o PC de novo" na Conferência de Transferência
    def transf_sincronizar(self, site, ta, esperado=None):
        """Lê o Divergências Romaneio da Conferência de Transferência aberta (ou usa o já lido) e manda ao site:
        o que foi lançado direto no Procfit vira bipagem "lançado no PC". Devolve True se o site aceitou."""
        self.sincronizar_pc = False
        rom = ta.get('romaneio')
        try:
            if esperado is None and len(ta.get('recebimentos') or self._recebs(ta['id'])) > 1:
                # v8.47: vários Recebimentos → romaneio em branco na tela: não há Divergências Romaneio até a finalização
                # (que lê e traz o que foi lançado no PC).
                self.log('  Vários Recebimentos: o que foi lançado no PC vem para o site na finalização.'); return False
            if esperado is None:
                self.estado(f'Conferindo no Divergências Romaneio o que foi lançado no PC (romaneio {rom})…')
                self.log(f'Conferência de Transferência: conferindo os itens lançados no PC (romaneio {rom}).')
                self.bloquear(f'a leitura do Divergências Romaneio do romaneio {rom}', forcar=True)
                tela = self.procfit.tc_tela(); self.procfit.tc_conferir(tela, ta)
                esperado = self.procfit.tc_diverg(tela)
            r = site.transf(id=ta['id'], etapa='sincronizar', esperado=esperado)
            self.log(f'  Site atualizado: {r.get("adicionados", 0)} unidade(s) lançada(s) direto no PC viraram bipagem.'
                     + (f' {r["aviso"]}' if r.get('aviso') else ''))
            return True
        except Travado as e:
            self.sincronizar_pc = True                       # tenta de novo na próxima volta
            self.log(f'  Procfit travado ao conferir os itens lançados no PC ({e}); tento de novo.'); self.esperar(5)
        except Exception as e:
            if 'inválida' in str(e): self.log('  O site ainda não tem a V144: os itens lançados no PC não foram copiados para o site.')
            else: self.log(f'  Não consegui conferir os itens lançados no PC (transferência): {e}')
        return False

    def transf_etiqueta(self, t, it, envia):
        """v9.5: EAN bipado depois de etiqueta L → etiqueta de Lote e Validade no Procfit (gravada uma vez só: o número
        fica no site), impressão confirmada no site, etiqueta L (Codigo LV) lançada na F1-Coleta."""
        pf = self.procfit; ean, lote, val = str(it['codigo']), str(it['lote']).upper(), str(it['validade'])
        loja = re.sub(r'\D', '', str(t.get('loja') or self.cfg.get('transf_destino') or ''))
        if not loja: raise Parada('O site não mandou o número da loja para a etiqueta.')
        num = str(it.get('etiqueta_num') or '')
        if not num:
            self.estado(f'Fazendo a etiqueta do EAN {ean} (lote {lote}, validade {val})…')
            num = pf.etq_criar(ean, lote, val, loja)
            envia(etapa='etiqueta_gravada', item_id=it['id'], etiqueta_num=num)
        else:
            self.log(f'Etiqueta {num} do EAN {ean} já gravada antes: seguindo para a impressão.')
        if it.get('impressao') != 'impressa':
            def confirmar(impressora):
                envia(etapa='imprimir', item_id=it['id'], etiqueta_num=num, impressora=impressora)
                self.estado(f'Esperando confirmar no site a impressão da etiqueta {num} (EAN {ean})…')
                fim = time.monotonic() + float(self.cfg['etq_confirmar_espera_s'])
                while time.monotonic() < fim:
                    time.sleep(1.5)
                    try: r = envia(etapa='impressao_estado', item_id=it['id'])
                    except Exception as e: self.log(f'  Sem resposta do site sobre a impressão ({e}); tento de novo.'); continue
                    if r.get('impressao') == 'confirmada': return True
                    if r.get('impressao') == 'cancelada' or r.get('situacao') == 'cancelado': return False
                raise Parada(f'Ninguém confirmou no site a impressão da etiqueta {num}. Toque em Retomar para tentar de novo.')
            if not pf.etq_imprimir(num, confirmar):
                raise ItemRecusado(f'Impressão cancelada no site: a etiqueta {num} ficou gravada no Procfit sem imprimir e o item não foi lançado.')
            envia(etapa='impresso', item_id=it['id'])
        cod_l, ci = pf.etq_codigo_l(num)
        pf.sem_volta = False
        obs = pf.tc_item(t, {**it, 'codigo': cod_l}, ao_trocar=lambda rec: envia(etapa='recebimento', recebimento=rec))
        ci = getattr(pf, 'tc_ultimo_ci', None) or ci
        envia(etapa='item', item_id=it['id'], sucesso=True, etiqueta=cod_l,
              mensagem=f'Etiqueta {num} impressa: {cod_l} lançado na F1-Coleta.' + (f' {obs}' if obs else ''),
              **({'codigo_interno': ci} if ci else {}))
        self.log(f'  EAN {ean}: etiqueta {num} → {cod_l} lançado.')

    # --- v8.38: Conferência de Transferência (recebimento na loja)
    # v8.46: Recebimentos de cada conferência guardados também no PC (o site antigo, sem a V144, não os devolve).
    ARQ_RECEBS = PASTA / 'recebimentos_transf.json'

    def _recebs(self, conf_id, lista=None):
        try: dados = json.loads(self.ARQ_RECEBS.read_text(encoding='utf-8'))
        except Exception: dados = {}
        if lista is None: return dados.get(str(conf_id)) or []
        dados[str(conf_id)] = lista; dados = dict(list(dados.items())[-50:])
        try: self.ARQ_RECEBS.write_text(json.dumps(dados), encoding='utf-8')
        except Exception as e: self.log(f'  Não consegui guardar os Recebimentos: {e}')

    def transferencia(self, site, r):
        acao, t, it = r['acao'], dict(r['transf']), r.get('item')
        if not t.get('recebimentos') and t.get('id'): t['recebimentos'] = self._recebs(t['id'])
        rom = str(t.get('romaneio'))
        envia = lambda **c: site.transf(id=t['id'], **c)
        if acao == 'transf_fechar': return self.transf_fechar(t, envia)
        if acao == 'transf_reler': return self.transf_reler(t, envia)          # v8.56
        desc = {'transf_abrir': f'a Conferência de Transferência do romaneio {rom}',
                'transf_editar': f'a edição da Conferência de Transferência {t.get("procfit_conferencia")} (romaneio {rom})',
                'transf_item': f'o código {it and it.get("codigo")} (romaneio {rom})',
                'transf_finalizar': f'a finalização da Conferência de Transferência do romaneio {rom}'}.get(acao, acao)
        self.estado(f'Executando: {desc}'); self.log(f'Conferência de Transferência: {desc}.')
        self.bloquear(desc, forcar=(acao == 'transf_finalizar'))          # v8.45: gravar sempre com o PC bloqueado
        try:
            for tentativa in range(1, 4):
                self.procfit.sem_volta = False
                try:
                    if acao == 'transf_abrir': self.transf_abrir(t, envia)
                    elif acao == 'transf_editar':                                  # v9.7: ocorrência → editar pelo site
                        num = str(t.get('procfit_conferencia') or '')
                        esperado = self.procfit.tc_editar(num, rom)
                        envia(etapa='aberta', recebimento=t.get('recebimento'), procfit_conferencia=num, **({'esperado': esperado} if esperado else {}))
                        self.log(f'Conferência de Transferência {num} reaberta para edição (romaneio {rom}): bipe o que faltou no site.')
                    elif acao == 'transf_item' and it.get('lote'):                 # v9.5: etiqueta de Lote e Validade
                        try:
                            self.transf_etiqueta(t, it, envia)
                        except ItemRecusado as e:
                            self.log(f'  Etiqueta do código {it.get("codigo")} não feita: {e}')
                            envia(etapa='item', item_id=it['id'], sucesso=False, mensagem=str(e))
                    elif acao == 'transf_item':
                        try:
                            obs = self.procfit.tc_item(t, it, ao_trocar=lambda rec: envia(etapa='recebimento', recebimento=rec))
                            ci = getattr(self.procfit, 'tc_ultimo_ci', None)       # v9.4: produto da etiqueta L
                            envia(etapa='item', item_id=it['id'], sucesso=True, mensagem=obs, **({'codigo_interno': ci} if ci else {}))
                        except ItemRecusado as e:
                            self.log(f'  Código {it.get("codigo")} recusado pelo Procfit: {e}')
                            envia(etapa='item', item_id=it['id'], sucesso=False, mensagem=f'O Procfit recusou: {e}')
                    elif acao == 'transf_finalizar':
                        esperado, lidos, erro_aba = self.procfit.tc_finalizar(t)
                        # v8.45: o que foi lançado direto no Procfit ("Conferir no PC") entra nas bipagens do site.
                        self.transf_sincronizar(site, t, esperado)
                        r2 = envia(etapa='fim', esperado=esperado, mensagem=erro_aba, **({'lidos': lidos} if lidos is not None else {}),
                                   **({'recebimento': t['recebimento']} if len(t.get('recebimentos') or []) > 1 else {}))
                        self.log(f'Romaneio {rom} gravado na Conferencia de Transferência: '
                                 f'{r2.get("divergencias", 0)} produto(s) com divergência'
                                 + (f'; aba especial: {r2["aba"]["lancados"]} lançado(s), {r2["aba"]["recusados"]} não' if r2.get('aba') else '') + '.')
                        self.liberar('conferência de transferência gravada')
                    break
                except Travado as e:
                    # Só refaz um código que ainda não teve ENTER; abrir e gravar param para conferência no PC.
                    if acao != 'transf_item' or self.procfit.sem_volta or tentativa == 3: raise
                    self.esperar_destravar(site, str(e), desc)
                    self.log(f'Procfit voltou a responder: refazendo {desc} (tentativa {tentativa + 1}).')
        except Parada as e:
            self.liberar('erro'); self.log(f'PARADO (transferência): {e}')
            try: envia(etapa='erro', mensagem=str(e))
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')
        except Exception as e:
            self.liberar('erro'); self.log(f'ERRO inesperado (transferência): {e!r}')
            try: envia(etapa='erro', mensagem=f'Erro no programa do PC: {e}')
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')

    def transf_abrir(self, t, envia):
        rom = str(t['romaneio'])
        if not t.get('recebimento'):
            self.estado(f'Procurando o Recebimento do romaneio {rom} no Follow Up…')
            linhas = self.procfit.recebimentos(rom)
            if not linhas:
                raise Parada(f'O romaneio {rom} não aparece no Follow Up dos Romaneios (destino {self.cfg["transf_destino"]}, '
                             'do dia 1º do mês passado até hoje). Confira o número.')
            opcoes = [{'recebimento': re.sub(r'\D', '', x.get('recebimento', '')), 'nf': x.get('nf numero', ''), 'status': x.get('status', ''),
                       'data': x.get('data receb.', ''), 'registro': x.get('registro', '')} for x in linhas]
            com = [o for o in opcoes if o['recebimento']]
            if not com:
                raise Parada(f'O romaneio {rom} ainda não tem Recebimento no Follow Up ({", ".join(sorted({o["status"] for o in opcoes})) or "sem status"}). '
                             'A nota precisa ser recebida na loja antes da conferência.')
            unicos = sorted({o['recebimento'] for o in com}, key=int)
            if len(unicos) > 1:
                # v8.46 (pedido da loja): vários Recebimentos → bipa no MENOR, sem o romaneio; se o produto não pertencer,
                # troca o Estoque Recebimento; no fim põe o MAIOR com o romaneio e grava.
                t['recebimentos'] = unicos; t['recebimentos_follow'] = com; self._recebs(t['id'], unicos)
                self.log(f'  Romaneio {rom}: {len(unicos)} Recebimentos no Follow Up ({", ".join(unicos)}); '
                         f'começo no {unicos[0]}, sem o romaneio.')
            t['recebimento'] = unicos[0]
            if len(unicos) == 1: self.log(f'  Recebimento do romaneio {rom}: {t["recebimento"]} ({com[0]["status"]}).')
        varios = len(t.get('recebimentos') or []) > 1
        try:
            num = self.procfit.tc_abrir(t)
        except JaConferida as e:
            # O romaneio já tem conferência: ela está aberta (pelo Registro). Lê o que foi conferido (F1-Coleta) e o
            # Divergências; o site mostra e pergunta em qual mapa importar (ou nenhum). Nada é mudado no Procfit.
            num = e.args[0]; t['procfit_conferencia'] = num
            tela = self.procfit.tc_tela()
            lidos = self.procfit.tc_ler_coleta(tela)
            esperado = None
            try: esperado = self.procfit.tc_diverg(self.procfit.tc_tela())
            except Travado: raise
            except Parada as e2: self.log(f'  Divergências Romaneio da conferência {num} não lido: {e2}.')
            envia(etapa='ja_conferida', recebimento=t['recebimento'], procfit_conferencia=num, lidos=lidos,
                  **({'esperado': esperado} if esperado else {}))
            self.log(f'Romaneio {rom} já conferido na conferência {num}: {len(lidos)} linha(s) lida(s) e enviada(s) ao site.')
            self.liberar('romaneio já conferido: escolher o mapa no site'); return
        t['procfit_conferencia'] = num
        esperado = None
        if varios:                                       # sem o romaneio na tela, não há Divergências Romaneio ainda
            self.log('  Vários Recebimentos: a lista do romaneio aparece no site depois da finalização.')
        else:
            try: esperado = self.procfit.tc_diverg(self.procfit.tc_tela())
            except Travado: raise
            except Parada as e: self.log(f'  Não consegui espelhar os itens pelo Divergências Romaneio: {e}. Sigo sem a lista.')
        envia(etapa='aberta', recebimento=t['recebimento'], procfit_conferencia=num, **({'esperado': esperado} if esperado else {}),
              **({'recebimentos': t.get('recebimentos_follow') or [{'recebimento': x} for x in t['recebimentos']]} if varios else {}))
        self.log(f'Conferência de Transferência {num} pronta para receber os códigos (romaneio {rom}).')

    def transf_reler(self, t, envia):
        """v8.56: "Puxar divergência do Procfit" pedido no site (ocorrência): lê de novo e manda (etapa relida)."""
        rom, num = str(t.get('romaneio')), str(t.get('procfit_conferencia') or '')
        desc = f'a releitura da divergência do romaneio {rom} (conferência {num})'
        self.estado(f'Executando: {desc}'); self.log(f'Conferência de Transferência: {desc}.')
        self.bloquear(desc, forcar=True)
        try:
            esperado = self.procfit.tc_reler(num, rom)
            r2 = envia(etapa='relida', sucesso=True, esperado=esperado)
            n = r2.get('divergencias', 0)
            self.log(f'Romaneio {rom}: divergência lida de novo — ' + (f'{n} produto(s) ainda com diferença.' if n
                     else 'zerada: concluída no site sem ocorrência.'))
        except Exception as e:
            self.log(f'Não consegui puxar a divergência do romaneio {rom}: {e}')
            try: envia(etapa='relida', sucesso=False, mensagem=str(e))
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')
        finally:
            self.liberar('divergência lida de novo')

    def transf_fechar(self, t, envia):
        """Cancelada no site: X + Sim na Conferencia de Transferência, só se a tela estiver nesta conferência."""
        try:
            hs = [h for h in self.procfit._telas(Procfit.TRANSF_CONF) if visivel(h)]
            if not hs: envia(etapa='fechado', sucesso=True, mensagem='A tela não estava aberta: nada para cancelar.'); return
            num = re.sub(r'\D', '', ler(self.procfit.tc_campos(hs[0])['conferencia']))
            if not num or num != str(t.get('procfit_conferencia') or ''):
                envia(etapa='fechado', sucesso=True, mensagem=f'A tela estava em {("a conferência " + num) if num else "branco"}: não mexi.'); return
            self.bloquear(f'cancelar a Conferência de Transferência {num}', forcar=True)
            self.procfit.tc_cancelar(hs[0], f'a conferência {num} (romaneio {t.get("romaneio")})')
            self.log(f'Cancelado no site: X apertado na Conferencia de Transferência {num}.')
            envia(etapa='fechado', sucesso=True)
        except Exception as e:
            self.log(f'Não consegui cancelar a Conferencia de Transferência no Procfit: {e}')
            try: envia(etapa='fechado', sucesso=False, mensagem=str(e))
            except Exception: pass
        finally:
            self.liberar('cancelado no site')

    def executar(self, site, r):
        acao, conf, it = r['acao'], r['conferencia'], r.get('item')
        self.aplicar_troca(conf)
        self.procfit.ao_trocar_conferencia = lambda c, a, n: self.trocar_conferencia(site, c, a, n)
        base = {'conferencia_id': conf['id'], 'acao': acao}
        desc = {'abrir': (f'a correção do romaneio {conf["romaneio"]} (Diverg.)' if conf.get('editar')
                          else f'o romaneio {conf["romaneio"]} ({conf["volumes"]} volume(s))'),
                'apagar': f'apagar {it and it["quantidade"]} x {it and it["codigo"]} (linha {it and it.get("linha")})',
                'item': f'{it and it["quantidade"]} x {it and it["codigo"]}' + (f' (lote {it["lote"]})' if it and it.get('lote') else ''),
                'finalizar': f'a finalização do romaneio {conf["romaneio"]}'}.get(acao, acao)
        self.estado(f'Executando: {desc}')
        # Abrir não pede confirmação; itens só pedem no modo passo a passo.
        if acao == 'item' and self.cfg['passo_a_passo']:
            if self.perguntar(f'PASSO A PASSO — lançar {desc}?', [('Executar', 'ok'), ('Agora não', 'nao')]) != 'ok':
                self.log(f'Adiado pelo operador: {desc}.'); self.esperar(5); return
        if acao in ('abrir', 'item', 'apagar'): self.bloquear(desc)
        com_item = lambda: ({'item_id': it['id']} if acao in ('item', 'apagar') and it else {}) | (
            {'apagou': self.procfit.apagou} if acao == 'apagar' else {})
        if acao == 'abrir' and conf.get('puxar_itens') and self.cfg.get('puxar_itens_transferencia', True):
            # v8.23: romaneio novo (sem lista): lê os itens na Transferência e manda ao site antes de abrir a
            # conferência. Se não der, só avisa no log — a conferência abre do mesmo jeito.
            try:
                t0 = time.monotonic(); lista = self.procfit.transf_ler_todos(str(conf['romaneio']))
                r = site.itens_romaneio(conf['id'], lista)
                self.log(f'  Itens do romaneio {conf["romaneio"]} lidos na Transferência: {len(lista)} produto(s), '
                         f'{sum(x["quantidade"] for x in lista)} unidade(s), enviados ao site ({time.monotonic() - t0:.0f} s).'
                         + (f' Site: {r["ignorado"]}.' if r.get('ignorado') else ''))
            except Travado:
                raise
            except Exception as e:
                self.log(f'  Não consegui puxar os itens do romaneio {conf["romaneio"]} pela Transferência: {e}. Sigo sem a lista.')
                try:
                    pp = pid(self.procfit.menus()[0]) if self.procfit.menus() else 0
                    if pp: self.procfit.fechar_mensagens(pp)
                except Exception: pass
        try:
            for tentativa in range(1, 4):
                try:
                    if acao == 'abrir':
                        numero = self.procfit.abrir(conf)
                        site.resultado(**base, sucesso=True, procfit_conferencia=numero)
                    elif acao == 'item':
                        self.procfit.item(conf, it)
                        site.resultado(**base, sucesso=True, item_id=it['id'])
                    elif acao == 'apagar':
                        esperado = self.procfit.apagar(conf, it)
                        site.resultado(**base, sucesso=True, item_id=it['id'], esperado=esperado,
                                       mensagem=f'Linha {it.get("linha")} apagada no Procfit e conferida no Diverg.')
                        self.liberar('item apagado')
                    elif acao == 'finalizar':
                        self.bloquear(desc, forcar=True); self.finalizar(site, conf, base)
                    else:
                        self.log(f'Ação desconhecida: {acao}'); self.esperar(3)
                    break
                except Travado as t:
                    # v8.14: Procfit travado. Item ainda não gravado e finalização (confere se já gravou) são
                    # refeitos depois que ele voltar; abrir e item possivelmente gravado param para conferência.
                    if acao == 'item' and self.procfit.sem_volta:
                        raise Parada(f'{t} Ele travou DEPOIS de gravar a linha ({desc}): confira no Procfit se o item '
                                     'entrou antes de tocar em Retomar (Reenviar pode duplicar).') from None
                    if acao not in ('item', 'finalizar') or tentativa == 3: raise
                    self.esperar_destravar(site, str(t), desc)
                    if acao == 'item': self.procfit.descartar_linha(it.get('modo'))
                    self.log(f'Procfit voltou a responder: refazendo {desc} (tentativa {tentativa + 1}).')
        except Parada as e:
            self.liberar('erro'); self.log(f'PARADO: {e}'); self.procfit.linha_pronta = False
            try: site.resultado(**base, sucesso=False, mensagem=str(e), **com_item())
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')
        except Exception as e:
            self.liberar('erro'); self.log(f'ERRO inesperado: {e!r}'); self.procfit.linha_pronta = False
            try: site.resultado(**base, sucesso=False, mensagem=f'Erro no programa do PC: {e}', **com_item())
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')

    def esperar_destravar(self, site, motivo, desc):
        """v8.14: espera o Procfit voltar a responder (até "travado_espera_min" minutos), com o PC bloqueado.
        Consulta o site de tempos em tempos só para continuar "online" (a resposta é ignorada aqui)."""
        minutos = float(self.cfg.get('travado_espera_min', 10))
        self.log(f'Procfit travado durante {desc} ({motivo}). Esperando ele voltar (até {minutos:g} min)…')
        self.estado(f'Procfit travado — esperando ele voltar para continuar {desc}…')
        fim = time.monotonic() + minutos * 60; ping = 0; seguidas = 0
        while time.monotonic() < fim:
            if self.parar.is_set(): raise Parada('Conector desligado enquanto esperava o Procfit destravar.')
            seguidas = seguidas + 1 if self.procfit.responde() else 0
            if seguidas >= 3:                                 # respondeu 3 vezes seguidas: voltou de verdade
                self.procfit.esperar_aguarde(pid(self.procfit.menus()[0])); time.sleep(1); return
            if time.monotonic() - ping > 15:
                ping = time.monotonic()
                try: site.proximo()
                except Exception: pass
            time.sleep(1)
        raise Parada(f'O Procfit ficou travado por mais de {minutos:g} minutos durante {desc}. Confira o PC e toque em Retomar.')

    def gerar_nota(self, site, nota):
        """v8.4: lança os romaneios na Geração de Notas do Faturamento do Depósito; finalizar a nota é manual."""
        roms = nota.get('romaneios') or []
        self.estado(f'Gerando nota: {len(roms)} romaneio(s)…')
        try:
            site.nota(nota_id=nota['id'], etapa='inicio')
        except Exception as e:
            self.log(f'Não consegui marcar a nota como iniciada: {e}'); self.esperar(5); return
        self.bloquear(f'a nota com {len(roms)} romaneio(s)', forcar=True)
        try:
            dados = self.procfit.nota(roms) or {}
            dep = f' Depósito Faturamento {dados["deposito_faturamento"]}.' if dados.get('deposito_faturamento') else ''
            fim = (' Processar S/N marcado e nota gravada (Ctrl+G). O formulário de retirada está na aba Retiradas.'
                   if dados.get('gravada') else ' Finalize a nota manualmente no Procfit.')
            site.nota(nota_id=nota['id'], etapa='fim', sucesso=True, **dados,
                      mensagem=f'{len(roms)} romaneio(s) lançado(s) na Geração de Notas.{dep}{fim}')
            self.liberar('nota gravada' if dados.get('gravada') else 'nota lançada — finalize manualmente')
            self.log('Nota: ' + ('gravada com Ctrl+G.' if dados.get('gravada') else 'romaneios lançados. Avisei o site para finalizar manualmente.'))
        except Exception as e:
            self.liberar('erro na nota')
            msg = str(e) if isinstance(e, Parada) else f'Erro no programa do PC: {e!r}'
            self.log(f'PARADO (nota): {msg}')
            try: site.nota(nota_id=nota['id'], etapa='fim', sucesso=False, mensagem=msg)
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')

    # --- v8.20: impressoras, Motivo da NF-e (StandBy) e Imprimir documentos
    def enviar_impressoras(self, site, forcar=False):
        """Manda a lista de impressoras do PC ao site (ao ligar e a cada 10 min)."""
        if not forcar and time.monotonic() - getattr(self, '_impressoras_em', -1e9) < 600: return
        self._impressoras_em = time.monotonic()
        try:
            lista, padrao = impressoras_do_pc()
            site.impressoras(lista, padrao)
        except Exception as e:
            self.log(f'Não consegui mandar a lista de impressoras ao site: {e}')

    def verificar_nfe(self, site, ver):
        """Lê o Motivo da NF de Faturamento do 1º romaneio do Depósito. "104-Lote processado" = pronto para a
        retirada e os documentos; outro = StandBy (o site mostra o Motivo)."""
        rom, dep = str(ver.get('romaneio') or ''), ver.get('deposito_faturamento') or '?'
        self.estado(f'Verificando a NF-e do Depósito de Faturamento {dep}…')
        try: site.nfe(nota_id=ver['nota_id'], etapa='inicio')
        except Exception as e: self.log(f'Não consegui marcar a verificação da NF-e: {e}'); self.esperar(5); return
        self.bloquear(f'a verificação da NF-e do Depósito {dep}', forcar=True)
        try:
            if not rom and not ver.get('deposito_faturamento'): raise Parada('O Depósito não tem romaneio nem número.')
            dados = self.procfit.motivo_nfe(rom, ver.get('deposito_faturamento'))
            fat = dados.get('faturamento') or ''
            if ver.get('deposito_faturamento') and fat and fat != str(ver['deposito_faturamento']):
                raise Parada(f'A NF do romaneio {rom} é do Depósito Faturamento {fat}, não do {ver["deposito_faturamento"]}. Confira no Procfit.')
            site.nfe(nota_id=ver['nota_id'], etapa='fim', sucesso=True, motivo=dados.get('motivo') or '',
                     mensagem=f'NF {dados.get("numero")} (registro {dados.get("registro")}): {dados.get("motivo") or "sem Motivo"}.')
            self.liberar('NF-e verificada')
            self.log(f'Depósito {dep}: Motivo "{dados.get("motivo")}" → ' + ('pronto.' if str(dados.get('motivo')).startswith('104') else 'StandBy.'))
        except Exception as e:
            self.liberar('erro ao verificar a NF-e')
            msg = str(e) if isinstance(e, Parada) else f'Erro no programa do PC: {e!r}'
            self.log(f'PARADO (verificar NF-e): {msg}')
            try: site.nfe(nota_id=ver['nota_id'], etapa='fim', sucesso=False, mensagem=msg)
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')

    def _pdf_juntado(self, imp_id):
        return Path(self.cfg.get('pasta_impressao') or (PASTA / 'impressao')) / f'juntado_{imp_id}.pdf'

    def limpar_pdfs_antigos(self):
        """v8.22: apaga deste PC os PDFs da pasta de impressão com mais de 24 h (o site guarda o PDF juntado até
        imprimir e o apaga 24 h depois da impressão; se o PC precisar dele de novo, baixa do site)."""
        base = Path(self.cfg.get('pasta_impressao') or (PASTA / 'impressao'))
        if not base.is_dir(): return
        limite = time.time() - 24 * 3600
        for f in base.rglob('*.pdf'):
            try:
                if f.stat().st_mtime < limite: f.unlink()
            except OSError: pass

    def juntar_documentos(self, site, imp):
        """v8.21 (1ª etapa): para cada Depósito (na ordem do site) e cada romaneio dele, coleta TODOS os arquivos —
        Romaneio Inverso em PDF e NF-e (confere o Motivo 104 e o Depósito) —, junta num PDF só (Romaneio Inverso 1 >
        NF-e 1 > …) e sobe para o site. NÃO imprime: a pessoa visualiza no site e só então aperta Imprimir."""
        deps = imp.get('depositos') or []
        total = sum(len(d.get('romaneios') or []) for d in deps)
        self.limpar_pdfs_antigos()
        self.estado(f'Juntando documentos: {len(deps)} Depósito(s), {total} romaneio(s)…')
        try: site.impressao(id=imp['id'], etapa='inicio')
        except Exception as e: self.log(f'Não consegui marcar os documentos como iniciados: {e}'); self.esperar(5); return
        self.log(f'Juntar documentos: {len(deps)} Depósito(s), {total} romaneio(s) (sem imprimir).')
        base = Path(self.cfg.get('pasta_impressao') or (PASTA / 'impressao'))
        self.bloquear(f'a coleta dos documentos de {total} romaneio(s)', forcar=True)
        standby = None; feitos = 0; arquivos = []
        try:
            pf = self.procfit
            junto = str(self._pdf_juntado(imp['id']))
            # v8.21.1: "Tentar de novo" depois de falhar só o envio ao site: o PDF deste pedido já está juntado
            # (há menos de 2 h) → não busca tudo de novo no Procfit, só reenvia.
            if os.path.exists(junto) and os.path.getsize(junto) > 0 and time.time() - os.path.getmtime(junto) < 7200:
                deps = []; self.log(f'  PDF deste pedido já juntado ({os.path.basename(junto)}); só reenvio ao site.')
            for d in deps:
                dep = str(d.get('deposito_faturamento') or ('siga' if d.get('siga') else 'sem-deposito')); pasta = base / dep; pasta.mkdir(parents=True, exist_ok=True)
                for rom in [str(x) for x in d.get('romaneios') or []]:
                    feitos += 1
                    try: site.impressao(id=imp['id'], etapa='progresso', progresso=f'Romaneio {feitos} de {total}: {rom} (Depósito {dep})')
                    except Exception: pass
                    inv = str(pasta / f'{rom}_romaneio.pdf'); pf.docs_romaneio_pdf(rom, inv)
                    if d.get('siga'):
                        # v8.53: romaneio do Siga (nota feita fora do Procfit) → só o Romaneio Inverso, sem NF-e.
                        self.log(f'  Romaneio {rom} é do Siga: só o Romaneio Inverso (sem NF-e).')
                        arquivos.append(inv); continue
                    h, dados = pf.docs_nf(rom, ja_aberto=True)
                    if not str(dados.get('motivo')).startswith('104'):
                        standby = {'nota_id': d['nota_id'], 'motivo': dados.get('motivo') or ''}
                        raise Parada(f'A NF-e do romaneio {rom} (Depósito {dep}) está com o Motivo "{dados.get("motivo")}", '
                                     'não "104-Lote processado". O Depósito voltou para StandBy; nada foi juntado nem impresso.')
                    if d.get('deposito_faturamento') and dados.get('faturamento') and dados['faturamento'] != dep:
                        raise Parada(f'A NF do romaneio {rom} é do Depósito Faturamento {dados["faturamento"]}, não do {dep}.')
                    nf = str(pasta / f'{rom}_nfe.pdf'); pf.docs_nf_pdf(h, rom, dados['registro'], nf)
                    arquivos += [inv, nf]
            # Todos os arquivos coletados: só agora junta (na ordem) e sobe o PDF para o site visualizar.
            if arquivos: paginas = juntar_pdfs(arquivos, junto)
            else:
                from pypdf import PdfReader
                paginas = len(PdfReader(junto).pages)
            self.log(f'  {paginas} página(s) juntadas em {os.path.basename(junto)}; enviando ao site para visualizar.')
            site.subir_pdf(site.impressao(id=imp['id'], etapa='upload')['url'], junto)
            site.impressao(id=imp['id'], etapa='pronta', paginas=paginas,
                           mensagem=f'{paginas} página(s) juntadas ({total} romaneio(s)). Visualize e escolha a impressora.')
            self.liberar('documentos juntados'); self.log(f'Documentos juntados ({paginas} páginas); esperando Imprimir no site.')
        except Exception as e:
            self.liberar('erro ao juntar os documentos')
            msg = str(e) if isinstance(e, Parada) else f'Erro no programa do PC: {e!r}'
            self.log(f'PARADO (juntar documentos): {msg}')
            try: site.impressao(id=imp['id'], etapa='fim', sucesso=False, mensagem=msg, **({'standby': standby} if standby else {}))
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')

    def imprimir_documentos(self, site, imp):
        """v8.21 (2ª etapa): a pessoa visualizou o PDF juntado e apertou Imprimir no site → um trabalho só na impressora."""
        impressora = imp.get('impressora') or ''; arq = self._pdf_juntado(imp['id'])
        self.limpar_pdfs_antigos()
        self.estado(f'Imprimindo documentos em "{impressora}"…')
        try: site.impressao(id=imp['id'], etapa='imprimindo')
        except Exception as e: self.log(f'Não consegui marcar a impressão como iniciada: {e}'); self.esperar(5); return
        try:
            if impressora not in impressoras_do_pc()[0]: raise Parada(f'A impressora "{impressora}" não está mais neste PC.')
            if not arq.exists():                          # PC reiniciado / pasta limpa: baixa o PDF do site
                if not imp.get('url_pdf'): raise Parada('O PDF juntado não está neste PC nem no site. Descarte e junte de novo.')
                arq.parent.mkdir(parents=True, exist_ok=True); site.baixar_pdf(imp['url_pdf'], str(arq))
            paginas = imprimir_pdf(str(arq), impressora)
            site.impressao(id=imp['id'], etapa='fim', sucesso=True, mensagem=f'{paginas} página(s) enviadas para {impressora}.')
            self.log(f'Documentos enviados para "{impressora}" ({paginas} páginas).')
        except Exception as e:
            msg = str(e) if isinstance(e, Parada) else f'Erro no programa do PC: {e!r}'
            self.log(f'PARADO (imprimir documentos): {msg}')
            try: site.impressao(id=imp['id'], etapa='fim', sucesso=False, mensagem=msg)
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')

    def alterar_romaneio(self, site, aj):
        """v8.19: Diverg. de item sem estoque / quantidade errada → altera o romaneio na "Transferencia de Produtos
        entre Estoque" (excluir a linha ou trocar a Quantidade), grava (✓ / Ctrl+G), confere reabrindo o romaneio e
        relê o Diverg. na Conferência de Rom. (lupa → Consulta, sem lápis). Sem diferença = Finalizado no site."""
        self.aplicar_troca(aj)                                   # v8.32
        rom = str(aj.get('romaneio') or ''); itens = aj.get('itens') or []
        self.estado(f'Alterando o romaneio {rom} ({len(itens)} produto(s))…')
        try:
            site.ajuste(id=aj['id'], etapa='inicio')
        except Exception as e:
            self.log(f'Não consegui marcar a alteração como iniciada: {e}'); self.esperar(5); return
        self.log(f'Alterar o romaneio {rom}: ' + '; '.join(f'{x.get("produto")} → {"excluir" if int(x.get("qtde_nova") or 0) == 0 else x.get("qtde_nova")}' for x in itens))
        self.bloquear(f'a alteração do romaneio {rom}', forcar=True)
        try:
            pf = self.procfit
            feitos = pf.ajustar(rom, itens)
            pf.transf_gravar(rom, itens)
            # Gravado: lê o Diverg. na Conferência de Rom. (lupa, sem lápis) e manda ao site.
            try:
                esperado = pf.diverg_do_romaneio(rom, re.sub(r'\D', '', str(aj.get('procfit_conferencia') or '')))
            except Parada as e:
                site.ajuste(id=aj['id'], etapa='fim', sucesso=True, gravado=True,
                            mensagem=f'Romaneio {rom} alterado e gravado ({"; ".join(feitos)}), mas não consegui ler o Diverg. '
                                     f'na Conferência de Rom.: {e}')
                self.liberar('romaneio alterado e gravado'); self.log(f'Romaneio {rom} gravado; Diverg. não lido: {e}')
                return
            # O Diverg. só lista os produtos COM diferença (conferência real de 03/12/2026: 2 itens certos → 0 linhas):
            # vazio = sem divergência = Finalizado, igual ao Finalizar normal.
            div = tem_divergencia(esperado)
            resumo = ', '.join(f'{i["produto"]}: conferido {i["conf"]} de {i["qtde"]}'
                               for i in esperado if float(i['qtde']) != float(i['conf']))
            site.ajuste(id=aj['id'], etapa='fim', sucesso=True, gravado=True, esperado=esperado, divergencia=div,
                        mensagem=f'Romaneio {rom} alterado e gravado ({"; ".join(feitos)}). Diverg. relido na Conferência de Rom.: '
                                 + (f'ainda há diferença ({resumo}).' if div else 'sem diferença — romaneio Finalizado.'))
            self.liberar('romaneio alterado e gravado')
            self.log(f'Romaneio {rom} alterado e gravado: {"; ".join(feitos)}. Diverg.: {"COM diferença" if div else "sem diferença"}.')
        except Exception as e:
            self.liberar('erro ao alterar o romaneio')
            msg = str(e) if isinstance(e, Parada) else f'Erro no programa do PC: {e!r}'
            self.log(f'PARADO (alterar romaneio): {msg}')
            try: site.ajuste(id=aj['id'], etapa='fim', sucesso=False, mensagem=msg)
            except Exception as e2: self.log(f'Não consegui avisar o site: {e2}')

    def cancelar_procfit(self, site, f):
        """v8.9: conferência ou nota cancelada no site → X (Cancelar) no Procfit; avisa o site do resultado."""
        alvo = f.get('alvo'); oque = f'a conferência do romaneio {f.get("romaneio")}' if alvo == 'conferencia' else 'a nota'
        self.estado(f'Cancelado no site: apertando o X para {oque}…')
        self.log(f'Cancelado no site: apertando o X (Cancelar) no Procfit para {oque}.')
        self.bloquear(f'o X (Cancelar) de {oque}', forcar=True)
        try:
            ok, msg = True, self.procfit.cancelar(alvo) or ''
        except Parada as e:
            ok, msg = False, str(e); self.log(f'PARADO (X): {msg}')
        except Exception as e:
            ok, msg = False, f'Erro no programa do PC: {e!r}'; self.log(f'ERRO no X: {msg}')
        finally:
            self.liberar('cancelado no site')
        try: site.fechado(alvo=alvo, id=f['id'], sucesso=ok, mensagem=msg)
        except Exception as e2:
            self.log(f'Não consegui avisar o site: {e2}'); self.esperar(5)

    def finalizar(self, site, conf, base):
        """Só aqui o Diverg. é lido: ESC, Diverg. (seta azul / X), depois ✓ (Ctrl+G)."""
        pf = self.procfit; tela = pf.tela(); pf.conferir_tela(tela, conf)
        pf.esc(tela)                                  # descarta a linha vazia deixada pelo último TAB
        esperado = pf.ler_diverg(tela); div = tem_divergencia(esperado)
        site.resultado(acao='esperado', conferencia_id=conf['id'], sucesso=True, esperado=esperado)
        resumo = '\n'.join(f'  {i["produto"]} {i["descricao"][:40]}: conferido {i["conf"]} de {i["qtde"]}'
                           for i in esperado if float(i['qtde']) != float(i['conf'])) or '  (sem diferenças)'
        self.log(('COM DIVERGÊNCIA:\n' if div else 'Sem divergência.\n') + resumo)
        if self.cfg['parar_antes_ctrl_g']:
            r = self.perguntar(f'Romaneio {conf["romaneio"]}: {"COM DIVERGÊNCIA" if div else "sem divergência"}. '
                               'Confira a tela do Procfit. Gravar agora (✓ / Ctrl+G)?',
                               [('Gravar (✓)', 'gravar'), ('Já gravei no PC', 'manual')])
            if r == 'cancelar':
                self.log('Conector desligado antes da gravação; o romaneio continua "Finalizando" no site.'); return
            if r == 'manual':
                site.resultado(**base, sucesso=True, divergencia=div, mensagem='Gravado manualmente no PC.')
                self.log('Registrado no site como gravado manualmente.'); return
            tela = pf.tela()
        pf.gravar(tela, edicao=bool(conf.get('editar')))
        site.resultado(**base, sucesso=True, divergencia=div)
        self.liberar('romaneio finalizado')
        self.log(f'Romaneio {conf["romaneio"]} gravado ({"Diverg." if div else "Finalizado"}).')


k.CloseHandle.argtypes = [wt.HANDLE]

def pegar_trava():
    """Um conector só. Devolve a trava, ou None se já houver outro aberto."""
    h = k.CreateMutexW(None, False, 'Local\\ConectorProcfitRomaneio')
    if ctypes.get_last_error() == 183 or k.GetLastError() == 183:             # ERROR_ALREADY_EXISTS
        k.CloseHandle(h); return None
    return h

def main():
    trava = pegar_trava()
    if trava is None and '--reiniciando' in sys.argv:          # v8.7: espera o conector antigo terminar de fechar
        fim = time.monotonic() + 30
        while trava is None and time.monotonic() < fim: time.sleep(0.5); trava = pegar_trava()
    if trava is None:
        # Se já houver um aberto (ex.: iniciou com o Windows), só mostra a janela dele.
        h = u.FindWindowW(CLASSE_BANDEJA, None)
        if h: u.PostMessageW(h, WM_MOSTRAR, 0, 0)
        return
    root = tk.Tk(); app = App(root); root.mainloop()
    if app.reiniciar_ao_sair:
        oculto = app.estava_oculto
        k.CloseHandle(trava)
        subprocess.Popen([str(pythonw()), str(Path(__file__).resolve()), '--reiniciando'] + (['--oculto'] if oculto else []),
                         cwd=str(PASTA), creationflags=0x00000008 | 0x00000200, close_fds=True)   # DETACHED | NEW_PROCESS_GROUP

if __name__ == '__main__':
    try:
        main()
    except Exception:
        (PASTA / 'relatorios').mkdir(exist_ok=True)       # com pythonw não há console: o erro fica registrado aqui
        (PASTA / 'relatorios' / 'erro_ao_iniciar.log').write_text(traceback.format_exc(), 'utf-8')
        raise
