# 1KOMMA5° Dynamic Pulse

Dynamic electricity tariff (Dynamic Pulse) and Heartbeat energy-management data from your 1KOMMA5° account, in Gladys.

## Installation

1. In Gladys, open **Integrations**, then the external integrations store.
2. Search for **1KOMMA5° Dynamic Pulse** and click **Install**.
3. Wait for the container to start: the integration shows up in the list.

## Configuration

The integration talks to the 1KOMMA5° **cloud** (the same API as the mobile app, unofficial and undocumented: it may change without notice).

The vendor login page now shows a captcha, so a password cannot be used. Get a **refresh token** once, with the community tool [onekommafive-login](https://github.com/mrebbert/1komma5-api): `pipx run --spec "onekommafive[login]" onekommafive-login`. Paste it in **Refresh token**; the integration renews its access itself and keeps the rotated token in its own storage. Pasting a new token replaces it.

- **System ID** (optional): only use this system; empty means every system of the account.
- **Cheapest window**: length of the cheapest period looked for in the next 24 hours.
- **Refresh interval**: how often the cloud is read (60 s minimum, 300 s by default).

The **Test the connection** button checks the token and counts your systems.

## Devices

One device per system, with read-only sensors: current all-in price and spot price (EUR/kWh), "price below the 24 h average", "in the cheapest window", solar production, grid power (negative = feeding in), house consumption, battery level, and "Heartbeat online" (the heartbeat of your energy manager).

The average is the mean of the known prices of the next 24 hours. Prices are published in 15-minute slots.

## Scenes and dashboards

**Triggers** (fired on the change only, never when the integration starts): _Negative price started_, _Price below average_, _Cheapest window started_. Each can be filtered by system and gives the price (and the window end).

**Actions**: _Refresh prices_; _Find the cheapest window_ (duration, within N hours: returns the start, end, average price and the minutes before it starts, to launch a device then); _Heartbeat automatic mode_ (turns the AI automatic mode on or off).

**Widget** _Energy overview_: price, solar, battery, below-average flag, cheapest window, Heartbeat status, and buttons to refresh and to enable the automatic mode. Times use the time zone of the integration container.

## Limits

The service is cloud-only. Without a valid refresh token nothing is read. Dynamic Pulse prices exist only for compatible systems.

## Help

A question or a problem? Ask on the [Gladys community forum](https://community.gladysassistant.com) or open an issue on the [GitHub repository](https://github.com/gboulvin/gladys-1komma5-dynamic-pulse/issues).
