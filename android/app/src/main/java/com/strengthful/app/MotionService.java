package com.strengthful.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.TriggerEvent;
import android.hardware.TriggerEventListener;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import java.util.Arrays;

/**
 * Records the accelerometer at 50 readings a second while the phone is moving, so walks and rides count with
 * the screen off. Where the phone has an air pressure sensor it also records that once a second, which is how
 * a hill walk is told from a flat one without asking where anyone is.
 * After three minutes lying still it lets go of the sensor and the wake lock, and waits for the phone's
 * significant-motion sensor. A slow alarm takes a short look too, for phones without that sensor.
 * The app reads the stored files the next time it is open.
 */
public class MotionService extends Service implements SensorEventListener {
    static final String PEEK = "com.strengthful.app.PEEK";
    /**
     * The sensor is asked for twice as many readings as are stored, and they are averaged in 20 ms steps,
     * so an engine shaking about 50 times a second cancels out instead of passing for slow pedalling.
     */
    private static final int ASKED_HZ = 100, STORED_HZ = 50;
    /** air pressure is asked for this often and stored as one average a second */
    private static final int PRESSURE_HZ = 5;
    private static final long STEP_NS = 1_000_000_000L / STORED_HZ;
    private static final int BATCH_US = 5_000_000;
    /** m/s^2: the spread of a phone that is not being carried stays under this */
    private static final double STILL = 0.35;
    /** m/s^2: walking and pedalling are well over this; with nothing over it for a while, nothing is stored */
    private static final double CARRIED = 0.8;
    private static final long KEEP_MS = 30_000L;
    private static final long SLEEP_AFTER_MS = 3 * 60_000L;
    private static final long PEEK_MS = 5_000L;
    private static final long LOCK_MS = 10 * 60_000L;

    private static volatile MotionService instance;

    private SensorManager sensors;
    private Sensor accelerometer, barometer, mover;
    private PowerManager.WakeLock wake;
    private HandlerThread thread;
    private volatile Handler worker;
    private MotionStore store;

    // the fields below belong to the worker thread
    private volatile boolean sampling = false;
    private boolean peeking = false, stay = false, armed = false;
    private long sleepAt = 0, lockedAt = 0, movedAt = 0;
    /** wall-clock time of sensor time zero, one per sensor, for phones whose clocks do not count from boot */
    private final double[] base = new double[2];
    // the second of air pressure being averaged
    private long airSecond = 0;
    private int inAir = 0;
    private double airT = 0, airSum = 0;
    private final double[] sum = new double[3], squares = new double[3];
    private int count = 0;
    // the 20 ms step being averaged
    private long step = 0;
    private int inStep = 0;
    private double stepT = 0;
    private final double[] stepSum = new double[3];

    private final TriggerEventListener moved = new TriggerEventListener() {
        @Override
        public void onTrigger(TriggerEvent event) {
            wake.acquire(PEEK_MS); // the phone may doze off again before the worker gets its turn
            post(() -> { armed = false; wakeUp(SLEEP_AFTER_MS, false); });
        }
    };

    static boolean enabled(Context c) {
        return c.getSharedPreferences("motion", Context.MODE_PRIVATE).getBoolean("enabled", false);
    }

    static void setEnabled(Context c, boolean on) {
        c.getSharedPreferences("motion", Context.MODE_PRIVATE).edit().putBoolean("enabled", on).commit();
    }

    static boolean running() { return instance != null; }

    static boolean isSampling() { MotionService s = instance; return s != null && s.sampling; }

    /** Looks for a few seconds whether the phone is moving. False when the service is not running. */
    static boolean peek() {
        MotionService s = instance;
        if (s == null || s.worker == null) return false;
        // held until the worker takes over: the alarm's own hold ends when the receiver returns
        if (s.wake != null && !s.sampling) s.wake.acquire(PEEK_MS * 2);
        s.post(() -> {
            if (!s.sampling) s.wakeUp(PEEK_MS, true);
            else s.wake.acquire(LOCK_MS); // the short hold above must not replace the long one
        });
        return true;
    }

    /** Hands over readings the sensor is still holding back. */
    static void hurry() {
        MotionService s = instance;
        if (s != null && s.sampling) s.sensors.flush(s);
    }

    /** For the test on an emulator, which never reports significant motion. */
    static void test(String action) {
        MotionService s = instance;
        if (s == null) return;
        s.post(() -> {
            if ("sleep".equals(action)) { s.stay = false; s.sleep(); }
            else if ("wake".equals(action)) s.wakeUp(SLEEP_AFTER_MS, false);
            else if ("stay".equals(action)) { s.stay = true; s.wakeUp(SLEEP_AFTER_MS, false); }
        });
    }

    private void post(Runnable r) {
        Handler h = worker;
        if (h != null) h.post(r);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        // Android insists on the notification first. It can refuse (say, a restart at a bad moment): give up quietly.
        if (!showNotification() || !enabled(this)) { stopSelf(); return START_NOT_STICKY; }
        if (instance == null) {
            sensors = (SensorManager) getSystemService(SENSOR_SERVICE);
            accelerometer = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (accelerometer == null) { stopSelf(); return START_NOT_STICKY; }
            barometer = sensors.getDefaultSensor(Sensor.TYPE_PRESSURE); // null on phones without one
            mover = sensors.getDefaultSensor(Sensor.TYPE_SIGNIFICANT_MOTION);
            wake = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "strengthful:move");
            wake.setReferenceCounted(false);
            store = MotionStore.get(this);
            store.open();
            thread = new HandlerThread("motion");
            thread.start();
            worker = new Handler(thread.getLooper());
            instance = this;
        }
        // started by the app or by a reboot: record at once, sleep later if nothing happens
        post(() -> wakeUp(SLEEP_AFTER_MS, false));
        return START_STICKY;
    }

    private boolean showNotification() {
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel("move", "Automatic tracking", NotificationManager.IMPORTANCE_LOW));
            PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
            Notification n = new Notification.Builder(this, "move")
                .setSmallIcon(R.drawable.ic_stat_plate)
                .setContentTitle("Noticing your walks and rides")
                .setContentText("They count by themselves. Tap to see them.")
                .setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).build();
            if (Build.VERSION.SDK_INT >= 34) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_HEALTH);
            else startForeground(7, n);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private void listen(boolean batched) {
        sensors.unregisterListener(this);
        int hold = batched ? BATCH_US : 0;
        sensors.registerListener(this, accelerometer, 1_000_000 / ASKED_HZ, hold, worker);
        if (barometer != null) sensors.registerListener(this, barometer, 1_000_000 / PRESSURE_HZ, hold, worker);
    }

    /** Records for at least `lease` ms. A peek records nothing until it finds movement. */
    private void wakeUp(long lease, boolean look) {
        if (instance != this) return; // asked just as the service stopped
        if (!enabled(this)) { stopSelf(); return; } // switched off while it was starting
        long now = SystemClock.elapsedRealtime();
        sleepAt = Math.max(sleepAt, now + lease);
        wake.acquire(LOCK_MS);
        lockedAt = now;
        if (!look) movedAt = now;
        if (sampling) {
            if (peeking && !look) { peeking = false; listen(true); }
            return;
        }
        if (armed) { sensors.cancelTriggerSensor(moved, mover); armed = false; }
        sampling = true;
        peeking = look;
        count = 0;
        Arrays.fill(sum, 0);
        Arrays.fill(squares, 0);
        inStep = 0;
        stepT = 0;
        Arrays.fill(stepSum, 0);
        inAir = 0;
        airT = 0;
        airSum = 0;
        listen(!look);
    }

    private void sleep() {
        if (instance != this) return;
        sensors.unregisterListener(this);
        sampling = false;
        peeking = false;
        sleepAt = 0;
        store.end();
        if (mover != null && !armed) armed = sensors.requestTriggerSensor(moved, mover);
        AlarmManager alarms = (AlarmManager) getSystemService(ALARM_SERVICE);
        // inexact on purpose: Android batches it with other wake-ups, and it needs no permission
        alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,
            SystemClock.elapsedRealtime() + (armed ? 15 : 5) * 60_000L, alarm());
        if (wake.isHeld()) wake.release();
    }

    private PendingIntent alarm() {
        return PendingIntent.getBroadcast(this, 1, new Intent(this, MotionReceiver.class).setAction(PEEK),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Sensor time counts from boot. This is it in wall-clock milliseconds, the same clock as Date.now(). */
    private double wallClock(long nanos, int sensor) {
        double ms = nanos / 1e6, age = SystemClock.elapsedRealtimeNanos() / 1e6 - ms;
        if (age > -1000 && age < 60_000) return System.currentTimeMillis() - age;
        // a few phones count from somewhere else
        if (base[sensor] == 0) base[sensor] = System.currentTimeMillis() - ms;
        return ms + base[sensor];
    }

    /** Readings are kept while the phone has been carried lately, and not while only taking a look. */
    private boolean keeping() {
        return !peeking && (stay || SystemClock.elapsedRealtime() - movedAt < KEEP_MS);
    }

    /** Air pressure, hPa, stored as one average a second: a record whose x is not a number. */
    private void air(SensorEvent e) {
        float hPa = e.values[0];
        if (!(hPa > 300 && hPa < 1100)) return; // no height anyone walks at: a broken reading
        long second = e.timestamp / 1_000_000_000L;
        if (second != airSecond && inAir > 0) {
            if (keeping()) store.add(airT / inAir, Float.NaN, (float) (airSum / inAir), 0f);
            inAir = 0;
            airT = 0;
            airSum = 0;
        }
        airSecond = second;
        inAir++;
        airT += wallClock(e.timestamp, 1);
        airSum += hPa;
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        if (!sampling) return;
        if (e.sensor.getType() == Sensor.TYPE_PRESSURE) { air(e); return; }
        double t = wallClock(e.timestamp, 0);
        long slot = e.timestamp / STEP_NS;
        if (slot != step && inStep > 0) take(); // may put the recorder to sleep: the next wake starts afresh
        step = slot;
        inStep++;
        stepT += t;
        for (int i = 0; i < 3; i++) stepSum[i] += e.values[i];
    }

    /** One reading to store and to judge: the average of what arrived in a 20 ms step. */
    private void take() {
        double t = stepT / inStep;
        double[] a = new double[3];
        for (int i = 0; i < 3; i++) { a[i] = stepSum[i] / inStep; stepSum[i] = 0; }
        stepT = 0;
        inStep = 0;
        if (keeping()) store.add(t, (float) a[0], (float) a[1], (float) a[2]);

        for (int i = 0; i < 3; i++) { sum[i] += a[i]; squares[i] += a[i] * a[i]; }
        if (++count < STORED_HZ * 2) return;
        double spread = 0;
        for (int i = 0; i < 3; i++) {
            spread += Math.max(0, squares[i] / count - (sum[i] / count) * (sum[i] / count));
            sum[i] = 0;
            squares[i] = 0;
        }
        count = 0;
        long now = SystemClock.elapsedRealtime();
        if (Math.sqrt(spread) >= CARRIED) movedAt = now;
        if (Math.sqrt(spread) >= STILL) {
            sleepAt = Math.max(sleepAt, now + SLEEP_AFTER_MS);
            if (peeking) { peeking = false; listen(true); }
        }
        if (!stay && now >= sleepAt) sleep();
        else if (now - lockedAt > LOCK_MS / 2) { wake.acquire(LOCK_MS); lockedAt = now; }
    }

    @Override
    public void onDestroy() {
        instance = null;
        if (worker != null) {
            // on the worker, after anything already waiting there, so nothing can switch the sensor back on
            worker.post(this::letGo);
            thread.quitSafely();
            worker = null;
        }
        super.onDestroy();
    }

    private void letGo() {
        sensors.unregisterListener(this);
        if (mover != null) sensors.cancelTriggerSensor(moved, mover);
        ((AlarmManager) getSystemService(ALARM_SERVICE)).cancel(alarm());
        sampling = false;
        if (instance == null) store.shut(); // unless a new service has already taken over
        else store.end();
        if (wake.isHeld()) wake.release();
    }

    @Override public void onAccuracyChanged(Sensor s, int a) {}
    @Override public IBinder onBind(Intent i) { return null; }
}
