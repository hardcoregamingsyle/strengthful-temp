package com.strengthful.app;

import android.Manifest;
import android.content.Intent;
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
    permissions = @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION })
)
public class MotionPlugin extends Plugin {
    @PluginMethod
    public void start(PluginCall call) {
        if (call.getBoolean("gps", false) && getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "begin");
        } else begin(call);
    }

    @PermissionCallback
    private void begin(PluginCall call) {
        boolean gps = call.getBoolean("gps", false) && getPermissionState("location") == PermissionState.GRANTED;
        try {
            getContext().startForegroundService(new Intent(getContext(), MotionService.class).putExtra("gps", gps));
            call.resolve(new JSObject().put("gps", gps));
        } catch (Exception e) { call.reject("Could not start recording", e); }
    }

    /** data: base64 records of double t, float x, y, z. geo: base64 records of six doubles. */
    @PluginMethod
    public void drain(PluginCall call) {
        JSObject r = new JSObject();
        r.put("running", MotionService.running);
        r.put("data", Base64.encodeToString(MotionService.drain(), Base64.NO_WRAP));
        r.put("geo", Base64.encodeToString(MotionService.drainGeo(), Base64.NO_WRAP));
        call.resolve(r);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), MotionService.class));
        call.resolve();
    }
}
