package com.takhti.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** Fires a local reminder for one dated task. Runs with the app closed. */
public final class ReminderReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){
        if(intent==null)return;
        String recordId=intent.getStringExtra("recordId");
        String title=intent.getStringExtra("title");
        if(recordId==null||recordId.isEmpty())return;
        if(title==null||title.isEmpty())title="Takhti task";
        NotificationManager manager=(NotificationManager)context.getSystemService(Context.NOTIFICATION_SERVICE);
        if(manager==null)return;
        if(Build.VERSION.SDK_INT>=Build.VERSION_CODES.O){
            NotificationChannel channel=new NotificationChannel(ReminderStore.CHANNEL,"Task reminders",NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription("Reminders for dated tasks in Takhti");
            manager.createNotificationChannel(channel);
        }
        Intent open=new Intent(context,MainActivity.class)
            .putExtra("recordId",recordId)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent tap=PendingIntent.getActivity(context,ReminderStore.notificationId(recordId),open,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder builder=Build.VERSION.SDK_INT>=Build.VERSION_CODES.O
            ? new Notification.Builder(context,ReminderStore.CHANNEL)
            : new Notification.Builder(context);
        builder.setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText("Tap to open this note in Takhti.")
            .setAutoCancel(true)
            .setContentIntent(tap);
        try{manager.notify(ReminderStore.notificationId(recordId),builder.build());}catch(SecurityException ignored){}
        new ReminderStore(context).remove(recordId);
    }
}
