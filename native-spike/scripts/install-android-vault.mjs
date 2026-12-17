import {readFile,writeFile,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const java=path.join(root,'android/app/src/main/java/com/dajeongrok/spike');
const main=path.join(java,'MainActivity.java');
const original=await readFile(main,'utf8');
const replacement=`package com.dajeongrok.spike;

import android.os.Bundle;
import android.content.pm.ApplicationInfo;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GuestVaultPlugin.class);
        registerPlugin(GuestJournalPlugin.class);
        registerPlugin(GuestDraftPlugin.class);
        super.onCreate(savedInstanceState);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
    }
}
`;
// Replace only the known generated empty class, or our own exact registration.
// Never clobber manual Android changes.
const previous=`package com.dajeongrok.spike;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        registerPlugin(GuestVaultPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`;
const previousJournal=replacement.replace("        registerPlugin(GuestDraftPlugin.class);\n","");
if(original!==replacement&&original!==previousJournal&&original!==previous&&!/^package com\.dajeongrok\.spike;\s+import com\.getcapacitor\.BridgeActivity;\s+public class MainActivity extends BridgeActivity\s*\{\s*\}\s*$/.test(original))throw Error('Unexpected MainActivity; review before registering plugin');
await copyFile(path.join(root,'native/android/GuestVaultPlugin.java'),path.join(java,'GuestVaultPlugin.java'));
await copyFile(path.join(root,'native/android/GuestJournalPlugin.java'),path.join(java,'GuestJournalPlugin.java'));
await copyFile(path.join(root,'native/android/GuestDraftPlugin.java'),path.join(java,'GuestDraftPlugin.java'));
if(original!==replacement)await writeFile(main,replacement);
console.log('Installed QA GuestVault native bridge');

