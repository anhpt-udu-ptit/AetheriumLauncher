package com.aetherium.companion.platform.translator;

import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.Style;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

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
}
