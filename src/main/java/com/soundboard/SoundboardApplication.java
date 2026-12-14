package com.soundboard;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class SoundboardApplication {

    public static void main(String[] args) {
        // Downloads ("import from link") go through the Windows proxy settings, like the browser.
        System.setProperty("java.net.useSystemProxies", "true");
        SpringApplication.run(SoundboardApplication.class, args);
    }
}
