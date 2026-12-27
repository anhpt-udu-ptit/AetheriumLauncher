package com.aetherium.companion.platform.render;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.i18n.AetherI18n;
import com.mojang.blaze3d.font.GlyphProvider;
import com.mojang.blaze3d.font.UnbakedGlyph;
import com.mojang.blaze3d.font.TrueTypeGlyphProvider;
import it.unimi.dsi.fastutil.ints.IntSet;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GlyphSource;
import net.minecraft.client.gui.font.FontManager;
import net.minecraft.client.gui.font.FontOption;
import net.minecraft.client.gui.font.FontSet;
import net.minecraft.client.gui.font.GlyphStitcher;
import net.minecraft.client.gui.font.glyphs.EffectGlyph;
import net.minecraft.client.gui.font.providers.FreeTypeUtil;
import net.minecraft.client.renderer.texture.TextureManager;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.resources.Identifier;
import org.lwjgl.PointerBuffer;
import org.lwjgl.system.MemoryStack;
import org.lwjgl.system.MemoryUtil;
import org.lwjgl.util.freetype.FT_Face;
import org.lwjgl.util.freetype.FreeType;

import java.io.InputStream;
import java.lang.reflect.Method;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.stream.Stream;

/**
 * Universal TrueType/OpenType font engine for Aetherium HUD, Aetherium UI, and entire Minecraft.
 * - Preserves Hypixel/server PUA icons (U+E000..U+F8FF) by skipping them in SafeTrueTypeGlyphProvider.
 * - Appends bundled Noto multi-script fallbacks, downloaded CJK fallbacks, and all vanilla FontSet
 *   providers (including minecraft:include/unifont) so all 145 world languages render cleanly.
 * - Frees native FreeType faces/ByteBuffers safely AFTER FontManager.updateOptions invalidates caches.
 */
public final class AetheriumFontManager {
    public static final Identifier HUD_FONT_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "hud_font"
    );
    public static final Identifier UI_FONT_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "ui_font"
    );

    public record FontEntry(
            String id,
            String displayName,
            String source,      // "vanilla", "bundled", "custom", "system"
            Path filePath,
            String resourcePath
    ) {}

    private static final String[] BUNDLED_SELECTABLE = {
            "noto_sans", "be_vietnam_pro", "inter", "jetbrains_mono", "space_grotesk", "lexend", "noto_serif"
    };
    private static final String[] BUNDLED_LABELS = {
            "Noto Sans", "Be Vietnam Pro", "Inter", "JetBrains Mono", "Space Grotesk", "Lexend", "Noto Serif"
    };
    private static final String[] BUNDLED_FALLBACKS = {
            "be_vietnam_pro.ttf", "noto_sans.ttf", "noto_arabic.ttf", "noto_hebrew.ttf", "noto_lao.ttf", "noto_thai.ttf", "noto_devanagari.ttf"
    };
    private static final String[] SYMBOL_FONT_DENY = {
            "wingding", "webding", "symbol", "marlett", "holomdl", "segmdl", "segoeicons", "mstmc", "mt extra", "emoji"
    };

    private static final ExecutorService IO_POOL = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "aetherium-font-io");
        t.setDaemon(true);
        return t;
    });

    private static final List<FontEntry> ALL_FONTS = new ArrayList<>();
    private static volatile boolean scannedOnce = false;

    private static volatile FontManager activeFontManager = null;
    private static volatile TextureManager activeTextureManager = null;
    private static volatile FontSet vanillaDefaultFontSet = null;

    private static volatile FontSet hudFontSet = null;
    private static volatile FontSet uiFontSet = null;
    private static volatile FontSet mcOverrideFontSet = null;

    private static final List<GlyphProvider> OWNED_PROVIDERS = new ArrayList<>();
    private static final List<FontSet> OWNED_FONT_SETS = new ArrayList<>();

    private static Font cachedHudFont = null;
    private static Font cachedUiFont = null;
    private static Font.Provider cachedBaseProvider = null;
    private static volatile boolean applying = false;
    private static volatile String lastAppliedSig = "";
    private static volatile boolean cjkDownloading = false;
    private static int stitchGeneration = 0;

    static String stitchPath(String scope, int gen) {
        return scope + "_g" + gen;
    }

    private AetheriumFontManager() {}

    /**
     * Wraps TrueTypeGlyphProvider to skip Unicode Private Use Area (U+E000..U+F8FF)
     * so Hypixel / server resource pack icons always fall through untouched.
     */
    private static final class SafeTrueTypeGlyphProvider implements GlyphProvider {
        private final TrueTypeGlyphProvider delegate;
        private final boolean skipBrokenDStroke;

        SafeTrueTypeGlyphProvider(TrueTypeGlyphProvider delegate, boolean skipBrokenDStroke) {
            this.delegate = delegate;
            this.skipBrokenDStroke = skipBrokenDStroke;
        }

        @Override
        public UnbakedGlyph getGlyph(int codePoint) {
            if (codePoint >= 0xE000 && codePoint <= 0xF8FF) return null;
            if (skipBrokenDStroke && codePoint == 0x0110) return null;
            return delegate.getGlyph(codePoint);
        }

        @Override
        public IntSet getSupportedGlyphs() {
            return delegate.getSupportedGlyphs();
        }

        @Override
        public void close() {
            delegate.close();
        }
    }

    private static final class ScopedFontProvider implements Font.Provider {
        private final Font.Provider delegate;
        private final FontDescription.Resource forcedDesc;

        ScopedFontProvider(Font.Provider delegate, Identifier fontId) {
            this.delegate = delegate;
            this.forcedDesc = new FontDescription.Resource(fontId);
        }

        @Override
        public GlyphSource glyphs(FontDescription description) {
            // Keep explicit custom font descriptions (like player heads/atlas sprites),
            // override default font with our scoped HUD/UI FontSet.
            if (description instanceof FontDescription.Resource res && res.id().equals(Minecraft.DEFAULT_FONT)) {
                return delegate.glyphs(forcedDesc);
            }
            return delegate.glyphs(description);
        }

        @Override
        public EffectGlyph effect() {
            return delegate.effect();
        }
    }

    public static Path fontsDir() {
        return FabricLoader.getInstance().getConfigDir().resolve("aetherium").resolve("fonts");
    }

    public static Path fallbackDir() {
        return fontsDir().resolve("fallback");
    }

    public static boolean isCjkDownloading() {
        return cjkDownloading;
    }

    public static void rescanFonts() {
        scannedOnce = true;
        List<FontEntry> out = new ArrayList<>();
        out.add(new FontEntry("minecraft", "Minecraft Default", "vanilla", null, null));

        // Bundled SIL OFL fonts present inside mod JAR
        for (int i = 0; i < BUNDLED_SELECTABLE.length; i++) {
            String res = "/assets/aetherium_companion/fonts/" + BUNDLED_SELECTABLE[i] + ".ttf";
            if (AetheriumFontManager.class.getResource(res) != null) {
                out.add(new FontEntry(BUNDLED_SELECTABLE[i], BUNDLED_LABELS[i], "bundled", null, res));
            }
        }

        // User-imported custom fonts in config/aetherium/fonts/
        try {
            Path dir = fontsDir();
            Files.createDirectories(dir);
            try (Stream<Path> s = Files.list(dir)) {
                s.filter(Files::isRegularFile)
                        .filter(p -> isSupportedFontFile(p.getFileName().toString()))
                        .sorted()
                        .forEach(p -> {
                            String fn = p.getFileName().toString();
                            out.add(new FontEntry("custom:" + fn, prettifyFontName(fn), "custom", p, null));
                        });
            }
        } catch (Throwable ignored) {}

        // OS system fonts (Windows / macOS / Linux)
        Set<String> seenIds = new HashSet<>();
        for (FontEntry e : out) seenIds.add(e.id().toLowerCase(Locale.ROOT));
        List<FontEntry> sysFonts = new ArrayList<>();
        for (Path dir : osFontDirs()) {
            if (!Files.isDirectory(dir)) continue;
            try (Stream<Path> s = Files.list(dir)) {
                s.filter(Files::isRegularFile)
                        .filter(p -> {
                            String lower = p.getFileName().toString().toLowerCase(Locale.ROOT);
                            if (!(lower.endsWith(".ttf") || lower.endsWith(".otf"))) return false;
                            for (String deny : SYMBOL_FONT_DENY) {
                                if (lower.contains(deny)) return false;
                            }
                            return true;
                        })
                        .forEach(p -> {
                            String fn = p.getFileName().toString();
                            String id = "sys:" + fn;
                            if (seenIds.add(id.toLowerCase(Locale.ROOT))) {
                                sysFonts.add(new FontEntry(id, prettifyFontName(fn), "system", p, null));
                            }
                        });
            } catch (Throwable ignored) {}
        }
        sysFonts.sort(Comparator.comparing(FontEntry::displayName, String.CASE_INSENSITIVE_ORDER));
        out.addAll(sysFonts);

        synchronized (ALL_FONTS) {
            ALL_FONTS.clear();
            ALL_FONTS.addAll(out);
        }
    }

    public static List<FontEntry> listFonts() {
        if (!scannedOnce) rescanFonts();
        synchronized (ALL_FONTS) {
            return Collections.unmodifiableList(new ArrayList<>(ALL_FONTS));
        }
    }

    public static FontEntry findById(String id) {
        if (id == null || id.isBlank() || "minecraft".equalsIgnoreCase(id)) {
            return new FontEntry("minecraft", "Minecraft Default", "vanilla", null, null);
        }
        for (FontEntry e : listFonts()) {
            if (e.id().equalsIgnoreCase(id)) return e;
        }
        // Fallback to noto_sans if configured font is missing
        for (FontEntry e : listFonts()) {
            if ("noto_sans".equals(e.id())) return e;
        }
        return new FontEntry("minecraft", "Minecraft Default", "vanilla", null, null);
    }

    public static Font hudFont(Minecraft mc) {
        if (mc == null || mc.font == null) return null;
        if (hudFontSet == null) return mc.font;
        Font.Provider base = ((AetheriumFontAccess.FontProviderAccess) mc.font).aetherium$getProvider();
        if (cachedHudFont == null || base != cachedBaseProvider) {
            cachedBaseProvider = base;
            cachedHudFont = new Font(new ScopedFontProvider(base, HUD_FONT_ID));
            cachedUiFont = new Font(new ScopedFontProvider(base, UI_FONT_ID));
        }
        return cachedHudFont;
    }

    public static Font uiFont(Minecraft mc) {
        if (mc == null || mc.font == null) return null;
        if (uiFontSet == null) return mc.font;
        Font.Provider base = ((AetheriumFontAccess.FontProviderAccess) mc.font).aetherium$getProvider();
        if (cachedUiFont == null || base != cachedBaseProvider) {
            cachedBaseProvider = base;
            cachedHudFont = new Font(new ScopedFontProvider(base, HUD_FONT_ID));
            cachedUiFont = new Font(new ScopedFontProvider(base, UI_FONT_ID));
        }
        return cachedUiFont;
    }

    public static FontSet getHudFontSetOrFallback(FontSet fallback) {
        FontSet s = hudFontSet;
        return s != null ? s : fallback;
    }

    public static FontSet getUiFontSetOrFallback(FontSet fallback) {
        FontSet s = uiFontSet;
        return s != null ? s : fallback;
    }

    public static FontSet getMinecraftOverrideFontSet() {
        return mcOverrideFontSet;
    }

    public static void onFontManagerReady(FontManager fm, TextureManager tm, FontSet vanillaDefault) {
        activeFontManager = fm;
        activeTextureManager = tm;
        vanillaDefaultFontSet = vanillaDefault;
        lastAppliedSig = "";
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        Minecraft mc = Minecraft.getInstance();
        if (c != null && mc != null) {
            var st = c.profiles().state();
            mc.execute(() -> applyConfiguredFonts(mc, st.hudFontId, st.uiFontId, st.minecraftFontId, st.fontSize));
        }
    }

    public static void applyConfiguredFonts(Minecraft mc, String hudFontId, String uiFontId, String mcFontId, float fontSize) {
        if (applying || mc == null) return;
        FontManager fm = activeFontManager;
        TextureManager tm = activeTextureManager;
        FontSet vanillaDefault = vanillaDefaultFontSet;
        if (fm == null || tm == null || vanillaDefault == null) return;

        float sz = Math.max(8.5f, Math.min(14.0f, fontSize));
        String hId = normalizeFontId(hudFontId);
        String uId = normalizeFontId(uiFontId);
        String mId = normalizeFontId(mcFontId);
        String sig = hId + "|" + uId + "|" + mId + "|" + String.format(Locale.ROOT, "%.1f", sz);
        if (sig.equals(lastAppliedSig)) return;

        applying = true;
        try {
            List<GlyphProvider.Conditional> vanillaProviders =
                    ((AetheriumFontAccess.FontSetAccess) vanillaDefault).aetherium$getAllProviders();
            Set<FontOption> fontOpts = mc.options != null && mc.options.forceUnicodeFont().get()
                    ? Set.of(FontOption.UNIFORM)
                    : Set.of();

            List<GlyphProvider> newOwnedProviders = new ArrayList<>();
            List<FontSet> newOwnedSets = new ArrayList<>();
            Map<String, GlyphProvider> cacheById = new java.util.HashMap<>();

            // Shared multi-script fallback providers built once for this batch
            List<GlyphProvider.Conditional> fallbackChain = new ArrayList<>();
            for (String resName : BUNDLED_FALLBACKS) {
                String resPath = "/assets/aetherium_companion/fonts/" + resName;
                GlyphProvider gp = loadBundledSafe(resPath, sz);
                if (gp != null) {
                    newOwnedProviders.add(gp);
                    fallbackChain.add(new GlyphProvider.Conditional(gp, FontOption.Filter.ALWAYS_PASS));
                }
            }
            Path fbDir = fallbackDir();
            if (Files.isDirectory(fbDir)) {
                try (Stream<Path> s = Files.list(fbDir)) {
                    s.filter(Files::isRegularFile)
                            .filter(p -> isSupportedFontFile(p.getFileName().toString()))
                            .forEach(p -> {
                                try {
                                    GlyphProvider gp = loadSafeTrueType(Files.readAllBytes(p), sz);
                                    if (gp != null) {
                                        newOwnedProviders.add(gp);
                                        fallbackChain.add(new GlyphProvider.Conditional(gp, FontOption.Filter.ALWAYS_PASS));
                                    }
                                } catch (Throwable ignored) {}
                            });
                } catch (Throwable ignored) {}
            }

            // Unique generation prefix so old.close() only releases the previous generation's FontTextures.
            int gen = ++stitchGeneration;
            FontSet nextHud = buildFontSet(tm, Identifier.fromNamespaceAndPath(AetheriumCompanionClient.MOD_ID, stitchPath("hud_font", gen)),
                    hId, sz, vanillaProviders, fallbackChain, fontOpts, cacheById, newOwnedProviders, newOwnedSets);
            FontSet nextUi = buildFontSet(tm, Identifier.fromNamespaceAndPath(AetheriumCompanionClient.MOD_ID, stitchPath("ui_font", gen)),
                    uId, sz, vanillaProviders, fallbackChain, fontOpts, cacheById, newOwnedProviders, newOwnedSets);
            FontSet nextMc = buildFontSet(tm, Identifier.fromNamespaceAndPath(AetheriumCompanionClient.MOD_ID, stitchPath("mc_override_font", gen)),
                    mId, sz, vanillaProviders, fallbackChain, fontOpts, cacheById, newOwnedProviders, newOwnedSets);

            List<GlyphProvider> oldProviders = new ArrayList<>(OWNED_PROVIDERS);
            List<FontSet> oldSets = new ArrayList<>(OWNED_FONT_SETS);

            // Swap live references first
            hudFontSet = nextHud;
            uiFontSet = nextUi;
            mcOverrideFontSet = nextMc;
            OWNED_PROVIDERS.clear();
            OWNED_PROVIDERS.addAll(newOwnedProviders);
            OWNED_FONT_SETS.clear();
            OWNED_FONT_SETS.addAll(newOwnedSets);
            cachedHudFont = null;
            cachedUiFont = null;
            cachedBaseProvider = null;

            // Invalidate FontManager caches BEFORE closing old FreeType faces/buffers
            fm.updateOptions(mc.options);
            lastAppliedSig = sig;

            for (FontSet old : oldSets) {
                try { old.close(); } catch (Throwable ignored) {}
            }
            for (GlyphProvider gp : oldProviders) {
                try { gp.close(); } catch (Throwable ignored) {}
            }
        } catch (Throwable t) {
            AetheriumCompanionClient.LOGGER.warn("Failed applying custom fonts: {}", t.getMessage());
        } finally {
            applying = false;
        }
    }

    private static FontSet buildFontSet(
            TextureManager tm,
            Identifier stitchPrefix,
            String fontId,
            float size,
            List<GlyphProvider.Conditional> vanillaProviders,
            List<GlyphProvider.Conditional> fallbackChain,
            Set<FontOption> fontOpts,
            Map<String, GlyphProvider> cacheById,
            List<GlyphProvider> ownedProviders,
            List<FontSet> ownedSets
    ) {
        if ("minecraft".equalsIgnoreCase(fontId)) return null;
        FontEntry entry = findById(fontId);
        if ("vanilla".equals(entry.source())) return null;

        GlyphProvider primary = cacheById.get(entry.id());
        if (primary == null) {
            primary = loadEntrySafe(entry, size);
            if (primary == null) return null;
            cacheById.put(entry.id(), primary);
            ownedProviders.add(primary);
        }

        List<GlyphProvider.Conditional> chain = new ArrayList<>();
        chain.add(new GlyphProvider.Conditional(primary, FontOption.Filter.ALWAYS_PASS));
        chain.addAll(fallbackChain);
        if (vanillaProviders != null) {
            chain.addAll(vanillaProviders);
        }

        GlyphStitcher stitcher = new GlyphStitcher(tm, stitchPrefix);
        FontSet set = new FontSet(stitcher);
        set.reload(chain, fontOpts);
        ownedSets.add(set);
        return set;
    }

    private static GlyphProvider loadEntrySafe(FontEntry entry, float size) {
        try {
            byte[] bytes = null;
            if (entry.resourcePath() != null) {
                try (InputStream in = AetheriumFontManager.class.getResourceAsStream(entry.resourcePath())) {
                    if (in != null) bytes = in.readAllBytes();
                }
            } else if (entry.filePath() != null && Files.isRegularFile(entry.filePath())) {
                bytes = Files.readAllBytes(entry.filePath());
            }
            if (bytes == null || bytes.length < 1024) return null;
            return loadSafeTrueType(bytes, size);
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static GlyphProvider loadBundledSafe(String resPath, float size) {
        try (InputStream in = AetheriumFontManager.class.getResourceAsStream(resPath)) {
            if (in == null) return null;
            byte[] bytes = in.readAllBytes();
            if (bytes.length < 1024) return null;
            return loadSafeTrueType(bytes, size);
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static GlyphProvider loadSafeTrueType(byte[] bytes, float size) {
        if (bytes == null || bytes.length < 1024) return null;
        ByteBuffer buf = null;
        FT_Face face = null;
        try {
            buf = MemoryUtil.memAlloc(bytes.length);
            buf.put(bytes).flip();
            synchronized (FreeTypeUtil.LIBRARY_LOCK) {
                try (MemoryStack stack = MemoryStack.stackPush()) {
                    PointerBuffer pb = stack.mallocPointer(1);
                    int err = FreeType.FT_New_Memory_Face(FreeTypeUtil.getLibrary(), buf, 0L, pb);
                    if (err != 0) {
                        MemoryUtil.memFree(buf);
                        return null;
                    }
                    face = FT_Face.create(pb.get(0));
                }
                int charErr = FreeType.FT_Select_Charmap(face, FreeType.FT_ENCODING_UNICODE);
                if (charErr != 0) {
                    FreeType.FT_Done_Face(face);
                    MemoryUtil.memFree(buf);
                    return null;
                }
                // Detect fonts whose U+0110 (Đ) places the crossbar ABOVE the cap height of 'D' (e.g. Alef)
                boolean skipBrokenDStroke = false;
                try {
                    FreeType.FT_Set_Pixel_Sizes(face, 64, 64);
                    long dBearing = -1L;
                    long dStrokeBearing = -1L;
                    if (FreeType.FT_Load_Char(face, 0x0044, FreeType.FT_LOAD_NO_BITMAP) == 0 && face.glyph() != null) {
                        dBearing = face.glyph().metrics().horiBearingY();
                    }
                    if (FreeType.FT_Load_Char(face, 0x0110, FreeType.FT_LOAD_NO_BITMAP) == 0 && face.glyph() != null) {
                        dStrokeBearing = face.glyph().metrics().horiBearingY();
                    }
                    if (dBearing > 0L && dStrokeBearing > dBearing + 128L) {
                        skipBrokenDStroke = true;
                    }
                } catch (Throwable ignored) {}

                // High-DPI glyph rasterization (~52..64px) filtered smoothly by GlyphRenderStateMixin (LINEAR)
                Minecraft mc = Minecraft.getInstance();
                int gs = (mc != null && mc.getWindow() != null) ? Math.max(1, mc.getWindow().getGuiScale()) : 2;
                float oversample = Math.min(6.0f, Math.max(4.5f, gs * 2.5f));
                oversample = Math.min(oversample, 76.0f / Math.max(8.5f, size));
                TrueTypeGlyphProvider ttf = new TrueTypeGlyphProvider(buf, face, size, oversample, 0.0f, 0.0f, "");
                return new SafeTrueTypeGlyphProvider(ttf, skipBrokenDStroke);
            }
        } catch (Throwable ignored) {
            if (face != null) {
                try {
                    synchronized (FreeTypeUtil.LIBRARY_LOCK) { FreeType.FT_Done_Face(face); }
                } catch (Throwable ignored2) {}
            }
            if (buf != null) {
                try { MemoryUtil.memFree(buf); } catch (Throwable ignored2) {}
            }
            return null;
        }
    }

    public static void openFontsFolder() {
        try {
            Path dir = fontsDir();
            Files.createDirectories(dir);
            String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
            if (os.contains("win")) {
                new ProcessBuilder("explorer.exe", dir.toAbsolutePath().toString()).start();
            } else if (os.contains("mac")) {
                new ProcessBuilder("open", dir.toAbsolutePath().toString()).start();
            } else {
                new ProcessBuilder("xdg-open", dir.toAbsolutePath().toString()).start();
            }
        } catch (Throwable ignored) {}
    }

    public static void pickAndImportFont(Consumer<String> onImported) {
        IO_POOL.submit(() -> {
            String selected = openNativeFontDialog();
            if (selected == null || selected.isBlank()) return;
            try {
                Path src = Path.of(selected.trim());
                if (!Files.isRegularFile(src)) return;
                String fn = src.getFileName().toString();
                if (!isSupportedFontFile(fn)) return;
                Path dir = fontsDir();
                Files.createDirectories(dir);
                Path dest = dir.resolve(fn);
                Files.copy(src, dest, StandardCopyOption.REPLACE_EXISTING);
                rescanFonts();
                String id = "custom:" + fn;
                Minecraft mc = Minecraft.getInstance();
                if (mc != null && onImported != null) {
                    mc.execute(() -> onImported.accept(id));
                }
            } catch (Throwable ignored) {}
        });
    }

    public static void downloadWorldCjkPackAsync(Consumer<String> onStatus) {
        if (cjkDownloading) return;
        cjkDownloading = true;
        IO_POOL.submit(() -> {
            try {
                Path dir = fallbackDir();
                Files.createDirectories(dir);
                String[][] targets = {
                        {"NotoSansThai-Regular.ttf", "https://github.com/google/fonts/raw/main/ofl/notosansthai/static/NotoSansThai-Regular.ttf"},
                        {"NotoSansDevanagari-Regular.ttf", "https://github.com/google/fonts/raw/main/ofl/notosansdevanagari/static/NotoSansDevanagari-Regular.ttf"},
                        {"NotoSansSC-Regular.otf", "https://github.com/notofonts/noto-cjk/raw/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf"},
                        {"NotoSansJP-Regular.otf", "https://github.com/notofonts/noto-cjk/raw/main/Sans/OTF/Japanese/NotoSansCJKjp-Regular.otf"},
                        {"NotoSansKR-Regular.otf", "https://github.com/notofonts/noto-cjk/raw/main/Sans/OTF/Korean/NotoSansCJKkr-Regular.otf"}
                };
                HttpClient http = HttpClient.newBuilder()
                        .followRedirects(HttpClient.Redirect.NORMAL)
                        .connectTimeout(Duration.ofSeconds(12))
                        .build();
                int okCount = 0;
                for (int i = 0; i < targets.length; i++) {
                    String name = targets[i][0];
                    String url = targets[i][1];
                    Path dest = dir.resolve(name);
                    if (Files.isRegularFile(dest) && Files.size(dest) > 20_000) {
                        okCount++;
                        continue;
                    }
                    notifyStatus(onStatus, AetherI18n.tr("font.downloading", name, i + 1, targets.length));
                    try {
                        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                                .timeout(Duration.ofSeconds(60))
                                .header("User-Agent", "AetheriumCompanion/1.0")
                                .GET().build();
                        HttpResponse<byte[]> resp = http.send(req, HttpResponse.BodyHandlers.ofByteArray());
                        if (resp.statusCode() == 200 && resp.body() != null && resp.body().length > 20_000 && isValidFontHeader(resp.body())) {
                            Files.write(dest, resp.body());
                            okCount++;
                        }
                    } catch (Throwable ignored) {}
                }
                final int finalOk = okCount;
                Minecraft mc = Minecraft.getInstance();
                AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
                if (mc != null && client != null) {
                    mc.execute(() -> {
                        lastAppliedSig = "";
                        var st = client.profiles().state();
                        applyConfiguredFonts(mc, st.hudFontId, st.uiFontId, st.minecraftFontId, st.fontSize);
                        if (onStatus != null) {
                            onStatus.accept(finalOk > 0
                                    ? AetherI18n.tr("font.download_done", finalOk)
                                    : AetherI18n.tr("font.download_failed"));
                        }
                    });
                }
            } catch (Throwable ignored) {
                notifyStatus(onStatus, AetherI18n.tr("font.download_failed"));
            } finally {
                cjkDownloading = false;
            }
        });
    }

    private static void notifyStatus(Consumer<String> cb, String msg) {
        if (cb == null) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc != null) mc.execute(() -> cb.accept(msg));
    }

    private static boolean isValidFontHeader(byte[] b) {
        if (b.length < 4) return false;
        // TTF (00 01 00 00), OTF ("OTTO"), TTC ("ttcf")
        return (b[0] == 0x00 && b[1] == 0x01 && b[2] == 0x00 && b[3] == 0x00)
                || (b[0] == 'O' && b[1] == 'T' && b[2] == 'T' && b[3] == 'O')
                || (b[0] == 't' && b[1] == 't' && b[2] == 'c' && b[3] == 'f');
    }

    private static String openNativeFontDialog() {
        // 1) Try LWJGL TinyFileDialogs reflectively (if bundled in runtime)
        try {
            Class<?> cls = Class.forName("org.lwjgl.util.tinyfd.TinyFileDialogs");
            Method m = cls.getMethod("tinyfd_openFileDialog", CharSequence.class, CharSequence.class,
                    PointerBuffer.class, CharSequence.class, boolean.class);
            Object res = m.invoke(null, "Select Font (.ttf / .otf)", fontsDir().toAbsolutePath().toString(),
                    null, "Font Files (*.ttf;*.otf)", false);
            if (res instanceof String s && !s.isBlank()) return s;
        } catch (Throwable ignored) {}

        // 2) Fallback: native OS file dialog
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        try {
            Process p;
            if (os.contains("win")) {
                String ps = "Add-Type -AssemblyName System.Windows.Forms; "
                        + "$d = New-Object System.Windows.Forms.OpenFileDialog; "
                        + "$d.Filter = 'Font Files (*.ttf;*.otf)|*.ttf;*.otf'; "
                        + "$d.Title = 'Select Font'; "
                        + "if ($d.ShowDialog() -eq 'OK') { [Console]::Write($d.FileName) }";
                p = new ProcessBuilder("powershell.exe", "-NoProfile", "-STA", "-Command", ps).start();
            } else if (os.contains("mac")) {
                p = new ProcessBuilder("osascript", "-e",
                        "POSIX path of (choose file of type {\"ttf\",\"otf\"} with prompt \"Select Font\")").start();
            } else {
                p = new ProcessBuilder("zenity", "--file-selection", "--title=Select Font",
                        "--file-filter=Fonts | *.ttf *.otf").start();
            }
            String out = new String(p.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8).trim();
            p.waitFor();
            return out.isBlank() ? null : out;
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static List<Path> osFontDirs() {
        List<Path> dirs = new ArrayList<>();
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        if (os.contains("win")) {
            String winDir = System.getenv("WINDIR");
            if (winDir == null || winDir.isBlank()) winDir = "C:\\Windows";
            dirs.add(Path.of(winDir, "Fonts"));
            String localApp = System.getenv("LOCALAPPDATA");
            if (localApp != null && !localApp.isBlank()) {
                dirs.add(Path.of(localApp, "Microsoft", "Windows", "Fonts"));
            }
        } else if (os.contains("mac")) {
            dirs.add(Path.of("/System/Library/Fonts"));
            dirs.add(Path.of("/Library/Fonts"));
            dirs.add(Path.of(System.getProperty("user.home", ""), "Library/Fonts"));
        } else {
            dirs.add(Path.of("/usr/share/fonts"));
            dirs.add(Path.of("/usr/local/share/fonts"));
            dirs.add(Path.of(System.getProperty("user.home", ""), ".local/share/fonts"));
        }
        return dirs;
    }

    private static boolean isSupportedFontFile(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".ttf") || lower.endsWith(".otf");
    }

    private static String normalizeFontId(String raw) {
        return (raw == null || raw.isBlank()) ? "minecraft" : raw.trim();
    }

    private static String prettifyFontName(String fileName) {
        int dot = fileName.lastIndexOf('.');
        String base = dot > 0 ? fileName.substring(0, dot) : fileName;
        base = base.replace('_', ' ').replace('-', ' ');
        // Insert spaces in camelCase (e.g. "NotoSansRegular" -> "Noto Sans Regular")
        base = base.replaceAll("([a-z])([A-Z])", "$1 $2");
        if (base.isEmpty()) return fileName;
        return Character.toUpperCase(base.charAt(0)) + base.substring(1);
    }
}
