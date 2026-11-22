import localFont from "next/font/local";

// Self-hosted (latin subset, from Google Fonts) so builds don't download
// fonts: `next/font/google` fails the build whenever the build server can't
// reach fonts.googleapis.com.

export const geist = localFont({
  src: "../fonts/geist-100-900.woff2",
  variable: "--font-geist",
  weight: "100 900",
});

export const geistMono = localFont({
  src: "../fonts/geist-mono-100-900.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const spaceGrotesk = localFont({
  src: "../fonts/space-grotesk-300-700.woff2",
  variable: "--font-space-grotesk",
  weight: "300 700",
});

export const inter = localFont({
  src: "../fonts/inter-100-900.woff2",
  variable: "--font-inter",
  weight: "100 900",
});

export const poppins = localFont({
  src: [
    { path: "../fonts/poppins-400.woff2", weight: "400", style: "normal" },
    { path: "../fonts/poppins-500.woff2", weight: "500", style: "normal" },
    { path: "../fonts/poppins-600.woff2", weight: "600", style: "normal" },
    { path: "../fonts/poppins-700.woff2", weight: "700", style: "normal" },
    { path: "../fonts/poppins-800.woff2", weight: "800", style: "normal" },
    { path: "../fonts/poppins-900.woff2", weight: "900", style: "normal" },
  ],
  variable: "--font-sans",
});

export const playfairDisplay = localFont({
  src: "../fonts/playfair-display-400-900.woff2",
  variable: "--font-playfair-display",
  weight: "400 900",
});
