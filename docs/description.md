# What is BADAVIS?
The Bank Account Data Analyser and Visualiser (BADAVIS) is a small tool I built about two years ago in order to get monitoring capabilities over my bank account.

## What exists today

The basic Idea is that my bank lets me download .csv-files for a certain time period, which looks like this:

```csv
Umsätze
Konto;Filial-/Kontonummer;IBAN;Währung

FROM (D.M.YYYY) - TO (D.M.YYYY)
Letzter Kontostand;;;;x;EUR
Vorgemerkte und noch nicht gebuchte Umsätze sind nicht Bestandteil dieser Übersicht.
Buchungstag;Wert;Umsatzart;Begünstigter / Auftraggeber;Verwendungszweck;IBAN / Kontonummer;BIC;Kundenreferenz;Mandatsreferenz;Gläubiger ID;Fremde Gebühren;Betrag;Abweichender Empfänger;Anzahl der Aufträge;Anzahl der Schecks;Soll;Haben;Währung
<lines>
Kontostand;date (D.MM.YYYY);;;y;EUR
```

Now because my bank is german, the stupid csv is in german and the formatting could hardly be worse - three tables in one file, weirdly formatted dates (it could be DD.MM.YYYY or D.MM.YYYY or any other combination, you never know), the "Letzter Kontostand" (balance before all the transactions) is not even a table, and the "Kontostand" (balance after all the transactions) is right at the end, breaking the normal csv flow.

In the original badavis, I came as far as being able to tag transactions by Details, Issuer, and IBAN by matching it onto a regex I could put into the interface. 

What I want to do with it is, graph it, for an MVP, by month. Later, yearly data should be possible as well as trendlines and more, see [the roadmap](#whats-down-the-line). To make the graph usable, I need an interface to tag transactions, thereby giving them colours.

## Why re-do it?

I have written the program before, it was a React/Typescript Project with a Django backend. I don't know Django very well and had a friend help me, but his code was too advanced, so now I can't continue it myself.

Now I have a homelab and want to host it, but not before putting in some more "effort" (by vibecoding it with Claude). See the [architecture decisions](architecture.md) for details.

This is also another attempt at finding a good vibecoding workflow, balancing the loss of control over code against the effort of maintaining it myself. I decided to own docs/* and have claude own the code, save for some minor changes I make myself and have claude clean up. Details to the workflow can be found in [CLAUDE.md](../CLAUDE.md). This strictly entails writing and maintaining ADRs myself, which is a lot of work and a lot of arguing with claude. But that's a good thing, as I don't lose track of features and architectural decisions (which happened to me before in another project).

## What's down the line?

- MVP:
  - The baseboard with login, security measures, styling, lint & typecheck pipelines, dependabot & pinned dependencies, license, docker setup
  - CSV import for Postbank CSVs
  - Tagged transactions. Once one Transaction matches more than one tag, there needs to be a hierarchy between tags, which also needs to be editable.
  - The main (monthly) graphs: waterfall, total spending and income
  - Automatic Github Releases and Changelog
- Metadata explorer:
  - A way to see gaps in transaction data
  - A way to see untagged transactions
  - Some cool graphs displaying the above mentioned data
- Better tags:
  - Combined tags (tagging rules that match multiple fields with logical gates such as OR, AND, NAND)
  - Metatags, or tags of tags, would be nice. This requires some more thought though.
  - The option to "disable" tags in a way might be useful here, though this requires careful though on how to display where the money went.
  - Scroll down to load more transactions in the tag creator preview.
- More graphs:
  - As said before, a yearly graph and trendlines are on the menu.
  - Moreover, I would like to track my spending for different tags, seeing if my trendline predicts more or less spending for that tag.
  - The monthly spending graph grouped by days and on each day summed by tag.
- Multiple and shared accounts:
  - Supporting multiple bank accounts per user would be nice some time.
  - Also, inviting another person into one's own bank account would help for shared accounts.
- A FinTS-connection to get live data directly from the bank instead of relying on the somewhat scuffed csv export.
- Phone support is dead last on the list, but it would be quite nice to have - especially as a PWA.
