package com.soundboard.library;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import com.sun.net.httpserver.HttpServer;

/** Downloads from a small web server on this PC: a sound file, a page with a sound on it, and what goes wrong. */
class UrlImporterTest {

    static HttpServer server;
    static String base;
    static final byte[] SOUND = {73, 68, 51, 4, 0, 1, 2, 3};

    @BeforeAll
    static void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        serve("/sounds/", "audio/mpeg", SOUND);
        serve("/media/sounds/bruh.mp3", "audio/mpeg", SOUND);
        serve("/download", "audio/ogg", SOUND);
        serve("/instant/bruh/", "text/html; charset=utf-8",
                "<html><button onclick=\"play('/media/sounds/bruh.mp3')\">Bruh</button></html>".getBytes(StandardCharsets.UTF_8));
        serve("/empty.html", "text/html", "<html>no sound</html>".getBytes(StandardCharsets.UTF_8));
        serve("/notes.txt", "text/plain", "hello".getBytes(StandardCharsets.UTF_8));
        server.createContext("/missing", exchange -> {
            exchange.sendResponseHeaders(404, -1);
            exchange.close();
        });
        server.start();
        base = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    static void serve(String path, String type, byte[] body) {
        server.createContext(path, exchange -> {
            exchange.getResponseHeaders().add("Content-Type", type);
            exchange.sendResponseHeaders(200, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
    }

    @AfterAll
    static void stop() {
        server.stop(0);
    }

    @Test
    void aLinkToASoundFile() throws Exception {
        UrlImporter.Download download = new UrlImporter().fetch(base + "/sounds/Air%20Horn.mp3");
        assertEquals("Air Horn.mp3", download.fileName());
        assertArrayEquals(SOUND, download.stream().readAllBytes());
    }

    @Test
    void aPageWithASoundOnIt() throws Exception {
        UrlImporter.Download download = new UrlImporter().fetch(base + "/instant/bruh/");
        assertEquals("bruh.mp3", download.fileName());
        assertArrayEquals(SOUND, download.bytes());
    }

    @Test
    void theTypeComesFromTheHeaderWhenThePathHasNone() throws Exception {
        assertEquals("download.ogg", new UrlImporter().fetch(base + "/download").fileName());
    }

    @Test
    void whatIsNoSoundIsRefusedWithAMessage() {
        UrlImporter importer = new UrlImporter();
        assertTrue(assertThrows(IllegalArgumentException.class, () -> importer.fetch(base + "/empty.html")).getMessage().contains("No sound"));
        assertTrue(assertThrows(IllegalArgumentException.class, () -> importer.fetch(base + "/notes.txt")).getMessage().contains("not a sound"));
        assertTrue(assertThrows(IllegalArgumentException.class, () -> importer.fetch(base + "/missing")).getMessage().contains("404"));
        assertThrows(IllegalArgumentException.class, () -> importer.fetch("file:///C:/Windows/win.ini"));
        assertThrows(IllegalArgumentException.class, () -> importer.fetch("not a link"));
        assertThrows(IllegalArgumentException.class, () -> importer.fetch(null));
    }

    @Test
    void findsAudioLinksInPages() {
        URI page = URI.create("https://example.org/instant/x/");
        assertEquals(URI.create("https://cdn.example.org/a%20b.ogg?x=1&y=2"),
                UrlImporter.findAudioLink(page, "<a href=\"https://cdn.example.org/a%20b.ogg?x=1&amp;y=2\">").orElseThrow());
        assertEquals(URI.create("https://example.org/m/s.wav"), UrlImporter.findAudioLink(page, "src='/m/s.wav'").orElseThrow());
        assertEquals(URI.create("https://other.org/z.mp3"), UrlImporter.findAudioLink(page, "url(//other.org/z.mp3)").orElseThrow());
        assertTrue(UrlImporter.findAudioLink(page, "<img src=\"/x.png\">").isEmpty());
    }

    @Test
    void extensions() {
        assertEquals("mp3", UrlImporter.extensionOf(URI.create("https://x.org/a.MP3"), "application/octet-stream"));
        assertEquals("wav", UrlImporter.extensionOf(URI.create("https://x.org/play"), "audio/x-wav"));
        assertEquals("", UrlImporter.extensionOf(URI.create("https://x.org/"), "text/plain"));
    }
}
