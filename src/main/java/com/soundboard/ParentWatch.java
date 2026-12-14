package com.soundboard;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.LongPredicate;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import jakarta.annotation.PreDestroy;

/**
 * Ends the backend when the window that started it is gone (SOUNDBOARD_PARENT_PID). Normally the window stops the backend
 * when it closes - but not when it is killed (task manager, a crash): then the backend would stay and hold its port.
 */
@Component
public class ParentWatch {

    private static final Logger LOG = LoggerFactory.getLogger(ParentWatch.class);
    static final long INTERVAL_SECONDS = 2;

    private final ScheduledExecutorService timer;

    @Autowired
    public ParentWatch(@Value("${soundboard.parentPid:${SOUNDBOARD_PARENT_PID:0}}") long parentPid) {
        this(parentPid, pid -> ProcessHandle.of(pid).map(ProcessHandle::isAlive).orElse(false), () -> System.exit(0));
    }

    /**
     * @param parentPid the window's process id; 0 or less = no watch (backend started by hand)
     * @param alive     whether a process id still runs
     * @param exit      what to do when it is gone
     */
    ParentWatch(long parentPid, LongPredicate alive, Runnable exit) {
        if (parentPid <= 0) {
            timer = null;
            return;
        }
        timer = Executors.newSingleThreadScheduledExecutor(runnable -> {
            Thread thread = new Thread(runnable, "parent-watch");
            thread.setDaemon(true);
            return thread;
        });
        timer.scheduleWithFixedDelay(() -> {
            if (!alive.test(parentPid)) {
                LOG.info("The window (process {}) is gone - stopping the backend", parentPid);
                timer.shutdown();
                exit.run();
            }
        }, INTERVAL_SECONDS, INTERVAL_SECONDS, TimeUnit.SECONDS);
    }

    public boolean watching() {
        return timer != null && !timer.isShutdown();
    }

    @PreDestroy
    void stop() {
        if (timer != null) timer.shutdownNow();
    }
}
