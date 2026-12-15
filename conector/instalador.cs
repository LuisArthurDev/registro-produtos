// Instalador do Conector Procfit (V170). Compilado pelo csc do .NET Framework 4 que já vem no Windows
// (conector\gerar-instalador.ps1). O site cola no fim do .exe a configuração da loja (site + chave):
//   [exe][CFGCONECTOR1][json][tamanho com 10 dígitos][CFGFIM]
// O instalador põe o Conector em Arquivos de Programas\Conector Procfit, deixa a pasta gravável pelos usuários (o
// Conector grava config, registros e se atualiza sozinho), cria os atalhos (Inicializar e Menu Iniciar), registra em
// "Aplicativos instalados" para desinstalar e abre o Conector sem privilégio de administrador.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Management;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

static class Instalador
{
    const string NOME = "Conector Procfit";
    const string CHAVE_REG = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\ConectorProcfit";
    static Form janela; static Label texto;

    static string Pasta { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), NOME); } }
    static string PastaAntiga { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"ConectorProcfit\Conector_Procfit_Romaneio"); } }
    static string AtalhoInicio { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Startup), NOME + ".lnk"); } }
    static string AtalhoMenu { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), NOME + ".lnk"); } }

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        try
        {
            if (args.Length > 0 && args[0].ToLowerInvariant() == "/desinstalar") return Desinstalar();
            return Instalar();
        }
        catch (Exception e)
        {
            MessageBox.Show("Não consegui terminar: " + e.Message, NOME, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    // ------------------------------------------------------------------ configuração colada pelo site
    static int InicioDaConfig(byte[] b)
    {
        string fim = Encoding.ASCII.GetString(b, Math.Max(0, b.Length - 6), Math.Min(6, b.Length));
        if (fim != "CFGFIM" || b.Length < 28) return -1;
        int tam;
        if (!int.TryParse(Encoding.ASCII.GetString(b, b.Length - 16, 10), out tam) || tam <= 0 || tam > b.Length - 28) return -1;
        int ini = b.Length - 16 - tam - 12;
        return Encoding.ASCII.GetString(b, ini, 12) == "CFGCONECTOR1" ? ini : -1;
    }

    static Dictionary<string, object> LerConfigColada(out byte[] exeLimpo)
    {
        byte[] b = File.ReadAllBytes(Application.ExecutablePath);
        int ini = InicioDaConfig(b);
        exeLimpo = b;
        if (ini < 0) return null;
        exeLimpo = new byte[ini]; Array.Copy(b, exeLimpo, ini);
        int tam = int.Parse(Encoding.ASCII.GetString(b, b.Length - 16, 10));
        string json = Encoding.UTF8.GetString(b, ini + 12, tam);
        return new JavaScriptSerializer().DeserializeObject(json) as Dictionary<string, object>;
    }

    // ------------------------------------------------------------------ janela de progresso
    static void AbrirJanela()
    {
        janela = new Form();
        janela.Text = "Instalando o " + NOME; janela.Width = 520; janela.Height = 170;
        janela.FormBorderStyle = FormBorderStyle.FixedDialog; janela.MaximizeBox = false; janela.MinimizeBox = false;
        janela.StartPosition = FormStartPosition.CenterScreen; janela.ControlBox = false;
        try { janela.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
        texto = new Label(); texto.Left = 18; texto.Top = 18; texto.Width = 470; texto.Height = 50; texto.Font = new Font("Segoe UI", 10);
        ProgressBar barra = new ProgressBar(); barra.Left = 18; barra.Top = 80; barra.Width = 470; barra.Style = ProgressBarStyle.Marquee;
        janela.Controls.Add(texto); janela.Controls.Add(barra);
    }
    static void Passo(string s) { janela.BeginInvoke((Action)(() => texto.Text = s)); }
    static T NaTela<T>(Func<T> f) { return (T)janela.Invoke(f); }
    static DialogResult Pergunta(string s, MessageBoxButtons b, MessageBoxIcon i)
    {
        return NaTela(() => MessageBox.Show(janela, s, NOME, b, i));
    }

    // ------------------------------------------------------------------ instalar
    static int Instalar()
    {
        byte[] exeLimpo;
        Dictionary<string, object> cfgSite = null;
        try { cfgSite = LerConfigColada(out exeLimpo); } catch { exeLimpo = File.ReadAllBytes(Application.ExecutablePath); }
        string loja = cfgSite != null && cfgSite.ContainsKey("loja") ? Convert.ToString(cfgSite["loja"]) : "";
        string aviso = cfgSite == null
            ? "Este instalador veio SEM a chave da loja (baixe pelo Painel Conferente → Configurações).\nInstalar assim mesmo? A chave pode ser colocada depois no Conector.\n\n"
            : "Instalar o " + NOME + " da loja " + loja + "?\n\n";
        aviso += "Pasta: " + Pasta + "\nEle vai abrir junto com o Windows.\n\nSe o Conector estiver aberto, ele é fechado e aberto de novo: não instale no meio de um romaneio.";
        if (MessageBox.Show(aviso, NOME, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) != DialogResult.OK) return 2;

        AbrirJanela();
        int resultado = 1; string final = null; bool erro = false;
        Thread t = new Thread(() =>
        {
            try { final = Trabalho(cfgSite, exeLimpo); resultado = final == null ? 2 : 0; }
            catch (Exception e) { final = "Não consegui terminar: " + e.Message; erro = true; }
            janela.BeginInvoke((Action)(() => janela.Close()));
        });
        t.SetApartmentState(ApartmentState.STA);
        janela.Shown += (s, e) => t.Start();
        Application.Run(janela);
        if (final != null) MessageBox.Show(final, NOME, MessageBoxButtons.OK, erro ? MessageBoxIcon.Error : MessageBoxIcon.Information);
        return resultado;
    }

    static string Trabalho(Dictionary<string, object> cfgSite, byte[] exeLimpo)
    {
        Passo("Procurando o Python 3…");
        string python = AcharPython();
        if (python == null)
        {
            if (Pergunta("O Python 3 não está instalado neste PC e o Conector precisa dele.\n\nAbrir a página de download? Na instalação marque \"Add python.exe to PATH\" e depois rode este instalador de novo.",
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) == DialogResult.Yes)
                Process.Start("https://www.python.org/downloads/windows/");
            return null;
        }
        string pythonw = Path.Combine(Path.GetDirectoryName(python), "pythonw.exe");
        if (!File.Exists(pythonw)) pythonw = python;

        Passo("Conferindo o Pillow (imagens do Ver Procfit)…");
        string saida;
        if (Rodar(python, "-c \"import PIL\"", out saida) != 0)
        {
            Passo("Instalando o Pillow (pode levar 1 minuto)…");
            Rodar(python, "-m pip install --disable-pip-version-check pillow", out saida);
        }

        Passo("Fechando o Conector aberto (se houver)…");
        FecharConector();

        Passo("Baixando o Conector do site…");
        if (cfgSite == null || !cfgSite.ContainsKey("url") || string.IsNullOrEmpty(Convert.ToString(cfgSite["url"])))
            return "Este instalador precisa ser baixado pelo Painel Conferente → Configurações (ele vem com o endereço do site e a chave da loja).";
        string site = Convert.ToString(cfgSite["url"]).TrimEnd('/');
        Directory.CreateDirectory(Pasta);
        string py = Path.Combine(Pasta, "conector_romaneio.py");
        if (File.Exists(py)) File.Copy(py, py + "." + DateTime.Now.ToString("yyyyMMdd_HHmmss") + ".bak", true);
        string zipTmp = Path.Combine(Path.GetTempPath(), "conector-pacote-" + Guid.NewGuid().ToString("N") + ".zip");
        try
        {
            // TLS 1.1/1.2 (o .NET 4.0 vem com TLS 1.0): necessário para https.
            ServicePointManager.SecurityProtocol = (SecurityProtocolType)768 | (SecurityProtocolType)3072;
            using (WebClient w = new WebClient())
            {
                w.Headers.Add("User-Agent", "ConectorProcfitInstalador");
                w.DownloadFile(site + "/conector/pacote.zip", zipTmp);
            }
            using (ZipArchive zip = ZipFile.OpenRead(zipTmp))
                foreach (ZipArchiveEntry e in zip.Entries)
                    if (e.Name != "") e.ExtractToFile(Path.Combine(Pasta, e.Name), true);
        }
        catch (Exception ex)
        {
            return "Não consegui baixar o Conector de\n" + site + "/conector/pacote.zip\n(" + ex.Message + ")\n\nVeja se o PC tem internet e tente de novo.";
        }
        finally { try { if (File.Exists(zipTmp)) File.Delete(zipTmp); } catch { } }
        // Os usuários do PC podem gravar na pasta: config, registros e a atualização automática do Conector.
        Rodar("icacls", "\"" + Pasta + "\" /grant *S-1-5-32-545:(OI)(CI)M /T /Q", out saida);

        // Quem já usava o Conector na pasta antiga (AppData) leva as configurações, o login do Estoque e o estado.
        string cfgArq = Path.Combine(Pasta, "config.json");
        if (!File.Exists(cfgArq) && Directory.Exists(PastaAntiga))
        {
            Passo("Trazendo as configurações do Conector antigo…");
            foreach (string f in Directory.GetFiles(PastaAntiga))
            {
                string ext = Path.GetExtension(f).ToLowerInvariant();
                string dest = Path.Combine(Pasta, Path.GetFileName(f));
                if ((ext == ".json" || ext == ".dat") && !File.Exists(dest)) File.Copy(f, dest);
            }
        }

        Passo("Gravando a configuração da loja…");
        JavaScriptSerializer js = new JavaScriptSerializer();
        Dictionary<string, object> cfg = null;
        if (File.Exists(cfgArq)) { try { cfg = js.DeserializeObject(File.ReadAllText(cfgArq, Encoding.UTF8)) as Dictionary<string, object>; } catch { } }
        if (cfg == null) cfg = new Dictionary<string, object>();
        if (cfgSite != null)
        {
            if (cfgSite.ContainsKey("url")) cfg["url"] = cfgSite["url"];
            if (cfgSite.ContainsKey("chave")) cfg["chave"] = cfgSite["chave"];
        }
        string exe = cfg.ContainsKey("procfit_exe") ? Convert.ToString(cfg["procfit_exe"]) : "";
        if (exe == "" || !File.Exists(exe))
        {
            exe = AcharProcfit();
            if (exe == null)
                exe = NaTela(() =>
                {
                    MessageBox.Show(janela, "Não achei o Procfit neste PC. Na próxima janela, escolha o PROCFIT BUSINESS SUITE.EXE.", NOME, MessageBoxButtons.OK, MessageBoxIcon.Information);
                    OpenFileDialog d = new OpenFileDialog(); d.Title = "Onde está o Procfit?"; d.Filter = "Procfit (*.exe)|*.exe";
                    return d.ShowDialog(janela) == DialogResult.OK ? d.FileName : null;
                });
            if (exe != null) cfg["procfit_exe"] = exe;
        }
        File.WriteAllText(cfgArq, js.Serialize(cfg), new UTF8Encoding(false));

        Passo("Criando os atalhos (Inicializar e Menu Iniciar)…");
        string icone = Path.Combine(Pasta, "conector.ico");
        CriarAtalho(AtalhoInicio, pythonw, "\"" + py + "\" --oculto", icone);
        CriarAtalho(AtalhoMenu, pythonw, "\"" + py + "\"", icone);

        Passo("Registrando para poder desinstalar…");
        string desinst = Path.Combine(Pasta, "Desinstalar.exe");
        File.WriteAllBytes(desinst, exeLimpo);
        // O desinstalador roda como administrador: só administradores podem trocá-lo.
        Rodar("icacls", "\"" + desinst + "\" /inheritance:r /grant:r *S-1-5-32-544:F *S-1-5-18:F *S-1-5-32-545:RX /Q", out saida);
        using (RegistryKey k = Registry.LocalMachine.CreateSubKey(CHAVE_REG))
        {
            k.SetValue("DisplayName", NOME);
            k.SetValue("DisplayIcon", icone);
            k.SetValue("Publisher", "Painel Conferente");
            k.SetValue("InstallLocation", Pasta);
            k.SetValue("UninstallString", "\"" + desinst + "\" /desinstalar");
            k.SetValue("NoModify", 1, RegistryValueKind.DWord);
            k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        }

        Passo("Abrindo o Conector…");
        // Pelo Explorer o Conector abre como o usuário comum, não como administrador.
        Process.Start("explorer.exe", "\"" + AtalhoMenu + "\"");
        return "Pronto! O " + NOME + " foi instalado em\n" + Pasta + "\n\nEle abre junto com o Windows e fica no ícone perto do relógio."
            + (cfgSite == null ? "\n\nFalta a chave: abra o Conector → Configurações → Site e chave." : "")
            + (cfg.ContainsKey("procfit_exe") ? "" : "\n\nFalta indicar o Procfit: sem ele o Conector não consegue trabalhar.");
    }

    // ------------------------------------------------------------------ desinstalar
    static int Desinstalar()
    {
        if (MessageBox.Show("Desinstalar o " + NOME + "?\n\nAs configurações, a chave da loja e o login do Estoque deste PC também são apagados.",
            NOME, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return 2;
        FecharConector();
        foreach (string a in new[] { AtalhoInicio, AtalhoMenu }) try { if (File.Exists(a)) File.Delete(a); } catch { }
        try { Registry.LocalMachine.DeleteSubKeyTree(CHAVE_REG, false); } catch { }
        // O desinstalador está dentro da pasta: quem apaga é um cmd, depois que ele fecha.
        ProcessStartInfo p = new ProcessStartInfo("cmd.exe", "/c timeout /t 3 /nobreak >nul & rmdir /s /q \"" + Pasta + "\"");
        p.CreateNoWindow = true; p.UseShellExecute = false; Process.Start(p);
        MessageBox.Show(NOME + " desinstalado.", NOME, MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 0;
    }

    // ------------------------------------------------------------------ ajudantes
    static int Rodar(string exe, string argumentos, out string saida)
    {
        saida = "";
        try
        {
            ProcessStartInfo p = new ProcessStartInfo(exe, argumentos);
            p.CreateNoWindow = true; p.UseShellExecute = false; p.RedirectStandardOutput = true; p.RedirectStandardError = true;
            using (Process pr = Process.Start(p))
            {
                string erro = "";
                Thread te = new Thread(() => { erro = pr.StandardError.ReadToEnd(); }); te.Start();
                saida = pr.StandardOutput.ReadToEnd();
                if (!pr.WaitForExit(600000)) { try { pr.Kill(); } catch { } return -1; }
                te.Join(5000);
                return pr.ExitCode;
            }
        }
        catch { return -1; }
    }

    static string AcharPython()
    {
        string s;
        foreach (string[] c in new[] { new[] { "py", "-3 -c \"import sys;print(sys.executable)\"" }, new[] { "python", "-c \"import sys;print(sys.version_info[0]==3 and sys.executable or '')\"" } })
            if (Rodar(c[0], c[1], out s) == 0)
            {
                string caminho = s.Trim();
                if (caminho != "" && File.Exists(caminho)) return caminho;
            }
        string progs = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Programs\Python");
        foreach (string raiz in new[] { progs, Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles) })
            if (Directory.Exists(raiz))
                foreach (string d in Directory.GetDirectories(raiz, "Python3*"))
                    if (File.Exists(Path.Combine(d, "python.exe"))) return Path.Combine(d, "python.exe");
        return null;
    }

    static string AcharProcfit()
    {
        List<string> pastas = new List<string> {
            Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
            Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory) };
        foreach (string p in pastas)
        {
            if (!Directory.Exists(p)) continue;
            foreach (string f in Directory.GetFiles(p))
            {
                string nome = Path.GetFileName(f).ToUpperInvariant();
                if (!nome.Contains("PROCFIT")) continue;
                if (nome.EndsWith(".EXE")) return f;
                if (nome.EndsWith(".LNK"))
                {
                    string alvo = AlvoDoAtalho(f);
                    if (alvo != null && alvo.ToUpperInvariant().EndsWith(".EXE") && File.Exists(alvo)) return alvo;
                }
            }
        }
        foreach (string f in new[] { @"C:\Procfit\PROCFIT BUSINESS SUITE.EXE", @"C:\pbs\PROCFIT BUSINESS SUITE.EXE", @"C:\Procfit Business Suite\PROCFIT BUSINESS SUITE.EXE" })
            if (File.Exists(f)) return f;
        return null;
    }

    static void FecharConector()
    {
        try
        {
            using (ManagementObjectSearcher q = new ManagementObjectSearcher("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name LIKE 'py%'"))
                foreach (ManagementObject o in q.Get())
                {
                    string cmd = Convert.ToString(o["CommandLine"]);
                    if (cmd.IndexOf("conector_romaneio.py", StringComparison.OrdinalIgnoreCase) < 0) continue;
                    try { Process.GetProcessById(Convert.ToInt32(o["ProcessId"])).Kill(); } catch { }
                }
            Thread.Sleep(1500);
        }
        catch { }
    }

    static object Shell() { return Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell")); }
    static object Chamar(object o, string nome, BindingFlags tipo, params object[] a) { return o.GetType().InvokeMember(nome, tipo, null, o, a); }

    static void CriarAtalho(string caminho, string alvo, string argumentos, string icone)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(caminho));
        object lnk = Chamar(Shell(), "CreateShortcut", BindingFlags.InvokeMethod, caminho);
        Chamar(lnk, "TargetPath", BindingFlags.SetProperty, alvo);
        Chamar(lnk, "Arguments", BindingFlags.SetProperty, argumentos);
        Chamar(lnk, "WorkingDirectory", BindingFlags.SetProperty, Pasta);
        if (File.Exists(icone)) Chamar(lnk, "IconLocation", BindingFlags.SetProperty, icone);
        Chamar(lnk, "Description", BindingFlags.SetProperty, "Conector Procfit - Painel Conferente");
        Chamar(lnk, "Save", BindingFlags.InvokeMethod);
    }

    static string AlvoDoAtalho(string lnk)
    {
        try { return Convert.ToString(Chamar(Chamar(Shell(), "CreateShortcut", BindingFlags.InvokeMethod, lnk), "TargetPath", BindingFlags.GetProperty)); }
        catch { return null; }
    }
}
