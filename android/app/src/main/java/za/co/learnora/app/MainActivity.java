package za.co.learnora.app;

import android.os.Bundle;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Shows the animated Learnora brick splash (Android 12+) or the static
        // mark (older versions), then hands over to the web intro.
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        getBridge().getWebView().addJavascriptInterface(new PdfSaver(this), "LearnoraFiles");
    }
}
