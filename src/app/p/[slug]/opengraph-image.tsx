import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { siteConfig } from "@/config/site";
import { getProfileInitials } from "@/lib/photographer-presentation";
import {
  formatDisplayName,
  formatInr,
  formatShareLocation,
  getLowestStartingPrice,
  getResizedImageUrl,
} from "@/lib/photographer-share";
import { getPublicPhotographerBySlug } from "@/server/services/photographer";

export const runtime = "nodejs";
export const alt = "Photographer profile on Photographers4U";
export const size = { width: 1200, height: 630 };
export const contentType = "image/jpeg";
export const revalidate = 3600;

const IMAGE_FETCH_TIMEOUT_MS = 4000;

// Satori only decodes PNG/JPEG reliably, so fetch each image ourselves,
// check what came back, and inline it. Anything that fails is skipped.
async function loadImageAsDataUrl(url: string) {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(IMAGE_FETCH_TIMEOUT_MS),
    });
    const type = response.headers.get("content-type") ?? "";

    if (!response.ok || !/image\/(jpeg|png)/.test(type)) {
      return null;
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    return `data:${type.split(";")[0]};base64,${buffer.toString("base64")}`;
  } catch {
    return null;
  }
}

// WhatsApp drops og:images that are too heavy (~300KB). Photo collages
// are large as PNG, so re-encode as JPEG.
async function toJpegResponse(image: ImageResponse) {
  const png = Buffer.from(await image.arrayBuffer());

  try {
    const { default: sharp } = await import("sharp");
    const jpeg = await sharp(png)
      .jpeg({ quality: 78, mozjpeg: true })
      .toBuffer();

    return new Response(new Uint8Array(jpeg), {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    });
  } catch {
    return new Response(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=3600, s-maxage=86400",
      },
    });
  }
}

async function loadLogo() {
  const logo = await readFile(join(process.cwd(), "public", "logo-192.png"));
  return `data:image/png;base64,${logo.toString("base64")}`;
}

function BrandFallback({ logoSrc }: { logoSrc: string }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 28,
        background: "linear-gradient(135deg, #4f46e5 0%, #1e1b4b 100%)",
        color: "white",
        fontSize: 64,
        fontWeight: 700,
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: ImageResponse requires plain <img> */}
      <img src={logoSrc} width={96} height={96} alt="" />
      {siteConfig.name}
    </div>
  );
}

export default async function PhotographerOpengraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const logoSrc = await loadLogo();

  let photographer: Awaited<ReturnType<typeof getPublicPhotographerBySlug>>;
  try {
    photographer = await getPublicPhotographerBySlug(slug);
  } catch {
    return toJpegResponse(
      new ImageResponse(<BrandFallback logoSrc={logoSrc} />, size),
    );
  }

  const name = formatDisplayName(photographer.name);
  const location = formatShareLocation(photographer);
  const specialities = photographer.specialities
    .slice(0, 3)
    .map((speciality) => speciality.name);
  const lowestPrice = getLowestStartingPrice(photographer.specialities);
  const years = Number.parseInt(photographer.experienceYears ?? "", 10);

  const orderedUploads = [...photographer.uploads].sort((a, b) => {
    if (a.pinnedAt && !b.pinnedAt) return -1;
    if (!a.pinnedAt && b.pinnedAt) return 1;
    return a.displayOrder - b.displayOrder;
  });

  const [avatarSrc, ...photoSrcs] = await Promise.all([
    photographer.avatar
      ? loadImageAsDataUrl(
          getResizedImageUrl(photographer.avatar, { width: 240, height: 240 }),
        )
      : Promise.resolve(null),
    ...orderedUploads
      .slice(0, 4)
      .map((upload, index) =>
        loadImageAsDataUrl(
          getResizedImageUrl(
            upload.imageUrl,
            index === 0
              ? { width: 540, height: 630 }
              : { width: 270, height: 315 },
          ),
        ),
      ),
  ]);
  const photos = photoSrcs.filter((src): src is string => Boolean(src));
  const [mainPhoto, ...sidePhotos] = photos;
  const stackedPhotos = sidePhotos.slice(0, 2);

  const image = new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "linear-gradient(135deg, #4f46e5 0%, #1e1b4b 100%)",
        fontFamily: "sans-serif",
        color: "white",
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: mainPhoto ? 640 : 1200,
          padding: "56px 56px 48px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {avatarSrc ? (
            // biome-ignore lint/performance/noImgElement: ImageResponse requires plain <img>
            <img
              src={avatarSrc}
              width={132}
              height={132}
              alt=""
              style={{
                borderRadius: 999,
                border: "5px solid rgba(255,255,255,0.9)",
                objectFit: "cover",
              }}
            />
          ) : (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: 132,
                height: 132,
                borderRadius: 999,
                background: "rgba(255,255,255,0.15)",
                fontSize: 52,
                fontWeight: 700,
              }}
            >
              {getProfileInitials(name)}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div
              style={{
                fontSize: name.length > 22 ? 48 : 60,
                fontWeight: 700,
                lineHeight: 1.1,
                letterSpacing: -1,
              }}
            >
              {name}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 28,
                color: "rgba(255,255,255,0.85)",
              }}
            >
              {location ? `Photographer in ${location}` : "Photographer"}
              {Number.isFinite(years) && years > 0 ? ` · ${years}+ yrs` : ""}
            </div>
          </div>

          {specialities.length > 0 ? (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {specialities.map((speciality) => (
                <div
                  key={speciality}
                  style={{
                    display: "flex",
                    padding: "8px 18px",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.14)",
                    border: "1px solid rgba(255,255,255,0.25)",
                    fontSize: 22,
                  }}
                >
                  {speciality}
                </div>
              ))}
            </div>
          ) : null}

          {lowestPrice ? (
            <div style={{ display: "flex", fontSize: 28, fontWeight: 600 }}>
              Starting from {formatInr(lowestPrice)}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontSize: 24,
            color: "rgba(255,255,255,0.9)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 44,
              height: 44,
              borderRadius: 10,
              background: "white",
            }}
          >
            {/* biome-ignore lint/performance/noImgElement: ImageResponse requires plain <img> */}
            <img src={logoSrc} width={32} height={32} alt="" />
          </div>
          photographers4u.com
        </div>
      </div>

      {mainPhoto ? (
        <div style={{ display: "flex", flex: 1, gap: 6 }}>
          {/* biome-ignore lint/performance/noImgElement: ImageResponse requires plain <img> */}
          <img
            src={mainPhoto}
            alt=""
            width={stackedPhotos.length > 0 ? 354 : 560}
            height={630}
            style={{ objectFit: "cover" }}
          />
          {stackedPhotos.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {stackedPhotos.map((src) => (
                // biome-ignore lint/performance/noImgElement: ImageResponse requires plain <img>
                <img
                  key={src.slice(-32)}
                  src={src}
                  alt=""
                  width={200}
                  height={stackedPhotos.length > 1 ? 312 : 630}
                  style={{ objectFit: "cover" }}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>,
    size,
  );

  return toJpegResponse(image);
}
