package com.strengthful.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.ArrayList;

/**
 * Records the accelerometer at 50 Hz, and GPS if allowed, while a walk or run is active.
 * It keeps going with the screen off. Everything stays in memory until the app collects it.
 */
public class MotionService extends Service implements SensorEventListener, LocationListener {
    static final int HZ = 50;
    private static final int CAPACITY = HZ * 3600 * 4;
    private static final Object LOCK = new Object();
    private static float[] xyz;
    private static double[] times;
    private static int count = 0;
    private static final ArrayList<double[]> fixes = new ArrayList<>();
    static volatile boolean running = false;

    private SensorManager sensors;
    private LocationManager places;
    private PowerManager.WakeLock wake;
    private double last = 0;

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        boolean gps = intent != null && intent.getBooleanExtra("gps", false)
            && checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("move", "Walks and runs", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, "move")
            .setSmallIcon(R.drawable.ic_stat_plate)
            .setContentTitle("Counting your movement")
            .setContentText("Tap to see your pace or finish.")
            .setContentIntent(open).setOngoing(true).build();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH | (gps ? ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION : 0));
        } else if (Build.VERSION.SDK_INT >= 29 && gps) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        else startForeground(7, n);
        if (running) return START_NOT_STICKY;

        synchronized (LOCK) { xyz = new float[CAPACITY * 3]; times = new double[CAPACITY]; count = 0; fixes.clear(); }
        sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
        Sensor a = sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        if (a == null) { stopSelf(); return START_NOT_STICKY; }
        sensors.registerListener(this, a, 1000000 / HZ);
        wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "strengthful:move");
        wake.acquire(4 * 3600 * 1000L);
        if (gps) {
            places = (LocationManager) getSystemService(LOCATION_SERVICE);
            try { places.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, this); } catch (Exception e) { places = null; }
        }
        running = true;
        return START_NOT_STICKY;
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        // Sensor time counts from boot. Shift it to wall-clock milliseconds, the same clock as Date.now().
        double t = System.currentTimeMillis() - (SystemClock.elapsedRealtimeNanos() - e.timestamp) / 1e6;
        if (t - last < 1000.0 / HZ * 0.6) return;
        last = t;
        synchronized (LOCK) {
            if (xyz == null || count >= CAPACITY) return;
            xyz[count * 3] = e.values[0];
            xyz[count * 3 + 1] = e.values[1];
            xyz[count * 3 + 2] = e.values[2];
            times[count++] = t;
        }
    }

    @Override
    public void onLocationChanged(Location l) {
        synchronized (LOCK) {
            fixes.add(new double[] { l.getTime(), l.getLatitude(), l.getLongitude(),
                l.hasSpeed() ? l.getSpeed() : Double.NaN, l.hasAltitude() ? l.getAltitude() : Double.NaN, l.hasAccuracy() ? l.getAccuracy() : 999 });
        }
    }

    static byte[] drain() {
        synchronized (LOCK) {
            ByteBuffer b = ByteBuffer.allocate(count * 20).order(ByteOrder.LITTLE_ENDIAN);
            for (int i = 0; i < count; i++) {
                b.putDouble(times[i]);
                b.putFloat(xyz[i * 3]); b.putFloat(xyz[i * 3 + 1]); b.putFloat(xyz[i * 3 + 2]);
            }
            count = 0;
            return b.array();
        }
    }

    static byte[] drainGeo() {
        synchronized (LOCK) {
            ByteBuffer b = ByteBuffer.allocate(fixes.size() * 48).order(ByteOrder.LITTLE_ENDIAN);
            for (double[] f : fixes) for (double v : f) b.putDouble(v);
            fixes.clear();
            return b.array();
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        if (sensors != null) sensors.unregisterListener(this);
        if (places != null) places.removeUpdates(this);
        if (wake != null && wake.isHeld()) wake.release();
        super.onDestroy();
    }

    @Override public void onAccuracyChanged(Sensor s, int a) {}
    @Override public void onProviderEnabled(String p) {}
    @Override public void onProviderDisabled(String p) {}
    @Override public IBinder onBind(Intent i) { return null; }
}
