package com.strengthful.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;

/**
 * The stored readings, in small numbered files of 20-byte records (time in ms as a double, then x, y, z as
 * floats), so they survive the app being closed. The oldest are dropped at a size and an age limit.
 * A record whose x is not a number is air pressure instead of movement: y holds it, in hPa.
 */
final class MotionStore {
    private static final int RECORD = 20;
    /** one file is about a minute at 50 Hz */
    private static final int PER_FILE = 3000;
    /** about eleven hours of movement */
    private static final long MAX_BYTES = 40L * 1024 * 1024;
    private static final long MAX_AGE_MS = 7L * 24 * 3600 * 1000;

    static final class Chunk {
        final byte[] data;
        final int file, seq, off;
        final boolean more;
        Chunk(byte[] data, int file, int seq, int off, boolean more) {
            this.data = data; this.file = file; this.seq = seq; this.off = off; this.more = more;
        }
    }

    private static MotionStore one;

    static synchronized MotionStore get(Context c) {
        if (one == null) one = new MotionStore(c.getApplicationContext());
        return one;
    }

    private final File dir;
    private final SharedPreferences prefs;
    /** two seconds are held in memory, so the flash is not written fifty times a second */
    private final ByteBuffer buffer = ByteBuffer.allocate(100 * RECORD).order(ByteOrder.LITTLE_ENDIAN);
    /** the file being written, or -1 */
    private int current = -1;
    private int written = 0;
    private boolean open = false;

    private MotionStore(Context c) {
        dir = new File(c.getFilesDir(), "motion");
        prefs = c.getSharedPreferences("motion-store", Context.MODE_PRIVATE);
    }

    private File file(int n) { return new File(dir, n + ".bin"); }

    /** Numbers of the stored files, oldest first. */
    private int[] list() {
        String[] names = dir.list();
        if (names == null) return new int[0];
        int[] all = new int[names.length];
        int count = 0;
        for (String name : names) {
            if (!name.endsWith(".bin")) continue;
            try { all[count] = Integer.parseInt(name.substring(0, name.length() - 4)); count++; } catch (NumberFormatException e) { /* not ours */ }
        }
        all = Arrays.copyOf(all, count);
        Arrays.sort(all);
        return all;
    }

    synchronized void open() { open = true; }

    /** Stops accepting readings and saves what is held. */
    synchronized void shut() { end(); open = false; }

    synchronized void add(double t, float x, float y, float z) {
        if (!open) return;
        buffer.putDouble(t).putFloat(x).putFloat(y).putFloat(z);
        if (!buffer.hasRemaining()) flush();
    }

    synchronized void flush() {
        if (buffer.position() == 0) return;
        if (current < 0) {
            // numbers are never used twice, so a reader's place stays valid
            current = prefs.getInt("next", 1);
            prefs.edit().putInt("next", current + 1).commit();
            written = 0;
            dir.mkdirs();
        }
        boolean ok = true;
        try (FileOutputStream out = new FileOutputStream(file(current), true)) {
            out.write(buffer.array(), 0, buffer.position());
        } catch (IOException e) {
            ok = false; // no room: these two seconds are lost, nothing else
        }
        written += buffer.position() / RECORD;
        buffer.clear();
        if (!ok || written >= PER_FILE) { current = -1; trim(); }
    }

    /** Finishes the current file. */
    synchronized void end() { flush(); current = -1; }

    private void trim() {
        int[] all = list();
        long total = 0;
        for (int n : all) total += file(n).length();
        long old = System.currentTimeMillis() - MAX_AGE_MS;
        for (int n : all) {
            File f = file(n);
            if (total <= MAX_BYTES && f.lastModified() >= old) break;
            total -= f.length();
            f.delete();
        }
    }

    /** Up to one file of records from file `from` (or the next one there is), starting `off` records in. */
    synchronized Chunk read(int from, int off) {
        flush();
        int[] all = list();
        for (int i = 0; i < all.length; i++) {
            int n = all[i];
            if (n < from) continue;
            if (n != from) off = 0;
            File f = file(n);
            int records = (int) (f.length() / RECORD);
            off = Math.max(0, Math.min(off, records));
            int take = Math.min(PER_FILE, records - off);
            byte[] data = new byte[take * RECORD];
            if (take > 0) {
                try (RandomAccessFile in = new RandomAccessFile(f, "r")) {
                    in.seek((long) off * RECORD);
                    in.readFully(data);
                } catch (IOException e) {
                    data = new byte[0];
                    take = records - off; // unreadable: skip it rather than ask for it for ever
                }
            }
            boolean done = off + take >= records && n != current;
            boolean more = done ? i + 1 < all.length : off + take < records;
            return new Chunk(data, n, done ? n + 1 : n, done ? 0 : off + take, more);
        }
        return new Chunk(new byte[0], from, from, off, false);
    }

    /** Deletes the files before `seq`. */
    synchronized void ack(int seq) {
        for (int n : list()) if (n < seq && n != current) file(n).delete();
    }

    synchronized void wipe() {
        buffer.clear();
        current = -1;
        for (int n : list()) file(n).delete();
    }
}
