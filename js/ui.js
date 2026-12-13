// =================================================================
// UI & RENDERING
// =================================================================

function showMessage(title, message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  
  // 🚀 DER ULTIMATIVE BUGHUNT FIX: Befreiung aus dem CSS-Stacking-Context!
  // Wir reißen den Container aus seiner aktuellen HTML-Ebene und kleben ihn 
  // ganz ans Ende des <body>. So entkommt er JEDEM Backdrop-Blur garantiert.
  if (container.parentNode !== document.body) {
      document.body.appendChild(container);
  }
  
  // Z-Index zur Sicherheit auf Maximum
  container.style.zIndex = "999999";
  
  const toast = document.createElement("div");
  let typeClass = "toast-info";
  if (type === "success") typeClass = "toast-success";
  if (type === "error") typeClass = "toast-error";
  if (type === "easter-egg") typeClass = "toast-easteregg";
  
  toast.className = `toast ${typeClass} pointer-events-auto`;
  toast.innerHTML = `<strong class="block">${title}</strong> ${message}`;
  
  container.appendChild(toast);
  
  setTimeout(() => {
    toast.remove();
  }, 5000);
}

// MODALS
// MODALS
function openInfoModal() {
  const modal = document.getElementById("info-modal");
  modal.style.zIndex = '250'; // 🚀 BUGHUNT FIX: Hebt das Info-Modal sicher über das Logbuch (z-200)!
  modal.classList.remove("hidden");
  modal.classList.add("flex");
}
function closeInfoModal() {
  document.getElementById("info-modal").classList.add("hidden");
  document.getElementById("info-modal").classList.remove("flex");
  document.getElementById("info-modal-title").textContent = getTranslation("modal.loadingTitle") || "Loading...";
  document.getElementById("info-modal-content").innerHTML = `<p>${getTranslation("modal.loadingBody") || "Loading details..."}</p>`;
}

function openPremiumModal(featureKey = null) {
  const modal = document.getElementById("premium-modal");
  const imgContainer = document.getElementById("premium-modal-image-container");
  const imgElement = document.getElementById("premium-modal-image");
  const titleElement = document.getElementById("modal-title");
  
  // Titel & Bild Logik (bleibt gleich)
  let titleText = getTranslation("premium.title") || "Unlock Full Potential 🚀";
  if (featureKey && premiumFeatureImages[featureKey]) {
    imgElement.src = premiumFeatureImages[featureKey];
    imgContainer.classList.remove("hidden");
    if (featureKey === "globe") titleText = getTranslation("premium.titleGlobe");
    if (featureKey === "print") titleText = getTranslation("premium.titlePrint");
  } else {
    imgContainer.classList.add("hidden");
  }
  if (titleElement) titleElement.textContent = titleText;

  // --- 🛡️ NEU: DOPPEL-ABO SCHUTZ ---
  
  const isNative = typeof isNativeApp === 'function' ? isNativeApp() : (typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform());
  const restoreContainer = document.getElementById("restore-container");
  const footerContainer = document.getElementById("buy-pro-btn")?.closest("div.flex-col"); // Buttons
  const planSwitcher = document.getElementById("plan-monthly-btn")?.closest(".px-4.pt-5.pb-2"); // Toggle
  const nativeHint = document.getElementById("premium-native-hint"); // Hinweis-Text Container

  // Default-Zustand: Alles anzeigen
  if (footerContainer) footerContainer.classList.remove("hidden");
  if (planSwitcher) planSwitcher.classList.remove("hidden");
  if (restoreContainer) restoreContainer.classList.add("hidden"); // Standardmäßig versteckt
  if (nativeHint) nativeHint.classList.add("hidden");

  // Status aus Supabase prüfen (liegt global in 'user' Objekt in app.js vor, oder wir holen es neu)
  // Wir nutzen hier eine globale Annahme, dass 'user' existiert. Besser: wir prüfen currentUserSubscription
  
  let subscriptionSource = "unknown";
  // Wir greifen auf das User-Objekt zu (Trick: Wir holen es aus dem LocalStorage oder app.js Scope)
  // Da wir in ui.js sind, nehmen wir an, dass wir Zugriff auf das User-Objekt haben oder es uns holen müssen.
  // Einfacher: Wir schauen auf die Metadaten, wenn sie global verfügbar wären.
  // Für jetzt nehmen wir an, app.js hat 'currentUserSubscriptionSource' global gesetzt (das müssen wir noch tun!)
  
  // HINWEIS: Du musst in app.js eine globale Variable 'currentUserSubscriptionSource' einführen!
  
  if (currentUserSubscription === "pro" && typeof currentUserSubscriptionSource !== 'undefined') {
      
      // FALL 1: User hat Stripe Abo, ist aber in der App
      if (currentUserSubscriptionSource === 'stripe' && isNative) {
          // ALLES VERSTECKEN!
          if (footerContainer) footerContainer.classList.add("hidden");
          if (planSwitcher) planSwitcher.classList.add("hidden");
          
          // HINWEIS ANZEIGEN
          if (!nativeHint) {
               // Element erstellen falls nicht da (wie vorheriger Code)
          }
          if (nativeHint) {
              nativeHint.classList.remove("hidden");
              nativeHint.innerHTML = `
                <p class="text-red-500 font-bold">${getTranslation("premium.stripeConflictTitle") || "Du hast bereits ein aktives Web-Abo (Stripe)."}</p>
                <p>${getTranslation("premium.stripeConflictDesc") || "Bitte verwalte dein Abo auf aviosphere.com."}</p>
              `;
          }
          return; // Modal fertig, Abbruch
      }
      
      // FALL 2: User hat Google Abo, ist aber im Web
      if (currentUserSubscriptionSource === 'google_play' && !isNative) {
           // ALLES VERSTECKEN
          if (footerContainer) footerContainer.classList.add("hidden");
          if (planSwitcher) planSwitcher.classList.add("hidden");
          
          if (nativeHint) {
              nativeHint.classList.remove("hidden");
              nativeHint.innerHTML = nativeHint.innerHTML = `
                <p class="text-indigo-600 font-bold">${getTranslation("premium.googlePlayConflictTitle") || "Du hast ein aktives App-Abo (Google Play)."}</p>
                <p>${getTranslation("premium.googlePlayConflictDesc") || "Bitte verwalte dein Abo in der Android App."}</p>
              `;
          }
          return;
      }
  }

  // --- NORMALE LOGIK (Restore Button Logik) ---
  if (restoreContainer) {
      if (isNative) {
          restoreContainer.classList.remove("hidden");
      } else {
          restoreContainer.classList.add("hidden");
      }
  }

  modal.classList.remove("hidden");
  switchPlan("yearly");
}
function closePremiumModal() {
  document.getElementById("premium-modal").classList.add("hidden");

  // 🚀 BUGHUNT FIX: UI sofort updaten, falls der Kauf erfolgreich war!
  if (typeof currentUserSubscription !== 'undefined' && currentUserSubscription === "pro") {
      
      // 1. Scanner-Lock auf der Startseite absichern
      const scannerLock = document.getElementById("scanner-lock");
      if (scannerLock) scannerLock.classList.add("hidden");
      
      // 2. Das Logbuch sofort neu zeichnen, um die nervigen 🔒 zu entfernen
      const logbookContainer = document.getElementById("analytics-logbook-container");
      if (logbookContainer && !logbookContainer.classList.contains("hidden")) {
          let currentView = "aircraftType"; // Standard-Fall
          
          if (document.getElementById("logbook-view-airline")?.classList.contains("active")) {
              currentView = "airline";
          } else if (document.getElementById("logbook-view-airport")?.classList.contains("active")) {
              currentView = "airport";
          } else if (document.getElementById("logbook-view-registration")?.classList.contains("active")) {
              currentView = "registration";
          } else if (document.getElementById("logbook-view-country")?.classList.contains("active")) {
              currentView = "country";
          }
          
          // Zeichnet die Liste mit den echten Info-Buttons statt der Schlösser neu!
          if (typeof renderLogbookView === 'function') {
              renderLogbookView(currentView);
          }
      }
  }
}

async function showAirportDetails(iataCode, silentCache = false) {
  const contentContainer = document.getElementById("info-modal-content");

  // Sicherstellen, dass der Cache existiert
  if (!window.airportData) window.airportData = {};
  const cachedAirport = window.airportData[iataCode];

  // =========================================================
  // 1. SOFORTIGES RENDERN AUS DEM CACHE (für maximale Speed)
  // =========================================================
  if (cachedAirport && cachedAirport.country_code) {
      if (!silentCache) {
          openInfoModal();
          document.getElementById("info-modal-title").textContent = (getTranslation("modalDetails.airportTitle") || "Airport {key}").replace("{key}", iataCode);
          
          let content = `
              <p><strong>${getTranslation("modalDetails.airportName") || "Name:"}</strong> ${cachedAirport.name || "N/A"}</p>
              <p><strong>${getTranslation("modalDetails.airportLocation") || "Ort:"}</strong> ${cachedAirport.city || "N/A"}, ${cachedAirport.country_code || "N/A"}</p>
              <p><strong>${getTranslation("modalDetails.airportCoords") || "Koordinaten:"}</strong> Lat: ${cachedAirport.lat || "N/A"}, Lng: ${cachedAirport.lon || "N/A"}</p>
          `;

          const searchName = cachedAirport.name || iataCode;
          const searchQuery = encodeURIComponent(`${searchName} Airport official website`);
          content += `<p class="mt-2 text-xs text-on-surface/60 italic"><a href="https://www.google.com/search?q=${searchQuery}" target="_blank" class="text-indigo-500 hover:underline">🔍 Auf Google nach Webseite suchen</a></p>`;
          
          if (iataCode.length === 4) {
              content += `<hr class="my-2 dark:border-gray-600"><p class="text-xs italic">${getTranslation("logbook.icaoInfoNote") || "Dies ist ein ICAO Code."}</p>`;
          }

          contentContainer.innerHTML = content;
      }
      return; // Da wir die Daten haben, brechen wir hier ab!
  } else {
      // =========================================================
      // 2. LADEBILDSCHIRM (Wenn wir den Flughafen noch gar nicht kennen)
      // =========================================================
      if (!silentCache) {
          openInfoModal();
          document.getElementById("info-modal-title").textContent = (getTranslation("modalDetails.airportTitle") || "Airport {key}").replace("{key}", iataCode);
          contentContainer.innerHTML = `<p>${getTranslation("modalDetails.loading") || "Lade..."}</p>`;
      }
  }

  // =========================================================
  // 3. ABRUF ÜBER NEUE KIWI-API (Bye Bye GoFlightLabs)
  // =========================================================
  try {
      // 🚀 NEU: Wir nutzen unsere neue, lokale Funktion, die auf Kiwi.com zugreift!
      const results = await window.fetchExternalAirport(iataCode);

      if (results && results.length > 0) {
          const airport = results[0];

          // Speichern & Cache aktualisieren
          if (typeof cacheAndSaveAirport === 'function') {
              await cacheAndSaveAirport({
                  code: iataCode,
                  name: airport.name,
                  lat: airport.lat,
                  lon: airport.lon,
                  city: airport.city,
                  country_code: airport.country_code,
                  website: null // Wird nicht mehr benötigt, das smarte Google-Fallback regelt das
              });
          }

          if (!silentCache) {
              const updatedCache = window.airportData[iataCode];
              let newContent = `
                  <p><strong>${getTranslation("modalDetails.airportName") || "Name:"}</strong> ${updatedCache.name || "N/A"}</p>
                  <p><strong>${getTranslation("modalDetails.airportLocation") || "Ort:"}</strong> ${updatedCache.city || "N/A"}, ${updatedCache.country_code || "N/A"}</p>
                  <p><strong>${getTranslation("modalDetails.airportCoords") || "Koordinaten:"}</strong> Lat: ${updatedCache.lat || "N/A"}, Lng: ${updatedCache.lon || "N/A"}</p>
              `;
              
              const searchName = updatedCache.name || iataCode;
              const searchQuery = encodeURIComponent(`${searchName} Airport official website`);
              newContent += `<p class="mt-2 text-xs text-on-surface/60 italic"><a href="https://www.google.com/search?q=${searchQuery}" target="_blank" class="text-indigo-500 hover:underline">🔍 Auf Google nach Webseite suchen</a></p>`;
              
              document.getElementById("info-modal-content").innerHTML = newContent;
          }
      } else if (!silentCache && !cachedAirport) {
          document.getElementById("info-modal-content").innerHTML = `<p>${getTranslation("modalDetails.airportNoDetails") || "Keine Details gefunden."}</p>`;
      }
  } catch (error) {
      console.error("Fehler beim Abrufen der Flughafen-Details:", error);
      if (!silentCache) {
         document.getElementById("info-modal-content").innerHTML = `<p>${getTranslation("modalDetails.airportError") || "Fehler beim Laden."}</p>`;
      }
  }
}

async function showAirlineDetails(airlineName, logoUrl) {
    openInfoModal();
    document.getElementById("info-modal-title").textContent = (getTranslation("modalDetails.airlineTitle") || "Details für {key}").replace("{key}", airlineName);
    const contentContainer = document.getElementById("info-modal-content");
    
    const cleanName = airlineName.trim();
    const searchQuery = encodeURIComponent(`${cleanName} airline`);
    
    // 🚀 FIX: Wir nutzen das übergebene Logo oder lassen es leer, falls keins existiert.
    const imgHtml = logoUrl ? `<img src="${logoUrl}" alt="${cleanName} Logo" class="h-20 md:h-24 object-contain bg-surface-container-lowest dark:bg-slate-800 rounded-xl p-2 shadow-md mx-auto mb-6" onerror="this.style.display='none'">` : '';

    // Wir bauen ein sauberes, schnelles Info-Fenster mit Wikipedia-Link!
    contentContainer.innerHTML = `
        <div class="text-center py-6">
            ${imgHtml}
            <p class="text-2xl font-black text-on-surface dark:text-white mb-2">${cleanName}</p>
            <p class="text-sm font-medium text-on-surface/60 dark:text-slate-400 mb-8">Detaillierte Flotten-Daten sind im Offline-Modus nicht verfügbar.</p>
            
            <a href="https://de.wikipedia.org/w/index.php?search=${searchQuery}" target="_blank" class="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-primary hover:bg-primary/90 text-white rounded-full text-sm font-bold transition shadow-md w-full sm:w-auto">
                📚 Auf Wikipedia suchen
            </a>
        </div>
    `;
}

async function showAircraftDetails(modelCode) {
    openInfoModal();
    document.getElementById("info-modal-title").textContent = getTranslation("logbook.detailsTitleAircraft").replace("{key}", modelCode);
    const contentContainer = document.getElementById("info-modal-content");

    const cleanCode = (modelCode || "").trim().toUpperCase();
    const mappedModel = typeof window.normalizeAircraftCode === 'function' ? window.normalizeAircraftCode(cleanCode) : cleanCode;

    // 🚀 STUFE 1: Lokale High-Speed Datenbank + Alias-Resolver prüfen
    let aircraft = typeof window.resolveAircraftFromLocalDB === 'function'
        ? (window.resolveAircraftFromLocalDB(cleanCode) || window.resolveAircraftFromLocalDB(mappedModel))
        : (typeof LOCAL_AIRCRAFT_DB !== 'undefined' ? (LOCAL_AIRCRAFT_DB[cleanCode] || LOCAL_AIRCRAFT_DB[mappedModel]) : null);

    // 🚀 STUFE 2: Falls lokal unbekannt, in Supabase 'aircraft_types' nachschlagen
    if (!aircraft && typeof supabaseClient !== 'undefined' && navigator.onLine) {
        contentContainer.innerHTML = `<p class="text-center py-6 animate-pulse">${getTranslation("modalDetails.loading") || "Lade Details..."}</p>`;
        try {
            const { data: cloudAircraft } = await supabaseClient
                .from('aircraft_types')
                .select('*')
                .in('code', [cleanCode, mappedModel])
                .limit(1)
                .maybeSingle();

            if (cloudAircraft) {
                aircraft = cloudAircraft;
                if (typeof LOCAL_AIRCRAFT_DB !== 'undefined') {
                    LOCAL_AIRCRAFT_DB[cleanCode] = cloudAircraft; // Sofort lokal im RAM cachen
                }
            }
        } catch (err) {
            console.warn("Cloud Aircraft Lookup übersprungen:", err);
        }
    }

    // 🚀 STUFE 3: Falls auch in Supabase noch unbekannt -> Live per Gemini abrufen & für alle User in Supabase speichern!
    if (!aircraft && navigator.onLine) {
        try {
            const baseUrl = typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : '';
            const aiRes = await fetch(`${baseUrl}/.netlify/functions/fetch-aircraft-facts?code=${encodeURIComponent(cleanCode)}`);
            if (aiRes.ok) {
                const aiData = await aiRes.json();
                if (aiData && aiData.found && aiData.name) {
                    const newEntry = {
                        code: cleanCode,
                        name: aiData.name,
                        manufacturer: aiData.manufacturer || "-",
                        engine: aiData.engine || "-",
                        speed: aiData.speed || "-",
                        range: aiData.range || "-",
                        length: aiData.length || "-",
                        wingspan: aiData.wingspan || "-",
                        alt: aiData.alt || "-",
                        weight: aiData.weight || "-",
                        seats: aiData.seats || null,
                        wiki: aiData.wiki || null
                    };
                    aircraft = newEntry;
                    if (typeof LOCAL_AIRCRAFT_DB !== 'undefined') {
                        LOCAL_AIRCRAFT_DB[cleanCode] = newEntry;
                    }
                    // Dauerhaft für alle Nutzer in Supabase speichern!
                    if (typeof supabaseClient !== 'undefined') {
                        supabaseClient.from('aircraft_types').upsert(newEntry).then();
                    }
                }
            }
        } catch (aiErr) {
            console.warn("Gemini Aircraft Fallback fehlgeschlagen:", aiErr);
        }
    }

    if (aircraft) {
        contentContainer.innerHTML = `
            <div class="space-y-3">
                <div class="grid grid-cols-2 gap-3">
                    <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                        <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.model") || "Modell"}</p>
                        <p class="font-bold text-sm text-on-surface dark:text-slate-100">${aircraft.name || "-"}</p>
                    </div>
                    <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                        <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.manufacturer") || "Hersteller"}</p>
                        <p class="font-bold text-sm text-on-surface dark:text-slate-100">${aircraft.manufacturer || "-"}</p>
                    </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
                    <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                        <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.engine") || "Triebwerke"}</p>
                        <p class="font-bold text-sm text-on-surface dark:text-slate-100">${aircraft.engine || "-"}</p>
                    </div>
                    <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                        <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.maxSpeed") || "Reisegeschw."}</p>
                        <p class="font-bold text-sm text-on-surface dark:text-slate-100">${aircraft.speed || "-"}</p>
                    </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
                    <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                        <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.range") || "Reichweite"}</p>
                        <p class="font-bold text-sm text-on-surface dark:text-slate-100">${aircraft.range || "-"}</p>
                    </div>
                    <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                        <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.maxAltitude") || "Max. Flughöhe"}</p>
                        <p class="font-bold text-sm text-on-surface dark:text-slate-100">${aircraft.alt || "-"}</p>
                    </div>
                </div>

                <div class="grid grid-cols-2 gap-3">
                    <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                        <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.length") || "Länge"} / ${getTranslation("aircraftFacts.wingspan") || "Spannweite"}</p>
                        <p class="font-bold text-sm text-on-surface dark:text-slate-100">${aircraft.length || "-"} / ${aircraft.wingspan || "-"}</p>
                    </div>
                    <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                        <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.maxWeight") || "Max. Abfluggewicht"}</p>
                        <p class="font-bold text-sm text-on-surface dark:text-slate-100">${aircraft.weight || "-"}</p>
                    </div>
                </div>

                ${aircraft.seats ? `
                <div class="bg-surface-container-low dark:bg-slate-800 p-3 rounded-2xl">
                    <p class="text-[10px] uppercase tracking-wider text-on-surface/50 dark:text-slate-400 font-bold mb-1">${getTranslation("aircraftFacts.seats") || "Kapazität & Sitzanordnung"}</p>
                    <p class="font-bold text-sm text-primary dark:text-indigo-400">💺 ${aircraft.seats}</p>
                </div>` : ''}

                ${aircraft.wiki ? `
                <div class="mt-4 pt-3 border-t border-outline-variant/20 dark:border-slate-700 text-center">
                    <a href="${aircraft.wiki}" target="_blank" class="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-primary hover:bg-primary/90 text-white rounded-full text-sm font-bold transition shadow-md w-full sm:w-auto">
                        ${getTranslation("aircraftFacts.moreWiki") || "📚 Mehr auf Wikipedia lesen"}
                    </a>
                </div>` : ''}
            </div>
        `;
    } else {
        const searchQuery = encodeURIComponent(`ICAO ${cleanCode} aircraft`);
        contentContainer.innerHTML = `
            <div class="text-center py-8">
                <div class="text-5xl mb-4 opacity-50">🤷‍♂️</div>
                <h3 class="text-lg font-bold text-on-surface dark:text-white mb-2">${getTranslation("aircraftFacts.noDataTitle") || "Keine Offline-Daten"}</h3>
                <p class="text-sm font-medium text-on-surface/60 dark:text-slate-400 mb-8 px-4">${(getTranslation("aircraftFacts.noDataDesc") || "Für diesen Flugzeugtyp ({model}) haben wir noch keine Fakten in der Datenbank hinterlegt.").replace("{model}", mappedModel)}</p>
                
                <a href="https://de.wikipedia.org/w/index.php?search=${searchQuery}" target="_blank" class="inline-flex items-center justify-center gap-2 px-8 py-3.5 bg-primary hover:bg-primary/90 text-white rounded-full text-sm font-bold transition shadow-md w-full sm:w-auto">
                    ${getTranslation("aircraftFacts.searchWiki") || "🔍 Auf Wikipedia suchen"}
                </a>
            </div>
        `;
    }
}

/**
 * ANGEPASST: Leitet den Klick auf der Karte jetzt direkt auf die neue digitale Bordkarte um!
 */
window.showFlightDetailsInModal = function(flight) {
  // 1. Falls ein altes Info-Modal noch offen sein sollte, schließen wir es
  if (typeof closeInfoModal === 'function') closeInfoModal();
  
  // 2. Wir rufen direkt unser neues Premium-Tagebuch auf!
  if (flight && (flight.id || flight.flight_id)) {
      viewFlightDetails(flight.id || flight.flight_id);
  }
};

/**
 * Öffnet das Info-Modal mit einer Auswahlliste für überlappende Flüge.
 * (Verwendet jetzt i18n-Übersetzungen)
 */
function showFlightDisambiguationModal(flights) {
  // 1. Titel setzen (JETZT MIT ÜBERSETZUNG)
  const firstFlight = flights[0];
  const titleTemplate =
    getTranslation("logbook.disambiguationTitle") ||
    "Route: {departure} → {arrival}";
  document.getElementById("info-modal-title").textContent = titleTemplate
    .replace("{departure}", firstFlight.departure)
    .replace("{arrival}", firstFlight.arrival);

  // 2. Inhalt-Container holen und leeren
  const contentContainer = document.getElementById("info-modal-content");
  contentContainer.innerHTML = ""; // Wichtig: Alten Inhalt löschen

  // 3. Beschreibung hinzufügen (JETZT MIT ÜBERSETZUNG)
  const description = document.createElement("p");
  description.className = "text-sm text-gray-700 dark:text-gray-300 mb-4";
  const introTemplate =
    getTranslation("logbook.disambiguationIntro") ||
    "Auf dieser Route wurden {count} Flüge gefunden. Bitte wählen Sie einen aus:";
  description.textContent = introTemplate.replace("{count}", flights.length);
  contentContainer.appendChild(description);

  // 4. Button-Liste erstellen
  const listContainer = document.createElement("div");
  listContainer.className = "flex flex-col space-y-2";

  // Sortiere Flüge nach Datum, bevor sie angezeigt werden
  flights.sort((a, b) => new Date(a.date) - new Date(b.date));

  flights.forEach((flight) => {
    const button = document.createElement("button");
    button.className =
      "text-left p-3 bg-gray-100 dark:bg-gray-700 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors w-full";

    // Text für den Button (JETZT MIT ÜBERSETZUNG)
    const buttonTemplate =
      getTranslation("logbook.disambiguationButton") ||
      "Flug #{number} (am {date})";
    button.innerHTML = buttonTemplate
      .replace("{number}", flight.flightLogNumber)
      .replace("{date}", flight.date);

    // Klick-Aktion: Ruft die neue digitale Bordkarte auf!
    button.addEventListener("click", () => {
      closeInfoModal(); // Altes Listen-Modal schließen
      viewFlightDetails(flight.id || flight.flight_id); // Neue Bordkarte öffnen
    });

    listContainer.appendChild(button);
  });

  contentContainer.appendChild(listContainer);

  // 5. Modal öffnen (Diese Funktion existiert bereits)
  openInfoModal();
}

// TABS
// ==========================================
// 🚀 NEUE 5-TAB NAVIGATION LOGIC
// ==========================================
window.showTab = function (tabId) {
    // ❌ Wir haben die alte Profil-Sperre hier gelöscht, 
    // damit du im Demo-Modus an den "Demo Beenden" und Dark-Mode Button kommst!

    // 1. Alle Tab-Inhalte verstecken
    const allTabs = ['radar', 'airport-radar', 'timeline', 'analytics', 'profil'];
    allTabs.forEach(id => {
        const contentBlock = document.getElementById(`tab-content-${id}`);
        if (contentBlock) {
            contentBlock.classList.add('hidden');
        }
    });

    // 2. Gewünschten Tab-Inhalt anzeigen
    const activeContent = document.getElementById(`tab-content-${tabId}`);
    if (activeContent) {
        activeContent.classList.remove('hidden');
    }

    // 3. UI-Status der Navigations-Buttons in der unteren Leiste aktualisieren
    allTabs.forEach(id => {
        const btn = document.getElementById(`tab-btn-${id}`);
        if (btn) {
            btn.classList.remove('text-primary', 'dark:text-indigo-400');
            btn.classList.add('text-on-surface/40', 'dark:text-slate-500', 'hover:text-on-surface/80', 'dark:hover:text-slate-300');
        }
    });

    // Aktiven Button hervorheben
    const activeBtn = document.getElementById(`tab-btn-${tabId}`);
    if (activeBtn) {
        activeBtn.classList.remove('text-on-surface/40', 'dark:text-slate-500', 'hover:text-on-surface/80', 'dark:hover:text-slate-300');
        activeBtn.classList.add('text-primary', 'dark:text-indigo-400');
    }

    // 4. Tab-spezifische Funktionen laden
    if (tabId === "timeline") {
        if (typeof map !== 'undefined' && map) {
            setTimeout(() => { map.invalidateSize(); }, 50);
        }
        if (typeof renderFlights === 'function') {
            // 🚀 BUGHUNT FIX: Verhindert, dass die Demo-Flüge durch eine leere DB-Abfrage gelöscht werden!
            if (typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined') {
                renderFlights(flights);
            } else {
                renderFlights();
            }
        }
    } 
    else if (tabId === "radar") {
        if (typeof initUpcomingWidget === 'function') initUpcomingWidget();
        if (typeof initLiveWidget === 'function') initLiveWidget();
    } 
    else if (tabId === "profil") {
        // Erfolge beim Öffnen des Profils laden
        if (typeof updateAchievements === 'function') updateAchievements();
        
        // 🚀 NEU: Rang berechnen, sobald das Profil geöffnet wird!
        if (typeof getFlights === 'function') {
            getFlights().then(flights => {
                if (typeof updateUserRank === 'function') {
                    updateUserRank(flights.length);
                }
            });
        }
    }
    
    // Ganz nach oben scrollen beim Tab-Wechsel
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

// Merkt sich die gewählte Ansicht (Standard: false = große Karten)
window.isTimelineCompactView = localStorage.getItem('aviosphere_timeline_compact') === 'true';

window.toggleTimelineCompactView = function () {
  window.isTimelineCompactView = !window.isTimelineCompactView;
  localStorage.setItem('aviosphere_timeline_compact', window.isTimelineCompactView);
  
  const icon = document.getElementById('timeline-compact-icon');
  if (icon) {
      icon.textContent = window.isTimelineCompactView ? 'view_agenda' : 'view_list';
  }
  if (typeof renderFlights === 'function') {
      renderFlights(null, null, window.currentPage || 1);
  }
};

// RENDERING
window.renderFlights = async function (flightsToRender, flightIdToFocus, requestedPage) {
  if (typeof stopAnimation === 'function') stopAnimation();

  const chronicleContainer = document.getElementById('chronicle-controls-container');
  if (chronicleContainer) chronicleContainer.classList.remove('hidden');

  const mapBtn = document.getElementById("toggle-map-view-btn");
  if (mapBtn) {
      if (window.isAllRoutesViewActive) {
          mapBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">location_on</span>`;
          mapBtn.classList.add('bg-primary', 'text-white', 'border-primary');
          mapBtn.classList.remove('bg-surface-container-high', 'text-on-surface/80', 'dark:text-slate-200');
          mapBtn.title = typeof getTranslation === 'function' ? getTranslation("singleView") : "Einzelansicht";
      } else {
          mapBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">map</span>`;
          mapBtn.classList.remove('bg-primary', 'text-white', 'border-primary');
          mapBtn.classList.add('bg-surface-container-high', 'text-on-surface/80', 'dark:text-slate-200');
          mapBtn.title = typeof getTranslation === 'function' ? getTranslation("allRoutes") : "Alle Routen";
      }
  }

  let allFlights = flightsToRender ? flightsToRender : (currentlyFilteredFlights ? currentlyFilteredFlights : await getFlights());
  allFlights = resequenceAndAssignNumbers(allFlights);

  if (allFlights.length > 0) {
    const sortKey = currentSort.key;
    const direction = currentSort.direction === "asc" ? 1 : -1;

    allFlights.sort((a, b) => {
      const valA = a[sortKey];
      const valB = b[sortKey];
      let comparison = 0;
      if (sortKey === "trip") comparison = (a.trips ? a.trips.name : "").localeCompare(b.trips ? b.trips.name : "");
      else if (typeof valA === "number") comparison = valA - valB;
      else if (sortKey === "date") comparison = new Date(valA) - new Date(valB);
      else comparison = (valA || "").localeCompare(valB || "");
      return comparison * direction;
    });
  }
  
  updateStatisticsDisplay(allFlights);
  updateCharts(allFlights); 

  // ================================================================
  // 🚀 UX FIX: DIE INTELLIGENTE FOKUS-WARTESCHLANGE
  // ================================================================
  let actualFocusId = flightIdToFocus;
  if (!actualFocusId && window.pendingFlightFocusId) {
      actualFocusId = window.pendingFlightFocusId;
      window.pendingFlightFocusId = null; // Sofort leeren!
  }

  // Wenn keine Seite angefragt wurde, bleiben wir auf der aktuellen (oder 1)
  let cp = requestedPage !== undefined ? requestedPage : (window.currentPage || 1);

  if (actualFocusId && allFlights.length > 0) {
      const focusIndex = allFlights.findIndex(f => (f.id || f.flight_id) == actualFocusId);
      if (focusIndex !== -1) {
          cp = Math.floor(focusIndex / ITEMS_PER_PAGE) + 1; // Paginierung berechnen
      }
  }
  window.currentPage = cp;

  if (typeof window.updatePaginationUI === 'function') window.updatePaginationUI(allFlights);

  const startIndex = (cp - 1) * ITEMS_PER_PAGE;
  const endIndex = startIndex + ITEMS_PER_PAGE;
  const paginatedFlights = allFlights.slice(startIndex, endIndex);

  let flightForMap = null; 
  if (window.isAllRoutesViewActive) {
      if (typeof drawAllRoutesOnMap === 'function') drawAllRoutesOnMap(allFlights);
      const mapDetailsTitle = document.querySelector('#last-flight-map-details h2');
      if (mapDetailsTitle) mapDetailsTitle.textContent = (typeof getTranslation === 'function' ? getTranslation("allRoutes") : "Alle Routen");
  } else {
      let mapFocusId = actualFocusId || globalLastFlightId;
      if (mapFocusId) flightForMap = allFlights.find((f) => (f.id || f.flight_id) == mapFocusId);
      
      if (!flightForMap && allFlights.length > 0) {
        flightForMap = [...allFlights].sort((a, b) => {
            const dateDiff = new Date(b.date) - new Date(a.date);
            if (dateDiff !== 0) return dateDiff;
            return b.id - a.id;
        })[0];
      }

      const mapDetailsTitle = document.querySelector('#last-flight-map-details h2');
      if (flightForMap) {
        if (typeof drawRouteOnMap === 'function') {
            drawRouteOnMap(flightForMap.depLat, flightForMap.depLon, flightForMap.arrLat, flightForMap.arrLon, flightForMap.departure, flightForMap.arrival, flightForMap.depName, flightForMap.arrName, flightForMap);
        }
        if (mapDetailsTitle) {
            mapDetailsTitle.textContent = `Visualisierung: ${flightForMap.departure} ➔ ${flightForMap.arrival}`;
            mapDetailsTitle.removeAttribute("data-i18n"); 
        }
      } else {
        if (typeof drawRouteOnMap === 'function') drawRouteOnMap();
        if (mapDetailsTitle) mapDetailsTitle.textContent = "Keine Flugdaten vorhanden";
      }
  }

  const activeMapFlightId = (window.isAllRoutesViewActive || !flightForMap) ? null : (flightForMap.id || flightForMap.flight_id);
  const flightList = document.getElementById("flight-log-list");
  flightList.innerHTML = "";

  if (paginatedFlights.length === 0 && currentPage === 1) {
    flightList.innerHTML = `<p id="no-flights-message" class="log-placeholder text-gray-500 italic text-center py-4">${typeof getTranslation === 'function' ? getTranslation("flights.noFlights") : "Keine Flüge"}</p>`;
  } else {
    // Icon des Toggle-Buttons beim Rendern synchronisieren
    const compactIcon = document.getElementById('timeline-compact-icon');
    if (compactIcon) {
        compactIcon.textContent = window.isTimelineCompactView ? 'view_agenda' : 'view_list';
    }

    paginatedFlights.forEach((flight) => {
      const depName = flight.depName || ((typeof window.airportData !== 'undefined' && window.airportData[flight.departure]) ? window.airportData[flight.departure].name : flight.departure);
      const arrName = flight.arrName || ((typeof window.airportData !== 'undefined' && window.airportData[flight.arrival]) ? window.airportData[flight.arrival].name : flight.arrival);
      const rawMilestoneColor = typeof getMilestoneColor === 'function' ? getMilestoneColor(flight.flightLogNumber) : "";
      const dotColor = rawMilestoneColor.replace('bg-', 'bg-').replace('text-white', '').trim() || 'bg-indigo-500';

      const flightElement = document.createElement("div");
      const fId = flight.id || flight.flight_id || flight.flightLogNumber;
      flightElement.id = `flight-card-${fId}`;
      flightElement.setAttribute("onclick", `viewFlightDetails('${fId}')`);

      const planeBg = flight.planespotters_url ? `style="background-image: url('${flight.planespotters_url}');"` : '';
      const planeOpacity = flight.planespotters_url ? 'opacity-20 group-hover:opacity-40' : 'opacity-0';
      const logoHtml = flight.airline_logo ? `<img src="${flight.airline_logo}" class="h-5 md:h-6 max-w-[80px] object-contain opacity-90 drop-shadow-sm" alt="Logo">` : '';
      const formattedDate = flight.date ? new Date(flight.date).toLocaleDateString() : '--';
      
      let rawTime = "";
      if (flight.fa_duration_minutes && flight.fa_duration_minutes > 0) {
          const hours = Math.floor(flight.fa_duration_minutes / 60);
          const mins = flight.fa_duration_minutes % 60;
          rawTime = `${hours} Std. ${mins} Min.`;
      } else if (flight.time) {
          rawTime = flight.time;
      } else if (flight.arr_time_ts && flight.dep_time_ts && flight.arr_time_ts > flight.dep_time_ts) {
          const diffMinutes = Math.floor((flight.arr_time_ts - flight.dep_time_ts) / 60);
          const hours = Math.floor(diffMinutes / 60);
          const mins = diffMinutes % 60;
          rawTime = `${hours} Std. ${mins} Min.`;
      }
      const formattedTime = (rawTime || "-").replace("Std.", typeof getTranslation === 'function' ? getTranslation("units.hoursShort") || "Std." : "Std.").replace("Min.", typeof getTranslation === 'function' ? getTranslation("units.minutesShort") || "Min." : "Min.");      
      const tripBadge = flight.trips && flight.trips.name ? `<span class="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-tertiary-fixed text-on-tertiary-container dark:bg-purple-900/30 dark:text-purple-300 uppercase tracking-wide">🏝️ ${flight.trips.name}</span>` : '';

      const isMapActive = (flight.id || flight.flight_id) === activeMapFlightId;
      const activeBorderClass = isMapActive ? "border-[2px] border-primary dark:border-indigo-400 shadow-[0_0_20px_rgba(79,91,155,0.25)] dark:shadow-[0_0_20px_rgba(129,140,248,0.25)]" : "border border-outline-variant/20 dark:border-slate-700";

      // 🚀 WEICHE: KOMPAKTE LISTENANSICHT VS. GROSSE KACHELANSICHT
      if (window.isTimelineCompactView) {
        flightElement.className = "w-full max-w-3xl mx-auto relative group cursor-pointer mb-1.5";
        const compactLogo = flight.airline_logo ? `<img src="${flight.airline_logo}" class="w-3.5 h-3.5 object-contain shrink-0 opacity-90" alt="">` : '';
        const unitKm = typeof getTranslation === 'function' ? getTranslation("achievements.unitKm") || "km" : "km";
        const distStr = flight.distance ? `${flight.distance.toLocaleString("de-DE")} ${unitKm}` : '--';

        // Bausteine für die dezente 2. Zeile sammeln (Distanz • Flugzeit • Flugzeugtyp • ggf. Reise)
        const subItems = [distStr];
        if (formattedTime && formattedTime !== "-") subItems.push(formattedTime);
        if (flight.aircraftType) subItems.push(flight.aircraftType);
        const subLineHtml = subItems.join(' <span class="opacity-40 mx-1">•</span> ');
        const compactTrip = (flight.trips && flight.trips.name) 
            ? `<span class="text-[9px] font-bold text-on-tertiary-container dark:text-purple-300 bg-tertiary-fixed/70 dark:bg-purple-900/30 px-1.5 py-0.5 rounded truncate max-w-[110px]">🏝️ ${flight.trips.name}</span>` 
            : '';

        flightElement.innerHTML = `
          <div class="bg-surface-container-lowest dark:bg-slate-800 rounded-xl px-3.5 py-2.5 flex flex-col gap-1 ${activeBorderClass} transition-all duration-200 hover:bg-surface-container-low dark:hover:bg-slate-700/70">
              
              <!-- 1. ZEILE: #Nr + Datum | Route | Logo + Flugnummer -->
              <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-1.5 min-w-[95px] sm:min-w-[115px] shrink-0">
                      <span class="w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}"></span>
                      <span class="font-display text-[11px] font-bold text-on-surface/60 dark:text-slate-400">#${flight.flightLogNumber || "-"}</span>
                      <span class="text-[11px] font-medium text-on-surface/70 dark:text-slate-300">${formattedDate}</span>
                  </div>

                  <div class="flex items-center justify-center gap-1.5 flex-1">
                      <span class="font-display text-sm font-black text-primary dark:text-indigo-400 tracking-tight">${flight.departure || 'N/A'}</span>
                      <span class="material-symbols-outlined text-[13px] text-on-surface/30 dark:text-slate-500">arrow_forward</span>
                      <span class="font-display text-sm font-black text-primary dark:text-indigo-400 tracking-tight">${flight.arrival || 'N/A'}</span>
                  </div>

                  <div class="flex items-center justify-end gap-1.5 min-w-[70px] sm:min-w-[90px] text-right shrink-0">
                      ${compactLogo}
                      <span class="text-[11px] font-bold text-on-surface/80 dark:text-slate-200">${flight.flightNumber || '-'}</span>
                      <span class="material-symbols-outlined text-[16px] text-on-surface/30 group-hover:text-primary group-hover:translate-x-0.5 transition-all">chevron_right</span>
                  </div>
              </div>

              <!-- 2. ZEILE: Distanz • Flugzeit • Flugzeugtyp (& optionales Trip-Badge) -->
              <div class="flex items-center justify-between gap-2 pl-3 pt-0.5 border-t border-outline-variant/10 dark:border-slate-700/40">
                  <div class="text-[10px] font-medium text-on-surface/50 dark:text-slate-400 truncate">
                      ${subLineHtml}
                  </div>
                  ${compactTrip}
              </div>

          </div>
        `;
      } else {
        flightElement.className = "w-full max-w-3xl mx-auto relative group cursor-pointer mb-6";
        flightElement.innerHTML = `
          <div class="bg-surface-container-lowest dark:bg-slate-800 rounded-[2rem] p-5 md:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] dark:shadow-none relative overflow-hidden ${activeBorderClass} transition-all duration-300 group-hover:shadow-[0_8px_30px_rgb(0,0,0,0.08)] group-hover:-translate-y-1">
              <div class="absolute right-0 top-0 w-3/4 h-full ${planeOpacity} transition-opacity duration-500 bg-cover bg-center pointer-events-none" ${planeBg}></div>
              <div class="absolute inset-0 bg-gradient-to-r from-surface-container-lowest via-surface-container-lowest/90 to-transparent dark:from-slate-800 dark:via-slate-800/90 z-0 pointer-events-none"></div>
              <div class="relative z-10">
                  <div class="flex flex-wrap justify-between items-start mb-6 gap-3">
                      <div class="flex flex-wrap items-center gap-2">
                          <div class="bg-surface-container-low dark:bg-slate-700 px-3 py-1 rounded-full shadow-inner flex items-center gap-1.5"><span class="w-2 h-2 rounded-full ${dotColor}"></span><span class="font-display text-[10px] font-bold text-on-surface/70 dark:text-slate-300 uppercase tracking-wider">#${flight.flightLogNumber || "-"} • ${formattedDate}</span></div>
                          ${tripBadge}
                      </div>
                      <div class="flex items-center gap-3 ml-auto">${logoHtml}<h3 class="font-display text-xl md:text-2xl font-bold tracking-tight text-on-surface dark:text-white truncate">${flight.flightNumber || '-'}</h3></div>
                  </div>
                  <div class="flex items-center justify-between mb-8">
                      <div class="flex flex-col"><p class="font-display text-4xl md:text-5xl font-extrabold text-primary dark:text-indigo-400 tracking-tighter leading-none">${flight.departure || 'N/A'}</p><p class="text-[10px] md:text-xs font-medium text-on-surface/60 dark:text-slate-400 mt-1 max-w-[120px] md:max-w-[150px] line-clamp-2 leading-tight">${depName}</p></div>
                      <div class="flex-1 px-2 md:px-8 relative flex items-center justify-center"><div class="h-[2px] w-full bg-gradient-to-r from-transparent via-outline-variant/50 dark:via-slate-500 to-transparent relative"><span class="material-symbols-outlined absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-outline-variant dark:text-slate-400 bg-surface-container-lowest dark:bg-slate-800 px-2 text-xl" style="font-variation-settings: 'FILL' 1;">flight</span></div></div>
                      <div class="flex flex-col items-end"><p class="font-display text-4xl md:text-5xl font-extrabold text-primary dark:text-indigo-400 tracking-tighter leading-none">${flight.arrival || 'N/A'}</p><p class="text-[10px] md:text-xs font-medium text-on-surface/60 dark:text-slate-400 mt-1 max-w-[120px] md:max-w-[150px] line-clamp-2 text-right leading-tight">${arrName}</p></div>
                  </div>
                  <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-outline-variant/20 dark:border-slate-700">
                      <div class="flex flex-col"><span class="text-[9px] font-bold uppercase tracking-widest text-on-surface/50 dark:text-slate-500 mb-1 flex items-center gap-1"><span class="material-symbols-outlined text-[12px]">schedule</span> ${typeof getTranslation === 'function' ? getTranslation('boardingPass.flightTime') : 'Flugzeit'}</span><span class="text-xs font-bold text-on-surface/90 dark:text-slate-200">${formattedTime}</span></div>
                      <div class="flex flex-col"><span class="text-[9px] font-bold uppercase tracking-widest text-on-surface/50 dark:text-slate-500 mb-1 flex items-center gap-1"><span class="material-symbols-outlined text-[12px]">straighten</span> ${typeof getTranslation === 'function' ? getTranslation('boardingPass.distance') : 'Distanz'}</span><span class="text-xs font-bold text-on-surface/90 dark:text-slate-200">${flight.distance ? flight.distance.toLocaleString("de-DE") : '--'} ${typeof getTranslation === 'function' ? getTranslation("achievements.unitKm") : "km"}</span></div>
                      ${flight.aircraftType ? `<div class="flex flex-col"><span class="text-[9px] font-bold uppercase tracking-widest text-on-surface/50 dark:text-slate-500 mb-1 flex items-center gap-1"><span class="material-symbols-outlined text-[12px]">airlines</span> ${typeof getTranslation === 'function' ? getTranslation('boardingPass.aircraft') : 'Flugzeug'}</span><span class="text-xs font-bold text-on-surface/90 dark:text-slate-200 truncate" title="${flight.aircraftType}">${flight.aircraftType}</span></div>` : ''}
                      ${flight.seatNumber ? `<div class="flex flex-col"><span class="text-[9px] font-bold uppercase tracking-widest text-on-surface/50 dark:text-slate-500 mb-1 flex items-center gap-1"><span class="material-symbols-outlined text-[12px]">event_seat</span> ${typeof getTranslation === 'function' ? getTranslation('boardingPass.seat') : 'Sitzplatz'}</span><span class="text-xs font-bold text-on-surface/90 dark:text-slate-200">${flight.seatNumber}</span></div>` : ''}
                  </div>
              </div>
          </div>
        `;
      }
      flightList.appendChild(flightElement);
    });
  }

  // ================================================================
  // 🚀 UX FIX: Sanftes Scrollen + Leucht-Animation
  // ================================================================
  if (actualFocusId) {
      setTimeout(() => {
          const card = document.getElementById(`flight-card-${actualFocusId}`);
          if (card) {
              if (card.offsetParent !== null) { 
                  // Element ist sichtbar! Wir scrollen sanft hin.
                  // 120px Puffer, damit es nicht unter deinem Sticky-Header verschwindet
                  const y = card.getBoundingClientRect().top + window.scrollY - 120; 
                  window.scrollTo({ top: y, behavior: 'smooth' });
                  
                  // Lässt die innere Kachel kurz aufleuchten
                  const innerCard = card.firstElementChild;
                  if (innerCard) {
                      innerCard.classList.add('ring-4', 'ring-primary', 'ring-offset-4', 'dark:ring-offset-slate-900', 'transition-all');
                      setTimeout(() => innerCard.classList.remove('ring-4', 'ring-primary', 'ring-offset-4', 'dark:ring-offset-slate-900'), 1500);
                  }
              } else {
                  // Element ist (noch) versteckt, wir versuchen es beim nächsten Tab-Wechsel nochmal
                  window.pendingFlightFocusId = actualFocusId;
              }
          }
      }, 400); // 400ms warten, damit showTab('timeline') sein eigenes, hartes Scrollen garantiert abgeschlossen hat
  }

  if(typeof updateSortButtonUI === 'function') updateSortButtonUI();
};

/**
 * Gruppiert Flüge nach einem bestimmten Kriterium und zeigt sie im Logbuch-Tab an.
 * @param {'aircraftType' | 'airline' | 'airport'} groupBy - Das Kriterium für die Gruppierung.
 */
async function renderLogbookView(groupBy) {
  const contentContainer = document.getElementById("logbook-content");
  contentContainer.innerHTML = `<p class="text-gray-500">${getTranslation(
    "logbook.loading"
  )}</p>`;

  let allFlights = await getFlights();
  if (typeof resequenceAndAssignNumbers === 'function') {
    allFlights = resequenceAndAssignNumbers(allFlights);
  }
  const grouped = {};

  const unknownKey = getTranslation("logbook.unknown"); // Hole "Unbekannt" einmal

  let isAirportView = groupBy === "airport";
  let isAircraftTypeView = groupBy === "aircraftType";
  let isAirlineView = groupBy === "airline";
  let isRegistrationView = groupBy === "registration";
  let isCountryView = groupBy === "country";

  allFlights.forEach((flight) => {
    let keys = [];
    if (isAircraftTypeView) {
      let type = (flight.aircraftType || unknownKey).trim().toUpperCase();
      if (type === "") type = unknownKey;
      keys.push(type);
    } else if (isAirlineView) {
      // 1. Priorität: Das Feld "Airline", falls gefüllt
      let airline = flight.airline ? flight.airline.trim() : "";

      // 2. Fallback: Versuche Code aus Flugnummer zu extrahieren (z.B. "LH" aus "LH400")
      if (!airline && flight.flightNumber) {
          const match = flight.flightNumber.match(/^[A-Z0-9]{2}/);
          if (match) airline = match[0].toUpperCase();
      }

      // 3. Wenn immer noch nichts gefunden -> Unbekannt
      if (!airline) airline = unknownKey;

      keys.push(airline);
    } else if (isAirportView) {
      if (flight.departure) keys.push(flight.departure.toUpperCase());
      if (flight.arrival) keys.push(flight.arrival.toUpperCase());
    } else if (isRegistrationView) {
      // NEU
      let reg = (flight.registration || unknownKey).trim().toUpperCase();
      if (reg === "") reg = unknownKey;
      keys.push(reg);
    } else if (isCountryView) {
        const depC = typeof window.getAirportCountryCode === "function" ? window.getAirportCountryCode(flight.departure) : null;
        const arrC = typeof window.getAirportCountryCode === "function" ? window.getAirportCountryCode(flight.arrival) : null;
        const uniqueC = new Set([depC, arrC].filter(Boolean));
        if (uniqueC.size === 0) keys.push(unknownKey);
        else uniqueC.forEach((c) => keys.push(c));
    }

    keys.forEach((key) => {
      if (key === "") key = unknownKey;
      if (!grouped[key]) {
        grouped[key] = { flights: [], totalDistance: 0, count: 0 };
      }
      grouped[key].flights.push(flight);
      grouped[key].totalDistance += flight.distance;
      grouped[key].count++;
    });
  });

  contentContainer.innerHTML = "";
  const sortedKeys = Object.keys(grouped).sort();

  if (sortedKeys.length === 0) {
    contentContainer.innerHTML = `<p class="text-gray-500">${getTranslation(
      "logbook.noData"
    )}</p>`;
    return;
  }

  sortedKeys.forEach((key) => {
    const group = grouped[key];
    const detailsElement = document.createElement("details");
    detailsElement.className = "bg-surface-container-lowest dark:bg-slate-800 p-6 md:p-8 rounded-[2rem] shadow-sm border border-outline-variant/20 dark:border-slate-700 mb-6 transition-all duration-300 group";

    const summaryElement = document.createElement("summary");
    summaryElement.className = "font-display font-bold text-lg cursor-pointer text-on-surface dark:text-white flex items-center outline-none list-none relative";

    let titleHtml = key;
    let titleKey = "";

    // ... (Logik für isAirportView etc.)
    const iconBtnClass = "ml-4 p-2 rounded-xl bg-surface-container-low dark:bg-slate-900 text-primary dark:text-indigo-400 hover:bg-primary/10 transition-colors duration-150 shadow-inner flex items-center justify-center";

    const safeKey = key.replace(/'/g, "\\'");

    if (isAirportView && key !== unknownKey) {
      titleKey = getTranslation("logbook.detailsTitleAirport").replace("{key}", key);
      titleHtml = `
          <span class="flex-1">${key}</span>
          <button onclick="event.stopPropagation(); viewLogbookDetails('airport', '${safeKey}')" class="${iconBtnClass}" title="${titleKey}">
              <span class="material-symbols-outlined text-[18px]">info</span>
          </button>
      `;
    } else if (isAirlineView && key !== unknownKey) {
      const firstFlightWithName = group.flights.find((f) => f.airline && f.airline.trim() !== "");
      let displayLabel = key;
      if (firstFlightWithName && firstFlightWithName.airline !== key) {
          displayLabel = `${firstFlightWithName.airline} <span class="text-sm text-on-surface/50 font-medium ml-2">(${key})</span>`;
      }
      titleKey = getTranslation("logbook.detailsTitleAirline").replace("{key}", key);
      titleHtml = `
          <span class="flex-1">${displayLabel}</span>
          <button onclick="event.stopPropagation(); viewLogbookDetails('airline', '${safeKey}')" class="${iconBtnClass}" title="${titleKey}">
              <span class="material-symbols-outlined text-[18px]">info</span>
          </button>
      `;
    } else if (isAircraftTypeView && key !== unknownKey) {
      titleKey = getTranslation("logbook.detailsTitleAircraft").replace("{key}", key);
      titleHtml = `
          <span class="flex-1">${key}</span>
          <button onclick="event.stopPropagation(); viewLogbookDetails('aircraft', '${safeKey}')" class="${iconBtnClass}" title="${titleKey}">
              <span class="material-symbols-outlined text-[18px]">info</span>
          </button>
      `;
    } else if (isRegistrationView && key !== unknownKey) {
      titleHtml = `
          <span class="flex-1">${key}</span>
          <button onclick="event.stopPropagation(); viewLogbookDetails('registration', '${safeKey}')" class="${iconBtnClass}" title="Flugzeug Details">
              <span class="material-symbols-outlined text-[18px]">info</span>
          </button>
      `;
    } else if (isCountryView && key !== unknownKey) {
      const flagHtml = typeof window.getCountryFlagHtml === "function"
          ? window.getCountryFlagHtml(key, "w-6 h-4 rounded-[3px] object-cover shadow-sm inline-block mr-2 align-middle")
          : "🌍";
      const countryName = typeof window.getCountryName === "function" ? window.getCountryName(key) : key;
      const displayCountry = `<span class="inline-flex items-center">${flagHtml}<span>${countryName}</span><span class="text-sm text-on-surface/50 font-medium ml-2">(${key})</span></span>`;
      titleHtml = `
          <span class="flex-1">${displayCountry}</span>
          <button onclick="event.stopPropagation(); viewLogbookDetails('country', '${safeKey}')" class="${iconBtnClass}" title="${countryName}">
              <span class="material-symbols-outlined text-[18px]">info</span>
          </button>
      `;
    }

    // Pfeil-Icon hinzufügen für den Accordion-Effekt
    summaryElement.innerHTML = `
      <div class="flex items-center w-full">
        <span class="material-symbols-outlined mr-3 text-primary/60 transition-transform duration-300 group-open:rotate-90">chevron_right</span>
        <div class="flex items-center flex-1">${titleHtml}</div>
      </div>
    `;

    const flightListDiv = document.createElement("div");
    flightListDiv.className = "mt-6 space-y-3 border-t border-outline-variant/10 dark:border-slate-700/50 pt-6";

    if (currentUserSubscription === "pro") {
      const printButton = document.createElement("button");
      printButton.className = "text-xs font-bold text-primary hover:text-white p-3 rounded-xl bg-surface-container-low dark:bg-slate-900 hover:bg-primary dark:hover:bg-primary/90 transition shadow-sm w-full sm:w-auto flex items-center justify-center gap-2 mb-6 border border-outline-variant/10 dark:border-white/5";

      // 🚀 Für Länder den echten Ländernamen ("Deutschland") statt "DE" auf dem PDF-Button nutzen
      const displayGroupName = (isCountryView && key !== unknownKey && typeof window.getCountryName === "function")
        ? window.getCountryName(key)
        : key;

      const buttonTitle = (getTranslation("print.logbookTitle") || "Logbuch: {groupName}").replace("{groupName}", displayGroupName);
      printButton.innerHTML = `<span class="material-symbols-outlined text-[18px]">menu_book</span> ` + (getTranslation("print.createBookForGroup") || "Buch für {groupName} erstellen").replace("{groupName}", displayGroupName);

      printButton.onclick = async (event) => {
        event.stopPropagation();
        const sortedGroupFlights = [...group.flights].sort((a, b) => new Date(a.date) - new Date(b.date));
        await buildAndPrintHtml(sortedGroupFlights, buttonTitle);
      };
      flightListDiv.appendChild(printButton);
    }

    const listTitle = document.createElement("p");
    listTitle.className = "text-[10px] font-bold uppercase tracking-widest text-on-surface/50 dark:text-slate-400 mb-4";
    listTitle.textContent = getTranslation("logbook.summary")
      .replace("{count}", group.count)
      .replace("{distance}", group.totalDistance.toLocaleString("de-DE"));
    flightListDiv.appendChild(listTitle);

    const sortedGroupFlights = [...group.flights].sort((a, b) => new Date(a.date) - new Date(b.date));

    sortedGroupFlights.forEach((flight) => {
      const flightText = getTranslation("logbook.flightEntry")
        .replace("{date}", flight.date)
        .replace("{departure}", flight.departure)
        .replace("{arrival}", flight.arrival)
        .replace("{distance}", flight.distance.toLocaleString("de-DE"));

      const flightEntryDiv = document.createElement("div");
      flightEntryDiv.className = "text-sm font-medium text-on-surface/80 dark:text-slate-300 bg-surface-container-low dark:bg-slate-900/50 hover:bg-primary/10 dark:hover:bg-slate-700/70 p-4 rounded-xl border border-outline-variant/10 dark:border-slate-700/50 flex items-center justify-between gap-3 cursor-pointer transition-all group/entry";
      flightEntryDiv.innerHTML = `
        <div class="flex items-center gap-3">
          <span class="material-symbols-outlined text-primary/50 group-hover/entry:text-primary text-[18px] transition-colors">flight</span>
          <span class="group-hover/entry:text-primary dark:group-hover/entry:text-indigo-400 transition-colors">${flightText}</span>
        </div>
        <span class="material-symbols-outlined text-on-surface/30 group-hover/entry:text-primary group-hover/entry:translate-x-0.5 text-[18px] transition-all">chevron_right</span>
      `;

      // 🚀 Öffnet beim Klick die digitale Bordkarte (inkl. Swipe-Scope für genau diese Kategorie!)
      flightEntryDiv.addEventListener("click", () => {
        if (typeof viewFlightDetails === "function") {
          viewFlightDetails(flight.id || flight.flight_id, false, sortedGroupFlights);
        }
      });

      flightListDiv.appendChild(flightEntryDiv); 
    });

    detailsElement.appendChild(summaryElement);
    detailsElement.appendChild(flightListDiv);
    contentContainer.appendChild(detailsElement);
  });

  // UI für die 5 Logbuch-Buttons aktualisieren
  const logbookBtnIds = [
    "logbook-view-aircraft",
    "logbook-view-airline",
    "logbook-view-airport",
    "logbook-view-registration",
    "logbook-view-country",
  ];
  logbookBtnIds.forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.classList.remove(
        "active",
        "bg-surface-container-lowest",
        "dark:bg-slate-700",
        "text-on-surface",
        "dark:text-white",
        "shadow-sm"
      );
      btn.classList.add("text-on-surface/60", "dark:text-slate-400");
    }
  });

  const buttonIdFragment = groupBy === "aircraftType" ? "aircraft" : groupBy;
  const activeButton = document.getElementById(`logbook-view-${buttonIdFragment}`);
  if (activeButton) {
    activeButton.classList.remove("text-on-surface/60", "dark:text-slate-400");
    activeButton.classList.add(
      "active",
      "bg-surface-container-lowest",
      "dark:bg-slate-700",
      "text-on-surface",
      "dark:text-white",
      "shadow-sm"
    );
  }
}

// CHARTS & STATS
/**
 * Aktualisiert die Paginierungs-UI (Button-Zustände, Seitenzahlanzeige).
 * @param {Array<Object>} allFlights - Das komplette, ungefilterte Array aller Flüge.
 */
// ==========================================
// 🚀 BUGHUNT FIX: KUGELSICHERE PAGINATION
// ==========================================
window.updatePaginationUI = function(allFlights) {
  const pageInfo = document.getElementById("page-info");
  const prevBtn = document.getElementById("prev-page-btn");
  const nextBtn = document.getElementById("next-page-btn");
  const paginationControls = document.getElementById("pagination-controls");

  if (!pageInfo || !prevBtn || !nextBtn || !paginationControls) return;

  const totalPages = Math.ceil(allFlights.length / ITEMS_PER_PAGE);

  if (totalPages <= 1) {
    paginationControls.style.display = "none"; 
    return;
  }

  paginationControls.style.display = "flex";

  // Immer sicherstellen, dass wir eine gültige Seitenzahl haben
  const cp = window.currentPage || 1;
  
  // Sicherer Fallback, falls der Übersetzungstext mal kurz nicht greifbar ist
  const textTemplate = getTranslation("flights.pageInfo") || "Seite {currentPage} von {totalPages}";
  
  pageInfo.textContent = textTemplate
    .replace("{currentPage}", cp)
    .replace("{totalPages}", totalPages);

  prevBtn.disabled = (cp === 1);
  nextBtn.disabled = (cp === totalPages);
};

window.nextPage = function() {
  const cp = window.currentPage || 1;
  if (typeof window.renderFlights === 'function') {
      window.renderFlights(null, null, cp + 1);
  }
};

window.prevPage = function() {
  const cp = window.currentPage || 1;
  if (cp > 1 && typeof window.renderFlights === 'function') {
      window.renderFlights(null, null, cp - 1);
  }
};

var updateStatisticsDisplay = function (flights) {
  var stats = calculateStatistics(flights);

  // Hilfsfunktion: Macht eine Statistik-Kachel klickbar (oder setzt sie zurück)
  const makeCardInteractive = (elementId, onClickFn) => {
    const el = document.getElementById(elementId);
    const card = el ? el.parentElement : null;
    if (!card) return;

    if (onClickFn) {
      card.onclick = onClickFn;
      card.classList.add(
        "cursor-pointer",
        "hover:border-primary/40",
        "dark:hover:border-indigo-400/40",
        "hover:-translate-y-0.5",
        "transition-all"
      );
    } else {
      card.onclick = null;
      card.classList.remove(
        "cursor-pointer",
        "hover:border-primary/40",
        "dark:hover:border-indigo-400/40",
        "hover:-translate-y-0.5"
      );
    }
  };

  // Standard-Werte
  document.getElementById("stat-count").textContent =
    stats.totalCount.toLocaleString("de-DE");
  document.getElementById("stat-distance").textContent =
    `${stats.totalDistance.toLocaleString("de-DE")} km`;
  document.getElementById("stat-frequent").textContent = stats.frequentAirport;
  document.getElementById("stat-avg-distance").textContent =
    `${stats.averageDistance.toLocaleString("de-DE")} km`;
  document.getElementById("stat-frequent-aircraft").textContent =
    stats.frequentAircraft;
  document.getElementById("stat-total-co2").textContent =
    `${stats.totalCO2.toLocaleString("de-DE")} kg`;
  document.getElementById("stat-avg-co2").textContent =
    `${stats.averageCO2.toLocaleString("de-DE")} kg`;

  // 🚀 1. Top Airport klickbar machen -> Öffnet Logbuch-Karte des Flughafens (Free & Pro)
  const airportMatch =
    stats.frequentAirport && stats.frequentAirport !== "-"
      ? stats.frequentAirport.match(/\(([A-Z0-9]{3,4})\)/) ||
        stats.frequentAirport.match(/^([A-Z0-9]{3,4})\b/)
      : null;
  if (airportMatch && airportMatch[1]) {
    const iataCode = airportMatch[1];
    makeCardInteractive("stat-frequent", () => viewLogbookDetails("airport", iataCode));
  } else {
    makeCardInteractive("stat-frequent", null);
  }

  // 🚀 2. Top Aircraft klickbar machen -> Öffnet Logbuch-Karte des Flugzeugtyps (Free & Pro)
  const rawAircraft =
    stats.frequentAircraft && stats.frequentAircraft !== "-"
      ? stats.frequentAircraft.replace(/\s*\(\d+x\)$/, "").trim()
      : null;
  if (rawAircraft) {
    makeCardInteractive("stat-frequent-aircraft", () => viewLogbookDetails("aircraft", rawAircraft));
  } else {
    makeCardInteractive("stat-frequent-aircraft", null);
  }

  // 🚀 3. Längster Flug -> Öffnet digitale Bordkarte
  if (stats.longestFlight) {
    document.getElementById("stat-longest-flight").textContent = getTranslation("stats.flightRouteKm")
      .replace("{departure}", stats.longestFlight.departure)
      .replace("{arrival}", stats.longestFlight.arrival)
      .replace("{distance}", stats.longestFlight.distance.toLocaleString("de-DE"));
    makeCardInteractive("stat-longest-flight", () =>
      viewFlightDetails(stats.longestFlight.id || stats.longestFlight.flight_id, false, 'single')
    );
  } else {
    document.getElementById("stat-longest-flight").textContent = getTranslation("stats.noData");
    makeCardInteractive("stat-longest-flight", null);
  }

  // 🚀 4. Kürzester Flug -> Öffnet digitale Bordkarte
  if (stats.shortestFlight) {
    document.getElementById("stat-shortest-flight").textContent = getTranslation("stats.flightRouteKm")
      .replace("{departure}", stats.shortestFlight.departure)
      .replace("{arrival}", stats.shortestFlight.arrival)
      .replace("{distance}", stats.shortestFlight.distance.toLocaleString("de-DE"));
    makeCardInteractive("stat-shortest-flight", () =>
      viewFlightDetails(stats.shortestFlight.id || stats.shortestFlight.flight_id, false, 'single')
    );
  } else {
    document.getElementById("stat-shortest-flight").textContent = getTranslation("stats.noData");
    makeCardInteractive("stat-shortest-flight", null);
  }

  // Kosten-Statistiken
  const spendingText =
    Object.keys(stats.totalSpending)
      .map((currency) =>
        stats.totalSpending[currency].toLocaleString("de-DE", {
          style: "currency",
          currency: currency,
          minimumFractionDigits: 0,
          maximumFractionDigits: 0,
        })
      )
      .join(" | ") || getTranslation("stats.noData");
  document.getElementById("stat-total-spending").textContent = spendingText;

  // 🚀 5. Teuerster Flug -> Öffnet digitale Bordkarte
  if (stats.mostExpensiveFlight) {
    document.getElementById("stat-most-expensive").textContent = getTranslation("stats.flightRoutePrice")
      .replace("{departure}", stats.mostExpensiveFlight.departure)
      .replace("{arrival}", stats.mostExpensiveFlight.arrival)
      .replace("{price}", stats.mostExpensiveFlight.price.toLocaleString("de-DE"))
      .replace("{currency}", stats.mostExpensiveFlight.currency);
    makeCardInteractive("stat-most-expensive", () =>
      viewFlightDetails(stats.mostExpensiveFlight.id || stats.mostExpensiveFlight.flight_id, false, 'single')
    );
  } else {
    document.getElementById("stat-most-expensive").textContent = getTranslation("stats.noData");
    makeCardInteractive("stat-most-expensive", null);
  }

  // 🚀 6. Günstigster Flug -> Öffnet digitale Bordkarte
  if (stats.leastExpensiveFlight) {
    document.getElementById("stat-least-expensive").textContent = getTranslation("stats.flightRoutePrice")
      .replace("{departure}", stats.leastExpensiveFlight.departure)
      .replace("{arrival}", stats.leastExpensiveFlight.arrival)
      .replace("{price}", stats.leastExpensiveFlight.price.toLocaleString("de-DE"))
      .replace("{currency}", stats.leastExpensiveFlight.currency);
    makeCardInteractive("stat-least-expensive", () =>
      viewFlightDetails(stats.leastExpensiveFlight.id || stats.leastExpensiveFlight.flight_id, false, 'single')
    );
  } else {
    document.getElementById("stat-least-expensive").textContent = getTranslation("stats.noData");
    makeCardInteractive("stat-least-expensive", null);
  }

  // Jahreszusammenfassung
  const yearSelect = document.getElementById("stat-year-select");
  const yearlySummary = document.getElementById("stat-yearly-summary");
  yearSelect.innerHTML = "";

  const years = Object.keys(stats.yearlyData).sort((a, b) => b - a);

  if (years.length > 0) {
    years.forEach((year) => {
      const option = document.createElement("option");
      option.value = year;
      option.textContent = year;
      yearSelect.appendChild(option);
    });

    const updateYearlyDisplay = (year) => {
      const data = stats.yearlyData[year];
      yearlySummary.innerHTML = `
        ${data.count} <span data-i18n="stats.flights">${getTranslation("stats.flights") || "Flüge"}</span> | 
        ${data.distance.toLocaleString("de-DE")} <span data-i18n="achievements.unitKm">${getTranslation("achievements.unitKm") || "km"}</span>
      `;
    };

    yearSelect.onchange = (event) => {
      updateYearlyDisplay(event.target.value);
    };

    updateYearlyDisplay(years[0]);
    yearSelect.style.display = "inline-block";
  } else {
    yearlySummary.textContent = getTranslation("stats.noYearlyData");
    yearSelect.style.display = "none";
  }

// 🛂 AVIOSPHERE PASSPORT UPDATEN
  if (typeof window.renderPassportView === "function") {
    window.renderPassportView(flights);
  }
};

// Merkt sich den aktuell gewählten Kontinent-Filter im Passport (null = Alle Länder)
window.currentPassportContinentFilter = null;

/**
 * 🛂 Filtert die Länder-Stempel nach Kontinent (oder zeigt bei null alle Länder)
 */
window.filterPassportByContinent = function (continentKey, scrollToStamps = false) {
  if (continentKey && window.currentPassportContinentFilter === continentKey) {
    // Erneuter Klick auf denselben Kontinent -> Filter aufheben (Alle zeigen)
    window.currentPassportContinentFilter = null;
  } else {
    window.currentPassportContinentFilter = continentKey || null;
  }

  if (typeof window.renderPassportView === "function") {
    window.renderPassportView();
  }

  if (scrollToStamps) {
    const stampsEl = document.querySelector("#passport-grid-container #passport-countries-grid");
    if (stampsEl) {
      stampsEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }
};

/**
 * 🛂 Erzeugt einen authentischen, individuellen Reisepass-Tintenstempel als Inline-SVG
 * @param {Object} country - Länderobjekt ({ code, name, airports, flights })
 * @param {'dark'|'light'|'print'} mode - 'dark' für Dark-UI, 'light'/'print' für helles Pass-Papier
 * @param {Object} options - Optional: { dateOverride, airportOverride, footerOverride, seedOffset }
 */
window.generatePassportStampSvg = function (country, mode = "dark", options = {}) {
  const esc = (s) =>
    String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const code = (country.code || "XX").toUpperCase();
  const hash = (code.charCodeAt(0) || 65) * 31 + (code.charCodeAt(1) || 66) * 17;

  const continent =
    typeof countryToContinent !== "undefined" && countryToContinent[code]
      ? countryToContinent[code]
      : "Europa";

  // Feste, leichte Stempel-Drehung zwischen -3.6° und +3.6° (je Flug leicht variierbar)
  const seedShift = (options.seedOffset || 0) * 3;
  const angle = (((hash + seedShift) % 9) - 4) * 0.9;

  // 'light' nutzt dieselben satten Tintenfarben wie 'print'
  const paletteKey = mode === "dark" ? "dark" : "print";
  const palettes = {
    dark: {
      Europa: ["#60a5fa", "#818cf8", "#38bdf8"],
      Asien: ["#fb7185", "#f472b6", "#f87171"],
      Nordamerika: ["#34d399", "#2dd4bf", "#a78bfa"],
      Südamerika: ["#fbbf24", "#34d399", "#fb923c"],
      Afrika: ["#f59e0b", "#fb923c", "#eab308"],
      Ozeanien: ["#22d3ee", "#38bdf8", "#34d399"],
      Antarktis: ["#93c5fd", "#bae6fd", "#67e8f9"],
    },
    print: {
      Europa: ["#1d4ed8", "#3730a3", "#0369a1"],
      Asien: ["#be123c", "#b91c1c", "#9d174d"],
      Nordamerika: ["#047857", "#0f766e", "#5b21b6"],
      Südamerika: ["#b45309", "#047857", "#c2410c"],
      Afrika: ["#b45309", "#9a3412", "#854d0e"],
      Ozeanien: ["#0e7490", "#0369a1", "#047857"],
      Antarktis: ["#1e40af", "#0369a1", "#0e7490"],
    },
  };

  const colorList = (palettes[paletteKey] && palettes[paletteKey][continent]) || palettes[paletteKey].Europa;
  const ink = colorList[hash % colorList.length];

  let shape = "rect";
  if (continent === "Asien" || continent === "Ozeanien") shape = "circle";
  else if (continent === "Nordamerika" || continent === "Südamerika") shape = "octagon";
  else if (continent === "Afrika" || continent === "Antarktis") shape = "oval";

  // Zeitzonensichere Datumsformatierung (YYYY-MM-DD -> "20 NOV 2004")
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const formatStampDate = (rawStr) => {
    if (!rawStr) return "----";
    const m = String(rawStr).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      const mIdx = parseInt(m[2], 10) - 1;
      return `${m[3]} ${months[mIdx] || m[2]} ${m[1]}`;
    }
    const d = new Date(rawStr);
    if (!isNaN(d.getTime())) {
      return `${String(d.getDate()).padStart(2, "0")} ${months[d.getMonth()]} ${d.getFullYear()}`;
    }
    return "----";
  };

  let stampDate = "----";
  let mainAirport = options.airportOverride || Array.from(country.airports || [])[0] || code;

  if (options.dateOverride) {
    stampDate = formatStampDate(options.dateOverride);
  } else if (Array.isArray(country.flights) && country.flights.length > 0) {
    const dated = country.flights
      .filter((f) => f.date)
      .sort((a, b) => new Date(a.date) - new Date(b.date));
    if (dated.length > 0) {
      stampDate = formatStampDate(dated[0].date);
    }
    if (!options.airportOverride) {
      const apCount = {};
      country.flights.forEach((f) => {
        [f.departure, f.arrival].forEach((ap) => {
          if (ap && country.airports && country.airports.has(ap)) {
            apCount[ap] = (apCount[ap] || 0) + 1;
          }
        });
      });
      const sortedAps = Object.keys(apCount).sort((a, b) => apCount[b] - apCount[a]);
      if (sortedAps.length > 0) mainAirport = sortedAps[0];
    }
  }

  const rawName = (country.name || code).toUpperCase();
  const shortName = rawName.length > 18 ? rawName.substring(0, 17) + "…" : rawName;
  const nameFontSize = shortName.length > 14 ? 8.2 : shortName.length > 10 ? 9.4 : 10.6;
  const countBadge = `${country.flights ? country.flights.length : 1}×`;
  const footerText = options.footerOverride ? options.footerOverride : `${countBadge} LOGGED`;
  const inkFillTint = mode === "dark" ? "0.07" : "0.05";

  let frameSvg = "";
  if (shape === "rect") {
    frameSvg = `
      <rect x="8" y="10" width="164" height="96" rx="12" fill="${ink}" fill-opacity="${inkFillTint}" stroke="${ink}" stroke-width="2.6"/>
      <rect x="14" y="16" width="152" height="84" rx="8" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="4 2.5" opacity="0.8"/>
      <line x1="22" y1="43" x2="158" y2="43" stroke="${ink}" stroke-width="0.9" opacity="0.5"/>
      <line x1="22" y1="76" x2="158" y2="76" stroke="${ink}" stroke-width="0.9" opacity="0.5"/>
    `;
  } else if (shape === "circle") {
    frameSvg = `
      <circle cx="90" cy="58" r="52" fill="${ink}" fill-opacity="${inkFillTint}" stroke="${ink}" stroke-width="2.6"/>
      <circle cx="90" cy="58" r="46" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="3 2.5" opacity="0.8"/>
      <line x1="42" y1="44" x2="138" y2="44" stroke="${ink}" stroke-width="0.9" opacity="0.55"/>
      <line x1="42" y1="76" x2="138" y2="76" stroke="${ink}" stroke-width="0.9" opacity="0.55"/>
    `;
  } else if (shape === "octagon") {
    frameSvg = `
      <polygon points="24,10 156,10 172,26 172,90 156,106 24,106 8,90 8,26" fill="${ink}" fill-opacity="${inkFillTint}" stroke="${ink}" stroke-width="2.6" stroke-linejoin="round"/>
      <polygon points="27,16 153,16 166,29 166,87 153,100 27,100 14,87 14,29" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="4 2.5" opacity="0.8"/>
      <line x1="22" y1="44" x2="158" y2="44" stroke="${ink}" stroke-width="0.9" opacity="0.5"/>
      <line x1="22" y1="76" x2="158" y2="76" stroke="${ink}" stroke-width="0.9" opacity="0.5"/>
    `;
  } else {
    frameSvg = `
      <ellipse cx="90" cy="58" rx="82" ry="49" fill="${ink}" fill-opacity="${inkFillTint}" stroke="${ink}" stroke-width="2.6"/>
      <ellipse cx="90" cy="58" rx="75" ry="42" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="3.5 2.5" opacity="0.8"/>
      <line x1="24" y1="44" x2="156" y2="44" stroke="${ink}" stroke-width="0.9" opacity="0.5"/>
      <line x1="24" y1="76" x2="156" y2="76" stroke="${ink}" stroke-width="0.9" opacity="0.5"/>
    `;
  }

  return `
    <svg viewBox="0 0 180 116" width="100%" style="display:block; overflow:visible; transform:rotate(${angle.toFixed(1)}deg);" xmlns="http://www.w3.org/2000/svg">
      <g opacity="${mode === "dark" ? "0.94" : "0.9"}">
        ${frameSvg}
        <text x="90" y="34" text-anchor="middle" fill="${ink}" font-family="'Courier New', monospace" font-size="9.5" font-weight="900" letter-spacing="1.6">✈ ${esc(code)} • ${esc(mainAirport)}</text>
        <text x="90" y="60.5" text-anchor="middle" fill="${ink}" font-family="Inter, Arial, sans-serif" font-size="${nameFontSize}" font-weight="900" letter-spacing="0.8">${esc(shortName)}</text>
        <text x="90" y="71.5" text-anchor="middle" fill="${ink}" font-family="'Courier New', monospace" font-size="7.8" font-weight="700" letter-spacing="1" opacity="0.88">${esc(stampDate)}</text>
        <text x="90" y="90" text-anchor="middle" fill="${ink}" font-family="'Courier New', monospace" font-size="7.8" font-weight="900" letter-spacing="1">★ ${esc(footerText)} ★</text>
      </g>
    </svg>
  `;
};

/**
 * 🛂 Zeichnet die komplette AvioSphere Passport Seite (Ausweis, MRZ, klickbare Kontinente & Stempel-Karten)
 */
window.renderPassportView = function (flightsInput) {
  if (typeof window.calculatePassportData !== "function") return;

  // Falls im Analytics-Tab (#statistics-panel) noch das alte #passport-panel liegt -> automatisch entfernen,
  // damit es niemals zu doppelten IDs im HTML kommt!
  const legacyPanel = document.querySelector("#statistics-panel #passport-panel");
  if (legacyPanel) legacyPanel.remove();

  const root = document.getElementById("passport-grid-container") || document;
  const q = (sel) => root.querySelector(sel);

  const processRender = (flights) => {
    const passport = window.calculatePassportData(flights);

    // 1. Ausweis-Kopfdaten (jetzt 100% eindeutig im Profil-Passport adressiert!)
    const countEl = q("#passport-country-count");
    const percentEl = q("#passport-world-percent");
    const contEl = q("#passport-continent-count");
    const barEl = q("#passport-world-bar");
    const sinceEl = q("#passport-since-year");
    const nameEl = q("#passport-pilot-name");
    const avatarEl = q("#passport-pilot-avatar");
    const rankEl = q("#passport-pilot-rank");
    const mrzEl = q("#passport-mrz");

    const isDarkTheme = document.documentElement.classList.contains("dark");

    if (countEl) {
      countEl.textContent = passport.count;
      const countCard = countEl.parentElement;
      if (countCard) {
        countCard.onclick = () => window.filterPassportByContinent(null, true);
        countCard.className = `rounded-2xl p-3.5 cursor-pointer transition-all hover:-translate-y-0.5 shadow-sm dark:shadow-none ${
          window.currentPassportContinentFilter === null
            ? "bg-amber-500/15 border-2 border-amber-500/70 dark:border-amber-400/60 shadow-md shadow-amber-500/10"
            : "bg-white/75 hover:bg-white dark:bg-white/5 dark:hover:bg-white/10 border border-amber-600/20 dark:border-amber-500/20"
        }`;
      }
    }

    if (percentEl) percentEl.textContent = `${passport.worldPercent.replace(".", ",")}%`;
    if (contEl) contEl.textContent = `${passport.continentsCount} / 7`;
    if (barEl) barEl.style.width = `${Math.max(2, parseFloat(passport.worldPercent))}%`;
    if (sinceEl) sinceEl.textContent = passport.firstYear;

    const nickInput = document.getElementById("profile-username")?.value?.trim();
    const avatarInput = document.getElementById("profile-avatar")?.value;
    const rankHeader = document.getElementById("profile-header-status")?.textContent?.trim();

    const pilotName = nickInput || (getTranslation("wrapped.defaultPilot") || "AvioSphere Pilot");
    if (nameEl) nameEl.textContent = pilotName;
    if (avatarEl && avatarInput) avatarEl.textContent = avatarInput;
    if (rankEl && rankHeader) rankEl.textContent = rankHeader;

    // 2. Authentische 2-zeilige MRZ (ohne < im JS-String, verhindert jeden Parser-Konflikt)
    if (mrzEl) {
      const cleanPilot = pilotName.toUpperCase().replace(/[^A-Z0-9]/g, "_") || "PILOT";
      const ctryStr = String(passport.count).padStart(3, "0");
      const fltsStr = String(passport.totalFlightsCount).padStart(4, "0");

      const rawLine1 = ("P_AVIOSPHERE__" + cleanPilot + "_".repeat(44)).substring(0, 42);
      const rawLine2 = (
        "PASS_" + ctryStr + "CTRY__" + fltsStr + "FLTS__" + passport.continentsCount + "CONT__" + passport.firstYear + "_".repeat(44)
      ).substring(0, 42);

      mrzEl.innerHTML = rawLine1.replace(/_/g, "&lt;") + "<br>" + rawLine2.replace(/_/g, "&lt;");
    }

    // 3. Klickbare Kontinente-Kacheln rendern
    const contDefs = [
      { key: "Europa", i18n: "passport.contEurope" },
      { key: "Asien", i18n: "passport.contAsia" },
      { key: "Nordamerika", i18n: "passport.contNorthAmerica" },
      { key: "Südamerika", i18n: "passport.contSouthAmerica" },
      { key: "Afrika", i18n: "passport.contAfrica" },
      { key: "Ozeanien", i18n: "passport.contOceania" },
      { key: "Antarktis", i18n: "passport.contAntarctica" },
    ];

    const contGrid = q("#passport-continents-grid");
    if (contGrid) {
      contGrid.innerHTML = contDefs
        .map((c) => {
          const cCount = passport.continentCountries[c.key] ? passport.continentCountries[c.key].size : 0;
          const visited = cCount > 0;
          const isSelected = window.currentPassportContinentFilter === c.key;
          const label = getTranslation(c.i18n) || c.key;

          if (!visited) {
            return `
              <div class="flex items-center justify-between px-3 py-2.5 rounded-xl border bg-slate-900/5 dark:bg-white/5 border-slate-900/10 dark:border-white/5 text-slate-400 dark:text-white/35 opacity-60 cursor-not-allowed">
                <div class="flex items-center gap-2 min-w-0">
                  <span class="text-sm">🔒</span>
                  <span class="text-xs font-bold truncate">${label}</span>
                </div>
                <span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-900/10 dark:bg-black/30 text-slate-500 dark:text-white/40">0</span>
              </div>
            `;
          }

          return `
            <button type="button" onclick="window.filterPassportByContinent('${c.key}', true)"
                    class="flex items-center justify-between px-3 py-2.5 rounded-xl border transition-all cursor-pointer hover:-translate-y-0.5 text-left ${
                      isSelected
                        ? "bg-amber-500/20 border-2 border-amber-500 dark:border-amber-400 text-amber-950 dark:text-white shadow-md shadow-amber-500/15"
                        : "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-600/30 dark:border-emerald-400/30 text-emerald-950 dark:text-white"
                    }">
              <div class="flex items-center gap-2 min-w-0">
                <span class="text-sm">${isSelected ? "🎯" : "✅"}</span>
                <span class="text-xs font-bold truncate ${isSelected ? "text-amber-900 dark:text-amber-300" : ""}">${label}</span>
              </div>
              <span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-white/70 dark:bg-black/30 ${
                isSelected ? "text-amber-800 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300"
              }">${cCount}</span>
            </button>
          `;
        })
        .join("");
    }

    // 4. Länder-Stempel-Karten rendern (gefiltert nach Kontinent oder Alle)
    const gridEl = q("#passport-countries-grid");
    if (gridEl) {
      let countriesToShow = passport.countries;
      let activeFilterLabel = "";

      if (window.currentPassportContinentFilter) {
        countriesToShow = passport.countries.filter(
          (c) => typeof countryToContinent !== "undefined" && countryToContinent[c.code] === window.currentPassportContinentFilter
        );
        const foundDef = contDefs.find((d) => d.key === window.currentPassportContinentFilter);
        activeFilterLabel = foundDef ? getTranslation(foundDef.i18n) || foundDef.key : window.currentPassportContinentFilter;
      }

      // Überschrift über den Stempeln dynamisch aktualisieren (inkl. "Alle anzeigen"-Reset-Button)
      const stampsHeaderEl = gridEl.previousElementSibling;
      if (stampsHeaderEl) {
        const baseTitle = getTranslation("passport.stampsTitle") || "Gesammelte Länder-Stempel";
        const showAllTxt = getTranslation("passport.showAll") || "Alle ({count})";
        if (window.currentPassportContinentFilter) {
          stampsHeaderEl.innerHTML = `
            <div class="flex items-center justify-between w-full">
              <span class="flex items-center gap-1.5">
                <span class="material-symbols-outlined text-[14px] text-amber-600 dark:text-amber-400">approval</span>
                <span>${baseTitle} • <strong class="text-amber-700 dark:text-amber-300">${activeFilterLabel} (${countriesToShow.length})</strong></span>
              </span>
              <button type="button" onclick="window.filterPassportByContinent(null, false)" class="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 dark:bg-white/10 dark:hover:bg-white/20 text-[10px] font-extrabold text-amber-800 dark:text-amber-300 border border-amber-600/30 dark:border-amber-400/30 transition-all">
                ${showAllTxt.replace("{count}", passport.count)} ✕
              </button>
            </div>
          `;
        } else {
          stampsHeaderEl.innerHTML = `
            <span class="material-symbols-outlined text-[14px] text-amber-600 dark:text-amber-400">approval</span>
            <span>${baseTitle} (${passport.count})</span>
          `;
        }
      }

      if (countriesToShow.length === 0) {
        gridEl.innerHTML = `<span class="col-span-full text-xs text-slate-500 dark:text-indigo-200/60 italic">${getTranslation("stats.noData") || "-"}</span>`;
      } else {
        const flightsLabelTpl = getTranslation("passport.flightsCount") || "{count} Flüge";
        const firstEntryLabel = getTranslation("passport.firstEntry") || "Ersteinreise";
        const stampMode = isDarkTheme ? "dark" : "light";

        gridEl.innerHTML = countriesToShow
          .map((c) => {
            const flightsLabel = flightsLabelTpl.replace("{count}", c.flights.length);
            const stampSvg = window.generatePassportStampSvg(c, stampMode);

            // Datum der Ersteinreise für den kleinen Hinweis unter dem Stempel
            let firstDateStr = "";
            if (Array.isArray(c.flights) && c.flights.length > 0) {
              const sorted = c.flights.filter((f) => f.date).sort((a, b) => new Date(a.date) - new Date(b.date));
              if (sorted.length > 0) {
                firstDateStr = new Date(sorted[0].date).toLocaleDateString();
              }
            }

            return `
              <button onclick="viewLogbookDetails('country', '${c.code}')" 
                      class="flex flex-col items-center justify-between p-3 rounded-2xl bg-[#fffdf8] hover:bg-white dark:bg-[#111936]/75 dark:hover:bg-white/10 border border-amber-900/15 hover:border-amber-600/50 dark:border-amber-400/15 dark:hover:border-amber-400/50 transition-all text-center group shadow-sm hover:-translate-y-0.5 relative overflow-hidden">
                <div class="flex items-center justify-between w-full mb-1 px-0.5">
                  ${c.flagHtml}
                  <span class="text-[10px] font-bold text-slate-600 dark:text-indigo-200/70 group-hover:text-amber-700 dark:group-hover:text-amber-300 transition-colors">${flightsLabel}</span>
                </div>
                <div class="w-full py-1 transition-transform duration-300 group-hover:scale-105">
                  ${stampSvg}
                </div>
                ${
                  firstDateStr
                    ? `<div class="w-full mt-1 pt-1 border-t border-amber-900/10 dark:border-white/10 text-[9px] font-semibold text-slate-500 dark:text-indigo-300/60 tracking-wide">
                         ${firstEntryLabel}: <span class="font-mono font-bold text-slate-700 dark:text-indigo-200/80">${firstDateStr}</span>
                       </div>`
                    : ""
                }
              </button>
            `;
          })
          .join("");
      }
    }
  };

  if (Array.isArray(flightsInput)) {
    processRender(flightsInput);
  } else if (typeof getFlights === "function") {
    getFlights().then((f) => processRender(f || []));
  }
};

// 🎨 Stempel automatisch neu färben, wenn im Profil zwischen Light- und Dark-Mode gewechselt wird
if (typeof MutationObserver !== "undefined" && !window._passportThemeObserverBound) {
  window._passportThemeObserverBound = true;
  new MutationObserver(() => {
    const contPassport = document.getElementById("passport-grid-container");
    if (contPassport && !contPassport.classList.contains("hidden") && typeof window.renderPassportView === "function") {
      window.renderPassportView();
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
}

/**
 * Hauptfunktion zum Aufbereiten der Flugdaten und Aktualisieren der Charts.
 * @param {Array<Object>} allFlights - Das Array mit allen Flug-Objekten.
 * @param {string} timeframe - Entweder 'year' oder 'month'.
 */
function updateCharts(allFlights, timeframe = "year") {
  if (!allFlights || allFlights.length === 0) {
    if (flightsChartInstance) flightsChartInstance.destroy();
    if (distanceChartInstance) distanceChartInstance.destroy();
    if (timeChartInstance) timeChartInstance.destroy();
    return;
  }

  const aggregatedData = {};

  allFlights.forEach((flight) => {
    const key =
      timeframe === "year"
        ? flight.date.substring(0, 4)
        : flight.date.substring(0, 7);
        
    if (!aggregatedData[key]) {
      aggregatedData[key] = { count: 0, distance: 0, time: 0 };
    }
    
    const flightMinutes = parseFlightTimeToMinutes(flight);

    aggregatedData[key].count++;
    aggregatedData[key].distance += (flight.distance || 0);
    aggregatedData[key].time += Math.round(flightMinutes);
  });

  const sortedLabels = Object.keys(aggregatedData).sort();

  const flightsData = sortedLabels.map((label) => aggregatedData[label].count);
  const distanceData = sortedLabels.map((label) => aggregatedData[label].distance);
  
  // Umrechnung für die Anzeige im Chart
  const timeData = sortedLabels.map((label) => {
    return parseFloat((aggregatedData[label].time / 60).toFixed(2));
  });

  renderAllCharts(sortedLabels, flightsData, distanceData, timeData);

  const btnYear = document.getElementById("chart-view-year");
  const btnMonth = document.getElementById("chart-view-month");
  if(btnYear) btnYear.classList.toggle("active", timeframe === "year");
  if(btnMonth) btnMonth.classList.toggle("active", timeframe === "month");
}

/**
 * Zeichnet alle Diagramme basierend auf den aufbereiteten Daten.
 */
function renderAllCharts(labels, flightsData, distanceData, timeData) {
  if (flightsChartInstance) flightsChartInstance.destroy();
  if (distanceChartInstance) distanceChartInstance.destroy();
  if (timeChartInstance) timeChartInstance.destroy();

  const isDarkMode = document.documentElement.classList.contains("dark");
  const gridColor = isDarkMode
    ? "rgba(255, 255, 255, 0.1)"
    : "rgba(0, 0, 0, 0.1)";
  const labelColor = isDarkMode ? "#d1d5db" : "#374151";

  // 1. Flüge pro Zeitraum (Balkendiagramm)
  flightsChartInstance = new Chart(document.getElementById("flightsChart"), {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: getTranslation("charts.labelFlights"),
          data: flightsData,
          backgroundColor: "rgba(79, 70, 229, 0.8)",
          borderColor: "rgba(79, 70, 229, 1)",
          borderWidth: 1,
        },
      ],
    },
    options: {
      scales: {
        y: { beginAtZero: true, ticks: { color: labelColor }, grid: { color: gridColor } },
        x: { ticks: { color: labelColor }, grid: { color: gridColor } },
      },
    },
  });

  // 2. Distanz pro Zeitraum (Liniendiagramm)
  distanceChartInstance = new Chart(document.getElementById("distanceChart"), {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: getTranslation("charts.labelDistance"),
          data: distanceData,
          fill: false,
          borderColor: "rgba(22, 163, 74, 1)",
          tension: 0.1,
        },
      ],
    },
    options: {
      scales: {
        y: { beginAtZero: true, ticks: { color: labelColor }, grid: { color: gridColor } },
        x: { ticks: { color: labelColor }, grid: { color: gridColor } },
      },
    },
  });

  // 3. Flugzeit pro Zeitraum (Liniendiagramm)
  timeChartInstance = new Chart(document.getElementById("timeChart"), {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: getTranslation("charts.labelDuration"),
          data: timeData, // Y-Achse ist jetzt in Dezimal-Stunden
          fill: false,
          borderColor: "rgba(219, 39, 119, 1)",
          tension: 0.1,
        },
      ],
    },
    options: {
      scales: {
        y: { beginAtZero: true, ticks: { color: labelColor }, grid: { color: gridColor } },
        x: { ticks: { color: labelColor }, grid: { color: gridColor } },
      },
      plugins: {
        tooltip: {
          callbacks: {
            label: function (context) {
              let label = context.dataset.label || "";
              if (label) label += ": ";
              
              // HIER IST DER TOOLTIP-FIX: Rechnet Dezimal-Stunden zurück in Stunden und saubere Minuten
              const totalHoursDecimal = context.parsed.y;
              const hours = Math.floor(totalHoursDecimal);
              const minutes = Math.round((totalHoursDecimal - hours) * 60);

              return getTranslation("charts.tooltipLabel")
                .replace("{label}", label)
                .replace("{hours}", hours)
                .replace("{minutes}", minutes);
            },
          },
        },
      },
    },
  });
}

// DRUCKEN
// =================================================================
// 🗺️ DRUCK-HELFER: 2D-VEKTORKARTE (INLINE SVG) MIT ECHTEM GPS-TRACK
// =================================================================

async function ensurePrintGeoJson() {
  if (typeof countriesGeoJSON !== "undefined" && countriesGeoJSON && countriesGeoJSON.features) {
    return countriesGeoJSON;
  }
  if (window._printWorldGeoJson) return window._printWorldGeoJson;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      "https://raw.githubusercontent.com/johan/world.geo.json/master/countries.geo.json",
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      window._printWorldGeoJson = data;
      if (typeof countriesGeoJSON !== "undefined") countriesGeoJSON = data;
      return data;
    }
  } catch (e) {
    console.warn("GeoJSON für Druck-Karte nicht geladen, nutze Fallback ohne Umrisse:", e);
  }
  return null;
}

/**
 * Berechnet eine gekrümmte Großkreis-Route (Orthodrome) zwischen zwei Koordinaten
 */
function buildGreatCirclePoints(lat1, lon1, lat2, lon2, segments = 36) {
  const toRad = (d) => (d * Math.PI) / 180;
  const toDeg = (r) => (r * 180) / Math.PI;

  const phi1 = toRad(lat1), lam1 = toRad(lon1);
  const phi2 = toRad(lat2), lam2 = toRad(lon2);

  const sinDphi = Math.sin((phi2 - phi1) / 2);
  const sinDlam = Math.sin((lam2 - lam1) / 2);
  const a = sinDphi * sinDphi + Math.cos(phi1) * Math.cos(phi2) * sinDlam * sinDlam;
  const delta = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));

  if (delta < 0.0001) return [[lat1, lon1], [lat2, lon2]];

  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const A = Math.sin((1 - f) * delta) / Math.sin(delta);
    const B = Math.sin(f * delta) / Math.sin(delta);
    const x = A * Math.cos(phi1) * Math.cos(lam1) + B * Math.cos(phi2) * Math.cos(lam2);
    const y = A * Math.cos(phi1) * Math.sin(lam1) + B * Math.cos(phi2) * Math.sin(lam2);
    const z = A * Math.sin(phi1) + B * Math.sin(phi2);
    pts.push([toDeg(Math.atan2(z, Math.sqrt(x * x + y * y))), toDeg(Math.atan2(y, x))]);
  }
  return pts;
}

/**
 * Erzeugt eine gestochen scharfe 2D-Vektorkarte (SVG) für einen einzelnen Flug
 */
function generateFlightRouteSvg(flight, geoJson) {
  const depAirport = window.airportData?.[flight.departure];
  const arrAirport = window.airportData?.[flight.arrival];

  const depLat = parseFloat(flight.depLat ?? depAirport?.lat);
  const depLon = parseFloat(flight.depLon ?? depAirport?.lon);
  const arrLat = parseFloat(flight.arrLat ?? arrAirport?.lat);
  const arrLon = parseFloat(flight.arrLon ?? arrAirport?.lon);

  if ([depLat, depLon, arrLat, arrLon].some((v) => isNaN(v))) return "";

  const W = 680;
  const H = 230;
  const mercY = (lat) => {
    const clamped = Math.max(-80, Math.min(80, lat));
    return Math.log(Math.tan(Math.PI / 4 + ((clamped * Math.PI) / 180) / 2)) * (180 / Math.PI);
  };

  // 1. Echten GPS-Track (Array oder JSON-String) oder Großkreis verwenden
  let parsedTrack = flight.gps_track;
  if (typeof parsedTrack === "string") {
    try { parsedTrack = JSON.parse(parsedTrack); } catch (e) { parsedTrack = null; }
  }
  const hasRealGps = Array.isArray(parsedTrack) && parsedTrack.length > 2;
  let rawPoints = [];

  if (hasRealGps) {
    const track = parsedTrack.filter((p) => Array.isArray(p) && p.length >= 2 && !isNaN(p[0]) && !isNaN(p[1]));
    const maxPts = 110;
    if (track.length > maxPts) {
      const step = (track.length - 1) / (maxPts - 1);
      for (let i = 0; i < maxPts; i++) {
        rawPoints.push(track[Math.round(i * step)]);
      }
    } else {
      rawPoints = track;
    }
  } else {
    rawPoints = buildGreatCirclePoints(depLat, depLon, arrLat, arrLon, 36);
  }

  if (rawPoints.length < 2) {
    rawPoints = buildGreatCirclePoints(depLat, depLon, arrLat, arrLon, 36);
  }

  // 2. Datumsgrenze (Antimeridian) sauber abfangen (z.B. Transpazifik-Flüge)
  let crossesDateline = false;
  for (let i = 1; i < rawPoints.length; i++) {
    if (Math.abs(rawPoints[i][1] - rawPoints[i - 1][1]) > 180) {
      crossesDateline = true;
      break;
    }
  }
  const normLon = (lon) => (crossesDateline && lon < 0 ? lon + 360 : lon);

  const projPoints = rawPoints.map(([lat, lon]) => [normLon(lon), mercY(lat)]);
  const startPt = [normLon(depLon), mercY(depLat)];
  const endPt = [normLon(arrLon), mercY(arrLat)];

  // 3. Bounding-Box mit harmonischem Seitenverhältnis berechnen
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  [...projPoints, startPt, endPt].forEach(([x, y]) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  });

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  let spanX = Math.max(maxX - minX, 8) * 1.45;
  let spanY = Math.max(maxY - minY, 4) * 1.55;

  const targetRatio = W / H;
  if (spanX / spanY > targetRatio) {
    spanY = spanX / targetRatio;
  } else {
    spanX = spanY * targetRatio;
  }

  const viewMinX = cx - spanX / 2;
  const viewMaxX = cx + spanX / 2;
  const viewMinY = cy - spanY / 2;
  const viewMaxY = cy + spanY / 2;

  const toSvgX = (x) => ((x - viewMinX) / spanX) * W;
  const toSvgY = (y) => ((viewMaxY - y) / spanY) * H;

  // 4. Dezentes Koordinaten-Gitter zeichnen
  const gridStep = spanX > 80 ? 20 : spanX > 30 ? 10 : 5;
  let gridLines = "";
  const startLonGrid = Math.floor(viewMinX / gridStep) * gridStep;
  for (let lon = startLonGrid; lon <= viewMaxX; lon += gridStep) {
    const gx = toSvgX(lon).toFixed(1);
    gridLines += `<line x1="${gx}" y1="0" x2="${gx}" y2="${H}" stroke="#dbe6f2" stroke-width="0.8" stroke-dasharray="3 3"/>`;
  }
  const startLatGrid = Math.max(-75, Math.floor(Math.min(depLat, arrLat) / gridStep) * gridStep - gridStep * 4);
  const endLatGrid = Math.min(75, Math.ceil(Math.max(depLat, arrLat) / gridStep) * gridStep + gridStep * 4);
  for (let lat = startLatGrid; lat <= endLatGrid; lat += gridStep) {
    const gy = toSvgY(mercY(lat));
    if (gy >= 0 && gy <= H) {
      gridLines += `<line x1="0" y1="${gy.toFixed(1)}" x2="${W}" y2="${gy.toFixed(1)}" stroke="#dbe6f2" stroke-width="0.8" stroke-dasharray="3 3"/>`;
    }
  }

  // 5. Landmassen & Grenzen aus GeoJSON rendern (mit schnellem Viewport-Culling)
  let landPaths = "";
  if (geoJson && Array.isArray(geoJson.features)) {
    const offsets = crossesDateline ? [0, 360] : (viewMinX < -180 ? [-360, 0] : viewMaxX > 180 ? [0, 360] : [0]);

    const renderRing = (ring, lonOffset) => {
      let rMinX = Infinity, rMaxX = -Infinity, rMinY = Infinity, rMaxY = -Infinity;
      const coords = [];
      for (let i = 0; i < ring.length; i++) {
        const x = ring[i][0] + lonOffset;
        const y = mercY(ring[i][1]);
        if (x < rMinX) rMinX = x;
        if (x > rMaxX) rMaxX = x;
        if (y < rMinY) rMinY = y;
        if (y > rMaxY) rMaxY = y;
        coords.push([x, y]);
      }
      if (rMaxX < viewMinX || rMinX > viewMaxX || rMaxY < viewMinY || rMinY > viewMaxY) {
        return "";
      }
      let d = "";
      for (let i = 0; i < coords.length; i++) {
        const sx = toSvgX(coords[i][0]).toFixed(1);
        const sy = toSvgY(coords[i][1]).toFixed(1);
        d += (i === 0 ? "M" : "L") + sx + " " + sy;
      }
      return d + "Z ";
    };

    geoJson.features.forEach((feat) => {
      const geom = feat.geometry;
      if (!geom || !geom.coordinates) return;
      let dFeature = "";
      offsets.forEach((off) => {
        if (geom.type === "Polygon") {
          geom.coordinates.forEach((ring) => { dFeature += renderRing(ring, off); });
        } else if (geom.type === "MultiPolygon") {
          geom.coordinates.forEach((poly) => {
            poly.forEach((ring) => { dFeature += renderRing(ring, off); });
          });
        }
      });
      if (dFeature) {
        landPaths += `<path d="${dFeature}" fill="#ffffff" stroke="#cbd5e1" stroke-width="0.9" stroke-linejoin="round"/>`;
      }
    });
  }

  // 6. Flugpfad (Route)
  const routeColor = hasRealGps ? "#059669" : "#4f46e5";
  const routeD = projPoints
    .map(([x, y], idx) => `${idx === 0 ? "M" : "L"}${toSvgX(x).toFixed(1)} ${toSvgY(y).toFixed(1)}`)
    .join(" ");

  const sx1 = toSvgX(startPt[0]);
  const sy1 = toSvgY(startPt[1]);
  const sx2 = toSvgX(endPt[0]);
  const sy2 = toSvgY(endPt[1]);

  const clampX = (x) => Math.max(30, Math.min(W - 30, x));
  const clampY = (y) => (y < 28 ? y + 22 : y - 12);

  const badgeText = hasRealGps ? "GPS-TRACK" : "ROUTE";
  const badgeBg = hasRealGps ? "#d1fae5" : "#e0e7ff";
  const badgeColor = hasRealGps ? "#065f46" : "#3730a3";

  return `
    <div style="margin: 14px 0; border-radius: 14px; overflow: hidden; border: 1px solid #cbd5e1; background: #eef4fa; page-break-inside: avoid; break-inside: avoid;">
      <svg viewBox="0 0 ${W} ${H}" width="100%" style="display: block; height: auto;" xmlns="http://www.w3.org/2000/svg">
        <rect width="${W}" height="${H}" fill="#eef4fa"/>
        ${gridLines}
        ${landPaths}
        <path d="${routeD}" fill="none" stroke="#ffffff" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>
        <path d="${routeD}" fill="none" stroke="${routeColor}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" ${hasRealGps ? "" : 'stroke-dasharray="6 4"'}/>
        <circle cx="${sx1.toFixed(1)}" cy="${sy1.toFixed(1)}" r="5.5" fill="#1e3a8a" stroke="#ffffff" stroke-width="2"/>
        <circle cx="${sx2.toFixed(1)}" cy="${sy2.toFixed(1)}" r="5.5" fill="${routeColor}" stroke="#ffffff" stroke-width="2"/>
        <g>
          <rect x="${(clampX(sx1) - 22).toFixed(1)}" y="${(clampY(sy1) - 11).toFixed(1)}" width="44" height="16" rx="4" fill="#1e293b" opacity="0.9"/>
          <text x="${clampX(sx1).toFixed(1)}" y="${clampY(sy1).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="9.5" font-weight="800">${flight.departure || ""}</text>
        </g>
        <g>
          <rect x="${(clampX(sx2) - 22).toFixed(1)}" y="${(clampY(sy2) - 11).toFixed(1)}" width="44" height="16" rx="4" fill="${routeColor}" opacity="0.95"/>
          <text x="${clampX(sx2).toFixed(1)}" y="${clampY(sy2).toFixed(1)}" text-anchor="middle" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="9.5" font-weight="800">${flight.arrival || ""}</text>
        </g>
        <g>
          <rect x="${W - 86}" y="10" width="76" height="18" rx="9" fill="${badgeBg}" stroke="${badgeColor}" stroke-opacity="0.25" stroke-width="1"/>
          <text x="${W - 48}" y="22" text-anchor="middle" fill="${badgeColor}" font-family="Inter, Arial, sans-serif" font-size="8.5" font-weight="800" letter-spacing="0.8">${badgeText}</text>
        </g>
      </svg>
    </div>
  `;
}

/**
 * 🛂 Baut Seite 2 des Passports: Echte Reisepass-Stempel-Seite auf hellem Pass-Papier
 */
function buildPassportStampsPageHtml(passport) {
  if (!passport || !Array.isArray(passport.countries) || passport.countries.length === 0) return "";

  const stampsTitle = getTranslation("passport.stampsTitle") || "Gesammelte Länder-Stempel";
  const countriesLabel = getTranslation("passport.countries") || "Länder";
  const worldShareLabel = getTranslation("passport.worldShare") || "der Welt";
  const continentsLabel = getTranslation("passport.continents") || "Kontinente";
  const pctNum = Math.max(2, parseFloat(passport.worldPercent) || 0);
  const pctStr = String(passport.worldPercent).replace(".", ",");

  const stampCardsHtml = passport.countries
    .map((c) => {
      const flagImg =
        c.code && c.code.length === 2 && c.code !== "XX"
          ? `<img src="https://flagcdn.com/w40/${c.code.toLowerCase()}.png" class="print-flag-img" style="border-radius: 3px; border: 1px solid rgba(0,0,0,0.12); flex-shrink: 0;" alt="${c.code}">`
          : `<span style="font-size: 13px; line-height: 1;">🌍</span>`;
      const stampSvg = window.generatePassportStampSvg(c, "print");

      return `
        <div style="background: #fffdf8; border: 1px solid #e7e2d5; border-radius: 10px; padding: 6px 8px 4px 8px; display: flex; flex-direction: column; align-items: center; justify-content: space-between; page-break-inside: avoid; break-inside: avoid; position: relative;">
          <div style="position: absolute; top: 5px; left: 6px; z-index: 2;">
            ${flagImg}
          </div>
          <div style="width: 100%; padding-top: 6px;">
            ${stampSvg}
          </div>
        </div>
      `;
    })
    .join("");

  return `
    <table class="print-table" role="presentation" style="width: 100%; border-collapse: collapse; page-break-before: always !important;">
      <tr>
        <td style="width: 100%; vertical-align: top; padding: 0;">
          <div class="print-flight-entry" style="font-family: 'Inter', Arial, sans-serif; color: #1e293b; padding: 14px; background: #faf7f0; border: 2px solid #e2dccb; border-radius: 18px;">
            
            <!-- Header der Stempel-Seite -->
            <div style="display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #1e3a8a; padding-bottom: 8px; margin-bottom: 10px;">
              <div>
                <div style="font-size: 0.65rem; font-weight: 800; letter-spacing: 0.22em; text-transform: uppercase; color: #b45309;">VISAS • AVIOSPHERE PASSPORT</div>
                <h2 style="font-size: 1.4rem; font-weight: 900; color: #1e3a8a; margin: 2px 0 0 0;">${stampsTitle}</h2>
              </div>
              <div style="text-align: right; font-size: 0.76rem; font-weight: 700; color: #475569;">
                <span style="color: #b45309; font-weight: 900;">${passport.count} ${countriesLabel}</span> • ${pctStr}% ${worldShareLabel} • ${passport.continentsCount}/7 ${continentsLabel}
              </div>
            </div>

            <!-- Welt-Fortschrittsbalken -->
            <div style="width: 100%; height: 7px; background: #e5e0d3; border-radius: 999px; overflow: hidden; margin-bottom: 14px;">
              <div style="width: ${pctNum}%; height: 100%; background: linear-gradient(90deg, #f59e0b 0%, #06b6d4 55%, #10b981 100%);"></div>
            </div>

            <!-- 3-Spalten-Raster mit echten Tintenstempeln -->
            <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;">
              ${stampCardsHtml}
            </div>

          </div>
        </td>
      </tr>
    </table>
    <hr class="page-break">
  `;
}

// =================================================================
// 📖 DRUCKEN: PREMIUM BOARDING-PASS & PASSPORT PDF GENERATOR
// =================================================================
async function buildAndPrintHtml(flightsToPrint, title, passportMeta = null) {
  if (!flightsToPrint || flightsToPrint.length === 0) {
    showMessage(getTranslation("print.errorTitle"), getTranslation("print.errorNoFlights"), "error");
    return;
  }

  // GeoJSON einmalig vorab laden (für gestochen scharfe 2D-Karten auf jeder Seite)
  const worldGeoJson = await ensurePrintGeoJson();

  const sequencedFlights = resequenceAndAssignNumbers([...flightsToPrint]);

  const dateSortedFlights = [...sequencedFlights].sort(
    (a, b) => new Date(a.date) - new Date(b.date)
  );
  const firstDate = dateSortedFlights[0].date;
  const lastDate = dateSortedFlights[dateSortedFlights.length - 1].date;

  const sortKey = currentSort.key;
  const direction = currentSort.direction === "asc" ? 1 : -1;
  sequencedFlights.sort((a, b) => {
    const valA = a[sortKey];
    const valB = b[sortKey];
    let comparison = 0;
    if (typeof valA === "number") comparison = valA - valB;
    else if (sortKey === "date") comparison = new Date(a.date) - new Date(b.date);
    else comparison = (valA || "").localeCompare(valB || "");
    return comparison * direction;
  });

  const stats = calculateStatistics(sequencedFlights);
  const totalMinutes = sequencedFlights.reduce((sum, f) => sum + parseFlightTimeToMinutes(f), 0);
  const totalTimeStr = `${Math.floor(totalMinutes / 60)} ${getTranslation("units.hoursShort")} ${totalMinutes % 60} ${getTranslation("units.minutesShort")}`;

  let html = `
    <style>
      .print-cover-page, .print-flight-entry, .print-flight-entry * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        box-sizing: border-box;
      }
      #print-view-content .print-flight-entry img.print-airline-logo,
      .print-flight-entry img.print-airline-logo {
        width: 30px !important;
        height: 30px !important;
        max-width: 30px !important;
        max-height: 30px !important;
        object-fit: contain !important;
      }
      #print-view-content .print-flight-entry img.print-airline-logo-wide,
      .print-flight-entry img.print-airline-logo-wide {
        width: auto !important;
        height: 22px !important;
        max-width: 88px !important;
        max-height: 22px !important;
        object-fit: contain !important;
      }
      #print-view-content .print-flight-entry img.print-flag-img,
      .print-flight-entry img.print-flag-img {
        width: 22px !important;
        height: 15px !important;
        max-width: 22px !important;
        max-height: 15px !important;
        object-fit: cover !important;
      }
      #print-view-content .print-flight-entry img.print-aircraft-img,
      .print-flight-entry img.print-aircraft-img {
        width: 100% !important;
        height: 165px !important;
        max-height: 165px !important;
        object-fit: cover !important;
      }
      #print-view-content .print-flight-entry img.print-user-photo,
      .print-flight-entry img.print-user-photo {
        width: 100% !important;
        height: 165px !important;
        max-height: 165px !important;
        object-fit: cover !important;
      }
    </style>
  `;

  // 1. DECKBLATT (Passport-Modus oder Standard-Flugbuch)
  if (passportMeta) {
    const { pilotName, passport, mrz1, mrz2, continentListHtml } = passportMeta;

    html += `
      <div class="print-cover-page" style="font-family: 'Inter', Arial, sans-serif; padding: 1.5rem; text-align: center; min-height: 235mm; display: flex; flex-direction: column; justify-content: space-between; border: 2px solid #e2e8f0; border-radius: 20px; background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);">
        <div style="margin-top: 3rem;">
          <p style="font-size: 0.75rem; font-weight: 800; letter-spacing: 0.3em; color: #64748b; margin-bottom: 0.6rem; text-transform: uppercase;">${getTranslation("passport.docType") || "OFFIZIELLER LUFTFAHRT-REISEPASS"}</p>
          <h1 style="font-size: 2.6rem; font-weight: 900; color: #1e3a8a; margin: 0 0 1.2rem 0; letter-spacing: -0.02em;">AvioSphere Passport</h1>
          <div style="width: 4.5rem; height: 4.5rem; background: #dbeafe; color: #1e3a8a; border-radius: 1.25rem; display: flex; align-items: center; justify-content: center; font-size: 2.2rem; margin: 0 auto 2rem auto; border: 1px solid #bfdbfe;">🛂</div>
        </div>

        <div style="flex-grow: 1;">
          <h2 style="font-size: 1.65rem; font-weight: 800; color: #0f172a; margin-bottom: 0.4rem;">${pilotName}</h2>
          <p style="font-size: 1.15rem; font-weight: 700; color: #d97706; margin-bottom: 0.4rem;">${passport.count} ${getTranslation("passport.countries") || "Länder"} • ${passport.continentsCount}/7 ${getTranslation("passport.continents") || "Kontinente"}</p>
          <p style="font-size: 0.9rem; color: #64748b; margin-bottom: 2rem;">${sequencedFlights.length} ${getTranslation("stats.flights") || "Flüge"} • ${stats.totalDistance.toLocaleString("de-DE")} km • ${totalTimeStr}</p>
          
          <h3 style="font-size: 0.75rem; font-weight: 800; letter-spacing: 0.2em; color: #64748b; margin-bottom: 0.8rem; text-transform: uppercase;">${getTranslation("passport.continentsTitle") || "Bereiste Kontinente"}</h3>
          ${continentListHtml}
        </div>
        
        <div style="margin-bottom: 1rem; background: #f1f5f9; padding: 1rem 1.25rem; border-radius: 12px; border: 1px solid #cbd5e1;">
          <div style="font-family: 'Courier New', monospace; font-size: 0.85rem; line-height: 1.6; letter-spacing: 0.14em; color: #334155; text-align: left; overflow: hidden; white-space: nowrap;">
            ${mrz1}<br>${mrz2}
          </div>
        </div>
      </div>
    `;

    // 1b. SEITE 2: KOMPAKTE LÄNDER-STEMPEL-ÜBERSICHT (Alle Länder mit Flagge & Fluganzahl)
    html += buildPassportStampsPageHtml(passport);
  } else {
    html += `
      <div class="print-cover-page" style="font-family: 'Inter', Arial, sans-serif; padding: 1.5rem; text-align: center;">
        <h1 style="font-size: 2.5rem; font-weight: 800; color: #4F46E5; margin-top: 4rem;">${getTranslation("print.coverTitle")}</h1>
        <p style="font-size: 1.25rem; color: #374151; margin-bottom: 5rem;">${title}</p>
        
        <div style="text-align: left; max-width: 420px; margin: 0 auto; border-top: 2px solid #E5E7EB; padding-top: 2rem;">
          <h2 style="font-size: 1.4rem; font-weight: 700; color: #1F2937; margin-bottom: 1.5rem;">
            ${getTranslation("print.summaryFor").replace("{count}", sequencedFlights.length)}
          </h2>
          <p style="font-size: 1rem; margin-bottom: 0.5rem;"><strong>${getTranslation("print.dateRange")}:</strong> ${firstDate} – ${lastDate}</p>
          <p style="font-size: 1rem; margin-bottom: 0.5rem;"><strong>${getTranslation("print.totalDistance")}:</strong> ${stats.totalDistance.toLocaleString("de-DE")} km</p>
          <p style="font-size: 1rem; margin-bottom: 0.5rem;"><strong>${getTranslation("print.totalTime")}:</strong> ${totalTimeStr}</p>
          <p style="font-size: 1rem; margin-bottom: 0.5rem;"><strong>${getTranslation("print.totalCO2")}:</strong> ${stats.totalCO2.toLocaleString("de-DE")} kg CO₂</p>
        </div>
      </div>
    `;
  }

  const fmtTs = (ts) => {
    if (!ts) return null;
    const d = new Date(ts * 1000);
    return d.getHours().toString().padStart(2, "0") + ":" + d.getMinutes().toString().padStart(2, "0");
  };

  // 2. EINZELNE FLUGSEITEN IM PREMIUM BOARDING-PASS & ATLAS DESIGN
  sequencedFlights.forEach((flight, index) => {
    const depCode = flight.departure || "---";
    const arrCode = flight.arrival || "---";
    const depName = flight.depName || (window.airportData?.[depCode]?.name) || depCode;
    const arrName = flight.arrName || (window.airportData?.[arrCode]?.name) || arrCode;

    const depCC = typeof window.getAirportCountryCode === "function" ? window.getAirportCountryCode(depCode) : null;
    const arrCC = typeof window.getAirportCountryCode === "function" ? window.getAirportCountryCode(arrCode) : null;
    const depFlagImg = depCC ? `<img src="https://flagcdn.com/w40/${depCC.toLowerCase()}.png" class="print-flag-img" style="border-radius: 3px; vertical-align: middle; margin-right: 6px; border: 1px solid rgba(0,0,0,0.1);" alt="">` : "";
    const arrFlagImg = arrCC ? `<img src="https://flagcdn.com/w40/${arrCC.toLowerCase()}.png" class="print-flag-img" style="border-radius: 3px; vertical-align: middle; margin-left: 6px; border: 1px solid rgba(0,0,0,0.1);" alt="">` : "";

    // Einheitliches quadratisches Airline-Symbol bevorzugen (ersetzt alte breite Wortmarken)
    let resolvedAirlineLogo = flight.airline_logo || null;
    let isSquareLogo = Boolean(resolvedAirlineLogo && resolvedAirlineLogo.includes("images.kiwi.com/airlines/"));

    if (!isSquareLogo) {
      let iata = "";
      if (flight.airline && typeof window.AIRLINE_MAPPING !== "undefined") {
        const cleanAir = flight.airline.trim().toLowerCase();
        const hit = Object.values(window.AIRLINE_MAPPING).find(
          (m) => m.name.toLowerCase() === cleanAir || (m.iata && m.iata.toLowerCase() === cleanAir)
        );
        if (hit && hit.iata) iata = hit.iata;
      }
      if (!iata && flight.flightNumber) {
        const m = flight.flightNumber.trim().toUpperCase().match(/^([A-Z]{2}|[A-Z]\d|\d[A-Z])\d+/);
        if (m) iata = m[1];
      }
      if (iata) {
        resolvedAirlineLogo = `https://images.kiwi.com/airlines/128x128/${iata}.png`;
        isSquareLogo = true;
      }
    }

    const logoClass = isSquareLogo ? "print-airline-logo" : "print-airline-logo-wide";
    const airlineLogoHtml = resolvedAirlineLogo
      ? `<img src="${resolvedAirlineLogo}" class="${logoClass}" style="background: #ffffff; padding: 3px; border-radius: 7px; border: 1px solid #e2e8f0; display: block; flex-shrink: 0;" onerror="this.style.display='none'" alt="">`
      : "";

    const tripBadgeHtml = flight.trips && flight.trips.name
      ? `<span style="display: inline-block; white-space: nowrap; flex-shrink: 0; background: #f3e8ff; color: #6b21a8; border: 1px solid #d8b4fe; font-size: 0.72rem; font-weight: 700; padding: 3px 10px; border-radius: 999px; margin-left: 8px;">🏝️ ${flight.trips.name}</span>`
      : "";

    const classBadgeHtml = flight.class
      ? `<span style="display: inline-block; background: #e0e7ff; color: #3730a3; font-size: 0.7rem; font-weight: 800; padding: 3px 9px; border-radius: 6px; text-transform: uppercase; letter-spacing: 0.06em;">${flight.class}</span>`
      : "";

    const depTime = fmtTs(flight.dep_actual_ts || flight.dep_estimated_ts || flight.dep_time_ts);
    const arrTime = fmtTs(flight.arr_actual_ts || flight.arr_estimated_ts || flight.arr_time_ts);
    const depGateInfo = [flight.dep_terminal ? `T${flight.dep_terminal}` : "", flight.dep_gate ? `Gate ${flight.dep_gate}` : ""].filter(Boolean).join(" • ");
    const arrGateInfo = [flight.arr_terminal ? `T${flight.arr_terminal}` : "", flight.arr_gate ? `Gate ${flight.arr_gate}` : ""].filter(Boolean).join(" • ");

    const mapSvgHtml = generateFlightRouteSvg(flight, worldGeoJson);

    const co2Val = flight.co2_kg ? `${flight.co2_kg.toLocaleString("de-DE")} kg` : "-";
    const co2Color = flight.co2_compensated ? "#059669" : "#ea580c";
    const co2Badge = flight.co2_compensated
      ? `<div style="font-size: 0.65rem; font-weight: 800; color: #059669; margin-top: 2px;">🌱 ${getTranslation("co2.neutral") || "Klimaneutral"}</div>`
      : "";

    const aircraftPhotoHtml = flight.planespotters_url
      ? `
        <div style="margin-top: 12px; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; position: relative; page-break-inside: avoid; break-inside: avoid;">
          <img src="${flight.planespotters_url}" class="print-aircraft-img" style="display: block;" alt="Aircraft">
          <div style="background: #f8fafc; padding: 5px 12px; font-size: 0.68rem; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0;">
            <span><strong>${flight.aircraftType || "-"}</strong> ${flight.registration ? `• ${flight.registration}` : ""}</span>
            <span>📸 Planespotters.net / ${flight.planespotters_photographer || "-"}</span>
          </div>
        </div>
      `
      : "";

    const notesHtml = flight.notes && flight.notes.trim() !== ""
      ? `
        <div style="margin-top: 12px; background: #fffbeb; border-left: 4px solid #f59e0b; padding: 10px 14px; border-radius: 0 10px 10px 0; page-break-inside: avoid; break-inside: avoid;">
          <div style="font-size: 0.68rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #b45309; margin-bottom: 3px;">${getTranslation("logbook.flightEntryNotes") || "Notizen"}</div>
          <p style="margin: 0; font-size: 0.85rem; color: #334155; font-style: italic; white-space: pre-wrap; line-height: 1.45;">${flight.notes}</p>
        </div>
      `
      : "";

    // 🛂 Individueller Einreise-Stempel für genau diesen Flug (Zielland, Ziel-Airport & exaktes Flugdatum)
    let flightEntryStampHtml = "";
    if (arrCC && typeof window.generatePassportStampSvg === "function") {
      const arrCountryName = typeof window.getCountryName === "function" ? window.getCountryName(arrCC) : arrCC;
      const stampFooter = flight.flightNumber
        ? `ENTRY • ${flight.flightNumber}`
        : `ENTRY • #${flight.flightLogNumber}`;
      const stampSvg = window.generatePassportStampSvg(
        { code: arrCC, name: arrCountryName, airports: new Set([arrCode]), flights: [flight] },
        "print",
        {
          dateOverride: flight.date,
          airportOverride: arrCode,
          footerOverride: stampFooter,
          seedOffset: flight.flightLogNumber || index,
        }
      );
      flightEntryStampHtml = `
        <div style="width: 158px; flex-shrink: 0; padding: 2px;">
          ${stampSvg}
        </div>
      `;
    }

    // Notizen (links) und Einreise-Stempel (rechts) harmonisch in einer Zeile kombinieren
    const notesAndStampRowHtml =
      notesHtml || flightEntryStampHtml
        ? `
          <div style="margin-top: 12px; display: flex; align-items: center; justify-content: space-between; gap: 14px; page-break-inside: avoid; break-inside: avoid;">
            <div style="flex: 1; min-width: 0;">
              ${
                notesHtml
                  ? notesHtml.replace("margin-top: 12px;", "margin-top: 0;")
                  : `<div style="border-top: 1px dashed #cbd5e1; padding-top: 8px; font-size: 0.68rem; font-family: 'Courier New', monospace; color: #64748b; letter-spacing: 0.08em; text-transform: uppercase;">
                       IMMIGRATION ENTRY • ${depCode} ➔ ${arrCode} • #${flight.flightLogNumber}
                     </div>`
              }
            </div>
            ${flightEntryStampHtml}
          </div>
        `
        : "";
    
      // Nur echte, nicht-leere Foto-URLs anzeigen (behebt leere "MEINE FOTOS"-Überschrift bei #1)
    const validPhotos = Array.isArray(flight.photo_url)
      ? flight.photo_url.filter((u) => typeof u === "string" && u.trim() !== "")
      : [];

    let photosHtml = "";
    if (validPhotos.length > 0) {
      photosHtml = `
        <div style="margin-top: 12px;">
          <div style="font-size: 0.68rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; margin-bottom: 8px;">${getTranslation("boardingPass.myPhotos") || "Meine Fotos"}</div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
            ${validPhotos
              .map(
                (url) =>
                  `<div style="border-radius: 10px; overflow: hidden; border: 1px solid #e2e8f0; page-break-inside: avoid; break-inside: avoid;">
                     <img src="${url}" class="print-user-photo" alt="Flugfoto" style="display: block;">
                   </div>`
              )
              .join("")}
          </div>
        </div>
      `;
    }

    const flightEntryHtml = `
      <div class="print-flight-entry" style="font-family: 'Inter', Arial, sans-serif; color: #1e293b; padding: 4px 2px;">
        
        <!-- 1. BOARDING-PASS KOPFZEILE -->
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 16px; background: #1e293b; color: #ffffff; border-radius: 14px 14px 0 0;">
          <div style="display: flex; align-items: center; flex-wrap: nowrap; min-width: 0;">
            <span style="background: #4f46e5; color: #ffffff; font-size: 0.78rem; font-weight: 900; padding: 4px 10px; border-radius: 8px; letter-spacing: 0.05em; white-space: nowrap; flex-shrink: 0;">#${flight.flightLogNumber}</span>
            <span style="margin-left: 10px; font-size: 0.85rem; font-weight: 700; color: #e2e8f0; white-space: nowrap; flex-shrink: 0;">${flight.date || "-"}</span>
            ${tripBadgeHtml}
          </div>
          <div style="display: flex; align-items: center; gap: 10px; flex-shrink: 0;">
            ${airlineLogoHtml}
            <div style="text-align: right; line-height: 1.2;">
              <div style="font-size: 0.9rem; font-weight: 800; color: #ffffff; white-space: nowrap;">${flight.flightNumber || "-"}</div>
              <div style="font-size: 0.7rem; color: #94a3b8; white-space: nowrap;">${flight.airline || "-"}</div>
            </div>
          </div>
        </div>

        <!-- 2. ROUTEN-HEADER (START ➔ ZIEL) -->
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-top: none; border-radius: 0 0 14px 14px; padding: 18px 20px;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 12px;">
            
            <div style="flex: 1; text-align: left;">
              <div style="font-size: 2rem; font-weight: 900; color: #1e3a8a; letter-spacing: -0.03em; line-height: 1; display: flex; align-items: center;">
                ${depFlagImg}<span>${depCode}</span>
              </div>
              <div style="font-size: 0.78rem; font-weight: 600; color: #475569; margin-top: 4px;">${depName}</div>
              ${depTime || depGateInfo ? `<div style="font-size: 0.7rem; color: #64748b; margin-top: 3px;">${depTime ? `🕒 ${depTime}` : ""} ${depGateInfo ? `• ${depGateInfo}` : ""}</div>` : ""}
            </div>

            <div style="text-align: center; padding: 0 12px;">
              <div style="font-size: 1.4rem; color: #4f46e5; line-height: 1;">✈</div>
              <div style="width: 70px; height: 2px; background: #cbd5e1; margin: 6px auto;"></div>
              ${classBadgeHtml}
            </div>

            <div style="flex: 1; text-align: right;">
              <div style="font-size: 2rem; font-weight: 900; color: #1e3a8a; letter-spacing: -0.03em; line-height: 1; display: flex; align-items: center; justify-content: flex-end;">
                <span>${arrCode}</span>${arrFlagImg}
              </div>
              <div style="font-size: 0.78rem; font-weight: 600; color: #475569; margin-top: 4px;">${arrName}</div>
              ${arrTime || arrGateInfo ? `<div style="font-size: 0.7rem; color: #64748b; margin-top: 3px;">${arrTime ? `🕒 ${arrTime}` : ""} ${arrGateInfo ? `• ${arrGateInfo}` : ""}</div>` : ""}
            </div>

          </div>
        </div>

        <!-- 3. 2D-VEKTORKARTE MIT FLUGROUTE -->
        ${mapSvgHtml}

        <!-- 4. KENNZAHLEN-GRID (4 KACHELN) -->
        <div style="display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-top: 10px; page-break-inside: avoid; break-inside: avoid;">
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; text-align: center;">
            <div style="font-size: 0.62rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b;">${getTranslation("boardingPass.distance") || "Distanz"}</div>
            <div style="font-size: 0.95rem; font-weight: 900; color: #0f172a; margin-top: 3px;">${(flight.distance || 0).toLocaleString("de-DE")} km</div>
          </div>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; text-align: center;">
            <div style="font-size: 0.62rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b;">${getTranslation("boardingPass.flightTime") || "Flugzeit"}</div>
            <div style="font-size: 0.95rem; font-weight: 900; color: #4f46e5; margin-top: 3px;">${window.formatFlightDuration(flight)}</div>
          </div>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; text-align: center;">
            <div style="font-size: 0.62rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b;">${getTranslation("boardingPass.aircraft") || "Flugzeug"}</div>
            <div style="font-size: 0.88rem; font-weight: 900; color: #0f172a; margin-top: 3px;">${flight.aircraftType || "-"}</div>
            <div style="font-size: 0.68rem; font-weight: 700; color: #64748b;">${flight.registration || (flight.seatNumber ? `Seat ${flight.seatNumber}` : "-")}</div>
          </div>
          <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; text-align: center;">
            <div style="font-size: 0.62rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b;">CO₂</div>
            <div style="font-size: 0.95rem; font-weight: 900; color: ${co2Color}; margin-top: 3px;">${co2Val}</div>
            ${co2Badge}
          </div>
        </div>

        <!-- 5. FLUGZEUG-BANNER, NOTIZEN + EINREISE-STEMPEL & EIGENE FOTOS -->
        ${aircraftPhotoHtml}
        ${notesAndStampRowHtml}
        ${photosHtml}

      </div>
    `;

    html += `
      <table class="print-table" role="presentation" style="width: 100%; border-collapse: collapse; page-break-before: always !important;">
        <tr>
          <td style="width: 100%; vertical-align: top; padding: 0;">
            ${flightEntryHtml}
          </td>
        </tr>
      </table>
    `;

    if (index < sequencedFlights.length - 1) {
      html += '<hr class="page-break">';
    }
  });

  const printContainer = document.getElementById("print-view-content");
  printContainer.innerHTML = html;

  // Kurz warten (max. 2 Sekunden), bis Flaggen & Fotos im Druck-DOM geladen sind
  const imgs = Array.from(printContainer.querySelectorAll("img"));
  if (imgs.length > 0) {
    await Promise.race([
      Promise.all(
        imgs.map((img) =>
          img.complete
            ? Promise.resolve()
            : new Promise((resolve) => {
                img.onload = resolve;
                img.onerror = resolve;
              })
        )
      ),
      new Promise((resolve) => setTimeout(resolve, 2000)),
    ]);
  }

  if (typeof Capacitor !== "undefined" && Capacitor.isNativePlatform()) {
    showMessage(
      getTranslation("print.nativeTitle") || "PDF wird erstellt...",
      getTranslation("print.nativeMessage") || "Die App generiert das PDF. Bitte warten...",
      "info"
    );

    try {
      const { MyPrinter } = Capacitor.Plugins;
      if (!MyPrinter) throw new Error("Eigenes 'MyPrinter'-Plugin nicht auf Capacitor.Plugins gefunden.");
      MyPrinter.printHtml({ content: html, jobName: title }).catch((error) => {
        console.error("Fehler beim nativen Drucken:", error);
        showMessage(getTranslation("print.errorTitle"), getTranslation("print.errorNativeFailed"), "error");
      });
    } catch (e) {
      console.error("Eigenes 'MyPrinter'-Plugin konnte nicht geladen werden:", e);
      alert(getTranslation("print.pluginError") || "Die native Druckfunktion ist auf diesem Gerät nicht verfügbar. (Plugin-Fehler)");
    }
  } else {
    setTimeout(() => {
      window.print();
    }, 300);
  }
}

/**
 * NEU: Trigger-Funktion für den "Flüge"-Tab.
 * Liest die Filter aus und ruft die Kern-Druckfunktion auf.
 */
async function triggerPrintView_FlightsTab() {
  // ✅ 1. GATEKEEPER (Bleibt wie gehabt)
  if (currentUserSubscription === "free") {
    openPremiumModal("print");
    return;
  }

  // ✅ 2. DATENQUELLE BESTIMMEN (Hier ist die wichtige Änderung!)
  // Wir nehmen exakt das, was der User gerade in der Liste sieht.
  // Das respektiert AUTOMATISCH alle Filter (Reise, Suche, Datum, etc.).
  
  let flightsToPrint = [];

  // 'currentlyFilteredFlights' ist eine globale Variable aus app.js, 
  // die gesetzt wird, sobald ein Filter aktiv ist.
  if (typeof currentlyFilteredFlights !== 'undefined' && currentlyFilteredFlights && currentlyFilteredFlights.length > 0) {
      // Fall A: Filter ist aktiv -> Wir nehmen die gefilterte Liste
      flightsToPrint = currentlyFilteredFlights;
  } else if (typeof allFlightsUnfiltered !== 'undefined' && allFlightsUnfiltered && allFlightsUnfiltered.length > 0) {
      // Fall B: Kein Filter aktiv -> Wir nehmen die komplette Liste aus dem Speicher
      flightsToPrint = allFlightsUnfiltered;
  } else {
      // Fall C: Notfall-Fallback -> Neu laden
      flightsToPrint = await getFlights();
  }

  // Sicherheits-Check: Gibt es überhaupt Daten zum Drucken?
  if (!flightsToPrint || flightsToPrint.length === 0) {
    showMessage(
      getTranslation("toast.infoTitle") || "Info",
      getTranslation("print.noFlights") || "Keine Flüge für das Buch vorhanden.",
      "info"
    );
    return;
  }

  // Optional: Sortierung sicherstellen (Datum absteigend sieht im Buch meist am besten aus)
  flightsToPrint.sort((a, b) => new Date(b.date) - new Date(a.date));

  // ✅ 3. TITEL GENERIEREN (Reise-Name integrieren)
  let title = getTranslation("print.filteredTitle") || "Mein Flugbuch";
  
  const tripFilterEl = document.getElementById("filter-trip");
  // Wenn ein Trip ausgewählt ist (Index > 0, da 0 "Alle Reisen" ist), hängen wir den Namen an
  if (tripFilterEl && tripFilterEl.selectedIndex > 0) {
      title += ` - ${tripFilterEl.options[tripFilterEl.selectedIndex].text}`;
  }

  // 4. KERNFUNKTION AUFRUFEN
  await buildAndPrintHtml(flightsToPrint, title);
}

/**
 * 🚀 NEU: Trigger-Funktion für den direkten Reise-Druck
 */
window.printTripPDF = async function(tripId, tripName) {
    if (currentUserSubscription === "free") {
        openPremiumModal("print");
        return;
    }

    // Flüge laden und filtern
    const allFlights = typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined' ? flights : await getFlights();
    const tripFlights = allFlights.filter(f => f.trip_id == tripId);

    if (!tripFlights || tripFlights.length === 0) {
        showMessage(getTranslation("toast.infoTitle") || "Info", getTranslation("print.noFlights") || "Keine Flüge für das Buch vorhanden.", "info");
        return;
    }

    // Chronologisch sortieren
    tripFlights.sort((a, b) => new Date(a.date) - new Date(b.date));

    // Titel generieren
    let title = getTranslation("print.filteredTitle") || "Mein Flugbuch";
    if (tripName) {
        title += ` - ${tripName}`;
    }

    // Drucken auslösen
    await buildAndPrintHtml(tripFlights, title);
};

/**
 * 🛂 Erstellt ein druckfertiges PDF für den AvioSphere Passport (Deckblatt + Seite 2 Stempel-Übersicht + Flugseiten)
 */
window.printPassportPDF = async function () {
  if (currentUserSubscription === "free") {
    openPremiumModal("print");
    return;
  }

  const allFlights =
    typeof isDemoMode !== "undefined" && isDemoMode && typeof flights !== "undefined"
      ? flights
      : await getFlights();

  if (!allFlights || allFlights.length === 0) {
    showMessage(
      getTranslation("toast.infoTitle") || "Info",
      getTranslation("print.noFlights") || "Keine Flüge für das Buch vorhanden.",
      "info"
    );
    return;
  }

  const passport = window.calculatePassportData(allFlights);
  const nickInput = document.getElementById("profile-username")?.value?.trim();
  const pilotName = nickInput || (getTranslation("wrapped.defaultPilot") || "AvioSphere Pilot");

  // 🚀 MRZ-FIX: Mit "_" bauen und sauber in "&lt;" umwandeln, damit Zeile 1 nie verschluckt wird!
  const cleanPilot = pilotName.toUpperCase().replace(/[^A-Z0-9]/g, "_") || "PILOT";
  const ctryStr = String(passport.count).padStart(3, "0");
  const fltsStr = String(passport.totalFlightsCount).padStart(4, "0");
  const mrz1 = ("P_AVIOSPHERE__" + cleanPilot + "_".repeat(44)).substring(0, 42).replace(/_/g, "&lt;");
  const mrz2 = ("PASS_" + ctryStr + "CTRY__" + fltsStr + "FLTS__" + passport.continentsCount + "CONT__" + passport.firstYear + "_".repeat(44)).substring(0, 42).replace(/_/g, "&lt;");

  const contDefs = [
    { key: "Europa", i18n: "passport.contEurope" },
    { key: "Asien", i18n: "passport.contAsia" },
    { key: "Nordamerika", i18n: "passport.contNorthAmerica" },
    { key: "Südamerika", i18n: "passport.contSouthAmerica" },
    { key: "Afrika", i18n: "passport.contAfrica" },
    { key: "Ozeanien", i18n: "passport.contOceania" },
    { key: "Antarktis", i18n: "passport.contAntarctica" },
  ];

  let continentListHtml = '<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem; margin-top: 1rem; max-width: 400px; margin-left: auto; margin-right: auto;">';
  contDefs.forEach((c) => {
    const cCount = passport.continentCountries[c.key] ? passport.continentCountries[c.key].size : 0;
    if (cCount > 0) {
      const label = getTranslation(c.i18n) || c.key;
      continentListHtml += `
        <div style="background: #F3F4F6; padding: 0.5rem 0.75rem; border-radius: 0.5rem; text-align: left; border: 1px solid #E5E7EB; display: flex; justify-content: space-between; align-items: center;">
          <strong style="color: #334155; font-size: 0.82rem;">${label}</strong>
          <span style="background: #10B981; color: white; padding: 0.15rem 0.45rem; border-radius: 0.35rem; font-size: 0.72rem; font-weight: bold;">${cCount}</span>
        </div>
      `;
    }
  });
  continentListHtml += "</div>";

  const cleanJobTitle = `${getTranslation("passport.title") || "AvioSphere Passport"} - ${pilotName}`;

  await buildAndPrintHtml([...allFlights], cleanJobTitle, {
    pilotName,
    passport,
    mrz1,
    mrz2,
    continentListHtml,
  });
};

/**
 * NEU: Füllt den Hilfe-Tab mit übersetzbarem Inhalt.
 */
function renderHelpContent() {
    const container = document.getElementById("help-content-container");

    // Hilfetexte (mit i18n-Schlüsseln)
    const sections = [
        { key: "help.radar.title", contentKey: "help.radar.content" },
        { key: "help.timeline.title", contentKey: "help.timeline.content" },
        { key: "help.logging.title", contentKey: "help.logging.content" },
        { key: "help.globe.title", contentKey: "help.globe.content" },
        { key: "help.analytics.title", contentKey: "help.analytics.content" },
        { key: "help.profile.title", contentKey: "help.profile.content" },
    ];

    let html = "";
    sections.forEach(section => {
        html += `
          <h3 class="text-lg font-semibold text-indigo-600 dark:text-indigo-400">${getTranslation(section.key)}</h3>
          <p>${getTranslation(section.contentKey)}</p>
        `;
    });

    // ✅ NEU: Intelligente Verlinkung basierend auf der Sprache
    // currentLanguage kommt aus config.js
    const isGerman = currentLanguage === 'de';
    
    const privacyLink = isGerman ? 'privacy.html' : 'privacy_en.html';
    const termsLink = isGerman ? 'terms.html' : 'terms_en.html';

    // Übersetzte Titel für die Links (optional, oder wir nehmen Symbole/Englisch als Standard)
    const privacyTitle = isGerman ? 'Datenschutzerklärung' : 'Privacy Policy';
    const termsTitle = isGerman ? 'AGB & Impressum' : 'Terms & Legal Notice';

    html += `
        <hr class="my-6 border-gray-300 dark:border-gray-600">
        <h3 class="text-lg font-semibold text-indigo-600 dark:text-indigo-400 mb-2">${getTranslation("help.legal") || "Rechtliches"}</h3>
        <div class="flex flex-col space-y-2">
            <a href="${privacyLink}" target="_blank" class="text-indigo-500 hover:underline flex items-center gap-2">
                🛡️ ${privacyTitle}
            </a>
            <a href="${termsLink}" target="_blank" class="text-indigo-500 hover:underline flex items-center gap-2">
                ⚖️ ${termsTitle}
            </a>
        </div>
    `;

    container.innerHTML = html;
}

/**
 * NEU: Prüft, ob die App in einem Android WebView mit einer
 * dedizierten Druck-Schnittstelle ("AndroidPrintInterface") läuft.
 * @returns {boolean} True, wenn die Android-Schnittstelle existiert.
 */
function isAndroidWebViewPrint() {
  // Der Android-Entwickler muss 'AndroidPrintInterface'
  // per addJavascriptInterface() im WebView bereitstellen.
  // Wir prüfen, ob das Objekt UND die spezifische 'print'-Funktion existieren.
  return (
    typeof window.AndroidPrintInterface !== "undefined" &&
    typeof window.AndroidPrintInterface.print === "function"
  );
}

// =================================================================
// EASTER EGG
// =================================================================

let eggClickCount = 0;
let eggClickTimer = null;
let eggLevel = 0; // ✅ NEU: Zählt, wie oft das UFO schon geflogen ist

function triggerEasterEgg() {
    eggClickCount++;

    if (eggClickTimer) clearTimeout(eggClickTimer);
    eggClickTimer = setTimeout(() => {
        eggClickCount = 0;
    }, 500);

    if (eggClickCount >= 5) {
        eggLevel++; // Level hochzählen
        launchPaperPlane();
        eggClickCount = 0;
    }
}

function launchPaperPlane() {
    // 1. Größe berechnen
    const baseSize = 60; // Startgröße in Pixel
    const growthPerLevel = 40; // Wächst um 40px pro Flug
    const maxSize = 400; // Maximalgröße (ruhig etwas größer für den Spaßfaktor)

    // Formel: Basis + (Level-1 * Wachstum)
    let currentSize = baseSize + ((eggLevel - 1) * growthPerLevel);
    
    // Cap (Limit) anwenden
    if (currentSize > maxSize) currentSize = maxSize;

    // 2. Element erstellen
    const plane = document.createElement('div');
    plane.className = 'paper-plane animate-fly';
    
    // ✅ FIX: Da Emojis Text sind, müssen wir die Schriftgröße ändern!
    plane.style.fontSize = `${currentSize}px`;
    
    // Damit der Container um das Emoji herum auch passt (für Klicks/Layout)
    plane.style.width = `${currentSize}px`;
    plane.style.height = `${currentSize}px`;
    
    // Zentrierung, damit das Emoji schön in der Mitte der Animation sitzt
    plane.style.display = 'flex';
    plane.style.alignItems = 'center';
    plane.style.justifyContent = 'center';
    // WICHTIG: line-height 1 verhindert, dass das Emoji nach unten verschoben wird
    plane.style.lineHeight = '1'; 

    // Zentrierung und Line-Height (Wichtig für Emojis)
    plane.style.display = 'flex';
    plane.style.alignItems = 'center';
    plane.style.justifyContent = 'center';
    plane.style.lineHeight = '1'; 

    // ✅ NEU: Emoji-Wechsel ab Level 10
    let emojiIcon = '🛸'; // Standard: UFO
    if (eggLevel >= 10) {
        emojiIcon = '👽'; // Ab Level 10: Alien
    }

    plane.innerHTML = emojiIcon;

    document.body.appendChild(plane);

    // 3. Nachricht anpassen
    let msg = getTranslation("easterEgg.level1") || "Whoosh! 🛸";
    if (eggLevel > 3) msg = getTranslation("easterEgg.level2") || "Big Ufo Incoming! 🛸";
    if (eggLevel > 6) msg = getTranslation("easterEgg.level3") || "ALIEN INVASION! 👽";

    if (typeof showMessage === "function") {
        showMessage(msg, (getTranslation("easterEgg.unlocked") || "Level {level} Pilot Mode unlocked!").replace("{level}", eggLevel), "easter-egg");
    }

    // 4. Aufräumen (Timer passend zum CSS, z.B. 7s)
    setTimeout(() => {
        plane.remove();
    }, 7500);
}

// ui.js - Ganz am Ende einfügen

/**
 * Schaltet die Sichtbarkeit des Passworts um.
 * @param {string} inputId - Die ID des Input-Feldes (z.B. 'login-password')
 * @param {HTMLElement} btn - Der geklickte Button (this)
 */
window.togglePasswordVisibility = function(inputId, btn) {
    const input = document.getElementById(inputId);
    const icon = btn.querySelector('svg path');
    
    if (input.type === "password") {
        // Passwort anzeigen
        input.type = "text";
        // Icon zu "Auge durchgestrichen" (Verstecken) ändern
        icon.setAttribute("d", "M3.98 8.223A10.477 10.477 0 001.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.454 10.454 0 0112 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 01-4.293 5.774M6.228 6.228L3 3m3.228 3.228l3.65 3.65m7.894 7.894L21 21m-3.228-3.228l-3.65-3.65m0 0a3 3 0 10-4.243-4.243m4.242 4.242L9.88 9.88");
        btn.classList.add("text-indigo-600"); // Optional: Farbe ändern wenn sichtbar
    } else {
        // Passwort verstecken
        input.type = "password";
        // Icon zu "Auge" (Anzeigen) ändern
        icon.setAttribute("d", "M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z M12 9a3 3 0 100 6 3 3 0 000-6z");
        btn.classList.remove("text-indigo-600");
    }
}

// ui.js - Am Ende einfügen

// --- RATING / REVIEW LOGIC ---

function checkAndAskForReview(flightCount) {
    // 1. Prüfen, ob schon mal gefragt wurde (Local Storage)
    const hasRated = localStorage.getItem("aviosphere_has_rated");
    if (hasRated === "true") return;

    // 2. Trigger-Bedingung: Genau 5 Flüge (oder ein Vielfaches, wenn du willst)
    // Wir fragen nur einmalig bei Erreichen der 5.
    if (flightCount === 5) {
        setTimeout(() => {
            document.getElementById("rating-modal").classList.remove("hidden");
        }, 2000); // 2 Sekunden Verzögerung nach dem Speichern für besseren Effekt
    }
}

function handleRatingAction(action) {
    const modal = document.getElementById("rating-modal");
    
    // Dein Android Package Name (MUSS ANGEPASST WERDEN!)
    const ANDROID_PACKAGE_NAME = "com.manab.flightbook"; // <--- HIER DEINE ID EINTRAGEN!
    const SUPPORT_EMAIL = "support@aviosphere.com"; // <--- DEINE EMAIL

    if (action === 'rate') {
        // Fall A: User will bewerten -> Play Store öffnen
        localStorage.setItem("aviosphere_has_rated", "true"); // Nicht mehr fragen
        
        // Versuche nativen Market-Link, Fallback auf HTTPS
        const isAndroid = /Android/i.test(navigator.userAgent);
        if (isAndroid) {
            window.location.href = `market://details?id=${ANDROID_PACKAGE_NAME}`;
        } else {
            window.open(`https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE_NAME}`, '_blank');
        }
        modal.classList.add("hidden");

    } else if (action === 'feedback') {
        // Fall B: User hat Kritik -> Email öffnen
        localStorage.setItem("aviosphere_has_rated", "true"); // Auch hier nicht nerven
        window.location.href = `mailto:${SUPPORT_EMAIL}?subject=Feedback AvioSphere App`;
        modal.classList.add("hidden");

    } else {
        // Fall C: Schließen (Später vielleicht nochmal fragen? Hier: erstmal merken "gefragt")
        // Wenn du willst, dass er später nochmal gefragt wird (z.B. bei 10 Flügen), 
        // setze hier NICHT "aviosphere_has_rated".
        // Wir setzen es hier auf "true", damit er Ruhe hat.
        localStorage.setItem("aviosphere_has_rated", "true"); 
        modal.classList.add("hidden");
    }
}

// ui.js - Am Ende einfügen

/**
 * Zentrale Funktion zum Teilen von Base64-Bildern
 * Funktioniert für Globus UND HTML-Screenshots
 */
async function shareImageBase64(dataURL, filenamePrefix = "aviosphere_share") {
    // 1. Visuelles Feedback
    showMessage(
      getTranslation("share.prepTitle") || "Moment...",
      getTranslation("share.prepDesc") || "Bild wird aufbereitet 📸",
      "info"
    );

    const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

    if (isNative) {
        try {
            const { Share, Filesystem } = Capacitor.Plugins;

            if (!Filesystem || !Share) {
                throw new Error("Plugins fehlen.");
            }

            // A) Base64 Header entfernen und Dateityp dynamisch erkennen
            const mimeType = dataURL.split(';')[0].split(':')[1]; 
            const ext = mimeType === 'image/jpeg' ? '.jpg' : '.png';
            const base64Data = dataURL.split(',')[1];
            
            const fileName = `${filenamePrefix}_${new Date().getTime()}${ext}`;

            // B) Datei schreiben (Das Nadelöhr! Mit JPEG flutscht es hier jetzt durch)
            const result = await Filesystem.writeFile({
                path: fileName,
                data: base64Data,
                directory: 'CACHE'
            });

            // C) Teilen
            await Share.share({
                title: getTranslation("share.statsTitle") || 'AvioSphere Stats',
                text: getTranslation("share.statsText") || 'Meine Flugstatistik auf AvioSphere! ✈️📊',
                files: [result.uri]
            });

        } catch (e) {
            console.error("Fehler beim Teilen:", e);
            if (e.message !== 'Share canceled') {
                showMessage(
                  getTranslation("share.errorTitle") || "Ups",
                  (getTranslation("share.errorDesc") || "Fehler beim Teilen: {error}").replace("{error}", e.message),
                  "error"
                );
            }
        }
    } else {
        // Web Fallback (für den PC)
        
        // Dateiendung dynamisch auslesen (.jpg oder .png)
        const mimeType = dataURL.split(';')[0].split(':')[1]; 
        const ext = mimeType === 'image/jpeg' ? '.jpg' : '.png';
        
        const link = document.createElement("a");
        link.download = `${filenamePrefix}_${new Date().toISOString().slice(0, 10)}${ext}`; // Nutzt jetzt die korrekte Endung
        link.href = dataURL;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        showMessage(
          getTranslation("share.successTitle") || "Gespeichert",
          getTranslation("share.downloaded") || "Bild wurde heruntergeladen.",
          "success"
        );
    }
}

// ==========================================
// SHARE STATS SCREENSHOT
// ==========================================
window.shareStatsScreenshot = async function() {
    const statsPanel = document.getElementById("statistics-panel");
    if (!statsPanel) return;

    try {
        if (typeof showMessage === 'function') {
            showMessage(getTranslation("share.prepTitle") || "Moment...", getTranslation("share.prepDesc") || "Bild wird aufbereitet 📸", "info");
        }

        const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
        const isDark = document.documentElement.classList.contains('dark');
        const bgColor = isDark ? '#111827' : '#f8f9fa';

        const liveSelect = document.getElementById("stat-year-select");
        let selectedText = "";
        if (liveSelect && liveSelect.selectedIndex >= 0) {
            selectedText = liveSelect.options[liveSelect.selectedIndex].text;
        }

        const canvas = await html2canvas(statsPanel, {
            useCORS: true,
            allowTaint: false,
            backgroundColor: isNative ? bgColor : null, 
            scale: window.innerWidth < 768 ? 2 : 2,
            
            onclone: function(clonedDoc) {
                // 1. Dropdown ersetzen (für die schöne Optik)
                const clonedSelect = clonedDoc.getElementById("stat-year-select");
                if (clonedSelect && selectedText) {
                    const span = clonedDoc.createElement("span");
                    span.textContent = selectedText;
                    span.className = "text-sm font-black text-on-surface dark:text-white";
                    clonedSelect.parentNode.replaceChild(span, clonedSelect);
                }

                // 2. 🚀 DER MAGISCHE FIX FÜR DEN "ß"-BUG (IndexSizeError)
                // Wir suchen alles was "uppercase" ist, und machen es als echten Text groß!
                const uppercaseElements = clonedDoc.querySelectorAll('.uppercase');
                uppercaseElements.forEach(el => {
                    // Nur anwenden, wenn es sich um reine Textelemente handelt (wie unsere <p> Tags)
                    if (el.childNodes.length === 1 && el.childNodes[0].nodeType === Node.TEXT_NODE) {
                        el.classList.remove('uppercase');
                        el.textContent = el.textContent.toUpperCase(); // Macht aus "ß" ein echtes "SS" (24 Zeichen)
                    }
                });
            }
        });

        const dataURL = isNative 
            ? canvas.toDataURL("image/jpeg", 0.9) 
            : canvas.toDataURL("image/png");
        
        await shareImageBase64(dataURL, "aviosphere_stats");

    } catch (e) {
        console.error("html2canvas Fehler:", e);
        if (typeof showMessage === 'function') {
            showMessage(
              getTranslation("toast.errorTitle") || "Fehler",
              getTranslation("share.statImageError") || "Konnte Statistik-Bild nicht erstellen.",
              "error"
            );
        }
    }
};

// ui.js - Am Ende einfügen

async function shareInfoModalScreenshot() {
    // Wir nehmen den ganzen Body auf, damit man den Kontext (Globus/Hintergrund) sieht.
    // Das Info-Modal liegt ja über allem.
    
    // UI Aufräumen: Wir wollen die Schließen-Buttons im Modal für das Foto verstecken
    const modal = document.getElementById('info-modal');
    const buttons = modal.querySelectorAll('button');
    buttons.forEach(b => b.style.visibility = 'hidden');

    try {
        const canvas = await html2canvas(document.body, {
            useCORS: true,
            // Wir beschränken den Bereich evtl. auf den Viewport, 
            // aber document.body ist meist okay für Overlays.
            windowWidth: window.innerWidth,
            windowHeight: window.innerHeight,
            x: window.scrollX,
            y: window.scrollY,
            width: window.innerWidth,
            height: window.innerHeight,
            scale: 2
        });

        const dataURL = canvas.toDataURL("image/png");
        await shareImageBase64(dataURL, "aviosphere_details");

    } catch (e) {
        console.error("Screenshot Fehler:", e);
        showMessage(
          getTranslation("toast.errorTitle") || "Fehler",
          getTranslation("share.imageError") || "Konnte Bild nicht erstellen.",
          "error"
        );
    } finally {
        // Buttons wieder anzeigen
        buttons.forEach(b => b.style.visibility = 'visible');
    }
}

/**
 * Steuert das Öffnen und Schließen des neuen Login Bottom-Sheets / Modals
 * @param {boolean} show - true zum Öffnen, false zum Schließen
 */
window.toggleAuthSheet = function(show) {
    const backdrop = document.getElementById("auth-sheet-backdrop");
    const panel = document.getElementById("auth-sheet-panel");

    if (!backdrop || !panel) return;

    if (show) {
        // Einblenden: Wir entfernen den unsichtbaren Schutzschild
        backdrop.classList.remove("pointer-events-none", "opacity-0");
        backdrop.classList.add("opacity-100");

        // Panel rein-sliden & klickbar machen
        panel.classList.remove("translate-y-full", "md:scale-95", "md:opacity-0", "pointer-events-none");
    } else {
        // Ausblenden: Wir setzen den Schutzschild wieder
        backdrop.classList.remove("opacity-100");
        backdrop.classList.add("opacity-0", "pointer-events-none");

        // Panel raus-sliden & unklickbar machen
        panel.classList.add("translate-y-full", "md:scale-95", "md:opacity-0", "pointer-events-none");
        
        // Fehler-Meldungen zurücksetzen beim Schließen
        const errorText = document.getElementById("auth-error");
        if(errorText) errorText.textContent = "";
    }
};

/**
 * Erstellt einen Screenshot der digitalen Bordkarte (Tagebuch) und teilt diesen.
 */
window.shareFlightDetailsScreenshot = async function() {
    const modalContent = document.getElementById('fd-modal-content');
    const scrollArea = modalContent.querySelector('.overflow-y-auto');
    if (!modalContent || !scrollArea) return;

    // 1. UI Aufräumen: Buttons KOMPLETT aus dem DOM nehmen
    const actionBtns = document.getElementById('fd-action-buttons');
    const closeBtn = document.getElementById('fd-close-btn');
    const prevBtn = document.getElementById('fd-prev-btn'); 
    const nextBtn = document.getElementById('fd-next-btn'); 
    
    // Original-Zustand merken
    const prevBtnOrig = prevBtn ? prevBtn.style.display : '';
    const nextBtnOrig = nextBtn ? nextBtn.style.display : '';

    if (actionBtns) actionBtns.style.display = 'none';
    if (closeBtn) closeBtn.style.display = 'none';
    if (prevBtn) prevBtn.style.display = 'none'; 
    if (nextBtn) nextBtn.style.display = 'none'; 

    if (typeof showMessage === 'function') {
        showMessage(getTranslation("share.prepTitle") || "Moment...", getTranslation("share.prepDescBoardingPass") || "Bordkarte wird exportiert...", "info");
    }

    // 🚀 BUGHUNT FIX 1: Variablen GANZ OBEN sauber deklarieren!
    const originalMaxHeight = modalContent.style.maxHeight;
    const originalHeight = modalContent.style.height; 
    const originalOverflow = scrollArea.style.overflowY;

    // 2. PARALLELER BILDER-PROXY (Nur für kleine, fremde Bilder!)
    const images = modalContent.querySelectorAll('img');
    const originalSrcs = new Map();
    const fetchPromises = []; 

    for (let img of images) {
        if (img.src && img.src.startsWith('http') && !img.src.includes(window.location.host) && !img.src.includes('supabase.co')) { 
            originalSrcs.set(img, img.src);
            const proxyJob = (async () => {
                try {
                    // 🚀 BUGHUNT FIX 2: Cache-Buster hinzugefügt, um harte CORS-Caches auszutricksen
                    const fetchUrl = `https://corsproxy.io/?url=${encodeURIComponent(img.src)}?nocache=${new Date().getTime()}`;
                    const response = await fetch(fetchUrl);
                    if (!response.ok) throw new Error("Netzwerkfehler");
                    const blob = await response.blob();
                    const base64 = await new Promise((resolve) => {
                        const reader = new FileReader();
                        reader.onloadend = () => resolve(reader.result);
                        reader.readAsDataURL(blob);
                    });
                    img.src = base64; 
                } catch (err) {
                    img.crossOrigin = "anonymous";
                }
            })();
            fetchPromises.push(proxyJob);
        }
    }

    await Promise.all(fetchPromises);

    // 🚀 BUGHUNT FIX 3: Container "ausklappen" für den vollen Screenshot
    modalContent.style.maxHeight = 'none';
    modalContent.style.height = 'max-content';
    scrollArea.style.overflowY = 'visible';

    // Finde heraus, wo wir sind (Handy oder PC?)
    const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
    const isDark = document.documentElement.classList.contains('dark');
    const bgColor = isDark ? '#111827' : '#f3f4f6'; 

    try {
        // 3. Screenshot machen
        const canvas = await html2canvas(modalContent, {
            useCORS: true, 
            allowTaint: false, 
            backgroundColor: isNative ? bgColor : null, 
            scale: window.innerWidth < 768 ? 1 : 2 
        });

        const dataURL = isNative 
            ? canvas.toDataURL("image/jpeg", 0.85) 
            : canvas.toDataURL("image/png");
        
        await shareImageBase64(dataURL, "aviosphere_boardingpass");

    } catch (e) {
        console.error("Screenshot Fehler:", e);
        if (typeof showMessage === 'function') {
            showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("share.imageError") || "Konnte Bild nicht erstellen.", "error");
        }
    } finally {
        // 🚀 BUGHUNT FIX 4: Da die Variablen jetzt oben bekannt sind, crasht hier nichts mehr!
        modalContent.style.height = originalHeight;
        modalContent.style.maxHeight = originalMaxHeight;
        scrollArea.style.overflowY = originalOverflow;
        
        originalSrcs.forEach((src, img) => {
            img.src = src;
            img.removeAttribute('crossOrigin');
        });
        
        // Buttons wieder einblenden
        if (actionBtns) actionBtns.style.display = 'flex';
        if (closeBtn) closeBtn.style.display = 'block';
        if (prevBtn) prevBtn.style.display = prevBtnOrig; 
        if (nextBtn) nextBtn.style.display = nextBtnOrig; 
    }
};

// ==========================================
// PLUS BUTTON & FLUG ERFASSEN MODALS LOGIC
// ==========================================
window.openAddMenu = function() {
    const modal = document.getElementById('add-action-modal');
    const content = document.getElementById('add-modal-content');
    modal.classList.remove('hidden');
    modal.classList.add('flex'); // 🚀 NEU: Aktiviert das korrekte Layout
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        if (window.innerWidth < 640) {
            content.classList.remove('translate-y-full');
        } else {
            content.classList.remove('scale-95');
        }
    }, 10);
};

window.closeAddMenu = function() {
    const modal = document.getElementById('add-action-modal');
    const content = document.getElementById('add-modal-content');
    modal.classList.add('opacity-0');
    if (window.innerWidth < 640) {
        content.classList.add('translate-y-full');
    } else {
        content.classList.add('scale-95');
    }
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex'); // 🚀 NEU: Wieder aufräumen
    }, 300);
};

window.openAddFlightModal = function() {
    const modal = document.getElementById('add-flight-modal');
    const content = document.getElementById('add-flight-modal-content');
    modal.classList.remove('hidden');
    modal.classList.add('flex'); // Zwingend notwendig für die Zentrierung!
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        if (content) {
            if (window.innerWidth < 640) {
                content.classList.remove('translate-y-full'); // Auf dem Handy von unten
            } else {
                content.classList.remove('scale-95'); // Am PC wie ein Pop-Up
            }
        }
    }, 10);
};

window.closeAddFlightModal = function() {
    const modal = document.getElementById('add-flight-modal');
    const content = document.getElementById('add-flight-modal-content');
    modal.classList.add('opacity-0');
    if (content) {
        if (window.innerWidth < 640) {
            content.classList.add('translate-y-full');
        } else {
            content.classList.add('scale-95');
        }
    }
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex'); 
    }, 300);
};

// ==========================================
// SUB-NAVIGATION LOGIC (TAB 4 & 5)
// ==========================================
window.switchAnalyticsView = function(view) {
    const views = ['stats', 'charts', 'logbook'];
    
    views.forEach(v => {
        const btn = document.getElementById(`analytics-view-${v}`);
        const container = document.getElementById(
            v === 'stats' ? 'analytics-stats-container' : 
            v === 'charts' ? 'analytics-graphs-container' : 
            'analytics-logbook-container'
        );
        
        if (!btn || !container) return;

        if (v === view) {
            // 🚀 BUGHUNT FIX: Die neuen schmalen Klassen beim AKTIVEN Button anwenden
            btn.className = 'flex-shrink-0 px-4 sm:px-6 py-2.5 text-sm font-bold rounded-xl transition-all bg-surface-container-lowest dark:bg-slate-700 text-on-surface dark:text-white shadow-sm flex items-center justify-center gap-2';
            container.classList.remove('hidden');
        } else {
            // 🚀 BUGHUNT FIX: Die neuen schmalen Klassen beim INAKTIVEN Button anwenden
            btn.className = 'flex-shrink-0 px-4 sm:px-6 py-2.5 text-sm font-bold rounded-xl transition-all text-on-surface/60 hover:text-on-surface dark:text-slate-400 dark:hover:text-white hover:bg-surface-container-lowest dark:hover:bg-slate-700 flex items-center justify-center gap-2';
            container.classList.add('hidden');
        }
    });

    // 🚀 BUGHUNT FIX: Share-Button nur im "Statistiken"-Tab anzeigen
    const shareBtn = document.getElementById('analytics-share-btn');
    if (shareBtn) {
        if (view === 'stats') {
            shareBtn.classList.remove('hidden');
            shareBtn.classList.add('flex'); // Da der Button original "flex" nutzt
        } else {
            shareBtn.classList.add('hidden');
            shareBtn.classList.remove('flex');
        }
    }

    // Funktionen feuern
    if (view === 'logbook' && typeof renderLogbookView === 'function') {
        renderLogbookView("aircraftType");
    } else if (view === 'charts' && typeof getFlights === 'function' && typeof updateCharts === 'function') {
        // Charts dürfen nur gezeichnet werden, wenn sie sichtbar sind!
        getFlights().then(f => updateCharts(f, typeof currentChartTimeframe !== 'undefined' ? currentChartTimeframe : 'year'));
    }
};

window.switchProfileView = function(view) {
    const views = ['badges', 'community', 'settings'];
    
    // 🚀 BUGHUNT FIX: Wir trennen Layout-Klassen von Farb-Klassen!
    // Basis-Layout (Das "Gummi"-Layout, das niemals überschrieben werden darf)
    const baseClasses = 'flex-auto px-3 py-2 sm:py-2.5 text-[12px] sm:text-sm font-bold rounded-xl transition-all flex items-center justify-center gap-1.5 whitespace-nowrap';
    
    // Farben für den gerade aktiven Tab
    const activeClasses = 'bg-surface-container-lowest dark:bg-slate-700 text-on-surface dark:text-white shadow-sm';
    
    // Farben für die inaktiven Tabs
    const inactiveClasses = 'text-on-surface/60 hover:text-on-surface dark:text-slate-400 dark:hover:text-white hover:bg-surface-container-lowest dark:hover:bg-slate-700';
    
    views.forEach(v => {
        const btn = document.getElementById(`profil-view-${v}`);
        const container = document.getElementById(`profile-${v}-content`);
        
        if (!btn || !container) return;

        if (v === view) {
            // Kombiniere Basis-Layout + Aktive Farben
            btn.className = `${baseClasses} ${activeClasses}`;
            container.classList.remove('hidden');
        } else {
            // Kombiniere Basis-Layout + Inaktive Farben
            btn.className = `${baseClasses} ${inactiveClasses}`;
            container.classList.add('hidden');
        }
    });

    // Funktionen feuern
    if (view === 'badges' && typeof updateAchievements === 'function') {
        updateAchievements();
    } else if (view === 'community' && typeof loadLeaderboard === 'function') {
        loadLeaderboard();
    }
};

// ==========================================
// TIMELINE SUB-NAVIGATION LOGIC
// ==========================================
window.switchTimelineView = function(view) {
    const btnFlights = document.getElementById('timeline-view-flights');
    const btnTrips = document.getElementById('timeline-view-trips');
    const containerFlights = document.getElementById('timeline-flights-container');
    const containerTrips = document.getElementById('timeline-trips-container');
    
    const mapDetails = document.getElementById('last-flight-map-details');
    const mapButtons = document.getElementById('timeline-map-buttons-container');
    const chronicleControls = document.getElementById('chronicle-controls-container');
    
    // 🚀 NEU: Den Container des großen PDF-Buttons identifizieren
    const printBtnContainer = document.getElementById('print-book-btn')?.parentElement;

    if (!btnFlights || !btnTrips) return;

    if (view === 'flights') {
        // Einzelflüge aktiv
        btnFlights.className = 'flex-1 sm:flex-none px-6 py-2.5 text-sm font-bold rounded-xl transition-all bg-surface-container-lowest dark:bg-slate-700 text-on-surface dark:text-white shadow-sm flex items-center justify-center gap-2';
        btnTrips.className = 'flex-1 sm:flex-none px-6 py-2.5 text-sm font-bold rounded-xl transition-all text-on-surface/60 hover:text-on-surface dark:text-slate-400 dark:hover:text-white hover:bg-surface-container-lowest dark:hover:bg-slate-700 flex items-center justify-center gap-2';
        
        containerFlights.classList.remove('hidden');
        containerTrips.classList.add('hidden');
        
        // Elemente wieder einblenden
        if (mapDetails) mapDetails.classList.remove('hidden');
        if (mapButtons) mapButtons.classList.remove('hidden');
        if (printBtnContainer) printBtnContainer.classList.remove('hidden'); // Großen Button wieder zeigen
        
        if (chronicleControls) {
             chronicleControls.classList.remove('hidden');
        }

        setTimeout(() => { 
            if (typeof map !== 'undefined' && map) map.invalidateSize(); 
        }, 50);

    } else {
        // Reisen aktiv
        btnTrips.className = 'flex-1 sm:flex-none px-6 py-2.5 text-sm font-bold rounded-xl transition-all bg-surface-container-lowest dark:bg-slate-700 text-on-surface dark:text-white shadow-sm flex items-center justify-center gap-2';
        btnFlights.className = 'flex-1 sm:flex-none px-6 py-2.5 text-sm font-bold rounded-xl transition-all text-on-surface/60 hover:text-on-surface dark:text-slate-400 dark:hover:text-white hover:bg-surface-container-lowest dark:hover:bg-slate-700 flex items-center justify-center gap-2';
        
        containerFlights.classList.add('hidden');
        containerTrips.classList.remove('hidden');
        
        // Elemente verstecken!
        if (mapDetails) mapDetails.classList.add('hidden');
        if (mapButtons) mapButtons.classList.add('hidden');
        if (printBtnContainer) printBtnContainer.classList.add('hidden'); // Großen Button ausblenden
        if (chronicleControls) chronicleControls.classList.add('hidden');
        
        if (window.animationState === "running" || window.animationState === "paused") {
            if (typeof stopChronicle === 'function') stopChronicle();
        }

        if (typeof renderTripManager === 'function') {
            renderTripManager();
        }
    }
};

window.switchAchievementsView = function (view) {
  const btnBadges = document.getElementById("toggle-achievements-badges");
  const btnRecords = document.getElementById("toggle-achievements-records");
  const btnPassport = document.getElementById("toggle-achievements-passport");

  const contBadges = document.getElementById("achievements-grid-container");
  const contRecords = document.getElementById("records-grid-container");
  const contPassport = document.getElementById("passport-grid-container");

  const inactiveStandard =
    "px-4 sm:px-5 py-2 rounded-xl text-on-surface/60 hover:text-on-surface dark:text-slate-400 dark:hover:text-white transition-all";
  const activeStandard =
    "px-4 sm:px-5 py-2 rounded-xl bg-surface-container-lowest dark:bg-slate-600 shadow-sm text-primary dark:text-indigo-300 transition-all";

  // Passport-Button behält auch inaktiv seinen besonderen Gold-Look!
  const inactivePassport =
    "px-4 sm:px-5 py-2 rounded-xl text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 transition-all flex items-center gap-1.5 font-extrabold shadow-sm";
  const activePassport =
    "px-4 sm:px-5 py-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-md shadow-amber-500/20 transition-all flex items-center gap-1.5 font-black";

  if (btnBadges) btnBadges.className = view === "badges" ? activeStandard : inactiveStandard;
  if (btnRecords) btnRecords.className = view === "records" ? activeStandard : inactiveStandard;
  if (btnPassport) btnPassport.className = view === "passport" ? activePassport : inactivePassport;

  if (contBadges) contBadges.classList.toggle("hidden", view !== "badges");
  if (contRecords) contRecords.classList.toggle("hidden", view !== "records");
  if (contPassport) contPassport.classList.toggle("hidden", view !== "passport");

  if (view === "passport" && typeof window.renderPassportView === "function") {
    window.renderPassportView();
  }
};

// 📸 Teilt den AvioSphere Passport als hochauflösendes Bild
window.sharePassportScreenshot = async function () {
  const passportPanel = document.getElementById("passport-panel");
  if (!passportPanel) return;

  try {
    if (typeof showMessage === "function") {
      showMessage(
        getTranslation("share.prepTitle") || "Moment...",
        getTranslation("share.prepDesc") || "Bild wird aufbereitet 📸",
        "info"
      );
    }
    const isDark = document.documentElement.classList.contains("dark");
    const canvas = await html2canvas(passportPanel, {
      useCORS: true,
      allowTaint: false,
      backgroundColor: isDark ? "#0f172a" : "#f7f2e7",
      scale: 2,
    });
    const isNative = typeof Capacitor !== "undefined" && Capacitor.isNativePlatform();
    const dataURL = isNative ? canvas.toDataURL("image/jpeg", 0.9) : canvas.toDataURL("image/png");
    await shareImageBase64(dataURL, "aviosphere_passport");
  } catch (e) {
    console.error("Passport Screenshot Fehler:", e);
  }
};

// ==========================================
// KARTEN-TOGGLE LOGIC FIX
// ==========================================
window.toggleAllRoutesView = async function() {
    // 1. Status umschalten
    window.isAllRoutesViewActive = !window.isAllRoutesViewActive;

    // 2. Button UI anpassen (Beschriftung = Ziel der Aktion)
    const btn = document.getElementById("toggle-map-view-btn");
    if (btn) {
        if (window.isAllRoutesViewActive) {
            btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">location_on</span>`;
            btn.classList.add('bg-primary', 'text-white', 'border-primary');
            btn.classList.remove('bg-surface-container-high', 'text-on-surface/80', 'dark:text-slate-200');
            btn.title = typeof getTranslation === 'function' ? getTranslation("singleView") : "Einzelansicht";
        } else {
            btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">map</span>`;
            btn.classList.remove('bg-primary', 'text-white', 'border-primary');
            btn.classList.add('bg-surface-container-high', 'text-on-surface/80', 'dark:text-slate-200');
            btn.title = typeof getTranslation === 'function' ? getTranslation("allRoutes") : "Alle Routen";
        }
    }

    // 3. Daten für die Karte holen
    let flightsForMap = (typeof isDemoMode !== 'undefined' && isDemoMode) ? window.flights : (currentlyFilteredFlights || await getFlights());

    // 4. Karte aktualisieren
    if (window.isAllRoutesViewActive) {
        if (typeof drawAllRoutesOnMap === 'function') drawAllRoutesOnMap(flightsForMap);
    } else {
        // Zurück zur Einzelansicht des letzten Flugs
        let flightForMap = flightsForMap.find(f => f.id == globalLastFlightId) || flightsForMap[0];
        if (flightForMap && typeof drawRouteOnMap === 'function') {
             drawRouteOnMap(flightForMap.depLat, flightForMap.depLon, flightForMap.arrLat, flightForMap.arrLon, flightForMap.departure, flightForMap.arrival, flightForMap.depName, flightForMap.arrName, flightForMap);
        }
    }

    // 🚀 NEU: Chronik-Leiste bleibt JETZT IMMER an!
    const chronicleContainer = document.getElementById('chronicle-controls-container');
    if (chronicleContainer) {
        chronicleContainer.classList.remove('hidden');
        // Wenn man den Modus wechselt, aktuelle Animation hart abbrechen!
        if (typeof stopTravelChronicle === 'function') stopTravelChronicle();
        if (typeof updateChronicleUI === 'function') updateChronicleUI('stopped');
    }

};

// ==========================================
// CHRONIK STEUERUNG (Global & Kugelsicher)
// ==========================================
window.startChronicle = function() {
    if (typeof animateTravelChronicle === 'function') animateTravelChronicle();
    updateChronicleUI('playing');
};

window.pauseChronicle = function() {
    // 1. Echte Pause versuchen
    if (typeof pauseTravelChronicle === 'function') {
        pauseTravelChronicle();
    } 
    // 2. Fallback: Harter Stopp, falls Pause nicht in map.js existiert
    else if (typeof stopAnimation === 'function') {
        stopAnimation(); 
    }
    updateChronicleUI('paused');
};

window.resumeChronicle = function() {
    // 1. Echtes Resume versuchen
    if (typeof resumeTravelChronicle === 'function') {
        resumeTravelChronicle();
    } 
    // 2. Fallback: Neu starten
    else if (typeof animateTravelChronicle === 'function') {
        animateTravelChronicle(); 
    }
    updateChronicleUI('playing');
};

window.stopChronicle = async function() {
    // 1. Animation in der map.js abwürgen
    if (typeof stopTravelChronicle === 'function') stopTravelChronicle();
    else if (typeof stopAnimation === 'function') stopAnimation();
    
    // UI direkt auf Stopp setzen
    updateChronicleUI('stopped');
    
    // 2. Kurz warten (damit der Animations-Loop wirklich tot ist), dann Karte neu zeichnen
    setTimeout(async () => {
        if (window.isAllRoutesViewActive && typeof drawAllRoutesOnMap === 'function') {
            
            // Flüge sicher holen (Demo, Filter oder aus der Supabase DB)
            let flightsForMap = [];
            if (typeof isDemoMode !== 'undefined' && isDemoMode && window.flights) {
                flightsForMap = window.flights;
            } else if (typeof currentlyFilteredFlights !== 'undefined' && currentlyFilteredFlights) {
                flightsForMap = currentlyFilteredFlights;
            } else if (typeof getFlights === 'function') {
                flightsForMap = await getFlights(); // 🚀 BUGHUNT FIX: Warten auf die Datenbank!
            }
            
            // Karte final neu zeichnen
            if (flightsForMap && flightsForMap.length > 0) {
                drawAllRoutesOnMap(flightsForMap);
            }
        }
    }, 250); // 250 Millisekunden Puffer verhindern den Crash zwischen Löschen und Neuzeichnen
};

window.updateChronicleUI = function(state) {
    const playBtn = document.getElementById('play-chronicle-btn');
    const pauseBtn = document.getElementById('pause-chronicle-btn');
    const resumeBtn = document.getElementById('resume-chronicle-btn');
    const stopBtn = document.getElementById('stop-chronicle-btn');

    if(!playBtn) return;

    [playBtn, pauseBtn, resumeBtn, stopBtn].forEach(btn => btn.classList.add('hidden'));

    if (state === 'playing') {
        pauseBtn.classList.remove('hidden');
        stopBtn.classList.remove('hidden');
    } else if (state === 'paused') {
        resumeBtn.classList.remove('hidden');
        stopBtn.classList.remove('hidden');
    } else {
        // state === 'stopped' oder idle
        playBtn.classList.remove('hidden');
    }
};

// ==========================================
// DYNAMISCHE PILOT-RÄNGE
// ==========================================

// ==========================================
// DYNAMISCHE PILOT-RÄNGE
// ==========================================

window.updateUserRank = function(flightCount) {
    const statusEl = document.getElementById('profile-header-status');
    if (!statusEl) return;

    let rank = getTranslation("ranks.beginner") || "Anfänger";
    let rankClass = "text-on-surface/60 dark:text-slate-400"; 
    let i18nKey = "ranks.beginner";

    if (flightCount > 500) {
        rank = getTranslation("ranks.legend") || "Sky Legend 🏆";
        rankClass = "text-amber-500 dark:text-amber-400";
        i18nKey = "ranks.legend";
    } else if (flightCount > 100) {
        rank = getTranslation("ranks.seniorCaptain") || "Senior Captain";
        rankClass = "text-primary dark:text-indigo-400";
        i18nKey = "ranks.seniorCaptain";
    } else if (flightCount > 50) {
        rank = getTranslation("ranks.commander") || "Commander";
        rankClass = "text-on-surface dark:text-white"; 
        i18nKey = "ranks.commander";
    } else if (flightCount > 25) {
        rank = getTranslation("ranks.firstOfficer") || "First Officer";
        rankClass = "text-on-surface dark:text-white"; 
        i18nKey = "ranks.firstOfficer";
    } else if (flightCount > 15) {
        rank = getTranslation("ranks.frequentFlyer") || "Vielflieger";
        rankClass = "text-on-surface dark:text-white"; 
        i18nKey = "ranks.frequentFlyer";
    } else if (flightCount > 10) {
        rank = getTranslation("ranks.hobbyist") || "Hobbypilot";
        rankClass = "text-primary dark:text-indigo-400";
        i18nKey = "ranks.hobbyist";
    }

    statusEl.textContent = rank;
    statusEl.setAttribute("data-i18n", i18nKey); 
    statusEl.className = `px-3 py-1 bg-surface-container dark:bg-slate-800 rounded-full text-xs font-bold shadow-sm border border-outline-variant/10 ${rankClass}`;

    // ==========================================
    // 🚀 NEU: RANG IM MODAL HERVORHEBEN
    // ==========================================
    const modal = document.getElementById('rank-info-modal');
    if (modal) {
        // 1. Zuerst alle Zeilen auf Standard-Design zurücksetzen
        const allRows = modal.querySelectorAll('.flex.justify-between.text-sm');
        allRows.forEach(row => {
            row.classList.remove('bg-primary/10', 'dark:bg-indigo-900/30', 'px-3', '-mx-3', 'rounded-lg', 'shadow-sm', 'border', 'border-primary/20');
        });

        // 2. Aktive Zeile über den i18n-Key finden und stylen
        const activeSpan = modal.querySelector(`span[data-i18n="${i18nKey}"]`);
        if (activeSpan) {
            const activeRow = activeSpan.closest('.flex.justify-between');
            if (activeRow) {
                activeRow.classList.add('bg-primary/10', 'dark:bg-indigo-900/30', 'px-3', '-mx-3', 'rounded-lg', 'shadow-sm', 'border', 'border-primary/20');
            }
        }
    }
};

// Modal Steuerung
window.openRankInfoModal = function() {
    const modal = document.getElementById('rank-info-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(() => modal.classList.remove('opacity-0'), 10);
};

window.closeRankInfoModal = function() {
    const modal = document.getElementById('rank-info-modal');
    modal.classList.add('opacity-0');
    setTimeout(() => {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }, 300);
};


// Ein winziges Script für den schönen Aufklapp-Effekt
function toggleFeatureCard(element) {
    // Option A: Andere Karten schließen (Akkordeon)
    document.querySelectorAll('.group').forEach(card => {
        if (card !== element) card.classList.remove('active');
    });
    
    // Diese Karte umschalten
    element.classList.toggle('active');
}

// ==========================================
// 🚀 UX FEATURE: FLUG GEZIELT AUF KARTE ZEIGEN
// ==========================================
window.focusFlightOnMap = function(flightId) {
    if (typeof closeFlightDetails === 'function') closeFlightDetails();

    if (window.isAllRoutesViewActive) {
        window.isAllRoutesViewActive = false;
        const mapBtn = document.getElementById("toggle-map-view-btn");
        if (mapBtn) {
            mapBtn.innerHTML = `<span class="material-symbols-outlined text-[18px]">map</span>`;
            mapBtn.classList.remove('bg-primary', 'text-white', 'border-primary');
            mapBtn.classList.add('bg-surface-container-high', 'text-on-surface/80', 'dark:text-slate-200');
            mapBtn.title = typeof getTranslation === 'function' ? getTranslation("allRoutes") : "Alle Routen";
        }
    }

    globalLastFlightId = flightId; 
    
    // 🚀 UX FIX: Wir legen das HIER NICHT in die Fokus-Warteschlange! 
    // Denn der User will ja die Karte ganz oben sehen und nicht zur Flug-Kachel scrollen.
    window.pendingFlightFocusId = null; 
    
    if (typeof showTab === 'function') showTab('timeline');

    // Wir scrollen butterweich ganz nach oben zur Karte, wo der Flug jetzt visualisiert wird.
    setTimeout(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 50);
};

// ==========================================
// 🚀 UX FEATURE: SMARTER FAHRSTUHL (ELEVATOR)
// ==========================================

window.toggleScrollElevator = function() {
    if (window.scrollY < 200) {
        // Wir sind OBEN -> Fahrstuhl fährt nach UNTEN zum aktuell markierten Flug
        if (typeof globalLastFlightId !== 'undefined' && globalLastFlightId) {
            const card = document.getElementById(`flight-card-${globalLastFlightId}`);
            if (card) {
                // Wir ziehen 120 Pixel ab, damit die Flugkarte nicht unter dem Sticky-Header verschwindet
                const y = card.getBoundingClientRect().top + window.scrollY - 120; 
                window.scrollTo({ top: y, behavior: 'smooth' });
                
                // Schöner UX-Effekt: Die Flugkarte leuchtet kurz auf, damit das Auge sie sofort findet
                const innerCard = card.firstElementChild;
                if (innerCard) {
                    innerCard.classList.add('ring-4', 'ring-primary', 'ring-offset-4', 'dark:ring-offset-slate-900', 'transition-all');
                    setTimeout(() => innerCard.classList.remove('ring-4', 'ring-primary', 'ring-offset-4', 'dark:ring-offset-slate-900'), 1500);
                }
            }
        }
    } else {
        // Wir sind UNTEN -> Fahrstuhl fährt nach OBEN zur Karte
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }
};

// Intelligenter Scroll-Listener: Dreht den Pfeil je nach Scroll-Position um
window.addEventListener('scroll', () => {
    const elevatorBtn = document.getElementById('scroll-elevator-btn');
    const elevatorIcon = document.getElementById('scroll-elevator-icon');
    
    if (!elevatorBtn || !elevatorIcon) return;

    // Der Button wird nur eingeblendet, wenn wir im Timeline-Tab sind, die Einzelansicht aktiv ist 
    // und wir bereits einen Flug angeklickt haben (globalLastFlightId).
    const timelineContainer = document.getElementById('tab-content-timeline');
    const isTimelineActive = timelineContainer && !timelineContainer.classList.contains('hidden');
    
    if (isTimelineActive && typeof globalLastFlightId !== 'undefined' && globalLastFlightId && (!window.isAllRoutesViewActive)) {
        
        elevatorBtn.classList.remove('hidden');
        
        if (window.scrollY < 200) {
            // Wir sind Oben -> Pfeil zeigt nach unten
            elevatorIcon.textContent = 'arrow_downward';
            elevatorBtn.title = 'Zum ausgewählten Flug springen';
        } else {
            // Wir sind Unten -> Pfeil zeigt nach oben
            elevatorIcon.textContent = 'arrow_upward';
            elevatorBtn.title = 'Zur Karte hochscrollen';
        }
    } else {
        elevatorBtn.classList.add('hidden');
    }
});

// ==========================================
// 🏆 NEUE BADGE-KATEGORIE: BESUCHTE LÄNDER (uniqueCountries)
// ==========================================
document.addEventListener("DOMContentLoaded", () => {
  if (typeof achievements !== "undefined" && !achievements.uniqueCountries) {
    achievements.uniqueCountries = [
      { milestone: 1, key: "1", emoji: "🛂" },
      { milestone: 5, key: "5", emoji: "🌍" },
      { milestone: 10, key: "10", emoji: "🗺️" },
      { milestone: 25, key: "25", emoji: "🧭" },
      { milestone: 50, key: "50", emoji: "🌐" },
      { milestone: 100, key: "100", emoji: "👑" },
    ];
  }
});

// ==========================================
// 🌍 PLATTFORMUNABHÄNGIGES SPRACH-DROPDOWN
// ==========================================
window.toggleLanguageDropdown = function(event) {
    if (event) event.stopPropagation();
    const list = document.getElementById("language-options-list");
    if (list) list.classList.toggle("hidden");
};

window.selectLanguage = function(langCode, langName, flagCode) {
    const flagImg = document.getElementById("current-lang-flag");
    const textSpan = document.getElementById("current-lang-text");

    if (flagImg) flagImg.src = `https://flagcdn.com/w80/${flagCode}.png`;
    if (textSpan) textSpan.textContent = langName;

    const list = document.getElementById("language-options-list");
    if (list) list.classList.add("hidden");

    if (typeof setLanguage === "function") {
        setLanguage(langCode);
    }
};

// Schließt das Dropdown, wenn man außerhalb hinklickt
document.addEventListener("click", () => {
    const list = document.getElementById("language-options-list");
    if (list && !list.classList.contains("hidden")) {
        list.classList.add("hidden");
    }
});