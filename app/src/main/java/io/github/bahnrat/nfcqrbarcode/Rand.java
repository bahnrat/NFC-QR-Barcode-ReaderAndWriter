package io.github.bahnrat.nfcqrbarcode;

import android.app.Activity;
import android.view.View;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;

/** Vorgaben ab Android 15/16: Die App reicht bis unter die Systemleisten, und „Zurück“ kommt auf einem neuen Weg. */
final class Rand {
    private Rand() { }

    /** Legt die Ansicht in einen Rahmen, der Statusleiste, Navigationsleiste, Kameraloch und Tastatur frei hält. Ältere Android-Versionen melden hier 0. */
    static FrameLayout frame(Activity a, View v) {
        FrameLayout f = new FrameLayout(a); f.addView(v, new FrameLayout.LayoutParams(-1, -1));
        f.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { @Override public WindowInsets onApplyWindowInsets(View w, WindowInsets i) {
            w.setPadding(i.getSystemWindowInsetLeft(), i.getSystemWindowInsetTop(), i.getSystemWindowInsetRight(), i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets(); // sonst rückt die WebView ein zweites Mal ein
        } });
        return f;
    }

    /** Ab Android 16 ruft das System onBackPressed nicht mehr auf. Per Reflexion, damit build.sh ohne neues SDK auskommt. Gibt an, ob angemeldet wurde. */
    static boolean back(Activity a, int sdk, final Runnable r) {
        if (sdk < 33) return false;
        try {
            Class<?> cb = Class.forName("android.window.OnBackInvokedCallback"), di = Class.forName("android.window.OnBackInvokedDispatcher");
            Object p = Proxy.newProxyInstance(Rand.class.getClassLoader(), new Class<?>[]{cb}, new InvocationHandler() { @Override public Object invoke(Object self, Method m, Object[] x) {
                String n = m.getName();
                if ("equals".equals(n)) return self == x[0];
                if ("hashCode".equals(n)) return System.identityHashCode(self);
                if ("toString".equals(n)) return "Zurück";
                if ("onBackInvoked".equals(n)) r.run();
                return null;
            } });
            Object d = Activity.class.getMethod("getOnBackInvokedDispatcher").invoke(a);
            di.getMethod("registerOnBackInvokedCallback", int.class, cb).invoke(d, 0 /* PRIORITY_DEFAULT */, p);
            return true;
        } catch (ReflectiveOperationException e) { return false; }
    }
}
