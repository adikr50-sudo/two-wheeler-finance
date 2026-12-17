#!/usr/bin/env python3
"""Configure the generated Capacitor Android project for Play Store builds."""
from pathlib import Path
import os
import re
import sys

root = Path("android")
variables = root / "variables.gradle"
app_gradle = root / "app" / "build.gradle"

if not variables.exists() or not app_gradle.exists():
    sys.exit("Capacitor Android Gradle files were not generated as expected.")

text = variables.read_text()
for key in ("compileSdkVersion", "targetSdkVersion"):
    text, count = re.subn(rf"({key}\s*=\s*)\d+", rf"\g<1>36", text, count=1)
    if count != 1:
        sys.exit(f"Could not set {key}=36 in android/variables.gradle")
variables.write_text(text)

gradle = app_gradle.read_text()
run_number = os.environ.get("GITHUB_RUN_NUMBER", "1")
gradle, code_count = re.subn(r"versionCode\s*(?:=\s*)?\d+", f"versionCode {run_number}", gradle, count=1)
gradle, name_count = re.subn(r"versionName\s*(?:=\s*)?['\"][^'\"]+['\"]", f'versionName "1.0.{run_number}"', gradle, count=1)
if code_count != 1 or name_count != 1:
    sys.exit("Could not set monotonically increasing Android versionCode/versionName.")

if os.environ.get("ANDROID_RELEASE_SIGNING") == "true":
    if "signingConfigs" not in gradle:
        signing = """
    signingConfigs {
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("PLAY_STORE_KEYSTORE_PASSWORD")
            keyAlias System.getenv("PLAY_STORE_KEY_ALIAS")
            keyPassword System.getenv("PLAY_STORE_KEY_PASSWORD")
        }
    }
"""
        match = re.search(r"\bbuildTypes\s*\{", gradle)
        if not match:
            sys.exit("Could not find Android buildTypes block to configure release signing.")
        gradle = gradle[:match.start()] + signing + gradle[match.start():]
    build_types = re.search(r"\bbuildTypes\s*\{", gradle)
    if not build_types:
        sys.exit("Could not find Android buildTypes block.")
    release = re.search(r"\brelease\s*\{", gradle[build_types.end():])
    if not release:
        sys.exit("Could not find release build type.")
    insert_at = build_types.end() + release.end()
    gradle = gradle[:insert_at] + "\n            signingConfig signingConfigs.release" + gradle[insert_at:]

app_gradle.write_text(gradle)
print(f"Configured Android compile/target API 36 and versionCode {run_number}.")
print("Configured signed release bundle." if os.environ.get("ANDROID_RELEASE_SIGNING") == "true" else "Release bundle will be unsigned until upload-key secrets are configured.")
