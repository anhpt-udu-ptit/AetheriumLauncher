package com.aetherium.companion.platform.translator;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.core.translator.NumberTemplate;
import com.aetherium.companion.core.translator.TranslationAllowance;
import com.aetherium.companion.core.translator.TranslationCache;
import com.aetherium.companion.core.translator.TranslationGlossary;
import com.aetherium.companion.core.translator.TranslatorSecrets;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.ClickEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.HoverEvent;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.network.chat.Style;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.text.Normalizer;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Display-layer async translation engine implementing all 5 anti-rate-limit techniques:
 *  1) Google Translate client=gtx + 1500-char line batching (0|line0\n1|line1...)
 *  2) NumberTemplate stripping dynamic digits so prices/timers share 1 cache entry
 *  3) Persistent LRU disk cache (10,000 templates)
 *  4) TranslationAllowance sliding-window rate limiter (24 req/min auto)
 *  5) Hybrid auto-fallback (Google GTX -> MyMemory, Gemini 4-model rotation on 429, DeepL, OpenAI, Ollama local)
 */
public final class ServerTranslatorService {
    private static final int BATCH_CHAR_LIMIT = 1800;
    private static final Pattern BATCH_LINE = Pattern.compile("^\\s*(\\d{1,3})\\s*\\|\\s*(.*)$");
    private static final Pattern HYPIXEL_LEVEL_CHAT = Pattern.compile("^\\[\\d+\\]\\s.*:\\s.*");
    private static final Pattern CHANNEL_OR_RANK_CHAT = Pattern.compile(
            "^(?:(?:Party|Guild|Co-op|Officer|Shout)\\s*>\\s*|From\\s+|To\\s+|\\[(?:VIP|MVP|YOUTUBE|YT|ADMIN|GM|HELPER|MOD|OWNER|PIG|BUILD TEAM)[^\\]]*\\]|<[A-Za-z0-9_]{3,16}>).*:\\s.*"
    );
    private static final Pattern PLAIN_PLAYER_CHAT = Pattern.compile("^[A-Za-z0-9_]{3,16}:\\s.*");

    public static boolean isLikelyPlayerChat(String raw) {
        if (raw == null) return false;
        String plain = raw.replaceAll("§.", "").trim();
        if (plain.isEmpty() || plain.startsWith("[NPC]")) return false;
        return HYPIXEL_LEVEL_CHAT.matcher(plain).matches()
                || CHANNEL_OR_RANK_CHAT.matcher(plain).matches()
                || PLAIN_PLAYER_CHAT.matcher(plain).matches();
    }
    private static final String[] GEMINI_FALLBACK_MODELS = {
            "gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.0-flash-lite"
    };

    private record PendingItem(String key, String targetLang, String textToTranslate, String provider) {}

    private static final class ChatEntry {
        final int id;
        final Component original;
        volatile boolean translated;
        final Consumer<Component> updater;

        ChatEntry(int id, Component original, boolean translated, Consumer<Component> updater) {
            this.id = id;
            this.original = original;
            this.translated = translated;
            this.updater = updater;
        }
    }

    private final TranslationCache cache;
    private final TranslationGlossary glossary;
    private final TranslationAllowance allowance;
    private final Path secretsFile;
    private volatile TranslatorSecrets secrets;

    private final AtomicInteger nextChatId = new AtomicInteger(1);
    private final Map<Integer, ChatEntry> chatEntries = Collections.synchronizedMap(new LinkedHashMap<>(128, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<Integer, ChatEntry> eldest) {
            return size() > 200;
        }
    });
    private final Map<String, String> tooltipState = Collections.synchronizedMap(new LinkedHashMap<>(128, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
            return size() > 256;
        }
    });

    private final ConcurrentLinkedQueue<PendingItem> queue = new ConcurrentLinkedQueue<>();
    private final Map<String, List<Runnable>> inFlight = new ConcurrentHashMap<>();
    private final HttpClient http = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_2)
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    private final ScheduledExecutorService scheduler;
    private final java.util.concurrent.ExecutorService netPool;
    private final java.util.concurrent.atomic.AtomicBoolean dispatchScheduled = new java.util.concurrent.atomic.AtomicBoolean(false);
    private volatile long rateLimitCooldownUntilMs = 0L;

    public ServerTranslatorService(Path configDir) {
        this.cache = new TranslationCache(configDir.resolve("translation_cache.json"));
        this.glossary = new TranslationGlossary(configDir.resolve("translation_glossary.json"));
        this.allowance = new TranslationAllowance(75);
        this.secretsFile = configDir.resolve("translator_secrets.json");
        this.cache.load();
        this.glossary.load();
        this.secrets = TranslatorSecrets.load(secretsFile);
        this.scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "aetherium-translator-sched");
            t.setDaemon(true);
            return t;
        });
        this.netPool = Executors.newFixedThreadPool(4, r -> {
            Thread t = new Thread(r, "aetherium-translator-net");
            t.setDaemon(true);
            return t;
        });
        this.scheduler.scheduleWithFixedDelay(cache::saveIfDirty, 15, 15, TimeUnit.SECONDS);
    }

    public TranslationCache cache() { return cache; }
    public TranslationGlossary glossary() { return glossary; }
    public TranslatorSecrets secrets() { return secrets; }
    public Path secretsFile() { return secretsFile; }

    public void reloadSecrets() {
        this.secrets = TranslatorSecrets.load(secretsFile);
    }

    public void flushAndShutdown() {
        cache.saveIfDirty();
        scheduler.shutdownNow();
        netPool.shutdownNow();
    }

    public static AetherConfig.ModuleConfig getModuleConfig() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null || c.profiles() == null || c.profiles().active() == null) return null;
        return c.profiles().active().modules.get("server_translator");
    }

    public static boolean isSurfaceEnabled(String paramKey) {
        AetherConfig.ModuleConfig cfg = getModuleConfig();
        return cfg != null && cfg.enabled && cfg.getBoolParam(paramKey, true);
    }

    public String resolveTargetLang(AetherConfig.ModuleConfig cfg) {
        String raw = cfg != null ? cfg.getParam("targetLang", "auto") : "auto";
        if (raw == null || raw.isBlank() || "auto".equalsIgnoreCase(raw)) {
            Minecraft mc = Minecraft.getInstance();
            String mcLang = (mc != null && mc.getLanguageManager() != null)
                    ? mc.getLanguageManager().getSelected() : "vi_vn";
            if (mcLang == null || mcLang.isBlank()) return "vi";
            String low = mcLang.toLowerCase(Locale.ROOT);
            if (low.startsWith("zh_cn") || low.startsWith("zh_sg")) return "zh-CN";
            if (low.startsWith("zh_tw") || low.startsWith("zh_hk")) return "zh-TW";
            int under = low.indexOf('_');
            return under > 0 ? low.substring(0, under) : low;
        }
        return raw.trim();
    }

    /**
     * Translates a Component while preserving every Style (color, bold, italic, ClickEvent, HoverEvent).
     * Never blocks the render thread: returns cached translation immediately or original + queues async batch.
     */
    public Component translateComponent(Component input, Runnable onReady) {
        return translateComponentWithProvider(input, null, false, onReady);
    }

    public Component translateComponentWithProvider(Component input, String providerOverride, boolean bypassAllowance, Runnable onReady) {
        if (input == null) return null;
        AetherConfig.ModuleConfig cfg = getModuleConfig();
        if (cfg == null || !cfg.enabled) return input;
        String targetLang = resolveTargetLang(cfg);
        String provider = (providerOverride != null && !providerOverride.isBlank())
                ? providerOverride : cfg.getParam("provider", "free");

        List<Segment> segs = extractSegments(input);
        if (segs.isEmpty()) return input;

        String fontMode = cfg.getParam("customFontMode", "auto");
        boolean anyChanged = false;
        boolean anyMissing = false;
        MutableComponent rebuilt = Component.empty();

        for (Segment seg : segs) {
            String raw = seg.text;
            if (TranslationGlossary.shouldSkip(raw, targetLang)) {
                rebuilt.append(Component.literal(raw).withStyle(seg.style));
                continue;
            }
            NumberTemplate nt = NumberTemplate.of(raw);
            TranslationGlossary.Protected gp = glossary.protect(nt.template());
            String cacheKey = gp.text();
            String cached = cache.get(targetLang, cacheKey);
            if (cached != null) {
                String restored = nt.restore(gp.restore(cached));
                String renderText = restored;
                Style renderStyle = seg.style;
                if (!restored.equals(raw) && hasNonAscii(restored) && isCustomFont(seg.style)) {
                    if ("default_font".equalsIgnoreCase(fontMode)) {
                        renderStyle = seg.style.withFont(FontDescription.DEFAULT);
                    } else if ("ascii".equalsIgnoreCase(fontMode) || isOffsetCustomFont(seg.style)) {
                        // Keep Y-offset custom font for box alignment; strip diacritics so glyphs never render as □
                        renderText = stripVietnameseDiacritics(restored);
                    } else {
                        renderStyle = seg.style.withFont(FontDescription.DEFAULT);
                    }
                }
                rebuilt.append(Component.literal(renderText).withStyle(renderStyle));
                if (!renderText.equals(raw) || renderStyle != seg.style) anyChanged = true;
            } else {
                anyMissing = true;
                enqueue(targetLang, cacheKey, provider, bypassAllowance, onReady);
                rebuilt.append(Component.literal(raw).withStyle(seg.style));
            }
        }
        return (!anyMissing && anyChanged) ? rebuilt : (anyChanged ? rebuilt : input);
    }

    public int registerChatEntry(Component original, boolean initiallyTranslated, Consumer<Component> updater) {
        int id = nextChatId.getAndIncrement();
        chatEntries.put(id, new ChatEntry(id, original, initiallyTranslated, updater));
        return id;
    }

    public Component buildChatWithButton(Component body, int id, boolean isTranslated, boolean vi) {
        String label = isTranslated ? (vi ? " [Gốc]" : " [EN]") : (vi ? " [Dịch]" : " [TR]");
        int color = isTranslated ? 0xFFAA00 : 0x55FF55;
        String hover = isTranslated
                ? (vi ? "Nhấn để xem câu gốc" : "Click to show original")
                : (vi ? "Nhấn để dịch câu này" : "Click to translate");
        Component btn = Component.literal(label).withStyle(Style.EMPTY
                .withColor(color)
                .withBold(false)
                .withItalic(false)
                .withClickEvent(new ClickEvent.RunCommand("/aetherium translate_msg " + id))
                .withHoverEvent(new HoverEvent.ShowText(Component.literal(hover))));
        return Component.empty().append(body).append(btn);
    }

    public void toggleChatMessage(int id) {
        ChatEntry entry = chatEntries.get(id);
        if (entry == null) return;
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        boolean vi = c == null || c.isVietnamese();
        if (entry.translated) {
            entry.translated = false;
            entry.updater.accept(buildChatWithButton(entry.original, id, false, vi));
        } else {
            entry.translated = true;
            Component tr = translateComponentWithProvider(entry.original, null, true, () -> {
                if (!entry.translated) return;
                Component ready = translateComponentWithProvider(entry.original, null, true, null);
                entry.updater.accept(buildChatWithButton(ready != null ? ready : entry.original, id, true, vi));
            });
            entry.updater.accept(buildChatWithButton(tr != null ? tr : entry.original, id, true, vi));
        }
    }

    public static String makeTooltipKey(List<Component> lines) {
        if (lines == null || lines.isEmpty()) return "";
        String first = lines.get(0).getString();
        return first + "#" + lines.size();
    }

    public void requestTooltipTranslation(String itemKey, List<Component> rawLines, String providerOverride) {
        if (itemKey == null || itemKey.isEmpty()) return;
        tooltipState.put(itemKey, providerOverride);
        if (rawLines == null || rawLines.isEmpty()) return;
        String aiProv = resolveAiProvider();
        String chosen = "ai".equals(providerOverride) ? aiProv : "free";
        for (Component line : rawLines) {
            translateComponentWithProvider(line, chosen, true, null);
        }
    }

    public void revertTooltip(String itemKey) {
        if (itemKey == null || itemKey.isEmpty()) return;
        tooltipState.put(itemKey, "orig");
    }

    private String resolveAiProvider() {
        AetherConfig.ModuleConfig cfg = getModuleConfig();
        if (cfg != null) {
            String p = cfg.getParam("provider", "free");
            if (!"free".equalsIgnoreCase(p)) return p;
        }
        return "gemini";
    }

    /**
     * Translates tooltip lines (on-demand via G/X/V hotkeys or automatic) and appends
     * a clean hotkey hint line right below the item tooltip.
     */
    public List<Component> translateTooltipLines(List<Component> lines) {
        return translateTooltipLines(makeTooltipKey(lines), lines, true, "G", "X", "V");
    }

    public List<Component> translateTooltipLines(String itemKey, List<Component> lines, boolean vi,
                                                 String keyG, String keyX, String keyV) {
        if (lines == null || lines.isEmpty()) return lines;
        AetherConfig.ModuleConfig cfg = getModuleConfig();
        if (cfg == null || !cfg.enabled || !cfg.getBoolParam("translateTooltips", true)) return lines;

        String mode = cfg.getParam("tooltipMode", "hotkey");
        String state = tooltipState.get(itemKey);
        boolean shouldTranslate = "free".equals(state) || "ai".equals(state)
                || ("auto".equalsIgnoreCase(mode) && !"orig".equals(state));
        String prov = "ai".equals(state) ? resolveAiProvider() : ("free".equals(state) ? "free" : null);

        List<Component> out = new ArrayList<>(lines.size() + 1);
        boolean anyMissing = false;
        if (shouldTranslate) {
            for (Component line : lines) {
                Component res = translateComponentWithProvider(line, prov, false, null);
                out.add(res);
                if (res == line && !TranslationGlossary.shouldSkip(line.getString(), resolveTargetLang(cfg))) {
                    anyMissing = true;
                }
            }
        } else {
            out.addAll(lines);
        }

        // Append subtle hotkey hint footer below tooltip
        String hint;
        if (shouldTranslate) {
            hint = vi
                    ? "§8[§b" + keyV + "§8] Xem bản gốc" + (anyMissing ? " §7(Đang dịch...)" : "")
                    : "§8[§b" + keyV + "§8] Original" + (anyMissing ? " §7(Translating...)" : "");
        } else {
            hint = vi
                    ? "§8[§a" + keyG + "§8] Dịch Google · §8[§d" + keyX + "§8] Dịch AI"
                    : "§8[§a" + keyG + "§8] Google · §8[§d" + keyX + "§8] AI";
        }
        out.add(Component.literal(hint));
        return out;
    }

    private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");

    static boolean hasNonAscii(String s) {
        if (s == null) return false;
        for (int i = 0; i < s.length(); i++) {
            if (s.charAt(i) > 0x7F) return true;
        }
        return false;
    }

    static String stripVietnameseDiacritics(String input) {
        if (input == null || input.isEmpty()) return input;
        String nfd = Normalizer.normalize(input, Normalizer.Form.NFD);
        String stripped = COMBINING_MARKS.matcher(nfd).replaceAll("");
        return stripped.replace('đ', 'd').replace('Đ', 'D');
    }

    static boolean isCustomFont(Style style) {
        if (style == null) return false;
        FontDescription font = style.getFont();
        return font != null && !FontDescription.DEFAULT.equals(font);
    }

    static boolean isOffsetCustomFont(Style style) {
        if (!isCustomFont(style)) return false;
        FontDescription font = style.getFont();
        if (font instanceof FontDescription.Resource r && r.id() != null) {
            String id = r.id().toString().toLowerCase(Locale.ROOT);
            return id.contains("hud/")
                    || id.contains("dialogue")
                    || id.contains("dialog")
                    || id.contains("offset")
                    || id.contains("overlay")
                    || id.contains("box")
                    || id.contains("font/hud");
        }
        return false;
    }

    static record Segment(Style style, String text) {}

    static List<Segment> extractSegments(Component input) {
        List<Segment> segs = new ArrayList<>();
        if (input == null) return segs;
        input.visitWithoutResult((style, text) -> {
            if (text != null && !text.isEmpty()) {
                segs.add(new Segment(style, text));
            }
            return Optional.empty();
        }, Style.EMPTY);
        return segs;
    }

    private void enqueue(String targetLang, String templateText, String provider, boolean bypassAllowance, Runnable onReady) {
        String key = TranslationCache.makeKey(targetLang, templateText);
        List<Runnable> callbacks = inFlight.get(key);
        if (callbacks != null) {
            if (onReady != null && callbacks.size() < 4) callbacks.add(onReady);
            return;
        }
        if (!bypassAllowance && !allowance.take(templateText.length(), System.currentTimeMillis())) {
            return;
        }
        List<Runnable> newCbs = new CopyOnWriteArrayList<>();
        if (onReady != null) newCbs.add(onReady);
        if (inFlight.putIfAbsent(key, newCbs) != null) return;
        queue.offer(new PendingItem(key, targetLang, templateText, provider));
        scheduleDispatch();
    }

    private void scheduleDispatch() {
        if (dispatchScheduled.compareAndSet(false, true)) {
            scheduler.schedule(this::dispatchBatches, 25, TimeUnit.MILLISECONDS);
        }
    }

    private void dispatchBatches() {
        dispatchScheduled.set(false);
        long now = System.currentTimeMillis();
        if (now < rateLimitCooldownUntilMs) {
            scheduler.schedule(this::dispatchBatches, Math.min(2000L, rateLimitCooldownUntilMs - now), TimeUnit.MILLISECONDS);
            return;
        }
        try {
            int dispatched = 0;
            while (dispatched < 4) {
                PendingItem first = queue.poll();
                if (first == null) break;
                List<PendingItem> batch = new ArrayList<>();
                batch.add(first);
                int totalChars = first.textToTranslate.length();
                while (true) {
                    PendingItem next = queue.peek();
                    if (next == null) break;
                    if (!next.targetLang.equals(first.targetLang) || !next.provider.equals(first.provider)) break;
                    if (totalChars + next.textToTranslate.length() + 4 > BATCH_CHAR_LIMIT) break;
                    queue.poll();
                    batch.add(next);
                    totalChars += next.textToTranslate.length() + 4;
                }
                netPool.execute(() -> processBatch(batch));
                dispatched++;
            }
            if (!queue.isEmpty()) {
                scheduleDispatch();
            }
        } catch (Throwable ignored) {}
    }

    private void processBatch(List<PendingItem> batch) {
        String targetLang = batch.get(0).targetLang;
        String provider = batch.get(0).provider;
        List<String> results = null;

        if (batch.size() == 1) {
            String single = translateWithProvider(batch.get(0).textToTranslate, targetLang, provider);
            if (single != null) results = List.of(single);
        } else {
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < batch.size(); i++) {
                if (i > 0) sb.append('\n');
                sb.append(i).append('|').append(batch.get(i).textToTranslate.replace('\n', ' '));
            }
            String reply = translateWithProvider(sb.toString(), targetLang, provider);
            if (reply != null) {
                String[] arr = new String[batch.size()];
                int matched = 0;
                for (String line : reply.split("\\R")) {
                    Matcher m = BATCH_LINE.matcher(line);
                    if (m.matches()) {
                        try {
                            int idx = Integer.parseInt(m.group(1));
                            if (idx >= 0 && idx < arr.length && arr[idx] == null) {
                                arr[idx] = m.group(2);
                                matched++;
                            }
                        } catch (NumberFormatException ignored) {}
                    }
                }
                if (matched == batch.size()) {
                    results = List.of(arr);
                } else {
                    // Fallback: parse raw lines in order when engine dropped index prefix
                    String[] rawLines = reply.split("\\R");
                    if (rawLines.length == batch.size()) {
                        results = List.of(rawLines);
                    }
                }
            }
        }

        Minecraft mc = Minecraft.getInstance();
        for (int i = 0; i < batch.size(); i++) {
            PendingItem item = batch.get(i);
            String translated = (results != null && i < results.size()) ? results.get(i) : null;
            if (translated != null && !translated.isBlank()) {
                cache.put(item.targetLang, item.textToTranslate, translated.trim());
            }
            List<Runnable> cbs = inFlight.remove(item.key);
            if (cbs != null && !cbs.isEmpty() && translated != null && mc != null) {
                mc.execute(() -> {
                    for (Runnable r : cbs) {
                        try { r.run(); } catch (Throwable ignored) {}
                    }
                });
            }
        }
    }

    private String translateWithProvider(String text, String targetLang, String provider) {
        TranslatorSecrets sec = this.secrets;
        String prov = provider == null ? "free" : provider.toLowerCase(Locale.ROOT);
        if ("gemini".equals(prov) && sec.apiKey != null && !sec.apiKey.isBlank()) {
            String r = callGeminiWithRotation(text, targetLang, sec);
            if (r != null) return r;
        } else if ("deepl".equals(prov) && sec.apiKey != null && !sec.apiKey.isBlank()) {
            String r = callDeepL(text, targetLang, sec.apiKey);
            if (r != null) return r;
        } else if ("openai".equals(prov) && sec.apiKey != null && !sec.apiKey.isBlank()) {
            String r = callOpenAiCompat(text, targetLang, sec);
            if (r != null) return r;
        } else if ("ollama".equals(prov)) {
            String r = callOllama(text, targetLang, sec);
            if (r != null) return r;
        }
        // Primary free engine: Google Translate GTX -> fallback MyMemory
        String gtx = callGoogleGtx(text, targetLang);
        if (gtx != null) return gtx;
        return callMyMemory(text, targetLang);
    }

    private String callGoogleGtx(String text, String targetLang) {
        try {
            String q = URLEncoder.encode(text, StandardCharsets.UTF_8);
            String url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl="
                    + URLEncoder.encode(targetLang, StandardCharsets.UTF_8) + "&dt=t&q=" + q;
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(4))
                    .header("User-Agent", "Mozilla/5.0")
                    .GET().build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 429) {
                rateLimitCooldownUntilMs = System.currentTimeMillis() + 2500L;
                return null;
            }
            if (resp.statusCode() != 200) return null;
            JsonArray root = JsonParser.parseString(resp.body()).getAsJsonArray();
            JsonArray sentences = root.get(0).getAsJsonArray();
            StringBuilder out = new StringBuilder();
            for (JsonElement el : sentences) {
                if (el.isJsonArray() && el.getAsJsonArray().size() > 0 && !el.getAsJsonArray().get(0).isJsonNull()) {
                    out.append(el.getAsJsonArray().get(0).getAsString());
                }
            }
            return out.toString();
        } catch (Throwable ignored) {
            return null;
        }
    }

    private String callMyMemory(String text, String targetLang) {
        try {
            if (text.length() > 480) return null;
            String q = URLEncoder.encode(text, StandardCharsets.UTF_8);
            String url = "https://api.mymemory.translated.net/get?q=" + q
                    + "&langpair=en|" + URLEncoder.encode(targetLang, StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                    .timeout(Duration.ofSeconds(4))
                    .GET().build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 429) {
                rateLimitCooldownUntilMs = System.currentTimeMillis() + 2500L;
                return null;
            }
            if (resp.statusCode() != 200) return null;
            JsonObject root = JsonParser.parseString(resp.body()).getAsJsonObject();
            if (!root.has("responseData")) return null;
            return root.getAsJsonObject("responseData").get("translatedText").getAsString();
        } catch (Throwable ignored) {
            return null;
        }
    }

    private String callGeminiWithRotation(String text, String targetLang, TranslatorSecrets sec) {
        String prompt = "Translate the following Minecraft server text to " + targetLang
                + ". Preserve all line indices like '0|', placeholders like ⟦N0⟧/⟦G0⟧, and return ONLY the translated text:\n" + text;
        JsonObject body = new JsonObject();
        JsonArray contents = new JsonArray();
        JsonObject c = new JsonObject();
        JsonArray parts = new JsonArray();
        JsonObject p = new JsonObject();
        p.addProperty("text", prompt);
        parts.add(p);
        c.add("parts", parts);
        contents.add(c);
        body.add("contents", contents);

        for (String model : GEMINI_FALLBACK_MODELS) {
            try {
                String url = "https://generativelanguage.googleapis.com/v1beta/models/" + model
                        + ":generateContent?key=" + URLEncoder.encode(sec.apiKey.trim(), StandardCharsets.UTF_8);
                HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                        .timeout(Duration.ofSeconds(8))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8))
                        .build();
                HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (resp.statusCode() == 429 || resp.statusCode() >= 500) continue; // rotate next model
                if (resp.statusCode() != 200) return null;
                JsonObject root = JsonParser.parseString(resp.body()).getAsJsonObject();
                return root.getAsJsonArray("candidates").get(0).getAsJsonObject()
                        .getAsJsonObject("content").getAsJsonArray("parts").get(0).getAsJsonObject()
                        .get("text").getAsString();
            } catch (Throwable ignored) {}
        }
        return null;
    }

    private String callDeepL(String text, String targetLang, String apiKey) {
        try {
            String base = apiKey.endsWith(":fx") ? "https://api-free.deepl.com/v2/translate" : "https://api.deepl.com/v2/translate";
            String form = "text=" + URLEncoder.encode(text, StandardCharsets.UTF_8)
                    + "&target_lang=" + URLEncoder.encode(targetLang.toUpperCase(Locale.ROOT), StandardCharsets.UTF_8);
            HttpRequest req = HttpRequest.newBuilder(URI.create(base))
                    .timeout(Duration.ofSeconds(6))
                    .header("Authorization", "DeepL-Auth-Key " + apiKey.trim())
                    .header("Content-Type", "application/x-www-form-urlencoded")
                    .POST(HttpRequest.BodyPublishers.ofString(form, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 429) {
                rateLimitCooldownUntilMs = System.currentTimeMillis() + 2500L;
                return null;
            }
            if (resp.statusCode() != 200) return null;
            JsonObject root = JsonParser.parseString(resp.body()).getAsJsonObject();
            return root.getAsJsonArray("translations").get(0).getAsJsonObject().get("text").getAsString();
        } catch (Throwable ignored) {
            return null;
        }
    }

    private String callOpenAiCompat(String text, String targetLang, TranslatorSecrets sec) {
        try {
            String ep = (sec.endpoint != null && !sec.endpoint.isBlank())
                    ? sec.endpoint.trim() : "https://api.openai.com/v1/chat/completions";
            String model = (sec.model != null && !sec.model.isBlank()) ? sec.model.trim() : "gpt-4o-mini";
            JsonObject body = new JsonObject();
            body.addProperty("model", model);
            JsonArray msgs = new JsonArray();
            JsonObject sys = new JsonObject();
            sys.addProperty("role", "system");
            sys.addProperty("content", "Translate Minecraft text to " + targetLang
                    + ". Keep line prefixes like '0|' and tokens like ⟦N0⟧/⟦G0⟧ untouched. Return ONLY the translation.");
            JsonObject usr = new JsonObject();
            usr.addProperty("role", "user");
            usr.addProperty("content", text);
            msgs.add(sys);
            msgs.add(usr);
            body.add("messages", msgs);

            HttpRequest req = HttpRequest.newBuilder(URI.create(ep))
                    .timeout(Duration.ofSeconds(10))
                    .header("Authorization", "Bearer " + sec.apiKey.trim())
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 429) {
                rateLimitCooldownUntilMs = System.currentTimeMillis() + 2500L;
                return null;
            }
            if (resp.statusCode() != 200) return null;
            JsonObject root = JsonParser.parseString(resp.body()).getAsJsonObject();
            return root.getAsJsonArray("choices").get(0).getAsJsonObject()
                    .getAsJsonObject("message").get("content").getAsString();
        } catch (Throwable ignored) {
            return null;
        }
    }

    private String callOllama(String text, String targetLang, TranslatorSecrets sec) {
        try {
            String ep = (sec.endpoint != null && !sec.endpoint.isBlank())
                    ? sec.endpoint.trim() : "http://localhost:11434/api/generate";
            String model = (sec.model != null && !sec.model.isBlank()) ? sec.model.trim() : "qwen2.5:3b";
            JsonObject body = new JsonObject();
            body.addProperty("model", model);
            body.addProperty("stream", false);
            body.addProperty("prompt", "Translate this Minecraft text to " + targetLang
                    + ". Keep prefixes '0|' and tokens ⟦N0⟧/⟦G0⟧ unchanged. Output translation only:\n" + text);
            HttpRequest req = HttpRequest.newBuilder(URI.create(ep))
                    .timeout(Duration.ofSeconds(12))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body.toString(), StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 429) {
                rateLimitCooldownUntilMs = System.currentTimeMillis() + 2500L;
                return null;
            }
            if (resp.statusCode() != 200) return null;
            JsonObject root = JsonParser.parseString(resp.body()).getAsJsonObject();
            return root.get("response").getAsString();
        } catch (Throwable ignored) {
            return null;
        }
    }
}
