'use strict';

const SiteBrowser = require('../site-browser.js');

const logger = newLogger('CabaPropBrowser');

//---------------

const URL_REGEX = /^https:\/\/cabaprop\.com\.ar\/propiedad\/([0-9a-f]+)(?:\/.*)?$/;

class CabaPropBrowser extends SiteBrowser {

    constructor() {
        super(URL_REGEX);
    }

    extractData(browserPage) {
        logger.info(`Extracting data...`);

        // The listing is rendered client side, wait until it is there (or until the "not found" page is shown).
        return browserPage.waitForFunction(() => {
            return document.title.startsWith("Propiedad no encontrada") ||
                (document.querySelector("main h1") && !document.querySelector("main .animate-pulse"));
        }, {timeout: 60 * 1000}).then(() => browserPage.evaluate(async () => {
            // Removed properties render a "not found" page instead of the listing.
            if (document.title.startsWith("Propiedad no encontrada")) {
                return {
                    EXPORT_VERSION: "5",
                    status: "UNLISTED",
                };
            }

            let cleanText = text => text.replace(/\s+/g, " ").trim();
            let wait = ms => new Promise(resolve => setTimeout(resolve, ms));
            let sectionByTitle = title => [...document.querySelectorAll("main section")]
                .find(section => cleanText(section.querySelector("h2")?.innerText || "") === title);

            let h1 = document.querySelector("main h1");
            let title = cleanText(h1.innerText);
            let address = cleanText(h1.nextElementSibling.innerText);
            let price = cleanText(document.querySelector("main p.text-3xl.text-primary").innerText);
            let operation = [...document.querySelectorAll("main span.rounded-full")].map(span => cleanText(span.innerText));

            // The main features (amb., dorm., m², etc.) are the grid right before the description section.
            let descriptionSection = sectionByTitle("Descripción");
            let mainFeatures = [...descriptionSection.previousElementSibling.querySelectorAll("span")]
                .map(span => cleanText(span.innerText))
                .filter(feature => !!feature);
            // textContent so that we get the full text even if it is visually clamped.
            let description = descriptionSection.querySelector("p").textContent
                .split(/(?:\n|\. )+/).map(l => l.trim()).filter(l => !!l);

            // "Ficha del inmueble" is an accordion of groups, which are only rendered once expanded.
            // Each group is either a list of "key: value" (dt/dd), a list of flags (li) or a plain note (p).
            let features = {};
            let fichaSection = sectionByTitle("Ficha del inmueble");
            if (fichaSection) {
                fichaSection.querySelector("button[aria-label='Desplegar todo']")?.click();
                await wait(1000);
                fichaSection.querySelectorAll("button[aria-expanded]").forEach(button => {
                    let group = {};
                    let container = button.parentNode;
                    container.querySelectorAll("dt").forEach(dt => {
                        group[cleanText(dt.innerText)] = cleanText(dt.nextElementSibling?.innerText || "") || true;
                    });
                    container.querySelectorAll("li, p").forEach(item => {
                        group[cleanText(item.innerText)] = true;
                    });
                    features[cleanText(button.innerText)] = group;
                });
            }

            // Only a few pictures are rendered in the page, the full gallery is rendered once opened.
            [...document.querySelectorAll("main button")]
                .find(button => button.innerText.includes("Ver todas las fotos"))
                ?.click();
            await wait(1000);
            let pictureUrls = [...new Set([...document.querySelectorAll("img")]
                .map(img => {
                    // Images are served through next's image optimizer, keep the original url.
                    let url = new URL(img.src);
                    return url.pathname === "/_next/image" ? url.searchParams.get("url") : img.src;
                })
                .filter(src => src && src.includes("/uploads/properties/")))];

            return {
                EXPORT_VERSION: "5",
                status: "LISTED",
                title: title,
                operation: operation,
                address: address,
                price: price,
                mainFeatures: mainFeatures,
                description: description,
                features: features,
                pictures: pictureUrls,
            };
        }));
    }
}


// ---------

module.exports = CabaPropBrowser;
