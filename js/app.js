// =================================================================
// MAIN APP LOGIC
// =================================================================

let isDemoMode = false; // Neue Flagge

// Globale Variable für das aktuell geladene Flugzeug-Foto
let currentPlanespottersData = null;

// API-Aufruf zu Planespotters.net
async function fetchAircraftPhoto(registration) {
    if (!registration || registration.trim().length < 3) return null;
    
    try {
        const cleanReg = registration.trim().toUpperCase();
        // Planespotters API aufrufen
        const response = await fetch(`https://api.planespotters.net/pub/photos/reg/${cleanReg}`);
        
        if (!response.ok) return null;
        
        const data = await response.json();
        
        // Prüfen, ob Fotos gefunden wurden
        if (data && data.photos && data.photos.length > 0) {
            const photo = data.photos[0]; // Wir nehmen das erste (beliebteste/neueste) Bild
            return {
                url: photo.thumbnail_large.src,
                photographer: photo.photographer,
                link: photo.link
            };
        }
    } catch (err) {
        console.warn("Planespotters API Fehler:", err);
    }
    return null;
}

// Manuelles Leeren der Vorschau
window.clearPlanespottersPreview = function() {
    const previewEl = document.getElementById('planespotters-preview');
    if (previewEl) previewEl.classList.add('hidden');
    currentPlanespottersData = null;
};

async function initializeApp() {
  if (isAppInitialized) return;
  isAppInitialized = true;

  let user;
  
  document.getElementById("auth-container").classList.add("hidden");
  document.getElementById("app-container").classList.remove("hidden");

  // 🚀 NEU: Boot-Screen nach Login wieder einblenden (falls er durch Logout weg war)
  const bootScreen = document.getElementById('app-boot-screen');
  if (bootScreen) {
      bootScreen.classList.remove('hidden', 'opacity-0');
  }

  try {
    const { data, error } = await supabaseClient.auth.getUser();
    if (error) throw error;
    user = data.user;

    // 🚀 NEU: Prüfen, ob wir über einen Einladungs-Link gekommen sind
    const urlParams = new URLSearchParams(window.location.search);
    const inviteId = urlParams.get('invite');
    if (inviteId && user && inviteId !== user.id) {
        handleFriendInvite(inviteId, user.id);
        // Die URL sofort bereinigen, damit der Dialog beim Neuladen nicht nochmal kommt
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    // --- BILLING INIT ---
    // Wir übergeben die ID, damit RevenueCat den User zuordnen kann
    await initializeBilling(user.id);
    // --------------------

    if (user) {
      const userDisplay = document.getElementById("user-display");
      if (userDisplay) {
        userDisplay.textContent = user.email;
      }

      // --- ✅ STATUS-PRÜFUNG & SELBSTHEILUNG ---
      const meta = user.user_metadata || {};
      
      // Letzte Flug-ID laden
      if (meta.last_flight_id) {
          globalLastFlightId = meta.last_flight_id;
          window.pendingFlightFocusId = meta.last_flight_id; // 👈 NEU: Fokus in die Warteschlange legen
      }
      
      let isPro = false;
      let performDbCorrection = false;

      // 🚀 1. REVENUECAT (NATIV) HAT VORRANG!
      const isNative = typeof isNativeApp === 'function' ? isNativeApp() : (typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform());
      
      if (isNative && window.currentUserSubscription === "pro") {
          isPro = true;
      } 
      // 🌍 2. SUPABASE (WEB) ALS ZWEITE INSTANZ
      else if (meta.subscription_status === "pro") {
        if (meta.subscription_end) {
          currentSubscriptionEnd = Number(meta.subscription_end);
          const nowInSeconds = Math.floor(Date.now() / 1000);

          if (currentSubscriptionEnd > (nowInSeconds - 30)) {
            isPro = true;
          } else {
            console.warn("Status: Datum abgelaufen! Markiere für DB-Korrektur...");
            isPro = false;
            performDbCorrection = true;
          }
        } else {
          const validSources = ['lifetime', 'google_play', 'apple_app_store', 'stripe'];
          
          if (validSources.includes(meta.subscription_source)) {
              isPro = true;
          } else {
              console.warn("Status Inkonsistenz: PRO ohne Datum und unbekannte Quelle. Setze auf FREE.");
              isPro = false;
              performDbCorrection = true;
          }
        }
      }

      // Status global setzen
      currentUserSubscription = isPro ? "pro" : "free";
      window.currentUserSubscriptionSource = meta.subscription_source || null;

      // --- 🛠 DB REPARATUR DURCHFÜHREN ---
      if (performDbCorrection && !isPro) {
          console.log("Führe DB-Korrektur durch (Setze Status auf FREE)...");
          supabaseClient.auth.updateUser({
              data: { subscription_status: 'free', subscription_end: null }
          });
      }
      // --- ENDE STATUS-PRÜFUNG ---

      // --- ✅ PROFIL & UI UPDATES ---
      loadUserProfile(user);

      // 🔔 PUSH-NOTIFICATIONS INITIALISIEREN
      if (typeof initPushNotifications === 'function') {
          initPushNotifications();
      }

      // 2. Schloss am Scanner-Button steuern
      const scannerLock = document.getElementById("scanner-lock");
      if (currentUserSubscription === "pro") {
          if (scannerLock) scannerLock.classList.add("hidden");
      } else {
          if (scannerLock) scannerLock.classList.remove("hidden");
      }
    } else {
      currentUserSubscription = "free";
    }
  } catch (e) {
    console.error("Fehler beim Abrufen des Benutzers:", e);
    currentUserSubscription = "free";
  }

  await migrateAndLoadAirports();

  if (!map) {
    map = L.map("flight-map-container", {
      gestureHandling: true
    }).setView([20, 0], 2);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    routeLayer = L.layerGroup().addTo(map);
  }

  // 🚀 BUGHUNT FIX: Versionsnummer laden und ins Profil-Tab schreiben
  if (typeof displayAppVersion === 'function') {
      displayAppVersion();
  }

  // --- Event-Listener: ---
  const menu = document.getElementById("burger-menu");
  const menuBtn = document.getElementById("burger-menu-btn");
  if (menu && menuBtn) {
      document.addEventListener("click", function (event) {
        if (
          !menu.classList.contains("hidden") &&
          !menu.contains(event.target) &&
          !menuBtn.contains(event.target)
        ) {
          if (typeof toggleBurgerMenu === 'function') toggleBurgerMenu();
        }
      });
  }

  const autopilotSummary = document.querySelector('[data-i18n="autoPilot"]')?.closest("summary");
  if (autopilotSummary) {
    autopilotSummary.addEventListener("click", (e) => {
      if (currentUserSubscription === "free") {
        e.preventDefault();
        openPremiumModal("autopilot");
      }
    });
  }

  const photoLabelInput = document.querySelector('label[for="flightPhoto"]');
  if (photoLabelInput) {
    photoLabelInput.addEventListener("click", (e) => {
      if (currentUserSubscription === "free") {
        e.preventDefault(); 
        e.stopPropagation();
        openPremiumModal("photos"); 
      }
    });
  }

  // --- CHRONIK STEUERUNG ---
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
          // stopped oder idle
          playBtn.classList.remove('hidden');
      }
  };

  const flightClassEl = document.getElementById("flightClass");
  if (flightClassEl) flightClassEl.addEventListener("change", updateFlightDetails);
  
  const chartViewYear = document.getElementById("chart-view-year");
  if (chartViewYear) chartViewYear.addEventListener("click", () => setChartTimeframe("year"));
  
  const chartViewMonth = document.getElementById("chart-view-month");
  if (chartViewMonth) chartViewMonth.addEventListener("click", () => setChartTimeframe("month"));
  
  const pwdChangeForm = document.getElementById("password-change-form");
  if (pwdChangeForm) pwdChangeForm.addEventListener("submit", changePassword);

  const flightPhotoEl = document.getElementById("flightPhoto");
  if (flightPhotoEl) {
      flightPhotoEl.addEventListener("change", (event) => {
        const files = event.target.files;
        const previewText = document.getElementById("photo-preview-text");
        const previewContainer = document.getElementById("photo-preview-container");

        if (files && files.length > 0) {
          if(previewText) previewText.textContent = getTranslation("form.filesSelected").replace("{count}", files.length);
          if(previewContainer) previewContainer.classList.remove("hidden");
        } else {
          if(previewText) previewText.textContent = getTranslation("form.noFileSelected");
          if(previewContainer) previewContainer.classList.add("hidden");
        }
      });
  }

  const depEl = document.getElementById("departure");
  if (depEl) {
      depEl.addEventListener("input", () => {
        updateAutocompleteList("departure", "departure-list");
        updateFlightDetails();
      });
  }
  const arrEl = document.getElementById("arrival");
  if (arrEl) {
      arrEl.addEventListener("input", () => {
        updateAutocompleteList("arrival", "arrival-list");
        updateFlightDetails();
      });
  }

  // 🚀 BUGHUNT FIX: Radar-Suche an die hauseigene AvioSphere-Autocomplete-Engine klemmen!
  const radarAirportEl = document.getElementById("radar-airport-input");
  if (radarAirportEl) {
      radarAirportEl.addEventListener("input", () => {
          if (typeof updateAutocompleteList === 'function') {
              updateAutocompleteList("radar-airport-input", "radar-airport-list");
          }
      });
  }
  
  const lbAircraft = document.getElementById("logbook-view-aircraft");
  if (lbAircraft) lbAircraft.addEventListener("click", () => renderLogbookView("aircraftType"));
  
  const lbAirline = document.getElementById("logbook-view-airline");
  if (lbAirline) lbAirline.addEventListener("click", () => renderLogbookView("airline"));
  
  const lbAirport = document.getElementById("logbook-view-airport");
  if (lbAirport) lbAirport.addEventListener("click", () => renderLogbookView("airport"));
  
  const lbReg = document.getElementById("logbook-view-registration");
  if (lbReg) lbReg.addEventListener("click", () => renderLogbookView("registration"));

  const importFileInp = document.getElementById("import-file-input");
  if (importFileInp) importFileInp.addEventListener("change", handleImport);

  const showGlobeBtn = document.getElementById("show-globe-btn");
  if (showGlobeBtn) showGlobeBtn.addEventListener("click", openGlobeModal);

  const printBookBtn = document.getElementById("print-book-btn");
  if (printBookBtn) printBookBtn.addEventListener("click", triggerPrintView_FlightsTab);

  // --- ENDE Event-Listener ---

  // Initiales Rendern der App
  showTab("radar"); // 🚀 BUGHUNT FIX: Es heißt jetzt "radar", nicht mehr "fluege"!
  renderFlights();
  displayAppVersion();
  showFirstStepsTutorial();
  updateLockVisuals();
  
  initLiveWidget();
  initUpcomingWidget();
  // 🚀 NEU: Profil-Rang initial beim Start laden
  getFlights().then(flights => {
      if (typeof updateUserRank === 'function') updateUserRank(flights.length);
      
      // 🚀 DATA FEATURE: Hausmeister starten (Silent Sync für gestern)
      if (typeof silentPostFlightSync === 'function') {
          silentPostFlightSync(flights); // Hier heißt das Array 'flights' statt 'allFlights'
      }
  });

  // --- ✅ UPDATE: LIVE-CHECK ---
  setInterval(async () => {
    if (isNativeApp() && typeof refreshSubscriptionStatus === 'function') {
         await refreshSubscriptionStatus();
    }
    if (currentUserSubscription === "pro" && currentSubscriptionEnd) {
      const now = Math.floor(Date.now() / 1000);
      if (now > currentSubscriptionEnd) {
        console.warn("Live-Check: Subscription expired (Time Check).");
        currentUserSubscription = "free";
        updateLockVisuals();
        supabaseClient.auth.updateUser({
            data: { subscription_status: 'free', subscription_end: null }
        });
      }
    }
  }, 60000); 

  // Trips laden
  loadTripsIntoDropdown();
  populateTripFilterDropdown();

  // --- OFFLINE SYNC LISTENER ---
  syncOfflineFlights();
  autoSyncMissingFlightData();

  window.addEventListener('online', () => {
      console.log("🌐 Verbindung wiederhergestellt. Starte Sync...");
      syncOfflineFlights();
  });

  // 🚀 NEU: Boot-Screen sanft ausblenden, wenn die App ready ist!
  setTimeout(() => {
      const bootScreen = document.getElementById('app-boot-screen');
      if (bootScreen) {
          bootScreen.classList.add('opacity-0');
          setTimeout(() => bootScreen.classList.add('hidden'), 500);
      }
  }, 600);
}

// ==========================================
// OFFLINE SYNC LOGIC
// ==========================================

function saveFlightOffline(flightData) {
    // 1. Hole bestehende Queue aus LocalStorage
    let queue = [];
    try {
        queue = JSON.parse(localStorage.getItem('offline_flight_queue') || '[]');
    } catch (e) { queue = []; }
    
    // 2. Flug markieren und hinzufügen
    flightData._isOffline = true; 
    flightData._timestamp = new Date().getTime(); // Für Sortierung
    queue.push(flightData);
    
    // 3. Speichern
    localStorage.setItem('offline_flight_queue', JSON.stringify(queue));
    
    showMessage(
      getTranslation("toast.saveOffline") || "Offline gespeichert",
      getTranslation("toast.noInternet") || "Kein Internet. Flug wurde lokal gespeichert und wird später übertragen.",
      "info"
    );
}

async function syncOfflineFlights() {
    // Nur ausführen, wenn wir online sind
    if (!navigator.onLine) return;

    let queue = [];
    try {
        queue = JSON.parse(localStorage.getItem('offline_flight_queue') || '[]');
    } catch (e) { return; }
    
    if (queue.length === 0) return;

    console.log(`🔄 Sync: Versuche ${queue.length} Offline-Flüge zu senden...`);
    showMessage(
    getTranslation("toast.syncTitle") || "Sync", 
    (getTranslation("toast.syncingDesc") || "Übertrage {count} offline gespeicherte Flüge...").replace("{count}", queue.length), 
    "info"
);

    const failedQueue = [];
    let successCount = 0;

    for (const flight of queue) {
        // Aufräumen: Interne Offline-Flags entfernen
        const { _isOffline, _timestamp, ...flightForDb } = flight;

        // --- 📸 NEU: Planespotters Foto beim Sync automatisch nachladen! ---
        if (!flightForDb.planespotters_url && flightForDb.registration) {
            try {
                // Wir rufen die Funktion auf, die wir vorhin angelegt haben
                const photoData = await fetchAircraftPhoto(flightForDb.registration);
                if (photoData) {
                    flightForDb.planespotters_url = photoData.url;
                    flightForDb.planespotters_photographer = photoData.photographer;
                }
            } catch (e) {
                console.warn("Konnte Flugzeugbild beim Sync nicht nachladen", e);
            }
        }
        // -----------------------------------------------------------------

        // Versuchen zu senden
        const { error } = await supabaseClient
            .from("flights")
            .insert(flightForDb);

        if (error) {
            console.error("Sync Fehler für Flug:", flight, error);
            // Bei Fehler behalten wir ihn in der Queue
            failedQueue.push(flight);
        } else {
            successCount++;
        }
    }

    // Queue aktualisieren (nur die fehlgeschlagenen bleiben übrig)
    localStorage.setItem('offline_flight_queue', JSON.stringify(failedQueue));

    if (successCount > 0) {
        showMessage(
            getTranslation("toast.syncSuccess") || "Sync erfolgreich", 
            (getTranslation("toast.flightsTransferred") || "{successCount} Flüge wurden nachgetragen.").replace("{successCount}", successCount), 
            "success"
        );
        
        // Liste neu laden, damit die neuen Flüge erscheinen
        if (typeof renderFlights === 'function') {
             // Cache leeren erzwingen durch direkten Abruf
             allFlightsUnfiltered = await getFlights();
             renderFlights(allFlightsUnfiltered);
        }
    }
    
    if (failedQueue.length > 0) {
        // Silent Log, um den User nicht zu nerven, oder kleine Info
        console.warn(`${failedQueue.length} Flüge konnten noch nicht gesendet werden.`);
    }
}

// =================================================================
// DEMO MODE LOGIC (FIXED)
// =================================================================

function getDemoData() {
    // KORRIGIERTE STRUKTUR: Keys entsprechen jetzt exakt dem, was ui.js erwartet!
    return [
      {
        id: 9001,
        date: "2024-03-10",
        departure: "FRA",
        arrival: "JFK",
        depName: "Frankfurt am Main",
        arrName: "New York JFK",
        depLat: 50.0333,
        depLon: 8.5706,
        arrLat: 40.6397,
        arrLon: -73.7789,
        distance: 6200,
        time: "8h 30m",
        flightNumber: "LH400",
        airline: "Lufthansa",
        aircraftType: "Boeing 747-8",
        registration: "D-ABYA",
        class: "First",
        co2_kg: 1200,
        notes: "Start of the world trip! Fantastic service on the upper deck. *** Start der Weltreise! Fantastischer Service im Oberdeck.",
        photo_url: []
      },
      {
        id: 9002,
        date: "2024-03-15",
        departure: "JFK",
        arrival: "SFO",
        depName: "New York JFK",
        arrName: "San Francisco",
        depLat: 40.6397,
        depLon: -73.7789,
        arrLat: 37.6188,
        arrLon: -122.375,
        distance: 4150,
        time: "6h 25m",
        flightNumber: "UA1543",
        airline: "United Airlines",
        aircraftType: "Boeing 737 MAX 9",
        registration: "N37532",
        class: "Economy",
        co2_kg: 350,
        notes: "Transcontinental flight. Great view over the Rockies. *** Transkontinentalflug. Tolle Aussicht über die Rockies.",
        photo_url: []
      },
      {
        id: 9003,
        date: "2024-03-20",
        departure: "SFO",
        arrival: "SIN",
        depName: "San Francisco",
        arrName: "Singapore Changi",
        depLat: 37.6188,
        depLon: -122.375,
        arrLat: 1.3644,
        arrLon: 103.991,
        distance: 13600,
        time: "17h 10m",
        flightNumber: "SQ31",
        airline: "Singapore Airlines",
        aircraftType: "Airbus A350-900ULR",
        registration: "9V-SGB",
        class: "Business",
        co2_kg: 980,
        notes: "One of the longest flights in the world! *** Einer der längsten Flüge der Welt!",
        photo_url: []
      },
      {
        id: 9004,
        date: "2024-03-25",
        departure: "SIN",
        arrival: "DXB",
        depName: "Singapore Changi",
        arrName: "Dubai Intl",
        depLat: 1.3644,
        depLon: 103.991,
        arrLat: 25.2532,
        arrLon: 55.3657,
        distance: 5850,
        time: "7h 20m",
        flightNumber: "EK405",
        airline: "Emirates",
        aircraftType: "Airbus A380-800",
        registration: "A6-EEO",
        class: "Economy",
        co2_kg: 420,
        notes: "Stopover in the desert. *** Zwischenstopp in der Wüste.",
        photo_url: []
      },
      {
        id: 9005,
        date: "2024-03-28",
        departure: "DXB",
        arrival: "FRA",
        depName: "Dubai Intl",
        arrName: "Frankfurt am Main",
        depLat: 25.2532,
        depLon: 55.3657,
        arrLat: 50.0333,
        arrLon: 8.5706,
        distance: 4850,
        time: "6h 45m",
        flightNumber: "LH631",
        airline: "Lufthansa",
        aircraftType: "Airbus A330-300",
        registration: "D-AIKO",
        class: "Premium Eco",
        co2_kg: 400,
        notes: "Back home. Journey complete. *** Zurück zu Hause. Reise beendet.",
        photo_url: []
      }
    ];
}

async function startDemoMode() {
    console.log("Starte Demo-Modus...");
    isDemoMode = true;
    
    // Globale Variablen setzen
    currentUserSubscription = "free"; 
    window.currentUserSubscriptionSource = "demo";

    // 1. UI umschalten
    document.getElementById("auth-container").classList.add("hidden");
    document.getElementById("app-container").classList.remove("hidden");
    
    const bootScreen = document.getElementById('app-boot-screen');
    if (bootScreen) {
        bootScreen.classList.remove('hidden', 'opacity-0');
    }
    
    const userDisplay = document.getElementById("user-display");
    if (userDisplay) {
        userDisplay.textContent = getTranslation("demo.userBadge") || "Demo Pilot 🚀";
    }

    // 2. Demo-Daten laden
    let demoData = getDemoData();
    demoData = resequenceAndAssignNumbers(demoData);
    window.flights = demoData; 

    // 🚀 NEU: Auch den Demo-Pilot bewerten
    if (typeof updateUserRank === 'function') updateUserRank(demoData.length);

    window.airportData = window.airportData || {};
    Object.assign(window.airportData, {
        "FRA": { name: "Frankfurt am Main", lat: 50.0333, lon: 8.5706, country_code: "DE" },
        "JFK": { name: "New York JFK", lat: 40.6397, lon: -73.7789, country_code: "US" },
        "SFO": { name: "San Francisco", lat: 37.6188, lon: -122.375, country_code: "US" },
        "SIN": { name: "Singapore Changi", lat: 1.3644, lon: 103.991, country_code: "SG" },
        "DXB": { name: "Dubai Intl", lat: 25.2532, lon: 55.3657, country_code: "AE" }
    });

    // 🚀 BUGHUNT FIX 1: ZUERST DIE KARTE INITIALISIEREN!
    if (!map) {
        try {
            map = L.map("flight-map-container", {
                gestureHandling: true
            }).setView([20, 0], 2);
            L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
              attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            }).addTo(map);
            routeLayer = L.layerGroup().addTo(map);
            
            // Wichtig: MarkerCluster initialisieren, sonst crasht 'clearLayers'
            if (typeof L.markerClusterGroup === 'function') {
                window.markerClusterGroup = L.markerClusterGroup({
                    maxClusterRadius: 40,
                    spiderfyOnMaxZoom: true,
                    showCoverageOnHover: false,
                    zoomToBoundsOnClick: true
                });
                map.addLayer(window.markerClusterGroup);
            }
        } catch (e) {
            console.error("Fehler beim Initialisieren der Karte:", e);
        }
    }

    // 🚀 BUGHUNT FIX 2: ERST JETZT DEN TAB WECHSELN!
    showTab('timeline'); 

    // 4. Listen rendern
    if (typeof renderFlights === 'function') {
        await renderFlights(demoData); 
        
        setTimeout(() => {
             if(typeof drawAllRoutesOnMap === 'function') {
                 drawAllRoutesOnMap(demoData);
                 window.isAllRoutesViewActive = true;
                 
                 const btn = document.getElementById("toggle-map-view-btn");
                 if (btn) {
                     btn.innerHTML = `<span class="material-symbols-outlined text-[18px]">location_on</span>`;
                     btn.classList.add('bg-primary', 'text-white', 'border-primary');
                     btn.classList.remove('bg-surface-container-high', 'text-on-surface/80', 'dark:text-slate-200');
                     btn.title = getTranslation("singleView") || "Einzelansicht";
                 }
                 
                 // 🚀 BUGHUNT FIX: Chronik-Controls sofort einblenden!
                 const chronicleContainer = document.getElementById('chronicle-controls-container');
                 if (chronicleContainer) {
                     chronicleContainer.classList.remove('hidden');
                 }
             }
        }, 500);
    }
    
    // UI sperren
    lockUiForDemo();

    setTimeout(() => {
        if (bootScreen) {
            bootScreen.classList.add('opacity-0');
            setTimeout(() => bootScreen.classList.add('hidden'), 500);
        }
    }, 600);

    showMessage(
        getTranslation("demo.welcomeTitle") || "Demo-Modus", 
        getTranslation("demo.welcomeBody") || "Willkommen! Du siehst nun Beispieldaten.", 
        "success"
    );
}

function lockUiForDemo() {
    // 1. Floating Action Button (Neuer Flug) verstecken
    const fab = document.getElementById('add-flight-fab');
    if (fab) fab.classList.add('hidden');

    // 2. Gefährliche Buttons in der Liste & Profil verstecken
    // (Die 2D Karte erlauben wir im Demo Modus, deshalb ist 'toggle-map-view-btn' raus!)
    const dangerousButtons = [
        'print-book-btn', 
        'return-flight-btn',
        'btn-save-profile' // <-- Profil-Sperre
    ];
    
    dangerousButtons.forEach(id => {
        const btn = document.getElementById(id);
        if (btn) {
            btn.classList.add('hidden');
            btn.style.display = 'none'; 
        }
    });
    
    // 3. Refresh-Button im Leaderboard verstecken
    const refreshBtn = document.querySelector('button[onclick="loadLeaderboard()"]');
    if (refreshBtn) refreshBtn.classList.add('hidden');

    // 4. Import / Export / Account-Einstellungen verstecken
    const importLabel = document.querySelector('label[for="import-file-input"]');
    if (importLabel) importLabel.classList.add('hidden');

    const pwdBtn = document.querySelector('button[onclick="showPasswordChangeModal()"]');
    const logoutBtn = document.querySelector('button[onclick="logout()"]');
    if (pwdBtn) pwdBtn.classList.add('hidden');
    if (logoutBtn) logoutBtn.classList.add('hidden');

    // 5. "Demo Beenden" Button im Profil GANZ WICHTIG einblenden!
    const exitBtn = document.getElementById('menu-exit-demo-btn');
    if (exitBtn) {
        exitBtn.classList.remove('hidden');
        exitBtn.textContent = getTranslation("demo.exit") || "🚪 Demo Beenden";
    }
}

// Globale Funktionen für HTML-Aufrufe
// *** Hauptfunktion (jetzt für Loggen & Aktualisieren) ***
window.logFlight = async function () {
  // --- NEU: DEMO CHECK ---
    if (isDemoMode) {
        showMessage(
          getTranslation("demo.demoModus") || "Demo-Modus",
          getTranslation("demo.noDataSaved") || "Im Demo-Modus können keine Daten gespeichert werden.",
          "info"
        );
        return;
    }
    // -----------------------

  if (currentlyEditingFlightData !== null) {
    await updateFlight();
    return;
  }

  const logButton = document.getElementById("log-button");
  logButton.textContent = getTranslation("form.buttonSaving") || "Saving...";
  logButton.disabled = true;

  // --- OFFLINE-FREUNDLICHER LOGIN CHECK ---
  const {
    data: { session },
  } = await supabaseClient.auth.getSession();

  // Wir holen uns den User aus der lokalen Session
  const user = session?.user;

  if (!user) {
    showMessage(getTranslation("toast.errorTitle"), getTranslation("toast.notLoggedIn"), "error");
    
    // UI zurücksetzen, damit der Button nicht hängen bleibt
    if (logButton) {
        logButton.textContent = getTranslation("form.buttonLogFlight") || "Log Flight";
        logButton.disabled = false;
    }
    return;
  }
  // ----------------------------------------

  // --- ✅ NEU: FLUG-LIMIT PRÜFEN ---
  // Wir holen kurz die Liste der Flüge, um zu zählen
  const allFlights = await getFlights();

  if (currentUserSubscription === "free" && allFlights.length >= 15) {
    /*
		showMessage(
            getTranslation("messages.limitTitle") || "Limit erreicht", 
            getTranslation("messages.limitBody") || "Bitte upgrade auf Pro für unbegrenzte Flüge.", 
            "error"
        );
		*/

    // ✅ NEUE VARIANTE: Modal öffnen!
    openPremiumModal();

    // Button wieder freigeben
    logButton.textContent =
      getTranslation("logFlightNewFlight") || "Flug loggen";
    logButton.disabled = false;
    return; // Funktion abbrechen
  }
  // --- ENDE NEU ---

  // --- ✅ NEU: FOTO-UPLOAD (Nur für Pro) ---
  let filesToUpload = Array.from(document.getElementById("flightPhoto").files);
  let photoUrls = []; // Standardmäßig leer

  if (currentUserSubscription === "pro") {
    // Nur Pro-Nutzer dürfen diesen Block ausführen

    if (filesToUpload.length > MAX_PHOTOS_PER_FLIGHT) {
      const errorMsg = (
        getTranslation("messages.uploadLimitCount") || "Limit erreicht"
      ).replace(/{count}/g, MAX_PHOTOS_PER_FLIGHT);
      showMessage("Upload-Limit", errorMsg, "info");

      filesToUpload = filesToUpload.slice(0, MAX_PHOTOS_PER_FLIGHT);
    }

    photoUrls = await uploadFlightPhotos(filesToUpload);
  }
  // Free-Nutzer überspringen den Upload, 'photoUrls' bleibt []
  // --- ENDE NEU ---

  const depCodeInput = document
    .getElementById("departure")
    .value.trim()
    .toUpperCase();
  const arrCodeInput = document
    .getElementById("arrival")
    .value.trim()
    .toUpperCase();

  // --- ✅ KORRIGIERTE DATEN-ABFRAGE-LOGIK ---

  // 1. Versuche, Daten aus dem Cache zu holen
  let departureAirport = findAirport(depCodeInput);
  let arrivalAirport = findAirport(arrCodeInput);

  // 2. Prüfe Abflughafen
  if (!departureAirport || !departureAirport.country_code) {
    const results = await window.fetchExternalAirport(depCodeInput);
    if (results && results.length > 0) {
      departureAirport = results[0];
    }
  }

  // 3. Prüfe Zielflughafen
  if (!arrivalAirport || !arrivalAirport.country_code) {
    const results = await window.fetchExternalAirport(arrCodeInput);
    if (results && results.length > 0) {
      arrivalAirport = results[0];
    }
  }

  // --- ENDE KORRIGIERTE LOGIK ---

  if (!departureAirport || !arrivalAirport) {
    showMessage(getTranslation("toast.errorTitle"), getTranslation("toast.airportNotFound"), "error");
    logButton.textContent = getTranslation("flights.logFlightBtn") || "Flug loggen und speichern";
    logButton.disabled = false;
    return;
  }

  // 4. Speichere die Daten
  await cacheAndSaveAirport(departureAirport);
  await cacheAndSaveAirport(arrivalAirport);

  const distance = calculateDistance(
    departureAirport.lat,
    departureAirport.lon,
    arrivalAirport.lat,
    arrivalAirport.lon
  );
  const newFlightId = new Date().getTime();

  // --- NEU: Logo & Name holen (LOKAL statt Netlify) ---
  const rawAirlineInput = document.getElementById("airline").value.trim();
  let finalAirlineName = rawAirlineInput;
  let finalAirlineLogo = null;
  let detectedIata = ""; // 🚀 WICHTIG: Speichert den Code für die Flugnummer-Korrektur

  if (rawAirlineInput.length >= 2) {
      let iataCode = "";
      
      // 1. Smarte Suche im Lexikon
      if (typeof window.AIRLINE_MAPPING !== 'undefined') {
          // A: Exakter Treffer (Name oder Code)
          let found = Object.values(window.AIRLINE_MAPPING).find(
              m => m.name.toLowerCase() === rawAirlineInput.toLowerCase() || m.iata === rawAirlineInput.toUpperCase()
          );
          
          // B: Fuzzy-Suche (findet "Discover Airlines" auch wenn du "EW Discover" tippst)
          if (!found) {
              found = Object.values(window.AIRLINE_MAPPING).find(
                  m => rawAirlineInput.toLowerCase().includes(m.name.toLowerCase()) || m.name.toLowerCase().includes(rawAirlineInput.toLowerCase())
              );
          }
          
          if (found && found.iata) {
              iataCode = found.iata;
              finalAirlineName = found.name; // Überschreibt deine Eingabe mit dem sauberen, offiziellen Namen!
          }
      }

      // 2. Notfall-Rettung: Nur anwenden, wenn du exakt 2 Buchstaben tippst (z.B. "LH" oder "4Y")
      if (!iataCode && rawAirlineInput.length === 2) {
          iataCode = rawAirlineInput.toUpperCase();
      }

      // 3. Logo setzen
      if (iataCode) {
          detectedIata = iataCode;
          finalAirlineLogo = `https://images.kiwi.com/airlines/128x128/${iataCode}.png`;
      }
  }

  // =========================================================
  // 🚀 BUGHUNT FIX: Flugnummern intelligent reparieren!
  // =========================================================
  let rawFlightNum = document.getElementById("flightNumber").value.trim().toUpperCase();
  if (/^\d+$/.test(rawFlightNum) && detectedIata) {
      rawFlightNum = detectedIata + rawFlightNum;
  }
  // =========================================================

  const flightClass = document.getElementById("flightClass").value;
  const calculatedCO2 = calculateCO2(distance, flightClass);

  const priceInput = document.getElementById("price").value;

  // 🚀 BUGHUNT-FIX: Fehlendes Planespotters-Bild in letzter Sekunde sichern
  const regValueForPhoto = document.getElementById("registration").value.trim().toUpperCase();
  if (regValueForPhoto && !currentPlanespottersData) {
      currentPlanespottersData = await fetchAircraftPhoto(regValueForPhoto);
  }

  // =========================================================
  // 🌤️ SCHRITT 1: WETTER FÜR NEUEN FLUG LADEN UND SPEICHERN
  // =========================================================
  let depWeather = null;
  let arrWeather = null;
  const flightDateStr = document.getElementById("flightDate").value || new Date().toISOString().slice(0, 10);
  const todayStrForWeather = new Date().toISOString().split('T')[0];

  // 🚀 BUGHUNT FIX: Aktuelles Wetter nur für heutige oder zukünftige Flüge laden!
  if (navigator.onLine && flightDateStr >= todayStrForWeather) {
      try {
          depWeather = await window.fetchAviationWeather(departureAirport.code);
          arrWeather = await window.fetchAviationWeather(arrivalAirport.code);
      } catch (we) {
          console.warn("Wetter konnte beim Speichern nicht geladen werden:", we);
      }
  }
  // =========================================================
  
  const newFlightForSupabase = {
    flight_id: newFlightId,
    user_id: user.id,
    status: "scheduled", // 🚀 BUGHUNT FIX: Status explizit setzen!
    date:
      document.getElementById("flightDate").value ||
      new Date().toISOString().slice(0, 10),
    departure: departureAirport.code,
    arrival: arrivalAirport.code,
    distance: Math.round(distance),
    time: estimateFlightTime(distance),
    class: document.getElementById("flightClass").value,
    co2_kg: calculatedCO2,
    flightNumber: rawFlightNum,
    // ✅ NEU HINZUFÜGEN:
    trip_id: document.getElementById("tripSelect").value || null,
    airline: finalAirlineName,       // Name aus API oder Eingabefeld
    airline_logo: finalAirlineLogo,  // Das neue Logo-Feld
    aircraftType: document.getElementById("aircraftType").value.trim(),
    notes: document.getElementById("notes").value.trim(),
    depLat: departureAirport.lat,
    depLon: departureAirport.lon,
    arrLat: arrivalAirport.lat,
    arrLon: arrivalAirport.lon,
    depName: departureAirport.name,
    arrName: arrivalAirport.name,
    photo_url: photoUrls, // Hier wird entweder das Array oder [] übergeben
    price:
      priceInput !== "" && !isNaN(parseFloat(priceInput))
        ? parseFloat(priceInput)
        : null,
    currency:
      document.getElementById("currency").value.trim().toUpperCase() || null,
    registration:
      document.getElementById("registration").value.trim().toUpperCase() ||
      null,
    
    weather_dep: depWeather, // 🌤️ NEU: Abflug-Wetter speichern
    weather_arr: arrWeather, // 🌤️ NEU: Ankunft-Wetter speichern

      // 📸 NEU: Planespotters Daten speichern
    planespotters_url: currentPlanespottersData ? currentPlanespottersData.url : null,
    planespotters_photographer: currentPlanespottersData ? currentPlanespottersData.photographer : null,
  };

  // ================================================================
  // 🚀 BUGHUNT FIX: ZEITSTEMPEL & GATES AUS DER SUCHE ÜBERNEHMEN
  // ================================================================
  if (window.tempSelectedFlightData) {
      if (window.tempSelectedFlightData.dep_time_ts) {
          newFlightForSupabase.dep_time_ts = window.tempSelectedFlightData.dep_time_ts;
      }
      if (window.tempSelectedFlightData.arr_time_ts) {
          newFlightForSupabase.arr_time_ts = window.tempSelectedFlightData.arr_time_ts;
      }
      if (window.tempSelectedFlightData.fa_duration_minutes) {
          newFlightForSupabase.fa_duration_minutes = window.tempSelectedFlightData.fa_duration_minutes;
      }
      // 🚀 WICHTIGER FIX: Sobald echte FA-Dauer oder Timestamps da sind, Schätz-Text löschen!
      if (window.tempSelectedFlightData.fa_duration_minutes || (window.tempSelectedFlightData.dep_time_ts && window.tempSelectedFlightData.arr_time_ts)) {
          newFlightForSupabase.time = null;
      }
      
      // 🚀 NEU: Historische Zeiten & Gates mitspeichern
      if (window.tempSelectedFlightData.dep_estimated_ts) {
          newFlightForSupabase.dep_estimated_ts = window.tempSelectedFlightData.dep_estimated_ts;
      }
      if (window.tempSelectedFlightData.arr_estimated_ts) {
          newFlightForSupabase.arr_estimated_ts = window.tempSelectedFlightData.arr_estimated_ts;
      }
      if (window.tempSelectedFlightData.dep_terminal) {
          newFlightForSupabase.dep_terminal = window.tempSelectedFlightData.dep_terminal;
      }
      if (window.tempSelectedFlightData.dep_gate) {
          newFlightForSupabase.dep_gate = window.tempSelectedFlightData.dep_gate;
      }
      if (window.tempSelectedFlightData.arr_terminal) {
          newFlightForSupabase.arr_terminal = window.tempSelectedFlightData.arr_terminal;
      }
      if (window.tempSelectedFlightData.arr_gate) {
          newFlightForSupabase.arr_gate = window.tempSelectedFlightData.arr_gate;
      }
      
      // 🚀 NEU: Status erzwingen (z.B. "archived" für alte Flüge)
      if (window.tempSelectedFlightData.status) {
          newFlightForSupabase.status = window.tempSelectedFlightData.status;
      }

      // Die ID sichern
      if (window.tempSelectedFlightData.fa_flight_id) {
          newFlightForSupabase.fa_flight_id = window.tempSelectedFlightData.fa_flight_id;
      }
      
      if (window.tempSelectedFlightData.gps_track) {
          newFlightForSupabase.gps_track = window.tempSelectedFlightData.gps_track;
      }

      // Nach dem Übernehmen leeren wir den Speicher, 
      // damit der nächste manuell eingetippte Flug nicht versehentlich diese Zeiten bekommt!
      window.tempSelectedFlightData = null; 
      console.log("⏱️ Historische Daten erfolgreich an Supabase-Payload angehängt!");
  }
  // ================================================================

  // 🚀 DER EWIGE FLUGSCHREIBER: Letzter Check vor dem Speichern!
  if (newFlightForSupabase.fa_flight_id && (!newFlightForSupabase.gps_track || newFlightForSupabase.gps_track.length === 0)) {
      console.log("📍 Lade GPS-Track für Supabase herunter...");
      try {
          const trackUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-track?fa_flight_id=${encodeURIComponent(newFlightForSupabase.fa_flight_id)}`;
          const trackRes = await fetch(trackUrl);
          if (trackRes.ok) {
              const trackData = await trackRes.json();
              if (trackData.positions && trackData.positions.length > 1) {
                  newFlightForSupabase.gps_track = trackData.positions
                      .filter(p => p.latitude && p.longitude)
                      .map(p => [p.latitude, p.longitude]);
              }
          }
      } catch(e) { console.warn("GPS Track Fehler", e); }
  }

  // --- OFFLINE CHECK & SAVE ---
  if (!navigator.onLine) {
      // 1. Warnung bzgl. Fotos (da Supabase Storage offline nicht geht)
      if (filesToUpload && filesToUpload.length > 0) {
          alert(
              getTranslation("toast.offlinePhotoWarning") || 
              "Hinweis: Fotos können im Offline-Modus leider nicht gespeichert werden. Bitte fügen Sie diese später hinzu."
          );
          newFlightForSupabase.photo_url = []; // Fotos leeren
      }

      // 2. Lokal speichern
      saveFlightOffline(newFlightForSupabase);
      
      // 3. UI zurücksetzen (wie beim Erfolg)
      resetForm();
      logButton.textContent = getTranslation("form.buttonLogFlight") || "Log Flight";
      logButton.disabled = false;
      return; // 🛑 HIER ABBRECHEN, NICHT AN SUPABASE SENDEN
  }
  // -----------------------------

  // Normaler Online-Insert (Dein bestehender Code)
  const { error } = await supabaseClient
    .from("flights")
    .insert(newFlightForSupabase);

  if (error) {
    showMessage(getTranslation("toast.saveErrorTitle"), getTranslation("toast.saveErrorBody"), "error");
    console.error("Supabase Insert Error:", error);
  } else {
    showMessage(getTranslation("toast.successTitle"), getTranslation("toast.flightSaved"), "success");
    resetForm();
    
    // ================================================================
    // 🔔 PUSH-ALERT BEI FLIGHTAWARE REGISTRIEREN
    // ================================================================
    // Wir setzen Alerts nur für Flüge, die eine FlightAware ID haben 
    // und NICHT in der Vergangenheit liegen (FlightAware lehnt historische Alerts ab).
    const targetFlightDate = newFlightForSupabase.date;
    const todayStrAlert = new Date().toISOString().split('T')[0];
    
    // ================================================================

    // ID in Supabase Metadaten speichern
    supabaseClient.auth.updateUser({
        data: { last_flight_id: newFlightId }
    }).then(() => {
        globalLastFlightId = newFlightId; 
        console.log("Last Flight ID gespeichert:", newFlightId);
    });

    if (typeof closeAddFlightModal === 'function') closeAddFlightModal();
    
    const flightDateStr = newFlightForSupabase.date;
    const todayStr = new Date().toISOString().slice(0, 10);
    
    if (flightDateStr >= todayStr) {
        showTab("radar"); // In die Zukunft springen
    } else {
        showTab("timeline"); // In die Vergangenheit springen
    }
    
    // 🚀 BUGHUNT FIX: Zwingt die Liste zum frischen DB-Download!
    currentlyFilteredFlights = null;
    
    renderFlights(null, newFlightId);
    initLiveWidget(); 
    initUpcomingWidget(); 

    getFlights().then(flights => {
        checkAndAskForReview(flights.length);
    });

    // ================================================================
    // 🚀 INSTANT-SYNC & SOFORT-ALERT (Für Flüge Heute & Morgen)
    // ================================================================
    setTimeout(async () => {
        const tomorrowObj = new Date(Date.now() + 86400000);
        const tomorrowStr = tomorrowObj.toISOString().split('T')[0];

        // Greift NUR, wenn der Flug heute oder morgen stattfindet
        if (flightDateStr === todayStr || flightDateStr === tomorrowStr) {
            let activeFaFlightId = newFlightForSupabase.fa_flight_id;

            // 1. Falls der Flug OHNE Lupe eingetragen wurde: Daten & FA-ID schnell nachladen
            if (!activeFaFlightId && newFlightForSupabase.flightNumber) {
                console.log(`🚀 Starte lautlosen Instant-Sync für neuen Flug ${newFlightForSupabase.flightNumber}...`);
                try {
                    const cleanFlightNum = newFlightForSupabase.flightNumber.replace(/\s+/g, '').toUpperCase();
                    const fetchUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-flight?flight_number=${cleanFlightNum}&date=${flightDateStr}&dep=${newFlightForSupabase.departure}&arr=${newFlightForSupabase.arrival}`;
                    const syncRes = await fetch(fetchUrl);
                    
                    if (syncRes.ok) {
                        const flightsArray = await syncRes.json();
                        if (flightsArray && flightsArray.length > 0) {
                            const data = flightsArray[0];
                            const updatePayload = {};

                            if (data.fa_flight_id) {
                                activeFaFlightId = data.fa_flight_id;
                                updatePayload.fa_flight_id = data.fa_flight_id;
                            }
                            if (data.dep_time_ts) updatePayload.dep_time_ts = data.dep_time_ts;
                            if (data.arr_time_ts) updatePayload.arr_time_ts = data.arr_time_ts;
                            if (data.fa_duration_minutes) { updatePayload.fa_duration_minutes = data.fa_duration_minutes; updatePayload.time = null; }
                            if (data.dep_time_ts && data.arr_time_ts) updatePayload.time = null;

                            if (data.dep_terminal) updatePayload.dep_terminal = data.dep_terminal;
                            if (data.dep_gate) updatePayload.dep_gate = data.dep_gate;
                            if (data.arr_terminal) updatePayload.arr_terminal = data.arr_terminal;
                            if (data.arr_gate) updatePayload.arr_gate = data.arr_gate;
                            if (data.registration) updatePayload.registration = data.registration;

                            if (Object.keys(updatePayload).length > 0) {
                                await supabaseClient.from('flights').update(updatePayload).eq('flight_id', newFlightId);
                                console.log(`✅ Instant-Sync erfolgreich! Flug ${newFlightForSupabase.flightNumber} hat sofort Gates/Timestamps erhalten.`);
                                
                                if (flightDateStr === todayStr && typeof initLiveWidget === 'function') initLiveWidget();
                                if (typeof initUpcomingWidget === 'function') initUpcomingWidget();
                            }
                        }
                    }
                } catch (err) {
                    console.warn("Instant-Sync übersprungen. (Cronjob übernimmt später!)", err);
                }
            }

            // 2. 🔔 SOFORT-ALERT SETZEN & IN SUPABASE ALS ERLEDIGT MARKIEREN (alert_set = true)
            const isPro = (typeof currentUserSubscription !== 'undefined' && currentUserSubscription === "pro");
            if (isPro && activeFaFlightId) {
                console.log(`✈️ PRO-User: Setze Sofort-Alert für kurzfristigen Flug (${activeFaFlightId})...`);
                try {
                    const alertUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fa-create-alert`;
                    const alertRes = await fetch(alertUrl, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ fa_flight_id: activeFaFlightId })
                    });

                    if (alertRes.ok || alertRes.status === 409) {
                        // 🛡️ DER DUPLIKAT-KILLER: Sofort alert_set = true setzen, damit der stündliche Cronjob diesen Flug ignoriert!
                        await supabaseClient
                            .from('flights')
                            .update({ alert_set: true })
                            .eq('flight_id', newFlightId);
                        console.log("✅ Sofort-Alert aktiv & 'alert_set = true' in Supabase gesichert!");
                    }
                } catch (alertErr) {
                    console.warn("Sofort-Alert klappte nicht, stündlicher Cronjob übernimmt als Backup:", alertErr);
                }
            }
        }
    }, 1000); // 1 Sekunde Verzögerung, damit die UI flüssig bleibt!
    // ================================================================
  }

  logButton.textContent = getTranslation("form.buttonLogFlight") || "Log Flight";
  logButton.disabled = true;
};

/**
 * KORRIGIERT: Speichert Änderungen, handhabt Hinzufügen UND Löschen von Fotos.
 */
async function updateFlight() {
  // --- NEU: DEMO CHECK ---
    if (isDemoMode) {
    showMessage(
      getTranslation("demo.demoModus") || "Demo-Modus",
      getTranslation("demo.noChangesSaved") || "Im Demo-Modus können keine Änderungen gespeichert werden.",
      "info"
    );
    return;
}
    // -----------------------

  // 1. Auth-Check
  const {
    data: { user },
    error: userError,
  } = await supabaseClient.auth.getUser();
  if (userError || !user) {
    showMessage(getTranslation("toast.errorTitle"), getTranslation("toast.sessionExpired"), "error");
    logout();
    return;
  }

  const logButton = document.getElementById("log-button");
  logButton.textContent = getTranslation("form.buttonUpdating") || "Updating...";
  logButton.disabled = true;

  // 2. Finde die "überlebenden" Fotos (bereits existierende)
  const survivingUrls = Array.from(
    document.querySelectorAll("#existing-photos-preview [data-url]")
  ).map((el) => el.dataset.url);

  // --- ✅ NEU: FOTO-UPDATE LOGIK (Nur Pro darf NEUE hochladen) ---
  let filesToUpload = Array.from(document.getElementById("flightPhoto").files);
  let newUploadedUrls = []; // Standardmäßig leer

  if (currentUserSubscription === "pro") {
    // Nur Pro-User durchlaufen die Logik für neue Uploads

    const currentPhotoCount = survivingUrls.length;
    const remainingSlots = MAX_PHOTOS_PER_FLIGHT - currentPhotoCount;

    if (filesToUpload.length > 0 && remainingSlots <= 0) {
      const errorMsg = (
        getTranslation("messages.uploadLimitCount") || "Limit erreicht"
      ).replace(/{count}/g, MAX_PHOTOS_PER_FLIGHT);
      showMessage("Upload-Limit", errorMsg, "error");
      filesToUpload = [];
    } else if (filesToUpload.length > remainingSlots) {
      const errorMsg = (
        getTranslation("messages.uploadLimitCount") || "Limit erreicht"
      ).replace(/{count}/g, MAX_PHOTOS_PER_FLIGHT);
      showMessage("Upload-Limit", errorMsg, "info");
      filesToUpload = filesToUpload.slice(0, remainingSlots);
    }

    // Upload durchführen
    newUploadedUrls = await uploadFlightPhotos(filesToUpload);
  }
  // Free-User: 'newUploadedUrls' bleibt leer, auch wenn Dateien ausgewählt wurden.

  // 4. Kombiniere die Listen
  const finalPhotoUrls = survivingUrls.concat(newUploadedUrls);
  // --- ENDE NEU ---

  // 5. Finde die Fotos, die WIRKLICH gelöscht werden müssen (vom Supabase Storage)
  const originalUrls = currentlyEditingFlightData.photo_url || [];
  const urlsToDelete = originalUrls.filter(
    (url) => !survivingUrls.includes(url)
  );

  // 6. Führe die Löschung auf Supabase aus
  if (urlsToDelete.length > 0) {
    console.log("Lösche folgende Fotos:", urlsToDelete);
    const filePathsToDelete = urlsToDelete.map((url) =>
      url.substring(url.lastIndexOf("/") + 1)
    );

    const { error: deleteError } = await supabaseClient.storage
      .from("flight-photos")
      .remove(filePathsToDelete);

    if (deleteError) {
      console.error("Fehler beim Löschen alter Fotos:", deleteError);
      showMessage(
        getTranslation("toast.saveErrorTitle") || "Save error",
        getTranslation("flights.photoDeleteError") || "Old photos could not get deleted, but new ones added.",
        "error"
      );
    }
  }

  // --- ENDE DER FOTO-LOGIK ---

  const depCodeInput = document
    .getElementById("departure")
    .value.trim()
    .toUpperCase();
  const arrCodeInput = document
    .getElementById("arrival")
    .value.trim()
    .toUpperCase();

  // --- ✅ KORRIGIERTE DATEN-ABFRAGE-LOGIK ---

  // 1. Versuche, Daten aus dem Cache zu holen
  let departureAirport = findAirport(depCodeInput);
  let arrivalAirport = findAirport(arrCodeInput);

  // 2. Prüfe Abflughafen
  if (!departureAirport || !departureAirport.country_code) {
    const results = await window.fetchExternalAirport(depCodeInput);
    if (results && results.length > 0) {
      departureAirport = results[0];
    }
  }

  // 3. Prüfe Zielflughafen
  if (!arrivalAirport || !arrivalAirport.country_code) {
    const results = await window.fetchExternalAirport(arrCodeInput);
    if (results && results.length > 0) {
      arrivalAirport = results[0];
    }
  }

  // --- ENDE KORRIGIERTE LOGIK ---

  if (!departureAirport || !arrivalAirport) {
    showMessage(getTranslation("toast.errorTitle"), getTranslation("toast.airportNotFound"), "error");
    logButton.textContent = getTranslation("flights.saveChangesBtn") || "Änderungen speichern";
    logButton.disabled = false;
    return;
  }

  // 4. Speichere die Daten
  await cacheAndSaveAirport(departureAirport);
  await cacheAndSaveAirport(arrivalAirport);

  const distance = calculateDistance(
    departureAirport.lat,
    departureAirport.lon,
    arrivalAirport.lat,
    arrivalAirport.lon
  );

  const flightClass = document.getElementById("flightClass").value;
  const calculatedCO2 = calculateCO2(distance, flightClass);

  const priceInput = document.getElementById("price").value;

  // --- NEU: Logo & Name auch beim Update holen (LOKAL) ---
  const rawAirlineInput = document.getElementById("airline").value.trim();
  let finalAirlineName = rawAirlineInput;
  let finalAirlineLogo = currentlyEditingFlightData.airline_logo || null; 
  let detectedIata = ""; 

  if (rawAirlineInput.length >= 2) {
      let iataCode = "";
      
      if (typeof window.AIRLINE_MAPPING !== 'undefined') {
          let found = Object.values(window.AIRLINE_MAPPING).find(
              m => m.name.toLowerCase() === rawAirlineInput.toLowerCase() || m.iata === rawAirlineInput.toUpperCase()
          );
          if (!found) {
              found = Object.values(window.AIRLINE_MAPPING).find(
                  m => rawAirlineInput.toLowerCase().includes(m.name.toLowerCase()) || m.name.toLowerCase().includes(rawAirlineInput.toLowerCase())
              );
          }
          if (found && found.iata) {
              iataCode = found.iata;
              finalAirlineName = found.name;
          }
      }

      if (!iataCode && rawAirlineInput.length === 2) {
          iataCode = rawAirlineInput.toUpperCase();
      }

      if (iataCode) {
          detectedIata = iataCode;
          if (!currentlyEditingFlightData.airline_logo || rawAirlineInput !== currentlyEditingFlightData.airline) {
              finalAirlineLogo = `https://images.kiwi.com/airlines/128x128/${iataCode}.png`;
          }
      }
  }

  // =========================================================
  // 🚀 BUGHUNT FIX: Flugnummern intelligent reparieren!
  // =========================================================
  let rawFlightNum = document.getElementById("flightNumber").value.trim().toUpperCase();
  if (/^\d+$/.test(rawFlightNum) && detectedIata) {
      rawFlightNum = detectedIata + rawFlightNum;
  }
  // =========================================================

  // 🚀 BUGHUNT-FIX: Fehlendes Planespotters-Bild in letzter Sekunde sichern
  const regValueForPhoto = document.getElementById("registration").value.trim().toUpperCase();
  if (regValueForPhoto && !currentPlanespottersData) {
      currentPlanespottersData = await fetchAircraftPhoto(regValueForPhoto);
  }

  // =========================================================
  // 🌤️ SCHRITT 2: WETTER BEIM UPDATE INTELLIGENT LADEN
  // =========================================================
  let finalDepWeather = currentlyEditingFlightData.weather_dep || null;
  let finalArrWeather = currentlyEditingFlightData.weather_arr || null;

  const flightDateStr = document.getElementById("flightDate").value || new Date().toISOString().slice(0, 10);
  const todayStrForWeather = new Date().toISOString().split('T')[0];

  // 🚀 BUGHUNT FIX: Aktuelles Wetter nur updaten/holen, wenn der Flug heute oder in der Zukunft liegt!
  if (navigator.onLine && flightDateStr >= todayStrForWeather) {
      try {
          // Nur Wetter holen, wenn sich der Flughafen geändert hat oder noch gar keins da war!
          if (!finalDepWeather || departureAirport.code !== currentlyEditingFlightData.departure) {
              finalDepWeather = await window.fetchAviationWeather(departureAirport.code);
          }
          if (!finalArrWeather || arrivalAirport.code !== currentlyEditingFlightData.arrival) {
              finalArrWeather = await window.fetchAviationWeather(arrivalAirport.code);
          }
      } catch (we) {
          console.warn("Wetter konnte beim Update nicht geladen werden:", we);
      }
  } else if (flightDateStr < todayStrForWeather) {
      // Kleines Log zur Kontrolle
      console.log("🌤️ Historischer Flug: Live-Wetter-Update übersprungen, um alte Daten zu schützen.");
  }
  // =========================================================

  const updatedFlightForSupabase = {
    date: document.getElementById("flightDate").value,
    departure: departureAirport.code,
    arrival: arrivalAirport.code,
    distance: Math.round(distance),
    time: (
    departureAirport.code === currentlyEditingFlightData.departure &&
    arrivalAirport.code === currentlyEditingFlightData.arrival &&
    (currentlyEditingFlightData.fa_duration_minutes || (currentlyEditingFlightData.dep_time_ts && currentlyEditingFlightData.arr_time_ts))
    ) ? null : estimateFlightTime(distance),
    class: document.getElementById("flightClass").value,
    co2_kg: calculatedCO2,
    flightNumber: rawFlightNum,
    // ✅ NEU HINZUFÜGEN:
    trip_id: document.getElementById("tripSelect").value || null,
    airline: finalAirlineName,      // Name aus API oder Input
    airline_logo: finalAirlineLogo, // Logo aus API oder Datenbank
    aircraftType: document.getElementById("aircraftType").value.trim(),
    notes: document.getElementById("notes").value.trim(),
    depLat: departureAirport.lat,
    depLon: departureAirport.lon,
    arrLat: arrivalAirport.lat,
    arrLon: arrivalAirport.lon,
    depName: departureAirport.name,
    arrName: arrivalAirport.name,
    photo_url: finalPhotoUrls,
    price:
      priceInput !== "" && !isNaN(parseFloat(priceInput))
        ? parseFloat(priceInput)
        : null,
    currency:
      document.getElementById("currency").value.trim().toUpperCase() || null,
    registration:
      document.getElementById("registration").value.trim().toUpperCase() ||
      null,
    
    weather_dep: finalDepWeather, // 🌤️ NEU: Abflug-Wetter sichern
    weather_arr: finalArrWeather, // 🌤️ NEU: Ankunft-Wetter sichern
    
    // 📸 NEU: Planespotters updaten (oder das alte behalten, falls nicht neu gesucht wurde)
    planespotters_url: currentPlanespottersData ? currentPlanespottersData.url : (currentlyEditingFlightData.planespotters_url || null),
    planespotters_photographer: currentPlanespottersData ? currentPlanespottersData.photographer : (currentlyEditingFlightData.planespotters_photographer || null),
  };

  // ================================================================
  // 🚀 BUGHUNT FIX: ZEITSTEMPEL & GATES AUS DER SUCHE ÜBERNEHMEN
  // ================================================================
  if (window.tempSelectedFlightData) {
      if (window.tempSelectedFlightData.dep_time_ts) {
          updatedFlightForSupabase.dep_time_ts = window.tempSelectedFlightData.dep_time_ts;
      }
      if (window.tempSelectedFlightData.arr_time_ts) {
          updatedFlightForSupabase.arr_time_ts = window.tempSelectedFlightData.arr_time_ts;
      }
	  if (window.tempSelectedFlightData.dep_time_ts && window.tempSelectedFlightData.arr_time_ts) {
          updatedFlightForSupabase.time = null; // Alten Text löschen, da wir jetzt echte Timestamps haben!
      }
      if (window.tempSelectedFlightData.fa_duration_minutes) {
          updatedFlightForSupabase.fa_duration_minutes = window.tempSelectedFlightData.fa_duration_minutes;
          updatedFlightForSupabase.time = null;
      }
      
      // 🚀 NEU: Historische Zeiten & Gates mitspeichern
      if (window.tempSelectedFlightData.dep_estimated_ts) {
          updatedFlightForSupabase.dep_estimated_ts = window.tempSelectedFlightData.dep_estimated_ts;
      }
      if (window.tempSelectedFlightData.arr_estimated_ts) {
          updatedFlightForSupabase.arr_estimated_ts = window.tempSelectedFlightData.arr_estimated_ts;
      }
      if (window.tempSelectedFlightData.dep_terminal) {
          updatedFlightForSupabase.dep_terminal = window.tempSelectedFlightData.dep_terminal;
      }
      if (window.tempSelectedFlightData.dep_gate) {
          updatedFlightForSupabase.dep_gate = window.tempSelectedFlightData.dep_gate;
      }
      if (window.tempSelectedFlightData.arr_terminal) {
          updatedFlightForSupabase.arr_terminal = window.tempSelectedFlightData.arr_terminal;
      }
      if (window.tempSelectedFlightData.arr_gate) {
          updatedFlightForSupabase.arr_gate = window.tempSelectedFlightData.arr_gate;
      }
      
      // 🚀 NEU: Status erzwingen (z.B. "archived" für alte Flüge)
      if (window.tempSelectedFlightData.status) {
          updatedFlightForSupabase.status = window.tempSelectedFlightData.status;
      }

      // Die ID sichern
      if (window.tempSelectedFlightData.fa_flight_id) {
          updatedFlightForSupabase.fa_flight_id = window.tempSelectedFlightData.fa_flight_id;
      }
      
      if (window.tempSelectedFlightData.gps_track) {
          updatedFlightForSupabase.gps_track = window.tempSelectedFlightData.gps_track;
      }
      
      // Nach dem Übernehmen leeren wir den Speicher, 
      // damit der nächste manuell eingetippte Flug nicht versehentlich diese Zeiten bekommt!
      window.tempSelectedFlightData = null; 
      console.log("⏱️ Historische Daten erfolgreich an Supabase-Payload angehängt!");
  }
  // ================================================================

  // ================================================================
  // 🚀 BUGHUNT FIX & EWIGER FLUGSCHREIBER: GPS & FlightAware ID nachträglich laden!
  // ================================================================
  let targetFaId = updatedFlightForSupabase.fa_flight_id || currentlyEditingFlightData.fa_flight_id;
  let targetGps = updatedFlightForSupabase.gps_track || currentlyEditingFlightData.gps_track;

  // 1. Wenn wir noch keine FlightAware ID haben (z.B. nach CSV Import), holen wir sie uns jetzt!
  if (!targetFaId && updatedFlightForSupabase.flightNumber && updatedFlightForSupabase.date) {
      try {
          console.log("🔍 Hole fehlende FlightAware ID für importierten Flug...");
          const cleanFlightNum = updatedFlightForSupabase.flightNumber.replace(/\s+/g, '').toUpperCase();
          const faUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-flight?flight_number=${cleanFlightNum}&date=${updatedFlightForSupabase.date}`;
          const faRes = await fetch(faUrl);
          
          if (faRes.ok) {
              const faData = await faRes.json();
              if (faData && faData.length > 0 && faData[0].fa_flight_id) {
                  targetFaId = faData[0].fa_flight_id;
                  updatedFlightForSupabase.fa_flight_id = targetFaId; // Gleich in der DB abspeichern!
                  
                  // Bonus: Echte, minutengenaue Zeiten aus dem Archiv retten, falls vorhanden
                  if (faData[0].dep_time_ts) updatedFlightForSupabase.dep_time_ts = faData[0].dep_time_ts;
                  if (faData[0].arr_time_ts) updatedFlightForSupabase.arr_time_ts = faData[0].arr_time_ts;
                  // NEU: Wenn wir nachträglich Timestamps von FlightAware bekommen, 
                  // leeren wir den alten Schätzwert!
                  if (faData[0].dep_time_ts && faData[0].arr_time_ts) {
                      updatedFlightForSupabase.time = null;
				  }
                  if (faData[0].fa_duration_minutes) {
                      updatedFlightForSupabase.fa_duration_minutes = faData[0].fa_duration_minutes;
                      updatedFlightForSupabase.time = null;
                  }
				  if (faData[0].actual_out) updatedFlightForSupabase.dep_actual_ts = Math.floor(new Date(faData[0].actual_out).getTime() / 1000);
                  if (faData[0].actual_in || faData[0].actual_on) updatedFlightForSupabase.arr_actual_ts = Math.floor(new Date(faData[0].actual_in || faData[0].actual_on).getTime() / 1000);
              }
          }
      } catch(e) { console.warn("Konnte FA ID nicht nachladen", e); }
  }

  // 2. Wenn wir jetzt eine ID haben, aber noch keinen GPS-Track, laden wir die Kurve!
  if (targetFaId && (!targetGps || targetGps.length === 0)) {
      console.log("📍 Lade fehlenden GPS-Track für Supabase herunter...");
      try {
          const trackUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-track?fa_flight_id=${encodeURIComponent(targetFaId)}`;
          const trackRes = await fetch(trackUrl);
          if (trackRes.ok) {
              const trackData = await trackRes.json();
              if (trackData.positions && trackData.positions.length > 1) {
                  updatedFlightForSupabase.gps_track = trackData.positions
                      .filter(p => p.latitude && p.longitude)
                      .map(p => [p.latitude, p.longitude]);
              }
          }
      } catch(e) { console.warn("GPS Track Fehler", e); }
  }
  // ================================================================

  const { error } = await supabaseClient
    .from("flights")
    .update(updatedFlightForSupabase)
    .eq("flight_id", currentlyEditingFlightData.id);

  if (error) {
    showMessage(getTranslation("toast.updateErrorTitle"), getTranslation("toast.updateErrorBody"), "error");
    console.error("Supabase Update Error:", error);
  } else {
    showMessage(getTranslation("toast.successTitle"), getTranslation("toast.flightUpdated"), "success");
	
	const currentId = currentlyEditingFlightData.id;
	supabaseClient.auth.updateUser({
		data: { last_flight_id: currentId }
	}).then(() => {
		globalLastFlightId = currentId;
		console.log("Last Flight ID aktualisiert:", currentId);
	});
  }

  const flightIdToFocus = currentlyEditingFlightData.id || currentlyEditingFlightData.flight_id;
  
  const targetDate = updatedFlightForSupabase.date;
  const todayStr = new Date().toISOString().slice(0, 10);
  
  resetForm();
  if (typeof closeAddFlightModal === 'function') closeAddFlightModal();
  
  // 🚀 UX FIX: Fokus-Warteschlange statt manuellem Neuladen
  currentlyFilteredFlights = null;
  window.pendingFlightFocusId = flightIdToFocus; 
  
  if (targetDate >= todayStr) {
      showTab("radar");
  } else {
      showTab("timeline"); // Das löst jetzt das perfekte Scrollen automatisch aus!
  }
  
  initLiveWidget(); 
  initUpcomingWidget();
}

// *** Rendern und Löschen ***
window.deleteFlight = async function (id) {
  // --- NEU: DEMO CHECK ---
    if (isDemoMode) {
        showMessage(
          getTranslation("demo.demoModus") || "Demo-Modus",
          getTranslation("demo.noDataDeleted") || "Im Demo-Modus können keine Daten gelöscht werden.",
          "info"
        );
        return;
    }
    // -----------------------

  // 1. Sicherheitsabfrage (mit Übersetzung)
  const confirmed = await customConfirm(
      getTranslation("toast.warningTitle") || "Achtung", 
      getTranslation("messages.confirmDelete") || "Möchtest du diesen Flug wirklich endgültig löschen?",
      getTranslation("flights.delete") || "Löschen"
  );
  if (!confirmed) return;

  // 🚀 NEU: Wir müssen die FlightAware ID (fa_flight_id) aus dem lokalen Speicher retten,
  // BEVOR der Flug gleich aus der Datenbank gelöscht wird!
  let flightToDelete = null;
  if (typeof currentlyFilteredFlights !== 'undefined' && currentlyFilteredFlights) {
      flightToDelete = currentlyFilteredFlights.find(f => f.id === id || f.flight_id === id);
  }
  if (!flightToDelete) {
      const all = await getFlights();
      flightToDelete = all.find(f => f.id === id || f.flight_id === id);
  }
  const faIdToCancel = flightToDelete ? flightToDelete.fa_flight_id : null;

  // 2. Löschen in Supabase
  const { error } = await supabaseClient
    .from("flights")
    .delete()
    .eq("flight_id", id);

  if (error) {
    showMessage(
      getTranslation("toast.errorTitle"), 
      getTranslation("toast.deleteError"), 
      "error"
    );
    console.error("Supabase Delete Error:", error);
  } else {
    showMessage(
      getTranslation("toast.successTitle"), 
      getTranslation("toast.flightDeleted"), 
      "success"
    );

    // ================================================================
    // 🗑️ PUSH-ALERT BEI FLIGHTAWARE STORNIEREN
    // ================================================================
    if (faIdToCancel) {
        console.log("🗑️ Storniere Alert für gelöschten Flug...");
        try {
            const deleteAlertUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fa-delete-alert`;
            fetch(deleteAlertUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fa_flight_id: faIdToCancel })
            }).then(res => {
                if (res.ok) console.log("✅ FlightAware-Abo erfolgreich storniert!");
            });
        } catch(e) {
            console.error("Fehler beim Alert-Storno:", e);
        }
    }
    // ================================================================

    // --- ✅ BUGFIX: Lokalen Cache aktualisieren ---
    if (currentlyFilteredFlights) {
        currentlyFilteredFlights = currentlyFilteredFlights.filter(f => f.id !== id);
        renderFlights(currentlyFilteredFlights, null, currentPage);
    } else {
        renderFlights(null, null, currentPage);
    }
    initLiveWidget(); 
    initUpcomingWidget(); 
  }
};

/**
window.cancelEditFlight = function() {
    // 1. Wir merken uns die ID des Flugs, den wir gerade bearbeitet haben
    const idField = document.getElementById("flight-id");
    const flightIdToReopen = idField ? idField.value : null;
    
    // 2. Wir leeren das Formular ganz normal (ohne Absturz!)
    if (typeof resetForm === 'function') resetForm();
    
    // 3. Wir öffnen die Bordkarte dieses Fluges sofort wieder!
    if (flightIdToReopen && typeof viewFlightDetails === 'function') {
        viewFlightDetails(flightIdToReopen);
    }
};
*/

/**
 * Setzt das Formular zurück und beendet den Bearbeitungsmodus.
 */
// === 1. NUR LEEREN (Für den Reset-Button) ===
window.resetForm = function () {
    // Bearbeitungsmodus beenden
    if (typeof currentlyEditingFlightData !== 'undefined') {
        currentlyEditingFlightData = null; 
    }

    // Felder leeren
    const inputsToClear = document.querySelectorAll('input[type="text"], input[type="date"], input[type="number"], input[type="time"], textarea');
    inputsToClear.forEach(input => {
        if (!input.id.includes('search') && !input.classList.contains('search-bar')) {
            input.value = "";
        }
    });

    const selectsToClear = document.querySelectorAll('select');
    selectsToClear.forEach(select => {
        select.selectedIndex = 0; 
    });

    // Buttons zurücksetzen
    const logButton = document.getElementById("log-button");
    if (logButton) {
        logButton.textContent = (typeof getTranslation === 'function' ? getTranslation("flights.logFlightBtn") : null) || "Flug loggen und speichern";
        logButton.disabled = false; // 🚀 BUGHUNT FIX: Auch für neue Flüge hart entsperren!
    }

    const cancelBtn = document.getElementById("cancel-edit-button") || document.getElementById("cancel-edit-btn");
    if (cancelBtn) {
        cancelBtn.classList.add("hidden");
    }

    // Metriken nullen
    if (typeof updateFlightDetails === 'function') {
        try { updateFlightDetails(); } catch(e) {}
    }
};

// === 2. LEEREN UND ZURÜCKSPRINGEN (Für den Abbrechen-Button) ===
window.cancelEditFlight = function () {
    let previousFlightId = null;
    
    // ID vorher sichern!
    if (typeof currentlyEditingFlightData !== 'undefined' && currentlyEditingFlightData !== null) {
        previousFlightId = currentlyEditingFlightData.id || currentlyEditingFlightData.flight_id;
    }

    // Formular leeren (ruft einfach die Funktion von oben auf)
    resetForm();

    // Zurück zur Bordkarte springen
    // 🚀 FIX: Modal schließen, statt in einen alten Tab zu wechseln
    if (typeof closeAddFlightModal === 'function') closeAddFlightModal();

    // Zurück zur Bordkarte springen
    if (previousFlightId) {
        setTimeout(() => {
            if (typeof viewFlightDetails === 'function') {
                viewFlightDetails(previousFlightId);
            }
        }, 150);
    }
};

// === NUR FELDER LEEREN (Für den Reset-Button) ===
window.clearOnlyFields = function (event) {
    // Falls es ein nativer Reset-Button ist, verhindern wir das Standard-Verhalten
    if (event) event.preventDefault(); 

    // Nur die Textfelder und Dropdowns leeren
    const inputsToClear = document.querySelectorAll('input[type="text"], input[type="date"], input[type="number"], input[type="time"], textarea');
    inputsToClear.forEach(input => {
        if (!input.id.includes('search') && !input.classList.contains('search-bar')) {
            input.value = "";
        }
    });

    const selectsToClear = document.querySelectorAll('select');
    selectsToClear.forEach(select => {
        select.selectedIndex = 0; 
    });

    // Metriken (Distanz, CO2) wieder auf 0 setzen
    if (typeof updateFlightDetails === 'function') {
        try { updateFlightDetails(); } catch(e) {}
    }
};

/**
 * Startet den Bearbeitungsmodus für einen bestimmten Flug.
 * @param {number} id - Die ID des zu bearbeitenden Flugs.
 */
window.editFlight = async function (id) {
  if (typeof openAddFlightModal === 'function') openAddFlightModal(); // 🚀 FIX: Öffne das neue Modal
  // Wenn die Gesamtansicht aktiv ist, schalte sie zuerst aus
  if (isAllRoutesViewActive) {
    toggleAllRoutesView();
  }
  const flights = await getFlights();
  const flightToEdit = flights.find((flight) => flight.id === id);

  if (!flightToEdit) {
    showMessage(
      getTranslation("toast.errorTitle") || "Fehler",
      getTranslation("flights.notFound") || "Der zu bearbeitende Flug wurde nicht gefunden.",
      "error"
    );
    return;
  }

  // --- NEUE FOTO-VORSCHAU-LOGIK ---
  const existingPreviewContainer = document.getElementById("existing-photos-preview");
  
  if (existingPreviewContainer) {
      existingPreviewContainer.innerHTML = ""; // Vorherige Previews löschen

      if (flightToEdit.photo_url && flightToEdit.photo_url.length > 0) {
        // Erstelle eine "Foto-Karte" für jedes existierende Foto
        flightToEdit.photo_url.forEach((url) => {
          const imgCard = document.createElement("div");
          imgCard.className = "relative inline-block h-16 w-16"; // Feste Größe für die Vorschau

          // Wir speichern die URL in einem data-Attribut,
          // damit 'updateFlight' weiß, welche Fotos überlebt haben.
          imgCard.dataset.url = url;

          imgCard.innerHTML = `
                  <img src="${url}" class="h-16 w-16 rounded-md object-cover shadow-sm">
                  
                  <button 
                    type="button" 
                    onclick="this.parentElement.remove()" 
                    class="absolute top-0 right-0 -mt-2 -mr-2 bg-red-600 text-white rounded-full w-5 h-5 
                           flex items-center justify-center text-sm font-bold 
                           hover:bg-red-700 transition-transform hover:scale-110"
                    title="Foto entfernen"
                  >
                    &times;
                  </button>
                `;
          existingPreviewContainer.appendChild(imgCard);
        });
      }
  }

  // Der "photo-preview-text" für NEUE Dateien wird von resetForm/change gehandhabt
  // --- ENDE NEUE LOGIK ---

  // Zeichne die Route des aktuell ausgewählten Flugs auf der Karte
  window.drawRouteOnMap(
    flightToEdit.depLat,
    flightToEdit.depLon,
    flightToEdit.arrLat,
    flightToEdit.arrLon,
    flightToEdit.departure,
    flightToEdit.arrival,
    flightToEdit.depName,
    flightToEdit.arrName,
    flightToEdit
  );

  // Formular mit den Flugdaten füllen
  document.getElementById("departure").value = flightToEdit.departure;
  document.getElementById("arrival").value = flightToEdit.arrival;
  document.getElementById("flightDate").value = flightToEdit.date;
  document.getElementById("flightClass").value = flightToEdit.class;
  document.getElementById("flightNumber").value = flightToEdit.flightNumber;
  document.getElementById("airline").value = flightToEdit.airline || "";
  document.getElementById("aircraftType").value = flightToEdit.aircraftType;
  document.getElementById("notes").value = flightToEdit.notes;
  document.getElementById("price").value =
    typeof flightToEdit.price === "number" ? flightToEdit.price : "";
  document.getElementById("currency").value = flightToEdit.currency || "";
  document.getElementById("registration").value =
    flightToEdit.registration || "";
  // 📸 NEU: Planespotters Vorschau beim Bearbeiten laden
  if (flightToEdit.planespotters_url) {
      currentPlanespottersData = {
          url: flightToEdit.planespotters_url,
          photographer: flightToEdit.planespotters_photographer,
          link: "#" // Fallback, da wir den Link nicht extra speichern
      };
      const psImg = document.getElementById('planespotters-img');
      const psCredit = document.getElementById('planespotters-credit');
      const psPreview = document.getElementById('planespotters-preview');
      
      if (psImg) psImg.src = flightToEdit.planespotters_url;
      if (psCredit) psCredit.textContent = flightToEdit.planespotters_photographer || "Planespotters";
      if (psPreview) psPreview.classList.remove('hidden');
  } else {
      if (typeof clearPlanespottersPreview === 'function') clearPlanespottersPreview();
  }

  // Bearbeitungszustand setzen
  currentlyEditingFlightData = flightToEdit;

  // UI für den Bearbeitungsmodus anpassen
  const logButton = document.getElementById("log-button");
  if (logButton) {
      logButton.textContent = (typeof getTranslation === 'function' ? getTranslation("flights.saveChangesBtn") : null) || "Änderungen speichern";
      logButton.disabled = false;
  }
  
  const cancelBtn = document.getElementById("cancel-edit-button");
  if (cancelBtn) cancelBtn.classList.remove("hidden");

  // 🚀 BUGHUNT FIX: Nur als Fallback eintragen, wenn der Airport noch NICHT im Cache ist!
  // Niemals echte Koordinaten im Cache mit alten Flug-Koordinaten überschreiben!
  window.airportData = window.airportData || {};
  
  if (flightToEdit.departure && flightToEdit.depLat && !window.airportData[flightToEdit.departure]) {
      window.airportData[flightToEdit.departure] = {
          code: flightToEdit.departure,
          name: flightToEdit.depName || flightToEdit.departure,
          lat: flightToEdit.depLat,
          lon: flightToEdit.depLon,
          country_code: null
      };
  }
  if (flightToEdit.arrival && flightToEdit.arrLat && !window.airportData[flightToEdit.arrival]) {
      window.airportData[flightToEdit.arrival] = {
          code: flightToEdit.arrival,
          name: flightToEdit.arrName || flightToEdit.arrival,
          lat: flightToEdit.arrLat,
          lon: flightToEdit.arrLon,
          country_code: null
      };
  }

  // Jetzt darf die Funktion laufen – sie wird die Flughäfen finden!
  if (typeof updateFlightDetails === 'function') {
      updateFlightDetails(); 
  }

  // 🚀 SICHERHEITS-OVERRIDE: Nach allen Berechnungen zwingen wir den Button hart auf Aktiv!
  setTimeout(() => {
      if (logButton) {
          logButton.disabled = false;
          logButton.classList.remove("opacity-50", "cursor-not-allowed", "pointer-events-none");
      }
  }, 50);

  // Zum Formular scrollen für eine bessere User Experience
  document
    .getElementById("log-button")
    .scrollIntoView({ behavior: "smooth", block: "center" });

  // Falls der Flug eine trip_id hat, laden wir die Trips neu und setzen den Wert
  if (flightToEdit.trip_id) {
      loadTripsIntoDropdown(flightToEdit.trip_id);
  } else {
      loadTripsIntoDropdown(null);
  }
};

/**
 * Steuert die Farbe der Filter-Buttons (Rot = Filter aktiv, Blau = Standard).
 */
window.updateFilterButtonsUI = function (isActive) {
  const outerBtn = document.getElementById("timeline-filter-btn");
  const innerBtn = document.getElementById("modal-filter-btn");

  [outerBtn, innerBtn].forEach((btn) => {
    if (!btn) return;
    if (isActive) {
      btn.classList.remove("bg-primary", "hover:bg-primary/90");
      btn.classList.add("bg-red-500", "hover:bg-red-600", "shadow-[0_0_15px_rgba(239,68,68,0.4)]");
    } else {
      btn.classList.remove("bg-red-500", "hover:bg-red-600", "shadow-[0_0_15px_rgba(239,68,68,0.4)]");
      btn.classList.add("bg-primary", "hover:bg-primary/90");
    }
  });
};

/**
 * Wendet Filter (Ort, Datum, Reise) an.
 */
window.applyFilters = async function () {
  currentPage = 1;
  const allFlights = await getFlights();

  const searchInput = document.getElementById("search-input")?.value.toLowerCase() || "";
  const tripFilterEl = document.getElementById("filter-trip");
  const tripFilterId = tripFilterEl ? tripFilterEl.value : "";

  const depFilter = document.getElementById("filter-departure")?.value.trim().toUpperCase() || "";
  const arrFilter = document.getElementById("filter-arrival")?.value.trim().toUpperCase() || "";
  const dateFrom = document.getElementById("filter-date-from")?.value || "";
  const dateTo = document.getElementById("filter-date-to")?.value || "";

  // 🚀 Prüfen, ob mindestens ein Filter im Modal (oder in der Suche) gesetzt ist
  const isFilterActive = Boolean(
    tripFilterId !== "" || depFilter !== "" || arrFilter !== "" || dateFrom !== "" || dateTo !== ""
  );
  window.updateFilterButtonsUI(isFilterActive);

  let filtered = allFlights.filter((flight) => {
    const matchesSearch =
      !searchInput ||
      (flight.departure && flight.departure.toLowerCase().includes(searchInput)) ||
      (flight.arrival && flight.arrival.toLowerCase().includes(searchInput)) ||
      (flight.depName && flight.depName.toLowerCase().includes(searchInput)) ||
      (flight.arrName && flight.arrName.toLowerCase().includes(searchInput)) ||
      (flight.airline && flight.airline.toLowerCase().includes(searchInput)) ||
      (flight.date && flight.date.includes(searchInput)) ||
      (flight.aircraftType && flight.aircraftType.toLowerCase().includes(searchInput)) ||
      (flight.registration && flight.registration.toLowerCase().includes(searchInput)) ||
      (flight.notes && flight.notes.toLowerCase().includes(searchInput)) ||
      (flight.trips && flight.trips.name && flight.trips.name.toLowerCase().includes(searchInput));

    let matchesTripFilter = true;
    if (tripFilterId !== "") {
        matchesTripFilter = flight.trip_id == tripFilterId;
    }

    const matchesDep = !depFilter || flight.departure.toUpperCase().includes(depFilter);
    const matchesArr = !arrFilter || flight.arrival.toUpperCase().includes(arrFilter);
    const matchesDateFrom = !dateFrom || flight.date >= dateFrom;
    const matchesDateTo = !dateTo || flight.date <= dateTo;

    return matchesSearch && matchesTripFilter && matchesDep && matchesArr && matchesDateFrom && matchesDateTo;
  });

  currentlyFilteredFlights = (isFilterActive || searchInput !== "") ? filtered : null;
  renderFlights(filtered, null, 1);
};

/**
 * Setzt alle Filterfelder zurück und färbt den Filter-Button wieder blau.
 */
window.resetFilters = function () {
  currentPage = 1;
  if (document.getElementById("filter-departure")) document.getElementById("filter-departure").value = "";
  if (document.getElementById("filter-arrival")) document.getElementById("filter-arrival").value = "";
  if (document.getElementById("filter-date-from")) document.getElementById("filter-date-from").value = "";
  if (document.getElementById("filter-date-to")) document.getElementById("filter-date-to").value = "";
  if (document.getElementById("search-input")) document.getElementById("search-input").value = "";

  const tripFilter = document.getElementById("filter-trip");
  if (tripFilter) tripFilter.value = "";

  // 🚀 Buttons wieder auf Standard-Blau zurücksetzen
  window.updateFilterButtonsUI(false);

  currentlyFilteredFlights = null;
  renderFlights(null, null, 1);
};

/**
 * Setzt den Sortierschlüssel und die Richtung und rendert die Liste neu.
 * @param {string} sortKey - Die Eigenschaft, nach der sortiert werden soll (z.B. 'date').
 */
window.setSortOrder = function (sortKey) {
  currentPage = 1; // Zurück zu Seite 1
  if (currentSort.key === sortKey) {
    // Wenn derselbe Button geklickt wird, kehre die Richtung um
    currentSort.direction = currentSort.direction === "asc" ? "desc" : "asc";
  } else {
    // Bei einem neuen Button, setze den Schlüssel und starte mit aufsteigender Sortierung
    currentSort.key = sortKey;
    currentSort.direction = "asc";
  }
  
  // 🚀 NEU: Die neue Sortierung sofort lokal auf dem Gerät speichern!
  localStorage.setItem('aviosphere_sort_pref', JSON.stringify(currentSort));
  
  // Rendere die Flugliste mit der neuen Sortierung neu
  applyFilters();
};

// app.js - exportData (MIT TRIPS SUPPORT)

window.exportData = async function (format) {
  // 1. Flüge laden (mit Trip Namen!)
  // Wir nutzen hier direkt Supabase, um sicherzugehen, dass wir alles haben
  const { data: allFlights } = await supabaseClient
    .from("flights")
    .select("*, trips(name, id)") // Trip Name und ID holen
    .order("date", { ascending: false });

  // 2. Trips separat laden (für JSON Export wichtig)
  const { data: allTrips } = await supabaseClient
    .from("trips")
    .select("*");

  const stats = calculateStatistics(allFlights);
  let filename = `flugbuch_export_${new Date().toISOString().slice(0, 10)}`;
  let data, mimeType;

  if (!allFlights || allFlights.length === 0) {
    showMessage(getTranslation("export.errorTitle") || "Fehler", getTranslation("export.noData") || "Keine Daten", "error");
    return;
  }

  // --- JSON EXPORT (Trips Array hinzufügen) ---
  if (format === "json") {
    const exportObj = {
      metadata: {
        export_date: new Date().toISOString(),
        totalFlights: stats.totalCount,
        totalDistanceKm: stats.totalDistance,
      },
      trips: allTrips, // ✅ NEU: Alle Reisen separat speichern
      flights: allFlights,
    };
    data = JSON.stringify(exportObj, null, 2);
    mimeType = "application/json";
    filename += ".json";
  } 
  
  // --- CSV EXPORT (Trip Name als Spalte) ---
  else if (format === "csv") {
    const separator = ";";
    
    const flightKeys = [
      "flightLogNumber", "date", "departure", "arrival",
      "depName", "arrName", "depLat", "depLon", "arrLat", "arrLon",
      "distance", "time", "class", "flightNumber", 
      "airline", "airline_logo", "aircraftType", "registration",
      "price", "currency", "notes", "flight_id", "photo_url",
      "trip_name", "fa_duration_minutes", "dep_actual_ts", "arr_actual_ts",
      // 🌱 CO2 & Zertifikate
      "co2_kg", "co2_compensated", "co2_certificate_url",
      // 📸 Planespotters
      "planespotters_url", "planespotters_photographer",
      // ⏱️ Radar, Gates & Status
      "status", "fa_flight_id", "dep_terminal", "dep_gate", "arr_terminal", "arr_gate",
      "dep_time_ts", "arr_time_ts", "dep_estimated_ts", "arr_estimated_ts",
      // 📍 GPS Track & Wetter
      "gps_track", "weather_dep", "weather_arr"
    ];

    const headers = flightKeys.join(separator);

    const csvRows = allFlights.map((flight) => {
      return flightKeys.map((key) => {
          let value = "";

          // Spezialfall: Trip Name aus dem verknüpften Objekt holen
          if (key === "trip_name") {
              value = flight.trips ? flight.trips.name : "";
          } 
          // Spezialfall: Basis-Daten
          else {
              value = flight[key];
          }

          // Fotos & Arrays
              if (key === "photo_url" && Array.isArray(value)) {
                 value = JSON.stringify(value); 
              }

              if (value === undefined || value === null) value = "";
              else value = String(value);

              value = value.replace(/(\r\n|\n|\r)/gm, " ");
              
              // 🚀 BUGHUNT FIX: Excel austricksen, damit lange IDs nicht als Exponent (E+12) dargestellt werden!
              if ((key === "flight_id" || key === "id") && value !== "") {
                  return `="${value}"`;
              }
              
              return `"${value.replace(/"/g, '""')}"`;
        })
        .join(separator);
    }).join("\n");

    data = "\uFEFF" + headers + "\n" + csvRows; 
    mimeType = "text/csv;charset=utf-8;";
    filename += ".csv";
  } else {
    return;
  }

  // --- DOWNLOAD / SHARE LOGIK ---
  
  // Prüfen, ob wir als native App (Android/iOS) laufen
  const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

  if (isNative) {
      // 📱 NATIVE APP LOGIK (Android / iOS)
      try {
          const { Filesystem, Share } = Capacitor.Plugins;
          
          if (!Filesystem || !Share) throw new Error(getTranslation("export.errorPluginsMissing") || "Capacitor Plugins fehlen.");

          // Datei ins lokale Cache-Verzeichnis der App schreiben
          const result = await Filesystem.writeFile({
              path: filename,
              data: data, // Der reine String (CSV oder JSON)
              directory: 'CACHE',
              encoding: 'utf8'
          });

          // Das native "Teilen"-Menü öffnen (Speichern in Dateien, Google Drive, Mail etc.)
          await Share.share({
              title: getTranslation("export.shareTitle") || 'Flugbuch Export',
              text: getTranslation("export.shareText") || 'Hier ist mein AvioSphere Flugbuch-Export.',
              url: result.uri,
              dialogTitle: getTranslation("export.dialogTitle") || 'Export speichern unter...'
          });

          showMessage(
              getTranslation("export.successTitle") || "Export bereit", 
              getTranslation("export.successBodyMobile") || "Die Datei wurde zum Teilen bereitgestellt.", 
              "success"
          );

      } catch (e) {
          console.error("Fehler beim nativen Export:", e);
          showMessage(
            getTranslation("toast.errorTitle") || "Fehler", 
            (getTranslation("export.nativeErrorBody") || "Export auf dem Gerät fehlgeschlagen: {error}").replace("{error}", e.message), 
            "error"
        );
      }

  } else {
      // 💻 WEB LOGIK (PC / Browser Fallback - genau wie vorher)
      const blob = new Blob([data], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      showMessage(
          getTranslation("export.successTitle") || "Export bereit", 
          (getTranslation("export.successBody") || "Datei {file} geladen.").replace("{file}", filename), 
          "success"
      );
  }
};

// app.js - handleImport (Update für Trips)

async function handleImport(event) {
  const file = event.target.files[0];
  if (!file) return;

  showMessage(getTranslation("import.readingFile") || "Lese...", getTranslation("import.wait") || "Warten...", "info");

  const reader = new FileReader();
  
  reader.onload = async (e) => {
    try {
      const content = e.target.result;
      let flightsToImport = [];
      let importedTrips = [];

      // 1. PARSEN
      try {
        const jsonContent = JSON.parse(content);
        if (jsonContent.flights && Array.isArray(jsonContent.flights)) {
            flightsToImport = jsonContent.flights;
            if (jsonContent.trips && Array.isArray(jsonContent.trips)) {
                importedTrips = jsonContent.trips;
            }
        } else if (Array.isArray(jsonContent)) {
            flightsToImport = jsonContent;
        } else {
            throw new Error();
        }
      } catch (jsonErr) {
        flightsToImport = parseCSV(content);
      }

      if (!flightsToImport || flightsToImport.length === 0) {
        throw new Error(getTranslation("import.errorNoFlights") || "Keine Flüge gefunden.");
      }

      const { data: userData } = await supabaseClient.auth.getUser();
      const userId = userData.user.id;

      // 2. DATEN AUFBEREITEN & ENRICHMENT (Die Magie passiert hier!)
      const cleanFlights = [];
      
      for (const f of flightsToImport) {
        // Foto Logik
        let parsedPhotos = [];
        if (f.photo_url) {
             if (Array.isArray(f.photo_url)) parsedPhotos = f.photo_url;
             else if (typeof f.photo_url === 'string' && f.photo_url.startsWith("[")) {
                 try { parsedPhotos = JSON.parse(f.photo_url.replace(/'/g, '"')); } catch(e){}
             } else if (f.photo_url.startsWith("http")) parsedPhotos = [f.photo_url];
        }

        let tripName = "";
        if (f.trip_name) tripName = f.trip_name;
        else if (f.trips && f.trips.name) tripName = f.trips.name;

        // Basis-Werte sichern
        let depCode = f.departure ? f.departure.toUpperCase() : "";
        let arrCode = f.arrival ? f.arrival.toUpperCase() : "";
        let distance = f.distance ? parseInt(f.distance) : 0;
        let time = f.time || "";
        let flightClass = f.class || "Economy";
        let co2_kg = f.co2_kg ? parseFloat(f.co2_kg) : 0;
        let rawAirlineName = f.airline || "";
        let rawFlightNumber = f.flightNumber || f.flight_number || "";
        
        let depLat = f.depLat ? parseFloat(f.depLat) : null;
        let depLon = f.depLon ? parseFloat(f.depLon) : null;
        let arrLat = f.arrLat ? parseFloat(f.arrLat) : null;
        let arrLon = f.arrLon ? parseFloat(f.arrLon) : null;
        let depName = f.depName || "";
        let arrName = f.arrName || "";

        // ================================================================
        // 🚀 BUGHUNT FIX 1 & 2: AIRLINE LOGO & FLUGNUMMER GENERIEREN (FUZZY MATCHING)
        // ================================================================
        let finalAirlineLogo = f.airline_logo || null;
        let finalFlightNumber = rawFlightNumber;

        if (rawAirlineName && window.AIRLINE_MAPPING) {
            // Wir filtern Rechtsformen und Füllwörter rigoros heraus
            const cleanRawName = rawAirlineName.toLowerCase().replace(/\b(airlines|airline|airways|limited|ltd|inc|corp|air lines)\b/gi, '').replace(/[^a-z0-9]/g, '');
            
            const airlineMatch = Object.values(window.AIRLINE_MAPPING).find(a => {
                const cleanMapName = a.name.toLowerCase().replace(/\b(airlines|airline|airways|limited|ltd|inc|corp|air lines)\b/gi, '').replace(/[^a-z0-9]/g, '');
                return cleanMapName === cleanRawName || a.name.toLowerCase() === rawAirlineName.toLowerCase();
            });

            if (airlineMatch && airlineMatch.iata) {
                // 1. Logo generieren
                if (!finalAirlineLogo) {
                    finalAirlineLogo = `https://images.kiwi.com/airlines/128x128/${airlineMatch.iata}.png`;
                }
                
                // 2. Flugnummer vervollständigen (Wenn es nur Zahlen sind, klemme den Code davor)
                if (rawFlightNumber && /^\d+$/.test(rawFlightNumber)) {
                    finalFlightNumber = airlineMatch.iata + rawFlightNumber;
                }
            }
        }
        // ================================================================

        // ================================================================
        // 🚀 BUGHUNT FIX 3: KOORDINATEN & ECHTE KM-DISTANZ SICHERSTELLEN
        // ================================================================
        let depAirport = typeof findAirport === 'function' ? findAirport(depCode) : null;
        let arrAirport = typeof findAirport === 'function' ? findAirport(arrCode) : null;

        // API Fallback, falls der Flughafen noch nicht im lokalen Cache ist
        if (!depAirport && typeof window.fetchExternalAirport === 'function') {
            const res = await window.fetchExternalAirport(depCode);
            if (res && res.length > 0) {
                depAirport = res[0];
                await cacheAndSaveAirport(depAirport); // Sofort cachen für 50x schnelleren Import!
            }
        }
        if (!arrAirport && typeof window.fetchExternalAirport === 'function') {
            const res = await window.fetchExternalAirport(arrCode);
            if (res && res.length > 0) {
                arrAirport = res[0];
                await cacheAndSaveAirport(arrAirport);
            }
        }

        if (depAirport && arrAirport) {
            depLat = depAirport.lat;
            depLon = depAirport.lon;
            arrLat = arrAirport.lat;
            arrLon = arrAirport.lon;
            depName = depAirport.name;
            arrName = arrAirport.name;

            // Distanz IMMER frisch in echten Kilometern berechnen (verhindert Meilen-Werte aus Fremd-CSVs!)
            if (typeof calculateDistance === 'function') {
                distance = Math.round(calculateDistance(depLat, depLon, arrLat, arrLon));
            }
        }
        // ================================================================

        // Zeit berechnen & OpenFlights-Müll herausfiltern
        let estimatedTimeStr = "";
        let estimatedMinutes = 0;
        if (distance > 0 && typeof estimateFlightTime === 'function') {
            estimatedTimeStr = estimateFlightTime(distance);
            estimatedMinutes = typeof parseFlightTimeToMinutes === 'function' ? parseFlightTimeToMinutes(estimatedTimeStr, distance) : 0;
        }

        const hasRealTimes = f.fa_duration_minutes || (f.dep_time_ts && f.arr_time_ts);
        if (hasRealTimes) {
            time = null;
        } else if (time === "") {
            time = estimatedTimeStr;
        } else if (estimatedMinutes > 0 && typeof parseFlightTimeToMinutes === 'function') {
            let importedMinutes = parseFlightTimeToMinutes(time);
            
            if (importedMinutes < (estimatedMinutes - 120)) {
                console.log(`⚠️ Unplausible Flugzeit im Import erkannt: ${time} für ${distance}km. Überschreibe mit ${estimatedTimeStr}`);
                time = estimatedTimeStr;
            }
		}

        // CO2 berechnen (falls fehlend)
        if (co2_kg === 0 && distance > 0 && typeof calculateCO2 === 'function') {
            co2_kg = calculateCO2(distance, flightClass);
        }

        // JSON-Objekte / Booleans absichern
        const parseJsonField = (val) => {
            if (!val) return null;
            if (typeof val === 'object') return val;
            try { return JSON.parse(val); } catch(e) { return null; }
        };

        cleanFlights.push({
            user_id: userId,
            flight_id: f.flight_id ? parseInt(f.flight_id) : (new Date().getTime() + Math.floor(Math.random()*10000)),
            date: f.date,
            flightNumber: finalFlightNumber, // 👈 Jetzt komplett (z.B. LX138)
            departure: depCode,
            arrival: arrCode,
            airline: rawAirlineName,
            airline_logo: finalAirlineLogo, // 👈 Jetzt mit Bild-URL
            aircraftType: f.aircraftType || f.aircraft || "",
            registration: f.registration || "",
            time: time,
            distance: distance,
            notes: f.notes || f.note || "",
            class: flightClass,
            seatNumber: f.seatNumber || null,
            price: f.price ? parseFloat(f.price) : null,
            currency: f.currency || null,
            depLat: depLat, // 👈 Gefüllt für die Karte
            depLon: depLon, // 👈 Gefüllt für die Karte
            arrLat: arrLat, // 👈 Gefüllt für die Karte
            arrLon: arrLon, // 👈 Gefüllt für die Karte
            depName: depName,
            arrName: arrName,
            photo_url: parsedPhotos,
            _tempTripName: tripName,

            // 🌱 CO2 & Zertifikate (Abwärtskompatibel: Fallback auf false / null)
            co2_kg: co2_kg,
            co2_compensated: f.co2_compensated === true || f.co2_compensated === "true" || false,
            co2_certificate_url: f.co2_certificate_url || null,

            // 📸 Planespotters
            planespotters_url: f.planespotters_url || null,
            planespotters_photographer: f.planespotters_photographer || null,

            // ⏱️ Radar, Gates & Status
            status: f.status || "archived",
            fa_flight_id: f.fa_flight_id || null,
            dep_terminal: f.dep_terminal || null,
            dep_gate: f.dep_gate || null,
            arr_terminal: f.arr_terminal || null,
            arr_gate: f.arr_gate || null,
            dep_time_ts: f.dep_time_ts ? parseInt(f.dep_time_ts) : null,
            arr_time_ts: f.arr_time_ts ? parseInt(f.arr_time_ts) : null,
            dep_estimated_ts: f.dep_estimated_ts ? parseInt(f.dep_estimated_ts) : null,
            arr_estimated_ts: f.arr_estimated_ts ? parseInt(f.arr_estimated_ts) : null,
            fa_duration_minutes: f.fa_duration_minutes ? parseInt(f.fa_duration_minutes) : null,
            dep_actual_ts: f.dep_actual_ts ? parseInt(f.dep_actual_ts) : null,
            arr_actual_ts: f.arr_actual_ts ? parseInt(f.arr_actual_ts) : null,

            // 📍 GPS Track & Wetter
            gps_track: parseJsonField(f.gps_track),
            weather_dep: parseJsonField(f.weather_dep),
            weather_arr: parseJsonField(f.weather_arr)
        });
      }

      // 3. LIMIT LOGIK VORBEREITEN
      // Wir schneiden hier noch NICHTS ab, sondern holen uns erst den aktuellen Stand der DB!
      const currentFlights = await getFlights();
      const currentDbCount = currentFlights.length;

      // Wir übergeben ALLE neuen Flüge und den aktuellen DB-Stand an das Modal.
      // Das Modal entscheidet dann anhand des Klicks (Ersetzen/Hinzufügen), wie hart limitiert wird.
      showImportDecisionModal(cleanFlights, importedTrips, currentDbCount);

    } catch (err) {
      console.error(err);
      showMessage(
        getTranslation("toast.errorTitle") || "Fehler",
        (getTranslation("import.failed") || "Import fehlgeschlagen: {error}").replace("{error}", err.message),
        "error"
      );
    }
    event.target.value = ''; // Input zurücksetzen
  };
  
  reader.readAsText(file);
}

// app.js - showImportDecisionModal (KORRIGIERT)

// WICHTIG: Achte auf 'importedTrips = []' in der Klammer!
function showImportDecisionModal(incomingFlights, importedTrips = [], currentDbCount = 0) {
  const incomingCount = incomingFlights.length;
  const isFree = (typeof currentUserSubscription !== 'undefined' && currentUserSubscription !== "pro");

  // Berechnen, wie viele Flüge bei welcher Aktion maximal erlaubt sind
  const replaceAllowed = isFree ? Math.min(15, incomingCount) : incomingCount;
  const availableSlots = isFree ? Math.max(0, 15 - currentDbCount) : incomingCount;
  const appendAllowed = isFree ? Math.min(availableSlots, incomingCount) : incomingCount;

  const title = getTranslation("import.modalTitle") || "Import Optionen";
  const bodyTpl = getTranslation("import.modalBody") || "Gefunden: {count} Flüge.";
  const bodyText = bodyTpl.replace("{count}", incomingCount);

  // Warn-Banner für Free-Nutzer
  let upsellHtml = "";
  if (isFree && (incomingCount > replaceAllowed || incomingCount > appendAllowed)) {
      upsellHtml = `
        <div class="mt-4 p-4 bg-gradient-to-r from-yellow-50 to-orange-50 border border-yellow-200 dark:border-yellow-800 dark:from-yellow-900/30 dark:to-orange-900/30 rounded-lg">
            <p class="text-sm text-yellow-800 dark:text-yellow-300 font-medium flex items-start gap-2">
                <span class="text-lg">⚠️</span> 
                <span>${getTranslation("import.freeTierWarning") || "Du bist im <b>Free-Tarif</b> (Maximal 15 Flüge gesamt)."}</span>
            </p>
            <button onclick="closeInfoModal(); openPremiumModal()" class="mt-3 w-full py-2 bg-yellow-400 hover:bg-yellow-500 text-yellow-900 font-extrabold rounded-md shadow-sm transition transform hover:scale-[1.02]">
                🚀 ${getTranslation("import.unlockPro") || "PRO freischalten für alle Flüge!"}
            </button>
        </div>
      `;
  }

  // Hinzufügen-Button dynamisch gestalten (Sperren, wenn voll)
  let appendButtonClass = "w-full p-4 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:border-indigo-800 rounded-lg text-left transition";
  let appendTitleClass = "font-bold text-indigo-700 dark:text-indigo-400 mb-1 flex items-center";
  let appendText = (getTranslation("import.optionAppendTitle") || "➕ Hinzufügen") + (isFree ? ` (${appendAllowed} möglich)` : "");
  let appendDisabled = "";

  if (isFree && appendAllowed <= 0) {
      appendButtonClass = "w-full p-4 border border-gray-200 bg-gray-50 dark:bg-gray-800 dark:border-gray-700 rounded-lg text-left opacity-50 cursor-not-allowed";
      appendTitleClass = "font-bold text-gray-500 dark:text-gray-400 mb-1 flex items-center";
      appendText = "➕ Hinzufügen (Limit erreicht)";
      appendDisabled = "disabled";
  }

  const content = `
    <div class="space-y-4">
      <p class="text-gray-700 dark:text-gray-300">
        ${bodyText}
        <br><span class="text-sm text-gray-500">${(getTranslation("import.currentSaved") || "Aktuell gespeichert: {count} Flüge.").replace("{count}", currentDbCount)}</span>
      </p>

      ${upsellHtml}

      <div class="grid grid-cols-1 gap-3 mt-4">
        <button id="btn-import-replace" class="w-full p-4 border border-red-200 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:border-red-800 rounded-lg text-left group transition">
          <div class="font-bold text-red-700 dark:text-red-400 mb-1 flex items-center">
             ${getTranslation("import.optionReplaceTitle") || "⚠️ Alles Ersetzen"} ${isFree ? `(Max. ${replaceAllowed})` : ""}
          </div>
          <div class="text-sm text-red-600/80 dark:text-red-400/70">
            ${getTranslation("import.optionReplaceDesc") || "Löscht ALLE deine aktuellen Flüge und ersetzt sie."}
          </div>
        </button>

        <button id="btn-import-append" class="${appendButtonClass}" ${appendDisabled}>
          <div class="${appendTitleClass}">
             ${appendText}
          </div>
          <div class="text-sm text-indigo-600/80 dark:text-indigo-400/70">
            ${getTranslation("import.optionAppendDesc") || "Fügt neue Flüge unten an."}
          </div>
        </button>
      </div>
      
      <div class="text-center mt-4">
          <button onclick="closeInfoModal()" class="text-gray-500 hover:text-gray-700 text-sm underline">
            ${getTranslation("import.cancel") || "Abbrechen"}
          </button>
      </div>
    </div>
  `;

  document.getElementById("info-modal-title").textContent = title;
  document.getElementById("info-modal-content").innerHTML = content;
  openInfoModal();

  // Wir übergeben das genau ausgerechnete Limit an die Ausführungsfunktion!
  document.getElementById("btn-import-replace").onclick = () => executeImport(incomingFlights, 'replace', importedTrips, replaceAllowed);
  
  const btnAppend = document.getElementById("btn-import-append");
  if (btnAppend && !appendDisabled) {
      btnAppend.onclick = () => executeImport(incomingFlights, 'append', importedTrips, appendAllowed);
  }
}

// app.js - executeImport (Final & Silent)

async function executeImport(flightsData, mode, importedTripsSource = [], allowedCount = null) {
  closeInfoModal();
  const { data: userData } = await supabaseClient.auth.getUser();
  if (!userData?.user) return;
  const userId = userData.user.id;

  showMessage(getTranslation("import.processing") || "Import läuft...", getTranslation("import.writing") || "Schreibe Daten...", "info");

  try {
    // --- 🚨 NEU: HARTES LIMIT ANWENDEN ---
    let finalFlightsToProcess = flightsData;
    
    // Wenn ein Limit übergeben wurde und wir zu viele Flüge haben
    if (allowedCount !== null && finalFlightsToProcess.length > allowedCount) {
        // Sortieren, damit wir die neuesten behalten
        finalFlightsToProcess.sort((a, b) => new Date(b.date) - new Date(a.date));
        // Array radikal abschneiden
        finalFlightsToProcess = finalFlightsToProcess.slice(0, allowedCount);
    }

    if (finalFlightsToProcess.length === 0 && mode === 'append') {
        showMessage(
            getTranslation("messages.limitTitle") || "Limit erreicht", 
            getTranslation("import.maxFlightsReached") || "Du hast bereits die maximale Anzahl an Flügen gespeichert.", 
            "info"
        );
        return;
    }
    // ------------------------------------

    // 1. CLEANUP BEI REPLACE
    if (mode === 'replace') {
      await supabaseClient.from("flights").delete().eq("user_id", userId);
      await supabaseClient.from("trips").delete().eq("user_id", userId);
    }

    // 2. TRIPS MANAGEN (Hier wird jetzt finalFlightsToProcess genutzt!)
    const tripNamesFromFlights = finalFlightsToProcess.map(f => f._tempTripName).filter(n => n);
    const tripNamesFromJSON = importedTripsSource.map(t => t.name).filter(n => n);
    const uniqueTripNames = [...new Set([...tripNamesFromFlights, ...tripNamesFromJSON])];
    
    const tripNameIdMap = {};

    for (const name of uniqueTripNames) {
        let { data: existing } = await supabaseClient
            .from("trips")
            .select("id")
            .eq("user_id", userId)
            .eq("name", name)
            .maybeSingle(); 

        if (existing) {
            tripNameIdMap[name] = existing.id;
        } else {
            // Neu anlegen
            const { data: newTrip } = await supabaseClient
                .from("trips")
                .insert([{ user_id: userId, name: name }])
                .select()
                .maybeSingle();
            
            if (newTrip) tripNameIdMap[name] = newTrip.id;
        }
    }

    // 3. FLÜGE VORBEREITEN & SÄUBERN (Auch hier finalFlightsToProcess!)
    const finalFlights = finalFlightsToProcess.map(f => {
        const tripId = f._tempTripName ? tripNameIdMap[f._tempTripName] : null;
        
        // Aufräumen: Alles weg, was nicht in die DB gehört
        const { _tempTripName, trips, trip_name, ...rest } = f;
        
        return {
            ...rest,
            trip_id: tripId
        };
    });

    // 4. SPEICHERN (In 500er-Batches für große OpenFlights-Importe > 1.000 Flüge)
    if (finalFlights.length > 0) {
        const batchSize = 500;
        for (let i = 0; i < finalFlights.length; i += batchSize) {
            const chunk = finalFlights.slice(i, i + batchSize);
            const { error: insertError } = await supabaseClient
              .from("flights")
              .insert(chunk);
            if (insertError) throw insertError;
        }
    }

    // 5. ERFOLG
    let successBody = mode === 'replace' 
        ? (getTranslation("import.successReplace") || "Ersetzt: {count}").replace("{count}", finalFlights.length)
        : (getTranslation("import.successAppend") || "Hinzugefügt: {count}").replace("{count}", finalFlights.length);

    showMessage(getTranslation("import.successTitle") || "Erfolg", successBody, "success");

    if (typeof loadTripsIntoDropdown === 'function') loadTripsIntoDropdown(); 
    if (typeof getFlights === 'function') {
        allFlightsUnfiltered = await getFlights();
        if (typeof renderFlights === 'function') renderFlights(allFlightsUnfiltered);
    }

  } catch (err) {
    console.error("Datenbank Fehler:", err);
    showMessage(getTranslation("import.errorTitle") || "Fehler", (getTranslation("import.saveError") || "Fehler: ") + err.message, "error");
  }
}

// AUTH LOGIC
function showAuth() {
  document.getElementById("auth-container").classList.remove("hidden");
  document.getElementById("app-container").classList.add("hidden");
}

function switchAuthTab(tab) {
  const loginTab = document.getElementById("login-tab");
  const registerTab = document.getElementById("register-tab");
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  document.getElementById("auth-error").textContent = "";

  if (tab === "login") {
    loginTab.classList.add("active-tab");
    registerTab.classList.remove("active-tab");
    loginForm.classList.remove("hidden");
    registerForm.classList.add("hidden");
  } else {
    loginTab.classList.remove("active-tab");
    registerTab.classList.add("active-tab");
    loginForm.classList.add("hidden");
    registerForm.classList.remove("hidden");
  }
}

async function logout() {
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    console.error("Error logging out:", error);
    showMessage(getTranslation("toast.errorTitle"), error.message, "error");
  } else {
    window.location.reload();
  }
}

function showPasswordChangeModal() {
  document.getElementById("new-password").value = "";
  document.getElementById("password-change-modal").classList.remove("hidden");
  document.getElementById("password-change-modal").classList.add("flex");
}

function closePasswordChangeModal(event) {
  if (event) {
    event.preventDefault(); // Verhindert jegliche Standard-Button-Aktion
  }
  document.getElementById("password-change-modal").classList.add("hidden");
  document.getElementById("password-change-modal").classList.remove("flex");
}

async function changePassword(event) {
  event.preventDefault();
  const newPassword = document.getElementById("new-password").value;

  if (newPassword.length < 6) {
    showMessage(
      getTranslation("toast.errorTitle") || "Fehler",
      getTranslation("auth.passwordTooShort") || "Das Passwort muss mindestens 6 Zeichen lang sein.",
      "error"
    );
    return;
  }

  try {
    const { error } = await supabaseClient.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      // Fängt "normale" Supabase-Fehler ab (z.B. "Passwort zu schwach")
      throw error;
    }

    // Dieser Teil wird jetzt wieder erreicht werden
    showMessage(
      getTranslation("toast.successTitle") || "Erfolg!",
      getTranslation("auth.passwordChangedSuccess") || "Dein Passwort wurde erfolgreich geändert.",
      "success"
    );
    closePasswordChangeModal();
  } catch (error) {
    // Fängt JEDEN denkbaren Fehler ab, auch Netzwerkprobleme oder unerwartetes Verhalten
    showMessage(
      getTranslation("toast.errorTitle") || "Fehler",
      getTranslation("auth.passwordChangedError") || "Das Passwort konnte nicht geändert werden.",
      "error"
    );
  }
}

function showPasswordResetForm() {
  document.getElementById("auth-tabs").classList.add("hidden");
  document.getElementById("login-form").classList.add("hidden");
  document.getElementById("register-form").classList.add("hidden");
  document
    .getElementById("password-reset-container")
    .classList.remove("hidden");
  document.getElementById("request-reset-form").classList.remove("hidden");
  document.getElementById("update-password-form").classList.add("hidden");
  document.getElementById("auth-error").textContent = "";
}

function backToLogin() {
  // 1. Reiter wieder einblenden
  document.getElementById("auth-tabs").classList.remove("hidden");
  
  // 2. ALLE Reset-Container und Formulare rigoros verstecken
  document.getElementById("password-reset-container").classList.add("hidden");
  document.getElementById("request-reset-form").classList.add("hidden");
  document.getElementById("update-password-form").classList.add("hidden");
  
  // 3. Auf den sauberen Login-Tab wechseln
  switchAuthTab("login");
}

/**
 * NEU: Füllt das "Neuer Flug"-Formular für einen Rückflug aus.
 * (Wird vom Button auf der 2D-Karte aufgerufen)
 */
function prefillReturnFlight(departureIata, arrivalIata) {
  // 1. Zum "Neuer Flug"-Tab wechseln
  showTab("neue-fluege");

  // --- ✅ HIER IST DIE KORREKTUR ---
  // 2. Setze das Formular ZUERST komplett zurück.
  //    Dies löscht 'currentlyEditingFlightData' und beendet den Edit-Modus.
  window.resetForm();
  // --- ENDE KORREKTUR ---

  // 3. Felder (vertauscht) ausfüllen
  document.getElementById("departure").value = departureIata;
  document.getElementById("arrival").value = arrivalIata;

  // 4. Details (Distanz, CO2, etc.) aktualisieren und Button aktivieren
  updateFlightDetails();

  // 5. (Optional) Zum Formular scrollen
  document
    .getElementById("log-button")
    .scrollIntoView({ behavior: "smooth", block: "center" });
}

// app.js - parseCSV (FINAL, INTELLIGENT & KORRIGIERT FÜR ALLE EXPORTE)

function parseCSV(csvText) {
  // BOM entfernen, falls vorhanden (Excel-Artefakt)
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const lines = cleanText.split(/\r\n|\n/);
  const result = [];
  
  if (lines.length < 2) return [];

  // Trennzeichen-Erkennung (; oder ,)
  const firstLine = lines[0];
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const separator = semicolonCount > commaCount ? ';' : ',';

  // 🚀 KUGELSICHERER CSV-PARSER: Ignoriert Trennzeichen innerhalb von Anführungszeichen!
  const parseLine = (line) => {
      const vals = [];
      let inQuotes = false;
      let currentVal = '';
      for (let j = 0; j < line.length; j++) {
          const char = line[j];
          if (char === '"') {
              inQuotes = !inQuotes;
          } else if (char === separator && !inQuotes) {
              vals.push(currentVal.trim());
              currentVal = '';
          } else {
              currentVal += char;
          }
      }
      vals.push(currentVal.trim());
      return vals;
  };

  // Header normalisieren
  const headers = parseLine(lines[0]).map(h => h.toLowerCase().replace(/^"|"$/g, ''));
  
  // 🚀 AUTOMATISCHE FORMAT-ERKENNUNG (Für sauberes Logging)
  let detectedFormat = "Unbekannt";
  if (headers.includes("flight_number") && headers.includes("from_oid")) detectedFormat = "OpenFlights";
  else if (headers.includes("flightnumber") && headers.includes("from")) detectedFormat = "App In The Air";
  else if (headers.includes("flight") && headers.includes("from")) detectedFormat = "FlightRadar24";
  console.log(`✈️ CSV Format erkannt: ${detectedFormat}`);
  
  for (let i = 1; i < lines.length; i++) {
    const currentLine = lines[i];
    if (!currentLine.trim()) continue;
    
    // Kompletten Line-Wrap (oft bei OpenFlights) entfernen
    const cleanLine = currentLine.replace(/^"|"$/g, '');
    const values = parseLine(cleanLine);
    
    let obj = {};
    let extraNotes = []; // Sammelbecken für alle optionalen Daten!

    headers.forEach((header, index) => {
        let val = values[index] ? values[index].replace(/^"|"$/g, '').replace(/""/g, '"') : "";
        if (!val) return;
        
        // --- BASIS DATEN ---
        if (header === 'date' || header === 'flight date' || header === 'datum') {
            obj.date = val.split(' ')[0]; // OpenFlights hat oft YYYY-MM-DD HH:MM
        }
        if (header === 'departure' || header === 'from' || header === 'start') obj.departure = val;
        if (header === 'arrival' || header === 'to' || header === 'ziel') obj.arrival = val;
        
        if (header.includes('flightnumber') || header.includes('flight number') || header === 'flight' || header === 'flight_number') obj.flightNumber = val;
        if (header === 'airline') obj.airline = val;
        if (header === 'airline_logo') obj.airline_logo = val;
        
        // OpenFlights nennt das Flugzeug "Plane"
        if (header.includes('aircraft') || header === 'plane' || header === 'aircraft type' || header.includes('type')) obj.aircraftType = val;
        if (header === 'registration' || header === 'reg') obj.registration = val;
        
        // OpenFlights nennt die Zeit "Duration"
        if (header === 'time' || header === 'duration') obj.time = val;
        if (header === 'distance') obj.distance = val;
        if (header === 'price') obj.price = val;
        if (header === 'currency') obj.currency = val;

        // --- 🚀 OPTIONALE DATEN (z.B. aus OpenFlights) ---
        if (header === 'seat') obj.seatNumber = val;
        
        if (header === 'class' || header === 'cabin') {
            const upVal = val.toUpperCase();
            if (upVal === 'Y' || upVal === 'ECONOMY') obj.class = 'Economy';
            else if (upVal === 'W' || upVal === 'PREMIUM') obj.class = 'Premium Eco';
            else if (upVal === 'C' || upVal === 'J' || upVal === 'BUSINESS') obj.class = 'Business';
            else if (upVal === 'F' || upVal === 'A' || upVal === 'FIRST') obj.class = 'First';
            else obj.class = val; 
        }
        
        // ================================================================
        // 🌍 MULTILINGUAL & KORREKT: Sitz-Typ
        // ================================================================
        if (header === 'seat_type') {
            const types = { 
                'W': typeof getTranslation === 'function' ? getTranslation('import.window') || 'Fenster' : 'Fenster', 
                'M': typeof getTranslation === 'function' ? getTranslation('import.middle') || 'Mitte' : 'Mitte', 
                'A': typeof getTranslation === 'function' ? getTranslation('import.aisle') || 'Gang' : 'Gang' 
            };
            const label = typeof getTranslation === 'function' ? getTranslation('import.seatType') || 'Sitztyp' : 'Sitztyp';
            extraNotes.push(`${label}: ${types[val.toUpperCase()] || val}`);
        }
        
        // ================================================================
        // 🌍 MULTILINGUAL & KORREKT: Reisegrund (Leisure/Business/Crew)
        // ================================================================
        if (header === 'reason') {
            const reasons = { 
                'L': typeof getTranslation === 'function' ? getTranslation('import.leisure') || 'Privat' : 'Privat', 
                'B': typeof getTranslation === 'function' ? getTranslation('import.business') || 'Business' : 'Business', 
                'C': typeof getTranslation === 'function' ? getTranslation('import.crew') || 'Crew' : 'Crew' 
            };
            const label = typeof getTranslation === 'function' ? getTranslation('import.reason') || 'Grund' : 'Grund';
            extraNotes.push(`${label}: ${reasons[val.toUpperCase()] || val}`);
        }

        if (header.includes('note')) obj.notes = val;

        // --- TECH & GEO DATEN ---
        if (header === 'deplat') obj.depLat = val;
        if (header === 'deplon') obj.depLon = val;
        if (header === 'arrlat') obj.arrLat = val;
        if (header === 'arrlon') obj.arrLon = val;
        if (header === 'depname') obj.depName = val;
        if (header === 'arrname') obj.arrName = val;

        // --- FOTOS & METADATEN ---
        if (header === 'photo_url') obj.photo_url = val; 
        if (header === 'flight_id') obj.flight_id = val; 
        if (header === 'trip_name' || header === 'trip' || header === 'reise') {
            obj.trip_name = val;
            obj._tempTripName = val; 
        }
    });

    // Optionales (Fenster, Grund, etc.) formatiert an die Notizen hängen
    if (extraNotes.length > 0) {
        obj.notes = obj.notes ? `${obj.notes}\n(${extraNotes.join(' | ')})` : `(${extraNotes.join(' | ')})`;
    }

    // Validierung: Mindestens Datum und Route müssen da sein
    if (obj.date && obj.departure && obj.arrival) {
        result.push(obj);
    }
  }
  return result;
}

// =================================================================
// AUTO-SYNC (Lazy Sync für vergangene Flüge)
// =================================================================

window.autoSyncMissingFlightData = async function() {
    if (typeof isDemoMode !== 'undefined' && isDemoMode) return;

    try {
        const allFlights = await getFlights();
        if (!allFlights || allFlights.length === 0) return;

        // Zeitfenster definieren (sichere String-Vergleiche gegen Zeitzonen-Bugs!)
        const now = new Date();
        const todayStr = now.toISOString().slice(0, 10);
        
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(now.getDate() - 7);
        const sevenDaysAgoStr = sevenDaysAgo.toISOString().slice(0, 10);

        // 1. Suche nach Kandidaten
        let candidates = allFlights.filter(f => {
            if (!f.flightNumber || f.flightNumber.trim() === "") return false;
            if (f.registration && f.registration.trim() !== "") return false; // Hat schon eine Reg

            // Ist der Flug in den letzten 7 Tagen?
            return f.date >= sevenDaysAgoStr && f.date <= todayStr;
        });

        if (candidates.length === 0) return; // Nichts zu tun!

        // Die neuesten Flüge zuerst abarbeiten!
        candidates.sort((a, b) => new Date(b.date) - new Date(a.date));

        let syncCount = 0;
        let lastSyncedFlight = "";
        let lastSyncedReg = "";

        console.log(`🔄 Auto-Sync: ${candidates.length} Flüge ohne Registrierung gefunden. Starte Abfrage...`);

        // 2. Kandidaten abarbeiten (Wir limitieren auf max 3 pro Start)
        for (let i = 0; i < Math.min(candidates.length, 3); i++) {
            const flight = candidates[i];
            const cleanFlightNum = flight.flightNumber.replace(/\s+/g, '').toUpperCase();
            
            const url = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-flight-by-number?flight_number=${cleanFlightNum}&date=${flight.date}`;
            
            const response = await fetch(url);
            if (!response.ok) continue;

            const json = await response.json();
            const fr24Data = json.data && json.data.length > 0 ? json.data[0] : null;

            // Wenn FR24 eine Registrierung für diesen Tag gefunden hat!
            if (fr24Data && fr24Data.reg && fr24Data.reg.trim() !== "") {
                const newReg = fr24Data.reg.toUpperCase();
                let newAircraftType = flight.aircraftType || fr24Data.type || "";

                let updateData = {
                    registration: newReg,
                    aircraftType: newAircraftType
                };

                // Exakte Flugzeit übernehmen
                if (fr24Data.duration_formatted) {
                    updateData.time = fr24Data.duration_formatted;
                }

                // 🚀 NEU: Airline & Logo updaten, falls "Unbekannt" oder Logo fehlt!
                const isUnknownAirline = !flight.airline_logo || !flight.airline || flight.airline.toLowerCase().includes('unbekannt') || flight.airline.toLowerCase().includes('unknown');
                
                if (isUnknownAirline && fr24Data.operating_as) {
                    try {
                        const airlineUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-airline-details?iata_code=${fr24Data.operating_as}`;
                        const airlineRes = await fetch(airlineUrl);
                        if (airlineRes.ok) {
                            const airlineJson = await airlineRes.json();
                            if (airlineJson && airlineJson.data && airlineJson.data.length > 0) {
                                const ad = airlineJson.data[0];
                                updateData.airline = ad.name || fr24Data.operating_as;
                                // Nur überschreiben, wenn wir wirklich ein neues Logo gefunden haben
                                const newLogo = ad.logo_url || ad.brandmark_url || ad.tail_logo_url;
                                if (newLogo) updateData.airline_logo = newLogo;
                                console.log(`✈️ Auto-Sync: Airline auf ${updateData.airline} korrigiert.`);
                            }
                        }
                    } catch(e) {
                        console.warn("Auto-Sync: Konnte Airline nicht nachladen", e);
                    }
                }

                // 📸 Magie: Wir holen uns direkt das passende Flugzeug-Foto dazu!
                const photoData = await fetchAircraftPhoto(newReg);
                if (photoData) {
                    updateData.planespotters_url = photoData.url;
                    updateData.planespotters_photographer = photoData.photographer;
                }

                // 3. Supabase Update
                const { error } = await supabaseClient
                    .from('flights')
                    .update(updateData)
                    .eq('flight_id', flight.id || flight.flight_id);

                if (!error) {
                    syncCount++;
                    lastSyncedFlight = cleanFlightNum;
                    lastSyncedReg = newReg;
                    
                    // Lokalen Cache aktualisieren, damit es sofort sichtbar ist
                    flight.registration = newReg;
                    flight.aircraftType = newAircraftType;
                    
                    if (updateData.time) flight.time = updateData.time;
                    if (updateData.airline) flight.airline = updateData.airline;
                    if (updateData.airline_logo) flight.airline_logo = updateData.airline_logo;
                    
                    if (photoData) {
                        flight.planespotters_url = photoData.url;
                        flight.planespotters_photographer = photoData.photographer;
                    }
                }
            }
        }

        // 4. Dem Nutzer Bescheid geben
        if (syncCount > 0) {
            const title = getTranslation("sync.autoSyncTitle") || "✨ Auto-Sync";
            let msg = "";
            
            if (syncCount === 1) {
                msg = (getTranslation("sync.autoSyncSuccessSingle") || `Flugdaten für {flight} wurden automatisch vervollständigt (Reg: {reg}).`)
                      .replace("{flight}", lastSyncedFlight)
                      .replace("{reg}", lastSyncedReg);
            } else {
                msg = (getTranslation("sync.autoSyncSuccessMultiple") || `{count} Flüge wurden im Hintergrund mit Live-Daten vervollständigt!`)
                      .replace("{count}", syncCount);
            }
            
            if (typeof showMessage === 'function') {
                showMessage(title, msg, "success");
            }
            
            if (typeof renderFlights === 'function') {
                renderFlights(null, null, currentPage);
            }
        }

    } catch (e) {
        console.warn("Auto-Sync Fehler:", e);
    }
};

// DOMContentLoaded
document.addEventListener("DOMContentLoaded", async function () {

    // 🚀 NEU: Rückkehrer von der Stripe CO2-Kompensation abfangen!
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('co2_success') === 'true') {
        const flightIdToRefresh = urlParams.get('flight');
        
        // 1. OPTIMISTIC UI: Sofort visuelles Feedback geben!
        if (typeof showMessage === 'function') {
            showMessage(
                getTranslation("co2.successTitle") || "🌱 Danke, Climate Hero!", 
                getTranslation("co2.successMsg") || "Deine CO₂-Kompensation war erfolgreich. Die Urkunde wird generiert...", 
                "success"
            );
        }

        // 2. DOM-Manipulation, um den langsamen Webhook zu überbrücken
        setTimeout(() => {
            if (flightIdToRefresh && typeof viewFlightDetails === 'function') {
                viewFlightDetails(flightIdToRefresh).then(() => {
                    const co2ActionContainer = document.getElementById('fd-co2-action-container');
                    const co2El = document.getElementById('fd-co2');

                    if (co2ActionContainer) {
                        const titleText = (typeof getTranslation === 'function' ? getTranslation("co2.neutral") : null) || "Klimaneutral";
                        const descText = (typeof getTranslation === 'function' ? getTranslation("co2.generating") : null) || "Blockchain-Urkunde wird erstellt...";
                        
                        co2ActionContainer.innerHTML = `
                            <div class="mt-2 bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-2xl flex items-center gap-4">
                                <div class="w-12 h-12 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500 text-2xl shadow-inner shrink-0">🌱</div>
                                <div class="flex-1">
                                    <p class="text-sm font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">${titleText}</p>
                                    <p class="text-xs font-bold text-emerald-600/70 dark:text-emerald-400/80 mt-0.5">${descText}</p>
                                    <p class="mt-2 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-emerald-600/70 animate-pulse">
                                        <span class="material-symbols-outlined text-[14px]">sync</span> In Bearbeitung
                                    </p>
                                </div>
                            </div>
                        `;
                    }
                    if (co2El) {
                        co2El.className = "font-display font-black text-xl text-emerald-500";
                    }
                });
            }
        }, 300);

        // 3. Webhook absichern und nach 14 Sekunden final in der DB prüfen
        setTimeout(() => {
            if (typeof renderFlights === 'function') {
                currentlyFilteredFlights = null; 
                renderFlights();
            }
            const modal = document.getElementById('flight-details-modal');
            if (modal && !modal.classList.contains('hidden') && flightIdToRefresh) {
                viewFlightDetails(flightIdToRefresh);
            }
        }, 14000);

        // URL wieder aufräumen
        window.history.replaceState({}, document.title, window.location.pathname);
    }

    // 🚀 NEU: Smartes App-Install-Routing (Nur im Webbrowser)
    if (typeof Capacitor === 'undefined' || !Capacitor.isNativePlatform()) {
        const urlParams = new URLSearchParams(window.location.search);
        const inviteId = urlParams.get('invite');
        
        if (inviteId) {
            const userAgent = navigator.userAgent || navigator.vendor || window.opera;
            const isAndroid = /android/i.test(userAgent);
            const isIOS = /iPad|iPhone|iPod/.test(userAgent) && !window.MSStream;

            window.currentStoreLink = "https://play.google.com/store/apps/details?id=com.manab.flightbook";

            // 🚀 NEU: Prüfen, ob der Nutzer das Overlay in dieser Session schon weggedrückt hat
            const overlayShown = sessionStorage.getItem('inviteOverlayShown');

            if ((isAndroid || isIOS) && !overlayShown) {
                // Handy erkannt & noch nicht weggeklickt -> Zeige das Overlay GANZ VORNE!
                const overlay = document.getElementById('invite-install-overlay');
                if (overlay) {
                    overlay.classList.remove('hidden');
                    overlay.classList.add('flex');
                }
            } else {
                // Entweder PC, oder Nutzer hat bereits "Im Browser fortfahren" geklickt
                processWebInvite(inviteId);
            }
        }
    }

    // 📱 Play-Store-Banner auf dem Startscreen ausblenden, wenn wir BEREITS in der nativen App sind!
    if (typeof isNativeApp === 'function' && isNativeApp()) {
        const playBadge = document.getElementById('web-playstore-badge');
        if (playBadge) playBadge.classList.add('hidden');
    }

  const preferredLanguage = localStorage.getItem("preferredLanguage") || "de";
  await setLanguage(preferredLanguage);

  // --- Check: Hat der User die Import-Werbung weggedrückt? ---
  if (localStorage.getItem('hideImportPromo') === 'true') {
      const promoContainer = document.getElementById('import-promo-container');
      if (promoContainer) {
          promoContainer.style.display = 'none';
      }
  }

  // FÜGE DIESEN BLOCK HIER EIN:
  const burgerBtn = document.getElementById('burger-menu-btn');
  if (burgerBtn) {
      burgerBtn.addEventListener('click', toggleBurgerMenu);
  }
  // ENDE EINFÜGEN

  // --- GLOBALER THEME-TOGGLE (Funktioniert auch im Demo-Modus!) ---
  const themeToggleBtn = document.getElementById("menu-theme-toggle");
  if (themeToggleBtn) {
      themeToggleBtn.addEventListener("click", (e) => {
          e.preventDefault(); 
          if (typeof toggleDarkMode === 'function') toggleDarkMode();   
          if (typeof toggleBurgerMenu === 'function') toggleBurgerMenu(); 
      });
  }

  // --- HIER EINFÜGEN (damit der Button auch ohne Login geht) ---
  const demoBtn = document.getElementById('demo-btn');
  if (demoBtn) {
      demoBtn.addEventListener('click', startDemoMode);
  }
  // -------------------------------------------------------------
  // --- 🔥 WICHTIG: Globus Button Listener HIERHIN verschieben! ---
  // Damit er auch im Demo-Modus (ohne initializeApp) funktioniert.
  const globeBtn = document.getElementById("show-globe-btn");
  if (globeBtn) {
      globeBtn.addEventListener("click", openGlobeModal);
  }
  // -------------------------------------------------------------

  // Event-Listener NUR für die Auth-Formulare
  document
    .getElementById("login-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("login-email").value;
      const password = document.getElementById("login-password").value;
      const { error } = await supabaseClient.auth.signInWithPassword({
        email,
        password,
      });
      if (error) {
        document.getElementById("auth-error").textContent = error.message;
      }
      // KEIN 'else' Block hier. onAuthStateChange kümmert sich um den Erfolg.
    });

  document
    .getElementById("register-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const email = document.getElementById("register-email").value;
      const password = document.getElementById("register-password").value;
      const { error } = await supabaseClient.auth.signUp({
        email,
        password,
      });
      if (error) {
        document.getElementById("auth-error").textContent = error.message;
      } else {
        showMessage(getTranslation("auth.registerSuccessTitle"), getTranslation("auth.registerSuccessBody"), "success");
      }
    });

  document
    .getElementById("request-reset-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const emailInput = document.getElementById("reset-email");
      const email = emailInput.value;
      
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin,
      });
      
      if (error) {
        showMessage(getTranslation("toast.errorTitle") || "Fehler", error.message, "error");
      } else {
        // 1. Formular leeren und Ansicht zum Login zurücksetzen
        emailInput.value = "";
        backToLogin(); 
        
        // 2. Standard-Toast (oben rechts) trotzdem abfeuern
        showMessage(
          getTranslation("auth.resetEmailSentTitle") || "E-Mail gesendet",
          getTranslation("auth.resetEmailSentBody") || "Falls ein Konto existiert, wurde ein Reset-Link verschickt.",
          "success"
        );
        
        // 3. DIREKTES FEEDBACK: Meldung im Login-Fenster (in Grün) anzeigen
        const authError = document.getElementById("auth-error");
        if (authError) {
            authError.textContent = getTranslation("auth.resetEmailSentBody") || "Reset-Link gesendet! Bitte prüfe deinen Posteingang.";
            authError.classList.remove("text-red-500");
            authError.classList.add("text-green-500");
            
            // Nach 7 Sekunden räumen wir die Meldung wieder auf, damit es sauber bleibt
            setTimeout(() => {
                // Nur aufräumen, wenn es immer noch unsere grüne Erfolgsmeldung ist
                if (authError.classList.contains("text-green-500")) {
                    authError.textContent = "";
                    authError.classList.remove("text-green-500");
                    authError.classList.add("text-red-500");
                }
            }, 7000);
        }
      }
    });

  document
    .getElementById("update-password-form")
    .addEventListener("submit", async (e) => {
      e.preventDefault();
      const newPassword = document.getElementById(
        "update-password-input"
      ).value;
      if (newPassword.length < 6) {
        showMessage(
          getTranslation("toast.errorTitle") || "Fehler",
          getTranslation("auth.passwordTooShort") || "Das Passwort muss mindestens 6 Zeichen lang sein.",
          "error"
        );
        return;
      }
      const { error } = await supabaseClient.auth.updateUser({
        password: newPassword,
      });
      if (error) {
        showMessage(
          getTranslation("toast.errorTitle") || "Fehler",
          getTranslation("auth.passwordUpdateFailed") || "Passwort konnte nicht aktualisiert werden...",
          "error"
        );
      } else {
        showMessage(
          getTranslation("toast.successTitle") || "Erfolg!",
          getTranslation("auth.passwordUpdated") || "Dein Passwort wurde geändert...",
          "success"
        );
        backToLogin();
      }
    });
	
    // NEU: Listener für Demo Exit
  const exitDemoBtn = document.getElementById('menu-exit-demo-btn');
  if (exitDemoBtn) {
      exitDemoBtn.addEventListener('click', () => {
          // Page Reload ist der sauberste Weg, um alles zurückzusetzen
          window.location.reload();
      });
  }

	// EASTER EGG LISTENER
    const headerLogo = document.getElementById("app-version");
    
    if (headerLogo) {
        console.log("Easter Egg Listener wurde erfolgreich registriert!"); // 1. Check
        
        headerLogo.addEventListener("click", (e) => {
            e.preventDefault(); 
            console.log("Logo wurde geklickt! Zähler läuft..."); // 2. Check
            
            // Sicherheitsabfrage: Existiert die Funktion?
            if (typeof triggerEasterEgg === "function") {
                triggerEasterEgg();
            } else {
                console.error("Fehler: triggerEasterEgg Funktion nicht gefunden!");
            }
        });
    } else {
        console.error("Fehler: Element mit ID 'app-version' nicht gefunden!");
    }

    // --- NEU: Listener für Planespotters Live-Vorschau ---
  const regInput = document.getElementById("registration");
  if (regInput) {
      regInput.addEventListener("blur", async (e) => {
          const reg = e.target.value;
          const previewContainer = document.getElementById('planespotters-preview');
          const previewImg = document.getElementById('planespotters-img');
          const previewCredit = document.getElementById('planespotters-credit');
          const previewLink = document.getElementById('planespotters-link');

          if (!reg) {
              clearPlanespottersPreview();
              return;
          }

          const photoData = await fetchAircraftPhoto(reg);
          
          if (photoData) {
              currentPlanespottersData = photoData;
              previewImg.src = photoData.url;
              previewCredit.textContent = photoData.photographer;
              previewLink.href = photoData.link;
              previewContainer.classList.remove('hidden');
          } else {
              clearPlanespottersPreview();
          }
      });
    }

/*
  // Dummy-Funktion für den Kauf (später kommt hier Stripe hin)
  document.getElementById("buy-pro-btn").addEventListener("click", async () => {
    const btn = document.getElementById("buy-pro-btn");
    const originalText = btn.innerHTML;

    btn.disabled = true;
    btn.innerHTML =
      '<svg class="animate-spin -ml-1 mr-3 h-5 w-5 text-white inline" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> Processing...';

    // Simuliere Netzwerk-Anfrage
    await new Promise((r) => setTimeout(r, 1500));

    showMessage(
      "Bald verfügbar",
      getTranslation("premium.thankYou"),
      "success"
    );

    btn.disabled = false;
    btn.innerHTML = originalText;
    closePremiumModal();
  });
*/  
  
    // Kaufen-Button Logik (Hybrid & Abgesichert)
document.getElementById("buy-pro-btn").addEventListener("click", async () => {
    const btn = document.getElementById("buy-pro-btn");
    
    // 1. Prüfen: Sind wir Nativ (App) oder Web?
    const isNative = typeof isNativeApp === 'function' ? isNativeApp() : (typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform());

    if (isNative) {
        // --- 📱 APP WEG (RevenueCat) ---
        
        // Türsteher A: Hat User schon Stripe UND ist aktuell PRO?
        if (window.currentUserSubscriptionSource === 'stripe' && currentUserSubscription === 'pro') {
            showMessage(
              getTranslation("premium.alreadyPremiumTitle") || "Bereits Premium",
              getTranslation("premium.alreadyPremiumDesc") || "Du hast ein aktives Web-Abo. Bitte verwalte es auf der Webseite.",
              "info"
            );
            return;
        }

        await buyNative(selectedPlan); 
        
    } else {
        // --- 💻 WEB WEG (Stripe) ---

        // 🛑 TÜRSTEHER B: Hat User Google-Abo UND ist aktuell PRO?
        // WICHTIG: Die Variable 'currentUserSubscription' kommt aus app.js. 
        // Durch den Fix in app.js ist sie jetzt 'free', wenn das Abo abgelaufen ist, 
        // auch wenn in der DB noch kurzzeitig 'pro' stand.
        if (window.currentUserSubscriptionSource === 'google_play' && currentUserSubscription === 'pro') {
            showMessage(
                getTranslation("premium.alreadyPremiumTitle") || "Bereits Premium", 
                getTranslation("premium.googlePlayConflictDesc2") || "Du hast dein Abo über die Android App (Google Play) abgeschlossen. Bitte verwalte dein Abo in der App.", 
                "info"
            );
            return; 
        }

        // ... Ab hier normaler Stripe Code ...
        const originalText = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `⏳ ${getTranslation("premium.loadingCheckout") || "Lade Checkout..."}`;

        try {
            const { data: { user } } = await supabaseClient.auth.getUser();
            if (!user) throw new Error("Nicht eingeloggt");

            const priceId = pricingConfig[selectedPlan].stripeProductId;
            
            const response = await fetch(`${API_BASE_URL}/.netlify/functions/create-checkout`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    priceId: priceId,
                    userId: user.id,
                    userEmail: user.email,
                    returnUrl: null 
                })
            });

            const result = await response.json();
            if (result.error) throw new Error(result.error);
            if (result.url) window.location.href = result.url;

        } catch (error) {
            console.error("Checkout Fehler:", error);
            showMessage(
                getTranslation("toast.errorTitle") || "Fehler", 
                getTranslation("premium.checkoutError") || "Konnte Checkout nicht starten.", 
                "error"
            );
            btn.disabled = false;
            btn.innerHTML = originalText;
        }
    }
});

  // Haupt-Logik: Reagiere auf Änderungen des Login-Status
  supabaseClient.auth.onAuthStateChange(async (event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      showAuth();
      showPasswordResetForm();
      document.getElementById("request-reset-form").classList.add("hidden");
      document
        .getElementById("update-password-form")
        .classList.remove("hidden");
      showMessage(getTranslation("auth.welcomeBack"), getTranslation("auth.enterNewPassword"), "info");
    } else if (session) {
      // Dieser Block wird bei INITIAL_SESSION (Seitenaufruf im eingeloggten Zustand)
      // UND bei SIGNED_IN (direkt nach dem Login) ausgeführt.
      await initializeApp();
    } else {
      // Dieser Block wird bei SIGNED_OUT ausgeführt.
      showAuth();
    }
  });
  
	// Copyright Jahr automatisch setzen
	const yearSpan = document.getElementById('current-year');
	if (yearSpan) {
		yearSpan.textContent = new Date().getFullYear();
	}
	
	// Listener für Deep Links (Stripe & Einladungen)
    if (typeof Capacitor !== 'undefined') {
        const { App } = Capacitor.Plugins;
        App.addListener('appUrlOpen', async data => {
            console.log('App aus dem Hintergrund geöffnet via URL:', data.url);
            
            // Fall 1: Rückkehr von Stripe (Custom Scheme)
            if (data.url.includes('aviosphere://')) {
                if (Capacitor.Plugins.Browser) Capacitor.Plugins.Browser.close();
                
                // 🚀 UI-UPDATE: Parameter auslesen und Modal erneuern
                if (data.url.includes('co2_success=true')) {
                    const urlObj = new URL(data.url);
                    const flightIdToRefresh = urlObj.searchParams.get('flight');

                    // 1. Erfolgsmeldung sofort zeigen
                    if (typeof showMessage === 'function') {
                        showMessage(
                            getTranslation("co2.successTitle") || "🌱 Danke, Climate Hero!", 
                            getTranslation("co2.successMsg") || "Deine CO₂-Kompensation war erfolgreich. Die Urkunde wird generiert...", 
                            "success"
                        );
                    }

                    // 2. OPTIMISTIC UI: Das Modal sofort "grün" machen, ohne auf Supabase zu warten!
                    setTimeout(() => {
                        const co2ActionContainer = document.getElementById('fd-co2-action-container');
                        const co2El = document.getElementById('fd-co2');

                        if (co2ActionContainer) {
                            const titleText = (typeof getTranslation === 'function' ? getTranslation("co2.neutral") : null) || "Klimaneutral";
                            const descText = (typeof getTranslation === 'function' ? getTranslation("co2.generating") : null) || "Blockchain-Urkunde wird erstellt...";
                            
                            co2ActionContainer.innerHTML = `
                                <div class="mt-2 bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-2xl flex items-center gap-4">
                                    <div class="w-12 h-12 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500 text-2xl shadow-inner shrink-0">🌱</div>
                                    <div class="flex-1">
                                        <p class="text-sm font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">${titleText}</p>
                                        <p class="text-xs font-bold text-emerald-600/70 dark:text-emerald-400/80 mt-0.5">${descText}</p>
                                        <p class="mt-2 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-emerald-600/70 animate-pulse">
                                            <span class="material-symbols-outlined text-[14px]">sync</span> In Bearbeitung
                                        </p>
                                    </div>
                                </div>
                            `;
                        }
                        if (co2El) {
                            co2El.className = "font-display font-black text-xl text-emerald-500";
                        }
                    }, 200);

                    // 3. Im Hintergrund auf den langsamen Webhook warten (14s) und still aktualisieren
                    setTimeout(() => {
                        if (typeof renderFlights === 'function') {
                            currentlyFilteredFlights = null; 
                            renderFlights();
                        }
                        // Wenn die Flugkarte noch offen ist, laden wir sie jetzt mit dem ECHTEN Link neu
                        const modal = document.getElementById('flight-details-modal');
                        if (modal && !modal.classList.contains('hidden') && flightIdToRefresh) {
                            viewFlightDetails(flightIdToRefresh);
                        }
                    }, 14000); 
                }
                
                // 🛑 WICHTIG: initializeApp() wurde hier absichtlich entfernt, 
                // da es den grauen Boot-Screen-Bug verursacht hat!
            }
            
            // Fall 2: Einladungslink (App Links / Universal Links)
            // z.B. https://aviosphere.com/?invite=12345
            if (data.url.includes('aviosphere.com') && data.url.includes('invite=')) {
                try {
                    // Wir lesen die URL sauber aus
                    const urlObj = new URL(data.url);
                    const inviteId = urlObj.searchParams.get('invite');
                    
                    if (inviteId) {
                        // Prüfen, ob der User eingeloggt ist
                        const { data: userData } = await supabaseClient.auth.getUser();
                        if (userData && userData.user && userData.user.id !== inviteId) {
                            // Einladungs-Funktion aufrufen!
                            handleFriendInvite(inviteId, userData.user.id);
                        } else if (!userData || !userData.user) {
                            showMessage(
                                getTranslation("toast.infoTitle") || "Hinweis", 
                                getTranslation("invite.loginFirstFriend") || "Bitte logge dich zuerst ein, um den Freund hinzuzufügen.", 
                                "info"
                            );
                        }
                    }
                } catch (e) {
                    console.error("Fehler beim Verarbeiten des Deep Links:", e);
                }
            }
        });
    }

    // ✅ NEU: Wenn die App aus dem Hintergrund kommt
    if (typeof Capacitor !== 'undefined') {
        const { App } = Capacitor.Plugins;
        
        App.addListener('resume', async () => {
            console.log("App wurde fortgesetzt (Resume). Prüfe Abo-Status...");
            
            // 1. RevenueCat Status neu laden (nur native App)
            if (typeof refreshSubscriptionStatus === 'function') {
                await refreshSubscriptionStatus();
            }
            
            // 2. Optional: Auch User-Metadaten von Supabase neu laden
            // const { data } = await supabaseClient.auth.refreshSession();
            // if(data.user) { ... Logik ... }
        });
    }

});

// ====== KUGELSICHERE UMSCHALT-LOGIK FÜR ERRUNGENSCHAFTEN ======
window.toggleAchievementsView = function(view) {
    const btnBadges = document.getElementById('btn-view-badges');
    const btnRecords = document.getElementById('btn-view-records');
    const btnLeaderboard = document.getElementById('btn-view-leaderboard');

    const viewBadges = document.getElementById('view-achievements-badges');
    const viewRecords = document.getElementById('view-achievements-records');
    const viewLeaderboard = document.getElementById('view-achievements-leaderboard');

    // 1. Zuerst alles zurücksetzen
    [viewBadges, viewRecords, viewLeaderboard].forEach(el => { if(el) el.classList.add('hidden'); });
    [btnBadges, btnRecords, btnLeaderboard].forEach(btn => {
        if(btn) {
            btn.classList.remove('bg-white', 'dark:bg-gray-700', 'shadow-sm');
            btn.classList.add('hover:bg-white', 'dark:hover:bg-gray-700');
        }
    });

    // 2. Den aktiven Tab einschalten
    if (view === 'badges') {
        if(viewBadges) viewBadges.classList.remove('hidden');
        if(btnBadges) {
            btnBadges.classList.add('bg-white', 'dark:bg-gray-700', 'shadow-sm');
            btnBadges.classList.remove('hover:bg-white', 'dark:hover:bg-gray-700');
        }
    } else if (view === 'records') {
        if(viewRecords) viewRecords.classList.remove('hidden');
        if(btnRecords) {
            btnRecords.classList.add('bg-white', 'dark:bg-gray-700', 'shadow-sm');
            btnRecords.classList.remove('hover:bg-white', 'dark:hover:bg-gray-700');
        }
    } else if (view === 'leaderboard') {
        if(viewLeaderboard) viewLeaderboard.classList.remove('hidden');
        if(btnLeaderboard) {
            btnLeaderboard.classList.add('bg-white', 'dark:bg-gray-700', 'shadow-sm');
            btnLeaderboard.classList.remove('hover:bg-white', 'dark:hover:bg-gray-700');
        }
        // 🚀 Daten laden, wenn der Tab geöffnet wird!
        loadLeaderboard();
    }
};

// ====== LEADERBOARD LADEN (SUPABASE) ======
window.currentLeaderboardScope = 'global'; // Standard-Modus

// Schalter-Logik (Ändert das Design der Buttons und lädt neu)
window.setLeaderboardScope = function(scope) {
    window.currentLeaderboardScope = scope;
    
    const btnGlobal = document.getElementById('btn-leaderboard-global');
    const btnFriends = document.getElementById('btn-leaderboard-friends');
    const title = document.getElementById('leaderboard-title');
    
    if (scope === 'global') {
        btnGlobal.className = "px-4 py-1.5 rounded-lg bg-white dark:bg-gray-600 shadow-sm text-indigo-600 dark:text-indigo-400 transition-all";
        btnFriends.className = "px-4 py-1.5 rounded-lg text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-all";
        if(title) {
            title.textContent = getTranslation("leaderboard.top100") || "Top 100 - Diesen Monat";
            title.setAttribute("data-i18n", "leaderboard.top100");
        }
    } else {
        btnFriends.className = "px-4 py-1.5 rounded-lg bg-white dark:bg-gray-600 shadow-sm text-indigo-600 dark:text-indigo-400 transition-all";
        btnGlobal.className = "px-4 py-1.5 rounded-lg text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 transition-all";
        if(title) {
            title.textContent = getTranslation("leaderboard.friendsTitle") || "Freunde - Diesen Monat";
            title.setAttribute("data-i18n", "leaderboard.friendsTitle");
        }
    }
    
    loadLeaderboard();
};

window.loadLeaderboard = async function() {
    const container = document.getElementById('leaderboard-container');
    if (!container) return;

    container.innerHTML = `<div class="p-8 text-center text-gray-500 animate-pulse">${getTranslation("leaderboard.loading") || "Lade Flugdaten aus aller Welt... 🌍"}</div>`;

    if (typeof isDemoMode !== 'undefined' && isDemoMode) {
        container.innerHTML = `<div class="p-8 text-center text-gray-500">${getTranslation("leaderboard.demoDisabled") || "Im Demo-Modus ist das Leaderboard deaktiviert."}</div>`;
        return;
    }

    try {
        const { data: userData } = await supabaseClient.auth.getUser();
        const myUserId = userData?.user?.id;

        // Basis-Query auf unsere magische View
        let query = supabaseClient.from('global_leaderboard_current_month').select('*');

        // 🚀 NEU: Filter-Logik für "Freunde"
        if (window.currentLeaderboardScope === 'friends' && myUserId) {
            // 1. Alle Freundschaften laden, in denen ich vorkomme
            const { data: friendsData, error: friendsError } = await supabaseClient
                .from('friendships')
                .select('user_id_1, user_id_2')
                .or(`user_id_1.eq.${myUserId},user_id_2.eq.${myUserId}`)
                .eq('status', 'accepted');
                
            if (friendsError) throw friendsError;
            
            // 2. IDs in ein Set packen (eigene ID ist immer dabei!)
            const friendIds = new Set([myUserId]);
            if (friendsData) {
                friendsData.forEach(f => {
                    friendIds.add(f.user_id_1);
                    friendIds.add(f.user_id_2);
                });
            }
            
            // 3. View filtern: Nur Freunde und MICH zeigen, Bots rigoros ausschließen!
            query = query.in('user_id', Array.from(friendIds)).eq('is_bot', false);
        } else {
            // "Global" Modus: Standardmäßig die Top 100 anzeigen
            query = query.limit(100);
        }

        const { data, error } = await query;
        if (error) throw error;

        // JavaScript-Sortierung zur Sicherheit
        if (data) data.sort((a, b) => b.total_distance - a.total_distance);

        if (!data || data.length === 0) {
            container.innerHTML = `<div class="p-8 text-center text-gray-500">${getTranslation("leaderboard.noFlights") || "Diesen Monat ist noch niemand geflogen!"}</div>`;
            return;
        }

        let html = '';
        data.forEach((entry, index) => {
            const rank = index + 1;
            const isMe = entry.user_id === myUserId;
            
            let rankBadge = `<span class="text-gray-500 font-bold w-6 text-center">${rank}</span>`;
            if (rank === 1) rankBadge = `<span class="text-2xl" title="${getTranslation("leaderboard.rank1") || "Platz 1"}">🥇</span>`;
            if (rank === 2) rankBadge = `<span class="text-2xl" title="${getTranslation("leaderboard.rank2") || "Platz 2"}">🥈</span>`;
            if (rank === 3) rankBadge = `<span class="text-2xl" title="${getTranslation("leaderboard.rank3") || "Platz 3"}">🥉</span>`;

            const rowClass = isMe 
                ? "bg-indigo-50 dark:bg-indigo-900/30 border-l-4 border-indigo-500" 
                : "hover:bg-gray-50 dark:hover:bg-gray-700/50";
            
            const nameClass = isMe ? "text-indigo-700 dark:text-indigo-300 font-black" : "text-gray-800 dark:text-gray-200 font-bold";
            const avatar = entry.avatar_url || "🧑‍✈️";
            const dist = entry.total_distance.toLocaleString('de-DE');

            html += `
            <div class="flex items-center justify-between p-3 sm:p-4 transition-colors ${rowClass}">
                <div class="flex items-center gap-3 sm:gap-4">
                    <div class="w-8 flex justify-center items-center shrink-0">
                        ${rankBadge}
                    </div>
                    <div class="w-10 h-10 rounded-full bg-gray-200 dark:bg-gray-700 flex justify-center items-center text-xl shrink-0 shadow-sm border border-white dark:border-gray-600">
                        ${avatar}
                    </div>
                    <div>
                        <p class="${nameClass} text-sm sm:text-base">${entry.username || 'Anonym'}</p>
                        <p class="text-[10px] sm:text-xs text-gray-500 dark:text-gray-400 uppercase tracking-wider font-semibold">
                            ${entry.flight_count} <span data-i18n="leaderboard.flights">${getTranslation("leaderboard.flights") || "Flüge"}</span>
                        </p>
                    </div>
                </div>
                <div class="text-right">
                    <p class="font-black text-indigo-900 dark:text-white text-base sm:text-lg tracking-tight">
                        ${dist} <span class="text-xs text-gray-400 font-normal" data-i18n="leaderboard.km">${getTranslation("leaderboard.km") || "km"}</span>
                    </p>
                </div>
            </div>
            `;
        });

        container.innerHTML = html;

    } catch (err) {
        console.error("Leaderboard Fehler:", err);
        container.innerHTML = `<div class="p-8 text-center text-red-500">${getTranslation("leaderboard.error") || "Fehler beim Laden der Rangliste."}</div>`;
    }
};

// ==========================================
// TRIPS / REISEN LOGIK
// ==========================================

// 1. Trips laden und ins Dropdown füllen
async function loadTripsIntoDropdown(selectedTripId = null) {
  const select = document.getElementById("tripSelect");
  if (!select) return;

  // Leer machen (bis auf die erste Option)
  const defaultText = getTranslation("form.tripNone") || "-- Keine Reise / Einzelflug --";
  select.innerHTML = `<option value="" data-i18n="form.tripNone">${defaultText}</option>`;

  try {
    const { data: trips, error } = await supabaseClient
      .from("trips")
      .select("*")
      .order("created_at", { ascending: false }); // Neueste zuerst

    if (error) throw error;

    trips.forEach((trip) => {
      const option = document.createElement("option");
      option.value = trip.id;
      option.textContent = trip.name;
      if (selectedTripId && String(trip.id) === String(selectedTripId)) {
        option.selected = true;
      }
      select.appendChild(option);
    });

  } catch (err) {
    console.error("Fehler beim Laden der Trips:", err);
  }
}

// 2. Neuen Trip erstellen (Simple Version per Prompt)
async function createNewTrip() {
  // Demo Check
  if (typeof isDemoMode !== 'undefined' && isDemoMode) {
      showMessage(
        getTranslation("demo.demoModus") || "Demo-Modus",
        getTranslation("demo.noTripsCreated") || "Im Demo-Modus können keine Trips erstellt werden.",
        "info"
      );
      return;
  }

  const name = prompt(getTranslation("trips.promptName") || "Name der neuen Reise (z.B. 'Sommerurlaub 2024'):");
  if (!name || name.trim() === "") return;

  const { data: userData } = await supabaseClient.auth.getUser();
  if (!userData?.user) return;

  try {
    const { data, error } = await supabaseClient
      .from("trips")
      .insert([{ 
          user_id: userData.user.id,
          name: name.trim() 
      }])
      .select();

    if (error) throw error;

    showMessage(
      getTranslation("toast.successTitle") || "Erfolg",
      (getTranslation("trips.created") || "Reise '{name}' angelegt.").replace("{name}", name),
      "success"
    );
    
    // Dropdown neu laden und den neuen Trip direkt auswählen
    if (data && data.length > 0) {
        loadTripsIntoDropdown(data[0].id);
    }

  } catch (err) {
    console.error("Trip Fehler:", err);
    showMessage(
      getTranslation("toast.errorTitle") || "Fehler",
      getTranslation("trips.createError") || "Reise konnte nicht erstellt werden.",
      "error"
    );
  }
}

window.renderTripManager = async function() {
  const container = document.getElementById("trips-content");
  if (!container) return;
  container.innerHTML = `<div class="col-span-full text-center py-8"><p class="text-on-surface/50 dark:text-slate-400 font-bold animate-pulse">${getTranslation("trips.loading") || "Lade Reisen..."}</p></div>`;

  // 1. Trips laden
  const { data: trips } = await supabaseClient
      .from("trips")
      .select("*")
      .order("created_at", { ascending: false });
  
  // 2. Flüge laden
  const allFlights = await getFlights();

  if (!allFlights || allFlights.length === 0) {
      container.innerHTML = `<div class="col-span-full text-center py-8"><p class="text-on-surface/50 dark:text-slate-400">${getTranslation("trips.noFlightsLoaded") || "Keine Flüge geladen."}</p></div>`;
      return;
  }

  if (!trips || trips.length === 0) {
      container.innerHTML = `<div class="col-span-full text-center py-8"><p class="text-on-surface/50 dark:text-slate-400">${getTranslation("trips.noTripsCreated") || "Du hast noch keine Reisen angelegt."}</p></div>`;
      return;
  }

  // 3. HTML bauen (Ohne den Wrapper-Div, damit das CSS-Grid aus der index.html greift!)
  let htmlContent = ``;

  trips.forEach(trip => {
      const tripFlights = allFlights.filter(f => f.trip_id == trip.id);
      // Zwingt die Flüge innerhalb der Reise in eine saubere Chronologie
      tripFlights.sort((a, b) => new Date(a.date) - new Date(b.date));
      if (tripFlights.length === 0) return; 

      const totalDist = tripFlights.reduce((sum, f) => sum + (f.distance || 0), 0);
      const totalCO2 = tripFlights.reduce((sum, f) => sum + (f.co2_kg || 0), 0);
      const totalPrice = tripFlights.reduce((sum, f) => sum + (f.price || 0), 0).toFixed(2);
      const currency = tripFlights.find(f => f.currency)?.currency || "";

      // HTML für die High-End Deep Space Karte
      // Wir müssen den Namen für das HTML "escapen", falls ein Apostroph im Reisename vorkommt (z.B. "Oma's Geburtstag")
      const safeTripName = trip.name.replace(/'/g, "\\'");

      // HTML für die High-End Deep Space Karte
      htmlContent += `
        <div onclick="viewTripDetails('${trip.id}')" class="bg-surface-container-lowest dark:bg-slate-800 p-6 md:p-8 rounded-[2.5rem] shadow-sm border border-outline-variant/20 dark:border-slate-700 cursor-pointer hover:shadow-lg hover:-translate-y-1 transition-all duration-300 group flex flex-col h-full relative overflow-hidden">
            
            <div class="absolute -right-16 -top-16 w-32 h-32 bg-cyan-accent/5 rounded-full blur-2xl pointer-events-none group-hover:bg-cyan-accent/10 transition-colors"></div>

            <div class="flex justify-between items-start mb-6 relative z-10">
                <div class="flex items-center gap-4">
                    <div class="w-12 h-12 rounded-full bg-cyan-accent/10 flex items-center justify-center text-cyan-accent shrink-0">
                        <span class="material-symbols-outlined text-2xl" style="font-variation-settings: 'FILL' 1;">luggage</span>
                    </div>
                    <h3 class="text-xl font-display font-bold text-on-surface dark:text-white group-hover:text-primary dark:group-hover:text-indigo-400 transition-colors leading-tight pr-2">${trip.name}</h3>
                </div>
                
                <div class="flex items-center gap-2 shrink-0">
                    <button onclick="event.stopPropagation(); printTripPDF('${trip.id}', '${safeTripName}')" class="flex items-center justify-center w-8 h-8 rounded-xl bg-surface-container-low hover:bg-primary/10 dark:bg-slate-900 dark:hover:bg-indigo-900/30 text-on-surface/40 hover:text-primary dark:text-slate-400 dark:hover:text-indigo-400 border border-outline-variant/10 dark:border-slate-700/50 transition-colors" title="${getTranslation('print.createBookForGroup') || 'PDF erstellen'}">
                        <span class="material-symbols-outlined text-[16px]">menu_book</span>
                    </button>
                    <div class="flex items-center gap-1.5 bg-surface-container-low dark:bg-slate-900 px-3 py-1.5 rounded-xl border border-outline-variant/10 dark:border-slate-700/50 shrink-0">
                        <span class="text-[10px] uppercase tracking-widest font-bold text-on-surface/60 dark:text-slate-400">${tripFlights.length} <span data-i18n="stats.flights">${getTranslation("stats.flights") || "Flüge"}</span></span>
                        <span class="material-symbols-outlined text-[16px] text-on-surface/40 group-hover:text-primary transition-colors">chevron_right</span>
                    </div>
                </div>
            </div>
            
            <div class="grid grid-cols-3 gap-3 text-center mb-6 relative z-10">
                <div class="bg-surface-container-low dark:bg-slate-900/50 p-4 rounded-2xl border border-outline-variant/10 dark:border-slate-700/50 flex flex-col justify-center">
                    <div class="font-display font-black text-on-surface dark:text-white text-lg sm:text-xl">${totalDist.toLocaleString("de-DE")} km</div>
                    <div class="text-[9px] text-on-surface/50 dark:text-slate-500 uppercase tracking-widest font-bold mt-1" data-i18n="flights.sortDistance">${getTranslation("flights.sortDistance") || "Distanz"}</div>
                </div>
                <div class="bg-surface-container-low dark:bg-slate-900/50 p-4 rounded-2xl border border-outline-variant/10 dark:border-slate-700/50 flex flex-col justify-center">
                     <div class="font-display font-black text-green-600 dark:text-green-400 text-lg sm:text-xl">${totalPrice} <span class="text-sm">${currency}</span></div>
                     <div class="text-[9px] text-on-surface/50 dark:text-slate-500 uppercase tracking-widest font-bold mt-1" data-i18n="stats.totalSpending">${getTranslation("stats.totalSpending") || "Kosten"}</div>
                </div>
                <div class="bg-surface-container-low dark:bg-slate-900/50 p-4 rounded-2xl border border-outline-variant/10 dark:border-slate-700/50 flex flex-col justify-center">
                     <div class="font-display font-black text-orange-600 dark:text-orange-400 text-lg sm:text-xl">${totalCO2.toLocaleString("de-DE")} kg</div>
                     <div class="text-[9px] text-on-surface/50 dark:text-slate-500 uppercase tracking-widest font-bold mt-1">CO₂</div>
                </div>
            </div>
            
            <div class="text-sm space-y-2 mt-auto relative z-10">
                ${tripFlights.map(f => `
                    <div class="flex justify-between items-center bg-surface-container-low dark:bg-slate-900/30 px-4 py-3 rounded-xl border border-outline-variant/5 dark:border-slate-700/30">
                        <span class="font-bold text-on-surface/80 dark:text-slate-300 flex items-center gap-2"><span class="material-symbols-outlined text-[16px] text-primary/50">flight_takeoff</span> ${f.departure} ➔ ${f.arrival}</span>
                        <span class="text-[10px] font-bold uppercase tracking-wider text-on-surface/50 dark:text-slate-500">${f.date}</span>
                    </div>
                `).join('')}
            </div>
        </div>
      `;
  });

  container.innerHTML = htmlContent;
};

// app.js - Ganz am Ende einfügen

async function populateTripFilterDropdown() {
  const filterSelect = document.getElementById("filter-trip");
  if (!filterSelect) return;

  // Aktuellen Wert merken (falls wir refreshen)
  const currentVal = filterSelect.value;

  // Trips laden
  const { data: trips } = await supabaseClient
    .from("trips")
    .select("*")
    .order("created_at", { ascending: false });

  if (!trips) return;

  // Standard-Option setzen (Wichtig: i18n beachten wir hier einfachshalber via Helper oder HTML)
  // Wir löschen alles außer der ersten Option, falls nötig, oder bauen neu:
  const defaultText = getTranslation("flights.filterTripPlaceholder") || "Alle Reisen";
  filterSelect.innerHTML = `<option value="" data-i18n="flights.filterTripPlaceholder">${defaultText}</option>`;

  trips.forEach(trip => {
      const option = document.createElement("option");
      option.value = trip.id;
      option.textContent = trip.name;
      filterSelect.appendChild(option);
  });

  // Alten Wert wiederherstellen
  if (currentVal) filterSelect.value = currentVal;
}

// =================================================================
// BOARDING PASS SCANNER LOGIC
// =================================================================

/**
 * Entschlüsselt den IATA BCBP (Barcode Boarding Pass) Standard (Upgrade)
 */
function parseIataBarcode(barcode) {
    if (!barcode.startsWith('M1')) {
        return null;
    }

    try {
        const departure = barcode.substring(30, 33).trim();
        const arrival = barcode.substring(33, 36).trim();
        const airlineCode = barcode.substring(36, 39).trim();
        const flightNumRaw = barcode.substring(39, 44).trim();
        const flightNumber = airlineCode + flightNumRaw.replace(/^0+/, ''); 

        // 1. DATUM BERECHNEN (Julianischer Tag des Jahres: Zeichen 44-46)
        const julianDateStr = barcode.substring(44, 47).trim();
        let flightDate = "";
        
        if (julianDateStr && !isNaN(julianDateStr)) {
            const julianDay = parseInt(julianDateStr, 10);
            const now = new Date();
            let currentYear = now.getFullYear();

            // Datum ausrechnen (1. Januar + X Tage)
            const dateObj = new Date(currentYear, 0, 1);
            dateObj.setDate(julianDay);

            // Logik-Trick: Wenn jemand im Januar eine Bordkarte aus dem Dezember scannt 
            // (Datum liegt mehr als 6 Monate in der Zukunft), ziehen wir ein Jahr ab!
            if (dateObj > new Date(now.getTime() + 180 * 24 * 60 * 60 * 1000)) {
                dateObj.setFullYear(currentYear - 1);
            }

            // Als YYYY-MM-DD für das HTML-Input-Feld formatieren
            const yyyy = dateObj.getFullYear();
            const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
            const dd = String(dateObj.getDate()).padStart(2, '0');
            flightDate = `${yyyy}-${mm}-${dd}`;
        }

        // 2. KLASSE ERMITTELN (Buchungsklasse: Zeichen 47)
        const classCode = barcode.substring(47, 48).toUpperCase();
        let flightClass = "Economy"; // Fallback
        if (['F', 'A', 'P'].includes(classCode)) flightClass = "First";
        else if (['J', 'C', 'D', 'I', 'Z'].includes(classCode)) flightClass = "Business";

        return { departure, arrival, airlineCode, flightNumber, flightDate, flightClass };
    } catch(e) {
        console.error("Fehler beim Parsen des Barcodes:", e);
        return null;
    }
}

/**
 * Startet den Kamera-Scanner
 */
window.startBoardingPassScanner = async function() {
    // 1. Demo-Modus Check
    if (typeof isDemoMode !== 'undefined' && isDemoMode) {
        showMessage(
            getTranslation("demo.demoModus") || "Demo-Modus", 
            getTranslation("scanner.demoDisabled") || "Der Scanner ist im Demo-Modus nicht verfügbar.", 
            "info"
        );
        return;
    }

    // --- 2. NEU: PRO-ABO CHECK ---
    if (typeof currentUserSubscription !== 'undefined' && currentUserSubscription !== "pro") {
        // Öffnet sofort das schöne Premium-Upgrade-Fenster!
        if (typeof openPremiumModal === 'function') {
            openPremiumModal(); 
        }
        return;
    }
    // -----------------------------

    // 3. Native App Check
    if (typeof Capacitor === 'undefined' || !Capacitor.isNativePlatform()) {
        showMessage(getTranslation("toast.infoTitle") || "Hinweis", getTranslation("scanner.onlyMobile") || "Der Scanner ist nur in der mobilen App verfügbar.", "info");
        return;
    }

    try {
        const { BarcodeScanner } = Capacitor.Plugins;

        const status = await BarcodeScanner.checkPermission({ force: true });
        if (!status.granted) {
            showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("scanner.noPermission") || "Kamerazugriff verweigert.", "error");
            return;
        }

        // Native App komplett durchsichtig machen
        await BarcodeScanner.hideBackground();
        document.documentElement.style.background = "transparent";
        document.body.style.background = "transparent";
        
        // App-Inhalt sicher ausblenden
        document.getElementById("app-container").style.display = "none";

        // --- NEU: DYNAMISCHES, KUGELSICHERES OVERLAY ---
        let scannerUI = document.getElementById('dynamic-scanner-ui');
        if (!scannerUI) {
            scannerUI = document.createElement('div');
            scannerUI.id = 'dynamic-scanner-ui';
            // Harte Inline-Styles, die nicht von Tailwind beeinflusst werden können
            scannerUI.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; z-index: 999999; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: auto;';
            
            // Fadenkreuz, Text und Button
            scannerUI.innerHTML = `
                <div style="position: relative; width: 280px; height: 200px; border: 4px solid #6366f1; border-radius: 16px; box-shadow: 0 0 0 9999px rgba(0,0,0,0.6);">
                    <div style="position: absolute; width: 100%; height: 2px; background: #818cf8; top: 50%; box-shadow: 0 0 15px #4f46e5;"></div>
                </div>
                <p style="color: white; font-weight: bold; margin-top: 32px; background: rgba(0,0,0,0.7); padding: 8px 20px; border-radius: 9999px; z-index: 100;">
                    ${getTranslation("scanner.instruction") || "Richte die Bordkarte im Rahmen aus"}
                </p>
                <button onclick="stopScanner()" style="position: absolute; bottom: 50px; padding: 15px 40px; background: #dc2626; color: white; font-weight: bold; font-size: 18px; border-radius: 9999px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); z-index: 101; cursor: pointer;">
                    ${getTranslation("form.cancel") || "Abbrechen"}
                </button>
            `;
            document.body.appendChild(scannerUI);
        }
        // ----------------------------------------------

        // WICHTIG: Einen Sekundenbruchteil warten, damit der Bildschirm den Button fertig zeichnet,
        // bevor der native Scanner den Haupt-Thread beansprucht!
        await new Promise(resolve => setTimeout(resolve, 100));

        // Scan starten
        const result = await BarcodeScanner.startScan({ targetedFormats: ['PDF_417', 'QR_CODE', 'AZTEC'] });

        // Sofort aufräumen
        cleanupScannerUI();

        if (result.hasContent) {
            const parsedData = parseIataBarcode(result.content);
            
            if (parsedData) {
                document.getElementById('departure').value = parsedData.departure;
                document.getElementById('arrival').value = parsedData.arrival;
                document.getElementById('flightNumber').value = parsedData.flightNumber;
                document.getElementById('airline').value = parsedData.airlineCode;
                
                if (parsedData.flightDate) document.getElementById('flightDate').value = parsedData.flightDate;
                if (parsedData.flightClass) document.getElementById('flightClass').value = parsedData.flightClass;
                
                if (typeof openAddFlightModal === 'function') openAddFlightModal();
                updateFlightDetails();

                showMessage(getTranslation("toast.successTitle") || "Erfolg", getTranslation("scanner.success") || "Bordkarte erfolgreich ausgelesen!", "success");
                document.getElementById("departure").scrollIntoView({ behavior: "smooth", block: "center" });
            } else {
                showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("scanner.invalidCode") || "Code ist keine gültige IATA-Bordkarte.", "error");
            }
        }
    } catch (err) {
        cleanupScannerUI();
        console.error("Scanner Error:", err);
        showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("scanner.generalError") || "Scanner-Fehler.", "error");
    }
};

window.stopScanner = async function() {
    try {
        const { BarcodeScanner } = Capacitor.Plugins;
        await BarcodeScanner.stopScan(); 
    } catch (e) {
        console.error("Fehler beim Stoppen:", e);
    } finally {
        cleanupScannerUI();
    }
};

function cleanupScannerUI() {
    // Native Kamera stoppen / Hintergrund wieder füllen
    if (typeof Capacitor !== 'undefined' && Capacitor.Plugins.BarcodeScanner) {
        Capacitor.Plugins.BarcodeScanner.showBackground();
    }

    // App-Container und Hintergrund wieder herstellen
    document.documentElement.style.background = "";
    document.body.style.background = "";
    document.getElementById("app-container").style.display = "";

    // Das dynamische Overlay restlos löschen
    const scannerUI = document.getElementById('dynamic-scanner-ui');
    if (scannerUI) {
        scannerUI.remove();
    }
}

window.dismissImportPromo = function(event) {
    if (event) event.stopPropagation(); // Verhindert, dass der Klick den Import auslöst
    
    const container = document.getElementById('import-promo-container');
    if (container) {
        container.style.display = 'none'; // Kasten sofort verstecken
    }
    
    // Im lokalen Speicher des Geräts hinterlegen, dass der User das nicht mehr sehen will
    localStorage.setItem('hideImportPromo', 'true');
};

// ==========================================
// TAGEBUCH / DIGITAL BOARDING PASS
// ==========================================

// --- NEU: Globale Variablen für die Swipe-Logik ---
window.currentSwipeIndex = -1;
window.currentSwipeFlights = [];

// --- 🚀 NEU: Animations-Helfer für das Swipen ---
window.switchFlightCard = function(flightId, direction) {
    const modalContent = document.getElementById('fd-modal-content');
    if (!modalContent) return;

    // 1. Sanftes Rausgleiten (in Wisch-Richtung)
    modalContent.style.transition = 'transform 0.2s ease-in, opacity 0.2s ease-in';
    modalContent.style.opacity = '0';
    modalContent.style.transform = direction === 'left' ? 'translateX(-50px) scale(0.98)' : 'translateX(50px) scale(0.98)';

    setTimeout(() => {
        // 2. Daten aktualisieren und SCOPE weitergeben!
        viewFlightDetails(flightId, true, window.currentSwipeFlights); 

        // 3. Karte auf die andere Seite teleportieren (unsichtbar)
        modalContent.style.transition = 'none';
        modalContent.style.transform = direction === 'left' ? 'translateX(50px) scale(0.98)' : 'translateX(-50px) scale(0.98)';

        // 4. Sanftes Reingleiten
        setTimeout(() => {
            modalContent.style.transition = 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s ease-out';
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateX(0) scale(1)';
            
            // 5. Aufräumen, damit Schließen & Öffnen danach normal funktionieren
            setTimeout(() => {
                modalContent.style.transition = '';
                modalContent.style.transform = '';
                modalContent.style.opacity = '';
            }, 300);
        }, 20); // Kurzer Moment, damit der Browser die Start-Position rendert
    }, 200); // Entspricht der 0.2s Raus-Animation
};

// 🚀 ANPASSUNG: Wir akzeptieren jetzt einen 3. Parameter "customScope"
window.viewFlightDetails = async function(id, isSwitching = false, customScope = null) {
    let allFlights = [];
    
    // 1. Datenquelle wählen ('single' = Einzelner Rekordflug OHNE Swipen, Array = Trip/Logbuch-Scope, null = Alle Flüge)
    if (customScope === 'single') {
        const sourceFlights = (typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined')
            ? [...flights]
            : await getFlights();
        const numbered = resequenceAndAssignNumbers(sourceFlights);
        const singleHit = numbered.find(f => f.id == id || f.flight_id == id || f.flightLogNumber == id);
        allFlights = singleHit ? [singleHit] : [];
    } else if (Array.isArray(customScope)) {
        allFlights = customScope;
        allFlights.sort((a, b) => a.flightLogNumber - b.flightLogNumber);
    } else {
        if (typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined') {
            allFlights = [...flights]; 
        } else {
            allFlights = await getFlights(); 
        }
        allFlights = resequenceAndAssignNumbers(allFlights);
        allFlights.sort((a, b) => a.flightLogNumber - b.flightLogNumber);
    }

    // 2. Aktuellen Flug finden
    const currentIndex = allFlights.findIndex(f => f.id == id || f.flight_id == id || f.flightLogNumber == id); 
    const flight = allFlights[currentIndex]; 
    if (!flight) return;

    window.currentSwipeIndex = currentIndex;
    window.currentSwipeFlights = allFlights;

    // Mobilen "Wischen zum Blättern"-Hinweis ausblenden, wenn es nur 1 Flug ist!
    const swipeHintEl = document.querySelector('#flight-details-modal [data-i18n="swipeToScroll"]');
    if (swipeHintEl) {
        swipeHintEl.style.display = allFlights.length <= 1 ? 'none' : '';
    }

    // 3. Textdaten einfügen
    document.getElementById('fd-date').textContent = new Date(flight.date).toLocaleDateString(undefined, { weekday: 'short', year: 'numeric', month: 'long', day: 'numeric' });
    document.getElementById('fd-log-number').textContent = `#${flight.flightLogNumber}`; // 🎫 Flugnummer setzen
    
    document.getElementById('fd-dep').textContent = flight.departure;
    document.getElementById('fd-arr').textContent = flight.arrival;

    // =========================================================
    // 🚀 NEU: Die vollen Flughafennamen in die Karte einfügen
    // =========================================================
    const depName = flight.depName || ((typeof window.airportData !== 'undefined' && window.airportData[flight.departure]) ? window.airportData[flight.departure].name : flight.departure);
    const arrName = flight.arrName || ((typeof window.airportData !== 'undefined' && window.airportData[flight.arrival]) ? window.airportData[flight.arrival].name : flight.arrival);
    
    const depNameEl = document.getElementById('fd-dep-name');
    const arrNameEl = document.getElementById('fd-arr-name');
    if(depNameEl) depNameEl.textContent = depName;
    if(arrNameEl) arrNameEl.textContent = arrName;
    // =========================================================

    document.getElementById('fd-airline').textContent = flight.airline || "Unbekannte Airline";
    document.getElementById('fd-flight-number').textContent = flight.flightNumber || "";
    document.getElementById('fd-class').textContent = flight.class || "Economy";
    document.getElementById('fd-aircraft').textContent = flight.aircraftType || "Unbekannt";
    document.getElementById('fd-reg').textContent = flight.registration || "-";
    document.getElementById('fd-distance').textContent = flight.distance ? `${flight.distance.toLocaleString()} km` : "-";
    const hUnit = typeof getTranslation === 'function' ? getTranslation("units.hoursShort") || "Std." : "Std.";
    const mUnit = typeof getTranslation === 'function' ? getTranslation("units.minutesShort") || "Min." : "Min.";
    let displayTime = "";

    // PRIO 1: Echte FlightAware-Dauer in Minuten (100% zeitzonensicher!)
    if (flight.fa_duration_minutes && flight.fa_duration_minutes > 0) {
        const hours = Math.floor(flight.fa_duration_minutes / 60);
        const mins = flight.fa_duration_minutes % 60;
        displayTime = `${hours} ${hUnit} ${mins} ${mUnit}`;
    } 
    // PRIO 2: Gespeicherter Text (z.B. aus alten CSV-Flügen oder manueller Schätzung)
    else if (flight.time) {
        displayTime = flight.time
            .replace("Std.", hUnit)
            .replace("Min.", mUnit);
    } 
    // PRIO 3: Fallback auf Timestamp-Differenz
    else if (flight.arr_time_ts && flight.dep_time_ts && flight.arr_time_ts > flight.dep_time_ts) {
        const diffMinutes = Math.floor((flight.arr_time_ts - flight.dep_time_ts) / 60);
        const hours = Math.floor(diffMinutes / 60);
        const mins = diffMinutes % 60;
        displayTime = `${hours} ${hUnit} ${mins} ${mUnit}`;
    }

    document.getElementById('fd-duration').textContent = displayTime || "-";
    document.getElementById('fd-co2').textContent = flight.co2_kg ? `${flight.co2_kg.toLocaleString()} kg` : "-";

    // =========================================================
    // 🌱 CO2 KOMPENSATION: Button & Badge Logik
    // =========================================================
    let co2ActionContainer = document.getElementById('fd-co2-action-container');
    
    // Falls der Container noch nicht da ist, erstellen wir ihn unter den Stats
    if (!co2ActionContainer) {
        co2ActionContainer = document.createElement('div');
        co2ActionContainer.id = 'fd-co2-action-container';
        co2ActionContainer.className = 'w-full mb-8 px-2';
        
        const statsGrid = document.getElementById('fd-co2').closest('.flex.justify-between');
        if (statsGrid && statsGrid.parentNode) {
            statsGrid.parentNode.insertBefore(co2ActionContainer, statsGrid.nextSibling);
        }
    }

    const co2El = document.getElementById('fd-co2');

    // Prüfen, ob der Flug bereits kompensiert wurde
    if (flight.co2_compensated) {
        const titleText = getTranslation("co2.neutral") || "Klimaneutral";
        const descText = (getTranslation("co2.compensated") || "{kg} kg CO₂ wurden kompensiert.").replace("{kg}", (flight.co2_kg || 0).toLocaleString("de-DE"));
        
        let certHtml = "";
        if (flight.co2_certificate_url) {
            const certText = getTranslation("co2.viewCertificate") || "Zertifikat ansehen";
            // 🚀 BUGHUNT FIX: Statischen Link durch Aufruf unserer Upgrade-Funktion ersetzt!
            certHtml = `
                <button onclick="openCertificate('${flight.id || flight.flight_id}', '${flight.co2_certificate_url}')" class="mt-2 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-emerald-600/70 hover:text-emerald-500 transition-colors cursor-pointer">
                    <span class="material-symbols-outlined text-[14px]">verified</span> ${certText}
                </button>
            `;
        }

        co2ActionContainer.innerHTML = `
            <div class="mt-2 bg-emerald-500/10 border border-emerald-500/20 p-4 rounded-2xl flex items-center gap-4">
                <div class="w-12 h-12 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-500 text-2xl shadow-inner shrink-0">🌱</div>
                <div class="flex-1">
                    <p class="text-sm font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-widest">${titleText}</p>
                    <p class="text-xs font-bold text-emerald-600/70 dark:text-emerald-400/80 mt-0.5">${descText}</p>
                    ${certHtml}
                </div>
            </div>
        `;
        if (co2El) co2El.className = "font-display font-black text-xl text-emerald-500";
        
    } else {
        // 🚀 HIER IST DER FEHLENDE BUTTON!
        let price = (flight.co2_kg || 0) * 0.03;
        if (price < 1.00) price = 1.00;
        const priceStr = price.toFixed(2).replace('.', ',');
        const btnText = (getTranslation("co2.compensateBtn") || "CO₂ ausgleichen (ca. {price})").replace("{price}", priceStr + " €");

        co2ActionContainer.innerHTML = `
            <div class="text-center w-full">
                <button onclick="startCo2Checkout('${flight.id || flight.flight_id}', ${flight.co2_kg})" class="w-full mt-2 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white font-bold py-4 px-4 rounded-2xl shadow-lg transition-transform transform hover:-translate-y-0.5 flex justify-center items-center gap-2 border border-emerald-400/50">
                    🌱 <span>${btnText}</span>
                </button>
                <div class="mt-3 px-2 space-y-1.5 text-left">
                    <p class="text-[10px] text-on-surface/60 dark:text-slate-400 font-medium leading-tight flex items-start gap-1.5">
                        <span class="material-symbols-outlined text-[12px] text-emerald-500/70 shrink-0">verified</span>
                        <span>${getTranslation("co2.paymentTransparency") || "Kompensation durch zertifizierte Klimaschutzprojekte (Gold Standard)."}</span>
                    </p>
                    <p class="text-[10px] text-on-surface/40 dark:text-slate-500 leading-tight flex items-start gap-1.5">
                        <span class="material-symbols-outlined text-[12px] shrink-0">info</span>
                        <span>${getTranslation("co2.calculationInfo") || "Inklusive RFI-Faktor 1.9 für Klimaeffekte in großen Flughöhen. Exakter als Standardrechner."}</span>
                    </p>
                </div>
            </div>
        `;
        if (co2El) co2El.className = "font-display font-black text-xl text-orange-500";
    }
    // =========================================================

    // 4. Airline Logo & Notizen
    const logoEl = document.getElementById('fd-airline-logo');
    if (flight.airline_logo) { logoEl.src = flight.airline_logo; logoEl.classList.remove('hidden'); } 
    else { logoEl.classList.add('hidden'); }

    const notesContainer = document.getElementById('fd-notes-container');
    if (flight.notes && flight.notes.trim() !== "") {
        document.getElementById('fd-notes').textContent = flight.notes;
        notesContainer.classList.remove('hidden');
    } else { notesContainer.classList.add('hidden'); }

    // 5. Hero Image (Planespotters)
    const heroImg = document.getElementById('fd-hero-img');
    const creditContainer = document.getElementById('fd-planespotters-credit');
    if (flight.planespotters_url) {
        heroImg.src = flight.planespotters_url;
        document.getElementById('fd-photographer').textContent = flight.planespotters_photographer || "Unbekannt";
        creditContainer.classList.remove('hidden');
    } else {
        heroImg.src = "https://images.unsplash.com/photo-1436491865332-7a61a109cc05?q=80&w=1000&auto=format&fit=crop"; 
        creditContainer.classList.add('hidden');
    }

    // 6. EIGENE Fotos (Die kleine Galerie unten)
    const userPhotosContainer = document.getElementById('fd-user-photos-container');
    const userPhotosDiv = document.getElementById('fd-user-photos');
    userPhotosDiv.innerHTML = ""; 
    
    if (flight.photo_url && flight.photo_url.length > 0) {
        flight.photo_url.forEach(url => {
            const img = document.createElement('img');
            img.src = url;
            if (url.includes('supabase.co')) img.crossOrigin = "anonymous"; 
            img.onclick = () => window.open(url, '_blank'); 
            img.className = "h-24 w-24 sm:h-28 sm:w-28 object-cover rounded-xl shadow-sm border border-gray-200 dark:border-gray-700 shrink-0 cursor-pointer hover:opacity-80 transition";
            userPhotosDiv.appendChild(img);
        });
        userPhotosContainer.classList.remove('hidden');
    } else {
        userPhotosContainer.classList.add('hidden');
    }

    // =========================================================
    // 🗄️ SCHRITT 2.5: ARCHIV-DATEN (GATES & ZEITEN) EINBLENDEN
    // =========================================================
    let historicalDataContainer = document.getElementById('fd-historical-data-container');
    if (!historicalDataContainer) {
        historicalDataContainer = document.createElement('div');
        historicalDataContainer.id = 'fd-historical-data-container';
        const notesContainer = document.getElementById('fd-notes-container');
        if (notesContainer && notesContainer.parentNode) {
            notesContainer.parentNode.insertBefore(historicalDataContainer, notesContainer);
        }
    }

    if (flight.dep_time_ts || flight.dep_gate || flight.arr_gate || flight.dep_actual_ts || flight.dep_estimated_ts) {
        const formatTs = (ts) => {
            if (!ts) return "--:--";
            const d = new Date(ts * 1000);
            return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
        };

        // 🚀 BUGHUNT FIX: Intelligente Zeit-Kaskade! (Actual -> Estimated -> Scheduled)
        const finalDepTs = flight.dep_actual_ts || flight.dep_estimated_ts || flight.dep_time_ts;
        const finalArrTs = flight.arr_actual_ts || flight.arr_estimated_ts || flight.arr_time_ts;

        const depTime = formatTs(finalDepTs);
        const arrTime = formatTs(finalArrTs);

        // Visuelles Feedback: Grün = Tatsächlich, Orange = Abweichend, Standard = Geplant
        const depColor = flight.dep_actual_ts ? "text-emerald-500 dark:text-emerald-400" : (flight.dep_estimated_ts && flight.dep_estimated_ts !== flight.dep_time_ts ? "text-orange-500 dark:text-orange-400" : "text-on-surface dark:text-slate-200");
        const arrColor = flight.arr_actual_ts ? "text-emerald-500 dark:text-emerald-400" : (flight.arr_estimated_ts && flight.arr_estimated_ts !== flight.arr_time_ts ? "text-orange-500 dark:text-orange-400" : "text-on-surface dark:text-slate-200");

        const depGate = flight.dep_gate ? `Gate ${flight.dep_gate}` : "-";
        const arrGate = flight.arr_gate ? `Gate ${flight.arr_gate}` : "-";
        const depTerm = flight.dep_terminal ? `T${flight.dep_terminal}` : "-";
        const arrTerm = flight.arr_terminal ? `T${flight.arr_terminal}` : "-";

        historicalDataContainer.innerHTML = `
            <div class="bg-surface-container-low dark:bg-slate-900/50 p-4 rounded-xl border border-outline-variant/10 dark:border-slate-700/50 mb-6">
                <h4 class="text-xs font-bold text-on-surface/50 dark:text-slate-500 uppercase tracking-wider mb-3">${getTranslation("historical.title") || "Flug-Details (Archiv)"}</h4>
                <div class="grid grid-cols-2 gap-4">
                    <div>
                        <p class="text-[10px] text-on-surface/40 dark:text-slate-500 uppercase">${getTranslation("historical.departure") || "Abflug"} (${flight.departure})</p>
                        <p class="text-sm font-bold ${depColor}">🕒 ${depTime}</p>
                        <p class="text-xs text-on-surface/70 dark:text-slate-400">🚪 ${depTerm} | ${depGate}</p>
                    </div>
                    <div>
                        <p class="text-[10px] text-on-surface/40 dark:text-slate-500 uppercase">${getTranslation("historical.arrival") || "Ankunft"} (${flight.arrival})</p>
                        <p class="text-sm font-bold ${arrColor}">🕒 ${arrTime}</p>
                        <p class="text-xs text-on-surface/70 dark:text-slate-400">🚪 ${arrTerm} | ${arrGate}</p>
                    </div>
                </div>
            </div>
        `;
        historicalDataContainer.style.display = '';
    } else {
        historicalDataContainer.innerHTML = '';
        historicalDataContainer.style.display = 'none';
    }
    
    // =========================================================
    // 🌤️ SCHRITT 3: WETTER IN DER FLUGKARTE (MODAL) ANZEIGEN
    // =========================================================
    let weatherContainer = document.getElementById('fd-weather-container');
    if (!weatherContainer) {
        weatherContainer = document.createElement('div');
        weatherContainer.id = 'fd-weather-container';
        // Wir hängen das Wetter punktgenau ÜBER den Notizen ein
        const notesContainer = document.getElementById('fd-notes-container');
        if (notesContainer && notesContainer.parentNode) {
            notesContainer.parentNode.insertBefore(weatherContainer, notesContainer);
        }
    }
    
    // Nur rendern, wenn mindestens ein Wetter-Datensatz in der DB liegt
    if (flight.weather_dep || flight.weather_arr) {
        const depTitle = (typeof getTranslation === 'function' ? getTranslation("weather.departure") : null) || "Abflug";
        const arrTitle = (typeof getTranslation === 'function' ? getTranslation("weather.arrival") : null) || "Ankunft";
        
        // Wir recyceln unsere exzellente Zeichen-Funktion aus der helpers.js!
        const depHtml = flight.weather_dep ? window.buildWeatherWidgetHtml(flight.weather_dep, depTitle) : "";
        const arrHtml = flight.weather_arr ? window.buildWeatherWidgetHtml(flight.weather_arr, arrTitle) : "";
        
        // Responsive Grid: Am PC nebeneinander, am Handy untereinander
        weatherContainer.className = 'w-full grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6';
        weatherContainer.innerHTML = (depHtml || "") + (arrHtml || "");
        weatherContainer.style.display = ''; // Sichtbar machen
    } else {
        const todayStr = new Date().toISOString().split('T')[0];
        if (flight.date < todayStr) {
             // 🚀 BUGHUNT FIX: Erklärung für fehlendes historisches Wetter anzeigen
             weatherContainer.className = 'w-full mb-6';
             weatherContainer.innerHTML = `
                <div class="bg-surface-container-low dark:bg-slate-900/30 p-3 rounded-xl border border-outline-variant/5 dark:border-slate-700/30 text-center">
                    <p class="text-xs text-on-surface/50 dark:text-slate-500">${getTranslation("historical.noWeather") || "🌦️ Historische Wetterdaten sind für alte Flüge nicht verfügbar."}</p>
                </div>
             `;
             weatherContainer.style.display = '';
        } else {
             weatherContainer.innerHTML = '';
             weatherContainer.style.display = 'none';
        }
    }
    // =========================================================

    // 7. Button Logik (Bearbeiten, Löschen & KARTE)
    const editBtn = document.getElementById('fd-edit-btn');
    const deleteBtn = document.getElementById('fd-delete-btn');
    const mapBtn = document.getElementById('fd-map-btn'); // 🚀 NEU

    if (typeof isDemoMode !== 'undefined' && isDemoMode) {
        if (editBtn) editBtn.style.display = 'none';
        if (deleteBtn) deleteBtn.style.display = 'none';
        if (mapBtn) mapBtn.style.display = 'none'; // Im Demo-Modus verstecken
    } else {
        if (editBtn) {
            editBtn.style.display = ''; 
            editBtn.onclick = () => {
                closeFlightDetails();
                if (typeof editFlight === 'function') editFlight(flight.id || flight.flight_id);
            };
        }
        if (deleteBtn) {
            deleteBtn.style.display = ''; 
            deleteBtn.onclick = () => {
                closeFlightDetails(); 
                if (typeof deleteFlight === 'function') deleteFlight(flight.id || flight.flight_id); 
            };
        }
        // 🚀 NEU: Klick-Logik für den Karten-Button!
        if (mapBtn) {
            mapBtn.style.display = '';
            mapBtn.onclick = () => {
                if (typeof focusFlightOnMap === 'function') focusFlightOnMap(flight.id || flight.flight_id);
            };
        }
    }

    // --- 8. NEU: NAVIGATION BUTTONS (PC) ---
    const prevBtn = document.getElementById('fd-prev-btn');
    const nextBtn = document.getElementById('fd-next-btn');
    
    const isNativeApp = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

    if (isNativeApp) {
        if (prevBtn) prevBtn.style.display = 'none';
        if (nextBtn) nextBtn.style.display = 'none';
    } else {
        if (prevBtn) {
            if (currentIndex > 0) {
                prevBtn.style.display = 'flex';
                // 🚀 NEU: Nutzt die flüssige Switch-Animation nach RECHTS
                prevBtn.onclick = () => switchFlightCard(allFlights[currentIndex - 1].id || allFlights[currentIndex - 1].flight_id, 'right');
            } else { prevBtn.style.display = 'none'; }
        }
        if (nextBtn) {
            if (currentIndex < allFlights.length - 1) {
                nextBtn.style.display = 'flex';
                // 🚀 NEU: Nutzt die flüssige Switch-Animation nach LINKS
                nextBtn.onclick = () => switchFlightCard(allFlights[currentIndex + 1].id || allFlights[currentIndex + 1].flight_id, 'left');
            } else { nextBtn.style.display = 'none'; }
        }
    }

    // --- 9. NEU: Wischgesten (SWIPE) für Handys anbinden ---
    const modalContent = document.getElementById('fd-modal-content');
    if (modalContent && !modalContent.dataset.swipeBound) {
        let touchstartX = 0;
        let touchstartY = 0;

        modalContent.addEventListener('touchstart', e => {
            touchstartX = e.changedTouches[0].screenX;
            touchstartY = e.changedTouches[0].screenY;
        }, {passive: true});

        modalContent.addEventListener('touchend', e => {
            const touchendX = e.changedTouches[0].screenX;
            const touchendY = e.changedTouches[0].screenY;
            
            const deltaX = touchendX - touchstartX;
            const deltaY = touchendY - touchstartY;

            if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 40) {
                if (deltaX < 0) {
                    // Nach links wischen -> Neuerer Flug
                    if (window.currentSwipeIndex < window.currentSwipeFlights.length - 1) {
                        const nextF = window.currentSwipeFlights[window.currentSwipeIndex + 1];
                        // 🚀 NEU: Nutzt die Switch-Animation
                        switchFlightCard(nextF.id || nextF.flight_id, 'left');
                    }
                } else {
                    // Nach rechts wischen -> Älterer Flug
                    if (window.currentSwipeIndex > 0) {
                        const prevF = window.currentSwipeFlights[window.currentSwipeIndex - 1];
                        // 🚀 NEU: Nutzt die Switch-Animation
                        switchFlightCard(prevF.id || prevF.flight_id, 'right');
                    }
                }
            }
        }, {passive: true});
        
        modalContent.dataset.swipeBound = 'true';
    }

    // Modal geschmeidig einblenden
    const modal = document.getElementById('flight-details-modal');
    modal.style.zIndex = '210'; // <-- 🚀 NEU: Legt die Flug-Karte sicher ÜBER die Reise-Karte!
    modal.classList.remove('hidden');
    
    if (!isSwitching) {
        setTimeout(() => {
            modal.classList.remove('opacity-0');
            modalContent.classList.remove('scale-95');
        }, 10);
    }
};

// --- NEU: Funktion zum Schließen der Flug-Karte (inkl. weicher Animation) ---
window.closeFlightDetails = function() {
    const modal = document.getElementById('flight-details-modal');
    const modalContent = document.getElementById('fd-modal-content');
    
    if (modal) {
        // 1. Animation rückwärts abspielen (weich ausblenden)
        modal.classList.add('opacity-0');
        if (modalContent) {
            modalContent.classList.add('scale-95');
        }
        
        // 2. Nach der Animation (z.B. 200ms) das Element komplett verstecken
        setTimeout(() => {
            modal.classList.add('hidden');
        }, 200);
    }
};

// =================================================================
// TRIP KARTEN LOGIK (Swipe & View)
// =================================================================

window.currentSwipeTripIndex = -1;
window.currentSwipeTrips = [];

// Animations-Helfer
window.switchTripCard = function(tripId, direction) {
    const modalContent = document.getElementById('td-modal-content');
    if (!modalContent) return;

    modalContent.style.transition = 'transform 0.2s ease-in, opacity 0.2s ease-in';
    modalContent.style.opacity = '0';
    modalContent.style.transform = direction === 'left' ? 'translateX(-50px) scale(0.98)' : 'translateX(50px) scale(0.98)';

    setTimeout(() => {
        viewTripDetails(tripId, true); 

        modalContent.style.transition = 'none';
        modalContent.style.transform = direction === 'left' ? 'translateX(50px) scale(0.98)' : 'translateX(-50px) scale(0.98)';

        setTimeout(() => {
            modalContent.style.transition = 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s ease-out';
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateX(0) scale(1)';
            
            setTimeout(() => {
                modalContent.style.transition = '';
                modalContent.style.transform = '';
                modalContent.style.opacity = '';
            }, 300);
        }, 20); 
    }, 200); 
};

// Schließen-Helfer
window.closeTripDetails = function() {
    const modal = document.getElementById('trip-details-modal');
    const modalContent = document.getElementById('td-modal-content');
    
    if (modal) {
        modal.classList.add('opacity-0');
        if (modalContent) modalContent.classList.add('scale-95');
        setTimeout(() => modal.classList.add('hidden'), 200);
    }
};

// Hauptfunktion zum Öffnen der Reise
window.viewTripDetails = async function(tripId, isSwitching = false) {
    // 1. Alle Reisen abrufen (Supabase)
    const { data: trips, error } = await supabaseClient.from('trips').select('*').order('created_at', { ascending: false });
    if (error || !trips) return;
    
    // 2. Alle Flüge abrufen und chronologisch nummerieren (wichtig für die Flug-Nummern!)
    let allFlights = typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined' ? [...flights] : await getFlights();
    allFlights = resequenceAndAssignNumbers(allFlights); // <-- NEU
    
    // 3. Den aktuellen Trip finden
    const currentIndex = trips.findIndex(t => t.id == tripId);
    const trip = trips[currentIndex];
    if (!trip) return;

    window.currentSwipeTripIndex = currentIndex;
    window.currentSwipeTrips = trips;

    // 4. Die Flüge für DIESEN Trip herausfiltern und sortieren (chronologisch)
    const tripFlights = allFlights.filter(f => f.trip_id == trip.id);
    tripFlights.sort((a, b) => new Date(a.date) - new Date(b.date));
    window.currentTripFlights = tripFlights; // <-- NEU: Scope für Swipen speichern

    // 5. Statistiken der Reise berechnen
    let totalDist = 0;
    let totalCO2 = 0;
    tripFlights.forEach(f => {
        totalDist += (f.distance || 0);
        totalCO2 += (f.co2_kg || 0);
    });

    let dateRange = "Keine Flüge";
    if (tripFlights.length > 0) {
        const first = new Date(tripFlights[0].date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
        const last = new Date(tripFlights[tripFlights.length - 1].date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
        dateRange = tripFlights.length === 1 ? first : `${first} – ${last}`;
    }

    // 6. Werte ins HTML eintragen
    document.getElementById('td-name').textContent = trip.name;
    document.getElementById('td-date-range').textContent = dateRange;
    document.getElementById('td-flight-count').textContent = tripFlights.length;
    document.getElementById('td-distance').textContent = `${totalDist.toLocaleString("de-DE")} km`;
    document.getElementById('td-co2').textContent = `${totalCO2.toLocaleString("de-DE")} kg`;

    // 7. Die kleine Flugliste generieren
    const listContainer = document.getElementById('td-flight-list');
    listContainer.innerHTML = '';

    if (tripFlights.length === 0) {
        listContainer.innerHTML = `<p class="text-sm text-gray-500 italic">Noch keine Flüge hinzugefügt.</p>`;
    } else {
        tripFlights.forEach((f, idx) => {
            const isLast = idx === tripFlights.length - 1;
            const el = document.createElement('div');
            el.className = `relative pb-4 ${isLast ? '' : ''}`; // Für den Timeline-Look
            
            // Kleiner Kreis links auf der Border-Linie
            el.innerHTML = `
                <div class="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-indigo-400 border-2 border-white dark:border-gray-800"></div>
                <div class="flex justify-between items-center group cursor-pointer" onclick="viewFlightDetails('${f.id || f.flight_id}', false, window.currentTripFlights)">
                    <div>
                        <p class="text-sm font-bold text-gray-800 dark:text-gray-200 group-hover:text-indigo-600 transition">
                            ${f.departure} ➔ ${f.arrival}
                        </p>
                        <p class="text-xs text-gray-500">${f.date} • ${f.airline || 'Unbekannt'}</p>
                    </div>
                    <div class="bg-gray-100 dark:bg-gray-700 p-1.5 rounded text-gray-400 group-hover:bg-indigo-100 group-hover:text-indigo-600 transition">
                        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>
                    </div>
                </div>
            `;
            listContainer.appendChild(el);
        });
    }

    // 8. Pfeil-Logik (PC) & Swipe-Logik (Handy) - Exakt wie bei den Flügen
    const prevBtn = document.getElementById('td-prev-btn');
    const nextBtn = document.getElementById('td-next-btn');
    const isNativeApp = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

    if (isNativeApp) {
        if (prevBtn) prevBtn.style.display = 'none';
        if (nextBtn) nextBtn.style.display = 'none';
    } else {
        if (prevBtn) {
            if (currentIndex > 0) {
                prevBtn.style.display = 'flex';
                prevBtn.onclick = () => switchTripCard(trips[currentIndex - 1].id, 'right');
            } else { prevBtn.style.display = 'none'; }
        }
        if (nextBtn) {
            if (currentIndex < trips.length - 1) {
                nextBtn.style.display = 'flex';
                nextBtn.onclick = () => switchTripCard(trips[currentIndex + 1].id, 'left');
            } else { nextBtn.style.display = 'none'; }
        }
    }

    // Touch-Event für Swipe anhängen
    const modalContent = document.getElementById('td-modal-content');
    if (modalContent && !modalContent.dataset.swipeBound) {
        let touchstartX = 0;
        let touchstartY = 0;

        modalContent.addEventListener('touchstart', e => {
            touchstartX = e.changedTouches[0].screenX;
            touchstartY = e.changedTouches[0].screenY;
        }, {passive: true});

        modalContent.addEventListener('touchend', e => {
            const touchendX = e.changedTouches[0].screenX;
            const touchendY = e.changedTouches[0].screenY;
            const deltaX = touchendX - touchstartX;
            const deltaY = touchendY - touchstartY;

            if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 40) {
                if (deltaX < 0) {
                    if (window.currentSwipeTripIndex < window.currentSwipeTrips.length - 1) {
                        switchTripCard(window.currentSwipeTrips[window.currentSwipeTripIndex + 1].id, 'left');
                    }
                } else {
                    if (window.currentSwipeTripIndex > 0) {
                        switchTripCard(window.currentSwipeTrips[window.currentSwipeTripIndex - 1].id, 'right');
                    }
                }
            }
        }, {passive: true});
        modalContent.dataset.swipeBound = 'true';
    }

    // 9. Karte anzeigen
    const modal = document.getElementById('trip-details-modal');
    modal.style.zIndex = '200'; // 🚀 BUGHUNT FIX
    modal.classList.remove('hidden');
    if (!isSwitching) {
        setTimeout(() => {
            modal.classList.remove('opacity-0');
            modalContent.classList.remove('scale-95');
        }, 10);
    }
};

// =================================================================
// LOGBOOK KARTEN LOGIK
// =================================================================

window.closeLogbookDetails = function() {
    const modal = document.getElementById('logbook-details-modal');
    const modalContent = document.getElementById('ld-modal-content');
    
    if (modal) {
        modal.classList.add('opacity-0');
        if (modalContent) modalContent.classList.add('scale-95');
        setTimeout(() => modal.classList.add('hidden'), 200);
    }
};

window.viewLogbookDetails = async function(type, key) {
    // 1. Alle Flüge holen und nummerieren (für den "Scope")
    let allFlights = typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined' ? [...flights] : await getFlights();
    allFlights = resequenceAndAssignNumbers(allFlights);

    let filteredFlights = [];
    let title = key;
    let subtitle = "";
    let icon = "✈️";
    let logoUrl = null;
    let heroImgUrl = null; // 📸 NEU: Variable für das Hintergrundbild

    // 2. Flüge nach der angeklickten Kategorie filtern
    if (type === 'airline') {
        filteredFlights = allFlights.filter(f => f.airline === key);
        subtitle = getTranslation("logbookStats.subtitleAirline") || "Airline";
        icon = "🏢";
        // Wir schnappen uns das Logo vom ersten Flug, der eins hat!
        const flightWithLogo = filteredFlights.find(f => f.airline_logo);
        if (flightWithLogo) logoUrl = flightWithLogo.airline_logo;
        
    } else if (type === 'aircraft') {
        filteredFlights = allFlights.filter(f => f.aircraftType === key);
        subtitle = getTranslation("logbookStats.subtitleAircraft") || "Flugzeugtyp";
        icon = "🛫";
        
        // 📸 NEU: Bild-Suche auch für den gesamten Flugzeugtyp
        const flightWithPhoto = filteredFlights.find(f => f.planespotters_url);
        if (flightWithPhoto) heroImgUrl = flightWithPhoto.planespotters_url;
        
    } else if (type === 'airport') {
        filteredFlights = allFlights.filter(f => f.departure === key || f.arrival === key);
        subtitle = getTranslation("logbookStats.subtitleAirport") || "Flughafen";
        icon = "📍";
        if (typeof airportData !== 'undefined' && airportData[key]) {
            title = `${airportData[key].name} (${key})`;
        }
        
    } else if (type === 'registration') {
        filteredFlights = allFlights.filter(f => f.registration === key);
        subtitle = getTranslation("logbookStats.subtitleRegistration") || "Registrierung";
        icon = "🏷️";
        
        // 📸 NEU: Bild für diese exakte Registrierung suchen
        const flightWithPhoto = filteredFlights.find(f => f.planespotters_url);
        if (flightWithPhoto) {
            heroImgUrl = flightWithPhoto.planespotters_url;
        } else {
            // Fallback: Deine eigenen hochgeladenen Fotos nutzen
            const flightWithOwnPhoto = filteredFlights.find(f => f.photo_url && f.photo_url.length > 0);
            if (flightWithOwnPhoto) heroImgUrl = flightWithOwnPhoto.photo_url[0];
        }
    } else if (type === 'country') {
        filteredFlights = allFlights.filter(f => {
            const depC = typeof window.getAirportCountryCode === 'function' ? window.getAirportCountryCode(f.departure) : null;
            const arrC = typeof window.getAirportCountryCode === 'function' ? window.getAirportCountryCode(f.arrival) : null;
            if (key === (getTranslation("logbook.unknown") || "Unbekannt")) return !depC && !arrC;
            return depC === key || arrC === key;
        });
        const isKnownCountry = key && key.length === 2 && key !== "XX";
        const cName = isKnownCountry && typeof window.getCountryName === 'function' ? window.getCountryName(key) : key;
        title = cName; // Kein doppeltes "DE" mehr vor dem Ländernamen!
        subtitle = getTranslation("passport.countrySubtitle") || "Besuchtes Land";
        icon = "🌍";

        if (isKnownCountry) {
            // 1. Echte Flagge im weißen Badge über dem Titel anzeigen
            logoUrl = `https://flagcdn.com/w160/${key.toLowerCase()}.png`;
            // 2. Wahrzeichen-Hintergrundbild für dieses Land laden
            if (typeof window.getCountryLandmarkImage === 'function') {
                heroImgUrl = await window.getCountryLandmarkImage(key);
            }
        }
    }

    if (filteredFlights.length === 0) return;

    // Sortierung: Neuester Flug oben
    filteredFlights.sort((a, b) => new Date(b.date) - new Date(a.date));
    window.currentLogbookFlights = filteredFlights;

    // 3. Header-Texte & Icons setzen
    const titleEl = document.getElementById('ld-title');
    titleEl.textContent = title;
    titleEl.style.pointerEvents = 'none'; // 🚀 BUGHUNT FIX: Auch der lange Flughafen-Name darf keine Klicks blockieren!
    
    const subtitleEl = document.getElementById('ld-subtitle');
    subtitleEl.style.pointerEvents = 'none'; // Untertitel bleibt ebenfalls durchlässig
    
    // 🚀 SICHERHEITS-FIX: Den Schließen-Button gewaltsam in den absoluten Vordergrund holen
    const closeBtn = document.querySelector('#logbook-details-modal button[onclick="closeLogbookDetails()"]');
    if (closeBtn) {
        closeBtn.style.zIndex = '100';
        closeBtn.style.position = 'absolute';
    }
    
    let apiBtnHtml = "";
    if (type === 'airline') {
        // 🚀 FIX: Wir übergeben das korrekte Logo direkt aus der Datenbank an die Funktion!
        apiBtnHtml = `<button style="pointer-events: auto;" onclick="event.stopPropagation(); showAirlineDetails('${key.replace(/'/g, "\\'")}', '${logoUrl || ""}')" class="inline-flex items-center gap-1 px-2.5 py-1 ml-3 bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/20 text-white rounded-full text-[10px] font-bold uppercase tracking-wider transition-all shadow-sm"><span class="material-symbols-outlined text-[14px]">info</span> ${getTranslation("facts") || "Fakten"}</button>`;
    } else if (type === 'aircraft') {
        apiBtnHtml = `<button style="pointer-events: auto;" onclick="event.stopPropagation(); showAircraftDetails('${key.replace(/'/g, "\\'")}')" class="inline-flex items-center gap-1 px-2.5 py-1 ml-3 bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/20 text-white rounded-full text-[10px] font-bold uppercase tracking-wider transition-all shadow-sm"><span class="material-symbols-outlined text-[14px]">info</span> ${getTranslation("facts") || "Fakten"}</button>`;
    } else if (type === 'airport') {
        apiBtnHtml = `<button style="pointer-events: auto;" onclick="event.stopPropagation(); showAirportDetails('${key.replace(/'/g, "\\'")}')" class="inline-flex items-center gap-1 px-2.5 py-1 ml-3 bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/20 text-white rounded-full text-[10px] font-bold uppercase tracking-wider transition-all shadow-sm"><span class="material-symbols-outlined text-[14px]">info</span> ${getTranslation("facts") || "Fakten"}</button>`;
    }
    
    // Untertitel mit dem neuen Button kombinieren
    subtitleEl.innerHTML = `<span>${subtitle}</span> ${apiBtnHtml}`;
    
    const logoContainer = document.getElementById('ld-logo-container');
    const logoImg = document.getElementById('ld-logo');
    const iconEl = document.getElementById('ld-icon');
    
    // 📸 NEU: Bildelemente holen
    const heroImg = document.getElementById('ld-hero-img');
    const heroOverlay = document.getElementById('ld-hero-overlay');

    // Logo Logik (Airline)
    if (logoUrl) {
        logoImg.src = logoUrl;
        logoContainer.classList.remove('hidden');
        iconEl.classList.add('hidden');
        
        // 🚀 BUGHUNT FIX: Falls Kiwi.com das Logo nicht hat (404), zurück zum Emoji!
        logoImg.onerror = function() {
            logoContainer.classList.add('hidden');
            iconEl.classList.remove('hidden');
        };
    } else {
        logoContainer.classList.add('hidden');
        iconEl.textContent = icon;
        iconEl.classList.remove('hidden');
    }

    // 📸 NEU: Hero Image Logik einblenden
    if (heroImgUrl && heroImg && heroOverlay) {
        heroImg.src = heroImgUrl;
        heroImg.classList.remove('hidden');
        heroOverlay.classList.remove('hidden');
        iconEl.classList.add('hidden'); // Emoji verstecken, da das Bild schon wirkt
    } else if (heroImg && heroOverlay) {
        // Sicherstellen, dass es versteckt ist (z.B. bei Flughäfen)
        heroImg.classList.add('hidden');
        heroOverlay.classList.add('hidden');
    }

    // 4. Statistiken berechnen (Dynamisch je nach Typ!)
    let totalDist = 0;
    const uniqueTypes = new Set();
    const uniqueRoutes = new Set();

    filteredFlights.forEach(f => {
        totalDist += (f.distance || 0);
        if (f.aircraftType) uniqueTypes.add(f.aircraftType);
        if (f.departure && f.arrival) uniqueRoutes.add(`${f.departure}-${f.arrival}`);
    });

    document.getElementById('ld-flight-count').textContent = filteredFlights.length;
    document.getElementById('ld-stat2-value').textContent = `${totalDist.toLocaleString("de-DE")} km`;

    const stat3Label = document.getElementById('ld-stat3-label');
    const stat3Value = document.getElementById('ld-stat3-value');

    if (type === 'airline') {
        stat3Label.textContent = getTranslation("logbookStats.statFlownTypes") || "Geflogene Typen";
        stat3Value.textContent = uniqueTypes.size;
    } else {
        stat3Label.textContent = getTranslation("logbookStats.statDifferentRoutes") || "Verschiedene Routen";
        stat3Value.textContent = uniqueRoutes.size;
    }

    // 5. Flug-Liste aufbauen
    const listContainer = document.getElementById('ld-flight-list');
    listContainer.innerHTML = '';

    filteredFlights.forEach((f, idx) => {
        const isLast = idx === filteredFlights.length - 1;
        const el = document.createElement('div');
        el.className = `relative pb-4 ${isLast ? '' : ''}`;
        
        // Klick auf den Flug öffnet die Flug-Karte und übergibt den Logbuch-Scope!
        const flightLabel = getTranslation("logbookStats.flightNumberPrefix") || "Flug";
        el.innerHTML = `
            <div class="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-indigo-400 border-2 border-white dark:border-gray-800"></div>
            <div class="flex justify-between items-center group cursor-pointer" onclick="viewFlightDetails('${f.id || f.flight_id}', false, window.currentLogbookFlights)">
                <div>
                    <p class="text-sm font-bold text-gray-800 dark:text-gray-200 group-hover:text-indigo-600 transition">
                        ${f.departure} ➔ ${f.arrival}
                    </p>
                    <p class="text-xs text-gray-500">${f.date} • ${flightLabel} #${f.flightLogNumber}</p>
                </div>
                <div class="bg-gray-100 dark:bg-gray-700 p-1.5 rounded text-gray-400 group-hover:bg-indigo-100 group-hover:text-indigo-600 transition">
                    <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 5l7 7-7 7"></path></svg>
                </div>
            </div>
        `;
        listContainer.appendChild(el);
    });

    // 6. Modal anzeigen (Z-Index etwas niedriger als die Flug-Karte, damit die drüber passt)
    const modal = document.getElementById('logbook-details-modal');
    modal.style.zIndex = '200';
    modal.classList.remove('hidden');
    
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        document.getElementById('ld-modal-content').classList.remove('scale-95');
    }, 10);
};

// =================================================================
// ACHIEVEMENT KARTEN LOGIK (Trophäen)
// =================================================================

window.currentSwipeAchievementIndex = -1;
window.currentSwipeAchievements = [];

window.closeAchievementDetails = function() {
    const modal = document.getElementById('achievement-details-modal');
    const modalContent = document.getElementById('ad-modal-content');
    if (modal) {
        modal.classList.add('opacity-0');
        if (modalContent) modalContent.classList.add('scale-95');
        setTimeout(() => modal.classList.add('hidden'), 200);
    }
};

window.switchAchievementCard = function(index, direction) {
    const modalContent = document.getElementById('ad-modal-content');
    if (!modalContent) return;

    modalContent.style.transition = 'transform 0.2s ease-in, opacity 0.2s ease-in';
    modalContent.style.opacity = '0';
    modalContent.style.transform = direction === 'left' ? 'translateX(-50px) scale(0.98)' : 'translateX(50px) scale(0.98)';

    setTimeout(() => {
        const nextAch = window.currentSwipeAchievements[index];
        viewAchievementDetails(nextAch.category, nextAch.key, true); 

        modalContent.style.transition = 'none';
        modalContent.style.transform = direction === 'left' ? 'translateX(50px) scale(0.98)' : 'translateX(-50px) scale(0.98)';

        setTimeout(() => {
            modalContent.style.transition = 'transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.3s ease-out';
            modalContent.style.opacity = '1';
            modalContent.style.transform = 'translateX(0) scale(1)';
            
            setTimeout(() => {
                modalContent.style.transition = '';
                modalContent.style.transform = '';
                modalContent.style.opacity = '';
            }, 300);
        }, 20); 
    }, 200); 
};

window.viewAchievementDetails = async function(category, key, isSwitching = false) {
    // 1. Daten zusammensammeln (falls wir nicht schon swipen)
    if (!isSwitching || window.currentSwipeAchievements.length === 0) {
        const allFlights = typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined' ? [...flights] : await getFlights();
        
        // Werte berechnen (Gleiche Logik wie in ui.js)
        const totalFlights = allFlights.length;
        const totalDistance = allFlights.reduce((sum, f) => sum + (f.distance || 0), 0);
        const totalMinutes = allFlights.reduce((sum, f) => sum + (typeof parseFlightTimeToMinutes === 'function' ? parseFlightTimeToMinutes(f) : 0), 0);
        const totalHours = totalMinutes / 60;
        const uniqueAirports = new Set(allFlights.flatMap(f => [f.departure, f.arrival]));
        const longestFlightDistance = allFlights.length > 0 ? Math.max(...allFlights.map(f => f.distance || 0)) : 0;
        const totalCO2 = allFlights.reduce((sum, f) => sum + (f.co2_kg || 0), 0);
        
        // 🚀 NEU: Kompensierte Flüge und CO2 für das Modal berechnen
        const compensatedFlights = allFlights.filter(f => f.co2_compensated);
        const totalCompensatedFlights = compensatedFlights.length;
        const totalCompensatedCO2 = compensatedFlights.reduce((sum, f) => sum + (f.co2_kg || 0), 0);
        const passportData = typeof window.calculatePassportData === 'function' ? window.calculatePassportData(allFlights) : { count: 0 };

        const values = {
            flights: totalFlights,
            distance: totalDistance,
            time: totalHours,
            uniqueAirports: uniqueAirports.size,
            uniqueCountries: passportData.count,
            longestFlight: longestFlightDistance,
            co2_total: totalCO2,
            // 🚀 NEU: Die fehlenden Kategorien hinzugefügt!
            co2_offset_flights: totalCompensatedFlights,
            co2_offset_kg: totalCompensatedCO2
        };

        const units = {
            flights: getTranslation("achievements.unitFlights"),
            distance: getTranslation("achievements.unitKm"),
            time: getTranslation("achievements.unitHours"),
            uniqueAirports: getTranslation("achievements.unitAirports"),
            uniqueCountries: getTranslation("achievements.unitCountries") || "Länder",
            longestFlight: getTranslation("achievements.unitKm"),
            co2_total: getTranslation("achievements.unitCo2"),
            // 🚀 NEU: Die Einheiten für das Modal registrieren!
            co2_offset_flights: getTranslation("achievements.unitOffsetFlights") || "Flüge",
            co2_offset_kg: getTranslation("achievements.unitOffsetKg") || "kg CO₂"
        };
        
        // Flache Liste aller Trophäen bauen
        let flatList = [];
        Object.keys(achievements).forEach(cat => {
            achievements[cat].forEach(ach => {
                const isUnlocked = values[cat] >= ach.milestone;
                flatList.push({ category: cat, key: ach.key, milestone: ach.milestone, emoji: ach.emoji, currentValue: values[cat], unit: units[cat], isUnlocked: isUnlocked, title: getTranslation(`achievements.${cat}.${ach.key}.title`), description: getTranslation(`achievements.${cat}.${ach.key}.description`) });
            });
        });
        window.currentSwipeAchievements = flatList;
    }

    // 2. Den richtigen Index finden
    const currentIndex = window.currentSwipeAchievements.findIndex(a => a.category === category && a.key === key);
    if (currentIndex === -1) return;
    window.currentSwipeAchievementIndex = currentIndex;
    const ach = window.currentSwipeAchievements[currentIndex];

    // 3. Texte setzen
    document.getElementById('ad-title').textContent = ach.title;
    document.getElementById('ad-desc').textContent = ach.description;
    const adImg = document.getElementById('ad-img');
    adImg.src = `pictures/achievements/${ach.category}_${ach.key}.png`;
    
    // 4. Fortschrittsbalken
    document.getElementById('ad-progress-text').textContent = `${Math.round(ach.currentValue).toLocaleString("de-DE")} / ${ach.milestone.toLocaleString("de-DE")} ${ach.unit}`;
    const progressPercent = Math.min((ach.currentValue / ach.milestone) * 100, 100);
    const bar = document.getElementById('ad-progress-bar');
    bar.style.width = `${progressPercent}%`;

    // 5. Visuelles Styling (Museums-Look für die 3D-Icons)
    const headerBg = document.getElementById('ad-header-bg');
    const shine = document.getElementById('ad-shine');

    // 🧹 ALTE RESTE LÖSCHEN: Wir entfernen die blockierenden Inline-Styles von vorhin
    adImg.style.cssText = "";
    headerBg.style.cssText = "";

    // 🚀 DER FIX: Wir setzen die Klassen neu, ABER BEHALTEN DIE GRÖSSEN!
    // w-64 (256px) auf dem Handy, w-80 (320px) auf dem PC!
    adImg.className = "w-64 h-64 sm:w-80 sm:h-80 object-contain transform transition-transform duration-500 hover:scale-110 z-10";
    
    // Auch der Header bekommt seine Höhe per Tailwind ZURÜCK (h-80 auf Handy, h-96 auf PC)
    headerBg.className = "relative h-80 sm:h-96 shrink-0 flex items-center justify-center p-6 text-center overflow-hidden transition-colors duration-500";

    if (ach.isUnlocked) {
        // FREIGESCHALTET: Edler, dunkler Museums-Hintergrund & fetter 3D-Schatten
        headerBg.classList.add("bg-gradient-to-br", "from-slate-800", "via-slate-900", "to-black");
        adImg.style.filter = "drop-shadow(0 25px 35px rgba(0,0,0,0.7))"; // Nur Schatten
        
        const bar = document.getElementById('ad-progress-bar');
        if (bar) bar.className = `absolute top-0 left-0 h-full transition-all duration-1000 ease-out ${ach.category === 'co2_total' ? 'bg-red-500' : 'bg-indigo-500'}`;
        shine.classList.remove('hidden');

        // ✨ Animation: Licht-Reflexion
        shine.style.transition = 'none';
        shine.style.transform = 'translateX(-100%) skewX(-12deg)';
        setTimeout(() => {
            shine.style.transition = 'transform 1.5s ease-in-out';
            shine.style.transform = 'translateX(200%) skewX(-12deg)';
        }, 100);

    } else {
        // GESPERRT: Düster, mysteriös und Bild in Graustufen
        headerBg.classList.add("bg-gradient-to-br", "from-gray-800", "via-gray-900", "to-black");
        adImg.style.filter = "drop-shadow(0 20px 30px rgba(0,0,0,0.8)) grayscale(100%) brightness(0.4) opacity(0.8)"; // Schatten + Grau + Dunkel
        
        const bar = document.getElementById('ad-progress-bar');
        if (bar) bar.className = "absolute top-0 left-0 h-full bg-gray-500 transition-all duration-1000 ease-out";
        shine.classList.add('hidden');
    }

    // 6. Navigation (Pfeile & Swipe)
    const prevBtn = document.getElementById('ad-prev-btn');
    const nextBtn = document.getElementById('ad-next-btn');
    const isNativeApp = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

    if (isNativeApp) {
        if (prevBtn) prevBtn.style.display = 'none';
        if (nextBtn) nextBtn.style.display = 'none';
    } else {
        if (prevBtn) {
            if (currentIndex > 0) {
                prevBtn.style.display = 'flex';
                prevBtn.onclick = () => switchAchievementCard(currentIndex - 1, 'right');
            } else { prevBtn.style.display = 'none'; }
        }
        if (nextBtn) {
            if (currentIndex < window.currentSwipeAchievements.length - 1) {
                nextBtn.style.display = 'flex';
                nextBtn.onclick = () => switchAchievementCard(currentIndex + 1, 'left');
            } else { nextBtn.style.display = 'none'; }
        }
    }

    // Touch-Event (Swipe)
    const modalContent = document.getElementById('ad-modal-content');
    if (modalContent && !modalContent.dataset.swipeBound) {
        let touchstartX = 0; let touchstartY = 0;
        modalContent.addEventListener('touchstart', e => {
            touchstartX = e.changedTouches[0].screenX;
            touchstartY = e.changedTouches[0].screenY;
        }, {passive: true});
        modalContent.addEventListener('touchend', e => {
            const deltaX = e.changedTouches[0].screenX - touchstartX;
            const deltaY = e.changedTouches[0].screenY - touchstartY;
            if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > 40) {
                if (deltaX < 0 && window.currentSwipeAchievementIndex < window.currentSwipeAchievements.length - 1) {
                    switchAchievementCard(window.currentSwipeAchievementIndex + 1, 'left');
                } else if (deltaX > 0 && window.currentSwipeAchievementIndex > 0) {
                    switchAchievementCard(window.currentSwipeAchievementIndex - 1, 'right');
                }
            }
        }, {passive: true});
        modalContent.dataset.swipeBound = 'true';
    }

    // 7. Modal anzeigen
    const modal = document.getElementById('achievement-details-modal');
    modal.style.zIndex = '200';
    modal.classList.remove('hidden');
    if (!isSwitching) {
        setTimeout(() => {
            modal.classList.remove('opacity-0');
            modalContent.classList.remove('scale-95');
        }, 10);
    }
};

// =================================================================
// USER PROFILE LOGIC (Leaderboard & Account)
// =================================================================

window.loadUserProfile = async function(user) {
    if (!user) return;
    
    // 1. Account Details (Email & Version) ins Profil-Tab eintragen
    const emailDisplay = document.getElementById('profile-email-display');
    if (emailDisplay) emailDisplay.textContent = user.email;

    // 2. Pro-Status Buttons im Profil-Tab updaten
    const badge = document.getElementById('profile-status-badge');
    const upgBtn = document.getElementById('profile-upgrade-btn');
    const manBtn = document.getElementById('profile-manage-btn');
    
    if (currentUserSubscription === "pro") {
        if (badge) {
            badge.textContent = "PRO";
            badge.className = "inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800";
        }
        if(upgBtn) upgBtn.classList.add('hidden');
        if(manBtn) manBtn.classList.remove('hidden');
    } else {
        if (badge) {
            badge.textContent = "FREE";
            badge.className = "inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400 border border-gray-200 dark:border-gray-600";
        }
        if(upgBtn) upgBtn.classList.remove('hidden');
        if(manBtn) manBtn.classList.add('hidden');
    }

    // 3. Leaderboard-Daten aus Supabase laden
    try {
        const { data, error } = await supabaseClient
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle(); 

        if (error && error.code !== 'PGRST116') throw error;

        if (data) {
            const usernameInput = document.getElementById('profile-username');
            if (usernameInput) usernameInput.value = data.username || "";
            
            const isPublicCheck = document.getElementById('profile-is-public');
            if (isPublicCheck) isPublicCheck.checked = data.is_public || false;
            
            const avatarInput = document.getElementById('profile-avatar');
            if (avatarInput && data.avatar_url) avatarInput.value = data.avatar_url;

            // ================================================================
            // 🚀 NEU: Sprache vom Server mit dem lokalen Gerät synchronisieren
            // ================================================================
            // currentLanguage (z.B. 'en') ist die aktuelle lokale Sprache der App.
            // Wenn in der DB eine andere Sprache (z.B. 'de') steht, überschreiben wir die lokale!
            if (data.language && data.language !== currentLanguage) {
                console.log(`🌍 Cloud-Sync: Stelle Sprache auf ${data.language} um.`);
                setLanguage(data.language);
            }
            // ================================================================

        }
    } catch (err) {
        console.error("Fehler beim Laden des Profils:", err);
    }
};

window.saveUserProfile = async function() {
    // Demo Check
    if (typeof isDemoMode !== 'undefined' && isDemoMode) {
        showMessage(getTranslation("demo.demoModus") || "Demo-Modus", getTranslation("profile.demoSaveError") || "Im Demo-Modus können keine Profile gespeichert werden.", "info");
        return;
    }

    const btn = document.getElementById('btn-save-profile');
    const originalText = btn.textContent;
    btn.textContent = getTranslation("profile.saveLoading") || "Speichere...";
    btn.disabled = true;

    try {
        const { data: { user } } = await supabaseClient.auth.getUser();
        if (!user) throw new Error("Nicht eingeloggt.");

        const username = document.getElementById('profile-username').value.trim();
        const isPublic = document.getElementById('profile-is-public').checked;
        const avatarUrl = document.getElementById('profile-avatar').value; // 🚀 NEU

        if (isPublic && username.length < 3) {
            showMessage(getTranslation("toast.infoTitle") || "Hinweis", getTranslation("profile.nickTooShort") || "Dein Nickname muss mindestens 3 Zeichen lang sein, um teilzunehmen.", "info");
            btn.textContent = originalText;
            btn.disabled = false;
            return;
        }

        // Upsert (Update falls vorhanden, sonst Insert)
        const { error } = await supabaseClient
            .from('profiles')
            .upsert({ 
                id: user.id, 
                username: username, 
                is_public: isPublic,
                avatar_url: avatarUrl // 🚀 NEU: Avatar mit in die DB schreiben!
            });

        if (error) {
            if (error.code === '23505') {
                showMessage(getTranslation("profile.nickTakenTitle") || "Name vergeben", getTranslation("profile.nickTakenDesc") || "Dieser Nickname ist leider schon vergeben. Bitte wähle einen anderen.", "error");
            } else {
                throw error;
            }
        } else {
            showMessage(getTranslation("toast.successTitle") || "Erfolg", getTranslation("profile.saveSuccess") || "Profil erfolgreich gespeichert!", "success");
        }
    } catch (err) {
        console.error("Profil speichern Fehler:", err);
        showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("profile.saveError") || "Profil konnte nicht gespeichert werden.", "error");
    } finally {
        btn.textContent = originalText;
        btn.disabled = false;
    }
};

// ====== FREUNDE EINLADEN (LINK GENERIEREN) ======
window.shareInviteLink = async function() {
    if (typeof isDemoMode !== 'undefined' && isDemoMode) {
        showMessage(getTranslation("toast.infoTitle") || "Hinweis", getTranslation("profile.demoTabDisabled") || "Im Demo-Modus nicht verfügbar.", "info");
        return;
    }

    try {
        const { data: { user } } = await supabaseClient.auth.getUser();
        if (!user) throw new Error("Nicht eingeloggt");

        // 🚀 FIX 1: Wir zwingen die App, immer die echte Live-URL zu nutzen!
        // (Bitte prüfe, ob aviosphere.com deine korrekte Domain ist)
        const baseUrl = 'https://aviosphere.com/'; 
        const inviteUrl = `${baseUrl}?invite=${user.id}`;

        const shareTitle = 'AvioSphere';
        const shareText = getTranslation("leaderboard.shareText") || 'Lass uns unsere Flüge vergleichen! Füge mich auf AvioSphere hinzu:';

        // 🚀 FIX 2: Das native Teilen-Menü für Handys (WhatsApp, Mail etc.)
        const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

        if (isNative && Capacitor.Plugins.Share) {
            // Öffnet das echte, native Teilen-Menü (Slide-Up) am Smartphone
            await Capacitor.Plugins.Share.share({
                title: shareTitle,
                text: shareText,
                url: inviteUrl,
                dialogTitle: 'AvioSphere Einladung'
            });
        } else if (navigator.share) {
            // Fallback für moderne PC-Browser (Mac/Windows Teilen-Menü)
            await navigator.share({
                title: shareTitle,
                text: shareText,
                url: inviteUrl
            });
        } else {
            // Letzter Fallback für alte Browser am PC: Zwischenablage
            await navigator.clipboard.writeText(inviteUrl);
            showMessage(getTranslation("toast.successTitle") || "Erfolg", getTranslation("leaderboard.linkCopied") || "Einladungslink in die Zwischenablage kopiert!", "success");
        }
    } catch (err) {
        console.warn("Teilen abgebrochen oder fehlgeschlagen:", err);
    }
};

// ====== FREUNDSCHAFTSANFRAGE VERARBEITEN ======
window.handleFriendInvite = async function(friendId, myId) {
    if (typeof isDemoMode !== 'undefined' && isDemoMode) return;
    
    try {
        // 🚀 NEU: 1. Sicherheits-Check! Existiert mein eigenes Profil schon? 
        // Falls nicht, legen wir lautlos ein leeres "Schatten-Profil" an, damit die Datenbank glücklich ist.
        const { data: myProfile } = await supabaseClient.from('profiles').select('id').eq('id', myId).maybeSingle();
        if (!myProfile) {
            await supabaseClient.from('profiles').insert({ id: myId, is_public: false });
        }

        // 2. Name des Freundes laden, um ihn im Dialog anzuzeigen
        const { data: friendProfile } = await supabaseClient
            .from('profiles')
            .select('username')
            .eq('id', friendId)
            .maybeSingle();
            
        const friendName = friendProfile?.username || "Ein Pilot";
        const confirmMsg = (getTranslation("leaderboard.inviteConfirm") || "{name} möchte sich mit dir auf AvioSphere verbinden. Akzeptieren?").replace('{name}', friendName);

        // 3. Nutzer fragen
        if (window.confirm(confirmMsg)) {
            // Wir speichern die Freundschaft bidirektional
            const { error } = await supabaseClient.from('friendships').insert([
                { user_id_1: myId, user_id_2: friendId, status: 'accepted' },
                { user_id_1: friendId, user_id_2: myId, status: 'accepted' }
            ]);

            if (error) {
                if (error.code === '23505') { 
                    // UNIQUE Error: Die beiden sind schon befreundet
                    showMessage(getTranslation("toast.infoTitle") || "Hinweis", getTranslation("leaderboard.alreadyFriends") || "Ihr seid bereits verbunden!", "info");
                } else if (error.code === '23503') {
                    // 🚀 NEU: Foreign Key Error abfangen (Der Freund hat sein Profil gelöscht oder nie eins angelegt)
                    showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("leaderboard.noProfileError") || "Der einladende Pilot hat sein Profil noch nicht fertig eingerichtet.", "error");
                } else {
                    throw error;
                }
            } else {
                showMessage(getTranslation("toast.successTitle") || "Erfolg", getTranslation("leaderboard.inviteSuccess") || "Freund erfolgreich hinzugefügt!", "success");
            }
        }
    } catch (err) {
        console.error("Fehler bei Freundschaftsanfrage:", err);
        showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("leaderboard.inviteError") || "Einladung konnte nicht verarbeitet werden.", "error");
    }
};

// =================================================================
// AVIOSPHERE WRAPPED (JAHRESRÜCKBLICK)
// =================================================================

let currentWrappedSlide = 0;
let wrappedSlides = [];
let wrappedTimer = null;
const WRAPPED_SLIDE_DURATION = 5000; // 5 Sekunden pro Folie

// 🚀 Der smarte Türsteher, der die Jahre analysiert (Jetzt mit i18n)
window.initWrapped = async function() {
    const allFlights = typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined' ? flights : await getFlights();
    
    if (!allFlights || allFlights.length === 0) {
        showMessage(getTranslation("wrapped.noFlightsTitle") || "Schade!", getTranslation("wrapped.noFlightsGeneral") || "Du hast noch keine Flüge eingetragen.", "info");
        return;
    }

    const years = [...new Set(allFlights.filter(f => f.date).map(f => f.date.substring(0, 4)))].sort((a, b) => b - a);

    if (years.length === 0) {
        showMessage(getTranslation("wrapped.errorTitle") || "Fehler", getTranslation("wrapped.noValidDates") || "Keine gültigen Flugdaten mit Datum gefunden.", "error");
        return;
    }

    if (years.length === 1) {
        startWrapped(years[0]);
    } else {
        document.getElementById("info-modal-title").textContent = getTranslation("wrapped.selectYear") || "Wähle ein Jahr";
        
        let html = '<div class="space-y-3 mt-4">';
        years.forEach(year => {
            const btnText = (getTranslation("wrapped.reviewBtn") || "✨ Rückblick {year}").replace('{year}', year);
            html += `
                <button onclick="closeInfoModal(); startWrapped('${year}')" class="w-full p-4 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:border-indigo-800 rounded-xl text-center font-black text-indigo-700 dark:text-indigo-400 transition transform hover:scale-105 shadow-sm">
                    ${btnText}
                </button>
            `;
        });
        html += '</div>';
        
        document.getElementById("info-modal-content").innerHTML = html;
        if (typeof openInfoModal === 'function') openInfoModal();
    }
};

// 🚀 startWrapped ist jetzt komplett übersetzbar!
window.startWrapped = async function(year) {
    const allFlights = typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined' ? flights : await getFlights();
    const flightsToProcess = allFlights.filter(f => f.date && f.date.startsWith(year.toString()));

    if (flightsToProcess.length === 0) {
        showMessage(getTranslation("wrapped.noFlightsTitle") || "Schade!", (getTranslation("wrapped.noFlightsYear") || "Du hast {year} noch keine Flüge eingetragen.").replace('{year}', year), "info");
        return;
    }

    let totalDistance = 0;
    let totalMinutes = 0;
    let airlines = {};
    let aircrafts = {};

    flightsToProcess.forEach(f => {
        totalDistance += (f.distance || 0);
        if (typeof parseFlightTimeToMinutes === 'function') {
            totalMinutes += parseFlightTimeToMinutes(f);
        }
        if (f.airline) airlines[f.airline] = (airlines[f.airline] || 0) + 1;
        if (f.aircraftType) aircrafts[f.aircraftType] = (aircrafts[f.aircraftType] || 0) + 1;
    });

    const unknownTxt = getTranslation("wrapped.unknown") || "Unbekannt";
    const topAirline = Object.keys(airlines).sort((a, b) => airlines[b] - airlines[a])[0] || unknownTxt;
    const topAircraft = Object.keys(aircrafts).sort((a, b) => aircrafts[b] - aircrafts[a])[0] || unknownTxt;
    const earthCircumnavigations = (totalDistance / 40075).toFixed(1);
    const hoursInAir = Math.round(totalMinutes / 60);

    // --- ALLE ÜBERSETZUNGEN LADEN ---
    const slide1Subtitle = getTranslation("wrapped.slide1Subtitle") || "Dein Jahr über den Wolken";
    const slide2Title = getTranslation("wrapped.slide2Title") || "Zurückgelegte Distanz";
    const slide2Desc = (getTranslation("wrapped.slide2Desc") || "Das ist <span class=\"font-bold text-white\">{x}x</span> um die Erde!").replace('{x}', earthCircumnavigations);
    const slide3Title = getTranslation("wrapped.slide3Title") || "Zeit im Himmel";
    const slide3Desc = (getTranslation("wrapped.slide3Desc") || "Wahnsinn! Du bist in diesem Jahr insgesamt <span class=\"font-bold text-white\">{x}</span> mal abgehoben.").replace('{x}', flightsToProcess.length);
    const slide4Title = getTranslation("wrapped.slide4Title") || "Deine Favoriten";
    const slide4TopAirline = getTranslation("wrapped.slide4TopAirline") || "Top Airline";
    const slide4TopAircraft = getTranslation("wrapped.slide4TopAircraft") || "Treuester Begleiter";
    
    const shareFlights = getTranslation("wrapped.shareFlights") || "Flüge";
    const shareDistance = getTranslation("wrapped.shareDistance") || "Distanz";
    const shareDuration = getTranslation("wrapped.shareDuration") || "Dauer";
    const shareTopAircraft = getTranslation("wrapped.shareTopAircraft") || "Top Flugzeug";

    wrappedSlides = [
        {
            bg: "from-indigo-900 to-purple-900",
            html: `
                <div class="animate-bounce mb-6 text-6xl">🚀</div>
                <h2 class="text-6xl font-black text-transparent bg-clip-text bg-gradient-to-r from-purple-400 to-pink-600 mb-2">${year}</h2>
                <p class="text-2xl font-bold text-indigo-100">${slide1Subtitle}</p>
            `
        },
        {
            bg: "from-blue-900 to-teal-900",
            html: `
                <div class="text-6xl mb-6 transform transition-transform duration-1000 scale-110">🌍</div>
                <p class="text-lg text-teal-200 uppercase tracking-widest font-bold mb-2">${slide2Title}</p>
                <h3 class="text-5xl font-black text-white mb-4">${totalDistance.toLocaleString()} km</h3>
                <p class="text-xl text-teal-100">${slide2Desc}</p>
            `
        },
        {
            bg: "from-purple-900 to-pink-900",
            html: `
                <div class="text-6xl mb-6">⏱️</div>
                <p class="text-lg text-pink-200 uppercase tracking-widest font-bold mb-2">${slide3Title}</p>
                <h3 class="text-5xl font-black text-white mb-4">${hoursInAir} h</h3>
                <p class="text-xl text-pink-100">${slide3Desc}</p>
            `
        },
        {
            bg: "from-orange-900 to-red-900",
            html: `
                <div class="text-6xl mb-6">🏆</div>
                <p class="text-lg text-orange-200 uppercase tracking-widest font-bold mb-6">${slide4Title}</p>
                <div class="w-full max-w-sm bg-black/20 rounded-2xl p-6 backdrop-blur-sm text-left border border-white/10 space-y-4">
                    <div>
                        <p class="text-xs text-orange-300 uppercase">${slide4TopAirline}</p>
                        <p class="text-2xl font-bold text-white">${topAirline}</p>
                    </div>
                    <div>
                        <p class="text-xs text-orange-300 uppercase">${slide4TopAircraft}</p>
                        <p class="text-2xl font-bold text-white">${topAircraft}</p>
                    </div>
                </div>
            `
        },
        {
            bg: "from-gray-900 to-black",
            isShareScreen: true,
            stats: `
                <div class="flex justify-between items-center border-b border-white/10 pb-2">
                    <span class="text-gray-400">${shareFlights}</span>
                    <span class="text-xl font-bold text-white">${flightsToProcess.length}</span>
                </div>
                <div class="flex justify-between items-center border-b border-white/10 pb-2 pt-2">
                    <span class="text-gray-400">${shareDistance}</span>
                    <span class="text-xl font-bold text-white">${totalDistance.toLocaleString()} km</span>
                </div>
                <div class="flex justify-between items-center border-b border-white/10 pb-2 pt-2">
                    <span class="text-gray-400">${shareDuration}</span>
                    <span class="text-xl font-bold text-white">${hoursInAir} h</span>
                </div>
                <div class="flex justify-between items-center pt-2">
                    <span class="text-gray-400">${shareTopAircraft}</span>
                    <span class="text-lg font-bold text-white text-right">${topAircraft}</span>
                </div>
            `
        }
    ];

    currentWrappedSlide = 0;
    
    const usernameEl = document.getElementById('profile-username');
    document.getElementById('wrapped-share-user').textContent = usernameEl && usernameEl.value ? usernameEl.value : (getTranslation("wrapped.defaultPilot") || "AvioSphere Pilot");
    document.getElementById('wrapped-share-title').textContent = year;

    const progressContainer = document.getElementById('wrapped-progress-container');
    progressContainer.innerHTML = '';
    wrappedSlides.forEach((_, index) => {
        progressContainer.innerHTML += `
            <div class="h-1 flex-1 bg-white/30 rounded-full overflow-hidden">
                <div id="wrapped-bar-${index}" class="h-full bg-white w-0 transition-all ease-linear"></div>
            </div>
        `;
    });

    document.getElementById('wrapped-overlay').classList.remove('hidden');
    document.getElementById('wrapped-overlay').classList.add('flex');
    
    renderWrappedSlide();
};

window.renderWrappedSlide = function() {
    clearTimeout(wrappedTimer);
    const slide = wrappedSlides[currentWrappedSlide];
    
    // Hintergrund wechseln
    const bgEl = document.getElementById('wrapped-bg');
    bgEl.className = `absolute inset-0 opacity-80 transition-colors duration-1000 bg-gradient-to-br ${slide.bg}`;

    // Balken updaten (vorherige voll, aktuelle wächst, nächste leer)
    wrappedSlides.forEach((_, index) => {
        const bar = document.getElementById(`wrapped-bar-${index}`);
        if(!bar) return;
        bar.style.transitionDuration = '0ms'; // Reset
        
        if (index < currentWrappedSlide) {
            bar.style.width = '100%';
        } else if (index > currentWrappedSlide) {
            bar.style.width = '0%';
        } else {
            bar.style.width = '0%';
            // Kurzer Delay, damit der Browser den CSS-Reset schluckt
            setTimeout(() => {
                bar.style.transitionDuration = `${WRAPPED_SLIDE_DURATION}ms`;
                bar.style.width = '100%';
            }, 50);
        }
    });

    // Content anzeigen
    const contentEl = document.getElementById('wrapped-content');
    const shareScreen = document.getElementById('wrapped-share-screen');
    
    if (slide.isShareScreen) {
        contentEl.classList.add('hidden');
        shareScreen.classList.remove('hidden');
        shareScreen.classList.add('flex');
        document.getElementById('wrapped-share-stats').innerHTML = slide.stats;
        // Keine automatische Weiterleitung auf der letzten Folie!
    } else {
        shareScreen.classList.add('hidden');
        shareScreen.classList.remove('flex');
        contentEl.classList.remove('hidden');
        
        // Kleine Fade-In Animation für den Text
        contentEl.style.opacity = '0';
        contentEl.innerHTML = slide.html;
        setTimeout(() => contentEl.style.opacity = '1', 100);

        // Nächster Slide nach X Sekunden
        wrappedTimer = setTimeout(() => {
            nextWrappedSlide();
        }, WRAPPED_SLIDE_DURATION);
    }
};

window.nextWrappedSlide = function() {
    if (currentWrappedSlide < wrappedSlides.length - 1) {
        currentWrappedSlide++;
        renderWrappedSlide();
    }
};

window.prevWrappedSlide = function() {
    if (currentWrappedSlide > 0) {
        currentWrappedSlide--;
        renderWrappedSlide();
    }
};

window.closeWrapped = function() {
    clearTimeout(wrappedTimer);
    document.getElementById('wrapped-overlay').classList.add('hidden');
    document.getElementById('wrapped-overlay').classList.remove('flex');
};

window.shareWrappedImage = async function() {
    const shareCard = document.getElementById('wrapped-share-card');
    if (!shareCard) return;

    // Optional: Lade-Meldung anzeigen
    if (typeof showMessage === 'function') {
        showMessage(getTranslation("share.prepTitle") || "Moment...", getTranslation("share.prepDesc") || "Bild wird aufbereitet 📸", "info");
    }

    try {
        // Wir geben html2canvas einen dunklen Hintergrund mit (#111827 = Tailwind gray-900), 
        // da die Kachel selbst halbtransparent ist und sonst auf weißen Hintergründen 
        // (z.B. in der WhatsApp-Vorschau) unleserlich wäre!
        const canvas = await html2canvas(shareCard, {
            useCORS: true,
            allowTaint: false,
            backgroundColor: '#111827', 
            scale: window.innerWidth < 768 ? 2 : 3 // Extra scharf für Instagram/WhatsApp
        });

        // Capacitor (Handy) mag JPG lieber (kleinere Datei), PC nutzt PNG
        const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
        const dataURL = isNative 
            ? canvas.toDataURL("image/jpeg", 0.9) 
            : canvas.toDataURL("image/png");
        
        // Aufruf unserer bewährten zentralen Teilen-Funktion aus der ui.js
        if (typeof shareImageBase64 === 'function') {
            await shareImageBase64(dataURL, "aviosphere_wrapped");
        }

    } catch (e) {
        console.error("Wrapped Screenshot Fehler:", e);
        if (typeof showMessage === 'function') {
            showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("share.imageError") || "Konnte Bild nicht erstellen.", "error");
        }
    }
};

// --- LOGIK FÜR DAS APP INSTALL OVERLAY ---

window.goToStore = function() {
    window.location.href = window.currentStoreLink;
};

window.continueInBrowser = function() {
    // 🚀 NEU: Overlay für diese Session deaktivieren, damit es nach dem Login nicht nochmal kommt!
    sessionStorage.setItem('inviteOverlayShown', 'true');
    
    // Overlay schließen
    const overlay = document.getElementById('invite-install-overlay');
    if (overlay) {
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
    }
    
    // Web-Logik ausführen
    const urlParams = new URLSearchParams(window.location.search);
    const inviteId = urlParams.get('invite');
    if (inviteId) {
        processWebInvite(inviteId);
    }
};

window.processWebInvite = async function(inviteId) {
    try {
        const { data: userData } = await supabaseClient.auth.getUser();
        if (userData && userData.user && userData.user.id !== inviteId) {
            // Wenn eingeloggt, normalen Freundes-Dialog aufrufen!
            if (typeof handleFriendInvite === 'function') {
                handleFriendInvite(inviteId, userData.user.id);
            }
        } else if (!userData || !userData.user) {
            // Wenn NICHT eingeloggt im Browser:
            if (typeof showMessage === 'function') {
                showMessage(
                    getTranslation("toast.infoTitle") || "Hinweis", 
                    getTranslation("invite.loginFirst") || "Bitte logge dich in der Web-Version ein, um die Einladung anzunehmen.", 
                    "info"
                );
            }
        }
    } catch (e) {
        console.error("Web Invite Fehler:", e);
    }
};

// =================================================================
// LIVE FLIGHT WIDGET (TRAVEL MODE)
// =================================================================

window.dismissLivePromo = function() {
    document.getElementById('live-flight-promo').style.display = 'none';
    localStorage.setItem('hideLivePromo', 'true');
};

// Globale Variablen für den Travel Mode
window.todaysLiveFlights = [];
window.currentLiveFlightIndex = 0;

window.initLiveWidget = async function() {
    const promo = document.getElementById('live-flight-promo');
    if (promo && localStorage.getItem('hideLivePromo') !== 'true') {
        promo.classList.remove('hidden');
    }

    let allFlights = typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined' ? flights : await getFlights();
    
    // 🚀 BUGHUNT FIX: Wir müssen die Flüge erst chronologisch nummerieren!
    if (typeof resequenceAndAssignNumbers === 'function' && allFlights && allFlights.length > 0) {
        allFlights = resequenceAndAssignNumbers(allFlights);
    }

    // 🚀 BUGHUNT FIX: Vorzeitigem Return den Schiedsrichter-Aufruf mitgeben!
    if (!allFlights || allFlights.length === 0) {
        if (typeof checkRadarEmptyState === 'function') checkRadarEmptyState();
        return;
    }

    const today = new Date();
    const todayStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');

    // 🚀 BUGHUNT FIX: Auch das gestrige Datum berechnen!
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayStr = yesterday.getFullYear() + '-' + String(yesterday.getMonth() + 1).padStart(2, '0') + '-' + String(yesterday.getDate()).padStart(2, '0');

    // 1. 🚀 FIX: Meister-Backup ALLER heutigen UND aktiven gestrigen Flüge anlegen
    window.originalTodaysLiveFlights = allFlights
        .filter(f => {
            // 🚀 BUGHUNT FIX: Zombies blockieren! 
            if (f.status === 'archived') return false; 

            const flightId = f.id || f.flight_id;
            const isToday = f.date === todayStr;
            const isYesterday = f.date === yesterdayStr;
            const hasLandedLock = localStorage.getItem(`weather_finalized_${flightId}`);

            // Behalte den Flug, wenn er HEUTE ist, ODER wenn er GESTERN war, aber noch NICHT gelandet ist!
            return isToday || (isYesterday && !hasLandedLock);
        })
        .sort((a, b) => {
            const idA = a.flightLogNumber || a.flight_id || a.id || 0;
            const idB = b.flightLogNumber || b.flight_id || b.id || 0;
            return idA - idB; 
        });

    // 2. Versteckte IDs laden
    const hiddenList = JSON.parse(localStorage.getItem('hiddenLiveFlightsList') || '[]');
    const hiddenIds = hiddenList.map(h => h.id);

    // 3. 🚀 FIX: Die saubere Arbeitskopie für das Widget filtern (auf Basis des Backups!)
    window.todaysLiveFlights = window.originalTodaysLiveFlights.filter(f => !hiddenIds.includes(f.id || f.flight_id));
        
    const widget = document.getElementById('live-flight-widget');

    if (window.todaysLiveFlights.length > 0) {
        if (window.currentLiveFlightIndex >= window.todaysLiveFlights.length) {
            window.currentLiveFlightIndex = 0; 
        }
        renderCurrentLiveFlight();
        widget.classList.remove('hidden');
    } else {
        widget.classList.add('hidden');
    }

    // 🚀 SCHIEDSRICHTER RUFEN
    if (typeof checkRadarEmptyState === 'function') checkRadarEmptyState();
};

window.renderCurrentLiveFlight = function() {
    const flight = window.todaysLiveFlights[window.currentLiveFlightIndex];
    window.currentLiveFlight = flight; 

    // Basis-Daten eintragen
    const depIata = flight.departure || "???";
    const arrIata = flight.arrival || "???";

    const makeInteractiveIata = (iata) => {
        if (iata === "???") return iata;
        return `
            <span class="cursor-pointer hover:text-primary dark:hover:text-cyan-accent transition-colors duration-200 inline-flex items-start" 
                  onclick="openAirportWebsite('${iata}', event)" 
                  title="Flughafen-Webseite öffnen">
                ${iata}
                <span class="material-symbols-outlined text-lg md:text-2xl opacity-40 hover:opacity-100 ml-1 mt-1">language</span>
            </span>
        `;
    };

    document.getElementById('live-dep-iata').innerHTML = makeInteractiveIata(depIata);
    document.getElementById('live-arr-iata').innerHTML = makeInteractiveIata(arrIata);
    document.getElementById('live-flight-number').textContent = flight.flightNumber || flight.flightLogNumber || "Unbekannt";
    
    // Airline Update
    const airlineEl = document.getElementById('live-airline-name');
    if (flight.airline && flight.airline.trim() !== "") {
        airlineEl.removeAttribute('data-i18n');
        airlineEl.textContent = flight.airline;
    } else {
        airlineEl.setAttribute('data-i18n', 'live.unknownAirline');
        airlineEl.textContent = getTranslation("live.unknownAirline") || "Unbekannte Airline";
    }

    // Flugdauer formatieren
    let durationStr = window.formatFlightDuration(flight);
    durationStr = durationStr.replace(/Std\.?/g, 'h').replace(/Min\.?/g, 'm').replace(/\s+/g, ' ');
    document.getElementById('live-flight-duration').textContent = durationStr;

    const logoEl = document.getElementById('live-airline-logo');
    if (flight.airline_logo) {
        logoEl.src = flight.airline_logo;
        logoEl.parentElement.classList.remove('hidden');
    } else {
        logoEl.parentElement.classList.add('hidden');
    }

    // ================================================================
    // 🚀 DER "STALE-WHILE-REVALIDATE" TURBO
    // ================================================================
    
    // Hilfsfunktion: UNIX-Timestamp (Sekunden) in lokales HH:MM Format umwandeln
    const formatTs = (ts) => {
        if (!ts) return null;
        const d = new Date(ts * 1000);
        return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
    };

    // 1. Zeiten SOFORT aus Supabase laden!
    const depTimeStr = formatTs(flight.dep_time_ts) || "--:--";
    const arrTimeStr = formatTs(flight.arr_time_ts) || "--:--";
    const depEstStr = formatTs(flight.dep_estimated_ts) || depTimeStr;
    const arrEstStr = formatTs(flight.arr_estimated_ts) || arrTimeStr;

    document.getElementById('live-dep-sched').textContent = depTimeStr;
    document.getElementById('live-arr-sched').textContent = arrTimeStr;
    
    const depEstEl = document.getElementById('live-dep-est');
    const arrEstEl = document.getElementById('live-arr-est');
    depEstEl.textContent = depEstStr;
    arrEstEl.textContent = arrEstStr;

    // Standard-Farben setzen
    depEstEl.className = "font-black text-indigo-600 dark:text-indigo-400";
    arrEstEl.className = "font-black text-indigo-600 dark:text-indigo-400";

    // 🚨 Verspätung SOFORT blinken lassen, wenn sie schon in Supabase steht
    if (flight.dep_estimated_ts && flight.dep_time_ts && flight.dep_estimated_ts > flight.dep_time_ts + 300) {
        depEstEl.className = "font-black text-red-600 dark:text-red-500 animate-pulse";
    }
    if (flight.arr_estimated_ts && flight.arr_time_ts && flight.arr_estimated_ts > flight.arr_time_ts + 300) {
        arrEstEl.className = "font-black text-red-600 dark:text-red-500 animate-pulse";
    }

    // 2. Gates & Terminals SOFORT anzeigen
    document.getElementById('live-dep-terminal').textContent = flight.dep_terminal || "-";
    document.getElementById('live-dep-gate').textContent = flight.dep_gate || "-";
    document.getElementById('live-arr-terminal').textContent = flight.arr_terminal || "-";
    document.getElementById('live-arr-gate').textContent = flight.arr_gate || "-";
    
    const baggageVal = document.getElementById('live-baggage-val');
    if (baggageVal) {
        baggageVal.setAttribute('data-i18n', 'live.baggageTBD');
        baggageVal.textContent = getTranslation("live.baggageTBD") || "Wird noch ermittelt...";
    }

    // 3. Status Badge SOFORT aus Supabase anzeigen (Kein "LADE..." mehr!)
    const statusEl = document.getElementById('live-status-badge');
    const status = flight.status || "scheduled";
    
    if (status === "active" || status === "en-route") {
        statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-blue-900"></span> <span data-i18n="live.statusAir">${getTranslation("live.statusAir") || "IN DER LUFT"}</span>`;
        statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-400 text-blue-950 shadow-sm animate-pulse";
    } else if (status === "landed") {
        statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-green-900"></span> <span data-i18n="live.statusLanded">${getTranslation("live.statusLanded") || "GELANDET"}</span>`;
        statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-green-400 text-green-950 shadow-sm";
    } else if (status === "cancelled") {
        statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-red-900"></span> <span data-i18n="live.statusCancelled">${getTranslation("live.statusCancelled") || "STORNIERT"}</span>`;
        statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-400 text-red-950 shadow-sm";
    } else if (status === "archived") {
        statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-slate-900"></span> <span data-i18n="live.statusArchived">${getTranslation("live.statusArchived") || "BEENDET"}</span>`;
        statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-300 text-slate-800 shadow-sm";
    } else {
        statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-yellow-900"></span> <span data-i18n="live.statusScheduled">${getTranslation("live.statusScheduled") || "GEPLANT"}</span>`;
        statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-yellow-400 text-yellow-950 shadow-sm";
    }

    // ================================================================
    
    // Navigation ein/ausblenden
    const nav = document.getElementById('live-flight-nav');
    if (window.todaysLiveFlights.length > 1) {
        nav.classList.remove('hidden');
        nav.classList.add('flex');
        document.getElementById('live-flight-counter').textContent = `${window.currentLiveFlightIndex + 1} / ${window.todaysLiveFlights.length}`;
    } else if (nav) {
        nav.classList.add('hidden');
        nav.classList.remove('flex');
    }

    // Klick-Event für die Live-Karte setzen
    const widgetContainer = document.getElementById('live-flight-widget');
    if (widgetContainer) {
        widgetContainer.onclick = function(e) {
            if (e.target.closest('button')) return;
            if (typeof viewFlightDetails === 'function') {
                viewFlightDetails(flight.id || flight.flight_id, false, window.todaysLiveFlights);
            }
        };
        widgetContainer.classList.add('cursor-pointer'); 
    }

    // Abschließen-Button standardmäßig verstecken, es sei denn Status ist schon landed
    const finishBtn = document.getElementById('finish-flight-btn');
    if (finishBtn) {
        if (status === "landed" || status === "archived") {
            finishBtn.classList.remove('hidden');
        } else {
            finishBtn.classList.add('hidden');
        }
    }

    // 🚀 API im Hintergrund lautlos anfeuern
    if (typeof refreshLiveFlightData === 'function') {
        // false = Nutze Cache-Schild. Das Lade-Icon dreht sich kurz unauffällig oben rechts!
        refreshLiveFlightData(false); 
    }
};

window.nextLiveFlight = function() {
    if (window.currentLiveFlightIndex < window.todaysLiveFlights.length - 1) {
        window.currentLiveFlightIndex++;
        renderCurrentLiveFlight();
    }
};

window.prevLiveFlight = function() {
    if (window.currentLiveFlightIndex > 0) {
        window.currentLiveFlightIndex--;
        renderCurrentLiveFlight();
    }
};

// Hilfsfunktion: Stellt sicher, dass der "Ausblenden"-Button existiert
window.ensureHideButtonExists = function() {
    const widgetContainer = document.getElementById('live-flight-widget');
    if (widgetContainer && !document.getElementById('live-hide-btn-container')) {
        const hideBtnContainer = document.createElement('div');
        hideBtnContainer.id = 'live-hide-btn-container';
        hideBtnContainer.className = 'w-full flex justify-center mt-6 mb-3 px-4';
        
        const hideText = (typeof getTranslation === 'function' ? getTranslation("live.hideFlight") : null) || "Live-Flug ausblenden";
        
        hideBtnContainer.innerHTML = `
            <button onclick="event.stopPropagation(); window.hideLiveWidget()" class="flex items-center justify-center gap-2 px-6 py-2 bg-surface-container dark:bg-slate-800 text-on-surface/60 dark:text-slate-400 rounded-full text-xs font-bold transition-all hover:bg-surface-container-high dark:hover:bg-slate-700 border border-outline-variant/20 shadow-sm w-max" title="${hideText}" data-i18n-title="live.hideFlight">
                <span class="material-symbols-outlined text-[16px]">visibility_off</span> 
                <span data-i18n="live.hideFlight">${hideText}</span>
            </button>
        `;
        widgetContainer.appendChild(hideBtnContainer);
    }
};

window.refreshLiveFlightData = async function(force = true) {
    if (!window.currentLiveFlight) return;

    const hiddenListStr = localStorage.getItem('hiddenLiveFlightsList');
    if (hiddenListStr) {
        try {
            const hiddenList = JSON.parse(hiddenListStr);
            const flightId = window.currentLiveFlight.id || window.currentLiveFlight.flight_id;
            if (hiddenList.some(h => h.id === flightId)) {
                console.log("👁️ Dieser Live-Flug ist ausgeblendet. Breche Refresh ab.");
                window.hideLiveWidget(); 
                return; 
            }
        } catch(e) {}
    }
    
    const icon = document.getElementById('live-refresh-icon');
    if (icon) icon.classList.add('animate-spin');

    try {
        const rawFlightNum = window.currentLiveFlight.flight_iata || window.currentLiveFlight.flight_number || window.currentLiveFlight.flightNumber;
        const flightDate = window.currentLiveFlight.date; 
        
        if (!rawFlightNum || !flightDate) throw new Error("Flugnummer oder Datum fehlt");

        // 🚀 BUGHUNT FIX: FlightAware liebt ICAO-Codes (OAW) statt IATA (OA)!
        // Wir extrahieren die reinen Zahlen aus der Flugnummer (z.B. "975" aus "OA975")
        // und kleben den 3-stelligen Airline-Code davor, falls er in der DB steht!
        let flightNumToFetch = rawFlightNum.replace(/\s+/g, '').toUpperCase();
        const airlineCode = window.currentLiveFlight.airline;
        
        if (airlineCode && airlineCode.length === 3) {
            const digitsMatch = flightNumToFetch.match(/\d+/);
            if (digitsMatch) {
                flightNumToFetch = airlineCode.toUpperCase() + digitsMatch[0]; // Baut aus OA975 -> OAW975
            }
        }

        let data; 
        const flight = window.currentLiveFlight;
        const flightIdToCache = flight.id || flight.flight_id;
        const now = Date.now();
        const cooldownMinutes = 5;
        const cacheKey = `live_api_cache_${flightIdToCache}`;
        let didFetchFreshData = false;
        let cachedData = null;

        try {
            const stored = sessionStorage.getItem(cacheKey);
            if (stored) cachedData = JSON.parse(stored);
        } catch(e) {}

        if (!force && cachedData && cachedData.lastApiFetch && (now - cachedData.lastApiFetch < cooldownMinutes * 60 * 1000)) {
            if (cachedData.isError) throw new Error(cachedData.errorMessage); 
            data = cachedData.lastApiData; 
        } else {
            console.log(`✈️ Starte ECHTEN FlightAware Live-Abruf für Flug ${flightNumToFetch} am ${flightDate}...`);
            
            const flightDep = window.currentLiveFlight.departure;
            const flightArr = window.currentLiveFlight.arrival;
            const fetchUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-flight?flight_number=${flightNumToFetch}&date=${flightDate}&dep=${flightDep}&arr=${flightArr}`;
            const response = await fetch(fetchUrl);
            
            if (!response.ok) throw new Error("Flug nicht gefunden");
            
            const flightsArray = await response.json();
            if (!flightsArray || flightsArray.length === 0) {
                const todayStr = new Date().toISOString().split('T')[0];
                if (flightDate < todayStr) {
                    data = { status: "landed" }; 
                } else {
                    throw new Error("Flug noch nicht aktiv");
                }
            } else {
                data = flightsArray[0];
                
                try {
                    const { data: dbTruth } = await supabaseClient
                        .from('flights')
                        .select('status, arr_actual_ts')
                        .eq('flight_id', flightIdToCache)
                        .maybeSingle();
                        
                    if (dbTruth && (dbTruth.status === "landed" || dbTruth.status === "archived" || dbTruth.arr_actual_ts)) {
                        console.log("🛡️ Schutzschild aktiv: Flug ist in der DB schon gelandet.");
                        data.status = dbTruth.status === "archived" ? "archived" : "landed";
                        window.currentLiveFlight.status = data.status; 
                    } else if (data.actual_in || data.actual_on) {
                        data.status = "landed";
                    }
                } catch(e) {
                    console.warn("DB-Truth Check fehlgeschlagen", e);
                }
            }

            try { sessionStorage.setItem(cacheKey, JSON.stringify({ lastApiData: data, lastApiFetch: now })); } catch(e) {}
            didFetchFreshData = true; 
        }

        // 🔄 WRITE-BACK ZU SUPABASE
        if (didFetchFreshData && data) {
            // Sofort synchron im Speicher sichern, falls direkt danach "Archivieren" geklickt wird
            if (data.fa_flight_id) {
                window.currentLiveFlight.fa_flight_id = data.fa_flight_id;
            }

            setTimeout(async () => {
                try {
                    const syncPayload = {};

                    // 🚀 BUGHUNT FIX: fa_flight_id unbedingt in Supabase nachpflegen!
                    if (data.fa_flight_id) syncPayload.fa_flight_id = data.fa_flight_id;

                    if (data.dep_time_ts) syncPayload.dep_time_ts = data.dep_time_ts;
                    if (data.arr_time_ts) syncPayload.arr_time_ts = data.arr_time_ts;
                    if (data.dep_estimated_ts) syncPayload.dep_estimated_ts = data.dep_estimated_ts;
                    if (data.arr_estimated_ts) syncPayload.arr_estimated_ts = data.arr_estimated_ts;

                    if (data.fa_duration_minutes) syncPayload.fa_duration_minutes = data.fa_duration_minutes;
                    
                    if (data.actual_out) syncPayload.dep_actual_ts = Math.floor(new Date(data.actual_out).getTime() / 1000);
                    if (data.actual_in || data.actual_on) syncPayload.arr_actual_ts = Math.floor(new Date(data.actual_in || data.actual_on).getTime() / 1000);

                    if (data.dep_terminal) syncPayload.dep_terminal = data.dep_terminal;
                    if (data.dep_gate) syncPayload.dep_gate = data.dep_gate;
                    if (data.arr_terminal) syncPayload.arr_terminal = data.arr_terminal;
                    if (data.arr_gate) syncPayload.arr_gate = data.arr_gate;
                    if (data.status) syncPayload.status = data.status;
                    if (data.registration) syncPayload.registration = data.registration;

                    if (Object.keys(syncPayload).length > 0) {
                        await supabaseClient.from('flights').update(syncPayload).eq('flight_id', flightIdToCache);
                        Object.assign(window.currentLiveFlight, syncPayload);
                    }
                } catch (syncErr) {}
            }, 500); 
        }

        // --- UI UPDATES ---
        const formatTime = (isoStr) => {
            if (!isoStr) return null;
            const d = new Date(isoStr);
            return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
        };

        const timeStrDep = formatTime(data.dep_time_iso) || "--:--";
        const timeStrArr = formatTime(data.arr_time_iso) || "--:--";
        
        // 🚀 BUGHUNT FIX: Echte geschätzte/verspätete Zeiten auswerten!
        const estStrDep = formatTime(data.dep_estimated_iso) || timeStrDep;
        const estStrArr = formatTime(data.arr_estimated_iso) || timeStrArr;

        document.getElementById('live-dep-sched').textContent = timeStrDep;
        document.getElementById('live-arr-sched').textContent = timeStrArr;
        
        const depEstEl = document.getElementById('live-dep-est');
        const arrEstEl = document.getElementById('live-arr-est');
        depEstEl.textContent = estStrDep;
        arrEstEl.textContent = estStrArr;
        depEstEl.className = "font-black text-indigo-600 dark:text-indigo-400";
        arrEstEl.className = "font-black text-indigo-600 dark:text-indigo-400";

        // Gates & Terminals
        document.getElementById('live-dep-terminal').textContent = data.dep_terminal || "-";
        document.getElementById('live-dep-gate').textContent = data.dep_gate || "-";
        document.getElementById('live-arr-terminal').textContent = data.arr_terminal || "-";
        document.getElementById('live-arr-gate').textContent = data.arr_gate || "-";
        
        const baggageVal = document.getElementById('live-baggage-val');
        if (baggageVal) {
            if(data.baggage_claim) {
                baggageVal.removeAttribute('data-i18n'); 
                baggageVal.textContent = data.baggage_claim;
            } else {
                baggageVal.setAttribute('data-i18n', 'live.baggageTBD');
                baggageVal.textContent = getTranslation("live.baggageTBD") || "Wird noch ermittelt...";
            }
        }

        // Status Badge
        const statusEl = document.getElementById('live-status-badge');
        const status = data.status || "scheduled";
        
        if (status === "active" || status === "en-route") {
            statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-blue-900"></span> <span data-i18n="live.statusAir">${getTranslation("live.statusAir") || "IN DER LUFT"}</span>`;
            statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-400 text-blue-950 shadow-sm animate-pulse";
        } else if (status === "landed") {
            statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-green-900"></span> <span data-i18n="live.statusLanded">${getTranslation("live.statusLanded") || "GELANDET"}</span>`;
            statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-green-400 text-green-950 shadow-sm";
            const finishBtn = document.getElementById('finish-flight-btn');
            if (finishBtn) finishBtn.classList.remove('hidden');
        } else if (status === "cancelled") {
            statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-red-900"></span> <span data-i18n="live.statusCancelled">${getTranslation("live.statusCancelled") || "STORNIERT"}</span>`;
            statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-red-400 text-red-950 shadow-sm";
        } else {
            statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-yellow-900"></span> <span data-i18n="live.statusScheduled">${getTranslation("live.statusScheduled") || "GEPLANT"}</span>`;
            statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-yellow-400 text-yellow-950 shadow-sm";
        }

        if (status === "cancelled") {
            window.ensureHideButtonExists();
        } else {
            const existingHideBtnContainer = document.getElementById('live-hide-btn-container');
            if (existingHideBtnContainer) existingHideBtnContainer.remove();
        }

        // Touchdown-Sync (Wetter + GPS-Track) bei Landung
        if (status === "landed") {
            const flightIdToUpdate = window.currentLiveFlight.id || window.currentLiveFlight.flight_id;
            const weatherLockKey = `weather_finalized_${flightIdToUpdate}`;
            const gpsLockKey = `gps_finalized_${flightIdToUpdate}`;
            const activeFaId = data.fa_flight_id || window.currentLiveFlight.fa_flight_id;

            if (!localStorage.getItem(weatherLockKey)) {
                setTimeout(async () => {
                    try {
                        const finalDepWeather = await window.fetchAviationWeather(window.currentLiveFlight.departure);
                        const finalArrWeather = await window.fetchAviationWeather(window.currentLiveFlight.arrival);
                        if (finalDepWeather || finalArrWeather) {
                            const updatePayload = { weather_dep: finalDepWeather, weather_arr: finalArrWeather };
                            const { error: sbError } = await supabaseClient.from('flights').update(updatePayload).eq('flight_id', flightIdToUpdate);
                            if (!sbError) localStorage.setItem(weatherLockKey, "true");
                        }
                    } catch(err) {}
                }, 1000);
            }

            // 🚀 NEU: GPS-Track sofort nach Landung automatisch sichern
            if (activeFaId && (!window.currentLiveFlight.gps_track || window.currentLiveFlight.gps_track.length === 0) && !localStorage.getItem(gpsLockKey)) {
                setTimeout(async () => {
                    try {
                        const trackUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-track?fa_flight_id=${encodeURIComponent(activeFaId)}`;
                        const trackRes = await fetch(trackUrl);
                        if (trackRes.ok) {
                            const trackData = await trackRes.json();
                            if (trackData.positions && trackData.positions.length > 1) {
                                const trackCoords = trackData.positions
                                    .filter(p => p.latitude && p.longitude)
                                    .map(p => [p.latitude, p.longitude]);
                                const { error: gpsErr } = await supabaseClient
                                    .from('flights')
                                    .update({ fa_flight_id: activeFaId, gps_track: trackCoords })
                                    .eq('flight_id', flightIdToUpdate);
                                if (!gpsErr) {
                                    window.currentLiveFlight.gps_track = trackCoords;
                                    localStorage.setItem(gpsLockKey, "true");
                                    console.log("✅ Touchdown-Sync: GPS-Track erfolgreich gesichert!");
                                }
                            }
                        }
                    } catch (gpsErr) {
                        console.warn("Touchdown GPS-Sync fehlgeschlagen:", gpsErr);
                    }
                }, 1500);
            }
        }

        // Wetter ins UI laden
        try {
            const depWeather = await window.fetchAviationWeather(window.currentLiveFlight.departure);
            const arrWeather = await window.fetchAviationWeather(window.currentLiveFlight.arrival);
            const depHtml = window.buildWeatherWidgetHtml(depWeather, getTranslation("weather.departure") || "Abflug");
            const arrHtml = window.buildWeatherWidgetHtml(arrWeather, getTranslation("weather.arrival") || "Ankunft");

            let oldWeather = document.getElementById('live-weather-container');
            if (oldWeather) oldWeather.remove();

            if (depHtml || arrHtml) {
                const weatherContainer = document.createElement('div');
                weatherContainer.id = 'live-weather-container';
                weatherContainer.className = 'w-full grid grid-cols-2 gap-3 px-5 pb-6 mt-2';
                weatherContainer.innerHTML = (depHtml || "") + (arrHtml || "");
                const widgetContainer = document.getElementById('live-flight-widget');
                const navContainer = document.getElementById('live-flight-nav');
                const hideBtnContainer = document.getElementById('live-hide-btn-container');
                
                if (navContainer && navContainer.parentNode) navContainer.parentNode.insertBefore(weatherContainer, navContainer);
                else if (hideBtnContainer && hideBtnContainer.parentNode) hideBtnContainer.parentNode.insertBefore(weatherContainer, hideBtnContainer);
                else if (widgetContainer) widgetContainer.appendChild(weatherContainer);
            }
        } catch(we) {}

    } catch(e) {
        console.error("Live API Fehler:", e);
        const statusEl = document.getElementById('live-status-badge');
        const dbStatus = window.currentLiveFlight.status;
        const hasLandedLock = localStorage.getItem(`weather_finalized_${window.currentLiveFlight.id || window.currentLiveFlight.flight_id}`);
        
        if (hasLandedLock || dbStatus === "landed" || dbStatus === "manual_review") {
            statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-slate-900"></span> <span data-i18n="live.statusArchived">BEENDET</span>`;
            statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-300 text-slate-800 shadow-sm";
            const finishBtn = document.getElementById('finish-flight-btn');
            if (finishBtn) finishBtn.classList.remove('hidden');
        } else {
            statusEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-purple-900 animate-pulse"></span> <span data-i18n="live.statusStandby">STANDBY</span>`;
            statusEl.className = "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-purple-200 text-purple-900 shadow-sm";
        }
    } finally {
        const icon = document.getElementById('live-refresh-icon');
        if (icon) icon.classList.remove('animate-spin');
    }
};

window.prepareAndOpenFinishModal = async function() {
    const btn = document.getElementById('finish-flight-btn');
    const originalText = btn.innerHTML;

    try {
        if (btn) {
            btn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[16px]">sync</span> <span data-i18n="live.fetchingWeather">Wetter & GPS laden...</span>`;
            btn.disabled = true;
            btn.classList.add('opacity-70', 'cursor-not-allowed');
        }

        const arrIata = window.currentLiveFlight.arrival;
        let faId = window.currentLiveFlight.fa_flight_id;

        // 1. Wetter laden
        if (arrIata) {
            const freshWeather = await window.fetchAviationWeather(arrIata);
            if (freshWeather) window.currentLiveFlight.weather_arr = freshWeather;
        }

        // 2. 🚀 FALLBACK: Falls fa_flight_id noch fehlt (z.B. Wochen vorher angelegt), jetzt nachladen!
        if (!faId && window.currentLiveFlight.flightNumber && window.currentLiveFlight.date) {
            const cleanNum = window.currentLiveFlight.flightNumber.replace(/\s+/g, '').toUpperCase();
            const faUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-flight?flight_number=${cleanNum}&date=${window.currentLiveFlight.date}&dep=${window.currentLiveFlight.departure}&arr=${window.currentLiveFlight.arrival}`;
            const faRes = await fetch(faUrl);
            if (faRes.ok) {
                const faArr = await faRes.json();
                if (faArr && faArr.length > 0 && faArr[0].fa_flight_id) {
                    faId = faArr[0].fa_flight_id;
                    window.currentLiveFlight.fa_flight_id = faId;
                }
            }
        }

        // 3. GPS-Track endgültig laden, wenn noch nicht vorhanden
        if (faId && (!window.currentLiveFlight.gps_track || window.currentLiveFlight.gps_track.length === 0)) {
            console.log("📍 Lade finalen GPS-Track für das Archiv...");
            const trackUrl = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-track?fa_flight_id=${encodeURIComponent(faId)}`;
            const trackRes = await fetch(trackUrl);
            if (trackRes.ok) {
                const trackData = await trackRes.json();
                if (trackData.positions && trackData.positions.length > 1) {
                    window.currentLiveFlight.gps_track = trackData.positions
                        .filter(p => p.latitude && p.longitude)
                        .map(p => [p.latitude, p.longitude]);
                }
            }
        }
    } catch (e) {
        console.warn("Daten konnten beim Klick auf 'Flug beenden' nicht geladen werden.", e);
    } finally {
        if (btn) {
            btn.innerHTML = originalText;
            btn.disabled = false;
            btn.classList.remove('opacity-70', 'cursor-not-allowed');
        }
        if (typeof finishLiveFlight === 'function') {
            finishLiveFlight(); 
        } else if (typeof window.finishLiveFlight === 'function') {
            window.finishLiveFlight();
        }
    }
};

// ==========================================
// 🚀 UX FEATURE: LIVE-WIDGET VERSTECKEN & WIEDERHERSTELLEN
// ==========================================

window.hideLiveWidget = function(event) {
    if (event) event.stopPropagation();

    if (!window.todaysLiveFlights || window.todaysLiveFlights.length === 0) return;

    // 1. ID des aktuellen Flugs holen
    const flightToHide = window.todaysLiveFlights[window.currentLiveFlightIndex];
    const flightId = flightToHide.id || flightToHide.flight_id;

    // 2. In LocalStorage speichern
    if (flightId) {
        const todayStr = new Date().toISOString().split('T')[0];
        let hiddenFlights = JSON.parse(localStorage.getItem('hiddenLiveFlightsList') || '[]');
        if (!hiddenFlights.some(f => f.id === flightId)) {
            hiddenFlights.push({ id: flightId, date: todayStr });
            localStorage.setItem('hiddenLiveFlightsList', JSON.stringify(hiddenFlights));
        }
    }

    // 3. 🚀 BUGHUNT FIX: Die Arbeitskopie sauber aus dem Meister-Backup neu aufbauen! (Nie wieder .splice!)
    const hiddenList = JSON.parse(localStorage.getItem('hiddenLiveFlightsList') || '[]');
    const hiddenIds = hiddenList.map(h => h.id);
    window.todaysLiveFlights = window.originalTodaysLiveFlights.filter(f => !hiddenIds.includes(f.id || f.flight_id));

    // 4. Den Ghost-Button updaten (damit er auftaucht, auch wenn noch andere Flüge sichtbar sind)
    window.showGhostButton();

    // 5. Was passiert mit dem UI?
    if (window.todaysLiveFlights.length > 0) {
        // Fall A: Es sind noch andere Flüge da -> Zeige den nächsten (Index 0)
        window.currentLiveFlightIndex = 0;
        if (typeof window.renderCurrentLiveFlight === 'function') {
            window.renderCurrentLiveFlight();
        }
    } else {
        // Fall B: Das war der absolut letzte Flug -> Widget komplett verstecken
        const widget = document.getElementById('live-flight-widget');
        if (widget) {
            widget.classList.add('hidden');
            widget.classList.remove('flex');
            widget.style.setProperty('display', 'none', 'important');
        }
        // Auto-Refresh stoppen
        if (typeof window.liveFlightInterval !== 'undefined' && window.liveFlightInterval) {
            clearInterval(window.liveFlightInterval);
            window.liveFlightInterval = null;
        }
        if (typeof checkRadarEmptyState === 'function') checkRadarEmptyState();
    }
};

window.showGhostButton = function() {
    const hiddenList = JSON.parse(localStorage.getItem('hiddenLiveFlightsList') || '[]');
    
    // 🚀 BUGHUNT FIX: Zähle NUR die ausgeblendeten Flüge, die HEUTE auch wirklich im Radar sind!
    // (Ignoriert Datenmüll von alten, ausgeblendeten Flügen der letzten Tage)
    const relevantHiddenCount = hiddenList.filter(h => 
        window.originalTodaysLiveFlights && 
        window.originalTodaysLiveFlights.some(f => (f.id || f.flight_id) === h.id)
    ).length;
    
    let ghostBtn = document.getElementById('restore-live-widget-btn');
    if (!ghostBtn) {
        ghostBtn = document.createElement('button');
        ghostBtn.id = 'restore-live-widget-btn';
        ghostBtn.className = 'mx-auto mt-4 mb-8 flex items-center justify-center gap-2 px-4 py-2 bg-surface-container hover:bg-surface-container-high dark:bg-slate-800 dark:hover:bg-slate-700 text-on-surface/60 dark:text-slate-400 rounded-full text-xs font-bold transition-all border border-outline-variant/20 shadow-sm';
        ghostBtn.onclick = function(e) { 
            if (e) e.stopPropagation();
            window.restoreLiveWidget(); 
        };
        
        // Hängt den Button sicher unter das Widget
        const liveWidget = document.getElementById('live-flight-widget');
        if (liveWidget && liveWidget.parentNode) {
            liveWidget.parentNode.insertBefore(ghostBtn, liveWidget.nextSibling);
        }
    }
    
    // 🚀 BUGHUNT FIX: Button nur anzeigen, wenn HEUTE wirklich etwas ausgeblendet wurde
    if (relevantHiddenCount > 0) {
        ghostBtn.classList.remove('hidden');
        
        // 🌍 ÜBERSETZUNG: Text holen und {count} dynamisch ersetzen
        let btnText = (typeof getTranslation === 'function' ? getTranslation("live.restoreFlights") : null) || "{count} ausgeblendete Live-Flüge anzeigen";
        btnText = btnText.replace("{count}", relevantHiddenCount);
        
        ghostBtn.innerHTML = `<span class="material-symbols-outlined text-[16px]">visibility</span> ${btnText}`;
    } else {
        ghostBtn.classList.add('hidden');
    }
};

window.restoreLiveWidget = function() {
    // 1. Sperren komplett löschen
    localStorage.removeItem('hiddenLiveFlight');
    localStorage.removeItem('hiddenLiveFlightsList');
    
    // 2. 🚀 BUGHUNT FIX: Die Arbeitskopie zu 100% aus dem Meister-Backup wiederherstellen!
    if (window.originalTodaysLiveFlights) {
        window.todaysLiveFlights = [...window.originalTodaysLiveFlights];
    }
    window.currentLiveFlightIndex = 0; // Zurück zum ersten Flug
    
    // 3. Ghost-Button verstecken
    const ghostBtn = document.getElementById('restore-live-widget-btn');
    if (ghostBtn) ghostBtn.classList.add('hidden');
    
    // 4. Widget wieder einblenden und neu zeichnen
    const widget = document.getElementById('live-flight-widget');
    if (widget && window.todaysLiveFlights && window.todaysLiveFlights.length > 0) {
        widget.classList.remove('hidden');
        widget.style.removeProperty('display');
        
        if (typeof window.renderCurrentLiveFlight === 'function') {
            window.renderCurrentLiveFlight();
        }
    }
    
    if (typeof checkRadarEmptyState === 'function') checkRadarEmptyState();
};

window.finishLiveFlight = async function() {
    if (!window.currentLiveFlight) return;
    
    const flightId = window.currentLiveFlight.id || window.currentLiveFlight.flight_id;
    
    // 1. Visuell sofort ausblenden
    const hiddenList = JSON.parse(localStorage.getItem('hiddenLiveFlightsList') || '[]');
    if (!hiddenList.some(h => h.id === flightId)) {
        hiddenList.push({ id: flightId });
        localStorage.setItem('hiddenLiveFlightsList', JSON.stringify(hiddenList));
    }
    
    // 2. Wetter-Lock setzen
    localStorage.setItem(`weather_finalized_${flightId}`, 'true');

    // 3. 🚀 DER ZOMBIE-KILLER + EWIGER FLUGSCHREIBER
    try {
        const updatePayload = { status: 'archived' };
        
        // Wetter und GPS mitspeichern, falls in prepareAndOpenFinishModal geladen
        if (window.currentLiveFlight.fa_flight_id) updatePayload.fa_flight_id = window.currentLiveFlight.fa_flight_id;
        if (window.currentLiveFlight.weather_arr) updatePayload.weather_arr = window.currentLiveFlight.weather_arr;
        if (window.currentLiveFlight.gps_track) updatePayload.gps_track = window.currentLiveFlight.gps_track;

        await supabaseClient.from('flights')
            .update(updatePayload)
            .eq('flight_id', flightId);
    } catch (e) {
        console.warn("Konnte Status nicht auf archived setzen", e);
    }

    const successMsg = (typeof getTranslation === 'function' ? getTranslation("live.flightArchivedSuccess") : null) || "Flug erfolgreich ins Logbuch verschoben! 📖";
    showMessage(getTranslation("toast.successTitle") || "Erfolg", successMsg, "success");

    window.initLiveWidget();
};

// ==========================================
// 🚀 UX FEATURE: Flughafen-Website direkt öffnen (mit Google-Fallback)
// ==========================================
window.openAirportWebsite = async function(iataCode, event) {
    if (event) event.stopPropagation(); 

    if (!window.airportData) window.airportData = {};
    const cached = window.airportData[iataCode];

    // ==========================================
    // 1. BLITZSCHNELLER CACHE-CHECK
    // ==========================================
    if (cached) {
        if (cached.website) {
            window.open(cached.website, '_blank');
            return;
        } else if (cached.api_checked) {
            // Wir wissen schon, dass die API nichts hat -> Direkt Google Fallback!
            triggerGoogleFallback(cached.name || iataCode);
            return;
        }
    }

    document.body.style.cursor = 'wait';

    try {
        // ==========================================
        // 2. API-ABRUF (Nur wenn wir noch nicht gesucht haben)
        // ==========================================
        const url = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-airport-details?code=${iataCode}`;
        const response = await fetch(url);
        const result = await response.json();

        if (result.data && result.data.length > 0) {
            const airport = result.data[0];

            const payload = {
                code: iataCode,
                name: airport.name,
                lat: airport.lat,
                lon: airport.lng,
                city: airport.city,
                country_code: airport.country_code,
                website: airport.website
            };

            // Daten in DB & Cache speichern
            if (typeof cacheAndSaveAirport === 'function') {
                await cacheAndSaveAirport(payload);
            } else if (typeof window.cacheAndSaveAirport === 'function') {
                await window.cacheAndSaveAirport(payload);
            }

            // Wir merken uns: API wurde gefragt!
            if (!window.airportData[iataCode]) window.airportData[iataCode] = {};
            window.airportData[iataCode].api_checked = true;

            if (airport.website) {
                window.open(airport.website, '_blank');
            } else {
                triggerGoogleFallback(airport.name || iataCode);
            }
        } else {
            // API liefert gar nichts (z.B. kleiner Provinzflughafen)
            if (!window.airportData[iataCode]) window.airportData[iataCode] = {};
            window.airportData[iataCode].api_checked = true; // Trotzdem merken, um Tokens zu sparen!
            triggerGoogleFallback(iataCode);
        }
    } catch (e) {
        console.warn("Konnte Airport-Webseite nicht laden:", e);
        // Selbst bei einem API-Crash bieten wir Google an!
        triggerGoogleFallback(iataCode); 
    } finally {
        document.body.style.cursor = 'default';
    }

    // ==========================================
    // 3. HELFER-FUNKTION: Das smarte Google-Fallback
    // ==========================================
    function triggerGoogleFallback(searchName) {
        const searchQuery = encodeURIComponent(`${searchName} Airport official website`);
        
        // Wir zwingen hier einen klaren Text rein, damit der User die Frage versteht!
        // Du kannst diesen String natürlich gerne in deine Übersetzungsdatei aufnehmen.
        let msg = typeof getTranslation === 'function' ? getTranslation("live.askGoogleFallback") : null;
msg = msg ? msg.replace("{iata}", iataCode) : `Keine offizielle Webseite für ${iataCode} in der Datenbank gefunden.\n\nMöchtest du stattdessen auf Google danach suchen?`;
        
        if (confirm(msg)) {
            window.open(`https://www.google.com/search?q=${searchQuery}`, '_blank');
        }
    }
};

// =================================================================
// UPCOMING FLIGHTS WIDGET (ZUKUNFT)
// =================================================================

window.initUpcomingWidget = async function() {
    console.log("🚀 Upcoming-Widget: Funktion wurde gestartet!");
    
    const container = document.getElementById('upcoming-flights-container');
    if (!container) {
        console.error("❌ Upcoming-Widget: Container-Div in index.html nicht gefunden!");
        return;
    }

    const allFlights = typeof isDemoMode !== 'undefined' && isDemoMode && typeof flights !== 'undefined' ? flights : await getFlights();
    console.log("📦 Upcoming-Widget: Alle Flüge aus der DB geladen:", allFlights);
    
    // 🚀 BUGHUNT FIX: Vorzeitigem Return den Schiedsrichter-Aufruf mitgeben!
    if (!allFlights || allFlights.length === 0) {
        container.classList.add('hidden');
        container.classList.remove('flex');
        if (typeof checkRadarEmptyState === 'function') checkRadarEmptyState();
        return;
    }

    const today = new Date();
    const todayStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    console.log("📅 Upcoming-Widget: Heutiges Datum berechnet als:", todayStr);
    
    const upcomingFlights = allFlights.filter(f => {
        const flightDateValue = f.date || f.flightDate || f.flight_date || f.date_of_flight;
        return flightDateValue && flightDateValue > todayStr;
    });

    console.log("✨ Upcoming-Widget: Zukünftige Flüge gefunden:", upcomingFlights);

    upcomingFlights.sort((a, b) => {
        const dateA = a.date || a.flightDate || a.flight_date;
        const dateB = b.date || b.flightDate || b.flight_date;
        return new Date(dateA) - new Date(dateB);
    });

    if (upcomingFlights.length > 0) {
        container.classList.remove('hidden');
        container.classList.add('flex');
        
        let html = `<h2 class="text-lg font-black text-on-surface dark:text-white px-2">${getTranslation("upcoming.title") || "Anstehende Flüge"}</h2>`;

        upcomingFlights.forEach(flight => {
            const flightDate = new Date(flight.date);
            const timeDiff = flightDate.getTime() - today.getTime();
            const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));
            
            let countdownText = "";
            let countdownColor = "text-indigo-600 dark:text-indigo-400 bg-indigo-100 dark:bg-indigo-900/40";
            
            if (daysDiff === 1) {
                countdownText = getTranslation("upcoming.tomorrow") || "Morgen!";
                countdownColor = "text-orange-600 dark:text-orange-400 bg-orange-100 dark:bg-orange-900/40";
            } else {
                countdownText = (getTranslation("upcoming.inDays") || "In {days} Tagen").replace("{days}", daysDiff);
            }

            const flightNumStr = flight.flightNumber || "-";
            const airlineStr = flight.airline || getTranslation("unknownAirline") || "Unbekannte Airline";
            const logoHtml = flight.airline_logo ? `<img src="${flight.airline_logo}" class="w-6 h-6 object-contain">` : `✈️`;

            // 🚀 BUGHUNT FIX: Zeiten SOFORT aus der lokalen Datenbank laden!
            const formatTs = (ts) => {
                if (!ts) return "";
                const d = new Date(ts * 1000);
                return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
            };
            const depTimeFromDB = formatTs(flight.dep_time_ts || flight.dep_estimated_ts);
            const arrTimeFromDB = formatTs(flight.arr_time_ts || flight.arr_estimated_ts);

            // 🚀 SUPABASE TURBO: Gate und Terminal prüfen!
            let depInfoHtml = "";
            if (flight.dep_gate || flight.dep_terminal) {
                const termText = flight.dep_terminal ? `Terminal ${flight.dep_terminal}` : "";
                const gateText = flight.dep_gate ? `Gate ${flight.dep_gate}` : "";
                const combinedText = [termText, gateText].filter(Boolean).join(" • ");
                
                depInfoHtml = `
                    <div class="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-surface-container-high dark:bg-slate-700/50 text-xs font-bold text-on-surface/80 dark:text-slate-300 border border-outline-variant/10 cursor-default" onclick="event.stopPropagation()">
                        <span class="material-symbols-outlined text-[14px] text-primary/70">sensor_door</span>
                        ${combinedText}
                    </div>
                `;
            }

            html += `
            <div class="relative overflow-hidden bg-surface-container-lowest dark:bg-slate-800 p-5 rounded-[2rem] shadow-sm border border-outline-variant/20 dark:border-slate-700 hover:shadow-md transition-shadow cursor-pointer group" onclick="viewFlightDetails('${flight.id || flight.flight_id}')">
                <div class="absolute -right-8 -top-8 text-9xl opacity-5 group-hover:opacity-10 transition-opacity pointer-events-none transform -rotate-12">⏳</div>
                
                <div class="relative z-10 flex justify-between items-center mb-3">
                    <div class="px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${countdownColor} shadow-sm border border-current/10">
                        ${countdownText}
                    </div>
                    <div class="text-sm font-bold text-on-surface/50 dark:text-slate-400">
                        ${new Date(flight.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                    </div>
                </div>

                <div class="relative z-10 flex items-center justify-between">
                    <div>
                        <div class="flex items-center gap-2 mb-1">
                            ${logoHtml}
                            <span id="upc-airline-${flight.id || flight.flight_id}" class="font-bold text-sm text-on-surface/60 dark:text-slate-400">${airlineStr}</span>
                        </div>
                        <div class="text-xl sm:text-2xl font-black text-on-surface dark:text-white group-hover:text-primary transition-colors flex items-center gap-2">
                            <span class="flex items-baseline gap-1.5 relative cursor-pointer hover:text-primary dark:hover:text-cyan-accent transition-colors duration-200"
                                  onclick="openAirportWebsite('${flight.departure}', event)" 
                                  title="Flughafen-Webseite öffnen">
                                ${flight.departure}
                                <span class="material-symbols-outlined text-sm opacity-40 hover:opacity-100 ml-0.5 mt-0.5">language</span>
                                <span id="upc-dep-time-${flight.id || flight.flight_id}" class="text-xs font-bold text-on-surface/40 dark:text-slate-500 ml-1 cursor-default" onclick="event.stopPropagation()">${depTimeFromDB}</span>
                            </span>
                            
                            <span class="text-primary/50 mx-1 cursor-default">➔</span> 
                            
                            <span class="flex items-baseline gap-1.5 relative cursor-pointer hover:text-primary dark:hover:text-cyan-accent transition-colors duration-200"
                                  onclick="openAirportWebsite('${flight.arrival}', event)" 
                                  title="Flughafen-Webseite öffnen">
                                ${flight.arrival}
                                <span class="material-symbols-outlined text-sm opacity-40 hover:opacity-100 ml-0.5 mt-0.5">language</span>
                                <span id="upc-arr-time-${flight.id || flight.flight_id}" class="text-xs font-bold text-on-surface/40 dark:text-slate-500 ml-1 cursor-default" onclick="event.stopPropagation()">${arrTimeFromDB}</span>
                            </span>
                        </div>

                        ${depInfoHtml}
                        
                    </div>
                    <div class="text-right">
                        <div class="text-[10px] uppercase font-bold text-on-surface/40 dark:text-slate-500 mb-1">${getTranslation("upcoming.flightNumber") || "Flug"}</div>
                        <div class="text-lg font-black text-primary">${flightNumStr}</div>
                    </div>
                </div>
                
                <div id="upcoming-weather-${flight.id || flight.flight_id}" class="relative z-10 mt-3"></div>

            </div>
            `;
        });

        container.innerHTML = html;
        
        // 🚀 Lade jetzt die asynchronen Details UND WETTER im Hintergrund nach!
        upcomingFlights.forEach(flight => {
            const flightId = flight.id || flight.flight_id;
            
            if (typeof updateUpcomingFlightDetails === 'function') {
                updateUpcomingFlightDetails(flight);
            }
            
            // --- 🌤️ NEU: METAR WETTER ABRUF ---
            const weatherDiv = document.getElementById(`upcoming-weather-${flightId}`);
            if (weatherDiv) {
                Promise.all([
                    window.fetchAviationWeather(flight.departure),
                    window.fetchAviationWeather(flight.arrival)
                ]).then(([depWeather, arrWeather]) => {
                    const depTitle = getTranslation("weather.departure") || "Abflug";
                    const arrTitle = getTranslation("weather.arrival") || "Ankunft";
                    const depHtml = window.buildWeatherWidgetHtml(depWeather, depTitle);
                    const arrHtml = window.buildWeatherWidgetHtml(arrWeather, arrTitle);
                    
                    if (depHtml || arrHtml) {
                        weatherDiv.innerHTML = `<div class="grid grid-cols-2 gap-3 border-t border-outline-variant/10 dark:border-slate-700/50 pt-3">${depHtml || ""}${arrHtml || ""}</div>`;
                    }
                }).catch(e => console.warn("Wetter-Fehler bei Upcoming Flight:", e));
            }
        });

    } else {
        container.classList.add('hidden');
        container.classList.remove('flex');
    }

    // 🚀 SCHIEDSRICHTER RUFEN
    if (typeof checkRadarEmptyState === 'function') checkRadarEmptyState();
};

window.updateUpcomingFlightDetails = async function(flight) {
    try {
        const flightId = flight.id || flight.flight_id;
        const cleanFlightNum = (flight.flightNumber || "").replace(/\s+/g, '').toUpperCase();
        
        const url = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-flight?flight_number=${cleanFlightNum}&date=${flight.date}`;
        const response = await fetch(url);
        if (!response.ok) return;
        const flights = await response.json();

        if (flights && flights.length > 0) {
             const match = flights[0]; 
             
             const formatTime = (isoString) => {
                 if (!isoString) return null;
                 const d = new Date(isoString);
                 return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
             };

             const depTimeStr = formatTime(match.dep_time_iso || match.scheduled_out || match.estimated_out);
             const arrTimeStr = formatTime(match.arr_time_iso || match.scheduled_in || match.estimated_in);

             if (depTimeStr) {
                 const depEl = document.getElementById(`upc-dep-time-${flightId}`);
                 if (depEl) depEl.textContent = depTimeStr;
             }
             if (arrTimeStr) {
                 const arrEl = document.getElementById(`upc-arr-time-${flightId}`);
                 if (arrEl) arrEl.textContent = arrTimeStr;
             }
             
             const isUnknownAirline = !flight.airline || flight.airline.toLowerCase().includes('unbekannt') || flight.airline.toLowerCase().includes('unknown');
             const extractIcao = (val) => (typeof val === 'object' && val !== null) ? (val.code_icao || val.code || "") : (val || "");
             const foundAirlineIcao = match.airline_icao || extractIcao(match.operator) || match.carrier;
             
             if (isUnknownAirline && foundAirlineIcao) {
                 const logoCode = (typeof foundAirlineIcao === 'string') ? foundAirlineIcao.substring(0, 2) : "";
                 if (logoCode) {
                     const airlineUrl = `https://images.kiwi.com/airlines/128x128/${logoCode}.png`;
                     const airEl = document.getElementById(`upc-airline-${flightId}`);
                     
                     let displayAirlineName = foundAirlineIcao;
                     if (window.AIRLINE_MAPPING && window.AIRLINE_MAPPING[foundAirlineIcao]) {
                         displayAirlineName = window.AIRLINE_MAPPING[foundAirlineIcao].name;
                     }

                     if (airEl) airEl.textContent = displayAirlineName;
                     
                     supabaseClient.from('flights').update({ airline: displayAirlineName, airline_logo: airlineUrl }).eq('flight_id', flightId).then();
                     flight.airline = displayAirlineName; 
                     flight.airline_logo = airlineUrl;
                 }
             }

        } // <--- HIER WAR DIE FEHLENDE KLAMMER!
    } catch(e) {
        console.warn("Fehler beim Abrufen der Upcoming-Details:", e);
    }
};

window.searchFlightByRoute = async function() {
    const depRaw = document.getElementById('departure').value.trim().toUpperCase();
    const arrRaw = document.getElementById('arrival').value.trim().toUpperCase();
    const rawFlightNum = document.getElementById('flightNumber').value.replace(/\s/g, "").trim().toUpperCase();
    const dateInput = document.getElementById('flightDate').value;
    
    const todayStr = new Date().toISOString().split('T')[0];
    const targetDate = dateInput || todayStr;

    // --- SZENARIO A: NUR FLUGNUMMER (Der alte Autopilot-Weg) ---
    if (rawFlightNum && (!depRaw || !arrRaw)) {
        if (currentUserSubscription === "free") {
            openPremiumModal("autopilot");
            return;
        }
        await executeSmartSearch(rawFlightNum, targetDate, null, null);
        return;
    }

    // --- SZENARIO B & C: ROUTE IST BEKANNT ---
    if (!depRaw || !arrRaw) {
        showMessage(getTranslation("flightSearch.errorTitle") || "Fehler", "Bitte gib Flugnummer ODER Abflug und Zielort ein.", "error");
        return;
    }
    
    let depIcao = depRaw;
    let arrIcao = arrRaw;
    if (typeof window.getIcaoCode === 'function') {
        depIcao = await window.getIcaoCode(depRaw) || depRaw;
        arrIcao = await window.getIcaoCode(arrRaw) || arrRaw;
    }

    await executeSmartSearch(rawFlightNum, targetDate, depIcao, arrIcao);
};

// Die Gehirn-Funktion für die Suche
async function executeSmartSearch(flightNum, date, dep, arr) {
    const list = document.getElementById('flight-selector-list');
    const modal = document.getElementById('flight-selector-modal');
    const content = document.getElementById('fs-modal-content');
    
    // Wenn wir keine Flugnummer haben, zeigen wir das Listen-Modal!
    const showModal = !flightNum;
    
    if (showModal) {
        list.style.maxHeight = "60vh"; 
        list.style.overflowY = "auto"; 
        const modalTitleEl = content.querySelector('h3');
        modalTitleEl.textContent = getTranslation('flightSearch.loading') || 'Suche Flüge...';
        
        modal.classList.remove('hidden');
        setTimeout(() => { modal.classList.remove('opacity-0'); content.classList.remove('scale-95'); }, 10);
        
        list.innerHTML = `
            <div class="text-center p-8 text-slate-500">
                <span class="material-symbols-outlined animate-spin text-4xl mb-3 text-primary">sync</span>
                <p class="font-bold">${getTranslation('flightSearch.loading') || 'Suche Flüge...'}</p>
            </div>`;
    } else {
        // Direkte Suche -> Toast Message statt Fenster
        const btn = document.querySelector('button[onclick="searchFlightByRoute()"]');
        if (btn) btn.classList.add('animate-pulse');
    }

    try {
        // IATA zu ICAO Übersetzer für FlightAware
        let flightNumToFetch = flightNum;
        if (flightNum) {
            const iataMatch = flightNum.match(/^([A-Z]{2})(\d+)$/);
            if (iataMatch) {
                const iataCode = iataMatch[1];
                const digits = iataMatch[2];
                let foundIcao = null;
                if (window.AIRLINE_MAPPING) {
                    for (const [icao, data] of Object.entries(window.AIRLINE_MAPPING)) {
                        if (data.iata === iataCode) { foundIcao = icao; break; }
                    }
                }
                if (!foundIcao) {
                    const quickMap = { 'OA': 'OAW', 'LH': 'DLH', 'EW': 'EWG', 'XQ': 'SXS', 'LX': 'SWR', 'FR': 'RYR', 'U2': 'EZY', 'DE': 'CFG', 'SR': 'SDR', 'OS': 'AUA', 'KL': 'KLM', 'AF': 'AFR', 'BA': 'BAW', 'TK': 'THY', 'EK': 'UAE' };
                    foundIcao = quickMap[iataCode];
                }
                if (foundIcao) flightNumToFetch = foundIcao + digits;
            }
        }

        // URL bauen
        let url = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-flight?date=${date}`;
        if (flightNumToFetch) url += `&flight_number=${flightNumToFetch}`;
        if (dep) url += `&dep=${dep}`;
        if (arr) url += `&arr=${arr}`;

        const response = await fetch(url);
        const flights = await response.json();

        if (!Array.isArray(flights) || flights.length === 0) {
            // 🚀 FALLBACK FÜR HISTORISCHE FLÜGE (z.B. 2004):
            // Auch wenn FlightAware keinen Flug hat, lösen wir trotzdem die Flughäfen auf,
            // damit Distanz & Flugzeit berechnet werden und der User sofort speichern kann!
            const depRaw = document.getElementById('departure').value.trim().toUpperCase();
            const arrRaw = document.getElementById('arrival').value.trim().toUpperCase();
            if (depRaw.length === 3 && arrRaw.length === 3 && typeof showAirportDetails === 'function') {
                await showAirportDetails(depRaw, true);
                await showAirportDetails(arrRaw, true);
                if (typeof updateFlightDetails === 'function') updateFlightDetails();
            }

            if (showModal) {
            list.innerHTML = `<div class="text-center p-8 text-slate-500 font-bold">${getTranslation('flightSearch.noResults') || 'Keine Live-/Archivflüge gefunden. Du kannst den Flug aber direkt manuell speichern!'}</div>`;
        } else {
            showMessage(
                getTranslation("toast.infoTitle") || "Hinweis",
                getTranslation("flightSearch.noArchiveFallback") || "Keine Archivdaten bei FlightAware gefunden – Routendaten wurden berechnet, du kannst direkt speichern!",
                "info"
            );
        }
            return;
        }

        // --- SZENARIO A & C: Direkter Treffer (Flugnummer war bekannt) ---
        if (flightNum) {
            const bestMatch = flights[0]; // Wir nehmen direkt den ersten Treffer!
            
            let airlineName = "Unbekannt";
            const extractIcao = (val) => (typeof val === 'object' && val !== null) ? (val.code_icao || val.code || "") : (val || "");
            const foundAirlineIcao = bestMatch.airline_icao || extractIcao(bestMatch.operator) || bestMatch.carrier;
            
            if (foundAirlineIcao && window.AIRLINE_MAPPING && window.AIRLINE_MAPPING[foundAirlineIcao]) {
                airlineName = window.AIRLINE_MAPPING[foundAirlineIcao].name;
            } else if (foundAirlineIcao && typeof fetchAirlineName === 'function') {
                try { const fetchedAirline = await fetchAirlineName(foundAirlineIcao); if (fetchedAirline) airlineName = fetchedAirline.name; } catch (e) {}
            }

            // Wir feuern selectFoundFlight lautlos im Hintergrund ab!
            const encodedData = encodeURIComponent(JSON.stringify(bestMatch));
            selectFoundFlight(flightNum, encodedData, airlineName);
            
        } 
        // --- SZENARIO B: Nur Route bekannt -> Modal-Liste füllen ---
        else {
            list.innerHTML = flights.map(f => {
                const extractIcao = (val) => (typeof val === 'object' && val !== null) ? (val.code_icao || val.code || "") : (val || "");
                let foundAirlineIcao = f.airline_icao || extractIcao(f.operator) || f.carrier;
                let rawFlightNum = f.flight_number || f.ident || '';
                let flightDigits = rawFlightNum.toString().replace(/[^0-9]/g, ''); 
                let airlineName = (typeof foundAirlineIcao === 'string' && foundAirlineIcao) ? foundAirlineIcao : 'Unbekannte Airline';
                let dispFlightNum = f.ident || 'Unbekannt';
                
                if (foundAirlineIcao && window.AIRLINE_MAPPING && window.AIRLINE_MAPPING[foundAirlineIcao]) {
                    const mapped = window.AIRLINE_MAPPING[foundAirlineIcao];
                    airlineName = mapped.name;
                    if (flightDigits) dispFlightNum = mapped.iata + flightDigits; 
                }

                let timeStr = '--:--';
                const rawDepIso = f.dep_time_iso || f.scheduled_out || f.estimated_out;
                if (rawDepIso) {
                    const dateObj = new Date(rawDepIso);
                    timeStr = dateObj.getHours().toString().padStart(2, '0') + ':' + dateObj.getMinutes().toString().padStart(2, '0');
                }

                const flightDataAttr = encodeURIComponent(JSON.stringify(f)); 
                const safeAirlineName = airlineName.replace(/'/g, "\\'");

                return `
                <button type="button" onclick="selectFoundFlight('${dispFlightNum}', '${flightDataAttr}', '${safeAirlineName}')" 
                class="w-full text-left p-4 rounded-xl bg-surface-container-low dark:bg-slate-800 hover:bg-primary/10 transition border border-transparent hover:border-primary/30 flex justify-between items-center group mb-2">
                <div>
                    <div class="font-black text-lg text-on-surface dark:text-white group-hover:text-primary transition-colors">${dispFlightNum}</div>
                    <div class="text-xs font-bold text-slate-500 dark:text-slate-400">${airlineName}</div>
                </div>
                <div class="text-right">
                    <div class="font-black text-primary text-lg">${timeStr}</div>
                    <div class="text-xs font-bold text-slate-500 dark:text-slate-400">Abflug</div>
                </div>
                </button>
                `;
            }).join('');
            
            const modalTitleEl = content.querySelector('h3');
            modalTitleEl.textContent = 'Gefundene Flüge';
        }

    } catch (err) {
        console.error("SmartSearch Error:", err);
        if (showModal) list.innerHTML = `<div class="text-center p-8 text-red-500 font-bold">Fehler bei der Abfrage.</div>`;
        else showMessage("Fehler", "Fehler bei der Abfrage.", "error");
    } finally {
        const btn = document.querySelector('button[onclick="searchFlightByRoute()"]');
        if (btn) btn.classList.remove('animate-pulse');
    }
}

window.selectFoundFlight = async function(flightNum, encodedData, airlineNameStr) {
    try {
        const f = JSON.parse(decodeURIComponent(encodedData));

        const extractIata = (val) => {
            if (typeof val === 'object' && val !== null) return val.code_iata || val.code_icao || val.code || "";
            if (typeof val === 'string') return val;
            return "";
        };

        const depIata = f.dep_iata || extractIata(f.origin);
        const arrIata = f.arr_iata || extractIata(f.destination);
        const aircraftModel = (typeof f.aircraft_type === 'object' && f.aircraft_type !== null) ? f.aircraft_type.code : (f.aircraft_type || f.aircraft || f.type || "");

        // --- FELDER BEFÜLLEN ---
        if (depIata) document.getElementById("departure").value = depIata.substring(0,3);
        if (arrIata) document.getElementById("arrival").value = arrIata.substring(0,3);
        
        document.getElementById("aircraftType").value = aircraftModel || "";
        document.getElementById("flightNumber").value = flightNum;
        document.getElementById("airline").value = airlineNameStr || "";
        
        // 🚀 NEU: Registrierung (reg) sicher auslesen und befüllen!
        const reg = f.registration || f.reg || "";
        document.getElementById("registration").value = reg;
        
        const targetDate = document.getElementById('flightDate').value || new Date().toISOString().split('T')[0];
        document.getElementById("flightDate").value = targetDate;

        // --- ZEITSTEMPEL ---
        const schedDepIso = f.dep_time_iso || f.scheduled_out || f.estimated_out;
        const schedArrIso = f.arr_time_iso || f.scheduled_in || f.estimated_in;
        const calcDepTs = schedDepIso ? Math.floor(new Date(schedDepIso).getTime()/1000) : null;
        const calcArrTs = schedArrIso ? Math.floor(new Date(schedArrIso).getTime()/1000) : null;

        let finalStatus = f.status || "scheduled";
        if (targetDate < new Date().toISOString().split('T')[0]) finalStatus = "archived";

        window.tempSelectedFlightData = {
            dep_time_ts: f.dep_time_ts || calcDepTs,
            arr_time_ts: f.arr_time_ts || calcArrTs,
            dep_estimated_ts: f.dep_estimated_ts || calcDepTs,
            arr_estimated_ts: f.arr_estimated_ts || calcArrTs,
            dep_terminal: f.dep_terminal || null,
            dep_gate: f.dep_gate || null,
            arr_terminal: f.arr_terminal || null,
            arr_gate: f.arr_gate || null,
            status: finalStatus,
            fa_flight_id: f.fa_flight_id || f.ident || null,
            fa_duration_minutes: f.fa_duration_minutes || null,
            gps_track: null
        };

        // UI & Cache Updates
        if (typeof showAirportDetails === 'function') {
            await showAirportDetails(depIata, true); 
            await showAirportDetails(arrIata, true);
        }
        if (typeof updateFlightDetails === 'function') {
            updateFlightDetails();
        }

        // 🚀 NEU: Foto-Suche direkt anstoßen (wie im alten Autopiloten)
        if (reg && typeof fetchAircraftPhoto === 'function') {
            const photoData = await fetchAircraftPhoto(reg);
            if (photoData) {
                currentPlanespottersData = photoData;
                const previewImg = document.getElementById('planespotters-img');
                const previewCredit = document.getElementById('planespotters-credit');
                const previewContainer = document.getElementById('planespotters-preview');
                
                if (previewImg && previewCredit && previewContainer) {
                    previewImg.src = photoData.url;
                    previewCredit.textContent = photoData.photographer || "Planespotters";
                    previewContainer.classList.remove('hidden');
                }
            }
        }

        if (typeof showMessage === 'function') {
            showMessage(
                getTranslation("toast.successTitle") || "Erfolg",
                getTranslation("toast.flightSuccessMsg") || "Flugdaten wurden übernommen!",
                "success"
            );
        }

    } catch (e) {
        console.error("Fehler beim Übernehmen der Flugdaten:", e);
        if (typeof showMessage === 'function') {
            showMessage(
                getTranslation("toast.errorTitle") || "Fehler",
                getTranslation("toast.flightErrorMsg") || "Flugdaten konnten nicht übernommen werden!",
                "error"
            );
        }
    } finally {
        // 🚀 BUGHUNT FIX: Modal wird jetzt *ganz am Ende* immer zuverlässig geschlossen!
        if (typeof closeFlightSelector === 'function') closeFlightSelector();
    }
};

function closeFlightSelector() {
    const modal = document.getElementById('flight-selector-modal');
    const content = document.getElementById('fs-modal-content');
    modal.classList.add('opacity-0');
    content.classList.add('scale-95');
    setTimeout(() => modal.classList.add('hidden'), 300);
}

// ==========================================
// FILTER & TOOLS MODAL LOGIC
// ==========================================
window.openFilterModal = function() {
    const modal = document.getElementById('filter-tools-modal');
    const content = document.getElementById('ft-modal-content');
    
    modal.classList.remove('hidden');
    // Mini-Verzögerung für flüssige Animation
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        content.classList.remove('scale-95');
    }, 10);
};

window.closeFilterModal = function() {
    const modal = document.getElementById('filter-tools-modal');
    const content = document.getElementById('ft-modal-content');
    
    modal.classList.add('opacity-0');
    content.classList.add('scale-95');
    
    // Warten bis Animation beendet ist, dann verstecken
    setTimeout(() => {
        modal.classList.add('hidden');
    }, 300);
};

window.openMapAndCloseModal = function() {
    // 1. Modal aus dem Weg räumen
    closeFilterModal();
    
    // 2. Die 2D-Karte finden und aufklappen
    const mapDetails = document.getElementById('last-flight-map-details');
    if (mapDetails) {
        mapDetails.open = true;
        
        // 3. Leaflet-Karte nach kurzer Animations-Pause aktualisieren,
        // damit sie nicht grau bleibt oder kaputt aussieht
        setTimeout(() => {
            if (typeof window.map !== 'undefined' && window.map !== null) {
                window.map.invalidateSize();
            }
        }, 350); // Wartet 350ms, bis das Aufklappen optisch beendet ist
    }
};

// ==========================================
// PLUS BUTTON MODAL LOGIC
// ==========================================
window.openAddMenu = function() {
    const modal = document.getElementById('add-action-modal');
    const content = document.getElementById('add-modal-content');
    modal.classList.remove('hidden');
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
    }, 300);
};

// ==========================================
// RADAR TAB: EMPTY STATE SCHIEDSRICHTER
// ==========================================
window.checkRadarEmptyState = function() {
    const emptyState = document.getElementById('radar-empty-state');
    const liveContainer = document.getElementById('live-flight-widget');
    const upcomingContainer = document.getElementById('upcoming-flights-container');
    
    if (emptyState && liveContainer && upcomingContainer) {
        // 🚀 BUGHUNT FIX: Prüft nun auch, ob das Widget per "display: none" (unsere Brechstange) versteckt wurde!
        const isLiveVisible = !liveContainer.classList.contains('hidden') && liveContainer.style.display !== 'none';
        
        // Prüfen ob die Upcoming-Liste aktiv ist (sichtbar UND hat Inhalt)
        const isUpcomingVisible = !upcomingContainer.classList.contains('hidden') && upcomingContainer.children.length > 0;
        
        // Wenn mindestens eins von beidem etwas anzeigt, verstecke dein Platzhalter-Modal!
        if (isLiveVisible || isUpcomingVisible) {
            emptyState.classList.add('hidden');
        } else {
            // Screen ist komplett leer -> Zeige dein schickes Modal!
            emptyState.classList.remove('hidden');
        }
    }
};

// ==========================================
// 🚀 DATA FEATURE: SILENT POST-FLIGHT SYNC
// ==========================================
window.silentPostFlightSync = async function(allFlights) {
    if (!allFlights || allFlights.length === 0) return;

    const now = new Date();
    const todayStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');

    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(now.getDate() - 7);
    const sevenDaysAgoStr = sevenDaysAgo.getFullYear() + '-' + String(sevenDaysAgo.getMonth() + 1).padStart(2, '0') + '-' + String(sevenDaysAgo.getDate()).padStart(2, '0');

    // Kandidaten: Letzte 7 Tage ohne GPS-Track (für heute nur, wenn bereits gelandet/archiviert)
    const candidates = allFlights.filter(f => {
        const fDate = f.date || f.flightDate || f.flight_date;
        if (!fDate || fDate < sevenDaysAgoStr || fDate > todayStr) return false;
        if (fDate === todayStr && f.status !== 'landed' && f.status !== 'archived') return false;
        if (f.gps_track && f.gps_track.length > 1) return false;

        const fId = f.id || f.flight_id;
        if (localStorage.getItem(`gps_sync_tried_${fId}`) === todayStr) return false;

        return Boolean(f.flightNumber || f.fa_flight_id);
    });

    if (candidates.length === 0) return;

    console.log(`🔄 Starte Silent-Sync für ${candidates.length} Flüge ohne GPS-Track...`, candidates);

    // Max. 3 Flüge pro App-Start nachladen, um API-Quotas zu schonen
    for (const flight of candidates.slice(0, 3)) {
        const fId = flight.id || flight.flight_id;
        localStorage.setItem(`gps_sync_tried_${fId}`, todayStr);

        try {
            let faId = flight.fa_flight_id || null;
            let updates = {};

            if (!faId && flight.flightNumber) {
                const cleanFlightNum = flight.flightNumber.toString().replace(/\s+/g, '').toUpperCase();
                const response = await fetch(`${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-flight?flight_number=${cleanFlightNum}&date=${flight.date}&dep=${flight.departure}&arr=${flight.arrival}`);
                if (response.ok) {
                    const flightsArray = await response.json();
                    if (flightsArray && flightsArray.length > 0) {
                        const data = flightsArray[0];
                        if (data.fa_flight_id) {
                            faId = data.fa_flight_id;
                            updates.fa_flight_id = faId;
                        }
                        if (data.actual_out) updates.dep_actual_ts = Math.floor(new Date(data.actual_out).getTime() / 1000);
                        if (data.actual_in || data.actual_on) updates.arr_actual_ts = Math.floor(new Date(data.actual_in || data.actual_on).getTime() / 1000);
                        if (data.fa_duration_minutes) {
                            updates.fa_duration_minutes = data.fa_duration_minutes;
                            updates.time = null;
                        }
                    }
                }
            }

            if (faId) {
                const trackRes = await fetch(`${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-track?fa_flight_id=${encodeURIComponent(faId)}`);
                if (trackRes.ok) {
                    const trackData = await trackRes.json();
                    if (trackData.positions && trackData.positions.length > 1) {
                        updates.gps_track = trackData.positions
                            .filter(p => p.latitude && p.longitude)
                            .map(p => [p.latitude, p.longitude]);
                    }
                }
            }

            if (Object.keys(updates).length > 0 && typeof supabaseClient !== 'undefined') {
                await supabaseClient.from('flights').update(updates).eq('flight_id', fId);
                Object.assign(flight, updates);
                console.log(`✅ Silent-Sync erfolgreich für Flug ${flight.flightNumber || fId}!`);
            }
        } catch (e) {
            console.warn("Silent Sync fehlgeschlagen für", flight, e);
        }
    }
};

// ==========================================
// 🚀 BUGHUNT FIX: MODAL OVERRIDES (FINAL)
// Dieser Block überschreibt alle vorherigen kaputten Modal-Funktionen!
// ==========================================

window.openAddMenu = function() {
    const modal = document.getElementById('add-action-modal');
    const content = document.getElementById('add-modal-content');
    modal.classList.remove('hidden');
    modal.classList.add('flex'); // <-- Das fehlte und zentriert das Modal!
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
        modal.classList.remove('flex'); 
    }, 300);
};

window.openAddFlightModal = function() {
    const modal = document.getElementById('add-flight-modal');
    const content = document.getElementById('add-flight-modal-content');
    modal.classList.remove('hidden');
    modal.classList.add('flex'); // <-- Zentriert das Flug-Formular!
    setTimeout(() => {
        modal.classList.remove('opacity-0');
        if (content) {
            if (window.innerWidth < 640) {
                content.classList.remove('translate-y-full');
            } else {
                content.classList.remove('scale-95'); // Fährt sanft am PC ein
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

// =========================================================
// 📡 LIVE FLUGHAFEN RADAR (Mit Smart-Cache & Throttle)
// =========================================================

let currentRadarType = 'arrivals';
let radarDataCache = {}; 
const RADAR_CACHE_TTL = 60000; // 60 Sekunden Schutz-Zeitraum pro Suchanfrage

function setRadarType(type) {
    currentRadarType = type;
    
    // UI Update für die Toggle-Buttons
    const btnArr = document.getElementById('btn-radar-arr');
    const btnDep = document.getElementById('btn-radar-dep');
    
    if(type === 'arrivals') {
        btnArr.className = "flex-1 py-2 text-sm font-bold rounded-lg bg-primary/10 text-primary dark:bg-indigo-900/30 dark:text-indigo-400 transition";
        btnDep.className = "flex-1 py-2 text-sm font-bold rounded-lg text-on-surface/50 hover:text-on-surface dark:text-slate-400 dark:hover:text-white transition";
    } else {
        btnDep.className = "flex-1 py-2 text-sm font-bold rounded-lg bg-primary/10 text-primary dark:bg-indigo-900/30 dark:text-indigo-400 transition";
        btnArr.className = "flex-1 py-2 text-sm font-bold rounded-lg text-on-surface/50 hover:text-on-surface dark:text-slate-400 dark:hover:text-white transition";
    }
    
    // 🚀 BUGHUNT FIX: Keine sture Längen-Prüfung mehr!
    // Solange mindestens 3 Zeichen im Feld stehen (egal ob "DRS" oder "Dresden (DRS)"), 
    // feuern wir die Suche ab. Das smarte Herausfiltern übernimmt 'loadAirportRadar' von selbst.
    const input = document.getElementById('radar-airport-input').value.trim();
    if(input.length >= 3) {
        loadAirportRadar();
    }
}

async function loadAirportRadar() {
    const inputEl = document.getElementById('radar-airport-input');
    let rawInput = inputEl.value.trim();
    const listEl = document.getElementById('radar-results-list');

    if (!rawInput) return;

    // 🚀 UX FIX 2a: Wenn im Feld schon "Dresden (DRS)" steht, klammern wir "DRS" sicher heraus
    const bracketMatch = rawInput.match(/\(([A-Z]{3,4})\)$/i);
    if (bracketMatch) {
        rawInput = bracketMatch[1]; 
    }

    let targetIata = rawInput.toUpperCase();

    // 🚀 UX FIX 2b: Wir prüfen, was der Nutzer eingegeben hat und machen es "schön"
    if (targetIata.length !== 3 && targetIata.length !== 4) {
        if (typeof findAirport === 'function') {
            const foundAirport = findAirport(rawInput);
            if (foundAirport && (foundAirport.iata || foundAirport.code || foundAirport.icao)) {
                targetIata = (foundAirport.iata || foundAirport.code || foundAirport.icao).toUpperCase();
                // Direkt "Stadt/Name (CODE)" ins Feld schreiben!
                inputEl.value = `${foundAirport.name} (${targetIata})`; 
            } else {
                showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("toastRadar.airportNotDetermined") || "Flughafen konnte nicht ermittelt werden.", "error");
                return;
            }
        } else {
            showMessage(getTranslation("toast.errorTitle") || "Fehler", getTranslation("toastRadar.selectFromList") || "Bitte wähle den Flughafen aus der Liste aus.", "error");
            return;
        }
    } else {
        // Auch wenn der Nutzer faul war und nur "DRS" getippt (oder per Autocomplete geklickt) hat:
        // Wir suchen kurz den Namen und formatieren das Feld schick als "Dresden (DRS)"!
        if (typeof findAirport === 'function') {
            const foundAirport = findAirport(targetIata);
            if (foundAirport && foundAirport.name) {
                inputEl.value = `${foundAirport.name} (${targetIata})`;
            } else {
                inputEl.value = targetIata; // Fallback, falls wir den Namen nicht kennen
            }
        }
    }

    const iata = targetIata;
    const cacheKey = `${iata}_${currentRadarType}`;
    const now = Date.now();

    const isPro = (typeof currentUserSubscription !== 'undefined' && currentUserSubscription === "pro");

    // 🔒 FREE-LIMIT: Maximal 1 gewählter Flughafen pro Kalendertag
    if (!isPro) {
        const todayStr = new Date().toISOString().split('T')[0];
        const savedLimit = JSON.parse(localStorage.getItem('aviosphere_free_radar_day') || '{}');

        if (savedLimit.date === todayStr && savedLimit.iata && savedLimit.iata !== iata) {
            // Nutzer versucht heute einen ZWEITEN Flughafen abzufragen
            showMessage(
                getTranslation("premium.title") || "PRO Feature 🚀", 
                (getTranslation("premium.radarLimitFree") || "Im Free-Tarif kannst du pro Tag nur 1 Flughafen live beobachten ({iata}). Upgrade auf PRO für unbegrenztes Radar aller Airports!").replace("{iata}", savedLimit.iata), 
                "info"
            );
            if (typeof openPremiumModal === 'function') {
                openPremiumModal('default');
            }
            return;
        }

        // Erster Flughafen des Tages: Merken
        if (savedLimit.date !== todayStr || !savedLimit.iata) {
            localStorage.setItem('aviosphere_free_radar_day', JSON.stringify({ date: todayStr, iata: iata }));
        }
    }
    
    // 🛡️ BUGHUNT & KOSTENSCHUTZ: Der intelligente Cache
    if (radarDataCache[cacheKey] && (now - radarDataCache[cacheKey].timestamp < RADAR_CACHE_TTL)) {
        console.log(`📡 Lade ${cacheKey} aus dem lokalen Cache (spart API-Calls!)...`);
        renderRadarFlights(radarDataCache[cacheKey].data, iata);
        
        const remaining = Math.ceil((RADAR_CACHE_TTL - (now - radarDataCache[cacheKey].timestamp)) / 1000);
        showMessage(
            getTranslation("toastRadar.dataUpToDate") || "Daten aktuell", 
            (getTranslation("toastRadar.radarCooldown") || "Signale für {iata} wurden gerade erst abgerufen. Ein erneuter Such-Ping ist in {remaining}s möglich.")
                .replace("{iata}", iata)
                .replace("{remaining}", remaining), 
            "info"
        );
        return;
    }

    // Lade-Animation anzeigen
    listEl.innerHTML = `
        <div class="flex flex-col items-center justify-center py-12 text-center opacity-70">
            <div class="w-8 h-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin mb-4"></div>
            <p class="font-bold text-sm">${(getTranslation("airportRadar.loading") || "Fange Radar-Signale für {iata} auf...").replace("{iata}", iata)}</p>
        </div>
    `;

    try {
        const response = await fetch(`${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-airport?airport=${iata}&type=${currentRadarType}`);
        
        if (!response.ok) {
            throw new Error(`API Fehler: ${response.status}`);
        }

        const rawText = await response.text();
        if (!rawText || rawText.trim() === "") {
            throw new Error("Leere Daten vom Radar-Server erhalten (möglicher API-Timeout).");
        }
        
        const flights = JSON.parse(rawText);
        
        radarDataCache[cacheKey] = {
            timestamp: now,
            data: flights
        };

        renderRadarFlights(flights, iata);

    } catch (error) {
        console.error("Radar Fetch Error:", error);
        listEl.innerHTML = `
            <div class="flex flex-col items-center justify-center py-12 text-center px-4 bg-red-500/10 rounded-[2rem] border border-red-500/20">
                <span class="material-symbols-outlined text-4xl mb-4 text-red-500">signal_disconnected</span>
                <p class="font-bold text-sm text-red-500">${getTranslation("airportRadar.errorTitle") || "Radar-Verbindung fehlgeschlagen."}</p>
                <p class="text-xs mt-2 text-on-surface/60 dark:text-slate-400">${getTranslation("airportRadar.errorDesc") || "Prüfe den Flughafen-Code oder versuche es später noch einmal."}</p>
            </div>
        `;
    }
}

window.renderRadarFlights = function(flights, airportIata) {
    const listEl = document.getElementById('radar-results-list');
    
    if (!flights || flights.length === 0) {
        listEl.innerHTML = `
            <div class="flex flex-col items-center justify-center py-12 text-center opacity-50 px-4 bg-surface-container-lowest dark:bg-slate-800 rounded-[2rem] border border-dashed border-outline-variant/30 dark:border-slate-700">
                <span class="material-symbols-outlined text-4xl mb-4">flight_off</span>
                <p class="font-bold text-sm">${getTranslation("airportRadar.noFlights") || "Keine aktuellen Flüge gefunden."}</p>
            </div>
        `;
        return;
    }

    // Wir speichern die Liste global, damit wir später darauf zugreifen können!
    window.currentAirportRadarFlights = flights;

    let html = '';
    
    flights.forEach((f, index) => {
        // 1. Zeiten & Status prüfen
        let mainTimeStr = "--:--";
        let subTimeStr = "";
        let subTimeLabel = "";

        if (f.scheduled_time) {
            const sd = new Date(f.scheduled_time);
            mainTimeStr = sd.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
            
            const compareTime = f.actual_time || f.estimated_time;
            if (compareTime) {
                const cd = new Date(compareTime);
                const compareStr = cd.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
                
                if (mainTimeStr !== compareStr) {
                    subTimeStr = compareStr;
                    subTimeLabel = f.actual_time 
                        ? (getTranslation("airportRadar.timeActual") || "Tatsächlich") 
                        : (getTranslation("airportRadar.timeEstimated") || "Erwartet");
                    
                    if (cd.getTime() > sd.getTime() + 60000) {
                        subTimeStr = `<span class="text-red-500 font-bold">${compareStr}</span>`;
                    }
                }
            }
        } else if (f.actual_time || f.estimated_time) {
            const d = new Date(f.actual_time || f.estimated_time);
            mainTimeStr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
        }

        // 2. Status-Farben
        let statusColor = "bg-slate-500 dark:bg-slate-700";
        let statusText = getTranslation("airportRadar.statusScheduled") || "Geplant";
        let statusIcon = "schedule";
        const rawStatus = (f.status || "").toLowerCase();

        if (rawStatus.includes('cancel')) {
            statusColor = "bg-red-500";
            statusText = getTranslation("airportRadar.statusCancelled") || "Annulliert";
            statusIcon = "cancel";
        } else if (rawStatus.includes('land') || rawStatus.includes('arriv') || (rawStatus.includes('taxii') && currentRadarType === 'arrivals')) {
            statusColor = "bg-emerald-500";
            statusText = getTranslation("airportRadar.statusLanded") || "Gelandet";
            statusIcon = "flight_land";
        } else if (rawStatus.includes('taxii') && currentRadarType === 'departures') {
            // 🚀 NEU: Eigener, präziser Status für rollende Abflüge!
            statusColor = "bg-cyan-600";
            statusText = getTranslation("airportRadar.statusTaxiing") || "Rollt";
            statusIcon = "airport_shuttle";
        } else if (rawStatus.includes('en route') || rawStatus.includes('departed')) {
            statusColor = "bg-blue-500";
            statusText = getTranslation("airportRadar.statusInAir") || "In der Luft";
            statusIcon = "flight_takeoff";
        } else if (rawStatus.includes('gate') || rawStatus.includes('sched')) {
            statusColor = "bg-amber-500";
            statusText = getTranslation("airportRadar.statusScheduled") || "Geplant";
            statusIcon = "schedule";
        }

        // 3. Airline Daten zähmen
        const orig = (f.origin && f.origin !== "null") ? f.origin : "N/A";
        const dest = (f.destination && f.destination !== "null") ? f.destination : "N/A";
        const safeFlightNum = String(f.flight_number || f.ident || "Privatflug");

        let iconContent = '<span class="text-lg">✈️️</span>';
        let isPrivate = false;

        if (safeFlightNum !== "Privatflug") {
            if (safeFlightNum.includes('-') || safeFlightNum.length > 7) {
                iconContent = '<span class="text-lg">🛩️</span>'; 
                isPrivate = true;
            } else {
                // 🚀 BUGHUNT FIX: Greift 3 Buchstaben (z.B. UAE) ODER 2 Buchstaben/Zahlen (z.B. U2, 4Y)
                const match = safeFlightNum.match(/^([A-Za-z]{3}|[A-Za-z0-9]{2})/);
                if (match) {
                    const prefix = match[1].toUpperCase();
                    let airlineIata = prefix;
                    let customLogo = null;
                    
                    if (prefix.length === 3 && typeof window.AIRLINE_MAPPING !== 'undefined' && window.AIRLINE_MAPPING[prefix]) {
                        airlineIata = window.AIRLINE_MAPPING[prefix].iata;
                        customLogo = window.AIRLINE_MAPPING[prefix].logo || null;
                    }
                    
                    const logoSrc = customLogo || `https://images.kiwi.com/airlines/128x128/${airlineIata}.png`;

                    iconContent = `<img src="${logoSrc}" class="w-7 h-7 object-contain" onerror="this.onerror=null; this.outerHTML='<span class=\\'text-lg\\'>✈️</span>'">`;
                } else {
                    iconContent = `<span class="text-lg text-primary dark:text-indigo-400">${safeFlightNum.substring(0, 2)}</span>`;
                }
            }
        }

        const origDisplay = currentRadarType === 'arrivals' && f.origin_name ? `${f.origin_name} (${orig})` : orig;
        const destDisplay = currentRadarType === 'departures' && f.destination_name ? `${f.destination_name} (${dest})` : dest;

        const routeText = currentRadarType === 'arrivals' 
            ? `${origDisplay} &rarr; <strong>${airportIata}</strong>` 
            : `<strong>${airportIata}</strong> &rarr; ${destDisplay}`;

        // 4. KUGELSICHERES HTML
        html += `
            <details class="bg-surface-container-lowest dark:bg-slate-800 rounded-2xl shadow-sm border border-outline-variant/20 dark:border-slate-700 group transition-all duration-300">
                <summary class="list-none cursor-pointer p-4 flex flex-col gap-3 outline-none">
                    
                    <!-- OBERER TEIL (Logo & Status) -->
                    <div class="flex justify-between items-start">
                        <div class="flex items-center gap-3">
                            <div class="w-10 h-10 rounded-xl bg-surface-container-low dark:bg-slate-900 flex items-center justify-center border border-outline-variant/10 font-black text-primary dark:text-indigo-400 text-lg shadow-inner shrink-0">
                                ${iconContent}
                            </div>
                            <div>
                                <h4 class="font-display font-black text-on-surface dark:text-white leading-tight ${isPrivate ? 'text-sm' : ''}">${safeFlightNum}</h4>
                                <p class="text-[10px] uppercase tracking-widest font-bold text-on-surface/50 dark:text-slate-400">${f.aircraft_type === 'N/A' ? 'Unbekannt' : f.aircraft_type}</p>
                            </div>
                        </div>
                        <div class="flex flex-col items-end gap-1.5 shrink-0">
                            <div class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-white px-2 py-1 rounded-full ${statusColor}">
                                <span class="material-symbols-outlined text-[12px]">${statusIcon}</span> ${statusText}
                            </div>
                            <span class="material-symbols-outlined text-on-surface/30 group-open:rotate-180 transition-transform duration-300 text-sm">keyboard_arrow_down</span>
                        </div>
                    </div>
                    
                    <!-- UNTERER TEIL (Route, Zeiten & Button) -->
                    <div class="flex justify-between items-center bg-surface-container-low dark:bg-slate-900/50 p-3 rounded-xl border border-outline-variant/10 dark:border-white/5 mt-1">
                        <div class="text-sm font-medium text-on-surface/80 dark:text-slate-300 pb-1 flex-1 pr-2">
                            ${routeText}
                        </div>
                        
                        <div class="flex items-center gap-3 shrink-0">
                            <div class="text-right">
                                <p class="text-[9px] uppercase tracking-widest font-bold text-on-surface/40 dark:text-slate-500 mb-0.5">${getTranslation("airportRadar.statusScheduled") || "Geplant"}</p>
                                <p class="font-black text-lg text-on-surface dark:text-white leading-none">${mainTimeStr}</p>
                                ${subTimeStr ? `<p class="text-[10px] font-bold mt-1 text-on-surface/60 dark:text-slate-400 uppercase tracking-widest">${subTimeLabel}:${subTimeStr}</p>` : ''}
                            </div>
                            
                            <!-- 🚀 BUGHUNT FIX: Expliziter window-Aufruf, Pointer-Events und Z-Index! -->
                            <button type="button" onclick="window.takeoverFlightFromLiveBoard(${index}, event)" 
                                    class="flex items-center justify-center w-10 h-10 shrink-0 rounded-full bg-primary/10 text-primary hover:bg-primary hover:text-white transition-colors shadow-sm group relative z-10 pointer-events-auto"
                                    title="Flug in Logbuch übernehmen">
                                <span class="material-symbols-outlined text-[20px] group-hover:scale-110 transition-transform">add_task</span>
                            </button>
                        </div>
                    </div>
                </summary>
                
                <!-- AUSKLAPP-DETAILS (Wetter, Terminal, Gate) -->
                <div class="p-4 border-t border-outline-variant/10 dark:border-slate-700/50 bg-surface-container-low/30 dark:bg-slate-900/30 flex flex-col gap-4">
                    <div class="grid grid-cols-2 gap-3">
                        <div class="bg-surface-container-lowest dark:bg-slate-800 p-3 rounded-xl border border-outline-variant/10 shadow-sm">
                            <p class="text-[9px] uppercase tracking-widest font-bold text-on-surface/50 dark:text-slate-400 mb-1">${getTranslation("weather.departure") || "Abflug"} (${f.origin_name || orig})</p>
                            <p class="text-sm font-bold text-on-surface dark:text-white">${(getTranslation("airportRadar.termGate") || "Term. {terminal} | Gate {gate}").replace("{terminal}", f.dep_terminal || "-").replace("{gate}", f.dep_gate || "-")}</p>
                        </div>
                        <div class="bg-surface-container-lowest dark:bg-slate-800 p-3 rounded-xl border border-outline-variant/10 shadow-sm">
                            <p class="text-[9px] uppercase tracking-widest font-bold text-on-surface/50 dark:text-slate-400 mb-1">${getTranslation("weather.arrival") || "Ankunft"} (${f.destination_name || dest})</p>
                            <p class="text-sm font-bold text-on-surface dark:text-white">${(getTranslation("airportRadar.termGate") || "Term. {terminal} | Gate {gate}").replace("{terminal}", f.arr_terminal || "-").replace("{gate}", f.arr_gate || "-")}</p>
                            ${currentRadarType === 'arrivals' ? `<p class="text-[10px] font-bold text-primary mt-1">${(getTranslation("airportRadar.baggage") || "Gepäckband: {baggage}").replace("{baggage}", f.baggage_claim || (getTranslation("airportRadar.tbd") || "TBD"))}</p>` : ''}
                        </div>
                    </div>
                </div>
            </details>
        `;
    });

    listEl.innerHTML = html;
};

window.takeoverFlightFromLiveBoard = async function(index, ev) { 
    // 1. Klick hart vom Akkordeon abkoppeln
    if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
    }

    // 2. PRO-Check
    let subStatus = "free";
    if (typeof currentUserSubscription !== 'undefined') {
        subStatus = currentUserSubscription.toLowerCase();
    }
    
    if (subStatus !== "pro" && subStatus !== "lifetime") {
        if (typeof openPremiumModal === 'function') openPremiumModal();
        return;
    }

    try {
        // 3. Rohdaten abgreifen
        const f = window.currentAirportRadarFlights ? window.currentAirportRadarFlights[index] : null;
        if (!f) return;

        // 4. Modals steuern (Formular öffnet sich sofort für flüssige UX)
        if (typeof closeAddMenu === 'function') closeAddMenu();
        if (typeof openAddFlightModal === 'function') openAddFlightModal();

        // 5. Codes sicher entpacken
        const extractCode = (val) => {
            if (typeof val === 'object' && val !== null) return val.code_iata || val.code_icao || val.code || "";
            if (typeof val === 'string') return val;
            return "";
        };

        const depIata = extractCode(f.origin) || "";
        const arrIata = extractCode(f.destination) || "";
        const aircraft = (f.aircraft_type && typeof f.aircraft_type === 'object') ? f.aircraft_type.code : (f.aircraft_type || "");
        
        let rawFlightNum = String(f.ident || f.flight_number || "");
        let airlineIcao = (f.airline_icao || extractCode(f.operator) || f.carrier || "").toUpperCase();
        
        if (!airlineIcao && rawFlightNum) {
            const match = rawFlightNum.match(/^([A-Za-z]{3}|[A-Za-z0-9]{2})/);
            if (match) airlineIcao = match[1].toUpperCase();
        }

        let airlineName = airlineIcao;
        let displayFlightNum = rawFlightNum;

        if (airlineIcao && window.AIRLINE_MAPPING && window.AIRLINE_MAPPING[airlineIcao]) {
            airlineName = window.AIRLINE_MAPPING[airlineIcao].name;
            const digits = rawFlightNum.replace(/[^0-9]/g, '');
            if (digits && window.AIRLINE_MAPPING[airlineIcao].iata) {
                displayFlightNum = window.AIRLINE_MAPPING[airlineIcao].iata + digits;
            }
        }

        const reg = f.registration || f.reg || "";

        // 6. Felder im Formular befüllen
        document.getElementById("flightNumber").value = displayFlightNum;
        document.getElementById("departure").value = depIata;
        document.getElementById("arrival").value = arrIata;
        document.getElementById("airline").value = airlineName;
        document.getElementById("registration").value = reg;
        
        if (aircraft && aircraft !== "N/A" && aircraft !== "Unbekannt") {
            document.getElementById("aircraftType").value = aircraft;
        }

        const targetDateIso = f.scheduled_out || f.scheduled_off || f.scheduled_time || f.estimated_time;
        const targetDateStr = targetDateIso ? new Date(targetDateIso).toISOString().split('T')[0] : new Date().toISOString().split('T')[0];
        document.getElementById("flightDate").value = targetDateStr;

        // ================================================================
        // 🚀 BUGHUNT FIX: FLIGHT-AWARE ID UPGRADE FÜR PUSH-ALERTS!
        // ================================================================
        let finalFaId = f.fa_flight_id || f.flight_id || f.ident || rawFlightNum || null;
        
        // Wenn die ID keinen Bindestrich hat (also nur "BEL2648" ist statt "BEL2648-1728..."), 
        // holt sich die App im Hintergrund blitzschnell die richtige, lange ID für diesen Tag!
        if (finalFaId && !finalFaId.includes('-') && depIata && arrIata) {
            try {
                const url = `${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/fetch-fa-flight?flight_number=${finalFaId}&date=${targetDateStr}&dep=${depIata}&arr=${arrIata}`;
                const res = await fetch(url);
                if (res.ok) {
                    const upgradeData = await res.json();
                    if (upgradeData && upgradeData.length > 0 && upgradeData[0].fa_flight_id) {
                        finalFaId = upgradeData[0].fa_flight_id;
                        console.log("🔧 Alert-ID erfolgreich upgegradet auf:", finalFaId);
                    }
                }
            } catch(e) {
                console.warn("Konnte lange FA-ID nicht nachladen", e);
            }
        }

        const tsOut = f.scheduled_out || f.scheduled_time;
        const tsIn = f.scheduled_in || f.scheduled_time; 
        const tsEstOut = f.estimated_out || f.actual_out || f.estimated_time || f.actual_time || tsOut;
        const tsEstIn = f.estimated_in || f.actual_in || f.estimated_time || f.actual_time || tsIn;
        
        window.tempSelectedFlightData = {
            dep_time_ts: tsOut ? Math.floor(new Date(tsOut).getTime()/1000) : null,
            arr_time_ts: tsIn ? Math.floor(new Date(tsIn).getTime()/1000) : null,
            dep_estimated_ts: tsEstOut ? Math.floor(new Date(tsEstOut).getTime()/1000) : null,
            arr_estimated_ts: tsEstIn ? Math.floor(new Date(tsEstIn).getTime()/1000) : null,
            dep_terminal: f.origin_terminal || f.dep_terminal || null,
            dep_gate: f.origin_gate || f.dep_gate || null,
            arr_terminal: f.destination_terminal || f.arr_terminal || null,
            arr_gate: f.destination_gate || f.arr_gate || null,
            status: targetDateStr < new Date().toISOString().split('T')[0] ? "archived" : "scheduled",
            
            fa_flight_id: finalFaId, // 👈 Die aufgewertete ID mit Zeitstempel!
            
            gps_track: null
        };
        // ================================================================

        // Flughafendaten lautlos cachen & Metriken berechnen
        if (depIata && arrIata) {
            if (typeof showAirportDetails === 'function') {
                await showAirportDetails(depIata, true); 
                await showAirportDetails(arrIata, true);
            }
            if (typeof updateFlightDetails === 'function') {
                updateFlightDetails(); 
            }
        }

        // Foto laden
        if (reg && typeof fetchAircraftPhoto === 'function') {
            const photoData = await fetchAircraftPhoto(reg);
            if (photoData) {
                currentPlanespottersData = photoData;
                const previewImg = document.getElementById('planespotters-img');
                const previewCredit = document.getElementById('planespotters-credit');
                const previewContainer = document.getElementById('planespotters-preview');
                
                if (previewImg && previewCredit && previewContainer) {
                    previewImg.src = photoData.url;
                    previewCredit.textContent = photoData.photographer || "Planespotters";
                    previewContainer.classList.remove('hidden');
                }
            }
        }

        if (typeof showMessage === 'function') {
            showMessage("Flug übernommen", "Daten wurden eingetragen! Du kannst sie jetzt ergänzen und speichern.", "success");
        }
        
        setTimeout(() => {
            const logBtn = document.getElementById("log-button");
            if (logBtn) logBtn.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 300);

    } catch (e) {
        console.error("❌ Fehler bei der Flugübergabe:", e);
        if (typeof showMessage === 'function') showMessage("Fehler", "Flugdaten konnten nicht gelesen werden.", "error");
    }
};

// =================================================================
// 🔔 PUSH NOTIFICATIONS (CAPACITOR + FIREBASE)
// =================================================================

window.initPushNotifications = async function() {
    // 1. Prüfen, ob wir auf einem echten Handy (nativ) sind
    const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
    if (!isNative) {
        console.log("🔔 Push-Notifications werden im Browser übersprungen.");
        return;
    }

    try {
        const { PushNotifications } = Capacitor.Plugins;

        // 2. Erlaubnis vom Nutzer einholen
        let permStatus = await PushNotifications.checkPermissions();

        if (permStatus.receive === 'prompt') {
            permStatus = await PushNotifications.requestPermissions();
        }

        if (permStatus.receive !== 'granted') {
            console.warn("🔔 Push-Benachrichtigungen vom Nutzer abgelehnt.");
            return;
        }

        // 3. Wenn erlaubt, bei Firebase registrieren!
        await PushNotifications.register();

        // 4. Die Listener (Lauscher) einrichten
        
        // A) Erfolgreich registriert -> Wir bekommen den Token!
        PushNotifications.addListener('registration', async (token) => {
            console.log('🔔 Firebase Token erfolgreich erhalten:', token.value);
            window.currentPushToken = token.value; 
            
            // OPTIONAL: Zeigt den Token (bzw. die ersten Zeichen davon) als Pop-up auf dem Handy an!
            // Wenn es dich später nervt, kannst du diese Zeile einfach löschen oder auskommentieren.
            //if (typeof showMessage === 'function') {
            //    showMessage("Push Token", "Erfolgreich generiert: " + token.value.substring(0, 15) + "...", "success");
            //}

            // 🚀 DIREKT IN SUPABASE SPEICHERN
            try {
                // Prüfen, wer gerade eingeloggt ist
                const { data: { user } } = await supabaseClient.auth.getUser();
                if (user) {
                    // Den Token in die neue Spalte 'fcm_token' des Profils schreiben
                    const { error } = await supabaseClient
                        .from('profiles')
                        .update({ fcm_token: token.value })
                        .eq('id', user.id);
                        
                    if (error) throw error;
                    console.log('✅ Push-Token erfolgreich in Supabase gesichert!');
                }
            } catch (err) {
                console.error("Fehler beim Speichern des Push-Tokens:", err);
            }
        });

        // B) Fehler bei der Registrierung
        PushNotifications.addListener('registrationError', (error) => {
            console.error('🔔 Fehler bei Push-Registrierung:', error);
        });

        // C) Eine Nachricht kommt an, WÄHREND die App geöffnet ist
        PushNotifications.addListener('pushNotificationReceived', (notification) => {
            console.log('🔔 Push erhalten:', notification);
            // Wir können hier später eine In-App Info-Meldung anzeigen
            if (typeof showMessage === 'function') {
                showMessage(notification.title || "Update", notification.body || "Neue Flug-Info", "info");
            }
        });

        // D) Der Nutzer tippt auf die Benachrichtigung im Sperrbildschirm
        PushNotifications.addListener('pushNotificationActionPerformed', (notification) => {
            console.log('🔔 Push angeklickt:', notification);
            // TODO für später: Direkt zum Radar-Tab wechseln, wenn geklickt wird
        });

    } catch (e) {
        console.error("🔔 Genereller Fehler beim Initialisieren der Push Notifications:", e);
    }
};

// ==========================================
// 🌱 CO2 CHECKOUT LOGIC
// ==========================================
window.startCo2Checkout = async function(flightId, co2Kg) {
    if (!flightId || !co2Kg) return;

    if (typeof isDemoMode !== 'undefined' && isDemoMode) {
        showMessage("Demo", getTranslation("co2.demoDisabled") || "CO₂-Kompensation ist im Demo-Modus nicht verfügbar.", "info");
        return;
    }

    const btn = document.querySelector('#fd-co2-action-container button');
    const originalText = btn.innerHTML;
    
    btn.disabled = true;
    btn.innerHTML = `<span class="material-symbols-outlined animate-spin text-[18px]">sync</span> ${getTranslation("co2.loadingCheckout") || "Lade Checkout..."}`;
    btn.classList.add('opacity-80', 'cursor-not-allowed');

    try {
        const { data: { user }, error } = await supabaseClient.auth.getUser();
        if (error || !user) throw new Error(getTranslation("co2.loginRequired") || "Du musst eingeloggt sein, um CO₂ auszugleichen.");

        // 1. Herausfinden, ob der Nutzer in der App ist
        const isNativeApp = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();

        const response = await fetch(`${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/create-co2-checkout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                flightId: flightId,
                co2Kg: co2Kg,
                userId: user.id,
                userEmail: user.email,
                isNative: isNativeApp // <-- HIER: Wir senden diese Info ans Backend!
            })
        });

        const result = await response.json();
        if (!response.ok) throw new Error(result.error || getTranslation("co2.paymentError") || "Fehler beim Erstellen der Zahlung.");
        
        if (result.url) {
            const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
            if (isNative && Capacitor.Plugins && Capacitor.Plugins.Browser) {
                // In der App: Öffnet den sicheren nativen In-App-Browser
                await Capacitor.Plugins.Browser.open({ url: result.url });
                
                // 🚀 BUGHUNT FIX: Button sofort wieder entriegeln, da der Browser im Overlay läuft!
                btn.innerHTML = originalText;
                btn.disabled = false;
                btn.classList.remove('opacity-80', 'cursor-not-allowed');
            } else {
                // Am PC: Normale Weiterleitung
                window.location.href = result.url;
            }
        } else {
            throw new Error(getTranslation("co2.noUrl") || "Keine URL von Stripe erhalten.");
        }

    } catch (err) {
        console.error("CO2 Checkout Fehler:", err);
        showMessage("Fehler", err.message, "error");
        btn.innerHTML = originalText;
        btn.disabled = false;
        btn.classList.remove('opacity-80', 'cursor-not-allowed');
    }
};

// Neue Funktion zum Öffnen und automatischen Upgraden des Zertifikats
window.openCertificate = async function(flightId, currentUrl) {
    const isNative = typeof Capacitor !== 'undefined' && Capacitor.isNativePlatform();
    let finalUrl = currentUrl;
    let didUpgrade = false;

    // Optional: Visuelles Feedback, dass wir laden
    if (typeof showMessage === 'function') {
         showMessage("Zertifikat", "Öffne Urkunde...", "info");
    }

    // Nur wenn es ein Polygon-Link ist, versuchen wir das Upgrade im Hintergrund
    if (currentUrl.includes('polygonscan.com')) {
        try {
            const response = await fetch(`${typeof API_BASE_URL !== 'undefined' ? API_BASE_URL : ''}/.netlify/functions/update-co2-pdf`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    flightId: flightId,
                    userId: (await supabaseClient.auth.getUser()).data.user.id
                })
            });

            if (response.ok) {
                const data = await response.json();
                finalUrl = data.url; 
                didUpgrade = data.upgraded;
                
                if (didUpgrade) {
                    // Cache updaten, ohne sofort alles hart neu zu zeichnen!
                    if (window.currentlyFilteredFlights) {
                        const idx = window.currentlyFilteredFlights.findIndex(f => f.id == flightId || f.flight_id == flightId);
                        if (idx > -1) window.currentlyFilteredFlights[idx].co2_certificate_url = finalUrl;
                    }
                }
            }
        } catch (err) {
            console.warn("PDF-Upgrade fehlgeschlagen, öffne Polygon-Link:", err);
        }
    }

    // URL öffnen (App vs Web)
    if (isNative && Capacitor.Plugins && Capacitor.Plugins.Browser) {
        await Capacitor.Plugins.Browser.open({ url: finalUrl });
    } else {
        window.open(finalUrl, '_blank');
    }
    
    // NACHDEM das Fenster offen ist (z.B. wenn der User aus dem Browser zurückkommt),
    // zeichnen wir die UI neu, damit der Link für's nächste Mal aktuell ist.
    if (didUpgrade) {
         setTimeout(() => {
             if (typeof renderFlights === 'function') renderFlights();
         }, 1000);
    }
};

window.customConfirm = function(title, message, confirmBtnText = "OK") {
    return new Promise((resolve) => {
        const modal = document.getElementById("custom-confirm-modal");
        const content = document.getElementById("custom-confirm-content");
        
        // Texte setzen
        document.getElementById("confirm-title").textContent = title;
        document.getElementById("confirm-message").textContent = message;
        document.getElementById("confirm-ok-btn").textContent = confirmBtnText;
        
        // 🚀 NEU: Hier wird "Abbrechen" dynamisch übersetzt!
        document.getElementById("confirm-cancel-btn").textContent = getTranslation("form.cancel") || "Abbrechen";

        modal.classList.remove("hidden");
        modal.classList.add("flex");
        setTimeout(() => { modal.classList.remove("opacity-0"); content.classList.remove("scale-95"); }, 10);

        const cleanup = (result) => {
            modal.classList.add("opacity-0");
            content.classList.add("scale-95");
            setTimeout(() => { modal.classList.add("hidden"); modal.classList.remove("flex"); }, 200);
            document.getElementById("confirm-ok-btn").onclick = null;
            document.getElementById("confirm-cancel-btn").onclick = null;
            resolve(result);
        };

        document.getElementById("confirm-ok-btn").onclick = () => cleanup(true);
        document.getElementById("confirm-cancel-btn").onclick = () => cleanup(false);
    });
};

// ==========================================
// 🗑️ ALLE FLÜGE LÖSCHEN & ACCOUNT LÖSCHEN
// ==========================================
window.deleteAllMyFlights = async function () {
  if (typeof isDemoMode !== "undefined" && isDemoMode) return;

  const confirmed = await customConfirm(
    getTranslation("toast.warningTitle") || "Achtung",
    getTranslation("profile.confirmDeleteAllFlights") ||
      "Möchtest du wirklich ALLE deine gespeicherten Flüge und Reisen unwiderruflich löschen?",
    getTranslation("flights.delete") || "Alles löschen"
  );
  if (!confirmed) return;

  try {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return;

    await supabaseClient.from("flights").delete().eq("user_id", user.id);
    await supabaseClient.from("trips").delete().eq("user_id", user.id);

    currentlyFilteredFlights = null;
    window.flights = [];
    await renderFlights([]);
    showMessage(
      getTranslation("toast.successTitle") || "Erfolg",
      getTranslation("profile.allFlightsDeleted") || "Alle Flüge wurden gelöscht.",
      "success"
    );
  } catch (err) {
    console.error("Fehler beim Löschen aller Flüge:", err);
    showMessage(getTranslation("toast.errorTitle") || "Fehler", err.message, "error");
  }
};

window.deleteMyAccount = async function () {
  if (typeof isDemoMode !== "undefined" && isDemoMode) return;

  const confirmed = await customConfirm(
    getTranslation("toast.warningTitle") || "Account löschen",
    getTranslation("profile.confirmDeleteAccount") ||
      "Möchtest du deinen AvioSphere-Account inklusive aller Flüge wirklich endgültig und unwiderruflich löschen?",
    getTranslation("flights.delete") || "Account löschen"
  );
  if (!confirmed) return;

  try {
    const { error } = await supabaseClient.rpc("delete_my_account");
    if (error) throw error;

    await supabaseClient.auth.signOut();
    localStorage.clear();
    window.location.reload();
  } catch (err) {
    console.error("Fehler beim Account-Löschen:", err);
    showMessage(getTranslation("toast.errorTitle") || "Fehler", err.message, "error");
  }
};
