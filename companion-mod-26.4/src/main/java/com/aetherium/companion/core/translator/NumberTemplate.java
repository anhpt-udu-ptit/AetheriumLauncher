package com.aetherium.companion.core.translator;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Strips dynamic numbers out of server text so lines like "Buy price: 1,204 coins"
 * and "Buy price: 1,310 coins" share a single cached translation template.
 * Negative lookbehind (?<!§) prevents matching Minecraft formatting codes (§6, §2, ...).
 */
public record NumberTemplate(String template, List<String> numbers) {
    private static final Pattern NUMBER = Pattern.compile("(?<!§)\\d(?:[\\d.,:]*\\d)?");
    private static final Pattern SLOT = Pattern.compile("⟦N(\\d{1,3})⟧");

    public static NumberTemplate of(String input) {
        if (input == null || input.isEmpty()) {
            return new NumberTemplate("", List.of());
        }
        List<String> nums = new ArrayList<>();
        Matcher m = NUMBER.matcher(input);
        StringBuilder sb = new StringBuilder(input.length() + 12);
        while (m.find()) {
            String token = "⟦N" + nums.size() + "⟧";
            nums.add(m.group());
            m.appendReplacement(sb, Matcher.quoteReplacement(token));
        }
        m.appendTail(sb);
        return new NumberTemplate(sb.toString(), nums);
    }

    public String restore(String translatedTemplate) {
        if (translatedTemplate == null || numbers.isEmpty()) {
            return translatedTemplate;
        }
        Matcher m = SLOT.matcher(translatedTemplate);
        StringBuilder sb = new StringBuilder(translatedTemplate.length() + 16);
        while (m.find()) {
            int idx;
            try {
                idx = Integer.parseInt(m.group(1));
            } catch (NumberFormatException ignored) {
                idx = -1;
            }
            if (idx >= 0 && idx < numbers.size()) {
                m.appendReplacement(sb, Matcher.quoteReplacement(numbers.get(idx)));
            }
        }
        m.appendTail(sb);
        return sb.toString();
    }
}
