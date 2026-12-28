package com.aetherium.companion.platform.translator;

import com.aetherium.companion.core.translator.TranslationGlossary;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ServerTranslatorComponentTest {
    @Test
    void extractSegmentsDoesNotThrowNullPointerOnNestedComponents() {
        Component input = Component.literal("[1/3] Ragni King: ")
                .withStyle(Style.EMPTY.withBold(true))
                .append(Component.literal("Welcome to Wynncraft!"));

        List<ServerTranslatorService.Segment> segs = ServerTranslatorService.extractSegments(input);

        assertEquals(2, segs.size());
        assertEquals("[1/3] Ragni King: ", segs.get(0).text());
        assertEquals(true, segs.get(0).style().isBold());
        assertEquals("Welcome to Wynncraft!", segs.get(1).text());
    }

    @Test
    void stripVietnameseDiacriticsProducesPureAscii() {
        String raw = "Này, bạn ổn chứ? Chúng ta đã va phải thứ gì! ĐƯỜNG";
        String stripped = ServerTranslatorService.stripVietnameseDiacritics(raw);
        assertEquals("Nay, ban on chu? Chung ta da va phai thu gi! DUONG", stripped);
        assertFalse(ServerTranslatorService.hasNonAscii(stripped));
    }

    @Test
    void glossarySkipsPrivateUseAreaGlyphs() {
        assertTrue(TranslationGlossary.shouldSkip("\uE001 SHIFT tiếp", "vi"));
        assertFalse(TranslationGlossary.shouldSkip("Hey, Alann_26! Are you okay?", "vi"));
    }

    @Test
    void detectsOffsetCustomFonts() {
        Style defaultStyle = Style.EMPTY;
        Style hudDialogue = Style.EMPTY.withFont(
                new FontDescription.Resource(Identifier.fromNamespaceAndPath("minecraft", "hud/dialogue/default")));
        assertFalse(ServerTranslatorService.isCustomFont(defaultStyle));
        assertTrue(ServerTranslatorService.isCustomFont(hudDialogue));
        assertTrue(ServerTranslatorService.isOffsetCustomFont(hudDialogue));
    }
}
