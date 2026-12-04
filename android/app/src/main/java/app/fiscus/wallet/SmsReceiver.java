package app.fiscus.wallet;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Telephony;
import android.telephony.SmsMessage;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * When a bank debit alert arrives, post a notification so the spend can be added with one tap.
 * The spend itself is created by the app (which holds the encrypted data) when it next opens.
 */
public class SmsReceiver extends BroadcastReceiver {

    private static final Pattern AMOUNT = Pattern.compile("(?:rs\\.?|inr|₹)\\s*([\\d,]+(?:\\.\\d{1,2})?)", Pattern.CASE_INSENSITIVE);
    private static final Pattern DEBIT = Pattern.compile("\\b(debited|spent|paid|purchase|withdrawn|sent|charged|txn|transaction)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern OTP = Pattern.compile("\\b(otp|one[\\s-]?time password|verification code)\\b", Pattern.CASE_INSENSITIVE);

    static boolean looksLikeTransaction(String body) {
        return AMOUNT.matcher(body).find() && DEBIT.matcher(body).find() && !OTP.matcher(body).find();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        StringBuilder sb = new StringBuilder();
        for (SmsMessage m : Telephony.Sms.Intents.getMessagesFromIntent(intent)) sb.append(m.getMessageBody());
        String body = sb.toString();
        if (!looksLikeTransaction(body) || !Pattern.compile("\\b(debited|spent|paid|purchase|withdrawn|charged)\\b", Pattern.CASE_INSENSITIVE).matcher(body).find()) return;

        Matcher a = AMOUNT.matcher(body);
        String amount = a.find() ? "₹" + a.group(1) : "A spend";

        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("sms") == null) {
            NotificationChannel ch = new NotificationChannel("sms", "Spends from SMS", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("Spends added from your bank messages");
            nm.createNotificationChannel(ch);
        }
        Intent open = new Intent(context, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 7, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(context, "sms")
            .setSmallIcon(R.drawable.ic_stat_fiscus)
            .setColor(0xFF10A36B)
            .setContentTitle(amount + " spent")
            .setContentText("Tap to add it to Fiscus")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setContentIntent(pi);
        try {
            NotificationManagerCompat.from(context).notify((int) (System.currentTimeMillis() % 100000), b.build());
        } catch (SecurityException ignored) {
            // Notifications not allowed — the spend is still picked up when the app opens.
        }
    }
}
