import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Download, Globe, ShieldCheck, Smartphone } from "lucide-react";

import { Header, Qr, SITE, Showcase } from "@/components/showcase/chrome";
import { SendToPhone } from "@/components/showcase/client";
import { AppPromo } from "@/components/showcase/HomeShowcase";
import { ld } from "@/components/showcase/seo";
import { routeDetail } from "@/lib/showcase/data";
import { APP } from "@/lib/showcase/editorial";
import { routeTitle } from "@/lib/showcase/model";

import "../showcase.css";

const TITLE = "La app de Rumio: rutas de senderismo sin cobertura · Android";
const DESC =
  "Instala Rumio en Android: te guía por la ruta paso a paso, también sin cobertura, con avisos de agua y sombra para tus perros. Gratis y sin anuncios.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: "/app" },
  openGraph: { type: "website", locale: "es_ES", siteName: "Rumio", title: TITLE, description: DESC, url: "/app" },
};

export default async function AppPage(props: { searchParams: Promise<{ ruta?: string }> }) {
  const { ruta } = await props.searchParams;
  const id = Number(ruta);
  const route = Number.isInteger(id) && id > 0 ? await routeDetail(id) : null;
  const routeName = route ? routeTitle(route).title : null;
  const demo = await routeDetail(318);

  return (
    <Showcase header={<Header active="app" />}>
      <section className="sec">
        <div className="wrap appinst">
          {route && (
            <p className="crumb">
              <Link href={`/routes/${route.id}`}>
                <ArrowLeft className="i s" aria-hidden /> Volver a {routeName}
              </Link>
            </p>
          )}
          <div className="instcard" id="instalar">
            <div className="sh-h">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.png" alt="" width={52} height={52} />
              <div>
                <h1 className="instt">Instala Rumio</h1>
                <span>
                  Gratis · {APP.sizeMb} MB · versión {APP.version} · Android
                </span>
              </div>
            </div>
            <p className="sh-p">
              Rumio aún no está en Google Play, así que el archivo se descarga desde nuestra página de GitHub. Mejor con wifi.
            </p>
            <ol className="steps">
              <li>
                <span>1</span>
                <div>
                  <b>Descarga el archivo</b>
                  <em>
                    Chrome avisará de que «este tipo de archivo puede dañar el dispositivo». Es el aviso normal para cualquier app fuera de
                    Google Play: pulsa «Descargar igualmente».
                  </em>
                </div>
              </li>
              <li>
                <span>2</span>
                <div>
                  <b>Ábrelo y permite instalar desde Chrome</b>
                  <em>Solo la primera vez. Si Play Protect pregunta, elige «Instalar de todas formas».</em>
                </div>
              </li>
              <li>
                <span>3</span>
                <div>
                  <b>Abre Rumio</b>
                  <em>
                    {routeName ? (
                      <>
                        Luego vuelve a <Link href={`/routes/${route!.id}`}>{routeName}</Link> y pulsa «Abrir en la app».
                      </>
                    ) : (
                      "Busca tu ruta en la web y pulsa «Abrir en la app»: se abrirá directamente."
                    )}
                  </em>
                </div>
              </li>
            </ol>
            <div className="trustrow" id="seguridad">
              <span>
                <ShieldCheck className="i s" aria-hidden /> Sin anuncios ni rastreadores
              </span>
              <a href={APP.repoUrl} rel="noopener">
                <Globe className="i s" aria-hidden /> Código abierto
              </a>
            </div>
            <p className="sha">
              Versión {APP.version} ·{" "}
              <a href={APP.releaseUrl} rel="noopener">
                Notas de la versión y cómo comprobar el archivo
              </a>
            </p>
            <a className="btn btn-p btn-block only-m" href={APP.apkUrl}>
              <Download className="i s" aria-hidden /> Descargar Rumio ({APP.sizeMb} MB)
            </a>
            <div className="only-d instdesk">
              <Qr url={`${SITE}/app`} px={110} />
              <div>
                <b>Instálala desde el móvil</b>
                <p className="muted">Escanea el código con la cámara de tu Android o envíate el enlace.</p>
                <SendToPhone className="btn btn-p" title="La app de Rumio" url={`${SITE}/app`} label="Enviar el enlace a mi móvil" />
              </div>
            </div>
          </div>
          <div className="instcard" id="iphone">
            <h2 className="h3">
              <Smartphone className="i" aria-hidden /> ¿Tienes iPhone?
            </h2>
            <p className="sh-p">
              La app todavía no está para iPhone. Mientras tanto puedes descargar el GPX de cualquier ruta (con una cuenta gratis) y abrirlo
              en tu app de mapas favorita.
            </p>
            <Link className="btn btn-o" href="/rutas">
              Buscar rutas
            </Link>
          </div>
        </div>
      </section>
      <AppPromo map={demo?.thumbnail ?? null} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: ld({
            "@context": "https://schema.org",
            "@type": "MobileApplication",
            name: "Rumio",
            operatingSystem: "Android",
            applicationCategory: "TravelApplication",
            fileSize: `${APP.sizeMb}MB`,
            softwareVersion: APP.version,
            downloadUrl: APP.apkUrl,
            offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
          }),
        }}
      />
    </Showcase>
  );
}
