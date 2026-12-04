package app.fiscus.wallet;

import android.Manifest;
import android.database.Cursor;
import android.net.Uri;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Reads bank / card / UPI alerts from the SMS inbox so the web layer can turn them into spends.
 * Only message bodies that look like money movements are returned; nothing leaves the device.
 */
@CapacitorPlugin(
    name = "SmsInbox",
    permissions = { @Permission(alias = "sms", strings = { Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS }) }
)
public class SmsInboxPlugin extends Plugin {

    @PluginMethod
    public void checkPermission(PluginCall call) {
        JSObject r = new JSObject();
        r.put("granted", getPermissionState("sms") == PermissionState.GRANTED);
        call.resolve(r);
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            checkPermission(call);
            return;
        }
        requestPermissionForAlias("sms", call, "smsPermsCallback");
    }

    @PermissionCallback
    private void smsPermsCallback(PluginCall call) {
        checkPermission(call);
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            call.reject("SMS permission not granted", "NO_PERMISSION");
            return;
        }
        long since = call.getLong("since", 0L);
        int limit = call.getInt("limit", 300);
        JSArray out = new JSArray();
        Uri inbox = Uri.parse("content://sms/inbox");
        String[] cols = { "body", "address", "date" };
        try (Cursor c = getContext().getContentResolver().query(inbox, cols, "date > ?", new String[] { String.valueOf(since) }, "date DESC")) {
            if (c != null) {
                int n = 0;
                while (c.moveToNext() && n < limit) {
                    String body = c.getString(0);
                    if (body == null || !SmsReceiver.looksLikeTransaction(body)) continue;
                    JSObject m = new JSObject();
                    m.put("body", body);
                    m.put("address", c.getString(1));
                    m.put("date", c.getLong(2));
                    out.put(m);
                    n++;
                }
            }
        } catch (Exception e) {
            call.reject("Could not read messages: " + e.getMessage());
            return;
        }
        JSObject r = new JSObject();
        r.put("messages", out);
        call.resolve(r);
    }
}
