import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const appDir = path.join(androidDir, 'app');
const mainDir = path.join(appDir, 'src', 'main');
const javaPkgDir = path.join(mainDir, 'java', 'com', 'billscave', 'player');
const resDir = path.join(mainDir, 'res');

if (!fs.existsSync(androidDir)) {
  console.error('Android directory does not exist yet. Run `npx cap add android` first.');
  process.exit(1);
}

// 1. Copy launcher mipmaps, background color, and notification icon drawable
const androidResSrc = path.join(rootDir, 'android-res');
if (fs.existsSync(androidResSrc)) {
  fs.cpSync(androidResSrc, resDir, { recursive: true });
}

const nativeResSrc = path.join(rootDir, 'android-native', 'res');
if (fs.existsSync(nativeResSrc)) {
  fs.cpSync(nativeResSrc, resDir, { recursive: true });
}

// 2. Copy native Java sources (MainActivity, CaveMediaPlugin, CaveMediaService)
const nativeJavaSrc = path.join(rootDir, 'android-native', 'java', 'com', 'billscave', 'player');
fs.mkdirSync(javaPkgDir, { recursive: true });
for (const file of fs.readdirSync(nativeJavaSrc)) {
  if (file.endsWith('.java')) {
    fs.copyFileSync(path.join(nativeJavaSrc, file), path.join(javaPkgDir, file));
  }
}

// 3. Patch AndroidManifest.xml with media playback foreground service & notification permissions
const manifestPath = path.join(mainDir, 'AndroidManifest.xml');
let manifest = fs.readFileSync(manifestPath, 'utf8');

const requiredPermissions = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.WAKE_LOCK',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.VIBRATE',
];

for (const perm of requiredPermissions) {
  if (!manifest.includes(perm)) {
    manifest = manifest.replace(
      '</manifest>',
      `    <uses-permission android:name="${perm}" />\n</manifest>`
    );
  }
}

if (!manifest.includes('com.billscave.player.CaveMediaService') && !manifest.includes('android:name=".CaveMediaService"')) {
  const serviceBlock = `        <service
            android:name=".CaveMediaService"
            android:enabled="true"
            android:exported="false"
            android:foregroundServiceType="mediaPlayback">
            <intent-filter>
                <action android:name="android.intent.action.MEDIA_BUTTON" />
            </intent-filter>
        </service>
    </application>`;
  manifest = manifest.replace('    </application>', serviceBlock);
}

if (!manifest.includes('CaveReminderReceiver')) {
  const receiverBlock = `        <receiver
            android:name=".CaveReminderReceiver"
            android:enabled="true"
            android:exported="false" />
    </application>`;
  manifest = manifest.replace('    </application>', receiverBlock);
}

fs.writeFileSync(manifestPath, manifest, 'utf8');

// 4. Patch app/build.gradle: androidx.media, increasing versionCode, and persistent release signing config
const gradlePath = path.join(appDir, 'build.gradle');
let gradle = fs.readFileSync(gradlePath, 'utf8');

const runNumber = Number.parseInt(process.env.ANDROID_VERSION_CODE || process.env.GITHUB_RUN_NUMBER || '1', 10) || 1;
const versionCode = 100 + runNumber;
const versionName = `1.1.${runNumber}`;

gradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
gradle = gradle.replace(/versionName\s+"[^"]+"/, `versionName "${versionName}"`);

if (!gradle.includes('androidx.media:media:')) {
  gradle = gradle.replace(
    'dependencies {',
    `dependencies {\n    implementation "androidx.media:media:1.7.0"`
  );
}

const signingBlock = `    signingConfigs {
        release {
            def ksPath = System.getenv("ANDROID_KEYSTORE_PATH")
            if (ksPath != null && !ksPath.isEmpty()) {
                storeFile file(ksPath)
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }
`;

if (!gradle.includes('signingConfigs {')) {
  gradle = gradle.replace('    buildTypes {', `${signingBlock}    buildTypes {`);
}

if (!gradle.includes('signingConfig signingConfigs.release')) {
  gradle = gradle.replace(
    /buildTypes\s*\{\s*release\s*\{/,
    `buildTypes {\n        release {\n            if (System.getenv("ANDROID_KEYSTORE_PATH")) {\n                signingConfig signingConfigs.release\n            }`
  );
}

fs.writeFileSync(gradlePath, gradle, 'utf8');
console.log(`Prepared Android project: versionCode=${versionCode}, versionName=${versionName}`);
