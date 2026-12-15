# Gera public\conector\Instalar-Conector-base.exe (sem chave). O site cola a chave da loja no fim na hora do download.
# Rodar sempre que o conector_romaneio.py mudar:  powershell -ExecutionPolicy Bypass -File conector\gerar-instalador.ps1
$ErrorActionPreference = 'Stop'
$aqui = Split-Path -Parent $MyInvocation.MyCommand.Path
$saida = Join-Path (Split-Path -Parent $aqui) 'public\conector'
$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { throw "Compilador C# do .NET 4 não encontrado em $csc" }

$tmp = Join-Path $env:TEMP ('conector-instalador-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $tmp | Out-Null
try {
    $arquivos = 'conector_romaneio.py', 'conector.ico', 'INICIAR.bat', 'LEIA-ME.txt'
    foreach ($a in $arquivos) { if (-not (Test-Path (Join-Path $aqui $a))) { throw "Falta conector\$a" } }
    New-Item -ItemType Directory -Force $saida | Out-Null
    # Opção A: o instalador NÃO leva os arquivos embutidos (o antivírus bloqueava o .exe com pacote dentro).
    # Os arquivos vão soltos em public\conector\pacote.zip; o instalador os baixa do site na hora.
    $pacote = Join-Path $saida 'pacote.zip'
    if (Test-Path $pacote) { Remove-Item $pacote }
    Compress-Archive -Path ($arquivos | ForEach-Object { Join-Path $aqui $_ }) -DestinationPath $pacote
    $exe = Join-Path $saida 'Instalar-Conector-base.exe'
    $ref = '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', '/r:System.Management.dll', '/r:System.Web.Extensions.dll',
           '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll'
    & $csc /nologo /target:winexe /optimize+ /platform:anycpu /codepage:65001 "/out:$exe" "/win32manifest:$(Join-Path $aqui 'instalador.manifest')" `
        "/win32icon:$(Join-Path $aqui 'conector.ico')" @ref (Join-Path $aqui 'instalador.cs')
    if ($LASTEXITCODE -ne 0) { throw "csc falhou ($LASTEXITCODE)" }
    $versao = (Select-String -Path (Join-Path $aqui 'conector_romaneio.py') -Pattern "VERSAO = '([^']+)'").Matches[0].Groups[1].Value
    Set-Content -Path (Join-Path $saida 'versao.txt') -Value $versao -Encoding ascii
    "Gerado: $exe ($([math]::Round((Get-Item $exe).Length/1KB)) KB) com $versao"
} finally { Remove-Item -Recurse -Force $tmp }
