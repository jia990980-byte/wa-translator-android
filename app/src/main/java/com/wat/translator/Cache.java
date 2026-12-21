package com.wat.translator;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

/** 翻译结果永久保存在手机上：同一句话只翻一次，以后不再花钱 */
final class Cache extends SQLiteOpenHelper {
    private static final int MAX_ROWS = 60000;
    private static Cache inst;
    private int puts = 0;

    static synchronized Cache get(Context c) {
        if (inst == null) inst = new Cache(c.getApplicationContext());
        return inst;
    }

    private Cache(Context c) {
        super(c, "wat-cache.db", null, 1);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE t (k TEXT PRIMARY KEY, v TEXT NOT NULL, at INTEGER NOT NULL)");
        db.execSQL("CREATE INDEX t_at ON t(at)");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldV, int newV) {}

    synchronized String read(String k) {
        try (Cursor cur = getReadableDatabase().rawQuery("SELECT v FROM t WHERE k = ?", new String[] { k })) {
            if (cur.moveToFirst()) {
                String v = cur.getString(0);
                ContentValues cv = new ContentValues();
                cv.put("at", System.currentTimeMillis());
                getWritableDatabase().update("t", cv, "k = ?", new String[] { k });
                return v;
            }
        } catch (Exception ignored) {}
        return null;
    }

    synchronized void write(String k, String v) {
        try {
            ContentValues cv = new ContentValues();
            cv.put("k", k);
            cv.put("v", v);
            cv.put("at", System.currentTimeMillis());
            SQLiteDatabase db = getWritableDatabase();
            db.insertWithOnConflict("t", null, cv, SQLiteDatabase.CONFLICT_REPLACE);
            if (++puts % 500 == 0) {
                long n = android.database.DatabaseUtils.queryNumEntries(db, "t");
                if (n > MAX_ROWS) {
                    db.execSQL("DELETE FROM t WHERE k IN (SELECT k FROM t ORDER BY at ASC LIMIT " + (n - MAX_ROWS + 10000) + ")");
                }
            }
        } catch (Exception ignored) {}
    }
}
