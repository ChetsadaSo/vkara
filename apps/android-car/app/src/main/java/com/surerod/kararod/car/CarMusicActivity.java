package com.surerod.kararod.car;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.content.ContextCompat;

/** Small native companion screen used to start and inspect the foreground car service. */
public final class CarMusicActivity extends Activity {
    private EditText roomInput;
    private EditText passwordInput;
    private TextView statusText;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        buildUi();
        requestNotificationPermissionIfNeeded();
        handleIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIntent(intent);
    }

    private void buildUi() {
        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(48, 48, 48, 48);
        root.setGravity(Gravity.CENTER_HORIZONTAL);
        root.setBackgroundColor(Color.WHITE);

        TextView title = new TextView(this);
        title.setText("SureRod Music");
        title.setTextColor(Color.rgb(15, 23, 42));
        title.setTextSize(28);
        title.setGravity(Gravity.CENTER);
        root.addView(title, fullWidth(72));

        TextView subtitle = new TextView(this);
        subtitle.setText("เปิดเสียงคารารถต่อแม้ดับหน้าจอ\nใช้กับ Android Auto ได้");
        subtitle.setTextColor(Color.rgb(71, 85, 105));
        subtitle.setTextSize(16);
        subtitle.setGravity(Gravity.CENTER);
        root.addView(subtitle, fullWidth(80));

        roomInput = new EditText(this);
        roomInput.setHint("รหัสห้อง เช่น 8243");
        roomInput.setSingleLine(true);
        roomInput.setInputType(InputType.TYPE_CLASS_NUMBER);
        root.addView(roomInput, fullWidth(64));

        passwordInput = new EditText(this);
        passwordInput.setHint("รหัสผ่านห้อง (ถ้ามี)");
        passwordInput.setSingleLine(true);
        root.addView(passwordInput, fullWidth(64));

        Button connect = new Button(this);
        connect.setText("เปิด SureRod Music ในรถ");
        connect.setOnClickListener(view -> startCarService());
        root.addView(connect, fullWidth(64));

        Button stop = new Button(this);
        stop.setText("หยุดเสียง");
        stop.setOnClickListener(view -> {
            stopService(new Intent(this, CarMusicService.class));
            setStatus("หยุดบริการแล้ว");
        });
        root.addView(stop, fullWidth(64));

        statusText = new TextView(this);
        statusText.setTextColor(Color.rgb(71, 85, 105));
        statusText.setTextSize(14);
        statusText.setGravity(Gravity.CENTER);
        root.addView(statusText, fullWidth(80));

        setContentView(root);
    }

    private LinearLayout.LayoutParams fullWidth(int height) {
        return new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                height
        );
    }

    private void handleIntent(Intent intent) {
        Uri data = intent == null ? null : intent.getData();
        String roomId = data == null ? intent == null ? null : intent.getStringExtra(CarMusicService.EXTRA_ROOM_ID) : data.getQueryParameter(CarMusicService.EXTRA_ROOM_ID);
        String password = data == null ? intent == null ? null : intent.getStringExtra(CarMusicService.EXTRA_PASSWORD) : data.getQueryParameter(CarMusicService.EXTRA_PASSWORD);
        String shareUrl = data == null ? intent == null ? null : intent.getStringExtra(CarMusicService.EXTRA_SHARE_URL) : data.getQueryParameter(CarMusicService.EXTRA_SHARE_URL);
        if (roomId == null || roomId.trim().isEmpty()) return;
        roomInput.setText(roomId);
        if (password != null) passwordInput.setText(password);
        startCarService(roomId.trim(), password, shareUrl);
    }

    private void startCarService() {
        String roomId = roomInput.getText().toString().trim();
        String password = passwordInput.getText().toString().trim();
        if (roomId.isEmpty()) {
            setStatus("กรอกรหัสห้องก่อน");
            return;
        }
        startCarService(roomId, password, null);
    }

    private void startCarService(String roomId, String password, String shareUrl) {
        Intent serviceIntent = new Intent(this, CarMusicService.class)
                .setAction(CarMusicService.ACTION_START)
                .putExtra(CarMusicService.EXTRA_ROOM_ID, roomId)
                .putExtra(CarMusicService.EXTRA_PASSWORD, password)
                .putExtra(CarMusicService.EXTRA_SHARE_URL, shareUrl);
        ContextCompat.startForegroundService(this, serviceIntent);
        setStatus("กำลังเชื่อมต่อห้อง " + roomId + "…");
    }

    private void setStatus(String value) {
        if (statusText != null) statusText.setText(value);
    }

    private void requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1001);
        }
    }
}
