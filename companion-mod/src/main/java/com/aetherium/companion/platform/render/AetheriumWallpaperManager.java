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
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import java.util.stream.Stream;

/**
 * Real-image & animated GIF Wallpaper Engine for Aetherium Companion.
 * Loads 4 bundled 1280x720 HD artworks from mod resources, optional Vanilla panorama,
 * and arbitrary user-supplied PNG/JPG/JPEG/GIF wallpapers from config/aetherium/wallpapers/.
 */
public final class AetheriumWallpaperManager {
    public record WallpaperEntry(
            String id,
            String nameEn,
            String nameVi,
            boolean custom,
            boolean animated,
            Path filePath,
            int swatch1,
            int swatch2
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

    private static final int MAX_STATIC_W = 1280;
    private static final int MAX_STATIC_H = 720;
    private static final int MAX_GIF_W = 960;
    private static final int MAX_GIF_H = 540;
    private static final int MAX_GIF_FRAMES = 64;

    private static final List<WallpaperEntry> BUILT_IN = List.of(
            new WallpaperEntry("lunar_citadel", "Lunar Citadel", "Thành Trì Ánh Trăng", false, false, null, 0xFF0F172A, 0xFF38BDF8),
            new WallpaperEntry("anime_starlight", "Anime Starlight", "Bầu Trời Anime", false, false, null, 0xFF1E1B4B, 0xFF60A5FA),
            new WallpaperEntry("anime_sakura", "Sakura Shrine", "Đền Hoa Anh Đào", false, false, null, 0xFF831843, 0xFFFDBA74),
            new WallpaperEntry("cyber_aurora", "Alpine Aurora", "Cực Quang Đêm", false, false, null, 0xFF064E3B, 0xFF22D3EE),
            new WallpaperEntry("vanilla", "Vanilla Panorama", "Nền Mặc Định MC", false, false, null, 0xFF3F3F46, 0xFFA1A1AA)
    );

    private static final ExecutorService LOADER = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "aetherium-wallpaper-loader");
        t.setDaemon(true);
        return t;
    });

    private static final List<WallpaperEntry> CUSTOM_ENTRIES = new ArrayList<>();
    private static final Map<String, StaticTex> STATIC_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, AnimatedTex> GIF_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> LOADING = new ConcurrentHashMap<>();
    private static volatile boolean scannedOnce = false;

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
                                CUSTOM_ENTRIES.add(new WallpaperEntry(
                                        "custom:" + fn, base, base, true, isGif, p,
                                        isGif ? 0xFF4C1D95 : 0xFF1E293B,
                                        isGif ? 0xFFF472B6 : 0xFF38BDF8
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

    public static String cycleNext(String currentId) {
        List<WallpaperEntry> all = listAll();
        for (int i = 0; i < all.size(); i++) {
            if (all.get(i).id().equals(currentId)) {
                return all.get((i + 1) % all.size()).id();
            }
        }
        return all.get(0).id();
    }

    public static void releaseUnusedExcept(String activeId) {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return;
        for (var it = STATIC_CACHE.entrySet().iterator(); it.hasNext(); ) {
            var e = it.next();
            if (!e.getKey().equals(activeId)) {
                try { mc.getTextureManager().release(e.getValue().id()); } catch (Throwable ignored) {}
                it.remove();
            }
        }
        for (var it = GIF_CACHE.entrySet().iterator(); it.hasNext(); ) {
            var e = it.next();
            if (!e.getKey().equals(activeId)) {
                try { mc.getTextureManager().release(e.getValue().id); } catch (Throwable ignored) {}
                it.remove();
            }
        }
    }

    /**
     * Renders the active real image or animated GIF cover-fitted across the entire screen.
     * Returns false only when set to "vanilla" so Minecraft renders its default panorama.
     */
    public static boolean renderWallpaper(GuiGraphicsExtractor g, int screenW, int screenH, AetherTheme theme, String wallpaperId) {
        if ("vanilla".equalsIgnoreCase(wallpaperId)) return false;
        WallpaperEntry entry = findById(wallpaperId);
        if ("vanilla".equalsIgnoreCase(entry.id())) return false;

        AnimatedTex gif = GIF_CACHE.get(entry.id());
        if (gif != null) {
            gif.tickAndUpload();
            drawCoverFitted(g, gif.id, gif.width, gif.height, screenW, screenH);
            return true;
        }

        StaticTex st = STATIC_CACHE.get(entry.id());
        if (st != null) {
            drawCoverFitted(g, st.id(), st.width(), st.height(), screenW, screenH);
            return true;
        }

        // Kick off async background decode on daemon thread — zero main-thread stutter
        requestLoad(entry);
        // Sleek solid dark fallback strictly during the first few milliseconds of decode
        g.fill(0, 0, screenW, screenH, theme.canvas | 0xFF000000);
        return true;
    }

    private static void drawCoverFitted(GuiGraphicsExtractor g, Identifier texId, int texW, int texH, int screenW, int screenH) {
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
                0, 0,
                u0, v0,
                screenW, screenH,
                Math.max(1, Math.round(regW)), Math.max(1, Math.round(regH)),
                texW, texH,
                0xFFFFFFFF);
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
                    loadStaticAsync(entry.id(), bytes);
                }
            } catch (Throwable ignored) {
            } finally {
                LOADING.remove(entry.id());
            }
        });
    }

    private static void loadStaticAsync(String key, byte[] bytes) throws Exception {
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

        BufferedImage scaled = scaleImage(raw, tw, th);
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
                loadStaticAsync(key, bytes);
                return;
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(iis, false);
                int total = reader.getNumImages(true);
                if (total <= 0) return;

                // Determine logical canvas size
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

                    BufferedImage snapshot = null;
                    if ("restoreToPrevious".equals(disposal)) {
                        snapshot = copyImage(master);
                    }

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
            try { loadStaticAsync(key, bytes); } catch (Throwable ignored2) {}
        }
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
        g2.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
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
