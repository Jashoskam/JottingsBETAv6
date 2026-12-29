package app.jottinglabs.notes;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.*;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;

public class Notebook extends Activity {
    private SQLiteDatabase db;
    private SimpleCursorAdapter adapter;
    private void releaseList() {
        if (adapter != null) adapter.changeCursor(null);
        adapter = null;
    }
    private long id;
    private EditText editor;
    private final Handler timer = new Handler(Looper.getMainLooper());
    private final Runnable autosave = () -> save();
    private int dp(int n) { return Math.round(getResources().getDisplayMetrics().density * n); }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        db = openOrCreateDatabase("notes.db", MODE_PRIVATE, null);
        db.execSQL("CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY, body TEXT NOT NULL, edited INTEGER)");
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, this::goBack);
        }
        long last = state == null ? 0 : state.getLong("note");
        if (last > 0) edit(last); else home();
    }

    private LinearLayout page() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setOnApplyWindowInsetsListener((v,insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars() |
                    WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(safe.left,safe.top,safe.right,safe.bottom);
            } else {
                v.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(root);
        return root;
    }
    private LinearLayout bar(LinearLayout root) {
        LinearLayout row = new LinearLayout(this);
        row.setPadding(dp(12),dp(12),dp(12),dp(8));
        row.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(row);
        return row;
    }
    private void button(LinearLayout row, String label, Runnable action) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setOnClickListener(v -> action.run());
        row.addView(b);
    }
    private void watch(EditText input, Runnable action) {
        input.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s,int start,int count,int after) {}
            public void onTextChanged(CharSequence s,int start,int before,int count) {}
            public void afterTextChanged(Editable s) { action.run(); }
        });
    }
    private void home() {
        editor = null;
        id = 0;
        LinearLayout root = page(), row = bar(root);
        TextView title = new TextView(this);
        title.setText("Jottings");
        title.setTextSize(24);
        row.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        button(row,"Import",() -> startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("text/*"),1));
        button(row,"+ New",() -> create(""));
        EditText search = new EditText(this);
        search.setHint("Search notes");
        search.setSingleLine();
        root.addView(search);
        TextView hint = new TextView(this);
        hint.setPadding(dp(16),dp(8),dp(16),dp(8));
        hint.setText("On this device · Export before uninstalling");
        root.addView(hint);
        ListView list = new ListView(this);
        root.addView(list);
        adapter = new SimpleCursorAdapter(this,android.R.layout.simple_list_item_1,null,
                new String[]{"title"},new int[]{android.R.id.text1},0);
        list.setAdapter(adapter);
        Runnable refresh = () -> {
            if (adapter == null) return;
            Cursor cursor = db.rawQuery("SELECT id AS _id, coalesce(nullif(substr(body,1,80),''),'Untitled') AS title FROM notes WHERE instr(lower(body),lower(?))>0 ORDER BY edited DESC,id DESC",
                    new String[]{search.getText().toString()});
            adapter.changeCursor(cursor);
        };
        list.setOnItemClickListener((parent,v,pos,key) -> edit(key));
        watch(search,refresh);
        refresh.run();
    }
    private void create(String body) {
        ContentValues values = new ContentValues();
        values.put("body",body);
        values.put("edited",System.currentTimeMillis());
        long key = db.insert("notes",null,values);
        if (key > 0) edit(key); else message("Unable to create note. Check free space.");
    }
    private void edit(long key) {
        try (Cursor c = db.rawQuery("SELECT body FROM notes WHERE id=?",new String[]{String.valueOf(key)})) {
            if (!c.moveToFirst()) { home(); return; }
            releaseList();
            id = key;
            LinearLayout root = page(), row = bar(root);
            button(row,"‹ Notes",this::goBack);
            button(row,"Export .md",() -> startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE).setType("text/markdown").putExtra(Intent.EXTRA_TITLE,"Jotting.md"),2));
            editor = new EditText(this);
            editor.setGravity(Gravity.TOP);
            editor.setPadding(dp(20),dp(16),dp(20),dp(16));
            editor.setBackground(null);
            editor.setHint("Write a note…");
            editor.setFilters(new InputFilter[]{new InputFilter.LengthFilter(1048576)});
            editor.setText(c.getString(0));
            root.addView(editor,new LinearLayout.LayoutParams(-1,0,1));
            watch(editor,() -> { timer.removeCallbacks(autosave); timer.postDelayed(autosave,350); });
        }
    }
    private boolean save() {
        timer.removeCallbacks(autosave);
        if (editor == null) return true;
        try {
            db.execSQL("UPDATE notes SET body=?, edited=? WHERE id=? AND body<>?",
                new Object[]{editor.getText().toString(),System.currentTimeMillis(),id,editor.getText().toString()});
            return true;
        } catch (RuntimeException e) { message("Unsaved changes. Export a copy."); return false; }
    }
    private void message(String text) { Toast.makeText(this,text,Toast.LENGTH_LONG).show(); }
    private void goBack() { if (editor == null) finish(); else if (save()) home(); }
    @Override public void onBackPressed() { goBack(); }
    @Override protected void onPause() { save(); super.onPause(); }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); out.putLong("note",id); }
    @Override protected void onDestroy() { timer.removeCallbacks(autosave); releaseList(); db.close(); super.onDestroy(); }
    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        if (result != RESULT_OK || data == null || data.getData() == null) return;
        try {
            if (code == 1) {
                try (InputStream in = getContentResolver().openInputStream(data.getData())) {
                    ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    for (int n; (n=in.read(buf))!=-1;) {
                        if (bytes.size()+n>1048576) { message("Choose a file under 1 MiB"); return; }
                        bytes.write(buf,0,n);
                    }
                    create(StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes.toByteArray())).toString());
                }
            } else if (code == 2 && editor != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData(),"wt")) {
                    out.write(editor.getText().toString().getBytes(StandardCharsets.UTF_8));
                }
                message("Markdown exported");
            }
        } catch (Exception e) { message("File operation failed. Check access and UTF-8 encoding."); }
    }
}
