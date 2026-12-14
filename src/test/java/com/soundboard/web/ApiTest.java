package com.soundboard.web;

import static org.hamcrest.Matchers.hasSize;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.soundboard.TestFiles;

/** The REST API as the window uses it: with the token, from the soundboard:// page. */
@SpringBootTest
@AutoConfigureMockMvc
class ApiTest {

    static final String TOKEN = "secret-token";
    static final String HEADER = "X-Soundboard-Token";

    @TempDir
    static Path dir;

    @Autowired
    MockMvc mvc;
    final ObjectMapper json = new ObjectMapper();

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) throws IOException {
        Path bundled = TestFiles.bundledLibrary(dir);
        registry.add("soundboard.data", () -> dir.resolve("data").toString());
        registry.add("soundboard.library", bundled::toString);
        registry.add("soundboard.token", () -> TOKEN);
    }

    @Test
    void refusesRequestsWithoutTheToken() throws Exception {
        mvc.perform(get("/api/health")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/health").header(HEADER, "wrong")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/health").header(HEADER, TOKEN)).andExpect(jsonPath("$.status").value("ok"));
        mvc.perform(get("/api/health").param("token", TOKEN)).andExpect(status().isOk());
    }

    @Test
    void withoutAConfiguredTokenEverythingIsOpen() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/health");
        assertTrue(new TokenInterceptor("").preHandle(request, new MockHttpServletResponse(), null));
        assertTrue(new TokenInterceptor(null).preHandle(request, new MockHttpServletResponse(), null));
    }

    @Test
    void corsPreflightNeedsNoToken() throws Exception {
        mvc.perform(options("/api/layout").header("Origin", "soundboard://app")
                        .header("Access-Control-Request-Method", "PUT"))
                .andExpect(status().isOk())
                .andExpect(header().string("Access-Control-Allow-Origin", "soundboard://app"));
    }

    @Test
    void layoutRoundTrip() throws Exception {
        String body = mvc.perform(get("/api/layout").header(HEADER, TOKEN))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        ObjectNode layout = (ObjectNode) json.readTree(body);
        ((ObjectNode) layout.get("settings")).put("masterVolume", 0.42);
        mvc.perform(put("/api/layout").header(HEADER, TOKEN)
                        .contentType(MediaType.APPLICATION_JSON).content(layout.toString()))
                .andExpect(jsonPath("$.settings.masterVolume").value(0.42))
                .andExpect(jsonPath("$.boards", hasSize(2)));
    }

    @Test
    void libraryImportUpdateServeAndDelete() throws Exception {
        mvc.perform(get("/api/library").header(HEADER, TOKEN)).andExpect(status().isOk());
        MockMultipartFile file = new MockMultipartFile("file", "Mine.wav", "audio/wav", new byte[]{1, 2, 3});
        String added = mvc.perform(multipart("/api/library").file(file).param("category", "Memes").header(HEADER, TOKEN))
                .andExpect(jsonPath("$.name").value("Mine"))
                .andExpect(jsonPath("$.category").value("Memes"))
                .andReturn().getResponse().getContentAsString();
        String id = json.readTree(added).get("id").asText();

        mvc.perform(patch("/api/library/" + id).header(HEADER, TOKEN)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"Renamed\",\"favorite\":true}"))
                .andExpect(jsonPath("$.name").value("Renamed"))
                .andExpect(jsonPath("$.favorite").value(true));
        mvc.perform(patch("/api/library/unknown").header(HEADER, TOKEN)
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isNotFound());

        mvc.perform(get("/api/library/" + id + "/file").header(HEADER, TOKEN))
                .andExpect(status().isOk())
                .andExpect(content().contentType("audio/x-wav"))
                .andExpect(content().bytes(new byte[]{1, 2, 3}));
        mvc.perform(get("/api/library/unknown/file").header(HEADER, TOKEN)).andExpect(status().isNotFound());

        mvc.perform(delete("/api/library/" + id).header(HEADER, TOKEN)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/library/" + id).header(HEADER, TOKEN)).andExpect(status().isNotFound());
    }

    @Test
    void importFromALink() throws Exception {
        com.sun.net.httpserver.HttpServer server = com.sun.net.httpserver.HttpServer.create(new java.net.InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/bruh.mp3", exchange -> {
            exchange.getResponseHeaders().add("Content-Type", "audio/mpeg");
            exchange.sendResponseHeaders(200, 3);
            exchange.getResponseBody().write(new byte[]{1, 2, 3});
            exchange.close();
        });
        server.start();
        try {
            String link = "http://127.0.0.1:" + server.getAddress().getPort() + "/bruh.mp3";
            mvc.perform(post("/api/library/import-url").header(HEADER, TOKEN).contentType(MediaType.APPLICATION_JSON)
                            .content("{\"url\":\"" + link + "\",\"category\":\"Memes\"}"))
                    .andExpect(jsonPath("$.name").value("bruh"))
                    .andExpect(jsonPath("$.category").value("Memes"))
                    .andExpect(jsonPath("$.size").value(3));
            mvc.perform(post("/api/library/import-url").header(HEADER, TOKEN).contentType(MediaType.APPLICATION_JSON)
                            .content("{\"url\":\"ftp://nope\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error").exists());
        } finally {
            server.stop(0);
        }
    }

    @Test
    void badUploadsAreA400WithAMessage() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "x.exe", "application/octet-stream", new byte[]{1});
        mvc.perform(multipart("/api/library").file(file).header(HEADER, TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error").exists());
    }

    @Test
    void imagesUploadServeAndDelete() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "logo.png", "image/png", new byte[]{9, 9});
        String added = mvc.perform(multipart("/api/images").file(file).header(HEADER, TOKEN))
                .andExpect(jsonPath("$.name").value("logo")).andReturn().getResponse().getContentAsString();
        String id = json.readTree(added).get("id").asText();
        mvc.perform(get("/api/images").header(HEADER, TOKEN)).andExpect(jsonPath("$[0].id").value(id));
        mvc.perform(get("/api/images/" + id + "/file").param("token", TOKEN))
                .andExpect(content().contentType(MediaType.IMAGE_PNG));
        mvc.perform(delete("/api/images/" + id).header(HEADER, TOKEN)).andExpect(status().isNoContent());
        mvc.perform(delete("/api/images/" + id).header(HEADER, TOKEN)).andExpect(status().isNotFound());
    }
}
