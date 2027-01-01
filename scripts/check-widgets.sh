#!/usr/bin/env bash
# Draws the home-screen widgets with Android's own code, on this machine: no phone, no emulator.
# Robolectric runs the framework's RemoteViews, LayoutInflater and resources from the android-all
# jars (the same kind scripts/build-apk.sh compiles against), so test/java/WidgetInflateTest.java
# can inflate each look's layout the way a home screen does, apply what Widgets.java sets, and read
# the result back. Run it after changing anything under android/res that a widget uses, or
# Widgets.java: a view a widget may not hold, a method that can't be set by name or a missing
# resource only fail when the widget is drawn, which is here or on a phone.
#
# It also runs the Bluetooth side of live heart rate (HeartRate.java) the same way, against
# Robolectric's stand-in for the radio (test/java/HeartRateTest.java), on API 34.
#
#   bash scripts/check-widgets.sh            on Android 14 (the jar build-apk.sh already has)
#   bash scripts/check-widgets.sh 26 31 34   also Android 8 and 12 (two more jars, about 260 MB)
#
# Not part of npm test or CI: it needs Maven (to fetch Robolectric, about 60 MB, once) besides what
# build-apk.sh needs (javac, aapt, curl, unzip, sha1sum). Downloads go to the same cache as
# build-apk.sh's (CACHE_DIR, default ~/.cache/gradient-health), each checked against a pinned hash;
# what it builds goes to build/widget-check.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ROBOLECTRIC="4.13" # knows Android up to 14 (API 34)
MAVEN="https://repo.maven.apache.org/maven2"
GOOGLE="https://dl.google.com/dl/android/maven2"
PACKAGE="com.shadowsdistant.gradienthealth"

die() { echo "check-widgets: error: $*" >&2; exit 1; }
step() { echo "==> $*"; }

# The framework jar for an API level, and its SHA-1 (26 and 31 as first downloaded from Maven
# Central, Dec 2026; 34 is build-apk.sh's).
jar_version() { case "$1" in 26) echo "8.0.0_r4-robolectric-r1" ;; 31) echo "12-robolectric-7732740" ;; 34) echo "14-robolectric-10818077" ;; *) return 1 ;; esac; }
jar_sha1() { case "$1" in 26) echo "30f97bebb50be3a1af9e12cb999360e1cdd2aaa5" ;; 31) echo "d2e8ce02cc8ccca70da057f63def414ea3110f27" ;; 34) echo "94b1490a891e9be559aa35c87cd8a0c163f32d83" ;; esac; }

SDKS=("$@")
(( ${#SDKS[@]} )) || SDKS=(34)
for sdk in "${SDKS[@]}"; do jar_version "$sdk" >/dev/null || die "no framework jar for API $sdk here (26, 31 or 34)"; done

for tool in javac java aapt mvn curl unzip sha1sum sha256sum; do
  command -v "$tool" >/dev/null 2>&1 || die "missing tool: $tool"
done

CACHE_DIR="${CACHE_DIR:-$HOME/.cache/gradient-health}"
REPO="$CACHE_DIR/m2" # Maven's, and where Robolectric looks for a framework jar
WORK="$ROOT/build/widget-check"
rm -rf "$WORK"
mkdir -p "$WORK/app" "$WORK/test" "$WORK/assets" "$WORK/conf/com/android/tools" "$REPO"

fetch() { # url file algorithm hash
  local url="$1" file="$2" sum="$3" want="$4"
  if [[ -f "$file" && "$("$sum" "$file" | cut -d' ' -f1)" == "$want" ]]; then return 0; fi
  step "Downloading $(basename "$file")"
  mkdir -p "$(dirname "$file")"
  curl -fL --retry 3 --retry-delay 10 --connect-timeout 30 -o "$file.part" "$url"
  [[ "$("$sum" "$file.part" | cut -d' ' -f1)" == "$want" ]] || { rm -f "$file.part"; die "hash mismatch for $url (expected $want)"; }
  mv "$file.part" "$file"
}

# ---------------------------------------------------------------- the framework jars
for sdk in "${SDKS[@]}"; do
  v="$(jar_version "$sdk")"
  jar="$CACHE_DIR/android-all-$v.jar"
  fetch "$MAVEN/org/robolectric/android-all/$v/android-all-$v.jar" "$jar" sha1sum "$(jar_sha1 "$sdk")"
  mkdir -p "$REPO/org/robolectric/android-all/$v"
  ln -sf "$jar" "$REPO/org/robolectric/android-all/$v/android-all-$v.jar"
done
# Compiled against API 34, as the app is.
COMPILE_JAR="$CACHE_DIR/android-all-$(jar_version 34).jar"
fetch "$MAVEN/org/robolectric/android-all/$(jar_version 34)/android-all-$(jar_version 34).jar" "$COMPILE_JAR" sha1sum "$(jar_sha1 34)"

# ---------------------------------------------------------------- Robolectric
step "Resolving Robolectric $ROBOLECTRIC"
cat > "$WORK/pom.xml" <<EOF
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>gradient-health</groupId>
  <artifactId>widget-check</artifactId>
  <version>1</version>
  <dependencies>
    <dependency>
      <groupId>org.robolectric</groupId>
      <artifactId>robolectric</artifactId>
      <version>$ROBOLECTRIC</version>
      <exclusions>
        <!-- Android libraries (.aar), which Maven can't put on a class path: fetched below. -->
        <exclusion><groupId>androidx.test</groupId><artifactId>monitor</artifactId></exclusion>
        <exclusion><groupId>androidx.test.espresso</groupId><artifactId>espresso-idling-resource</artifactId></exclusion>
      </exclusions>
    </dependency>
    <dependency><groupId>junit</groupId><artifactId>junit</artifactId><version>4.13.2</version></dependency>
  </dependencies>
</project>
EOF
(cd "$WORK" && mvn -q -B -Dmaven.repo.local="$REPO" dependency:build-classpath -Dmdep.outputFile=classpath.txt >/dev/null) \
  || die "Maven couldn't resolve Robolectric (see above; it needs repo.maven.apache.org)"
CP="$(cat "$WORK/classpath.txt")"
# The two Android libraries Robolectric loads at start, from Google's Maven repository.
for lib in "androidx/test/monitor/1.7.1/monitor-1.7.1:b31e7d7a3564f9d5504c86bed9bfb8fee429feb3d1b81ffd1f2c149948c51d19" \
           "androidx/tracing/tracing/1.1.0/tracing-1.1.0:5b78e2c618fc10b3d14decc01df76158f15954ad746aacf0607766721da081f6"; do
  path="${lib%%:*}"; name="$(basename "$path")"
  fetch "$GOOGLE/$path.aar" "$CACHE_DIR/$name.aar" sha256sum "${lib##*:}"
  mkdir -p "$WORK/aar/$name"
  unzip -qo "$CACHE_DIR/$name.aar" classes.jar -d "$WORK/aar/$name"
  CP="$CP:$WORK/aar/$name/classes.jar"
done

# ---------------------------------------------------------------- the app's classes and resources
step "Compiling the app and its resources"
mapfile -t SOURCES < <(find "$ROOT/android/src" -name '*.java' | sort)
javac --release 8 -Xlint:-options -proc:none -encoding UTF-8 -nowarn -cp "$COMPILE_JAR" -d "$WORK/app" "${SOURCES[@]}" 2>&1 | grep -v '^Note: ' || true
[[ -f "$WORK/app/${PACKAGE//.//}/Widgets.class" ]] || die "the app's sources didn't compile"
# (Robolectric $ROBOLECTRIC knows no target newer than 34; the resources are the same.)
sed 's/android:targetSdkVersion="[0-9]*"/android:targetSdkVersion="34"/' "$ROOT/android/AndroidManifest.xml" > "$WORK/AndroidManifest.xml"
aapt package -f -M "$WORK/AndroidManifest.xml" -S "$ROOT/android/res" -A "$WORK/assets" -I "$COMPILE_JAR" \
  --min-sdk-version 26 --target-sdk-version 34 --version-code 1 --version-name check -F "$WORK/resources.ap_"
cat > "$WORK/conf/com/android/tools/test_config.properties" <<EOF
android_merged_manifest=$WORK/AndroidManifest.xml
android_merged_assets=$WORK/assets
android_resource_apk=$WORK/resources.ap_
android_custom_package=$PACKAGE
EOF
javac -Xlint:-options -proc:none -encoding UTF-8 -nowarn -cp "$CP:$COMPILE_JAR:$WORK/app" -d "$WORK/test" "$ROOT/test/java/WidgetInflateTest.java" 2>&1 | grep -v '^Note: ' || true
[[ -f "$WORK/test/${PACKAGE//.//}/WidgetInflateTest.class" ]] || die "test/java/WidgetInflateTest.java didn't compile"
javac -Xlint:-options -proc:none -encoding UTF-8 -nowarn -cp "$CP:$COMPILE_JAR:$WORK/app" -d "$WORK/test" "$ROOT/test/java/HeartRateTest.java" 2>&1 | grep -v '^Note: ' || true
[[ -f "$WORK/test/${PACKAGE//.//}/HeartRateTest.class" ]] || die "test/java/HeartRateTest.java didn't compile"

# ---------------------------------------------------------------- run
LIST="$(IFS=,; echo "${SDKS[*]}")"
step "Drawing the widgets on Android API $LIST"
# The framework jars are the plain ones build-apk.sh uses, which Robolectric prepares as it loads
# them (its ready-made ones are another download each). The stubs go last on the class path: JUnit
# needs android.* names to load the test before Robolectric takes over.
java -Dmaven.repo.local="$REPO" -Drobolectric.usePreinstrumentedJars=false -Drobolectric.enabledSdks="$LIST" \
  -cp "$CP:$WORK/app:$WORK/test:$WORK/conf:$COMPILE_JAR" org.junit.runner.JUnitCore "$PACKAGE.WidgetInflateTest" \
  || die "the widgets didn't draw as expected (see above)"
step "The widgets draw on Android API $LIST"

step "Running live heart rate's Bluetooth side on Android API 34"
V34="$(jar_version 34)"
mkdir -p "$REPO/org/robolectric/android-all/$V34"
ln -sf "$COMPILE_JAR" "$REPO/org/robolectric/android-all/$V34/android-all-$V34.jar"
java -Dmaven.repo.local="$REPO" -Drobolectric.usePreinstrumentedJars=false -Drobolectric.enabledSdks=34 \
  -cp "$CP:$WORK/app:$WORK/test:$WORK/conf:$COMPILE_JAR" org.junit.runner.JUnitCore "$PACKAGE.HeartRateTest" \
  || die "live heart rate's Bluetooth side didn't do as expected (see above)"
step "Live heart rate's Bluetooth side works on Android API 34"
