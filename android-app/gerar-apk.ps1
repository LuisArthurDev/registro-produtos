# Gera o APK assinado e copia para public/app/validades.apk (download pelo site).
# Ferramentas portáteis em %USERPROFILE%\android-build (JDK, SDK, chave de assinatura).
# Antes de gerar uma versão nova: aumente versionCode/versionName em app/build.gradle
# e NAME em BuildConfigVersion.java.
$ErrorActionPreference = 'Stop'
$tools = "$env:USERPROFILE\android-build"
$env:JAVA_HOME = "$tools\jdk"
$env:ANDROID_HOME = "$tools\sdk"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
Set-Location $PSScriptRoot
Set-Content local.properties ("sdk.dir=" + ($env:ANDROID_HOME -replace '\\', '/')) -Encoding ascii
$ErrorActionPreference = 'Continue'  # avisos do compilador vão para stderr e não são erro
& .\gradlew.bat assembleRelease --console=plain
$ErrorActionPreference = 'Stop'
if ($LASTEXITCODE -ne 0) { throw "Falha ao gerar o APK" }
$apk = "app\build\outputs\apk\release\app-release.apk"
$dest = Join-Path $PSScriptRoot "..\public\app"
New-Item -ItemType Directory -Force $dest | Out-Null
Copy-Item $apk (Join-Path $dest "validades.apk") -Force
Write-Host "APK pronto: $((Resolve-Path (Join-Path $dest 'validades.apk')).Path)"
