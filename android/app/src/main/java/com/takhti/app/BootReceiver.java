package com.takhti.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Android forgets alarms on a reboot and shifts them on a clock or timezone change. Re-arm them. */
public final class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){
        String action=intent==null?null:intent.getAction();
        if(action==null)return;
        if(Intent.ACTION_BOOT_COMPLETED.equals(action)
            ||Intent.ACTION_TIME_CHANGED.equals(action)
            ||Intent.ACTION_TIMEZONE_CHANGED.equals(action)
            ||Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)){
            ReminderStore.rescheduleAll(context);
        }
    }
}
