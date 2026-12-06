# The app screens call these methods by name (window.__bpa), so the shrinker keeps them.
-keepattributes JavascriptInterface
-keepclassmembers class com.bikepharma.app.Bridge {
    @android.webkit.JavascriptInterface <methods>;
}
