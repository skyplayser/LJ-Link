"""Writes site/changelog.html (the What's new page) from the list R below, newest version first.

    python3 .github/scripts/changelog_gen.py site

Add every new version at the top of R (English and German, "What's new" and "Fixes"), run this, commit the page.
A version that is not released yet gets None for both dates: it is marked "Not released yet", and "Latest" and the
download button stay on the newest released version.

    python3 .github/scripts/changelog_gen.py --check 1.7.9

only checks that version 1.7.9 has an entry with a date (exit code 1 otherwise); the publishing script runs it first.
It takes head and footer from site/pioneer-bpm-grandma.html; build_site.py then makes the German page.
"""
import html, sys, re
from pathlib import Path
site = Path(sys.argv[1]) if len(sys.argv) > 1 else sys.exit("usage: changelog_gen.py <site dir> | --check <version>")
E = lambda s: html.escape(s, quote=True)

R = [
 ("1.7.16", "26 December 2026", "26. Dezember 2026", [
   ("Suite diagnostics for the Link-Suite help assistant (alpha): if the Link-Suite launcher is installed, LJ Link keeps a small status file in its data folder (diagnose/lj.json): version, system, sources and decks (model, track yes/no, waveform yes/no, BPM), light desk output, updates and the latest warnings as generic entries. No track titles, no names, no chat, no keys, no public addresses. It stays on your computer; the launcher sends it only when you tick Send diagnostics in its help assistant. No network service, no open port. Not yet tested together with the launcher.",
    "Suite-Diagnose f\u00fcr den Hilfe-Assistenten von Link-Suite (Alpha): Ist der Launcher Link-Suite installiert, h\u00e4lt LJ Link in dessen Datenordner eine kleine Statusdatei aktuell (diagnose/lj.json): Version, System, Quellen und Decks (Modell, Track ja/nein, Waveform ja/nein, BPM), Pult-Ausgang, Updates und die letzten Warnungen als allgemeine Eintr\u00e4ge. Keine Songtitel, keine Namen, kein Chat, keine Schl\u00fcssel, keine \u00f6ffentlichen Adressen. Sie bleibt auf deinem Rechner; der Launcher schickt sie nur mit, wenn du in seinem Hilfe-Assistenten Diagnose mitschicken ankreuzt. Kein Netzwerkdienst, kein offener Port. Noch nicht zusammen mit dem Launcher getestet."),
 ], [
   ("Pioneer, NXS2 and older players (alpha, not tested on players): after a needle search, beat jump or jog while paused that landed late in a beat, the waveform, time display and Ableton Link bar phase could stay exactly one beat behind until the next track (a behaviour of beat-link's position tracking). LJ Link now detects this from the beat packets and corrects it; the problem report shows how often.",
    "Pioneer, NXS2 und \u00e4ltere Player (Alpha, nicht an Playern getestet): Nach einer Needle Search, einem Beat Jump oder Jog im Pausenzustand, die sp\u00e4t in einem Beat landeten, konnten Waveform, Zeitanzeige und Ableton-Link-Taktphase bis zum n\u00e4chsten Track genau einen Beat zur\u00fcckliegen (Verhalten der Positionsverfolgung von beat-link). LJ Link erkennt das jetzt an den Beat-Paketen und korrigiert es; der Problembericht zeigt, wie oft."),
   ("Pioneer, NXS2 and older players: the playhead no longer runs forwards and jumps back while the player plays in reverse.",
    "Pioneer, NXS2 und \u00e4ltere Player: Der Playhead l\u00e4uft im Reverse-Betrieb nicht mehr vorw\u00e4rts und springt zur\u00fcck."),
   ("Pioneer (alpha, not tested with real players): after a network loss in the middle of a set (Wi-Fi off, cable unplugged, address changed) LJ Link now reconnects by itself as soon as the players and mixer are back, and keeps trying (every 2 s at first, later every 30 s). Before, it tried only once and then stayed on an error, sometimes with the wrong message that another device took its player number. Search again and Stop no longer hang while it waits. The problem report counts network losses and reconnects.",
    "Pioneer (Alpha, noch nicht mit echten Playern getestet): Nach einem Netzwerkausfall mitten im Set (WLAN aus, Kabel gezogen, Adresse ge\u00e4ndert) verbindet sich LJ Link jetzt von selbst neu, sobald Player und Pult wieder da sind, und versucht es weiter (anfangs alle 2 s, sp\u00e4ter alle 30 s). Bisher gab es nur einen Versuch und dann einen Fehler, teils mit der falschen Meldung, ein anderes Ger\u00e4t nehme die Player-Nummer weg. Neu suchen und Stop h\u00e4ngen w\u00e4hrenddessen nicht mehr. Der Problembericht z\u00e4hlt Netzwerkausf\u00e4lle und Neuverbindungen."),
 ]),
 ("1.7.15", "22 November 2026", "22. November 2026", [
   ("Feedback from a club: drag the corner at the bottom right of the clock to make it bigger (up to 160 px digits); double-click or double tap for the default size. Alpha.",
    "Feedback aus einem Club: Ecke unten rechts an der Uhr ziehen macht sie gr\u00f6\u00dfer (bis 160 px Ziffernh\u00f6he); Doppelklick oder Doppeltipp stellt die Standardgr\u00f6\u00dfe her. Alpha."),
   ("Track info: drag the line between info and waveform to make it wider; new setting Track info: Compact / Expanded (wider area, larger title). Long titles and artists wrap onto two lines, the full title shows on hover. Alpha.",
    "Track-Info: Linie zwischen Info und Waveform ziehen macht den Bereich breiter; neue Einstellung Track-Info: Kompakt / Erweitert (breiterer Bereich, gr\u00f6\u00dfere Titelschrift). Lange Titel und Artists brechen auf zwei Zeilen um, der ganze Titel erscheint beim Darauf-Zeigen. Alpha."),
   ("Display settings (zoom, view, colours, clock, track info) are now saved on the computer running LJ Link: they stay after a restart, a cleared browser and at any address. Tablets start with them and keep their own changes. Not tested on a real iPad yet.",
    "Anzeige-Einstellungen (Zoom, Ansicht, Farben, Uhr, Track-Info) werden jetzt auf dem Rechner mit LJ Link gespeichert: Sie bleiben nach einem Neustart, nach gel\u00f6schtem Browser-Speicher und unter jeder Adresse erhalten. Tablets starten mit ihnen und behalten ihre eigenen \u00c4nderungen. Noch nicht an einem echten iPad getestet."),
 ], [
   ("Whole-track waveform: the part already played is clearly darker, and the position marker is a wide red line with triangles that reaches above and below the waveform.",
    "Gesamttrack-Waveform: Der bereits abgespielte Teil ist deutlich dunkler, und der Positionsmarker ist eine breite rote Linie mit Dreiecken, die \u00fcber und unter die Waveform reicht."),
 ]),
 ("1.7.14", "21 November 2026", "21. November 2026", [
   ("Clock above the waveforms, like the LED clock on a stage: amber dot-matrix digits HH:MM:SS (24 h) with the time of the computer running LJ Link, the same on every tablet. On by default; Settings \u2192 Clock and timecode.",
    "Uhrzeit \u00fcber den Waveforms wie eine LED-B\u00fchnenuhr: Punktmatrix-Ziffern in Bernstein, HH:MM:SS (24 h), mit der Zeit des Rechners mit LJ Link, auf jedem Tablet gleich. Standardm\u00e4\u00dfig an; Einstellungen \u2192 Uhrzeit und Timecode."),
   ("Timecode from the network (alpha): instead of the time the clock can show Art-Net timecode from a light desk or show software (UDP port 6454), with frames and frame rate; a held timecode stands still. Off by default, can only be switched on at the computer running LJ Link; LJ Link only listens on the port while it is on. Without timecode for 2 seconds it shows the time again. Tried with simulated Art-Net packets only, not yet with a real desk.",
    "Timecode aus dem Netzwerk (Alpha): Statt der Uhrzeit kann die Uhr Art-Net-Timecode von einem Lichtpult oder einer Show-Software zeigen (UDP-Port 6454), mit Frames und Bildrate; ein angehaltener Timecode bleibt stehen. Standardm\u00e4\u00dfig aus, nur am Rechner mit LJ Link einschaltbar; LJ Link h\u00f6rt nur auf dem Port, solange er an ist. Kommt 2 Sekunden kein Timecode, zeigt sie wieder die Uhrzeit. Nur mit simulierten Art-Net-Paketen ausprobiert, noch nicht mit einem echten Pult."),
 ], [
   ("Beat grid easier to see on loud waveforms: the detail waveform is a little smaller, the grey beat lines are brighter and drawn over the waveform, and the red bar lines are wider with marks at the edges.",
    "Beat-Grid auf lauten Waveforms besser sichtbar: Die Detail-Waveform ist etwas kleiner, die grauen Beat-Linien sind heller und liegen \u00fcber der Waveform, die roten Takt-Linien sind breiter und haben Marken an den R\u00e4ndern."),
 ]),
 ("1.7.13", "20 November 2026", "20. November 2026", [
   ("LJL Link without club.json (alpha): a DJ Mac with LJL Link from version 0.4 can now ask to send its Serato decks without the club's stick. LJ Link shows the request (name and address of the Mac) as a bar at the top, only on the computer running LJ Link, never on a tablet: Allow or Deny. Allow it once and LJ Link knows this Mac from then on; Deny blocks it for 10 minutes, without an answer the request ends after 2 minutes. Settings → LJL Link (DJ Macs) list the approved Macs (name, last seen, Remove); New key also removes all approvals. LJ Link stores only a pseudonym of each approved Mac, its name and when it was first and last seen, on this computer only; none of it goes into the log or a problem report. club.json keeps working as before. Tried with a simulated sender only, not yet with LJL Link 0.4 on a second Mac.",
    "LJL Link ohne club.json (Alpha): Ein DJ-Mac mit LJL Link ab Version 0.4 kann jetzt auch ohne den Stick des Clubs fragen, ob er seine Serato-Decks senden darf. LJ Link zeigt die Anfrage (Name und Adresse des Macs) als Balken oben, nur am Rechner mit LJ Link, nie auf einem Tablet: Erlauben oder Ablehnen. Einmal erlauben, danach kennt LJ Link diesen Mac; Ablehnen sperrt ihn für 10 Minuten, ohne Antwort endet die Anfrage nach 2 Minuten. Einstellungen → LJL Link (DJ-Macs) listet die freigegebenen Macs (Name, zuletzt gesehen, Entfernen); Neuer Schlüssel entfernt auch alle Freigaben. LJ Link speichert von jedem freigegebenen Mac nur ein Pseudonym, seinen Namen und wann er zuerst und zuletzt da war, nur auf diesem Rechner; nichts davon kommt in die Logdatei oder einen Problembericht. club.json funktioniert weiter wie bisher. Nur mit einem simulierten Sender ausprobiert, noch nicht mit LJL Link 0.4 an einem zweiten Mac."),
 ], [
   ("XDJ-AZ (alpha, issue #2): the diagnostics no longer say \u201a1-4 not used\u2018 when the XDJ-AZ assigns LJ Link one of the deck numbers 1-4; they name the mixer that assigned it. The app shows a grey note then: another player with the same number would collide with LJ Link.",
    "XDJ-AZ (Alpha, Issue #2): Die Diagnose sagt nicht mehr \u201a1-4 not used\u2018, wenn der XDJ-AZ LJ Link eine der Decknummern 1\u20134 zuweist, und nennt den Mixer. Die App zeigt dann einen grauen Hinweis: Ein weiterer Player mit derselben Nummer k\u00e4me mit LJ Link in Konflikt."),
   ("XDJ-AZ (alpha): if it sends no deck data at all (seen in its 4-deck mode), a grey note points to its Pro DJ Link mode (Deck tab, then 2 decks). If a track is loaded but no title arrives, the deck now points to the older rekordbox database on the USB stick instead of promising BPM and beats.",
    "XDJ-AZ (Alpha): Schickt er gar keine Deck-Daten (gesehen im 4-Deck-Modus), verweist ein grauer Hinweis auf seinen Pro-DJ-Link-Modus (Reiter Deck, dann 2 Decks). Ist ein Track geladen, kommt aber kein Titel, verweist das Deck jetzt auf die \u00e4ltere rekordbox-Datenbank auf dem USB-Stick, statt BPM und Beats zu versprechen."),
   ("Diagnostics no longer call OneLibrary players \u201anot readable\u2018: titles come from the classic rekordbox database on the stick when it is there.",
    "Die Diagnose nennt OneLibrary-Player nicht mehr \u201anicht lesbar\u2018: Titel kommen aus der klassischen rekordbox-Datenbank auf dem Stick, wenn sie dort liegt."),
 ]),
 ("1.7.12", "16 November 2026", "16. November 2026", [
   ("From now on the easiest way to install and update LJ Link is Link-Suite: https://skyplayser.github.io/Link-Suite/. The single installers stay in every release with the same names.",
    "Ab jetzt installierst und aktualisierst du LJ Link am einfachsten mit Link-Suite: https://skyplayser.github.io/Link-Suite/. Die einzelnen Installer bleiben in jedem Release, mit denselben Namen."),
   ("Start animation of the Link-Suite: when LJ Link opens, the Link-Suite logo fans out all suite programs, the others return and LJ Link flies onto its logo on the start page (or the small one in the top bar when decks are shown); then the start page fades in (about 2.5 s). Once per program start in each browser, not after a reload, in further windows of the same start or with a deep link such as /#chat. Any key, click or tap skips it; with “Reduce motion” in the system it only fades in. Can be switched off under Settings → Start → Start animation (saved per browser). Checked in Chrome on a Mac, also with touch emulation; not checked on a real iPad or on Windows.",
    "Startanimation der Link-Suite: Beim Öffnen fächert das Link-Suite-Logo alle Suite-Programme auf, die anderen kehren zurück, und LJ Link fliegt auf sein Logo auf der Startseite (oder auf das kleine oben, wenn Decks angezeigt werden); danach blendet die Startseite ein (etwa 2,5 s). Einmal je Programmstart in jedem Browser, nicht nach dem Neuladen, in weiteren Fenstern desselben Starts oder bei einem Direktlink wie /#chat. Jede Taste, ein Klick oder Tipp überspringt sie; mit „Bewegung reduzieren“ im System blendet sie nur ein. Abschaltbar unter Einstellungen → Start → Startanimation (pro Browser gespeichert). In Chrome am Mac geprüft, auch mit Touch-Emulation; nicht an einem echten iPad und nicht unter Windows geprüft."),
   ("Get Link-Suite: if the launcher Link-Suite (https://skyplayser.github.io/Link-Suite/) is not installed on the computer running LJ Link, a small card below the three steps of the start page offers it. LJ Link only looks on this computer whether it is installed (Applications folder, Spotlight; on Windows the program folder and the registry); this check sends nothing to the network. Only when you click Get Link-Suite does your browser open its page. Don't show again hides it in this browser. Never on a tablet. Checked on a Mac; not tested on Windows.",
    "Link-Suite laden: Ist der Launcher Link-Suite (https://skyplayser.github.io/Link-Suite/) auf dem Rechner mit LJ Link nicht installiert, bietet ihn eine kleine Karte unter den drei Schritten der Startseite an. LJ Link sieht nur auf diesem Rechner nach, ob er installiert ist (Programme-Ordner, Spotlight; unter Windows Programmordner und Registry); für diese Prüfung geht nichts ins Netz. Erst wenn du auf Link-Suite laden klickst, öffnet dein Browser seine Seite. Nicht mehr zeigen blendet sie in diesem Browser aus. Auf Tablets nie. Am Mac geprüft; unter Windows nicht getestet."),
 ], []),
 ("1.7.11", "15 November 2026", "15. November 2026", [
   ("Serato DJ Pro over the network (alpha): LJ Link 1.7.11 is the counterpart for LJL Link, a separate small app for the DJ's Mac with Serato DJ Pro (https://github.com/skyplayser/LJL-Link). Started from the club's USB stick, it sends track, length, BPM, key, waveforms and the play position to LJ Link in the booth, track names only if the DJ allows it. LJ Link accepts it only with its club key: on the computer running LJ Link open http://127.0.0.1:8080/api/sender/club.json and save it as club.json next to LJL Link on the stick. Up to 4 LJL Links at once; their decks replace the start page, and the status says Connected. A deck whose time cannot be read shows NO POSITION. Nothing LJL Link sends can control LJ Link, Serato or any device. Needs macOS 14 or newer on the DJ's Mac; tested with Serato DJ Pro 5.0 on one Mac, not in a real club yet. Wiki: LJL Link.",
    "Serato DJ Pro übers Netzwerk (Alpha): LJ Link 1.7.11 ist das Gegenstück für LJL Link, ein eigenes kleines Programm für den Mac des DJs mit Serato DJ Pro (https://github.com/skyplayser/LJL-Link). Vom USB-Stick des Clubs gestartet, schickt es Track, Länge, BPM, Tonart, Waveforms und die Abspielposition an LJ Link in der Booth, Tracknamen nur, wenn der DJ es erlaubt. LJ Link nimmt es nur mit seinem Clubschlüssel an: auf dem Rechner mit LJ Link http://127.0.0.1:8080/api/sender/club.json öffnen und als club.json neben LJL Link auf den Stick speichern. Bis zu 4 LJL Links gleichzeitig; ihre Decks ersetzen die Startseite, und der Status sagt Verbunden. Ein Deck, dessen Zeit nicht lesbar ist, zeigt KEINE POSITION. Nichts, was LJL Link sendet, kann LJ Link, Serato oder ein Gerät steuern. Braucht macOS 14 oder neuer auf dem Mac des DJs; getestet mit Serato DJ Pro 5.0 an einem Mac, noch nicht im echten Club. Wiki: LJL Link."),
   ("Suite chat (alpha): one chat room for LJ Link and the other suite programs in the same network, for example VJ-Link, without a server. Open it with the Chat button at the bottom right (only on the computer running LJ Link, not on a tablet) or from the program icon; the first time it asks for your name and position (for example FOH, DJ Booth). EMERGENCY next to Send shows a pop-up with a yellow blinking border at everyone else at once; in LJ Link also as a window of its own, also without an open browser, until OK. The program icon shows the number of unread messages. No sound. Everyone in the same network can read along (nothing is encrypted); chat texts are never logged or put into a problem report, and nothing leaves the local network. On by default, can be switched off under Settings → Suite chat – Alpha. Tried on one Mac only; not tested between two computers or on Windows.",
    "Suite-Chat (Alpha): ein Chatraum für LJ Link und die anderen Suite-Programme im selben Netzwerk, zum Beispiel VJ-Link, ohne Server. Öffnen über den Knopf Chat unten rechts (nur auf dem Rechner mit LJ Link, nicht auf einem Tablet) oder über das Programm-Symbol; beim ersten Mal fragt er nach Name und Position (zum Beispiel FOH, DJ Booth). EMERGENCY neben Senden zeigt bei allen anderen sofort ein Popup mit gelb blinkendem Rand; in LJ Link zusätzlich als eigenes Fenster, auch ohne offenen Browser, bis OK. Das Programm-Symbol zeigt die Zahl ungelesener Nachrichten. Kein Ton. Jeder im selben Netzwerk kann mitlesen (nichts ist verschlüsselt); Chat-Texte kommen nie in ein Log oder einen Problembericht, und nichts verlässt das lokale Netzwerk. Standardmäßig an, abschaltbar unter Einstellungen → Suite-Chat – Alpha. Nur an einem Mac ausprobiert; zwischen zwei Computern und unter Windows ungetestet."),
 ], []),
 ("1.7.10", "13 November 2026", "13. November 2026", [
    ("New logo \"Fader\": app icon, menu bar / tray icon and website.",
     "Neues Logo „Fader“: App-Icon, Symbol in der Menüleiste bzw. im Infobereich und Website."),
   ("New look in the style of VJ-Link: cyan accent from the new logo, larger text, better contrast in the night and the day display, and larger touch targets (44 px) on tablets and phones. Deck values and waveform colours stay the same. Checked in demo mode in Chrome, also with tablet and phone emulation; not checked on a real iPad (alpha).",
    "Neues Aussehen im Stil von VJ-Link: Cyan als Akzentfarbe aus dem neuen Logo, größere Schrift, besserer Kontrast in der Nacht- und der Tag-Anzeige und größere Touch-Ziele (44 px) auf Tablets und Handys. Deck-Werte und Waveform-Farben bleiben gleich. Im Demo-Modus in Chrome geprüft, auch mit Tablet- und Handy-Emulation; nicht an einem echten iPad geprüft (Alpha)."),
   ("LJ Link shows the address and port it runs on, in the menu and the tooltip of the program icon. If it had to take another port than 8080, the start page says so, with the address for a tablet in the same network.",
    "LJ Link zeigt die Adresse und den Port, auf dem es läuft, im Menü und im Tooltip des Programm-Symbols. Musste es einen anderen Port als 8080 nehmen, sagt die Startseite das, mit der Adresse für ein Tablet im selben Netzwerk."),
   ("LJ Link now opens http://127.0.0.1:8080 instead of http://localhost:8080, because on some computers \"localhost\" reaches another program first. A browser keeps its settings per address, so the first start after the update opens the old address once and hands this browser's settings (language, day/night, zoom, colours, view, hidden devices, keep screen awake) over to the new one. Tablets keep their address. Checked in Chrome; the first start in the real app window is not checked yet (alpha).",
    "LJ Link öffnet jetzt http://127.0.0.1:8080 statt http://localhost:8080, weil „localhost“ auf manchen Computern zuerst bei einem anderen Programm landet. Ein Browser speichert seine Einstellungen pro Adresse, deshalb öffnet der erste Start nach dem Update einmal die alte Adresse und übergibt die Einstellungen dieses Browsers (Sprache, Tag/Nacht, Zoom, Farben, Ansicht, ausgeblendete Geräte, Bildschirm wach halten) an die neue. Tablets behalten ihre Adresse. In Chrome geprüft; der erste Start im echten App-Fenster ist noch nicht geprüft (Alpha)."),
   ("Players that report a track but send no title for 30 seconds no longer show \"Loading track …\" forever. CDJ-3000X, XDJ-AZ and OPUS-QUAD use the newer OneLibrary format, most likely the reason why LJ Link gets no titles from them yet: their deck says \"Not supported\", other players \"No track data\", with a sentence on the waveform and a link to the help. With the CDJ-3000X, tempo, BPM, time and play/pause keep working; XDJ-AZ and OPUS-QUAD are not tested. Not tested on real players (alpha).",
    "Player, die einen Track melden, aber 30 Sekunden lang keinen Titel schicken, zeigen nicht mehr endlos „Lade Track …“. CDJ-3000X, XDJ-AZ und OPUS-QUAD nutzen das neuere OneLibrary-Format, wahrscheinlich der Grund, warum LJ Link von ihnen noch keine Titel bekommt: Ihr Deck zeigt „Nicht unterstützt“, andere Player „Keine Trackdaten“, mit einem Satz auf der Waveform und einem Link zur Hilfe. Bei der CDJ-3000X gehen Tempo, BPM, Zeit und Play/Pause weiter; XDJ-AZ und OPUS-QUAD sind nicht getestet. Nicht an echten Playern getestet (Alpha)."),
   ("A grey note shows when LJ Link sees ShowKontrol, already in the search view: \"ShowKontrol runs on this computer.\" (stays until the search is stopped) or \"ShowKontrol is running on the network.\" (another computer). Like rekordbox, ShowKontrol and LJ Link should not run at the same time on one computer. Nothing is filtered or switched off. Not tested with a real ShowKontrol (alpha).",
    "Ein grauer Hinweis erscheint, wenn LJ Link ShowKontrol sieht, schon in der Suchansicht: „ShowKontrol läuft auf diesem Computer.“ (bleibt, bis die Suche gestoppt wird) oder „ShowKontrol läuft im Netz.“ (anderer Computer). Wie rekordbox sollten ShowKontrol und LJ Link nicht gleichzeitig auf einem Computer laufen. Nichts wird gefiltert oder abgeschaltet. Nicht mit einem echten ShowKontrol getestet (Alpha)."),
   ("The diagnostic data starts with a short summary (version, warnings and notes, own player number and adapter, players, media, mixer, devices, then adapters, sources, decks) and now lists every device that announced itself, how many status and beat packets came from each, LJ Link's own player number and adapter, the model of each player and whether titles arrive, the media and recent problems loading track data. This shows why a mixer or titles are missing. Not tested with real hardware (alpha).",
    "Die Diagnosedaten beginnen mit einer Kurzfassung (Version, Warnungen und Hinweise, eigene Player-Nummer und Schnittstelle, Player, Medien, Mixer, Geräte, danach Adapter, Quellen, Decks) und nennen jetzt jedes Gerät, das sich angemeldet hat, wie viele Status- und Beat-Pakete von jedem kamen, LJ Links eigene Player-Nummer und Adapter, das Modell jedes Players und ob Titel ankommen, die Medien und letzte Probleme beim Laden der Track-Daten. So sieht man, warum ein Mixer oder Titel fehlen. Nicht mit echter Hardware getestet (Alpha)."),
   ("Wiki: CDJ-3000X (no titles or waveforms yet; XDJ-AZ and OPUS-QUAD not tested), DJM-A9 (detected, alpha), ShowKontrol on the same computer, and how to attach the diagnostic file to a report mail.",
    "Wiki: CDJ-3000X (noch keine Titel und Waveforms; XDJ-AZ und OPUS-QUAD nicht getestet), DJM-A9 (erkannt, Alpha), ShowKontrol auf demselben Computer und wie man die Diagnosedatei an eine Melde-Mail hängt."),
 ], [
   ("LJ Link did not start when another program used port 8080: it tried the next ports, but after the first failed try every further try failed too. Now it checks each port first and starts on the next free one, up to 8089. If all of them are in use, a window says so and suggests starting LJ Link with another port, for example --port 18095 (see the wiki, troubleshooting). Checked on a Mac; not tested on Windows (alpha).",
    "LJ Link startete nicht, wenn ein anderes Programm Port 8080 belegte: Es versuchte die nächsten Ports, aber nach dem ersten Fehlversuch schlug jeder weitere fehl. Jetzt prüft es jeden Port vorher und startet auf dem nächsten freien, bis 8089. Sind alle belegt, sagt ein Fenster das und schlägt vor, LJ Link mit einem anderen Port zu starten, zum Beispiel --port 18095 (siehe Wiki, Fehlersuche). Am Mac geprüft; unter Windows nicht getestet (Alpha).",
    "https://github.com/skyplayser/LJ-Link/issues/3", "GitHub issue #3"),
   ("XDJ-AZ: it announces itself with several player numbers, among them 7, the number LJ Link took for itself, and the two got in each other's way. LJ Link now takes a free number from 7 to 15 that no device uses (with an XDJ-AZ never 7). If a device later announces LJ Link's number, LJ Link moves to another free number instead of defending its own (at most 3 times; the diagnostic data say so). A beat error repeated many times a second no longer floods the log: each message shows at most 3 times a minute, then it is only counted. With two network adapters in the same network a beat that arrives twice within 30 ms counts once, so OS2L no longer gets double beats. Titles and waveforms from the XDJ-AZ probably still do not arrive (OneLibrary format). Not tested on a real XDJ-AZ (alpha).",
    "XDJ-AZ: Er meldet sich mit mehreren Player-Nummern, darunter 7, die Nummer, die LJ Link sich genommen hatte, und beide kamen sich in die Quere. LJ Link nimmt jetzt eine freie Nummer von 7 bis 15, die kein Gerät nutzt (bei einem XDJ-AZ nie 7). Meldet ein Gerät später LJ Links Nummer, wechselt LJ Link auf eine andere freie Nummer, statt seine zu verteidigen (höchstens 3-mal; die Diagnosedaten sagen es). Ein Beat-Fehler, der viele Male pro Sekunde kam, flutet das Log nicht mehr: Jede Meldung erscheint höchstens 3-mal pro Minute, danach wird sie nur gezählt. Mit zwei Netzwerkadaptern im selben Netz zählt ein Beat, der innerhalb von 30 ms doppelt ankommt, einmal; OS2L bekommt keine Doppel-Beats mehr. Titel und Waveforms vom XDJ-AZ kommen wahrscheinlich weiterhin nicht an (OneLibrary-Format). Nicht an einem echten XDJ-AZ getestet (Alpha).",
    "https://github.com/skyplayser/LJ-Link/issues/2", "GitHub issue #2"),
   ("After the demo or a source was stopped, the zoom and VIEW bar stayed visible on the start page. It now hides. Full screen no longer causes an error when the browser refuses it, also when leaving full screen. Checked in demo mode.",
    "Nach dem Stopp der Demo oder einer Quelle blieb die Leiste mit Zoom und VIEW auf der Startseite sichtbar. Jetzt verschwindet sie. Vollbild löst keinen Fehler mehr aus, wenn der Browser es ablehnt, auch beim Verlassen des Vollbilds. Im Demo-Modus geprüft."),
   ("The report mail said the diagnostic data was attached, but a mail link cannot attach files. If the report is too long for the link, LJ Link now saves the file, shows a yellow box \"Please attach the file to the mail yourself\" with the exact file name, and the mail text starts with \"PLEASE ATTACH: the file … from your downloads folder\", followed by your description and as many lines of the summary as fit. Checked in demo mode on a Mac; Windows mail programs not tested (alpha).",
    "Die Melde-Mail sagte, die Diagnosedaten hingen an, aber ein Mail-Link kann keine Dateien anhängen. Ist der Bericht zu lang für den Link, speichert LJ Link jetzt die Datei, zeigt einen gelben Kasten „Bitte hänge die Datei selbst an die Mail an“ mit dem genauen Dateinamen, und der Mailtext beginnt mit „BITTE ANHÄNGEN: die Datei … aus deinem Download-Ordner“, danach deine Beschreibung und so viele Zeilen der Kurzfassung, wie hineinpassen. Im Demo-Modus am Mac geprüft; Mailprogramme unter Windows nicht getestet (Alpha)."),
   ("A Pioneer mixer was only shown when it sent a mixer status LJ Link can read, so a DJM-A9 showed \"No mixer found\". The Mixer tab now shows a mixer as soon as it announces itself (model, number, address); without a readable status it says that tempo and master are missing. A mixer that leaves the network now disappears from the tab. Not tested on a real mixer (alpha).",
    "Ein Pioneer-Mixer wurde nur angezeigt, wenn er einen Mixer-Status schickte, den LJ Link lesen kann; ein DJM-A9 zeigte deshalb „Kein Mixer gefunden“. Der Reiter Mixer zeigt einen Mixer jetzt, sobald er sich anmeldet (Modell, Nummer, Adresse); ohne lesbaren Status steht dort, dass Tempo und Master fehlen. Ein Mixer, der das Netz verlässt, verschwindet jetzt aus dem Reiter. Nicht an einem echten Mixer getestet (Alpha)."),
   ("Quitting LJ Link could take more than 10 seconds, because the network announcement (Bonjour) was closed adapter by adapter. Now it closes in parallel; quitting took about 2 seconds in our measurement on a Mac. Quitting from the program icon not checked by hand (alpha).",
    "Das Beenden von LJ Link konnte über 10 Sekunden dauern, weil die Netzwerk-Ankündigung (Bonjour) Adapter für Adapter geschlossen wurde. Jetzt schließt sie parallel; in unserer Messung am Mac dauerte das Beenden etwa 2 Sekunden. Beenden über das Programm-Symbol nicht von Hand geprüft (Alpha)."),
   ("Stopping the Pioneer search now releases the beat port 50001, which stayed open before, and fully disconnects: after a new search an old connection no longer keeps receiving updates, and stopping while LJ Link is still joining no longer leaves it online. Measured on a Mac without players; not tested with real players (alpha).",
    "Das Stoppen der Pioneer-Suche gibt jetzt den Beat-Port 50001 frei, der vorher offen blieb, und trennt vollständig: Nach einer neuen Suche bekommt eine alte Verbindung keine Updates mehr, und ein Stopp, während LJ Link sich noch anmeldet, lässt es nicht mehr online. Am Mac ohne Player gemessen; nicht mit echten Playern getestet (Alpha)."),
 ]),
 ("1.7.9", "11 November 2026", "11. November 2026", [
   ("Quitting from the program icon first shows a short note: LJ Link is a community project; give feedback with an optional rating of 1 to 5 stars, copy the link to share it, or quit. \"Give feedback\" opens the report window and keeps LJ Link running. \"Quit\" is the default button (Enter quits). Tick \"Don't show this again when quitting\" to quit at once next time. Nothing is sent from this window. Not tested by hand yet (alpha).",
    "Beim Beenden über das Programm-Symbol erscheint vorher ein kurzer Hinweis: LJ Link ist ein Community-Projekt; Feedback geben mit optionaler Bewertung von 1 bis 5 Sternen, den Link zum Teilen kopieren oder beenden. „Feedback geben“ öffnet das Meldefenster, LJ Link läuft weiter. „Beenden“ ist der Standardknopf (Enter beendet). Mit dem Häkchen „Beim Beenden nicht mehr anzeigen“ beendet LJ Link beim nächsten Mal sofort. Aus diesem Fenster wird nichts gesendet. Noch nicht von Hand getestet (Alpha)."),
   ("\"Report a problem\" is now \"Report a problem or request a feature\", for wishes too, with an optional star rating. The rating is the first line of the report you send yourself by email, on GitHub or as a file; a rating alone is enough to send. In the settings the button has its own block Feedback, and a GitHub report no longer suggests the label bug, since it can be a wish too. Alpha.",
    "„Problem melden“ heißt jetzt „Problem melden oder Wunsch äußern“, auch für Wünsche, mit optionaler Sternebewertung. Die Bewertung steht als erste Zeile im Bericht, den du selbst per E-Mail, auf GitHub oder als Datei weitergibst; eine Bewertung allein reicht zum Senden. In den Einstellungen steht der Knopf in einem eigenen Block Feedback, und eine Meldung auf GitHub schlägt nicht mehr das Label bug vor, weil es auch ein Wunsch sein kann. Alpha."),
   ("New setting Settings → Quit → Show note when quitting (on by default; shown only on the computer running LJ Link and only while the program icon is shown) brings the note back or switches it off. Alpha.",
    "Neue Einstellung Einstellungen → Beenden → Hinweis beim Beenden anzeigen (standardmäßig an; nur auf dem Rechner mit LJ Link sichtbar und nur, wenn das Programm-Symbol angezeigt wird) holt den Hinweis zurück oder schaltet ihn ab. Alpha."),
 ], [
   ("The player number on each deck was invisible in the day (light) display. It now shows in both displays. Checked in demo mode.",
    "Die Player-Nummer im Deck war in der Tag-Anzeige (hell) unsichtbar. Jetzt ist sie in beiden Anzeigen zu sehen. Im Demo-Modus geprüft."),
 ]),
 ("1.7.8", "10 November 2026", "10. November 2026", [
   ("New setting Settings → Updates → Check for updates automatically (on by default, only on the computer running LJ Link). When it is off, LJ Link only asks GitHub when you choose \"Check for updates\" in the menu of the program icon.",
    "Neue Einstellung Einstellungen → Updates → Automatisch nach Updates suchen (standardmäßig an, nur auf dem Rechner mit LJ Link). Ist sie aus, fragt LJ Link GitHub nur, wenn du im Menü des Programm-Symbols „Nach Updates suchen“ wählst."),
   ("Updates are checked before they are installed: LJ Link only installs a download whose SHA-256 checksum matches the one GitHub publishes for it; otherwise the file is deleted and nothing is installed. Signed updates are prepared; until a signing key is in place the update dialog says that the update is not signed and only the checksum from GitHub is checked.",
    "Updates werden vor der Installation geprüft: LJ Link installiert nur einen Download, dessen SHA-256-Prüfsumme zu der passt, die GitHub dafür angibt; sonst wird die Datei gelöscht und nichts installiert. Signierte Updates sind vorbereitet; solange kein Signaturschlüssel eingetragen ist, zeigt der Update-Dialog an, dass das Update nicht signiert ist und nur die Prüfsumme von GitHub geprüft wird."),
   ("New download names without \"PRO\": LJ-Link-macos-arm64.dmg, LJ-Link-macos-intel.dmg and LJ-Link-windows.exe. For a while each release also carries copies under the old LJ-Link-PRO-… names, so older versions still find their update.",
    "Neue Download-Namen ohne „PRO“: LJ-Link-macos-arm64.dmg, LJ-Link-macos-intel.dmg und LJ-Link-windows.exe. Eine Zeit lang liegen jedem Release zusätzlich Kopien unter den alten Namen LJ-Link-PRO-… bei, damit ältere Versionen ihr Update weiter finden."),
   ("Settings → About LJ Link and the license page show a note on live use and the trademark notice.",
    "Einstellungen → Über LJ Link und die Lizenzseite zeigen einen Hinweis zum Live-Betrieb und den Marken-Hinweis."),
   ("Website, wiki and README: a note on live use (test your setup, keep a fallback such as tap tempo), a clearer trademark notice, and \"works with\" instead of \"tested\", because there is no formal test protocol. Tell us your setup with a hardware report.",
    "Website, Wiki und README: ein Hinweis zum Live-Betrieb (Setup vorher testen, einen Ausweg wie Tap-Tempo bereithalten), ein klarerer Marken-Hinweis und „läuft mit“ statt „getestet“, weil es kein formales Testprotokoll gibt. Erzähl uns mit einem Hardware-Bericht von deinem Setup."),
   ("The privacy policy now covers problem reports, contact, GitHub issues and storage periods, and describes the Discord bot as it works.",
    "Die Datenschutzerklärung beschreibt jetzt auch Fehlerberichte, Kontakt, GitHub-Issues und Speicherdauern, und den Discord-Bot so, wie er arbeitet."),
 ], [
   ("The local control of LJ Link (settings, light desk link, demo, diagnostics) only accepts requests on the computer itself from LJ Link's own page; other websites opened in a browser on that computer can no longer change anything. Tablets keep their view (read-only pages and live data are unchanged).",
    "Die lokale Steuerung von LJ Link (Einstellungen, Lichtpult-Link, Demo, Diagnose) nimmt nur noch Anfragen am Rechner selbst von LJ Links eigener Seite an; andere Websites, die dort im Browser offen sind, können nichts mehr ändern. Tablets behalten ihre Ansicht (Leseseiten und Live-Daten unverändert)."),
   ("Corrected third-party notices (JmDNS, the SQLite library actually bundled, Deep Symmetry, the Java runtime) with a written source code offer; each release now carries the source archives of the bundled Java runtime (Eclipse Temurin) and Remote Tea.",
    "Korrigierte Lizenzhinweise Dritter (JmDNS, die tatsächlich mitgelieferte SQLite-Bibliothek, Deep Symmetry, die Java-Laufzeit) mit schriftlichem Quellcode-Angebot; jedem Release liegen jetzt die Quellarchive der mitgelieferten Java-Laufzeit (Eclipse Temurin) und von Remote Tea bei."),
   ("Denon: the downloaded Engine library is read in memory and the temporary file deleted at once (very large libraries over 256 MB stay as a file only while they are open). Leftovers of earlier runs are deleted at start.",
    "Denon: Die heruntergeladene Engine-Bibliothek wird im Arbeitsspeicher gelesen und die temporäre Datei sofort gelöscht (sehr große Bibliotheken über 256 MB bleiben nur so lange als Datei, wie sie offen sind). Reste früherer Läufe werden beim Start gelöscht."),
   ("Updates ask GitHub as LJ-Link/<version> instead of the old name.",
    "Die Update-Anfrage meldet sich bei GitHub als LJ-Link/<Version> statt mit dem alten Namen."),
   ("The waveform in the browser could fall behind and jump. One slow or sleeping device with the page open (for example an iPad) could hold up all other browsers, and delays on the way to the browser were not compensated. Now the other browsers stay live when one device is slow, every position carries a timestamp so a late message no longer shifts the display, and brief gaps in the position from the players no longer make the waveform jump. Not tested on real hardware yet (alpha).",
    "Die Waveform im Browser konnte hinterherhinken und springen. Ein einzelnes langsames oder schlafendes Gerät mit offener Seite (zum Beispiel ein iPad) konnte alle anderen Browser aufhalten, und Verzögerungen auf dem Weg zum Browser wurden nicht ausgeglichen. Jetzt bleiben die anderen Browser live, wenn ein Gerät langsam ist, jede Position trägt einen Zeitstempel, damit verspätete Nachrichten die Anzeige nicht mehr verschieben, und kurze Lücken in der Position von den Playern lassen die Waveform nicht mehr springen. Noch nicht an echter Hardware getestet (Alpha)."),
   ("All of this is not tested on real hardware yet, nor a real update to 1.7.8 (alpha).",
    "Das alles ist noch nicht an echter Hardware getestet, auch kein echtes Update auf 1.7.8 (Alpha)."),
 ]),
 ("1.7.7", "9 November 2026", "9. November 2026", [
   ("Prepared: connection to VJ-Link (coming soon), our VJ software. LJ Link sends it tempo, a running beat, phrases (intro, build-up, chorus, breakdown, outro), hot cues, loops, title, cover and waveform, so visuals run in time and change scene on the drop. LJ Link announces itself in the network (Bonjour), and the header shows \"VJ-Link · Scene …\" while VJ-Link is connected. Runs in the demo; phrases from real players are not tested yet (alpha).",
    "Vorbereitet: Anbindung an VJ-Link (Coming soon), unsere VJ-Software. LJ Link schickt ihr Tempo, einen fortlaufenden Beat, Phrasen (Intro, Aufbau, Chorus, Breakdown, Outro), Hot Cues, Loops, Titel, Cover und Waveform, damit die Visuals im Takt laufen und beim Drop die Szene wechseln. LJ Link meldet sich dafür im Netzwerk (Bonjour), und die Kopfzeile zeigt \"VJ-Link · Szene …\", solange VJ-Link verbunden ist. Läuft in der Demo; Phrasen von echten Playern sind noch nicht getestet (Alpha)."),
   ("The demo now plays like a DJ set: tracks with intro, build-up, choruses, breakdown and outro, the next track mixed in on the beat with faders, EQ and crossfader moving, a new master about every two minutes, and now and then a 4-beat loop.",
    "Die Demo spielt jetzt wie ein DJ-Set: Tracks mit Intro, Aufbau, Chorus, Breakdown und Outro, der nächste Track wird im Takt eingemischt, Fader, EQ und Crossfader bewegen sich, etwa alle zwei Minuten wechselt der Master, und ab und zu läuft ein 4-Beat-Loop."),
   ("Below the setting ☰ → Screen → Keep screen awake – Alpha, a note now shows the reliable way on an iPad or iPhone opened over the network: Settings → Display & Brightness → Auto-Lock: Never, with the charger connected, and Low Power Mode off (on the iPhone it shortens Auto-Lock to 30 seconds, probably on the iPad too).",
    "Unter der Einstellung ☰ → Bildschirm → Bildschirm wach halten – Alpha steht jetzt der sichere Weg für ein iPad oder iPhone, das LJ Link über das Netzwerk öffnet: Einstellungen → Anzeige & Helligkeit → Automatische Sperre: Nie, am Netzteil, und den Stromsparmodus aus (auf dem iPhone verkürzt er die automatische Sperre auf 30 Sekunden, auf dem iPad vermutlich auch)."),
   ("Correction to 1.7.6: Keep screen awake works on a Mac. On the iPad it has not worked reliably so far and is not tested on a real iPad yet (alpha). Android tablets and Windows PCs are not tested yet either.",
    "Richtigstellung zu 1.7.6: Bildschirm wach halten läuft am Mac. Auf dem iPad läuft es bisher nicht zuverlässig und ist dort noch nicht am Gerät getestet (Alpha). Android-Tablets und Windows-PCs sind ebenfalls noch nicht getestet."),
 ], [
   ("On an iPad or tablet, LJ Link now tries more robustly to keep the screen on, and the status says honestly whether it works: after the tap first \"Starting the video …\", then \"Active (video) – the screen stays on\". If the video does not start or iOS stops it, the status shows \"Video stopped – please tap the page\" and the strip comes back: \"☼ The screen may turn off – tap here to restart keep-awake\". Not tested on a real iPad yet (alpha).",
    "Auf iPad und Tablet versucht LJ Link jetzt robuster, den Bildschirm an zu lassen, und der Status zeigt ehrlich, ob das klappt: nach dem Tipp erst \"Video startet …\", dann \"Aktiv (Video) – der Bildschirm bleibt an\". Läuft das Video nicht an oder hält iOS es an, zeigt der Status \"Video angehalten – bitte auf die Seite tippen\", und der Streifen erscheint wieder: \"☼ Der Bildschirm kann ausgehen – hier tippen, um den Wachmodus neu zu starten\". Noch nicht an einem echten iPad getestet (Alpha)."),
   ("On the Mac the demo and the display could run only in bursts while LJ Link sat in the menu bar (macOS App Nap slowed it down). LJ Link now switches App Nap off for itself; if it still stutters right after the update, quit LJ Link once and start it again.",
    "Am Mac liefen die Demo und die Anzeige teils nur ruckweise, solange LJ Link in der Menüleiste saß (macOS App Nap hat es ausgebremst). LJ Link schaltet App Nap jetzt für sich selbst ab; ruckelt es direkt nach dem Update noch, LJ Link einmal beenden und neu starten."),
 ]),
 ("1.7.6", "7 November 2026", "7. November 2026", [
   ("The screen stays on while LJ Link is open. On the Mac (LJ Link in a browser on the computer itself) this works at once, without a tap.",
    "Der Bildschirm bleibt an, solange LJ Link offen ist. Auf dem Mac (LJ Link im Browser am Computer selbst) geht das sofort, ohne Tippen."),
   ("On an iPad or tablet that opens LJ Link over the network, tap once: until then a strip right below the header shows \"☼ Tap here once to keep the screen on\". A tap on the strip or anywhere else on the page is enough.",
    "Auf einem iPad oder Tablet, das LJ Link über das Netzwerk öffnet, einmal tippen: Bis dahin zeigt ein Streifen direkt unter der Kopfzeile \"☼ Einmal hier tippen, damit der Bildschirm an bleibt\". Ein Tipp auf den Streifen oder irgendwo sonst auf der Seite reicht."),
   ("New setting under ☰ → Screen → Keep screen awake – Alpha, on by default and saved per browser. Below it a status shows whether it is active.",
    "Neue Einstellung unter ☰ → Bildschirm → Bildschirm wach halten – Alpha, standardmäßig an und pro Browser gespeichert. Darunter zeigt ein Status, ob sie aktiv ist."),
   ("On a Mac, LJ Link keeps the computer from falling asleep while a browser (also an iPad) is connected.",
    "Auf dem Mac verhindert LJ Link den Ruhezustand des Computers, solange ein Browser (auch ein iPad) verbunden ist."),
   ("The whole feature is alpha: not tested on real devices yet, neither on a Mac nor on an iPad, Android tablet or Windows PC.",
    "Die ganze Funktion ist Alpha: noch nicht an echten Geräten getestet, weder am Mac noch auf iPad, Android-Tablet oder Windows-PC."),
 ], []),
 ("1.7.5", "7 November 2026", "7. November 2026", [
   ("The BPM on each deck shows the real value of the player again, with two decimals (for example 137.95). The steadied tempo that goes to the light desks (rounded to 0.1) now appears as a tooltip on the BPM field: \"Sent to light desks: 138.0 BPM\". What is sent does not change. Not tested on real hardware yet.",
    "Die BPM-Anzeige im Deck zeigt wieder den echten Wert des Players, mit zwei Nachkommastellen (zum Beispiel 137,95). Das beruhigte Tempo, das an die Lichtpulte geht (auf 0,1 gerundet), steht jetzt als Tooltip am BPM-Feld: \"An Lichtpulte gesendet: 138,0 BPM\". Was gesendet wird, ändert sich nicht. Noch nicht an echter Hardware getestet."),
 ], []),
 ("1.7.4", "7 November 2026", "7. November 2026", [
   ("The diagnostic data now show the raw tempo data of every Pioneer player (track BPM, pitch, tempo from the status and the beat packets, sync and master state, the tempo LJ Link sends). If the tempo on a light desk still jumps, a report with these lines tells us why.",
    "Die Diagnosedaten zeigen jetzt die Tempo-Rohdaten jedes Pioneer-Players (Track-BPM, Pitch, Tempo aus den Status- und den Beat-Paketen, Sync- und Master-Zustand, das Tempo, das LJ Link sendet). Springt das Tempo an einem Lichtpult weiter, sagt uns ein Bericht mit diesen Zeilen, warum."),
   ("The BPM on each deck now shows the steadied tempo, the one LJ Link sends. It can differ from the player display by up to 0.15 BPM. Not tested on real hardware yet.",
    "Die BPM-Anzeige im Deck zeigt jetzt das beruhigte Tempo, also das, was LJ Link sendet. Sie kann bis zu 0,15 BPM vom Display des Players abweichen. Noch nicht an echter Hardware getestet."),
 ], [
   ("Tempo jumps at a rounding edge: when a player stands right between two tenths (for example 137.95 BPM), the tempo for light desks and Ableton Link kept flipping between 137.9 and 138.0, and the Wolfmix restarted its beat. LJ Link now steadies the raw tempo first and only sends a new value when it moves clearly away, so the tempo stays put. Changes of 0.25 BPM or more go through in under a second; smaller deviations of up to 0.15 BPM are deliberately not sent. The tempo of a new track goes out at once, and over OS2L a beat grid of the same track that arrives later no longer restarts the beat. A fixed value, the tempo of an Ableton Link session as source and Serato have no jitter and go out exactly, every tenth included. Not tested on real hardware yet.",
    "Tempo springt an einer Rundungsgrenze: Steht ein Player genau zwischen zwei Zehnteln (zum Beispiel 137,95 BPM), kippte das Tempo für Lichtpulte und Ableton Link immer wieder zwischen 137,9 und 138,0, und der Wolfmix startete seinen Beat neu. LJ Link beruhigt jetzt zuerst das Roh-Tempo und sendet einen neuen Wert erst, wenn er sich deutlich entfernt; das Tempo bleibt ruhig. Änderungen ab 0,25 BPM kommen in unter einer Sekunde durch; kleinere Abweichungen bis 0,15 BPM werden absichtlich nicht gesendet. Das Tempo eines neuen Tracks geht sofort raus, und über OS2L startet ein später nachgeladenes Beatgrid desselben Tracks den Beat nicht mehr neu. Ein fester Wert, das Tempo einer Ableton-Link-Session als Quelle und Serato zittern nicht und gehen genau raus, auch jedes Zehntel. Noch nicht an echter Hardware getestet."),
   ("OSC and grandMA: a change of exactly 0.1 BPM was sent late, only with the next 2-second refresh. It now goes out at once.",
    "OSC und grandMA: Eine Änderung um genau 0,1 BPM wurde verspätet gesendet, erst mit der nächsten Auffrischung nach 2 Sekunden. Jetzt geht sie sofort raus."),
 ]),
 ("1.7.3", "6 November 2026", "6. November 2026", [
   ("Wolfmix over Ableton Link, the recommended way after a test on a Wolfmix W1: choose Wolfmix (Ableton Link) under Light desk link, LJ Link switches Ableton Link on, and WTOOLS takes the tempo from Link. Wolfmix is now beta.",
    "Wolfmix über Ableton Link, nach einem Test an einem Wolfmix W1 der empfohlene Weg: Unter Lichtpult-Link Wolfmix (Ableton Link) wählen, LJ Link schaltet Ableton Link ein, und WTOOLS nimmt das Tempo von Link. Wolfmix ist jetzt Beta."),
 ], [
   ("Tempo jitter: players report their pitched tempo with a jitter of a tenth (137.9, 138.0, 137.9 …). The tempo for light desks and Ableton Link is now rounded to 0.1 BPM, and a change of only a tenth counts when it lasts 2 seconds. Real tempo changes go through at once.",
    "Tempo-Zittern: Player melden ihr gepitchtes Tempo mit einem Zittern von einem Zehntel (137,9, 138,0, 137,9 …). Das Tempo für Lichtpulte und Ableton Link wird jetzt auf 0,1 BPM gerundet, eine Änderung um nur ein Zehntel zählt erst, wenn sie 2 Sekunden anhält. Echte Tempoänderungen gehen sofort durch."),
   ("Double flashes and gaps over OS2L and the OSC taps: with Pioneer players the beats now come straight from the players' beat packets instead of an estimated position, so no beat is sent twice or dropped, even with older players or tracks without rekordbox data.",
    "Doppelblitze und Aussetzer über OS2L und die OSC-Taps: Bei Pioneer-Playern kommen die Beats jetzt direkt aus den Beat-Paketen der Player statt aus einer geschätzten Position, kein Beat wird mehr doppelt gesendet oder verschluckt, auch nicht bei älteren Playern oder Tracks ohne rekordbox-Daten."),
 ]),
 ("1.7.2", "6 November 2026", "6. November 2026", [
   ("Daslight over Ableton Link, the recommended way: choose Daslight (Ableton Link) under Light desk link, and LJ Link switches Ableton Link on and leads the session with the tempo, beats and bars of the SEND BPM deck. In Daslight set the BPM source to Ableton Link Sync.",
    "Daslight über Ableton Link, der empfohlene Weg: Unter Lichtpult-Link Daslight (Ableton Link) wählen, LJ Link schaltet Ableton Link ein und führt die Session mit Tempo, Beats und Takten des SEND-BPM-Decks. In Daslight die BPM Source auf Ableton Link Sync stellen."),
   ("Fixed value under SEND BPM: a deck of its own that sends the tempo you type in (slider 60 to 180 BPM, field 30 to 300), to the light desk and over Ableton Link. Handy for tests or without DJ gear.",
    "Festwert unter SEND BPM: ein eigenes Deck, das das eingetippte Tempo sendet (Regler 60 bis 180 BPM, Feld 30 bis 300), ans Lichtpult und über Ableton Link. Praktisch für Tests oder ohne DJ-Technik."),
   ("Send demo data: while the demo runs, a tick in the light desk settings lets the demo tempos go to the desk and to Ableton Link. Off at every start.",
    "Demo-Daten senden: Während die Demo läuft, lässt ein Haken in den Lichtpult-Einstellungen die Demo-Tempos ans Pult und an Ableton Link gehen. Bei jedem Start aus."),
   ("Works with Daslight: Ableton Link out and Daslight (over Ableton Link and over the OSC tap) are no longer alpha. The Daslight wiki page now has screenshots of the setup.",
    "Läuft mit Daslight: Ableton Link senden und Daslight (über Ableton Link und über den OSC-Tap) sind kein Alpha mehr. Die Daslight-Wiki-Seite hat jetzt Screenshots der Einrichtung."),
 ], [
   ("Daslight OSC tap: Daslight ignores OSC messages without a value, so the tap is now the value 255 followed by 0. Default port 7000 like Daslight.",
    "Daslight-OSC-Tap: Daslight ignoriert OSC-Nachrichten ohne Wert, der Tap ist jetzt deshalb der Wert 255, gefolgt von 0. Vorgabe-Port 7000 wie bei Daslight."),
 ]),
 ("1.7.1", "6 November 2026", "6. November 2026", [
   ("Daslight (alpha, not tested on a real Daslight yet): Daslight cannot take the BPM as an OSC number, so LJ Link now sends an OSC tap on every beat of the SEND BPM deck, which you map to the BPM TAP button in Daslight's OSC mapping.",
    "Daslight (Alpha, noch nicht an einem echten Daslight getestet): Daslight kann das BPM nicht als OSC-Zahl annehmen, deshalb sendet LJ Link jetzt auf jedem Beat des SEND-BPM-Decks einen OSC-Tap, den du im OSC-Mapping von Daslight auf die Taste BPM TAP legst."),
   ("Rewritten wiki page for Daslight with the setup, step by step.",
    "Wiki-Seite zu Daslight neu geschrieben, mit der Einrichtung Schritt für Schritt."),
 ], [
   ("The old Daslight output (the tempo as a plain OSC number) never worked with Daslight's BPM and was replaced by the taps. The generic OSC target still sends the number for other programs.",
    "Der alte Daslight-Ausgang (das Tempo als einfache OSC-Zahl) funktionierte beim BPM von Daslight nie und wurde durch die Taps ersetzt. Das allgemeine OSC-Ziel sendet die Zahl weiterhin für andere Programme."),
 ]),
 ("1.7.0", "6 November 2026", "6. November 2026", [
   ("ChamSys MagicQ (alpha, not tested on a real desk yet): LJ Link sends an OSC tap on every beat of the SEND BPM deck, which MagicQ maps to Tap to Time. One or several addresses can be set.",
    "ChamSys MagicQ (Alpha, noch nicht an einem echten Pult getestet): LJ Link sendet auf jedem Beat des SEND-BPM-Decks einen OSC-Tap, den MagicQ auf Tap to Time legt. Eine oder mehrere Adressen sind möglich."),
   ("New wiki page ChamSys MagicQ with the setup on the desk, step by step.",
    "Neue Wiki-Seite ChamSys MagicQ mit der Einrichtung am Pult, Schritt für Schritt."),
   ("Idea and first draft: soiza on GitHub. Thank you!",
    "Idee und erster Entwurf: soiza auf GitHub. Danke!"),
 ], []),
 ("1.6.1", "5 November 2026", "5. November 2026", [
   ("Everything from 1.6.0, now as a download: Ableton Link out (alpha) with tempo, beats and bars.",
    "Alles aus 1.6.0, jetzt als Download: Ableton Link senden (Alpha) mit Tempo, Beats und Takten."),
 ], [
   ("1.6.0 never appeared as a download because the build for Macs with Apple Silicon failed. 1.6.1 is the same version with a working build.",
    "1.6.0 ist nie als Download erschienen, weil der Build für Macs mit Apple Silicon scheiterte. 1.6.1 ist dieselbe Version mit funktionierendem Build."),
 ]),
 ("1.6.0", "5 November 2026", "5. November 2026", [
   ("Ableton Link out (alpha, not tested with real gear yet): LJ Link can lead the Link session with the tempo of the SEND BPM deck, so Ableton Live, Resolume, Traktor and Link apps run at the DJ's tempo.",
    "Ableton Link senden (Alpha, noch nicht mit echten Geräten getestet): LJ Link kann die Link-Session mit dem Tempo des SEND-BPM-Decks führen, damit laufen Ableton Live, Resolume, Traktor und Link-Apps im Tempo des DJs."),
   ("Optionally also beats and bars: with Pioneer and Denon decks the beat and the start of the bar follow the beat grid of the deck.",
    "Auf Wunsch auch Beats und Takte: Bei Pioneer- und Denon-Decks folgen Beat und Taktanfang dem Beatgrid des Decks."),
   ("New section Ableton Link in the settings, with the session tempo and how many programs follow.",
    "Neuer Abschnitt Ableton Link in den Einstellungen, mit dem Tempo der Session und wie viele Programme folgen."),
   ("The deck that leads Link wears a white LINK mark; the diagnostic data show the Link state.",
    "Das Deck, das Link führt, trägt ein weißes LINK; die Diagnosedaten zeigen den Link-Zustand."),
 ], [
   ("The Ableton Link deck no longer counts LJ Link itself as one of the programs.",
    "Das Ableton-Link-Deck zählt LJ Link nicht mehr selbst als eines der Programme."),
 ]),
 ("1.5.1", "5 November 2026", "5. November 2026", [
   ("If another program takes over the Pioneer connection, LJ Link reconnects by itself and names it when it runs on the same computer (a second LJ Link, Beat Link Trigger, rekordbox).",
    "Übernimmt ein anderes Programm die Pioneer-Verbindung, verbindet sich LJ Link von selbst neu und nennt es, wenn es auf demselben Computer läuft (ein zweites LJ Link, Beat Link Trigger, rekordbox)."),
   ("The diagnostic data count how often the Pioneer connection was shut down and why.",
    "Die Diagnosedaten zählen, wie oft die Pioneer-Verbindung abgeschaltet wurde und warum."),
 ], [
   ("Windows: the Pioneer connection kept shutting itself down on some PCs. Waveforms loaded only sometimes, BPM and play state froze. Details on the known issues page.",
    "Windows: Die Pioneer-Verbindung schaltete sich auf manchen PCs immer wieder selbst ab. Waveforms luden nur manchmal, BPM und Play-Zustand blieben stehen. Details auf der Seite Bekannte Fehler."),
   ("Players are shown with their real address instead of 0.0.0.0.",
    "Player werden mit ihrer echten Adresse angezeigt statt mit 0.0.0.0."),
 ]),
 ("1.5.0", "4 November 2026", "4. November 2026", [
   ("Wolfmix via OS2L (alpha, untested): every beat of the leading deck goes to WTOOLS, with bar-aligned beat numbers and the tempo.",
    "Wolfmix über OS2L (Alpha, ungetestet): Jeder Beat des führenden Decks geht an WTOOLS, mit taktgenauer Beat-Nummer und dem Tempo."),
   ("OS2L also works with other OS2L receivers such as QLC+.",
    "OS2L funktioniert auch mit anderen OS2L-Empfängern wie QLC+."),
 ], []),
 ("1.4.4", "3 November 2026", "3. November 2026", [], [
   ("1.4.3 was built from an incomplete state. 1.4.4 contains all changes of 1.4.1 and 1.4.2.",
    "1.4.3 wurde aus einem unvollständigen Stand gebaut. 1.4.4 enthält alle Änderungen von 1.4.1 und 1.4.2."),
 ]),
 ("1.4.2", "3 November 2026", "3. November 2026", [
   ("New name: LJ Link. Links, the website address and updates keep working.",
    "Neuer Name: LJ Link. Links, Website-Adresse und Updates funktionieren weiter."),
   ("Open source under the Eclipse Public License 2.0; Settings → About LJ Link → Licenses shows the licenses of all libraries.",
    "Open Source unter der Eclipse Public License 2.0; Einstellungen → Über LJ Link → Lizenzen zeigt die Lizenzen aller Bibliotheken."),
 ], [
   ("The Windows installer replaces installations under the old name.",
    "Der Windows-Installer ersetzt Installationen unter dem alten Namen."),
 ]),
 ("1.4.1", "3 November 2026", "3. November 2026", [
   ("Report a problem: describe what happens and send it with diagnostic data (network, devices, decks, log) by email or on GitHub.",
    "Problem melden: beschreiben, was passiert, und mit Diagnosedaten (Netzwerk, Geräte, Decks, Log) per E-Mail oder auf GitHub senden."),
   ("The search starts with Pioneer; a failed Pioneer search is shown with a hint when another program holds Pro DJ Link.",
    "Die Suche beginnt mit Pioneer; eine gescheiterte Pioneer-Suche wird angezeigt, mit Hinweis, wenn ein anderes Programm Pro DJ Link belegt."),
 ], [
   ("Tracks without rekordbox analysis (CDs, streaming, unanalysed files) are shown as loaded instead of “No track loaded”.",
    "Tracks ohne rekordbox-Analyse (CDs, Streaming, nicht analysierte Dateien) werden als geladen angezeigt statt „No track loaded“."),
 ]),
 ("1.4.0", "3 November 2026", "3. November 2026", [
   ("Serato DJ Pro on the same computer: title, BPM, key, waveform overview, beat grid and cues of the loaded tracks.",
    "Serato DJ Pro auf demselben Computer: Titel, BPM, Tonart, Waveform-Übersicht, Beatgrid und Cues der geladenen Tracks."),
   ("Ableton Link: the tempo of a Link session (Serato, Traktor, Live) shows up as a deck and can go to the light desk.",
    "Ableton Link: Das Tempo einer Link-Session (Serato, Traktor, Live) erscheint als Deck und kann ans Lichtpult gehen."),
 ], []),
 ("1.3.1", "2 November 2026", "2. November 2026", [], [
   ("Denon: after a lost connection LJ Link pauses before it reconnects instead of reconnecting in a loop.",
    "Denon: Nach einem Verbindungsabbruch wartet LJ Link kurz, statt sich in einer Schleife neu zu verbinden."),
   ("When the light desk refuses a command (for example missing user rights), the reason is shown.",
    "Lehnt das Lichtpult einen Befehl ab (zum Beispiel fehlende Benutzerrechte), wird der Grund angezeigt."),
 ]),
 ("1.3.0", "2 November 2026", "2. November 2026", [
   ("grandMA2 over Telnet with login; every show has the user administrator with the password admin, which is filled in.",
    "grandMA2 über Telnet mit Login; jede Show hat den Benutzer administrator mit dem Passwort admin, das wird vorausgefüllt."),
   ("Choose the speed master on the grandMA (Speed 1–15, or Speed 16 = BPM).",
    "Speedmaster am grandMA wählen (Speed 1–15, oder Speed 16 = BPM)."),
   ("grandMA3 command line from the manual.", "grandMA3-Befehl nach Handbuch."),
 ], [
   ("The update check works in the installed app.", "Die Update-Prüfung funktioniert in der installierten App."),
   ("grandMA2 gets whole BPM, its command line takes no fractions.", "Der grandMA2 bekommt ganze BPM, seine Kommandozeile nimmt keine Kommazahlen."),
   ("Switched-off Telnet and a failed login on the grandMA2 are reported.", "Ausgeschaltetes Telnet und ein fehlgeschlagener Login am grandMA2 werden gemeldet."),
   ("Devices that are not DJ players no longer show up in the Denon search.", "Geräte, die keine DJ-Player sind, erscheinen nicht mehr in der Denon-Suche."),
 ]),
 ("1.2.1", "2 November 2026", "2. November 2026", [
   ("Clearer start page.", "Übersichtlichere Startseite."),
 ], [
   ("The demo never sends a tempo to the light desk.", "Die Demo sendet nie ein Tempo ans Lichtpult."),
   ("Pioneer keeps working when another program uses the beat port 50001; positions are then estimated and a note is shown.",
    "Pioneer läuft weiter, wenn ein anderes Programm den Beat-Port 50001 belegt; die Positionen werden dann geschätzt und ein Hinweis erscheint."),
   ("The settings close when the connection is ended.", "Die Einstellungen schließen sich, wenn die Verbindung getrennt wird."),
 ]),
 ("1.2.0", "2 November 2026", "2. November 2026", [
   ("SEND BPM: choose which deck gives the tempo to the light desk, Auto or one deck.",
    "SEND BPM: wählen, welches Deck dem Lichtpult das Tempo gibt, Auto oder ein festes Deck."),
   ("Update check: LJ Link tells you about a new version and installs it from the program icon.",
    "Update-Prüfung: LJ Link meldet eine neue Version und installiert sie über das Programm-Symbol."),
 ], [
   ("Smoother waveform on the CDJ-2000NXS2 and older players.", "Ruhigere Waveform beim CDJ-2000NXS2 und älteren Playern."),
   ("Player model names are shown correctly.", "Die Modellnamen der Player werden richtig angezeigt."),
   ("Denon players reconnect after a short interruption.", "Denon-Player verbinden sich nach einer kurzen Unterbrechung wieder."),
 ]),
]

if sys.argv[1] == "--check":
    want = (sys.argv[2] if len(sys.argv) > 2 else "").lstrip("v")
    entry = next((r for r in R if r[0] == want), None)
    if entry is None:
        sys.exit(f"Changelog: no entry for {want or '(no version given)'} in .github/scripts/changelog_gen.py. Add it first.")
    if not entry[1] or not entry[2]:
        sys.exit(f"Changelog: {want} has no date (still marked \"Not released yet\"). Set both dates in "
                 ".github/scripts/changelog_gen.py, run it with site, commit, then publish.")
    print(f"Changelog: {want} ({entry[1]}) ok")
    sys.exit(0)

def li(en, de, url=None, label=None):
    """One item. With a url the text goes into its own span, so build_site.py still swaps in the German text, and the
    link (label is the same in both languages, e.g. "GitHub issue #3") follows it."""
    if not url:
        return f'<li data-de="{E(de)}">{E(en)}</li>'
    return f'<li><span data-de="{E(de)}">{E(en)}</span> <a href="{E(url)}">{E(label or url)}</a></li>'
def block(cls, en, de, items):
    if not items:
        body = f'<p class="none" data-de="Keine in dieser Version.">None in this version.</p>'
    else:
        body = "<ul>" + "".join(li(*i) for i in items) + "</ul>"
    return f'<div class="rel-part {cls}"><h3 data-de="{de}">{en}</h3>{body}</div>'

latest = next(r[0] for r in R if r[1])
out = []
toc = []
for i, (v, den, dde, new, fix) in enumerate(R):
    vid = "v" + v.replace(".", "-")
    toc.append(f'<a href="#{vid}">{v}</a>')
    if not den:
        badge = '<span class="badge plan" data-de="Noch nicht veröffentlicht">Not released yet</span>'
    elif v == latest:
        badge = '<span class="badge stable" data-de="Aktuell">Latest</span>'
    else:
        badge = ""
    date = f'<span class="rel-date" data-de="{dde}">{den}</span>' if den else ""
    out.append(f'''    <section class="release" id="{vid}">
      <div class="rel-head"><h2>LJ Link {v}</h2>{badge}{date}</div>
      {block("new", "What's new", "Neu", new)}
      {block("fix", "Fixes", "Behoben", fix)}
    </section>''')

guide = (site / "pioneer-bpm-grandma.html").read_text(encoding="utf-8")
head = guide[:guide.index("<main")]
footer = guide[guide.index("<footer>"):]
rep = [
 (r'<title[^>]*>.*?</title>', '<title data-de="Neuigkeiten und Änderungen – alle Versionen | LJ Link">What\'s new – patch notes of every version | LJ Link</title>'),
 (r'<meta name="description"[^>]*>', '<meta name="description" content="What is new and what was fixed in every LJ Link version, newest first: Ableton Link out, Wolfmix, Serato, grandMA2 and grandMA3, Pioneer and Denon." data-de-content="Was in jeder LJ-Link-Version neu ist und was behoben wurde, die neueste zuerst: Ableton Link senden, Wolfmix, Serato, grandMA2 und grandMA3, Pioneer und Denon.">'),
 (r'<meta property="og:title"[^>]*>', '<meta property="og:title" content="LJ Link – what\'s new" data-de-content="LJ Link – was ist neu">'),
 (r'<meta property="og:description"[^>]*>', '<meta property="og:description" content="Patch notes of every LJ Link version, newest first." data-de-content="Die Änderungen jeder LJ-Link-Version, die neueste zuerst.">'),
]
for pat, new in rep:
    head, n = re.subn(pat, lambda m: new, head, count=1, flags=re.S)
    assert n == 1, pat
head = head.replace("pioneer-bpm-grandma.html", "changelog.html")
head = head.replace('<meta property="og:type" content="article">', '<meta property="og:type" content="website">')
print([l[:160] for l in head.splitlines() if "ioneer" in l])

main = f'''<main class="wrap article changelog">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="./">LJ Link</a> › <span data-de="Neuigkeiten">What's new</span></nav>
  <div class="hero">
    <h1><span class="kicker" data-de="Änderungen · alle Versionen">Patch notes · every version</span><span data-de="Was ist neu in LJ Link">What's new in LJ Link</span></h1>
    <p class="tag" data-de="Jede Version mit ihren Neuerungen und Fehlerbehebungen, die neueste oben. Aktuell ist LJ Link {latest}.">Every version with what is new and what was fixed, newest at the top. The latest is LJ Link {latest}.</p>
    <div class="cta" style="justify-content:flex-start">
      <a class="btn primary" href="index.html#download" data-de="LJ Link {latest} herunterladen">Download LJ Link {latest}</a>
      <a class="btn" href="wiki-known-issues.html" data-de="Bekannte Fehler">Known issues</a>
    </div>
    <p class="rel-toc"><span data-de="Zu Version:">Jump to:</span> {" ".join(toc)}</p>
  </div>
{chr(10).join(out)}
    <p class="rel-more" data-de="Ältere Testversionen vor 1.2.0 sind nicht aufgeführt. Jede Version mit Download findest du auf GitHub unter Releases.">Test builds before 1.2.0 are not listed. Every version with its download is on GitHub under Releases.</p>
</main>

'''
(site / "changelog.html").write_text(head + main + footer, encoding="utf-8")
print("ok", len(R))
