package com.strengthful.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Starts automatic tracking again after a restart or an update, and wakes it for a short look now and then. */
public class MotionReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        boolean peek = MotionService.PEEK.equals(action);
        if (!peek && !Intent.ACTION_BOOT_COMPLETED.equals(action) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            && !"android.intent.action.QUICKBOOT_POWERON".equals(action)) return;
        if (!MotionService.enabled(context)) return;
        if (peek && MotionService.peek()) return;
        try {
            context.startForegroundService(new Intent(context, MotionService.class));
        } catch (Exception e) {
            // Android says not now: opening the app starts it again
        }
    }
}
