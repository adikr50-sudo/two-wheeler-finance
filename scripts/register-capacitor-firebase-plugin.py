#!/usr/bin/env python3
"""Fail the Android build unless Capacitor generated the Firebase plugin registry entry."""
import json
from pathlib import Path

registry = Path("android/app/src/main/assets/capacitor.plugins.json")
if not registry.is_file():
    raise SystemExit(f"Missing {registry}; run npx cap sync android before verification")

try:
    plugins = json.loads(registry.read_text())
except Exception as exc:
    raise SystemExit(f"Invalid Capacitor plugin registry JSON: {exc}")

matches = [
    item for item in plugins
    if item.get("pkg") == "@capacitor-firebase/authentication"
    or item.get("classpath") == "io.capawesome.capacitorjs.plugins.firebase.authentication.FirebaseAuthenticationPlugin"
]
if len(matches) != 1:
    raise SystemExit(
        "Firebase Authentication must appear exactly once in capacitor.plugins.json; "
        f"found {len(matches)}. Registry entries: {plugins!r}"
    )

entry = matches[0]
expected = "io.capawesome.capacitorjs.plugins.firebase.authentication.FirebaseAuthenticationPlugin"
if entry.get("classpath") != expected:
    raise SystemExit(
        "Firebase Authentication registry classpath mismatch: "
        f"expected {expected!r}, got {entry.get('classpath')!r}"
    )

print("Verified Capacitor native registry:")
print(json.dumps(entry, indent=2))
