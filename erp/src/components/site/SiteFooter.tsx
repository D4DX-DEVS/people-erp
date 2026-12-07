import { Link } from "react-router-dom";
import { Mail, MapPin, Phone, Twitter } from "lucide-react";
import { useConfig } from "@/contexts/ConfigContext";
import { cn } from "@/lib/utils";
import { resolveOfficeContact } from "@/config/orgContact";
import { BrandMark } from "@/components/site/BrandMark";
import {
  FacebookBrandIcon,
  InstagramBrandIcon,
  LinkedinBrandIcon,
  YoutubeBrandIcon,
} from "@/components/site/SocialBrandIcons";
import type { SiteSettings } from "@/hooks/useSiteData";
import d4dxMark from "@/assets/d4dx-mark.png";

interface SiteFooterProps {
  settings?: SiteSettings;
}

/** The shared link treatment for both navigation columns. */
const linkClass = "text-base leading-[1.5] text-white/85 xl:text-[17px] transition-colors hover:text-white";

/** Accent for the contact icons and the glow on the column dividers: the site's
 *  second brand colour (Website Settings → Colours), so it follows the franchise. */
const accentText = "text-[hsl(var(--brand-lime))]";

/** Thin vertical rule between footer columns, brightest in the middle. */
function ColumnDivider() {
  return (
    <div aria-hidden className="relative w-px shrink-0 self-stretch">
      <span className="absolute inset-0 bg-gradient-to-b from-transparent via-white/45 to-transparent" />
      <span className="absolute -inset-x-[3px] inset-y-[18%] bg-gradient-to-b from-transparent via-[hsl(var(--brand-lime)/0.6)] to-transparent blur-[5px]" />
    </div>
  );
}

export function SiteFooter({ settings }: SiteFooterProps) {
  const { org } = useConfig();
  const contact = settings?.contactDetails || {};
  // Last-resort office details for this deployment — see config/orgContact.ts
  // for why the org payload alone is not enough.
  const office = resolveOfficeContact(org.key);
  const social = settings?.socialMedia || {};
  const footer = settings?.footer || {};
  const year = new Date().getFullYear();

  const address = contact.address || org.address || office.address;
  const phone = contact.phone || org.phone;
  const email = contact.email || org.email;

  // org.copyrightText is built from the org's copyrightHolder (orgConfig.js /
  // the franchise record), which is the name that belongs on a copyright line —
  // displayName is the shorter label used in headers and menus, and the two are
  // deliberately not the same string.
  const copyright =
    footer.copyrightText ||
    org.copyrightText ||
    `© ${year} ${org.displayName || org.erpTitle}. All rights reserved.`;

  // Rendered on the desktop card and again on the mobile strip, at different
  // sizes, so the caller passes the mark's size and the link's colour. The
  // mark sits on a white tile: the logo's blue would vanish on the dark band.
  const poweredBy = (linkClassName: string, markClassName: string) => (
    <>
      Powered by:{" "}
      <a
        href="https://d4dx.co/"
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          "inline-flex items-center gap-1.5 align-middle font-semibold underline-offset-4 transition-colors hover:underline",
          linkClassName,
        )}
      >
        <span className={cn("flex shrink-0 items-center justify-center rounded-md bg-white", markClassName)}>
          <img src={d4dxMark} alt="" className="h-full w-full object-contain" />
        </span>
        D4DX Innovations LLP
      </a>
    </>
  );

  // Ordered to match the live foundation site, which leads with Facebook and
  // LinkedIn. Twitter is kept last rather than dropped: this list has always
  // been filtered by which handles the franchise actually filled in, and an
  // empty entry simply does not render.
  const socials = [
    { url: social.facebook, Icon: FacebookBrandIcon, label: "Facebook" },
    { url: social.linkedin, Icon: LinkedinBrandIcon, label: "LinkedIn" },
    { url: social.instagram, Icon: InstagramBrandIcon, label: "Instagram" },
    { url: social.youtube, Icon: YoutubeBrandIcon, label: "YouTube" },
    // Twitter has no solid brand mark in the source design, so it keeps the
    // stroked lucide glyph rather than borrow another network's logo.
    { url: social.twitter, Icon: Twitter, label: "Twitter" },
  ].filter((s) => s.url);

  const primaryLinks = [
    { label: "Home", href: "/" },
    { label: "About Us", href: "/p/about-us" },
    { label: "Projects", href: "/projects-hub" },
    { label: "Updates", href: "/news" },
  ];

  const legalLinks = [
    { label: "Privacy Policy", href: "/privacy-policy" },
    { label: "Terms and Conditions", href: "/terms-and-conditions" },
    { label: "Refund and Cancellation Policy", href: "/refund-and-cancellation-policy" },
  ];

  return (
    <>
      {/* The full footer is desktop only. Below `lg` the public site runs as an
          app shell — the bottom tab bar carries navigation and the drawer
          carries the contact details and social links, so a tall stacked footer
          under it would just be a third copy of the same menu (see
          MobileBottomNav / SiteHeader). Only the copyright and build credit
          survive at that width, in the strip at the end of this component.

          data-site-footer marks this as *the* site footer: BackToTop parks
          itself above it, and the page has other <footer> elements (a
          blockquote credit in the Zakat calculator, for one) that a bare tag
          selector would catch. The mobile strip below carries the same marker:
          BackToTop measures whichever of the two the current width renders, so
          it parks above the copyright line at every size. */}
      <footer data-site-footer className="hidden px-2.5 pb-2.5 font-site lg:block">
        {/* A floating card, rounded on all four corners, on a dark tint of the
            brand colour lit from the upper left (see .site-footer-card in
            index.css). The 1300px content cap only bites on wide desktop. */}
        <div className="site-footer-card relative isolate overflow-hidden rounded-[44px] text-white">
          {/* Decorative swooshes along the bottom corners. Stretched to the
              card's width, so the strokes opt out of scaling to stay hairline. */}
          <svg
            aria-hidden
            viewBox="0 0 1440 200"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[58%] w-full"
          >
            <path d="M0 92 C130 118 228 165 312 200 L0 200 Z" fill="white" fillOpacity="0.035" />
            <path
              d="M0 80 C140 104 240 160 330 200"
              fill="none"
              stroke="hsl(var(--brand-lime))"
              strokeOpacity="0.35"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
            <path d="M1440 26 C1300 58 1196 140 1050 200 L1440 200 Z" fill="hsl(var(--brand-lime))" fillOpacity="0.09" />
            <path
              d="M1440 50 C1318 78 1226 146 1110 200"
              fill="none"
              stroke="white"
              strokeOpacity="0.18"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <div className="mx-auto flex w-full max-w-[1300px] items-stretch px-8 pb-12 pt-14 xl:px-12">
            <div className="w-[22%] shrink-0 pr-6 xl:w-[24%]">
              <BrandMark variant="footer" className="h-[64px] w-auto object-contain" />
              {socials.length > 0 && (
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  {socials.map(({ url, Icon, label }) => (
                    <a
                      key={label}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={label}
                      className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] transition-colors hover:border-white/35 hover:bg-white/10"
                    >
                      <Icon className="h-[20px] w-[20px]" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <ColumnDivider />

            <div className="shrink-0 px-4 xl:px-10">
              <ul className="space-y-2 whitespace-nowrap">
                {primaryLinks.map((l) => (
                  <li key={l.label}>
                    <Link to={l.href} className={linkClass}>
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <ColumnDivider />

            <div className="shrink-0 px-4 xl:px-10">
              <ul className="space-y-2 whitespace-nowrap">
                {legalLinks.map((l) => (
                  <li key={l.label}>
                    <Link to={l.href} className={linkClass}>
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <ColumnDivider />

            {/* min-w-0 down the column, plus a break rule on the address: a
                place name like "Ponmuliparambu" and an email address are each
                wider than this track, and a grid/flex track sizes to its
                content by default, which pushed the footer past the viewport
                and put a horizontal scrollbar on every page. It has to be
                `anywhere` rather than `break-words` — only that shrinks an
                element's min-content width, which is what the track measures. */}
            <div className="min-w-0 flex-1 pl-5 xl:pl-10">
              <ul className="space-y-4 text-base leading-[1.5] text-white/85 xl:text-[17px]">
                {address && (
                  <li className="flex min-w-0 items-start gap-3.5">
                    <MapPin className={cn("mt-1 h-5 w-5 shrink-0", accentText)} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">{address}</span>
                  </li>
                )}
                {email && (
                  <li className="flex min-w-0 items-center gap-3.5">
                    <Mail className={cn("h-5 w-5 shrink-0", accentText)} />
                    <a
                      href={`mailto:${email}`}
                      className="min-w-0 transition-colors [overflow-wrap:anywhere] hover:text-white"
                    >
                      {email}
                    </a>
                  </li>
                )}
                {phone && (
                  <li className="flex items-center gap-3.5">
                    <Phone className={cn("h-5 w-5 shrink-0", accentText)} />
                    <a href={`tel:${phone}`} className="transition-colors hover:text-white">
                      {phone}
                    </a>
                  </li>
                )}
              </ul>
            </div>
          </div>

          {/* Full-width rule, fading out toward the card's rounded edges. */}
          <div aria-hidden className="h-px w-full bg-gradient-to-r from-white/[0.04] via-white/20 to-white/[0.04]" />

          {/* Copyright set against the build credit. */}
          <div className="mx-auto flex w-full max-w-[1300px] items-center justify-between gap-6 px-8 py-6 xl:px-12">
            <span className="text-[15px] text-white/80">{copyright}</span>
            <span className="shrink-0 text-sm text-white/70">
              {poweredBy("text-white hover:text-white", "h-6 w-6 p-[3px]")}
            </span>
          </div>
        </div>
      </footer>

      {/* Below `lg` the tall footer is gone, but the copyright line and the build
          credit still have to appear — so they get their own strip, which sits
          just above MobileBottomNav's spacer and so clears the fixed tab bar.
          Deliberately a quiet line on the page background rather than a second
          brand-coloured band: the legal links it used to carry live in the
          drawer, and the tab bar already sits right underneath it. */}
      <div
        data-site-footer
        className="site-footer-panel px-4 py-4 text-center text-[#B3B3B3] lg:hidden"
      >
        <p className="text-[11px] leading-relaxed [overflow-wrap:anywhere]">{copyright}</p>
        <p className="mt-1 text-[11px] leading-relaxed">
          {poweredBy("text-white hover:opacity-80", "h-4 w-4 p-[2px]")}
        </p>
      </div>
    </>
  );
}
