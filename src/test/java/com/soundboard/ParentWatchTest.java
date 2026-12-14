package com.soundboard;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

import org.junit.jupiter.api.Test;

class ParentWatchTest {

    @Test
    void endsTheBackendWhenTheWindowIsGone() throws Exception {
        AtomicBoolean alive = new AtomicBoolean(true);
        CountDownLatch exited = new CountDownLatch(1);
        ParentWatch watch = new ParentWatch(1234, pid -> alive.get(), exited::countDown);
        assertTrue(watch.watching());
        assertFalse(exited.await(ParentWatch.INTERVAL_SECONDS * 1500, TimeUnit.MILLISECONDS), "still there: keeps running");
        alive.set(false);
        assertTrue(exited.await(ParentWatch.INTERVAL_SECONDS * 2, TimeUnit.SECONDS), "gone: the backend stops");
        watch.stop();
    }

    @Test
    void withoutAParentThereIsNothingToWatch() {
        ParentWatch watch = new ParentWatch(0, pid -> false, () -> {
            throw new AssertionError("must not exit");
        });
        assertFalse(watch.watching());
        watch.stop();
    }

    @Test
    void theRealCheckSeesThisProcess() {
        ParentWatch watch = new ParentWatch(ProcessHandle.current().pid());
        assertTrue(watch.watching());
        watch.stop();
        assertFalse(watch.watching());
    }
}
