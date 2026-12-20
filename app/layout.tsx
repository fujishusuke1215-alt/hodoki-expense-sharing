import type { Metadata } from "next";
import "./globals.css";
import "./home.css";
import "./book.css";
import "./import.css";
import "./export.css";

export const metadata: Metadata = {
  title: "Hodoki（ほどき）｜立て替えをみんなで記録できる割り勘アプリ",
  description:
    "旅行や食事で立て替えたお金をまとめて、誰が誰にいくら返すかを計算。参加した人だけで割ったり、負担の割合を変えたりできます。登録不要。",
  icons: { icon: "/favicon.svg" },
  referrer: "no-referrer",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>
        <a className="skip" href="#main">
          本文へ移動
        </a>
        {children}
      </body>
    </html>
  );
}
