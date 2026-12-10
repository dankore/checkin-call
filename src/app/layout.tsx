import type { Metadata, Viewport } from "next";
import { EB_Garamond, Onest } from "next/font/google";
import { MarkDefs } from "@/components/Logo";
import { UMAMI_BEFORE_SEND, UMAMI_SRC, UMAMI_WEBSITE_ID } from "@/lib/analytics";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

const onest = Onest({ variable: "--font-onest", subsets: ["latin", "latin-ext"], weight: ["400", "500", "600"] });
const garamond = EB_Garamond({
  variable: "--font-garamond",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
});

export const metadata: Metadata = {
  title: "CheckIn Call: a phone call that checks on the people you love",
  description:
    "Choose who to call, when, and what to ask. They answer on any phone, no app. You hear how they are a minute after they hang up, and right away when something is off.",
  applicationName: "CheckIn Call",
  appleWebApp: { capable: true, title: "CheckIn", statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f3f4f3" },
    { media: "(prefers-color-scheme: dark)", color: "#141211" },
  ],
};

const MODE_SCRIPT = `try{var m=localStorage.getItem("mode");if(m!=="day"&&m!=="night")m=matchMedia("(prefers-color-scheme: dark)").matches?"night":"day";document.documentElement.dataset.mode=m}catch(e){}if(/[?&]amplifygen3_(code|resume)=/.test(location.search))document.documentElement.dataset.authReturn="";`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${onest.variable} ${garamond.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MODE_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: UMAMI_BEFORE_SEND }} />
        <script
          defer
          src={UMAMI_SRC}
          data-website-id={UMAMI_WEBSITE_ID}
          data-domains="checkin.dankore.com"
          data-before-send="umamiBeforeSend"
        />
      </head>
      <body className="flex min-h-full flex-col font-sans">
        <MarkDefs />
        {children}
        <PwaRegister />
      </body>
    </html>
  );
}
