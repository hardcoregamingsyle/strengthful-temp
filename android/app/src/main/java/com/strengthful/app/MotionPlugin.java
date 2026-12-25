package com.strengthful.app;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.hardware.Sensor;
import android.hardware.SensorManager;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** Bridge between the app and MotionService. */
@CapacitorPlugin(
    name = "MotionRecorder",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class MotionPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        MotionService.setEnabled(getContext(), true);
        try {
            getContext().startForegroundService(new Intent(getContext(), MotionService.class));
            call.resolve(state());
        } catch (Exception e) { call.reject("Could not start recording", e); }
    }

    /** wipe: also delete the stored readings. */
    @PluginMethod
    public void stop(PluginCall call) {
        MotionService.setEnabled(getContext(), false);
        // Android crashes an app that stops a service before it has shown its notification. One that is
        // still starting sees it has been switched off and stops itself.
        if (MotionService.running()) getContext().stopService(new Intent(getContext(), MotionService.class));
        if (call.getBoolean("wipe", false)) {
            MotionStore store = MotionStore.get(getContext());
            store.shut(); // the service stops a moment later and must not write after this
            store.wipe();
        }
        call.resolve();
    }

    @PluginMethod
    public void status(PluginCall call) { call.resolve(state()); }

    /** Only Android 13 and later ask. A "no" is fine: recording works, the notification is just hidden. */
    @PluginMethod
    public void requestNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "answered");
        } else answered(call);
    }

    @PermissionCallback
    private void answered(PluginCall call) {
        call.resolve(new JSObject().put("notifications", notificationsOn()));
    }

    /** data: base64 records (see MotionStore) from file `file`; read on from `seq` and `off`. */
    @PluginMethod
    public void drain(PluginCall call) {
        MotionService.hurry();
        MotionStore.Chunk c = MotionStore.get(getContext()).read(call.getInt("seq", 0), call.getInt("off", 0));
        JSObject r = new JSObject();
        r.put("data", Base64.encodeToString(c.data, Base64.NO_WRAP));
        r.put("file", c.file);
        r.put("seq", c.seq);
        r.put("off", c.off);
        r.put("more", c.more);
        call.resolve(r);
    }

    @PluginMethod
    public void ack(PluginCall call) {
        MotionStore.get(getContext()).ack(call.getInt("seq", 0));
        call.resolve();
    }

    /** Sleep, wake or stay awake on demand, in test builds only. */
    @PluginMethod
    public void debug(PluginCall call) {
        if ((getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) {
            call.reject("Test builds only");
            return;
        }
        MotionService.test(call.getString("action", ""));
        call.resolve();
    }

    private boolean notificationsOn() {
        NotificationManager nm = getContext().getSystemService(NotificationManager.class);
        return nm != null && nm.areNotificationsEnabled();
    }

    private JSObject state() {
        SensorManager sensors = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        JSObject r = new JSObject();
        r.put("enabled", MotionService.enabled(getContext()));
        r.put("running", MotionService.running());
        r.put("sampling", MotionService.isSampling());
        r.put("sensor", sensors != null && sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) != null);
        r.put("barometer", sensors != null && sensors.getDefaultSensor(Sensor.TYPE_PRESSURE) != null);
        r.put("notifications", notificationsOn());
        return r;
    }
}
