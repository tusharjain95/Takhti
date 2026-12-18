package com.takhti.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/** Remembers scheduled reminders so they survive a reboot or a timezone change. */
final class ReminderStore {
    static final String PREFS="takhti-reminders", KEY="list";
    static final String CHANNEL="takhti-reminders";

    private final SharedPreferences store;
    ReminderStore(Context context){store=context.getSharedPreferences(PREFS,Context.MODE_PRIVATE);}

    synchronized JSONArray all(){
        try{return new JSONArray(store.getString(KEY,"[]"));}catch(Exception e){return new JSONArray();}
    }

    synchronized void save(JSONArray list){store.edit().putString(KEY,list.toString()).apply();}

    synchronized void put(String recordId,String title,long at){
        JSONArray list=all();
        JSONArray next=new JSONArray();
        for(int i=0;i<list.length();i++){
            JSONObject row=list.optJSONObject(i);
            if(row==null||recordId.equals(row.optString("recordId")))continue;
            next.put(row);
        }
        try{next.put(new JSONObject().put("recordId",recordId).put("title",title).put("at",at));}catch(Exception ignored){}
        save(next);
    }

    synchronized void remove(String recordId){
        JSONArray list=all();
        JSONArray next=new JSONArray();
        for(int i=0;i<list.length();i++){
            JSONObject row=list.optJSONObject(i);
            if(row==null||recordId.equals(row.optString("recordId")))continue;
            next.put(row);
        }
        save(next);
    }

    static int notificationId(String recordId){return Math.abs(recordId.hashCode()%100000)+1;}

    static void schedule(Context context,String recordId,String title,long at){
        if(at<=System.currentTimeMillis())return;
        AlarmManager manager=(AlarmManager)context.getSystemService(Context.ALARM_SERVICE);
        if(manager==null)return;
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,intent(context,recordId,title));
    }

    static void cancel(Context context,String recordId){
        AlarmManager manager=(AlarmManager)context.getSystemService(Context.ALARM_SERVICE);
        if(manager!=null)manager.cancel(intent(context,recordId,""));
    }

    private static PendingIntent intent(Context context,String recordId,String title){
        Intent fire=new Intent(context,ReminderReceiver.class).putExtra("recordId",recordId).putExtra("title",title);
        return PendingIntent.getBroadcast(context,notificationId(recordId),fire,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }

    /** Re-arms everything still in the future; called after boot, a clock change or a timezone change. */
    static void rescheduleAll(Context context){
        ReminderStore store=new ReminderStore(context);
        JSONArray list=store.all();
        JSONArray keep=new JSONArray();
        long now=System.currentTimeMillis();
        for(int i=0;i<list.length();i++){
            JSONObject row=list.optJSONObject(i);
            if(row==null)continue;
            long at=row.optLong("at",0);
            String recordId=row.optString("recordId","");
            if(recordId.isEmpty()||at<=now)continue;
            schedule(context,recordId,row.optString("title","Takhti task"),at);
            keep.put(row);
        }
        store.save(keep);
    }
}
