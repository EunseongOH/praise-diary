package com.dajeongrok.spike;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.content.ContentValues;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Isolated QA journal. No account, server, or migration of production data. */
@CapacitorPlugin(name="GuestJournal")
public class GuestJournalPlugin extends Plugin {
    private static final String ALIAS="dajeongrok.qa.journal.v1", NAME="guest-journal-v1.sqlite";
    private static final ExecutorService IO=Executors.newSingleThreadExecutor();
    private static final int LIMIT=100, MAX_BYTES=100_000;
    private File file(){return new File(getContext().getNoBackupFilesDir(),NAME);}
    private static boolean uuid(String s){return s!=null&&s.matches("[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}");}
    private static String str(JSONObject o,String k,int max)throws Exception{
        Object raw=o.get(k);
        if(!(raw instanceof String)||((String)raw).length()>max)throw new IllegalArgumentException("field");
        return (String)raw;
    }
    private static JSONObject normalized(JSONObject o)throws Exception{
        JSONObject n=new JSONObject();
        String id=str(o,"id",36), date=str(o,"entryDate",10), body=str(o,"body",12000), created=str(o,"createdAt",40);
        if(!uuid(id)||!date.matches("20[0-9]{2}-[0-9]{2}-[0-9]{2}")||body.trim().isEmpty())throw new IllegalArgumentException("record");
        java.time.LocalDate.parse(date); java.time.Instant.parse(created);
        n.put("id",id);n.put("entryDate",date);n.put("title",str(o,"title",200));n.put("body",body);n.put("createdAt",created);
        if(o.has("referencePrompt"))n.put("referencePrompt",str(o,"referencePrompt",500));
        return n;
    }
    private static SecretKey key(boolean mayCreate)throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias(ALIAS)){
            java.security.Key existing=ks.getKey(ALIAS,null);
            if(!(existing instanceof SecretKey))throw new IllegalStateException("key");
            return (SecretKey)existing;
        }
        if(!mayCreate)throw new IllegalStateException("missing_key");
        KeyGenerator kg=KeyGenerator.getInstance("AES","AndroidKeyStore");
        kg.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true).build());
        return kg.generateKey();
    }
    private static byte[] aad(String guest,String id){return ("dajeongrok:qa:journal:v1:"+guest+":"+id).getBytes(StandardCharsets.UTF_8);}
    private static byte[] seal(JSONObject record,String guest,SecretKey key)throws Exception{
        byte[] clear=record.toString().getBytes(StandardCharsets.UTF_8);
        try{
            if(clear.length>MAX_BYTES)throw new IllegalArgumentException("oversize");
            Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key);
            cipher.updateAAD(aad(guest,record.getString("id")));byte[] iv=cipher.getIV(),ct=cipher.doFinal(clear);
            if(iv.length!=12)throw new IllegalStateException("iv");
            byte[] out=new byte[iv.length+ct.length];System.arraycopy(iv,0,out,0,12);System.arraycopy(ct,0,out,12,ct.length);return out;
        }finally{java.util.Arrays.fill(clear,(byte)0);}
    }
    private static JSObject unseal(byte[] data,String guest,String id,SecretKey key)throws Exception{
        if(data.length<28||data.length>MAX_BYTES+28)throw new IllegalStateException("cipher");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,java.util.Arrays.copyOf(data,12)));cipher.updateAAD(aad(guest,id));
        byte[] clear=cipher.doFinal(data,12,data.length-12);
        try{
            JSONObject parsed=normalized(new JSONObject(new String(clear,StandardCharsets.UTF_8)));
            if(!id.equals(parsed.getString("id")))throw new IllegalStateException("id");
            return new JSObject(parsed.toString());
        }finally{java.util.Arrays.fill(clear,(byte)0);}
    }
    private static String owner(SQLiteDatabase db){
        try(Cursor c=db.rawQuery("SELECT guest FROM meta WHERE singleton=1",null)){
            if(!c.moveToFirst())throw new IllegalStateException("missing_owner");
            return c.getString(0);
        }
    }
    private SQLiteDatabase open(String guest)throws Exception{
        if(!uuid(guest))throw new IllegalArgumentException("guest");
        File f=file();
        boolean fresh=!f.exists();
        // Existing DB requires its original key; never replace unreadable records with empty storage.
        if(fresh){
            KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
            // A missing database after key creation is ambiguous; do not silently reinitialize.
            if(ks.containsAlias(ALIAS))throw new IllegalStateException("missing_database");
        }
        key(fresh);
        SQLiteDatabase db=SQLiteDatabase.openDatabase(f.getAbsolutePath(),null,SQLiteDatabase.OPEN_READWRITE|(fresh?SQLiteDatabase.CREATE_IF_NECESSARY:0),
            ignored->{throw new IllegalStateException("journal_corrupt");});
        try{
            db.execSQL("PRAGMA synchronous=FULL");
            if(fresh){
                db.beginTransaction();
                try{
                    db.execSQL("CREATE TABLE meta(singleton INTEGER PRIMARY KEY CHECK(singleton=1),guest TEXT NOT NULL)");
                    db.execSQL("CREATE TABLE record(seq INTEGER PRIMARY KEY,id TEXT NOT NULL UNIQUE,payload BLOB NOT NULL)");
                    db.execSQL("INSERT INTO meta(singleton,guest) VALUES(1,?)",new Object[]{guest});
                    db.setVersion(1);db.setTransactionSuccessful();
                }finally{db.endTransaction();}
            }
            if(db.getVersion()!=1||!guest.equals(owner(db)))throw new IllegalStateException("scope_or_version");
            return db;
        }catch(Exception e){db.close();throw e;}
    }
    private static JSArray all(SQLiteDatabase db,String guest,SecretKey key)throws Exception{
        JSArray out=new JSArray();
        try(Cursor c=db.rawQuery("SELECT id,payload FROM record ORDER BY seq",null)){
            while(c.moveToNext()){
                if(out.length()>=LIMIT)throw new IllegalStateException("limit");
                out.put(unseal(c.getBlob(1),guest,c.getString(0),key));
            }
        }
        return out;
    }
    @PluginMethod public void list(PluginCall call){
        IO.execute(()->{
            try{
                String guest=call.getString("guest");
                try(SQLiteDatabase db=open(guest)){
                    JSObject result=new JSObject();result.put("records",all(db,guest,key(false)));call.resolve(result);
                }
            }catch(Exception e){call.reject("guest_journal_unreadable");}
        });
    }
    @PluginMethod public void append(PluginCall call){
        IO.execute(()->{
            try{
                String guest=call.getString("guest");JSONObject record=normalized(call.getObject("record"));
                String id=record.getString("id");boolean inserted=false;
                try(SQLiteDatabase db=open(guest)){
                    SecretKey key=key(false);
                    db.beginTransaction();
                    try{
                        // Validate entire bounded QA journal before mutating. No silent partial recovery.
                        JSArray before=all(db,guest,key);boolean found=false;
                        for(int i=0;i<before.length();i++){
                            JSONObject old=before.getJSONObject(i);
                            if(id.equals(old.getString("id"))){
                                if(!normalized(old).toString().equals(record.toString()))throw new IllegalStateException("record_conflict");
                                found=true;break;
                            }
                        }
                        if(!found){
                            if(before.length()>=LIMIT)throw new IllegalStateException("journal_full");
                            ContentValues values=new ContentValues();values.put("id",id);values.put("payload",seal(record,guest,key));
                            db.insertOrThrow("record",null,values);inserted=true;
                        }
                        db.setTransactionSuccessful();
                    }finally{db.endTransaction();}
                    // Return only after SQLite commit AND successful read-back.
                    JSArray after=all(db,guest,key);
                    boolean confirmed=false;
                    for(int i=0;i<after.length();i++){
                        JSONObject row=after.getJSONObject(i);
                        if(id.equals(row.getString("id"))&&normalized(row).toString().equals(record.toString()))confirmed=true;
                    }
                    if(!confirmed)throw new IllegalStateException("commit_not_confirmed");
                    JSObject result=new JSObject();result.put("inserted",inserted);result.put("records",after);call.resolve(result);
                }
            }catch(Exception e){call.reject("guest_journal_write_failed");}
        });
    }
}
