package com.soundboard.audio;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.List;
import java.util.Random;
import java.util.function.DoubleUnaryOperator;
import java.util.function.Supplier;

/**
 * The sounds a fresh soundboard starts with, synthesized here - no audio files of others shipped in the repository.
 * 44.1 kHz, 16 bit, mono WAV.
 */
public final class DemoSounds {

    public static final int RATE = 44_100;

    /**
     * A generated sound: its file name (without .wav), how it shows on a key, its tags - and how to make it, called only
     * when it is written.
     */
    public record Demo(String file, String name, String icon, String color, List<String> tags, Supplier<double[]> samples) {

        public byte[] wav() {
            return DemoSounds.wav(samples.get());
        }
    }

    private DemoSounds() {
    }

    /** Every generated sound, in the order they are shown. */
    public static List<Demo> all() {
        return List.of(
                new Demo("airhorn", "Air Horn", "📯", "#ff3d6e", List.of("hype", "horn"), DemoSounds::airhorn),
                new Demo("boom", "Boom", "💥", "#ff6b4a", List.of("meme", "dramatic"), DemoSounds::boom),
                new Demo("rimshot", "Ba Dum Tss", "🥁", "#ffcf5c", List.of("joke", "drums"), DemoSounds::rimshot),
                new Demo("sad-trombone", "Sad Trombone", "😢", "#9b5de5", List.of("fail", "meme"), DemoSounds::sadTrombone),
                new Demo("victory", "Victory", "🏆", "#2ee6a6", List.of("win", "fanfare"), DemoSounds::victory),
                new Demo("dramatic", "Dun Dun Dunnn", "😱", "#e84a8a", List.of("dramatic", "suspense"), DemoSounds::dramatic),
                new Demo("bonk", "Bonk", "🔨", "#ff9f43", List.of("meme", "hit"), DemoSounds::bonk),
                new Demo("record-scratch", "Record Scratch", "💿", "#ff5c8a", List.of("stop", "meme"), DemoSounds::recordScratch),
                new Demo("crickets", "Crickets", "🦗", "#7bd389", List.of("awkward", "silence"), DemoSounds::crickets),
                new Demo("drumroll", "Drumroll", "🪘", "#ff9f43", List.of("suspense", "drums"), DemoSounds::drumroll),
                new Demo("ding", "Ding", "🔔", "#ffcf5c", List.of("correct", "notification"), DemoSounds::ding),
                new Demo("error", "Error", "❌", "#ff3d6e", List.of("wrong", "fail"), DemoSounds::error),
                new Demo("laser", "Laser", "⚡", "#c86bfa", List.of("scifi", "shoot"), DemoSounds::laser),
                new Demo("whoosh", "Whoosh", "💨", "#a8a29e", List.of("transition"), DemoSounds::whoosh),
                new Demo("bass-drop", "Bass Drop", "🔊", "#ff3d6e", List.of("hype", "bass"), DemoSounds::bassDrop),
                new Demo("coin", "Coin", "🪙", "#f9f871", List.of("game", "reward"), DemoSounds::coin),
                new Demo("pop", "Pop", "🫧", "#2ee6a6", List.of("ui", "short"), DemoSounds::pop));
    }

    // ---- the sounds ----

    static double[] airhorn() {
        double[] out = buffer(2.1);
        double[][] blasts = {{0.0, 0.32}, {0.42, 0.32}, {0.84, 1.2}};
        for (double[] blast : blasts) {
            int start = (int) (blast[0] * RATE);
            int length = (int) (blast[1] * RATE);
            for (int i = 0; i < length && start + i < out.length; i++) {
                double t = i / (double) RATE;
                double bend = 1 + 0.02 * Math.min(1, t * 20) - 0.02; // a little scoop up at the start
                double vibrato = 1 + 0.006 * Math.sin(2 * Math.PI * 6 * t);
                double sample = 0;
                for (double f : new double[]{415, 523, 622}) {
                    sample += saw(f * bend * vibrato * t) * 0.33;
                }
                out[start + i] += softClip(sample * 2.2) * envelope(i, length, 0.01, 0.06) * 0.75;
            }
        }
        return out;
    }

    static double[] ding() {
        return render(1.8, t -> {
            double decay = Math.exp(-t * 3.2);
            return (Math.sin(2 * Math.PI * 1318.5 * t) * 0.6
                    + Math.sin(2 * Math.PI * 2637 * t) * 0.25 * Math.exp(-t * 6)
                    + Math.sin(2 * Math.PI * 3951 * t) * 0.12 * Math.exp(-t * 9)) * decay * Math.min(1, t * 400);
        });
    }

    static double[] drumroll() {
        Random noise = new Random(7);
        double[] out = buffer(2.9);
        double time = 0;
        double gap = 0.11;
        // the roll: hits coming closer and growing louder
        while (time < 1.75) {
            double loudness = 0.35 + 0.5 * (time / 1.75);
            hit(out, time, 0.09, loudness, noise, 190);
            time += gap;
            gap = Math.max(0.035, gap * 0.93);
        }
        // the crash
        int start = (int) (1.82 * RATE);
        for (int i = 0; start + i < out.length; i++) {
            double t = i / (double) RATE;
            double metal = Math.sin(2 * Math.PI * 5200 * t) * Math.sin(2 * Math.PI * 7300 * t);
            out[start + i] += ((noise.nextDouble() * 2 - 1) * 0.7 + metal * 0.3) * Math.exp(-t * 2.4) * 0.8;
        }
        hit(out, 1.82, 0.4, 1.0, noise, 70);
        return out;
    }

    static double[] laser() {
        double[] out = buffer(0.9);
        for (int shot = 0; shot < 3; shot++) {
            int start = (int) (shot * 0.26 * RATE);
            int length = (int) (0.24 * RATE);
            double phase = 0;
            for (int i = 0; i < length && start + i < out.length; i++) {
                double t = i / (double) length;
                double f = 2400 * Math.pow(180 / 2400.0, t);
                phase += f / RATE;
                out[start + i] += square(phase) * 0.35 * Math.pow(1 - t, 1.4);
            }
        }
        return out;
    }

    static double[] victory() {
        double[] out = buffer(2.2);
        double[] notes = {523.25, 659.25, 783.99, 1046.5};
        for (int n = 0; n < notes.length; n++) {
            note(out, n * 0.13, 0.16, notes[n], 0.32);
        }
        // the final chord, held
        for (double f : new double[]{523.25, 659.25, 783.99, 1046.5}) {
            note(out, 0.58, 1.5, f, 0.16);
        }
        return out;
    }

    static double[] sadTrombone() {
        double[] out = buffer(2.8);
        double[] notes = {293.66, 277.18, 261.63, 246.94};
        double[] lengths = {0.42, 0.42, 0.42, 1.4};
        double start = 0;
        for (int n = 0; n < notes.length; n++) {
            int from = (int) (start * RATE);
            int length = (int) (lengths[n] * RATE);
            double phase = 0;
            for (int i = 0; i < length && from + i < out.length; i++) {
                double t = i / (double) RATE;
                double wobble = n == 3 ? 1 + 0.03 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 2) : 1;
                phase += notes[n] * wobble / RATE;
                double tone = saw(phase) * 0.5 + Math.sin(2 * Math.PI * phase) * 0.5;
                out[from + i] += softClip(tone * 1.6) * envelope(i, length, 0.03, 0.08) * 0.6;
            }
            start += lengths[n] + 0.04;
        }
        return lowPass(out, 0.18);
    }

    static double[] whoosh() {
        Random noise = new Random(3);
        double[] out = buffer(1.1);
        double low = 0;
        for (int i = 0; i < out.length; i++) {
            double t = i / (double) out.length;
            double cutoff = 0.02 + 0.25 * Math.sin(Math.PI * t);
            low += cutoff * ((noise.nextDouble() * 2 - 1) - low);
            out[i] = low * Math.pow(Math.sin(Math.PI * t), 2) * 1.6;
        }
        return out;
    }

    static double[] bassDrop() {
        double[] out = buffer(2.6);
        double phase = 0;
        for (int i = 0; i < out.length; i++) {
            double t = i / (double) RATE;
            double f = 35 + 140 * Math.exp(-t * 2.2);
            phase += f / RATE;
            double tone = Math.sin(2 * Math.PI * phase) + 0.3 * Math.sin(4 * Math.PI * phase);
            out[i] = softClip(tone * 2.5) * Math.min(1, t * 60) * Math.exp(-Math.max(0, t - 1.6) * 3) * 0.8;
        }
        return out;
    }

    static double[] boom() {
        Random noise = new Random(11);
        double[] dry = buffer(2.4);
        double phase = 0;
        for (int i = 0; i < dry.length; i++) {
            double t = i / (double) RATE;
            phase += (48 + 90 * Math.exp(-t * 9)) / RATE;
            double body = Math.sin(2 * Math.PI * phase) * Math.exp(-t * 1.6);
            double click = (noise.nextDouble() * 2 - 1) * Math.exp(-t * 60) * 0.5;
            dry[i] = softClip((body + click) * 2.4);
        }
        return reverb(dry, 0.35);
    }

    static double[] rimshot() {
        Random noise = new Random(5);
        double[] out = buffer(1.6);
        hit(out, 0.0, 0.12, 0.8, noise, 160);
        hit(out, 0.16, 0.12, 0.8, noise, 120);
        int start = (int) (0.34 * RATE);
        for (int i = 0; start + i < out.length; i++) {
            double t = i / (double) RATE;
            double metal = Math.sin(2 * Math.PI * 6100 * t) * Math.sin(2 * Math.PI * 8300 * t);
            out[start + i] += ((noise.nextDouble() * 2 - 1) * 0.6 + metal * 0.4) * Math.exp(-t * 3.5) * 0.7;
        }
        hit(out, 0.34, 0.1, 0.9, noise, 200);
        return out;
    }

    static double[] dramatic() {
        double[] out = buffer(3.0);
        double[][] notes = {{0.0, 0.32, 196.0}, {0.42, 0.32, 174.6}, {0.84, 2.1, 146.8}};
        for (double[] n : notes) {
            int start = (int) (n[0] * RATE);
            int length = (int) (n[1] * RATE);
            for (int i = 0; i < length && start + i < out.length; i++) {
                double t = i / (double) RATE;
                double tremolo = n[1] > 1 ? 1 + 0.15 * Math.sin(2 * Math.PI * 7 * t) : 1;
                double tone = saw(n[2] * t) * 0.5 + saw(n[2] * 1.005 * t) * 0.5 + Math.sin(Math.PI * n[2] * t) * 0.6;
                out[start + i] += softClip(tone * 1.5) * envelope(i, length, 0.01, 0.3) * tremolo * 0.6;
            }
        }
        return lowPass(out, 0.2);
    }

    static double[] bonk() {
        return render(0.6, t -> {
            double f = 520 * Math.exp(-t * 9) + 180;
            return (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * f * 2.7 * t) * Math.exp(-t * 30))
                    * Math.exp(-t * 11) * Math.min(1, t * 2000);
        });
    }

    static double[] recordScratch() {
        Random noise = new Random(9);
        double[] out = buffer(0.9);
        double low = 0;
        for (int i = 0; i < out.length; i++) {
            double t = i / (double) RATE;
            double speed = Math.sin(2 * Math.PI * 2.6 * t); // the record pushed back and forth
            double cutoff = 0.04 + 0.4 * Math.abs(speed);
            low += cutoff * ((noise.nextDouble() * 2 - 1) - low);
            double whine = Math.sin(2 * Math.PI * (600 + 900 * speed) * t) * 0.3;
            out[i] = (low * 1.8 + whine) * Math.abs(speed) * Math.exp(-Math.max(0, t - 0.6) * 12);
        }
        return out;
    }

    static double[] crickets() {
        double[] out = buffer(3.0);
        for (double start = 0.1; start < 2.7; start += 0.55) {
            for (int chirp = 0; chirp < 3; chirp++) {
                int from = (int) ((start + chirp * 0.06) * RATE);
                int length = (int) (0.04 * RATE);
                for (int i = 0; i < length && from + i < out.length; i++) {
                    double t = i / (double) RATE;
                    out[from + i] += Math.sin(2 * Math.PI * 4400 * t) * Math.sin(Math.PI * i / length) * 0.5;
                }
            }
        }
        return out;
    }

    static double[] error() {
        double[] out = buffer(0.7);
        note(out, 0.0, 0.22, 233.1, 0.5);
        note(out, 0.25, 0.4, 155.6, 0.5);
        return lowPass(out, 0.3);
    }

    static double[] coin() {
        double[] out = buffer(0.6);
        note(out, 0.0, 0.08, 987.8, 0.4);
        note(out, 0.08, 0.5, 1318.5, 0.4);
        return out;
    }

    static double[] pop() {
        return render(0.25, t -> {
            double f = 300 + 1400 * Math.exp(-t * 60);
            return Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 28);
        });
    }

    // ---- building blocks ----

    private static double[] buffer(double seconds) {
        return new double[(int) (seconds * RATE)];
    }

    private static double[] render(double seconds, DoubleUnaryOperator signal) {
        double[] out = buffer(seconds);
        for (int i = 0; i < out.length; i++) {
            out[i] = signal.applyAsDouble(i / (double) RATE);
        }
        return out;
    }

    private static void hit(double[] out, double at, double seconds, double loudness, Random noise, double body) {
        int start = (int) (at * RATE);
        int length = (int) (seconds * RATE);
        for (int i = 0; i < length && start + i < out.length; i++) {
            double t = i / (double) RATE;
            double tone = Math.sin(2 * Math.PI * body * t) * Math.exp(-t * 30);
            double snare = (noise.nextDouble() * 2 - 1) * Math.exp(-t * 38);
            out[start + i] += (tone * 0.6 + snare * 0.5) * loudness;
        }
    }

    private static void note(double[] out, double at, double seconds, double frequency, double loudness) {
        int start = (int) (at * RATE);
        int length = (int) (seconds * RATE);
        for (int i = 0; i < length && start + i < out.length; i++) {
            double t = i / (double) RATE;
            double tone = square(frequency * t) * 0.4 + Math.sin(2 * Math.PI * frequency * t) * 0.6;
            out[start + i] += tone * envelope(i, length, 0.005, 0.25) * loudness;
        }
    }

    /** A linear fade in and out, as shares of the length. */
    private static double envelope(int i, int length, double attack, double release) {
        double t = i / (double) length;
        if (t < attack) return t / attack;
        if (t > 1 - release) return Math.max(0, (1 - t) / release);
        return 1;
    }

    private static double saw(double phase) {
        return 2 * (phase - Math.floor(phase + 0.5));
    }

    private static double square(double phase) {
        return (phase - Math.floor(phase)) < 0.5 ? 1 : -1;
    }

    private static double softClip(double x) {
        return Math.tanh(x);
    }

    /** A simple room: a few delayed, quieter copies. */
    private static double[] reverb(double[] in, double amount) {
        double[] out = in.clone();
        int[] delays = {1499, 2203, 3109, 4799, 6203};
        for (int d = 0; d < delays.length; d++) {
            double gain = amount * Math.pow(0.7, d);
            for (int i = delays[d]; i < out.length; i++) {
                out[i] += out[i - delays[d]] * gain;
            }
        }
        return out;
    }

    private static double[] lowPass(double[] in, double amount) {
        double[] out = new double[in.length];
        double value = 0;
        for (int i = 0; i < in.length; i++) {
            value += amount * (in[i] - value);
            out[i] = value * 1.4;
        }
        return out;
    }

    /** 16 bit PCM WAV of the samples, normalized to -1 dBFS. */
    static byte[] wav(double[] samples) {
        double peak = 1e-9;
        for (double s : samples) peak = Math.max(peak, Math.abs(s));
        double gain = 0.89 / peak;
        int dataSize = samples.length * 2;
        ByteBuffer buffer = ByteBuffer.allocate(44 + dataSize).order(ByteOrder.LITTLE_ENDIAN);
        buffer.put("RIFF".getBytes()).putInt(36 + dataSize).put("WAVE".getBytes());
        buffer.put("fmt ".getBytes()).putInt(16).putShort((short) 1).putShort((short) 1)
                .putInt(RATE).putInt(RATE * 2).putShort((short) 2).putShort((short) 16);
        buffer.put("data".getBytes()).putInt(dataSize);
        for (double s : samples) {
            buffer.putShort((short) Math.round(Math.max(-1, Math.min(1, s * gain)) * 32767));
        }
        return buffer.array();
    }
}
