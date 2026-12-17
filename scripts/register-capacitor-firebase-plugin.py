#!/usr/bin/env python3
"""Register the Firebase Authentication plugin in the actual generated Capacitor MainActivity."""
from pathlib import Path
import re
root = Path("android/app/src/main/java")
files = list(root.rglob("MainActivity.java"))
if len(files) != 1:
    raise SystemExit(f"Expected exactly one generated MainActivity.java, found {len(files)}: {files}")
path = files[0]
source = path.read_text()
plugin_import = "import io.capawesome.capacitorjs.plugins.firebase.authentication.FirebaseAuthenticationPlugin;"
if plugin_import not in source:
    match = re.search(r"^package [^;]+;\\s*$", source, re.M)
    if not match:
        raise SystemExit(f"Could not find package declaration in {path}")
    source = source[:match.end()] + "\\n\\n" + plugin_import + source[match.end():]
if "registerPlugin(FirebaseAuthenticationPlugin.class);" not in source:
    marker = "super.onCreate(savedInstanceState);"
    if marker not in source:
        raise SystemExit(f"Could not find BridgeActivity onCreate call in {path}")
    source = source.replace(marker, "registerPlugin(FirebaseAuthenticationPlugin.class);\\n        " + marker, 1)
path.write_text(source)
check = path.read_text()
if plugin_import not in check or "registerPlugin(FirebaseAuthenticationPlugin.class);" not in check:
    raise SystemExit("Firebase plugin registration verification failed")
print(f"Firebase Authentication registered in actual Android entry point: {path}")
