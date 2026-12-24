import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exiftool } from "exiftool-vendored";
import sharp from "sharp";
import { isRaw, processImage } from "./process-image.js";

// A 6000x4000 landscape JPEG with EXIF orientation 6 (shot in portrait).
const path = join(tmpdir(), "p4u-test.jpg");
await writeFile(
  path,
  await sharp({
    create: { width: 6000, height: 4000, channels: 3, background: "#7a9" },
  })
    .jpeg()
    .withMetadata({ orientation: 6 })
    .toBuffer(),
);

const out = await processImage(path, "DSC_0001.JPG", {
  watermark: "Lens & Light",
});
const p = await sharp(out.preview).metadata();
const t = await sharp(out.thumb).metadata();
console.log({
  original: `${out.width}x${out.height}`,
  preview: `${p.width}x${p.height} ${Math.round(out.preview.length / 1024)}KB`,
  thumb: `${t.width}x${t.height} ${Math.round(out.thumb.length / 1024)}KB`,
  rawDetect: [isRaw("A.CR3"), isRaw("b.nef"), isRaw("c.jpg")],
});
await writeFile(join(tmpdir(), "p4u-preview.jpg"), out.preview);
await exiftool.end();
