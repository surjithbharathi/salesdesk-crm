package ai.salesdesk.companion;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.widget.*;
import org.json.*;
import java.util.*;

/** Short, task-focused settings. Android grants remain the user's choice. */
final class SimplePreferences {
    final MainActivity a;
    SimplePreferences(MainActivity activity){a=activity;}
    android.content.SharedPreferences prefs(){return SecureConfig.prefs(a);}
    void render(){
        LinearLayout sync=a.card();a.text(sync,"Calls & recordings",19,true);
        if(!CompanySim.key(a).isEmpty()){
            a.text(sync,"Company SIM: "+CompanySim.label(a),16,true);
            a.caption(sync,"🔒 All CRM calls go through this SIM. Only your admin can change it.");
        }else if(CompanySim.needed(a)){
            a.text(sync,"Company SIM not chosen",16,true);
            a.caption(sync,"This phone has more than one SIM. Choose the company SIM so CRM calls never go out on a personal SIM.");
            a.primary(sync,"Choose company SIM",()->CompanySim.choose(a,null));
        }
        a.caption(sync,prefs().getBoolean("enabled",false)?"Call tracking is on":"Call tracking is off");
        a.primary(sync,"Choose SIM & call tracking",this::chooseSims);
        toggle(sync,"Sync call recordings",prefs().getBoolean("recordingSync",true)&&hasFolder(),enabled->{
            if(enabled&&!hasFolder()){a.pendingRecordingSetup=true;chooseFolder();}
            else{prefs().edit().putBoolean("recordingSync",enabled).commit();a.render();}
        });
        if(hasFolder())a.button(sync,"Change recording folder",this::chooseFolder);
        if(prefs().getBoolean("enabled",false))a.button(sync,"Add older calls & recordings",this::addOlder);
        toggle(sync,"Fill lead names from the phone",SyncEngine.namesOn(a)&&SyncEngine.contactsAllowed(a),enabled->{
            prefs().edit().putBoolean("contactNames",enabled).commit();
            if(enabled&&!SyncEngine.contactsAllowed(a)){prefs().edit().putBoolean("contactsAsked",true).commit();a.requestPermissions(new String[]{Manifest.permission.READ_CONTACTS},309);}
        });
        a.caption(sync,"A lead that has only a number takes the name saved on this phone. Only names of your leads leave the phone, and a name already in the CRM stays.");
        a.syncStatus=a.text(sync,prefs().getString("status",""),12,false);
        LinearLayout prompts=a.card();a.text(prompts,"During & after calls",19,true);
        toggle(prompts,"Caller popup (incoming and outgoing calls)",prefs().getBoolean("screenPop",false),enabled->{if(enabled)setupCaller();else{prefs().edit().putBoolean("screenPop",false).commit();a.render();}});
        if(prefs().getBoolean("screenPop",false)){
            toggle(prompts,"Show it on the lock screen too",prefs().getBoolean("screenPopLocked",false),enabled->{
                prefs().edit().putBoolean("screenPopLocked",enabled).commit();
                // the call state lets the card close itself when the call ends
                if(enabled&&a.checkSelfPermission(Manifest.permission.READ_PHONE_STATE)!=PackageManager.PERMISSION_GRANTED)a.requestPermissions(new String[]{Manifest.permission.READ_PHONE_STATE},311);
                a.render();
            });
            a.caption(prompts,"On a locked phone the card shows over the ringing call screen, so anyone holding the phone can read the customer's name and last work. Some phones (Xiaomi, Vivo, Oppo) also need “Show on lock screen” allowed for Salesdesk in the phone's app settings.");
        }
        toggle(prompts,"Ask for feedback after calls",prefs().getBoolean("postCallFeedback",false),enabled->{prefs().edit().putBoolean("postCallFeedback",enabled).commit();if(enabled&&android.os.Build.VERSION.SDK_INT>=33&&a.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)a.requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},308);});
        toggle(prompts,"Call from web CRM",prefs().getBoolean("clickToCall",false),enabled->{
            if(!enabled){prefs().edit().putBoolean("clickToCall",false).commit();a.stopService(new Intent(a,CallBridgeService.class));return;}
            if(!CallBridgeService.permissions(a)){a.pendingBridgeSetup=true;a.requestPermissions(android.os.Build.VERSION.SDK_INT>=33?new String[]{Manifest.permission.CALL_PHONE,Manifest.permission.READ_PHONE_STATE,Manifest.permission.POST_NOTIFICATIONS}:new String[]{Manifest.permission.CALL_PHONE,Manifest.permission.READ_PHONE_STATE},304);}
            else enableBridge();
        });
        // the look, dark mode and which WhatsApp the chat buttons open
        a.appearance();
        LinearLayout more=a.card();a.button(more,"Advanced & help",()->{a.screen="Advanced";a.render();});
        a.button(more,"Sign out",()->new AlertDialog.Builder(a).setMessage("Sign out and pause syncing?").setNegativeButton("Cancel",null).setPositiveButton("Sign out",(d,w)->a.logout()).show());
    }
    interface Change{void run(boolean enabled);}
    void toggle(LinearLayout box,String label,boolean value,Change change){Switch control=new Switch(a);control.setText(label);control.setTextColor(MainActivity.INK);control.setTextSize(15);control.setPadding(0,a.dp(12),0,a.dp(12));control.setMinHeight(a.dp(56));control.setChecked(value);box.addView(control,new LinearLayout.LayoutParams(-1,-2));control.setOnCheckedChangeListener((view,checked)->change.run(checked));}
    boolean hasFolder(){String folder=prefs().getString("folder","");for(UriPermission grant:a.getContentResolver().getPersistedUriPermissions())if(grant.isReadPermission()&&grant.getUri().toString().equals(folder))return true;return false;}
    void chooseFolder(){a.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION),302);}
    void chooseSims(){
        if(a.checkSelfPermission(Manifest.permission.READ_PHONE_STATE)!=PackageManager.PERMISSION_GRANTED){a.pendingSimSetup=true;a.requestPermissions(new String[]{Manifest.permission.READ_PHONE_STATE},305);return;}
        List<android.telecom.PhoneAccountHandle> accounts=SimTracking.accounts(a);
        if(accounts.isEmpty()){a.notice("No SIM account found. Check that your SIM is active.");return;}
        LinearLayout body=a.column();body.setPadding(a.dp(20),0,a.dp(20),a.dp(12));Map<String,Spinner> choices=new LinkedHashMap<>();int index=0;
        for(android.telecom.PhoneAccountHandle account:accounts){String key=SimTracking.key(account.getId());a.text(body,SimTracking.label(a,account,++index),16,true);Spinner select=new Spinner(a);select.setAdapter(new ArrayAdapter<String>(a,android.R.layout.simple_spinner_dropdown_item,new String[]{"Leads only","All calls","Off"}));String mode=SimTracking.mode(a,key);select.setSelection(mode.equals("all")?1:mode.equals("off")?2:0);select.setMinimumHeight(a.dp(52));body.addView(select);choices.put(key,select);}
        a.text(body,"New numbers",14,true);Spinner owner=new Spinner(a);owner.setAdapter(new ArrayAdapter<String>(a,android.R.layout.simple_spinner_dropdown_item,new String[]{"Assign new leads to me","Keep new leads unassigned"}));owner.setSelection("unassigned".equals(SimTracking.policy(a).optString("assignment"))?1:0);body.addView(owner);
        new AlertDialog.Builder(a).setTitle("Call tracking").setView(a.dialogBody(body)).setNegativeButton("Cancel",null).setPositiveButton("OK",(d,w)->{
            JSONObject sims=new JSONObject();boolean all=false,enabled=false;try{for(Map.Entry<String,Spinner> entry:choices.entrySet()){int selected=entry.getValue().getSelectedItemPosition();String mode=selected==1?"all":selected==2?"off":"leads";sims.put(entry.getKey(),mode);all|=mode.equals("all");enabled|=!mode.equals("off");}}catch(JSONException e){a.notice("Unable to save. Please try again.");return;}
            String assignment=owner.getSelectedItemPosition()==1?"unassigned":"self";boolean tracking=enabled;
            if(all)new AlertDialog.Builder(a).setTitle("Track all calls?").setMessage("All calls on the selected SIMs will sync to CRM, including personal numbers. New numbers become leads. Matched recordings also upload when recording sync is on.").setNegativeButton("Cancel",null).setPositiveButton("OK",(dialog,which)->save(sims,assignment,true,tracking)).show();
            else save(sims,assignment,false,tracking);
        }).show();
    }
    // calls from before sign-in are not sent on their own; this sends the chosen days once, with their recordings
    void addOlder(){
        String[] labels={"Last 7 days","Last 30 days","Last 90 days","Last 6 months","Last 1 year"};int[] days={7,30,90,180,365};
        new android.app.AlertDialog.Builder(a).setTitle("Add older calls & recordings").setItems(labels,(d,i)->{
            long from=System.currentTimeMillis()-days[i]*86400000L;android.content.SharedPreferences p=prefs();
            p.edit().putLong("since",Math.min(p.getLong("since",System.currentTimeMillis()),from)).putLong("trackingSince",Math.min(p.getLong("trackingSince",System.currentTimeMillis()),from)).commit();
            // calls the CRM turned down before (often a lead that belonged to someone else then) are tried again
            try(QueueDb q=new QueueDb(a)){q.getWritableDatabase().execSQL("UPDATE calls SET uploaded=0 WHERE uploaded=-1 AND started>=?",new Object[]{from});}catch(Exception ignored){}
            a.notice("Adding calls from the "+labels[i].toLowerCase()+" on the SIMs you chose. Recordings follow in the background.");a.sync();
        }).setNegativeButton("Cancel",null).show();
    }
    void save(JSONObject sims,String assignment,boolean consent,boolean enabled){java.util.concurrent.atomic.AtomicBoolean saved=new java.util.concurrent.atomic.AtomicBoolean();a.work(()->{try{JSONObject policy=SyncEngine.requestApi(a,"/v1/tracking-preferences","PUT",new JSONObject().put("sims",sims).put("assignment",assignment).put("consent",consent));prefs().edit().putString("trackingPolicy",policy.toString()).putLong("trackingSince",System.currentTimeMillis()).commit();saved.set(true);}catch(Exception e){a.failure(e);}},()->{if(saved.get()){a.render();a.setSyncEnabled(enabled);a.callerOffered=false;a.handler.postDelayed(a::offerCaller,1500);}});}
    void setupCaller(){
        if(android.os.Build.VERSION.SDK_INT<29){a.notice("Caller details need Android 10 or later.");a.render();return;}
        android.app.role.RoleManager roles=a.getSystemService(android.app.role.RoleManager.class);
        if(!roles.isRoleAvailable(android.app.role.RoleManager.ROLE_CALL_SCREENING)){a.notice("Caller details are unavailable on this phone.");a.render();return;}
        a.pendingCallerSetup=true;
        if(!roles.isRoleHeld(android.app.role.RoleManager.ROLE_CALL_SCREENING)){a.startActivityForResult(roles.createRequestRoleIntent(android.app.role.RoleManager.ROLE_CALL_SCREENING),307);return;}
        if(!android.provider.Settings.canDrawOverlays(a)){a.startActivityForResult(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+a.getPackageName())),310);return;}
        a.pendingCallerSetup=false;prefs().edit().putBoolean("screenPop",true).remove("callerDeclined").commit();a.render();
    }
    void enableBridge(){a.pendingBridgeSetup=false;prefs().edit().putBoolean("clickToCall",true).commit();a.clickToCall.start();a.render();if(CompanySim.key(a).isEmpty()&&CompanySim.needed(a))CompanySim.choose(a,null);}
}
