package com.soundboard.library;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.ProxySelector;
import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import org.springframework.stereotype.Component;

import com.soundboard.Text;

/**
 * Fetches a sound from a link: a link straight to an audio file, or a web page with a sound on it (e.g. a page of a
 * sound button site) - then the first audio file the page links to. What it finds goes into the user's library through
 * {@link LibraryService#add}, like a file dropped on the window.
 */
@Component
public class UrlImporter {

    /** Larger downloads are refused - a sound for a key, not an album. */
    static final int MAX_BYTES = 30 * 1024 * 1024;
    private static final Duration TIMEOUT = Duration.ofSeconds(30);
    private static final Pattern AUDIO_LINK = Pattern.compile(
            "[\"'(=]((?:https?:)?//[^\"'()\\s<>]+?|/[^\"'()\\s<>]+?)\\.(mp3|ogg|oga|wav|m4a|aac|opus|flac|webm)(\\?[^\"'()\\s<>]*)?[\"')]",
            Pattern.CASE_INSENSITIVE);
    private static final Map<String, String> TYPES = Map.of(
            "audio/mpeg", "mp3", "audio/mp3", "mp3", "audio/ogg", "ogg", "audio/wav", "wav", "audio/x-wav", "wav",
            "audio/wave", "wav", "audio/mp4", "m4a", "audio/aac", "aac", "audio/flac", "flac", "audio/webm", "webm");

    private final HttpClient http;

    public UrlImporter() {
        this(HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NORMAL)
                .connectTimeout(TIMEOUT)
                // The Windows proxy settings (java.net.useSystemProxies, set in SoundboardApplication).
                .proxy(ProxySelector.getDefault())
                .build());
    }

    UrlImporter(HttpClient http) {
        this.http = http;
    }

    /** A downloaded sound: a file name with its extension, and the bytes. */
    public record Download(String fileName, byte[] bytes) {

        public InputStream stream() {
            return new ByteArrayInputStream(bytes);
        }
    }

    /**
     * Downloads the sound behind {@code link}.
     *
     * @throws IllegalArgumentException with a message for the user when there is no sound there
     */
    public Download fetch(String link) throws IOException, InterruptedException {
        URI uri = parse(link);
        HttpResponse<byte[]> response = get(uri);
        String type = contentType(response);
        if (type.startsWith("text/html")) {
            String page = new String(response.body(), StandardCharsets.UTF_8);
            URI audio = findAudioLink(uri, page)
                    .orElseThrow(() -> new IllegalArgumentException("No sound found on that page: " + uri.getHost()));
            return download(audio, get(audio));
        }
        return download(response.uri(), response);
    }

    private Download download(URI uri, HttpResponse<byte[]> response) {
        String extension = extensionOf(uri, contentType(response));
        if (!LibraryService.AUDIO_TYPES.contains(extension)) {
            throw new IllegalArgumentException("That link is not a sound file (" + contentType(response) + ")");
        }
        String name = Text.baseName(lastSegment(uri));
        if (name.isBlank()) name = "Sound";
        return new Download(name + "." + extension, response.body());
    }

    private HttpResponse<byte[]> get(URI uri) throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder(uri).timeout(TIMEOUT)
                .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Soundboard/1.0")
                .header("Accept", "audio/*, text/html;q=0.9, */*;q=0.5")
                .GET().build();
        HttpResponse<byte[]> response = http.send(request, HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() >= 400) {
            throw new IllegalArgumentException("The link answered with HTTP " + response.statusCode());
        }
        if (response.body().length > MAX_BYTES) {
            throw new IllegalArgumentException("The file is larger than " + MAX_BYTES / 1024 / 1024 + " MB");
        }
        return response;
    }

    static URI parse(String link) {
        try {
            URI uri = URI.create(link == null ? "" : link.strip());
            if (("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) && uri.getHost() != null) return uri;
        } catch (IllegalArgumentException e) {
            // reported below
        }
        throw new IllegalArgumentException("Please paste a web link (http:// or https://)");
    }

    /** The first audio file a web page links to, as an absolute link. */
    static Optional<URI> findAudioLink(URI page, String html) {
        Matcher matcher = AUDIO_LINK.matcher(html);
        if (!matcher.find()) return Optional.empty();
        String link = matcher.group(1) + "." + matcher.group(2) + (matcher.group(3) == null ? "" : matcher.group(3));
        return Optional.of(page.resolve(link.replace("&amp;", "&").replace(" ", "%20")));
    }

    static String extensionOf(URI uri, String contentType) {
        String fromPath = Text.extension(lastSegment(uri));
        if (LibraryService.AUDIO_TYPES.contains(fromPath)) return fromPath;
        return TYPES.getOrDefault(contentType, fromPath);
    }

    private static String lastSegment(URI uri) {
        String path = uri.getPath() == null ? "" : uri.getPath();
        String last = path.substring(path.lastIndexOf('/') + 1);
        return URLDecoder.decode(last, StandardCharsets.UTF_8);
    }

    private static String contentType(HttpResponse<?> response) {
        return response.headers().firstValue("Content-Type").orElse("")
                .split(";")[0].strip().toLowerCase(Locale.ROOT);
    }
}
