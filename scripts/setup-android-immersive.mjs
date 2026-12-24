#!/usr/bin/env node
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const ANDROID_DIR = path.join(ROOT, 'android');

export const IMMERSIVE_STYLES_XML = `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">
        <item name="colorPrimary">#1a1816</item>
        <item name="colorPrimaryDark">#1a1816</item>
        <item name="colorAccent">#4f7d32</item>
        <item name="android:windowBackground">#1a1816</item>
    </style>

    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">#1a1816</item>
        <item name="android:windowBackground">#1a1816</item>
        <item name="android:windowFullscreen">true</item>
        <item name="android:windowContentOverlay">@null</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
        <item name="android:statusBarColor">@android:color/transparent</item>
        <item name="android:navigationBarColor">@android:color/transparent</item>
    </style>

    <style name="AppTheme.NoActionBarLaunch" parent="AppTheme.NoActionBar">
        <item name="android:windowBackground">#1a1816</item>
    </style>
</resources>
`;

export function buildMainActivityKotlin(packageName) {
  return `package ${packageName}

import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableImmersiveFullscreen()
    }

    override fun onResume() {
        super.onResume()
        enableImmersiveFullscreen()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            enableImmersiveFullscreen()
        }
    }

    @Suppress("DEPRECATION")
    private fun enableImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val lp = window.attributes
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            window.attributes = lp
        }
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())

        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_FULLSCREEN
        )
    }
}
`;
}

export function buildMainActivityJava(packageName) {
  return `package ${packageName};

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        enableImmersiveFullscreen();
    }

    @Override
    public void onResume() {
        super.onResume();
        enableImmersiveFullscreen();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            enableImmersiveFullscreen();
        }
    }

    @SuppressWarnings("deprecation")
    private void enableImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }
}
`;
}

function findFiles(dir, matcher, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) findFiles(full, matcher, out);
    else if (matcher(entry.name)) out.push(full);
  }
  return out;
}

export function applyAndroidImmersiveConfig(androidRoot = ANDROID_DIR) {
  if (!fs.existsSync(androidRoot)) {
    return { applied: false, reason: 'No android/ directory yet (run during Capacitor GitHub build)' };
  }

  const resValues = path.join(androidRoot, 'app', 'src', 'main', 'res', 'values');
  fs.mkdirSync(resValues, { recursive: true });
  fs.writeFileSync(path.join(resValues, 'styles.xml'), IMMERSIVE_STYLES_XML, 'utf8');

  const javaRoot = path.join(androidRoot, 'app', 'src', 'main', 'java');
  const activities = findFiles(javaRoot, (n) => n === 'MainActivity.kt' || n === 'MainActivity.java');
  for (const actPath of activities) {
    const existing = fs.readFileSync(actPath, 'utf8');
    const pkgMatch = existing.match(/^\s*package\s+([a-zA-Z0-9_.]+)/m);
    const pkg = pkgMatch ? pkgMatch[1] : 'com.khoithegioi.mc2d';
    const content = actPath.endsWith('.kt') ? buildMainActivityKotlin(pkg) : buildMainActivityJava(pkg);
    fs.writeFileSync(actPath, content, 'utf8');
  }

  const manifestPath = path.join(androidRoot, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    let manifest = fs.readFileSync(manifestPath, 'utf8');
    if (!manifest.includes('AppTheme.NoActionBar')) {
      manifest = manifest.replace(/android:theme="[^"]*"/, 'android:theme="@style/AppTheme.NoActionBar"');
    }
    if (!manifest.includes('android:resizeableActivity')) {
      manifest = manifest.replace('<application', '<application android:resizeableActivity="false"');
    }
    fs.writeFileSync(manifestPath, manifest, 'utf8');
  }

  return { applied: true, patchedActivities: activities.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const res = applyAndroidImmersiveConfig();
  console.log('[android-immersive]', res);
}
