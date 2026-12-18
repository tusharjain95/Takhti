package com.takhti.app;

import android.accounts.Account;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;
import android.os.CancellationSignal;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import androidx.webkit.JavaScriptReplyProxy;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;
import javax.net.ssl.HttpsURLConnection;

/** Never transfers Google credentials to the WebView or grants open network access. */
final class TakhtiCloudBridge {
    static final int CONSENT_REQUEST = 816;
    static final String DRIVE="https://www.googleapis.com/auth/drive.appdata";
    static final String CALENDAR="https://www.googleapis.com/auth/calendar.app.created";
    static final int MAX_BODY=1_100_000, MAX_RESPONSE=1_300_000;
    static final String PREFS="takhti-session", ACCOUNT="account";
    SharedPreferences store;
    final Activity device;
    final ThreadPoolExecutor io=new ThreadPoolExecutor(2,3,30,TimeUnit.SECONDS,new ArrayBlockingQueue<>(24));
    volatile String ownerToken, workspaceToken, ownerAccount, webClientId;
    volatile int generation;
    JavaScriptReplyProxy consentReply;
    String consentId;
    boolean consentInProgress, consentCalendar, loginInProgress;
    CancellationSignal credentialCancellation;
    TakhtiCloudBridge(Activity device){this.device=device;store=openStore();}
    private SharedPreferences openStore(){
        try{
            MasterKey key=new MasterKey.Builder(device).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build();
            return EncryptedSharedPreferences.create(device,PREFS,key,EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM);
        }catch(Exception e){return null;}
    }
    private void remember(String account){try{if(store!=null)store.edit().putString(ACCOUNT,account).apply();}catch(Exception ignored){}}
    private String remembered(){try{return store==null?null:store.getString(ACCOUNT,null);}catch(Exception e){return null;}}
    private void forget(){try{if(store!=null)store.edit().remove(ACCOUNT).apply();}catch(Exception ignored){}}

    void receive(String text,JavaScriptReplyProxy reply){
        if(text==null||text.length()>MAX_BODY)return;
        try{
            JSONObject r=new JSONObject(text);String id=r.optString("id");
            if(!id.matches("[A-Za-z0-9-]{1,70}"))return;
            switch(r.optString("command")){
                case "request": request(r,id,reply); break;
                case "login": login(id,reply); break;
                case "connect": consent(r.optBoolean("calendar"),id,reply); break;
                case "logout": forget(); clear(); done(reply,id,200,"{}"); break;
                case "restore": restore(id,reply); break;
                default: done(reply,id,400,"{}");
            }
        }catch(Exception ignored){}
    }
    void request(JSONObject r,String id,JavaScriptReplyProxy reply){
        String method=r.optString("method","GET");NativeRoute route=NativeRoute.check(r.optString("url"),method);
        if(route==null){done(reply,id,403,"{}");return;}
        String body=r.optString("body","");String type=r.optString("contentType","application/json");
        if(!(type.equals("application/json")||type.matches("multipart/related; boundary=takhti-[a-fA-F0-9-]{36}"))){done(reply,id,400,"{}");return;}
        String token=route.auth==NativeRoute.OWNER?ownerToken:route.auth==NativeRoute.GOOGLE?workspaceToken:null;
        if(route.auth!=NativeRoute.NONE&&(token==null||ownerToken==null)){done(reply,id,401,"{}");return;}
        int started=generation;
        background(()->{
            try{
                if(started!=generation){done(reply,id,401,"{}");return;}
                if(route.auth==NativeRoute.GOOGLE&&"/drive/v3/files".equals(route.uri.getRawPath())&&!(route.uri.getRawQuery()!=null&&Arrays.asList(route.uri.getRawQuery().split("&")).contains("spaces=appDataFolder"))){done(reply,id,403,"{}");return;}
                Reply out=call(route.uri,method,token,body,type);
                if(route.auth==NativeRoute.NONE&&out.status==200){String cfg=new JSONObject(out.body).optString("googleClientId");if(cfg.matches("[0-9]+-[A-Za-z0-9_-]+\\.apps\\.googleusercontent\\.com"))webClientId=cfg;}
                if(out.status==401&&route.auth!=NativeRoute.NONE){if(route.auth==NativeRoute.OWNER)device.runOnUiThread(this::clear);else workspaceToken=null;}
                if(started!=generation){done(reply,id,401,"{}");return;}
                done(reply,id,out.status,out.body);
            }catch(Exception e){done(reply,id,503,"{}");}
        },reply,id);
    }
    void login(String id,JavaScriptReplyProxy reply){
        if(loginInProgress){done(reply,id,409,"{}");return;}if(webClientId==null){done(reply,id,503,"{}");return;}
        clear();int started=generation;loginInProgress=true;credentialCancellation=new CancellationSignal();
        GetCredentialRequest req=new GetCredentialRequest.Builder().addCredentialOption(new GetSignInWithGoogleOption.Builder(webClientId).build()).build();
        CredentialManager.create(device).getCredentialAsync(device,req,credentialCancellation,device.getMainExecutor(),new CredentialManagerCallback<GetCredentialResponse,GetCredentialException>(){
            @Override public void onResult(GetCredentialResponse result){
                loginInProgress=false;if(started!=generation){done(reply,id,401,"{}");return;}
                try{
                    Credential c=result.getCredential();
                    if(!(c instanceof CustomCredential)||!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())){done(reply,id,401,"{}");return;}
                    GoogleIdTokenCredential g=GoogleIdTokenCredential.createFrom(c.getData());
                    String token=g.getIdToken(), account=g.getId();
                    background(()->{
                        try{Reply checked=session(token,null);if(checked.status==200&&started==generation){ownerToken=token;ownerAccount=account;remember(account);done(reply,id,200,"{}");}else done(reply,id,403,"{}");}
                        catch(Exception e){done(reply,id,503,"{}");}
                    },reply,id);
                }catch(Exception e){done(reply,id,401,"{}");}
            }
            @Override public void onError(GetCredentialException e){
                loginInProgress=false;
                String type=e==null?"unknown":e.getClass().getSimpleName();
                String detail=e==null?"":String.valueOf(e.getMessage()).replaceAll("[^A-Za-z0-9 ._:-]"," ").trim();
                if(detail.length()>120)detail=detail.substring(0,120);
                done(reply,id,401,"{\"error\":\""+type+(detail.isEmpty()?"":" "+detail)+"\"}");
            }
        });
    }
    void restore(String id,JavaScriptReplyProxy reply){
        final String account=remembered();
        if(account==null||ownerToken!=null){done(reply,id,200,ownerToken==null?"{}":"{\"linked\":"+(workspaceToken!=null)+",\"calendar\":"+(workspaceToken!=null)+"}");return;}
        int started=generation;
        background(()->{
            try{
                List<Scope> scopes=Arrays.asList(new Scope("openid"),new Scope("https://www.googleapis.com/auth/userinfo.email"),new Scope(DRIVE),new Scope(CALENDAR));
                AuthorizationRequest req=new AuthorizationRequest.Builder().setAccount(new Account(account,"com.google")).setRequestedScopes(scopes).build();
                AuthorizationResult out=com.google.android.gms.tasks.Tasks.await(Identity.getAuthorizationClient(device).authorize(req),20,TimeUnit.SECONDS);
                if(out.hasResolution()||out.getAccessToken()==null||started!=generation){done(reply,id,200,"{}");return;}
                boolean calendar=out.getGrantedScopes().contains(CALENDAR);
                Reply checked=session(null,out.getAccessToken());
                if(checked.status!=200){done(reply,id,200,"{}");return;}
                device.runOnUiThread(()->{
                    if(started!=generation)return;
                    ownerToken="restored";ownerAccount=account;workspaceToken=out.getAccessToken();
                    done(reply,id,200,"{\"linked\":true,\"calendar\":"+calendar+"}");
                });
            }catch(Exception e){done(reply,id,200,"{}");}
        },reply,id);
    }
    void consent(boolean calendar,String id,JavaScriptReplyProxy reply){
        if(ownerToken==null||ownerAccount==null){done(reply,id,401,"{}");return;}
        if(consentInProgress){done(reply,id,409,"{}");return;}
        consentInProgress=true;consentId=id;consentReply=reply;consentCalendar=calendar;
        List<Scope> scopes=new ArrayList<>(Arrays.asList(new Scope("openid"),new Scope("https://www.googleapis.com/auth/userinfo.email"),new Scope(DRIVE)));
        if(calendar)scopes.add(new Scope(CALENDAR));
        AuthorizationRequest req=new AuthorizationRequest.Builder().setAccount(new Account(ownerAccount,"com.google")).setRequestedScopes(scopes).build();
        Identity.getAuthorizationClient(device).authorize(req).addOnSuccessListener(device,result->{
            if(!consentInProgress||device.isFinishing())return;
            if(result.hasResolution()){
                try{device.startIntentSenderForResult(result.getPendingIntent().getIntentSender(),CONSENT_REQUEST,null,0,0,0);}
                catch(Exception e){endConsent(401);}
            }else finishConsent(result);
        }).addOnFailureListener(device,e->endConsent(401));
    }
    void onActivityResult(int code,Intent data){
        if(!consentInProgress)return;
        if(code!=Activity.RESULT_OK||data==null){endConsent(401);return;}
        try{finishConsent(Identity.getAuthorizationClient(device).getAuthorizationResultFromIntent(data));}
        catch(Exception e){endConsent(401);}
    }
    void finishConsent(AuthorizationResult out){
        String next=out.getAccessToken(), idToken=ownerToken;int started=generation;
        if(idToken==null||next==null||!out.getGrantedScopes().contains(DRIVE)||(consentCalendar&&!out.getGrantedScopes().contains(CALENDAR))){endConsent(403);return;}
        try{io.execute(()->{
            try{Reply result=session(idToken,next);device.runOnUiThread(()->{if(started!=generation)return;if(result.status==200)workspaceToken=next;endConsent(result.status==200?200:403);});}
            catch(Exception e){device.runOnUiThread(()->{if(started==generation)endConsent(503);});}
        });}catch(RejectedExecutionException e){endConsent(503);}
    }
    void endConsent(int status){if(consentReply!=null)done(consentReply,consentId,status,"{}");consentInProgress=false;consentReply=null;consentId=null;}
    void clear(){generation++;ownerToken=workspaceToken=ownerAccount=null;if(credentialCancellation!=null)credentialCancellation.cancel();credentialCancellation=null;loginInProgress=false;endConsent(401);}
    void dispose(){clear();io.shutdownNow();}
    private void background(Runnable task,JavaScriptReplyProxy reply,String id){try{io.execute(task);}catch(RejectedExecutionException e){done(reply,id,429,"{}");}}
    private Reply session(String idToken,String access)throws Exception{
        JSONObject msg=new JSONObject();if(access!=null)msg.put("googleAccessToken",access);
        return call(URI.create(NativeRoute.ORIGIN+"/api/owner-session"),"POST",idToken,msg.toString(),"application/json");
    }
    private static final class Reply{final int status;final String body;Reply(int s,String b){status=s;body=b;}}
    private Reply call(URI uri,String method,String token,String text,String type)throws Exception{
        byte[] bytes=text.getBytes(StandardCharsets.UTF_8);if(bytes.length>MAX_BODY)return new Reply(413,"{}");
        HttpsURLConnection c=(HttpsURLConnection)uri.toURL().openConnection();
        try{
            c.setConnectTimeout(7000);c.setReadTimeout(10000);c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setRequestMethod(method);
            c.setRequestProperty("Accept","application/json");
            if(uri.getHost().equals("takhti-pi.vercel.app"))c.setRequestProperty("Origin",NativeRoute.ORIGIN);
            if(token!=null)c.setRequestProperty("Authorization","Bearer "+token);
            if(method.equals("POST")){c.setDoOutput(true);c.setFixedLengthStreamingMode(bytes.length);c.setRequestProperty("Content-Type",type);try(java.io.OutputStream s=c.getOutputStream()){s.write(bytes);}}
            int status=c.getResponseCode();
            if(status>=300&&status<400)return new Reply(502,"{}");
            if(status<200||status>=300||status==204)return new Reply(status,"{}");
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] b=new byte[8192];int n;while((n=in.read(b))!=-1){if(out.size()+n>MAX_RESPONSE)throw new IOException("Response too large");out.write(b,0,n);}return new Reply(status,out.toString("UTF-8"));
            }
        }finally{c.disconnect();}
    }
    private void done(JavaScriptReplyProxy reply,String id,int status,String body){
        device.runOnUiThread(()->{try{if(!device.isDestroyed())reply.postMessage(new JSONObject().put("id",id).put("status",status).put("body",body).toString());}catch(Exception ignored){}});
    }
}
