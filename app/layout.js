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

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
