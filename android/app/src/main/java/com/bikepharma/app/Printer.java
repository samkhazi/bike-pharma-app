package com.bikepharma.app;

import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Bills and rate cards: the phone's own print screen (a printer, or Save as PDF). */
final class Printer {
    private final MainActivity a;
    private WebView page; // kept until the next print, as the print screen still reads it

    Printer(MainActivity a) {
        this.a = a;
    }

    void print(String html, String title) {
        final String job = title == null || title.trim().isEmpty() ? "Bike Pharma" : "Bike Pharma - " + title.trim();
        if (page != null) page.destroy();
        final WebView w = new WebView(a);
        w.getSettings().setJavaScriptEnabled(false);
        w.setWebViewClient(new WebViewClient() {
            private boolean sent;

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return true;
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                if (v == page) page = null;
                v.destroy();
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                if (sent || v != page) return;
                sent = true;
                try {
                    PrintManager pm = (PrintManager) a.getSystemService(Context.PRINT_SERVICE);
                    PrintDocumentAdapter ad = v.createPrintDocumentAdapter(job);
                    pm.print(job, ad, new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                } catch (Exception e) {
                    a.toast("Could not open printing. Please try again.");
                }
            }
        });
        page = w;
        w.loadDataWithBaseURL(AppCopy.SITE + "/", html == null ? "" : html, "text/html", "utf-8", null);
    }

    void destroy() {
        if (page != null) {
            page.destroy();
            page = null;
        }
    }
}
