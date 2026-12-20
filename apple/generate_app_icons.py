#!/usr/bin/env python3
"""Copy the existing BIAPP brand image into Xcode's required icon sizes."""

from pathlib import Path
import json
import subprocess


root = Path(__file__).resolve().parent
source = root / "BICobranza/Resources/Assets.xcassets/BrandIcon.imageset/BrandIcon.png"
destination = root / "BICobranza/Resources/Assets.xcassets/AppIcon.appiconset"
destination.mkdir(parents=True, exist_ok=True)

sizes = {
    "iphone": [(20, 2), (20, 3), (29, 2), (29, 3), (40, 2), (40, 3), (60, 2), (60, 3)],
    "ipad": [(20, 1), (20, 2), (29, 1), (29, 2), (40, 1), (40, 2), (76, 1), (76, 2), (83.5, 2)],
    "mac": [(16, 1), (16, 2), (32, 1), (32, 2), (128, 1), (128, 2), (256, 1), (256, 2), (512, 1), (512, 2)],
}

images = []
generated = set()
for idiom, combinations in sizes.items():
    for size, scale in combinations:
        pixels = int(size * scale)
        filename = f"icon-{pixels}.png"
        if pixels not in generated:
            subprocess.run(["sips", "-z", str(pixels), str(pixels), str(source), "--out", str(destination / filename)],
                           check=True, stdout=subprocess.DEVNULL)
            generated.add(pixels)
        images.append({"filename": filename, "idiom": idiom, "scale": f"{scale}x", "size": f"{size:g}x{size:g}"})

images.append({"filename": "icon-1024.png", "idiom": "ios-marketing", "scale": "1x", "size": "1024x1024"})
(destination / "Contents.json").write_text(json.dumps({"images": images, "info": {"author": "xcode", "version": 1}}, indent=2) + "\n")
print(f"Generated {len(generated)} icon files in {destination}")
