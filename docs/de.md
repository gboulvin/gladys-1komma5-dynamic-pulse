# 1KOMMA5° Dynamic Pulse

Dynamischer Stromtarif (Dynamic Pulse) und Heartbeat-Energiemanagementdaten Ihres 1KOMMA5°-Kontos in Gladys.

## Installation

1. Öffnen Sie in Gladys **Integrationen** und dann den Store für externe Integrationen.
2. Suchen Sie **1KOMMA5° Dynamic Pulse** und klicken Sie auf **Installieren**.
3. Warten Sie, bis der Container gestartet ist: Die Integration erscheint in der Liste.

## Konfiguration

Die Integration nutzt die **Cloud** von 1KOMMA5° (dieselbe API wie die mobile App, inoffiziell und undokumentiert: sie kann sich ohne Vorankündigung ändern).

Die Anmeldeseite des Herstellers zeigt inzwischen ein Captcha, ein Passwort ist daher nicht nutzbar. Holen Sie **einmalig** einen **Refresh-Token** mit dem Community-Tool [onekommafive-login](https://github.com/mrebbert/1komma5-api): `pipx run --spec "onekommafive[login]" onekommafive-login`. Fügen Sie ihn unter **Refresh-Token** ein; die Integration erneuert den Zugang selbst und speichert den erneuerten Token in ihrem eigenen Speicher. Ein neu eingefügter Token ersetzt ihn.

- **System-ID** (optional): nur dieses System verwenden; leer = alle Systeme des Kontos.
- **Günstigstes Fenster**: Dauer des günstigsten Zeitraums in den nächsten 24 Stunden.
- **Aktualisierungsintervall**: wie oft die Cloud gelesen wird (mindestens 60 s, standardmäßig 300 s).

Die Schaltfläche **Verbindung testen** prüft den Token und zählt Ihre Systeme.

## Geräte

Ein Gerät pro System mit schreibgeschützten Sensoren: aktueller Gesamtpreis und Spotpreis (EUR/kWh), „Preis unter dem 24-h-Durchschnitt“, „im günstigsten Fenster“, Solarerzeugung, Netzleistung (negativ = Einspeisung), Hausverbrauch, Batteriestand und „Heartbeat online“ (der Herzschlag Ihres Energiemanagers).

Der Durchschnitt ist das Mittel der bekannten Preise der nächsten 24 Stunden. Die Preise werden in 15-Minuten-Zeitfenstern veröffentlicht.

## Szenen und Dashboards

**Auslöser** (nur bei einer Änderung, nie beim Start): _Negativer Preis beginnt_, _Preis unter dem Durchschnitt_, _Günstigstes Fenster beginnt_. Filterbar nach System, liefern sie den Preis (und das Ende des Fensters).

**Aktionen**: _Preise aktualisieren_; _Günstigstes Fenster finden_ (Dauer, innerhalb von N Stunden: liefert Beginn, Ende, Durchschnittspreis und Minuten bis zum Beginn, um dann ein Gerät zu starten); _Heartbeat-Automatikmodus_ (schaltet den KI-Automatikmodus ein oder aus).

**Widget** _Energieübersicht_: Preis, Solar, Batterie, Anzeige unter dem Durchschnitt, günstigstes Fenster, Heartbeat-Status sowie Schaltflächen zum Aktualisieren und zum Aktivieren des Automatikmodus. Die Uhrzeiten folgen der Zeitzone des Integrations-Containers.

## Grenzen

Der Dienst funktioniert nur über die Cloud. Ohne gültigen Refresh-Token wird nichts gelesen. Dynamic-Pulse-Preise gibt es nur für kompatible Systeme.

## Hilfe

Eine Frage oder ein Problem? Fragen Sie im [Gladys-Community-Forum](https://community.gladysassistant.com) oder öffnen Sie ein Issue im [GitHub-Repository](https://github.com/gboulvin/gladys-1komma5-dynamic-pulse/issues).
