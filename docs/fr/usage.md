# Utiliser les crédits de réinitialisation

Ouvrez **claudex-reset** dans le rail pour le panneau complet, ou sa section dans
**Work Status** pour la sidebar. Les deux partagent les comptes, crédits et service.

## Trois vues

- **Compact** regroupe les crédits par compte, avec des comptes repliables.
- **Tickets** présente chaque crédit sous forme de ticket ; les comptes restent repliables.
- **Mini** garde les tickets des comptes visibles. Cliquez sur un ticket pour
  afficher ou masquer ses détails ; les en-têtes de compte ne se replient pas.

Le sélecteur du panneau change seulement sa vue courante. La roue dentée règle
séparément la **vue sidebar** et le **panneau par défaut**. L’icône de panneau
dans la sidebar ouvre cette vue par défaut, pas la dernière vue temporaire.
Refermez le panneau avec les contrôles natifs d’OpenChamber. Work Status n’a pas de menu
de réglages. Les libellés suivent la langue française ou anglaise de l’hôte ; les
titres et descriptions des crédits restent tels que Codex les renvoie.

![Vue Tickets avec des crédits et détails de comptes fictifs](/screenshots/panel-tickets.png)

## Une sidebar plus discrète

La roue dentée règle aussi :

- **Comptes indisponibles** : afficher les comptes en erreur dans Mini ; désactivé par défaut.
- **Comptes affichés** : un maximum entier positif, ou vide pour tous les comptes.

![Réglages séparés de la sidebar, du panneau par défaut et du nombre de comptes](/screenshots/panel-settings.png)

La sidebar affiche d’abord le compte sélectionné et lisible, puis les autres
comptes avec des resets disponibles, les comptes lisibles sans reset et les comptes
en erreur. Un compte non sélectionné n’est pas automatiquement indisponible. Le
filtrage et le tri précèdent la limite ; **+N autres** révèle la suite. Le panneau
complet n’est pas filtré et garde son ordre de comptes.

![Sidebar Mini avec des comptes fictifs et leurs tickets compacts](/screenshots/sidebar-mini.png)

La sidebar reste limitée aux comptes et à leurs tickets. Deux petites icônes en
bas à droite actualisent les données et ouvrent le panneau complet, sans libellé
ni ligne de résumé supplémentaire.

## Lire, confirmer, vérifier

1. Ouvrez les détails du crédit. Vérifiez compte, statut et dates. Une date absente
   est **Non communiqué**, pas une garantie de validité illimitée.
2. Choisissez **Utiliser**, puis vérifiez la confirmation indiquant le crédit et le compte.
3. Choisissez **Annuler**, ou **Confirmer la consommation** pour le consommer définitivement.
4. Le service relit sa disponibilité avant l’envoi ; l’interface affiche ensuite
   le code résultat de Codex et actualise la liste. Un HTTP 200 ne prouve pas la réussite.

Les crédits expirés, utilisés ou au statut inconnu ne peuvent pas être consommés.
Les doublons sont bloqués entre panneau, sidebar et connexions au même compte ChatGPT.

::: warning Résultat incertain ? Ne réessayez pas.
Actualisez et vérifiez l’usage du compte sur ChatGPT. Le service bloque ce crédit
pour le reste de sa durée de vie. Les verrous sont en mémoire : redémarrer ou
suspendre les efface, sans prouver l’échec de la consommation. [Détails](privacy.md).
:::

**Actualiser** relit comptes et crédits en contournant le cache normal (30 secondes
maximum). Une erreur de connexion apparaît comme une erreur, jamais comme zéro crédit.

## Resets Claude

Connectez-vous à Claude Code sur la machine qui exécute le service OpenChamber.
Dans **claudex-reset → roue dentée**, cochez **Activer les resets Claude**. Seul
le profil Claude Code par défaut est lu. Vérifiez l’adresse affichée, puis
choisissez **Utiliser → Confirmer la consommation** dans l’extension.

Un ticket peut rester en stock même si Claude ne permet pas de l’utiliser immédiatement.
Un reset Fable rend l’usage hebdomadaire dépensé sur Fable et recharge la fenêtre
de 5 h si le forfait en a une. En cas de résultat incertain, vérifiez l’[usage du
compte Claude](https://claude.ai/settings/usage?highlight=resets).

Cette option utilise une API privée d’Anthropic. Elle peut cesser de fonctionner ;
la consommation d’un ticket Claude réel n’a pas été vérifiée.
Si Claude ne communique pas les tickets via la connexion Claude Code, le solde
reste inconnu dans l’extension. Des tickets peuvent être visibles dans
[Claude → Paramètres → Utilisation](https://claude.ai/settings/usage?highlight=resets).

## Signaler un bug

Dans le panneau complet, **Signaler un bug** ouvre le modèle public GitHub à relire
et envoyer vous-même. Cette action ne dépend pas du service de comptes. Aucun rapport
n’est envoyé automatiquement et aucun diagnostic n’est ajouté à l’URL.

Dépliez **Diagnostic facultatif** pour relire et copier uniquement la surface, la vue,
la langue de l’interface et un code d’erreur fixe. En cas d’échec d’ouverture ou de copie,
des textes sélectionnables permettent une utilisation manuelle. Ajoutez vous-même les
versions et l’OS de l’hôte ; ne partagez jamais de données de compte, jetons, bases ou logs
bruts, et ne consommez pas de vrai crédit pour reproduire un bug.
