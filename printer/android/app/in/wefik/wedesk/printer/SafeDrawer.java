package in.wefik.wedesk.printer;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;
import android.os.Message;
import android.os.Messenger;
import android.os.ParcelFileDescriptor;
import android.os.RemoteException;
import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import android.system.StructPollfd;
import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.Closeable;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/** Gives a file to DrawService and gets rows of dots back, through two pipes. Everything that comes back is only a picture. */
final class SafeDrawer implements Drawer {
    private static final int PATIENCE = 120_000;
    private final Context context;

    SafeDrawer(Context context) { this.context = context; }

    @Override public Drawn draw(String type, byte[] file, String range, boolean color, Sheet sheet) throws Trouble, IOException {
        BlockingQueue<IBinder> service = new LinkedBlockingQueue<>();
        ServiceConnection link = new ServiceConnection() {
            @Override public void onServiceConnected(ComponentName name, IBinder binder) { service.offer(binder); }
            @Override public void onServiceDisconnected(ComponentName name) { } // the pipe ends too
        };
        ParcelFileDescriptor[] order = ParcelFileDescriptor.createPipe(), picture = ParcelFileDescriptor.createPipe();
        Closeable end = () -> {
            context.unbindService(link);
            for (ParcelFileDescriptor p : new ParcelFileDescriptor[] {order[0], picture[0], picture[1]}) p.close();
        };
        boolean asked = false, fine = false;
        try {
            if (!context.bindService(new Intent(context, DrawService.class), link, Context.BIND_AUTO_CREATE)) throw new IOException("no service");
            IBinder binder = service.poll(20, TimeUnit.SECONDS);
            if (binder == null) throw new IOException("the service did not start");
            Message pipes = Message.obtain();
            pipes.getData().putParcelable("order", order[0]);
            pipes.getData().putParcelable("picture", picture[1]);
            new Messenger(binder).send(pipes);
            order[0].close(); // the other process has them now
            picture[1].close();
            asked = true;
            new Thread(() -> {
                try (DataOutputStream to = new DataOutputStream(new BufferedOutputStream(new ParcelFileDescriptor.AutoCloseOutputStream(order[1])))) {
                    Picture.write(to, type, file, range, color, sheet);
                } catch (IOException e) {
                    // It has ended already, and says so in the other pipe
                }
            }).start();
            DataInputStream in = new DataInputStream(new BufferedInputStream(new Patient(picture[0]), 1 << 16));
            int[] n = Picture.counts(in);
            fine = true;
            return new Drawn(n[0], n[1], n[2] == 1, in, end);
        } catch (InterruptedException | RemoteException e) {
            throw new IOException(e);
        } finally {
            if (!asked) order[1].close();
            if (!fine) end.close();
        }
    }

    /** Waits for the next dots, but not for ever. */
    private static final class Patient extends InputStream {
        private final ParcelFileDescriptor pipe;
        private final InputStream in;

        Patient(ParcelFileDescriptor pipe) {
            this.pipe = pipe;
            in = new ParcelFileDescriptor.AutoCloseInputStream(pipe);
        }

        @Override public int read() throws IOException {
            byte[] b = new byte[1];
            return read(b, 0, 1) < 0 ? -1 : b[0] & 255;
        }

        @Override public int read(byte[] b, int from, int length) throws IOException {
            StructPollfd wait = new StructPollfd();
            wait.fd = pipe.getFileDescriptor();
            wait.events = (short) OsConstants.POLLIN;
            try {
                if (Os.poll(new StructPollfd[] {wait}, PATIENCE) == 0) throw new EOFException("it takes too long");
            } catch (ErrnoException e) {
                throw new IOException(e);
            }
            return in.read(b, from, length);
        }

        @Override public void close() throws IOException { in.close(); }
    }
}
