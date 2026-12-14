package com.soundboard.web;

import java.util.Map;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.soundboard.layout.LayoutStore;
import com.soundboard.model.Layout;

/** Health check, and the pages, keys and settings. */
@RestController
@RequestMapping("/api")
public class LayoutController {

    private final LayoutStore layouts;

    public LayoutController(LayoutStore layouts) {
        this.layouts = layouts;
    }

    /** What the window polls while the backend starts. */
    @GetMapping("/health")
    public Map<String, String> health() {
        return Map.of("status", "ok");
    }

    @GetMapping("/layout")
    public Layout layout() {
        return layouts.get();
    }

    @PutMapping("/layout")
    public Layout save(@RequestBody Layout layout) {
        return layouts.save(layout);
    }
}
