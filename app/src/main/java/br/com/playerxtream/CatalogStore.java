package br.com.playerxtream;

import android.net.Uri;
import android.webkit.WebResourceResponse;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.concurrent.ExecutorService;

/** Catalog bodies stay in private files; only one-use handles cross the JS bridge. */
final class CatalogStore {
    interface Reply { void send(String id, String error); }
    static final String PREFIX = "/molly3.0/.molly-catalog/";
    private static final long LIMIT = 48L << 20, DISK_LIMIT = 160L << 20;
    private static final long TTL = 15 * 60_000L;
    private static final Set<String> ACTIONS = new HashSet<>(Arrays.asList(
        "get_live_categories", "get_live_streams", "get_vod_categories",
        "get_vod_streams", "get_series_categories", "get_series"));
    private final File dir;
    private final ExecutorService workers;
    private final Map<String, Job> jobs = new HashMap<>();

    private static final class Job {
        final String id;
        final URL url;
        boolean fresh;
        volatile boolean cancelled;
        volatile okhttp3.Call connection;
        File body, cached;
        boolean served;
        Job(String id, URL url) { this.id = id; this.url = url; }
    }

    CatalogStore(File cacheDir, ExecutorService workers) {
        dir = new File(cacheDir, "xtream-catalog");
        this.workers = workers;
        dir.mkdirs();
        prune();
    }

    synchronized void start(String id, String raw, boolean fresh, Reply reply) {
        try {
            Uri uri = Uri.parse(raw);
            if (!id.matches("[a-f0-9]{32}") || jobs.containsKey(id) || jobs.size() >= 8 ||
                !uri.getPath().endsWith("/player_api.php") || !ACTIONS.contains(uri.getQueryParameter("action")))
                throw new IOException();
            Job job = new Job(id, new URL(raw));
            job.fresh=fresh;
            jobs.put(id, job);
            workers.execute(() -> load(job, reply));
        } catch (Exception e) { reply.send(id, "Pedido de catálogo inválido."); }
    }

    private static okhttp3.Response connect(URL url, Job job) throws IOException {
        for (int hop = 0; hop <= 5; hop++) {
            String scheme = url.getProtocol();
            if ((!scheme.equals("http") && !scheme.equals("https")) || url.getUserInfo() != null || url.getHost().isEmpty())
                throw new IOException("Endereço IPTV inválido.");
            okhttp3.Request request = new okhttp3.Request.Builder().url(url)
                    .header("User-Agent","MollyTV-Android/19").header("Accept","application/json").build();
            okhttp3.Call call = PlayerNetwork.catalog().newCall(request);
            if (job != null) {
                job.connection = call;
                if (job.cancelled) throw new InterruptedIOException();
            }
            okhttp3.Response response = call.execute();
            if (response.isSuccessful()) return response;
            try {
                int status = response.code();
                if (!(status == 301 || status == 302 || status == 303 || status == 307 || status == 308))
                    throw new ApiError("O servidor respondeu HTTP " + status);
                String location = response.header("Location");
                if (location == null) throw new ApiError("Redirecionamento sem destino.");
                URL next = new URL(url, location);
                if (!next.getHost().equalsIgnoreCase(url.getHost()) ||
                    (scheme.equals("https") && !next.getProtocol().equals("https")))
                    throw new ApiError("Redirecionamento para destino diferente. Confira o DNS com o provedor.");
                url = next;
            } finally { response.close(); }
        }
        throw new ApiError("O servidor excedeu o limite de redirecionamentos.");
    }
    static okhttp3.Response connect(URL url) throws IOException { return connect(url, null); }
    static final class ApiError extends IOException { ApiError(String message) { super(message); } }
    private void load(Job job, Reply reply) {
        File tmp = null;
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(job.url.toString().getBytes(StandardCharsets.UTF_8));
            StringBuilder key = new StringBuilder();
            for (byte b : digest) key.append(String.format(Locale.ROOT, "%02x", b & 255));
            synchronized (this) {
                if (job.cancelled) return;
                job.cached = new File(dir, key + ".json");
                long age = System.currentTimeMillis() - job.cached.lastModified();
                if (!job.fresh && job.cached.isFile() && age >= 0 && age < TTL) job.body = job.cached;
            }
            if (job.body == null) {
                tmp = File.createTempFile("catalog-", ".part", dir);
                try (okhttp3.Response response = connect(job.url, job); InputStream in = response.body().byteStream(); OutputStream out = new FileOutputStream(tmp)) {
                    byte[] bytes = new byte[32768];
                    long size = 0;
                    int n;
                    while ((n = in.read(bytes)) != -1) {
                        if (job.cancelled) return;
                        size += n;
                        if (size > LIMIT) throw new ApiError("O catálogo excedeu o limite de 48 MiB.");
                        out.write(bytes, 0, n);
                    }
                }
                synchronized (this) {
                    if (job.cancelled) return;
                    job.body = tmp;
                    tmp = null;
                }
            }
            if (!job.cancelled) reply.send(job.id, "");
        } catch (Exception e) {
            if (!job.cancelled) reply.send(job.id, e instanceof ApiError ? e.getMessage() :
                "Falha ao carregar o catálogo. Confira a conexão e o espaço disponível.");
        } finally {
            job.connection = null;
            if (tmp != null) tmp.delete();
        }
    }

    synchronized WebResourceResponse serve(String id) {
        Job job = jobs.get(id);
        Map<String,String> headers = Collections.singletonMap("Cache-Control", "no-store");
        if (job != null && !job.served && job.body != null) {
            try {
                InputStream in = new FileInputStream(job.body);
                job.served = true;
                return new WebResourceResponse("application/json","UTF-8",200,"OK",headers,in);
            } catch (IOException ignored) {}
        }
        return new WebResourceResponse("text/plain","UTF-8",404,"Missing",headers,null);
    }

    synchronized void finish(String id, boolean valid) {
        Job job = jobs.remove(id);
        if (job == null) return;
        job.cancelled = true;
        if (job.body == null) {
            okhttp3.Call c = job.connection;
            if (c != null) c.cancel();
            return;
        }
        if (!job.body.equals(job.cached)) {
            if (!(valid && job.served && job.body.renameTo(job.cached))) job.body.delete();
        } else if (!valid && job.served) job.cached.delete();
        prune();
    }
    synchronized void cancelAll() {
        for (String id : new ArrayList<>(jobs.keySet())) finish(id, false);
    }
    synchronized void clear() {
        cancelAll();
        File[] files = dir.listFiles((d,n) -> n.endsWith(".json"));
        if (files != null) for (File f : files) f.delete();
    }
    private synchronized void prune() {
        File[] files = dir.listFiles();
        if (files == null) return;
        Arrays.sort(files, (a,b) -> Long.compare(a.lastModified(), b.lastModified()));
        long total = 0;
        for (File f : files) total += f.length();
        for (File f : files) {
            if (System.currentTimeMillis() - f.lastModified() <= TTL &&
                (total <= DISK_LIMIT || f.getName().endsWith(".part"))) continue;
            boolean active = false;
            for (Job j : jobs.values()) if (f.equals(j.body) || f.equals(j.cached)) active = true;
            if (!active) {
                long bytes = f.length();
                if (f.delete()) total -= bytes;
            }
        }
    }
}
