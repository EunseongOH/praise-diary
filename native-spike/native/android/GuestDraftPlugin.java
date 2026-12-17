package com.dajeongrok.spike;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Debug QA only. Separate draft envelope; never touches the first record or journal. */
@CapacitorPlugin(name = "GuestDraft")
public class GuestDraftPlugin extends Plugin {
    private static final String ALIAS = "dajeongrok.qa.draft.v1";
    private static final String NAME = "guest-draft-v1.enc";
    private static final byte[] AAD = "dajeongrok:android:draft:v1".getBytes(StandardCharsets.UTF_8);
    private static final int MAX_CLEAR = 100_000, MAX_FILE = 150_000;
    // Single app process, all instances of the plugin share one serialized worker.
    private static final ExecutorService IO = Executors.newSingleThreadExecutor();
    private File base() { return new File(getContext().getNoBackupFilesDir(), NAME); }
    private AtomicFile atomic() { return new AtomicFile(base()); }

    private SecretKey key(boolean mayCreate) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) {
            java.security.Key existing=ks.getKey(ALIAS,null);
            if (!(existing instanceof SecretKey)) throw new IllegalStateException("wrong_key");
            return (SecretKey)existing;
        }
        if (!mayCreate) throw new IllegalStateException("missing_key");
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true).build());
        return generator.generateKey();
    }
    private byte[] readFile() throws Exception {
        File file=base();
        try (FileInputStream in=atomic().openRead(); ByteArrayOutputStream out=new ByteArrayOutputStream()) {
            byte[] buffer=new byte[4096]; int n;
            while((n=in.read(buffer))!=-1) {
                if(out.size()+n>MAX_FILE)throw new IllegalStateException("oversize");
                out.write(buffer,0,n);
            }
            return out.toByteArray();
        } catch(FileNotFoundException e) {
            // An unreadable existing file / interrupted first commit is not an empty vault.
            if(file.exists()||new File(file.getPath()+".bak").exists()||new File(file.getPath()+".new").exists())throw e;
            KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
            if(ks.containsAlias(ALIAS))throw new IllegalStateException("missing_file");
            return null;
        }
    }
    private String token(byte[] data) throws Exception {
        return data==null?null:Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(data),Base64.NO_WRAP);
    }
    private JSObject decrypt(byte[] data) throws Exception {
        JSONObject envelope=new JSONObject(new String(data,StandardCharsets.UTF_8));
        if(envelope.getInt("v")!=1)throw new IllegalStateException("version");
        byte[] iv=Base64.decode(envelope.getString("iv"),Base64.NO_WRAP);
        if(iv.length!=12)throw new IllegalStateException("iv");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,iv));
        cipher.updateAAD(AAD);
        byte[] clear=cipher.doFinal(Base64.decode(envelope.getString("ct"),Base64.NO_WRAP));
        if(clear.length>MAX_CLEAR)throw new IllegalStateException("oversize");
        try { return new JSObject(new String(clear,StandardCharsets.UTF_8)); }
        finally { java.util.Arrays.fill(clear,(byte)0); }
    }
    private byte[] encrypt(JSObject value, boolean fresh) throws Exception {
        byte[] clear=value.toString().getBytes(StandardCharsets.UTF_8);
        try {
            if(clear.length>MAX_CLEAR)throw new IllegalArgumentException("oversize");
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE,key(fresh)); // provider generates randomized IV
            cipher.updateAAD(AAD);
            byte[] iv=cipher.getIV();
            if(iv.length!=12)throw new IllegalStateException("iv");
            JSONObject envelope=new JSONObject();
            envelope.put("v",1);
            envelope.put("iv",Base64.encodeToString(iv,Base64.NO_WRAP));
            envelope.put("ct",Base64.encodeToString(cipher.doFinal(clear),Base64.NO_WRAP));
            return envelope.toString().getBytes(StandardCharsets.UTF_8);
        } finally { java.util.Arrays.fill(clear,(byte)0); }
    }
    private void write(byte[] data) throws Exception {
        if(data.length>MAX_FILE)throw new IllegalArgumentException("oversize");
        AtomicFile file=atomic(); FileOutputStream out=null;
        try {
            out=file.startWrite();
            out.write(data);out.flush();out.getFD().sync();
            file.finishWrite(out);out=null;
        } catch(Exception e) {
            if(out!=null)file.failWrite(out);
            throw e;
        }
        // AtomicFile may report some rename failures only through Android logging.
        // Check the committed bytes before acknowledging the write.
        if(!MessageDigest.isEqual(data,readFileOrThrow()))throw new IllegalStateException("commit_not_confirmed");
    }
    private byte[] readFileOrThrow() throws Exception {
        byte[] value=readFile();if(value==null)throw new IllegalStateException("missing_commit");return value;
    }
    @PluginMethod public void read(PluginCall call) {
        IO.execute(()->{
            try {
                byte[] current=readFile();
                JSObject result=new JSObject();
                result.put("token",current==null?JSONObject.NULL:token(current));
                result.put("value",current==null?JSONObject.NULL:decrypt(current));
                call.resolve(result);
            } catch(Exception e) { call.reject("guest_draft_unreadable"); }
        });
    }
    @PluginMethod public void compareAndSwap(PluginCall call) {
        IO.execute(()->{
            try {
                if(!call.getData().has("expected"))throw new IllegalArgumentException("expected");
                Object expected=call.getData().opt("expected");
                if(expected!=null&&expected!=JSONObject.NULL&&!(expected instanceof String))throw new IllegalArgumentException("expected");
                String wanted=(expected==null||expected==JSONObject.NULL)?null:(String)expected;
                JSObject value=call.getObject("value");
                if(value==null)throw new IllegalArgumentException("value");
                byte[] current=readFile();
                // Do not overwrite corrupted data even if a token happens to match.
                if(current!=null)decrypt(current);
                JSObject result=new JSObject();
                if(!java.util.Objects.equals(wanted,token(current))) {
                    result.put("committed",false);call.resolve(result);return;
                }
                write(encrypt(value,current==null));
                result.put("committed",true);call.resolve(result);
            } catch(Exception e) { call.reject("guest_draft_write_failed"); }
        });
    }
}

