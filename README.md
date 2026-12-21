# Minecraft 1.21.1 + NeoForge 21.1.x build workspace

This repository is the official NeoForge 1.21.1 ModDevGradle template
(`NeoForgeMDKs/MDK-1.21.1-ModDevGradle`) with a GitHub Actions workflow added.

## Versions (from `gradle.properties`)

- Minecraft: `1.21.1`
- NeoForge: `21.1.268` (21.1.x line)
- Java: 21 (Temurin, 21.0.13.1 on the runner)
- Gradle wrapper: 9.2.1
- ModDevGradle plugin: 2.0.151

## Build on GitHub Actions

The workflow `.github/workflows/build.yml` runs on `ubuntu-latest` for every
push and pull request, and can be started by hand (Actions -> NeoForge 1.21.1
build -> Run workflow).

The binary `gradle/wrapper/gradle-wrapper.jar` is not stored in this repo. The
workflow restores it with `gradle wrapper --gradle-version 9.2.1` when it is
missing. For a local build, either use Gradle 9.2.1 directly (`gradle build`)
or run that same wrapper command once.

Steps: checkout, Temurin Java 21, Gradle 9.2.1 with cache, run
`./gradlew build --no-daemon`, upload artifacts:

- `neoforge-1.21.1-build`: built mod jar `examplemod-1.0.0.jar` from
  `build/libs/` and `gradle-build.log`
- `neoforge-1.21.1-reports`: Gradle/NeoForm reports

The NeoForm step runs on `ubuntu-latest` (16 GB RAM for public repos).

## Browser (TeaVM) step

Not included. There is no port of NeoForge-patched Minecraft 1.21.1 to
TeaVM. The referenced projects are wiring examples only:

- `kingjoeishere/Eaglercraft-26.2-Workspace` - targets Minecraft 26.2, Java 25,
  TeaVM 0.13.1 with patched compiler jars, needs 10+ GB RAM and about 40 min
- `mrfrenchguy23445/Eag19` - targets Minecraft 1.19.4, Java 17, TeaVM
  0.12.1-EAGLER-R3 (Wasm GC), needs about 6 GB for the TeaVM step

Real blockers for the browser HTML are listed in `BROWSER_STEP_STATUS.md`.
No 26.2 or Fabric build is part of this repository.

## License

`TEMPLATE_LICENSE.txt` comes from the NeoForge MDK template.
