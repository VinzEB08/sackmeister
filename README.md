# SACKMEISTER

Ein 3D-Survival-Roguelike in der Ich-Perspektive für den Browser. Du erwachst auf einer prozedural erzeugten Insel – die in Wahrheit das Innere eines riesigen Sacks ist, des **Urbeutels**. Sammle, baue, kämpfe dich durch sechs Biome und vier Verliese, löse die vier Knoten und stelle dich am Ende dem Hüter des Sacks: dem **SACKMEISTER**.

**Direkt im Browser spielen (Einzelspieler):** https://vinzeb08.github.io/sackmeister/

- **Technik:** Three.js (WebGL), TypeScript, Vite, HTML/CSS-Oberfläche, Node.js-Server mit WebSockets (`ws`)
- **Einzelspieler** läuft komplett im Browser, ohne Server
- **Koop** für bis zu 4 Spieler, mit Lobbys; der Server rechnet alle wichtigen Spielvorgänge
- Läuft in aktuellen Versionen von Chrome, Firefox und Edge

---

## Installation

Voraussetzung: **Node.js 20 oder neuer** (getestet mit Node 24).

```bash
npm install
```

## Starten

### Einzelspieler (Entwicklungsmodus)

```bash
npm run dev
```

Dann im Browser **http://localhost:5173** öffnen → *Neues Spiel*.

### Einzelspieler als eine Datei (ohne Server)

```bash
npm run standalone
```

Erzeugt `standalone/SACKMEISTER.html` (Code und Styles eingebettet). Die Datei per Doppelklick im Browser öffnen – läuft offline, Spielstände landen im Speicher des Browsers. Koop geht damit nicht (braucht den Server).

### Koop lokal (Entwicklungsmodus)

Zwei Terminals:

```bash
npm run dev       # Client auf http://localhost:5173
npm run server    # Spielserver auf Port 8080 (WebSocket: ws://localhost:8080/ws)
```

Im Spiel: *Mehrspieler (Koop)* → Name eingeben → *Verbinden* → Lobby erstellen oder per 5-stelligem Code beitreten → alle klicken *Bereit* → der Host klickt *Spiel starten*. Wer später kommt, tritt der laufenden Lobby bei und klickt *Spiel betreten*.

### Alles aus einem Prozess (zum Hosten)

```bash
npm start
```

Baut den Client (`dist/`) und startet den Server, der unter **http://localhost:8080** das Spiel ausliefert und unter `/ws` die WebSocket-Verbindungen annimmt. Der Client verbindet sich dann automatisch mit demselben Host.

Hosting-Hinweise:
- Port über die Umgebungsvariable `PORT` wählbar (`PORT=3000 npm start`).
- Hinter einem Reverse Proxy (nginx, Caddy …) WebSocket-Upgrade für den Pfad `/ws` erlauben; bei HTTPS verbindet sich der Client automatisch per `wss://`.
- Andere Server-Adresse: im Mehrspieler-Menü eintragen oder per URL-Parameter `?server=wss://example.org/ws`.
- `GET /health` liefert den Serverstatus (Lobbys, Verbindungen) als JSON.

### Weitere Befehle

| Befehl | Zweck |
|---|---|
| `npm run build` | Typprüfung + Produktions-Build nach `dist/` |
| `npm run typecheck` | Nur Typprüfung |
| `npm test` | Alle automatischen Tests |
| `npm run test:sim` | Spiellogik-Tests (Welt, Sammeln, Crafting, Kampf, alle Bosse inkl. kompletter Sackmeister-Kampf per Bot) |
| `npm run test:mp` | Netzwerktest: startet den Server, verbindet echte WebSocket-Clients, Lobby → Spiel → Synchronisation |
| `npm run test:balance` | Balance-Messung: menschenähnliche Bots (Reaktionszeit, Fehler, Ausweichen, Blocken, Tränke, kein Gott-Modus) kämpfen gegen den Sackmeister; prüft Kampfdauer 5–10 min und Schwierigkeit. Dauert einige Minuten. |
| `npm run test:firefox` | Spielt das Spiel in einem lokal installierten Firefox (headless, WebDriver BiDi). Vorher `npm run dev` und `npm run server` starten. |
| `GALLERY=1 OUT=screenshots npm run test:firefox` | Zusätzlich je ein Bild von jedem Boss (und allen drei Sackmeister-Phasen) sowie von den vier Dungeon-Bossräumen im Ordner `screenshots`. Das Modell-Werkzeug dafür: `/preview.html?boss=<id>&phase=<0-2>`. |

---

## Steuerung

| Taste | Aktion | Taste | Aktion |
|---|---|---|---|
| WASD | Bewegen | Shift | Sprinten |
| Leertaste | Springen | Q / Strg | Ausweichrolle (kurz unverwundbar) |
| Linke Maus | Leichter Angriff / Kombo, Bogen spannen, Zauber, Essen, Platzieren | F | Schwerer Angriff / Arkane Nova |
| Rechte Maus | Blocken (früh gedrückt = Parieren) | T / Z / Mittlere Maus | Ziel fixieren |
| E | Interagieren / Sammeln (halten: Mitspieler wiederbeleben) | 1–8 / Mausrad | Schnellleiste |
| Tab / I | Inventar & Herstellen | K | Fähigkeitsbaum |
| M | Karte | L | Kodex (Lore, Bosse) |
| G | Gegenstand fallen lassen | X | Bauwerk abreißen |
| R | Bauwerk drehen | Enter | Chat (Koop) |
| Esc | Pause / Fenster schließen | | |

Gespielt wird in der Ich-Perspektive: Du siehst die Waffe oder das Werkzeug in deiner Hand (mit leeren Händen siehst du nichts), Angriffe und Pfeile gehen in Blickrichtung (Fadenkreuz). Nur in Zwischensequenzen siehst du deine Figur von außen.

Im Inventar: Linksklick nimmt/legt ab, Rechtsklick benutzt/rüstet aus, Shift-Klick verschiebt schnell. Beim Herstellen stellt Shift-Klick fünf Stück her.

---

## Spielinhalt

**Welt.** Jeder Seed erzeugt eine eigene Insel mit sechs Biomen: Grünwald, Frostgipfel, Sonnenöde, Schattenmoor, Aschenschlund (Vulkan) und das Faltenland (Endgame). Dazu Ruinen, verlassene Hütten, Schatzkammern, Runensteine mit Lore, Truhen, seltene Ressourcen, Zonen mit Eis, Treibsand und Giftschlamm, Fallen und Wetter.

**Charakter.** Im Hauptmenü unter „Charakter anpassen“ stellst du Name, Hautfarbe, Frisur, Haarfarbe, Bart, Ober- und Unterteil sowie Augenfarbe ein. Das Aussehen wird lokal gespeichert und im Koop allen Mitspielern gezeigt (der Server prüft die Werte).

**Musik.** Alles live im Browser erzeugt: eine eigene Polka-Melodie am Tag und im Menü, nachts dieselbe als Spieluhr, ein Schleich-Thema in Verliesen und Kampfmusik bei Bossen.

**Überleben.** Lebenspunkte, Ausdauer, Hunger, 36 Inventarplätze, 4 Ausrüstungsplätze (Kopf, Brust, Beine, Talisman). Ressourcen abbauen (Bäume nur mit Axt, Werkzeug oder einem Stein in der Hand; den ersten Stein gibt es mit **E** am Geröll), am Lagerfeuer kochen, Stationen bauen (Werkbank, Schmelzofen, Amboss, Arkantisch), Fackeln, Betten (Wiedereinstiegspunkt), Holz- und Steinwände sowie Abwehrbauten (Stachelfalle, Balliste). Ausrüstung in 8 Stufen von primitiv bis endgame.

**Herstellen.** Von Hand (Tab) gibt es nur die Grundrezepte. Alles Weitere bekommst du an Stationen: Mit **E** an einer Werkbank, einem Amboss oder einem Arkantisch öffnet sich deren eigenes Rezeptfenster. **Schmelzofen** und **Lagerfeuer** arbeiten mit der Zeit: Material oben hineinlegen (beim Ofen Brennstoff wie Kohle oder Holz darunter), warten, Ergebnis herausnehmen. Erz → Barren dauert 3 s, rohes Fleisch wird am Feuer ohne Brennstoff gar.

**Abbauen.** Erze gehen mit dem passenden Werkzeug in wenigen Schlägen kaputt (eine Eisenader mit Eisenspitzhacke in 2–3 Schlägen), Bäume ebenfalls schneller als früher.

**Gold & Power-ups.** Besiegte Gegner geben Gold, Bosse viel Gold. Truhen in der Welt kosten Gold (der Preis steigt mit jedem Tag, Prunktruhen sind teurer, aber großzügiger) und enthalten ein stapelbares Power-up für den restlichen Lauf. Es gibt drei Seltenheiten: gewöhnlich (Leben, Tempo, Schaden, Ausdauer, Sprunghöhe, Krit, Rüstung, Abbautempo, Regeneration), selten (Angriffstempo, Kritschaden, Lebensraub, Stachelweste, mehr Gold, billigeres Ausweichen) und legendär (Kettenblitz, explodierende Gegner, Heilung pro Kill, Wucht-Treffer). Gesammelte Power-ups siehst du links über dem Goldzähler (Maus darüber zeigt die Wirkung). Der Fähigkeitsbaum bleibt zusätzlich bestehen.

**Grafikstil.** Weiche Cartoon-Schattierung (Toon-Shading) mit runden Formen, kräftigen Farben, sanften Hügeln und ziehenden Wolken.

**Kampf.** Leichte Angriffe mit Kombos, schwere Angriffe, Ausweichrolle mit Unverwundbarkeit, Blocken, Parieren (öffnet Gegner für kritische Treffer), Haltungsschaden, Rückstoß und Trefferreaktionen. Waffen: Schwerter, Äxte, Zweihänder, Speere, Dolche, Bögen, Zauberstäbe. Gegner kündigen ihre Angriffe sichtbar an (Bodenmarkierungen, Ausholbewegungen).

**Fortschritt.** Fähigkeitsbaum mit sechs Zweigen: Nahkampf, Fernkampf, Verteidigung, Ausdauer, Magie, Überleben.

**Gegner und Ereignisse.** Biomspezifische Gegnertypen mit eigener KI (wilde Tiere, Schützen, Brecher, Schwärme …), Elitegegner, Minibosse, Nachtgegner, Welt- und Nachtereignisse wie Blutmond, Nebel oder Sternschnuppennacht. Die Schwierigkeit steigt mit den Tagen.

**Bosse.** Vier Verliesbosse – Borkenvater, Moorhexe, Frostkiefer, Sandkönigin – sowie der Glutkoloss im Vulkan, jeder mit mindestens zwei Phasen. Die vier Verliesbosse hinterlassen je einen **Knoten**. Mit allen vier Knoten öffnet sich das Sacktor.

**SACKMEISTER.** Eigene Arena im Inneren des Sacks mit Intro-Sequenz, eigener Musik und drei Phasen:
- **Phase I:** Faustschläge, Doppelfaust-Kombos, Bodenstampfer, Flächenhiebe, Greifattacke (Mitspieler können Gefangene freischlagen).
- **Phase II (ab 65 %):** Schockwellen-Ringe, große Sprünge, verzögerte Flächenangriffe (Sackregen), neue Kombos. Die Sackwand reißt auf, Pfeiler stürzen ein.
- **Phase III (ab 30 %):** Der Sack zieht sich zu, das Licht wird rot, der Boden bricht weg. Der Sackmeister verknotet sich (90 % Schadensreduktion), bis die drei Sackknoten in der Arena zerstört sind. Dazu kommen „Einsacken“ (zieht alle Spieler zu ihm) und „Gähnen der Ewigkeit“.
- Wer nur stumpf auf ihn einschlägt, bekommt die „Sackbackpfeife“ als Konter. Am Ende folgen eine Todes- und eine Siegessequenz sowie das legendäre **Urbeutel-Amulett**.

**Speichern.** Der Einzelspieler speichert automatisch jede Minute (abschaltbar) und über das Pause-Menü im Browser (localStorage). Im Hauptmenü erscheint dann *Fortsetzen*. Hardcore-Modus: nur ein Leben.

---

## Projektstruktur

```
shared/          Gemeinsame, deterministische Spiellogik (läuft im Browser UND auf dem Server)
  sim.ts         Simulation: Spieler, Gegner-KI, Kampf, Bosse, Crafting, Bauen, Ereignisse
  world.ts       Seed-basierte Weltgenerierung (Gelände, Biome, Verliese, Arena, Strukturen)
  items.ts       Gegenstände & Rezepte       skills.ts   Fähigkeitsbaum
  enemies.ts     Gegnertypen                 bosses.ts   Bosse & Angriffsmuster
  lore.ts        Lore-Texte                  protocol.ts Netzwerkprotokoll
server/index.ts  Node.js-Server: Lobbys, WebSockets, 20-Hz-Simulation je Lobby, Auslieferung von dist/
src/
  main.ts        Hauptmenü, Lobby-Oberfläche, Spielstart
  game/          Spielschleife, Spielersteuerung, Eingabe, Netzwerk/Lokal-Transport
  render/        Welt-, Arena-, Boss- und Figurenmodelle (prozedurales Low-Poly), Effekte
  ui/            HUD, Inventar, Crafting, Fähigkeiten, Karte, Kodex, Einstellungen, Icons
  audio.ts       Prozedurale Soundeffekte und Musik (WebAudio)
tests/           Automatische Tests (siehe oben)
preview.html     Entwickler-Modellbetrachter: /preview.html?view=face|full&anim=intro
```

**Architektur.** Die Spiellogik in `shared/` läuft mit 20 Ticks pro Sekunde. Im Einzelspieler läuft sie direkt im Browser (`LocalTransport`), im Koop auf dem Server, der jedem Client Snapshots, Ereignisse und den eigenen Spielerzustand schickt. Die Bewegung steuert der Client für eine direkte Reaktion; der Server prüft sie auf Plausibilität und setzt unplausible Sprünge zurück. Inventar, Herstellen, Schaden, Gegner, Bosse und Beute entscheidet der Server. Debug-Befehle und zu schnelle Angriffe lehnt er im Koop ab.

**Grafik und Leistung.** Die meisten Modelle bestehen aus prozeduralen Low-Poly-Formen mit Vertex-Farben. Einige Bauten und Requisiten (Zelte, Werkbank, Amboss, Lagerfeuer, Truhen, Burgmauern, Urnen, Särge, Altar, Balliste) stammen aus Kenneys Survival Kit, Graveyard Kit und Castle Kit (CC0, www.kenney.nl, Lizenz in `src/assets/kenney/*/License.txt`). Sie werden als Data-URL in den Build eingebettet. Gelände, Ressourcen und Dekoration sind in Chunks zusammengefasst und werden als InstancedMesh gezeichnet. Was außerhalb der Sichtweite liegt, wird ausgeblendet. Partikel und Schadenszahlen kommen aus festen Pools. Die Grafikqualität (Schatten, Sichtweite, Auflösung) ist in den Einstellungen wählbar.
