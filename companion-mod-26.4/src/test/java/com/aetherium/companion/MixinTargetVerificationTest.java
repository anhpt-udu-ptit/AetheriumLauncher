package com.aetherium.companion;

import org.junit.jupiter.api.Test;
import org.objectweb.asm.ClassReader;
import org.objectweb.asm.Opcodes;
import org.objectweb.asm.Type;
import org.objectweb.asm.tree.AnnotationNode;
import org.objectweb.asm.tree.ClassNode;
import org.objectweb.asm.tree.FieldNode;
import org.objectweb.asm.tree.MethodNode;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertTrue;

class MixinTargetVerificationTest {
    private static final String MIXIN_CONFIG = "aetherium_companion.mixins.json";
    private static final String MIXIN_ANN = "Lorg/spongepowered/asm/mixin/Mixin;";
    private static final String PSEUDO_ANN = "Lorg/spongepowered/asm/mixin/Pseudo;";
    private static final String SHADOW_ANN = "Lorg/spongepowered/asm/mixin/Shadow;";
    private static final String INJECT_ANN = "Lorg/spongepowered/asm/mixin/injection/Inject;";
    private static final String MODIFY_ARG_ANN = "Lorg/spongepowered/asm/mixin/injection/ModifyArg;";
    private static final String REDIRECT_ANN = "Lorg/spongepowered/asm/mixin/injection/Redirect;";
    private static final String MODIFY_VAR_ANN = "Lorg/spongepowered/asm/mixin/injection/ModifyVariable;";
    private static final String LOCAL_ANN = "Lcom/llamalad7/mixinextras/sugar/Local;";
    private static final String CALLBACK_INFO = "Lorg/spongepowered/asm/mixin/injection/callback/CallbackInfo;";
    private static final String CALLBACK_INFO_RET = "Lorg/spongepowered/asm/mixin/injection/callback/CallbackInfoReturnable;";

    @Test
    void allDeclaredMixinsMatchTargetBytecode() throws IOException {
        ClassLoader cl = Thread.currentThread().getContextClassLoader();
        String json = readResourceText(cl, MIXIN_CONFIG);
        String pkg = extractJsonString(json, "package");
        List<String> mixinClasses = new ArrayList<>();
        mixinClasses.addAll(extractJsonArray(json, "mixins"));
        mixinClasses.addAll(extractJsonArray(json, "client"));

        assertTrue(!mixinClasses.isEmpty(), "Expected at least one mixin in " + MIXIN_CONFIG);

        List<String> errors = new ArrayList<>();
        List<String> skipped = new ArrayList<>();
        int verifiedMixins = 0;

        for (String rel : mixinClasses) {
            String fullName = pkg + "." + rel;
            ClassNode mixin = readClassNode(cl, fullName.replace('.', '/'));
            if (mixin == null) {
                errors.add(fullName + ": mixin class bytecode not found on test classpath");
                continue;
            }
            if (hasAnnotation(mixin.invisibleAnnotations, PSEUDO_ANN)) {
                skipped.add(fullName + " (@Pseudo)");
                continue;
            }
            AnnotationNode mixinAnn = findAnnotation(mixin.invisibleAnnotations, MIXIN_ANN);
            if (mixinAnn == null) {
                errors.add(fullName + ": missing @Mixin annotation");
                continue;
            }

            List<String> targets = extractMixinTargets(mixinAnn);
            if (targets.isEmpty()) {
                errors.add(fullName + ": @Mixin has no value/targets");
                continue;
            }

            for (String targetInternal : targets) {
                List<ClassNode> hierarchy = loadHierarchy(cl, targetInternal);
                if (hierarchy.isEmpty()) {
                    skipped.add(fullName + " -> " + targetInternal.replace('/', '.') + " (target not on classpath)");
                    continue;
                }
                verifiedMixins++;
                verifyShadows(mixin, targetInternal, hierarchy, errors);
                verifyInjectors(mixin, targetInternal, hierarchy, errors);
            }
        }

        if (!skipped.isEmpty()) {
            System.out.println("[MixinTargetVerification] Skipped: " + String.join(", ", skipped));
        }
        System.out.println("[MixinTargetVerification] Verified " + verifiedMixins + " mixin target(s) in " + MIXIN_CONFIG);
        assertTrue(verifiedMixins > 0, "Expected at least one verified mixin target");
        assertTrue(errors.isEmpty(), "Mixin bytecode verification failed:\n - " + String.join("\n - ", errors));
    }

    private void verifyShadows(ClassNode mixin, String targetInternal, List<ClassNode> hierarchy, List<String> errors) {
        if (mixin.fields != null) {
            for (FieldNode f : mixin.fields) {
                if (!hasAnnotation(f.visibleAnnotations, SHADOW_ANN) && !hasAnnotation(f.invisibleAnnotations, SHADOW_ANN)) {
                    continue;
                }
                String name = stripShadowPrefix(f);
                boolean found = false;
                for (ClassNode c : hierarchy) {
                    if (c.fields != null) {
                        for (FieldNode tf : c.fields) {
                            if (tf.name.equals(name) && tf.desc.equals(f.desc)) {
                                found = true;
                                break;
                            }
                        }
                    }
                    if (found) break;
                }
                if (!found) {
                    errors.add(mixin.name.replace('/', '.') + ": @Shadow field '" + name + " " + f.desc
                            + "' not found on " + targetInternal.replace('/', '.'));
                }
            }
        }

        if (mixin.methods != null) {
            for (MethodNode m : mixin.methods) {
                if (!hasAnnotation(m.visibleAnnotations, SHADOW_ANN) && !hasAnnotation(m.invisibleAnnotations, SHADOW_ANN)) {
                    continue;
                }
                String name = stripShadowPrefix(m);
                String paramPrefix = m.desc.substring(0, m.desc.indexOf(')') + 1);
                boolean found = false;
                for (ClassNode c : hierarchy) {
                    if (c.methods != null) {
                        for (MethodNode tm : c.methods) {
                            if (tm.name.equals(name) && tm.desc.startsWith(paramPrefix)) {
                                found = true;
                                break;
                            }
                        }
                    }
                    if (found) break;
                }
                if (!found) {
                    errors.add(mixin.name.replace('/', '.') + ": @Shadow method '" + name + m.desc
                            + "' not found on " + targetInternal.replace('/', '.'));
                }
            }
        }
    }

    private void verifyInjectors(ClassNode mixin, String targetInternal, List<ClassNode> hierarchy, List<String> errors) {
        if (mixin.methods == null) return;
        for (MethodNode m : mixin.methods) {
            AnnotationNode inject = findAnnotation(m.visibleAnnotations, INJECT_ANN);
            if (inject == null) inject = findAnnotation(m.invisibleAnnotations, INJECT_ANN);
            if (inject != null) {
                int req = getIntValue(inject, "require", -1);
                if (req == 0) continue;
                List<String> methodSpecs = getStringListValue(inject, "method");
                for (String spec : methodSpecs) {
                    verifyInjectTarget(mixin, m, targetInternal, hierarchy, spec, errors);
                }
            }

            for (String annDesc : List.of(MODIFY_ARG_ANN, REDIRECT_ANN, MODIFY_VAR_ANN)) {
                AnnotationNode ann = findAnnotation(m.visibleAnnotations, annDesc);
                if (ann == null) ann = findAnnotation(m.invisibleAnnotations, annDesc);
                if (ann == null) continue;
                int req = getIntValue(ann, "require", -1);
                if (req == 0) continue;
                for (String spec : getStringListValue(ann, "method")) {
                    if (findMatchingMethods(hierarchy, spec).isEmpty()) {
                        errors.add(mixin.name.replace('/', '.') + "." + m.name + ": target method '" + spec
                                + "' not found on " + targetInternal.replace('/', '.'));
                    }
                }
            }
        }
    }

    private void verifyInjectTarget(
            ClassNode mixin,
            MethodNode handler,
            String targetInternal,
            List<ClassNode> hierarchy,
            String spec,
            List<String> errors
    ) {
        List<MethodNode> candidates = findMatchingMethods(hierarchy, spec);
        if (candidates.isEmpty()) {
            errors.add(mixin.name.replace('/', '.') + "." + handler.name + ": @Inject target method '" + spec
                    + "' not found on " + targetInternal.replace('/', '.'));
            return;
        }

        Type[] handlerArgs = Type.getArgumentTypes(handler.desc);
        List<Type> expectedPrefix = new ArrayList<>();
        boolean sawCallback = false;
        for (int i = 0; i < handlerArgs.length; i++) {
            String desc = handlerArgs[i].getDescriptor();
            if (desc.equals(CALLBACK_INFO) || desc.equals(CALLBACK_INFO_RET)) {
                sawCallback = true;
                break;
            }
            if (hasParamAnnotation(handler, i, LOCAL_ANN)) {
                continue;
            }
            expectedPrefix.add(handlerArgs[i]);
        }
        // Mixin allows @Inject handlers to omit all target params when only CallbackInfo is needed
        if (!sawCallback || expectedPrefix.isEmpty()) {
            return;
        }

        boolean matched = false;
        for (MethodNode candidate : candidates) {
            Type[] targetArgs = Type.getArgumentTypes(candidate.desc);
            if (targetArgs.length == expectedPrefix.size()) {
                boolean allEq = true;
                for (int i = 0; i < targetArgs.length; i++) {
                    if (!targetArgs[i].equals(expectedPrefix.get(i))) {
                        allEq = false;
                        break;
                    }
                }
                if (allEq) {
                    matched = true;
                    break;
                }
            }
        }

        if (!matched) {
            StringBuilder foundDescs = new StringBuilder();
            for (MethodNode c : candidates) {
                if (foundDescs.length() > 0) foundDescs.append(", ");
                foundDescs.append(c.name).append(c.desc);
            }
            errors.add(mixin.name.replace('/', '.') + "." + handler.name + handler.desc
                    + ": @Inject parameter mismatch for '" + spec + "' on " + targetInternal.replace('/', '.')
                    + " (candidates: " + foundDescs + ")");
        }
    }

    private List<MethodNode> findMatchingMethods(List<ClassNode> hierarchy, String spec) {
        String name = spec;
        String descFilter = null;
        int paren = spec.indexOf('(');
        if (paren >= 0) {
            name = spec.substring(0, paren);
            descFilter = spec.substring(paren);
        }
        List<MethodNode> out = new ArrayList<>();
        for (ClassNode c : hierarchy) {
            if (c.methods == null) continue;
            for (MethodNode m : c.methods) {
                if (m.name.equals(name) && (descFilter == null || m.desc.equals(descFilter))) {
                    out.add(m);
                }
            }
            // Prefer exact declaring class when matches are found
            if (!out.isEmpty()) break;
        }
        return out;
    }

    private List<ClassNode> loadHierarchy(ClassLoader cl, String internalName) {
        List<ClassNode> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        Deque<String> queue = new ArrayDeque<>();
        queue.add(internalName);
        while (!queue.isEmpty()) {
            String cur = queue.poll();
            if (cur == null || !seen.add(cur)) continue;
            ClassNode node = readClassNode(cl, cur);
            if (node == null) continue;
            result.add(node);
            if (node.superName != null && !node.superName.equals("java/lang/Object")) {
                queue.add(node.superName);
            }
            if (node.interfaces != null) {
                queue.addAll(node.interfaces);
            }
        }
        return result;
    }

    private ClassNode readClassNode(ClassLoader cl, String internalName) {
        try (InputStream is = cl.getResourceAsStream(internalName + ".class")) {
            if (is == null) return null;
            ClassReader cr = new ClassReader(is);
            ClassNode cn = new ClassNode(Opcodes.ASM9);
            cr.accept(cn, ClassReader.SKIP_CODE | ClassReader.SKIP_DEBUG | ClassReader.SKIP_FRAMES);
            return cn;
        } catch (IOException e) {
            return null;
        }
    }

    private List<String> extractMixinTargets(AnnotationNode mixinAnn) {
        List<String> out = new ArrayList<>();
        if (mixinAnn.values == null) return out;
        for (int i = 0; i < mixinAnn.values.size(); i += 2) {
            String k = (String) mixinAnn.values.get(i);
            Object v = mixinAnn.values.get(i + 1);
            if ("value".equals(k) && v instanceof List<?> list) {
                for (Object item : list) {
                    if (item instanceof Type t) out.add(t.getInternalName());
                }
            } else if ("targets".equals(k) && v instanceof List<?> list) {
                for (Object item : list) {
                    if (item instanceof String s) out.add(s.replace('.', '/'));
                }
            }
        }
        return out;
    }

    private String stripShadowPrefix(FieldNode f) {
        AnnotationNode ann = findAnnotation(f.visibleAnnotations, SHADOW_ANN);
        if (ann == null) ann = findAnnotation(f.invisibleAnnotations, SHADOW_ANN);
        String prefix = getStringValue(ann, "prefix", "shadow$");
        return f.name.startsWith(prefix) ? f.name.substring(prefix.length()) : f.name;
    }

    private String stripShadowPrefix(MethodNode m) {
        AnnotationNode ann = findAnnotation(m.visibleAnnotations, SHADOW_ANN);
        if (ann == null) ann = findAnnotation(m.invisibleAnnotations, SHADOW_ANN);
        String prefix = getStringValue(ann, "prefix", "shadow$");
        return m.name.startsWith(prefix) ? m.name.substring(prefix.length()) : m.name;
    }

    private boolean hasParamAnnotation(MethodNode m, int paramIndex, String desc) {
        if (m.invisibleParameterAnnotations != null
                && paramIndex < m.invisibleParameterAnnotations.length
                && hasAnnotation(m.invisibleParameterAnnotations[paramIndex], desc)) {
            return true;
        }
        return m.visibleParameterAnnotations != null
                && paramIndex < m.visibleParameterAnnotations.length
                && hasAnnotation(m.visibleParameterAnnotations[paramIndex], desc);
    }

    private boolean hasAnnotation(List<AnnotationNode> list, String desc) {
        return findAnnotation(list, desc) != null;
    }

    private AnnotationNode findAnnotation(List<AnnotationNode> list, String desc) {
        if (list == null) return null;
        for (AnnotationNode a : list) {
            if (desc.equals(a.desc)) return a;
        }
        return null;
    }

    private int getIntValue(AnnotationNode ann, String key, int def) {
        if (ann == null || ann.values == null) return def;
        for (int i = 0; i < ann.values.size(); i += 2) {
            if (key.equals(ann.values.get(i)) && ann.values.get(i + 1) instanceof Integer iv) {
                return iv;
            }
        }
        return def;
    }

    private String getStringValue(AnnotationNode ann, String key, String def) {
        if (ann == null || ann.values == null) return def;
        for (int i = 0; i < ann.values.size(); i += 2) {
            if (key.equals(ann.values.get(i)) && ann.values.get(i + 1) instanceof String s) {
                return s;
            }
        }
        return def;
    }

    private List<String> getStringListValue(AnnotationNode ann, String key) {
        if (ann == null || ann.values == null) return Collections.emptyList();
        for (int i = 0; i < ann.values.size(); i += 2) {
            if (key.equals(ann.values.get(i))) {
                Object v = ann.values.get(i + 1);
                if (v instanceof String s) return List.of(s);
                if (v instanceof List<?> list) {
                    List<String> out = new ArrayList<>();
                    for (Object o : list) {
                        if (o instanceof String s) out.add(s);
                    }
                    return out;
                }
            }
        }
        return Collections.emptyList();
    }

    private String readResourceText(ClassLoader cl, String path) throws IOException {
        try (InputStream is = cl.getResourceAsStream(path)) {
            if (is == null) throw new IOException("Resource not found: " + path);
            return new String(is.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private String extractJsonString(String json, String key) {
        Matcher m = Pattern.compile("\"" + Pattern.quote(key) + "\"\\s*:\\s*\"([^\"]+)\"").matcher(json);
        return m.find() ? m.group(1) : "";
    }

    private List<String> extractJsonArray(String json, String key) {
        Matcher m = Pattern.compile("\"" + Pattern.quote(key) + "\"\\s*:\\s*\\[(.*?)\\]", Pattern.DOTALL).matcher(json);
        if (!m.find()) return Collections.emptyList();
        List<String> out = new ArrayList<>();
        Matcher item = Pattern.compile("\"([^\"]+)\"").matcher(m.group(1));
        while (item.find()) out.add(item.group(1));
        return out;
    }
}
