package br.com.playerxtream;

import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.concurrent.TimeUnit;
import okhttp3.Dns;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.dnsoverhttps.DnsOverHttps;

@UnstableApi
final class PlayerNetwork {
    private static final String AGENT = "MollyTV-Android/19";
    private static final OkHttpClient SYSTEM = new OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS).readTimeout(25, TimeUnit.SECONDS).build();
    private static volatile OkHttpClient selected = SYSTEM;
    private static volatile OkHttpClient catalog = SYSTEM.newBuilder().followRedirects(false).build();
    private static String mode = "auto";

    static synchronized void select(String value) {
        if (mode.equals(value)) return;
        String host, first, second;
        switch (value) {
            case "cloudflare": host="cloudflare-dns.com"; first="1.1.1.1"; second="1.0.0.1"; break;
            case "google": host="dns.google"; first="8.8.8.8"; second="8.8.4.4"; break;
            case "quad9": host="dns.quad9.net"; first="9.9.9.9"; second="149.112.112.112"; break;
            default:
                selected=SYSTEM;
                catalog=SYSTEM.newBuilder().followRedirects(false).build();
                mode="auto";
                return;
        }
        try {
            Dns resolver=new DnsOverHttps.Builder().client(SYSTEM)
                    .url(HttpUrl.get("https://"+host+"/dns-query"))
                    .bootstrapDnsHosts(InetAddress.getByName(first),InetAddress.getByName(second))
                    .build();
            // Separate pools keep new requests from reusing a previous resolver's connections.
            OkHttpClient client=new OkHttpClient.Builder().dns(resolver)
                    .connectTimeout(15,TimeUnit.SECONDS).readTimeout(25,TimeUnit.SECONDS).build();
            catalog=client.newBuilder().followRedirects(false).build();
            selected=client;
            mode=value;
        } catch (UnknownHostException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    static OkHttpClient catalog() { return catalog; }

    static DataSource.Factory media(boolean crossProtocol) {
        return () -> {
            OkHttpClient client=selected;
            if (client==SYSTEM) return new DefaultHttpDataSource.Factory().setUserAgent(AGENT)
                    .setConnectTimeoutMs(15000).setReadTimeoutMs(25000)
                    .setAllowCrossProtocolRedirects(crossProtocol).createDataSource();
            if (!crossProtocol) client=client.newBuilder().followSslRedirects(false).build();
            return new OkHttpDataSource.Factory(client).setUserAgent(AGENT).createDataSource();
        };
    }
}
