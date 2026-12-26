package com.aetherium.companion.platform.compat;

import net.minecraft.client.gui.screens.Screen;
import net.minecraft.resources.Identifier;

import java.util.List;

/**
 * SPI for external mod HUD & GUI adapters. Allows adding first-class integration
 * for any Fabric mod without hard compile dependencies.
 */
public interface ExternalHudAdapter {
    String modId();
    String displayName();
    String category();
    boolean isLoaded();
    boolean hasNativeHudEditor();
    boolean openNativeHudEditor(Screen parent);
    boolean openConfig(Screen parent);
    List<Identifier> getInterceptedHudLayers();
}
