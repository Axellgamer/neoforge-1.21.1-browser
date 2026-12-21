# Browser (TeaVM) step status

Status: **not built**. Nothing in this repo produces a browser HTML yet.

## What works

- NeoForge 21.1.268 (Minecraft 1.21.1) workspace, built with Java 21 and Gradle.
  Workflow: `.github/workflows/build.yml`.
- The workflow passes on GitHub Actions (`ubuntu-latest`, 16 GB RAM) and
  uploads `examplemod-1.0.0.jar` in the `neoforge-1.21.1-build` artifact.
  ModDevGradle uses NeoForm prebuilt artifacts, so no local decompile is needed.

## What blocks the browser HTML

1. No existing TeaVM port of Minecraft 1.21.1 with NeoForge patches exists.
   - Eaglercraft 26.2 Workspace targets Minecraft 26.2 (Java 25, TeaVM 0.13.1
     with patched compiler jars). It is not 1.21.1.
   - Eag19 targets Minecraft 1.19.4 (Java 17, TeaVM 0.12.1-EAGLER-R3, Wasm GC).
     It is not 1.21.1.
2. TeaVM does not run Java bytecode in the browser. The game code must be
   compiled ahead of time to WebAssembly. Every desktop-only dependency must be
   swapped for a browser stub: LWJGL (OpenGL, GLFW, OpenAL, STB, FreeType),
   Java networking, file system, and native libraries.
3. NeoForge patches must be applied to the 1.21.1 bytecode at build time, before
   TeaVM compiles it. NeoForge also adds loader code, event buses, mixin-style
   class transforms and mod discovery. None of that has a browser port.
4. Rendering: Minecraft 1.21.1 uses newer OpenGL code paths than 1.19.4. The
   TeaVM layer must provide a WebGL2 backing for LWJGL OpenGL calls (as Eagler
   does for its own version).
5. Build resources: the TeaVM link step needs 6-10 GB RAM and a patched TeaVM
   compiler. The GitHub `ubuntu-latest` runner (16 GB) can host it, but the
   port source must exist first.

## Wiring references (read-only, not copied here)

From `mrfrenchguy23445/Eag19`:

- `target_teavm_wasm_gc/build.gradle.kts`: TeaVM plugin
  `org.teavm` 0.12.1-EAGLER-R3, Wasm GC output, `processMemory = 6144`,
  source sets include `src/wasm-gc-teavm/java`, `src/platform-shim/java`,
  `jdk-shims` project; excludes desktop libs (lwjgl, log4j, jna, oshi).
- `build.gradle.kts`: Java 17 toolchain, shared `platform-api` sources.

From `kingjoeishere/Eaglercraft-26.2-Workspace`:

- `target_teavm_wasm_gc/build.gradle.kts`: TeaVM 0.13.1 with patched
  `teavm-core`/`teavm-jso-impl` jars in `wasm-toolchain/teavm-eagler-patch/`,
  excludes for lwjgl/log4j/jna/oshi/netty natives, LWJGL 3.4.1 API jars on the
  compile classpath for the platform stubs, `platform-teavm` and `teavm-compat`
  modules hold the browser implementations.
- `game/` holds the patched Minecraft Java sources; `platform/` the shared
  platform API; `wasm-toolchain/` the link and HTML packaging scripts.

## Next step for the browser build

Build a port layer that provides: (a) the patched Minecraft 1.21.1 + NeoForge
classes as Java sources for TeaVM, (b) `platform-teavm` browser stubs for
LWJGL/WebGL2, input, sound, storage and network, (c) a TeaVM Wasm GC build
gradle module, and (d) an HTML packager. This is a multi-week port, not a
workflow edit.
