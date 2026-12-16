export default function manifest() {
  return {
    name: "ConvertHive",
    short_name: "ConvertHive",
    description: "Document, image and PDF converter by Syntax Hive",
    start_url: "/app",
    scope: "/",
    display: "standalone",
    background_color: "#f2f2f7",
    theme_color: "#6d28d9",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
