package in.wefik.wedesk.printer;

import android.app.Service;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.media.ExifInterface;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Messenger;
import android.os.ParcelFileDescriptor;
import android.os.Process;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;

/**
 * Draws one file in a process of its own that has no rights: no network, no files, nothing of this app. The file comes from
 * a stranger and may have been made to do harm. The process ends after every file.
 */
public final class DrawService extends Service {
    @Override public IBinder onBind(Intent intent) {
        return new Messenger(new Handler(Looper.getMainLooper(), message -> {
            ParcelFileDescriptor order = message.getData().getParcelable("order"), picture = message.getData().getParcelable("picture");
            new Thread(() -> draw(order, picture)).start();
            return true;
        })).getBinder();
    }

    private static void draw(ParcelFileDescriptor order, ParcelFileDescriptor picture) {
        try (DataInputStream in = new DataInputStream(new BufferedInputStream(new ParcelFileDescriptor.AutoCloseInputStream(order)));
             DataOutputStream to = new DataOutputStream(new BufferedOutputStream(new ParcelFileDescriptor.AutoCloseOutputStream(picture), 1 << 16))) {
            Picture.Order o = Picture.read(in);
            if (!o.type.equals("pdf")) photo(o, to);
            else {
                System.loadLibrary("draw");
                try (PdfDoc pdf = Pdf.open(o.file)) {
                    Picture.draw(pdf, o, to);
                } catch (Trouble t) {
                    to.writeInt(t.note.equals("locked") ? Picture.LOCKED : Picture.BROKEN);
                }
            }
        } catch (IOException | RuntimeException | OutOfMemoryError e) {
            // Whoever waits at the other end sees that the picture is not complete
        } finally {
            Process.killProcess(Process.myPid());
        }
    }

    private static void photo(Picture.Order o, DataOutputStream to) throws IOException {
        BitmapFactory.Options how = new BitmapFactory.Options();
        how.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(o.file, 0, o.file.length, how);
        if (how.outWidth < 1 || how.outHeight < 1) {
            to.writeInt(Picture.BROKEN);
            return;
        }
        int held = o.type.equals("jpg") ? new ExifInterface(new ByteArrayInputStream(o.file)).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1) : 1;
        Picture.Place at = Picture.photo(how.outWidth, how.outHeight, held, o.sheet);

        // A photo of 50 million dots does not fit into every phone. Halved until it is less than twice as fine as the paper.
        how.inSampleSize = 1;
        while (Math.max(how.outWidth, how.outHeight) / how.inSampleSize >= 2 * Math.max(at.width, at.height) || (long) how.outWidth * how.outHeight / how.inSampleSize / how.inSampleSize > 16_000_000) how.inSampleSize *= 2;
        how.inJustDecodeBounds = false;
        Bitmap image = BitmapFactory.decodeByteArray(o.file, 0, o.file.length, how);
        if (image == null) {
            to.writeInt(Picture.BROKEN);
            return;
        }
        Matrix place = new Matrix();
        place.setPolyToPoly(new float[] {0, 0, image.getWidth(), 0, 0, image.getHeight()}, 0, Picture.corners(held, at), 0, 3);

        int width = o.sheet.printWidth, height = o.sheet.printHeight, size = o.color ? 3 : 1, most = Math.min(256, height);
        Bitmap strip = Bitmap.createBitmap(width, most, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(strip);
        Paint smooth = new Paint(Paint.FILTER_BITMAP_FLAG);
        int[] dots = new int[width * most];
        byte[] rows = new byte[dots.length * size];
        Picture.start(to, 1, 1, at.turned);
        for (int first = 0; first < height; first += most) {
            int count = Math.min(most, height - first), n = 0;
            canvas.drawColor(Color.WHITE); // also behind what is transparent
            canvas.save();
            canvas.translate(0, -first);
            canvas.drawBitmap(image, place, smooth);
            canvas.restore();
            strip.getPixels(dots, 0, width, 0, 0, width, count);
            for (int i = 0; i < width * count; i++) {
                int r = dots[i] >> 16 & 255, g = dots[i] >> 8 & 255, b = dots[i] & 255;
                if (o.color) {
                    rows[n++] = (byte) r;
                    rows[n++] = (byte) g;
                    rows[n++] = (byte) b;
                } else rows[n++] = (byte) ((299 * r + 587 * g + 114 * b + 500) / 1000);
            }
            to.write(rows, 0, n);
        }
    }
}
