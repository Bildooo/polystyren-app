# Evidence Drceného Polystyrenu

Webová aplikace pro evidenci skladových zásob a prodeje drceného polystyrenu v objemech 0,5 m³ (pytlích).

## 🚀 Živá aplikace (GitHub Pages)
👉 **[https://bildooo.github.io/polystyren-app/](https://bildooo.github.io/polystyren-app/)**

## 👥 Uživatelé a přihlašovací údaje

| Jméno | Heslo | Role | Oprávnění |
| :--- | :--- | :--- | :--- |
| **Robert** | `1111` | Prodejce | Potvrzování dodávek na sklad, odepisování prodeje, evidence tržeb |
| **Martin** | `1234` | Prodejce | Potvrzování dodávek na sklad, odepisování prodeje, evidence tržeb |
| **TomášP** | `1478` | Prodejce | Potvrzování dodávek na sklad, odepisování prodeje, evidence tržeb |
| **Tomáš** | `9876` | Skladník | Správa vlastního velkého skladu, odesílání pytlů prodejcům z velkého skladu i přímé naskladňování |
| **Petr** | `1973` | Administrátor | Globální přehled všech skladů (včetně velkého skladu), převodů, tržeb, dodávek a prodejů, úprava ceny za pytel a % příplatku za doklad, mazání pokladní knihy prodejců |

## 💰 Pravidla a fungování
1. **Velký sklad (Tomáš)**: Skladník Tomáš má vlastní velký sklad, kam může pytle naskladňovat, odebírat je a odesílat z něj zásoby jednotlivým prodejcům (Robert, Martin, TomášP). Případně může přidat pytle prodejci i přímo.
2. **Potvrzení příjmu**: Prodejce vidí novou dodávku a musí ji v sekci Přehled **potvrdit** (nebo zamítnout). Pokud odmítne dodávku z velkého skladu, pytle se automaticky vrátí zpět na velký sklad.
3. **Převody mezi prodejci**: Prodejci si mohou navzájem posílat pytle ze svého skladu. Po odeslání se pytle odečtou odesílateli a příjemce musí převzetí zásilky **potvrdit** (při zamítnutí či zrušení se pytle vrátí odesílateli).
4. **Prodej**: Prodejce může pytle ze svého skladu prodat. Za každý prodaný pytel přibude do kasy aktuální cena za pytel (výchozí **596 Kč**), zadává se datum, počet kusů, volitelná **poznámka**, případná **doprava (Kč)** a volba **S dokladem** (připočítá procenta navíc určená administrátorem).
5. **Administrátor (Petr)** vidí souhrnné statistiky, tržby, převody a stav všech skladů, může upravit cenu za pytel, nastavit procenta příplatku za doklad (výchozí **21 %**) a vymazat pokladní knihu každého prodejce.
