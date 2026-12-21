# Minecraft 1.21.1 + NeoForge 21.1.x build workspace

This folder is ready to push to GitHub. It is the official NeoForge 1.21.1
ModDevGradle template (`NeoForgeMDKs/MDK-1.21.1-ModDevGradle`) with a GitHub
Actions workflow added.

## Versions (from `gradle.properties`)

- Minecraft: `1.21.1`
- NeoForge: `21.1.268` (21.1.x line)
- Java: 21 (Temurin)
- Gradle wrapper: 9.2.1
- ModDevGradle plugin: 2.0.151

## Build on GitHub Actions

Push this folder to a **public** GitHub repository. The workflow
`.github/workflows/build.yml` starts on push and can also be started by hand
(Actions -> NeoForge 1.21.1 build -> Run workflow).

It runs on `ubuntu-latest`, sets up Temurin Java 21, runs
`./gradlew build --no-daemon`, and uploads:

- `neoforge-1.21.1-build` artifact: the built mod jar(s) from `build/libs/`
  and `gradle-build.log`
- `neoforge-1.21.1-reports` artifact: Gradle/NeoForm reports

The `ubuntu-latest` runner has 16 GB RAM for public repositories. The NeoForm
decompile step needs about 4 GB of heap, so it fits there. It did not fit in
the 4 GB sandbox where this workspace was prepared.

## Browser (TeaVM) step

Not included yet. There is no port of NeoForge-patched Minecraft 1.21.1 to
TeaVM. The referenced projects are wiring examples only:

- `kingjoeishere/Eaglercraft-26.2-Workspace` - targets Minecraft 26.2, Java 25,
  TeaVM 0.13.1 with patched compiler jars, needs 10+ GB RAM and about 40 min
- `mrfrenchguy23445/Eag19` - targets Minecraft 1.19.4, Java 17, TeaVM
  0.12.1-EAGLER-R3 (Wasm GC), needs about 6 GB for the TeaVM step

Real blockers for the browser HTML are listed in `BROWSER_STEP_STATUS.md`.
No 26.2 or Fabric build is part of this repository.

## License

`TEMPLATE_LICENSE.txt` comes from the NeoForge MDK template.
