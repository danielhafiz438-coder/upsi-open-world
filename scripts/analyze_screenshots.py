
import json, pathlib, statistics
from PIL import Image
root = pathlib.Path("C:/Users/danie/projects/UPSI-OPEN-WORLD/screenshots")
out = []
for p in sorted(root.glob("*.png")):
    im = Image.open(p).convert("RGB")
    im2 = im.resize((160, 100))
    px = list(im2.getdata())
    lum = [0.2126*r + 0.7152*g + 0.0722*b for r,g,b in px]
    mean = sum(lum)/len(lum)
    sd = statistics.pstdev(lum)
    dark = sum(1 for v in lum if v < 12)/len(lum)
    out.append({"file": p.name, "size": im.size, "mean_lum": round(mean,1), "sd": round(sd,1), "near_black": round(dark,3)})
print(json.dumps(out, indent=0))
