# 1KOMMA5° Dynamic Pulse

Tarif d'électricité dynamique (Dynamic Pulse) et données de gestion d'énergie Heartbeat de votre compte 1KOMMA5°, dans Gladys.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis la boutique des intégrations externes.
2. Cherchez **1KOMMA5° Dynamic Pulse** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur : l'intégration apparaît dans la liste.

## Configuration

L'intégration utilise le **cloud** 1KOMMA5° (la même API que l'application mobile, non officielle et non documentée : elle peut changer sans préavis).

La page de connexion du fabricant affiche désormais un captcha : un mot de passe ne peut donc pas être utilisé. Obtenez **une fois** un **jeton de rafraîchissement** avec l'outil communautaire [onekommafive-login](https://github.com/mrebbert/1komma5-api) : `pipx run --spec "onekommafive[login]" onekommafive-login`. Collez-le dans **Jeton de rafraîchissement** ; l'intégration renouvelle son accès seule et garde le jeton renouvelé dans son stockage. Coller un nouveau jeton remplace l'ancien.

- **ID du système** (facultatif) : n'utiliser que ce système ; vide = tous les systèmes du compte.
- **Créneau le moins cher** : durée de la période la moins chère cherchée dans les 24 prochaines heures.
- **Intervalle de rafraîchissement** : fréquence de lecture du cloud (60 s minimum, 300 s par défaut).

Le bouton **Tester la connexion** vérifie le jeton et compte vos systèmes.

## Appareils

Un appareil par système, avec des capteurs en lecture seule : prix actuel toutes taxes et frais inclus et prix spot (EUR/kWh), « prix sous la moyenne 24 h », « dans le créneau le moins cher », production solaire, puissance du réseau (négative = injection), consommation de la maison, niveau de batterie et « Heartbeat en ligne » (le battement de votre gestionnaire d'énergie).

La moyenne est celle des prix connus des 24 prochaines heures. Les prix sont publiés par créneaux de 15 minutes.

## Scènes et tableaux de bord

**Déclencheurs** (émis au changement seulement, jamais au démarrage) : _Prix négatif commencé_, _Prix sous la moyenne_, _Créneau le moins cher commencé_. Filtrables par système, ils donnent le prix (et la fin du créneau).

**Actions** : _Actualiser les prix_ ; _Trouver le créneau le moins cher_ (durée, dans les N heures : renvoie début, fin, prix moyen et minutes avant le début, pour lancer un appareil à ce moment) ; _Mode automatique Heartbeat_ (active ou désactive le mode automatique de l'IA).

**Widget** _Vue d'ensemble énergie_ : prix, solaire, batterie, indicateur sous la moyenne, créneau le moins cher, état Heartbeat, et boutons pour actualiser et activer le mode automatique. Les heures suivent le fuseau du conteneur de l'intégration.

## Limites

Le service ne fonctionne que via le cloud. Sans jeton valide, rien n'est lu. Les prix Dynamic Pulse n'existent que pour les systèmes compatibles.

## Aide

Une question ou un problème ? Demandez sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/gboulvin/gladys-1komma5-dynamic-pulse/issues).
