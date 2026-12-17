#!/usr/bin/env python3
from pathlib import Path
import re

root = Path("android/app/src/main/java")
files = list(root.rglob("MainActivity.java"))
if len(files) != 1:
    raise SystemExit(f"Expected one generated MainActivity.java, found {len(files)}: {files}")
path = files[0]
source = path.read_text()
package_match = re.search(r"(?m)^package[ \\t]+[^;]+;", source)
if not package_match:
    raise SystemExit(f"No Java package declaration in {path}: {source[:500]!r}")
plugin_import = "import io.capawesome.capacitorjs.plugins.firebase.authentication.FirebaseAuthenticationPlugin;"
if plugin_import not in source:
    source = source[:package_match.end()] + "\\n\\n" + plugin_import + source[package_match.end():]
if "registerPlugin(FirebaseAuthenticationPlugin.class);" not in source:
    method = """
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(FirebaseAuthenticationPlugin.class);
        super.onCreate(savedInstanceState);
    }
"""
    class_match = re.search(r"public class MainActivity extends BridgeActivity[ \\t\\r\\n]*\\{", source)
    if not class_match:
        raise SystemExit(f"Unexpected Capacitor MainActivity template in {path}: {source[:1000]!r}")
    source = source[:class_match.end()] + method + source[class_match.end():]
path.write_text(source)
verify = path.read_text()
if plugin_import not in verify or "registerPlugin(FirebaseAuthenticationPlugin.class);" not in verify:
    raise SystemExit("Firebase plugin registration verification failed")
print(f"Registered FirebaseAuthenticationPlugin in {path}")
