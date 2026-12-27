package com.aetherium.companion.platform.render;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.theme.AetherTheme;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.FilterMode;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;
import org.lwjgl.PointerBuffer;
import org.w3c.dom.NamedNodeMap;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.metadata.IIOMetadata;
import javax.imageio.stream.ImageInputStream;
import java.awt.AlphaComposite;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.function.Supplier;
import java.util.stream.Stream;

/**
 * Full-HD (2048x1152) Wallpaper & Animated GIF Engine for Aetherium Companion.
 * Bundles the 8 curated 2000x1125 wallpapers, dynamic dominant-color extraction for custom
 * PNG/JPG/GIF images, cover/contain/stretch fit modes, and native OS file picker import.
 */
public final class AetheriumWallpaperManager {
    public record WallpaperPalette(int accent, int accentHover, int canvasRgb, int surfaceRgb, int suggestedDim) {}

    public record WallpaperEntry(
            String id,
            String nameEn,
            String nameVi,
            boolean custom,
            boolean animated,
            Path filePath,
            int swatch1,
            int swatch2,
            WallpaperPalette palette
    ) {
        public String name(boolean vi) { return vi ? nameVi : nameEn; }
    }

    private record StaticTex(Identifier id, int width, int height) {}

    private static final class AnimatedTex {
        final Identifier id;
        final int width;
        final int height;
        final int[][] framesArgb;
        final int[] delaysMs;
        final NativeImage backingImage;
        final LinearDynamicTexture texture;
        int currentFrame = 0;
        long lastSwapMs = System.currentTimeMillis();

        AnimatedTex(Identifier id, int width, int height, int[][] framesArgb, int[] delaysMs,
                    NativeImage backingImage, LinearDynamicTexture texture) {
            this.id = id;
            this.width = width;
            this.height = height;
            this.framesArgb = framesArgb;
            this.delaysMs = delaysMs;
            this.backingImage = backingImage;
            this.texture = texture;
        }

        void tickAndUpload() {
            if (framesArgb.length <= 1) return;
            long now = System.currentTimeMillis();
            int delay = Math.max(20, delaysMs[currentFrame]);
            if (now - lastSwapMs < delay) return;
            lastSwapMs = now;
            currentFrame = (currentFrame + 1) % framesArgb.length;
            int[] pixels = framesArgb[currentFrame];
            for (int y = 0; y < height; y++) {
                int row = y * width;
                for (int x = 0; x < width; x++) {
                    backingImage.setPixel(x, y, pixels[row + x]);
                }
            }
            texture.upload();
        }
    }

    private static final int MAX_STATIC_W = 2048;
    private static final int MAX_STATIC_H = 1152;
    private static final int MAX_GIF_W = 960;
    private static final int MAX_GIF_H = 540;
    private static final int MAX_GIF_FRAMES = 64;

    private static final List<WallpaperEntry> BUILT_IN = List.of(
            new WallpaperEntry("cobalt_wave", "Cobalt Wave", "Sóng Xanh Cobalt", false, false, null,
                    0xFF06154A, 0xFF3B82F6,
                    new WallpaperPalette(0xFF4F8CFF, 0xFF7FA9FF, 0x050A1F, 0x0A1230, 20)),
            new WallpaperEntry("spider_neon", "Spider Neon", "Nhện Đỏ Tím", false, false, null,
                    0xFF1A071C, 0xFFEC228F,
                    new WallpaperPalette(0xFFE11D48, 0xFFF43F5E, 0x09050F, 0x130A1E, 14)),
            new WallpaperEntry("mist_blade", "Mist Blade", "Kiếm Sương Mù", false, false, null,
                    0xFF475569, 0xFFCBD5E1,
                    new WallpaperPalette(0xFF93C5FD, 0xFFBFDBFE, 0x0B111C, 0x141D2C, 46)),
            new WallpaperEntry("ultra_instinct", "Ultra Instinct", "Bản Năng Vô Cực", false, false, null,
                    0xFF070A0F, 0xFFCBD5E1,
                    new WallpaperPalette(0xFFE2E8F0, 0xFFFFFFFF, 0x06080C, 0x0E1219, 14)),
            new WallpaperEntry("straw_hat", "Straw Hat", "Mũ Rơm Rực Lửa", false, false, null,
                    0xFF7F1D1D, 0xFFEF4444,
                    new WallpaperPalette(0xFFEF4444, 0xFFF87171, 0x120608, 0x1F0C0F, 34)),
            new WallpaperEntry("fuji_maple", "Fuji Maple", "Phú Sĩ Lá Đỏ", false, false, null,
                    0xFF991B1B, 0xFFF8FAFC,
                    new WallpaperPalette(0xFFDC2626, 0xFFEF4444, 0x12080A, 0x1E1013, 46)),
            new WallpaperEntry("ice_cavern", "Ice Cavern", "Hang Băng Minecraft", false, false, null,
                    0xFF0C4A6E, 0xFF38BDF8,
                    new WallpaperPalette(0xFF38BDF8, 0xFF7DD3FC, 0x051120, 0x0B1E36, 28)),
            new WallpaperEntry("crimson_curtain", "Crimson Curtain", "Rèm Đỏ Ánh Trăng", false, false, null,
                    0xFF450A0A, 0xFFFF2D2D,
                    new WallpaperPalette(0xFFFF2D2D, 0xFFFF6B6B, 0x110305, 0x1C080B, 22)),
            new WallpaperEntry("vanilla", "Vanilla Panorama", "Nền Mặc Định MC", false, false, null,
                    0xFF3F3F46, 0xFFA1A1AA, null)
    );

    private static final ExecutorService LOADER = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "aetherium-wallpaper-loader");
        t.setDaemon(true);
        return t;
    });

    private static final List<WallpaperEntry> CUSTOM_ENTRIES = new ArrayList<>();
    private static final Map<String, StaticTex> STATIC_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, AnimatedTex> GIF_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, WallpaperPalette> DYNAMIC_PALETTES = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> LOADING = new ConcurrentHashMap<>();
    private static volatile boolean scannedOnce = false;

    // Zero-alloc theme color sync cache
    private static AetherTheme cachedBaseTheme = null;
    private static String cachedWpKey = null;
    private static WallpaperPalette cachedPalRef = null;
    private static AetherTheme cachedSyncedTheme = null;

    private AetheriumWallpaperManager() {}

    private static final class LinearDynamicTexture extends DynamicTexture {
        LinearDynamicTexture(Supplier<String> name, NativeImage image) {
            super(name, image);
            applyLinear();
        }

        @Override
        public void upload() {
            super.upload();
            applyLinear();
        }

        private void applyLinear() {
            try {
                this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR);
            } catch (Throwable ignored) {}
        }
    }

    public static Path wallpapersDir() {
        return FabricLoader.getInstance().getConfigDir().resolve("aetherium").resolve("wallpapers");
    }

    public static void rescanCustomWallpapers() {
        scannedOnce = true;
        synchronized (CUSTOM_ENTRIES) {
            CUSTOM_ENTRIES.clear();
            try {
                Path dir = wallpapersDir();
                Files.createDirectories(dir);
                try (Stream<Path> s = Files.list(dir)) {
                    s.filter(Files::isRegularFile)
                            .filter(p -> {
                                String fn = p.getFileName().toString().toLowerCase(Locale.ROOT);
                                return fn.endsWith(".png") || fn.endsWith(".jpg") || fn.endsWith(".jpeg") || fn.endsWith(".gif");
                            })
                            .sorted()
                            .forEach(p -> {
                                String fn = p.getFileName().toString();
                                String lower = fn.toLowerCase(Locale.ROOT);
                                boolean isGif = lower.endsWith(".gif");
                                int dot = fn.lastIndexOf('.');
                                String base = dot > 0 ? fn.substring(0, dot) : fn;
                                String id = "custom:" + fn;
                                WallpaperPalette pal = DYNAMIC_PALETTES.get(id);
                                CUSTOM_ENTRIES.add(new WallpaperEntry(
                                        id, base, base, true, isGif, p,
                                        pal != null ? (pal.surfaceRgb() | 0xFF000000) : (isGif ? 0xFF4C1D95 : 0xFF1E293B),
                                        pal != null ? (pal.accent() | 0xFF000000) : (isGif ? 0xFFF472B6 : 0xFF38BDF8),
                                        pal
                                ));
                            });
                }
            } catch (Throwable ignored) {}
        }
    }

    public static void openWallpapersFolder() {
        try {
            Path dir = wallpapersDir();
            Files.createDirectories(dir);
            String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
            if (os.contains("win")) {
                new ProcessBuilder("explorer.exe", dir.toAbsolutePath().toString()).start();
            } else if (os.contains("mac")) {
                new ProcessBuilder("open", dir.toAbsolutePath().toString()).start();
            } else {
                new ProcessBuilder("xdg-open", dir.toAbsolutePath().toString()).start();
            }
            rescanCustomWallpapers();
        } catch (Throwable ignored) {}
    }

    public static void pickAndImportWallpaper(Consumer<String> onImported) {
        LOADER.submit(() -> {
            String selected = openNativeImageDialog();
            if (selected == null || selected.isBlank()) return;
            try {
                Path src = Path.of(selected.trim());
                if (!Files.isRegularFile(src)) return;
                String fn = src.getFileName().toString();
                String lower = fn.toLowerCase(Locale.ROOT);
                if (!(lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".gif"))) {
                    return;
                }
                Path dir = wallpapersDir();
                Files.createDirectories(dir);
                Path dest = dir.resolve(fn);
                Files.copy(src, dest, StandardCopyOption.REPLACE_EXISTING);
                String id = "custom:" + fn;
                // Evict stale texture if same filename was re-imported
                STATIC_CACHE.remove(id);
                GIF_CACHE.remove(id);
                DYNAMIC_PALETTES.remove(id);
                rescanCustomWallpapers();
                Minecraft mc = Minecraft.getInstance();
                if (mc != null && onImported != null) {
                    mc.execute(() -> onImported.accept(id));
                }
            } catch (Throwable ignored) {}
        });
    }

    private static String openNativeImageDialog() {
        try {
            Class<?> cls = Class.forName("org.lwjgl.util.tinyfd.TinyFileDialogs");
            Method m = cls.getMethod("tinyfd_openFileDialog", CharSequence.class, CharSequence.class,
                    PointerBuffer.class, CharSequence.class, boolean.class);
            Object res = m.invoke(null, "Select Wallpaper (PNG/JPG/GIF)", wallpapersDir().toAbsolutePath().toString(),
                    null, "Image Files (*.png;*.jpg;*.jpeg;*.gif)", false);
            if (res instanceof String s && !s.isBlank()) return s;
        } catch (Throwable ignored) {}

        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        try {
            Process p;
            if (os.contains("win")) {
                String ps = "Add-Type -AssemblyName System.Windows.Forms; "
                        + "$d = New-Object System.Windows.Forms.OpenFileDialog; "
                        + "$d.Filter = 'Images (*.png;*.jpg;*.jpeg;*.gif)|*.png;*.jpg;*.jpeg;*.gif'; "
                        + "$d.Title = 'Select Wallpaper'; "
                        + "if ($d.ShowDialog() -eq 'OK') { [Console]::Write($d.FileName) }";
                p = new ProcessBuilder("powershell.exe", "-NoProfile", "-STA", "-Command", ps).start();
            } else if (os.contains("mac")) {
                p = new ProcessBuilder("osascript", "-e",
                        "POSIX path of (choose file of type {\"png\",\"jpg\",\"jpeg\",\"gif\"} with prompt \"Select Wallpaper\")").start();
            } else {
                p = new ProcessBuilder("zenity", "--file-selection", "--title=Select Wallpaper",
                        "--file-filter=Images | *.png *.jpg *.jpeg *.gif").start();
            }
            String out = new String(p.getInputStream().readAllBytes(), java.nio.charset.StandardCharsets.UTF_8).trim();
            p.waitFor();
            return out.isBlank() ? null : out;
        } catch (Throwable ignored) {
            return null;
        }
    }

    public static List<WallpaperEntry> listAll() {
        if (!scannedOnce) rescanCustomWallpapers();
        List<WallpaperEntry> out = new ArrayList<>(BUILT_IN);
        synchronized (CUSTOM_ENTRIES) {
            out.addAll(CUSTOM_ENTRIES);
        }
        return Collections.unmodifiableList(out);
    }

    public static WallpaperEntry findById(String id) {
        if (id == null || id.isBlank()) return BUILT_IN.get(0);
        for (WallpaperEntry e : listAll()) {
            if (e.id().equals(id)) return e;
        }
        return BUILT_IN.get(0);
    }

    public static WallpaperPalette getPalette(String wallpaperId) {
        WallpaperEntry entry = findById(wallpaperId);
        if (entry.palette() != null) return entry.palette();
        return DYNAMIC_PALETTES.get(entry.id());
    }

    public static AetherTheme applyWallpaperColors(AetherTheme base, String wallpaperId) {
        if (base == null || "vanilla".equalsIgnoreCase(wallpaperId)) return base;
        WallpaperPalette pal = getPalette(wallpaperId);
        if (pal == null) return base;
        if (base == cachedBaseTheme && wallpaperId.equals(cachedWpKey) && pal == cachedPalRef && cachedSyncedTheme != null) {
            return cachedSyncedTheme;
        }
        AetherTheme synced = base.withWallpaperPalette(pal.accent(), pal.accentHover(), pal.canvasRgb(), pal.surfaceRgb());
        cachedBaseTheme = base;
        cachedWpKey = wallpaperId;
        cachedPalRef = pal;
        cachedSyncedTheme = synced;
        return synced;
    }

    public static int getEffectiveDimAlpha(String wallpaperId, int userDimPercent) {
        int clamped = Math.max(0, Math.min(80, userDimPercent));
        WallpaperPalette pal = getPalette(wallpaperId);
        int effectivePct = clamped;
        if (pal != null && pal.suggestedDim() >= 40) {
            // Subtle floor on very bright wallpapers so white text stays crisp
            effectivePct = Math.max(clamped, 30);
        }
        return Math.round(effectivePct * 2.55f);
    }

    public static String cycleNext(String currentId) {
        List<WallpaperEntry> all = listAll();
        for (int i = 0; i < all.size(); i++) {
            if (all.get(i).id().equals(currentId)) {
                return all.get((i + 1) % all.size()).id();
            }
        }
        return all.get(0).id();
    }

    public static boolean renderWallpaper(GuiGraphicsExtractor g, int screenW, int screenH, AetherTheme theme, String wallpaperId) {
        return renderWallpaper(g, screenW, screenH, theme, wallpaperId, "cover");
    }

    public static boolean renderWallpaper(GuiGraphicsExtractor g, int screenW, int screenH, AetherTheme theme,
                                          String wallpaperId, String fitMode) {
        if ("vanilla".equalsIgnoreCase(wallpaperId)) return false;
        WallpaperEntry entry = findById(wallpaperId);
        if ("vanilla".equalsIgnoreCase(entry.id())) return false;

        AnimatedTex gif = GIF_CACHE.get(entry.id());
        if (gif != null) {
            gif.tickAndUpload();
            drawFitted(g, gif.id, gif.width, gif.height, screenW, screenH, fitMode);
            return true;
        }

        StaticTex st = STATIC_CACHE.get(entry.id());
        if (st != null) {
            drawFitted(g, st.id(), st.width(), st.height(), screenW, screenH, fitMode);
            return true;
        }

        requestLoad(entry);
        g.fill(0, 0, screenW, screenH, theme.canvas | 0xFF000000);
        return true;
    }

    private static void drawFitted(GuiGraphicsExtractor g, Identifier texId, int texW, int texH,
                                   int screenW, int screenH, String fitMode) {
        String mode = fitMode == null ? "cover" : fitMode.toLowerCase(Locale.ROOT);
        if ("stretch".equals(mode)) {
            g.blit(RenderPipelines.GUI_TEXTURED, texId,
                    0, 0, 0f, 0f, screenW, screenH, texW, texH, texW, texH, 0xFFFFFFFF);
            return;
        }
        if ("contain".equals(mode)) {
            g.fill(0, 0, screenW, screenH, 0xFF05070C);
            float imgAspect = (float) texW / Math.max(1f, texH);
            float scrAspect = (float) screenW / Math.max(1f, screenH);
            int dw = screenW, dh = screenH, dx = 0, dy = 0;
            if (scrAspect > imgAspect) {
                dw = Math.round(screenH * imgAspect);
                dx = (screenW - dw) / 2;
            } else {
                dh = Math.round(screenW / imgAspect);
                dy = (screenH - dh) / 2;
            }
            g.blit(RenderPipelines.GUI_TEXTURED, texId,
                    dx, dy, 0f, 0f, dw, dh, texW, texH, texW, texH, 0xFFFFFFFF);
            return;
        }
        // Default: cover
        float imgAspect = (float) texW / Math.max(1f, texH);
        float scrAspect = (float) screenW / Math.max(1f, screenH);
        float u0 = 0f, v0 = 0f;
        float regW = texW, regH = texH;
        if (scrAspect > imgAspect) {
            regH = texW / scrAspect;
            v0 = (texH - regH) * 0.5f;
        } else if (scrAspect < imgAspect) {
            regW = texH * scrAspect;
            u0 = (texW - regW) * 0.5f;
        }
        g.blit(RenderPipelines.GUI_TEXTURED, texId,
                0, 0, u0, v0, screenW, screenH,
                Math.max(1, Math.round(regW)), Math.max(1, Math.round(regH)),
                texW, texH, 0xFFFFFFFF);
    }

    private static void requestLoad(WallpaperEntry entry) {
        if (LOADING.putIfAbsent(entry.id(), Boolean.TRUE) != null) return;
        LOADER.submit(() -> {
            try {
                byte[] bytes;
                if (entry.custom() && entry.filePath() != null) {
                    bytes = Files.readAllBytes(entry.filePath());
                } else {
                    String resPath = "/assets/aetherium_companion/textures/wallpapers/" + entry.id() + ".jpg";
                    try (InputStream in = AetheriumWallpaperManager.class.getResourceAsStream(resPath)) {
                        if (in == null) return;
                        bytes = in.readAllBytes();
                    }
                }
                if (bytes == null || bytes.length < 32) return;

                if (entry.animated()) {
                    loadGifAsync(entry.id(), bytes);
                } else {
                    loadStaticAsync(entry.id(), bytes, entry.custom());
                }
            } catch (Throwable ignored) {
            } finally {
                LOADING.remove(entry.id());
            }
        });
    }

    private static void loadStaticAsync(String key, byte[] bytes, boolean extractPal) throws Exception {
        BufferedImage raw = ImageIO.read(new ByteArrayInputStream(bytes));
        if (raw == null) return;
        int tw = Math.min(MAX_STATIC_W, raw.getWidth());
        int th = Math.round(raw.getHeight() * (tw / (float) Math.max(1, raw.getWidth())));
        if (th > MAX_STATIC_H) {
            th = MAX_STATIC_H;
            tw = Math.round(raw.getWidth() * (th / (float) Math.max(1, raw.getHeight())));
        }
        tw = Math.max(64, tw);
        th = Math.max(64, th);

        BufferedImage scaled = (tw == raw.getWidth() && th == raw.getHeight()) ? raw : scaleImage(raw, tw, th);
        if (extractPal) {
            DYNAMIC_PALETTES.put(key, extractPalette(scaled));
        }

        NativeImage img = new NativeImage(NativeImage.Format.RGBA, tw, th, true);
        for (int y = 0; y < th; y++) {
            for (int x = 0; x < tw; x++) {
                img.setPixel(x, y, scaled.getRGB(x, y) | 0xFF000000);
            }
        }
        final int fw = tw, fh = th;
        Minecraft mc = Minecraft.getInstance();
        if (mc != null) {
            mc.execute(() -> registerStaticTexture(key, img, fw, fh));
        } else {
            img.close();
        }
    }

    private static void loadGifAsync(String key, byte[] bytes) {
        try (ImageInputStream iis = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> readers = ImageIO.getImageReadersByFormatName("gif");
            if (!readers.hasNext()) {
                loadStaticAsync(key, bytes, true);
                return;
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(iis, false);
                int total = reader.getNumImages(true);
                if (total <= 0) return;

                int canvasW = 0, canvasH = 0;
                IIOMetadata streamMeta = reader.getStreamMetadata();
                if (streamMeta != null) {
                    Node tree = streamMeta.getAsTree(streamMeta.getNativeMetadataFormatName());
                    Node lsd = findChild(tree, "LogicalScreenDescriptor");
                    if (lsd != null) {
                        NamedNodeMap attrs = lsd.getAttributes();
                        canvasW = parseAttrInt(attrs, "logicalScreenWidth", 0);
                        canvasH = parseAttrInt(attrs, "logicalScreenHeight", 0);
                    }
                }
                BufferedImage firstRaw = reader.read(0);
                if (canvasW <= 0) canvasW = firstRaw.getWidth();
                if (canvasH <= 0) canvasH = firstRaw.getHeight();
                DYNAMIC_PALETTES.put(key, extractPalette(firstRaw));

                int targetW = Math.min(MAX_GIF_W, canvasW);
                int targetH = Math.round(canvasH * (targetW / (float) Math.max(1, canvasW)));
                if (targetH > MAX_GIF_H) {
                    targetH = MAX_GIF_H;
                    targetW = Math.round(canvasW * (targetH / (float) Math.max(1, canvasH)));
                }
                targetW = Math.max(64, targetW);
                targetH = Math.max(64, targetH);

                BufferedImage master = new BufferedImage(canvasW, canvasH, BufferedImage.TYPE_INT_ARGB);
                Graphics2D mg = master.createGraphics();
                mg.setColor(new Color(0x090B10));
                mg.fillRect(0, 0, canvasW, canvasH);
                mg.dispose();

                List<int[]> frames = new ArrayList<>();
                List<Integer> delays = new ArrayList<>();
                int stride = Math.max(1, (int) Math.ceil(total / (double) MAX_GIF_FRAMES));
                int accDelay = 0;

                for (int i = 0; i < total; i++) {
                    BufferedImage frame = (i == 0) ? firstRaw : reader.read(i);
                    int left = 0, top = 0, delayMs = 100;
                    String disposal = "none";

                    IIOMetadata meta = reader.getImageMetadata(i);
                    if (meta != null) {
                        Node root = meta.getAsTree(meta.getNativeMetadataFormatName());
                        Node imgDesc = findChild(root, "ImageDescriptor");
                        if (imgDesc != null) {
                            NamedNodeMap a = imgDesc.getAttributes();
                            left = parseAttrInt(a, "imageLeftPosition", 0);
                            top = parseAttrInt(a, "imageTopPosition", 0);
                        }
                        Node gce = findChild(root, "GraphicControlExtension");
                        if (gce != null) {
                            NamedNodeMap a = gce.getAttributes();
                            int cs = parseAttrInt(a, "delayTime", 10);
                            delayMs = cs < 2 ? 100 : cs * 10;
                            Node dm = a.getNamedItem("disposalMethod");
                            if (dm != null) disposal = dm.getNodeValue();
                        }
                    }

                    BufferedImage snapshot = "restoreToPrevious".equals(disposal) ? copyImage(master) : null;
                    Graphics2D g2 = master.createGraphics();
                    g2.drawImage(frame, left, top, null);
                    g2.dispose();

                    accDelay += delayMs;
                    if (i % stride == 0 || i == total - 1) {
                        BufferedImage scaled = scaleImage(master, targetW, targetH);
                        int[] argb = new int[targetW * targetH];
                        scaled.getRGB(0, 0, targetW, targetH, argb, 0, targetW);
                        for (int p = 0; p < argb.length; p++) argb[p] |= 0xFF000000;
                        frames.add(argb);
                        delays.add(Math.max(20, accDelay));
                        accDelay = 0;
                    }

                    if ("restoreToBackgroundColor".equals(disposal)) {
                        Graphics2D cg = master.createGraphics();
                        cg.setComposite(AlphaComposite.Clear);
                        cg.fillRect(left, top, frame.getWidth(), frame.getHeight());
                        cg.dispose();
                    } else if ("restoreToPrevious".equals(disposal) && snapshot != null) {
                        Graphics2D rg = master.createGraphics();
                        rg.drawImage(snapshot, 0, 0, null);
                        rg.dispose();
                    }
                }

                if (frames.isEmpty()) return;
                int[][] frameArr = frames.toArray(new int[0][]);
                int[] delayArr = delays.stream().mapToInt(Integer::intValue).toArray();
                final int fw = targetW, fh = targetH;

                Minecraft mc = Minecraft.getInstance();
                if (mc != null) {
                    mc.execute(() -> registerGifTexture(key, fw, fh, frameArr, delayArr));
                }
            } finally {
                reader.dispose();
            }
        } catch (Throwable ignored) {
            try { loadStaticAsync(key, bytes, true); } catch (Throwable ignored2) {}
        }
    }

    private static WallpaperPalette extractPalette(BufferedImage img) {
        int stepX = Math.max(1, img.getWidth() / 48);
        int stepY = Math.max(1, img.getHeight() / 48);
        long rSum = 0, gSum = 0, bSum = 0, count = 0;
        long lumaSum = 0;
        float[] hsb = new float[3];
        int[] hueBins = new int[12];
        float[] hueSat = new float[12];

        for (int y = 0; y < img.getHeight(); y += stepY) {
            for (int x = 0; x < img.getWidth(); x += stepX) {
                int rgb = img.getRGB(x, y);
                int r = (rgb >>> 16) & 0xFF, g = (rgb >>> 8) & 0xFF, b = rgb & 0xFF;
                rSum += r; gSum += g; bSum += b;
                lumaSum += Math.round(0.299f * r + 0.587f * g + 0.114f * b);
                count++;
                Color.RGBtoHSB(r, g, b, hsb);
                if (hsb[1] > 0.25f && hsb[2] > 0.22f) {
                    int bin = Math.min(11, (int) (hsb[0] * 12f));
                    hueBins[bin]++;
                    hueSat[bin] += hsb[1] * hsb[2];
                }
            }
        }
        int bestBin = -1;
        float bestScore = 0f;
        for (int i = 0; i < 12; i++) {
            float score = hueBins[i] * 0.4f + hueSat[i];
            if (score > bestScore) { bestScore = score; bestBin = i; }
        }
        int accent;
        int accentHover;
        if (bestBin >= 0) {
            float h = (bestBin + 0.5f) / 12f;
            accent = Color.HSBtoRGB(h, 0.72f, 0.96f);
            accentHover = Color.HSBtoRGB(h, 0.58f, 1.0f);
        } else {
            accent = 0xFFE2E8F0;
            accentHover = 0xFFFFFFFF;
        }
        int avgR = (int) (rSum / Math.max(1, count));
        int avgG = (int) (gSum / Math.max(1, count));
        int avgB = (int) (bSum / Math.max(1, count));
        int canvasRgb = ((avgR / 10 + 4) << 16) | ((avgG / 10 + 5) << 8) | (avgB / 10 + 8);
        int surfaceRgb = ((avgR / 7 + 8) << 16) | ((avgG / 7 + 10) << 8) | (avgB / 7 + 14);
        int avgLuma = (int) (lumaSum / Math.max(1, count));
        int suggestedDim = avgLuma > 140 ? 44 : (avgLuma > 95 ? 30 : 20);
        return new WallpaperPalette(accent, accentHover, canvasRgb, surfaceRgb, suggestedDim);
    }

    private static void registerStaticTexture(String key, NativeImage img, int w, int h) {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) {
            img.close();
            return;
        }
        String safe = key.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
        Identifier id = Identifier.fromNamespaceAndPath(AetheriumCompanionClient.MOD_ID, "wp_" + safe);
        LinearDynamicTexture tex = new LinearDynamicTexture(() -> id.toString(), img);
        tex.upload();
        mc.getTextureManager().register(id, tex);
        STATIC_CACHE.put(key, new StaticTex(id, w, h));
    }

    private static void registerGifTexture(String key, int w, int h, int[][] frames, int[] delays) {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return;
        NativeImage img = new NativeImage(NativeImage.Format.RGBA, w, h, true);
        int[] first = frames[0];
        for (int y = 0; y < h; y++) {
            int row = y * w;
            for (int x = 0; x < w; x++) {
                img.setPixel(x, y, first[row + x]);
            }
        }
        String safe = key.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
        Identifier id = Identifier.fromNamespaceAndPath(AetheriumCompanionClient.MOD_ID, "wpgif_" + safe);
        LinearDynamicTexture tex = new LinearDynamicTexture(() -> id.toString(), img);
        tex.upload();
        mc.getTextureManager().register(id, tex);
        GIF_CACHE.put(key, new AnimatedTex(id, w, h, frames, delays, img, tex));
    }

    private static BufferedImage scaleImage(BufferedImage src, int tw, int th) {
        BufferedImage dst = new BufferedImage(tw, th, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g2 = dst.createGraphics();
        g2.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g2.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g2.drawImage(src, 0, 0, tw, th, null);
        g2.dispose();
        return dst;
    }

    private static BufferedImage copyImage(BufferedImage src) {
        BufferedImage copy = new BufferedImage(src.getWidth(), src.getHeight(), BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = copy.createGraphics();
        g.drawImage(src, 0, 0, null);
        g.dispose();
        return copy;
    }

    private static Node findChild(Node parent, String name) {
        if (parent == null) return null;
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node n = children.item(i);
            if (name.equals(n.getNodeName())) return n;
        }
        return null;
    }

    private static int parseAttrInt(NamedNodeMap attrs, String name, int fallback) {
        if (attrs == null) return fallback;
        Node n = attrs.getNamedItem(name);
        if (n == null) return fallback;
        try { return Integer.parseInt(n.getNodeValue()); } catch (NumberFormatException ignored) { return fallback; }
    }
}
