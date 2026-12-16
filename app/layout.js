import "./globals.css";

export const metadata = {
  title: "ConvertHive — Free Document, Image & PDF Converter | Syntax Hive",
  description:
    "Convert Word, PDF, images, Excel, CSV and more online with ConvertHive by Syntax Hive. Fast, private, in-browser conversion — your files never leave your device for supported tools.",
  keywords: [
    "document converter",
    "word to pdf",
    "pdf to word",
    "image converter",
    "heic to jpg",
    "compress pdf",
    "merge pdf",
    "ConvertHive",
    "Syntax Hive",
  ],
  openGraph: {
    title: "ConvertHive — Document, Image & PDF Converter",
    description:
      "Upload a document or image and convert it to another format in seconds. By Syntax Hive.",
    type: "website",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#6d28d9",
};

metadata.appleWebApp = {
  capable: true,
  title: "ConvertHive",
  statusBarStyle: "default",
};
metadata.icons = {
  apple: "/apple-touch-icon.png",
  icon: "/icon-192.png",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
