package br.com.vconferencia.validades;

import android.Manifest;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/**
 * App "casca": abre a página de lançamentos publicada no Vercel.
 * Todo o conteúdo vem do site; atualizar o site atualiza o app.
 */
public class MainActivity extends Activity {

    private static final String HOST = "vconferencia.vercel.app";
    private static final String START_URL = "https://" + HOST + "/lancamentos.html";

    private static final int REQ_CAMERA = 10;
    private static final int REQ_STORAGE = 11;
    private static final int REQ_FILE = 20;

    private WebView web;
    private PermissionRequest pendingPermission;
    private ValueCallback<Uri[]> fileCallback;

    // Intercepta downloads de blob:/data: (gerados por JavaScript) e manda para o app salvar.
    private static final String DOWNLOAD_HOOK =
        "(function(){if(window.__appDl)return;window.__appDl=1;" +
        "var rv=URL.revokeObjectURL.bind(URL);URL.revokeObjectURL=function(u){setTimeout(function(){rv(u)},60000)};" +
        "function send(h,n){n=n||'';" +
        " if(h.indexOf('data:')===0){AppNativo.salvar(h,n);return true}" +
        " if(h.indexOf('blob:')===0){fetch(h).then(function(r){return r.blob()}).then(function(b){" +
        "  var fr=new FileReader();fr.onload=function(){AppNativo.salvar(fr.result,n)};fr.readAsDataURL(b)" +
        " }).catch(function(e){AppNativo.erro(String(e))});return true}" +
        " return false}" +
        "function isDl(h){return h&&(h.indexOf('blob:')===0||h.indexOf('data:')===0)}" +
        "document.addEventListener('click',function(e){var a=e.target&&e.target.closest&&e.target.closest('a[href]');" +
        " if(a&&isDl(a.href)&&send(a.href,a.getAttribute('download'))){e.preventDefault();e.stopImmediatePropagation()}},true);" +
        "var oc=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){" +
        " if(isDl(this.href)&&send(this.href,this.getAttribute('download')))return;return oc.apply(this,arguments)};" +
        "})();";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        web.setBackgroundColor(0xFF090F1C);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setTextZoom(100);
        s.setUserAgentString(s.getUserAgentString() + " ValidadesApp/" + BuildConfigVersion.NAME);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, true);

        web.addJavascriptInterface(new Ponte(), "AppNativo");
        web.setWebViewClient(new Cliente());
        web.setWebChromeClient(new Chrome());
        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) ->
            baixarHttp(url, userAgent, contentDisposition, mimeType));

        if (savedInstanceState != null) {
            web.restoreState(savedInstanceState);
        } else {
            web.loadUrl(START_URL);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (web != null) web.destroy();
        super.onDestroy();
    }

    // ---------- Navegação ----------

    private class Cliente extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri u = request.getUrl();
            String scheme = u.getScheme() == null ? "" : u.getScheme();
            if (("https".equals(scheme) || "http".equals(scheme)) && HOST.equalsIgnoreCase(u.getHost())) {
                return false; // continua dentro do app
            }
            if ("blob".equals(scheme) || "data".equals(scheme) || "about".equals(scheme)) return false;
            abrirFora(u);
            return true;
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap favicon) {
            view.evaluateJavascript(DOWNLOAD_HOOK, null);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            view.evaluateJavascript(DOWNLOAD_HOOK, null);
            CookieManager.getInstance().flush();
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) mostrarErro(view);
        }
    }

    private void mostrarErro(WebView view) {
        String html = "<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>" +
            "<style>body{margin:0;height:100vh;display:grid;place-items:center;background:#090f1c;color:#d8f7f5;" +
            "font:16px system-ui,sans-serif;text-align:center}a{display:inline-block;margin-top:18px;padding:12px 22px;" +
            "border-radius:10px;background:#2ed3c6;color:#062024;font-weight:700;text-decoration:none}</style></head>" +
            "<body><div><div style='font-size:42px'>&#9672;</div><p>Sem conexão com o servidor.<br>Confira a internet e tente de novo.</p>" +
            "<a href='" + START_URL + "'>Tentar novamente</a></div></body></html>";
        view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
    }

    private void abrirFora(Uri u) {
        try {
            Intent i = "intent".equals(u.getScheme())
                ? Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME)
                : new Intent(Intent.ACTION_VIEW, u);
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "Não foi possível abrir o link.", Toast.LENGTH_SHORT).show();
        }
    }

    // ---------- Câmera e arquivos ----------

    private class Chrome extends WebChromeClient {
        @Override
        public void onPermissionRequest(final PermissionRequest request) {
            runOnUiThread(() -> {
                boolean querCamera = false;
                for (String r : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r)) querCamera = true;
                }
                if (!querCamera) { request.deny(); return; }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                } else {
                    pendingPermission = request;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                }
            });
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (fileCallback != null) fileCallback.onReceiveValue(null);
            fileCallback = callback;
            try {
                Intent i = params.createIntent();
                if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) {
                    i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                }
                startActivityForResult(i, REQ_FILE);
            } catch (ActivityNotFoundException e) {
                fileCallback = null;
                Toast.makeText(MainActivity.this, "Nenhum app para escolher arquivos.", Toast.LENGTH_SHORT).show();
                return false;
            }
            return true;
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE && fileCallback != null) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    result = new Uri[n];
                    for (int k = 0; k < n; k++) result[k] = data.getClipData().getItemAt(k).getUri();
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            fileCallback.onReceiveValue(result);
            fileCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        boolean ok = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (requestCode == REQ_CAMERA && pendingPermission != null) {
            if (ok) pendingPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else {
                pendingPermission.deny();
                Toast.makeText(this, "Sem permissão de câmera o leitor de código não funciona.", Toast.LENGTH_LONG).show();
            }
            pendingPermission = null;
        } else if (requestCode == REQ_STORAGE) {
            Toast.makeText(this, ok ? "Permissão concedida. Toque em baixar novamente." : "Sem permissão para salvar arquivos.", Toast.LENGTH_LONG).show();
        }
    }

    // ---------- Downloads ----------

    private boolean precisaPermissaoArmazenamento() {
        if (Build.VERSION.SDK_INT >= 29) return false;
        if (checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED) return false;
        requestPermissions(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQ_STORAGE);
        return true;
    }

    private void baixarHttp(String url, String userAgent, String contentDisposition, String mimeType) {
        if (url.startsWith("blob:") || url.startsWith("data:")) {
            String nome = URLUtil.guessFileName(url, contentDisposition, mimeType);
            web.evaluateJavascript(DOWNLOAD_HOOK + "(function(){var h=" + jsString(url) + ";" +
                "if(h.indexOf('data:')===0){AppNativo.salvar(h," + jsString(nome) + ");return}" +
                "fetch(h).then(function(r){return r.blob()}).then(function(b){var fr=new FileReader();" +
                "fr.onload=function(){AppNativo.salvar(fr.result," + jsString(nome) + ")};fr.readAsDataURL(b)})" +
                ".catch(function(e){AppNativo.erro(String(e))})})();", null);
            return;
        }
        if (precisaPermissaoArmazenamento()) return;
        try {
            String nome = URLUtil.guessFileName(url, contentDisposition, mimeType);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url));
            r.setMimeType(mimeType);
            String cookies = CookieManager.getInstance().getCookie(url);
            if (cookies != null) r.addRequestHeader("Cookie", cookies);
            r.addRequestHeader("User-Agent", userAgent);
            r.setTitle(nome);
            r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, nome);
            ((DownloadManager) getSystemService(DOWNLOAD_SERVICE)).enqueue(r);
            Toast.makeText(this, "Baixando " + nome + "…", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            abrirFora(Uri.parse(url));
        }
    }

    private static String jsString(String v) {
        return "'" + v.replace("\\", "\\\\").replace("'", "\\'").replace("\n", "\\n") + "'";
    }

    private class Ponte {
        @JavascriptInterface
        public void salvar(String dataUrl, String nome) {
            runOnUiThread(() -> salvarDataUrl(dataUrl, nome));
        }

        @JavascriptInterface
        public void erro(String msg) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "Falha no download: " + msg, Toast.LENGTH_LONG).show());
        }

        @JavascriptInterface
        public String versao() {
            return BuildConfigVersion.NAME;
        }
    }

    private void salvarDataUrl(String dataUrl, String nome) {
        try {
            int virgula = dataUrl.indexOf(',');
            String cab = dataUrl.substring(5, virgula); // depois de "data:"
            String mime = cab.split(";")[0];
            if (mime.isEmpty()) mime = "application/octet-stream";
            byte[] bytes = cab.contains(";base64")
                ? Base64.decode(dataUrl.substring(virgula + 1), Base64.DEFAULT)
                : Uri.decode(dataUrl.substring(virgula + 1)).getBytes("UTF-8");
            if (nome == null || nome.trim().isEmpty()) nome = URLUtil.guessFileName("arquivo", null, mime);
            nome = nome.replaceAll("[\\\\/:*?\"<>|]", "_");

            if (Build.VERSION.SDK_INT >= 29) {
                ContentValues cv = new ContentValues();
                cv.put(MediaStore.Downloads.DISPLAY_NAME, nome);
                cv.put(MediaStore.Downloads.MIME_TYPE, mime);
                cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (uri == null) throw new IllegalStateException("sem acesso a Downloads");
                try (OutputStream os = getContentResolver().openOutputStream(uri)) { os.write(bytes); }
            } else {
                if (precisaPermissaoArmazenamento()) return;
                File dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                dir.mkdirs();
                try (OutputStream os = new FileOutputStream(new File(dir, nome))) { os.write(bytes); }
            }
            Toast.makeText(this, "Salvo em Downloads: " + nome, Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(this, "Não foi possível salvar o arquivo: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }
}
